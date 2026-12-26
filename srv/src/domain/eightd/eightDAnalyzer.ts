/**
 * 8D pipeline.
 *
 *   IncidentPayload
 *     → validateDataset, mapCase   (code)  recorded facts; times only from the timeline
 *     → deriveFacts                (code)  arithmetic over those facts
 *     → diagnoseIndependently      (AI)    blind check, never sees the recorded conclusion
 *     → findPrecedentsByStep       (code + optional re-rank)
 *     → one call per discipline    (AI)    each one passes through postProcess
 *     → summary                    (AI)
 *
 * A failed model call fails the run. No substitute text is ever produced; the
 * mock provider is chosen at start-up only and reports itself as `mock`.
 */

import cds from '@sap/cds';
import { currentAiAccess } from '../../core/ai/access';
import { mayBeTheRequest } from '../../core/ai/http';
import { complete, resolveModel } from '../../core/ai/llmClient';
import { ANALYZE_FALLBACK_MODEL } from '../../config/ai';
import { blockingIssues, validateDataset } from './datasetValidator';
import { mapCase } from './caseMapper';
import {
    BUDGET,
    SUMMARIES_SCHEMA,
    buildSingleDisciplineSchema,
    type ContextEnrichment,
} from './schemas';
import {
    STRUCTURE_SYSTEM_PROMPT,
    SUMMARIES_SYSTEM_PROMPT,
    buildSingleStepPrompt,
    buildSingleStepSystemPrompt,
    buildSummariesPrompt,
    type StepRanking,
} from './prompts';
import { getDisciplineGuide, getStepPromptRuntimeConfig } from './precedent/configRepository';
import {
    emptyPerStepPrecedents,
    findPrecedentsByStep,
    type PerStepPrecedents,
} from './precedent/findPrecedents';
import { STEP_CODES } from './precedent/profileRepository';
import { planStepWaves } from './stepGraph';
import { callAndParse, isTruncated } from './jsonExtract';
import { guardModelOutput, postProcess } from './postProcess';
import {
    buildRuntimeSources,
    buildStepDataSchema,
    getPath,
    normalizeStepConfig,
    setPath,
    syncLegacyFields,
    validateFlexibleResult,
    type RuntimeStepConfig,
} from './runtimeConfig';
import { auditBlindEvidence, buildBlindEvidence } from './blindEvidence';
import {
    INDEPENDENT_SCHEMA,
    INDEPENDENT_SYSTEM_PROMPT,
    missingFromFinding,
    buildIndependentPrompt,
    compareWithRecorded,
    insufficientFinding,
    normalizeFinding,
    type IndependentAnalysis,
} from './independentAnalysis';
import {
    DISCIPLINE_TITLES,
    PipelineError,
    type AnalyzeOutcome,
    type CaseContext,
    type DisciplineCode,
    type DisciplineDraft,
    type EightDResult,
} from './types';

export interface StepCompleteOutcome {
    discipline: DisciplineDraft;
    runtimeInfo?: {
        resultJson?: string;
        formSchemaJson?: string;
        validationJson?: string;
        configVersion?: string;
    };
    context: CaseContext;
    independent: IndependentAnalysis;
    precedents: PerStepPrecedents;
}

export type StepCompleteCallback = (outcome: StepCompleteOutcome) => Promise<void>;

const LOG = cds.log('eightd');

const ACTIVITY_ANALYZE = 'analyzeDefect';
const ACTIVITY_STRUCTURE = 'analyzeDefectStructuredFields';
/** Chẩn đoán mù dùng activity riêng để admin chỉnh model/budget độc lập. */
const ACTIVITY_DIAGNOSE = 'reviewQuality';

/**
 * Kiểm "đủ ruột" cho output một bước — validate của `callAndParse`.
 *
 * Parse chỉ bắt được JSON hỏng; loại hỏng thật sự gặp với model nhỏ là JSON
 * HỢP LỆ nhưng khuyết — thiếu `rootCause.ishikawaBoard`, row 5-Why không có
 * `answer`. Schema đã khai các ràng buộc này, nhưng schema đi qua orchestration
 * không phải lúc nào cũng được thực thi tuyệt đối; đây là chốt kiểm phía mình.
 * Trả về mô tả chỗ thiếu ⇒ `callAndParse` gọi lại đúng một lần kèm chỉ dẫn đó.
 *
 * `data` trống hoàn toàn thì KHÔNG báo: đó là đường fallback envelope phẳng,
 * lượt `ACTIVITY_STRUCTURE` phía sau sẽ điền — retry ở đây chỉ phí một lời gọi.
 */
function missingRequiredData(config: RuntimeStepConfig | undefined, rawValue: any): string | undefined {
    const fields = config?.formSchema?.fields;
    if (!fields?.length) return undefined;
    const draft = rawValue?.disciplines?.[0] ?? rawValue;
    const data = draft?.data;
    if (!data || typeof data !== 'object' || !Object.keys(data).length) return undefined;

    const problems: string[] = [];
    for (const field of fields) {
        if (field.source && field.source !== 'ai_enrichment') continue;
        // Chịu cả hai kiểu khoá model hay trả: lồng theo path và khoá phẳng có dấu chấm.
        const value = getPath(data, field.key) ?? (data as Record<string, unknown>)[field.key];
        // An empty list is a legitimate answer: retrying would push the model to invent rows.
        const empty = value === undefined || value === null || value === '';
        if (field.constraints.required && empty) {
            problems.push(`data.${field.key} is missing or empty`);
            continue;
        }
        const itemRequired = field.items?.required;
        if (Array.isArray(value) && itemRequired?.length) {
            for (const [index, row] of value.entries()) {
                if (!row || typeof row !== 'object') continue;
                const absent = itemRequired.filter((key) => {
                    const item = (row as Record<string, unknown>)[key];
                    return item === undefined || item === null || item === '';
                });
                if (absent.length) problems.push(`data.${field.key}[${index + 1}] is missing ${absent.join(', ')}`);
            }
        }
    }
    return problems.length ? `${problems.slice(0, 8).join('; ')}.` : undefined;
}

/** Model call whose failure is reported as such: there is no substitute output. */
async function ask(...args: Parameters<typeof complete>): ReturnType<typeof complete> {
    try {
        return await complete(...args);
    } catch (error) {
        if (error instanceof PipelineError) throw error;
        const reason = error instanceof Error ? error.message : String(error);
        throw Object.assign(
            new PipelineError(`Không gọi được mô hình AI (${reason}). Không có nội dung thay thế nào được tạo.`, 502),
            { cause: error },
        );
    }
}

/** Arithmetic and comparisons over recorded facts. No model, so nothing to invent. */
export function deriveFacts(context: CaseContext): ContextEnrichment {
    const facts: string[] = [];
    const { timeline } = context;
    if (timeline.downtimeMinutes !== null) {
        facts.push(
            `Thời gian ngừng theo timeline: ${timeline.downtimeMinutes} phút `
            + `(${timeline.downtimeConfirmed ? 'hai mốc đã được xác nhận' : 'mốc ghi nhận, chưa được xác nhận'}).`,
        );
    }
    for (const c of context.checks) {
        if (!c.outOfLimit) continue;
        const reading = c.uom && !c.reading.includes(c.uom) ? `${c.reading} ${c.uom}` : c.reading;
        facts.push(`"${c.checkItem}": ${reading || 'chưa có số đo'}, không đạt${c.limitText ? ` (giới hạn ${c.limitText})` : ''}.`);
    }
    return { derivedFacts: facts };
}

// ─────────────────────────────────────────────────────────────────────────────
// Bước AI 2 — chẩn đoán mù
//
// Model chỉ thấy bằng chứng thô; chuỗi 5-Why, đáp án root cause, action khắc
// phục và FMEA đều bị cắt. Nó phải tự suy ra. Đây là bước duy nhất trong pipeline
// mà kết quả KHÔNG THỂ có được bằng cách chép lại input.
// ─────────────────────────────────────────────────────────────────────────────

export async function diagnoseIndependently(
    context: CaseContext,
): Promise<{ analysis: IndependentAnalysis; tokens: number }> {
    let tokens = 0;

    // Nothing on record can support a cause: say so without asking a model.
    const insufficient = insufficientFinding(context);
    if (insufficient) {
        return { analysis: { finding: insufficient, verdict: compareWithRecorded(insufficient, context), leaks: [] }, tokens };
    }

    const evidence = buildBlindEvidence(context);
    // Audited on every run, not only in tests.
    const leaks = auditBlindEvidence(evidence, context);
    if (leaks.length) LOG.warn(`Bằng chứng mù còn lộ đáp án: ${leaks.join(' ')}`);

    const prompt = buildIndependentPrompt(evidence);
    const { value } = await callAndParse<unknown>(ACTIVITY_DIAGNOSE, async (repairHint) => {
        const res = await ask(
            [
                { role: 'system', content: INDEPENDENT_SYSTEM_PROMPT },
                { role: 'user', content: repairHint ? `${prompt}\n\n## CORRECTION\n${repairHint}` : prompt },
            ],
            {
                activity: ACTIVITY_DIAGNOSE,
                // Claude ignores a thinking budget below 1024, so temperature 0 reaches
                // the model (see effectiveThinkingBudget in core/ai/llmClient.ts).
                temperature: 0,
                max_tokens: BUDGET.diagnose.maxTokens,
                thinkingBudget: BUDGET.diagnose.thinkingBudget,
                responseMimeType: 'application/json',
                responseSchema: INDEPENDENT_SCHEMA as unknown as Record<string, unknown>,
            },
        );
        tokens += res.usage?.totalTokens ?? 0;
        return { content: res.content, finishReason: res.finishReason };
    }, missingFromFinding);

    const finding = guardModelOutput(normalizeFinding(value), context);
    const verdict = compareWithRecorded(finding, context);
    // A check that saw the answer cannot corroborate it.
    if (leaks.length) verdict.agrees = null;

    LOG.info(`Kiểm tra độc lập: ${verdict.aiCategory ?? 'chưa đủ bằng chứng'} (hồ sơ ghi: ${verdict.recordedCategory ?? 'chưa ghi'})`);

    return { analysis: { finding, verdict, leaks }, tokens };
}

// ─────────────────────────────────────────────────────────────────────────────
// Bước AI 3 — sinh báo cáo
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Thứ hạng tiền lệ của từng bước D, tính trên danh sách hợp nhất đã đánh số.
 *
 * `PerStepPrecedents` giữ tám kết quả đầy đủ; prompt chỉ cần biết bước nào xếp
 * hạng mã case nào với điểm nào. Chuyển đổi ở đây để `prompts.ts` không phải biết
 * gì về profile.
 */
function toStepRankings(perStep: PerStepPrecedents): Record<string, StepRanking> {
    return Object.fromEntries(
        STEP_CODES.map((code) => {
            const result = perStep.byStep[code];
            return [code, {
                profileKey: result.profileKey,
                profileLabel: result.profileLabel,
                maxScore: result.maxScore,
                incidentIds: result.precedents.map((p) => p.incidentId),
                scores: Object.fromEntries(result.precedents.map((p) => [p.incidentId, p.score])),
            } satisfies StepRanking];
        }),
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// Progressive Step Generator — sinh & emit từng step D1..D8
// ─────────────────────────────────────────────────────────────────────────────

async function generateReportProgressive(
    context: CaseContext,
    enrichment: ContextEnrichment,
    independent: IndependentAnalysis,
    perStep: PerStepPrecedents,
    onStepComplete?: StepCompleteCallback,
    initialCompleted?: Map<string, DisciplineDraft>,
    targetStepCodes: readonly DisciplineCode[] = STEP_CODES,
): Promise<{
    result: EightDResult;
    tokens: number;
    configs: Partial<Record<import('./types').DisciplineCode, RuntimeStepConfig>>;
    inputs: Partial<Record<import('./types').DisciplineCode, Record<string, unknown>>>;
    diagnostics: Partial<Record<import('./types').DisciplineCode, unknown[]>>;
    repairs: string[];
}> {
    let tokens = 0;
    const repairs: string[] = [];

    // Cả tám bước, không phải D1–D4.
    const configurableCodes = STEP_CODES;
    const configs = Object.fromEntries(await Promise.all(configurableCodes.map(async (code) => [code, await getStepPromptRuntimeConfig(code)] as const)));
    const effectiveConfigs = Object.fromEntries(configurableCodes.flatMap((code) => {
        const config = configs[code];
        if (!config) return [];
        try {
            normalizeStepConfig(code, config);
            return [[code, config]];
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            if (!message.startsWith('Data Schema and Form Editor fields must match.')) throw error;
            return [[code, { ...config, inputSchemaJson: '' }]];
        }
    })) as typeof configs;

    const normalizedConfigs = Object.fromEntries(configurableCodes.flatMap((code) => {
        const config = effectiveConfigs[code];
        return config ? [[code, normalizeStepConfig(code, config)]] : [];
    })) as Partial<Record<import('./types').DisciplineCode, RuntimeStepConfig>>;

    const stepSources = Object.fromEntries(
        STEP_CODES.map((code) => [
            code,
            buildRuntimeSources(context, enrichment, independent, perStep.byStep[code].precedents),
        ]),
    ) as Record<string, Record<string, unknown>>;
    const unionSources = buildRuntimeSources(context, enrichment, independent, perStep.union);
    const resolved = Object.fromEntries(Object.keys(normalizedConfigs).map((code) => [code, { input: stepSources[code] ?? unionSources, diagnostics: [] }]));
    const stepRankings = toStepRankings(perStep);

    const disciplineGuides = await getDisciplineGuide();
    /** Bước đã sinh xong, tra theo mã — thứ tự D1..D8 dựng lại ở cuối. */
    const completed = new Map<string, DisciplineDraft>(initialCompleted ? initialCompleted.entries() : []);

    /**
     * Xếp hàng các lượt ghi DB.
     *
     * `onStepComplete` ghi trên transaction dùng chung của job nền, mà một
     * transaction chỉ giữ một connection. Các bước trong cùng một đợt chạy song
     * song, nên gọi thẳng là hai lệnh ghi chồng lên nhau trên đúng connection
     * đó — đúng loại lỗi mà phần đầu `eightDRepository.ts` cảnh báo.
     *
     * Xếp hàng lại thì phần đắt (gọi model) vẫn song song, chỉ vài chục
     * mili-giây ghi là tuần tự. Đây cũng là thứ khiến cờ `savedContext` bên
     * `eightDService` an toàn: không có hai callback nào chạy chồng nhau.
     */
    let writeQueue: Promise<unknown> = Promise.resolve();
    const emitStep = (outcome: StepCompleteOutcome): Promise<void> => {
        const write = writeQueue.then(() => onStepComplete?.(outcome));
        // Nuốt lỗi ở BẢN SAO dùng để nối hàng đợi, không phải ở `write`: bước
        // gọi vẫn nhận lỗi và làm hỏng cả lượt phân tích như mong muốn, nhưng
        // hàng đợi không chết theo.
        writeQueue = write.catch(() => undefined);
        return write.then(() => undefined);
    };

    /**
     * Sinh đúng một bước.
     *
     * `precedingDisciplines` được chụp tại thời điểm bắt đầu đợt chứ không đọc
     * `completed` trực tiếp: các bước trong cùng một đợt chạy song song, đọc
     * trực tiếp sẽ khiến prompt phụ thuộc vào bước nào về đích trước — cùng một
     * input có thể ra hai báo cáo khác nhau.
     */
    const runStep = async (
        code: (typeof STEP_CODES)[number],
        precedingDisciplines: DisciplineDraft[],
    ): Promise<DisciplineDraft> => {
        const stepGuide = disciplineGuides[code];
        const stepConstraintJson = effectiveConfigs[code as keyof typeof effectiveConfigs]?.constraintsJson;
        let stepConstraintText = '';
        if (stepConstraintJson) {
            try {
                if ((JSON.parse(stepConstraintJson) as { enabled?: boolean }).enabled !== false) {
                    stepConstraintText = stepConstraintJson;
                }
            } catch { /* invalid admin JSON is ignored; saving rejects new ones */ }
        }

        const systemPrompt = buildSingleStepSystemPrompt(code, stepGuide, stepConstraintText);
        const inputSchemaJson = effectiveConfigs[code as keyof typeof effectiveConfigs]?.inputSchemaJson;
        const formSchemaJson = effectiveConfigs[code as keyof typeof effectiveConfigs]?.formSchemaJson;

        const renderPrompt = () => buildSingleStepPrompt(
            code,
            context,
            enrichment,
            independent,
            perStep.union,
            stepRankings[code],
            precedingDisciplines,
            inputSchemaJson,
            formSchemaJson,
        );

        const stepConfig = normalizedConfigs[code as keyof typeof normalizedConfigs];
        // Ràng buộc `data` theo đúng Form Editor: enum, minItems, kiểu phần tử
        // mảng. Model nhỏ đọc prompt rồi vẫn trả sai enum; schema thì không cãi
        // được. Cũng nhờ vậy lượt `ACTIVITY_STRUCTURE` bên dưới hầu như không
        // phải chạy.
        const dataSchema = buildStepDataSchema(stepConfig);

        // Đường lui: nếu AI Core từ chối schema lồng nhau thì gọi lại bằng
        // envelope phẳng thay vì để cả báo cáo chết. Chỉ thử lại đúng một lần và
        // chỉ khi lượt đầu dùng schema chặt — lỗi thật vẫn nổi lên bình thường.
        let strictSchemaRejected = false;

        // Nhãn kèm mã bước: `analyzeDefect` là tên activity dùng chung cho cả tám
        // bước lẫn lượt viết tóm tắt, nên lỗi chỉ ghi activity thì không biết
        // bước nào hỏng.
        const stepCall = (modelOverride?: string) => async (repairHint?: string) => {
            const callWith = async (
                schema: Record<string, unknown> | undefined,
                temperature = 0.2,
                extraHint?: string,
            ) => ask(
                [
                    { role: 'system', content: systemPrompt },
                    {
                        role: 'user',
                        content: [
                            renderPrompt(),
                            repairHint ? `\n\n## CORRECTION\n${repairHint}` : '',
                            extraHint ? `\n\n## CORRECTION\n${extraHint}` : '',
                        ].join(''),
                    },
                ],
                {
                    activity: ACTIVITY_ANALYZE,
                    // Lượt leo thang ép model mạnh hơn cho ĐÚNG lời gọi này;
                    // resolveModel theo activity vẫn quyết mọi lượt bình thường.
                    ...(modelOverride ? { model: modelOverride } : {}),
                    temperature,
                    max_tokens: BUDGET.stepAnalyze.maxTokens,
                    thinkingBudget: BUDGET.stepAnalyze.thinkingBudget,
                    responseMimeType: 'application/json',
                    responseSchema: buildSingleDisciplineSchema(schema),
                },
            );

            const useStrict = Boolean(dataSchema) && !strictSchemaRejected;
            let res;
            try {
                res = await callWith(useStrict ? dataSchema : undefined);
            } catch (error: any) {
                if (!useStrict || !mayBeTheRequest(error?.cause)) throw error;
                strictSchemaRejected = true;
                LOG.warn(
                    `${code}: mô hình từ chối schema dựng từ Form Editor, gọi lại bằng envelope phẳng. ` +
                    `Các ràng buộc enum/minItems của bước này sẽ chỉ còn được kiểm ở backend. ` +
                    `Nguyên nhân: ${error?.message ?? error}`,
                );
                res = await callWith(undefined);
            }

            // ── Thoát vòng lặp thoái hoá ──
            // Gemini 2.5 (nhất là flash) khi bị ép schema ở temperature thấp có
            // thể rơi vào vòng lặp: sinh đi sinh lại cùng một cụm cho tới khi
            // dùng SẠCH max_tokens (`finishReason=length`, produced == trần).
            // Google khuyến nghị chạy dòng 2.5 ở temperature mặc định 1.0 —
            // phân phối hẹp của 0.2 khiến model kẹt trong vòng lặp không thoát
            // nổi. Claude/Haiku không dính vì không dùng constrained decoding
            // serving-side kiểu đó — khớp đúng quan sát "Haiku trở lên thì
            // không sao, riêng flash là bị".
            //
            // Gọi lại NGUYÊN VẸN một lần với temperature 1.0: lấy mẫu khác đi
            // thường đủ để thoát. Vẫn cắt thì `assertNotTruncated` ném lỗi như
            // thường — không giấu vấn đề bằng retry vô hạn.
            if (isTruncated(res.finishReason)) {
                tokens += res.usage?.totalTokens ?? 0;
                LOG.warn(
                    `${code}: model dùng sạch ${BUDGET.stepAnalyze.maxTokens} token ở temperature 0.2 ` +
                    `(dấu hiệu vòng lặp thoái hoá của Gemini khi ép schema). ` +
                    `Gọi lại một lần ở temperature 0.7 kèm chỉ dẫn chống lặp.`,
                );
                // 0.7 chứ không phải 1.0: phá vòng lặp chỉ cần phân phối rộng
                // hơn hẳn 0.2, không cần ngẫu nhiên tối đa. 1.0 cũng thoát được
                // nhưng đổi lấy văn phong lan man — tức chữa lỗi này bằng cách
                // tạo ra lỗi khác.
                //
                // Chỉ dẫn kèm theo mới là phần nhắm đúng bệnh: nói thẳng rằng
                // lần trước đã lặp và bị cắt. Nhiệt độ chỉ mở đường thoát; câu
                // này mới cho model biết phải thoát đi đâu.
                res = await callWith(
                    useStrict && !strictSchemaRejected ? dataSchema : undefined,
                    0.7,
                    'Lượt trước lặp lại cùng một cụm cho tới khi hết ngân sách và bị cắt. '
                    + 'Viết mỗi ô MỘT lần, ngắn gọn, không nhắc lại điều đã viết.',
                );
            }

            tokens += res.usage?.totalTokens ?? 0;
            return {
                content: res.content,
                finishReason: res.finishReason,
                limits: {
                    maxTokens: BUDGET.stepAnalyze.maxTokens,
                    thinkingBudget: BUDGET.stepAnalyze.thinkingBudget,
                    model: (res as any).model,
                    produced: (res.usage as any)?.completionTokens ?? res.usage?.totalTokens,
                },
            };
        };

        let parsedStep = await callAndParse<any>(
            `${code}/${ACTIVITY_ANALYZE}`,
            stepCall(),
            (value) => missingRequiredData(stepConfig, value),
        );

        // ── Thang leo model ──
        // Haiku + retry-có-chỉ-dẫn vẫn khuyết trường bắt buộc thì gọi đúng MỘT
        // lượt trên model mạnh hơn và lấy bản đủ hơn. Đường vui (đa số lượt chạy)
        // không tốn gì; đường hỏng đổi vài giây lấy một bước trọn vẹn. Leo thang
        // chết vì bất cứ lý do gì thì giữ kết quả sẵn có — cơ chế cứu không được
        // phép trở thành lý do hỏng.
        const unresolved = missingRequiredData(stepConfig, parsedStep.value);
        // Khoá của người dùng chỉ có một model: không có model nào để leo lên.
        if (unresolved && ANALYZE_FALLBACK_MODEL && !(await currentAiAccess()).model) {
            const currentModel = await resolveModel(ACTIVITY_ANALYZE);
            if (currentModel !== ANALYZE_FALLBACK_MODEL) {
                LOG.warn(
                    `${code}: sau retry vẫn thiếu trường bắt buộc (${unresolved}) - `
                    + `leo thang một lượt lên ${ANALYZE_FALLBACK_MODEL}.`,
                );
                try {
                    const escalated = await callAndParse<any>(
                        `${code}/${ACTIVITY_ANALYZE}@fallback`,
                        stepCall(ANALYZE_FALLBACK_MODEL),
                    );
                    const escalatedIssue = missingRequiredData(stepConfig, escalated.value);
                    if (!escalatedIssue || escalatedIssue.length < unresolved.length) parsedStep = escalated;
                } catch (error: any) {
                    LOG.warn(`${code}: leo thang thất bại (${error?.message ?? error}); giữ kết quả sẵn có.`);
                }
            }
        }
        const rawStepValue = parsedStep.value;

        let discipline: DisciplineDraft = rawStepValue.disciplines ? rawStepValue.disciplines[0] : rawStepValue;
        if (!discipline || discipline.code !== code) {
            discipline = {
                code,
                sequence: STEP_CODES.indexOf(code) + 1,
                title: DISCIPLINE_TITLES[code],
                summary: rawStepValue.summary ?? '',
                content: rawStepValue.content ?? '',
                actionItems: Array.isArray(rawStepValue.actionItems) ? rawStepValue.actionItems : [],
                sources: Array.isArray(rawStepValue.sources) ? rawStepValue.sources : [],
                // Nothing claimed means nothing backed.
                confidence: typeof rawStepValue.confidence === 'number' ? rawStepValue.confidence : 0,
                dataBacked: typeof rawStepValue.dataBacked === 'boolean' ? rawStepValue.dataBacked : false,
                data: rawStepValue.data ?? {},
            };
        }

        // Form field contract extraction if configured & not already populated by step prompt
        const stepFormSchema = effectiveConfigs[code as keyof typeof effectiveConfigs]?.formSchemaJson;
        const hasPopulatedData = discipline.data && typeof discipline.data === 'object' && Object.keys(discipline.data).length > 0;
        if (stepFormSchema && !hasPopulatedData) {
            try {
                const schema = JSON.parse(stepFormSchema);
                const configuredFields = (schema.fields ?? []).map((f: any) => ({
                    code,
                    path: f.binding?.trim() || f.key,
                    type: f.dataType,
                    label: f.label,
                    required: Boolean(f.constraints?.required),
                    items: f.items,
                    properties: f.properties,
                })).filter((f: any) => f.path);

                if (configuredFields.length) {
                    const structuredSchema = {
                        type: 'object',
                        properties: {
                            fields: {
                                type: 'array',
                                items: {
                                    type: 'object',
                                    properties: {
                                        code: { type: 'string', enum: [code] },
                                        path: { type: 'string' },
                                        valueJson: { type: 'string' },
                                    },
                                    required: ['code', 'path', 'valueJson'],
                                },
                            },
                        },
                        required: ['fields'],
                    };

                    const structured = await callAndParse<{ fields: Array<{ code: string; path: string; valueJson: string }> }>(ACTIVITY_STRUCTURE, async (repairHint) => {
                        const res = await ask([
                            { role: 'system', content: STRUCTURE_SYSTEM_PROMPT },
                            {
                                role: 'user',
                                content: JSON.stringify({
                                    contracts: configuredFields,
                                    verifiedContext: stepSources[code] ?? unionSources,
                                    report: [discipline],
                                    correction: repairHint || undefined,
                                }),
                            },
                        ], {
                            activity: ACTIVITY_STRUCTURE,
                            temperature: 0,
                            max_tokens: BUDGET.structure.maxTokens,
                            thinkingBudget: BUDGET.structure.thinkingBudget,
                            responseMimeType: 'application/json',
                            responseSchema: structuredSchema,
                        });
                        tokens += res.usage?.totalTokens ?? 0;
                        return { content: res.content, finishReason: res.finishReason };
                    });

                    const allowedPaths = new Map(configuredFields.map((f: any) => [f.path, f]));
                    for (const field of structured.value.fields ?? []) {
                        if (!allowedPaths.has(field.path)) continue;
                        try {
                            setPath(discipline.data ??= {}, field.path, JSON.parse(field.valueJson));
                        } catch {
                            LOG.warn(`Structured AI field ${code}.${field.path} returned invalid valueJson.`);
                        }
                    }
                }
            } catch (error) {
                if (error instanceof PipelineError) throw error;
                LOG.warn(`${code}: không điền được ô biểu mẫu (${error instanceof Error ? error.message : error}).`);
            }
        }

        // Models often split citations between the step and its form field; keep both before the form wins.
        if (Array.isArray(discipline.sources) && Array.isArray(discipline.data?.sources)) {
            discipline.data.sources = [...new Set([...discipline.sources, ...discipline.data.sources].map(String))];
        }
        syncLegacyFields(discipline);

        // Run postProcess for this discipline
        const singlePost = postProcess(
            { internalSummary: '', disciplines: [discipline] },
            context,
            enrichment,
            independent,
            perStep.union,
            stepConstraintText ? { [code]: stepConstraintText } : {},
            // Giới hạn đúng bước này. Thiếu tham số đây là `postProcess` trả về
            // cả tám ô và `[0]` luôn là D1 — mọi bước D2..D8 sẽ ghi đè lên D1
            // bằng placeholder, và báo cáo cuối cùng chỉ còn một dòng.
            [code],
            precedingDisciplines,
        );
        discipline = singlePost.result.disciplines.find((d) => d.code === code) ?? discipline;
        if (singlePost.repairs.length) repairs.push(...singlePost.repairs);

        let stepRuntimeInfo;
        if (stepConfig?.formSchema) {
            const violations = validateFlexibleResult(discipline, stepConfig, resolved[code]?.input ?? {});
            stepRuntimeInfo = {
                resultJson: JSON.stringify(discipline.data ?? {}),
                formSchemaJson: JSON.stringify(stepConfig.formSchema),
                validationJson: JSON.stringify({ version: 1, violations, inputDiagnostics: resolved[code]?.diagnostics ?? [], repairs: singlePost.repairs }),
                configVersion: stepConfig.configVersion,
            };
        }

        // Bất biến rẻ tiền, giá trị cao: `savePartialDiscipline` ghi theo
        // `discipline.code`, nên một bước trả về sai mã sẽ lặng lẽ ghi đè lên
        // bước khác — báo cáo mất dòng mà không có lỗi nào. Đúng lỗi đã xảy ra.
        if (discipline.code !== code) {
            throw new PipelineError(
                `Bước ${code} dựng ra discipline mang mã ${discipline.code}.`,
                502,
            );
        }

        completed.set(code, discipline);

        // Ghi xuống DB ngay khi bước xong — đây là toàn bộ mục đích của chế độ
        // progressive: người dùng mở được D1 trong lúc D5 còn đang chạy.
        await emitStep({
            discipline,
            runtimeInfo: stepRuntimeInfo,
            context,
            independent,
            precedents: perStep,
        });

        return discipline;
    };

    // Chạy theo đợt: bước trong cùng đợt không phụ thuộc nhau nên gọi song song.
    // Đây là chỗ đổi 8 lượt gọi nối đuôi thành 5 đợt — xem `stepGraph.ts`.
    const orderedCompleted = (): DisciplineDraft[] =>
        STEP_CODES.flatMap((code) => {
            const discipline = completed.get(code);
            return discipline ? [discipline] : [];
        });

    const waves = planStepWaves(targetStepCodes);
    for (const [index, wave] of waves.entries()) {
        const preceding = orderedCompleted();
        const startedAt = Date.now();
        const settled = await Promise.allSettled(wave.map((code) => runStep(code, preceding)));
        LOG.info(
            `Đợt ${index + 1}/${waves.length} [${wave.join(', ')}] xong sau ` +
            `${Math.round((Date.now() - startedAt) / 1000)}s`,
        );

        // Một bước hỏng không được kéo theo bảy bước kia: bảy bước còn lại đã
        // nằm trong DB và dùng được. Nhưng cũng không im lặng nuốt lỗi — tầng
        // service cần biết để đặt status `Failed` kèm nguyên nhân thật.
        const failure = settled.find((outcome) => outcome.status === 'rejected');
        if (failure) throw (failure as PromiseRejectedResult).reason;
    }

    const previousDisciplines = orderedCompleted();

    const summariesPrompt = buildSummariesPrompt(context, enrichment, previousDisciplines);
    const { value: summaries } = await callAndParse<{ internalSummary: string }>(`summaries/${ACTIVITY_ANALYZE}`, async (repairHint) => {
        const res = await ask(
            [
                { role: 'system', content: SUMMARIES_SYSTEM_PROMPT },
                {
                    role: 'user',
                    content: repairHint ? `${summariesPrompt}\n\n## CORRECTION\n${repairHint}` : summariesPrompt,
                },
            ],
            {
                activity: ACTIVITY_ANALYZE,
                temperature: 0.2,
                max_tokens: BUDGET.summaries.maxTokens,
                thinkingBudget: BUDGET.summaries.thinkingBudget,
                responseMimeType: 'application/json',
                responseSchema: SUMMARIES_SCHEMA,
            },
        );
        tokens += res.usage?.totalTokens ?? 0;
        return { content: res.content, finishReason: res.finishReason };
    });

    // The summary passes the same guards as the steps.
    const result: EightDResult = {
        internalSummary: postProcess(
            { internalSummary: summaries.internalSummary ?? '', disciplines: previousDisciplines },
            context, enrichment, independent, perStep.union, {}, ['D8'],
        ).result.internalSummary,
        disciplines: previousDisciplines,
    };

    return {
        result,
        tokens,
        configs: normalizedConfigs,
        inputs: Object.fromEntries(Object.entries(resolved).map(([c, item]) => [c, item.input])),
        diagnostics: Object.fromEntries(Object.entries(resolved).map(([c, item]) => [c, item.diagnostics])),
        repairs,
    };
}

/** Comparison history for D2 and the risk register entry for D7, by equipment class. */
async function enrichFromDatabase(context: CaseContext): Promise<void> {
    const { equipmentClass, departmentId } = context.asset;
    if (!cds.db || !equipmentClass) return;
    try {
        const records = await cds.run(
            SELECT.from('cnma.proresolve.EquipmentCheckRecords').where({ equipmentClass }).orderBy('recordDate desc'),
        );
        if (Array.isArray(records) && records.length) {
            context.historicalChecks = records.map((r: Record<string, unknown>) => ({
                recordId: String(r.recordId ?? ''),
                equipmentId: String(r.equipmentId ?? ''),
                equipmentClass: r.equipmentClass ? String(r.equipmentClass) : null,
                departmentId: r.departmentId ? String(r.departmentId) : null,
                checkItem: String(r.checkItem ?? ''),
                reading: r.reading ? String(r.reading) : null,
                uom: r.uom ? String(r.uom) : null,
                // Only an explicit false is non-conforming.
                conforming: r.conforming !== false && r.conforming !== 0,
                recordDate: r.recordDate ? String(r.recordDate) : null,
            }));
        }

        if (context.risk) return;
        const risks = await cds.run(SELECT.from('cnma.proresolve.RiskRegister').where({ equipmentClass }));
        const matching = (Array.isArray(risks) ? risks : [])
            .filter((r: Record<string, unknown>) => !r.departmentId || r.departmentId === departmentId);
        // Several entries: choosing one would be a guess.
        if (matching.length === 1) {
            context.risk = {
                riskId: String(matching[0].riskId ?? ''),
                description: String(matching[0].description ?? ''),
                equipmentClass,
            };
        } else if (matching.length > 1) {
            context.gaps.push(`Sổ rủi ro có ${matching.length} mục cho loại thiết bị này; người phụ trách cần chọn mục liên quan.`);
        }
    } catch (error) {
        LOG.warn(`Không bổ sung được dữ liệu từ CSDL: ${error instanceof Error ? error.message : error}`);
    }
}

/** Facts, the blind check and the precedents: everything the steps are written from. */
async function prepare(raw: unknown) {
    const context = mapCase(raw);
    // The register entry added below is reference data, not this case's answer,
    // so it must not be masked out of the blind evidence.
    const recordedRisk = context.risk;
    await enrichFromDatabase(context);

    const [{ analysis: independent, tokens }, perStep] = await Promise.all([
        diagnoseIndependently({ ...context, risk: recordedRisk }),
        findPrecedentsByStep(context, raw).catch((error: unknown) => {
            const reason = error instanceof Error ? error.message : String(error);
            LOG.warn(`Tìm tiền lệ thất bại, viết báo cáo không có tiền lệ: ${reason}`);
            return emptyPerStepPrecedents(`Không tìm được tiền lệ: ${reason}`);
        }),
    ]);
    return { context, enrichment: deriveFacts(context), independent, perStep, tokens };
}

/** `provider` is what `Reports.aiProvider` records; 'mock' must be shown as MOCK. */
export type AnalyzeOutcomeWithProvider = AnalyzeOutcome & { provider: string };

async function run(
    raw: unknown,
    started: number,
    onStepComplete?: StepCompleteCallback,
    initialCompleted?: Map<string, DisciplineDraft>,
    targetCodes?: readonly DisciplineCode[],
): Promise<AnalyzeOutcomeWithProvider> {
    const { context, enrichment, independent, perStep, tokens } = await prepare(raw);
    LOG.info(`Sự cố ${context.incidentId}: ${context.sources.length} nguồn, ${context.gaps.length} khoảng trống dữ liệu`);

    const generated = await generateReportProgressive(
        context, enrichment, independent, perStep, onStepComplete, initialCompleted, targetCodes,
    );

    const provider = (await currentAiAccess()).name;
    const analyzeModel = provider === 'mock' ? 'mock' : await resolveModel(ACTIVITY_ANALYZE);

    const runtime = Object.fromEntries(generated.result.disciplines.flatMap((discipline) => {
        const config = generated.configs[discipline.code];
        if (!config?.formSchema) return [];
        const violations = validateFlexibleResult(discipline, config, generated.inputs[discipline.code] ?? {});
        return [[discipline.code, {
            resultJson: JSON.stringify(discipline.data ?? {}),
            formSchemaJson: JSON.stringify(config.formSchema),
            validationJson: JSON.stringify({ version: 1, violations, inputDiagnostics: generated.diagnostics[discipline.code] ?? [], repairs: generated.repairs }),
            configVersion: config.configVersion,
        }]];
    }));

    return {
        context,
        result: generated.result,
        independent,
        provider,
        // Parsing is done by code.
        models: { parse: 'code', analyze: analyzeModel },
        precedents: perStep,
        tokensUsed: tokens + generated.tokens,
        durationMs: Date.now() - started,
        repairs: generated.repairs,
        runtime,
    };
}

/**
 * Runs the whole pipeline on an `IncidentPayload`.
 *
 * @throws {PipelineError} 400 for an unusable payload, 502 when the model fails or answers garbage
 */
export async function analyze(
    rawJson: string,
    onStepComplete?: StepCompleteCallback,
): Promise<AnalyzeOutcomeWithProvider> {
    const started = Date.now();

    let raw: unknown;
    try {
        raw = JSON.parse(rawJson);
    } catch (e) {
        throw new PipelineError(`Dữ liệu không phải JSON hợp lệ: ${e instanceof Error ? e.message : e}`, 400);
    }

    const blocking = blockingIssues(validateDataset(raw));
    if (blocking.length) {
        throw new PipelineError('Hồ sơ không dùng được để phân tích.', 400, blocking.map((i) => i.message));
    }
    return run(raw, started, onStepComplete);
}

/** Regenerates `fromStep` and the steps after it; earlier (edited) steps are inputs. */
export async function analyzeDownstreamReport(
    raw: unknown,
    existingDisciplines: Array<{ code: string; title?: string; summary?: string; content?: string; actionItems?: string; sources?: string; confidence?: number; dataBacked?: boolean; resultJson?: string }>,
    fromStep: DisciplineCode = 'D5',
    onStepComplete?: StepCompleteCallback,
): Promise<AnalyzeOutcomeWithProvider> {
    const fromIndex = STEP_CODES.indexOf(fromStep);
    const downstreamCodes: readonly DisciplineCode[] = fromIndex >= 0 ? STEP_CODES.slice(fromIndex) : (['D5', 'D6', 'D7', 'D8'] as const);
    const priorCodes: readonly string[] = fromIndex >= 0 ? STEP_CODES.slice(0, fromIndex) : ['D1', 'D2', 'D3', 'D4'];

    const initialCompleted = new Map<string, DisciplineDraft>();
    for (const row of existingDisciplines) {
        if (!priorCodes.includes(row.code)) continue;
        const code = row.code as DisciplineCode;
        let data = {};
        try { data = JSON.parse(row.resultJson || '{}'); } catch { /* keep the step without structured data */ }
        initialCompleted.set(code, {
            code,
            sequence: STEP_CODES.indexOf(code) + 1,
            title: row.title ?? DISCIPLINE_TITLES[code] ?? '',
            summary: row.summary ?? '',
            content: row.content ?? '',
            actionItems: typeof row.actionItems === 'string' ? JSON.parse(row.actionItems || '[]') : (Array.isArray(row.actionItems) ? row.actionItems : []),
            sources: typeof row.sources === 'string' ? JSON.parse(row.sources || '[]') : (Array.isArray(row.sources) ? row.sources : []),
            confidence: typeof row.confidence === 'number' ? row.confidence : 0,
            dataBacked: typeof row.dataBacked === 'boolean' ? row.dataBacked : false,
            data,
        });
    }

    return run(raw, Date.now(), onStepComplete, initialCompleted, downstreamCodes);
}
