/**
 * Stops: unverified facts, outside scope, exceeds authority.
 *
 * Every rule has a case that MUST stop and one that must NOT — a system that
 * stops everything is not helping anyone.
 */

import { evaluateStops, primaryStopType, type Stop } from '../stops';

const at = (hhmm: string) => `2026-12-20T${hhmm}:00+07:00`;
const obs = (observationId: string, field: string, value: string, status = 'confirmed') =>
    ({ observationId, sourceId: 'S1', field, value, status });

/** A clean incident: confirmed times, a reading, a device log, a supported cause. */
const clean = () => ({
    asset: { equipmentId: 'LAB-A01' },
    observations: [obs('O1', 'stoppedAt', at('08:05')), obs('O2', 'restoredAt', at('08:47'))],
    checks: [{ checkItem: 'Áp suất bơm rửa', reading: '0.8' }],
    sources: [{ sourceId: 'S1', kind: 'device-log', text: '08:05 E-PMP-12' }],
    ishikawa: [{ category: 'Method', isRootCause: true, metricValue: 'Chênh áp 0.55 bar' }],
});

const rules = (stops: Stop[]) => stops.map((s) => `${s.type}:${s.rule}:${s.step}`);
const run = (ctx: object = {}, extra: object = {}) =>
    evaluateStops({ caseContext: { ...clean(), ...ctx }, precedents: { count: 2 }, ...extra });

describe('evaluateStops — no over-escalation', () => {
    it('a clean case with precedents does not stop', () => {
        expect(run()).toEqual([]);
    });

    it('mapper gaps are not a reason to stop', () => {
        expect(run({ gaps: ['Chưa ghi hành động khắc phục.'] })).toEqual([]);
    });

    it('precedents not yet searched (null) is not a reason to stop', () => {
        expect(run({}, { precedents: null })).toEqual([]);
    });
});

describe('evaluateStops — unverified facts', () => {
    it('blocks D4 on two different stop times and a note cannot clear it', () => {
        const stops = run({ observations: [...clean().observations, obs('O3', 'stoppedAt', at('08:15'), 'recorded')] });
        expect(rules(stops)).toEqual(['unverified-facts:time-conflict:D4']);
        expect(stops[0]).toMatchObject({ blocking: true, resolvableByNote: false });
        expect(stops[0].facts.join()).toContain('08:15');
    });

    it('blocks when the sources name different equipment', () => {
        const stops = run({ observations: [...clean().observations, obs('O3', 'equipmentId', 'LAB-A02')] });
        expect(rules(stops)).toEqual(['unverified-facts:equipment-conflict:D4']);
    });

    it('blocks on an unreadable time', () => {
        const stops = run({ observations: [obs('O1', 'stoppedAt', '08h05'), obs('O2', 'restoredAt', at('08:47'))] });
        expect(rules(stops)).toContain('unverified-facts:invalid-time:D4');
    });

    it('blocks when the restore is before the stop', () => {
        const stops = run({ observations: [obs('O1', 'stoppedAt', at('09:00')), obs('O2', 'restoredAt', at('08:00'))] });
        expect(rules(stops)).toEqual(['unverified-facts:restore-before-stop:D4']);
    });

    it('blocks without a stop time', () => {
        expect(rules(run({ observations: [] }))).toEqual(['unverified-facts:missing-stop-time:D4']);
    });

    it('only warns when the times are recorded but not confirmed', () => {
        const stops = run({ observations: [obs('O1', 'stoppedAt', at('08:05'), 'recorded')] });
        expect(rules(stops)).toEqual(['unverified-facts:unconfirmed-times:D4']);
        expect(stops[0].blocking).toBe(false);
    });

    it('blocks a cause with neither a reading nor a device log', () => {
        expect(rules(run({ checks: [], sources: [] }))).toEqual(['unverified-facts:no-cause-evidence:D4']);
        expect(run({ checks: [] })).toEqual([]);
        expect(run({ sources: [] })).toEqual([]);
    });

    it('blocks blaming a person without a measurement while another branch has one', () => {
        const stops = run({ ishikawa: [
            { category: 'Man', isRootCause: true, metricValue: null },
            { category: 'Machine', isRootCause: false, metricValue: '0.55 bar' },
        ] });
        expect(rules(stops)).toEqual(['unverified-facts:record-contradicts-evidence:D4']);
        expect(stops[0].reason).toContain('Machine');
    });

    it('blocks when the record and the independent check disagree, not when they agree', () => {
        expect(rules(run({}, { recordedRootCause: 'Man', independentRootCause: 'Machine' })))
            .toEqual(['unverified-facts:record-contradicts-evidence:D4']);
        expect(run({}, { recordedRootCause: 'Method', independentRootCause: 'method' })).toEqual([]);
    });
});

describe('evaluateStops — outside scope', () => {
    it('reports no precedent without blocking', () => {
        const stops = run({}, { precedents: { count: 0, basis: 'đã xét 36 hồ sơ' } });
        expect(rules(stops)).toEqual(['outside-scope:no-precedent:D4']);
        expect(stops[0]).toMatchObject({ blocking: false, facts: ['đã xét 36 hồ sơ'] });
    });
});

describe('evaluateStops — exceeds authority', () => {
    const actions = (step: string, action: string) => run({}, { stepActions: { [step]: [action] } });

    it('returning equipment to service needs a Manager', () => {
        const stops = actions('D3', 'Đưa máy vào sử dụng trở lại sau khi khởi động lại');
        expect(rules(stops)).toEqual(['exceeds-authority:return-to-service:D3']);
        expect(stops[0].requiredRole).toBe('Manager');
    });

    it('a statement that it is NOT returned to service does not stop', () => {
        expect(actions('D3', 'Không đưa máy vào sử dụng trở lại khi chưa có biên bản kiểm tra')).toEqual([]);
    });

    it('bypassing a safety function needs a Manager', () => {
        expect(rules(actions('D3', 'Tắt cảnh báo nhiệt độ để tiếp tục chạy')))
            .toContain('exceeds-authority:safety-bypass:D3');
    });

    it('changing a controlled procedure needs Quality; D5 is gated at D7', () => {
        expect(rules(actions('D7', 'Cập nhật quy trình thao tác chuẩn về bàn giao ca')))
            .toEqual(['exceeds-authority:controlled-sop-change:D7']);
        expect(rules(actions('D5', 'Cập nhật SOP bảo trì'))).toEqual(['exceeds-authority:controlled-sop-change:D7']);
    });

    it('an ordinary containment action does not stop', () => {
        expect(actions('D3', 'Chuyển mẫu đang chờ sang máy dự phòng')).toEqual([]);
    });
});

describe('helpers', () => {
    it('primaryStopType ranks facts over scope over authority', () => {
        const stops = run({ observations: [] }, { precedents: { count: 0 }, stepActions: { D7: ['Cập nhật SOP'] } });
        expect(primaryStopType(stops)).toBe('unverified-facts');
        expect(primaryStopType([])).toBeNull();
    });

    it('a stop id is stable for the same facts and changes when the facts change', () => {
        const one = run({ observations: [] });
        expect(run({ observations: [] }).map((s) => s.id)).toEqual(one.map((s) => s.id));
        const conflict = (second: string) => run({ observations: [obs('O1', 'stoppedAt', at('08:05')), obs('O3', 'stoppedAt', at(second))] })[0].id;
        expect(conflict('08:15')).not.toBe(conflict('08:25'));
    });
});
