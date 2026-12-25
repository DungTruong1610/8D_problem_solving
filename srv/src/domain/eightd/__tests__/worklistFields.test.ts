/**
 * Hai hàm suy ra cột worklist của `Reports`: `isoDateOrNull` và `teamLeaderRefFrom`.
 *
 * Cả hai đọc JSON tự do và ghi ra một CỘT được `$orderby` / `$filter`: sai ở đây
 * không hiện thành lỗi mà thành một danh sách xếp sai hoặc bộ lọc bỏ sót hồ sơ.
 */

import {
    isoDateOrNull,
    teamLeaderFrom,
    teamLeaderRefFrom,
} from '../eightDRepository';

describe('isoDateOrNull', () => {
    it('nhận ngày ISO đúng dạng', () => {
        expect(isoDateOrNull('2026-05-04')).toBe('2026-05-04');
    });

    it('cắt khoảng trắng thừa quanh ngày', () => {
        expect(isoDateOrNull('  2026-05-04 ')).toBe('2026-05-04');
    });

    // Đây là lý do cột tồn tại ở dạng Date: sentinel phải thành null, không thành
    // hạn. Hai chuỗi dưới là hai giá trị có thật trong dữ liệu hiện tại.
    it.each(['N/A', 'N/A - Internal Defect'])('bỏ sentinel %s', (raw) => {
        expect(isoDateOrNull(raw)).toBeNull();
    });

    it('bỏ ngày khớp regex nhưng không tồn tại', () => {
        expect(isoDateOrNull('2026-13-45')).toBeNull();
    });

    it('bỏ mọi dạng không phải chuỗi ngày', () => {
        expect(isoDateOrNull('04.05.2026')).toBeNull();
        expect(isoDateOrNull('2026-05-04T08:00:00Z')).toBeNull();
        expect(isoDateOrNull('')).toBeNull();
        expect(isoDateOrNull(null)).toBeNull();
        expect(isoDateOrNull(undefined)).toBeNull();
        expect(isoDateOrNull(20260504)).toBeNull();
        expect(isoDateOrNull(new Date('2026-05-04'))).toBeNull();
    });
});

describe('teamLeaderRefFrom', () => {
    const withRoster = (roster: unknown) => JSON.stringify({ team: { assignedRoster: roster } });

    it('tách tên và số hiệu của đúng người giữ vai trò trưởng nhóm', () => {
        const json = withRoster([
            { partnerId: '100012', partnerRole: '8D Team Member', partnerName: 'Ana Ruiz' },
            { partnerId: '100014', partnerRole: '8D Team Leader', partnerName: 'Heli Weber' },
        ]);
        expect(teamLeaderRefFrom(json)).toEqual({ name: 'Heli Weber', partnerId: '100014' });
    });

    // Dữ liệu thật hiện tại: bảng nhân sự chỉ lưu số hiệu, tên là dữ liệu chủ.
    // Giữ được `partnerId` ở đây là điều kiện để tra ra tên sau đó.
    it('giữ số hiệu khi bảng nhân sự không lưu tên', () => {
        const json = withRoster([{ partnerId: '100014', partnerRole: '8D Team Leader' }]);
        expect(teamLeaderRefFrom(json)).toEqual({ name: null, partnerId: '100014' });
    });

    it('gọt tiền tố BP- để khớp danh bạ', () => {
        const json = withRoster([{ partnerId: 'BP-100014', partnerRole: '8D Team Leader' }]);
        expect(teamLeaderRefFrom(json)?.partnerId).toBe('100014');
    });

    it('trả null khi roster chỉ có thành viên, chưa có trưởng nhóm', () => {
        const json = withRoster([{ partnerId: '100012', partnerRole: '8D Team Member' }]);
        expect(teamLeaderRefFrom(json)).toBeNull();
    });

    it('trả null khi dòng trưởng nhóm rỗng cả tên lẫn số hiệu', () => {
        const json = withRoster([{ partnerId: '  ', partnerName: '', partnerRole: '8D Team Leader' }]);
        expect(teamLeaderRefFrom(json)).toBeNull();
    });

    // Không được ném: hàm này chạy trên mọi lần ghi roster. Một `resultJson` hỏng
    // ở một case mà làm đổ cả lượt ghi thì hỏng lan sang case khác.
    it('không ném với JSON hỏng hoặc hình dạng lạ', () => {
        expect(teamLeaderRefFrom('{ not json')).toBeNull();
        expect(teamLeaderRefFrom(null)).toBeNull();
        expect(teamLeaderRefFrom('{}')).toBeNull();
        expect(teamLeaderRefFrom(withRoster('không phải mảng'))).toBeNull();
        expect(teamLeaderRefFrom(withRoster([null, 7, 'x']))).toBeNull();
    });

    it('đọc được object đã parse sẵn, không chỉ chuỗi', () => {
        const data = { team: { assignedRoster: [{ partnerId: '100014', partnerRole: '8D Team Leader' }] } };
        expect(teamLeaderRefFrom(data)?.partnerId).toBe('100014');
    });
});

describe('teamLeaderFrom', () => {
    const withRoster = (roster: unknown) => JSON.stringify({ team: { assignedRoster: roster } });

    it('ưu tiên tên khi có tên', () => {
        const json = withRoster([{ partnerId: '100014', partnerName: 'Heli Weber', partnerRole: '8D Team Leader' }]);
        expect(teamLeaderFrom(json)).toBe('Heli Weber');
    });

    // Rơi về số hiệu thay vì để trống: ô trống nói "chưa chốt trưởng nhóm", còn
    // ở đây trưởng nhóm ĐÃ chốt — chỉ là chưa tra được tên.
    it('rơi về số hiệu khi không có tên', () => {
        const json = withRoster([{ partnerId: '100014', partnerRole: '8D Team Leader' }]);
        expect(teamLeaderFrom(json)).toBe('100014');
    });

    it('trả null khi chưa chốt', () => {
        expect(teamLeaderFrom('{}')).toBeNull();
    });
});
