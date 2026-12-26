import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Button, Input } from '@cnma/react-ui';
import { Building2, ClipboardList, LayoutDashboard, Microscope, TrendingUp } from 'lucide-react';
import { Code, DataTable, Empty, ErrorState, Field, Loading, Notice, PageHeader, Pill, Section } from '@/components/ui';
import { callFunction } from '@/lib/api';
import { fmtDate, fmtMinutes, fmtNumber, today } from '@/lib/format';
import { EQUIPMENT_CLASS, label, STEP_TITLE, TASK_STATUS } from '@/lib/labels';

interface Totals {
    total: number; open: number; awaitingVerification: number; overdue: number; closed: number;
    totalDowntimeMinutes: number; downtimeKnownCount: number; downtimeUnknownCount: number;
}
interface Group { count: number; downtimeMinutes: number | null }
interface Dashboard {
    totals: Totals;
    byDepartment: (Group & { departmentId: string; departmentName: string })[];
    byEquipmentClass: (Group & { equipmentClass: string })[];
    trend: (Group & { month: string })[];
    pendingActions: { reportID: string; incidentId: string; step: string; taskName: string; assignee: string | null; dueDate: string | null; status: string }[];
    definitions: Partial<Record<keyof Totals, string>>;
}

const KPIS: [keyof Totals, string, string][] = [
    ['total', 'Tổng sự cố', 'Sự cố có ngày phát hiện trong khoảng đã chọn.'],
    ['open', 'Đang mở', 'Sự cố chưa hoàn tất và hồ sơ 8D chưa đóng.'],
    ['awaitingVerification', 'Chờ xác minh hiệu quả', 'D5 đã duyệt nhưng D6 chưa duyệt.'],
    ['overdue', 'Quá hạn', 'Hồ sơ chưa đóng có hạn hoàn tất trước hôm nay.'],
    ['closed', 'Đã đóng hồ sơ', 'Hồ sơ 8D đã đóng.'],
    ['totalDowntimeMinutes', 'Tổng thời gian ngừng', 'Cộng các sự cố đã xác định được thời gian ngừng.'],
];

function Bars({ rows, caption }: { rows: (Group & { name: string })[]; caption: string }) {
    if (!rows.length) return <Empty title="Không có sự cố trong khoảng này" />;
    const max = Math.max(1, ...rows.map((r) => r.count));
    return (
        <ul className="space-y-3" aria-label={caption}>
            {rows.map((r) => (
                <li key={r.name} className="text-sm">
                    <div className="flex flex-wrap justify-between gap-x-3">
                        <span className="font-medium">{r.name}</span>
                        <span className="text-muted-foreground">
                            {fmtNumber(r.count)} sự cố · ngừng {r.downtimeMinutes === null ? 'chưa xác định' : fmtMinutes(r.downtimeMinutes)}
                        </span>
                    </div>
                    <div aria-hidden className="mt-1 h-2 rounded-full bg-muted">
                        <div className="h-2 rounded-full bg-primary" style={{ width: `${(r.count / max) * 100}%` }} />
                    </div>
                </li>
            ))}
        </ul>
    );
}

export default function DashboardPage() {
    const [range, setRange] = useState({ from: '', to: '' });
    const invalid = Boolean(range.from && range.to && range.from > range.to);
    const query = useQuery({
        queryKey: ['dashboard', range],
        queryFn: () => callFunction<Dashboard>('getDashboard', { fromDate: range.from, toDate: range.to }),
        enabled: !invalid,
        placeholderData: keepPreviousData,
    });
    const data = query.data;

    const preset = (days: number) => {
        const to = today();
        const from = new Date(Date.parse(to) - days * 86_400_000).toISOString().slice(0, 10);
        setRange({ from, to });
    };

    return (
        <>
            <PageHeader icon={LayoutDashboard} title="Tổng quan" description="Số liệu tính trực tiếp từ sự cố và hồ sơ 8D đang lưu." />

            <div className="mb-4 flex flex-wrap items-end gap-3">
                <Field label="Từ ngày" className="w-40">
                    <Input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
                </Field>
                <Field label="Đến ngày" className="w-40" error={invalid ? 'Đến ngày phải sau Từ ngày.' : undefined}>
                    <Input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
                </Field>
                <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => preset(30)}>30 ngày</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => preset(365)}>12 tháng</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setRange({ from: '', to: '' })}>Tất cả</Button>
                </div>
            </div>

            {query.isError && <ErrorState error={query.error} retry={() => void query.refetch()} />}
            {query.isLoading && <Loading />}

            {data && !query.isError && (
                <div className="space-y-4">
                    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {KPIS.map(([key, name, fallback]) => (
                            <div key={key} className="rounded-xl border border-border bg-card p-4 shadow-sm">
                                <dt className="text-sm font-semibold text-muted-foreground">{name}</dt>
                                <dd className="mt-1 text-3xl font-bold tabular-nums">
                                    {key === 'totalDowntimeMinutes'
                                        ? (data.totals.downtimeKnownCount ? fmtMinutes(data.totals.totalDowntimeMinutes) : 'Chưa xác định')
                                        : fmtNumber(data.totals[key])}
                                </dd>
                                <dd className="mt-1 text-xs text-muted-foreground">{data.definitions?.[key] ?? fallback}</dd>
                            </div>
                        ))}
                    </dl>

                    <Notice tone={data.totals.downtimeUnknownCount ? 'warning' : 'info'}>
                        Thời gian ngừng xác định được ở <strong>{fmtNumber(data.totals.downtimeKnownCount)}</strong> sự cố;
                        chưa xác định ở <strong>{fmtNumber(data.totals.downtimeUnknownCount)}</strong> sự cố (thiếu mốc hoặc
                        các nguồn mâu thuẫn). Các sự cố chưa xác định không được tính là 0 phút.
                    </Notice>

                    <div className="grid gap-4 xl:grid-cols-2">
                        <Section title="Theo khoa/phòng" icon={Building2}>
                            <Bars caption="Số sự cố theo khoa" rows={data.byDepartment.map((r) => ({ ...r, name: r.departmentName || r.departmentId || 'Chưa ghi khoa' }))} />
                        </Section>
                        <Section title="Theo loại thiết bị" icon={Microscope}>
                            <Bars caption="Số sự cố theo loại thiết bị" rows={data.byEquipmentClass.map((r) => ({ ...r, name: r.equipmentClass ? label(EQUIPMENT_CLASS, r.equipmentClass) : 'Chưa ghi loại' }))} />
                        </Section>
                    </div>

                    <Section icon={TrendingUp} title="Xu hướng theo tháng" description="Theo ngày phát hiện sự cố.">
                        <Bars caption="Số sự cố theo tháng" rows={data.trend.map((r) => ({ ...r, name: `Tháng ${r.month.slice(5)}/${r.month.slice(0, 4)}` }))} />
                    </Section>

                    <Section title="Hành động đang chờ" icon={ClipboardList}>
                        <DataTable
                            caption="Hành động đang chờ"
                            rows={data.pendingActions}
                            rowKey={(r) => `${r.reportID}|${r.step}|${r.taskName}`}
                            href={(r) => `/8d/${r.reportID}?tab=steps&step=${r.step}`}
                            empty={<Empty title="Không có hành động nào đang chờ" />}
                            columns={[
                                { header: 'Công việc', render: (r) => r.taskName },
                                { header: 'Sự cố', render: (r) => <Code>{r.incidentId}</Code> },
                                { header: 'Bước', render: (r) => `${r.step} · ${STEP_TITLE[r.step] ?? ''}` },
                                { header: 'Phụ trách', render: (r) => r.assignee || 'Chưa giao' },
                                {
                                    header: 'Hạn',
                                    render: (r) => r.dueDate && r.dueDate < today()
                                        ? <Pill tone="danger">Quá hạn {fmtDate(r.dueDate)}</Pill>
                                        : fmtDate(r.dueDate),
                                },
                                { header: 'Trạng thái', render: (r) => label(TASK_STATUS, r.status) },
                            ]}
                        />
                    </Section>
                </div>
            )}
        </>
    );
}
