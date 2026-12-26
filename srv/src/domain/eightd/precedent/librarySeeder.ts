/**
 * Nạp hồ sơ sự cố đã đóng vào kho tiền lệ.
 *
 * ── Vì sao logic nằm ở đây chứ không trong script ──
 * Trên Cloud Foundry không có đường chạy script cục bộ đối với HDI container:
 * không ai cầm được credential của container để nối thẳng vào. Đặt logic ở tầng
 * domain thì cùng một hàm phục vụ được cả hai đường vào — CLI lúc chạy local, và
 * một action HTTP sau khi deploy.
 *
 * ── Vì sao đi qua `mapCase` ──
 * `mapCase` là đường đọc dữ liệu duy nhất của pipeline. Viết một parser thứ hai
 * ở đây nghĩa là hai cách hiểu cùng một file, và chúng sẽ lệch nhau ngay lần đầu
 * ai đó sửa định dạng — âm thầm, vì kho vẫn nạp được.
 */

import fs from 'node:fs';
import path from 'node:path';
import cds from '@sap/cds';
import { extractDeepCase, classifyAction, mapCase } from '../caseMapper';
import { tokenizeText } from './scoring';
import { flattenPayload } from './sourceFields';
import { buildSearchText } from './searchText';
import { runWithAiAccess, serverAiAccess } from '../../../core/ai/access';
import { batchEmbed, currentEmbeddingModel } from '../../../core/ai/llmClient';
import { hasEmbeddingBackend } from '../../../core/ai/providerFactory';
import { isDegenerateVector } from '../../../core/ai/vectorQuality';
import {
    HISTORICAL_ACTIONS,
    HISTORICAL_CASES,
    HISTORICAL_TEAM,
} from './precedentRepository';
import { clearRetrievalConfigCache } from './configRepository';
import { allocateNumber } from '../../numberRange';
import { classifyTaskCode } from '../../../../../shared/task-catalogue';
import type { CaseContext } from '../types';

const LOG = cds.log('library-seed');

export interface SeedReport {
    inserted: number;
    replaced: number;
    skipped: Array<{ index: number; incidentId: string | null; reason: string }>;
    total: number;
}

/** Only a closed, verified past incident may become a precedent. */
const CLOSED_STATUSES = ['Completed', 'Closed'];

/** Số có thể là chuỗi — chỉ ghi khi ra được số thật. */
function numberOrNull(v: unknown): number | null {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

function emptyToNull(v: unknown): string | null {
    const s = String(v ?? '').trim();
    return s === '' ? null : s;
}

/** Hai đường vào kho. Không có đường thứ ba — xem `HistoricalCases.provenance`. */
export type CaseProvenance = 'imported' | 'closed-in-app';

export interface WriteCaseOptions {
    provenance: CaseProvenance;
    /** Lượt chạy 8D đã đóng case. Chỉ có với `closed-in-app`. */
    sourceReportID?: string | null;
    /**
     * Ghi đè trạng thái hồ sơ và ngày hoàn tất.
     *
     * Đóng ở D8 là một SỰ KIỆN vừa xảy ra, không phải thứ đọc lại từ payload lúc
     * phân tích — payload đó được nhập khi sự cố còn đang mở.
     */
    recordStatus?: string | null;
    completionDate?: string | null;
}

/**
 * Ghi MỘT hồ sơ vào kho: dòng chính, nhóm 8D và danh sách hành động.
 *
 * Kho có hai đường vào — nạp thư viện và đóng hồ sơ ở D8. Cả hai đi qua đây để
 * sinh ra dòng giống hệt nhau về hình dạng. Thay thế theo `incidentId`: kho
 * phải đúng MỘT dòng mỗi sự cố.
 */
export async function writeHistoricalCase(
    db: any,
    ctx: CaseContext,
    raw: unknown,
    opts: WriteCaseOptions,
): Promise<{ ID: string; replaced: boolean }> {
    const incidentId = ctx.incidentId;
    const replaced = await removeHistoricalCase(db, incidentId);

    const ID = cds.utils.uuid();
    await db.run(
        INSERT.into(HISTORICAL_CASES).entries({
            ID,
            incidentId,
            symptomShortText: emptyToNull(ctx.header.symptomShortText),
            recordStatus: emptyToNull(opts.recordStatus ?? ctx.header.recordStatus),
            foundDate: ctx.header.foundDate,
            completionDate: opts.completionDate ?? ctx.header.completionDate,
            operationalImpact: emptyToNull(ctx.header.operationalImpact),
            affectedCount: ctx.header.affectedCount,
            affectedUnit: emptyToNull(ctx.header.affectedUnit),

            departmentId: emptyToNull(ctx.asset.departmentId),
            departmentName: emptyToNull(ctx.asset.departmentName),
            incidentTypeCode: emptyToNull(ctx.asset.incidentTypeCode),
            incidentTypeText: emptyToNull(ctx.asset.incidentTypeText),
            errorCode: emptyToNull(ctx.asset.errorCode),
            equipmentId: emptyToNull(ctx.asset.equipmentId),
            equipmentName: emptyToNull(ctx.asset.equipmentName),
            equipmentClass: emptyToNull(ctx.asset.equipmentClass),
            equipmentModel: emptyToNull(ctx.asset.equipmentModel),
            downtimeMinutes: ctx.timeline.downtimeMinutes,

            // Cùng một hàm tách với lúc chấm điểm.
            incidentKeywords: tokenizeText(ctx.asset.incidentTypeText),
            searchKeywords: tokenizeText(`${ctx.asset.incidentTypeText} ${ctx.header.symptomShortText}`),

            // Vector sinh sau ở `embedLibrary` để việc nạp kho không phụ thuộc AI.
            searchText: buildSearchText(ctx),

            provenance: opts.provenance,
            sourceReportID: emptyToNull(opts.sourceReportID),

            rootCauseCategory: ctx.rootCause?.category ?? null,
            riskId: emptyToNull(ctx.risk?.riskId),

            sourcePayload: JSON.stringify(raw),
            // Làm phẳng ngay lúc nạp, không parse lại mỗi lần chấm.
            attributesJson: JSON.stringify(flattenPayload(raw)),
        }),
    );

    const team = [
        ...(ctx.team.leader ? [ctx.team.leader] : []),
        ...ctx.team.members,
    ];
    if (team.length) {
        await db.run(
            INSERT.into(HISTORICAL_TEAM).entries(
                team.map((m) => ({
                    ID: cds.utils.uuid(),
                    historicalCase_ID: ID,
                    partnerId: m.partnerId,
                    partnerName: m.partnerName,
                    functionTitle: m.functionTitle,
                    partnerRole: m.partnerRole,
                    email: emptyToNull(m.email),
                    phone: emptyToNull(m.phone),
                })),
            ),
        );
    }

    const allActions = [
        ...ctx.actions.containment,
        ...ctx.actions.corrective,
        ...ctx.actions.preventive,
    ];
    if (allActions.length) {
        await db.run(
            INSERT.into(HISTORICAL_ACTIONS).entries(
                allActions.map((a) => {
                    // Mã hoá ở ĐÚNG CHỖ NÀY, không ở phía gọi. Mọi đường vào kho
                    // — nạp dataset, đóng case trong app, seed lại — đều đi qua
                    // đây, nên đều nhận cùng một bộ luật. Đặt ở phía gọi là mở
                    // đường cho hai đường vào mã hoá khác nhau.
                    const coded = classifyTaskCode(a.actionText);
                    return {
                        ID: cds.utils.uuid(),
                        historicalCase_ID: ID,
                        lineNo: a.lineNo,
                        actionType: classifyAction(a.actionType) ?? a.actionType,
                        actionText: a.actionText,
                        status: a.status,
                        taskCode: coded?.taskCode ?? null,
                        taskCodeGroup: coded?.taskCodeGroup ?? null,
                        // Null khi nguồn không có. Dataset nhập vào không bao giờ
                        // có; case đóng trong app thì luôn có, vì người dùng đã
                        // điền chúng trên màn hình D3/D5/D7.
                        taskProcessor: emptyToNull(a.taskProcessor ?? ''),
                        timeEffort: numberOrNull(a.timeEffort),
                        plannedEndDate: emptyToNull(a.plannedEndDate ?? '') ,
                    };
                }),
            ),
        );
    }

    return { ID, replaced };
}

/** Removes the library row of one incident, children first (no cascade at db level). */
export async function removeHistoricalCase(db: any, incidentId: string): Promise<boolean> {
    const existing = await db.run(
        SELECT.one.from(HISTORICAL_CASES).columns('ID').where({ incidentId }),
    );
    if (!existing) return false;
    await db.run(DELETE.from(HISTORICAL_TEAM).where({ historicalCase_ID: existing.ID }));
    await db.run(DELETE.from(HISTORICAL_ACTIONS).where({ historicalCase_ID: existing.ID }));
    await db.run(DELETE.from(HISTORICAL_CASES).where({ ID: existing.ID }));
    return true;
}

/**
 * Nạp một mảng payload vào kho.
 *
 * Chỉ nhận hồ sơ đã đóng: một sự cố đang mở không được chứa đáp án của chính
 * nó, và không được làm tiền lệ. Một hồ sơ hỏng không làm dừng cả mẻ. Hàm này
 * KHÔNG tạo báo cáo 8D hay phê duyệt nào.
 */
export async function seedLibrary(payloads: readonly unknown[]): Promise<SeedReport> {
    const db = await cds.connect.to('db');
    const report: SeedReport = { inserted: 0, replaced: 0, skipped: [], total: payloads.length };

    for (let i = 0; i < payloads.length; i++) {
        const raw = payloads[i];
        let incidentId: string | null = null;

        try {
            if (!extractDeepCase(raw)) {
                report.skipped.push({ index: i, incidentId: null, reason: 'Không phải hồ sơ sự cố hợp lệ.' });
                continue;
            }

            const ctx = mapCase(raw);
            incidentId = ctx.incidentId || null;

            if (!CLOSED_STATUSES.includes(ctx.header.recordStatus)) {
                report.skipped.push({ index: i, incidentId, reason: 'Chỉ hồ sơ đã đóng mới được nạp vào kho.' });
                continue;
            }

            if (!incidentId) {
                incidentId = await allocateNumber(db, 'INCIDENT', async (code: string) => Boolean(
                    await db.run(SELECT.one.from(HISTORICAL_CASES).columns('ID').where({ incidentId: code })),
                ));
                ctx.incidentId = incidentId;
            }

            const { replaced } = await writeHistoricalCase(db, ctx, raw, { provenance: 'imported' });
            if (replaced) report.replaced++;
            else report.inserted++;
        } catch (e: any) {
            report.skipped.push({ index: i, incidentId, reason: e.message });
        }
    }

    clearRetrievalConfigCache();
    LOG.info(
        `Nạp kho: ${report.inserted} mới, ${report.replaced} ghi đè, ${report.skipped.length} bỏ qua`,
    );
    for (const s of report.skipped) LOG.warn(`  bỏ qua #${s.index} ${s.incidentId ?? ''}: ${s.reason}`);

    return report;
}

/** Synthetic closed incidents shipped with the repository, one payload per file. */
const LIBRARY_DIR = path.resolve(__dirname, '../../../../../data/healthcare/library');

function readLibraryFiles(dir: string): unknown[] {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .flatMap((f) => {
            try {
                return [JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))];
            } catch (e: any) {
                LOG.warn(`Bỏ qua ${f}: ${e.message}`);
                return [];
            }
        });
}

/**
 * Bù vào kho những hồ sơ có trong `data/healthcare/library` mà kho CHƯA có.
 *
 * Gọi lúc khởi động và từ action `seedCaseLibrary`. Hồ sơ đã có thì không đụng
 * tới: phần ai đó đã chỉnh phải sống sót qua mọi lần khởi động.
 */
export async function seedLibraryFromBundle(dir: string = LIBRARY_DIR): Promise<SeedReport | null> {
    const db = await cds.connect.to('db');
    const files = readLibraryFiles(dir);
    if (!files.length) {
        LOG.info('Không có thư viện hồ sơ - bỏ qua. Nạp bằng action seedCaseLibrary.');
        return null;
    }

    const existing = await db.run(SELECT.from(HISTORICAL_CASES).columns('incidentId'));
    const have = new Set(existing.map((r: any) => String(r.incidentId)));
    const payloads = files.filter((raw) => !have.has(String(extractDeepCase(raw)?.incidentId ?? '')));

    if (!payloads.length) {
        LOG.info(`Kho đã có đủ ${files.length} hồ sơ của thư viện - không cần bù.`);
        return null;
    }
    return seedLibrary(payloads);
}

/**
 * Sinh vector cho những case còn thiếu, chạy NGẦM sau khi app đã lên.
 *
 * Không `await` ở hook khởi động: nhúng 13 case mất ~7 giây và cần AI Core sống.
 * Chặn boot vì nó nghĩa là một sự cố bên AI làm app không khởi động được, trong
 * khi phần chấm điểm theo luật vốn không cần vector.
 */
export function embedLibraryInBackground(): void {
    // Vectors of the shared library are the owner's cost, so they use the server's key.
    runWithAiAccess(async () => serverAiAccess(), () => cds.spawn({}, async () => {
        try {
            const r = await embedLibrary(false);
            if (r.embedded || r.failed) {
                LOG.info(`Nhúng lúc khởi động: ${r.embedded} xong, ${r.failed} lỗi, ${r.skipped} bỏ qua.`);
            }
        } catch (e: any) {
            LOG.warn(
                `Không nhúng được kho lúc khởi động (${e.message}) - `
                + 'tiêu chí ngữ nghĩa sẽ im lặng cho tới khi chạy lại action embedCaseLibrary.',
            );
        }
    }));
}

export interface EmbedReport {
    model: string;
    embedded: number;
    skipped: number;
    failed: number;
    total: number;
    error?: string;
}

/** Nhúng theo mẻ; mẻ nhỏ để một lỗi không mất cả lượt chạy. */
const EMBED_BATCH = 8;

/**
 * Sinh vector cho các case trong kho.
 *
 * ── Vì sao tách khỏi `seedLibrary` ──
 * Nạp kho là thao tác DB thuần, luôn chạy được. Nhúng thì phụ thuộc AI Core:
 * chưa cấu hình credential, hết quota, model chưa deploy — bất cứ cái nào cũng
 * làm nó hỏng. Gộp chung thì một sự cố bên AI khiến kho không nạp được, trong
 * khi phần chấm điểm theo luật vốn không cần vector.
 *
 * @param force `false` (mặc định) chỉ nhúng case chưa có vector hoặc nhúng bằng
 *              model khác. `true` nhúng lại tất cả — dùng khi đổi công thức ghép
 *              `searchText`, vì lúc đó vector cũ không còn khớp với văn bản mới.
 */
export async function embedLibrary(force = false): Promise<EmbedReport> {
    const db = await cds.connect.to('db');
    const model = currentEmbeddingModel();

    const rows: Record<string, any>[] = await db.run(
        SELECT.from(HISTORICAL_CASES)
            .columns('ID', 'incidentId', 'searchText', 'embedding', 'embeddingModel')
            .orderBy('incidentId'),
    );

    const report: EmbedReport = { model, embedded: 0, skipped: 0, failed: 0, total: rows.length };

    // Chưa cắm nhà cung cấp embedding thì đừng đi qua từng case chỉ để nhận về
    // mảng rỗng. Nói thẳng lý do, để dòng log không bị hiểu thành "kho lỗi".
    if (!hasEmbeddingBackend()) {
        report.error = 'Chưa cấu hình nhà cung cấp embedding (JINA_API_KEY / EMBEDDING_API_KEY).';
        report.failed = rows.filter((r) => r.searchText).length;
        LOG.warn(
            `Bỏ qua nhúng vector: ${report.error} `
            + 'Tiêu chí ngữ nghĩa sẽ không có dữ liệu để so.',
        );
        return report;
    }

    const todo = rows.filter((r) => {
        if (!r.searchText) { report.skipped++; return false; }
        // Vector nhúng bằng model khác PHẢI làm lại, không được dùng lẫn.
        if (!force && r.embedding && r.embeddingModel === model) { report.skipped++; return false; }
        return true;
    });

    if (!todo.length) {
        LOG.info(`Nhúng: không có case nào cần làm (${report.skipped} đã có vector của "${model}")`);
        return report;
    }

    LOG.info(`Nhúng ${todo.length}/${rows.length} case bằng "${model}"…`);

    for (let i = 0; i < todo.length; i += EMBED_BATCH) {
        const batch = todo.slice(i, i + EMBED_BATCH);
        try {
            const vectors = await batchEmbed(batch.map((r) => String(r.searchText)));
            for (let k = 0; k < batch.length; k++) {
                const v = vectors[k];
                // Vector 0/NaN là nhúng thất bại trá hình — ghi vào kho là nhiễm
                // độc vĩnh viễn (xem `vectorQuality.ts`).
                if (isDegenerateVector(v)) { report.failed++; continue; }
                await db.run(
                    UPDATE(HISTORICAL_CASES).set({
                        embedding: JSON.stringify(v),
                        embeddingModel: model,
                        embeddedAt: new Date().toISOString(),
                    }).where({ ID: batch[k].ID }),
                );
                report.embedded++;
            }
        } catch (e: any) {
            report.failed += batch.length;
            report.error = e.message;
            LOG.error(`Nhúng mẻ ${i / EMBED_BATCH + 1} thất bại: ${e.message}`);
        }
    }

    LOG.info(`Nhúng xong: ${report.embedded} thành công, ${report.failed} lỗi, ${report.skipped} bỏ qua`);
    return report;
}

/** Xoá sạch kho. Dùng khi muốn nạp lại từ đầu. */
export async function clearLibrary(): Promise<number> {
    const db = await cds.connect.to('db');
    const rows = await db.run(SELECT.from(HISTORICAL_CASES).columns('ID'));
    if (!rows.length) return 0;

    await db.run(DELETE.from(HISTORICAL_TEAM));
    await db.run(DELETE.from(HISTORICAL_ACTIONS));
    await db.run(DELETE.from(HISTORICAL_CASES));

    LOG.info(`Đã xoá ${rows.length} case khỏi kho`);
    return rows.length;
}
