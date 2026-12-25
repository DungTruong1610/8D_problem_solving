/**
 * Headings shared by the prompt builders and the mock provider, which reads the
 * case back from the prompt instead of being handed anything a real model would
 * not get.
 */
export const SECTION = {
    caseContext: '## CASE CONTEXT',
    blindEvidence: '## BẰNG CHỨNG',
    targetDiscipline: '## TARGET DISCIPLINE:',
    precedents: '## TIỀN LỆ',
} as const;

/** A JSON block is always one line: `JSON.stringify` escapes newlines. */
export function jsonBlock(value: unknown): string {
    return ['```json', JSON.stringify(value), '```'].join('\n');
}

export function readJsonBlock<T>(prompt: string, heading: string): T | null {
    const start = prompt.indexOf(`${heading}\n`);
    if (start < 0) return null;
    const match = prompt.slice(start).match(/```json\n(.*)\n```/);
    if (!match) return null;
    try {
        return JSON.parse(match[1]) as T;
    } catch {
        return null;
    }
}
