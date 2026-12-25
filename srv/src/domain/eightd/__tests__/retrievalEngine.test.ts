/**
 * Nhãn engine tìm tiền lệ, và việc nó đi qua được lưu-đọc.
 *
 * Thứ cần giữ: màn hình phải nói đúng engine đã chạy, phân biệt "không cấu hình
 * ngữ nghĩa" với "không nhúng được", và dữ liệu không có trường này thì nói
 * "không biết" chứ không đoán.
 */

import { engineLabel, makeEngineInfo, readEngineInfo } from '../../../../../shared/retrieval-engine';
import { NO_PRECEDENT_REASON, normalizePrecedents } from '../../../../../shared/precedent-shape';

describe('engineLabel', () => {
    it('chấm điểm theo cấu hình — không phải dự phòng', () => {
        expect(engineLabel({ engine: 'scoring', semantic: 'not-configured', fallbackReason: null })).toBe('So khớp theo thuộc tính');
        expect(engineLabel({ engine: 'scoring', semantic: 'used', fallbackReason: null })).toBe('So khớp theo thuộc tính và ngữ nghĩa');
    });

    it('không nhúng được thì nói rõ là không có so khớp ngữ nghĩa', () => {
        expect(engineLabel({ engine: 'scoring', semantic: 'unavailable', fallbackReason: 'thiếu khóa embedding' }))
            .toBe('So khớp theo thuộc tính (không có so khớp ngữ nghĩa)');
    });

    it('không chạy gì', () => {
        expect(engineLabel({ engine: 'none', semantic: 'n/a', fallbackReason: 'lỗi' })).toBe('Chưa tìm được tiền lệ');
    });
});

describe('readEngineInfo', () => {
    it('đọc lại đúng thứ đã ghi', () => {
        const info = makeEngineInfo({ engine: 'scoring', semantic: 'unavailable', fallbackReason: 'x' });
        expect(readEngineInfo(JSON.parse(JSON.stringify(info)))).toEqual(info);
    });

    it('dữ liệu cũ / rác thì null — không đoán', () => {
        expect(readEngineInfo(undefined)).toBeNull();
        expect(readEngineInfo({ engine: 'quantum', semantic: 'used' })).toBeNull();
    });
});

describe('normalizePrecedents — engine và lý do cụ thể', () => {
    it('mang engine theo', () => {
        const engine = makeEngineInfo({ engine: 'scoring', semantic: 'used', fallbackReason: null });
        expect(normalizePrecedents({ union: [], byStep: {}, engine }).engine).toEqual(engine);
    });

    it('không có engine (dữ liệu cũ) thì null', () => {
        expect(normalizePrecedents({ union: [], byStep: {} }).engine).toBeNull();
    });

    it('rỗng thì dùng lý do CỦA ENGINE, ưu tiên D4, thay vì câu chung', () => {
        const out = normalizePrecedents({
            union: [],
            byStep: {
                D1: { precedents: [], reason: 'D1 reason' },
                D4: { precedents: [], reason: 'No past case scores at least 3 of 16 (21 candidates).' },
            },
        });
        expect(out.reason).toBe('No past case scores at least 3 of 16 (21 candidates).');
    });

    it('không bước nào có lý do thì mới dùng câu chung', () => {
        expect(normalizePrecedents({ union: [], byStep: { D1: { precedents: [] } } }).reason).toBe(NO_PRECEDENT_REASON);
    });
});
