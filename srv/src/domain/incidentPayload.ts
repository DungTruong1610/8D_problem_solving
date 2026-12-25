/**
 * Builds the analysis payload from a recorded incident.
 *
 * Pure mapping between the rows of `db/schema/incidents.cds` and
 * `IncidentPayload`. Missing stays null: no default equipment, source or time.
 * The time columns on the incident are derived data and are not read here; the
 * timeline is recomputed from the observations.
 */

import type { IncidentPayload, IncidentSource, Observation } from './eightd/types';

type Cell = string | number | null | undefined;

export interface IncidentRow {
    incidentId?: Cell;
    status?: Cell;
    symptomShortText?: Cell;
    description?: Cell;
    incidentTypeCode?: Cell;
    incidentTypeText?: Cell;
    severity?: Cell;
    hospitalId?: Cell;
    departmentId?: Cell;
    departmentName?: Cell;
    equipmentId?: Cell;
    equipmentName?: Cell;
    equipmentClass?: Cell;
    equipmentModel?: Cell;
    errorCode?: Cell;
    location?: Cell;
    operationalImpact?: Cell;
    affectedCount?: Cell;
    affectedUnit?: Cell;
    foundDate?: Cell;
    completionDate?: Cell;
    reportedBy?: Cell;
    coordinator?: Cell;
    responsibleRole?: Cell;
    referenceNumber?: Cell;
}

export type SourceRow = { [K in keyof IncidentSource]?: Cell };
export type ObservationRow = { [K in keyof Observation]?: Cell };

export interface CheckRecordRow {
    lineNo?: Cell;
    checkItem?: Cell;
    reading?: Cell;
    lowerLimit?: Cell;
    upperLimit?: Cell;
    uom?: Cell;
    result?: Cell;
    equipmentId?: Cell;
}

const text = (v: Cell): string | null => (v == null ? '' : String(v).trim()) || null;

/** Decimal columns arrive as strings on some databases. */
const num = (v: Cell): number | null => {
    if (v == null || String(v).trim() === '') return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
};

const bySequence = (a: string | null, b: string | null) =>
    String(a ?? '').localeCompare(String(b ?? ''), 'en', { numeric: true });

export function buildIncidentPayload(
    incident: IncidentRow,
    sources: readonly SourceRow[] = [],
    observations: readonly ObservationRow[] = [],
    checks: readonly CheckRecordRow[] = [],
    hospitalName?: string | null,
): IncidentPayload {
    return {
        schemaVersion: 'hc-1',
        incidentId: text(incident.incidentId) ?? '',
        symptomShortText: text(incident.symptomShortText) ?? '',
        description: text(incident.description),
        // An incident under investigation is in process, whatever its row says.
        recordStatus: text(incident.status) === 'Completed' ? 'Completed' : 'In Process',
        severity: text(incident.severity),
        foundDate: text(incident.foundDate),
        completionDate: text(incident.completionDate),
        referenceNumber: text(incident.referenceNumber),
        hospital: { hospitalId: text(incident.hospitalId), name: text(hospitalName) },
        department: { departmentId: text(incident.departmentId), name: text(incident.departmentName) },
        equipment: {
            equipmentId: text(incident.equipmentId),
            name: text(incident.equipmentName),
            equipmentClass: text(incident.equipmentClass),
            model: text(incident.equipmentModel),
            location: text(incident.location),
        },
        incidentType: { code: text(incident.incidentTypeCode), text: text(incident.incidentTypeText) },
        errorCode: text(incident.errorCode),
        operationalImpact: {
            description: text(incident.operationalImpact),
            affectedCount: num(incident.affectedCount),
            affectedUnit: text(incident.affectedUnit),
        },
        sources: [...sources]
            .map((s) => ({
                sourceId: text(s.sourceId) ?? '',
                kind: text(s.kind) ?? 'other',
                title: text(s.title) ?? '',
                text: String(s.text ?? ''),
                origin: text(s.origin) ?? 'manual',
                recordedBy: text(s.recordedBy),
            }))
            .sort((a, b) => bySequence(a.sourceId, b.sourceId)),
        observations: [...observations]
            .map((o) => ({
                observationId: text(o.observationId) ?? '',
                sourceId: text(o.sourceId) ?? '',
                field: (text(o.field) ?? '') as Observation['field'],
                originalField: text(o.originalField) as Observation['originalField'],
                value: text(o.value) ?? '',
                locator: text(o.locator),
                status: (text(o.status) ?? 'recorded') as Observation['status'],
                note: text(o.note),
                confirmedBy: text(o.confirmedBy),
                confirmedAt: text(o.confirmedAt),
            }))
            .sort((a, b) => bySequence(a.observationId, b.observationId)),
        checks: [...checks]
            .sort((a, b) => (num(a.lineNo) ?? 0) - (num(b.lineNo) ?? 0))
            .filter((c) => text(c.checkItem))
            .map((c) => ({
                checkItem: text(c.checkItem)!,
                reading: text(c.reading),
                lowerLimit: num(c.lowerLimit),
                upperLimit: num(c.upperLimit),
                uom: text(c.uom),
                result: text(c.result) as 'Pass' | 'Fail' | null,
                equipmentId: text(c.equipmentId),
            })),
        responsibility: {
            reportedBy: text(incident.reportedBy),
            coordinator: text(incident.coordinator),
            departmentRep: text(incident.responsibleRole),
        },
    };
}
