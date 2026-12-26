import { type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@cnma/react-ui';
import {
    ArrowRight, BookOpen, ClipboardList, Database, Eye, FileSearch, KeyRound, LayoutDashboard, ListOrdered, PlayCircle, Sparkles, Workflow, type LucideIcon,
} from 'lucide-react';
import { IconTile, Notice, PageHeader, Section, Tabs } from '@/components/ui';
import { useWalkthrough } from '@/components/walkthrough';
import { ROLE_LABEL } from '@/lib/auth';
import { CLOSURE_NOTICE, STEP_TITLE } from '@/lib/labels';

const FLOW = [
    'Ghi nhận sự cố: nhập tay, ghi âm, đọc phiếu hoặc nhập JSON. Người dùng xác nhận từng trường được đề xuất.',
    'Mở hồ sơ bằng nút Tạo báo cáo 8D ở trang Báo cáo 8D, hoặc từ chi tiết sự cố (một sự cố có một hồ sơ).',
    'Mở tab Dòng thời gian, đối chiếu các nguồn, xử lý mâu thuẫn kèm căn cứ.',
    'Làm lần lượt D1–D8. Mỗi bước: Bắt đầu làm, kiểm tra bản nháp AI, chỉnh sửa, rồi người có thẩm quyền duyệt.',
    'D6: hoàn thành công việc chưa đủ; phải ghi kết luận hiệu quả riêng.',
    'D8: lãnh đạo duyệt đóng hồ sơ; hồ sơ vào Kho hồ sơ đã đóng.',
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
            'Ở trang đăng nhập, chọn dùng thử Kỹ sư thiết bị. Bấm Tạo báo cáo 8D, chọn sự cố INC-2026-0001 đã nạp sẵn rồi bấm Tạo và phân tích. Mẫu demo-a trong Nhập JSON trùng mã sự cố này: dùng để xem trước, khi nhập hệ thống sẽ đề nghị mở hồ sơ hiện có.',
            'Kiểm tra: ngừng 08:05, khôi phục 08:47, thời gian ngừng 42 phút.',
            'Sau khi phân tích xong, xem Dòng thời gian, Sự cố tương tự, và AI Referee ở bước D4.',
            'Đăng xuất, vào lại bằng Quản lý chất lượng để duyệt D1–D7, rồi bằng Lãnh đạo phê duyệt để đóng D8.',
        ],
    },
    {
        title: 'Kịch bản B: nguồn mâu thuẫn',
        steps: [
            'Tạo báo cáo 8D cho sự cố INC-2026-0002 (cùng nội dung mẫu demo-b): biên bản bàn giao ghi ngừng lúc 08:15, nhật ký máy ghi 08:05.',
            'Hệ thống không tự chọn và để thời gian ngừng là “Chưa xác định”. Điểm dừng chặn duyệt D4.',
            'Ở Dòng thời gian, chọn “Giải quyết mâu thuẫn”: chấp nhận 08:05, đổi 08:15 thành Thời điểm báo cáo, ghi căn cứ.',
            'Kiểm tra thời gian ngừng được tính lại và các bước D2–D8 trở về bản nháp.',
        ],
    },
    {
        title: 'Kịch bản C: thiết bị mới, chưa đủ bằng chứng',
        steps: [
            'Tạo báo cáo 8D cho sự cố INC-2026-0003, cùng nội dung mẫu demo-c (thiết bị mới, chưa có lịch sử).',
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

const PAGES: { to: string; icon: LucideIcon; title: string; summary: string; steps: string[] }[] = [
    { to: '/8d', icon: ClipboardList, title: 'Báo cáo 8D', summary: 'Danh sách mọi hồ sơ điều tra và tiến độ.', steps: ['Lọc theo quá hạn, nghiêm trọng, yêu cầu sửa.', 'Bấm một dòng để mở hồ sơ.', 'Bấm “Tạo báo cáo 8D” để chọn sự cố cần điều tra.'] },
    { to: '/8d', icon: FileSearch, title: 'Hồ sơ 8D', summary: 'Làm D1–D8 với bản nháp AI và tiền lệ.', steps: ['Đối chiếu Dòng thời gian, xử lý mâu thuẫn kèm căn cứ.', 'Kiểm tra, sửa và duyệt từng bước.', 'Ở D4, mở AI Referee để xem bằng chứng trái chiều.'] },
    { to: '/incidents', icon: Database, title: 'Dữ liệu gốc', summary: 'Sự cố, thiết bị và kho hồ sơ đã đóng.', steps: ['Ghi nhận sự cố bằng tay, giọng nói hoặc phiếu chụp.', 'Nhập kết quả kiểm tra định kỳ của thiết bị.', 'Tra cứu tiền lệ và quy trình.'] },
    { to: '/dashboard', icon: LayoutDashboard, title: 'Tổng quan', summary: 'Số liệu tính từ sự cố và hồ sơ đang lưu.', steps: ['Chọn khoảng ngày.', 'Xem thời gian ngừng theo khoa và loại thiết bị.', 'Mở hành động đang chờ.'] },
    { to: '/ai-config', icon: Workflow, title: 'Cấu hình AI', summary: 'Dịch vụ, model, tiêu chí tìm tiền lệ và prompt.', steps: ['Xem dịch vụ nào LIVE, MOCK hay UNAVAILABLE.', 'Quản trị chọn model cho từng tác vụ.', 'Quản trị sửa prompt từng bước D.'] },
    { to: '/account', icon: KeyRound, title: 'Tài khoản & khóa API', summary: 'AI bạn đang dùng và khóa của riêng bạn.', steps: ['Đăng ký bằng email hoặc Google.', 'Gắn khóa API và chọn mô hình.', 'Bật, tắt hoặc xóa khóa.'] },
];

const Numbered = ({ items }: { items: string[] }) => (
    <ol className="space-y-2 text-sm">
        {items.map((text, i) => (
            <li key={text} className="flex items-start gap-2.5">
                <span aria-hidden className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">{i + 1}</span>
                <span className="min-w-0">{text}</span>
            </li>
        ))}
    </ol>
);

const Intro = ({ title, children }: { title: string; children: ReactNode }) => (
    <div className="mb-4">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
);

function Pages() {
    return (
        <>
            <Intro title="Các trang chính">Mỗi trang dùng để làm gì và ba việc thường làm ở đó.</Intro>
            <div className="grid gap-4 md:grid-cols-2">
                {PAGES.map((page) => (
                    <article key={page.title} className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-xs">
                        <div className="flex items-start gap-3">
                            <IconTile icon={page.icon} className="h-9 w-9 rounded-lg [&>svg]:h-4.5 [&>svg]:w-4.5" />
                            <div className="min-w-0">
                                <h3 className="text-sm font-semibold">{page.title}</h3>
                                <p className="mt-0.5 text-sm text-muted-foreground">{page.summary}</p>
                            </div>
                        </div>
                        <Numbered items={page.steps} />
                        <div className="mt-auto flex items-center justify-between border-t border-border pt-3">
                            <code className="text-xs text-muted-foreground">#{page.to}</code>
                            <Button asChild variant="ghost" size="sm"><Link to={page.to} aria-label={`Mở ${page.title}`}>Mở <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link></Button>
                        </div>
                    </article>
                ))}
            </div>
        </>
    );
}

function Process() {
    return (
        <div className="space-y-4">
            <Section title="Quy trình" icon={ListOrdered}><Numbered items={FLOW} /></Section>
            <div className="grid gap-4 lg:grid-cols-2">
                <Section title="Tám bước 8D">
                    <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
                        {Object.entries(STEP_TITLE).map(([code, title]) => <li key={code}><strong className="font-mono">{code}</strong> {title}</li>)}
                    </ul>
                </Section>
                <Section title="Vai trò" description="Máy chủ kiểm tra quyền ở mọi thao tác.">
                    <ul className="space-y-1.5 text-sm">{ROLES.map(([r, text]) => <li key={r}><strong>{ROLE_LABEL[r]}:</strong> {text}</li>)}</ul>
                </Section>
            </div>
        </div>
    );
}

export default function GuidePage() {
    const [params, setParams] = useSearchParams();
    const tour = useWalkthrough();
    const tab = params.get('tab') ?? 'pages';
    return (
        <div className="mx-auto max-w-6xl">
            <PageHeader
                icon={BookOpen}
                title="Hướng dẫn sử dụng"
                description="Cách dùng 8D Healthcare Copilot, gắn AI và ba kịch bản trình diễn."
                actions={<Button type="button" onClick={tour.start}><Sparkles className="h-4 w-4" aria-hidden /> Hướng dẫn nhanh</Button>}
            />
            <Notice tone="warning" className="mb-5">
                Công cụ chỉ hỗ trợ điều tra chất lượng và sự cố thiết bị. Không chẩn đoán, không kê đơn, không quyết định điều
                trị, không kết luận thiết bị an toàn. {CLOSURE_NOTICE} Dữ liệu demo là giả lập.
            </Notice>
            <Tabs
                label="Mục hướng dẫn"
                value={tab}
                onChange={(next) => setParams({ tab: next }, { replace: true })}
                tabs={[['pages', '1. Các trang', Eye], ['process', '2. Quy trình & vai trò', ListOrdered], ['demos', '3. Kịch bản thử', PlayCircle], ['account', '4. Tài khoản & AI', KeyRound]]}
            >
                {tab === 'process' ? <Process />
                    : tab === 'demos' ? (
                        <>
                            <Intro title="Ba kịch bản trình diễn">Dữ liệu giả lập đã nạp sẵn. Làm lần lượt từ A đến C.</Intro>
                            <div className="grid gap-4 xl:grid-cols-3">
                                {DEMOS.map((d) => <Section key={d.title} title={d.title}><Numbered items={d.steps} /></Section>)}
                            </div>
                        </>
                    )
                        : tab === 'account' ? <Section title="Tài khoản và AI" icon={KeyRound}><Numbered items={ACCOUNT} /></Section>
                            : <Pages />}
            </Tabs>
        </div>
    );
}
