/**
 * The one place that talks to VNPT. Keys come from the server environment only.
 * A failed live call throws; it never turns into a mock answer.
 */

import { VnptError } from './errors';
import type { ServiceMode, VnptMode, VnptService } from './types';

export const DEFAULT_BASE_URL = 'https://api.idg.vnpt.vn';
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const DEFAULT_TIMEOUT_MS = 30_000;
const RETRIES = 1;

type Env = Record<string, string | undefined>;

/** Unset means mock; anything unrecognised means off. */
export function vnptMode(env: Env = process.env): VnptMode {
    const value = String(env.VNPT_MODE ?? '').trim().toLowerCase() || 'mock';
    return value === 'mock' || value === 'live' ? value : 'off';
}

function credentials(service: VnptService, env: Env) {
    const prefix = `VNPT_${service.toUpperCase()}_`;
    const tokenId = env[`${prefix}TOKEN_ID`]?.trim();
    const tokenKey = env[`${prefix}TOKEN_KEY`]?.trim();
    const accessToken = env[`${prefix}ACCESS_TOKEN`]?.trim().replace(/^Bearer\s+/i, '');
    return tokenId && tokenKey && accessToken ? { tokenId, tokenKey, accessToken } : null;
}

export function serviceMode(service: VnptService, env: Env = process.env): ServiceMode {
    const mode = vnptMode(env);
    if (mode === 'mock') return 'mock';
    return mode === 'live' && credentials(service, env) ? 'live' : 'unavailable';
}

/** Checked before anything is sent. */
export function assertFileSize(bytes: Uint8Array): void {
    if (!bytes.length) throw new VnptError('Tệp rỗng.', 400);
    if (bytes.length > MAX_FILE_BYTES) throw new VnptError('Tệp lớn hơn 10 MB.', 400);
}

export async function vnptRequest(
    service: VnptService,
    path: string,
    init: { body: FormData | Uint8Array | string; contentType?: string },
    options: { env?: Env; timeoutMs?: number } = {},
): Promise<any> {
    const env = options.env ?? process.env;
    const keys = credentials(service, env);
    const name = service === 'smartreader' ? 'VNPT SmartReader' : 'VNPT SmartVoice';
    if (!keys) throw new VnptError(`Chưa cấu hình khóa ${name} trên máy chủ.`, 503);

    const url = `${(env.VNPT_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '')}${path}`;
    const headers: Record<string, string> = {
        'Token-id': keys.tokenId,
        'Token-key': keys.tokenKey,
        Authorization: `Bearer ${keys.accessToken}`,
    };
    if (init.contentType) headers['Content-Type'] = init.contentType;

    for (let attempt = 0; ; attempt++) {
        let response: Response;
        try {
            response = await fetch(url, {
                method: 'POST',
                headers,
                body: init.body as NonNullable<Parameters<typeof fetch>[1]>['body'],
                signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
            });
        } catch (e: any) {
            if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
                throw new VnptError(`${name} không phản hồi kịp thời gian chờ.`, 504);
            }
            throw new VnptError(`Không kết nối được ${name}.`, 502);
        }
        if (!response.ok) {
            const transient = response.status === 408 || response.status >= 500;
            if (transient && attempt < RETRIES) continue;
            throw new VnptError(`${name} trả lỗi HTTP ${response.status}.`, 502);
        }
        const body = await response.json().catch(() => null) as any;
        if (!body?.object) throw new VnptError(`${name} trả về dữ liệu không đọc được.`, 502);
        return body;
    }
}
