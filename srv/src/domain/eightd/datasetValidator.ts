/**
 * Data quality report for an `IncidentPayload`.
 *
 * Only "this is not one incident" blocks. Everything else is a warning: an open
 * incident is incomplete by nature, and refusing it would refuse exactly the
 * cases that need help. What the model and the reader must know about missing or
 * conflicting data is written into `CaseContext.gaps` by the mapper.
 */

import { extractDeepCase, mapCase } from './caseMapper';

export interface ValidationIssue {
    constraintId: string;
    message: string;
    /** true = the pipeline stops. */
    blocking: boolean;
}

export function validateDataset(raw: unknown): ValidationIssue[] {
    const fatal = (message: string): ValidationIssue[] => [{ constraintId: 'SHAPE', message, blocking: true }];

    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fatal('Dữ liệu không phải một đối tượng JSON.');
    const legacy = raw as Record<string, unknown>;
    if (legacy.notifications || legacy.nested_case_view || legacy.notificationId !== undefined) {
        return fatal('Đây là định dạng của hệ thống sản xuất cũ, không được hỗ trợ. Hãy dùng IncidentPayload (hc-1).');
    }
    const payload = extractDeepCase(raw);
    if (!payload) return fatal('Dữ liệu không đúng cấu trúc hồ sơ sự cố (IncidentPayload), mỗi lần một sự cố.');
    const incidentId = String(payload.incidentId ?? '').trim();
    if (!incidentId) return fatal('Hồ sơ thiếu incidentId.');
    // Without a symptom there is nothing to investigate; everything else may be missing.
    if (!String(payload.symptomShortText ?? '').trim()) return fatal('Hồ sơ thiếu mô tả ngắn về hiện tượng (symptomShortText).');

    const issues: ValidationIssue[] = mapCase(raw).gaps.map((message) => ({
        constraintId: 'DATA-QUALITY', message, blocking: false,
    }));
    if (payload.schemaVersion && payload.schemaVersion !== 'hc-1') {
        issues.push({ constraintId: 'SCHEMA-VERSION', message: `schemaVersion "${payload.schemaVersion}" khác hc-1.`, blocking: false });
    }
    return issues.map((i) => ({ ...i, message: `${incidentId}: ${i.message}` }));
}

export function blockingIssues(issues: ValidationIssue[]): ValidationIssue[] {
    return issues.filter((i) => i.blocking);
}

export function qualityIssues(issues: ValidationIssue[]): ValidationIssue[] {
    return issues.filter((i) => !i.blocking);
}
