/**
 * Đề xuất bảo trì phòng ngừa — sáu ca bắt buộc của tính năng.
 *
 * Mỗi ca khoá một luật của Master Idea: đi sâu chứ không đi ngang, không bịa số,
 * từ chối trung thực, chỉ đề xuất trên D4 đã duyệt.
 */

import {
    applyDecision,
    buildMaintenancePlan,
    carryDecisions,
    classifyControl,
    extractInterval,
    groupMaintenanceHistory,
    normalizeRootCause,
    recurrenceIntervals,
    type PlanInput,
} from '../maintenance/rules';

/** D4 dạng payload hồ sơ: Man = N, Machine = Y, why sâu nhất là nguyên nhân hệ thống. */
const pumpD4 = {
    causesIshikawa: [
        { category: 'Man', description: 'KTV thao tác đúng trình tự', metricValue: null, isRootCause: 'N' },
        {
            category: 'Machine',
            description: 'Ống bơm rửa đã chạy 2.400 giờ so với giới hạn thay thế 2.000 giờ',
            metricValue: '2.400/2.000 giờ',
            isRootCause: 'Y',
        },
    ],
    fiveWhyChain: [
        { stepNo: 1, question: 'Vì sao dừng?', answer: 'Áp suất rửa thấp 0,8 bar', evidenceCitation: 'checks#1' },
        { stepNo: 2, question: 'Vì sao thấp?', answer: 'Ống bơm chai cứng sau thời gian dài', evidenceCitation: 'nhật ký' },
        { stepNo: 3, question: 'Vì sao không thay?', answer: 'Giờ chạy của ống bơm không được ghi trong kế hoạch bảo trì', evidenceCitation: 'hồ sơ bảo trì' },
    ],
};

const plan = (overrides: Partial<PlanInput>): PlanInput => ({
    incidentId: 'INC-1',
    incidentTypeCode: 'EQ-DOWNTIME',
    equipmentClass: 'chemistry-analyzer',
    foundDate: '2026-10-01',
    d4Approved: true,
    d4Result: pumpD4,
    recordedRootCauseCategory: null,
    history: [],
    ...overrides,
});

describe('maintenance rules', () => {
    it('Machine root cause with "2.400/2.000 giờ" → preventive maintenance, limit 2000 giờ', () => {
        const result = buildMaintenancePlan(plan({}));
        expect(result.refusal).toBeNull();
        expect(result.proposals).toHaveLength(1);
        const [p] = result.proposals;
        expect(p.controlType).toBe('preventive-maintenance');
        expect(p.interval).toMatchObject({ limit: 2000, actual: 2400, unit: 'giờ' });
        expect(p.whyStepUsed).toBe(3);
        expect(p.sourceCaseIds).toEqual(['INC-1']);
        expect(result.stops).toEqual([]);
    });

    it('Man on the surface, deepest why is a system cause → classified on the deepest why', () => {
        const rc = normalizeRootCause({
            rootCause: {
                ishikawaBoard: [{ category: 'Man', finding: 'KTV bỏ qua bước kiểm tra nhiệt độ', isRootCause: true }],
                fiveWhy: [
                    { step: 1, why: 'Vì sao hỏng?', answer: 'KTV không ghi nhiệt độ', evidence: 'sổ trực' },
                    { step: 2, why: 'Vì sao không ghi?', answer: 'KTV mới và bỏ sót', evidence: 'phân công' },
                    { step: 3, why: 'Vì sao không phát hiện?', answer: 'Nhiệt kế không có lịch hiệu chuẩn và đọc lệch', evidence: 'biên bản' },
                ],
            },
        });
        const cls = classifyControl(rc);
        expect(cls.category).toBe('Measurement');
        expect(cls.controlType).toBe('calibration');
        expect(cls.whyStepUsed).toBe(3);
    });

    it('no parseable number → interval null + unverified-facts stop', () => {
        const d4 = {
            causesIshikawa: [{ category: 'Machine', description: 'Bạc đạn rotor mòn', metricValue: '0,32 mm', isRootCause: 'Y' }],
            fiveWhyChain: [{ stepNo: 1, answer: 'Bạc đạn chưa có trong kế hoạch bảo trì', evidenceCitation: 'nhật ký' }],
        };
        const result = buildMaintenancePlan(plan({ d4Result: d4 }));
        expect(result.proposals[0].controlType).toBe('preventive-maintenance');
        expect(result.proposals[0].interval).toBeNull();
        expect(result.stops.map((s) => s.type)).toEqual(['unverified-facts']);
        expect(extractInterval(['0,32 mm', 'Bạc đạn rotor mòn'])).toBeNull();
        expect(extractInterval('Bảo trì định kỳ 6 tháng')).toMatchObject({ limit: 6, unit: 'tháng', actual: null });
    });

    it('no controllable why → outside-scope, only "increase inspection frequency", interval null', () => {
        const d4 = {
            causesIshikawa: [{ category: 'Environment', description: 'Phòng bị ngập', isRootCause: 'Y' }],
            fiveWhyChain: [
                { stepNo: 1, answer: 'Bo mạch ẩm sau lũ lụt', evidenceCitation: 'biên bản' },
                { stepNo: 2, answer: 'Bão gây mất điện lưới ba ngày', evidenceCitation: 'thông báo điện lực' },
            ],
        };
        const result = buildMaintenancePlan(plan({ d4Result: d4 }));
        expect(result.stops.map((s) => s.type)).toEqual(['outside-scope']);
        expect(result.proposals).toHaveLength(1);
        expect(result.proposals[0].controlType).toBe('inspection-frequency');
        expect(result.proposals[0].interval).toBeNull();
        expect(result.proposals[0].sourceCaseIds.length).toBeGreaterThan(0);
    });

    it('recurrence gaps for 3 dates with the action date in the middle → before/after day gaps', () => {
        const r = recurrenceIntervals(['2026-03-12', '2026-01-01', '2026-01-11'], '2026-02-01');
        expect(r.dates).toEqual(['2026-01-01', '2026-01-11', '2026-03-12']);
        expect(r.before).toEqual([10]);
        expect(r.after).toEqual([60]);
    });

    it('D4 not approved → refusal, no proposals', () => {
        const result = buildMaintenancePlan(plan({ d4Approved: false }));
        expect(result.refusal).toMatch(/D4/);
        expect(result.proposals).toEqual([]);
    });

    it('cites closed same-type cases only when they share the root-cause category', () => {
        const result = buildMaintenancePlan(plan({
            history: [
                { incidentId: 'INC-A', foundDate: '2026-06-01', completionDate: '2026-06-20', rootCauseCategory: 'Machine', preventiveActions: ['Ghi giờ chạy ống bơm'] },
                { incidentId: 'INC-B', foundDate: '2026-07-01', completionDate: '2026-07-20', rootCauseCategory: 'Method', preventiveActions: [] },
            ],
        }));
        expect(result.proposals[0].sourceCaseIds).toEqual(['INC-1', 'INC-A']);
        expect(result.intervals.actionDate).toBe('2026-07-20');
        expect(result.intervals.after).toEqual([92]);
    });

    describe('groupMaintenanceHistory', () => {
        const proposal = (id: string, status: 'Proposed' | 'Approved' | 'Rejected', decidedAt: string | null) => ({
            id, controlType: 'preventive-maintenance', task: `task ${id}`, interval: null, owner: null,
            rootCauseCategory: 'Machine', whyStepUsed: 1, sourceCaseIds: ['8D-X'], status, decidedBy: 'qe', decidedAt,
        });
        const report = (ID: string, incidentTypeCode: string, equipmentClass: string, foundDate: string, proposals: unknown[]) => ({
            ID, incidentId: `INC-${ID}`, incidentTypeCode, incidentTypeText: `text ${incidentTypeCode}`, equipmentClass, foundDate,
            plan: { proposals },
        });

        it('groups approved proposals by incident type and drops Proposed / Rejected ones', () => {
            const groups = groupMaintenanceHistory([
                report('1', 'DEF-A', 'WC-1', '2026-01-01', [proposal('a', 'Approved', '2026-02-01'), proposal('b', 'Rejected', '2026-02-02'), proposal('c', 'Proposed', null)]),
                report('2', 'DEF-A', 'WC-1', '2026-03-01', [proposal('d', 'Approved', '2026-04-01')]),
                report('3', 'DEF-B', 'WC-2', '2026-01-05', [proposal('e', 'Rejected', '2026-02-05')]),
            ], []);
            expect(groups).toHaveLength(1);
            expect(groups[0]).toMatchObject({ incidentTypeCode: 'DEF-A', equipmentClass: 'WC-1', occurrenceCount: 2, latestGapDays: 59 });
            expect(groups[0].proposals.map((p) => p.id)).toEqual(['d', 'a']);
            expect(groups[0].proposals[0].reportID).toBe('2');
        });

        it('latestGapDays is null with fewer than 2 occurrences; closed cases count, duplicates do not', () => {
            const [single] = groupMaintenanceHistory([report('1', 'DEF-A', 'WC-1', '2026-01-01', [proposal('a', 'Approved', '2026-02-01')])], []);
            expect(single.occurrenceCount).toBe(1);
            expect(single.latestGapDays).toBeNull();

            const [withLibrary] = groupMaintenanceHistory(
                [report('1', 'DEF-A', 'WC-1', '2026-03-01', [proposal('a', 'Approved', '2026-04-01')])],
                [
                    { incidentId: 'INC-1', incidentTypeCode: 'DEF-A', equipmentClass: 'WC-1', foundDate: '2026-03-01' },
                    { incidentId: 'INC-OLD', incidentTypeCode: 'DEF-A', equipmentClass: 'WC-1', foundDate: '2026-02-19' },
                    { incidentId: 'INC-OTHER', incidentTypeCode: 'DEF-A', equipmentClass: 'WC-9', foundDate: '2026-02-01' },
                ],
            );
            expect(withLibrary.occurrenceCount).toBe(2);
            expect(withLibrary.latestGapDays).toBe(10);
        });

        it('sorts groups by their most recent approval, newest first', () => {
            const groups = groupMaintenanceHistory([
                report('1', 'DEF-OLD', 'WC-1', '2026-01-01', [proposal('a', 'Approved', '2026-02-01')]),
                report('2', 'DEF-NEW', 'WC-1', '2026-01-01', [proposal('b', 'Approved', '2026-05-01')]),
            ], []);
            expect(groups.map((g) => g.incidentTypeCode)).toEqual(['DEF-NEW', 'DEF-OLD']);
        });
    });

    it('decisions survive regeneration and carry the server-side actor', () => {
        const first = buildMaintenancePlan(plan({}));
        const { plan: decided, proposal } = applyDecision(first, first.proposals[0].id, 'approve', 'ok', 'alice', '2026-10-02T00:00:00Z');
        expect(proposal).toMatchObject({ status: 'Approved', decidedBy: 'alice', note: 'ok' });
        const again = carryDecisions(decided, buildMaintenancePlan(plan({})));
        expect(again.proposals[0].status).toBe('Approved');
        expect(() => applyDecision(first, 'nope', 'reject', null, 'alice')).toThrow(/Không tìm thấy/);
    });
});
