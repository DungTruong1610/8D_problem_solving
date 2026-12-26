/**
 * Independent check (AI Referee): a diagnosis from primary evidence only.
 *
 * The model sees `BlindEvidence`, which has the recorded conclusion removed, and
 * may answer "not enough evidence". The comparison with the record is done by
 * code, never by asking the model to grade itself.
 */

import { ISHIKAWA_CATEGORIES, type CaseContext, type IshikawaCategory } from './types';
import { hasCausalEvidence, type BlindEvidence } from './blindEvidence';
import { SECTION } from '../../core/ai/promptSections';
import { BRANCH_GUIDE, SAFETY_RULES, renderEvidence } from './prompts';

export interface DerivedWhyStep {
    stepNo: number;
    question: string;
    answer: string;
    /** The input fact that backs this step. */
    evidence: string;
}

export interface RuledOut {
    category: string;
    reason: string;
}

export interface IndependentFinding {
    /** Null = the evidence does not support choosing a branch. */
    rootCauseCategory: IshikawaCategory | string | null;
    /** A hypothesis, or a statement of what is missing. Never a confirmed cause. */
    rootCauseStatement: string;
    supportingEvidence?: string[];
    contradictingEvidence?: string[];
    derivedFiveWhy: DerivedWhyStep[];
    ruledOut: RuledOut[];
    runnerUpCategory: string | null;
    runnerUpReason: string | null;
    confidence: number;
    evidenceGaps: string[];
}

export interface AgreementVerdict {
    recordedCategory: string | null;
    aiCategory: string | null;
    /** Null = nothing to compare, or the check was not blind. */
    agrees: boolean | null;
    aiStepCount: number;
    recordedStepCount: number;
}

export interface IndependentAnalysis {
    finding: IndependentFinding;
    verdict: AgreementVerdict;
    /** Recorded answers found in the blind evidence. Empty = clean. */
    leaks: string[];
}

const STRINGS = { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 240 } } as const;

export const INDEPENDENT_SCHEMA = {
    type: 'object',
    properties: {
        rootCauseCategory: { type: 'string', nullable: true, enum: [...ISHIKAWA_CATEGORIES] },
        rootCauseStatement: { type: 'string', maxLength: 320 },
        supportingEvidence: STRINGS,
        contradictingEvidence: STRINGS,
        derivedFiveWhy: {
            type: 'array',
            maxItems: 5,
            items: {
                type: 'object',
                properties: {
                    stepNo: { type: 'integer' },
                    question: { type: 'string', maxLength: 160 },
                    answer: { type: 'string', maxLength: 240 },
                    evidence: { type: 'string', maxLength: 200 },
                },
                required: ['stepNo', 'question', 'answer', 'evidence'],
            },
        },
        ruledOut: {
            type: 'array',
            maxItems: 5,
            items: {
                type: 'object',
                properties: {
                    category: { type: 'string', enum: [...ISHIKAWA_CATEGORIES] },
                    reason: { type: 'string', maxLength: 240 },
                },
                required: ['category', 'reason'],
            },
        },
        runnerUpCategory: { type: 'string', nullable: true, enum: [...ISHIKAWA_CATEGORIES] },
        runnerUpReason: { type: 'string', nullable: true, maxLength: 240 },
        confidence: { type: 'number' },
        evidenceGaps: STRINGS,
    },
    required: ['rootCauseCategory', 'rootCauseStatement', 'derivedFiveWhy', 'ruledOut', 'confidence', 'evidenceGaps'],
} as const;

export const INDEPENDENT_SYSTEM_PROMPT = `
Bạn là người kiểm tra độc lập trong điều tra sự cố thiết bị của bệnh viện (phạm vi vận hành, không phải lâm sàng).
Bạn chỉ nhận bằng chứng thô: tài liệu nguồn, các quan sát về thời điểm, dòng thời gian do hệ thống tính, số đo kiểm tra và biện pháp tạm thời. Bạn không được biết kết luận của ai.

${SAFETY_RULES}

VIỆC CẦN LÀM
1. Chọn tối đa một nhánh nguyên nhân khả dĩ nhất trong sáu nhánh. ${BRANCH_GUIDE} Nếu bằng chứng không đủ để chọn, đặt rootCauseCategory = null và nói rõ còn thiếu gì. Trả lời "chưa đủ bằng chứng" là câu trả lời đúng khi đúng là vậy.
2. rootCauseStatement: một câu, nêu nguyên nhân sâu nhất còn có bằng chứng, không dừng ở bộ phận hỏng khi tài liệu cho biết vì sao nó hỏng mà không ai phát hiện. Nếu có chọn nhánh, bắt đầu bằng "Giả thuyết (chưa xác minh):". Nếu không, bắt đầu bằng "Chưa đủ bằng chứng".
3. supportingEvidence: dữ kiện ủng hộ giả thuyết. contradictingEvidence: dữ kiện trái chiều. Mỗi mục trích một dữ kiện có thật trong đầu vào.
4. derivedFiveWhy: chỉ đi tiếp khi bước sau còn có bằng chứng. 0 bước cũng được. Không kéo cho đủ 5.
5. ruledOut: chỉ liệt kê nhánh mà bằng chứng thật sự loại trừ, kèm lý do cụ thể. Nhánh chưa được kiểm tra thì không đưa vào.
6. evidenceGaps: cần thu thập thêm gì để kiểm chứng.
7. runnerUpCategory: nhánh thứ hai người điều tra nên kiểm tra, lý do ghi ở runnerUpReason. Khi nguyên nhân chọn là quy trình, đó thường là nhánh của chi tiết, vật tư, số đo hay môi trường đã hỏng. Để null khi bằng chứng không gợi ý nhánh nào khác.

CÁCH CÂN BẰNG CHỨNG
- Số đo ngoài giới hạn đã ghi là dữ kiện mạnh, nhưng chỉ cho biết có bất thường, chưa cho biết vì sao.
- Mã lỗi trong nhật ký cho biết thiết bị báo gì, không tự nó chứng minh nguyên nhân.
- Khi timeline có mâu thuẫn, không chọn nguồn nào; nêu cả hai.
- Ưu tiên nguyên nhân hệ thống và quy trình; không mặc định quy cho một cá nhân.

Viết tiếng Việt, ngắn gọn. Chỉ trả JSON đúng schema.

VÍ DỤ (giả định, không phải dữ kiện của sự cố này)
Đầu vào chỉ có phiếu báo "tủ VD-01 kêu to", không có số đo và không có nhật ký.
{"rootCauseCategory":null,"rootCauseStatement":"Chưa đủ bằng chứng để chọn nhánh nguyên nhân.","supportingEvidence":[],"contradictingEvidence":[],"derivedFiveWhy":[],"ruledOut":[],"runnerUpCategory":null,"runnerUpReason":null,"confidence":0.1,"evidenceGaps":["Nhật ký thiết bị","Số đo kiểm tra khi có hiện tượng"]}
`.trim();

export function buildIndependentPrompt(evidence: BlindEvidence): string {
    return [
        renderEvidence(SECTION.blindEvidence, evidence),
        '',
        'Chỉ dựa trên bằng chứng trên, hãy đưa ra kết quả kiểm tra độc lập.',
    ].join('\n');
}

/** The answer used, without calling a model, when nothing on record could support a cause. */
export function insufficientFinding(context: Pick<CaseContext, 'checks' | 'sources'>): IndependentFinding | null {
    if (hasCausalEvidence(context)) return null;
    return {
        rootCauseCategory: null,
        rootCauseStatement: 'Chưa đủ bằng chứng để chọn nhánh nguyên nhân: không có số đo kiểm tra và không có nhật ký thiết bị.',
        supportingEvidence: [],
        contradictingEvidence: [],
        derivedFiveWhy: [],
        ruledOut: [],
        runnerUpCategory: null,
        runnerUpReason: null,
        confidence: 0,
        evidenceGaps: ['Số đo kiểm tra thiết bị', 'Nhật ký thiết bị quanh thời điểm sự cố'],
    };
}

export function compareWithRecorded(finding: IndependentFinding, context: CaseContext): AgreementVerdict {
    const recorded = context?.rootCause?.category ?? null;
    const aiCategory = finding?.rootCauseCategory || null;
    return {
        recordedCategory: recorded,
        aiCategory,
        agrees: recorded && aiCategory ? recorded.toLowerCase() === aiCategory.toLowerCase() : null,
        aiStepCount: finding?.derivedFiveWhy?.length ?? 0,
        recordedStepCount: context?.fiveWhy?.length ?? 0,
    };
}

type Loose = Record<string, unknown>;

const rows = (v: unknown): Loose[] =>
    (Array.isArray(v) ? v.filter((x): x is Loose => Boolean(x) && typeof x === 'object') : []);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
const category = (v: unknown): string | null =>
    ISHIKAWA_CATEGORIES.find((c) => c.toLowerCase() === str(v).toLowerCase()) ?? null;

/** Shapes a model answer. Unknown categories become null rather than a new branch. */
export function normalizeFinding(raw: unknown): IndependentFinding {
    const value = (raw && typeof raw === 'object' ? raw : {}) as Loose;
    const chosen = category(value.rootCauseCategory);
    const ruledOut = rows(value.ruledOut)
        .map((r) => ({ category: category(r.category), reason: str(r.reason) }))
        .filter((r): r is RuledOut => r.category !== null && r.category !== chosen)
        .filter((r, i, all) => all.findIndex((x) => x.category === r.category) === i);
    const confidence = Number(value.confidence);
    const runnerUp = category(value.runnerUpCategory);
    const runnerUpCategory = runnerUp === chosen ? null : runnerUp;

    return {
        rootCauseCategory: chosen,
        rootCauseStatement: str(value.rootCauseStatement),
        supportingEvidence: strings(value.supportingEvidence),
        contradictingEvidence: strings(value.contradictingEvidence),
        derivedFiveWhy: rows(value.derivedFiveWhy)
            .filter((s) => str(s.question) && str(s.answer))
            .slice(0, 5)
            .map((s, i) => ({ stepNo: i + 1, question: str(s.question), answer: str(s.answer), evidence: str(s.evidence) })),
        ruledOut,
        runnerUpCategory,
        runnerUpReason: runnerUpCategory ? str(value.runnerUpReason) || null : null,
        confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0,
        evidenceGaps: strings(value.evidenceGaps),
    };
}
