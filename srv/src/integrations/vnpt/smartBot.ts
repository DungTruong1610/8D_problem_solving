/**
 * Looking up hospital procedures. VNPT publishes no SmartBot API document, so
 * there is no live call: mock mode searches the local procedure files by
 * keyword and quotes them, and live mode says the service is unavailable.
 */

import { readdirSync, readFileSync } from 'fs';
import path from 'path';
import { sharedKeywordCount, tokenizeText } from '../../domain/eightd/precedent/scoring';
import { vnptMode } from './client';
import type { SopAnswer } from './types';

const SOP_DIR = path.resolve(__dirname, '../../../../data/healthcare/sop');
const MIN_SHARED_WORDS = 2;

interface Section { title: string; section: string; excerpt: string }

export function loadSections(dir: string = SOP_DIR): Section[] {
    let files: string[];
    try {
        files = readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
    } catch {
        return [];
    }
    return files.flatMap((file) => {
        const [head, ...parts] = readFileSync(path.join(dir, file), 'utf8').split(/\r?\n## /);
        const title = head.match(/^# (.+)$/m)?.[1]?.trim() ?? file;
        return parts.map((part) => {
            const [section, ...body] = part.split(/\r?\n/);
            return { title, section: section.trim(), excerpt: body.join('\n').trim().slice(0, 600) };
        });
    });
}

export function askSop(
    question: string,
    options: { env?: Record<string, string | undefined>; dir?: string } = {},
): SopAnswer {
    if (vnptMode(options.env) !== 'mock') {
        return { mode: 'unavailable', answer: 'Trợ lý quy trình (VNPT SmartBot) chưa được tích hợp. Hãy mở tài liệu quy trình.', citations: [] };
    }
    const asked = tokenizeText(question);
    const citations = loadSections(options.dir)
        .map((s) => ({ s, score: sharedKeywordCount(asked, tokenizeText(`${s.section} ${s.excerpt}`)) }))
        .filter((x) => x.score >= MIN_SHARED_WORDS)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map((x) => x.s);
    return {
        mode: 'mock',
        answer: citations.length
            ? 'MOCK: tìm theo từ khóa trong tài liệu quy trình giả lập (chưa dùng VNPT SmartBot). Xem các đoạn trích bên dưới.'
            : 'MOCK: không tìm thấy đoạn quy trình phù hợp với câu hỏi.',
        citations,
    };
}
