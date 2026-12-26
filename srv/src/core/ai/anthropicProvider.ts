/** Chat through Anthropic's Messages API. Anthropic has no embedding API. */

import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios';
import type {
    AIConfig, AIResponse, AIToolResponse, CanonicalMessage, ContentPart, LlmProvider, ToolSchema,
} from '@cnma/sap-aicore-integrate/types';
import { LlmHttpError, postLlm, withTokenLimit } from './http';

const text = (content?: string | ContentPart[]): string =>
    (typeof content === 'string' ? content : (content ?? []).map((c) => (c.type === 'text' ? c.text : '')).join('\n'));

export interface AnthropicOptions {
    apiKey: string;
    baseUrl: string;
    model: string;
    label?: string;
    http?: AxiosRequestConfig;
}

export class AnthropicLlmProvider implements LlmProvider {
    public readonly name = 'anthropic';
    private readonly http: AxiosInstance;
    private readonly model: string;
    private readonly label: string;
    /** Newer models refuse `temperature`; learnt from the first refusal. */
    private temperatureRejected = false;
    private readonly tokens: { limit?: number } = {};

    constructor(options: AnthropicOptions) {
        this.model = options.model;
        this.label = options.label ?? 'Anthropic';
        this.http = axios.create({
            ...options.http,
            baseURL: options.baseUrl,
            timeout: 180_000,
            headers: { 'x-api-key': options.apiKey, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
        });
    }

    public getModelName(requested?: string): string {
        return requested && /claude/i.test(requested) && !requested.includes('--') ? requested : this.model;
    }

    private async send(messages: CanonicalMessage[], config: AIConfig | undefined, tools?: ToolSchema[]): Promise<any> {
        const system = messages.filter((m) => m.role === 'system').map((m) => text(m.content));
        if (config?.responseMimeType === 'application/json' || config?.responseSchema) {
            system.push('Reply with one valid JSON object only: no markdown fences, no other text.');
            if (config.responseSchema) system.push(`REQUIRED JSON SCHEMA:\n${JSON.stringify(config.responseSchema)}`);
        }
        const payload: Record<string, unknown> = {
            model: this.getModelName(config?.model),
            max_tokens: config?.max_tokens ?? 4096,
            messages: messages.filter((m) => m.role !== 'system').map((m) => {
                if (m.role === 'tool') {
                    return { role: 'user', content: [{ type: 'tool_result', tool_use_id: m.toolCallId, content: text(m.content) }] };
                }
                if (m.role === 'assistant' && m.toolCalls?.length) {
                    const said = text(m.content);
                    return {
                        role: 'assistant',
                        content: [
                            ...(said ? [{ type: 'text', text: said }] : []),
                            ...m.toolCalls.map((c) => ({ type: 'tool_use', id: c.id, name: c.name, input: c.args ?? {} })),
                        ],
                    };
                }
                return { role: m.role, content: text(m.content) };
            }),
            ...(system.length ? { system: system.join('\n\n') } : {}),
            ...(tools ? { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) } : {}),
            ...(config?.temperature !== undefined && !this.temperatureRejected ? { temperature: config.temperature } : {}),
        };
        const post = () => withTokenLimit(payload.max_tokens as number, this.tokens, (max) =>
            postLlm(this.http, '/messages', { ...payload, max_tokens: max }, this.label));
        try {
            return await post();
        } catch (error) {
            if (!(error instanceof LlmHttpError) || error.kind !== 'rejected' || !('temperature' in payload) || !/temperature/i.test(error.detail)) throw error;
            this.temperatureRejected = true;
            delete payload.temperature;
            return post();
        }
    }

    private result(data: any): AIResponse {
        const usage = data?.usage ?? {};
        return {
            content: (data?.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('').trim(),
            usage: {
                promptTokens: usage.input_tokens,
                completionTokens: usage.output_tokens,
                totalTokens: (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0),
            },
            finishReason: data?.stop_reason ?? 'stop',
        };
    }

    public async complete(messages: CanonicalMessage[], config?: AIConfig): Promise<AIResponse> {
        return this.result(await this.send(messages, config));
    }

    public async completeWithTools(messages: CanonicalMessage[], tools: ToolSchema[], config?: AIConfig): Promise<AIToolResponse> {
        const data = await this.send(messages, config, tools);
        const calls = (data?.content ?? []).filter((c: any) => c.type === 'tool_use')
            .map((c: any) => ({ id: c.id, name: c.name, args: c.input ?? {} }));
        return { ...this.result(data), functionCalls: calls.length ? calls : undefined };
    }

    public async embed(): Promise<number[]> {
        return [];
    }

    public async batchEmbed(): Promise<number[][]> {
        return [];
    }
}
