/**
 * Handlers for the hospital side of EightDService: incidents, the evidence
 * timeline, effectiveness, the dashboard and the VNPT services. Rules are in
 * `domain/healthcare/`, `domain/eightd/` and `integrations/vnpt/`.
 */

import cds from '@sap/cds';
import { currentAiAccess, type AiAccess } from '../core/ai/access';
import { assertReportOpen, recordEffectiveness } from '../domain/eightd/eightDRepository';
import { hasRole } from '../domain/eightd/review';
import { loadDashboard } from '../domain/healthcare/dashboard';
import { extractFields } from '../domain/healthcare/extractFields';
import { prepareIncidentChange, prepareNewIncident } from '../domain/healthcare/incidents';
import { getCaseTimeline, resolveTimelineConflict } from '../domain/healthcare/timeline';
import { MAX_FILE_BYTES, serviceMode, vnptMode } from '../integrations/vnpt/client';
import { askSop } from '../integrations/vnpt/smartBot';
import { readDocument } from '../integrations/vnpt/smartReader';
import { transcribe } from '../integrations/vnpt/smartVoice';
import type { ServiceStatus } from '../integrations/vnpt/types';

const LOG = cds.log('healthcare');
const ROLES = ['Reporter', 'Engineer', 'Quality', 'Manager', 'admin'];
/** Actions that change an investigation. Reporting an incident is not one of them. */
const OPERATOR_ACTIONS = [
    'setCaseCommitments', 'saveTeamRoster', 'saveDisciplineField', 'confirmDisciplineField',
    'setDisciplineWorkState', 'resolveStop', 'proposeMaintenancePlan', 'decideMaintenanceProposal',
];

/** Roles come from the authenticated user, never from the request body. */
export const rolesOf = (req: any): string[] => ROLES.filter((role) => req.user?.is?.(role));
export const actorOf = (req: any): string => String(req.user?.id ?? 'anonymous');

/** Expected errors keep their message; anything else is logged, not shown. */
export function replyError(req: any, e: any) {
    const code = Number(e?.code);
    if ([400, 403, 404, 409, 413, 422, 429, 502, 503, 504].includes(code)) return req.error(code, e.message);
    LOG.error(e);
    return req.error(500, 'Lỗi hệ thống. Xem nhật ký máy chủ.');
}

const reply = (work: (req: any) => unknown) => async (req: any) => {
    try {
        return JSON.stringify(await work(req));
    } catch (e) {
        return replyError(req, e);
    }
};

/** Base64 from the client; the size is checked before and after decoding. */
export function decodeContent(content: unknown): Buffer {
    const text = String(content ?? '').replace(/^data:[^,]*,/, '');
    if (!text) throw Object.assign(new Error('Thiếu nội dung tệp.'), { code: 400 });
    if (text.length > Math.ceil(MAX_FILE_BYTES / 3) * 4) throw Object.assign(new Error('Tệp lớn hơn 10 MB.'), { code: 400 });
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text)) throw Object.assign(new Error('Nội dung tệp không phải base64.'), { code: 400 });
    return Buffer.from(text, 'base64');
}

type Env = Record<string, string | undefined>;

/** The VNPT keys in .env are the owner's: every other account gets the labelled mock. */
export const vnptEnv = (req: any, env: Env = process.env): Env =>
    (req.user?.is?.('owner') || vnptMode(env) === 'off' ? env : { ...env, VNPT_MODE: 'mock' });

export function integrationStatus(env: Env, ai: Pick<AiAccess, 'source' | 'name' | 'label' | 'model'>) {
    const detail = {
        live: 'Gọi dịch vụ VNPT thật.',
        mock: 'MOCK: kết quả giả lập.',
        unavailable: vnptMode(env) === 'off' ? 'Đã tắt bằng VNPT_MODE.' : 'Chưa cấu hình khóa trên máy chủ.',
    };
    const vnpt = (id: 'smartreader' | 'smartvoice', name: string): ServiceStatus => {
        const mode = serviceMode(id, env);
        return { id, name, mode, detail: detail[mode] };
    };
    const botMode = vnptMode(env) === 'off' ? 'unavailable' : 'mock';
    const services: ServiceStatus[] = [
        vnpt('smartreader', 'VNPT SmartReader'),
        vnpt('smartvoice', 'VNPT SmartVoice'),
        {
            id: 'smartbot', name: 'VNPT SmartBot', mode: botMode,
            detail: botMode === 'mock' ? 'MOCK: tìm theo từ khóa trong tài liệu quy trình. Chưa có tài liệu API SmartBot để gọi thật.' : detail.unavailable,
        },
        {
            id: 'llm', name: 'Mô hình ngôn ngữ', mode: ai.name === 'mock' ? 'mock' : 'live',
            detail: ai.name === 'mock'
                ? 'MOCK: bản nháp 8D sinh bằng luật, không gọi mô hình. Gắn khóa API ở trang Tài khoản để dùng AI thật.'
                : `${ai.label}${ai.model ? `, mô hình ${ai.model}` : ''} (${ai.source === 'user' ? 'khóa của bạn' : 'khóa của máy chủ'}).`,
        },
    ];
    return { services };
}

export function registerHealthcareHandlers(srv: any): void {
    // `IncidentSources(x)/incident` reaches the target without its key, so no rule below could check the write.
    srv.before(['CREATE', 'UPDATE', 'DELETE'], '*', (req: any) => {
        const ref = (req.query?.UPDATE?.entity ?? req.query?.INSERT?.into
            ?? req.query?.UPSERT?.into ?? req.query?.DELETE?.from)?.ref;
        if (ref?.length > 1) return req.error(405, 'Không ghi được qua đường dẫn liên kết. Ghi trực tiếp vào đối tượng.');
    });

    srv.before(OPERATOR_ACTIONS, async (req: any) => {
        const roles = rolesOf(req);
        if (!['Engineer', 'Quality', 'Manager'].some((role) => hasRole(roles, role))) {
            return req.error(403, 'Vai trò của bạn không được thay đổi hồ sơ 8D.');
        }
        if (req.event === 'setCaseCommitments' || req.event === 'decideMaintenanceProposal') {
            try {
                await assertReportOpen(req.data?.reportID);
            } catch (e) {
                return replyError(req, e);
            }
        }
    });

    srv.before('CREATE', 'Incidents', async (req: any) => {
        try {
            await prepareNewIncident(cds.tx(req), req.data);
        } catch (e) {
            return replyError(req, e);
        }
    });
    srv.before('UPDATE', 'Incidents', async (req: any) => {
        try {
            await prepareIncidentChange(cds.tx(req), req.data);
        } catch (e) {
            return replyError(req, e);
        }
    });

    srv.on('getCurrentUser', (req: any) => JSON.stringify({ id: actorOf(req), roles: rolesOf(req) }));

    srv.on('getCaseTimeline', reply((req) => getCaseTimeline(String(req.data?.reportID ?? ''))));
    srv.on('resolveTimelineConflict', reply((req) => resolveTimelineConflict(
        String(req.data?.reportID ?? ''),
        {
            field: String(req.data?.field ?? ''),
            observationId: String(req.data?.observationId ?? ''),
            relabelJson: req.data?.relabelJson,
            note: String(req.data?.note ?? ''),
        },
        actorOf(req),
    )));

    srv.on('recordEffectiveness', reply((req) => recordEffectiveness(
        String(req.data?.disciplineID ?? ''),
        String(req.data?.result ?? ''),
        String(req.data?.criteria ?? ''),
        req.data?.note ?? null,
        actorOf(req),
    )));

    srv.on('getDashboard', reply((req) => loadDashboard(req.data?.fromDate || null, req.data?.toDate || null)));

    // ── VNPT ─────────────────────────────────────────────────────────────────
    srv.on('getIntegrationStatus', reply(async (req) => integrationStatus(vnptEnv(req), await currentAiAccess())));

    srv.on('extractDocument', reply(async (req) => {
        const { fileName, mediaType, content } = req.data ?? {};
        const document = await readDocument(String(fileName ?? ''), String(mediaType ?? ''), decodeContent(content), { env: vnptEnv(req) });
        const equipment = await SELECT.from('cnma.proresolve.MedicalEquipment').columns('equipmentId') as any[];
        return { ...document, fields: extractFields(document.text, equipment.map((e) => e.equipmentId)) };
    }));

    srv.on('transcribeAudio', reply((req) =>
        transcribe(String(req.data?.mediaType ?? ''), decodeContent(req.data?.content), { env: vnptEnv(req) })));

    srv.on('askSop', reply((req) => {
        const question = String(req.data?.question ?? '').trim();
        if (!question || question.length > 500) {
            throw Object.assign(new Error('Câu hỏi phải có từ 1 đến 500 ký tự.'), { code: 400 });
        }
        return askSop(question, { env: vnptEnv(req) });
    }));
}
