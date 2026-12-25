/**
 * Đề xuất bảo trì / kiểm soát phòng ngừa — LUẬT, không hỏi model.
 *
 * Không "dự đoán bảo trì": chỉ dùng thứ con người ĐÃ duyệt (nguyên nhân gốc D4
 * và hành động phòng ngừa của hồ sơ đã đóng cùng loại). Loại kiểm soát do nhóm
 * 6M người đã đánh dấu quyết định. "Lỗi con người" là bề mặt: đi xuống chuỗi
 * 5-Why tới nguyên nhân hệ thống. Chu kỳ / ngưỡng chỉ bóc từ chính văn bản số
 * đo; không có thì để null và hỏi người.
 *
 * Module thuần: không import cds.
 */

import type { Stop } from '../stops';

export const CATEGORIES = ['Man', 'Machine', 'Method', 'Material', 'Measurement', 'Environment'] as const;
export type Category = typeof CATEGORIES[number];

export type ControlType =
    | 'preventive-maintenance'
    | 'calibration'
    | 'error-proofing'
    | 'work-instruction'
    | 'incoming-inspection'
    | 'condition-monitoring'
    /** Chỉ dùng khi không có nguyên nhân nào kiểm soát được — không phải một lịch bảo trì. */
    | 'inspection-frequency';

/** Bảng ánh xạ của Master Idea. Đổi bảng này là đổi định nghĩa của tính năng. */
export const CATEGORY_CONTROL: Record<Category, ControlType> = {
    Machine: 'preventive-maintenance',
    Measurement: 'calibration',
    Man: 'error-proofing',
    Method: 'work-instruction',
    Material: 'incoming-inspection',
    Environment: 'condition-monitoring',
};

/** Loại kiểm soát chỉ có nghĩa khi có một con số (chu kỳ / ngưỡng). */
const NEEDS_INTERVAL = new Set<ControlType>(['preventive-maintenance', 'calibration', 'condition-monitoring']);

const CONTROL_LABEL: Record<ControlType, string> = {
    'preventive-maintenance': 'Bảo trì định kỳ / giới hạn tuổi thọ linh kiện',
    calibration: 'Hiệu chuẩn thiết bị đo',
    'error-proofing': 'Chống nhầm lẫn (khóa thao tác sai)',
    'work-instruction': 'Sửa đổi quy trình hoặc hướng dẫn thao tác',
    'incoming-inspection': 'Kiểm tra vật tư đầu vào / yêu cầu nhà cung cấp',
    'condition-monitoring': 'Giám sát điều kiện môi trường',
    'inspection-frequency': 'Tăng tần suất kiểm tra',
};

/**
 * Từ khoá nhận ra nguyên nhân HỆ THỐNG trong một câu why — chỉ dùng khi nhóm
 * được đánh dấu là Man. Thứ tự là thứ tự ưu tiên. Không dùng `\b`: nó không
 * hiểu chữ có dấu.
 */
const SYSTEM_CAUSE_KEYWORDS: [Category, RegExp][] = [
    ['Machine', /(thiết bị|máy|bơm|ống|linh kiện|bảo trì|bảo dưỡng|hao mòn|mòn|tuổi thọ|phần mềm thiết bị)/i],
    ['Measurement', /(hiệu chuẩn|đo lường|cảm biến|nhiệt kế|áp kế|nội kiểm|dữ liệu)/i],
    ['Method', /(quy trình|hướng dẫn|sop|bảng kiểm|biểu mẫu|chưa quy định|không quy định)/i],
    ['Material', /(hóa chất|hoá chất|thuốc thử|vật tư|phụ kiện|nhà cung cấp|lô)/i],
    ['Environment', /(nhiệt độ phòng|độ ẩm|bụi|nguồn điện|môi trường|rung)/i],
];

/** Nguyên nhân nằm ngoài tầm kiểm soát của bệnh viện. */
const EXTERNAL_CAUSE = /(thiên tai|động đất|lũ lụt|ngập lụt|bão|sét đánh|mất điện lưới|sự cố điện lưới|bất khả kháng|ngoài tầm kiểm soát)/i;

// ─────────────────────────────────────────────────────────────────────────────
// Chuẩn hoá D4
// ─────────────────────────────────────────────────────────────────────────────

export interface WhyStep {
    step: number;
    answer: string;
    evidence: string | null;
}

export interface RootCauseInput {
    /** Nhóm 6M người đã đánh dấu là nguyên nhân gốc. */
    category: Category | null;
    statement: string | null;
    /** Phát hiện + số đo của các dòng Ishikawa được đánh dấu — nguồn bóc khoảng/ngưỡng. */
    markedEvidence: string[];
    whyChain: WhyStep[];
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

export function normalizeCategory(v: unknown): Category | null {
    const s = str(v).toLowerCase();
    if (!s) return null;
    if (/^(machine|tool|equipment)/.test(s)) return 'Machine';
    if (/^measure/.test(s)) return 'Measurement';
    if (/^(man|people|person|operator|manpower)/.test(s)) return 'Man';
    if (/^method/.test(s)) return 'Method';
    if (/^material/.test(s)) return 'Material';
    if (/^(environment|mother)/.test(s)) return 'Environment';
    return null;
}

function parseObject(v: unknown): Record<string, any> {
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, any>;
    try {
        const p = JSON.parse(String(v ?? ''));
        return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
    } catch {
        return {};
    }
}

/**
 * Đọc được cả hai dạng đang tồn tại:
 *   resultJson D4 của report  rootCause.ishikawaBoard[{finding, isRootCause: bool}] + rootCause.fiveWhy[{step, answer, evidence}]
 *   case nguồn (mock-data)    causesIshikawa[{description, isRootCause: 'Y'}] + fiveWhyChain[{stepNo, answer, evidenceCitation}]
 * Thiếu nhóm được đánh dấu thì rơi về `fallbackCategory` (`Reports.rootCauseCategory`).
 */
export function normalizeRootCause(d4Result: unknown, fallbackCategory?: string | null): RootCauseInput {
    const data = parseObject(d4Result);
    const rc = parseObject(data.rootCause);
    const board: any[] = [rc.ishikawa, rc.ishikawaBoard, data.causesIshikawa].find(Array.isArray) ?? [];
    const marked = board.filter((b) => b?.isRootCause === true || b?.isRootCause === 'Y');
    const chain: any[] = [rc.whyChain, rc.fiveWhy, data.whyChain, data.fiveWhyChain].find(Array.isArray) ?? [];

    return {
        category: normalizeCategory(data.confirmedRootCategory)
            ?? normalizeCategory(marked[0]?.category)
            ?? normalizeCategory(rc.category)
            ?? normalizeCategory(fallbackCategory),
        statement: str(rc.statement) || null,
        markedEvidence: marked.flatMap((b) => [str(b.finding ?? b.description), str(b.metricValue)]).filter(Boolean),
        whyChain: chain
            .map((w, i) => ({
                step: Number(w?.step ?? w?.stepNo) || i + 1,
                answer: str(w?.answer),
                evidence: str(w?.evidence ?? w?.evidenceCitation) || null,
            }))
            .filter((w) => w.answer)
            .sort((a, b) => a.step - b.step),
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Phân loại
// ─────────────────────────────────────────────────────────────────────────────

export interface ControlClassification {
    /** false = không có câu why nào nhà máy kiểm soát được (chuỗi rỗng hoặc toàn nguyên nhân ngoài). */
    controllable: boolean;
    category: Category | null;
    controlType: ControlType | null;
    whyStepUsed: number | null;
    whyText: string | null;
    reason: string;
}

/**
 * Nhóm do NGƯỜI đánh dấu quyết định loại kiểm soát. Câu why sâu nhất kiểm soát
 * được cho `whyStepUsed` và nội dung task. Riêng nhóm Man: đi xuống chuỗi để tìm
 * nguyên nhân hệ thống — chỉ giữ Man khi không câu nào chỉ ra hệ thống.
 */
export function classifyControl(rootCause: RootCauseInput): ControlClassification {
    const controllable = rootCause.whyChain.filter((w) => !EXTERNAL_CAUSE.test(`${w.answer} ${w.evidence ?? ''}`));
    if (!controllable.length) {
        return {
            controllable: false, category: rootCause.category, controlType: null, whyStepUsed: null, whyText: null,
            reason: rootCause.whyChain.length
                ? 'Mọi câu trả lời trong chuỗi 5-Why đều là nguyên nhân ngoài tầm kiểm soát.'
                : 'Chuỗi 5-Why đang trống nên chưa có nguyên nhân kiểm soát được.',
        };
    }
    const deepest = controllable[controllable.length - 1];

    if (rootCause.category === 'Man') {
        for (const w of [...controllable].reverse()) {
            const hit = SYSTEM_CAUSE_KEYWORDS.find(([, re]) => re.test(w.answer));
            if (hit) {
                return {
                    controllable: true, category: hit[0], controlType: CATEGORY_CONTROL[hit[0]],
                    whyStepUsed: w.step, whyText: w.answer,
                    reason: `Nguyên nhân bề mặt là con người; câu why #${w.step} chỉ ra nguyên nhân hệ thống (${hit[0]}).`,
                };
            }
        }
    }

    if (!rootCause.category) {
        return {
            controllable: true, category: null, controlType: null, whyStepUsed: deepest.step, whyText: deepest.answer,
            reason: 'D4 chưa đánh dấu nhánh 6M nào là nguyên nhân gốc.',
        };
    }
    return {
        controllable: true, category: rootCause.category, controlType: CATEGORY_CONTROL[rootCause.category],
        whyStepUsed: deepest.step, whyText: deepest.answer,
        reason: `Nhánh ${rootCause.category} được đánh dấu là nguyên nhân gốc; dùng câu why sâu nhất #${deepest.step}.`,
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Khoảng / ngưỡng
// ─────────────────────────────────────────────────────────────────────────────

export interface Interval {
    limit: number;
    actual: number | null;
    unit: string;
    /** Đoạn văn bản số đo sinh ra con số — để người đọc kiểm lại. */
    sourceText: string;
}

const UNIT = '(giờ|ngày|tuần|tháng|năm|lần|chu kỳ|ca|xét nghiệm|test|mẫu)';
// Chỉ số nguyên, cho phép phân cách hàng nghìn: "2.000 giờ", "2000 giờ".
const NUM = '(\\d{1,3}(?:[.,]\\d{3})+|\\d+)';
const toNumber = (s: string) => Number(s.replace(/[.,]/g, ''));

const PATTERNS: { re: RegExp; read: (m: RegExpMatchArray) => Omit<Interval, 'sourceText'> }[] = [
    // "2.400/2.000 giờ" · "2400 giờ so với giới hạn 2000 giờ"
    {
        re: new RegExp(`${NUM}\\s*(?:${UNIT}\\s*)?(?:/|trên|so với)\\s*(?:giới hạn(?: thay(?: thế)?)?\\s+)?${NUM}\\s*${UNIT}`, 'i'),
        read: (m) => ({ actual: toNumber(m[1]), limit: toNumber(m[3]), unit: m[4].toLowerCase() }),
    },
    // "mỗi 500 giờ" · "định kỳ 6 tháng" · "giới hạn thay thế 2000 giờ"
    {
        re: new RegExp(`(?:mỗi|định kỳ|giới hạn(?: thay(?: thế)?)?|chu kỳ thay(?: thế)?|tuổi thọ)(?: là)?\\s+${NUM}\\s*${UNIT}`, 'i'),
        read: (m) => ({ actual: null, limit: toNumber(m[1]), unit: m[2].toLowerCase() }),
    },
];

/** Bóc khoảng / ngưỡng từ văn bản số đo thật. Không bóc được ⇒ null. KHÔNG BAO GIỜ tự đặt số. */
export function extractInterval(evidence: string | readonly string[]): Interval | null {
    for (const text of (typeof evidence === 'string' ? [evidence] : evidence)) {
        for (const p of PATTERNS) {
            const m = str(text).normalize('NFC').match(p.re);
            if (m) {
                const value = p.read(m);
                if (Number.isFinite(value.limit) && value.limit > 0) return { ...value, sourceText: m[0] };
            }
        }
    }
    return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Khoảng cách tái phát
// ─────────────────────────────────────────────────────────────────────────────

export interface RecurrenceGap {
    from: string;
    to: string;
    days: number;
    /** after = lần xảy ra kết thúc khoảng này nằm SAU ngày áp dụng hành động. */
    phase: 'before' | 'after';
}

export interface RecurrenceResult {
    dates: string[];
    actionDate: string | null;
    gaps: RecurrenceGap[];
    before: number[];
    after: number[];
}

const DAY_MS = 86_400_000;
const isoDay = (v: string) => (/^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const dayNumber = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY_MS;

/**
 * Số ngày thật giữa các lần xảy ra liên tiếp của một loại lỗi, tách trước / sau
 * ngày áp dụng hành động phòng ngừa. Chỉ số đã xảy ra — không có dự báo.
 */
export function recurrenceIntervals(occurrences: readonly string[], actionDate: string | null): RecurrenceResult {
    const dates = [...new Set(occurrences.map(isoDay).filter((d): d is string => !!d))].sort();
    const action = actionDate ? isoDay(actionDate) : null;
    const gaps: RecurrenceGap[] = [];
    for (let i = 1; i < dates.length; i++) {
        gaps.push({
            from: dates[i - 1],
            to: dates[i],
            days: dayNumber(dates[i]) - dayNumber(dates[i - 1]),
            phase: action && dates[i] > action ? 'after' : 'before',
        });
    }
    return {
        dates,
        actionDate: action,
        gaps,
        before: gaps.filter((g) => g.phase === 'before').map((g) => g.days),
        after: gaps.filter((g) => g.phase === 'after').map((g) => g.days),
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Dựng kế hoạch
// ─────────────────────────────────────────────────────────────────────────────

export type ProposalStatus = 'Proposed' | 'Approved' | 'Rejected';

export interface MaintenanceProposal {
    /** Cố định giữa các lần tạo lại — để quyết định cũ không bị mất. */
    id: string;
    controlType: ControlType;
    task: string;
    interval: Interval | null;
    owner: string | null;
    rootCauseCategory: Category | null;
    whyStepUsed: number | null;
    sourceCaseIds: string[];
    status: ProposalStatus;
    decidedBy?: string | null;
    decidedAt?: string | null;
    note?: string | null;
}

export interface HistoryCase {
    incidentId: string;
    foundDate: string | null;
    completionDate: string | null;
    rootCauseCategory: string | null;
    preventiveActions: string[];
}

export interface PlanInput {
    incidentId: string;
    incidentTypeCode: string | null;
    equipmentClass: string | null;
    foundDate: string | null;
    d4Approved: boolean;
    d4Result: unknown;
    recordedRootCauseCategory: string | null;
    /** Hồ sơ ĐÃ ĐÓNG cùng loại sự cố + loại thiết bị, không gồm hồ sơ hiện tại. */
    history: HistoryCase[];
}

export interface MaintenancePlan {
    group: { incidentTypeCode: string | null; equipmentClass: string | null };
    /** Có giá trị ⇒ từ chối, không có đề xuất nào. */
    refusal: string | null;
    classification: ControlClassification | null;
    occurrences: { incidentId: string; foundDate: string; current: boolean }[];
    intervals: RecurrenceResult;
    pastPreventiveActions: { caseId: string; text: string }[];
    proposals: MaintenanceProposal[];
    stops: Stop[];
    generatedAt: string;
}

function planStop(type: Stop['type'], rule: string, fields: Pick<Stop, 'reason' | 'questionForHuman' | 'requiredRole' | 'facts'>): Stop {
    return { id: `${type}:${rule}:D7`, type, rule, step: 'D7', blocking: false, resolvableByNote: true, ...fields };
}

export function buildMaintenancePlan(input: PlanInput, now = new Date().toISOString()): MaintenancePlan {
    const occurrences = [
        ...input.history
            .filter((h) => h.foundDate)
            .map((h) => ({ incidentId: h.incidentId, foundDate: String(h.foundDate).slice(0, 10), current: false })),
        ...(input.foundDate ? [{ incidentId: input.incidentId, foundDate: input.foundDate.slice(0, 10), current: true }] : []),
    ].sort((a, b) => a.foundDate.localeCompare(b.foundDate));

    // Ngày áp dụng hành động = case đóng muộn nhất TRƯỚC lần xảy ra hiện tại.
    const current = input.foundDate?.slice(0, 10) ?? null;
    const actionDate = input.history
        .map((h) => h.completionDate?.slice(0, 10) ?? '')
        .filter((d) => d && (!current || d <= current))
        .sort()
        .pop() ?? null;

    const base: MaintenancePlan = {
        group: { incidentTypeCode: input.incidentTypeCode, equipmentClass: input.equipmentClass },
        refusal: null,
        classification: null,
        occurrences,
        intervals: recurrenceIntervals(occurrences.map((o) => o.foundDate), actionDate),
        pastPreventiveActions: input.history.flatMap((h) => h.preventiveActions.map((text) => ({ caseId: h.incidentId, text }))),
        proposals: [],
        stops: [],
        generatedAt: now,
    };

    if (!input.d4Approved) {
        return { ...base, refusal: 'D4 chưa được duyệt: chỉ đề xuất dựa trên nguyên nhân gốc đã có người duyệt.' };
    }

    const rootCause = normalizeRootCause(input.d4Result, input.recordedRootCauseCategory);
    const cls = classifyControl(rootCause);
    base.classification = cls;

    if (!cls.controllable) {
        return {
            ...base,
            proposals: [{
                id: 'inspection-frequency:0',
                controlType: 'inspection-frequency',
                task: `${CONTROL_LABEL['inspection-frequency']} cho loại sự cố này cho tới khi xác định được nguyên nhân kiểm soát được.`,
                interval: null,
                owner: null,
                rootCauseCategory: rootCause.category,
                whyStepUsed: null,
                sourceCaseIds: [input.incidentId],
                status: 'Proposed',
            }],
            stops: [planStop('outside-scope', 'maintenance-no-controllable-cause', {
                reason: cls.reason,
                questionForHuman: 'Nguyên nhân này có thật sự ngoài tầm kiểm soát không? Nếu không, bổ sung câu why chỉ ra nguyên nhân kiểm soát được.',
                requiredRole: 'Quality',
                facts: rootCause.whyChain.map((w) => `why #${w.step}: ${w.answer}`),
            })],
        };
    }

    if (!cls.controlType || !cls.category) {
        return {
            ...base,
            stops: [planStop('unverified-facts', 'maintenance-no-root-category', {
                reason: cls.reason,
                questionForHuman: 'Nhánh 6M nào là nguyên nhân gốc? Đánh dấu trên Ishikawa của D4 rồi tạo lại đề xuất.',
                requiredRole: 'Engineer',
                facts: rootCause.statement ? [rootCause.statement] : [],
            })],
        };
    }

    // Case đóng chỉ được trích làm nguồn khi cùng nhóm nguyên nhân — trích một case
    // khác nguyên nhân là gán cho đề xuất một bằng chứng nó không có.
    const sourceCaseIds = [
        input.incidentId,
        ...input.history.filter((h) => normalizeCategory(h.rootCauseCategory) === cls.category).map((h) => h.incidentId),
    ];
    const usedWhy = rootCause.whyChain.find((w) => w.step === cls.whyStepUsed);
    const evidence = [...rootCause.markedEvidence, usedWhy?.answer ?? '', usedWhy?.evidence ?? ''];

    const drafts: Omit<MaintenanceProposal, 'status' | 'owner' | 'rootCauseCategory' | 'whyStepUsed' | 'sourceCaseIds'>[] = [{
        id: `${cls.controlType}:${cls.whyStepUsed ?? 0}`,
        controlType: cls.controlType,
        task: `${CONTROL_LABEL[cls.controlType]} - xử lý: ${cls.whyText}`,
        interval: NEEDS_INTERVAL.has(cls.controlType) ? extractInterval(evidence) : null,
    }];
    if (cls.controlType === 'error-proofing') {
        // Poka-yoke không ai kiểm thì sẽ hỏng âm thầm — nên kèm một mục PM kiểm nó.
        drafts.push({
            id: `preventive-maintenance:poka-yoke:${cls.whyStepUsed ?? 0}`,
            controlType: 'preventive-maintenance',
            task: 'Thêm mục bảo trì định kỳ: kiểm tra cơ chế chống nhầm lẫn còn hoạt động.',
            interval: extractInterval(evidence),
        });
    }

    const proposals: MaintenanceProposal[] = drafts.map((d) => ({
        ...d,
        owner: null,
        rootCauseCategory: cls.category,
        whyStepUsed: cls.whyStepUsed,
        sourceCaseIds,
        status: 'Proposed',
    }));

    const stops = proposals
        .filter((p) => !p.interval && (NEEDS_INTERVAL.has(p.controlType)))
        .map((p) => planStop('unverified-facts', `maintenance-interval-missing:${p.id}`, {
            reason: `Bằng chứng không có chu kỳ hay ngưỡng đo được cho "${CONTROL_LABEL[p.controlType]}".`,
            questionForHuman: 'Chu kỳ hoặc ngưỡng là bao nhiêu? Người có thẩm quyền nhập từ số liệu thật; hệ thống không tự đặt số.',
            requiredRole: 'Engineer',
            facts: evidence.filter(Boolean).slice(0, 5),
        }));

    return { ...base, proposals, stops };
}

// ─────────────────────────────────────────────────────────────────────────────
// Quyết định của người
// ─────────────────────────────────────────────────────────────────────────────

/** Tạo lại không được xoá quyết định đã có: đề xuất cùng id giữ trạng thái cũ. */
export function carryDecisions(previous: unknown, next: MaintenancePlan): MaintenancePlan {
    const prev = parseObject(previous);
    const decided = new Map<string, MaintenanceProposal>(
        (Array.isArray(prev.proposals) ? prev.proposals : [])
            .filter((p: any) => p?.id && p.status && p.status !== 'Proposed')
            .map((p: any) => [String(p.id), p]),
    );
    return {
        ...next,
        proposals: next.proposals.map((p) => {
            const old = decided.get(p.id);
            return old ? { ...p, status: old.status, decidedBy: old.decidedBy ?? null, decidedAt: old.decidedAt ?? null, note: old.note ?? null } : p;
        }),
    };
}

export interface DecisionResult {
    plan: Record<string, any>;
    proposal: MaintenanceProposal;
    fromStatus: ProposalStatus;
}

/** Ghi quyết định lên MỘT đề xuất. Danh tính do server truyền vào, không nhận từ client. */
export function applyDecision(
    storedPlan: unknown,
    proposalId: string,
    decision: 'approve' | 'reject',
    note: string | null,
    actor: string,
    now = new Date().toISOString(),
): DecisionResult {
    const plan = parseObject(storedPlan);
    const list: MaintenanceProposal[] = Array.isArray(plan.proposals) ? plan.proposals : [];
    const target = list.find((p) => p?.id === proposalId);
    if (!target) throw Object.assign(new Error(`Không tìm thấy đề xuất ${proposalId} trong kế hoạch đã lưu.`), { code: 404 });

    const proposal: MaintenanceProposal = {
        ...target,
        status: decision === 'approve' ? 'Approved' : 'Rejected',
        decidedBy: actor,
        decidedAt: now,
        note: str(note) || null,
    };
    return {
        plan: { ...plan, proposals: list.map((p) => (p.id === proposalId ? proposal : p)) },
        proposal,
        fromStatus: target.status ?? 'Proposed',
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Lịch sử bảo trì theo loại lỗi (Master Data)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Đề xuất ĐÃ DUYỆT trong một kế hoạch đã lưu trên D7. Chỗ DUY NHẤT đọc kế hoạch
 * thành danh sách lịch sử — tab Master Data và panel D7 phải thấy cùng một tập.
 */
export function approvedProposalsOf(storedPlan: unknown): MaintenanceProposal[] {
    const plan = parseObject(storedPlan);
    return (Array.isArray(plan.proposals) ? plan.proposals : [])
        .filter((p: MaintenanceProposal | null) => p?.status === 'Approved');
}

export interface HistoryReport {
    ID: string;
    incidentId: string;
    incidentTypeCode: string | null;
    incidentTypeText: string | null;
    equipmentClass: string | null;
    foundDate: string | null;
    /** `preventive.maintenancePlan` trên D7 của báo cáo, nếu có. */
    plan: unknown;
}

export interface HistoryOccurrence {
    incidentId: string;
    incidentTypeCode: string | null;
    equipmentClass: string | null;
    foundDate: string | null;
}

export interface MaintenanceHistoryEntry extends MaintenanceProposal {
    reportID: string;
    incidentId: string;
}

export interface MaintenanceHistoryGroup {
    incidentTypeCode: string;
    incidentTypeText: string | null;
    equipmentClass: string;
    /** Số sự cố thật (có ngày phát hiện) của nhóm này, không đếm trùng. */
    occurrenceCount: number;
    /** Khoảng ngày giữa hai lần gần nhất. null khi chưa đủ 2 lần — không ước lượng. */
    latestGapDays: number | null;
    proposals: MaintenanceHistoryEntry[];
}

const typeKey = (incidentTypeCode: string | null, equipmentClass: string | null) => `${incidentTypeCode ?? ''}|${equipmentClass ?? ''}`;

/**
 * Gom đề xuất đã duyệt theo loại sự cố + loại thiết bị. Chỉ nhóm có ít nhất một
 * đề xuất đã duyệt; nhóm có quyết định mới nhất đứng đầu.
 */
export function groupMaintenanceHistory(reports: readonly HistoryReport[], closedCases: readonly HistoryOccurrence[]): MaintenanceHistoryGroup[] {
    const groups = new Map<string, MaintenanceHistoryGroup>();
    for (const r of reports) {
        if (!r.incidentTypeCode || !r.equipmentClass) continue;
        const approved = approvedProposalsOf(r.plan);
        if (!approved.length) continue;
        const key = typeKey(r.incidentTypeCode, r.equipmentClass);
        const group = groups.get(key) ?? {
            incidentTypeCode: r.incidentTypeCode,
            incidentTypeText: r.incidentTypeText,
            equipmentClass: r.equipmentClass,
            occurrenceCount: 0,
            latestGapDays: null,
            proposals: [],
        };
        group.proposals.push(...approved.map((p) => ({ ...p, reportID: r.ID, incidentId: r.incidentId })));
        groups.set(key, group);
    }

    for (const [key, group] of groups) {
        // Một sự cố có thể vừa có báo cáo vừa nằm trong kho — đếm theo mã sự cố.
        const foundBy = new Map<string, string>();
        for (const o of [...closedCases, ...reports]) {
            if (typeKey(o.incidentTypeCode, o.equipmentClass) === key && o.foundDate) foundBy.set(o.incidentId, String(o.foundDate).slice(0, 10));
        }
        const { gaps } = recurrenceIntervals([...foundBy.values()], null);
        group.occurrenceCount = foundBy.size;
        group.latestGapDays = gaps.length ? gaps[gaps.length - 1].days : null;
        group.proposals.sort((a, b) => String(b.decidedAt ?? '').localeCompare(String(a.decidedAt ?? '')));
    }

    return [...groups.values()].sort((a, b) =>
        String(b.proposals[0]?.decidedAt ?? '').localeCompare(String(a.proposals[0]?.decidedAt ?? '')));
}
