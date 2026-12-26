/**
 * Chấm điểm tương đồng giữa hai sự cố — HÀM THUẦN, không chạm DB, không gọi AI.
 *
 * Công thức nằm ở đúng một chỗ để con số hiển thị có thể tính lại bằng tay.
 * Trọng số và ngưỡng đến từ cấu hình (`defaults.ts` hoặc bảng admin chỉnh),
 * không hằng số hoá ở đây. Mức dự phòng CHỈ xét khi mức chính trượt.
 *
 * Nguyên nhân đã ghi nhận của sự cố đang mở không bao giờ là đầu vào của phép
 * chấm: xem `toScorable` trong `findPrecedents.ts`.
 */

import type { AttributeMap } from './sourceFields';

// ─────────────────────────────────────────────────────────────────────────────
// Chuẩn hoá
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Mã định danh về dạng so sánh được.
 *
 * Dữ liệu SAP đi qua Excel hay nhập tay thường dính khoảng trắng và lẫn hoa
 * thường: `' MAT-10247 '` và `'mat-10247'` là cùng một vật tư. So thô hai chuỗi
 * đó ra sai, và cái sai này im lặng — tiền lệ đúng biến mất mà không ai biết.
 */
export function normalizeId(value: unknown): string {
    return String(value ?? '').trim().toUpperCase();
}

/**
 * Words that say nothing about which incident this is. Vietnamese is written
 * syllable by syllable, so "máy", "thiết bị" or "lỗi" would otherwise make any
 * two incidents look alike.
 */
const STOPWORDS = new Set(
    ('máy thiết bị lỗi báo sự cố khi và của là thì mà như do bởi vì nên tại ở trong ngoài trên dưới '
        + 'với cho đến từ về theo giữa sau trước đang đã sẽ vẫn còn chưa không có được bị phải cần '
        + 'một các những này đó kia ra vào lên xuống lại rồi cũng hoặc hay rất quá hơn nhưng gì nào '
        + 'việc làm lần ngày giờ phút khoa phòng mẫu kết quả '
        + 'the and for with from into after before during this that has have was were are not')
        .normalize('NFC')
        .split(' '),
);

/**
 * Tách mô tả thành tập từ khoá đã chuẩn hoá, ngăn bằng khoảng trắng.
 *
 * Dùng cả lúc nạp kho lẫn lúc chấm điểm: hai cách tách khác nhau ở hai đầu thì
 * không bao giờ khớp mà cũng không báo lỗi. Kết quả sắp xếp và khử trùng.
 */
export function tokenizeText(text: unknown): string {
    const tokens = String(text ?? '')
        .normalize('NFC')
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
    return [...new Set(tokens)].sort().join(' ');
}

/** Số từ khoá chung giữa hai chuỗi token. */
export function sharedKeywordCount(a: unknown, b: unknown): number {
    const left = new Set(String(a ?? '').split(' ').filter(Boolean));
    if (!left.size) return 0;
    let shared = 0;
    for (const token of String(b ?? '').split(' ')) {
        if (token && left.has(token)) shared++;
    }
    return shared;
}

/** One shared syllable is coincidence in Vietnamese; two is the minimum. */
const MIN_SHARED_KEYWORDS = 2;

// ─────────────────────────────────────────────────────────────────────────────
// Ngữ nghĩa
// ─────────────────────────────────────────────────────────────────────────────

/** Vector lưu dạng mảng JSON trong DB; ở test thì truyền thẳng mảng số. */
export function parseEmbedding(value: unknown): number[] | null {
    if (Array.isArray(value)) return value as number[];
    if (typeof value !== 'string' || !value.trim()) return null;
    try {
        const v = JSON.parse(value);
        return Array.isArray(v) && v.length ? (v as number[]) : null;
    } catch {
        return null;
    }
}

/**
 * Cosine giữa hai vector. `null` khi KHÔNG được phép so.
 *
 * Ba trường hợp trả null, và cả ba đều phải im lặng bỏ qua chứ không được đoán:
 *   - một bên chưa có vector (chưa nhúng)
 *   - hai bên khác số chiều
 *   - hai bên nhúng bằng MODEL KHÁC NHAU — vector của hai model không nằm chung
 *     một không gian; so chúng cho ra con số trông hợp lý nhưng vô nghĩa. Đây là
 *     bẫy số ① trong `docs/8d-vector-search-design.md`.
 */
export function cosineSimilarity(
    a: unknown,
    b: unknown,
    modelA?: string | null,
    modelB?: string | null,
): number | null {
    if (modelA && modelB && modelA !== modelB) return null;

    const va = parseEmbedding(a);
    const vb = parseEmbedding(b);
    if (!va || !vb || va.length !== vb.length) return null;

    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < va.length; i++) {
        dot += va[i] * vb[i];
        na += va[i] * va[i];
        nb += vb[i] * vb[i];
    }
    if (na === 0 || nb === 0) return null;

    // Tự chuẩn hoá thay vì tin là API đã chuẩn hoá sẵn — bẫy số ② trong cùng tài liệu.
    return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** Điểm liên tục (cosine, re-rank) làm tròn 1 chữ số — đủ để đối chiếu tay, đủ để xếp hạng. */
export function round1(n: number): number {
    return Math.round(n * 10) / 10;
}

// ─────────────────────────────────────────────────────────────────────────────
// Kiểu dữ liệu
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Phần tối thiểu của một case cần để chấm điểm.
 *
 * Cố ý KHÔNG dùng `CaseContext` hay entity DB: hàm phải chấm được giữa một case
 * đang mở (từ `CaseContext`) và một case trong kho (từ DB) mà không cần biết
 * bên nào là bên nào.
 */
export interface ScorableCase {
    incidentId: string;
    departmentId?: string | null;
    incidentTypeCode?: string | null;
    /** Chỉ cần khi `incidentKeywords` chưa có — hàm sẽ tự tách. */
    incidentTypeText?: string | null;
    /** Đã tách sẵn. Kho lịch sử luôn có; case đang mở thì tách lúc gọi. */
    incidentKeywords?: string | null;
    errorCode?: string | null;
    equipmentClass?: string | null;
    equipmentModel?: string | null;
    /** Name, id and department are only read to take their words out of the symptom. */
    equipmentName?: string | null;
    equipmentId?: string | null;
    departmentName?: string | null;
    symptomShortText?: string | null;

    /** Vector 1536 chiều — chuỗi JSON từ DB, hoặc mảng số trong test. */
    embedding?: string | number[] | null;
    /** Model đã sinh vector. Khác nhau ⇒ không so, xem `cosineSimilarity`. */
    embeddingModel?: string | null;

    /**
     * Payload đã làm phẳng — mọi field KHÔNG có cột riêng ở trên.
     *
     * Chỉ đọc tới khi `sourceField` không phải một cột ở trên. Nhờ vậy tiêu chí
     * cũ chấm y hệt như trước, còn tiêu chí trỏ vào một đường dẫn payload thì chấm
     * được mà không cần thêm cột nào. Xem `sourceFields.ts`.
     */
    attributes?: AttributeMap | null;
}

/** Một tiêu chí, đúng hình dạng của entity `SimilarityCriteria`. */
export interface Criterion {
    criterionKey: string;
    label: string;
    /**
     * Mô tả tiêu chí — với `matchType = 'rerank'` đây CHÍNH LÀ instruction gửi
     * cho model xếp hạng lại (vd "Rank by same physical failure mechanism").
     * Phải mang qua từ DB tới runtime, nếu không tầng re-rank chạy với câu hỏi
     * rỗng.
     */
    description?: string | null;
    sourceField: string;
    matchType: string;
    weight: number;
    fallbackField?: string | null;
    fallbackMatch?: string | null;
    fallbackWeight?: number | null;
    /**
     * Sàn cosine cho tiêu chí ngữ nghĩa. Dưới sàn ⇒ 0 điểm.
     * Với `rerank`: sàn trên thang 0-1 của điểm model (score/100).
     */
    minSimilarity?: number | null;
    enabled: boolean;
    sortOrder?: number;
}

export interface CriterionHit {
    criterionKey: string;
    label: string;
    /** exact = mức chính · fallback = mức dự phòng · none = trượt cả hai. */
    level: 'exact' | 'fallback' | 'none';
    /** Giá trị đã khớp, để UI giải thích được vì sao ăn điểm. Null khi trượt. */
    matchedOn: string | null;
    points: number;
    /** Điểm tối đa tiêu chí này có thể cho — dùng để hiện 4/4, 2/4… */
    maxPoints: number;
}

export interface ScoreResult {
    score: number;
    /** Tổng trọng số của các tiêu chí ĐANG BẬT. Tắt bớt tiêu chí thì trần hạ theo. */
    maxScore: number;
    breakdown: CriterionHit[];
    rerankAnalysis?: string | null;
    rerankReason?: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Chấm điểm
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Đọc một field theo tên lấy từ cấu hình, trả về TẬP giá trị đã chuẩn hoá.
 *
 * `sourceField` là dữ liệu do admin cấu hình, không phải hằng số trong code, nên
 * không có cách nào để TypeScript kiểm nó lúc biên dịch. Gom việc ép kiểu vào
 * đúng một chỗ có tên rõ ràng, thay vì rải cast khắp nơi.
 *
 * Hai nguồn, xét theo đúng thứ tự này:
 *   1. cột trên `HistoricalCases` — nhanh, và là đường của mọi tiêu chí sẵn có
 *   2. `attributes` — payload đã làm phẳng, cho field không có cột riêng
 *
 * Trả mảng vì một đường dẫn đi qua mảng có nhiều giá trị: `checks[].checkItem`
 * của một case là cả tập mục đã kiểm tra. Cột thường ra mảng một
 * phần tử, nên phép so bên dưới không cần biết mình đang xử lý loại nào.
 */
function valuesOf(c: ScorableCase, field: string): string[] {
    const direct = (c as unknown as Record<string, unknown>)[field];
    const raw = direct === undefined && c.attributes ? c.attributes[field] : direct;

    if (raw == null) return [];
    if (Array.isArray(raw)) {
        return (raw as unknown[]).map((v) => String(v ?? '').trim()).filter(Boolean);
    }
    const single = String(raw).trim();
    return single ? [single] : [];
}

/**
 * Từ khoá của một field, dạng chuỗi token ngăn bằng khoảng trắng.
 *
 * `incidentKeywords` đã được tách sẵn lúc nạp kho; mọi field khác tách tại đây
 * bằng cùng một hàm.
 */
function keywordsOf(c: ScorableCase, field: string): string {
    if (field === 'incidentKeywords') {
        if (c.incidentKeywords != null && c.incidentKeywords !== '') return c.incidentKeywords;
        return tokenizeText(c.incidentTypeText);
    }
    const words = tokenizeText(valuesOf(c, field).join(' '));
    if (field !== 'symptomShortText') return words;
    // "Máy đông máu C01 quá nhiệt" names the machine first. Those words are already scored
    // by other criteria, and would make every incident of one machine look alike.
    const named = new Set(
        tokenizeText([c.equipmentName, c.equipmentId, c.departmentName, c.incidentTypeText].join(' ')).split(' '),
    );
    return words.split(' ').filter((word) => !named.has(word)).join(' ');
}

/**
 * So hai giá trị theo một kiểu khớp.
 * Trả về giá trị đã khớp (để hiển thị), hoặc null khi trượt.
 *
 * Rỗng KHÔNG BAO GIỜ khớp rỗng: hai case cùng thiếu mã lỗi không phải là hai
 * case cùng mã lỗi. Bỏ luật này thì dữ liệu khuyết tự cộng điểm cho nhau.
 */
function matchValue(
    matchType: string,
    current: ScorableCase,
    candidate: ScorableCase,
    field: string,
): string | null {
    if (matchType === 'keyword') {
        const left = keywordsOf(current, field);
        const right = keywordsOf(candidate, field);
        if (sharedKeywordCount(left, right) < MIN_SHARED_KEYWORDS) return null;
        const leftSet = new Set(left.split(' ').filter(Boolean));
        return right.split(' ').filter((t) => t && leftSet.has(t)).join(', ');
    }

    // exact và family cùng là so bằng; khác nhau ở chỗ so field nào.
    //
    // So theo TẬP chứ không theo một giá trị: một đường dẫn đi qua mảng cho
    // nhiều giá trị, và câu hỏi đúng là "hai case có chung ít nhất một giá trị
    // không". Với cột thường thì tập chỉ có một phần tử, nên phép này rút về
    // đúng phép so bằng cũ.
    const candidateValues = valuesOf(candidate, field);
    if (!candidateValues.length) return null;

    const currentIds = new Set(valuesOf(current, field).map(normalizeId).filter(Boolean));
    if (!currentIds.size) return null;

    const shared = candidateValues.filter((v) => currentIds.has(normalizeId(v)));
    return shared.length ? shared.join(', ') : null;
}

/**
 * Điểm tương đồng giữa case đang mở và một case trong kho.
 *
 * @param current   case đang xử lý
 * @param candidate case lịch sử đem ra so
 * @param criteria  cấu hình lấy từ `SimilarityCriteria`; tiêu chí tắt bị bỏ qua
 */
export function scoreCase(
    current: ScorableCase,
    candidate: ScorableCase,
    criteria: readonly Criterion[],
): ScoreResult {
    const breakdown: CriterionHit[] = [];
    let score = 0;
    let maxScore = 0;

    const active = criteria
        .filter((c) => c.enabled)
        .slice()
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

    for (const c of active) {
        const weight = Number(c.weight) || 0;
        maxScore += weight;

        // ── Tiêu chí ngữ nghĩa ───────────────────────────────────────────────
        // Khác mọi tiêu chí còn lại ở chỗ nó cho điểm LIÊN TỤC chứ không đúng/sai:
        // điểm = trọng số × cosine. `matchedOn` hiện luôn con số cosine để vẫn
        // đối chiếu tay được, và để người đọc biết "gần" là gần tới mức nào.
        if ((c.matchType || 'exact') === 'cosine') {
            const sim = cosineSimilarity(
                current.embedding, candidate.embedding,
                current.embeddingModel, candidate.embeddingModel,
            );
            const floor = Number(c.minSimilarity ?? 0);

            if (sim !== null && sim >= floor) {
                const points = round1(weight * sim);
                score += points;
                breakdown.push({
                    criterionKey: c.criterionKey,
                    label: c.label,
                    level: 'exact',
                    matchedOn: `cosine ${sim.toFixed(3)}`,
                    points,
                    maxPoints: weight,
                });
            } else {
                breakdown.push({
                    criterionKey: c.criterionKey,
                    label: c.label,
                    level: 'none',
                    // Phân biệt "chưa nhúng" với "đã nhúng nhưng không đủ gần" —
                    // nhìn ngoài giống nhau, mà cách xử lý hoàn toàn khác.
                    matchedOn: sim === null ? null : `cosine ${sim.toFixed(3)} < ${floor}`,
                    points: 0,
                    maxPoints: weight,
                });
            }
            continue;
        }

        // ── Tiêu chí re-rank ─────────────────────────────────────────────────
        // Tầng 1 KHÔNG chấm được tiêu chí này — nó cần một lượt model đọc cả
        // hai case (xem `reranker.ts`). Ở đây chỉ giữ chỗ: một dòng 'none' với
        // 0 điểm, và trọng số VẪN vào trần (tiêu chí bật thì trần gồm nó — luật
        // chung). Tầng 2 trong `scoreWithProfile` sẽ thay dòng này bằng điểm
        // thật; re-rank hỏng thì dòng 'none' ở lại và nói rõ vì sao.
        if ((c.matchType || 'exact') === 'rerank') {
            breakdown.push({
                criterionKey: c.criterionKey,
                label: c.label,
                level: 'none',
                matchedOn: null,
                points: 0,
                maxPoints: weight,
            });
            continue;
        }

        const exact = matchValue(c.matchType || 'exact', current, candidate, c.sourceField);
        if (exact !== null) {
            score += weight;
            breakdown.push({
                criterionKey: c.criterionKey,
                label: c.label,
                level: 'exact',
                matchedOn: exact,
                points: weight,
                maxPoints: weight,
            });
            continue;
        }

        // Mức dự phòng — CHỈ tới đây khi mức chính đã trượt.
        const fbWeight = Number(c.fallbackWeight) || 0;
        if (c.fallbackMatch && c.fallbackField && fbWeight > 0) {
            const fb = matchValue(c.fallbackMatch, current, candidate, c.fallbackField);
            if (fb !== null) {
                score += fbWeight;
                breakdown.push({
                    criterionKey: c.criterionKey,
                    label: c.label,
                    level: 'fallback',
                    matchedOn: fb,
                    points: fbWeight,
                    maxPoints: weight,
                });
                continue;
            }
        }

        breakdown.push({
            criterionKey: c.criterionKey,
            label: c.label,
            level: 'none',
            matchedOn: null,
            points: 0,
            maxPoints: weight,
        });
    }

    return { score, maxScore, breakdown };
}

/** Bỏ phần thập phân thừa: `7` chứ không `7.0`, nhưng giữ `3.8`. */
function fmt(n: number): string {
    return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** Câu giải thích ngắn cho UI và cho prompt: `"8/16 - Trùng mã lỗi E-PMP-12, Cùng loại thiết bị chemistry-analyzer"`. */
export function explainScore(result: ScoreResult): string {
    const total = `${fmt(result.score)}/${fmt(result.maxScore)}`;
    const hits = result.breakdown
        .filter((b) => b.points > 0)
        .map((b) => `${b.label} ${b.matchedOn}`);
    if (!hits.length) return `${total} - không tiêu chí nào khớp`;
    return `${total} - ${hits.join(', ')}`;
}

/** Criteria that describe how the equipment failed, as opposed to which equipment it is. */
const FAILURE_CRITERIA = ['errorCode', 'symptom', 'semantic', 'rerank'];

/**
 * A precedent is the same kind of equipment failing the same way. Without this test the
 * same machine with an unrelated fault reaches the threshold on class, model and
 * department alone. A profile without these criteria is not affected.
 */
export function isSameFailure(current: ScorableCase, result: ScoreResult): boolean {
    const rows = result.breakdown.filter((b) => FAILURE_CRITERIA.includes(b.criterionKey));
    if (rows.length && !rows.some((b) => b.points > 0)) return false;
    const kind = result.breakdown.find((b) => b.criterionKey === 'equipmentClass');
    return !kind || kind.points > 0 || !normalizeId(current.equipmentClass);
}
