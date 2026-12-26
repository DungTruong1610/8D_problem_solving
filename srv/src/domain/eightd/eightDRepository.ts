/**
 * Đọc/ghi báo cáo 8D.
 *
 * ── TUYỆT ĐỐI KHÔNG dùng `cds.tx()` ở tầng này ──
 * Driver SQLite của CAP giữ ĐÚNG MỘT connection cho mỗi tenant
 * (`libx/_runtime/sqlite/Service.js`), tuần tự hoá bằng cờ `_busy` và một hàng
 * đợi KHÔNG có timeout. Transaction chiếm connection ở `begin()` và chỉ nhả ở
 * `commit()`.
 *
 * Nghĩa là: tạo một transaction độc lập trong khi transaction khác đang mở =
 * tự khoá chính mình, treo vĩnh viễn. Bản đầu của file này mắc đúng lỗi đó —
 * `createReport` chạy lọt (chưa có tx nào mở), rồi `getGlobalModelConfig` mở tx
 * của request, rồi `saveResult` xếp hàng chờ mãi mãi. Cả bốn case seed đều treo
 * đủ 240 giây trước khi client bỏ cuộc.
 *
 * Mọi hàm ở đây dùng transaction sẵn có của lời gọi. Việc tách vòng đời được
 * giải quyết ở tầng trên bằng `cds.spawn` — xem `srv/src/services/eightDService.ts`.
 */

import cds from '@sap/cds';
import type { AnalyzeOutcome, CaseContext, DisciplineCode } from './types';
import {
    blockingPreviousStep,
    canReview,
    evaluateClosureGate,
    hasRole,
    normalizeStatus,
    reviewerRole,
    type ClosureGate,
    type ReviewStatus,
} from './review';
import {
    parseConfirmedFields,
} from './fieldConfirm';
import { assignedFieldFor, normalizeActionStatus, normalizeTasks } from '../../../../shared/action-task';
import { describeBlockers, evaluateDisciplineCompletion } from '../../../../shared/discipline-completion';
import { hospitalDate } from '../../../../shared/incident-timeline';
import {
    BEFORE_AFTER_MAX_CHARS,
    SNAPSHOT_MAX_CHARS,
    beforeAfter,
    buildDecisionSnapshot,
    buildTaskDoneSnapshot,
    capJson,
    newlyDoneTasks,
    traceIdOf,
    type AuditEventType,
    type ReportFacts,
} from './auditTrail';
import { evaluateStops, type ActionStep, type Stop } from './stops';
import { draftResultJson, isRootCauseMarkKey, personRootCause } from './personInput';
import { computeTimeline, FIELD_LABEL } from '../../../../shared/incident-timeline';
import { getPath } from './runtimeConfig';
import { removeClosedCaseFromLibrary, writeClosedCaseToLibrary, type WriteBackResult } from './precedent/closedCaseWriteBack';

const REPORTS = 'cnma.proresolve.Reports';
const DISCIPLINES = 'cnma.proresolve.Disciplines';
const REVIEW_EVENTS = 'cnma.proresolve.ReviewEvents';
const TASK_EVIDENCES = 'cnma.proresolve.TaskEvidences';
const HISTORICAL_TEAM_MEMBERS = 'cnma.proresolve.HistoricalTeamMembers';
const INCIDENTS = 'cnma.proresolve.Incidents';

export interface ReportRow {
    ID: string;
    incidentId: string;
    status: string;
    sourcePayload: string;
    aiProvider?: string | null;
}

/**
 * Ngày ISO, hoặc null cho mọi thứ khác. Kiểm cả regex lẫn `Date.parse`:
 * '2026-13-45' khớp regex nhưng không phải ngày.
 */
export function isoDateOrNull(v: unknown): string | null {
    if (typeof v !== 'string') return null;
    const s = v.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    return Number.isNaN(Date.parse(s)) ? null : s;
}

/** Trưởng nhóm trong `team.assignedRoster` của D1. Cả hai trường đều có thể rỗng. */
export interface TeamLeaderRef {
    name: string | null;
    partnerId: string | null;
}

/**
 * Trưởng nhóm trong `team.assignedRoster` của D1, hoặc null nếu chưa chốt.
 *
 * Trả về CẢ hai trường thay vì một chuỗi đã chọn sẵn, vì hai trường trả lời hai
 * câu hỏi khác nhau: `name` là thứ hiển thị được, `partnerId` là thứ tra được
 * trong danh bạ. Bảng nhân sự trong dữ liệu thật chỉ lưu `partnerId` — gộp sớm
 * thành một chuỗi là vứt mất khoá tra cứu và ép worklist hiện số hiệu.
 */
export function teamLeaderRefFrom(resultJson: unknown): TeamLeaderRef | null {
    let data: any;
    try {
        data = typeof resultJson === 'string' ? JSON.parse(resultJson) : resultJson;
    } catch { return null; }

    const roster = Array.isArray(data?.team?.assignedRoster) ? data.team.assignedRoster : [];
    const leader = roster.find((r: any) => r?.partnerRole === '8D Team Leader');
    if (!leader) return null;

    const name = String(leader.partnerName ?? '').trim();
    // `BP-100014` và `100014` là cùng một người. Danh bạ lưu dạng đã gọt tiền tố,
    // nên gọt ở đây, nếu không mọi lần tra đều trượt mà không báo gì.
    const partnerId = String(leader.partnerId ?? '').trim().replace(/^BP-/i, '');
    if (!name && !partnerId) return null;
    return { name: name || null, partnerId: partnerId || null };
}

/**
 * Tên trưởng nhóm suy ra CHỈ từ D1, không tra danh bạ.
 *
 * `partnerName` là thứ người đọc worklist cần; `partnerId` là thứ luôn có. Rơi
 * về ID còn hơn để trống — một ô trống nói "chưa chốt trưởng nhóm", điều đó ở
 * đây là sai. `syncTeamLeader` cải thiện thêm bằng cách tra danh bạ trước khi
 * chấp nhận số hiệu.
 */
export function teamLeaderFrom(resultJson: unknown): string | null {
    const ref = teamLeaderRefFrom(resultJson);
    return ref ? ref.name ?? ref.partnerId : null;
}

function numberOrNull(v: unknown): number | null {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

/** The four observed times and the downtime, as columns. Missing stays null. */
export function timeColumns(context: Pick<CaseContext, 'timeline'>) {
    const at = (value: string | null | undefined) => (value ? new Date(value).toISOString() : null);
    const fields = context.timeline?.fields;
    return {
        stoppedAt: at(fields?.stoppedAt.value),
        detectedAt: at(fields?.detectedAt.value),
        reportedAt: at(fields?.reportedAt.value),
        restoredAt: at(fields?.restoredAt.value),
        downtimeMinutes: context.timeline?.downtimeMinutes ?? null,
    };
}

/**
 * Tạo bản ghi ở trạng thái `Analyzing`.
 *
 * Gọi từ handler của request, nên nó commit ngay khi handler trả về — trước khi
 * pipeline AI bắt đầu chạy ở nền. Nhờ vậy UI thấy case "đang phân tích" ngay lập
 * tức thay vì chờ một phút không biết chuyện gì xảy ra.
 */
export async function createReport(
    payload: string,
    context: CaseContext,
    title?: string,
    /** `Incidents.ID` mà báo cáo này mở ra từ đó. */
    sourceIncidentId?: string | null,
    /**
     * Hai CAM KẾT do người mở 8D nhập. Hệ thống không tự bịa hạn: để trống thì
     * `dueDate` trống.
     */
    commitments?: {
        dueDate?: string | null;
        coordinator?: string | null;
    },
): Promise<string> {
    const ID = cds.utils.uuid();
    const { header, asset } = context;

    await INSERT.into(REPORTS).entries({
        ID,
        status: 'Analyzing',
        sourceIncidentId: sourceIncidentId?.trim() || null,

        incidentId: context.incidentId,
        symptomShortText: title?.trim() || header.symptomShortText,
        recordStatus: header.recordStatus || 'In Process',
        foundDate: header.foundDate,
        completionDate: header.completionDate,
        operationalImpact: header.operationalImpact || null,
        affectedCount: header.affectedCount,
        affectedUnit: header.affectedUnit,
        teamSize: header.teamSize,
        referenceNumber: header.referenceNumber ?? null,

        // `teamLeader` KHÔNG đặt ở đây: ghi khi người ta chốt nhóm ở D1.
        dueDate: isoDateOrNull(commitments?.dueDate),
        coordinator: commitments?.coordinator?.trim() || context.responsibility?.coordinator || null,

        hospitalId: asset.hospitalId || null,
        departmentId: asset.departmentId || null,
        departmentName: asset.departmentName || null,
        equipmentId: asset.equipmentId || null,
        equipmentName: asset.equipmentName || null,
        equipmentClass: asset.equipmentClass || null,
        equipmentModel: asset.equipmentModel || null,
        incidentTypeCode: asset.incidentTypeCode || null,
        incidentTypeText: asset.incidentTypeText || null,
        errorCode: asset.errorCode || null,
        severity: header.severity || null,
        ...timeColumns(context),

        rootCauseCategory: context.rootCause?.category ?? null,
        riskId: context.risk?.riskId ?? null,

        sourcePayload: payload,
        caseContext: JSON.stringify(context),
    });

    return ID;
}

export interface PartialDisciplineItem {
    discipline: import('./types').DisciplineDraft;
    runtime?: {
        resultJson?: string;
        formSchemaJson?: string;
        validationJson?: string;
        configVersion?: string;
    };
}

/** Ghi/Cập nhật một discipline riêng lẻ vào DB cho báo cáo. */
export async function savePartialDiscipline(
    reportID: string,
    item: PartialDisciplineItem,
): Promise<void> {
    const d = item.discipline;
    const stored = await SELECT.one.from(DISCIPLINES).columns('resultJson').where({ report_ID: reportID, code: d.code }) as any;
    await DELETE.from(DISCIPLINES).where({ report_ID: reportID, code: d.code });
    await INSERT.into(DISCIPLINES).entries({
        ID: cds.utils.uuid(),
        report_ID: reportID,
        code: d.code,
        sequence: d.sequence,
        title: d.title,
        summary: d.summary,
        content: d.content,
        actionItems: JSON.stringify(d.actionItems ?? []),
        sources: JSON.stringify(d.sources ?? []),
        confidence: d.confidence,
        dataBacked: d.dataBacked,
        resultJson: draftResultJson(item.runtime?.resultJson ?? JSON.stringify(d.data ?? {}), stored?.resultJson),
        formSchemaJson: item.runtime?.formSchemaJson ?? null,
        validationJson: item.runtime?.validationJson ?? null,
        configVersion: item.runtime?.configVersion ?? null,
        aiGenerated: true,
        reviewStatus: 'Draft',
        // Mọi bước bắt đầu ở "Not started". Trước đây là InProgress cho cả tám
        // bước, nên duyệt D1 xong thì D2 trông như TỰ chuyển sang "In process" —
        // bắt đầu một bước là thao tác của người, không phải hệ quả của bước trước.
        workState: 'NotStarted',
    });
}

/**
 * Sửa hạn cam kết và người điều phối của một case đã tạo.
 *
 * Khác `createReport`: ở đây `null` nghĩa là XOÁ, không phải "rơi về giá trị suy
 * từ payload". Đây là màn hình sửa — người dùng xoá ô ngày là muốn ô đó trống.
 *
 * Trả về `false` khi không có dòng nào mang `reportID` đó, để tầng service phân
 * biệt "sửa xong" với "không tìm thấy" mà không phải truy vấn thêm một lần.
 */
export async function setCaseCommitments(
    reportID: string,
    commitments: { dueDate: string | null; coordinator: string | null },
): Promise<boolean> {
    const affected = await UPDATE(REPORTS)
        .set({ dueDate: commitments.dueDate, coordinator: commitments.coordinator })
        .where({ ID: reportID });
    return Number(affected) > 0;
}

/** Ghi context, chẩn đoán mù và tiền lệ sớm cho report để UI đọc được ngay. */
export async function saveReportContext(
    reportID: string,
    context: CaseContext,
    independent?: unknown,
    precedents?: unknown,
): Promise<void> {
    const ind = independent as
        | { finding?: { confidence?: number }; verdict?: { recordedCategory?: string | null; aiCategory?: string; agrees?: boolean | null } }
        | undefined;
    // Chỉ lấp chỗ trống: `coordinator` có thể là cam kết người mở 8D vừa gõ.
    const current = await SELECT.one.from(REPORTS).columns('coordinator').where({ ID: reportID });

    await UPDATE(REPORTS).set({
        caseContext: JSON.stringify(context),
        coordinator: current?.coordinator ?? context.responsibility?.coordinator ?? null,
        riskId: context.risk?.riskId ?? null,
        precedentsJson: precedents ? JSON.stringify(precedents) : null,
        aiFinding: ind ? JSON.stringify(ind) : null,
        aiRootCause: ind?.verdict?.aiCategory ?? null,
        aiAgreesWithRecord: ind?.verdict?.recordedCategory ? (ind.verdict.agrees ?? null) : null,
        aiConfidence: numberOrNull(ind?.finding?.confidence),
    }).where({ ID: reportID });
}

/** Hoàn tất phân tích report: ghi tóm tắt, nhà cung cấp AI và số đo của lượt chạy. */
export async function finalizeReport(
    reportID: string,
    summaryInfo: {
        internalSummary?: string | null;
        /** 'mock' when no model was called; the UI badges it. */
        aiProvider?: string | null;
        models: { parse: string; analyze: string };
        tokensUsed: number;
        durationMs: number;
    },
): Promise<void> {
    await UPDATE(REPORTS).set({
        status: 'Analyzed',
        internalSummary: summaryInfo.internalSummary ?? null,
        aiProvider: summaryInfo.aiProvider ?? null,
        aiModelParse: summaryInfo.models.parse,
        aiModelAnalyze: summaryInfo.models.analyze,
        analyzedAt: new Date().toISOString(),
        tokensUsed: summaryInfo.tokensUsed,
        durationMs: summaryInfo.durationMs,
        errorMessage: null,
    }).where({ ID: reportID });
}

/** Ghi kết quả và chuyển sang `Analyzed`. Xoá disciplines cũ trước — xem `reanalyze`. */
export async function saveResult(reportID: string, outcome: AnalyzeOutcome, aiProvider?: string): Promise<void> {
    const { result, context, models, tokensUsed, durationMs } = outcome;

    // Only codes the run did not produce: each save below keeps what a person wrote on that step.
    await DELETE.from(DISCIPLINES)
        .where({ report_ID: reportID, code: { 'not in': result.disciplines.map((d) => d.code) } });
    for (const d of result.disciplines) {
        await savePartialDiscipline(reportID, {
            discipline: d,
            runtime: outcome.runtime?.[d.code],
        });
    }

    await saveReportContext(reportID, context, outcome.independent, outcome.precedents);

    await finalizeReport(reportID, {
        internalSummary: result.internalSummary,
        aiProvider,
        models,
        tokensUsed,
        durationMs,
    });
}

/** Ghi kết quả cho các bước downstream và cập nhật summary của report mà không xoá các bước trước. */
export async function saveDownstreamResult(
    reportID: string,
    outcome: AnalyzeOutcome,
    downstreamCodes: readonly DisciplineCode[],
    aiProvider?: string,
): Promise<void> {
    const { result, models, tokensUsed, durationMs } = outcome;

    for (const d of result.disciplines) {
        if (downstreamCodes.includes(d.code)) {
            await savePartialDiscipline(reportID, {
                discipline: d,
                runtime: outcome.runtime?.[d.code],
            });
        }
    }

    await finalizeReport(reportID, {
        internalSummary: result.internalSummary,
        aiProvider,
        models,
        tokensUsed,
        durationMs,
    });
}

/**
 * Đánh dấu thất bại.
 *
 * Giữ lại bản ghi thay vì xoá: một lần chạy hỏng có `errorMessage` thì còn debug
 * được, xoá đi thì người dùng chỉ thấy "không có gì xảy ra".
 */
export async function markFailed(reportID: string, message: string): Promise<void> {
    await UPDATE(REPORTS).set({
        status: 'Failed',
        // Cột giới hạn 1000 ký tự — cắt ở đây chứ đừng để DB ném lỗi rồi nuốt
        // mất nguyên nhân thật.
        errorMessage: message.slice(0, 1000),
    }).where({ ID: reportID });
}

/** Bản ghi tối thiểu cần cho `reanalyze`. `null` khi không tìm thấy. */
export async function getReportForRerun(reportID: string): Promise<ReportRow | null> {
    const row = await SELECT.one.from(REPORTS)
        .columns('ID', 'incidentId', 'status', 'sourcePayload', 'aiProvider')
        .where({ ID: reportID });
    return (row as ReportRow) ?? null;
}

/** Đặt lại trạng thái trước khi chạy lại, xoá luôn lỗi của lần trước. */
export async function markAnalyzing(reportID: string): Promise<void> {
    await UPDATE(REPORTS)
        .set({ status: 'Analyzing', errorMessage: null })
        .where({ ID: reportID });
}

/**
 * Đưa những bản ghi kẹt ở `Analyzing` về `Failed`.
 *
 * Chạy lúc khởi động. Job nền sống trong tiến trình; server chết giữa chừng thì
 * bản ghi kẹt ở `Analyzing` vĩnh viễn và UI quay vòng mãi không dừng. Dọn lúc
 * boot là cách duy nhất để phân biệt "đang chạy" với "đã chết từ lần trước".
 *
 * @returns Số bản ghi đã dọn
 */
export async function sweepStuckAnalyzing(): Promise<number> {
    const stuck = await SELECT.from(REPORTS).columns('ID').where({ status: 'Analyzing' });
    if (!stuck.length) return 0;

    await UPDATE(REPORTS).set({
        status: 'Failed',
        errorMessage: 'Máy chủ khởi động lại trong lúc đang phân tích. Chạy lại để có kết quả.',
    }).where({ status: 'Analyzing' });

    return stuck.length;
}

/** Mot dong nhom 8D nguoi dung da chot cho D1. */
export interface AssignedTeamRow {
    partnerId: string;
    partnerName: string;
    functionTitle: string;
    partnerRole: string;
}

/**
 * Ghi nhom 8D da chot vao `team.assignedRoster` cua discipline D1.
 *
 * -- Vi sao merge chu khong ghi de ca resultJson --
 * `resultJson` chua toan bo ket luan cua AI cho buoc do. Client gui len ca cuc
 * roi ghi de nghia la moi lan luu nhom, moi phan con lai deu bi thay bang ban
 * ma trinh duyet dang giu - va mot tab mo tu truoc se lang le keo du lieu cu ve.
 * Doc-sua-ghi o server chi dung mot khoa thi khong co duong nao de chuyen do xay ra.
 *
 * `aiGenerated` giu nguyen `true`: buoc nay VAN do AI sinh, chi rieng danh sach
 * nguoi la do con nguoi chot. Ha co xuong `false` se noi doi ve phan con lai.
 */
/**
 * Đồng bộ `Reports.teamLeader` sau mỗi lần `team.assignedRoster` của D1 đổi.
 *
 * -- Vi sao goi tu ca hai duong ghi --
 * `assignedRoster` sua duoc bang hai loi goi khac nhau: bang nhan su rieng
 * (`saveAssignedTeam`) va duong ghi truong chung (`saveDisciplineFieldValue`).
 * Chi dong bo o mot duong nghia la duong con lai lang le lam cot worklist lech
 * khoi D1 - va lech kieu do khong bao gio bao loi, no chi hien sai ten.
 *
 * Roster rong hoac khong co truong nhom thi ghi null: "chua chot" la mot cau
 * tra loi that, con de nguyen ten cu la noi doi ve mot nguoi da bi go ra.
 */
async function syncTeamLeader(reportID: string | null | undefined, data: unknown): Promise<void> {
    if (!reportID) return;
    await UPDATE(REPORTS).set({ teamLeader: await resolveTeamLeaderName(data) }).where({ ID: reportID });
}

/**
 * Tên trưởng nhóm để hiện trên worklist — tra danh bạ khi D1 chỉ lưu số hiệu.
 *
 * Bảng nhân sự lưu `{ partnerId, partnerRole }` và KHÔNG lưu tên: tên là dữ liệu
 * chủ, nhân bản nó vào từng case là để nó lệch khi người ta đổi tên. Nhưng cột
 * worklist thì phải đọc được — "100014" không nói cho ai biết ai đang giữ case.
 *
 * Nên tra `HistoricalTeamMembers`, đúng cái danh bạ mà widget bảng nhân sự dùng.
 * Không thấy thì vẫn ghi số hiệu: một số hiệu còn tra tay được, một ô trống thì
 * nói sai rằng chưa ai được giao.
 */
async function resolveTeamLeaderName(data: unknown): Promise<string | null> {
    const ref = teamLeaderRefFrom(data);
    if (!ref) return null;
    if (ref.name) return ref.name;
    if (!ref.partnerId) return null;

    // Danh bạ có một dòng cho mỗi lần tham gia case, nên cùng một người xuất hiện
    // nhiều lần — lấy dòng đầu có tên, thay vì dòng đầu bất kỳ (dòng đó có thể
    // rỗng tên và làm hỏng cả phép tra).
    const rows = await SELECT.from(HISTORICAL_TEAM_MEMBERS)
        .columns('partnerName')
        .where({ partnerId: { in: [ref.partnerId, `BP-${ref.partnerId}`] } });

    for (const row of rows ?? []) {
        const name = String((row as any).partnerName ?? '').trim();
        if (name) return name;
    }
    return ref.partnerId;
}

export async function saveAssignedTeam(
    disciplineID: string,
    roster: AssignedTeamRow[],
): Promise<void> {
    const row = await SELECT.one.from(DISCIPLINES)
        .columns('ID', 'code', 'report_ID', 'resultJson', 'reviewStatus', 'workState')
        .where({ ID: disciplineID });
    if (!row) throw Object.assign(new Error(`Không tìm thấy bước ${disciplineID}.`), { code: 404 });
    if (normalizeStatus((row as any).reviewStatus) === 'Approved') {
        throw Object.assign(
            new Error(`Bước ${row.code} đã duyệt và bị khóa. Mở lại bước để sửa.`),
            { code: 400 },
        );
    }
    if ((row as any).workState !== 'InProgress') {
        throw Object.assign(
            new Error(`Bước ${row.code} chưa ở trạng thái "Đang thực hiện". Chuyển trạng thái rồi mới sửa.`),
            { code: 400 },
        );
    }
    if (row.code !== 'D1') {
        throw Object.assign(
            new Error(`Chỉ D1 có bảng phân công nhóm; bước này là ${row.code}.`),
            { code: 400 },
        );
    }

    // resultJson hong hoac rong khong duoc lam hong luon thao tac luu: nhom nguoi
    // dung vua gan la du lieu that, con phan AI thi da hong san tu truoc.
    let data: Record<string, unknown> = {};
    try {
        const parsed = JSON.parse(String(row.resultJson ?? '{}'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            data = parsed as Record<string, unknown>;
        }
    } catch { /* bat dau tu object rong */ }

    const team = data.team && typeof data.team === 'object' && !Array.isArray(data.team)
        ? { ...(data.team as Record<string, unknown>) }
        : {};
    team.assignedRoster = roster;

    const next = { ...data, team };
    await UPDATE(DISCIPLINES)
        .set({ resultJson: JSON.stringify(next) })
        .where({ ID: disciplineID });
    await syncTeamLeader((row as any).report_ID, next);

    cds.log('eightd-repo').info(`Saved 8D team for discipline ${disciplineID}: ${roster.length} member(s)`);
}


/**
 * Nhung khoa trong `resultJson` ma NGUOI DUNG duoc ghi, theo tung buoc D.
 *
 * Danh sach trang, khong phai danh sach den: them mot buoc D moi thi phai chu y
 * khai bao o day. Khoa nao khong co trong danh sach thi bi tu choi - ke ca khi
 * client gui len dung ten.
 *
 * Moi khoa deu la khoa RIENG cua nguoi dung. Khong khoa nao trung voi khoa AI
 * ghi, nen mot lan luu khong bao gio de mat ket luan cua may.
 */
const HUMAN_WRITABLE_FIELDS: Readonly<Record<string, ReadonlySet<string>>> = Object.freeze({
    D1: new Set(['team.assignedRoster', 'team.roster']),
    D2: new Set([
        'problem.statementOverride',
        'problem.what',
        'problem.where',
        'problem.when',
        'problem.who',
        'problem.how',
        'problem.extent',
        'problem.is',
        'problem.isNot',
        'problem.isIsNotBasis',
    ]),
    D3: new Set(['containment.actions', 'containment.actionsOverride', 'containment.assignedActions', 'actionItems', 'actions']),
    D4: new Set([
        'whyChain',
        'ishikawaCustomFindings',
        'selectedRootCategory',
        'confirmedRootCategory',
        'rootCause.whyChain',
        'rootCause.ishikawa',
        'rootCause.fiveWhy',
        'rootCause.customFindings',
        'rootCause.statement',
        'rootCause.statementOverride',
        'statement',
    ]),
    D5: new Set(['corrective.actions', 'corrective.assignedActions', 'actionItems', 'actions']),
    D6: new Set(['verification.plan', 'verification.assignedActions', 'implementation.actions', 'implementation.assignedActions', 'actionItems', 'actions']),
    D7: new Set(['preventive.actions', 'preventive.assignedActions', 'preventive.fmea', 'preventive.maintenancePlan', 'prevention.actions', 'prevention.assignedActions', 'actionItems', 'actions']),
    D8: new Set(['closure.notes', 'closure.teamRecognition', 'closure.lessonsWhatWorked', 'closure.lessonsWhatDidNot']),
});

/**
 * Task (và bằng chứng của task) của một bước còn ghi được không.
 *
 * Mặc định: chỉ khi bước đang In process. Riêng D5: D5 chỉ giao việc và được
 * duyệt ngay khi có một task có người nhận; làm xong, nộp bằng chứng diễn ra ở
 * D6 — nên task của D5 ĐÃ DUYỆT vẫn ghi tự do, không cần mở lại D5.
 */
export function isTaskWorkOpen(
    code: string,
    discipline: { workState?: string | null; reviewStatus?: string | null },
): boolean {
    if (discipline.workState === 'InProgress') return true;
    return code === 'D5' && normalizeStatus(discipline.reviewStatus) === 'Approved';
}

/**
 * Ghi mot khoa vao `resultJson` cua mot discipline.
 *
 * Doc-sua-ghi o SERVER chu khong nhan ca cuc `resultJson` tu client: nhan ca cuc
 * nghia la mot tab mo tu truoc bam Save se lang le keo moi thu khac ve ban cu.
 */
/** D6 verifies the work D5 assigned: once approved, neither the tasks nor their files may move. */
export async function assertNotVerified(reportID: string, code: string): Promise<void> {
    if (code !== 'D5') return;
    const d6 = await SELECT.one.from(DISCIPLINES).columns('reviewStatus').where({ report_ID: reportID, code: 'D6' });
    if (normalizeStatus((d6 as { reviewStatus?: string } | null)?.reviewStatus) === 'Approved') {
        throw Object.assign(new Error('D6 đã duyệt công việc của D5. Mở lại D6 trước khi thay đổi.'), { code: 409 });
    }
}

export async function saveDisciplineFieldValue(
    disciplineID: string,
    fieldKey: string,
    value: unknown,
    actor = 'anonymous',
): Promise<void> {
    const row = await SELECT.one.from(DISCIPLINES)
        .columns('ID', 'code', 'report_ID', 'resultJson', 'reviewStatus', 'workState')
        .where({ ID: disciplineID });
    if (!row) throw Object.assign(new Error(`Không tìm thấy bước ${disciplineID}.`), { code: 404 });
    await assertReportOpen((row as any).report_ID);
    const isApproved = normalizeStatus((row as any).reviewStatus) === 'Approved';
    const isTaskActionUpdate = fieldKey.endsWith('.assignedActions') || fieldKey === 'assignedActions';

    if (isApproved && !isTaskActionUpdate) {
        throw Object.assign(
            new Error(`Bước ${row.code} đã duyệt và bị khóa. Mở lại bước để sửa.`),
            { code: 400 },
        );
    }
    const taskWriteOpen = isTaskActionUpdate && isTaskWorkOpen(String(row.code), row as any);
    if ((row as any).workState !== 'InProgress' && !taskWriteOpen) {
        throw Object.assign(
            new Error(`Bước ${row.code} chưa ở trạng thái "Đang thực hiện". Chuyển trạng thái rồi mới sửa.`),
            { code: 400 },
        );
    }

    if (isTaskActionUpdate) await assertNotVerified(String((row as any).report_ID), String(row.code));

    const allowed = HUMAN_WRITABLE_FIELDS[String(row.code)];
    if (!allowed?.has(fieldKey)) {
        throw Object.assign(
            new Error(`Không được ghi trường "${fieldKey}" của bước ${row.code}.`),
            { code: 400 },
        );
    }

    // resultJson hong khong duoc lam hong luon thao tac luu: thu nguoi dung vua
    // nhap la du lieu that, con phan AI thi da hong san tu truoc.
    let data: Record<string, unknown> = {};
    try {
        const parsed = JSON.parse(String(row.resultJson ?? '{}'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            data = parsed as Record<string, unknown>;
        }
    } catch { /* bat dau tu object rong */ }

    // Khoa dang `a.b` la object long nhau trong resultJson, khong phai mot khoa
    // phang co dau cham - dat sai tang thi `getPath` o UI khong bao gio tim thay.
    const parts = fieldKey.split('.');
    // Danh sách task TRƯỚC khi ghi — để biết task nào vừa được người hoàn tất.
    const tasksBefore = isTaskActionUpdate ? getPath(data, fieldKey) : null;
    let cursor = data;
    for (const part of parts.slice(0, -1)) {
        const next = cursor[part];
        cursor[part] = next && typeof next === 'object' && !Array.isArray(next)
            ? { ...(next as Record<string, unknown>) } : {};
        cursor = cursor[part] as Record<string, unknown>;
    }
    cursor[parts[parts.length - 1]] = value;

    if (!isApproved) {
        // Tự động chuyển NotStarted -> InProgress khi có thao tác sửa thật
        const currentWorkState = String((row as any).workState ?? 'NotStarted');
        const nextWorkState = currentWorkState === 'NotStarted' ? 'InProgress' : currentWorkState;

        await UPDATE(DISCIPLINES).set({
            resultJson: JSON.stringify(data),
            workState: nextWorkState,
        }).where({ ID: disciplineID });
    } else {
        await UPDATE(DISCIPLINES).set({
            resultJson: JSON.stringify(data),
        }).where({ ID: disciplineID });
    }

    // The column feeds the D4 stop rules, the library and the reports: a person's mark wins.
    if (row.code === 'D4' && isRootCauseMarkKey(fieldKey)) {
        const report = await SELECT.one.from(REPORTS).columns('caseContext').where({ ID: (row as any).report_ID }) as any;
        let recorded: string | null = null;
        try {
            recorded = JSON.parse(report?.caseContext)?.rootCause?.category || null;
        } catch { /* no usable context: only the mark counts */ }
        await UPDATE(REPORTS).set({ rootCauseCategory: personRootCause(data)?.category ?? recorded })
            .where({ ID: (row as any).report_ID });
    }

    if (fieldKey === 'team.assignedRoster') {
        await syncTeamLeader((row as any).report_ID, data);
    }

    /**
     * Task hoàn tất bằng ghi chú thực thi (task không bắt buộc bằng chứng) đi qua
     * đường ghi trường chung này. Đó là một quyết định của người phụ trách, nên
     * mỗi task vừa thành Done để lại một dòng vết riêng — cùng bảng với duyệt.
     */
    if (isTaskActionUpdate) {
        for (const task of newlyDoneTasks(tasksBefore, value)) {
            await recordReviewEvent({
                reportID: String((row as any).report_ID ?? ''),
                disciplineCode: String(row.code ?? ''),
                eventType: 'task-done',
                subjectId: task.id,
                reason: task.note,
                snapshot: buildTaskDoneSnapshot({
                    code: String(row.code ?? ''),
                    taskId: task.id,
                    taskName: task.name,
                    outcome: task.note,
                    via: 'execution-note',
                }),
                beforeAfter: beforeAfter({ taskStatus: [task.fromStatus, 'Done'] }),
                actor,
            });
        }
    }

    cds.log('eightd-repo').info(`Saved ${fieldKey} on discipline ${disciplineID} (${row.code})`);
}

/**
 * Xác nhận hoặc gỡ xác nhận một trường thông tin AI trong bước D.
 */
export async function confirmDisciplineField(
    disciplineID: string,
    fieldKey: string,
    confirmed: boolean,
): Promise<{ confirmedFields: string[] }> {
    const row = await SELECT.one.from(DISCIPLINES)
        .columns('ID', 'code', 'report_ID', 'resultJson', 'reviewStatus', 'confirmedFieldsJson', 'workState')
        .where({ ID: disciplineID });
    if (!row) throw Object.assign(new Error(`Không tìm thấy bước ${disciplineID}.`), { code: 404 });
    if (normalizeStatus((row as any).reviewStatus) === 'Approved') {
        throw Object.assign(
            new Error(`Bước ${row.code} đã duyệt và bị khóa. Mở lại bước để sửa.`),
            { code: 400 },
        );
    }
    if ((row as any).workState !== 'InProgress') {
        throw Object.assign(
            new Error(`Bước ${row.code} chưa ở trạng thái "Đang thực hiện" nên chưa xác nhận được.`),
            { code: 400 },
        );
    }

    if (confirmed) {
        // CỔNG CHẶN SERVER: Kiểm tra bằng chứng hoàn thành (evidence) cho các task đã Done
        let resultData: Record<string, unknown> = {};
        try {
            resultData = JSON.parse(String((row as any).resultJson ?? '{}'));
        } catch { /* empty */ }

        const assignedKey = assignedFieldFor(fieldKey);
        const tasksRaw = getPath(resultData, assignedKey) || getPath(resultData, fieldKey);
        const tasks = normalizeTasks(tasksRaw);
        const doneTasks = tasks.filter((t) => t.status === 'Done');

        if (doneTasks.length > 0) {
            const reportID = String((row as any).report_ID ?? '');
            const disciplineCode = String(row.code ?? '');
            const evidences = await SELECT.from(TASK_EVIDENCES)
                .columns('taskId')
                .where({ reportID, disciplineCode, content: { '!=': null } });
            const evidenceTaskIds = new Set(evidences.map((e: any) => String(e.taskId)));
            const missingEvidence = doneTasks.filter((t) => !evidenceTaskIds.has(t.id));
            if (missingEvidence.length > 0) {
                const names = missingEvidence.map((t) => t.name || t.id).join(', ');
                throw Object.assign(
                    new Error(`Chưa xác nhận được: ${missingEvidence.length} tác vụ đã xong nhưng thiếu bằng chứng (${names}). Tải tệp PDF trước.`),
                    { code: 400 },
                );
            }
        }
    }

    const keys = fieldKey.split(',').map((k) => k.trim()).filter(Boolean);
    const currentList = parseConfirmedFields((row as any).confirmedFieldsJson);
    const set = new Set(currentList);
    for (const k of keys) {
        if (confirmed) {
            set.add(k);
        } else {
            set.delete(k);
        }
    }
    const nextConfirmed = [...set];

    await UPDATE(DISCIPLINES).set({
        confirmedFieldsJson: JSON.stringify(nextConfirmed),
    }).where({ ID: disciplineID });

    cds.log('eightd-repo').info(
        `${confirmed ? 'Confirmed' : 'Unconfirmed'} ${fieldKey} on discipline ${disciplineID} (${row.code})`,
    );
    return { confirmedFields: nextConfirmed };
}

/**
 * Đặt trạng thái xử lý (workState) của bước D (NotStarted <-> InProgress).
 */
export async function setDisciplineWorkState(
    disciplineID: string,
    newWorkState: string,
): Promise<{ workState: string }> {
    const state = String(newWorkState ?? '').trim();
    // `Completed` từng được nhận ở đây và ghi thẳng `reviewStatus = Approved` —
    // một cửa sau vượt mọi cổng duyệt mà không để lại dòng vết nào. Hoàn tất một
    // bước là QUYẾT ĐỊNH của người, nên chỉ đi qua `reviewDiscipline`.
    if (state === 'Completed') {
        throw Object.assign(
            new Error('Một bước hoàn tất khi được duyệt, không phải bằng cách đặt trạng thái.'),
            { code: 400 },
        );
    }
    if (state !== 'NotStarted' && state !== 'InProgress') {
        throw Object.assign(
            new Error(`Trạng thái "${state}" không hợp lệ (chỉ NotStarted hoặc InProgress).`),
            { code: 400 },
        );
    }

    const row = await SELECT.one.from(DISCIPLINES)
        .columns('ID', 'code', 'reviewStatus', 'workState', 'report_ID')
        .where({ ID: disciplineID });
    if (!row) throw Object.assign(new Error(`Không tìm thấy bước ${disciplineID}.`), { code: 404 });
    // Chỉ bắt đầu được một bước khi bước ngay trước đã duyệt (D1 luôn được).
    if (state === 'InProgress') {
        const siblings = await SELECT.from(DISCIPLINES).columns('code', 'reviewStatus').where({ report_ID: (row as any).report_ID });
        const blocker = blockingPreviousStep(String(row.code ?? ''), siblings as any[]);
        if (blocker) {
            throw Object.assign(new Error(`Cần duyệt ${blocker} trước khi bắt đầu ${row.code}.`), { code: 400 });
        }
    }
    // Đổi workState sẽ hạ `reviewStatus` về Draft. Với một bước ĐÃ DUYỆT, đó là
    // huỷ duyệt — phải đi qua `reopen` để có lý do và dòng vết, không lặng lẽ ở đây.
    if (normalizeStatus((row as any).reviewStatus) === 'Approved') {
        throw Object.assign(
            new Error(`${row.code} đã duyệt. Hãy mở lại kèm lý do trước khi đổi trạng thái.`),
            { code: 400 },
        );
    }

    await UPDATE(DISCIPLINES).set({
        workState: state,
        reviewStatus: 'Draft',
    }).where({ ID: disciplineID });

    cds.log('eightd-repo').info(`Set workState to ${state} on discipline ${disciplineID} (${row.code})`);
    return { workState: state };
}

// ─────────────────────────────────────────────────────────────────────────────
// Duyệt từng bước
// ─────────────────────────────────────────────────────────────────────────────

/** Loại sự kiện tương ứng với trạng thái đích của một quyết định duyệt. */
function eventTypeForStatus(toStatus: ReviewStatus): AuditEventType {
    if (toStatus === 'Approved') return 'approve';
    if (toStatus === 'ChangeRequested') return 'request-change';
    return 'reopen';
}

export interface ReviewEventEntry {
    reportID: string;
    disciplineCode: string;
    eventType: AuditEventType;
    subjectId?: string | null;
    fromStatus?: string | null;
    toStatus?: string | null;
    reason?: string | null;
    snapshot?: Record<string, unknown> | null;
    beforeAfter?: Record<string, unknown> | null;
    traceId?: string | null;
    actor: string;
    at?: string;
}

/**
 * Đường ghi DUY NHẤT vào `ReviewEvents`.
 *
 * Mọi hành động của người (duyệt, trả, mở lại, hoàn tất task, gỡ dừng) đi qua
 * đây, nên mọi dòng vết có cùng hình dạng và cùng trần kích thước. Gọi từ bên
 * trong handler của request, nên câu INSERT chạy trong CÙNG transaction với lệnh
 * đổi trạng thái — một trong hai hỏng thì cả hai cuộn lại.
 *
 * `note` được ghi song song với `reason` cho các chỗ đọc cũ chỉ biết `note`.
 */
export async function recordReviewEvent(entry: ReviewEventEntry): Promise<void> {
    const reason = entry.reason ? String(entry.reason).slice(0, 500) : null;
    await INSERT.into(REVIEW_EVENTS).entries({
        reportID: entry.reportID,
        disciplineCode: entry.disciplineCode,
        eventType: entry.eventType,
        subjectId: entry.subjectId ?? null,
        fromStatus: entry.fromStatus ?? null,
        toStatus: entry.toStatus ?? null,
        note: reason,
        reason,
        inputSnapshotJson: capJson(entry.snapshot ?? null, SNAPSHOT_MAX_CHARS),
        beforeAfterJson: capJson(entry.beforeAfter ?? null, BEFORE_AFTER_MAX_CHARS),
        traceId: entry.traceId ?? null,
        actor: entry.actor || 'anonymous',
        at: entry.at ?? new Date().toISOString(),
    });
}

/**
 * Một task vừa thành Done nhờ bằng chứng được upload — ghi vết.
 *
 * Gọi từ cả hai đường upload (handler OData `TaskEvidences` và `createTaskEvidence`).
 */
export async function recordTaskDoneByEvidence(params: {
    reportID: string;
    disciplineCode: string;
    taskId: string;
    resultJson: unknown;
    evidenceId: string | null;
    actor: string;
}): Promise<void> {
    const task = findTaskInResultJson(params.resultJson as any, params.taskId) as any;
    await recordReviewEvent({
        reportID: params.reportID,
        disciplineCode: params.disciplineCode,
        eventType: 'task-done',
        subjectId: params.taskId,
        reason: task?.note || 'Đã tải bằng chứng hoàn thành.',
        snapshot: buildTaskDoneSnapshot({
            code: params.disciplineCode,
            taskId: params.taskId,
            taskName: task?.name,
            outcome: task?.note,
            evidenceIds: params.evidenceId ? [params.evidenceId] : [],
            via: 'evidence-upload',
        }),
        beforeAfter: beforeAfter({ taskStatus: [task?.status ?? 'Open', 'Done'] }),
        actor: params.actor,
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// Các lần AI dừng (stops.ts) — tính lại mỗi lần đọc, gỡ bằng một dòng vết
// ─────────────────────────────────────────────────────────────────────────────

export interface CaseStop extends Stop {
    /**
     * open      chưa ai gỡ — nếu `blocking` thì bước `step` và D8 không duyệt được,
     *           kể cả khi lần dừng xuất hiện sau khi bước đó đã duyệt.
     * resolved  có người đúng vai trò gỡ kèm ghi chú.
     */
    status: 'open' | 'resolved';
    resolvedBy?: string | null;
    resolvedAt?: string | null;
    resolution?: string | null;
}

const STEP_NODE: Record<ActionStep, string> = { D3: 'containment', D5: 'corrective', D7: 'preventive', D8: 'closure' };

/** Mọi câu hành động của một bước: đề xuất, bản người sửa và việc đã giao. */
export function stepActionTexts(resultJson: unknown, step: ActionStep): string[] {
    let data: any = null;
    try {
        data = typeof resultJson === 'string' ? JSON.parse(resultJson) : resultJson;
    } catch { /* bỏ qua */ }
    const node = data?.[STEP_NODE[step]] ?? {};
    const lists = step === 'D8'
        ? [node.openItems, node.notes, node.teamRecognition, node.lessonsWhatWorked, node.lessonsWhatDidNot]
        : [node.actions, node.assignedActions, node.actionsOverride, data?.actions, data?.actionItems, data?.assignedActions];
    return lists
        .flatMap((v) => (Array.isArray(v) ? v : [v]))
        .map((a: any) => (typeof a === 'string' ? a : a?.action ?? a?.actionText ?? a?.name))
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
}

/** Tiền lệ đã tìm cho D4, hoặc null khi chưa tìm — không dừng vì điều chưa biết. */
function d4Precedents(precedentsJson: unknown): { count: number; reason: string | null; basis: string } | null {
    let p: any = null;
    try {
        p = typeof precedentsJson === 'string' ? JSON.parse(precedentsJson) : precedentsJson;
    } catch {
        return null;
    }
    const step = p?.byStep?.D4;
    if (step && Array.isArray(step.precedents)) {
        return {
            count: step.precedents.length,
            reason: typeof step.reason === 'string' ? step.reason : null,
            basis: `${step.precedents.length} tiền lệ đạt ngưỡng cho D4 (đã chấm ${step.candidatesScored ?? '?'} ứng viên)`,
        };
    }
    return null;
}

/**
 * Các lần dừng của một case, kèm trạng thái gỡ.
 *
 * Tính lại từ dữ liệu hiện tại mỗi lần đọc (luật thuần, rẻ), nên sửa dữ kiện —
 * ví dụ nhập lại số đo — làm lần dừng tự biến mất mà không cần ai bấm gì. Việc
 * gỡ thì lưu trong `ReviewEvents` theo `id` ổn định của lần dừng.
 */
export async function getCaseStops(reportID: string): Promise<CaseStop[]> {
    const report = await SELECT.one.from(REPORTS)
        .columns('ID', 'caseContext', 'precedentsJson', 'rootCauseCategory', 'aiRootCause')
        .where({ ID: reportID });
    if (!report) throw Object.assign(new Error(`Không tìm thấy báo cáo ${reportID}.`), { code: 404 });

    let caseContext: any = null;
    try {
        caseContext = JSON.parse(String((report as any).caseContext ?? ''));
    } catch { /* chưa phân tích */ }
    // Report chưa có caseContext là report chưa phân tích xong — chưa có gì để xét.
    if (!caseContext || typeof caseContext !== 'object') return [];

    const [disciplines, resolutions] = await Promise.all([
        SELECT.from(DISCIPLINES).columns('code', 'resultJson').where({ report_ID: reportID }),
        SELECT.from(REVIEW_EVENTS).columns('subjectId', 'reason', 'actor', 'at')
            .where({ reportID, eventType: 'stop-resolved' })
            .orderBy('at desc'),
    ]);
    const byCode = new Map((disciplines as any[]).map((d) => [String(d.code), d]));

    const stops = evaluateStops({
        caseContext,
        recordedRootCause: personRootCause(byCode.get('D4')?.resultJson)?.category ?? (report as any).rootCauseCategory,
        independentRootCause: (report as any).aiRootCause,
        precedents: d4Precedents((report as any).precedentsJson),
        stepActions: {
            D3: stepActionTexts(byCode.get('D3')?.resultJson, 'D3'),
            D5: stepActionTexts(byCode.get('D5')?.resultJson, 'D5'),
            D7: stepActionTexts(byCode.get('D7')?.resultJson, 'D7'),
            D8: stepActionTexts(byCode.get('D8')?.resultJson, 'D8'),
        },
    });

    return stops.map((stop) => {
        const resolved = stop.resolvableByNote && (resolutions as any[]).find((e) => e.subjectId === stop.id);
        return resolved
            ? { ...stop, status: 'resolved' as const, resolvedBy: resolved.actor, resolvedAt: resolved.at, resolution: resolved.reason }
            : { ...stop, status: 'open' as const };
    });
}

/**
 * Người gỡ một lần dừng: ghi chú bắt buộc, lưu dữ kiện gây dừng vào vết.
 *
 * Từ chối khi lần dừng không còn áp dụng (dữ kiện đã được sửa) — gỡ một thứ
 * không tồn tại sẽ để lại dòng vết nói về một vấn đề không có thật.
 */
export async function resolveStop(
    reportID: string,
    stopId: string,
    note: string,
    actor: string,
    roles: readonly string[],
): Promise<CaseStop[]> {
    const fail = (code: number, message: string) => Object.assign(new Error(message), { code });
    const reason = String(note ?? '').trim();
    if (!reason) throw fail(400, 'Cần ghi chú khi gỡ một lần dừng.');
    if (reason.length > 500) throw fail(400, `Ghi chú dài ${reason.length} ký tự; tối đa 500.`);

    await assertReportOpen(reportID);
    const stops = await getCaseStops(reportID);
    const stop = stops.find((s) => s.id === stopId);
    if (!stop) throw fail(400, 'Lần dừng này không còn áp dụng cho hồ sơ.');
    if (stop.status === 'resolved') throw fail(400, `Lần dừng này đã được ${stop.resolvedBy} gỡ.`);
    if (!hasRole(roles, stop.requiredRole)) throw fail(403, `Chỉ vai trò ${stop.requiredRole} được gỡ lần dừng này.`);
    if (!stop.resolvableByNote) {
        throw fail(409, 'Mâu thuẫn mốc thời gian không gỡ được bằng ghi chú. Hãy xác nhận mốc trên trục thời gian của hồ sơ.');
    }

    await recordReviewEvent({
        reportID,
        disciplineCode: stop.step,
        eventType: 'stop-resolved',
        subjectId: stop.id,
        reason,
        snapshot: {
            stopType: stop.type,
            stopReason: stop.reason,
            question: stop.questionForHuman,
            requiredRole: stop.requiredRole,
            facts: stop.facts,
        },
        beforeAfter: beforeAfter({ stop: ['open', 'resolved'] }),
        actor,
    });
    return getCaseStops(reportID);
}

export interface ReviewResult {
    disciplineID: string;
    code: string;
    fromStatus: ReviewStatus;
    toStatus: ReviewStatus;
    reviewedBy: string;
    reviewedAt: string;
    gate: ClosureGate;
    /** Chỉ có khi vừa duyệt D8: case đã đóng và đã ghi vào kho tiền lệ hay chưa. */
    closure?: {
        reportClosed: boolean;
        libraryWrite: WriteBackResult | null;
        /** Lý do không ghi được vào kho. Có mặt nghĩa là case đã đóng nhưng kho chưa học được gì. */
        libraryError?: string;
    };
}

/**
 * Ghi một quyết định duyệt, kèm một dòng vết KHÔNG XOÁ được.
 *
 * Hai thao tác ghi phải đi cùng nhau: trạng thái hiện tại để UI và cổng D8 đọc,
 * và dòng lịch sử để trả lời được "đã qua mấy vòng". Ghi trạng thái mà quên vết
 * thì một case bị trả lại rồi duyệt lại trông y hệt case duyệt thẳng.
 *
 * `actor` lấy từ `req.user` ở tầng service, KHÔNG nhận từ client — chữ ký mà
 * client tự khai được thì không phải chữ ký.
 */
export async function reviewDiscipline(
    disciplineID: string,
    toStatus: ReviewStatus,
    note: string | null,
    actor: string,
    roles: readonly string[],
): Promise<ReviewResult> {
    const row = await SELECT.one.from(DISCIPLINES)
        .columns('ID', 'code', 'reviewStatus', 'report_ID', 'formSchemaJson', 'confirmedFieldsJson', 'workState')
        .where({ ID: disciplineID });
    if (!row) throw Object.assign(new Error(`Không tìm thấy bước ${disciplineID}.`), { code: 404 });

    const reportID = String((row as any).report_ID ?? '');
    const code = String(row.code ?? '');
    const fromStatus = normalizeStatus((row as any).reviewStatus);
    const fromWorkState = String((row as any).workState ?? 'NotStarted');
    const at = new Date().toISOString();

    if (!canReview(code, roles)) {
        throw Object.assign(new Error(`Chỉ vai trò ${reviewerRole(code)} được duyệt, trả lại hoặc mở lại ${code}.`), { code: 403 });
    }
    // Sau khi đóng, chỉ thao tác trên D8 (mở lại hồ sơ) mới được phép.
    if (code !== 'D8') await assertReportOpen(reportID);
    const running = await SELECT.one.from(REPORTS).columns('status').where({ ID: reportID });
    if ((running as { status?: string } | null)?.status === 'Analyzing') {
        throw Object.assign(new Error('Hồ sơ đang được phân tích. Đợi xong rồi duyệt.'), { code: 409 });
    }
    // Approving twice would rewrite who decided and, for D8, when the record closed.
    if (toStatus === 'Approved' && fromStatus === 'Approved') {
        throw Object.assign(new Error(`${code} đã được duyệt.`), { code: 409 });
    }

    // Dữ kiện của chính bước này + của case — dùng cho cả cổng duyệt lẫn bản chụp
    // lưu vào vết. Đọc MỘT lần, trước khi ghi, để bản chụp là đúng thứ người
    // quyết định đang nhìn thấy.
    const [self, evidence, report] = await Promise.all([
        SELECT.one.from(DISCIPLINES).columns('resultJson', 'summary').where({ ID: disciplineID }),
        // D6 duyệt task của D5, và bằng chứng của chúng lưu dưới mã D5.
        SELECT.from(TASK_EVIDENCES).columns('taskId')
            .where({ reportID, disciplineCode: code === 'D6' ? 'D5' : code, content: { '!=': null } }),
        SELECT.one.from(REPORTS)
            .columns('incidentId', 'caseContext', 'precedentsJson', 'rootCauseCategory', 'aiRootCause', 'aiModelAnalyze', 'analyzedAt')
            .where({ ID: reportID }),
    ]);
    const evidenceTaskIds = (evidence as any[]).map((e) => String(e.taskId));

    let nextWorkState = fromWorkState;

    if (toStatus === 'Approved') {
        // Duyệt theo đúng thứ tự: bước ngay trước phải đã duyệt.
        const order = await SELECT.from(DISCIPLINES).columns('code', 'reviewStatus').where({ report_ID: reportID });
        const blocker = blockingPreviousStep(code, order as any[]);
        if (blocker) {
            throw Object.assign(new Error(`Cần duyệt ${blocker} trước khi duyệt ${code}.`), { code: 400 });
        }

        /**
         * Duyệt D8 = ĐÓNG CASE. Cổng phải chặn ở đây, không chỉ ở màn hình.
         *
         * `EightDService.cds` đã tuyên bố "D8 chỉ mở khi D1-D7 Approved" từ đầu,
         * nhưng chỗ duy nhất kiểm điều đó là UI — một lời gọi thẳng vào action
         * vẫn đóng được một case còn ba bước dở dang. Từ Phase 5 việc này còn
         * kéo theo một dòng ghi vào kho tiền lệ, nên một case đóng non không chỉ
         * sai trong audit: nó trở thành bằng chứng cho những case sau.
         */
        if (code === 'D8') {
            const prereqs = await SELECT.from(DISCIPLINES)
                .columns('code', 'reviewStatus')
                .where({ report_ID: reportID });
            const gate = evaluateClosureGate(prereqs as any[]);
            if (!gate.canClose) {
                throw Object.assign(new Error(`Chưa đóng được hồ sơ. ${gate.reason}`), { code: 400 });
            }
            const conflicts = openTimelineConflicts(report as { caseContext?: string | null } | null);
            if (conflicts.length) {
                throw Object.assign(new Error(`Chưa đóng được hồ sơ: trục thời gian còn mâu thuẫn (${conflicts.join(', ')}).`), { code: 400 });
            }
        }

        // Lần dừng còn mở chặn bước của nó; D8 bị chặn bởi mọi lần dừng còn mở.
        const openStops = (await getCaseStops(reportID))
            .filter((s) => s.blocking && s.status === 'open' && (code === 'D8' || s.step === code));
        if (openStops.length > 0) {
            throw Object.assign(new Error([
                `Chưa duyệt được ${code}: còn điểm dừng chưa được gỡ.`,
                ...openStops.map((s) => `• ${s.reason} ${s.questionForHuman}`),
            ].join('\n')), { code: 400 });
        }

        const siblings = code === 'D6'
            ? await SELECT.from(DISCIPLINES).columns('code', 'resultJson').where({ report_ID: reportID })
            : [];
        const verdict = evaluateDisciplineCompletion({
            code,
            resultJson: (self as any)?.resultJson,
            evidenceTaskIds,
            siblings: siblings as any[],
        });
        if (!verdict.canApprove) {
            throw Object.assign(new Error(describeBlockers(verdict.blockers)), { code: 400 });
        }
        nextWorkState = 'Completed';
    } else if (toStatus === 'Draft') {
        nextWorkState = 'InProgress';
    } else if (toStatus === 'ChangeRequested') {
        nextWorkState = 'InProgress';
    }

    await UPDATE(DISCIPLINES).set({
        reviewStatus: toStatus,
        reviewedBy: actor,
        reviewedAt: at,
        // Ghi chú thuộc về quyết định vừa rồi. Duyệt xong mà giữ lại ghi chú của
        // lần trả lại trước thì màn hình nói ngược với trạng thái.
        reviewNote: note ?? null,
        workState: nextWorkState,
    }).where({ ID: disciplineID });

    await recordReviewEvent({
        reportID,
        disciplineCode: code,
        eventType: eventTypeForStatus(toStatus),
        subjectId: code,
        fromStatus,
        toStatus,
        reason: note,
        snapshot: buildDecisionSnapshot({
            code,
            resultJson: (self as any)?.resultJson,
            summary: (self as any)?.summary,
            report: report as ReportFacts | null,
            evidenceTaskIds,
        }),
        beforeAfter: beforeAfter({
            reviewStatus: [fromStatus, toStatus],
            workState: [fromWorkState, nextWorkState],
        }),
        traceId: traceIdOf(report as ReportFacts | null),
        actor,
        at,
    });

    // Đọc lại CẢ report để tính cổng: cổng là thuộc tính của toàn case, không suy
    // ra được từ một bước vừa đổi.
    const siblings = await SELECT.from(DISCIPLINES)
        .columns('code', 'reviewStatus')
        .where({ report_ID: reportID });

    cds.log('eightd-repo').info(
        `Review ${row.code} ${fromStatus} -> ${toStatus} by ${actor} on report ${reportID}`,
    );

    let closure: ReviewResult['closure'];
    if (code === 'D8' && toStatus === 'Approved') closure = await closeCase(reportID, at);
    else if (code === 'D8' && fromStatus === 'Approved') await reopenCase(reportID);

    return {
        disciplineID,
        code: String(row.code ?? ''),
        fromStatus,
        toStatus,
        reviewedBy: actor,
        reviewedAt: at,
        gate: evaluateClosureGate(siblings as any[]),
        ...(closure ? { closure } : {}),
    };
}

/**
 * Đóng case và cho kho tiền lệ học nó.
 *
 * ── Vì sao đóng report ở đây chứ không để UI gọi thêm một action ──
 * Duyệt D8 CHÍNH LÀ hành vi đóng case; tách thành hai lời gọi nghĩa là tồn tại
 * một trạng thái "D8 đã duyệt nhưng report vẫn mở", và mọi màn hình đọc
 * `report.status` sẽ nói ngược với vết duyệt.
 *
 * ── Vì sao lỗi ghi kho KHÔNG làm hỏng việc đóng case ──
 * Case đã được con người duyệt xong tám bước; từ chối đóng nó vì kho tiền lệ ghi
 * hỏng là để một sự cố phụ chặn kết luận nghiệp vụ. Nhưng cũng KHÔNG nuốt lỗi:
 * `libraryError` đi thẳng lên kết quả trả về, vì một kho lặng lẽ không nhận case
 * mới đúng là thứ không ai phát hiện ra cho tới khi gợi ý bắt đầu nghèo đi.
 */
async function closeCase(reportID: string, at: string): Promise<NonNullable<ReviewResult['closure']>> {
    await UPDATE(REPORTS).set({
        status: 'Closed',
        // `status` là trạng thái pipeline, `recordStatus` là trạng thái hồ sơ sự cố;
        // kho tiền lệ lọc theo cột thứ hai.
        recordStatus: 'Completed',
        completionDate: hospitalDate(at),
        closedAt: at,
    }).where({ ID: reportID });
    await setIncidentStatus(reportID, { status: 'Completed', completionDate: hospitalDate(at), closedAt: at });

    try {
        const libraryWrite = await writeClosedCaseToLibrary(reportID);
        if (libraryWrite.skippedReason) {
            cds.log('eightd-repo').warn(
                `Hồ sơ ${reportID} đã đóng nhưng không vào kho tiền lệ: ${libraryWrite.skippedReason}`,
            );
            return { reportClosed: true, libraryWrite, libraryError: libraryWrite.skippedReason };
        }
        return { reportClosed: true, libraryWrite };
    } catch (e: any) {
        cds.log('eightd-repo').error(
            `Case ${reportID} đã đóng nhưng ghi kho tiền lệ thất bại: ${e.message}`,
        );
        return { reportClosed: true, libraryWrite: null, libraryError: e.message };
    }
}

/** Mở lại D8: hồ sơ trở về đang xử lý và rời kho tiền lệ. */
async function reopenCase(reportID: string): Promise<void> {
    const open = { completionDate: null, closedAt: null };
    await UPDATE(REPORTS).set({ status: 'Analyzed', recordStatus: 'In Process', ...open }).where({ ID: reportID });
    await setIncidentStatus(reportID, { status: 'InProcess', ...open });
    await removeClosedCaseFromLibrary(reportID);
}

/** The incident the report was opened from follows the report. */
async function setIncidentStatus(reportID: string, patch: Record<string, string | null>): Promise<void> {
    const report = await SELECT.one.from(REPORTS).columns('sourceIncidentId').where({ ID: reportID });
    // `sourceIncidentId` is the incident's business number, not its UUID.
    const incidentId = (report as { sourceIncidentId?: string | null } | null)?.sourceIncidentId;
    if (incidentId) await UPDATE(INCIDENTS).set(patch).where({ incidentId });
}

export async function assertReportOpen(reportID: string | null | undefined): Promise<void> {
    if (!reportID) return;
    const report = await SELECT.one.from(REPORTS).columns('status').where({ ID: reportID });
    if ((report as { status?: string } | null)?.status === 'Closed') {
        throw Object.assign(new Error('Hồ sơ đã đóng. Lãnh đạo cần mở lại D8 trước khi thay đổi.'), { code: 409 });
    }
}

/** Fields of the stored case whose sources still disagree. */
function openTimelineConflicts(report: { caseContext?: string | null } | null): string[] {
    try {
        const context = JSON.parse(String(report?.caseContext ?? '')) as { observations?: Parameters<typeof computeTimeline>[0] };
        return computeTimeline(context.observations).conflicts.map((f) => FIELD_LABEL[f].toLowerCase());
    } catch {
        return [];
    }
}

/**
 * The effectiveness of the actions, recorded by a person on D6. No other path
 * writes `verification.effectiveness`, and D6 cannot be approved without
 * `effective`.
 */
export async function recordEffectiveness(
    disciplineID: string,
    result: string,
    criteria: string,
    note: string | null,
    actor: string,
): Promise<{ disciplineID: string; effectiveness: Record<string, string | null> }> {
    const fail = (code: number, message: string) => Object.assign(new Error(message), { code });
    if (result !== 'effective' && result !== 'not-effective') throw fail(400, 'Kết quả phải là "effective" hoặc "not-effective".');
    const text = String(criteria ?? '').trim();
    if (!text) throw fail(400, 'Cần ghi tiêu chí đã dùng để đánh giá hiệu quả.');
    if (text.length > 1000 || String(note ?? '').length > 500) throw fail(400, 'Tiêu chí tối đa 1000 ký tự, ghi chú tối đa 500.');

    const row = await SELECT.one.from(DISCIPLINES)
        .columns('ID', 'code', 'report_ID', 'resultJson', 'reviewStatus', 'workState')
        .where({ ID: disciplineID }) as any;
    if (!row) throw fail(404, `Không tìm thấy bước ${disciplineID}.`);
    if (row.code !== 'D6') throw fail(400, 'Kết quả xác minh hiệu quả chỉ ghi ở D6.');
    await assertReportOpen(row.report_ID);
    if (normalizeStatus(row.reviewStatus) === 'Approved') throw fail(400, 'D6 đã duyệt và bị khóa. Mở lại D6 để ghi lại.');
    const siblings = await SELECT.from(DISCIPLINES).columns('code', 'reviewStatus').where({ report_ID: row.report_ID });
    const blocker = blockingPreviousStep('D6', siblings as any[]);
    if (blocker) throw fail(400, `Cần duyệt ${blocker} trước khi xác minh hiệu quả.`);

    let data: any = {};
    try {
        data = JSON.parse(String(row.resultJson ?? '{}')) ?? {};
    } catch { /* bản nháp hỏng: ghi trên object mới */ }
    const before = data.verification?.effectiveness?.result ?? null;
    const effectiveness = {
        result,
        criteria: text,
        note: String(note ?? '').trim() || null,
        verifiedBy: actor,
        verifiedAt: new Date().toISOString(),
    };
    data.verification = { ...(data.verification ?? {}), effectiveness };

    await UPDATE(DISCIPLINES).set({ resultJson: JSON.stringify(data), workState: 'InProgress' }).where({ ID: disciplineID });
    await recordReviewEvent({
        reportID: row.report_ID,
        disciplineCode: 'D6',
        eventType: 'effectiveness-recorded',
        subjectId: 'D6',
        reason: effectiveness.note ?? text.slice(0, 500),
        snapshot: { step: 'D6', result, criteria: text.slice(0, 240) },
        beforeAfter: beforeAfter({ effectiveness: [before, result] }),
        actor,
    });
    return { disciplineID, effectiveness };
}

/** Vết duyệt của một report, mới nhất trước. Dùng cho panel audit trên UI. */
export async function getReviewTrail(reportID: string): Promise<Record<string, unknown>[]> {
    return SELECT.from(REVIEW_EVENTS)
        .where({ reportID })
        .orderBy('at desc') as unknown as Record<string, unknown>[];
}

/** Cổng đóng case, đọc thẳng từ DB. */
export async function getClosureGate(reportID: string): Promise<ClosureGate> {
    const rows = await SELECT.from(DISCIPLINES)
        .columns('code', 'reviewStatus')
        .where({ report_ID: reportID });
    return evaluateClosureGate(rows as any[]);
}

// ─────────────────────────────────────────────────────────────────────────────
// Quản lý bằng chứng hoàn thành (Task Completion Evidence)
// ─────────────────────────────────────────────────────────────────────────────

export interface TaskEvidenceRow {
    ID: string;
    reportID: string;
    disciplineCode: string;
    taskId: string;
    fileName: string;
    fileSize: number;
    mediaType: string;
    uploadedBy: string;
    uploadedAt: string;
}

export function findTaskInResultJson(resultJson: string | null | undefined, taskId: string): { status: string } | null {
    if (!resultJson) return null;
    try {
        const data = typeof resultJson === 'string' ? JSON.parse(resultJson) : resultJson;
        if (!data || typeof data !== 'object') return null;

        const candidateArrays: unknown[] = [];
        if (data.containment?.assignedActions) candidateArrays.push(data.containment.assignedActions);
        if (data.corrective?.assignedActions) candidateArrays.push(data.corrective.assignedActions);
        if (data.preventive?.assignedActions) candidateArrays.push(data.preventive.assignedActions);
        if (Array.isArray(data.assignedActions)) candidateArrays.push(data.assignedActions);
        if (Array.isArray(data.tasks)) candidateArrays.push(data.tasks);

        for (const val of Object.values(data)) {
            if (Array.isArray(val)) candidateArrays.push(val);
            else if (val && typeof val === 'object') {
                for (const subVal of Object.values(val as Record<string, unknown>)) {
                    if (Array.isArray(subVal)) candidateArrays.push(subVal);
                }
            }
        }

        for (const arr of candidateArrays) {
            const normalized = normalizeTasks(arr);
            const found = normalized.find((t) => t.id === taskId);
            if (found) return found;
        }
        return null;
    } catch {
        return null;
    }
}

export function markTaskStatusInResultJson(
    resultJson: string | null | undefined,
    taskId: string,
    newStatus: string,
): string | null {
    if (!resultJson) return null;
    try {
        const data = typeof resultJson === 'string' ? JSON.parse(resultJson) : resultJson;
        if (!data || typeof data !== 'object') return null;

        let modified = false;
        const updateArray = (arr: unknown[]) => {
            if (!Array.isArray(arr)) return;
            for (let i = 0; i < arr.length; i++) {
                const item = arr[i];
                if (item && typeof item === 'object' && (item as any).id === taskId) {
                    (item as any).status = newStatus;
                    modified = true;
                }
            }
        };

        if (data.containment?.assignedActions) updateArray(data.containment.assignedActions);
        if (data.corrective?.assignedActions) updateArray(data.corrective.assignedActions);
        if (data.preventive?.assignedActions) updateArray(data.preventive.assignedActions);
        if (Array.isArray(data.assignedActions)) updateArray(data.assignedActions);
        if (Array.isArray(data.tasks)) updateArray(data.tasks);

        for (const val of Object.values(data)) {
            if (Array.isArray(val)) updateArray(val);
            else if (val && typeof val === 'object') {
                for (const subVal of Object.values(val as Record<string, unknown>)) {
                    if (Array.isArray(subVal)) updateArray(subVal);
                }
            }
        }

        return modified ? JSON.stringify(data) : null;
    } catch {
        return null;
    }
}

export async function createTaskEvidence(params: {
    reportID: string;
    disciplineCode: string;
    taskId: string;
    fileName: string;
    fileSize: number;
    mediaType: string;
    content?: any;
    actor: string;
}): Promise<TaskEvidenceRow> {
    const { reportID, disciplineCode, taskId, fileName, fileSize, mediaType, content, actor } = params;

    if (mediaType !== 'application/pdf') {
        throw Object.assign(new Error('Chỉ nhận tệp PDF.'), { code: 400 });
    }

    const MAX_SIZE = 10 * 1024 * 1024; // 10 MB
    if (fileSize > MAX_SIZE) {
        const actualMb = (fileSize / (1024 * 1024)).toFixed(2);
        throw Object.assign(
            new Error(`Tệp vượt giới hạn 10 MB (thực tế ${actualMb} MB).`),
            { code: 400 },
        );
    }

    const discipline = await SELECT.one.from(DISCIPLINES)
        .columns('ID', 'code', 'reviewStatus', 'resultJson', 'workState')
        .where({ report_ID: reportID, code: disciplineCode });
    if (!discipline) {
        throw Object.assign(new Error(`Không tìm thấy bước ${disciplineCode} của báo cáo ${reportID}.`), { code: 404 });
    }

    const isActionStep = ['D3', 'D5', 'D7'].includes(String(disciplineCode));
    if (normalizeStatus((discipline as any).reviewStatus) === 'Approved' && !isActionStep) {
        throw Object.assign(
            new Error(`Bước ${disciplineCode} đã duyệt và bị khóa. Mở lại bước để sửa.`),
            { code: 400 },
        );
    }
    if (!isTaskWorkOpen(String(disciplineCode), discipline as any)) {
        throw Object.assign(
            new Error(`Bước ${disciplineCode} chưa ở trạng thái "Đang thực hiện" nên chưa tải được bằng chứng.`),
            { code: 400 },
        );
    }

    const task = findTaskInResultJson((discipline as any).resultJson, taskId);
    const taskStatus = String(task?.status || '').trim().toLowerCase();
    const allowedStatuses = isActionStep
        ? ['open', 'done', 'verified']
        : ['done', 'verified'];

    if (!task || !allowedStatuses.includes(taskStatus)) {
        throw Object.assign(
            new Error(`Chỉ tải được bằng chứng cho tác vụ có trạng thái ${allowedStatuses.join(' hoặc ')}.`),
            { code: 400 },
        );
    }

    const ID = cds.utils.uuid();
    const uploadedAt = new Date().toISOString();

    await INSERT.into(TASK_EVIDENCES).entries({
        ID,
        reportID,
        disciplineCode,
        taskId,
        fileName: fileName || 'evidence.pdf',
        fileSize,
        mediaType,
        content: content ?? null,
        uploadedBy: actor || 'anonymous',
        uploadedAt,
    });

    if (taskStatus === 'open') {
        const updatedJson = markTaskStatusInResultJson((discipline as any).resultJson, taskId, 'Done');
        if (updatedJson) {
            await UPDATE(DISCIPLINES)
                .set({ resultJson: updatedJson })
                .where({ ID: (discipline as any).ID });
            await recordTaskDoneByEvidence({
                reportID,
                disciplineCode,
                taskId,
                resultJson: (discipline as any).resultJson,
                evidenceId: ID,
                actor: actor || 'anonymous',
            });
        }
    }

    cds.log('eightd-repo').info(
        `Created task evidence ${ID} (${fileName}) for task ${taskId} on report ${reportID} (${disciplineCode}) by ${actor}`,
    );

    return {
        ID,
        reportID,
        disciplineCode,
        taskId,
        fileName: fileName || 'evidence.pdf',
        fileSize,
        mediaType,
        uploadedBy: actor || 'anonymous',
        uploadedAt,
    };
}

export async function deleteTaskEvidence(evidenceID: string): Promise<{ deleted: string }> {
    const row = await SELECT.one.from(TASK_EVIDENCES)
        .columns('ID', 'reportID', 'disciplineCode', 'taskId', 'fileName')
        .where({ ID: evidenceID });
    if (!row) {
        throw Object.assign(new Error(`Không tìm thấy bằng chứng ${evidenceID}.`), { code: 404 });
    }

    const discipline = await SELECT.one.from(DISCIPLINES)
        .columns('ID', 'code', 'reviewStatus', 'workState')
        .where({ report_ID: (row as any).reportID, code: (row as any).disciplineCode });
    if (discipline) {
        const isActionStep = ['D3', 'D5', 'D7'].includes(String((row as any).disciplineCode));
        if (normalizeStatus((discipline as any).reviewStatus) === 'Approved' && !isActionStep) {
            throw Object.assign(
                new Error(`Bước ${(row as any).disciplineCode} đã duyệt và bị khóa. Mở lại bước để sửa.`),
                { code: 400 },
            );
        }
        if (!isTaskWorkOpen(String((row as any).disciplineCode), discipline as any)) {
            throw Object.assign(
                new Error(`Bước ${(row as any).disciplineCode} chưa ở trạng thái "Đang thực hiện" nên chưa xóa được bằng chứng.`),
                { code: 400 },
            );
        }
    }

    await DELETE.from(TASK_EVIDENCES).where({ ID: evidenceID });
    cds.log('eightd-repo').info(`Deleted task evidence ${evidenceID}`);
    return { deleted: evidenceID };
}

export async function listTaskEvidence(reportID: string): Promise<TaskEvidenceRow[]> {
    const rows = await SELECT.from(TASK_EVIDENCES)
        .columns('ID', 'reportID', 'disciplineCode', 'taskId', 'fileName', 'fileSize', 'mediaType', 'uploadedBy', 'uploadedAt')
        .where({ reportID })
        .orderBy('uploadedAt desc');
    return rows as unknown as TaskEvidenceRow[];
}

