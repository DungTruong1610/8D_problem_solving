/**
 * How every standalone provider calls its API: an overloaded service is waited for,
 * anything else fails at once with a reason the user can act on.
 *
 * SAP AI Core is not called through here; its CDK has its own retry.
 */

import type { AxiosInstance, AxiosRequestConfig } from 'axios';
import cds from '@sap/cds';

const LOG = cds.log('ai-http');

/**
 * overloaded  busy or rate limited, worth waiting for
 * network     no answer (connection, DNS, timeout)
 * quota       out of credit: waiting does not help
 * auth        the key is refused
 * rejected    the request itself is not accepted (schema, parameter, model name)
 */
export type LlmFailure = 'overloaded' | 'network' | 'quota' | 'auth' | 'rejected';

export class LlmHttpError extends Error {
    constructor(
        message: string,
        readonly kind: LlmFailure,
        readonly status?: number,
        readonly detail: string = '',
    ) {
        super(message);
        this.name = 'LlmHttpError';
    }
}

/**
 * True when a different request could succeed (a schema the model does not take).
 * A busy, unpaid or unreachable service is not that: sending again only costs more.
 * SAP AI Core errors are not `LlmHttpError`; there the HTTP status decides.
 */
export function mayBeTheRequest(error: any): boolean {
    if (error instanceof LlmHttpError) return error.kind === 'rejected';
    const status = Number(error?.response?.status ?? error?.cause?.response?.status ?? error?.status);
    return !status || status === 400 || status === 422;
}

const MAX_ATTEMPTS = 4;
/** A timeout already took minutes; one more try is enough. */
const MAX_TIMEOUT_ATTEMPTS = 2;
const BASE_WAIT_MS = 2_000;
const MAX_WAIT_MS = 60_000;
/** Small accounts get a few thousand tokens a minute, so the steps of one report queue for them. */
const MAX_QUEUE_MS = 10 * 60_000;

const NETWORK_CODES = new Set([
    'ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EPIPE', 'ERR_NETWORK',
]);
const TIMEOUT_CODES = new Set(['ECONNABORTED', 'ETIMEDOUT']);

/** Out of money, or a daily allowance: different from "too many requests this minute". */
const NO_CREDIT = /insufficient[_ ](quota|balance|credits?)|credit balance is too low|exceeded your current quota, please check your plan|spend(ing)? limit|billing/i;
const PER_DAY = /per ?day|\b[RT]PD\b/i;
/** A per-minute refusal may still name the billing page. */
const PER_MINUTE = /per ?min(ute)?|\b[RT]PM\b/i;

/** Provider text goes to the user and the log, so anything that looks like a key is masked. */
export function safeDetail(error: any): string {
    const data = error?.response?.data;
    const raw = data?.error?.message ?? data?.message ?? data?.detail ?? data?.error ?? error?.message ?? String(error);
    const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
    return text.replace(/[A-Za-z0-9_-]{24,}/g, '***').slice(0, 300);
}

function classify(error: any): { kind: LlmFailure; status?: number; timeout: boolean } {
    const status: number | undefined = error?.response?.status;
    if (status === undefined) {
        const code = String(error?.code ?? '');
        return { kind: NETWORK_CODES.has(code) ? 'network' : 'rejected', timeout: TIMEOUT_CODES.has(code) };
    }
    const body = JSON.stringify(error.response.data ?? '');
    if (status === 402 || ((status === 429 || status === 400 || status === 403)
        && (PER_DAY.test(body) || (NO_CREDIT.test(body) && !PER_MINUTE.test(body))))) {
        return { kind: 'quota', status, timeout: false };
    }
    if (status === 401 || status === 403) return { kind: 'auth', status, timeout: false };
    if (status === 408 || status === 409 || status === 425 || status === 429 || status >= 500) {
        return { kind: 'overloaded', status, timeout: false };
    }
    return { kind: 'rejected', status, timeout: false };
}

const UNIT_MS: Record<string, number> = { h: 3_600_000, m: 60_000, s: 1_000, ms: 1 };

/** What the provider asked for: `Retry-After`, Gemini `retryDelay`, or "try again in 1m2.5s" in the text. */
function statedDelayMs(error: any, now = Date.now()): number | undefined {
    const headers = error?.response?.headers ?? {};
    const ms = Number(headers['retry-after-ms']);
    if (ms > 0) return ms;
    const after = headers['retry-after'];
    if (after) {
        const seconds = Number(after);
        const wait = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(String(after)) - now;
        if (wait > 0) return wait;
    }
    const body = JSON.stringify(error?.response?.data ?? '');
    const gemini = body.match(/"retryDelay":"([\d.]+)s"/);
    if (gemini) return Number(gemini[1]) * 1000;
    const spoken = body.match(/try again in ((?:\d+(?:\.\d+)?(?:ms|h|m|s))+)/i);
    if (spoken) return Math.ceil([...spoken[1].matchAll(/([\d.]+)(ms|h|m|s)/g)].reduce((sum, [, n, unit]) => sum + Number(n) * UNIT_MS[unit], 0));
    return undefined;
}

function describe(label: string, kind: LlmFailure, detail: string, attempts: number, timeout: boolean): string {
    switch (kind) {
        case 'auth': return `${label} từ chối khóa API: khóa sai, đã bị thu hồi hoặc không có quyền dùng mô hình này. (${detail})`;
        case 'quota': return `Tài khoản ${label} đã hết số dư hoặc hạn mức. (${detail})`;
        case 'overloaded': return `${label} đang quá tải, đã thử ${attempts} lần. Hãy thử lại sau ít phút. (${detail})`;
        case 'network': return `${timeout ? `${label} không phản hồi kịp thời gian chờ` : `Không kết nối được ${label}`}, đã thử ${attempts} lần. (${detail})`;
        default: return `${label} không nhận yêu cầu. (${detail})`;
    }
}

const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

/** POST to a model API. Throws `LlmHttpError`; the caller never has to look at an axios error. */
export async function postLlm(
    http: AxiosInstance,
    url: string,
    payload: unknown,
    label: string,
    config: AxiosRequestConfig = {},
    wait: (ms: number) => Promise<void> = sleep,
): Promise<any> {
    let queued = 0;
    for (let attempt = 1; ; attempt++) {
        try {
            return (await http.post(url, payload, config)).data;
        } catch (error) {
            const { kind, status, timeout } = classify(error);
            const detail = safeDetail(error);
            const stated = statedDelayMs(error);
            const delay = stated ?? BASE_WAIT_MS * 2 ** (attempt - 1) + Math.random() * 1000;
            // Told when to come back: that is a queue, not a failure, so only the total time counts.
            const mayContinue = status === 429 && stated !== undefined
                ? queued + delay <= MAX_QUEUE_MS
                : attempt < (timeout ? MAX_TIMEOUT_ATTEMPTS : MAX_ATTEMPTS);
            const worthWaiting = (kind === 'overloaded' || kind === 'network') && mayContinue && delay <= MAX_WAIT_MS;
            if (!worthWaiting) {
                LOG.warn(`${label}: ${kind}${status ? ` (HTTP ${status})` : ''} sau ${attempt} lần: ${detail}`);
                throw new LlmHttpError(describe(label, kind, detail, attempt, timeout), kind, status, detail);
            }
            LOG.info(`${label}: ${kind}${status ? ` (HTTP ${status})` : ''}, chờ ${Math.round(delay / 1000)} giây rồi thử lại (lần ${attempt}).`);
            queued += delay;
            await wait(delay);
        }
    }
}

/** The limit a model names when it refuses our output length, e.g. "supports at most 16384 completion tokens". */
function statedTokenLimit(detail: string, asked: number): number | undefined {
    if (!/max_?(completion_|output_)?tokens|maxOutputTokens|(output|completion) tokens/i.test(detail)) return undefined;
    const lower = (detail.match(/\d[\d,]*/g) ?? []).map((n) => Number(n.replace(/,/g, ''))).filter((n) => n >= 256 && n < asked);
    return lower.length ? Math.max(...lower) - (/exclusive/i.test(detail) ? 1 : 0) : undefined;
}

/** Models differ in how much they may write. Ours is asked for first; a refusal names the real limit, which `memory` keeps. */
export async function withTokenLimit<T>(
    asked: number | undefined,
    memory: { limit?: number },
    send: (maxTokens: number | undefined) => Promise<T>,
): Promise<T> {
    for (;;) {
        const max = asked && Math.min(asked, memory.limit ?? asked);
        try {
            return await send(max);
        } catch (error) {
            const limit = max && error instanceof LlmHttpError && error.kind === 'rejected' ? statedTokenLimit(error.detail, max) : undefined;
            if (!limit) throw error;
            memory.limit = limit;
        }
    }
}
