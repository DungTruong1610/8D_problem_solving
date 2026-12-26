import type { TourStep } from './walkthrough-types';

/** Every highlighted element carries `data-tour="…"` in its own page. */
const at = (id: string) => `[data-tour="${id}"]`;

export const TOUR_STEPS: TourStep[] = [
    {
        id: 'welcome', chapter: 'Bắt đầu', path: '/8d',
        title: 'Chào mừng đến với 8D Healthcare Copilot',
        body: 'Phần này đi qua bốn chỗ: danh sách **Báo cáo 8D**, **Dữ liệu gốc**, **Cấu hình AI**, rồi một hồ sơ thật từ D1 đến D8.',
        bullets: ['**Tiếp** hoặc → để sang bước sau, **Lùi** hoặc ← để quay lại, **Esc** để thoát.', 'Phần hướng dẫn chỉ mở màn hình, không lưu và không sửa dữ liệu.'],
    },
    {
        id: 'nav-reports', chapter: 'Báo cáo 8D', path: '/8d', target: at('nav-reports'), side: 'right', padding: 3, optional: true,
        title: 'Báo cáo 8D', body: 'Nơi bắt đầu mỗi ngày. Mọi hồ sơ điều tra đều nằm ở đây, dù đang ở bước nào.',
    },
    {
        id: 'worklist-filters', chapter: 'Báo cáo 8D', path: '/8d', target: at('worklist-filters'), side: 'bottom', optional: true,
        title: 'Lọc theo việc cần làm', body: 'Mỗi nút lọc kèm số hồ sơ: quá hạn, nghiêm trọng, bị yêu cầu sửa, đang điều tra, đã đóng.',
    },
    {
        id: 'worklist-table', chapter: 'Báo cáo 8D', path: '/8d', target: at('worklist-table'), side: 'top', padding: 4, wide: true, optional: true,
        title: 'Danh sách hồ sơ', body: 'Hồ sơ đang mở và gấp nhất nằm trên cùng. Bấm một dòng để mở hồ sơ.',
        bullets: ['**Tiến độ**: số bước đã được người có thẩm quyền duyệt.', '**Số ngày mở**: tính từ lúc mở hồ sơ 8D.', '**Hạn**: ngày do người điều phối cam kết; để trống nghĩa là chưa ai đặt hạn.'],
    },
    {
        id: 'worklist-create', chapter: 'Báo cáo 8D', path: '/8d', target: at('worklist-create'), side: 'bottom', optional: true,
        title: 'Tạo báo cáo 8D', body: 'Chọn một sự cố chưa có hồ sơ rồi bấm **Tạo và phân tích**. AI soạn bản nháp D1–D8, người điều tra kiểm tra và sửa từng bước.',
    },
    {
        id: 'master-tabs', chapter: 'Dữ liệu gốc', path: '/incidents', target: at('master-tabs'), side: 'bottom', optional: true,
        title: 'Dữ liệu gốc', body: '**Sự cố** là nơi ghi nhận bằng tay, bằng giọng nói hoặc từ phiếu chụp. **Thiết bị & bảo trì** giữ kết quả kiểm tra. **Kho hồ sơ đã đóng** là tiền lệ cho AI.',
    },
    {
        id: 'ai-chain', chapter: 'Cấu hình AI', path: '/ai-config', target: at('ai-chain'), side: 'bottom', optional: true,
        title: 'AI tham gia ở đâu', body: 'Chỉ các bước tô đỏ có AI. Ghi nhận sự cố, quyết định mở hồ sơ, duyệt và đóng luôn do người làm.',
    },
    {
        id: 'nav-account', chapter: 'Cấu hình AI', path: '/account', target: at('account-keys'), side: 'top', optional: true,
        title: 'AI bạn đang dùng', body: 'Tài khoản dùng thử chạy **MOCK**. Đăng ký rồi gắn khóa API của bạn để gọi mô hình thật.',
    },
    {
        id: 'case-stepper', chapter: 'Làm một hồ sơ', path: '/8d/{id}?tab=steps', target: at('case-stepper'), side: 'right', optional: true,
        title: 'Tiến độ D1–D8', body: 'Đang mở hồ sơ **{case}**. Cột này cho biết bước nào đã duyệt, đang làm, hay còn khóa vì chờ bước trước.',
    },
    {
        id: 'case-review', chapter: 'Làm một hồ sơ', path: '/8d/{id}?tab=steps', target: at('case-review'), side: 'bottom', optional: true,
        title: 'Một bước, một hành động', body: 'Bắt đầu làm → kiểm tra và sửa bản nháp AI → người có thẩm quyền duyệt. Thiếu điều kiện thì hệ thống nêu rõ lý do.',
    },
    {
        id: 'case-timeline', chapter: 'Làm một hồ sơ', path: '/8d/{id}?tab=timeline', target: at('case-tabs'), side: 'bottom', optional: true,
        title: 'Dòng thời gian', body: 'Các nguồn ghi giờ khác nhau được đặt cạnh nhau. Hệ thống không tự chọn; người điều tra xác nhận và ghi căn cứ.',
    },
    {
        id: 'case-referee', chapter: 'Làm một hồ sơ', path: '/8d/{id}?tab=steps&step=D4', target: at('case-referee'), side: 'bottom', optional: true,
        title: 'AI Referee', body: 'Ở D4, một lượt kiểm tra độc lập phân tích lại mà không được xem kết luận đã ghi, rồi nêu cả bằng chứng trái chiều.',
    },
    {
        id: 'case-actions', chapter: 'Làm một hồ sơ', path: '/8d/{id}?tab=steps', target: at('case-actions'), side: 'bottom', optional: true,
        title: 'Điểm dừng và nhật ký', body: '**Điểm dừng** là chỗ AI giao quyết định cho người. **Nhật ký** ghi mọi quyết định, không sửa và không xóa được.',
    },
    {
        id: 'done', chapter: 'Kết thúc', path: '/8d',
        title: 'Xong phần hướng dẫn', body: 'Mở lại bất cứ lúc nào bằng mục **Hướng dẫn nhanh** ở thanh bên. Trang **Hướng dẫn sử dụng** có ba kịch bản để tự làm thử.',
    },
];
