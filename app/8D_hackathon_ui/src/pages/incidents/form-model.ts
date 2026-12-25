import { parseInstant, TIME_FIELDS, type Observation, type TimeField } from '../../../../../shared/incident-timeline';
import { fromLocalInput, today, toLocalInput } from '@/lib/format';
import { INCIDENT_TYPE } from '@/lib/labels';
import type { Department, IncidentCheckRow, IncidentSource } from '@/lib/types';

export interface TimeRow {
    field: TimeField;
    /** `datetime-local` value in hospital time. */
    at: string;
    sourceId: string;
    locator: string;
}

export interface CheckForm {
    checkItem: string;
    reading: string;
    lowerLimit: string;
    upperLimit: string;
    uom: string;
    result: string;
}

export const emptyForm = () => ({
    symptomShortText: '', description: '', incidentTypeCode: '', severity: '', foundDate: today(),
    departmentId: '', equipmentId: '', equipmentName: '', equipmentClass: '', equipmentModel: '', location: '',
    errorCode: '', operationalImpact: '', affectedCount: '', affectedUnit: '',
    reportedBy: '', coordinator: '', referenceNumber: '',
    sources: [] as IncidentSource[],
    times: [] as TimeRow[],
    checks: [] as CheckForm[],
});
export type IncidentForm = ReturnType<typeof emptyForm>;

/** A time the reporter states directly still needs a source; it is created on save. */
export const DIRECT_SOURCE = 'S0';

export function nextSourceId(sources: IncidentSource[]): string {
    const used = sources.map((s) => Number(s.sourceId.slice(1)) || 0);
    return `S${Math.max(0, ...used) + 1}`;
}

export function toObservations(rows: TimeRow[]): Observation[] {
    return rows.filter((r) => r.at).map((r, i) => ({
        observationId: `O${i + 1}`,
        sourceId: r.sourceId,
        field: r.field,
        value: fromLocalInput(r.at),
        locator: r.locator,
        status: 'recorded',
    }));
}

export function validate(f: IncidentForm): Partial<Record<keyof IncidentForm, string>> {
    const errors: Partial<Record<keyof IncidentForm, string>> = {};
    if (!f.symptomShortText.trim()) errors.symptomShortText = 'Nhập mô tả ngắn của sự cố.';
    if (!f.severity) errors.severity = 'Chọn mức độ.';
    if (!f.departmentId) errors.departmentId = 'Chọn khoa/phòng.';
    if (!f.foundDate) errors.foundDate = 'Chọn ngày phát hiện.';
    else if (f.foundDate > today()) errors.foundDate = 'Ngày phát hiện không được ở tương lai.';
    if (f.affectedCount && !/^\d+$/.test(f.affectedCount)) errors.affectedCount = 'Số lượng là số nguyên không âm.';
    if (f.checks.some((c) => !c.checkItem.trim())) errors.checks = 'Mỗi dòng kiểm tra cần tên hạng mục.';
    else if (f.checks.some((c) => [c.lowerLimit, c.upperLimit].some((v) => v && !Number.isFinite(Number(v))))) {
        errors.checks = 'Giới hạn phải là số (dùng dấu chấm cho phần thập phân).';
    }
    return errors;
}

const num = (value: string) => (value.trim() === '' ? null : Number(value));

export function toPayload(f: IncidentForm, departments: Department[]) {
    const observations = toObservations(f.times);
    const sources = observations.some((o) => o.sourceId === DIRECT_SOURCE)
        ? [{ sourceId: DIRECT_SOURCE, kind: 'incident-slip', title: 'Người báo ghi nhận trực tiếp', text: f.symptomShortText, origin: 'manual' }, ...f.sources]
        : f.sources;
    return {
        symptomShortText: f.symptomShortText.trim(),
        description: f.description || null,
        incidentTypeCode: f.incidentTypeCode || null,
        incidentTypeText: INCIDENT_TYPE[f.incidentTypeCode] ?? null,
        severity: f.severity,
        foundDate: f.foundDate,
        hospitalId: 'HOSP-01',
        departmentId: f.departmentId,
        departmentName: departments.find((d) => d.departmentId === f.departmentId)?.name ?? null,
        equipmentId: f.equipmentId.trim() || null,
        equipmentName: f.equipmentName || null,
        equipmentClass: f.equipmentClass || null,
        equipmentModel: f.equipmentModel || null,
        location: f.location || null,
        errorCode: f.errorCode || null,
        operationalImpact: f.operationalImpact || null,
        affectedCount: num(f.affectedCount),
        affectedUnit: f.affectedUnit || null,
        reportedBy: f.reportedBy || null,
        coordinator: f.coordinator || null,
        referenceNumber: f.referenceNumber || null,
        sources: sources.map((s) => ({ sourceId: s.sourceId, kind: s.kind, title: s.title, text: s.text, origin: s.origin })),
        observations,
        checks: f.checks.map((c, i): IncidentCheckRow => ({
            lineNo: i + 1,
            checkItem: c.checkItem.trim(),
            reading: c.reading || null,
            lowerLimit: num(c.lowerLimit),
            upperLimit: num(c.upperLimit),
            uom: c.uom || null,
            result: c.result || null,
            equipmentId: f.equipmentId.trim() || null,
        })),
    };
}

/** A value proposed by OCR, waiting for the person to confirm or edit it. */
export interface Proposal {
    field: string;
    label: string;
    locator: string;
    raw: string;
    value: string;
    use: boolean;
}

export const timeFieldOf = (field: string): TimeField | null => {
    const name = field.replace(/^observations\./, '') as TimeField;
    return field.startsWith('observations.') && TIME_FIELDS.includes(name) ? name : null;
};

export function toProposals(fields: { field: string; value: string; locator?: string; label?: string }[]): Proposal[] {
    return fields.map((f) => {
        const time = timeFieldOf(f.field);
        const value = time ? (parseInstant(f.value) === null ? '' : toLocalInput(f.value)) : f.value;
        return { field: f.field, label: f.label || f.field, locator: f.locator ?? '', raw: f.value, value, use: Boolean(value) };
    });
}
