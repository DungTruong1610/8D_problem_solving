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
import { FIELD_LABEL } from '../../../../shared/incident-timeline';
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
    /** What was compared when nothing speaks against the hypothesis. */
    contradictionCheck?: string;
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

/**
 * `branchReview` comes first because a model writes its answer in this order: the six
 * branches are weighed before one is chosen, not justified after.
 */
export const INDEPENDENT_SCHEMA = {
    type: 'object',
    properties: {
        branchReview: {
            type: 'array',
            minItems: 6,
            maxItems: 6,
            items: {
                type: 'object',
                properties: {
                    category: { type: 'string', enum: [...ISHIKAWA_CATEGORIES] },
                    verdict: { type: 'string', enum: ['supported', 'opposed', 'untested'] },
                    fact: { type: 'string', maxLength: 240 },
                },
                required: ['category', 'verdict', 'fact'],
            },
        },
        rootCauseCategory: { type: 'string', nullable: true, enum: [...ISHIKAWA_CATEGORIES] },
        rootCauseStatement: { type: 'string', maxLength: 320 },
        supportingEvidence: STRINGS,
        contradictingEvidence: STRINGS,
        contradictionCheck: { type: 'string', maxLength: 300 },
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
        runnerUpCategory: { type: 'string', nullable: true, enum: [...ISHIKAWA_CATEGORIES] },
        runnerUpReason: { type: 'string', nullable: true, maxLength: 240 },
        confidence: { type: 'number' },
        evidenceGaps: STRINGS,
    },
    required: [
        'branchReview', 'rootCauseCategory', 'rootCauseStatement', 'supportingEvidence', 'contradictingEvidence', 'contradictionCheck',
        'derivedFiveWhy', 'confidence', 'evidenceGaps',
    ],
} as const;

export const INDEPENDENT_SYSTEM_PROMPT = `
Bạn là người kiểm tra độc lập trong điều tra sự cố thiết bị của bệnh viện (phạm vi vận hành, không phải lâm sàng).
Bạn chỉ nhận bằng chứng thô: tài liệu nguồn, các quan sát về thời điểm, dòng thời gian do hệ thống tính, số đo kiểm tra và biện pháp tạm thời. Bạn không được biết kết luận của ai.

${SAFETY_RULES}

VIỆC CẦN LÀM, THEO ĐÚNG THỨ TỰ
1. branchReview: xét đủ sáu nhánh, mỗi nhánh một dòng, trước khi chọn. verdict = "supported" khi có dữ kiện chỉ về nhánh đó; "opposed" khi có dữ kiện cho thấy nhánh đó không phải (ví dụ số đo của đúng bộ phận hay điều kiện đó nằm trong giới hạn); "untested" khi hồ sơ không có dữ kiện nào, và khi đó fact để rỗng. fact trích đúng một dữ kiện có thật. ${BRANCH_GUIDE}
2. rootCauseCategory: tối đa một nhánh khả dĩ nhất. Nếu bằng chứng không đủ để chọn, đặt null và nói rõ còn thiếu gì. "Chưa đủ bằng chứng" là câu trả lời đúng khi đúng là vậy.
3. rootCauseStatement: một câu, nêu nguyên nhân sâu nhất còn có bằng chứng, không dừng ở bộ phận hỏng khi tài liệu cho biết vì sao nó hỏng mà không ai phát hiện. Nếu có chọn nhánh, bắt đầu bằng "Giả thuyết (chưa xác minh):". Nếu không, bắt đầu bằng "Chưa đủ bằng chứng".
4. supportingEvidence: dữ kiện ủng hộ giả thuyết. Mỗi mục trích một dữ kiện có thật trong đầu vào.
5. contradictingEvidence: hãy thử bác bỏ chính giả thuyết của mình. Tìm dữ kiện làm nó yếu đi: số đo trong giới hạn ở nơi đáng lẽ phải sai; lần kiểm tra gần nhất đạt; thiết bị chạy lại được khi chưa sửa gì; mốc giờ mâu thuẫn; dữ kiện hợp với nhánh khác hơn. Mỗi mục trích một dữ kiện có thật và nói vì sao nó trái chiều. Không lặp lại supportingEvidence, không đưa "chưa có dữ liệu" vào đây (cái đó thuộc evidenceGaps).
6. contradictionCheck: nếu đã tìm mà không có dữ kiện trái chiều nào, để contradictingEvidence rỗng và ghi ở đây một câu nêu những dữ kiện nào đã đối chiếu. Không được bịa ra dữ kiện trái chiều cho đủ. Nếu đã có mục trái chiều thì để rỗng.
7. derivedFiveWhy: chỉ đi tiếp khi bước sau còn có bằng chứng. 0 bước cũng được. Không kéo cho đủ 5.
8. evidenceGaps: cần thu thập thêm gì để kiểm chứng.
9. runnerUpCategory: nhánh thứ hai người điều tra nên kiểm tra, lý do ghi ở runnerUpReason. Khi nguyên nhân chọn là quy trình, đó thường là nhánh của chi tiết, vật tư, số đo hay môi trường đã hỏng. Để null khi bằng chứng không gợi ý nhánh nào khác.

CÁCH CÂN BẰNG CHỨNG
- Số đo ngoài giới hạn đã ghi là dữ kiện mạnh, nhưng chỉ cho biết có bất thường, chưa cho biết vì sao.
- Số đo trong giới hạn cũng là dữ kiện: nó làm yếu nhánh cần số đo đó phải sai.
- Mã lỗi trong nhật ký cho biết thiết bị báo gì, không tự nó chứng minh nguyên nhân.
- Khi timeline có mâu thuẫn, không chọn nguồn nào; nêu cả hai.
- Ưu tiên nguyên nhân hệ thống và quy trình; không mặc định quy cho một cá nhân.

Viết tiếng Việt, ngắn gọn. Chỉ trả JSON đúng schema.

VÍ DỤ (giả định, không phải dữ kiện của sự cố này)
Tủ VD-01 báo nhiệt độ cao, nhiệt độ buồng 11 °C (giới hạn 2 – 8), quạt dàn ngưng 0 vòng/phút, nhiệt độ phòng 24 °C (giới hạn 18 – 28), tủ tự mát lại sau khi mở cửa phòng 20 phút.

{"branchReview":[{"category":"Man","verdict":"untested","fact":""},{"category":"Machine","verdict":"supported","fact":"Quạt dàn ngưng 0 vòng/phút"},{"category":"Method","verdict":"untested","fact":""},{"category":"Material","verdict":"untested","fact":""},{"category":"Measurement","verdict":"untested","fact":""},{"category":"Environment","verdict":"opposed","fact":"Nhiệt độ phòng 24 °C, trong giới hạn 18 – 28"}],"rootCauseCategory":"Machine","rootCauseStatement":"Giả thuyết (chưa xác minh): quạt dàn ngưng của tủ VD-01 không quay nên tủ không thải được nhiệt.","supportingEvidence":["Quạt dàn ngưng 0 vòng/phút","Nhiệt độ buồng 11 °C, ngoài giới hạn 2 – 8"],"contradictingEvidence":["Tủ tự mát lại sau 20 phút dù chưa sửa quạt: nếu quạt hỏng hẳn thì tủ khó tự phục hồi"],"contradictionCheck":"","derivedFiveWhy":[{"stepNo":1,"question":"Vì sao buồng tủ nóng?","answer":"Tủ không thải được nhiệt","evidence":"Quạt dàn ngưng 0 vòng/phút"}],"runnerUpCategory":null,"runnerUpReason":null,"confidence":0.6,"evidenceGaps":["Dòng điện cấp cho quạt","Lịch bảo trì quạt"]}

Khi đầu vào chỉ có lời báo "tủ VD-01 kêu to", không số đo và không nhật ký: cả sáu nhánh là "untested", rootCauseCategory null, rootCauseStatement "Chưa đủ bằng chứng để chọn nhánh nguyên nhân.", các danh sách khác rỗng, confidence 0.1, evidenceGaps nêu nhật ký thiết bị và số đo.
`.trim();

/**
 * Recorded facts that a hypothesis has to survive: readings within limits and sources
 * that disagree. Listed by code, because a model that has found its explanation tends
 * to pass over what does not fit.
 */
export function factsToWeigh(evidence: BlindEvidence): string[] {
    const within = evidence.checks.filter((c) => c.outOfLimit === false && c.reading.trim()).map((c) => {
        const reading = c.uom && !c.reading.includes(c.uom) ? `${c.reading} ${c.uom}` : c.reading;
        return `"${c.checkItem}": ${reading}, trong giới hạn${c.limitText ? ` (${c.limitText})` : ''}.`;
    });
    const disputed = evidence.timeline.conflicts.map((field) => {
        const values = evidence.timeline.fields[field].candidates.map((o) => `${o.value} (nguồn ${o.sourceId})`);
        return `Các nguồn mâu thuẫn về ${FIELD_LABEL[field].toLowerCase()}: ${values.join(', ')}.`;
    });
    return [...within, ...disputed];
}

export function buildIndependentPrompt(evidence: BlindEvidence): string {
    const facts = factsToWeigh(evidence);
    return [
        renderEvidence(SECTION.blindEvidence, evidence),
        '',
        ...(facts.length ? [
            '## DỮ KIỆN PHẢI CÂN',
            ...facts.map((f) => `- ${f.replace(/\s+/g, ' ')}`),
            'Với từng dữ kiện trên, hãy tự hỏi nó có làm yếu giả thuyết hay bác bỏ một nhánh không. Có thì đưa vào contradictingEvidence hoặc branchReview; không liên quan thì bỏ qua.',
            '',
        ] : []),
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

/** Facts against the hypothesis; repeating a supporting one does not count. */
function against(value: Loose): string[] {
    const support = new Set(strings(value.supportingEvidence).map((t) => t.toLowerCase()));
    return strings(value.contradictingEvidence).filter((t) => !support.has(t.toLowerCase()));
}

/** What the answer skipped, in words for the model, or undefined. Asked again once (see `callAndParse`). */
export function missingFromFinding(raw: unknown): string | undefined {
    const value = (raw && typeof raw === 'object' ? raw : {}) as Loose;
    const reviewed = new Set(rows(value.branchReview).map((r) => category(r.category)));
    const missing = ISHIKAWA_CATEGORIES.filter((c) => !reviewed.has(c));
    const problems = [
        missing.length ? `branchReview has no row for ${missing.join(', ')}` : '',
        category(value.rootCauseCategory) && !against(value).length && !str(value.contradictionCheck)
            ? 'contradictingEvidence is empty and contradictionCheck does not say which facts were compared; '
                + 'list the recorded facts that weaken the hypothesis, or name the facts you compared. Never invent one'
            : '',
    ].filter(Boolean);
    return problems.length ? `${problems.join('; ')}.` : undefined;
}

/** Shapes a model answer. Unknown categories become null rather than a new branch. */
export function normalizeFinding(raw: unknown): IndependentFinding {
    const value = (raw && typeof raw === 'object' ? raw : {}) as Loose;
    const chosen = category(value.rootCauseCategory);
    // Ruled out means a recorded fact speaks against the branch; "not checked" is not that.
    const opposed = rows(value.branchReview).filter((r) => r.verdict === 'opposed' && str(r.fact)).map((r) => ({ category: r.category, reason: r.fact }));
    const ruledOut = [...opposed, ...rows(value.ruledOut)]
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
        contradictingEvidence: against(value),
        contradictionCheck: str(value.contradictionCheck),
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
