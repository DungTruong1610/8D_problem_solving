/**
 * Handler cho EightDService.
 *
 * Tầng này mỏng có chủ đích: nó chỉ nối HTTP với domain, quản lý vòng đời bản
 * ghi, và ánh xạ lỗi. Mọi suy luận nằm ở `srv/src/domain/eightd/`.
 *
 * ── Vì sao chạy BẤT ĐỒNG BỘ ──
 * Bản đầu chạy đồng bộ: action chờ AI xong rồi mới trả về. Nó chết vì hai lý do,
 * lý do thứ hai mới là lý do thật:
 *
 *   1. Request 60-75 giây vượt timeout mặc định của gần như mọi HTTP client.
 *
 *   2. Nghiêm trọng hơn: driver SQLite của CAP chỉ có MỘT connection cho mỗi
 *      tenant. Transaction chiếm nó ở `begin()` và giữ đến `commit()`. Chạy AI
 *      bên trong một transaction đang mở nghĩa là khoá toàn bộ DB của ứng dụng
 *      suốt 60 giây — kể cả request polling để xem tiến độ cũng bị chặn. Không
 *      có cách nào bọc pipeline dài trong transaction mà vẫn giữ app phản hồi.
 *
 * Nên: handler tạo bản ghi rồi trả về ngay, còn pipeline chạy ở nền bằng
 * `runDetached` — không có transaction bao quanh, mỗi bước commit riêng. Client
 * theo dõi qua trường `status` của Reports và thấy từng bước ngay khi nó xong.
 *
 * ── Vì sao hâm nóng cache cấu hình AI trước khi spawn ──
 * `llmClient` đọc cấu hình model chung từ DB ở mỗi lời gọi. Nếu lần đọc đó rơi
 * vào giữa job nền, nó sẽ mở transaction của job và giữ connection cho tới khi
 * job kết thúc — đúng cái vấn đề vừa nói. Đọc trước ở đây, trong transaction
 * ngắn của request, thì suốt job nền mọi lời gọi đều trúng cache và KHÔNG chạm
 * DB. Xem `CACHE_TTL_MS` trong `core/ai/globalModelConfig.ts`.
 */

import cds from '@sap/cds';
import { analyze, analyzeDownstreamReport } from '../domain/eightd/eightDAnalyzer';
import { extractDeepCase, mapCase } from '../domain/eightd/caseMapper';
import { blockingIssues, validateDataset } from '../domain/eightd/datasetValidator';
import { getGlobalModelConfig } from '../core/ai/globalModelConfig';
import {
    confirmDisciplineField,
    assertReportOpen,
    createReport,
    findTaskInResultJson,
    getClosureGate,
    getReportForRerun,
    getReviewTrail,
    isoDateOrNull,
    isTaskWorkOpen,
    listTaskEvidence,
    markAnalyzing,
    recordReviewEvent,
    assertNotVerified,
    markFailed,
    markTaskStatusInResultJson,
    reviewDiscipline,
    saveAssignedTeam,
    saveDisciplineFieldValue,
    saveDownstreamResult,
    savePartialDiscipline,
    saveReportContext,
    saveResult,
    setCaseCommitments,
    setDisciplineWorkState,
    recordTaskDoneByEvidence,
    getCaseStops,
    resolveStop,
    sweepStuckAnalyzing,
    type AssignedTeamRow,
} from '../domain/eightd/eightDRepository';
import {
    decisionRequiresReason,
    isReviewDecision,
    normalizeStatus,
    statusForDecision,
    REVIEW_DECISIONS,
} from '../domain/eightd/review';
import { DISCIPLINE_CODES, STEP_CODES, PipelineError, type CaseContext, type DisciplineCode, type IncidentPayload } from '../domain/eightd/types';
import { findPrecedentsByStep } from '../domain/eightd/precedent/findPrecedents';
import { hasPersonInput } from '../domain/eightd/personInput';
import {
    decideMaintenanceProposal,
    getMaintenanceHistory,
    listMaintenanceHistory,
    proposeMaintenancePlan,
} from '../domain/eightd/maintenance/maintenanceStore';
import { clearLibrary, embedLibrary, seedLibrary } from '../domain/eightd/precedent/librarySeeder';
import { guardClientValue } from '../domain/eightd/clientWrite';
import { allocateNumber, numericPart, raiseNumberRange, peekNextNumber } from '../domain/numberRange';
import {
    allocateIncidentId,
    asRecorded,
    refuseKnownIncident,
    findIncident,
    incidentRowFromPayload,
    INCIDENTS,
    isIncidentIdUsed,
    loadIncidentPayload,
} from '../domain/healthcare/incidents';
import { currentAiAccess, type AiAccess } from '../core/ai/access';
import { actorOf, registerHealthcareHandlers, replyError, rolesOf } from './healthcareHandlers';

const LOG = cds.log('eightd-service');

/**
 * Looked up before anything is written, so an attached key that cannot be read stops
 * the request instead of leaving a half-started case. Null = already answered.
 */
async function aiFor(req: any): Promise<AiAccess | null> {
    try {
        return await currentAiAccess();
    } catch (e) {
        replyError(req, e);
        return null;
    }
}

/** Câu người dùng đọc được. Phản hồi thô của nhà cung cấp chỉ nằm trong log. */
function describe(e: any): string {
    const base = e?.message ?? String(e);
    return e instanceof PipelineError && Array.isArray(e.details) ? `${base} ${e.details.join(' ')}` : base;
}

/**
 * Chạy một job nền SAU khi handler đã trả về, không có transaction bao quanh.
 *
 * ── Vì sao không dùng `cds.spawn` ──
 * `cds.spawn` dựng ĐÚNG MỘT transaction cho cả job và chỉ commit khi job xong.
 * Job phân tích đọc DB ngay từ đầu (lô kiểm tra, FMEA, tiền lệ), nên transaction
 * đó chiếm connection SQLite duy nhất suốt 1-3 phút. Request GET của trang report
 * xếp hàng sau nó: trang đứng ở "Loading report…" rồi tám bước hiện ra cùng lúc,
 * và mọi bước "đã lưu" thật ra chưa commit.
 *
 * Ở đây `cds.context` bị xoá, nên mỗi câu lệnh DB trong job là một transaction
 * tự commit, và chỗ nào cần ghi nhiều câu cùng nhau thì tự mở `cds.tx` ngắn.
 * Connection được nhả giữa các câu, nên trang report đọc được từng bước ngay khi
 * nó được lưu. `cds.tx` an toàn ở đây vì job không giữ transaction nào khác —
 * đúng điều kiện mà cảnh báo đầu `eightDRepository.ts` đòi hỏi.
 */
function runDetached(job: () => Promise<void>): void {
    setImmediate(() => {
        cds.context = undefined;
        job().catch((e) => LOG.error('Job nền dừng ngoài dự kiến:', e));
    });
}

/**
 * Chạy pipeline ở nền rồi ghi kết quả.
 *
 * Mỗi bước được lưu trong transaction riêng ngay khi xong, nên UI hiện D1 trước
 * rồi các bước sau lần lượt hiện ra (xem `runDetached`).
 *
 * Không ném lỗi ra ngoài: không còn ai đứng đó mà nhận. Lỗi được ghi vào bản ghi
 * để người dùng đọc được ở UI.
 */
function runInBackground(reportID: string, payload: string): void {
    runDetached(async () => {
        try {
            let savedContext = false;
            let dbQueue = Promise.resolve();

            const outcome = await analyze(payload, async (stepOutcome) => {
                await (dbQueue = dbQueue.then(() => cds.tx(async () => {
                    if (!savedContext) {
                        await saveReportContext(
                            reportID,
                            stepOutcome.context,
                            stepOutcome.independent,
                            stepOutcome.precedents,
                        );
                    }
                    await savePartialDiscipline(reportID, {
                        discipline: stepOutcome.discipline,
                        runtime: stepOutcome.runtimeInfo,
                    });
                })).then(() => {
                    savedContext = true;
                    LOG.info(`Report ${reportID}: step ${stepOutcome.discipline.code} đã commit.`);
                }).catch((err) => {
                    LOG.error(`Report ${reportID}: lỗi lưu partial discipline ${stepOutcome.discipline.code}:`, err);
                }));
            });

            await dbQueue;
            await cds.tx(() => saveResult(reportID, outcome, outcome.provider));

            LOG.info(
                `Report ${reportID} xong trong ${(outcome.durationMs / 1000).toFixed(1)}s, ` +
                `${outcome.tokensUsed} token` +
                (outcome.repairs.length ? `, postProcess chữa ${outcome.repairs.length} chỗ` : ''),
            );
        } catch (e: any) {
            LOG.error(`Report ${reportID} thất bại:`);
            LOG.error(e?.response?.data ?? e);
            try {
                await cds.tx(() => markFailed(reportID, `Phân tích thất bại: ${describe(e)}`));
            } catch (writeErr: any) {
                // Ghi lỗi mà cũng hỏng thì bản ghi kẹt ở `Analyzing`. Lần khởi
                // động sau `sweepStuckAnalyzing` sẽ dọn.
                LOG.error(`Không ghi được trạng thái Failed cho ${reportID}:`, writeErr?.message);
            }
        }
    });
}

/**
 * Chạy lại các bước downstream ở nền bằng AI rồi ghi kết quả.
 */
function runDownstreamInBackground(
    reportID: string,
    payload: string,
    existingDisciplines: any[],
    fromStep: string = 'D5',
): void {
    runDetached(async () => {
        try {
            const fromCode = (DISCIPLINE_CODES.includes(fromStep as DisciplineCode) ? fromStep : 'D5') as DisciplineCode;
            const fromIndex = STEP_CODES.indexOf(fromCode);
            const downstreamCodes = STEP_CODES.slice(fromIndex);
            let dbQueue = Promise.resolve();

            const outcome = await analyzeDownstreamReport(
                JSON.parse(payload),
                existingDisciplines,
                fromCode,
                async (stepOutcome) => {
                    await (dbQueue = dbQueue.then(() => cds.tx(() => savePartialDiscipline(reportID, {
                        discipline: stepOutcome.discipline,
                        runtime: stepOutcome.runtimeInfo,
                    }))).then(() => {
                        LOG.info(`Report ${reportID}: downstream step ${stepOutcome.discipline.code} đã commit.`);
                    }).catch((err) => {
                        LOG.error(`Report ${reportID}: lỗi lưu downstream step ${stepOutcome.discipline.code}:`, err);
                    }));
                },
            );

            await dbQueue;
            await cds.tx(() => saveDownstreamResult(reportID, outcome, downstreamCodes, outcome.provider));
            LOG.info(
                `Report ${reportID} downstream (từ ${fromStep}) xong trong ${(outcome.durationMs / 1000).toFixed(1)}s, ` +
                `${outcome.tokensUsed} token` +
                (outcome.repairs.length ? `, postProcess chữa ${outcome.repairs.length} chỗ` : ''),
            );
        } catch (e: any) {
            LOG.error(`Report ${reportID} reanalyzeDownstream thất bại:`, e);
            try {
                await cds.tx(() => markFailed(reportID, `Phân tích lại thất bại: ${describe(e)}`));
            } catch (writeErr: any) {
                LOG.error(`Không ghi được trạng thái Failed cho ${reportID}:`, writeErr?.message);
            }
        }
    });
}

const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;

/** The uploaded bytes, or why they are refused. The declared type alone proves nothing. */
async function readPdf(content: AsyncIterable<Buffer> | Buffer): Promise<Buffer | string> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of Buffer.isBuffer(content) ? [content] : content) {
        size += chunk.length;
        if (size > MAX_EVIDENCE_BYTES) return 'Tệp vượt giới hạn 10 MB.';
        chunks.push(chunk);
    }
    const file = Buffer.concat(chunks);
    return file.subarray(0, 5).toString('latin1') === '%PDF-' ? file : 'Tệp không phải PDF.';
}

export function registerEightDHandlers(srv: any): void {

    // ── analyzeFromJson ──────────────────────────────────────────────────────
    srv.on('analyzeFromJson', async (req: any) => {
        const { payload, title } = req.data ?? {};
        if (typeof payload !== 'string' || !payload.trim()) {
            return req.error(400, 'Thiếu payload (chuỗi JSON của hồ sơ sự cố).');
        }
        if (!(await aiFor(req))) return;

        // Kiểm và map TRƯỚC khi ghi: payload rác không để lại bản ghi nào. Số cấp
        // ra nằm trong transaction của request nên cũng được hoàn lại.
        const tx: any = cds.tx(req);
        let context: CaseContext;
        let incident: IncidentPayload;
        try {
            const raw = JSON.parse(payload);
            const parsed = extractDeepCase(raw);
            const blocking = blockingIssues(validateDataset(
                parsed ? { ...parsed, incidentId: parsed.incidentId || '(mới)' } : raw,
            ));
            if (blocking.length || !parsed) {
                return req.error(400, `Hồ sơ không dùng được: ${blocking.map((i) => `[${i.constraintId}] ${i.message}`).join(' ')}`);
            }

            await refuseKnownIncident(tx, String(parsed.incidentId ?? '').trim());
            incident = {
                ...parsed,
                // Server cấp số.
                incidentId: await allocateIncidentId(tx),
                recordStatus: 'In Process',
                completionDate: null,
                observations: asRecorded(parsed.observations),
            };
            context = mapCase(incident);
        } catch (e: any) {
            if (e instanceof SyntaxError) return req.error(400, 'payload không phải JSON hợp lệ.');
            if (e instanceof PipelineError) return req.error(e.code, describe(e));
            return replyError(req, e);
        }

        await tx.run(INSERT.into(INCIDENTS).entries(incidentRowFromPayload(incident)));

        const payloadJson = JSON.stringify(incident);
        const reportID = await createReport(payloadJson, context, title, incident.incidentId);

        // Nạp cấu hình model vào cache trong transaction ngắn của request, để
        // job nền không phải chạm DB giữa chừng.
        await getGlobalModelConfig();
        await recordAnalysisRun(req, reportID, `Mở hồ sơ 8D từ JSON nhập vào, sự cố ${incident.incidentId}.`);
        runInBackground(reportID, payloadJson);

        LOG.info(`Report ${reportID} (sự cố ${context.incidentId}) đã xếp lịch phân tích`);
        return reportID;
    });

    /** Who asked for an AI draft. Which provider answered is on the report itself. */
    const recordAnalysisRun = (req: any, reportID: string, reason: string) =>
        recordReviewEvent({ reportID, disciplineCode: 'D1–D8', eventType: 'analysis-run', reason, actor: req.user?.id });

    // ── startEightD ──────────────────────────────────────────────────────────
    //
    // Mở 8D TỪ một sự cố đã ghi nhận: payload được dựng lại ở server từ bảng
    // `Incidents`, trình duyệt không gửi được thứ khác với thứ đã lưu. Một sự cố
    // chỉ có một 8D, và sự cố chuyển sang đang xử lý trong cùng transaction.
    srv.on('startEightD', async (req: any) => {
        const key = String(req.data?.incidentKey ?? '').trim();
        if (!key) return req.error(400, 'Thiếu incidentKey.');
        if (!(await aiFor(req))) return;

        // Ngày gõ sai phải được báo, không lặng lẽ bỏ qua.
        const rawDueDate = String(req.data?.dueDate ?? '').trim();
        const dueDate = isoDateOrNull(rawDueDate);
        if (rawDueDate && !dueDate) {
            return req.error(400, `Hạn hoàn tất "${rawDueDate}" không đúng dạng YYYY-MM-DD.`);
        }

        const tx: any = cds.tx(req);
        const row = await findIncident(tx, key);
        if (!row) return req.error(404, `Không tìm thấy sự cố ${key}.`);
        if (row.status === 'Completed') return req.error(409, `Sự cố ${row.incidentId} đã hoàn tất.`);
        // `@assert.unique` trên `sourceIncidentId` là lưới cuối; kiểm ở đây để trả câu đọc được.
        const existing = await tx.run(
            SELECT.one.from('cnma.proresolve.Reports').columns('ID').where({ sourceIncidentId: row.incidentId }),
        );
        if (existing) return req.error(409, `Sự cố ${row.incidentId} đã có hồ sơ 8D.`);

        let context: CaseContext;
        let payload: string;
        try {
            const raw = await loadIncidentPayload(tx, row);
            payload = JSON.stringify(raw);
            const blocking = blockingIssues(validateDataset(raw));
            if (blocking.length) {
                return req.error(400, `Chưa mở được 8D cho sự cố ${row.incidentId}: ${blocking.map((i) => i.message).join(' ')}`);
            }
            context = mapCase(raw);
        } catch (e: any) {
            return e instanceof PipelineError ? req.error(e.code, describe(e)) : replyError(req, e);
        }

        const reportID = await createReport(payload, context, req.data?.title, row.incidentId, {
            dueDate,
            coordinator: String(req.data?.coordinator ?? '').trim() || null,
        });
        await tx.run(UPDATE(INCIDENTS).set({ status: 'InProcess' }).where({ ID: row.ID }));
        await recordAnalysisRun(req, reportID, `Mở hồ sơ 8D từ sự cố ${row.incidentId}.`);

        await getGlobalModelConfig();
        runInBackground(reportID, payload);

        LOG.info(`Report ${reportID} mở từ sự cố ${row.incidentId}, đã xếp lịch phân tích`);
        return reportID;
    });

    // ── setCaseCommitments ───────────────────────────────────────────────────
    //
    // Sửa hạn và điều phối viên sau khi case đã mở. Chuỗi rỗng = xoá; xem lý do ở
    // khai báo action trong `EightDService.cds`.
    srv.on('setCaseCommitments', async (req: any) => {
        const reportID = String(req.data?.reportID ?? '').trim();
        if (!reportID) return req.error(400, 'Thiếu reportID.');

        const rawDueDate = String(req.data?.dueDate ?? '').trim();
        const dueDate = isoDateOrNull(rawDueDate);
        if (rawDueDate && !dueDate) {
            return req.error(400, `Hạn hoàn tất "${rawDueDate}" không đúng dạng YYYY-MM-DD.`);
        }

        const ok = await setCaseCommitments(reportID, {
            dueDate,
            coordinator: String(req.data?.coordinator ?? '').trim() || null,
        });
        if (!ok) return req.error(404, `Không tìm thấy báo cáo ${reportID}.`);
        return reportID;
    });

    /** The report a rerun may start from, or the reason it may not. */
    async function rerunSource(req: any) {
        const reportID = String(req.data?.reportID ?? '').trim();
        if (!reportID) return void req.error(400, 'Thiếu reportID.');
        const row = await getReportForRerun(reportID);
        if (!row) return void req.error(404, `Không tìm thấy báo cáo ${reportID}.`);
        if (!row.sourcePayload) return void req.error(422, 'Báo cáo không còn dữ liệu gốc để chạy lại.');
        if (row.status === 'Analyzing') return void req.error(409, 'Báo cáo đang được phân tích.');
        const ai = await aiFor(req);
        if (!ai) return;
        if (ai.name === 'mock' && row.aiProvider && row.aiProvider !== 'mock') {
            return void req.error(409, 'Bản nháp này do AI thật soạn. Tài khoản của bạn đang chạy MOCK, chạy lại sẽ thay nó bằng bản giả lập. Hãy gắn khóa API trước.');
        }
        // Chạy lại hồ sơ đã đóng sẽ xoá các bước đã duyệt trong khi hồ sơ vẫn ở kho.
        if (row.status === 'Closed') return void req.error(409, 'Hồ sơ đã đóng. Lãnh đạo cần mở lại D8 trước khi phân tích lại.');
        return { reportID, row };
    }

    /** Regenerating a step discards its approval, so approved steps must be reopened by a reviewer first. */
    async function refuseOverApprovals(req: any, reportID: string, codes: readonly string[]): Promise<boolean> {
        const approved = (await SELECT.from('cnma.proresolve.Disciplines').columns('code', 'reviewStatus')
            .where({ report_ID: reportID }) as { code: string; reviewStatus?: string }[])
            .filter((d) => codes.includes(d.code) && normalizeStatus(d.reviewStatus) === 'Approved')
            .map((d) => d.code).sort();
        if (approved.length) {
            req.error(409, `Phân tích lại sẽ xóa phê duyệt của ${approved.join(', ')}. Người duyệt cần mở lại các bước đó trước.`);
        }
        return approved.length > 0;
    }

    // ── reanalyze ────────────────────────────────────────────────────────────
    srv.on('reanalyze', async (req: any) => {
        const source = await rerunSource(req);
        if (!source) return;
        const { reportID, row } = source;
        if (await refuseOverApprovals(req, reportID, STEP_CODES)) return;

        await markAnalyzing(reportID);
        await recordAnalysisRun(req, reportID, 'Chạy lại toàn bộ phân tích; bản nháp cũ được thay.');
        await getGlobalModelConfig();

        // `saveResult` xoá disciplines cũ rồi mới ghi bộ mới. Không merge: trộn
        // hai lần chạy khác model cho ra báo cáo không nhất quán mà chẳng ai truy
        // được phần nào từ đâu.
        runInBackground(reportID, row.sourcePayload!);

        LOG.info(`Report ${reportID} (sự cố ${row.incidentId}) đã xếp lịch chạy lại`);
        return reportID;
    });

    // ── reanalyzeDownstream ───────────────────────────────────────────────────
    srv.on('reanalyzeDownstream', async (req: any) => {
        const source = await rerunSource(req);
        if (!source) return;
        const { reportID, row } = source;
        const { fromStep = 'D5' } = req.data;

        const db = await cds.connect.to('db');
        const existingDisciplines = await db.run(
            SELECT.from('cnma.proresolve.Disciplines').where({ report_ID: reportID }),
        );

        const fromCode = (DISCIPLINE_CODES.includes(fromStep as DisciplineCode) ? fromStep : 'D5') as DisciplineCode;
        const downstreamCodes = STEP_CODES.slice(STEP_CODES.indexOf(fromCode));
        if (await refuseOverApprovals(req, reportID, downstreamCodes)) return;

        // Xoá các bước downstream cũ khỏi DB để UI lập tức chuyển sang trạng thái sinh (Generating...)
        for (const code of downstreamCodes) {
            // Dòng có việc người đã ghi thì giữ; lượt chạy mới ghi đè mà vẫn giữ phần đó.
            if (hasPersonInput(existingDisciplines.find((d: any) => d.code === code)?.resultJson)) continue;
            await db.run(DELETE.from('cnma.proresolve.Disciplines').where({ report_ID: reportID, code }));
        }

        await markAnalyzing(reportID);
        await recordAnalysisRun(req, reportID, `Chạy lại phân tích từ ${fromCode}.`);
        await getGlobalModelConfig();

        runDownstreamInBackground(reportID, row.sourcePayload!, existingDisciplines, fromStep);

        LOG.info(`Report ${reportID} (sự cố ${row.incidentId}) đã xếp lịch phân tích lại từ ${fromStep}`);
        return reportID;
    });

    // ── findPrecedents ───────────────────────────────────────────────────────
    srv.on('findPrecedents', async (req: any) => {
        const reportID = String(req.data?.reportID ?? '').trim();
        if (!reportID) return req.error(400, 'Thiếu reportID.');

        const db = await cds.connect.to('db');
        const row = await db.run(
            SELECT.one.from('cnma.proresolve.Reports')
                .columns('ID', 'caseContext', 'sourcePayload')
                .where({ ID: reportID }),
        );
        if (!row) return req.error(404, `Không tìm thấy báo cáo ${reportID}.`);

        // `caseContext` được ghi lúc tạo bản ghi, nên có sẵn kể cả khi pipeline AI
        // chưa chạy xong.
        let context: CaseContext;
        let raw: unknown;
        try {
            raw = row.sourcePayload ? JSON.parse(row.sourcePayload) : undefined;
            context = row.caseContext ? (JSON.parse(row.caseContext) as CaseContext) : mapCase(raw);
        } catch {
            return req.error(422, 'Không dựng lại được dữ liệu hồ sơ của báo cáo này.');
        }

        // Bước D nào chạy profile nào là do `StepRetrievalBindings` quyết, nên
        // action này trả về cả tám kết quả. Cùng hàm với lượt phân tích.
        return JSON.stringify(await findPrecedentsByStep(context, raw));
    });

    // ── seedCaseLibrary ──────────────────────────────────────────────────────
    srv.on('seedCaseLibrary', async (req: any) => {
        const payload = req.data?.payload;
        if (typeof payload !== 'string' || !payload.trim()) {
            return req.error(400, 'Thiếu payload (chuỗi JSON).');
        }
        let parsed: unknown;
        try {
            parsed = JSON.parse(payload);
        } catch {
            return req.error(400, 'payload không phải JSON hợp lệ.');
        }
        // Nhận cả một case đơn lẻ lẫn cả mẻ.
        const cases = Array.isArray(parsed) ? parsed : [parsed];
        if (!cases.length) return req.error(400, 'payload rỗng: không có hồ sơ nào để nạp.');
        return JSON.stringify(await seedLibrary(cases));
    });

    // ── peekNextNumber ───────────────────────────────────────────────────────
    srv.on('peekNextNumber', async (req: any) => {
        const object = String(req.data?.object ?? '').trim().toUpperCase();
        const tx: any = cds.tx(req);
        if (object === 'INCIDENT') return peekNextNumber(tx, object, (code) => isIncidentIdUsed(tx, code));
        if (object === 'CHECKREC') {
            return peekNextNumber(tx, object, async (code) => !!(await tx.run(
                SELECT.one.from('cnma.proresolve.EquipmentCheckRecords').columns('ID').where({ recordId: code }),
            )));
        }
        return req.error(400, 'object phải là INCIDENT hoặc CHECKREC.');
    });

    // ── reviewDiscipline ─────────────────────────────────────────────────────
    //
    // Đường ghi duy nhất cho quyết định của con người trên một bước D.
    srv.on('reviewDiscipline', async (req: any) => {
        const disciplineID = req.data?.disciplineID;
        if (typeof disciplineID !== 'string' || !disciplineID.trim()) {
            return req.error(400, 'Thiếu disciplineID.');
        }

        const decision = String(req.data?.decision ?? '').trim();
        if (!isReviewDecision(decision)) {
            return req.error(400, `decision phải là một trong: ${REVIEW_DECISIONS.join(', ')}.`);
        }

        const note = String(req.data?.note ?? '').trim() || null;
        // Trả lại hay gỡ duyệt mà không nói vì sao thì người nhận không làm được
        // gì — chặn ở đây chứ không chỉ nhắc trên UI, vì UI là thứ thay thế được.
        if (decisionRequiresReason(decision) && !note) {
            return req.error(400, decision === 'reopen'
                ? 'Cần ghi lý do khi mở lại một bước đã duyệt.'
                : 'Cần ghi lý do khi yêu cầu sửa.');
        }
        if (note && note.length > 500) {
            return req.error(400, `Ghi chú dài ${note.length} ký tự; tối đa 500.`);
        }

        // Danh tính và vai trò lấy từ ngữ cảnh xác thực, không từ payload.
        try {
            const result = await reviewDiscipline(
                disciplineID,
                statusForDecision(decision),
                note,
                actorOf(req),
                rolesOf(req),
            );
            return JSON.stringify(result);
        } catch (e: any) {
            return replyError(req, e);
        }
    });

    srv.on('getReviewTrail', async (req: any) => {
        const reportID = String(req.data?.reportID ?? '').trim();
        if (!reportID) return req.error(400, 'Thiếu reportID.');
        try {
            const [trail, gate] = await Promise.all([getReviewTrail(reportID), getClosureGate(reportID)]);
            return JSON.stringify({ gate, trail });
        } catch (e: any) {
            return replyError(req, e);
        }
    });

    // ── Các lần AI dừng ──────────────────────────────────────────────────────
    srv.on('getCaseStops', async (req: any) => {
        const reportID = String(req.data?.reportID ?? '').trim();
        if (!reportID) return req.error(400, 'Thiếu reportID.');
        try {
            return JSON.stringify({ stops: await getCaseStops(reportID) });
        } catch (e: any) {
            return replyError(req, e);
        }
    });

    srv.on('resolveStop', async (req: any) => {
        const reportID = String(req.data?.reportID ?? '').trim();
        const stopId = String(req.data?.stopId ?? '').trim();
        if (!reportID || !stopId) return req.error(400, 'Thiếu reportID hoặc stopId.');
        try {
            const stops = await resolveStop(reportID, stopId, String(req.data?.note ?? ''), actorOf(req), rolesOf(req));
            return JSON.stringify({ stops });
        } catch (e: any) {
            return replyError(req, e);
        }
    });

    // ── Đề xuất bảo trì phòng ngừa (D7) — luật ở domain/eightd/maintenance ──
    srv.on('proposeMaintenancePlan', async (req: any) => {
        const reportID = String(req.data?.reportID ?? '').trim();
        if (!reportID) return req.error(400, 'Thiếu reportID.');
        try {
            return JSON.stringify(await proposeMaintenancePlan(reportID));
        } catch (e: any) {
            return replyError(req, e);
        }
    });

    srv.on('decideMaintenanceProposal', async (req: any) => {
        const reportID = String(req.data?.reportID ?? '').trim();
        const proposalId = String(req.data?.proposalId ?? '').trim();
        const decision = String(req.data?.decision ?? '').trim();
        if (!reportID || !proposalId) return req.error(400, 'Thiếu reportID hoặc proposalId.');
        if (decision !== 'approve' && decision !== 'reject') return req.error(400, "decision phải là 'approve' hoặc 'reject'.");
        try {
            const proposal = await decideMaintenanceProposal(reportID, proposalId, decision, String(req.data?.note ?? ''), actorOf(req));
            return JSON.stringify({ proposal });
        } catch (e: any) {
            return replyError(req, e);
        }
    });

    srv.on('getMaintenanceHistory', async (req: any) => {
        const incidentTypeCode = String(req.data?.incidentTypeCode ?? '').trim();
        const equipmentClass = String(req.data?.equipmentClass ?? '').trim();
        if (!incidentTypeCode || !equipmentClass) return req.error(400, 'Thiếu incidentTypeCode hoặc equipmentClass.');
        try {
            return JSON.stringify({ history: await getMaintenanceHistory(incidentTypeCode, equipmentClass) });
        } catch (e: any) {
            return replyError(req, e);
        }
    });

    srv.on('listMaintenanceHistory', async (req: any) => {
        try {
            return JSON.stringify({ groups: await listMaintenanceHistory() });
        } catch (e: any) {
            return replyError(req, e);
        }
    });

    // ── saveTeamRoster ───────────────────────────────────────────────────────
    //
    // Duong ghi DUY NHAT ma UI co tren mot report da phan tich. Validate o day
    // chu khong o client: client la thu duy nhat co the bi thay the.
    srv.on('saveTeamRoster', async (req: any) => {
        const disciplineID = req.data?.disciplineID;
        if (typeof disciplineID !== 'string' || !disciplineID.trim()) {
            return req.error(400, 'Thiếu disciplineID.');
        }

        let parsed: unknown;
        try {
            parsed = JSON.parse(String(req.data?.roster ?? ''));
        } catch {
            return req.error(400, 'roster không phải JSON hợp lệ.');
        }
        if (!Array.isArray(parsed)) return req.error(400, 'roster phải là một mảng.');

        // Vai trò để hở tự do thì bảng sẽ dần có mỗi dòng một cách viết, và
        // không truy vấn được "ai là trưởng nhóm" nữa.
        const ALLOWED_ROLES = new Set(['8D Team Leader', '8D Team Member']);
        const roster: AssignedTeamRow[] = [];
        const seen = new Set<string>();
        for (const [index, item] of parsed.entries()) {
            if (!item || typeof item !== 'object' || Array.isArray(item)) {
                return req.error(400, `roster[${index}] không phải đối tượng.`);
            }
            const row = item as Record<string, unknown>;
            const partnerId = String(row.partnerId ?? '').trim();
            // Dòng chưa gán người là trạng thái nháp trên UI, không phải dữ liệu
            // để lưu — bỏ qua thay vì báo lỗi bắt người dùng đi dọn.
            if (!partnerId) continue;
            if (seen.has(partnerId)) {
                return req.error(400, `Thành viên ${partnerId} xuất hiện hai lần trong nhóm.`);
            }
            seen.add(partnerId);

            const partnerRole = String(row.partnerRole ?? '').trim();
            if (!ALLOWED_ROLES.has(partnerRole)) {
                return req.error(400,
                    `Vai trò "${partnerRole}" không hợp lệ. Chọn một trong: ${[...ALLOWED_ROLES].join(', ')}.`);
            }

            roster.push({
                partnerId,
                partnerName: String(row.partnerName ?? '').trim() || partnerId,
                functionTitle: String(row.functionTitle ?? '').trim(),
                partnerRole,
            });
        }

        const leaders = roster.filter((row) => row.partnerRole === '8D Team Leader').length;
        if (leaders > 1) return req.error(400, `Nhóm 8D chỉ có một trưởng nhóm; đang có ${leaders}.`);

        try {
            await saveAssignedTeam(disciplineID, roster);
        } catch (e: any) {
            return replyError(req, e);
        }
        return JSON.stringify({ saved: roster.length });
    });

    // ── saveDisciplineField ──────────────────────────────────────────────────
    //
    // Duong ghi cua nguoi dung len mot buoc D. Danh sach khoa cho phep nam o
    // repository (`HUMAN_WRITABLE_FIELDS`), khong o day: mot cho duy nhat quyet
    // dinh cai gi ghi duoc thi khong the lech nhau.
    srv.on('saveDisciplineField', async (req: any) => {
        const disciplineID = req.data?.disciplineID;
        if (typeof disciplineID !== 'string' || !disciplineID.trim()) {
            return req.error(400, 'Thiếu disciplineID.');
        }
        const fieldKey = String(req.data?.fieldKey ?? '').trim();
        if (!fieldKey) return req.error(400, 'Thiếu fieldKey.');

        let value: unknown;
        try {
            value = JSON.parse(String(req.data?.valueJson ?? 'null'));
        } catch {
            return req.error(400, 'valueJson không phải JSON hợp lệ.');
        }

        // Chuoi rong = "xoa phan sua cua toi", khong phai mot gia tri. Luu chuoi
        // rong thi UI van thay co override va khong bao gio quay lai duoc ban AI.
        if (typeof value === 'string' && !value.trim()) value = null;

        try {
            const step = await SELECT.one.from('cnma.proresolve.Disciplines')
                .columns('resultJson', 'reviewStatus').where({ ID: disciplineID });
            value = guardClientValue(fieldKey, value, step?.resultJson, normalizeStatus(step?.reviewStatus) === 'Approved');
            await saveDisciplineFieldValue(disciplineID, fieldKey, value, String(req.user?.id ?? 'anonymous'));
        } catch (e: any) {
            return replyError(req, e);
        }
        return JSON.stringify({ saved: fieldKey });
    });

    // ── confirmDisciplineField ───────────────────────────────────────────────
    srv.on('confirmDisciplineField', async (req: any) => {
        const disciplineID = req.data?.disciplineID;
        if (typeof disciplineID !== 'string' || !disciplineID.trim()) {
            return req.error(400, 'Thiếu disciplineID.');
        }
        const fieldKey = String(req.data?.fieldKey ?? '').trim();
        if (!fieldKey) return req.error(400, 'Thiếu fieldKey.');
        const confirmed = req.data?.confirmed === true;

        try {
            const result = await confirmDisciplineField(disciplineID, fieldKey, confirmed);
            return JSON.stringify(result);
        } catch (e: any) {
            return replyError(req, e);
        }
    });

    // ── setDisciplineWorkState ───────────────────────────────────────────────
    srv.on('setDisciplineWorkState', async (req: any) => {
        const disciplineID = req.data?.disciplineID;
        if (typeof disciplineID !== 'string' || !disciplineID.trim()) {
            return req.error(400, 'Thiếu disciplineID.');
        }
        const workState = String(req.data?.workState ?? '').trim();
        if (!workState) return req.error(400, 'Thiếu workState.');

        try {
            const result = await setDisciplineWorkState(disciplineID, workState);
            return JSON.stringify(result);
        } catch (e: any) {
            return replyError(req, e);
        }
    });

    // ── Dải số ───────────────────────────────────────────────────────────────
    //
    // Cấp số trong `before CREATE`, tức trong transaction của lệnh insert: insert
    // hỏng thì bộ đếm cuộn lại theo. Client gửi mã thì giữ nguyên và kéo bộ đếm
    // lên cho khỏi tụt lại. (`Incidents` khác: số của sự cố luôn do server cấp.)
    srv.before('CREATE', 'EquipmentCheckRecords', async (req: any) => {
        const tx: any = cds.tx(req);
        const given = String(req.data?.recordId ?? '').trim();
        if (given) {
            const n = numericPart(given);
            if (n != null) await raiseNumberRange(tx, 'CHECKREC', n);
            return;
        }
        req.data.recordId = await allocateNumber(tx, 'CHECKREC', async (code) => !!(await tx.run(
            SELECT.one.from('cnma.proresolve.EquipmentCheckRecords').columns('ID').where({ recordId: code }),
        )));
    });

    // ── TaskEvidences ────────────────────────────────────────────────────────
    srv.before('CREATE', 'TaskEvidences', async (req: any) => {
        const { reportID, disciplineCode, taskId, fileName, fileSize, mediaType } = req.data ?? {};
        if (!reportID || !disciplineCode || !taskId) {
            return req.error(400, 'Thiếu reportID, disciplineCode hoặc taskId.');
        }
        if (mediaType !== 'application/pdf' || req.data.content) {
            return req.error(400, 'Chỉ nhận tệp PDF, gửi qua đường tải tệp sau khi tạo bản ghi.');
        }
        const MAX_SIZE = 10 * 1024 * 1024; // 10 MB
        const size = Number(fileSize) || 0;
        if (size > MAX_SIZE) {
            const actualMb = (size / (1024 * 1024)).toFixed(2);
            return req.error(400, `Tệp vượt giới hạn 10 MB (thực tế ${actualMb} MB).`);
        }

        try {
            await assertReportOpen(reportID);
            await assertNotVerified(reportID, String(disciplineCode));
        } catch (e) {
            return replyError(req, e);
        }

        const discipline = await SELECT.one.from('cnma.proresolve.Disciplines')
            .columns('ID', 'code', 'reviewStatus', 'resultJson', 'workState')
            .where({ report_ID: reportID, code: disciplineCode });
        if (!discipline) {
            return req.error(404, `Không tìm thấy bước ${disciplineCode} của báo cáo ${reportID}.`);
        }

        const isActionStep = ['D3', 'D5', 'D7'].includes(String(disciplineCode));
        if (discipline.reviewStatus === 'Approved' && !isActionStep) {
            return req.error(400, `Bước ${disciplineCode} đã duyệt và bị khóa.`);
        }

        if (!isTaskWorkOpen(String(disciplineCode), discipline)) {
            return req.error(400, `Bước ${disciplineCode} chưa ở trạng thái "Đang thực hiện" nên chưa tải được bằng chứng.`);
        }

        const task = findTaskInResultJson(discipline.resultJson, taskId);
        const taskStatus = String(task?.status || '').trim().toLowerCase();
        const allowedStatuses = isActionStep
            ? ['open', 'done', 'verified']
            : ['done', 'verified'];

        if (!task || !allowedStatuses.includes(taskStatus)) {
            return req.error(400, `Chỉ tải được bằng chứng cho tác vụ có trạng thái ${allowedStatuses.join(' hoặc ')}.`);
        }

        req.data.uploadedBy = req.user?.id || 'anonymous';
        req.data.uploadedAt = new Date().toISOString();
    });

    /** Why the evidence of this step may no longer change, or null while it may. */
    async function evidenceLock(reportID: string, disciplineCode: string): Promise<{ code: number; message: string } | null> {
        try {
            await assertReportOpen(reportID);
            await assertNotVerified(reportID, disciplineCode);
        } catch (e: any) {
            return { code: e.code ?? 409, message: e.message };
        }
        // Thiếu `.where` thì câu này lấy một discipline BẤT KỲ, và cổng khoá phán theo bước của report khác.
        const discipline = await SELECT.one.from('cnma.proresolve.Disciplines')
            .columns('ID', 'reviewStatus', 'workState')
            .where({ report_ID: reportID, code: disciplineCode });
        if (!discipline) return null;
        if (discipline.reviewStatus === 'Approved' && !['D3', 'D5', 'D7'].includes(disciplineCode)) {
            return { code: 400, message: `Bước ${disciplineCode} đã duyệt và bị khóa.` };
        }
        if (!isTaskWorkOpen(disciplineCode, discipline)) {
            return { code: 400, message: `Bước ${disciplineCode} chưa ở trạng thái "Đang thực hiện" nên chưa đổi được bằng chứng.` };
        }
        return null;
    }

    const evidenceRow = (id: string) => SELECT.one.from('cnma.proresolve.TaskEvidences')
        .columns('ID', 'reportID', 'disciplineCode', 'taskId')
        .where({ ID: id });

    /** An open task counts as done once its evidence file has arrived. */
    async function completeTaskByEvidence(row: any, actor: string): Promise<void> {
        const discipline = await SELECT.one.from('cnma.proresolve.Disciplines')
            .columns('ID', 'resultJson')
            .where({ report_ID: row.reportID, code: row.disciplineCode });
        const task = discipline && findTaskInResultJson(discipline.resultJson, row.taskId);
        if (String(task?.status ?? '').trim().toLowerCase() !== 'open') return;
        const updatedJson = markTaskStatusInResultJson(discipline.resultJson, row.taskId, 'Done');
        if (!updatedJson) return;
        await UPDATE('cnma.proresolve.Disciplines').set({ resultJson: updatedJson }).where({ ID: discipline.ID });
        await recordTaskDoneByEvidence({
            reportID: row.reportID,
            disciplineCode: row.disciplineCode,
            taskId: row.taskId,
            resultJson: discipline.resultJson,
            evidenceId: row.ID,
            actor,
        });
    }

    srv.before('UPDATE', 'TaskEvidences', async (req: any) => {
        // Only the one-time content upload; metadata is fixed at creation.
        const keys = Object.keys(req.data ?? {}).filter((k) => k !== 'ID' && k !== 'content' && k !== 'mediaType');
        if (keys.length > 0 || (req.data?.mediaType ?? 'application/pdf') !== 'application/pdf' || !req.data?.content) {
            return req.error(400, 'Không sửa được thông tin bằng chứng. Hãy xóa rồi tải lại.');
        }
        // Đọc hết tệp TRƯỚC câu truy vấn đầu: tải lên bị treo không được giữ kết nối CSDL.
        const file = await readPdf(req.data.content);
        const row = await evidenceRow(req.data.ID);
        if (!row) return req.error(404, 'Không tìm thấy bằng chứng.');
        const locked = await evidenceLock(row.reportID, row.disciplineCode);
        if (locked) return req.error(locked.code, locked.message);
        const uploaded = await SELECT.one.from('cnma.proresolve.TaskEvidences').columns('ID')
            .where({ ID: row.ID, content: { '!=': null } });
        if (uploaded) return req.error(409, 'Tệp đã tải không thay được. Hãy xóa rồi tải lại.');

        if (typeof file === 'string') return req.error(400, file);
        req.data.content = file;
        req.data.mediaType = 'application/pdf';
        await completeTaskByEvidence(row, req.user?.id || 'anonymous');
    });

    srv.before('DELETE', 'TaskEvidences', async (req: any) => {
        const id = req.data?.ID;
        if (!id) return;
        const row = await evidenceRow(id);
        if (!row) return;
        const locked = await evidenceLock(row.reportID, row.disciplineCode);
        if (locked) return req.error(locked.code, locked.message);
    });

    // ── listTaskEvidence ─────────────────────────────────────────────────────
    srv.on('listTaskEvidence', async (req: any) => {
        const reportID = String(req.data?.reportID ?? '').trim();
        if (!reportID) return req.error(400, 'Thiếu reportID.');
        try {
            const rows = await listTaskEvidence(reportID);
            return JSON.stringify(rows);
        } catch (e: any) {
            return replyError(req, e);
        }
    });

    // ── clearCaseLibrary ─────────────────────────────────────────────────────
    srv.on('clearCaseLibrary', async () => JSON.stringify({ deleted: await clearLibrary() }));

    // ── embedCaseLibrary ─────────────────────────────────────────────────────
    srv.on('embedCaseLibrary', async (req: any) =>
        JSON.stringify(await embedLibrary(req.data?.force === true)));

    registerHealthcareHandlers(srv);
    LOG.info('Đã gắn handler EightDService');
}

/**
 * Dọn bản ghi kẹt lúc khởi động.
 *
 * Tách khỏi `registerEightDHandlers` vì việc này cần DB sẵn sàng — gọi ở
 * `cds.on('served')`, không phải lúc đăng ký service.
 */
export async function sweepOnStartup(): Promise<void> {
    try {
        const n = await sweepStuckAnalyzing();
        if (n) LOG.warn(`Đã dọn ${n} report kẹt ở trạng thái Analyzing từ lần chạy trước.`);
    } catch (e: any) {
        LOG.error('Không dọn được report kẹt:', e?.message ?? e);
    }
}
