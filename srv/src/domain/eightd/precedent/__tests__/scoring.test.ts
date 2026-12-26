/**
 * The similarity formula, computed by hand once: errorCode 4, equipmentClass 2,
 * equipmentModel 2, incidentType 2, symptom 3, department 1 = 14, threshold 6.
 * The last block runs it on the shipped seed data, because a formula that finds
 * nothing (or everything) there is useless however it behaves on fixtures.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
    explainScore,
    normalizeId,
    isSameFailure, scoreCase,
    sharedKeywordCount,
    tokenizeText,
    type Criterion,
    type ScorableCase,
} from '../scoring';
import { DEFAULT_CRITERIA, DEFAULT_RETRIEVAL_SETTINGS } from '../defaults';
import { toScorable } from '../findPrecedents';
import { mapCase } from '../../caseMapper';

/** The rule criteria only; the semantic one has its own test file. */
const CRITERIA: Criterion[] = DEFAULT_CRITERIA.filter((c) => c.matchType !== 'cosine').map((c) => ({ ...c }));
const MIN = DEFAULT_RETRIEVAL_SETTINGS.minScore;

const CURRENT: ScorableCase = {
    incidentId: 'INC-OPEN',
    departmentId: 'LAB-BIO',
    incidentTypeCode: 'EQ-DOWNTIME',
    errorCode: 'E-PMP-12',
    equipmentClass: 'chemistry-analyzer',
    equipmentModel: 'CA-800 (giả lập)',
    symptomShortText: 'Máy sinh hóa ngừng giữa ca, áp suất bơm rửa thấp',
};
const candidate = (over: Partial<ScorableCase> = {}): ScorableCase => ({ incidentId: 'INC-OTHER', ...over });
const score = (over: Partial<ScorableCase>) => scoreCase(CURRENT, candidate(over), CRITERIA).score;

describe('tokenizeText', () => {
    it('keeps Vietnamese words whole and ignores punctuation, order and case', () => {
        expect(tokenizeText('Áp suất bơm rửa THẤP!')).toBe(tokenizeText('thấp, rửa bơm suất áp'));
        expect(tokenizeText('Áp suất bơm rửa thấp')).toContain('suất');
    });

    it('removes duplicates and never yields an empty token', () => {
        expect(tokenizeText('bơm bơm')).toBe('bơm');
        expect(tokenizeText('')).toBe('');
        expect(tokenizeText(null)).toBe('');
    });

    it('treats composed and decomposed accents as the same word', () => {
        expect(tokenizeText('rửa'.normalize('NFD'))).toBe(tokenizeText('rửa'.normalize('NFC')));
    });
});

describe('small helpers', () => {
    it('counts shared tokens; empty never matches empty', () => {
        expect(sharedKeywordCount('bơm rửa thấp', 'bơm mẫu')).toBe(1);
        expect(sharedKeywordCount('', '')).toBe(0);
    });

    it.each([['  lab-a01 ', 'LAB-A01'], [null, '']])('normalizeId %s → %s', (input, expected) => {
        expect(normalizeId(input)).toBe(expected);
    });
});

describe('scoreCase, by hand', () => {
    it('everything equal is 14 of 14', () => {
        const r = scoreCase(CURRENT, candidate({ ...CURRENT, incidentId: 'INC-OTHER' }), CRITERIA);
        expect([r.score, r.maxScore]).toEqual([14, 14]);
    });

    it('same error code, class and model is 8', () => {
        expect(score({ errorCode: 'e-pmp-12 ', equipmentClass: 'chemistry-analyzer', equipmentModel: 'CA-800 (giả lập)' })).toBe(8);
    });

    it('same class and department only stays under the threshold', () => {
        expect(score({ equipmentClass: 'chemistry-analyzer', departmentId: 'LAB-BIO' })).toBe(3);
        expect(3).toBeLessThan(MIN);
    });

    it('the symptom needs two shared words, not one', () => {
        expect(score({ symptomShortText: 'Bơm mẫu kêu to' })).toBe(0);
        expect(score({ symptomShortText: 'Cảnh báo áp suất bơm' })).toBe(3);
    });

    it('two cases that both miss a value do not match on it', () => {
        expect(scoreCase(candidate(), candidate(), CRITERIA).score).toBe(0);
    });

    it('the configured weight drives the score, and disabling a criterion lowers the maximum', () => {
        const heavier = CRITERIA.map((c) => (c.criterionKey === 'errorCode' ? { ...c, weight: 10 } : c));
        expect(scoreCase(CURRENT, candidate({ errorCode: 'E-PMP-12' }), heavier).score).toBe(10);
        const without = CRITERIA.map((c) => (c.criterionKey === 'errorCode' ? { ...c, enabled: false } : c));
        expect(scoreCase(CURRENT, candidate({ errorCode: 'E-PMP-12' }), without)).toMatchObject({ score: 0, maxScore: 10 });
    });

    it('the explanation names what matched, or says nothing did', () => {
        const hit = scoreCase(CURRENT, candidate({ errorCode: 'E-PMP-12' }), CRITERIA);
        expect(explainScore(hit)).toContain('E-PMP-12');
        expect(explainScore(scoreCase(CURRENT, candidate(), CRITERIA))).toContain('không tiêu chí nào khớp');
    });
});

const DATA = path.resolve(__dirname, '../../../../../../data/healthcare');
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8'));
const scorable = (file: string) => toScorable(mapCase(read(file)), read(file));
const library = fs.readdirSync(path.join(DATA, 'library')).map((f) => scorable(`library/${f}`));
const ranked = (open: ScorableCase) => library
    .filter((c) => c.incidentId !== open.incidentId)
    .map((c) => scoreCase(open, c, CRITERIA).score)
    .sort((a, b) => b - a);

describe('shipped seed data', () => {
    it.each(['demo/demo-a.json', 'demo/demo-b.json'])('%s has a qualifying precedent, and not every case qualifies', (file) => {
        const scores = ranked(scorable(file));
        expect(scores[0]).toBeGreaterThanOrEqual(MIN);
        expect(scores.filter((s) => s >= MIN).length).toBeLessThan(library.length / 2);
    });

    it('demo C (new equipment, no history) has none, so nothing is invented', () => {
        expect(ranked(scorable('demo/demo-c.json'))[0]).toBeLessThan(MIN);
    });
});

// Relevance was graded on 26/12/2026 without seeing the scores (evidence/live-ai/precedent-recall.json).
// The rule below was chosen on this same set, so it guards against regressions; it is not an independent measurement.
describe('suggestions on the 14 graded incidents', () => {
    const [head, ...lines] = fs.readFileSync(path.resolve(DATA, '../../db/data/cnma.proresolve-Incidents.csv'), 'utf8')
        .trim().split(/\r?\n/).map((l) => l.split(';'));
    const incidents = lines.map((l) => Object.fromEntries(head.map((h, i) => [h, l[i]])) as unknown as ScorableCase);
    const graded: { incidentId: string; relevantCases: string[] }[] = JSON.parse(fs.readFileSync(
        path.resolve(DATA, '../../docs/vnpt-healthcare/evidence/live-ai/precedent-recall.json'), 'utf8')).rows;
    const shown = (open: ScorableCase) => library
        .map((c) => ({ id: c.incidentId, result: scoreCase(open, c, CRITERIA) }))
        .filter(({ result }) => result.score >= MIN && isSameFailure(open, result))
        .sort((a, b) => b.result.score - a.result.score)
        .slice(0, 3)
        .map((x) => x.id);
    const rows = graded.map((g) => ({ ...g, top: shown(incidents.find((i) => i.incidentId === g.incidentId)!) }));

    it('stays silent for the two incidents without a relevant case', () => {
        expect(rows.filter((r) => !r.relevantCases.length).map((r) => [r.incidentId, r.top]))
            .toEqual([['INC-2026-0003', []], ['INC-2026-0012', []]]);
    });

    it('at least 85% of what it shows is relevant, and recall@3 stays above 80%', () => {
        const good = (r: (typeof rows)[number]) => r.top.filter((id) => r.relevantCases.includes(id)).length;
        const withCase = rows.filter((r) => r.relevantCases.length);
        const precision = rows.reduce((n, r) => n + good(r), 0) / rows.reduce((n, r) => n + r.top.length, 0);
        const recall = withCase.reduce((n, r) => n + good(r) / Math.min(3, r.relevantCases.length), 0) / withCase.length;
        expect(precision).toBeGreaterThanOrEqual(0.85);
        expect(recall).toBeGreaterThanOrEqual(0.8);
    });
});

describe('what counts as the same failure', () => {
    const blood = { equipmentClass: 'coagulation-analyzer', equipmentName: 'Máy đông máu C01', equipmentId: 'COA-C01' };

    it('words of the equipment name are not a symptom', () => {
        const open = candidate({ ...blood, symptomShortText: 'Máy đông máu C01 quá nhiệt' });
        const other = candidate({ ...blood, symptomShortText: 'Máy đông máu C01 kẹt kim hút' });
        expect(scoreCase(open, other, CRITERIA).breakdown.find((b) => b.criterionKey === 'symptom')?.points).toBe(0);
    });

    it('the same machine without the same code or symptom is not one', () => {
        const machine = { ...blood, equipmentModel: 'X', incidentTypeCode: 'T', departmentId: 'D' };
        const open = candidate({ ...machine, symptomShortText: 'quá nhiệt cuối ca' });
        const result = scoreCase(open, candidate(machine), CRITERIA);
        expect(result.score).toBeGreaterThanOrEqual(MIN);
        expect(isSameFailure(open, result)).toBe(false);
    });

    it('a shared symptom is enough when no code was reported', () => {
        const open = candidate({ ...blood, symptomShortText: 'nóng cháy cuối ca' });
        expect(isSameFailure(open, scoreCase(open, candidate({ ...blood, symptomShortText: 'nóng cháy' }), CRITERIA))).toBe(true);
    });

    it('the same code on another kind of equipment is not one', () => {
        const open = candidate({ equipmentClass: 'incubator', errorCode: 'E-TEMP-HI' });
        const other = candidate({ equipmentClass: 'refrigerator', errorCode: 'E-TEMP-HI' });
        expect(isSameFailure(open, scoreCase(open, other, CRITERIA))).toBe(false);
    });

    it('a profile without those criteria keeps its own threshold only', () => {
        const only = CRITERIA.filter((c) => c.criterionKey === 'department');
        const open = candidate({ departmentId: 'LAB' });
        expect(isSameFailure(open, scoreCase(open, candidate({ departmentId: 'LAB' }), only))).toBe(true);
    });
});

describe('the answer is never an input', () => {
    it('investigation content of the open case is removed before matching', () => {
        const raw = read('library/INC-2025-0001.json');
        expect(raw.causesIshikawa ?? raw.fiveWhyChain).toBeDefined();
        const keys = Object.keys(toScorable(mapCase(raw), raw).attributes ?? {});
        expect(keys.filter((k) => /^(causesIshikawa|fiveWhyChain|actions|lessonsLearned|riskLink|isIsNot|teamAssignments)\b/.test(k))).toEqual([]);
    });
});
