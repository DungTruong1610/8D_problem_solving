/**
 * A browser can send any JSON to a whitelisted key. These are the ways an
 * independent review turned that into an approval or into evidence.
 */

import { droppedConflict } from '../../healthcare/incidents';
import { guardClientValue } from '../clientWrite';
import { draftResultJson } from '../personInput';
import type { Observation } from '../types';

const task = (over: Record<string, unknown> = {}) => ({ id: 't1', name: 'Thay bộ lọc', assignee: 'Kỹ sư 1', status: 'Open', ...over });
const stored = (assignedActions: unknown[]) => JSON.stringify({ corrective: { assignedActions } });
const save = (value: unknown[], before: unknown[], approved = false) =>
    guardClientValue('corrective.assignedActions', value, stored(before), approved) as Record<string, unknown>[];

describe('công việc do trình duyệt gửi lên', () => {
    it('không tự thêm được tệp đính kèm làm bằng chứng', () => {
        const [saved] = save([task({ status: 'Done', attachments: [{ name: 'khong-co.pdf' }] })], [task()]);
        expect(saved.attachments).toBeUndefined();
    });

    it('tệp đính kèm đã lưu thì vẫn giữ', () => {
        const before = [task({ attachments: [{ name: 'bien-ban.pdf' }] })];
        expect(save([task({ attachments: [] })], before)[0].attachments).toEqual([{ name: 'bien-ban.pdf' }]);
    });

    it('bước đã duyệt: đổi được trạng thái và ghi chú', () => {
        expect(save([task({ status: 'Done', note: 'Đã thay' })], [task()], true)[0].status).toBe('Done');
    });

    it.each([
        ['đổi tên việc', [task({ name: 'Không làm gì' })]],
        ['đổi người phụ trách', [task({ assignee: 'Người khác' })]],
        ['bỏ yêu cầu bằng chứng', [task({ evidenceRequired: false })]],
        ['xóa việc', []],
        ['thêm việc', [task(), task({ id: 't2' })]],
    ])('bước đã duyệt: từ chối %s', (_name, value) => {
        expect(() => save(value, [task()], true)).toThrow(/chỉ đổi được trạng thái/);
    });
});

describe('kế hoạch bảo trì do trình duyệt gửi lên', () => {
    const planned = (proposals: unknown[]) => guardClientValue(
        'preventive.maintenancePlan', { proposals },
        JSON.stringify({ preventive: { maintenancePlan: { proposals: [{ id: 'p1', task: 'Gốc', status: 'Rejected', decidedBy: 'manager' }] } } }),
        false,
    ) as { proposals: Record<string, unknown>[] };

    it('không tự duyệt được đề xuất', () => {
        const [, added] = planned([{ id: 'p1' }, { id: 'p2', status: 'Approved', decidedBy: 'manager' }]).proposals;
        expect(added).toMatchObject({ status: 'Proposed', decidedBy: null });
    });

    it('đề xuất đã quyết định giữ nguyên nội dung và không bị bỏ mất', () => {
        expect(planned([{ id: 'p1', task: 'Sửa lén', status: 'Approved' }]).proposals[0]).toMatchObject({ task: 'Gốc', status: 'Rejected' });
        expect(planned([]).proposals).toHaveLength(1);
    });
});

describe('giá trị sai kiểu không được xóa dữ liệu đã lưu', () => {
    it.each([null, 'xoa', '{"proposals":[]}', {}, [null]])('danh sách việc: từ chối %j', (value) => {
        expect(() => guardClientValue('corrective.assignedActions', value, stored([task()]), true)).toThrow(/mảng/);
    });

    it.each([null, '{"proposals":[{"status":"Approved"}]}', []])('kế hoạch bảo trì: từ chối %j', (value) => {
        expect(() => guardClientValue('preventive.maintenancePlan', value, '{}', false)).toThrow(/không hợp lệ/);
    });

    it.each([
        ['trùng hẳn', [task(), task()]],
        ['chỉ khác khoảng trắng', [task(), task({ id: 't1 ' })]],
        ['mã tự điền trùng mã khai', [task({ id: 'task-1' }), task({ id: undefined })]],
    ])('hai việc không được dùng chung một mã: %s', (_name, value) => {
        expect(() => save(value, [])).toThrow(/mã riêng/);
    });
});

describe('chạy lại phân tích', () => {
    it('giữ việc đã giao và kết quả xác minh do người ghi', () => {
        const kept = { corrective: { assignedActions: [task()] }, verification: { effectiveness: { result: 'effective' } } };
        const draft = { corrective: { actions: [] }, verification: { effectiveness: { result: 'mô hình tự ghi' } } };
        const merged = JSON.parse(draftResultJson(JSON.stringify(draft), JSON.stringify(kept)));
        expect(merged.corrective.assignedActions).toHaveLength(1);
        expect(merged.verification.effectiveness.result).toBe('effective');
    });
});

describe('sửa sự cố khi các nguồn đang mâu thuẫn', () => {
    const at = (observationId: string, sourceId: string, value: string) =>
        ({ observationId, sourceId, field: 'stoppedAt', value, status: 'recorded' }) as Observation;
    const both = [at('O1', 'S1', '2026-12-20T08:15:00+07:00'), at('O2', 'S2', '2026-12-20T08:05:00+07:00')];

    it('không bỏ được một trong hai số đo', () => {
        expect(droppedConflict(both, [both[1]])).toBe('stoppedAt');
        expect(droppedConflict(both, [both[0], { ...both[1], value: '2026-12-20T08:15:00+07:00' }])).toBe('stoppedAt');
    });

    it('thêm giá trị không đọc được hoặc bỏ múi giờ không mở đường xóa', () => {
        const unreadable = [...both, at('O3', 'S3', 'khoảng tám giờ')];
        expect(droppedConflict(unreadable, [unreadable[1], unreadable[2]])).toBe('stoppedAt');
        expect(droppedConflict(both, [{ ...both[0], value: '2026-12-20T08:15:00' }, both[1]])).toBe('stoppedAt');
    });

    it('giữ đủ hai số đo thì sửa được phần khác; không mâu thuẫn thì sửa tự do', () => {
        expect(droppedConflict(both, both)).toBeNull();
        expect(droppedConflict([both[0]], [both[1]])).toBeNull();
    });
});
