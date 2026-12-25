import { applyResolution, computeTimeline, parseInstant, type Observation, hospitalDate, readableInstant } from '../../../../../shared/incident-timeline';

const obs = (observationId: string, field: Observation['field'], value: string, extra: Partial<Observation> = {}): Observation => ({
    observationId, sourceId: `S-${observationId}`, field, value, status: 'recorded', ...extra,
});
const at = (hhmm: string) => `2026-12-20T${hhmm}:00+07:00`;

// Demo B: handover note says 08:15, device log says 08:05.
const conflicting = [
    obs('O1', 'stoppedAt', at('08:15')),
    obs('O2', 'stoppedAt', at('08:05')),
    obs('O3', 'restoredAt', at('08:47')),
];

describe('computeTimeline', () => {
    it('computes 42 minutes from 08:05 to 08:47', () => {
        const t = computeTimeline([conflicting[1], conflicting[2]]);
        expect(t.downtimeMinutes).toBe(42);
        expect(t.downtimeConfirmed).toBe(false);
    });

    it('does not choose between disagreeing sources', () => {
        const t = computeTimeline(conflicting);
        expect(t.conflicts).toEqual(['stoppedAt']);
        expect(t.fields.stoppedAt.value).toBeNull();
        expect(t.fields.stoppedAt.candidates).toHaveLength(2);
        expect(t.downtimeMinutes).toBeNull();
        expect(t.downtimeReason).toBe('conflict');
    });

    it('treats two spellings of one instant as agreement', () => {
        const t = computeTimeline([obs('A', 'stoppedAt', at('08:05')), obs('B', 'stoppedAt', '2026-12-20T01:05:00Z')]);
        expect(t.fields.stoppedAt.state).toBe('recorded');
    });

    it('keeps unknown as unknown, never zero', () => {
        const t = computeTimeline([obs('A', 'stoppedAt', at('08:05'))]);
        expect(t.downtimeMinutes).toBeNull();
        expect(t.downtimeReason).toBe('missing-restore');
    });

    it('rejects impossible or zone-less timestamps', () => {
        expect(parseInstant('2026-02-30T08:00:00+07:00')).toBeNull();
        expect(parseInstant('2026-12-20T08:00:00')).toBeNull();
        expect(computeTimeline([obs('A', 'stoppedAt', '08h05')]).fields.stoppedAt.state).toBe('invalid');
    });

    it('does not report a negative downtime', () => {
        const t = computeTimeline([obs('A', 'stoppedAt', at('09:00')), obs('B', 'restoredAt', at('08:00'))]);
        expect(t.downtimeMinutes).toBeNull();
        expect(t.downtimeReason).toBe('restore-before-stop');
    });

    it('re-opens a settled field when a new source contradicts it', () => {
        const t = computeTimeline([obs('A', 'stoppedAt', at('08:05'), { status: 'confirmed' }), obs('B', 'stoppedAt', at('08:30'))]);
        expect(t.fields.stoppedAt.state).toBe('conflict');
    });
});

describe('applyResolution', () => {
    const base = { field: 'stoppedAt' as const, observationId: 'O2', actor: 'kysu', at: at('10:00'), note: 'Nhật ký máy ghi lỗi lúc 08:05' };

    it('confirms 08:05 as the stop and re-labels 08:15 as the report time', () => {
        const next = applyResolution(conflicting, { ...base, relabel: [{ observationId: 'O1', field: 'reportedAt' }] });
        const t = computeTimeline(next);
        expect(t.conflicts).toEqual([]);
        expect(t.fields.reportedAt.value).toBe(at('08:15'));
        expect(t.downtimeMinutes).toBe(42);
        expect(next.find((o) => o.observationId === 'O1')!.originalField).toBe('stoppedAt');
        expect(conflicting[0].status).toBe('recorded');
    });

    it('rejects the other value when it is not re-labelled, without deleting it', () => {
        const next = applyResolution(conflicting, base);
        expect(next).toHaveLength(3);
        expect(next.find((o) => o.observationId === 'O1')!.status).toBe('rejected');
    });

    it('requires a reason', () => {
        expect(() => applyResolution(conflicting, { ...base, note: '  ' })).toThrow();
    });

    it('refuses an observation of another field', () => {
        expect(() => applyResolution(conflicting, { ...base, observationId: 'O3' })).toThrow();
    });
});

describe('hospitalDate', () => {
    it('lấy ngày theo giờ Việt Nam, không theo UTC', () => {
        expect(hospitalDate('2026-12-25T18:44:00.000Z')).toBe('2026-12-26');
        expect(hospitalDate('2026-12-26T16:59:00.000Z')).toBe('2026-12-26');
    });
});

describe('readableInstant', () => {
    it('đổi mốc ISO sang giờ phút ngày theo múi giờ đã ghi, giữ nguyên chữ khác', () => {
        expect(readableInstant('2026-12-20T08:15:00+07:00')).toBe('08:15 20/12/2026');
        expect(readableInstant('LAB-A01')).toBe('LAB-A01');
    });
});
