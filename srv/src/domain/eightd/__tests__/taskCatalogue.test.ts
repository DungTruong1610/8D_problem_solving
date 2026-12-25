/**
 * `classifyTaskCode` — bộ luật gán mã tác vụ cho một hành động 8D.
 *
 * Kết quả trở thành một cột được đếm, nên một mã sai không hiện thành lỗi mà
 * thành một câu trả lời tự tin và sai.
 */

import {
    TASK_CODES,
    TASK_CODE_GROUPS,
    classifyTaskCode,
    taskCodeGroupOf,
    taskCodeTextOf,
} from '../../../../../shared/task-catalogue';

const code = (text: string) => classifyTaskCode(text)?.taskCode ?? null;

describe('danh mục', () => {
    it('mã không trùng nhau và mọi mã thuộc một nhóm có thật', () => {
        expect(new Set(TASK_CODES.map((t) => t.key)).size).toBe(TASK_CODES.length);
        const groups = new Set(TASK_CODE_GROUPS.map((g) => g.key));
        for (const t of TASK_CODES) expect(groups.has(t.codeGroup)).toBe(true);
    });

    it('mọi nhóm có ít nhất một mã', () => {
        const used = new Set(TASK_CODES.map((t) => t.codeGroup));
        for (const g of TASK_CODE_GROUPS) expect(used.has(g.key)).toBe(true);
    });

    it('tra ngược được nhóm và mô tả của một mã', () => {
        expect(taskCodeGroupOf('TSK-3010')).toBe('HC-EQP');
        expect(taskCodeTextOf('tsk-3010')).toBe('Thay thế linh kiện, phụ kiện');
        expect(taskCodeGroupOf('TSK-9999')).toBeNull();
        expect(taskCodeTextOf(null)).toBeNull();
    });
});

describe('classifyTaskCode', () => {
    it.each([
        ['Treo nhãn tạm ngừng máy sinh hóa A01 và chuyển mẫu sang máy dự phòng', 'TSK-1010'],
        ['Chuyển mẫu sang máy dự phòng theo quy trình', 'TSK-1020'],
        ['Rà soát kết quả trả trong khoảng thời gian bị ảnh hưởng', 'TSK-1030'],
        ['Thay ống bơm rửa rồi chạy nội kiểm', 'TSK-3010'],
        ['Đề xuất: đo áp suất bơm rửa trước khi kết luận', 'TSK-2010'],
        ['Chạy nội kiểm hai mức sau khi can thiệp', 'TSK-2020'],
        ['Thêm điểm kiểm tra áp suất bơm vào bảng kiểm hằng ngày', 'TSK-7010'],
        ['Đưa thay ống bơm vào kế hoạch bảo trì định kỳ', 'TSK-7020'],
        ['Lắp cảm biến cảnh báo nhiệt độ cho tủ lạnh', 'TSK-7030'],
        ['Cập nhật quy trình vận hành máy ly tâm', 'TSK-4010'],
        ['Thay đổi hướng dẫn pha thuốc thử', 'TSK-4010'],
        ['Cách ly lô thuốc thử nghi ngờ', 'TSK-5020'],
        ['Yêu cầu nhà cung cấp kiểm tra cụm bơm', 'TSK-5010'],
        ['Đào tạo lại thao tác rửa đầu kim cho ca trực', 'TSK-6010'],
    ])('%s → %s', (text, expected) => {
        expect(code(text)).toBe(expected);
    });

    it('nhận cả văn bản dạng NFD (dấu tổ hợp)', () => {
        expect(code('Kiểm tra bơm'.normalize('NFD'))).toBe('TSK-2010');
    });

    it.each([null, undefined, '', '   ', 42, {}, 'Chờ họp khoa', 'TBD'])('không đoán: %p', (raw) => {
        expect(classifyTaskCode(raw)).toBeNull();
    });

    it('mã trả về luôn kèm đúng nhóm của nó', () => {
        const hit = classifyTaskCode('Vệ sinh bộ lọc nước');
        expect(hit).toEqual({ taskCode: 'TSK-3020', taskCodeGroup: 'HC-EQP' });
        expect(taskCodeGroupOf(hit!.taskCode)).toBe(hit!.taskCodeGroup);
    });
});
