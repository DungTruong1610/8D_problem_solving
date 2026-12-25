/**
 * What only a person may write into a step's `resultJson`: the team, assigned
 * tasks, maintenance decisions, the effectiveness finding and the root cause
 * mark. A model draft can neither carry them nor erase them on a re-run.
 */

import { ISHIKAWA_CATEGORIES } from './types';

/** Keys a model never writes (the form schema has none of them). */
const PERSON_KEYS = [
    'team.assignedRoster', 'assignedActions', 'containment.assignedActions', 'corrective.assignedActions',
    'preventive.assignedActions', 'preventive.maintenancePlan', 'verification.effectiveness',
    'confirmedRootCategory', 'selectedRootCategory', 'ishikawaCustomFindings', 'whyChain',
    'rootCause.ishikawa', 'rootCause.whyChain', 'rootCause.customFindings', 'rootCause.statementOverride',
];
const MARK_KEYS = new Set(['confirmedRootCategory', 'rootCause.ishikawa']);
export const isRootCauseMarkKey = (fieldKey: string) => MARK_KEYS.has(fieldKey);

type Data = Record<string, any>;

function parse(raw: unknown): Data {
    if (raw && typeof raw === 'object') return raw as Data;
    try {
        const value = JSON.parse(String(raw ?? ''));
        return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch {
        return {};
    }
}

const valueAt = (data: Data, path: string) => path.split('.').reduce<any>((node, key) => node?.[key], data);

export const hasPersonInput = (resultJson: unknown): boolean => {
    const data = parse(resultJson);
    return PERSON_KEYS.some((key) => valueAt(data, key) !== undefined);
};

/** The category a person marked as root cause on D4, or null. */
export function personRootCause(d4Result: unknown): { category: string; finding: string; statement: string } | null {
    const data = parse(d4Result);
    const rows: Data[] = Array.isArray(data.rootCause?.ishikawa) ? data.rootCause.ishikawa : [];
    const marked = rows.filter((r) => r?.isRootCause === true);
    const chosen = String(data.confirmedRootCategory ?? '').trim()
        || (marked.length === 1 ? String(marked[0].category ?? '').trim() : '');
    if (!(ISHIKAWA_CATEGORIES as readonly string[]).includes(chosen)) return null;
    return {
        category: chosen,
        finding: String(rows.find((r) => r?.category === chosen)?.finding ?? '').trim(),
        statement: String(data.rootCause?.statementOverride ?? '').trim(),
    };
}

/** The draft a model produced, with person-only keys taken from the stored row instead. */
export function draftResultJson(draftJson: string, storedJson?: string | null): string {
    const draft = parse(draftJson);
    if (!Object.keys(draft).length) return draftJson;
    const stored = parse(storedJson);
    for (const path of PERSON_KEYS) {
        const [head, leaf] = path.split('.');
        const kept = valueAt(stored, path);
        if (!leaf) {
            delete draft[head];
            if (kept !== undefined) draft[head] = kept;
            continue;
        }
        if (draft[head]) delete draft[head][leaf];
        if (kept !== undefined) draft[head] = { ...draft[head], [leaf]: kept };
    }
    return JSON.stringify(draft);
}
