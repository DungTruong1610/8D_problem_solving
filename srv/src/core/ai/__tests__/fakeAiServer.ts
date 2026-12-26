import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Reply = { hang: true } | { hang?: false; status: number; body: unknown; headers?: Record<string, string> };

export interface FakeAiServer {
    url: string;
    requests: Array<{ url: string; headers: IncomingHttpHeaders; body: any }>;
    close: () => Promise<void>;
}

/** A real HTTP server on this machine that answers with the given replies in order. */
export async function fakeAiServer(replies: Reply[]): Promise<FakeAiServer> {
    const requests: FakeAiServer['requests'] = [];
    const server = createServer((req, res) => {
        let raw = '';
        req.on('data', (chunk) => { raw += chunk; });
        req.on('end', () => {
            const reply = replies[requests.length] ?? { status: 500, body: { error: { message: 'no more replies' } } };
            requests.push({ url: req.url ?? '', headers: req.headers, body: raw ? JSON.parse(raw) : undefined });
            if (reply.hang) return;
            res.writeHead(reply.status, { 'Content-Type': 'application/json', ...reply.headers });
            res.end(JSON.stringify(reply.body));
        });
    });
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    return {
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        requests,
        close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
    };
}
