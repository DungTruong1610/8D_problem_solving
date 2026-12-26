import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button, Input } from '@cnma/react-ui';
import { ClipboardList, Gauge, Microscope, Trash2, Wrench } from 'lucide-react';
import { MasterDataHeader } from '@/components/master-data';
import {
    Code, DataTable, Empty, ErrorState, Facts, Field, IncidentStatusPill, Loading, Modal, Pill, Section, Select,
} from '@/components/ui';
import { callFunction, EIGHTD, errorMessage, http, list, odataString } from '@/lib/api';
import { deniedReason, useAuth } from '@/lib/auth';
import { fmtDate, fmtMinutes, today } from '@/lib/format';
import { EQUIPMENT_CLASS, label } from '@/lib/labels';
import { useDepartments, useEquipment } from '@/lib/queries';
import type { Equipment, Incident } from '@/lib/types';
import { ProposalItem, type Proposal } from './eightd/maintenance';

interface CheckRecord {
    ID: string;
    recordId: string;
    checkItem: string;
    reading: string | null;
    uom: string | null;
    conforming: boolean;
    recordDate: string | null;
}
interface MaintenanceGroup {
    incidentTypeCode: string;
    incidentTypeText: string | null;
    equipmentClass: string;
    occurrenceCount: number;
    latestGapDays: number | null;
    proposals: (Proposal & { reportID: string; incidentId?: string })[];
}

function CheckRecords({ item }: { item: Equipment }) {
    const { can } = useAuth();
    const client = useQueryClient();
    const [draft, setDraft] = useState({ checkItem: '', reading: '', uom: '', conforming: 'true', recordDate: today() });
    const [removing, setRemoving] = useState<CheckRecord | null>(null);
    const key = ['checkRecords', item.equipmentId];
    const query = useQuery({
        queryKey: key,
        queryFn: async () => (await list<CheckRecord>(`${EIGHTD}/EquipmentCheckRecords`, {
            filter: `equipmentId eq ${odataString(item.equipmentId)}`, orderby: 'recordDate desc', top: 200,
        })).rows,
    });
    const done = (message: string) => () => {
        toast.success(message);
        void client.invalidateQueries({ queryKey: key });
    };
    const add = useMutation({
        mutationFn: () => http.post(`${EIGHTD}/EquipmentCheckRecords`, {
            equipmentId: item.equipmentId, equipmentClass: item.equipmentClass, departmentId: item.departmentId,
            checkItem: draft.checkItem.trim(), reading: draft.reading || null, uom: draft.uom || null,
            conforming: draft.conforming === 'true', recordDate: draft.recordDate || null,
        }),
        onSuccess: () => {
            done('Đã thêm kết quả kiểm tra.')();
            setDraft((d) => ({ ...d, checkItem: '', reading: '' }));
        },
        onError: (e) => toast.error(errorMessage(e)),
    });
    const remove = useMutation({
        mutationFn: (id: string) => http.delete(`${EIGHTD}/EquipmentCheckRecords(${id})`),
        onSuccess: done('Đã xóa.'),
        onError: (e) => toast.error(errorMessage(e)),
    });
    const submit = (e: FormEvent) => {
        e.preventDefault();
        if (draft.checkItem.trim()) add.mutate();
    };

    return (
        <Section icon={Gauge} title="Kiểm tra định kỳ" description="Dữ liệu so sánh cho phân tích Is / Is-Not.">
            {query.isLoading ? <Loading /> : query.isError ? <ErrorState error={query.error} /> : (
                <DataTable
                    caption="Kết quả kiểm tra định kỳ"
                    rows={query.data ?? []}
                    rowKey={(r) => r.ID}
                    empty={<Empty title="Chưa có kết quả kiểm tra định kỳ" />}
                    columns={[
                        { header: 'Ngày', render: (r) => fmtDate(r.recordDate) },
                        { header: 'Hạng mục', render: (r) => r.checkItem },
                        { header: 'Giá trị', render: (r) => `${r.reading ?? '—'} ${r.uom ?? ''}` },
                        { header: 'Kết luận', render: (r) => <Pill tone={r.conforming ? 'success' : 'danger'}>{r.conforming ? 'Đạt' : 'Không đạt'}</Pill> },
                        ...(can('equipment') ? [{
                            header: 'Thao tác',
                            render: (r: CheckRecord) => (
                                <Button type="button" variant="ghost" size="icon" aria-label={`Xóa ${r.recordId}`} onClick={() => setRemoving(r)}>
                                    <Trash2 className="h-4 w-4" aria-hidden />
                                </Button>
                            ),
                        }] : []),
                    ]}
                />
            )}
            {can('equipment') ? (
                <form onSubmit={submit} className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] xl:items-end">
                    <Field label="Hạng mục" required><Input value={draft.checkItem} maxLength={160} onChange={(e) => setDraft({ ...draft, checkItem: e.target.value })} /></Field>
                    <Field label="Giá trị"><Input value={draft.reading} maxLength={60} onChange={(e) => setDraft({ ...draft, reading: e.target.value })} /></Field>
                    <Field label="Đơn vị"><Input value={draft.uom} maxLength={20} onChange={(e) => setDraft({ ...draft, uom: e.target.value })} /></Field>
                    <Field label="Kết luận"><Select value={draft.conforming} options={{ true: 'Đạt', false: 'Không đạt' }} onChange={(e) => setDraft({ ...draft, conforming: e.target.value })} /></Field>
                    <Field label="Ngày"><Input type="date" max={today()} value={draft.recordDate} onChange={(e) => setDraft({ ...draft, recordDate: e.target.value })} /></Field>
                    <Button type="submit" disabled={!draft.checkItem.trim() || add.isPending}>Thêm</Button>
                </form>
            ) : <p className="mt-2 text-xs text-muted-foreground">Thêm hoặc xóa: {deniedReason('equipment')}</p>}
            <Modal
                open={Boolean(removing)}
                onClose={() => setRemoving(null)}
                title="Xóa kết quả kiểm tra?"
                description={removing ? `${removing.checkItem}, ngày ${fmtDate(removing.recordDate)}. Không hoàn tác được.` : undefined}
                footer={
                    <>
                        <Button type="button" variant="outline" onClick={() => setRemoving(null)}>Hủy</Button>
                        <Button type="button" variant="destructive" onClick={() => { if (removing) remove.mutate(removing.ID); setRemoving(null); }}>Xóa</Button>
                    </>
                }
            >
                <p className="text-sm">Dữ liệu này đang được dùng làm mẫu so sánh khi điều tra.</p>
            </Modal>
        </Section>
    );
}

function EquipmentDetail({ item, departmentName }: { item: Equipment; departmentName: string }) {
    const incidents = useQuery({
        queryKey: ['incidents', 'equipment', item.equipmentId],
        queryFn: async () => (await list<Incident>(`${EIGHTD}/Incidents`, {
            filter: `equipmentId eq ${odataString(item.equipmentId)}`, orderby: 'foundDate desc', top: 100,
        })).rows,
    });
    const maintenance = useQuery({
        queryKey: ['maintenance'],
        queryFn: async () => (await callFunction<{ groups?: MaintenanceGroup[] }>('listMaintenanceHistory')).groups ?? [],
    });
    const groups = (maintenance.data ?? []).filter((g) => g.equipmentClass === item.equipmentClass);

    return (
        <div className="min-w-0 space-y-4">
            <Section icon={Microscope} title={`${item.equipmentId} · ${item.name ?? ''}`}>
                <Facts
                    items={[
                        ['Loại', label(EQUIPMENT_CLASS, item.equipmentClass)],
                        ['Model', item.model],
                        ['Số sê-ri', item.serialNumber],
                        ['Khoa/phòng', departmentName],
                        ['Vị trí', item.location],
                        ['Đưa vào sử dụng', fmtDate(item.commissionedOn)],
                    ]}
                />
            </Section>
            <Section title="Lịch sử sự cố" icon={ClipboardList}>
                {incidents.isLoading ? <Loading /> : incidents.isError ? <ErrorState error={incidents.error} /> : (
                    <DataTable
                        caption="Lịch sử sự cố của thiết bị"
                        rows={incidents.data ?? []}
                        rowKey={(r) => r.ID}
                        href={(r) => `/incidents/${r.ID}`}
                        empty={<Empty title="Chưa ghi nhận sự cố" />}
                        columns={[
                            { header: 'Mã sự cố', render: (r) => <Code>{r.incidentId}</Code> },
                            { header: 'Phát hiện', render: (r) => fmtDate(r.foundDate) },
                            { header: 'Mô tả', render: (r) => r.symptomShortText },
                            { header: 'Ngừng máy', render: (r) => fmtMinutes(r.downtimeMinutes) },
                            { header: 'Trạng thái', render: (r) => <IncidentStatusPill value={r.status} /> },
                        ]}
                    />
                )}
            </Section>
            <CheckRecords item={item} />
            <Section icon={Wrench} title="Lịch sử đề xuất bảo trì" description="Đề xuất đã duyệt cho cùng loại thiết bị.">
                {maintenance.isLoading ? <Loading /> : maintenance.isError ? <ErrorState error={maintenance.error} /> : !groups.length ? (
                    <Empty title="Chưa có đề xuất bảo trì được duyệt" />
                ) : (
                    <div className="space-y-3">
                        {groups.map((g) => (
                            <div key={g.incidentTypeCode}>
                                <h3 className="text-sm font-semibold">
                                    {g.incidentTypeText || g.incidentTypeCode} · {g.occurrenceCount} lần
                                    {g.latestGapDays !== null && ` · cách nhau ${g.latestGapDays} ngày (gần nhất)`}
                                </h3>
                                <ul className="mt-1 space-y-2">{g.proposals.map((p) => <ProposalItem key={`${p.reportID}-${p.id}`} proposal={p} />)}</ul>
                            </div>
                        ))}
                    </div>
                )}
            </Section>
        </div>
    );
}

export default function EquipmentPage() {
    const [params, setParams] = useSearchParams();
    const [term, setTerm] = useState('');
    const [department, setDepartment] = useState('');
    const equipment = useEquipment();
    const departments = useDepartments();
    const departmentName = (id: string | null) => departments.data?.find((d) => d.departmentId === id)?.name ?? id ?? '';

    const needle = term.trim().toLowerCase();
    const rows = (equipment.data ?? []).filter((e) =>
        (!department || e.departmentId === department)
        && (!needle || [e.equipmentId, e.name, e.model].some((v) => v?.toLowerCase().includes(needle))));
    const selected = equipment.data?.find((e) => e.equipmentId === params.get('id')) ?? rows[0];

    return (
        <>
            <MasterDataHeader note="Danh mục thiết bị, lịch sử sự cố, kết quả kiểm tra định kỳ (dùng cho phân tích Is / Is-Not ở D2) và đề xuất bảo trì." />
            {equipment.isLoading ? <Loading /> : equipment.isError ? <ErrorState error={equipment.error} retry={() => void equipment.refetch()} /> : (
                <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
                    <Section title={`Thiết bị (${rows.length})`}>
                        <div className="space-y-2">
                            <Field label="Tìm kiếm"><Input type="search" value={term} placeholder="Mã, tên, model" onChange={(e) => setTerm(e.target.value)} /></Field>
                            <Field label="Khoa/phòng"><Select value={department} placeholder="Tất cả" options={(departments.data ?? []).map((d) => [d.departmentId, d.name])} onChange={(e) => setDepartment(e.target.value)} /></Field>
                        </div>
                        <ul className="mt-3 max-h-72 space-y-1 overflow-y-auto lg:max-h-[60vh]">
                            {rows.map((e) => (
                                <li key={e.equipmentId}>
                                    <button
                                        type="button"
                                        aria-current={selected?.equipmentId === e.equipmentId ? 'true' : undefined}
                                        onClick={() => setParams({ id: e.equipmentId }, { replace: true })}
                                        className={`w-full cursor-pointer rounded-lg border p-2 text-left text-sm ${selected?.equipmentId === e.equipmentId ? 'border-primary bg-primary/[0.06]' : 'border-border hover:bg-muted/60'}`}
                                    >
                                        <span className="block font-mono font-semibold">{e.equipmentId}</span>
                                        <span className="block text-muted-foreground">{e.name}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </Section>
                    {selected ? <EquipmentDetail key={selected.equipmentId} item={selected} departmentName={departmentName(selected.departmentId)} /> : <Section><Empty title="Không có thiết bị phù hợp" /></Section>}
                </div>
            )}
        </>
    );
}
