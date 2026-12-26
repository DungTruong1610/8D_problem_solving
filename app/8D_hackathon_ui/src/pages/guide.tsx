import { Link } from 'react-router-dom';
import { Button } from '@cnma/react-ui';
import { Notice, PageHeader, Section } from '@/components/ui';
import { ROLE_LABEL } from '@/lib/auth';
import { CLOSURE_NOTICE, STEP_TITLE } from '@/lib/labels';

const FLOW = [
    'Ghi nhận sự cố: nhập tay, ghi âm, đọc phiếu hoặc nhập JSON. Người dùng xác nhận từng trường được đề xuất.',
    'Bắt đầu điều tra 8D từ chi tiết sự cố (một sự cố có một hồ sơ).',
    'Mở tab Dòng thời gian, đối chiếu các nguồn, xử lý mâu thuẫn kèm căn cứ.',
    'Làm lần lượt D1–D8. Mỗi bước: Bắt đầu làm, kiểm tra bản nháp AI, chỉnh sửa, rồi người có thẩm quyền duyệt.',
    'D6: hoàn thành công việc chưa đủ; phải ghi kết luận hiệu quả riêng.',
    'D8: lãnh đạo duyệt đóng hồ sơ; hồ sơ vào Kho tri thức.',
];

const ACCOUNT = [
    'Dùng thử: không cần đăng ký, chạy MOCK. Bản nháp sinh bằng luật, không gọi mô hình AI.',
    'Tài khoản riêng: đăng ký bằng email, hoặc bằng Google khi máy chủ đã bật. Vẫn chạy MOCK cho tới khi bạn gắn khóa.',
    'Gắn khóa API ở trang Tài khoản: DeepSeek, OpenAI, Gemini, Claude, FPT và dịch vụ tương thích OpenAI. Từ đó phân tích gọi AI thật, chi phí do bạn trả cho nhà cung cấp.',
    'Quản trị hệ thống dùng khóa trả phí của máy chủ, cấp vai trò và khóa tài khoản ở trang Người dùng.',
];

const DEMOS = [
    {
        title: 'Kịch bản A: trường hợp bình thường',
        steps: [
            'Ở trang đăng nhập, chọn dùng thử Kỹ sư thiết bị. Mở sự cố INC-2026-0001 đã nạp sẵn và bấm Bắt đầu điều tra 8D. Mẫu demo-a trong Nhập JSON trùng mã sự cố này: dùng để xem trước, khi nhập hệ thống sẽ đề nghị mở hồ sơ hiện có.',
            'Kiểm tra: ngừng 08:05, khôi phục 08:47, thời gian ngừng 42 phút.',
            'Sau khi phân tích xong, xem Dòng thời gian, AI Referee và Sự cố tương tự.',
            'Đăng xuất, vào lại bằng Quản lý chất lượng để duyệt D1–D7, rồi bằng Lãnh đạo phê duyệt để đóng D8.',
        ],
    },
    {
        title: 'Kịch bản B: nguồn mâu thuẫn',
        steps: [
            'Mở sự cố INC-2026-0002 (cùng nội dung mẫu demo-b): biên bản bàn giao ghi ngừng lúc 08:15, nhật ký máy ghi 08:05.',
            'Hệ thống không tự chọn và để thời gian ngừng là “Chưa xác định”. Điểm dừng chặn duyệt D4.',
            'Ở Dòng thời gian, chọn “Giải quyết mâu thuẫn”: chấp nhận 08:05, đổi 08:15 thành Thời điểm báo cáo, ghi căn cứ.',
            'Kiểm tra thời gian ngừng được tính lại và các bước D2–D8 trở về bản nháp.',
        ],
    },
    {
        title: 'Kịch bản C: thiết bị mới, chưa đủ bằng chứng',
        steps: [
            'Mở sự cố INC-2026-0003, cùng nội dung mẫu demo-c (thiết bị mới, chưa có lịch sử).',
            'Kiểm tra: không trích dẫn tiền lệ không đủ điều kiện; thiếu số đo và nhật ký được nêu rõ.',
            'Điểm dừng yêu cầu bổ sung bằng chứng trước khi kết luận nguyên nhân gốc.',
        ],
    },
];

const ROLES: [string, string][] = [
    ['Reporter', 'Ghi nhận sự cố, đọc phiếu, ghi âm.'],
    ['Engineer', 'Mở và thực hiện điều tra, xử lý mốc thời gian, công việc, bằng chứng.'],
    ['Quality', 'Duyệt, yêu cầu sửa, mở lại D1–D7.'],
    ['Manager', 'Duyệt đóng hồ sơ D8.'],
    ['Admin', 'Toàn quyền và cấu hình AI.'],
];

export default function GuidePage() {
    return (
        <>
            <PageHeader
                title="Hướng dẫn"
                description="Cách dùng 8D Healthcare Copilot và ba kịch bản trình diễn."
                actions={<Button asChild><Link to="/incidents">Đến danh sách sự cố</Link></Button>}
            />
            <div className="space-y-4">
                <Notice tone="warning">
                    Công cụ chỉ hỗ trợ điều tra chất lượng và sự cố thiết bị. Không chẩn đoán, không kê đơn, không quyết định điều
                    trị, không kết luận thiết bị an toàn. {CLOSURE_NOTICE} Dữ liệu demo là giả lập.
                </Notice>
                <Section title="Quy trình">
                    <ol className="list-decimal space-y-1 pl-5 text-sm">{FLOW.map((f) => <li key={f}>{f}</li>)}</ol>
                </Section>
                <Section title="Tài khoản và AI">
                    <ul className="list-disc space-y-1 pl-5 text-sm">{ACCOUNT.map((a) => <li key={a}>{a}</li>)}</ul>
                </Section>
                <div className="grid gap-4 xl:grid-cols-3">
                    {DEMOS.map((d) => (
                        <Section key={d.title} title={d.title}>
                            <ol className="list-decimal space-y-1 pl-5 text-sm">{d.steps.map((s) => <li key={s}>{s}</li>)}</ol>
                        </Section>
                    ))}
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                    <Section title="Tám bước 8D">
                        <ul className="grid gap-1 text-sm sm:grid-cols-2">
                            {Object.entries(STEP_TITLE).map(([code, title]) => <li key={code}><strong>{code}</strong> {title}</li>)}
                        </ul>
                    </Section>
                    <Section title="Vai trò" description="Máy chủ kiểm tra quyền ở mọi thao tác.">
                        <ul className="space-y-1 text-sm">{ROLES.map(([r, text]) => <li key={r}><strong>{ROLE_LABEL[r]}:</strong> {text}</li>)}</ul>
                    </Section>
                </div>
            </div>
        </>
    );
}
