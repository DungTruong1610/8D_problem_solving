import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button, cn, Input } from '@cnma/react-ui';
import { ArrowRight, BookOpen, ClipboardList, Columns3, Compass, FileSpreadsheet, Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import {
    Code, DataTable, Empty, ErrorState, Loading, Notice, PageHeader, Pill, ReportStatusPill, Section, SeverityPill, type Column,
} from '@/components/ui';
import { EIGHTD, errorMessage, list } from '@/lib/api';
import { deniedReason, useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, today } from '@/lib/format';
import { ISHIKAWA, label } from '@/lib/labels';
import type { Report } from '@/lib/types';
import { CreateEightDDialog } from '../incidents/dialogs';
import { exportWorklist } from './export-excel';
import { isApproved } from './model';

const DAY = 86_400_000;
const closed = (r: Report) => r.status === 'Closed';
const overdue = (r: Report) => Boolean(r.dueDate && r.dueDate < today() && !closed(r));
const approvedCount = (r: Report) => (r.disciplines ?? []).filter(isApproved).length;
const days = (from: string | null | undefined, to: string | number) =>
    from ? Math.max(0, Math.floor((new Date(to).getTime() - new Date(from).getTime()) / DAY)) : null;
/** Counted from the day the 8D was opened, and it stops when the report closes. */
const daysOpen = (r: Report) => days(r.createdAt, closed(r) && r.closedAt ? r.closedAt : Date.now());

const SEVERITY_RANK: Record<string, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };
/** Open first, then overdue, severe and old ones. */
const byUrgency = (a: Report, b: Report) =>
    Number(closed(a)) - Number(closed(b))
    || Number(overdue(b)) - Number(overdue(a))
    || (SEVERITY_RANK[a.severity ?? ''] ?? 4) - (SEVERITY_RANK[b.severity ?? ''] ?? 4)
    || (a.createdAt ?? '').localeCompare(b.createdAt ?? '');

const FILTERS: [string, string, (r: Report, me: string) => boolean][] = [
    ['all', 'Tất cả', () => true],
    ['mine', 'Tôi mở', (r, me) => r.createdBy === me],
    ['overdue', 'Quá hạn', overdue],
    ['critical', 'Nghiêm trọng', (r) => r.severity === 'Critical' && !closed(r)],
    ['change', 'Yêu cầu sửa', (r) => (r.disciplines ?? []).some((d) => d.reviewStatus === 'ChangeRequested')],
    ['open', 'Đang điều tra', (r) => !closed(r)],
    ['failed', 'Phân tích lỗi', (r) => r.status === 'Failed'],
    ['closed', 'Đã đóng', closed],
];

const CORE: Column<Report>[] = [
    { header: 'Mã sự cố', render: (r) => <Code>{r.incidentId}</Code> },
    { header: 'Mức độ', render: (r) => <SeverityPill value={r.severity} /> },
    { header: 'Thiết bị', className: 'min-w-32', render: (r) => <>{r.equipmentName || r.equipmentId || '—'}{r.equipmentName && <span className="block font-mono text-muted-foreground">{r.equipmentId}</span>}</> },
    { header: 'Mô tả', className: 'min-w-40', render: (r) => r.symptomShortText || '—' },
    {
        header: 'Tiến độ',
        className: 'min-w-24',
        render: (r) => {
            const done = approvedCount(r);
            return (
                <div>
                    <div aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-border">
                        <div className={cn('h-full rounded-full', done === 8 || closed(r) ? 'bg-success' : 'bg-primary')} style={{ width: `${(done / 8) * 100}%` }} />
                    </div>
                    <span className="mt-1 block text-muted-foreground tabular-nums">{done}/8 bước</span>
                </div>
            );
        },
    },
    {
        header: 'Số ngày mở',
        render: (r) => {
            const n = daysOpen(r);
            return n === null ? '—' : <span className={cn('tabular-nums', overdue(r) && 'font-semibold text-destructive')}>{n} ngày{closed(r) ? ' (đã đóng)' : ''}</span>;
        },
    },
    { header: 'Hạn', render: (r) => <span className={cn('tabular-nums', overdue(r) && 'font-semibold text-destructive')}>{fmtDate(r.dueDate)}{overdue(r) && <span className="block font-normal">Quá hạn</span>}</span> },
    { header: 'Trạng thái', render: (r) => <span className="flex flex-wrap gap-1"><ReportStatusPill value={r.status} />{r.aiProvider === 'mock' && <Pill tone="warning">MOCK</Pill>}</span> },
];
const MORE: Column<Report>[] = [
    { header: 'Khoa/phòng', render: (r) => r.departmentName || '—' },
    { header: 'Phụ trách', render: (r) => r.teamLeader || r.coordinator || 'Chưa giao' },
    { header: 'Nguyên nhân gốc', render: (r) => label(ISHIKAWA, r.rootCauseCategory) },
    { header: 'Chờ mở hồ sơ', render: (r) => { const n = r.foundDate && r.createdAt ? days(r.foundDate, r.createdAt) : null; return n === null ? '—' : `${n} ngày`; } },
    { header: 'Người mở', render: (r) => <>{r.createdBy || '—'}<span className="block text-muted-foreground">{fmtDateTime(r.createdAt)}</span></> },
];

const DISMISSED = '8d.getting-started.dismissed';

function GettingStarted({ sample }: { sample: Report | undefined }) {
    const navigate = useNavigate();
    const [hidden, setHidden] = useState(() => {
        try { return window.localStorage.getItem(DISMISSED) === '1'; } catch { return false; }
    });
    if (hidden) return null;
    const dismiss = () => {
        setHidden(true);
        try { window.localStorage.setItem(DISMISSED, '1'); } catch { /* storage blocked: it comes back next visit */ }
    };
    return (
        <div data-tour="getting-started" className="flex flex-col gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 md:flex-row md:items-center">
            <div className="flex min-w-0 flex-1 items-start gap-3">
                <Compass className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <p className="text-sm">
                    <strong className="font-semibold">Lần đầu dùng?</strong>{' '}
                    Mở hồ sơ mẫu để đi một sự cố từ D1 đến D8: AI soạn từng bước, bạn duyệt hoặc trả lại. Ba kịch bản làm thử nằm trong trang hướng dẫn.
                </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2 pl-7 md:pl-0">
                {sample && <Button type="button" size="sm" onClick={() => navigate(`/8d/${sample.ID}`)}>Mở hồ sơ mẫu <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Button>}
                <Button type="button" size="sm" variant="outline" onClick={() => navigate('/guide?tab=demos')}><BookOpen className="h-3.5 w-3.5" aria-hidden /> Kịch bản thử</Button>
                <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" aria-label="Ẩn gợi ý này" onClick={dismiss}><X className="h-4 w-4" aria-hidden /></Button>
            </div>
        </div>
    );
}

export default function EightDListPage() {
    const { can, user } = useAuth();
    const [filter, setFilter] = useState('all');
    const [term, setTerm] = useState('');
    const [more, setMore] = useState(false);
    const [creating, setCreating] = useState(false);
    const query = useQuery({
        queryKey: ['reports', 'worklist'],
        queryFn: () => list<Report>(`${EIGHTD}/Reports`, {
            select: 'ID,incidentId,symptomShortText,severity,status,dueDate,coordinator,teamLeader,departmentName,equipmentId,equipmentName,rootCauseCategory,foundDate,aiProvider,createdAt,createdBy,closedAt',
            expand: 'disciplines($select=code,reviewStatus,workState)',
            orderby: 'createdAt desc',
            top: 500,
        }),
        refetchInterval: (q) => (q.state.data?.rows.some((r) => r.status === 'Analyzing') ? 4000 : false),
    });

    const all = [...(query.data?.rows ?? [])].sort(byUrgency);
    const me = user?.id ?? '';
    const needle = term.trim().toLowerCase();
    const match = FILTERS.find(([key]) => key === filter)![2];
    const rows = all.filter((r) => match(r, me) && (!needle || [r.incidentId, r.symptomShortText, r.equipmentId, r.equipmentName, r.departmentName]
        .some((v) => v?.toLowerCase().includes(needle))));
    const running = all.filter((r) => r.status === 'Analyzing').length;

    return (
        <>
            <PageHeader
                icon={ClipboardList}
                title="Báo cáo 8D"
                description="Hồ sơ đang mở và gấp nhất ở trên cùng: theo hạn, mức độ, rồi thời gian mở"
                actions={
                    <>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-emerald-500/30 font-semibold text-emerald-700 hover:bg-emerald-500/10 hover:text-emerald-700"
                            disabled={!rows.length}
                            onClick={() => void exportWorklist(rows).catch((e) => toast.error(errorMessage(e)))}
                        >
                            <FileSpreadsheet className="h-4 w-4" aria-hidden /> Xuất Excel
                        </Button>
                        <Button type="button" variant="outline" size="sm" className="hidden md:inline-flex" aria-pressed={more} onClick={() => setMore(!more)}>
                            <Columns3 className="h-4 w-4" aria-hidden /> {more ? 'Bớt cột' : 'Thêm cột'}
                        </Button>
                        <Button type="button" variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
                            <RefreshCw className={cn('h-4 w-4', query.isFetching && 'animate-spin')} aria-hidden /> Làm mới
                        </Button>
                        <Button type="button" size="sm" data-tour="worklist-create" disabled={!can('investigate')} title={can('investigate') ? undefined : deniedReason('investigate')} onClick={() => setCreating(true)}>
                            <Sparkles className="h-4 w-4" aria-hidden /> Tạo báo cáo 8D
                        </Button>
                    </>
                }
            />

            <div className="space-y-5">
                <GettingStarted sample={all.find((r) => r.status === 'Analyzed') ?? all[0]} />
                {!can('investigate') && <Notice>Mở hồ sơ mới: {deniedReason('investigate')}</Notice>}
                {running > 0 && (
                    <div role="status" className="flex items-center gap-2 rounded-lg border border-info/20 bg-info/5 px-3.5 py-2.5 text-sm text-info">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Đang phân tích {running} hồ sơ. Danh sách tự cập nhật.
                    </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div role="group" aria-label="Lọc hồ sơ" data-tour="worklist-filters" className="flex flex-wrap items-center gap-1.5">
                        {FILTERS.map(([key, text, test]) => {
                            const count = all.filter((r) => test(r, me)).length;
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    aria-pressed={filter === key}
                                    onClick={() => setFilter(key)}
                                    className={cn(
                                        'cursor-pointer rounded-full border px-3 py-1.5 text-sm transition-colors',
                                        filter === key ? 'border-primary bg-primary text-primary-foreground'
                                            : count ? 'border-border text-foreground hover:bg-muted' : 'border-border/60 text-muted-foreground hover:bg-muted',
                                    )}
                                >
                                    {text}<span className="ml-1.5 tabular-nums opacity-80">{count}</span>
                                </button>
                            );
                        })}
                    </div>
                    <Input type="search" aria-label="Tìm hồ sơ" placeholder="Tìm mã, mô tả, thiết bị, khoa" className="w-full sm:w-72" value={term} onChange={(e) => setTerm(e.target.value)} />
                </div>

                <Notice>
                    <strong>Cách đọc danh sách:</strong> <span className="font-medium">Số ngày mở</span> tính từ lúc mở hồ sơ 8D, không phải từ lúc phát hiện sự cố; khoảng chờ đó là cột{' '}
                    <span className="font-medium">Chờ mở hồ sơ</span> trong phần Thêm cột. <span className="font-medium">Hạn</span> là ngày do người điều phối cam kết. Hệ thống không tự đặt: ô trống nghĩa là chưa ai cam kết.
                </Notice>

                <div data-tour="worklist-table">
                    {query.isLoading ? <Loading /> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : (
                        <Section flush>
                            <DataTable
                                caption="Danh sách hồ sơ 8D"
                                rows={rows}
                                rowKey={(r) => r.ID}
                                href={(r) => `/8d/${r.ID}`}
                                empty={<Empty title={all.length ? 'Không có hồ sơ khớp bộ lọc' : 'Chưa có hồ sơ 8D'} hint={all.length ? 'Chọn bộ lọc khác hoặc xóa từ khóa.' : 'Bấm “Tạo báo cáo 8D” để bắt đầu.'} />}
                                columns={more ? [...CORE, ...MORE] : CORE}
                            />
                        </Section>
                    )}
                </div>
            </div>
            {creating && <CreateEightDDialog onClose={() => setCreating(false)} />}
        </>
    );
}
