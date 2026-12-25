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
    scoreCase,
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

describe('the answer is never an input', () => {
    it('investigation content of the open case is removed before matching', () => {
        const raw = read('library/INC-2025-0001.json');
        expect(raw.causesIshikawa ?? raw.fiveWhyChain).toBeDefined();
        const keys = Object.keys(toScorable(mapCase(raw), raw).attributes ?? {});
        expect(keys.filter((k) => /^(causesIshikawa|fiveWhyChain|actions|lessonsLearned|riskLink|isIsNot|teamAssignments)\b/.test(k))).toEqual([]);
    });
});
