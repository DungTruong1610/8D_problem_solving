import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Axios } from 'axios';
import { OpenAICompatibleLlmProvider } from '../openAiCompatibleProvider';

/** What the provider really puts on the wire for one call. */
async function payloadFor(model: string): Promise<Record<string, unknown>> {
    let body: Record<string, unknown> = {};
    const server = createServer((req, res) => {
        let raw = '';
        req.on('data', (chunk) => { raw += chunk; });
        req.on('end', () => {
            body = JSON.parse(raw);
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ choices: [{ message: { content: '{}' }, finish_reason: 'stop' }] }));
        });
    });
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    try {
        const { port } = server.address() as AddressInfo;
        const provider = new OpenAICompatibleLlmProvider({ baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: 'test', model });
        await provider.complete([{ role: 'user', content: 'x' }], { temperature: 0, max_tokens: 50 } as never);
        return body;
    } finally {
        server.close();
    }
}

describe('OpenAICompatibleLlmProvider request parameters', () => {
    it('sends what GPT-5 and later accept: max_completion_tokens and no temperature', async () => {
        const body = await payloadFor('gpt-6.1-terra');
        expect(body).toMatchObject({ model: 'gpt-6.1-terra', max_completion_tokens: 50 });
        expect(body).not.toHaveProperty('max_tokens');
        expect(body).not.toHaveProperty('temperature');
    });

    it('keeps max_tokens and temperature for other compatible servers', async () => {
        const body = await payloadFor('qwen2.5:3b');
        expect(body).toMatchObject({ temperature: 0, max_tokens: 50 });
        expect(body).not.toHaveProperty('max_completion_tokens');
    });

    it('is not recorded as local when the endpoint is remote', () => {
        expect(new OpenAICompatibleLlmProvider({ baseUrl: 'https://api.openai.com/v1' }).name).toBe('openai-compatible');
        expect(new OpenAICompatibleLlmProvider({ baseUrl: 'http://localhost:11434/v1' }).name).toBe('local-openai-compatible');
    });

    it('sends no case text to /embeddings when embeddings are switched off', async () => {
        const post = jest.spyOn(Axios.prototype, 'request').mockRejectedValue(new Error('must not be called'));
        process.env.EMBEDDINGS_DISABLED = 'true';
        try {
            const provider = new OpenAICompatibleLlmProvider({ baseUrl: 'https://api.openai.com/v1', model: 'gpt-6.1-terra' });
            expect((await provider.embed('nội dung sự cố')).every((x) => x === 0)).toBe(true);
            expect(post).not.toHaveBeenCalled();
        } finally {
            delete process.env.EMBEDDINGS_DISABLED;
            post.mockRestore();
        }
    });
});
