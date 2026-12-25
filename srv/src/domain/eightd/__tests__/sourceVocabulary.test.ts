/**
 * Citations are resolved against the case itself: every real field passes, and
 * an index past the end or an invented name does not.
 */

import { mapCase } from '../caseMapper';
import { buildSourceVocabulary, checkSources } from '../sourceVocabulary';
import { investigatedIncident, sparseIncident } from './healthcareFixtures';

const context = mapCase(investigatedIncident());
const enrichment = { derivedFacts: ['một', 'hai'] };
const vocab = buildSourceVocabulary(context, enrichment);

describe('đường dẫn hợp lệ', () => {
    it.each([
        'header', 'header.symptomShortText', 'header.referenceNumber', 'asset.equipmentId', 'sources.S2', 'sources#2',
        'observations.O2', 'observations#1', 'timeline', 'timeline.downtimeMinutes', 'checks#1', 'rootCause',
        'rootCause.category', 'ishikawa', 'ishikawa#2', 'ishikawa.Machine', 'fiveWhy#2', 'fiveWhy#1.evidenceCitation',
        'actions.containment#1', 'actions.containment#1.status', 'team.leader', 'team.leader.partnerName', 'team.members#1',
        'risk.riskId', 'lessonsLearned.whatWorked', 'gaps', 'enrichment.derivedFacts#2',
    ])('%s giải được', (path) => {
        expect(vocab.has(path)).toBe(true);
    });
});

describe('đường dẫn bị từ chối', () => {
    it.each([
        'sources.S9', 'observations.O9', 'checks#2', 'fiveWhy#3', 'fiveWhy#0', 'actions.containment#2', 'ishikawa.Money',
        'header.sapSystem', 'header#1', 'enrichment.derivedFacts#3', 'precedents#1', 'maintenanceLog', 'nhật ký bảo trì', '',
    ])('%s không giải được', (path) => {
        expect(vocab.has(path)).toBe(false);
    });

    it('case chưa có gì thì không trích được dòng nào', () => {
        const sparse = buildSourceVocabulary(mapCase(sparseIncident()));
        for (const path of ['checks#1', 'actions.preventive#1', 'fiveWhy#1', 'enrichment.derivedFacts#1']) {
            expect(sparse.has(path)).toBe(false);
        }
        // Pointing at an empty list or a null states a fact.
        expect(sparse.has('actions.preventive')).toBe(true);
        expect(sparse.has('rootCause')).toBe(true);
    });
});

it('checkSources tách phần giải được khỏi phần không', () => {
    expect(checkSources(['asset', 'fiveWhy#2', 'fiveWhy#9', 'nhật ký'], vocab))
        .toEqual({ known: ['asset', 'fiveWhy#2'], unknown: ['fiveWhy#9', 'nhật ký'] });
});
