/**
 * DeepSeekLlmProvider — chat provider cho DeepSeek V4.1 Flash / V4 Pro.
 *
 * Cùng một model, ba cổng API đều nói chuẩn OpenAI `/chat/completions`:
 *
 *   | Cổng           | Base URL                          | Model ID            |
 *   |----------------|-----------------------------------|---------------------|
 *   | OpenCode Go    | https://opencode.ai/zen/go/v1     | deepseek-v4.1-flash |
 *   | OpenCode Zen   | https://opencode.ai/zen/v1        | deepseek-v4.1-flash |
 *   | DeepSeek       | https://api.deepseek.com          | deepseek-flash      |
 *
 * Chọn cổng bằng `DEEPSEEK_BASE_URL` + `DEEPSEEK_MODEL`; mặc định lấy DeepSeek
 * Platform vì đó là tên model ổn định nhất giữa các cổng.
 *
 * ── Vì sao không dùng lại `OpenAICompatibleLlmProvider` ──
 * Provider kia sinh ra cho model local (Ollama/Qwen): nó ánh xạ MỌI tên model
 * lạ về một model duy nhất, không có thinking, và tên mặc định là `qwen2.5:3b`.
 * DeepSeek cần ba thứ khác: giữ nguyên model họ `deepseek-*` khi admin chọn
 * trong AI Settings, điều khiển thinking (`thinking` + `reasoning_effort`), và
 * trả mảng RỖNG khi không có vector — để tầng trên biết là "không nhúng được"
 * thay vì ghi vector 0 vào kho (vector 0 làm cosine trả null một cách âm thầm).
 *
 * ── Thinking mặc định TẮT ──
 * API DeepSeek mặc định bật thinking với effort `high`. Với pipeline 8 bước,
 * điều đó nghĩa là mỗi bước suy luận vài chục giây và `temperature` bị bỏ qua
 * (thinking mode không hỗ trợ temperature) — trong khi prompt của app được viết
 * cho chế độ tất định. Admin bật lại cho từng activity bằng `thinkingBudget`
 * trong AI Settings, hoặc toàn cục bằng `DEEPSEEK_THINKING=on`.
 */

import crypto from 'node:crypto';
import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';
import type { LlmProvider, ToolSchema } from '@cnma/sap-aicore-integrate/types';
import type {
  CanonicalMessage,
  AIConfig,
  AIResponse,
  AIToolResponse,
  ContentPart,
} from '@cnma/sap-aicore-integrate/types';
import { LlmHttpError, postLlm, withTokenLimit } from './http';

export interface DeepSeekProviderOptions {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  /** Tên hiện trong thông báo lỗi. */
  label?: string;
  http?: AxiosRequestConfig;
}

/** Định danh client — OpenCode Go yêu cầu client tự giới thiệu, không đội lốt SDK. */
const USER_AGENT = '8d-copilot/1.0';

/**
 * Id phiên ổn định cho cả tiến trình.
 *
 * OpenCode Go dùng `x-opencode-session` để định tuyến và tối ưu prompt cache.
 * App không có khái niệm "phiên hội thoại" ở tầng HTTP, nên một id cho mỗi lần
 * boot là mức gần đúng rẻ nhất; gửi kèm còn hơn để gateway tự đoán.
 */
const SESSION_ID = crypto.randomUUID();

export class DeepSeekLlmProvider implements LlmProvider {
  public readonly name = 'deepseek';

  private apiKey: string;
  private baseUrl: string;
  private defaultModel: string;
  private http: AxiosInstance;
  private label: string;

  /** Đã gặp 400 vì tham số thinking chưa? Gặp rồi thì thôi không gửi nữa. */
  private thinkingRejected = false;
  private readonly tokens: { limit?: number } = {};

  constructor(options: DeepSeekProviderOptions = {}) {
    this.apiKey = options.apiKey || process.env.DEEPSEEK_API_KEY || '';
    const providerPreset = (process.env.DEEPSEEK_PROVIDER || '').toLowerCase();
    const defaultUrl = providerPreset.includes('opencode')
      ? 'https://opencode.ai/zen/go/v1'
      : 'https://api.deepseek.com';

    this.baseUrl = (
      options.baseUrl ||
      process.env.DEEPSEEK_BASE_URL ||
      defaultUrl
    ).replace(/\/+$/, '');

    const defaultModelForUrl = this.baseUrl.includes('opencode.ai')
      ? 'deepseek-v4.1-flash'
      : 'deepseek-flash';

    this.defaultModel =
      options.model ||
      process.env.DEEPSEEK_MODEL ||
      defaultModelForUrl;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.apiKey}`,
      'User-Agent': USER_AGENT,
    };

    if (this.baseUrl.includes('opencode.ai')) {
      headers['x-opencode-session'] = SESSION_ID;
    }

    this.label = options.label ?? 'DeepSeek';
    this.http = axios.create({
      ...options.http,
      baseURL: this.baseUrl,
      timeout: options.timeoutMs ?? 180_000,
      headers,
    });
  }

  public isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  /**
   * Tên model thật sự gửi lên API.
   *
   * Tự động chuẩn hoá tên model phù hợp với cổng API:
   * - api.deepseek.com (chính hãng): dùng `deepseek-flash` hoặc `deepseek-v4-pro`
   *   (tự động map deepseek-v4.1-flash / deepseek-v4-flash -> deepseek-flash)
   * - opencode.ai: dùng `deepseek-v4.1-flash`
   *   (tự động map deepseek-flash -> deepseek-v4.1-flash)
   */
  public getModelName(requestedModel?: string): string {
    const raw = (requestedModel || this.defaultModel).trim();
    const candidate = /^deepseek/i.test(raw) ? raw : this.defaultModel;

    const isOfficial = this.baseUrl.includes('api.deepseek.com');
    if (isOfficial) {
      if (/^deepseek-v?4(\.1)?-flash$/i.test(candidate)) {
        return 'deepseek-flash';
      }
    } else if (this.baseUrl.includes('opencode.ai')) {
      if (/^deepseek-flash$/i.test(candidate)) {
        return 'deepseek-v4.1-flash';
      }
    }

    return candidate;
  }

  private normalizeText(content?: string | ContentPart[]): string {
    if (!content) return '';
    if (typeof content === 'string') return content;
    return content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
  }

  /** CanonicalMessage → định dạng OpenAI, kèm tool_calls / tool_call_id. */
  private toOpenAiMessages(messages: CanonicalMessage[]): Array<Record<string, any>> {
    return messages.map((m) => {
      const msg: Record<string, any> = {
        role: m.role,
        content: this.normalizeText(m.content),
      };
      if (m.role === 'assistant' && m.toolCalls?.length) {
        msg.tool_calls = m.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.args ?? {}),
          },
        }));
      }
      if (m.role === 'tool') {
        if (m.toolCallId) msg.tool_call_id = m.toolCallId;
        if (m.name) msg.name = m.name;
      }
      return msg;
    });
  }

  /** Budget → `reasoning_effort`; dưới ngưỡng này model coi như không đáng bật. */
  private effortFor(budget: number): 'low' | 'high' | 'max' {
    if (budget <= 2048) return 'low';
    if (budget <= 16_384) return 'high';
    return 'max';
  }

  /**
   * Tham số thinking cho một lời gọi.
   *
   * `hasTools` ép TẮT: khi request mang `tools`, DeepSeek bắt buộc client trả
   * lại `reasoning_content` của mọi lượt trước, mà `CanonicalMessage` của CDK
   * không có trường đó — bật lên là chuỗi ReAct nhận HTTP 400 ở lượt thứ hai.
   */
  private thinkingParams(config: AIConfig | undefined, hasTools: boolean): Record<string, unknown> {
    // Cổng API đã từ chối tham số này một lần — gửi lại chỉ tốn thêm một vòng 400.
    if (this.thinkingRejected) return {};
    if (hasTools) return { thinking: { type: 'disabled' } };

    const budget = config?.thinkingBudget;
    if (budget === 0) return { thinking: { type: 'disabled' } };
    if (typeof budget === 'number' && budget > 0) {
      return { thinking: { type: 'enabled' }, reasoning_effort: this.effortFor(budget) };
    }

    // Không khai budget: mặc định của app là tắt, trừ khi bật bằng biến môi trường.
    if ((process.env.DEEPSEEK_THINKING || 'off').toLowerCase() === 'on') {
      const effort = (process.env.DEEPSEEK_REASONING_EFFORT || 'high').toLowerCase();
      return {
        thinking: { type: 'enabled' },
        reasoning_effort: ['low', 'high', 'max'].includes(effort) ? effort : 'high',
      };
    }
    return { thinking: { type: 'disabled' } };
  }

  /**
   * Ép JSON khi tầng trên yêu cầu.
   *
   * DeepSeek yêu cầu chữ "json" xuất hiện trong prompt thì `json_object` mới
   * hoạt động, nên schema được nhồi thẳng vào system message — giống cách
   * provider OpenAI-compatible đang làm.
   */
  private applyJsonMode(payload: Record<string, any>, config?: AIConfig): void {
    if (!(config?.responseMimeType === 'application/json' || config?.responseSchema)) return;
    payload.response_format = { type: 'json_object' };

    let instruction =
      '\n\nCRITICAL: Reply with ONLY a valid JSON object, no markdown fences, no prose.';
    if (config.responseSchema) {
      instruction += `\n\nREQUIRED JSON SCHEMA:\n${JSON.stringify(config.responseSchema, null, 2)}`;
    }
    const sys = payload.messages.find((m: any) => m.role === 'system');
    if (sys) sys.content += instruction;
    else payload.messages.unshift({ role: 'system', content: instruction.trim() });
  }

  /**
   * Gửi request, tự bỏ tham số thinking nếu cổng API chưa hỗ trợ.
   *
   * Cổng OpenAI-compatible (OpenCode Go/Zen) có thể validate schema chặt hơn
   * API gốc. Một lần 400 vì `thinking` không được nhận diện không đáng làm hỏng
   * cả lượt phân tích: bỏ tham số, ghi log, và nhớ cho các lời gọi sau.
   */
  private postChat(payload: Record<string, any>): Promise<any> {
    return withTokenLimit(payload.max_tokens, this.tokens, (max) =>
      this.postOnce(max ? { ...payload, max_tokens: max } : payload));
  }

  private async postOnce(payload: Record<string, any>): Promise<any> {
    try {
      return await postLlm(this.http, '/chat/completions', payload, this.label);
    } catch (err) {
      if (!(err instanceof LlmHttpError) || err.kind !== 'rejected' || this.thinkingRejected
        || !/thinking|reasoning_effort/i.test(err.detail)) throw err;
      this.thinkingRejected = true;
      const { thinking, reasoning_effort, ...clean } = payload;
      console.warn(
        `[DeepSeek] Cổng API từ chối tham số thinking (${err.detail}). `
          + 'Thử lại không kèm tham số này và tắt nó cho các lời gọi sau.',
      );
      return postLlm(this.http, '/chat/completions', clean, this.label);
    }
  }

  public async complete(messages: CanonicalMessage[], config?: AIConfig): Promise<AIResponse> {
    const model = this.getModelName(config?.model);
    const payload: Record<string, any> = {
      model,
      messages: this.toOpenAiMessages(messages),
      temperature: config?.temperature ?? 0.2,
      ...this.thinkingParams(config, false),
    };
    if (config?.max_tokens) payload.max_tokens = config.max_tokens;
    this.applyJsonMode(payload, config);

    const data = await this.postChat(payload);
    const choice = data?.choices?.[0];

    return {
      content: (choice?.message?.content || '').trim(),
      usage: {
        promptTokens: data?.usage?.prompt_tokens,
        completionTokens: data?.usage?.completion_tokens,
        totalTokens: data?.usage?.total_tokens,
      },
      finishReason: choice?.finish_reason || 'stop',
    };
  }

  public async completeWithTools(
    messages: CanonicalMessage[],
    tools: ToolSchema[],
    config?: AIConfig,
  ): Promise<AIToolResponse> {
    const model = this.getModelName(config?.model);
    const payload: Record<string, any> = {
      model,
      messages: this.toOpenAiMessages(messages),
      temperature: config?.temperature ?? 0.2,
      tools: tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      })),
      ...this.thinkingParams(config, true),
    };
    if (config?.max_tokens) payload.max_tokens = config.max_tokens;

    const data = await this.postChat(payload);
    const choice = data?.choices?.[0];
    const msg = choice?.message;
    const functionCalls: Array<{ id?: string; name: string; args: Record<string, unknown> }> = [];

    if (Array.isArray(msg?.tool_calls)) {
      for (const tc of msg.tool_calls) {
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(tc.function?.arguments || '{}');
        } catch {
          args = { raw: tc.function?.arguments };
        }
        functionCalls.push({ id: tc.id || tc.function?.name, name: tc.function?.name, args });
      }
    }

    return {
      content: msg?.content || '',
      functionCalls: functionCalls.length > 0 ? functionCalls : undefined,
      usage: {
        promptTokens: data?.usage?.prompt_tokens,
        completionTokens: data?.usage?.completion_tokens,
        totalTokens: data?.usage?.total_tokens,
      },
      finishReason: choice?.finish_reason || (functionCalls.length ? 'tool_calls' : 'stop'),
    };
  }

  /**
   * DeepSeek KHÔNG có API embedding — trả mảng rỗng để tầng trên bỏ qua tiêu
   * chí ngữ nghĩa thay vì ghi vector 0 vào kho.
   *
   * Muốn có vector thì cắm thêm `JINA_API_KEY` (hoặc `EMBEDDING_*`) — khi đó
   * `CompositeLlmProvider` định tuyến `embed()` sang nhà cung cấp embedding còn
   * provider này chỉ lo phần chat.
   */
  public async embed(_text: string): Promise<number[]> {
    return [];
  }

  public async batchEmbed(_texts: string[], _batchSize?: number): Promise<number[][]> {
    return [];
  }
}
