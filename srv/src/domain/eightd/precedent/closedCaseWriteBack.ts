/**
 * Ghi hồ sơ vừa đóng ở D8 ngược vào kho tiền lệ.
 *
 * Chỉ hồ sơ đã đóng và được duyệt mới vào kho; mở lại D8 thì dòng đó bị gỡ.
 *
 * `Reports.caseContext` là bản chụp lúc phân tích, còn kết luận đáng làm tiền lệ
 * nằm ở `Disciplines.resultJson`: lấy bản chụp làm nền rồi phủ kết luận của
 * từng bước lên. `buildClosedCaseContext` là hàm thuần để test được bằng dữ liệu.
 */

import cds from '@sap/cds';
import type {
    ActionRow,
    CaseContext,
    FiveWhyRow,
    IshikawaRow,
    TeamRow,
} from '../types';
import { actionLabel, type SuggestedAction } from '../../../../../shared/action-task';
import { personRootCause } from '../personInput';
import { hospitalDate } from '../../../../../shared/incident-timeline';
import { removeHistoricalCase, writeHistoricalCase } from './librarySeeder';

const LOG = cds.log('closed-case-writeback');

const REPORTS = 'cnma.proresolve.Reports';
const DISCIPLINES = 'cnma.proresolve.Disciplines';
const HISTORICAL_CASES = 'cnma.proresolve.HistoricalCases';

/** Chỉ cần hai cột này để dựng lại kết luận — cố ý không nhận cả hàng. */
export interface DisciplineResultRow {
    code: string;
    resultJson?: string | null;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

function parseResult(raw: unknown): Record<string, any> {
    if (raw && typeof raw === 'object') return raw as Record<string, any>;
    const s = text(raw);
    if (!s) return {};
    try {
        const parsed = JSON.parse(s);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        // JSON hỏng ở MỘT bước không được làm hỏng cả lần ghi kho: phần còn lại
        // của case vẫn đáng lưu, và nền `caseContext` vẫn đứng vững.
        return {};
    }
}

function arrayOf(v: unknown): any[] {
    return Array.isArray(v) ? v.filter((x) => x != null) : [];
}

/**
 * Danh sách hành động đã CHỐT của một bước, ưu tiên bảng người giao việc.
 *
 * `assignedActions` là thứ con người xác nhận; `actions` mới chỉ là đề xuất của
 * AI. Kho tiền lệ phải lưu cái đã chốt — trích dẫn một hành động chưa ai nhận
 * làm bằng chứng cho case sau là dựng tiền lệ trên một lời đề nghị.
 *
 * ── Vì sao ba trường Quality Task chỉ lấy được ở nhánh `assignedActions` ──
 * Người thực hiện, công sức và hạn là những thứ CON NGƯỜI điền trên bảng phân
 * công. Nhánh `actions` là đề xuất thô của AI, không có chúng — nên một case
 * đóng mà chưa ai chốt task sẽ vào kho với ba ô trống, và điều đó là đúng.
 */
function actionsOf(result: Record<string, any>, key: string, type: string): ActionRow[] {
    const branch = result?.[key] ?? {};
    const rows = arrayOf(branch.assignedActions).length
        ? arrayOf(branch.assignedActions)
        : arrayOf(branch.actions);

    return rows
        .map((row) => ({
            actionText: text(row?.name) || actionLabel(row as SuggestedAction),
            status: text(row?.status) || 'Planned',
            taskProcessor: text(row?.assignee) || text(row?.owner) || null,
            // `durationDays: 0` nghĩa là CHƯA ƯỚC LƯỢNG, không phải "tốn 0 ngày".
            // Ghi 0 vào kho là biến "chưa ai ước lượng" thành một ước lượng.
            timeEffort: Number(row?.durationDays) > 0 ? Number(row.durationDays) : null,
            plannedEndDate: text(row?.plannedEndDate) || null,
        }))
        .filter((row) => row.actionText)
        // Đánh số LẠI sau khi lọc: `lineNo` là số dòng người đọc thấy trong panel
        // tiền lệ, nên một khoảng trống ở giữa trông như case bị mất một hành động.
        .map((row, i) => ({ lineNo: i + 1, actionType: type, ...row }));
}

/** Nhóm 8D đã chốt ở D1, giữ lại email/phone của bản gốc theo `partnerId`. */
function teamOf(result: Record<string, any>, base: CaseContext['team']): CaseContext['team'] | null {
    const roster = arrayOf(result?.team?.assignedRoster);
    if (!roster.length) return null;

    const contactById = new Map<string, TeamRow>();
    for (const m of [...(base.leader ? [base.leader] : []), ...base.members]) {
        contactById.set(String(m.partnerId), m);
    }

    const rows: TeamRow[] = roster.flatMap((r) => {
        const partnerId = text(r?.partnerId);
        if (!partnerId) return [];
        const known = contactById.get(partnerId);
        return [{
            partnerId,
            partnerName: text(r?.partnerName) || known?.partnerName || '',
            functionTitle: text(r?.functionTitle) || known?.functionTitle || '',
            partnerRole: text(r?.partnerRole) || known?.partnerRole || '8D Team Member',
            email: known?.email ?? null,
            phone: known?.phone ?? null,
        }];
    });
    if (!rows.length) return null;

    const leaderIndex = rows.findIndex((r) => /leader/i.test(r.partnerRole));
    return leaderIndex >= 0
        ? { leader: rows[leaderIndex], members: rows.filter((_, i) => i !== leaderIndex) }
        : { leader: null, members: rows };
}

/**
 * Phủ kết luận của tám bước D lên bối cảnh lúc phân tích.
 *
 * Nguyên tắc xuyên suốt: bước D nào KHÔNG nói gì thì giữ nguyên bản nền. Ghi đè
 * bằng giá trị rỗng là cách chắc chắn nhất để một case đóng đúng quy trình lại
 * vào kho nghèo hơn chính bản phân tích của nó.
 */
export function buildClosedCaseContext(
    base: CaseContext,
    disciplines: readonly DisciplineResultRow[],
): CaseContext {
    const byCode = new Map<string, Record<string, any>>();
    for (const d of disciplines) byCode.set(String(d.code ?? ''), parseResult(d.resultJson));

    const d1 = byCode.get('D1') ?? {};
    const d2 = byCode.get('D2') ?? {};
    const d3 = byCode.get('D3') ?? {};
    const d4 = byCode.get('D4') ?? {};
    const d5 = byCode.get('D5') ?? {};
    const d7 = byCode.get('D7') ?? {};
    const d8 = byCode.get('D8') ?? {};

    const ctx: CaseContext = {
        ...base,
        header: { ...base.header },
        asset: { ...base.asset },
        team: { leader: base.team?.leader ?? null, members: [...(base.team?.members ?? [])] },
        actions: {
            containment: [...(base.actions?.containment ?? [])],
            corrective: [...(base.actions?.corrective ?? [])],
            preventive: [...(base.actions?.preventive ?? [])],
        },
    };

    // ── D1 · nhóm đã chốt ────────────────────────────────────────────────────
    const team = teamOf(d1, ctx.team);
    if (team) {
        ctx.team = team;
        ctx.header.teamSize = (team.leader ? 1 : 0) + team.members.length;
    }

    // ── D2 · phát biểu vấn đề ────────────────────────────────────────────────
    // Bản kỹ sư sửa thắng bản AI viết: đó là toàn bộ lý do `statementOverride`
    // tồn tại thành một field riêng thay vì ghi đè lên `statement`.
    const statement = text(d2?.problem?.statementOverride) || text(d2?.problem?.statement);
    if (statement) ctx.header.symptomShortText = statement;

    const is = arrayOf(d2?.problem?.is).map(text).filter(Boolean);
    const isNot = arrayOf(d2?.problem?.isNot).map(text).filter(Boolean);
    if (is.length || isNot.length) {
        ctx.isIsNot = {
            is: is.join('; '),
            isNot: isNot.join('; '),
            notes: text(d2?.problem?.isIsNotBasis) || base.isIsNot?.notes || null,
        };
    }

    // ── D3 / D5 / D7 · hành động đã giao ─────────────────────────────────────
    const containment = actionsOf(d3, 'containment', 'Containment');
    const corrective = actionsOf(d5, 'corrective', 'Corrective');
    const preventive = actionsOf(d7, 'preventive', 'Preventive');
    if (containment.length) ctx.actions.containment = containment;
    if (corrective.length) ctx.actions.corrective = corrective;
    if (preventive.length) ctx.actions.preventive = preventive;

    // ── D4 · nguyên nhân gốc ─────────────────────────────────────────────────
    // Chỉ người mới xác nhận được nguyên nhân gốc: đánh dấu ở D4, không có thì
    // nguyên nhân đã ghi sẵn trong hồ sơ. Không có cả hai thì case vào kho mà
    // KHÔNG có nguyên nhân đã xác minh; cờ và câu chữ của AI không được tính.
    const mark = personRootCause(d4);
    const recorded = base.rootCause?.category ? base.rootCause : null;
    const rootCategory = mark?.category ?? recorded?.category ?? null;

    const board = arrayOf(d4?.rootCause?.ishikawaBoard);
    if (board.length) {
        const ishikawa: IshikawaRow[] = board.flatMap((r) => {
            const category = text(r?.category);
            const description = text(r?.finding);
            if (!category || !description) return [];
            return [{ category, description, metricValue: null, isRootCause: false, source: text(r?.source) || 'recorded' }];
        });
        if (ishikawa.length) ctx.ishikawa = ishikawa;
    }
    ctx.ishikawa = (ctx.ishikawa ?? []).map((r) => ({ ...r, isRootCause: r.category === rootCategory }));

    const fiveWhy = arrayOf(d4?.rootCause?.fiveWhy).flatMap((r, i): FiveWhyRow[] => {
        const question = text(r?.why);
        if (!question) return [];
        const stepNo = Number(r?.step);
        return [{
            stepNo: Number.isFinite(stepNo) && stepNo > 0 ? stepNo : i + 1,
            question,
            answer: text(r?.answer),
            evidenceCitation: text(r?.evidence),
            isRootCauseStep: /root cause|nguyên nhân gốc/i.test(question),
        }];
    });
    if (rootCategory && fiveWhy.length) ctx.fiveWhy = fiveWhy;

    const same = recorded?.category === rootCategory ? recorded : null;
    const override = text(d4?.rootCause?.statementOverride);
    ctx.rootCause = rootCategory
        ? {
            category: rootCategory,
            description: override || mark?.finding
                || same?.description
                || ctx.ishikawa.find((r) => r.category === rootCategory)?.description || '',
            metricValue: same?.metricValue ?? null,
            source: mark ? 'D4 (người xác nhận)' : same?.source ?? 'D4',
        }
        : null;

    // ── D8 · bài học ─────────────────────────────────────────────────────────
    const whatWorked = text(d8?.closure?.lessonsWhatWorked);
    const whatDidnt = text(d8?.closure?.lessonsWhatDidNot);
    if (whatWorked || whatDidnt) {
        ctx.lessonsLearned = {
            whatWorked: whatWorked || base.lessonsLearned?.whatWorked || '',
            whatDidnt: whatDidnt || base.lessonsLearned?.whatDidnt || '',
        };
    }

    return ctx;
}

export interface WriteBackResult {
    /** ID dòng kho vừa ghi. Null khi bỏ qua (không có gì để ghi). */
    historicalCaseID: string | null;
    incidentId: string | null;
    replaced: boolean;
    skippedReason?: string;
}

/**
 * Đọc report đã đóng, dựng bối cảnh, ghi vào kho.
 *
 * Không mở transaction riêng — xem lời cảnh báo đầu `eightDRepository.ts`: driver
 * SQLite của CAP chỉ có một connection cho mỗi tenant, nên tạo tx lồng trong tx
 * của request là tự khoá chính mình.
 */
export async function writeClosedCaseToLibrary(reportID: string): Promise<WriteBackResult> {
    const db = await cds.connect.to('db');
    const skip = (incidentId: string | null, skippedReason: string): WriteBackResult =>
        ({ historicalCaseID: null, incidentId, replaced: false, skippedReason });

    const report = await SELECT.one.from(REPORTS)
        .columns('ID', 'status', 'incidentId', 'caseContext', 'sourcePayload', 'completionDate')
        .where({ ID: reportID });

    if (!report) return skip(null, `Không tìm thấy báo cáo ${reportID}.`);
    const incidentId = text(report.incidentId);
    if (report.status !== 'Closed') return skip(incidentId || null, 'Hồ sơ chưa được đóng ở D8.');
    if (!incidentId) return skip(null, 'Báo cáo không có mã sự cố.');

    let base: CaseContext;
    try {
        base = JSON.parse(String(report.caseContext ?? '')) as CaseContext;
    } catch {
        return skip(incidentId, 'Báo cáo không có caseContext dùng được.');
    }
    if (!base?.header || !base.asset) return skip(incidentId, 'Báo cáo không có caseContext dùng được.');
    base.incidentId = incidentId;

    const disciplines: DisciplineResultRow[] = await SELECT.from(DISCIPLINES)
        .columns('code', 'resultJson')
        .where({ report_ID: reportID }) as unknown as DisciplineResultRow[];

    const ctx = buildClosedCaseContext(base, disciplines);

    let raw: unknown = null;
    try {
        raw = JSON.parse(String(report.sourcePayload ?? 'null'));
    } catch { /* payload hỏng thì dòng kho vẫn ghi được, chỉ mất phần tra ngược. */ }

    const completionDate = report.completionDate
        ? String(report.completionDate)
        : hospitalDate();

    const { ID, replaced } = await writeHistoricalCase(db, ctx, raw ?? { incidentId, reportID }, {
        provenance: 'closed-in-app',
        sourceReportID: reportID,
        recordStatus: 'Completed',
        completionDate,
    });

    LOG.info(`Sự cố ${incidentId} ${replaced ? 'ghi đè' : 'thêm mới'} vào kho tiền lệ từ báo cáo ${reportID}.`);
    return { historicalCaseID: ID, incidentId, replaced };
}

/** A reopened case is no longer a verified precedent. */
export async function removeClosedCaseFromLibrary(reportID: string): Promise<boolean> {
    const db = await cds.connect.to('db');
    const row = await db.run(
        SELECT.one.from(HISTORICAL_CASES).columns('incidentId').where({ sourceReportID: reportID }),
    );
    if (!row) return false;
    const removed = await removeHistoricalCase(db, String(row.incidentId));
    if (removed) LOG.info(`Đã gỡ sự cố ${row.incidentId} khỏi kho tiền lệ vì hồ sơ được mở lại.`);
    return removed;
}

/**
 * Ghi vào kho những báo cáo đã đóng mà kho chưa có, chạy lúc khởi động.
 * Idempotent: sự cố đã có trong kho thì bỏ qua.
 */
export async function backfillClosedCasesToLibrary(): Promise<number> {
    const closed = await SELECT.from(REPORTS).columns('ID', 'incidentId').where({ status: 'Closed' });
    const inLibrary = new Set(
        (await SELECT.from(HISTORICAL_CASES).columns('incidentId'))
            .map((r: { incidentId?: string }) => text(r.incidentId)),
    );

    let written = 0;
    for (const r of closed as { ID: string; incidentId?: string }[]) {
        const id = text(r.incidentId);
        if (!id || inLibrary.has(id)) continue;
        const result = await writeClosedCaseToLibrary(r.ID);
        if (result.historicalCaseID) {
            inLibrary.add(id);
            written++;
        } else {
            LOG.warn(`Không ghi được ${id} vào kho: ${result.skippedReason}`);
        }
    }
    return written;
}
