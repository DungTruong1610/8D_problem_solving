/**
 * The evidence the independent check (AI Referee) is allowed to see.
 *
 * Primary evidence only: documents, observations, the computed timeline, readings
 * and the interim actions. Everything that carries a conclusion is left out: the
 * recorded root cause, the 5-Why chain, the Ishikawa rows (their wording and
 * flags are conclusions), corrective and preventive actions, the risk link,
 * lessons learned and precedents. Built as a whitelist so that a field added to
 * `CaseContext` later does not slip in by default.
 *
 * A recorded answer can also be copied into a source document, so those strings
 * are masked, and `auditBlindEvidence` checks the result before every call.
 */

import type { ActionRow, CaseContext, CheckRow, HistoricalCheck, IncidentSource, Observation, Timeline } from './types';

export interface BlindEvidence {
    incidentId: string;
    header: Pick<CaseContext['header'],
    'symptomShortText' | 'description' | 'severity' | 'foundDate' | 'operationalImpact' | 'affectedCount' | 'affectedUnit'>;
    asset: CaseContext['asset'];
    sources: IncidentSource[];
    observations: Observation[];
    timeline: Timeline;
    checks: CheckRow[];
    historicalChecks?: HistoricalCheck[];
    containmentTaken: ActionRow[];
}

export const MASK = '[đã che]';

/** Short strings ("Đạt", "Bơm") would mask ordinary words. */
const MIN_SECRET_LENGTH = 12;

/**
 * Whether anything on record could support a cause at all. Same test as the
 * blocking stop rule: a check with a reading, or a device log.
 */
export function hasCausalEvidence(context: Pick<CaseContext, 'checks' | 'sources'>): boolean {
    return context.checks.some((c) => c.reading.trim() !== '')
        || context.sources.some((s) => s.kind === 'device-log' && s.text.trim() !== '');
}

/** Every string that states the recorded conclusion. */
function recordedAnswers(context: CaseContext): Array<{ label: string; value: string }> {
    const answers = [
        { label: 'nguyên nhân gốc', value: context.rootCause?.description ?? '' },
        ...context.ishikawa.filter((r) => r.isRootCause).map((r) => ({ label: 'nhánh Ishikawa gốc', value: r.description })),
        ...context.fiveWhy.flatMap((s) => [
            { label: `5-Why bước ${s.stepNo}`, value: s.answer },
            { label: `câu hỏi 5-Why bước ${s.stepNo}`, value: s.question },
        ]),
        ...[...context.actions.corrective, ...context.actions.preventive].map((a) => ({
            label: `Action ${a.actionType} #${a.lineNo}`, value: a.actionText,
        })),
        { label: 'sổ rủi ro', value: context.risk?.description ?? '' },
        { label: 'bài học', value: context.lessonsLearned?.whatWorked ?? '' },
        { label: 'bài học', value: context.lessonsLearned?.whatDidnt ?? '' },
    ];
    return answers.filter((a) => a.value.trim().length >= MIN_SECRET_LENGTH);
}

function mask<T>(value: T, secrets: RegExp[]): T {
    if (typeof value === 'string') {
        return secrets.reduce<string>((text, secret) => text.replace(secret, MASK), value) as T;
    }
    if (Array.isArray(value)) return value.map((item) => mask(item, secrets)) as T;
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mask(v, secrets)])) as T;
    }
    return value;
}

export function buildBlindEvidence(context: CaseContext): BlindEvidence {
    const { header } = context;
    const evidence: BlindEvidence = {
        incidentId: context.incidentId,
        header: {
            symptomShortText: header.symptomShortText,
            description: header.description,
            severity: header.severity,
            foundDate: header.foundDate,
            operationalImpact: header.operationalImpact,
            affectedCount: header.affectedCount,
            affectedUnit: header.affectedUnit,
        },
        asset: context.asset,
        sources: context.sources,
        observations: context.observations,
        timeline: context.timeline,
        checks: context.checks,
        historicalChecks: context.historicalChecks,
        containmentTaken: context.actions.containment,
    };
    const secrets = recordedAnswers(context)
        .map((a) => new RegExp(a.value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu'));
    return mask(evidence, secrets);
}

const FORBIDDEN_KEY = /^(is_?root_?cause(step)?|root_?cause|five_?why.*|ishikawa|investigationFindings|corrective|preventive|precedents?|lessonsLearned|risk)$/i;

function keysOf(value: unknown): string[] {
    if (Array.isArray(value)) return value.flatMap(keysOf);
    if (value && typeof value === 'object') {
        return Object.entries(value).flatMap(([k, v]) => [k, ...keysOf(v)]);
    }
    return [];
}

/** @returns leaks found; empty means clean. */
export function auditBlindEvidence(evidence: BlindEvidence, context: CaseContext): string[] {
    const leaks = [...new Set(keysOf(evidence))]
        .filter((key) => FORBIDDEN_KEY.test(key))
        .map((key) => `Trường kết luận "${key}" có trong bằng chứng mù.`);
    const blob = JSON.stringify(evidence).toLowerCase();
    for (const answer of recordedAnswers(context)) {
        const fragment = JSON.stringify(answer.value.trim().slice(0, 40).toLowerCase()).slice(1, -1);
        if (blob.includes(fragment)) leaks.push(`Đáp án bị rò: ${answer.label}.`);
    }
    return leaks;
}
