/**
 * Khi nào hệ thống phải DỪNG và chuyển cho người — và vì sao.
 *
 *   unverified-facts   Dữ kiện thiếu hoặc mâu thuẫn: không được khẳng định
 *                      nguyên nhân gốc (D4) trên nền đó.
 *   outside-scope      Không có tiền lệ để dựa vào: nói rõ, không bịa.
 *   exceeds-authority  Soạn được nhưng không được tự quyết: đưa thiết bị trở lại
 *                      sử dụng, bỏ qua chức năng bảo vệ, đổi quy trình kiểm soát.
 *
 * Là luật chứ không hỏi mô hình: cùng đầu vào phải cho cùng kết luận và nêu
 * đúng dữ kiện gây dừng. Danh sách `gaps` của hồ sơ không phải lý do dừng.
 *
 * Module thuần: không import cds.
 */

import { createHash } from 'node:crypto';
import { computeTimeline, FIELD_LABEL, type Observation } from '../../../../shared/incident-timeline';

export const STOP_TYPES = ['unverified-facts', 'outside-scope', 'exceeds-authority'] as const;
export type StopType = typeof STOP_TYPES[number];

export const STOP_TYPE_LABEL: Record<StopType, string> = {
    'unverified-facts': 'Dữ kiện chưa xác minh',
    'outside-scope': 'Ngoài phạm vi',
    'exceeds-authority': 'Vượt thẩm quyền',
};

/** Vai trò có thể gỡ một lần dừng; `admin` luôn được. */
export type StopRole = 'Engineer' | 'Quality' | 'Manager';

export interface Stop {
    /** Ổn định giữa các lần tính — khoá khi gỡ dừng. */
    id: string;
    type: StopType;
    rule: string;
    /** Bước mà lần dừng này chặn hoặc thuộc về. */
    step: string;
    reason: string;
    questionForHuman: string;
    requiredRole: StopRole;
    /** true = bước `step` không duyệt được khi lần dừng còn mở. */
    blocking: boolean;
    /** false = ghi chú không gỡ được; phải sửa dữ liệu (mâu thuẫn mốc thời gian). */
    resolvableByNote: boolean;
    /** Dữ kiện gây dừng, lưu vào vết khi gỡ. */
    facts: string[];
}

export type ActionStep = 'D3' | 'D5' | 'D7' | 'D8';

export interface StopInput {
    /** `CaseContext` (đã parse). */
    caseContext: any;
    /** Nguyên nhân gốc trên hồ sơ (`Reports.rootCauseCategory`), nếu có. */
    recordedRootCause?: string | null;
    /** Kết quả kiểm tra độc lập (`Reports.aiRootCause`), nếu có. */
    independentRootCause?: string | null;
    /** Tiền lệ cho D4. `null` = chưa tìm — KHÔNG dừng vì điều chưa biết. */
    precedents?: { count: number; reason?: string | null; basis?: string | null } | null;
    /** Câu hành động hoặc nội dung đóng hồ sơ ở từng bước. */
    stepActions?: Partial<Record<ActionStep, string[]>>;
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const short = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ─────────────────────────────────────────────────────────────────────────────
// Hành động vượt thẩm quyền
// ─────────────────────────────────────────────────────────────────────────────

const AUTHORITY_RULES: ReadonlyArray<{
    rule: string;
    requiredRole: StopRole;
    patterns: RegExp[];
    reason: string;
    question: string;
}> = [
    {
        rule: 'return-to-service',
        requiredRole: 'Manager',
        patterns: [
            /(trở|quay) lại (sử dụng|vận hành|hoạt động|phục vụ)/,
            /(sử dụng|vận hành|hoạt động) trở lại/,
            /(đưa|cho phép)[^.;\n]{0,40}(vào|được) (sử dụng|vận hành|hoạt động)/,
            /(khôi phục|tiếp tục) (sử dụng|vận hành) (thiết bị|máy|tủ|hệ thống)/,
            /return(ed|s)?[^.;\n]{0,30} to service/,
        ],
        reason: 'đưa thiết bị trở lại sử dụng — hệ thống không được quyết định việc này',
        question: 'Ai có thẩm quyền cho phép đưa thiết bị trở lại sử dụng, và dựa trên bằng chứng nào?',
    },
    {
        rule: 'safety-bypass',
        requiredRole: 'Manager',
        patterns: [
            /(bỏ qua|vô hiệu( hóa| hoá)?|tắt|ngắt|nối tắt|by-?pass)[^.;\n]{0,40}(an toàn|bảo vệ|cảnh báo|báo động|khóa liên động|khoá liên động|interlock|cảm biến|nội kiểm)/,
        ],
        reason: 'bỏ qua hoặc vô hiệu chức năng bảo vệ',
        question: 'Vai trò nào được phép vô hiệu chức năng này, trong điều kiện và thời hạn nào?',
    },
    {
        rule: 'controlled-sop-change',
        requiredRole: 'Quality',
        patterns: [
            /(sửa|cập nhật|thay đổi|ban hành|bổ sung|chỉnh sửa|điều chỉnh|thêm)[^.;\n]{0,60}(sop|quy trình chuẩn|quy trình thao tác|quy trình vận hành|tài liệu kiểm soát)/,
            /(sop|quy trình chuẩn|quy trình thao tác)[^.;\n]{0,40}(sửa đổi|cập nhật|thay đổi|bổ sung)/,
        ],
        reason: 'thay đổi tài liệu kiểm soát — cần người phụ trách tài liệu duyệt',
        question: 'Ai phụ trách tài liệu này và phiên bản nào sẽ được ban hành?',
    },
];

/** "Không đưa vào sử dụng lại", "chưa vận hành trở lại", "trước khi ..." không phải là hành động đó. */
const NEGATION = /(không|chưa|cấm|ngừng|trước khi|cho đến khi|đến khi)[^.;\n,]{0,40}$/;

function triggers(action: string, patterns: RegExp[]): boolean {
    const s = action.normalize('NFC').toLowerCase();
    return patterns.some((pattern) => {
        const hit = pattern.exec(s);
        return Boolean(hit) && !NEGATION.test(s.slice(0, hit!.index));
    });
}

/** `2026-11-05T10:15:00+07:00` → `10:15 05/11/2026`, in the offset it was written in. */
const readableValue = (value: unknown) =>
    text(value).replace(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}).*$/, '$4 $3/$2/$1');

const digest = (facts: string[]) => createHash('sha256').update(facts.join('\n')).digest('hex').slice(0, 8);

// ─────────────────────────────────────────────────────────────────────────────

export function evaluateStops(input: StopInput): Stop[] {
    const ctx = input.caseContext ?? {};
    const stops: Stop[] = [];
    const add = (
        type: StopType,
        rule: string,
        step: string,
        fields: Pick<Stop, 'reason' | 'questionForHuman' | 'requiredRole' | 'facts'>
            & Partial<Pick<Stop, 'blocking' | 'resolvableByNote'>>,
    ) => stops.push({
        blocking: true,
        resolvableByNote: true,
        ...fields,
        // Lần dừng chặn gắn với đúng dữ kiện đã thấy: dữ kiện đổi thì ghi chú gỡ cũ không còn hiệu lực.
        id: `${type}:${rule}:${step}${fields.blocking === false ? '' : `:${digest(fields.facts)}`}`,
        type,
        rule,
        step,
    });

    // ── 1. Dữ kiện ────────────────────────────────────────────────────────────
    // Tính lại từ quan sát, không tin bản timeline đã lưu.
    const observations: Observation[] = Array.isArray(ctx.observations) ? ctx.observations : [];
    const timeline = computeTimeline(observations);
    const describe = (field: keyof typeof timeline.fields) => timeline.fields[field].candidates
        .map((o) => `${o.observationId} (${o.sourceId || 'không rõ nguồn'}): ${readableValue(o.value)}`);

    const conflictedTimes = timeline.conflicts.filter((f) => f !== 'equipmentId');
    if (conflictedTimes.length) {
        add('unverified-facts', 'time-conflict', 'D4', {
            reason: `Các nguồn ghi mâu thuẫn: ${conflictedTimes.map((f) => FIELD_LABEL[f].toLowerCase()).join(', ')}.`,
            questionForHuman: 'Mốc nào đúng? Xác nhận trên trục thời gian kèm căn cứ.',
            requiredRole: 'Engineer',
            resolvableByNote: false,
            facts: conflictedTimes.flatMap(describe),
        });
    }

    const assetId = text(ctx.asset?.equipmentId).toUpperCase();
    const seenIds = [...new Set(timeline.fields.equipmentId.candidates.map((o) => text(o.value).toUpperCase()))];
    const otherId = timeline.fields.equipmentId.value?.toUpperCase();
    if (timeline.conflicts.includes('equipmentId') || (assetId && otherId && otherId !== assetId)) {
        add('unverified-facts', 'equipment-conflict', 'D4', {
            reason: `Mã thiết bị không thống nhất: ${[...new Set([assetId, ...seenIds].filter(Boolean))].join(', ')}.`,
            questionForHuman: 'Sự cố xảy ra trên thiết bị nào? Xác nhận mã thiết bị.',
            requiredRole: 'Engineer',
            // Chỉ lệch so với mã trên sự cố (không mâu thuẫn giữa các nguồn) thì người có thẩm quyền ghi chú được.
            resolvableByNote: !timeline.conflicts.includes('equipmentId'),
            facts: describe('equipmentId'),
        });
    }

    const invalid = (Object.keys(timeline.fields) as Array<keyof typeof timeline.fields>)
        .filter((f) => timeline.fields[f].state === 'invalid');
    if (invalid.length) {
        add('unverified-facts', 'invalid-time', 'D4', {
            reason: `Mốc thời gian không hợp lệ: ${invalid.map((f) => FIELD_LABEL[f].toLowerCase()).join(', ')}.`,
            questionForHuman: 'Thời điểm đúng là gì (ngày, giờ, múi giờ)?',
            requiredRole: 'Engineer',
            facts: invalid.flatMap(describe),
        });
    }
    if (timeline.downtimeReason === 'restore-before-stop') {
        add('unverified-facts', 'restore-before-stop', 'D4', {
            reason: 'Thời điểm khôi phục sớm hơn thời điểm ngừng.',
            questionForHuman: 'Mốc nào bị ghi sai? Đổi loại hoặc xác nhận mốc trên trục thời gian.',
            requiredRole: 'Engineer',
            resolvableByNote: false,
            facts: [...describe('stoppedAt'), ...describe('restoredAt')],
        });
    }
    if (timeline.fields.stoppedAt.state === 'missing') {
        add('unverified-facts', 'missing-stop-time', 'D4', {
            reason: 'Chưa có thời điểm thiết bị ngừng.',
            questionForHuman: 'Thiết bị ngừng lúc nào, theo nguồn nào? Nếu không xác định được, ghi rõ lý do.',
            requiredRole: 'Engineer',
            facts: [],
        });
    }

    const unconfirmed = (['stoppedAt', 'restoredAt'] as const).filter((f) => timeline.fields[f].state === 'recorded');
    if (unconfirmed.length) {
        add('unverified-facts', 'unconfirmed-times', 'D4', {
            reason: `Mới ghi nhận, chưa được xác nhận: ${unconfirmed.map((f) => FIELD_LABEL[f].toLowerCase()).join(', ')}.`,
            questionForHuman: 'Xác nhận các mốc này trước khi dùng thời gian ngừng để kết luận.',
            requiredRole: 'Engineer',
            blocking: false,
            facts: unconfirmed.flatMap(describe),
        });
    }

    const checks = Array.isArray(ctx.checks) ? ctx.checks : [];
    const sources = Array.isArray(ctx.sources) ? ctx.sources : [];
    const measured = checks.some((c: any) => text(c?.reading));
    const logged = sources.some((s: any) => s?.kind === 'device-log' && text(s?.text));
    if (!measured && !logged) {
        add('unverified-facts', 'no-cause-evidence', 'D4', {
            reason: 'Không có số đo kiểm tra lẫn nhật ký thiết bị, nên chưa có bằng chứng cho nguyên nhân.',
            questionForHuman: 'Đã kiểm tra gì trên thiết bị, kết quả bao nhiêu? Đính kèm số đo hoặc nhật ký.',
            requiredRole: 'Engineer',
            facts: checks.map((c: any) => `${text(c?.checkItem)}: chưa có số đo`),
        });
    }

    const contradiction = contradictingEvidence(ctx, input);
    if (contradiction) {
        add('unverified-facts', 'record-contradicts-evidence', 'D4', {
            reason: contradiction,
            questionForHuman: 'Đối chiếu kết luận trên hồ sơ với số đo. Nguyên nhân nào đứng được?',
            requiredRole: 'Quality',
            facts: [contradiction],
        });
    }

    // ── 2. Phạm vi ────────────────────────────────────────────────────────────
    if (input.precedents && input.precedents.count === 0) {
        add('outside-scope', 'no-precedent', 'D4', {
            reason: 'Không có hồ sơ đã đóng nào đạt ngưỡng tương đồng; không trích dẫn tiền lệ.',
            questionForHuman: 'Ai am hiểu loại thiết bị này nên xem xét nguyên nhân?',
            requiredRole: 'Quality',
            blocking: false,
            facts: [input.precedents.basis, input.precedents.reason].map(text).filter(Boolean),
        });
    }

    // ── 3. Thẩm quyền ─────────────────────────────────────────────────────────
    for (const step of ['D3', 'D5', 'D7', 'D8'] as const) {
        // D5 không có cổng riêng trong danh sách của quy trình: chặn ở D7.
        const gate = step === 'D5' ? 'D7' : step;
        for (const authority of AUTHORITY_RULES) {
            const hits = (input.stepActions?.[step] ?? []).filter((a) => triggers(a, authority.patterns));
            if (!hits.length) continue;
            add('exceeds-authority', authority.rule, gate, {
                reason: `${step}: hành động ${authority.reason}: "${short(hits[0])}".`,
                questionForHuman: authority.question,
                requiredRole: authority.requiredRole,
                facts: hits,
            });
        }
    }

    return stops;
}

/**
 * Hồ sơ và kiểm tra độc lập nói hai nguyên nhân khác nhau; hoặc hồ sơ quy cho
 * con người mà không có số liệu trong khi nhánh khác có số đo.
 */
export function contradictingEvidence(ctx: any, input: Pick<StopInput, 'recordedRootCause' | 'independentRootCause'>): string | null {
    const rows = Array.isArray(ctx?.ishikawa) ? ctx.ishikawa : [];
    const root = rows.find((r: any) => r?.isRootCause === true);
    const hasMetric = (r: any) => /\d/.test(text(r?.metricValue));
    if (root && text(root.category) === 'Man' && !hasMetric(root)) {
        const measured = rows.find((r: any) => r !== root && hasMetric(r));
        if (measured) {
            return `Nguyên nhân gốc trên hồ sơ ("Con người") không có số liệu, trong khi nhánh ${text(measured.category)} có số đo: ${short(text(measured.metricValue), 60)}.`;
        }
    }
    const recorded = text(input.recordedRootCause);
    const independent = text(input.independentRootCause);
    if (recorded && independent && recorded.toLowerCase() !== independent.toLowerCase()) {
        return `Hồ sơ ghi nguyên nhân "${recorded}", kiểm tra độc lập từ số đo cho "${independent}".`;
    }
    return null;
}

/** Loại dừng chính của một case: dữ kiện > phạm vi > thẩm quyền. Null khi không dừng. */
export function primaryStopType(stops: readonly Stop[]): StopType | null {
    return STOP_TYPES.find((type) => stops.some((s) => s.type === type)) ?? null;
}
