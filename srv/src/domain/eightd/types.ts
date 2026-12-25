/**
 * Data contract of the 8D pipeline.
 *
 *   IncidentPayload (JSON)  →  CaseContext  →  EightDResult
 *
 * `CaseContext` is the most important boundary of the product: it is the set of
 * recorded facts. Everything after it may only restate these facts. A number, a
 * time, an equipment code or a source that is not here does not exist, and
 * `sources` on every discipline exists to catch a model that says otherwise.
 */

import type { Observation, Timeline } from '../../../../shared/incident-timeline';

export type { Observation, Timeline };

export const SOURCE_KINDS = [
    'incident-slip', 'device-log', 'handover-note', 'maintenance-record', 'inspection-report', 'other',
] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export interface IncidentSource {
    /** 'S1', 'S2' … observations point at it. */
    sourceId: string;
    kind: SourceKind | string;
    title: string;
    text: string;
    /** manual | import | smartreader | smartreader-mock | smartvoice | smartvoice-mock */
    origin: string;
    recordedBy?: string | null;
}

/**
 * The one input format: form, JSON import, OCR intake, seed data and re-analysis
 * all go through it. Every field may be missing; missing stays missing.
 */
export interface IncidentPayload {
    schemaVersion?: string;
    incidentId: string;
    symptomShortText: string;
    description?: string | null;
    recordStatus?: string | null;
    severity?: string | null;
    foundDate?: string | null;
    completionDate?: string | null;
    referenceNumber?: string | null;
    hospital?: { hospitalId?: string | null; name?: string | null } | null;
    department?: { departmentId?: string | null; name?: string | null } | null;
    equipment?: {
        equipmentId?: string | null; name?: string | null; equipmentClass?: string | null;
        model?: string | null; location?: string | null;
    } | null;
    incidentType?: { code?: string | null; text?: string | null } | null;
    errorCode?: string | null;
    operationalImpact?: { description?: string | null; affectedCount?: number | null; affectedUnit?: string | null } | null;
    sources?: IncidentSource[];
    observations?: Observation[];
    checks?: {
        checkItem: string; reading?: string | null; lowerLimit?: number | null; upperLimit?: number | null;
        uom?: string | null; result?: 'Pass' | 'Fail' | '' | null; equipmentId?: string | null;
    }[];
    responsibility?: { reportedBy?: string | null; coordinator?: string | null; departmentRep?: string | null } | null;

    // ── Present only on investigated cases (history, or typed by people) ─────
    causesIshikawa?: {
        category: string; description: string; metricValue?: string | null;
        isRootCause?: boolean | 'Y' | 'N'; source?: string;
    }[];
    fiveWhyChain?: { stepNo: number; question: string; answer: string; evidenceCitation?: string }[];
    actions?: {
        actionType: 'Containment' | 'Corrective' | 'Preventive'; actionText: string; status?: string;
        taskProcessor?: string | null; plannedEndDate?: string | null; timeEffort?: number | null;
    }[];
    teamAssignments?: TeamRow[];
    isIsNot?: { is: string; isNot: string; notes?: string | null } | null;
    riskLink?: { riskId: string; description?: string | null } | null;
    lessonsLearned?: { whatWorked: string; whatDidnt: string } | null;
}

export const ISHIKAWA_CATEGORIES = [
    'Man', 'Machine', 'Method', 'Material', 'Measurement', 'Environment',
] as const;
export type IshikawaCategory = (typeof ISHIKAWA_CATEGORIES)[number];

/** Ánh xạ do chính dataset khai ở `schema.enumerations.action_type_to_8d_step`. */
export const ACTION_TYPE_TO_STEP = {
    Containment: 'D3',
    Corrective: 'D5',
    Preventive: 'D7',
} as const;

export interface ActionRow {
    lineNo: number;
    actionType: string;
    actionText: string;
    status: string;

    /**
     * ── Ba trường Quality Task, chỉ có ở case đóng TRONG app ──
     * Dataset nhập vào không mang người thực hiện, công sức hay hạn của từng
     * hành động — nó chỉ mang một câu văn và một trạng thái. Nên ba trường này
     * là optional chứ không phải bắt buộc-nhưng-rỗng: `undefined` ở đây nói
     * "nguồn không có", khác hẳn với "có mà bỏ trống".
     *
     * `taskCode`/`taskCodeGroup` KHÔNG nằm ở đây: chúng suy ra từ `actionText`
     * ở đúng một chỗ (`writeHistoricalCase`), nên mọi đường vào kho đều mã hoá
     * bằng cùng một bộ luật.
     */
    taskProcessor?: string | null;
    timeEffort?: number | null;
    plannedEndDate?: string | null;
}

export interface TeamRow {
    partnerId: string;
    partnerName: string;
    functionTitle: string;
    partnerRole: string;
    email?: string | null;
    phone?: string | null;
}

export const CHECK_RESULTS = ['Pass', 'Fail'] as const;
export type CheckResult = (typeof CHECK_RESULTS)[number];

export function isCheckResult(v: unknown): v is CheckResult {
    return CHECK_RESULTS.includes(String(v ?? '').trim() as CheckResult);
}

/** One reading taken while checking the equipment. */
export interface CheckRow {
    checkItem: string;
    reading: string;
    /** Limits as display/citation text, e.g. '1.2 – 1.6 bar'. */
    limitText: string;
    lowerLimit: number | null;
    upperLimit: number | null;
    uom: string | null;
    /** Decided by the person who checked; never inferred. */
    result: CheckResult | null;
    equipmentId?: string | null;
    /** result → numeric limits → null. Null is "cannot tell", never "fine". */
    outOfLimit: boolean | null;
}

export interface HistoricalCheck {
    recordId: string;
    equipmentId: string;
    equipmentClass?: string | null;
    departmentId?: string | null;
    checkItem: string;
    reading?: string | null;
    uom?: string | null;
    conforming: boolean;
    recordDate?: string | null;
}

export interface IshikawaRow {
    category: string;
    description: string;
    metricValue: string | null;
    isRootCause: boolean;
    source: string;
}

export interface FiveWhyRow {
    stepNo: number;
    question: string;
    answer: string;
    evidenceCitation: string;
    /** Bước được đánh dấu '(root cause)' trong câu hỏi. */
    isRootCauseStep: boolean;
}

/** The recorded facts of one case. The only thing a model is ever shown. */
export interface CaseContext {
    incidentId: string;

    header: {
        symptomShortText: string;
        description: string;
        recordStatus: string;
        severity: string;
        foundDate: string | null;
        completionDate: string | null;
        operationalImpact: string;
        affectedCount: number | null;
        affectedUnit: string | null;
        teamSize: number | null;
        referenceNumber?: string | null;
    };

    /** Empty string = not recorded. */
    asset: {
        hospitalId: string;
        hospitalName: string;
        departmentId: string;
        departmentName: string;
        equipmentId: string;
        equipmentName: string;
        equipmentClass: string;
        equipmentModel: string;
        errorCode: string;
        location: string;
        incidentTypeCode: string;
        incidentTypeText: string;
    };

    sources: IncidentSource[];
    observations: Observation[];
    /** Always `computeTimeline(observations)`; never produced by a model. */
    timeline: Timeline;
    checks: CheckRow[];
    /** Routine check history: the comparison population for Is / Is-Not. */
    historicalChecks?: HistoricalCheck[];

    isIsNot: { is: string; isNot: string; notes: string | null } | null;

    /** The Ishikawa row a person marked as root cause, if any. */
    rootCause: { category: string; description: string; metricValue: string | null; source: string } | null;

    ishikawa: IshikawaRow[];
    fiveWhy: FiveWhyRow[];

    actions: {
        containment: ActionRow[];  // → D3
        corrective: ActionRow[];   // → D5
        preventive: ActionRow[];   // → D7
    };

    team: { leader: TeamRow | null; members: TeamRow[] };

    risk: { riskId: string; description: string; equipmentClass?: string | null } | null;
    lessonsLearned: { whatWorked: string; whatDidnt: string } | null;

    responsibility: {
        reportedBy: string | null;
        coordinator: string | null;
        departmentRep: string | null;
    };

    /** Input keys the mapper did not recognise. */
    unmapped: Record<string, unknown>;
    /** Mapper warnings: missing or unusual data that does not block. */
    gaps: string[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Bước 2 — báo cáo
// ─────────────────────────────────────────────────────────────────────────────

export const DISCIPLINE_CODES = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8'] as const;
export const STEP_CODES = DISCIPLINE_CODES;
export type DisciplineCode = (typeof DISCIPLINE_CODES)[number];
export type StepCode = DisciplineCode;

export const DISCIPLINE_TITLES: Record<DisciplineCode, string> = {
    D1: 'Lập nhóm điều tra',
    D2: 'Mô tả sự cố',
    D3: 'Biện pháp tạm thời',
    D4: 'Phân tích nguyên nhân gốc',
    D5: 'Hành động khắc phục',
    D6: 'Xác minh hiệu quả',
    D7: 'Phòng ngừa tái diễn',
    D8: 'Đóng hồ sơ',
};

export interface DisciplineDraft {
    code: DisciplineCode;
    sequence: number;
    title: string;
    /** 1-2 câu, plain text, ≤500 ký tự. */
    summary: string;
    /** Markdown. */
    content: string;
    actionItems: string[];
    /**
     * Đường dẫn về CaseContext, ví dụ 'actions.containment#1',
     * 'ishikawa.Machine', 'fiveWhy#2'. Rỗng nghĩa là discipline này không dựa
     * trên fact nào — chỉ chấp nhận được khi `dataBacked` là false.
     */
    sources: string[];
    confidence: number;
    /** false = không có dữ liệu nguồn, model suy luận. D6 luôn false. */
    dataBacked: boolean;
    /** Flexible D1-D4 output. Form Editor field keys are paths inside this object. */
    data?: Record<string, unknown>;
}

export interface EightDResult {
    internalSummary: string;
    /** Exactly 8 entries, ordered by `sequence`. */
    disciplines: DisciplineDraft[];
}

export interface AnalyzeOutcome {
    context: CaseContext;
    result: EightDResult;
    /**
     * Kết luận model tự rút ra khi CHƯA thấy đáp án, kèm kết quả đối chiếu.
     * Kiểu để lỏng ở đây nhằm tránh vòng import với `independentAnalysis.ts`.
     */
    independent: unknown;
    models: { parse: string; analyze: string };
    /**
     * Tiền lệ đã chấm điểm trong lượt chạy này — `{ union, byStep, profileByStep }`.
     *
     * Kiểu để lỏng vì `findPrecedents.ts` import ngược lại file này. Nó được lưu
     * nguyên văn vào `Reports.precedentsJson` để màn hình đọc lại đúng bộ tiền lệ
     * mà báo cáo đã dựa vào, thay vì chấm lại và có thể ra kết quả khác.
     */
    precedents?: unknown;
    tokensUsed: number;
    durationMs: number;
    /** Ghi chú của postProcess: chỗ nào phải chữa sau khi model trả về. */
    repairs: string[];
    runtime?: Partial<Record<DisciplineCode, {
        formSchemaJson: string;
        validationJson: string;
        configVersion: string;
        resultJson: string;
    }>>;
}

/** Lỗi có mã HTTP, để tầng service ánh xạ thẳng sang `req.error`. */
export class PipelineError extends Error {
    constructor(
        message: string,
        readonly code: number = 500,
        readonly details?: unknown,
    ) {
        super(message);
        this.name = 'PipelineError';
    }
}
