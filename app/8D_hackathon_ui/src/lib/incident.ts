import type { IncidentPayload } from '../../../../srv/src/domain/eightd/types';

export interface SampleEntry {
    file: string;
    incidentId: string;
    symptom: string;
    department: string;
    equipment: string;
    investigated: boolean;
}

/** Trust boundary for typed/pasted JSON: reject what would only fail later on the server. */
export function parsePayload(text: string): IncidentPayload {
    let value: unknown;
    try {
        value = JSON.parse(text);
    } catch {
        throw new Error('Nội dung không phải JSON hợp lệ.');
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('JSON phải là một đối tượng sự cố (không phải danh sách).');
    }
    const p = value as IncidentPayload;
    if (typeof p.incidentId !== 'string' || !p.incidentId.trim()) throw new Error('Thiếu trường "incidentId".');
    if (typeof p.symptomShortText !== 'string' || !p.symptomShortText.trim()) {
        throw new Error('Thiếu trường "symptomShortText" (mô tả ngắn).');
    }
    for (const key of ['sources', 'observations', 'checks'] as const) {
        if (p[key] !== undefined && !Array.isArray(p[key])) throw new Error(`Trường "${key}" phải là danh sách.`);
    }
    return p;
}
