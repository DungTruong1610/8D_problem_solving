import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button, Input } from '@cnma/react-ui';
import {
    DataTable, Empty, ErrorState, Field, Loading, PageHeader, Pill, ReportStatusPill, Section, SeverityPill,
} from '@/components/ui';
import { EIGHTD, list } from '@/lib/api';
import { fmtDate, today } from '@/lib/format';
import type { Report } from '@/lib/types';

const overdue = (r: Report) => Boolean(r.dueDate && r.dueDate < today() && r.status !== 'Closed');
const approvedCount = (r: Report) => (r.disciplines ?? []).filter((d) => d.reviewStatus === 'Approved').length;

const FILTERS: [string, string, (r: Report) => boolean][] = [
    ['all', 'Tất cả', () => true],
    ['open', 'Đang điều tra', (r) => r.status !== 'Closed'],
    ['overdue', 'Quá hạn', overdue],
    ['closed', 'Đã đóng', (r) => r.status === 'Closed'],
    ['failed', 'Phân tích lỗi', (r) => r.status === 'Failed'],
];

export default function EightDListPage() {
    const [filter, setFilter] = useState('all');
    const [term, setTerm] = useState('');
    const query = useQuery({
        queryKey: ['reports', 'worklist'],
        queryFn: () => list<Report>(`${EIGHTD}/Reports`, {
            select: 'ID,incidentId,symptomShortText,severity,status,dueDate,coordinator,teamLeader,departmentName,equipmentId,equipmentName,aiProvider,createdAt',
            expand: 'disciplines($select=code,reviewStatus)',
            orderby: 'createdAt desc',
            top: 500,
        }),
        refetchInterval: (q) => (q.state.data?.rows.some((r) => r.status === 'Analyzing') ? 4000 : false),
    });

    const all = query.data?.rows ?? [];
    const needle = term.trim().toLowerCase();
    const match = FILTERS.find(([key]) => key === filter)![2];
    const rows = all.filter((r) => match(r) && (!needle || [r.incidentId, r.symptomShortText, r.equipmentId, r.equipmentName, r.departmentName]
        .some((v) => v?.toLowerCase().includes(needle))));

    return (
        <>
            <PageHeader
                title="Điều tra 8D"
                description="Hồ sơ điều tra. Mở hồ sơ mới từ màn hình chi tiết sự cố."
                actions={<Button asChild variant="outline"><Link to="/incidents">Đến danh sách sự cố</Link></Button>}
            />
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                <div role="group" aria-label="Lọc hồ sơ" className="flex flex-wrap gap-2">
                    {FILTERS.map(([key, text, test]) => (
                        <Button key={key} type="button" size="sm" variant={filter === key ? 'default' : 'outline'} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                            {text} ({all.filter(test).length})
                        </Button>
                    ))}
                </div>
                <Field label="Tìm kiếm" className="w-full sm:w-72">
                    <Input type="search" placeholder="Mã, mô tả, thiết bị, khoa" value={term} onChange={(e) => setTerm(e.target.value)} />
                </Field>
            </div>
            <Section>
                {query.isLoading ? <Loading /> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : (
                    <DataTable
                        caption="Danh sách hồ sơ 8D"
                        rows={rows}
                        rowKey={(r) => r.ID}
                        href={(r) => `/8d/${r.ID}`}
                        empty={<Empty title={all.length ? 'Không có hồ sơ khớp bộ lọc' : 'Chưa có hồ sơ 8D'} hint="Chọn một sự cố và bấm “Bắt đầu điều tra 8D”." />}
                        columns={[
                            { header: 'Mã sự cố', render: (r) => <span className="whitespace-nowrap">{r.incidentId}</span> },
                            { header: 'Mô tả', className: 'min-w-44', render: (r) => r.symptomShortText || '—' },
                            { header: 'Thiết bị', className: 'min-w-36', render: (r) => <>{r.equipmentName || r.equipmentId || '—'}<span className="block text-xs text-muted-foreground">{r.departmentName}</span></> },
                            { header: 'Mức độ', render: (r) => <SeverityPill value={r.severity} /> },
                            { header: 'Trạng thái', render: (r) => <span className="flex flex-wrap gap-1"><ReportStatusPill value={r.status} />{r.aiProvider === 'mock' && <Pill tone="warning">MOCK</Pill>}</span> },
                            { header: 'Bước đã duyệt', render: (r) => `${approvedCount(r)}/8` },
                            { header: 'Phụ trách', render: (r) => r.teamLeader || r.coordinator || 'Chưa giao' },
                            { header: 'Hạn', render: (r) => (overdue(r) ? <Pill tone="danger">Quá hạn {fmtDate(r.dueDate)}</Pill> : fmtDate(r.dueDate)) },
                        ]}
                    />
                )}
            </Section>
        </>
    );
}
