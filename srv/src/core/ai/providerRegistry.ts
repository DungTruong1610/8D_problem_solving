/**
 * The AI providers a user can attach a key for, and how each one is called.
 *
 * Every fixed address below answered a request without a key on 2026-12-26 (401/403,
 * or 200 for public model lists). Model names change often, so apart from a starting
 * suggestion they are read from the provider with the user's own key.
 */

import axios, { type AxiosInstance } from 'axios';
import type { LlmProvider } from '@cnma/sap-aicore-integrate/types';
import { AnthropicLlmProvider } from './anthropicProvider';
import { DeepSeekLlmProvider } from './deepseekProvider';
import { GeminiLlmProvider } from './geminiProvider';
import { LlmHttpError, safeDetail } from './http';
import { OpenAICompatibleLlmProvider } from './openAiCompatibleProvider';
import { assertAllowedBaseUrl, guardedHttpOptions } from './outboundGuard';

export interface ProviderPreset {
    id: string;
    label: string;
    protocol: 'openai' | 'deepseek' | 'gemini' | 'anthropic';
    /** Empty: the user enters it. */
    baseUrl: string;
    /** A starting suggestion; empty means "choose from the list". */
    model: string;
    /** Where the user gets a key. */
    keyPage: string;
    note?: string;
}

export const PROVIDERS: readonly ProviderPreset[] = [
    { id: 'deepseek', label: 'DeepSeek', protocol: 'deepseek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', keyPage: 'https://platform.deepseek.com/api_keys' },
    { id: 'openai', label: 'OpenAI (GPT)', protocol: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-6.1-terra', keyPage: 'https://platform.openai.com/api-keys' },
    { id: 'gemini', label: 'Google Gemini', protocol: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: '', keyPage: 'https://aistudio.google.com/app/apikey' },
    { id: 'anthropic', label: 'Anthropic (Claude)', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', model: '', keyPage: 'https://platform.claude.com/settings/keys' },
    { id: 'fpt', label: 'FPT AI Marketplace', protocol: 'openai', baseUrl: 'https://mkp-api.fptcloud.com/v1', model: '', keyPage: 'https://marketplace.fptcloud.com', note: 'Nhà cung cấp trong nước.' },
    { id: 'openrouter', label: 'OpenRouter', protocol: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: '', keyPage: 'https://openrouter.ai/keys', note: 'Một khóa dùng được nhiều mô hình.' },
    { id: 'groq', label: 'Groq', protocol: 'openai', baseUrl: 'https://api.groq.com/openai/v1', model: '', keyPage: 'https://console.groq.com/keys' },
    { id: 'mistral', label: 'Mistral', protocol: 'openai', baseUrl: 'https://api.mistral.ai/v1', model: '', keyPage: 'https://console.mistral.ai/api-keys' },
    { id: 'xai', label: 'xAI (Grok)', protocol: 'openai', baseUrl: 'https://api.x.ai/v1', model: '', keyPage: 'https://console.x.ai' },
    { id: 'qwen', label: 'Alibaba Qwen', protocol: 'openai', baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', model: '', keyPage: 'https://modelstudio.console.alibabacloud.com' },
    { id: 'moonshot', label: 'Moonshot (Kimi)', protocol: 'openai', baseUrl: 'https://api.moonshot.ai/v1', model: '', keyPage: 'https://platform.moonshot.ai/console/api-keys' },
    { id: 'together', label: 'Together AI', protocol: 'openai', baseUrl: 'https://api.together.ai/v1', model: '', keyPage: 'https://api.together.ai/settings/api-keys' },
    { id: 'fireworks', label: 'Fireworks AI', protocol: 'openai', baseUrl: 'https://api.fireworks.ai/inference/v1', model: '', keyPage: 'https://app.fireworks.ai/settings/users/api-keys' },
    { id: 'cerebras', label: 'Cerebras', protocol: 'openai', baseUrl: 'https://api.cerebras.ai/v1', model: '', keyPage: 'https://cloud.cerebras.ai' },
    { id: 'custom', label: 'Khác (tương thích OpenAI)', protocol: 'openai', baseUrl: '', model: '', keyPage: '', note: 'Mọi dịch vụ có đường dẫn /chat/completions theo chuẩn OpenAI.' },
];

export const providerPreset = (id: unknown): ProviderPreset | undefined => PROVIDERS.find((p) => p.id === id);

export interface ProviderCredentials {
    provider: string;
    apiKey: string;
    model?: string | null;
    /** Only used by `custom`; a fixed provider always gets its own address. */
    baseUrl?: string | null;
}

function endpoint(credentials: ProviderCredentials): { preset: ProviderPreset; baseUrl: string } {
    const preset = providerPreset(credentials.provider);
    if (!preset) throw new LlmHttpError('Nhà cung cấp AI không có trong danh sách.', 'rejected', 400);
    const baseUrl = preset.baseUrl || assertAllowedBaseUrl(credentials.baseUrl);
    return { preset, baseUrl };
}

/** A provider bound to one key. Nothing here reads the server's own keys. */
export function createProvider(credentials: ProviderCredentials): LlmProvider {
    const { preset, baseUrl } = endpoint(credentials);
    const options = {
        apiKey: credentials.apiKey,
        baseUrl,
        model: credentials.model || preset.model,
        label: preset.label,
        http: guardedHttpOptions(),
    };
    switch (preset.protocol) {
        case 'deepseek': return new DeepSeekLlmProvider(options);
        case 'gemini': return new GeminiLlmProvider({ ...options, defaultModel: options.model });
        case 'anthropic': return new AnthropicLlmProvider(options);
        default: return new OpenAICompatibleLlmProvider(options);
    }
}

const LIST_TIMEOUT_MS = 20_000;
/** Embedding, speech and image models cannot write a report. */
const NOT_CHAT = /embed|whisper|tts|audio|realtime|transcri|moderation|image|dall-e|sora|veo|imagen|rerank|guard|ocr/i;

/** Model names the key can see. Sorted, chat models only. */
export async function listModels(credentials: ProviderCredentials, http?: AxiosInstance): Promise<string[]> {
    const { preset, baseUrl } = endpoint(credentials);
    const client = http ?? axios.create({ ...guardedHttpOptions(), timeout: LIST_TIMEOUT_MS });
    const headers: Record<string, string> = preset.protocol === 'gemini' ? { 'x-goog-api-key': credentials.apiKey }
        : preset.protocol === 'anthropic' ? { 'x-api-key': credentials.apiKey, 'anthropic-version': '2023-06-01' }
            : { Authorization: `Bearer ${credentials.apiKey}` };
    const query = { gemini: '?pageSize=1000', anthropic: '?limit=1000', openai: '', deepseek: '' }[preset.protocol];
    let data: any;
    try {
        data = (await client.get(`${baseUrl}/models${query}`, { headers })).data;
    } catch (error: any) {
        const status = error?.response?.status;
        const refused = status === 401 || status === 403;
        throw new LlmHttpError(
            refused ? `${preset.label} từ chối khóa API này.` : `Không lấy được danh sách mô hình của ${preset.label}. (${safeDetail(error)})`,
            refused ? 'auth' : 'network',
            status,
        );
    }
    const rows: any[] = Array.isArray(data) ? data : data?.data ?? data?.models ?? [];
    const names = rows
        .filter((m) => !m?.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => String(m?.id ?? m?.name ?? '').replace(/^models\//, ''))
        .filter((name) => name && !NOT_CHAT.test(name));
    return [...new Set(names)].sort();
}

/** One very short answer, to prove that this key can really use this model. */
export async function testCredentials(credentials: ProviderCredentials): Promise<void> {
    const provider = createProvider(credentials);
    await provider.complete(
        [{ role: 'user', content: 'Reply with the single word OK.' }],
        // Reasoning models spend tokens before the first word, so the ceiling is not tiny.
        { model: credentials.model || undefined, max_tokens: 256 } as never,
    );
}
