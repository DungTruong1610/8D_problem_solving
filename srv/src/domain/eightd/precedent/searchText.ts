/**
 * The text that is embedded for semantic matching.
 *
 * Two texts on purpose. A closed case in the library contributes its whole
 * investigation, because that is what is being looked for. The open case
 * contributes only what was observed: its recorded or verified cause is never
 * an input to retrieval.
 *
 * Readings, counts, dates and raw identifiers are left out: an embedding cannot
 * tell their magnitude apart, and they are matched exactly on typed columns.
 */

import type { CaseContext } from '../types';

function tidy(lines: (string | null | undefined)[]): string {
    return lines
        .map((l) => (l ?? '').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');
}

/** What was observed: symptom, incident type, equipment. */
function observedLines({ header, asset }: CaseContext): (string | null)[] {
    return [
        asset.incidentTypeText ? `Loại sự cố: ${asset.incidentTypeText}.` : null,
        `Hiện tượng: ${header.symptomShortText}.`,
        header.description ? `Mô tả: ${header.description}` : null,
        asset.equipmentName ? `Thiết bị: ${asset.equipmentName}${asset.equipmentModel ? `, ${asset.equipmentModel}` : ''}.` : null,
        asset.departmentName ? `Khoa: ${asset.departmentName}.` : null,
    ];
}

/** Library side: a closed case, investigation included. */
export function buildSearchText(ctx: CaseContext): string {
    const findings = ctx.ishikawa.filter((r) => r.description).map((r) => `- ${r.category}: ${r.description}`);
    const fiveWhy = ctx.fiveWhy.map((r) => `- ${r.question} ${r.answer}`);
    const actions = [
        ...ctx.actions.containment.map((a) => `- Tạm thời: ${a.actionText}`),
        ...ctx.actions.corrective.map((a) => `- Khắc phục: ${a.actionText}`),
        ...ctx.actions.preventive.map((a) => `- Phòng ngừa: ${a.actionText}`),
    ];

    return tidy([
        ...observedLines(ctx),
        findings.length ? 'Kết quả điều tra:' : null,
        ...findings,
        ctx.rootCause ? `Nguyên nhân gốc (${ctx.rootCause.category}): ${ctx.rootCause.description}.` : null,
        fiveWhy.length ? 'Chuỗi nhân quả:' : null,
        ...fiveWhy,
        actions.length ? 'Hành động đã làm:' : null,
        ...actions,
        ctx.lessonsLearned?.whatWorked ? `Đã làm tốt: ${ctx.lessonsLearned.whatWorked}.` : null,
        ctx.lessonsLearned?.whatDidnt ? `Chưa tốt: ${ctx.lessonsLearned.whatDidnt}.` : null,
    ]);
}

/** Query side: the open case, observations only. */
export function buildQueryText(ctx: CaseContext): string {
    return tidy(observedLines(ctx));
}
