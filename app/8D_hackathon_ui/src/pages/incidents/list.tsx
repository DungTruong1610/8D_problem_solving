import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Button, Input } from '@cnma/react-ui';
import { FileJson, Plus } from 'lucide-react';
import { MasterDataHeader } from '@/components/master-data';
import {
    Code, DataTable, Empty, ErrorState, Field, IncidentStatusPill, Loading, Notice, Pill, Section, Select, SeverityPill,
} from '@/components/ui';
import { EIGHTD, list, odataString } from '@/lib/api';
import { deniedReason, useAuth } from '@/lib/auth';
import { fmtDate, fmtMinutes, today } from '@/lib/format';
import { SEVERITY } from '@/lib/labels';
import { useDepartments, useEquipment } from '@/lib/queries';
import type { Incident, Report } from '@/lib/types';
import { ImportDialog } from './dialogs';

const PAGE = 15;
/** Stored enum value → label. */
const STATUS_FILTER: [string, string][] = [['Open', 'Mới ghi nhận'], ['InProcess', 'Đang xử lý'], ['Completed', 'Hoàn tất']];

export default function IncidentListPage() {
    const { can } = useAuth();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const [importing, setImporting] = useState(false);
    const get = (key: string) => params.get(key) ?? '';
    const page = Math.max(1, Number(get('page')) || 1);
    const set = (key: string, value: string) => {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key !== 'page') next.delete('page');
        setParams(next, { replace: true });
    };

    const departments = useDepartments();
    const equipment = useEquipment();

    const term = get('q').trim().toLowerCase();
    const filter = [
        term && `(${['incidentId', 'symptomShortText', 'equipmentId', 'equipmentName']
            .map((f) => `contains(tolower(${f}),${odataString(term)})`).join(' or ')})`,
        get('status') && `status eq ${odataString(get('status'))}`,
        get('severity') && `severity eq ${odataString(get('severity'))}`,
        get('department') && `departmentId eq ${odataString(get('department'))}`,
        get('equipment') && `equipmentId eq ${odataString(get('equipment'))}`,
    ].filter(Boolean).join(' and ');

    const incidents = useQuery({
        queryKey: ['incidents', filter, page],
        queryFn: () => list<Incident>(`${EIGHTD}/Incidents`, {
            filter, top: PAGE, skip: (page - 1) * PAGE, count: 'true', orderby: 'foundDate desc,incidentId desc',
        }),
        placeholderData: keepPreviousData,
    });
    const reports = useQuery({
        queryKey: ['reports', 'links'],
        queryFn: () => list<Report>(`${EIGHTD}/Reports`, { select: 'ID,sourceIncidentId,dueDate,coordinator,teamLeader,status', top: 1000 }),
    });
    const reportOf = (id: string) => reports.data?.rows.find((r) => r.sourceIncidentId === id);

    const rows = incidents.data?.rows ?? [];
    const pages = Math.max(1, Math.ceil((incidents.data?.count ?? 0) / PAGE));
    const filtered = Boolean(filter);

    return (
        <>
            <MasterDataHeader
                note="Mỗi dòng là một sự cố thiết bị đã ghi nhận. Ghi nhận sự cố không tự mở hồ sơ 8D; mỗi sự cố có tối đa một hồ sơ."
                actions={
                    <>
                        <Button type="button" variant="outline" disabled={!can('investigate')} title={can('investigate') ? undefined : deniedReason('investigate')} onClick={() => setImporting(true)}>
                            <FileJson className="h-4 w-4" aria-hidden /> Nhập JSON
                        </Button>
                        <Button type="button" disabled={!can('report')} title={can('report') ? undefined : deniedReason('report')} onClick={() => navigate('/incidents/new')}>
                            <Plus className="h-4 w-4" aria-hidden /> Ghi nhận sự cố
                        </Button>
                    </>
                }
            />
            {!can('report') && <Notice className="mb-3">Vai trò của bạn chỉ xem danh sách. {deniedReason('report')}</Notice>}

            <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <Field label="Tìm kiếm" className="sm:col-span-2 lg:col-span-1">
                    <Input type="search" placeholder="Mã, mô tả, thiết bị" value={get('q')} onChange={(e) => set('q', e.target.value)} />
                </Field>
                <Field label="Trạng thái">
                    <Select value={get('status')} onChange={(e) => set('status', e.target.value)} placeholder="Tất cả" options={STATUS_FILTER} />
                </Field>
                <Field label="Mức độ">
                    <Select value={get('severity')} onChange={(e) => set('severity', e.target.value)} placeholder="Tất cả" options={SEVERITY} />
                </Field>
                <Field label="Khoa/phòng">
                    <Select value={get('department')} onChange={(e) => set('department', e.target.value)} placeholder="Tất cả" options={(departments.data ?? []).map((d) => [d.departmentId, d.name])} />
                </Field>
                <Field label="Thiết bị">
                    <Select value={get('equipment')} onChange={(e) => set('equipment', e.target.value)} placeholder="Tất cả" options={(equipment.data ?? []).map((e) => [e.equipmentId, `${e.equipmentId} · ${e.name ?? ''}`])} />
                </Field>
            </div>

            <Section flush={Boolean(incidents.data)}>
                {incidents.isLoading ? <Loading /> : incidents.isError ? <ErrorState error={incidents.error} retry={() => void incidents.refetch()} /> : (
                    <>
                        <DataTable
                            caption="Danh sách sự cố"
                            rows={rows}
                            rowKey={(r) => r.ID}
                            href={(r) => `/incidents/${r.ID}`}
                            empty={<Empty title={filtered ? 'Không có sự cố khớp bộ lọc' : 'Chưa có sự cố nào'} hint={filtered ? 'Thử bỏ bớt điều kiện lọc.' : 'Ghi nhận sự cố đầu tiên để bắt đầu.'} />}
                            columns={[
                                { header: 'Mã sự cố', render: (r) => <Code>{r.incidentId}</Code> },
                                { header: 'Mô tả', className: 'min-w-44', render: (r) => r.symptomShortText || '—' },
                                { header: 'Thiết bị', className: 'min-w-36', render: (r) => <>{r.equipmentName || '—'}<span className="block text-xs text-muted-foreground">{[r.equipmentId, r.departmentName].filter(Boolean).join(' · ')}</span></> },
                                { header: 'Mức độ', render: (r) => <SeverityPill value={r.severity} /> },
                                { header: 'Trạng thái', render: (r) => <IncidentStatusPill value={r.status} /> },
                                { header: 'Phụ trách', render: (r) => reportOf(r.incidentId)?.teamLeader || reportOf(r.incidentId)?.coordinator || r.coordinator || 'Chưa giao' },
                                {
                                    header: 'Hạn',
                                    render: (r) => {
                                        const report = reportOf(r.incidentId);
                                        if (!report) return <span className="text-muted-foreground">Chưa mở 8D</span>;
                                        const late = report.dueDate && report.dueDate < today() && report.status !== 'Closed';
                                        return late ? <Pill tone="danger">Quá hạn {fmtDate(report.dueDate)}</Pill> : fmtDate(report.dueDate);
                                    },
                                },
                                { header: 'Phát hiện', render: (r) => fmtDate(r.foundDate) },
                                { header: 'Ngừng máy', render: (r) => fmtMinutes(r.downtimeMinutes) },
                            ]}
                        />
                        {(incidents.data?.count ?? 0) > PAGE && (
                            <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-sm">
                                <span className="text-muted-foreground">Trang {page}/{pages} · {incidents.data?.count} sự cố</span>
                                <span className="flex gap-2">
                                    <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => set('page', String(page - 1))}>Trước</Button>
                                    <Button type="button" variant="outline" size="sm" disabled={page >= pages} onClick={() => set('page', String(page + 1))}>Sau</Button>
                                </span>
                            </nav>
                        )}
                    </>
                )}
            </Section>
            {importing && <ImportDialog onClose={() => setImporting(false)} />}
        </>
    );
}
