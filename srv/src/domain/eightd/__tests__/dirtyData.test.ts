/** Hand-typed, half-filled data goes through the gate and becomes gaps, not guesses. */

import { auditBlindEvidence, buildBlindEvidence } from '../blindEvidence';
import { mapCase } from '../caseMapper';
import { blockingIssues, validateDataset } from '../datasetValidator';
import type { IncidentPayload } from '../types';
import { investigatedIncident } from './healthcareFixtures';

function dirty(): IncidentPayload {
    const incident = investigatedIncident() as unknown as Record<string, any>;
    incident.incidentId = '  SC-2025-0042  ';
    incident.severity = 'high ';
    incident.foundDate = '10/03/2026';
    incident.completionDate = '-';
    incident.errorCode = 'N/A';
    incident.referenceNumber = '   ';
    incident.equipment.equipmentId = ' xn-sh-01 ';
    incident.equipment.model = 'null';
    incident.operationalImpact.affectedCount = '37';
    incident.checks = [{ checkItem: ' Áp suất kim hút ', reading: '0,8', lowerLimit: '1,2', upperLimit: '1,6', uom: 'bar', result: '' }];
    incident.teamAssignments = [];
    incident.riskLink = { riskId: '-' };
    return incident as unknown as IncidentPayload;
}

describe('dữ liệu bẩn', () => {
    const context = mapCase(dirty());
    const clean = mapCase(investigatedIncident());

    it('đi qua được cổng vào', () => {
        expect(blockingIssues(validateDataset(dirty()))).toEqual([]);
    });

    it('cắt khoảng trắng, đổi ngày về ISO, nhận dấu phẩy thập phân', () => {
        expect(context.incidentId).toBe('SC-2025-0042');
        expect(context.header).toMatchObject({ severity: 'High', foundDate: '2026-03-10', affectedCount: 37 });
        expect(context.checks[0]).toMatchObject({ checkItem: 'Áp suất kim hút', lowerLimit: 1.2, upperLimit: 1.6, outOfLimit: true, result: null });
    });

    it('mã thiết bị khác hoa thường không bị coi là thiết bị khác', () => {
        expect(context.gaps.join('\n')).not.toContain('khác mã của sự cố');
    });

    it('ô trống kiểu người nhập được quy về trống, không lọt vào báo cáo', () => {
        expect(context.header.completionDate).toBeNull();
        expect(context.header.referenceNumber).toBeNull();
        expect(context.asset.errorCode).toBe('');
        expect(context.asset.equipmentModel).toBe('');
        expect(context.risk).toBeNull();
    });

    it('báo nhiều khoảng trống hơn bản sạch', () => {
        expect(context.gaps.length).toBeGreaterThan(clean.gaps.length);
    });

    it('vẫn dựng được bằng chứng mù và không rò đáp án', () => {
        const evidence = buildBlindEvidence(context);
        expect(evidence.sources).toHaveLength(2);
        expect(auditBlindEvidence(evidence, context)).toEqual([]);
    });
});
