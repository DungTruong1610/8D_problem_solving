/**
 * Who pays for a model call. The rule that matters: without a clear right to use
 * a real model, the answer is the mock, never the server's paid key.
 */

import type { FakeAiServer } from './fakeAiServer';
import { fakeAiServer } from './fakeAiServer';

const saved = { ...process.env };
const PROVIDER_ENV = /_API_KEY$|^LOCAL_LLM|^AICORE|_BASE_URL$|^EMBEDDING|^MOCK_LLM$|^OPENAI|_MODEL$|^AI_PROVIDER$/;
let server: FakeAiServer | undefined;

beforeEach(() => {
    for (const key of Object.keys(process.env)) if (PROVIDER_ENV.test(key)) delete process.env[key];
    process.env.ALLOW_PRIVATE_AI_URLS = 'true';
});
afterEach(async () => { process.env = { ...saved }; await server?.close(); server = undefined; });

/** Fresh modules: the server provider is built once per process. */
function load(env: Record<string, string> = {}) {
    Object.assign(process.env, env);
    let modules!: { access: typeof import('../access'); client: typeof import('../llmClient') };
    jest.isolateModules(() => { modules = { access: require('../access'), client: require('../llmClient') }; });
    return modules;
}
const ask = [{ role: 'user' as const, content: 'x' }];
const reply = (content: string) => ({ status: 200, body: { choices: [{ message: { content } }] } });

describe('AI access', () => {
    it('is the mock when nobody said otherwise, even if the server has a paid key', async () => {
        const { access, client } = load({ DEEPSEEK_API_KEY: 'paid', DEEPSEEK_BASE_URL: 'http://127.0.0.1:9' });
        expect(await access.currentAiAccess()).toMatchObject({ source: 'mock', name: 'mock' });
        expect((await client.complete(ask, { activity: 'stepAnalyze' })).content).toContain('mock');
        expect(await client.embed('nội dung sự cố')).toEqual([]);
    });

    it('is the server provider only inside a scope that asks for it', async () => {
        const { access } = load({ DEEPSEEK_API_KEY: 'paid' });
        const inside = await access.runWithAiAccess(async () => access.serverAiAccess(), () => access.currentAiAccess());
        expect(inside).toMatchObject({ source: 'server', name: 'deepseek', label: 'DeepSeek' });
        expect((await access.currentAiAccess()).source).toBe('mock');
    });

    it('follows the work into the background, and two users never mix', async () => {
        const { access } = load();
        const seen: string[] = [];
        const job = (name: string) => access.runWithAiAccess(
            async () => access.userAiAccess({ provider: 'custom', apiKey: name, baseUrl: 'http://127.0.0.1:9', model: name }),
            () => new Promise<void>((done) => { setImmediate(async () => { seen.push(`${name}:${(await access.currentAiAccess()).model}`); done(); }); }),
        );
        await Promise.all([job('a'), job('b')]);
        expect(seen.sort()).toEqual(['a:a', 'b:b']);
    });

    it('looks the key up once per request', async () => {
        const { access } = load();
        const resolve = jest.fn(async () => access.mockAiAccess());
        await access.runWithAiAccess(resolve, async () => { await access.currentAiAccess(); await access.currentAiAccess(); });
        expect(resolve).toHaveBeenCalledTimes(1);
    });

    it('uses the user key and the model the user chose, whatever the step or the server suggests', async () => {
        server = await fakeAiServer([reply('của tôi')]);
        const { access, client } = load({ DEEPSEEK_API_KEY: 'paid', LOCAL_LLM_MODEL: 'server-model' });
        const answer = await access.runWithAiAccess(
            async () => access.userAiAccess({ provider: 'custom', apiKey: 'user-key', baseUrl: server!.url, model: 'my-model' }),
            () => client.complete(ask, { activity: 'stepAnalyze', model: 'anthropic--claude-4.5-sonnet' }),
        );
        expect(answer.content).toBe('của tôi');
        expect(server.requests[0].headers.authorization).toBe('Bearer user-key');
        expect(server.requests[0].body.model).toBe('my-model');
    });

    it('MOCK_LLM=true keeps everyone on the mock', async () => {
        const { access } = load({ MOCK_LLM: 'true', DEEPSEEK_API_KEY: 'paid' });
        expect(access.serverAiAccess().source).toBe('mock');
        expect(access.userAiAccess({ provider: 'openai', apiKey: 'k', model: 'm' }).source).toBe('mock');
    });

    it.each([
        [{ OPENAI_API_KEY: 'k' }, 'openai', 'gpt-6.1-terra'],
        [{ ANTHROPIC_API_KEY: 'k', ANTHROPIC_MODEL: 'claude-x' }, 'anthropic', 'claude-x'],
        [{ GROQ_API_KEY: 'k', GROQ_MODEL: 'g' }, 'groq', 'g'],
        [{ DEEPSEEK_API_KEY: 'k', OPENAI_API_KEY: 'k', AI_PROVIDER: 'openai' }, 'openai', 'gpt-6.1-terra'],
    ])('the owner can put any provider in .env: %j', (env, name, model) => {
        expect(load(env as Record<string, string>).access.serverAiAccess()).toMatchObject({ source: 'server', name, model });
    });

    it('a key in .env without a model name is reported, not guessed', () => {
        expect(() => load({ GROQ_API_KEY: 'k', AI_PROVIDER: 'groq' }).access.serverAiAccess()).toThrow('GROQ_MODEL');
    });
});
