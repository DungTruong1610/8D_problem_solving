/** Only "this is not one incident" blocks; everything else is a warning. */

import { blockingIssues, qualityIssues, validateDataset } from '../datasetValidator';
import { conflictIncident, investigatedIncident, openIncident, sparseIncident } from './healthcareFixtures';

const messages = (raw: unknown) => validateDataset(raw).map((i) => i.message).join('\n');

describe('CHẶN - không phải một hồ sơ sự cố', () => {
    it.each([
        ['null', null],
        ['chuỗi', 'x'],
        ['mảng', []],
        ['đối tượng rỗng', {}],
        ['hai bản ghi', { value: [openIncident(), sparseIncident()] }],
        ['thiếu incidentId', { symptomShortText: 'Máy dừng' }],
        ['định dạng sản xuất: notifications', { data: {}, notifications: [{}] }],
        ['định dạng sản xuất: nested_case_view', { nested_case_view: {} }],
        ['định dạng sản xuất: notificationId', { notificationId: '10048412' }],
    ])('%s', (_label, raw) => {
        expect(blockingIssues(validateDataset(raw))).toHaveLength(1);
    });
});

describe('KHÔNG chặn chỉ vì chất lượng dữ liệu', () => {
    it('case đã điều tra đầy đủ không có cảnh báo nào', () => {
        expect(validateDataset(investigatedIncident())).toEqual([]);
    });

    it.each([
        ['đang mở', openIncident()],
        ['mâu thuẫn', conflictIncident()],
        ['thiếu gần hết', sparseIncident()],
    ])('%s: cảnh báo, không chặn', (_label, raw) => {
        const issues = validateDataset(raw);
        expect(blockingIssues(issues)).toEqual([]);
        expect(qualityIssues(issues).length).toBeGreaterThan(0);
    });

    it('cảnh báo gắn mã sự cố và nói rõ thiếu gì', () => {
        const issues = validateDataset(sparseIncident());
        expect(issues.every((i) => i.message.startsWith('SC-2026-0003: '))).toBe(true);
        expect(messages(sparseIncident())).toContain('Không có nhật ký thiết bị.');
        expect(messages(conflictIncident())).toContain('Mâu thuẫn');
    });

    it('phiên bản lược đồ lạ chỉ là cảnh báo', () => {
        const issues = validateDataset({ ...openIncident(), schemaVersion: 'hc-9' });
        expect(issues.some((i) => i.constraintId === 'SCHEMA-VERSION' && !i.blocking)).toBe(true);
    });
});
