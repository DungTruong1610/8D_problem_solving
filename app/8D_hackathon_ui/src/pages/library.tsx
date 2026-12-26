import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Input } from '@cnma/react-ui';
import { MasterDataHeader } from '@/components/master-data';
import {
    Code, DataTable, Empty, ErrorState, Facts, Field, Loading, Modal, ModeBadge, Notice, Section, Select, SeverityPill,
} from '@/components/ui';
import { callAction, EIGHTD, errorMessage, list } from '@/lib/api';
import { fmtDate, fmtMinutes } from '@/lib/format';
import { ACTION_TYPE, EQUIPMENT_CLASS, INCIDENT_TYPE, ISHIKAWA, label, TASK_STATUS } from '@/lib/labels';
import type { ServiceMode } from '@/lib/types';

interface LibraryCase {
    ID: string;
    incidentId: string;
    symptomShortText: string | null;
    departmentName: string | null;
    equipmentId: string | null;
    equipmentName: string | null;
    equipmentClass: string | null;
    incidentTypeCode: string | null;
    errorCode: string | null;
    severity: string | null;
    downtimeMinutes: number | null;
    completionDate: string | null;
    rootCauseCategory: string | null;
    provenance: string | null;
    actions?: { ID: string; lineNo: number; actionType: string; actionText: string; status: string }[];
}

const PROVENANCE: Record<string, string> = { 'closed-in-app': 'Đóng trong hệ thống (đã duyệt D8)', imported: 'Dữ liệu giả lập nạp sẵn' };

interface SopAnswer {
    mode: ServiceMode;
    answer: string;
    citations: { title: string; section: string; excerpt: string }[];
}

function AskSop() {
    const [question, setQuestion] = useState('');
    const ask = useMutation({ mutationFn: () => callAction<SopAnswer>('askSop', { question: question.trim() }) });
    const submit = (e: FormEvent) => {
        e.preventDefault();
        if (question.trim()) ask.mutate();
    };
    return (
        <Section title="Tra cứu quy trình" description="Tìm trong tài liệu quy trình (giả lập) của bệnh viện. Trả lời phải đi kèm trích dẫn.">
            <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
                <Field label="Câu hỏi" className="min-w-0 flex-1 basis-60">
                    <Input value={question} maxLength={500} placeholder="Ví dụ: xử lý khi máy sinh hóa báo lỗi bơm" onChange={(e) => setQuestion(e.target.value)} />
                </Field>
                <Button type="submit" disabled={!question.trim() || ask.isPending}>{ask.isPending ? 'Đang tìm…' : 'Tra cứu'}</Button>
            </form>
            {ask.isError && <Notice tone="danger" className="mt-3">{errorMessage(ask.error)}</Notice>}
            {ask.data && (
                <div className="mt-3 space-y-2 text-sm">
                    <ModeBadge mode={ask.data.mode} />
                    <p className="whitespace-pre-wrap">{ask.data.answer || 'Không tìm thấy nội dung phù hợp.'}</p>
                    {ask.data.citations?.map((c, i) => (
                        <blockquote key={i} className="border-l-2 border-primary pl-3">
                            <p className="font-semibold">{c.title} · {c.section}</p>
                            <p className="text-muted-foreground">{c.excerpt}</p>
                        </blockquote>
                    ))}
                </div>
            )}
        </Section>
    );
}

export default function LibraryPage() {
    const [params, setParams] = useSearchParams();
    const term = params.get('q') ?? '';
    const [equipmentClass, setEquipmentClass] = useState('');
    const [selected, setSelected] = useState<LibraryCase | null>(null);
    const query = useQuery({
        queryKey: ['library'],
        queryFn: async () => (await list<LibraryCase>(`${EIGHTD}/HistoricalCases`, { orderby: 'completionDate desc', expand: 'actions', top: 1000 })).rows,
    });

    const needle = term.trim().toLowerCase();
    const rows = (query.data ?? []).filter((c) =>
        (!equipmentClass || c.equipmentClass === equipmentClass)
        && (!needle || [c.incidentId, c.symptomShortText, c.equipmentId, c.equipmentName, c.errorCode, c.departmentName]
            .some((v) => v?.toLowerCase().includes(needle))));

    return (
        <>
            <MasterDataHeader note="Hồ sơ đã đóng và đã xác minh. AI chỉ trích dẫn tiền lệ từ kho này; tiền lệ là gợi ý để kiểm tra, không phải kết luận." />
            <div className="space-y-4">
                <div className="flex flex-wrap gap-3">
                    <Field label="Tìm kiếm" className="min-w-0 flex-1 basis-60">
                        <Input type="search" placeholder="Mã sự cố, mô tả, thiết bị, mã lỗi" value={term} onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} />
                    </Field>
                    <Field label="Loại thiết bị" className="w-full sm:w-64">
                        <Select value={equipmentClass} placeholder="Tất cả" options={EQUIPMENT_CLASS} onChange={(e) => setEquipmentClass(e.target.value)} />
                    </Field>
                </div>
                <Section flush={Boolean(query.data)}>
                    {query.isLoading ? <Loading /> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : (
                        <DataTable
                            caption="Hồ sơ trong kho tri thức"
                            rows={rows}
                            rowKey={(r) => r.ID}
                            empty={<Empty title={query.data?.length ? 'Không có hồ sơ khớp tìm kiếm' : 'Kho chưa có hồ sơ'} />}
                            columns={[
                                { header: 'Mã sự cố', render: (r) => <Code>{r.incidentId}</Code> },
                                { header: 'Mô tả', className: 'min-w-44', render: (r) => r.symptomShortText },
                                { header: 'Thiết bị', className: 'min-w-36', render: (r) => r.equipmentName || r.equipmentId || '—' },
                                { header: 'Nguyên nhân', render: (r) => label(ISHIKAWA, r.rootCauseCategory) },
                                { header: 'Đóng ngày', render: (r) => fmtDate(r.completionDate) },
                                { header: 'Chi tiết', render: (r) => <Button type="button" size="sm" variant="outline" onClick={() => setSelected(r)} aria-label={`Xem ${r.incidentId}`}>Xem</Button> },
                            ]}
                        />
                    )}
                </Section>
                <AskSop />
            </div>
            {selected && (
                <Modal open wide onClose={() => setSelected(null)} title={`${selected.incidentId} · ${selected.symptomShortText ?? ''}`} description={label(PROVENANCE, selected.provenance)}>
                    <div className="space-y-3">
                        <Facts
                            items={[
                                ['Khoa/phòng', selected.departmentName],
                                ['Thiết bị', [selected.equipmentId, selected.equipmentName].filter(Boolean).join(' · ')],
                                ['Loại sự cố', label(INCIDENT_TYPE, selected.incidentTypeCode)],
                                ['Mã lỗi', selected.errorCode],
                                ['Mức độ', <SeverityPill value={selected.severity} />],
                                ['Thời gian ngừng', fmtMinutes(selected.downtimeMinutes)],
                                ['Nguyên nhân (nhóm)', label(ISHIKAWA, selected.rootCauseCategory)],
                                ['Đóng ngày', fmtDate(selected.completionDate)],
                            ]}
                        />
                        <h3 className="text-sm font-semibold">Hành động đã thực hiện</h3>
                        {!selected.actions?.length ? <p className="text-sm text-muted-foreground">Không ghi nhận hành động.</p> : (
                            <ul className="space-y-1 text-sm">
                                {[...selected.actions].sort((a, b) => a.lineNo - b.lineNo).map((a) => (
                                    <li key={a.ID}><strong>{label(ACTION_TYPE, a.actionType)}:</strong> {a.actionText} <span className="text-muted-foreground">({label(TASK_STATUS, a.status)})</span></li>
                                ))}
                            </ul>
                        )}
                    </div>
                </Modal>
            )}
        </>
    );
}
