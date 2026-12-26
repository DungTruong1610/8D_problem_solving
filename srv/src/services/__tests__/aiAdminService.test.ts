/** The model list on the AI settings page must name what the server's provider can run. */
import { chatCatalog } from '../aiAdminService';

const KEYS = /(_API_KEY|_MODEL|_BASE_URL)$|^(AI_PROVIDER|LOCAL_LLM_URL|AICORE_.*)$/;
const saved = { ...process.env };

function withEnv(env: Record<string, string>) {
    for (const key of Object.keys(process.env)) if (KEYS.test(key)) delete process.env[key];
    Object.assign(process.env, env);
    const { mode, models } = chatCatalog();
    return { mode, models: models.map((m) => m.model) };
}

afterAll(() => { process.env = saved; });

describe('model catalogue', () => {
    test('a provider from the registry lists its own model, not Gemini', () => {
        expect(withEnv({ OPENAI_API_KEY: 'k', OPENAI_MODEL: 'gpt-x' })).toEqual({ mode: 'OpenAI (GPT)', models: ['gpt-x'] });
    });

    test('AI_PROVIDER decides when several keys are set', () => {
        expect(withEnv({ DEEPSEEK_API_KEY: 'k', GEMINI_API_KEY: 'k', AI_PROVIDER: 'gemini' }).models).toContain('gemini-2.5-flash');
        expect(withEnv({ DEEPSEEK_API_KEY: 'k', GEMINI_API_KEY: 'k' }).models).toContain('deepseek-flash');
    });

    test('a local model lists itself', () => {
        expect(withEnv({ LOCAL_LLM_URL: 'http://localhost:11434/v1', LOCAL_LLM_MODEL: 'qwen-local' }).models).toEqual(['qwen-local']);
    });
});
