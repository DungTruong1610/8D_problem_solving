/**
 * A user may type the address of their own AI service, and the server then calls it.
 * Without a guard that address could be the server's own network (database, cloud
 * metadata, internal pages). The check runs on the resolved IP at connection time,
 * so a public name that points inwards is refused too.
 *
 * ALLOW_PRIVATE_AI_URLS=true opens it for a hospital that runs its model on site.
 */

import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import type { AxiosRequestConfig } from 'axios';
import { LlmHttpError } from './http';

const blocked = new net.BlockList();
for (const [address, prefix] of [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
    ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of [
    ['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
] as const) blocked.addSubnet(address, prefix, 'ipv6');

const privateAllowed = () => String(process.env.ALLOW_PRIVATE_AI_URLS ?? '').toLowerCase() === 'true';

export function isPrivateAddress(address: string): boolean {
    const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mapped) return blocked.check(mapped[1], 'ipv4');
    // Hex form of a mapped IPv4 address (::ffff:7f00:1): never a real public host.
    if (/^::ffff:/i.test(address)) return true;
    return blocked.check(address, net.isIPv6(address) ? 'ipv6' : 'ipv4');
}

const refuse = (reason: string) => new LlmHttpError(`Địa chỉ dịch vụ AI không dùng được: ${reason}`, 'rejected', 400);

/** Returns the address without a trailing slash, or throws with the reason. */
export function assertAllowedBaseUrl(value: unknown): string {
    const text = String(value ?? '').trim();
    if (!text || text.length > 300) throw refuse('cần nhập địa chỉ, tối đa 300 ký tự.');
    let url: URL;
    try {
        url = new URL(text);
    } catch {
        throw refuse('không đúng dạng https://…');
    }
    if (url.username || url.password || url.search || url.hash) throw refuse('không được chứa tài khoản, tham số hay dấu #.');
    if (!privateAllowed()) {
        if (url.protocol !== 'https:') throw refuse('phải bắt đầu bằng https://');
        const host = url.hostname.replace(/^\[|\]$/g, '');
        if (/^localhost$|\.(localhost|local|internal)$/i.test(host) || (net.isIP(host) && isPrivateAddress(host))) {
            throw refuse('là địa chỉ nội bộ.');
        }
    } else if (!/^https?:$/.test(url.protocol)) {
        throw refuse('phải bắt đầu bằng http:// hoặc https://');
    }
    return url.toString().replace(/\/+$/, '');
}

const guardedLookup: net.LookupFunction = (hostname, options, callback) => {
    dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
        const list = addresses as unknown as dns.LookupAddress[];
        if (error) return callback(error, '', 4);
        if (!privateAllowed() && list.some((a) => isPrivateAddress(a.address))) {
            return callback(Object.assign(new Error('Tên miền trỏ về địa chỉ nội bộ.'), { code: 'EBLOCKED' }), '', 4);
        }
        if (options.all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
        return callback(null, list[0].address, list[0].family);
    });
};

/** Request options for calls made with a user's key: no redirect, no proxy, guarded DNS. */
export function guardedHttpOptions(): AxiosRequestConfig {
    return {
        httpAgent: new http.Agent({ lookup: guardedLookup }),
        httpsAgent: new https.Agent({ lookup: guardedLookup }),
        maxRedirects: 0,
        proxy: false,
        maxContentLength: 20 * 1024 * 1024,
    };
}
