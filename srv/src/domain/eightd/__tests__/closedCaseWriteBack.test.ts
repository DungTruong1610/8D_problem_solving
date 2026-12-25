/**
 * What a case closed at D8 teaches the library. The analysis snapshot is the base
 * and each D-step's final result is laid over it; a step that says nothing must
 * leave the base alone, and only a person can name the root cause.
 */

import { buildClosedCaseContext } from '../precedent/closedCaseWriteBack';
import { mapCase } from '../caseMapper';
import type { CaseContext } from '../types';
import { investigatedIncident, openIncident } from './healthcareFixtures';

const baseContext = (): CaseContext => mapCase(investigatedIncident());

const d = (code: string, result: unknown) => ({ code, resultJson: JSON.stringify(result) });

describe('buildClosedCaseContext — bước D không nói gì thì giữ nguyên bản nền', () => {
    it('không có discipline nào thì trả về đúng bối cảnh lúc phân tích', () => {
        const base = baseContext();
        const ctx = buildClosedCaseContext(base, []);

        expect(ctx.header.symptomShortText).toBe(base.header.symptomShortText);
        expect(ctx.actions).toEqual(base.actions);
        expect(ctx.team).toEqual(base.team);
        expect(ctx.rootCause?.category).toBe('Machine');
    });

    it('không sửa đối tượng nền — người gọi còn dùng nó để ghi Reports', () => {
        const base = baseContext();
        const before = JSON.stringify(base);
        buildClosedCaseContext(base, [
            d('D2', { problem: { statement: 'Phát biểu vấn đề đã viết lại' } }),
            d('D5', { corrective: { actions: [{ action: 'Thay màng lọc' }] } }),
        ]);
        expect(JSON.stringify(base)).toBe(before);
    });

    it('JSON hỏng ở một bước và mảng rỗng không xóa dữ liệu nền', () => {
        const base = baseContext();
        const ctx = buildClosedCaseContext(base, [
            { code: 'D4', resultJson: '{ not json' },
            d('D1', { team: { assignedRoster: [] } }),
            d('D3', { containment: { actions: [], assignedActions: [] } }),
        ]);
        expect(ctx.rootCause?.category).toBe('Machine');
        expect(ctx.actions.containment).toEqual(base.actions.containment);
    });
});

describe('D1 / D2 — nhóm và phát biểu vấn đề đã chốt', () => {
    it('lấy nhóm người dùng chốt, tách trưởng nhóm, bỏ dòng thiếu mã', () => {
        const ctx = buildClosedCaseContext(baseContext(), [
            d('D1', {
                team: {
                    assignedRoster: [
                        { partnerId: 'HC-02', partnerName: 'Kỹ sư thiết bị 2', partnerRole: '8D Team Member' },
                        { partnerId: 'HC-01', partnerName: 'Kỹ sư thiết bị 1', partnerRole: '8D Team Leader' },
                        { partnerRole: '8D Team Member' },
                    ],
                },
            }),
        ]);
        expect(ctx.team.leader?.partnerId).toBe('HC-01');
        expect(ctx.team.members.map((m) => m.partnerId)).toEqual(['HC-02']);
        expect(ctx.header.teamSize).toBe(2);
    });

    it('không có ai mang vai trò trưởng nhóm thì không tự phong', () => {
        const ctx = buildClosedCaseContext(baseContext(), [
            d('D1', { team: { assignedRoster: [{ partnerId: 'HC-02', partnerRole: '8D Team Member' }] } }),
        ]);
        expect(ctx.team.leader).toBeNull();
        expect(ctx.team.members).toHaveLength(1);
    });

    it('bản người sửa thắng bản AI viết, Is / Is-Not thành chuỗi kèm căn cứ', () => {
        const ctx = buildClosedCaseContext(baseContext(), [
            d('D2', {
                problem: {
                    statement: 'AI viết câu này',
                    statementOverride: 'Kỹ sư viết lại',
                    is: ['Máy XN-SH-01', 'Ca sáng'],
                    isNot: ['Máy dự phòng'],
                    isIsNotBasis: 'Đối chiếu nhật ký hai máy.',
                },
            }),
        ]);
        expect(ctx.header.symptomShortText).toBe('Kỹ sư viết lại');
        expect(ctx.isIsNot).toEqual({
            is: 'Máy XN-SH-01; Ca sáng',
            isNot: 'Máy dự phòng',
            notes: 'Đối chiếu nhật ký hai máy.',
        });
    });
});

describe('D3 / D5 / D7 — hành động đã giao', () => {
    it('`assignedActions` thắng đề xuất của AI và mang người làm, công sức, hạn', () => {
        const ctx = buildClosedCaseContext(baseContext(), [
            d('D5', {
                corrective: {
                    actions: [{ action: 'AI đề xuất' }],
                    assignedActions: [{
                        name: 'Thay màng lọc kim hút', status: 'Done',
                        assignee: 'Kỹ sư TBYT 1', durationDays: 1.5, plannedEndDate: '2026-03-18',
                    }],
                },
            }),
        ]);
        expect(ctx.actions.corrective).toEqual([{
            lineNo: 1, actionType: 'Corrective', actionText: 'Thay màng lọc kim hút', status: 'Done',
            taskProcessor: 'Kỹ sư TBYT 1', timeEffort: 1.5, plannedEndDate: '2026-03-18',
        }]);
    });

    it('0 ngày công là chưa ước lượng; dòng không tên bị bỏ và lineNo liên tục', () => {
        const ctx = buildClosedCaseContext(baseContext(), [
            d('D7', { preventive: { actions: [{ status: 'Done' }, { action: 'Thêm bước xem màng lọc', durationDays: 0 }] } }),
        ]);
        expect(ctx.actions.preventive).toEqual([expect.objectContaining({
            lineNo: 1, actionText: 'Thêm bước xem màng lọc', status: 'Planned', timeEffort: null,
        })]);
    });
});

describe('D4 — chỉ người mới xác nhận được nguyên nhân gốc', () => {
    const aiBoard = [
        { category: 'Method', finding: 'Lịch vệ sinh thiếu bước', isRootCause: true, source: 'proposed' },
        { category: 'Machine', finding: 'Màng lọc tắc', isRootCause: false, source: 'recorded' },
    ];

    it('cờ gốc trên bảng AI không đổi nguyên nhân đã ghi', () => {
        const ctx = buildClosedCaseContext(baseContext(), [d('D4', { rootCause: { ishikawaBoard: aiBoard } })]);
        expect(ctx.rootCause?.category).toBe('Machine');
        expect(ctx.ishikawa.filter((r) => r.isRootCause).map((r) => r.category)).toEqual(['Machine']);
    });

    it('lựa chọn của người thắng nguyên nhân đã ghi', () => {
        const ctx = buildClosedCaseContext(baseContext(), [
            d('D4', { confirmedRootCategory: 'Method', rootCause: { ishikawaBoard: aiBoard } }),
        ]);
        expect(ctx.rootCause).toEqual(expect.objectContaining({
            category: 'Method', description: 'Lịch vệ sinh thiếu bước', source: 'D4 (người xác nhận)',
        }));
    });

    it('không ai xác nhận và hồ sơ không ghi sẵn thì vào kho không có nguyên nhân', () => {
        const ctx = buildClosedCaseContext(mapCase(openIncident()), [
            d('D4', { rootCause: { statement: 'AI đoán', ishikawaBoard: aiBoard } }),
        ]);
        expect(ctx.rootCause).toBeNull();
        expect(ctx.ishikawa.some((r) => r.isRootCause)).toBe(false);
    });
});

describe('D8 — bài học', () => {
    it('chỉ có một vế thì vế còn lại lấy từ nền', () => {
        const base = { ...baseContext(), lessonsLearned: { whatWorked: 'Từ phân tích', whatDidnt: 'Cũng từ phân tích' } };
        const ctx = buildClosedCaseContext(base, [d('D8', { closure: { lessonsWhatWorked: 'Viết lại khi đóng' } })]);
        expect(ctx.lessonsLearned).toEqual({ whatWorked: 'Viết lại khi đóng', whatDidnt: 'Cũng từ phân tích' });
    });
});
