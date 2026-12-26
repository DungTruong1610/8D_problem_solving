import type { LookupAddress } from 'node:dns';
import dns from 'node:dns';
import { assertAllowedBaseUrl, guardedHttpOptions, isPrivateAddress } from '../outboundGuard';
import { createProvider, listModels, PROVIDERS, testCredentials } from '../providerRegistry';
import { fakeAiServer, type FakeAiServer, type Reply } from './fakeAiServer';
import axios from 'axios';

const saved = { ...process.env };
let server: FakeAiServer | undefined;
beforeEach(() => { delete process.env.ALLOW_PRIVATE_AI_URLS; });
afterEach(async () => { process.env = { ...saved }; await server?.close(); server = undefined; jest.restoreAllMocks(); });

const custom = (baseUrl: string, model = 'm') => ({ provider: 'custom', apiKey: 'user-key', baseUrl, model });
/** The fake server is on this machine, which only the on-site switch allows. */
async function local(replies: Reply[]) {
    process.env.ALLOW_PRIVATE_AI_URLS = 'true';
    server = await fakeAiServer(replies);
    return server;
}

describe('provider list', () => {
    it('has the providers the user asked for, each with https and its own id', () => {
        const ids = PROVIDERS.map((p) => p.id);
        expect(ids).toEqual(expect.arrayContaining(['deepseek', 'openai', 'gemini', 'anthropic', 'custom']));
        expect(new Set(ids).size).toBe(ids.length);
        for (const p of PROVIDERS.filter((x) => x.id !== 'custom')) expect(p.baseUrl).toMatch(/^https:\/\/\S+[^/]$/);
    });

    it('can build every provider without calling it', () => {
        for (const p of PROVIDERS) {
            expect(() => createProvider({ provider: p.id, apiKey: 'k', model: 'm', baseUrl: 'https://ai.example.com/v1' })).not.toThrow();
        }
        expect(() => createProvider({ provider: 'nope', apiKey: 'k' })).toThrow('không có trong danh sách');
    });
});

describe('address of a custom service', () => {
    it.each([
        'http://ai.example.com/v1', 'https://localhost/v1', 'https://127.0.0.1/v1', 'https://10.0.0.5/v1', 'https://192.168.1.10',
        'https://169.254.169.254/latest', 'https://[::1]/v1', 'https://[::ffff:127.0.0.1]/v1', 'https://2130706433/v1', 'https://db.internal/v1',
        'https://user:pass@ai.example.com/v1', 'https://ai.example.com/v1?x=1', 'ftp://ai.example.com', 'not a url', '',
    ])('refuses %s', (url) => {
        expect(() => assertAllowedBaseUrl(url)).toThrow('Địa chỉ dịch vụ AI không dùng được');
    });

    it('accepts a public https address and drops the last slash', () => {
        expect(assertAllowedBaseUrl(' https://ai.example.com/v1/ ')).toBe('https://ai.example.com/v1');
    });

    it('lets a hospital that runs its own model open the internal network on purpose', () => {
        process.env.ALLOW_PRIVATE_AI_URLS = 'true';
        expect(assertAllowedBaseUrl('http://10.0.0.5:8000/v1')).toBe('http://10.0.0.5:8000/v1');
    });

    it('knows private addresses in both families', () => {
        for (const a of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:7f00:1']) {
            expect([a, isPrivateAddress(a)]).toEqual([a, true]);
        }
        for (const a of ['8.8.8.8', '172.32.0.1', '1.1.1.1', '2606:4700:4700::1111']) expect([a, isPrivateAddress(a)]).toEqual([a, false]);
    });

    it('refuses a public name that resolves to an internal address', async () => {
        jest.spyOn(dns, 'lookup').mockImplementation(((_h: string, _o: unknown, cb: (e: null, a: LookupAddress[]) => void) =>
            cb(null, [{ address: '127.0.0.1', family: 4 }])) as never);
        await expect(axios.get('http://looks-public.example.com/', guardedHttpOptions())).rejects.toThrow('nội bộ');
    });

    it('does not follow a redirect', async () => {
        const s = await local([{ status: 302, body: {}, headers: { location: 'http://127.0.0.1:1/secret' } }]);
        await expect(axios.get(s.url, guardedHttpOptions())).rejects.toMatchObject({ response: { status: 302 } });
    });
});

describe('models a key can use', () => {
    it('lists chat models only, sorted, without duplicates', async () => {
        const s = await local([{ status: 200, body: { data: [{ id: 'z-chat' }, { id: 'text-embedding-3' }, { id: 'a-chat' }, { id: 'whisper-1' }, { id: 'a-chat' }] } }]);
        expect(await listModels(custom(s.url))).toEqual(['a-chat', 'z-chat']);
        expect(s.requests[0]).toMatchObject({ url: '/models', headers: { authorization: 'Bearer user-key' } });
    });

    it('says the key is refused, without repeating it', async () => {
        const s = await local([{ status: 401, body: { error: { message: 'user-key is wrong' } } }]);
        await expect(listModels(custom(s.url))).rejects.toMatchObject({ kind: 'auth', message: 'Khác (tương thích OpenAI) từ chối khóa API này.' });
    });
});

describe('testing a key before it is stored', () => {
    it('asks for one short answer with the chosen model', async () => {
        const s = await local([{ status: 200, body: { choices: [{ message: { content: 'OK' } }] } }]);
        await testCredentials(custom(s.url, 'chosen'));
        expect(s.requests).toHaveLength(1);
        expect(s.requests[0].body).toMatchObject({ model: 'chosen', max_tokens: 256 });
    });

    it('fails with the reason when the model does not exist', async () => {
        const s = await local([{ status: 404, body: { error: { message: 'model not found' } } }]);
        await expect(testCredentials(custom(s.url))).rejects.toMatchObject({ kind: 'rejected' });
    });
});
