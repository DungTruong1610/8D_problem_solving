/**
 * Trạng thái duyệt của từng bước 8D và cổng đóng case ở D8.
 *
 * ── Vì sao là module thuần ──
 * Không import cds, không chạm DB. Nhờ vậy luật "được đóng case chưa" test được
 * bằng bảng dữ liệu thay vì phải dựng một report thật trên HANA — và đây đúng là
 * loại luật phải đúng 100%: đóng nhầm một case chưa duyệt xong là lỗi nghiệp vụ
 * nhìn thấy được trong audit.
 */

import { blockingPrerequisites } from '../../../../shared/discipline-completion';

/** Ba trạng thái duy nhất. Không có 'Rejected': 8D không bỏ bước, chỉ trả lại để sửa. */
export const REVIEW_STATUSES = ['Draft', 'Approved', 'ChangeRequested'] as const;
export type ReviewStatus = typeof REVIEW_STATUSES[number];

/** Quyết định người dùng bấm được. Ánh xạ 1-1 sang trạng thái đích. */
export const REVIEW_DECISIONS = ['approve', 'request-change', 'reopen'] as const;
export type ReviewDecision = typeof REVIEW_DECISIONS[number];

const DECISION_TO_STATUS: Record<ReviewDecision, ReviewStatus> = {
    approve: 'Approved',
    'request-change': 'ChangeRequested',
    // Gỡ duyệt: dùng khi ai đó bấm nhầm, hoặc khi dữ liệu nguồn đổi và kết luận
    // cũ không còn đứng vững. Đưa về Draft chứ không xoá vết — ReviewEvents giữ.
    reopen: 'Draft',
};

export function isReviewStatus(value: unknown): value is ReviewStatus {
    return typeof value === 'string' && (REVIEW_STATUSES as readonly string[]).includes(value);
}

export function isReviewDecision(value: unknown): value is ReviewDecision {
    return typeof value === 'string' && (REVIEW_DECISIONS as readonly string[]).includes(value);
}

export function statusForDecision(decision: ReviewDecision): ReviewStatus {
    return DECISION_TO_STATUS[decision];
}

/**
 * Quyết định nào bắt buộc kèm lý do.
 *
 * Trả lại mà không nói sửa gì thì người nhận không làm được gì. Gỡ duyệt mà
 * không nói vì sao thì vết duyệt chỉ còn "đã duyệt, rồi không duyệt nữa" — đúng
 * câu hỏi mà người kiểm tra sẽ hỏi và không ai trả lời được. Duyệt thì không bắt:
 * bản thân bằng chứng của bước là lý do.
 */
export function decisionRequiresReason(decision: ReviewDecision): boolean {
    return decision === 'request-change' || decision === 'reopen';
}

/**
 * Ai được duyệt, trả lại hay mở lại: D1-D7 là Quản lý chất lượng, D8 là Lãnh
 * đạo (vì D8 đóng hồ sơ). `admin` của bản trình diễn được cả hai.
 */
export const reviewerRole = (code: string): 'Quality' | 'Manager' => (code === 'D8' ? 'Manager' : 'Quality');

export function hasRole(roles: readonly string[], role: string): boolean {
    return roles.some((r) => r === role || r === 'admin' || r === 'Admin');
}

export const canReview = (code: string, roles: readonly string[]) => hasRole(roles, reviewerRole(code));

/** Thứ tự tám bước. Bước nào chờ bước nào nằm ở `STEP_PREREQUISITES` (shared). */
export const STEP_ORDER = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8'] as const;

/**
 * Bước tiên quyết còn chặn bước `code` không. Trả mã bước chặn (nhiều bước thì
 * nối bằng " và "), hoặc null khi được phép (D1, mã lạ, hoặc mọi bước tiên
 * quyết đã Approved). D6 chỉ chờ D4 — nó chạy song song với D5; D7 chờ cả hai.
 *
 * Không có chuyện bước sau TỰ chuyển sang "đang làm" khi bước trước xong: mở
 * khoá chỉ cho phép người dùng bắt đầu, việc bắt đầu vẫn là thao tác của họ.
 */
export function blockingPreviousStep(code: string, siblings: readonly DisciplineReviewState[]): string | null {
    const blocking = blockingPrerequisites(code, (prev) => {
        const row = siblings.find((d) => d.code === prev);
        return Boolean(row) && normalizeStatus(row?.reviewStatus) === 'Approved';
    });
    return blocking.length > 0 ? blocking.join(' và ') : null;
}

/** Chuẩn hoá giá trị đọc từ DB. Hàng cũ có `reviewStatus` null vì được ghi trước khi có cột này. */
export function normalizeStatus(value: unknown): ReviewStatus {
    return isReviewStatus(value) ? value : 'Draft';
}

export interface DisciplineReviewState {
    code: string;
    reviewStatus?: string | null;
}

/** Bảy bước phải duyệt xong thì D8 mới mở. D8 tự nó không nằm trong điều kiện. */
export const CLOSURE_PREREQUISITES = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'] as const;

export interface ClosureGate {
    /** Đủ điều kiện đóng case chưa. */
    canClose: boolean;
    /** Số bước trong D1-D7 đã Approved. */
    approved: number;
    /** Tổng số bước phải duyệt — luôn là 7, để UI khỏi hardcode. */
    required: number;
    /** Mã bước đang chặn, theo đúng thứ tự D1..D7. */
    blocking: string[];
    /** Câu giải thích sẵn cho UI và cho D8. */
    reason: string;
}

/**
 * Trả lời "case này đóng được chưa" từ trạng thái duyệt của các bước.
 *
 * Bước thiếu hẳn trong danh sách cũng tính là chặn, không phải bỏ qua: một report
 * hỏng giữa chừng chỉ sinh được 5 discipline, và im lặng cho qua nghĩa là cổng
 * mở ra cho đúng những case tệ nhất.
 */
export function evaluateClosureGate(disciplines: readonly DisciplineReviewState[]): ClosureGate {
    const byCode = new Map(disciplines.map((d) => [d.code, normalizeStatus(d.reviewStatus)]));
    const blocking = CLOSURE_PREREQUISITES.filter((code) => byCode.get(code) !== 'Approved');
    const required = CLOSURE_PREREQUISITES.length;
    const approved = required - blocking.length;

    return {
        canClose: blocking.length === 0,
        approved,
        required,
        blocking: [...blocking],
        reason: blocking.length === 0
            ? `Cả ${required} bước D1-D7 đã được duyệt. Có thể đóng hồ sơ.`
            : `Đã duyệt ${approved}/${required} bước. Còn chờ ${blocking.join(', ')}.`,
    };
}
