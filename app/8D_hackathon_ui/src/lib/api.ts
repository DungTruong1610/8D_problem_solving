import axios, { AxiosError, type AxiosRequestConfig } from 'axios';
import { readSession } from './session';

/** Relative paths only: the app may be served under a sub-path (BTP approuter). */
export const EIGHTD = 'api/cnma/EIGHTD_SRV';
export const AI = 'api/cnma/AI_SRV';
export const AUTH = 'api/cnma/AUTH_SRV';
export const UNAUTHORIZED_EVENT = 'hc:unauthorized';

export const http = axios.create({
    baseURL: (import.meta.env.VITE_BACKEND_URL || '').replace(/\/+$/, ''),
    headers: { 'Content-Type': 'application/json' },
});

const credentials = () => {
    const session = readSession();
    return session ? `${session.scheme} ${session.token}` : undefined;
};

// Synchronous, so a request carries the session of the moment it was made: signing out
// clears the session right after asking the server to end it.
http.interceptors.request.use((config) => {
    config.headers.Authorization ??= credentials();
    return config;
}, undefined, { synchronous: true });

interface RetriableConfig extends AxiosRequestConfig {
    _csrfRetried?: boolean;
}

http.interceptors.response.use(undefined, async (error: AxiosError) => {
    const config = error.config as (typeof error.config & RetriableConfig) | undefined;
    const status = error.response?.status;

    // A late answer to an earlier session must not end the one that replaced it.
    if (status === 401 && readSession() && config?.headers.Authorization === credentials()) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));

    // Behind the BTP approuter every write needs a CSRF token; it answers 403 + "Required".
    const wantsToken = String(error.response?.headers?.['x-csrf-token'] ?? '').toLowerCase() === 'required';
    if (status === 403 && wantsToken && config && !config._csrfRetried) {
        config._csrfRetried = true;
        const meta = await http.get(`${EIGHTD}/$metadata`, { headers: { 'X-CSRF-Token': 'Fetch' } });
        config.headers['X-CSRF-Token'] = meta.headers['x-csrf-token'];
        return http(config);
    }
    return Promise.reject(error);
});

/** One Vietnamese sentence for the user; the server's own message is always shown when there is one. */
export function errorMessage(error: unknown): string {
    if (!axios.isAxiosError(error)) return error instanceof Error ? error.message : 'Đã xảy ra lỗi không xác định.';
    if (!error.response) return 'Không kết nối được máy chủ. Kiểm tra backend rồi thử lại.';
    const body = error.response.data as { error?: { message?: string; details?: { message?: string }[] } } | undefined;
    const server = [body?.error?.message, ...(body?.error?.details ?? []).map((d) => d.message)].filter(Boolean).join(' ');
    const status = error.response.status;
    if (status === 403) return `Máy chủ từ chối: bạn không có quyền thực hiện thao tác này (403). ${server}`.trim();
    if (status === 401) return 'Phiên đăng nhập đã hết hiệu lực. Hãy đăng nhập lại.';
    return server || `Máy chủ trả lỗi ${status}.`;
}

/** CAP returns action/function results as `{ value: "<json string>" }`. */
function unwrap<T>(data: unknown): T {
    const value = data && typeof data === 'object' && 'value' in data ? (data as { value: unknown }).value : data;
    if (typeof value === 'string' && /^\s*[[{]/.test(value)) return JSON.parse(value) as T;
    return value as T;
}

const quote = (value: string) => `'${encodeURIComponent(value.replace(/'/g, "''"))}'`;

export async function callFunction<T>(name: string, params: Record<string, string> = {}, service = EIGHTD): Promise<T> {
    const args = Object.entries(params).map(([k, v]) => `${k}=${quote(v)}`).join(',');
    const res = await http.get(`${service}/${name}(${args})`);
    return unwrap<T>(res.data);
}

export async function callAction<T>(name: string, body: Record<string, unknown> = {}, service = EIGHTD): Promise<T> {
    const res = await http.post(`${service}/${name}`, body);
    return unwrap<T>(res.data);
}

export interface ListResult<T> {
    rows: T[];
    count: number;
}

/** OData collection read. `params` keys are written without the `$`. */
export async function list<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<ListResult<T>> {
    const query = Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([k, v]) => `$${k}=${encodeURIComponent(String(v))}`)
        .join('&');
    const res = await http.get<{ value: T[]; '@odata.count'?: number }>(query ? `${path}?${query}` : path);
    const rows = res.data?.value ?? [];
    return { rows, count: res.data?.['@odata.count'] ?? rows.length };
}

export const odataString = (value: string) => `'${value.replace(/'/g, "''")}'`;
