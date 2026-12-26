/**
 * Which model a piece of work may use, and who pays for it.
 *
 * Every signed-in request carries its own access (set in `srv/auth.ts`), and work
 * it starts in the background inherits it. Three kinds exist:
 *
 *   user    the key the person attached to their own account
 *   server  the paid key in the server's .env, for the owner's account only
 *   mock    no real model
 *
 * Work without an access gets the mock: a forgotten scope must never spend the
 * owner's money.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { getLlmProvider } from '@cnma/sap-aicore-integrate/llm';
import type { LlmProvider } from '@cnma/sap-aicore-integrate/types';
import { createMockChatProvider, resolveChatProvider, resolveEmbeddingProvider } from './providerFactory';
import { createProvider, providerPreset, type ProviderCredentials } from './providerRegistry';

export interface AiAccess {
    source: 'mock' | 'server' | 'user';
    provider: LlmProvider;
    /** What `Reports.aiProvider` records; 'mock' is shown as MOCK. */
    name: string;
    /** What people read. */
    label: string;
    /** Set when the provider has one model for every step. */
    model?: string;
    /** Only the server's provider makes vectors: one corpus, one vector space. */
    embedder?: LlmProvider;
}

interface Scope {
    resolve: () => Promise<AiAccess>;
    access?: Promise<AiAccess>;
}

const scopes = new AsyncLocalStorage<Scope>();

/** Runs `work`, and everything it starts, with this access. It is looked up on first use, once. */
export function runWithAiAccess<T>(resolve: () => Promise<AiAccess>, work: () => T): T {
    return scopes.run({ resolve }, work);
}

export async function currentAiAccess(): Promise<AiAccess> {
    const scope = scopes.getStore();
    if (scope) return scope.access ??= scope.resolve();
    // Tests plug a provider in directly. 'orchestration' is only the library's default, not a choice.
    const plugged = getLlmProvider();
    if (!plugged?.name || plugged.name === 'orchestration') return mockAiAccess();
    return { source: 'mock', provider: plugged, name: plugged.name, label: plugged.name, embedder: plugged };
}

const mockForced = () => process.env.MOCK_LLM === 'true';

export function mockAiAccess(): AiAccess {
    return { source: 'mock', provider: createMockChatProvider(), name: 'mock', label: 'MOCK' };
}

let server: AiAccess | undefined;

/** The provider in the server's .env. Only for the owner's account, startup work and scripts. */
export function serverAiAccess(): AiAccess {
    return server ??= buildServerAccess();
}

function buildServerAccess(): AiAccess {
    if (mockForced()) return mockAiAccess();
    const chat = resolveChatProvider();
    if (!chat.provider) return mockAiAccess();
    return {
        source: 'server',
        provider: chat.provider,
        name: chat.id ?? chat.provider.name,
        label: chat.label,
        model: chat.model,
        // A provider with one chat model has no embedding model configured.
        embedder: resolveEmbeddingProvider().provider ?? (chat.model ? undefined : chat.provider),
    };
}

export function userAiAccess(credentials: ProviderCredentials): AiAccess {
    if (mockForced()) return mockAiAccess();
    return {
        source: 'user',
        provider: createProvider(credentials),
        name: credentials.provider,
        label: providerPreset(credentials.provider)?.label ?? credentials.provider,
        model: credentials.model || providerPreset(credentials.provider)?.model || undefined,
    };
}
