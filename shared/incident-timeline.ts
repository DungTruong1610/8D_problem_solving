/**
 * The only place that decides what time something happened and how long the
 * equipment was down. Pure code: no model, no database. Server and UI share it.
 *
 * Rule: when sources disagree, no value is chosen. A person resolves it.
 */

export const TIME_FIELDS = ['stoppedAt', 'detectedAt', 'reportedAt', 'restoredAt'] as const;
export type TimeField = (typeof TIME_FIELDS)[number];
export const OBSERVED_FIELDS = [...TIME_FIELDS, 'equipmentId'] as const;
export type ObservedField = (typeof OBSERVED_FIELDS)[number];

export const FIELD_LABEL: Record<ObservedField, string> = {
    stoppedAt: 'Thời điểm thiết bị ngừng',
    detectedAt: 'Thời điểm phát hiện',
    reportedAt: 'Thời điểm báo cáo',
    restoredAt: 'Thời điểm khôi phục',
    equipmentId: 'Mã thiết bị',
};

export interface Observation {
    observationId: string;
    sourceId: string;
    field: ObservedField;
    /** Set when a person re-labelled the value to another field. */
    originalField?: ObservedField | null;
    value: string;
    locator?: string | null;
    status?: 'recorded' | 'confirmed' | 'rejected' | null;
    note?: string | null;
    confirmedBy?: string | null;
    confirmedAt?: string | null;
}

export interface FieldState {
    field: ObservedField;
    /** recorded: one unconfirmed value · confirmed: a person settled it */
    state: 'missing' | 'recorded' | 'confirmed' | 'conflict' | 'invalid';
    /** Null unless the state is recorded or confirmed. */
    value: string | null;
    candidates: Observation[];
}

export type DowntimeReason = 'missing-stop' | 'missing-restore' | 'conflict' | 'invalid-value' | 'restore-before-stop';

export interface Timeline {
    fields: Record<ObservedField, FieldState>;
    /** Whole minutes from stop to restore. Null when it cannot be known. */
    downtimeMinutes: number | null;
    downtimeReason: DowntimeReason | null;
    /** True only when both ends were confirmed by a person. */
    downtimeConfirmed: boolean;
    conflicts: ObservedField[];
    warnings: string[];
}

/** ISO 8601 with an explicit offset; a time without a zone is not a fact. */
const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

export function parseInstant(value: unknown): number | null {
    const s = typeof value === 'string' ? value.trim() : '';
    if (!ISO_WITH_ZONE.test(s)) return null;
    const ms = Date.parse(s);
    if (!Number.isFinite(ms)) return null;
    // Date.parse rolls 2026-02-30 over into March; reject instead.
    const [y, m, d] = s.slice(0, 10).split('-').map(Number);
    const day = new Date(Date.UTC(y, m - 1, d));
    return day.getUTCMonth() === m - 1 && day.getUTCDate() === d ? ms : null;
}

const isTimeField = (f: ObservedField): f is TimeField => (TIME_FIELDS as readonly string[]).includes(f);

/** Two spellings of the same instant (or the same equipment code) must compare equal. */
function key(field: ObservedField, value: string): string | null {
    if (!isTimeField(field)) return value.trim().toUpperCase() || null;
    const ms = parseInstant(value);
    return ms === null ? null : String(Math.floor(ms / 60_000));
}

function fieldState(field: ObservedField, observations: readonly Observation[]): FieldState {
    const candidates = observations.filter((o) => o.field === field && o.status !== 'rejected' && String(o.value ?? '').trim());
    if (candidates.length === 0) return { field, state: 'missing', value: null, candidates };

    const confirmed = candidates.filter((o) => o.status === 'confirmed');
    const deciding = confirmed.length ? confirmed : candidates;
    const keys = deciding.map((o) => key(field, o.value));
    if (keys.some((k) => k === null)) return { field, state: 'invalid', value: null, candidates };
    // A later recorded value that contradicts a confirmed one re-opens the question.
    const all = new Set(candidates.map((o) => key(field, o.value)));
    const unsettled = confirmed.length
        ? candidates.some((o) => o.status !== 'confirmed' && key(field, o.value) !== keys[0])
        : false;
    if (new Set(keys).size > 1 || unsettled || (!confirmed.length && all.size > 1)) {
        return { field, state: 'conflict', value: null, candidates };
    }
    return { field, state: confirmed.length ? 'confirmed' : 'recorded', value: deciding[0].value.trim(), candidates };
}

export function computeTimeline(observations: readonly Observation[] | null | undefined): Timeline {
    const list = Array.isArray(observations) ? observations : [];
    const fields = Object.fromEntries(OBSERVED_FIELDS.map((f) => [f, fieldState(f, list)])) as Record<ObservedField, FieldState>;
    const conflicts = OBSERVED_FIELDS.filter((f) => fields[f].state === 'conflict');
    const warnings: string[] = [];

    const at = (f: TimeField) => (fields[f].value === null ? null : parseInstant(fields[f].value));
    const stop = at('stoppedAt');
    const restore = at('restoredAt');
    const report = at('reportedAt');
    const detect = at('detectedAt');

    let downtimeReason: DowntimeReason | null = null;
    const ends = [fields.stoppedAt, fields.restoredAt];
    if (ends.some((f) => f.state === 'conflict')) downtimeReason = 'conflict';
    else if (ends.some((f) => f.state === 'invalid')) downtimeReason = 'invalid-value';
    else if (stop === null) downtimeReason = 'missing-stop';
    else if (restore === null) downtimeReason = 'missing-restore';
    else if (restore < stop) downtimeReason = 'restore-before-stop';

    const downtimeMinutes = downtimeReason === null ? Math.round((restore! - stop!) / 60_000) : null;
    if (stop !== null && report !== null && report < stop) warnings.push('Thời điểm báo cáo sớm hơn thời điểm ngừng.');
    if (stop !== null && detect !== null && detect < stop) warnings.push('Thời điểm phát hiện sớm hơn thời điểm ngừng.');
    if (downtimeReason === 'restore-before-stop') warnings.push('Thời điểm khôi phục sớm hơn thời điểm ngừng.');

    return {
        fields,
        downtimeMinutes,
        downtimeReason,
        downtimeConfirmed: downtimeMinutes !== null && ends.every((f) => f.state === 'confirmed'),
        conflicts,
        warnings,
    };
}

export interface Resolution {
    field: ObservedField;
    /** The observation accepted as the value of `field`. */
    observationId: string;
    /** Other observations that are true, but of another field (e.g. the report time). */
    relabel?: { observationId: string; field: ObservedField }[];
    note: string;
    actor: string;
    at: string;
}

/**
 * Returns a new list; nothing is deleted. Throws on a request that does not make
 * sense, so the server never stores a half-applied resolution.
 */
export function applyResolution(observations: readonly Observation[], r: Resolution): Observation[] {
    if (!r.note?.trim()) throw new Error('Cần ghi căn cứ khi xác nhận hoặc đổi loại một mốc.');
    const chosen = observations.find((o) => o.observationId === r.observationId);
    if (!chosen || chosen.field !== r.field) throw new Error(`Không có quan sát ${r.observationId} cho trường ${r.field}.`);
    if (chosen.status === 'rejected') throw new Error(`Quan sát ${r.observationId} đã bị loại.`);
    const relabel = new Map((r.relabel ?? []).map((x) => [x.observationId, x.field]));
    for (const [id, field] of relabel) {
        if (id === r.observationId) throw new Error('Không thể vừa chọn vừa đổi loại cùng một quan sát.');
        if (!observations.some((o) => o.observationId === id)) throw new Error(`Không có quan sát ${id}.`);
        if (!(OBSERVED_FIELDS as readonly string[]).includes(field)) throw new Error(`Trường ${field} không hợp lệ.`);
        if (field === r.field) throw new Error('Đổi loại sang chính trường đang xử lý là vô nghĩa.');
    }
    const stamp = { note: r.note.trim(), confirmedBy: r.actor, confirmedAt: r.at };
    const chosenKey = key(r.field, chosen.value);
    return observations.map((o) => {
        if (o.observationId === r.observationId) return { ...o, ...stamp, status: 'confirmed' as const };
        const target = relabel.get(o.observationId);
        if (target) return { ...o, ...stamp, field: target, originalField: o.originalField ?? o.field, status: 'confirmed' as const };
        if (o.field !== r.field || o.status === 'rejected') return o;
        const same = key(r.field, o.value) === chosenKey;
        return { ...o, ...stamp, status: same ? ('confirmed' as const) : ('rejected' as const) };
    });
}

/** Calendar date in hospital time (UTC+7). The server may run in UTC. */
export const hospitalDate = (at: string | number | Date = Date.now()): string =>
    new Date(new Date(at).getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

/** `2026-11-05T10:15:00+07:00` → `10:15 05/11/2026`, in the offset it was written in. Other text passes through. */
export const readableInstant = (value: unknown): string =>
    String(value ?? '').trim().replace(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}).*$/, '$4 $3/$2/$1');
