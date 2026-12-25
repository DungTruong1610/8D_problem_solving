/**
 * Deterministic Is / Is-Not from routine equipment check history.
 *
 * Records of one check item are grouped by equipment; the group with the highest
 * non-conforming rate is contrasted with the lowest. The result is a lead to
 * check, not a conclusion about the cause.
 */

import type { HistoricalCheck } from './types';

export interface IsIsNotResult {
    applicable: boolean;
    reason?: string;
    is?: string[];
    isNot?: string[];
    isIsNotBasis?: string;
    recordIds?: string[];
}

export const DEFAULT_MIN_GROUP_SIZE = 2;
export const DEFAULT_MIN_CONTRAST = 0.25;

export function computeIsIsNot(
    records?: HistoricalCheck[],
    checkItem?: string,
    minGroupSize = DEFAULT_MIN_GROUP_SIZE,
    minContrast = DEFAULT_MIN_CONTRAST,
): IsIsNotResult {
    const wanted = checkItem?.trim().toLowerCase();
    const no = (reason: string): IsIsNotResult => ({ applicable: false, reason });
    if (!wanted) return no('Không áp dụng: sự cố chưa có mục kiểm tra đo được.');
    if (!records?.length) return no('Không so sánh được: chưa có lịch sử kiểm tra.');

    const matching = records.filter((r) => r.checkItem?.trim().toLowerCase() === wanted);
    if (!matching.length) return no(`Không so sánh được: chưa có lịch sử cho mục "${checkItem}".`);

    const groups = new Map<string, HistoricalCheck[]>();
    for (const record of matching) {
        const equipment = record.equipmentId?.trim();
        if (!equipment) continue;
        groups.set(equipment, [...(groups.get(equipment) ?? []), record]);
    }
    const ranked = [...groups]
        .filter(([, rows]) => rows.length >= minGroupSize)
        .map(([equipment, rows]) => ({ equipment, rows, rate: rows.filter((r) => !r.conforming).length / rows.length }))
        .sort((a, b) => b.rate - a.rate);
    if (ranked.length < 2) return no('Không so sánh được: chưa đủ bản ghi ở ít nhất hai thiết bị.');

    const worst = ranked[0];
    const best = ranked[ranked.length - 1];
    const percent = (rate: number) => `${Math.round(rate * 100)}%`;
    if (worst.rate - best.rate < minContrast) {
        return no(`Không có khác biệt đáng kể giữa các thiết bị (chênh ${percent(worst.rate - best.rate)}, ngưỡng ${percent(minContrast)}).`);
    }

    const ids = (rows: HistoricalCheck[]) => rows.map((r) => r.recordId).join(', ');
    return {
        applicable: true,
        is: [`Không đạt tập trung ở ${worst.equipment} (${percent(worst.rate)}; bản ghi ${ids(worst.rows)})`],
        isNot: [`Ít hoặc không gặp ở ${best.equipment} (${percent(best.rate)}; bản ghi ${ids(best.rows)})`],
        isIsNotBasis: [
            `- Mục so sánh: ${checkItem}.`,
            `- ${worst.equipment}: ${percent(worst.rate)} không đạt trên ${worst.rows.length} bản ghi; ${best.equipment}: ${percent(best.rate)} trên ${best.rows.length} bản ghi.`,
            '- Đây là manh mối cần kiểm tra, chưa phải kết luận về nguyên nhân.',
        ].join('\n'),
        recordIds: [...worst.rows, ...best.rows].map((r) => r.recordId),
    };
}
