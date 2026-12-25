import { mapCase } from '../eightd/caseMapper';
import { buildIncidentPayload, type IncidentRow } from '../incidentPayload';

const incident = (extra: Partial<IncidentRow> = {}): IncidentRow => ({
    incidentId: 'SC-2026-0001', status: 'Open', symptomShortText: '  Máy dừng giữa mẻ  ', equipmentId: 'XN-SH-01',
    departmentName: 'Khoa Xét nghiệm', affectedCount: '12', responsibleRole: 'Trưởng khoa Xét nghiệm', ...extra,
});

describe('buildIncidentPayload', () => {
    it('giá trị trống là null, không điền mặc định', () => {
        const payload = buildIncidentPayload({ incidentId: 'SC-1', equipmentId: '   ' });
        expect(payload.equipment).toEqual({ equipmentId: null, name: null, equipmentClass: null, model: null, location: null });
        expect(payload.operationalImpact?.affectedCount).toBeNull();
        expect(payload.foundDate).toBeNull();
        expect(payload).toMatchObject({ schemaVersion: 'hc-1', sources: [], observations: [], checks: [] });
    });

    it('cắt khoảng trắng và đổi số dạng chuỗi', () => {
        const payload = buildIncidentPayload(incident({ affectedCount: '12,5' }), [], [], [], 'Bệnh viện Mẫu');
        expect(payload.symptomShortText).toBe('Máy dừng giữa mẻ');
        expect(payload.operationalImpact?.affectedCount).toBe(12.5);
        expect(payload.hospital?.name).toBe('Bệnh viện Mẫu');
        expect(payload.responsibility?.departmentRep).toBe('Trưởng khoa Xét nghiệm');
    });

    it.each([['Open', 'In Process'], ['Investigating', 'In Process'], ['Completed', 'Completed']])('trạng thái %s thành %s', (status, expected) => {
        expect(buildIncidentPayload(incident({ status })).recordStatus).toBe(expected);
    });

    it('xếp nguồn, quan sát, mục kiểm tra theo thứ tự và bỏ dòng kiểm tra không tên', () => {
        const payload = buildIncidentPayload(
            incident(),
            [{ sourceId: 'S10', text: 'b' }, { sourceId: 'S2', text: 'a' }],
            [{ observationId: 'O2', sourceId: 'S2', field: 'restoredAt', value: '2026-03-10T08:47:00+07:00' },
                { observationId: 'O1', sourceId: 'S2', field: 'stoppedAt', value: '2026-03-10T08:05:00+07:00' }],
            [{ lineNo: 2, checkItem: 'B' }, { lineNo: 3, checkItem: ' ' }, { lineNo: 1, checkItem: 'A', lowerLimit: '1.2' }],
        );
        expect(payload.sources!.map((s) => s.sourceId)).toEqual(['S2', 'S10']);
        expect(payload.observations!.map((o) => o.observationId)).toEqual(['O1', 'O2']);
        expect(payload.checks!.map((c) => [c.checkItem, c.lowerLimit])).toEqual([['A', 1.2], ['B', null]]);
    });

    it('đi thẳng vào mapCase, thời gian ngừng tính từ quan sát', () => {
        const context = mapCase(buildIncidentPayload(
            incident(),
            [{ sourceId: 'S1', kind: 'device-log', text: 'log' }],
            [{ observationId: 'O1', sourceId: 'S1', field: 'stoppedAt', value: '2026-03-10T08:05:00+07:00' },
                { observationId: 'O2', sourceId: 'S1', field: 'restoredAt', value: '2026-03-10T08:47:00+07:00' }],
        ));
        expect(context.timeline.downtimeMinutes).toBe(42);
        expect(context.asset.equipmentId).toBe('XN-SH-01');
    });
});
