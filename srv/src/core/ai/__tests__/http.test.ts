import axios from 'axios';
import { AnthropicLlmProvider } from '../anthropicProvider';
import { DeepSeekLlmProvider } from '../deepseekProvider';
import { GeminiLlmProvider } from '../geminiProvider';
import { LlmHttpError, postLlm } from '../http';
import { OpenAICompatibleLlmProvider } from '../openAiCompatibleProvider';
import { fakeAiServer, type FakeAiServer, type Reply } from './fakeAiServer';

let server: FakeAiServer;
const start = async (replies: Reply[]) => { server = await fakeAiServer(replies); return server; };
afterEach(() => server?.close());

/** Runs one call against scripted replies; waits are recorded, not slept. */
async function call(replies: Reply[], timeout = 2_000) {
    await start(replies);
    const waits: number[] = [];
    const outcome = await postLlm(axios.create({ baseURL: server.url, timeout, proxy: false }), '/x', {}, 'Dịch vụ', {}, async (ms) => { waits.push(ms); })
        .then((data) => ({ data, error: undefined }), (error) => ({ data: undefined, error: error as LlmHttpError }));
    return { ...outcome, waits, calls: server.requests.length };
}

const ok: Reply = { status: 200, body: { ok: true } };
const busy = (headers: Record<string, string> = {}): Reply => ({ status: 429, body: { error: { message: 'Rate limit reached' } }, headers });

describe('postLlm: an overloaded service is waited for', () => {
    it('waits longer each time, then succeeds', async () => {
        const { data, waits, calls } = await call([busy(), { status: 503, body: {} }, busy(), ok]);
        expect(data).toEqual({ ok: true });
        expect(calls).toBe(4);
        expect(waits).toHaveLength(3);
        [2_000, 4_000, 8_000].forEach((base, i) => {
            expect(waits[i]).toBeGreaterThanOrEqual(base);
            expect(waits[i]).toBeLessThanOrEqual(base + 1_000);
        });
    });

    it('stops after four attempts and says the service is overloaded', async () => {
        const { error, calls } = await call([busy(), busy(), busy(), busy(), ok]);
        expect(calls).toBe(4);
        expect(error).toMatchObject({ kind: 'overloaded', status: 429 });
        expect(error!.message).toMatch(/quá tải, đã thử 4 lần/);
    });

    it('waits exactly as long as the provider asks', async () => {
        expect((await call([busy({ 'retry-after': '7' }), ok])).waits).toEqual([7_000]);
        await server.close();
        expect((await call([busy({ 'retry-after-ms': '350' }), ok])).waits).toEqual([350]);
        await server.close();
        const gemini: Reply = { status: 429, body: { error: { message: 'busy', details: [{ retryDelay: '13s' }] } } };
        expect((await call([gemini, ok])).waits).toEqual([13_000]);
    });

    // Word for word what OpenAI answered on 26/12/2026 (organisation masked). It names the billing page, yet only asks to wait.
    const perMinute = (wait: string): Reply => ({ status: 429, body: { error: { type: 'tokens', code: 'rate_limit_exceeded', message: `Rate limit reached for gpt-6.1-terra in organization org-x on tokens per min (TPM): Limit 10000, Used 4882, Requested 8777. Please try again in ${wait}. Visit https://platform.openai.com/account/rate-limits to learn more. You can increase your rate limit by adding a payment method to your account at https://platform.openai.com/account/billing.` } } });

    it('a per-minute limit is waited for, although the text mentions billing', async () => {
        const { data, waits } = await call([perMinute('21.951s'), perMinute('850ms'), ok]);
        expect(data).toEqual({ ok: true });
        expect(waits).toEqual([21_951, 850]);
    });

    it('a small per-minute allowance shared by several steps does not end the report', async () => {
        const { data, calls } = await call([...Array(7).fill(perMinute('40s')), ok]);
        expect(data).toEqual({ ok: true });
        expect(calls).toBe(8);
    });

    it('gives up after ten minutes of such waits', async () => {
        const { error, waits } = await call(Array(20).fill(perMinute('59s')));
        expect(error).toMatchObject({ kind: 'overloaded', status: 429 });
        expect(waits.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(600_000);
    });

    it('Gemini: per minute is waited for, per day is not', async () => {
        const gemini = (quotaId: string): Reply => ({ status: 429, body: { error: { message: 'You exceeded your current quota, please check your plan and billing details.', details: [{ quotaId }, { retryDelay: '13s' }] } } });
        expect((await call([gemini('GenerateRequestsPerMinutePerProjectPerModel-FreeTier'), ok])).waits).toEqual([13_000]);
        await server.close();
        expect((await call([gemini('GenerateRequestsPerDayPerProjectPerModel-FreeTier'), ok])).error!.kind).toBe('quota');
    });

    it('does not hold the user for a wait of more than a minute', async () => {
        const { error, waits, calls } = await call([busy({ 'retry-after': '3600' }), ok]);
        expect(calls).toBe(1);
        expect(waits).toEqual([]);
        expect(error!.kind).toBe('overloaded');
    });

    it('tries a timeout once more only', async () => {
        const { error, calls } = await call([{ hang: true }, { hang: true }, ok], 150);
        expect(calls).toBe(2);
        expect(error!.kind).toBe('network');
        expect(error!.message).toMatch(/không phản hồi kịp/);
    });
});

describe('postLlm: what waiting cannot fix fails at once', () => {
    it.each<[string, Reply, string]>([
        ['a wrong key', { status: 401, body: { error: { message: 'Invalid key' } } }, 'auth'],
        ['no permission', { status: 403, body: {} }, 'auth'],
        ['no balance', { status: 402, body: { error: { message: 'Insufficient Balance' } } }, 'quota'],
        ['OpenAI out of credit, sent as 429', { status: 429, body: { error: { code: 'insufficient_quota', message: 'You exceeded your current quota' } } }, 'quota'],
        ['OpenAI daily allowance used up', { status: 429, body: { error: { type: 'requests', code: 'rate_limit_exceeded', message: 'Rate limit reached for gpt-6.1-terra on requests per day (RPD): Limit 50, Used 50, Requested 1. Please try again in 28m48s.' } } }, 'quota'],
        ['Anthropic out of credit, sent as 400', { status: 400, body: { error: { message: 'Your credit balance is too low' } } }, 'quota'],
        ['a request the model does not accept', { status: 400, body: { error: { message: 'Unknown parameter' } } }, 'rejected'],
        ['an unknown model', { status: 404, body: { error: { message: 'model not found' } } }, 'rejected'],
    ])('%s', async (_name, reply, kind) => {
        const { error, waits, calls } = await call([reply, ok]);
        expect(error).toBeInstanceOf(LlmHttpError);
        expect(error!.kind).toBe(kind);
        expect(calls).toBe(1);
        expect(waits).toEqual([]);
    });

    it('never repeats a key that the provider echoes back', async () => {
        const key = 'sk-proj-abcdefghijklmnopqrstuvwxyz0123456789';
        const { error } = await call([{ status: 401, body: { error: { message: `Incorrect API key provided: ${key}` } } }]);
        expect(error!.message).not.toContain(key);
        expect(error!.detail).toContain('***');
    });
});

const user = [{ role: 'user' as const, content: 'x' }];
const soon = { 'retry-after-ms': '1' };

describe('every provider waits and names itself', () => {
    const openAiReply: Reply = { status: 200, body: { choices: [{ message: { content: 'xong' } }] } };
    const cases = {
        deepseek: { make: (o: any) => new DeepSeekLlmProvider(o), good: openAiReply },
        openai: { make: (o: any) => new OpenAICompatibleLlmProvider(o), good: openAiReply },
        gemini: { make: (o: any) => new GeminiLlmProvider({ ...o, defaultModel: o.model }), good: { status: 200, body: { candidates: [{ content: { parts: [{ text: 'xong' }] } }] } } as Reply },
        anthropic: { make: (o: any) => new AnthropicLlmProvider(o), good: { status: 200, body: { content: [{ type: 'text', text: 'xong' }] } } as Reply },
    };

    it.each(Object.keys(cases) as Array<keyof typeof cases>)('%s: one busy answer costs one wait, not a failed step', async (id) => {
        await start([busy(soon), cases[id].good]);
        const provider = cases[id].make({ baseUrl: server.url, apiKey: 'user-key', model: 'm', label: 'Tên hiển thị' });
        expect((await provider.complete(user)).content).toBe('xong');
        expect(server.requests).toHaveLength(2);
    });

    it.each(Object.keys(cases) as Array<keyof typeof cases>)('%s: sends the key in a header, never in the address', async (id) => {
        await start([cases[id].good]);
        await cases[id].make({ baseUrl: server.url, apiKey: 'user-key', model: 'm' }).complete(user);
        expect(server.requests[0].url).not.toContain('user-key');
        expect(JSON.stringify(server.requests[0].headers)).toContain('user-key');
    });

    it.each(Object.keys(cases) as Array<keyof typeof cases>)('%s: a refused key is reported under the provider name', async (id) => {
        await start([{ status: 401, body: { error: { message: 'bad key' } } }]);
        const provider = cases[id].make({ baseUrl: server.url, apiKey: 'user-key', model: 'm', label: 'Tên hiển thị' });
        await expect(provider.complete(user)).rejects.toMatchObject({ kind: 'auth', message: expect.stringContaining('Tên hiển thị từ chối khóa API') });
    });
});

describe('a user key is never mixed with the server key', () => {
    const saved = { ...process.env };
    afterEach(() => { process.env = { ...saved }; });

    it('uses the given key and model even when the server has its own in the environment', async () => {
        Object.assign(process.env, { LOCAL_LLM_KEY: 'server-key', OPENAI_API_KEY: 'server-key', LOCAL_LLM_MODEL: 'server-model' });
        await start([{ status: 200, body: { choices: [{ message: { content: 'x' } }] } }]);
        await new OpenAICompatibleLlmProvider({ baseUrl: server.url, apiKey: 'user-key', model: 'user-model' }).complete(user);
        expect(server.requests[0].headers.authorization).toBe('Bearer user-key');
        expect(server.requests[0].body.model).toBe('user-model');
    });
});

describe('parameters a model does not accept are dropped, once', () => {
    it('OpenAI-compatible: max_tokens, temperature and response_format', async () => {
        const good: Reply = { status: 200, body: { choices: [{ message: { content: '{"a":1}' } }] } };
        await start([
            { status: 400, body: { error: { message: "Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens' instead." } } },
            { status: 400, body: { error: { message: "Unsupported value: 'temperature' does not support 0" } } },
            { status: 400, body: { error: { message: 'response_format is not supported by this model' } } },
            good, good,
        ]);
        const provider = new OpenAICompatibleLlmProvider({ baseUrl: server.url, apiKey: 'k', model: 'new-model' });
        const config = { temperature: 0, max_tokens: 50, responseMimeType: 'application/json' } as never;
        expect((await provider.complete(user, config)).content).toBe('{"a":1}');
        await provider.complete(user, config);
        expect(server.requests).toHaveLength(5);
        const last = server.requests[4].body;
        expect(last.max_completion_tokens).toBe(50);
        for (const gone of ['max_tokens', 'temperature', 'response_format']) expect(last).not.toHaveProperty(gone);
    });

    it('Anthropic: temperature', async () => {
        const good: Reply = { status: 200, body: { content: [{ type: 'text', text: 'x' }] } };
        await start([{ status: 400, body: { error: { message: '`temperature` is not supported for this model' } } }, good, good]);
        const provider = new AnthropicLlmProvider({ baseUrl: server.url, apiKey: 'k', model: 'claude-x' });
        await provider.complete(user, { temperature: 0 } as never);
        await provider.complete(user, { temperature: 0 } as never);
        expect(server.requests).toHaveLength(3);
        expect(server.requests[2].body).not.toHaveProperty('temperature');
    });
});

describe('a model with a lower output limit than the app asks for', () => {
    const openAi: Reply = { status: 200, body: { choices: [{ message: { content: 'x' } }] } };
    const cases: Array<[string, (o: any) => { complete: (m: typeof user, c: never) => Promise<unknown> }, string, Reply, (body: any) => number, number]> = [
        ['OpenAI', (o) => new OpenAICompatibleLlmProvider(o), 'max_tokens is too large: 64000. This model supports at most 16384 completion tokens, whereas you provided 64000.', openAi, (b) => b.max_tokens ?? b.max_completion_tokens, 16384],
        ['Qwen', (o) => new OpenAICompatibleLlmProvider(o), 'Range of max_tokens should be [1, 8192]', openAi, (b) => b.max_tokens, 8192],
        ['DeepSeek', (o) => new DeepSeekLlmProvider(o), 'Invalid max_tokens value, the valid range of max_tokens is [1, 8192]', openAi, (b) => b.max_tokens, 8192],
        ['Anthropic', (o) => new AnthropicLlmProvider(o), 'max_tokens: 64000 > 32000, which is the maximum allowed number of output tokens for claude-x', { status: 200, body: { content: [{ type: 'text', text: 'x' }] } }, (b) => b.max_tokens, 32000],
        ['Gemini', (o) => new GeminiLlmProvider({ ...o, defaultModel: 'gemini-x' }), 'Unable to submit request because it has a maxOutputTokens value of 64000 but the supported range is from 1 (inclusive) to 8193 (exclusive).', { status: 200, body: { candidates: [{ content: { parts: [{ text: 'x' }] } }] } }, (b) => b.generationConfig.maxOutputTokens, 8192],
    ];

    it.each(cases)('%s: uses the limit the model states, and remembers it', async (_name, make, message, good, read, limit) => {
        await start([{ status: 400, body: { error: { message } } }, good, good]);
        const provider = make({ baseUrl: server.url, apiKey: 'k', model: 'm' });
        await provider.complete(user, { max_tokens: 64_000 } as never);
        await provider.complete(user, { max_tokens: 64_000 } as never);
        expect(server.requests.map((r) => read(r.body))).toEqual([64_000, limit, limit]);
    });
});

describe('Anthropic request shape', () => {
    it('moves the system text out of the messages and asks for JSON in words', async () => {
        await start([{ status: 200, body: { content: [{ type: 'text', text: '{}' }], usage: { input_tokens: 3, output_tokens: 2 }, stop_reason: 'end_turn' } }]);
        const provider = new AnthropicLlmProvider({ baseUrl: server.url, apiKey: 'k', model: 'claude-x' });
        const answer = await provider.complete([{ role: 'system', content: 'Vai trò' }, ...user], { responseSchema: { type: 'object' } } as never);
        const { body, headers, url } = server.requests[0];
        expect(url).toBe('/messages');
        expect(headers['x-api-key']).toBe('k');
        expect(headers['anthropic-version']).toBe('2023-06-01');
        expect(body.messages).toEqual([{ role: 'user', content: 'x' }]);
        expect(body.system).toMatch(/^Vai trò[\s\S]*REQUIRED JSON SCHEMA/);
        expect(body.max_tokens).toBeGreaterThan(0);
        expect(answer.usage).toEqual({ promptTokens: 3, completionTokens: 2, totalTokens: 5 });
    });
});
