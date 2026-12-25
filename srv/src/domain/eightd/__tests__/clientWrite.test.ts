/**
 * A browser can send any JSON to a whitelisted key. These are the ways an
 * independent review turned that into an approval or into evidence.
 */

import { guardClientValue } from '../clientWrite';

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
