/**
 * Chọn provider AI cho tiến trình, dựa hoàn toàn vào biến môi trường.
 *
 * ── Thứ tự ưu tiên ──
 * Chat:        DeepSeek  →  Gemini  →  LLM local (Ollama/OpenAI-compatible)
 *              →  nhà cung cấp khác trong providerRegistry (OPENAI_API_KEY, ANTHROPIC_API_KEY…)  →  AI Core
 *              `AI_PROVIDER=<id>` chọn thẳng một nhà cung cấp, bỏ qua thứ tự này.
 * Embedding:   EMBEDDING_* / Jina  →  Gemini  →  (không có)
 *
 * Đặt DeepSeek lên đầu vì đó là cấu hình của bản deploy hackathon: `DEEPSEEK_API_KEY`
 * xuất hiện là mọi lượt chat đi DeepSeek. Không có key thì rơi về Gemini như cũ,
 * rồi tới LLM local — dev nào đang chạy Ollama không bị ảnh hưởng.
 *
 * Đây là khoá trả phí của MÁY CHỦ: chỉ tài khoản chủ sở hữu, việc lúc khởi động và
 * script được dùng (xem `access.ts`). Khoá của người dùng đi qua `providerRegistry`.
 */

import { OrchestrationProvider } from '@cnma/sap-aicore-integrate/llm';
import type { LlmProvider } from '@cnma/sap-aicore-integrate/types';
import { DeepSeekLlmProvider } from './deepseekProvider';
import { OpenAiEmbeddingLlmProvider } from './openAiEmbeddingProvider';
import { GeminiLlmProvider } from './geminiProvider';
import { OpenAICompatibleLlmProvider } from './openAiCompatibleProvider';
import { createMockProvider } from './mockProvider';
import { createProvider, providerPreset, PROVIDERS } from './providerRegistry';

export interface ProviderChoice {
  provider: LlmProvider | null;
  /** Tên ngắn để ghi log — người vận hành đọc dòng này khi AI trả lời sai. */
  label: string;
  /** Chi tiết: endpoint, model… */
  detail: string;
  /** Id trong providerRegistry, khi provider được dựng từ đó. */
  id?: string;
  /** Model duy nhất của provider, khi nó chỉ có một. */
  model?: string;
}

/** Có credential AI Core trong môi trường? (không kiểm tra kết nối) */
export function hasAiCoreCredentials(): boolean {
  return Boolean(
    process.env.AICORE_SERVICE_KEY ||
      (process.env.AICORE_AUTH_URL && process.env.AICORE_CLIENT_ID),
  );
}

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  return values.find((v) => v && v.trim().length > 0);
}

/**
 * Provider chat.
 *
 * Thứ tự DeepSeek → Gemini → local là chủ ý: bản deploy đặt `DEEPSEEK_API_KEY`,
 * máy dev nào còn `GEMINI_API_KEY` cũ vẫn chạy Gemini cho tới khi họ đổi, và
 * `LOCAL_LLM_URL` của Ollama chỉ thắng khi hai cái trên vắng mặt.
 */
export function resolveChatProvider(): ProviderChoice {
  const chosen = (process.env.AI_PROVIDER || '').trim().toLowerCase();
  if (chosen && chosen !== 'deepseek' && chosen !== 'gemini') return providerFromEnv(chosen);

  const deepseekKey = process.env.DEEPSEEK_API_KEY;
  if (deepseekKey && deepseekKey.trim().length > 0 && chosen !== 'gemini') {
    const provider = new DeepSeekLlmProvider();
    return {
      provider,
      label: 'DeepSeek',
      detail: `model "${provider.getModelName()}", endpoint "${firstNonEmpty(
        process.env.DEEPSEEK_BASE_URL,
      ) ?? 'https://api.deepseek.com'}"`,
    };
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey && geminiKey.trim().length > 0) {
    const provider = new GeminiLlmProvider();
    return {
      provider,
      label: 'Google Gemini',
      detail: `model "${provider.getModelName()}"`,
    };
  }

  const localUrl = firstNonEmpty(process.env.LOCAL_LLM_URL, process.env.OPENAI_BASE_URL);
  if (localUrl) {
    const provider = new OpenAICompatibleLlmProvider();
    return {
      provider,
      label: 'LLM local (OpenAI-compatible)',
      detail: `endpoint "${localUrl}", model "${provider.getModelName()}"`,
    };
  }

  const other = PROVIDERS.find((p) => p.baseUrl && process.env[`${p.id.toUpperCase()}_API_KEY`]?.trim());
  if (other) return providerFromEnv(other.id);

  if (hasAiCoreCredentials()) return { provider: new OrchestrationProvider(), label: 'SAP AI Core', detail: '' };
  return { provider: null, label: 'none', detail: '' };
}

/** `GROQ_API_KEY` + `GROQ_MODEL`, và tương tự cho mọi id trong providerRegistry. */
function providerFromEnv(id: string): ProviderChoice {
  const preset = providerPreset(id);
  const prefix = id.toUpperCase();
  const apiKey = process.env[`${prefix}_API_KEY`]?.trim();
  if (!preset?.baseUrl || !apiKey) {
    throw new Error(`AI_PROVIDER=${id}: không có nhà cung cấp này hoặc thiếu ${prefix}_API_KEY trong .env.`);
  }
  const model = process.env[`${prefix}_MODEL`]?.trim() || preset.model;
  if (!model) throw new Error(`Thiếu ${prefix}_MODEL trong .env: tên mô hình của ${preset.label}.`);
  return {
    provider: createProvider({ provider: id, apiKey, model }),
    id,
    label: preset.label,
    detail: `model "${model}"`,
    model,
  };
}

/**
 * Provider embedding.
 *
 * Nhánh đầu nhận cả Jina lẫn mọi API chuẩn OpenAI (`EMBEDDING_*`), vì cùng một
 * hình dạng request. Nhánh Gemini giữ lại cho ai đã có key Google — nó không
 * còn là mặc định nhưng vẫn dùng được.
 */
export function resolveEmbeddingProvider(): ProviderChoice {
  if ((process.env.EMBEDDINGS_DISABLED || '').toLowerCase() === 'true') {
    return { provider: null, label: 'disabled (EMBEDDINGS_DISABLED=true)', detail: '' };
  }

  const embeddingKey = firstNonEmpty(process.env.EMBEDDING_API_KEY, process.env.JINA_API_KEY);
  const embeddingUrl = firstNonEmpty(process.env.EMBEDDING_BASE_URL);
  if (embeddingKey || embeddingUrl) {
    const provider = new OpenAiEmbeddingLlmProvider();
    return {
      provider,
      label: 'OpenAI-compatible embedding',
      detail: `model "${provider.getEmbeddingModelName()}", endpoint "${
        firstNonEmpty(process.env.EMBEDDING_BASE_URL) ?? 'https://api.jina.ai/v1'
      }"`,
    };
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey && geminiKey.trim().length > 0 && (process.env.EMBEDDINGS_VIA_GEMINI || 'true') !== 'false') {
    const provider = new GeminiLlmProvider();
    return {
      provider,
      label: 'Google Gemini (chỉ embedding)',
      detail: `embedding model "${process.env.GEMINI_EMBEDDING_MODEL || 'text-embedding-004'}"`,
    };
  }

  return { provider: null, label: 'none', detail: '' };
}

/** Có nguồn vector nào không — dùng để cảnh báo sớm thay vì ghi vector rỗng. */
export function hasEmbeddingBackend(): boolean {
  return resolveEmbeddingProvider().provider !== null;
}

/** Chat stand-in when nothing is configured. Labelled `mock`; never a fallback for a failing provider. */
export function createMockChatProvider(): LlmProvider {
  return createMockProvider();
}
