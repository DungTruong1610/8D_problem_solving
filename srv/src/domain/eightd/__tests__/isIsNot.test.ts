import { computeIsIsNot } from '../isIsNot';
import type { HistoricalCheck } from '../types';

const ITEM = 'Áp suất kim hút';
const records = (rows: Array<[string, boolean]>): HistoricalCheck[] =>
    rows.map(([equipmentId, conforming], i) => ({ recordId: `R-${i + 1}`, equipmentId, checkItem: ITEM, conforming }));

describe('computeIsIsNot', () => {
    const contrast = records([
        ['XN-SH-01', false], ['XN-SH-01', false], ['XN-SH-01', false],
        ['XN-SH-02', true], ['XN-SH-02', true], ['XN-SH-02', true],
    ]);

    it('nêu IS và IS NOT khi độ tương phản đủ lớn (>= 25%)', () => {
        const result = computeIsIsNot(contrast, ITEM);
        expect(result.applicable).toBe(true);
        expect(result.is?.[0]).toContain('XN-SH-01 (100%');
        expect(result.isNot?.[0]).toContain('XN-SH-02 (0%');
        expect(result.isIsNotBasis).toContain('chưa phải kết luận về nguyên nhân');
        expect(result.recordIds).toEqual(['R-1', 'R-2', 'R-3', 'R-4', 'R-5', 'R-6']);
    });

    it.each([
        ['không có mục kiểm tra', contrast, '', 'chưa có mục kiểm tra đo được'],
        ['không có lịch sử', [], ITEM, 'chưa có lịch sử kiểm tra'],
        ['không có lịch sử cho mục này', contrast, 'Nhiệt độ', 'cho mục "Nhiệt độ"'],
        ['chỉ một thiết bị', records([['XN-SH-01', false], ['XN-SH-01', true]]), ITEM, 'ít nhất hai thiết bị'],
        ['tương phản thấp', records([['A', false], ['A', true], ['B', false], ['B', true]]), ITEM, 'Không có khác biệt đáng kể'],
    ])('không áp dụng: %s', (_label, rows, item, reason) => {
        const result = computeIsIsNot(rows, item);
        expect(result.applicable).toBe(false);
        expect(result.reason).toContain(reason);
    });
});
