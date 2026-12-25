/**
 * What the server owns on an incident: its number, whether a reading has been
 * confirmed, and every derived time. A client supplies readings, nothing else.
 */

import { computeTimeline, FIELD_LABEL, OBSERVED_FIELDS, type ObservedField } from '../../../../shared/incident-timeline';
import { timeColumns } from '../eightd/eightDRepository';
import { allocateNumber } from '../numberRange';
import { buildIncidentPayload } from '../incidentPayload';
import type { IncidentPayload, Observation } from '../eightd/types';

export const INCIDENTS = 'cnma.proresolve.Incidents';
const SOURCES = 'cnma.proresolve.IncidentSources';
const OBSERVATIONS = 'cnma.proresolve.IncidentObservations';
const CHECKS = 'cnma.proresolve.IncidentChecks';
const HOSPITALS = 'cnma.proresolve.Hospitals';
const REPORTS = 'cnma.proresolve.Reports';
const HISTORICAL_CASES = 'cnma.proresolve.HistoricalCases';

/** Columns a client may never write. */
export const SERVER_OWNED = [
    'incidentId', 'status', 'stoppedAt', 'detectedAt', 'reportedAt', 'restoredAt', 'downtimeMinutes',
    'closedAt', 'completionDate',
] as const;

const fail = (code: number, message: string) => Object.assign(new Error(message), { code });

/**
 * A submitted observation is only a reading. Confirmation and re-labelling are
 * recorded by `resolveTimelineConflict`, so whatever a client claims is dropped.
 */
export function asRecorded<T extends object>(observations: readonly T[] | null | undefined) {
    return (Array.isArray(observations) ? observations : []).map((o) => ({
        ...o,
        status: 'recorded' as const,
        originalField: null,
        confirmedBy: null,
        confirmedAt: null,
    }));
}

/** A reading of an unknown field would be silently ignored by the timeline. */
export function unknownObservationField(observations: unknown): string | null {
    if (!Array.isArray(observations)) return null;
    const bad = observations.find((o) => !(OBSERVED_FIELDS as readonly string[]).includes(o?.field));
    return bad ? `Trường quan sát "${bad?.field ?? ''}" không hợp lệ (chỉ ${OBSERVED_FIELDS.join(', ')}).` : null;
}

export function derivedTimes(observations: readonly Observation[] | null | undefined) {
    return timeColumns({ timeline: computeTimeline(observations) });
}

/** `IncidentPayload` → one deep `Incidents` row; the inverse of `buildIncidentPayload`. */
export function incidentRowFromPayload(p: IncidentPayload) {
    const observations = asRecorded(p.observations);
    return {
        incidentId: p.incidentId,
        status: 'InProcess',
        symptomShortText: p.symptomShortText || null,
        description: p.description ?? null,
        incidentTypeCode: p.incidentType?.code ?? null,
        incidentTypeText: p.incidentType?.text ?? null,
        severity: p.severity ?? null,
        hospitalId: p.hospital?.hospitalId ?? null,
        departmentId: p.department?.departmentId ?? null,
        departmentName: p.department?.name ?? null,
        equipmentId: p.equipment?.equipmentId ?? null,
        equipmentName: p.equipment?.name ?? null,
        equipmentClass: p.equipment?.equipmentClass ?? null,
        equipmentModel: p.equipment?.model ?? null,
        location: p.equipment?.location ?? null,
        errorCode: p.errorCode ?? null,
        operationalImpact: p.operationalImpact?.description ?? null,
        affectedCount: Number.isInteger(p.operationalImpact?.affectedCount) ? p.operationalImpact!.affectedCount : null,
        affectedUnit: p.operationalImpact?.affectedUnit ?? null,
        foundDate: /^\d{4}-\d{2}-\d{2}$/.test(String(p.foundDate ?? '')) ? p.foundDate : null,
        reportedBy: p.responsibility?.reportedBy ?? null,
        coordinator: p.responsibility?.coordinator ?? null,
        responsibleRole: p.responsibility?.departmentRep ?? null,
        referenceNumber: p.referenceNumber ?? null,
        ...derivedTimes(observations as Observation[]),
        sources: (p.sources ?? []).map(({ sourceId, kind, title, text, origin, recordedBy }) =>
            ({ sourceId, kind, title, text, origin: origin || 'import', recordedBy: recordedBy ?? null })),
        observations: observations.map((o) => ({
            observationId: o.observationId, sourceId: o.sourceId, field: o.field, value: o.value,
            locator: o.locator ?? null, note: o.note ?? null, status: o.status,
        })),
        checks: (p.checks ?? []).map((c, i) => ({
            lineNo: i + 1, checkItem: c.checkItem, reading: c.reading ?? null,
            lowerLimit: c.lowerLimit ?? null, upperLimit: c.upperLimit ?? null,
            uom: c.uom ?? null, result: c.result || null, equipmentId: c.equipmentId ?? null,
        })),
    };
}

/** A new number that no incident, report or closed case already carries. */
export async function allocateIncidentId(tx: any): Promise<string> {
    return allocateNumber(tx, 'INCIDENT', (code) => isIncidentIdUsed(tx, code));
}

export async function isIncidentIdUsed(tx: any, incidentId: string): Promise<boolean> {
    for (const entity of [INCIDENTS, REPORTS, HISTORICAL_CASES]) {
        if (await tx.run(SELECT.one.from(entity).columns('ID').where({ incidentId }))) return true;
    }
    return false;
}

/**
 * A pasted payload only creates new incidents. Reusing a known number would
 * investigate the pasted facts instead of the recorded ones, so it is refused.
 */
export async function refuseKnownIncident(tx: any, given: string): Promise<void> {
    if (!given) return;
    for (const where of [{ incidentId: given }, { sourceIncidentId: given }]) {
        if (await tx.run(SELECT.one.from(REPORTS).columns('ID').where(where))) {
            throw fail(409, `Sự cố ${given} đã có hồ sơ 8D.`);
        }
    }
    if (await tx.run(SELECT.one.from(HISTORICAL_CASES).columns('ID').where({ incidentId: given }))) {
        throw fail(409, `Mã ${given} thuộc một hồ sơ đã đóng trong kho. Bỏ trống incidentId để tạo sự cố mới.`);
    }
    if (await tx.run(SELECT.one.from(INCIDENTS).columns('ID').where({ incidentId: given }))) {
        throw fail(409, `Sự cố ${given} đã được ghi nhận. Mở sự cố để bắt đầu 8D, hoặc bỏ trống incidentId để tạo sự cố mới.`);
    }
}

/** `key` is the technical UUID or the business number. */
export async function findIncident(tx: any, key: string): Promise<Record<string, any> | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key);
    return (await tx.run(SELECT.one.from(INCIDENTS).where(isUuid ? { ID: key } : { incidentId: key }))) ?? null;
}

/** The stored incident as the analysis payload. */
export async function loadIncidentPayload(tx: any, incident: Record<string, any>): Promise<IncidentPayload> {
    const of = (entity: string) => tx.run(SELECT.from(entity).where({ incident_ID: incident.ID }));
    const sources = await of(SOURCES);
    const observations = await of(OBSERVATIONS);
    const checks = await of(CHECKS);
    const hospital = incident.hospitalId
        ? await tx.run(SELECT.one.from(HOSPITALS).columns('name').where({ hospitalId: incident.hospitalId }))
        : null;
    return buildIncidentPayload(incident, sources ?? [], observations ?? [], checks ?? [], hospital?.name);
}

/** Instants compare by value only when both name their zone; anything else must match as text. */
const reading = (value: unknown) => {
    const text = String(value ?? '').trim();
    return /^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/i.test(text) ? String(Date.parse(text)) : text.toUpperCase();
};

/** The field with disagreeing readings that would lose one of them, or null. */
export function droppedConflict(stored: Observation[], next: Array<{ field?: unknown; value?: unknown }>): ObservedField | null {
    const kept = new Set(next.map((o) => `${o.field}|${reading(o.value)}`));
    const recorded = stored.filter((o) => o.status !== 'rejected');
    const lost = recorded.find((o) => !kept.has(`${o.field}|${reading(o.value)}`)
        && new Set(recorded.filter((x) => x.field === o.field).map((x) => reading(x.value))).size > 1);
    return (lost?.field as ObservedField | undefined) ?? null;
}

/** Server-side rules for POST/PATCH/PUT on `Incidents`. Mutates `data` in place. */
export async function prepareNewIncident(tx: any, data: Record<string, any>): Promise<void> {
    const problem = unknownObservationField(data.observations);
    if (problem) throw fail(400, problem);
    for (const field of SERVER_OWNED) delete data[field];
    data.observations = asRecorded(data.observations);
    Object.assign(data, derivedTimes(data.observations), { status: 'Open', incidentId: await allocateIncidentId(tx) });
}

export async function prepareIncidentChange(tx: any, data: Record<string, any>): Promise<void> {
    const row = await tx.run(SELECT.one.from(INCIDENTS).columns('ID', ...SERVER_OWNED).where({ ID: data.ID }));
    if (!row) return; // CAP answers 404
    if (row.status === 'Completed') throw fail(409, 'Sự cố đã hoàn tất, không sửa được.');
    if (await tx.run(SELECT.one.from(REPORTS).columns('ID').where({ sourceIncidentId: row.incidentId }))) {
        throw fail(409, 'Sự cố đã có hồ sơ 8D. Mốc thời gian chỉ sửa trên trục thời gian của hồ sơ; các dữ kiện khác giữ nguyên.');
    }
    const problem = unknownObservationField(data.observations);
    if (problem) throw fail(400, problem);
    // Put the stored values back rather than deleting the keys: PUT would null them.
    for (const field of SERVER_OWNED) data[field] = row[field];
    if (data.observations !== undefined) {
        const stored = await tx.run(SELECT.from(OBSERVATIONS).where({ incident_ID: data.ID }));
        const dropped = droppedConflict(stored ?? [], data.observations ?? []);
        if (dropped) {
            throw fail(409, `Các nguồn đang mâu thuẫn về “${FIELD_LABEL[dropped]}”. Mở 8D và xác nhận kèm căn cứ, không xóa hay sửa số đo.`);
        }
        data.observations = asRecorded(data.observations);
        Object.assign(data, derivedTimes(data.observations));
    }
}

