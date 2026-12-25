import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button, Input, Textarea } from '@cnma/react-ui';
import { Plus, Trash2 } from 'lucide-react';
import { computeTimeline, FIELD_LABEL, TIME_FIELDS, type TimeField } from '../../../../../shared/incident-timeline';
import { Field, Notice, PageHeader, Section, Select, Tabs } from '@/components/ui';
import { EIGHTD, errorMessage, http } from '@/lib/api';
import { deniedReason, useAuth } from '@/lib/auth';
import { fmtMinutes } from '@/lib/format';
import { DOWNTIME_REASON, EQUIPMENT_CLASS, INCIDENT_TYPE, ORIGIN, SEVERITY, SOURCE_KIND } from '@/lib/labels';
import { useDepartments, useEquipment } from '@/lib/queries';
import type { Incident, IncidentSource } from '@/lib/types';
import { DocumentIntake, VoiceIntake, type NewSource } from './assist';
import {
    DIRECT_SOURCE, emptyForm, nextSourceId, timeFieldOf, toObservations, toPayload, validate,
    type CheckForm, type IncidentForm, type Proposal, type TimeRow,
} from './form-model';

const OTHER = '__other';

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
    return (
        <Button type="button" variant="ghost" size="icon" aria-label={label} title={label} onClick={onClick}>
            <Trash2 className="h-4 w-4" aria-hidden />
        </Button>
    );
}

export default function IncidentNewPage() {
    const { can } = useAuth();
    const navigate = useNavigate();
    const client = useQueryClient();
    const departments = useDepartments();
    const equipment = useEquipment();
    const [form, setForm] = useState<IncidentForm>(emptyForm);
    const [otherEquipment, setOtherEquipment] = useState(false);
    const [assist, setAssist] = useState('document');
    const [submitted, setSubmitted] = useState(false);

    const errors = submitted ? validate(form) : {};
    const timeline = computeTimeline(toObservations(form.times));
    const update = (change: Partial<IncidentForm>) => setForm((f) => ({ ...f, ...change }));
    const text = (key: keyof IncidentForm) => ({
        value: form[key] as string,
        onChange: (e: { target: { value: string } }) => update({ [key]: e.target.value }),
    });
    const patchAt = <T,>(rows: T[], index: number, change: Partial<T>) => rows.map((r, i) => (i === index ? { ...r, ...change } : r));

    const equipmentFields = (id: string): Partial<IncidentForm> => {
        const item = equipment.data?.find((e) => e.equipmentId.toUpperCase() === id.trim().toUpperCase());
        setOtherEquipment(Boolean(id) && !item);
        return item
            ? {
                equipmentId: item.equipmentId, equipmentName: item.name ?? '', equipmentClass: item.equipmentClass ?? '',
                equipmentModel: item.model ?? '', location: item.location ?? '', departmentId: item.departmentId ?? '',
            }
            : { equipmentId: id, equipmentName: '', equipmentClass: '', equipmentModel: '', location: '' };
    };

    const addSource = (source: NewSource, proposals: Proposal[] = []) => {
        const sourceId = nextSourceId(form.sources);
        const change: Partial<IncidentForm> = { sources: [...form.sources, { ...source, sourceId }] };
        const times: TimeRow[] = [];
        for (const p of proposals) {
            const time = timeFieldOf(p.field);
            if (time) times.push({ field: time, at: p.value, sourceId, locator: p.locator });
            else if (p.field === 'equipment.equipmentId') Object.assign(change, equipmentFields(p.value));
            else if (p.field === 'symptomShortText') change.symptomShortText = p.value;
            else if (p.field === 'errorCode') change.errorCode = p.value;
        }
        if (times.length) change.times = [...form.times, ...times];
        if (!proposals.length && !form.description) change.description = source.text;
        update(change);
    };

    const save = useMutation({
        mutationFn: async () => (await http.post<Incident>(`${EIGHTD}/Incidents`, toPayload(form, departments.data ?? []))).data,
        onSuccess: (incident) => {
            void client.invalidateQueries();
            toast.success(`Đã ghi nhận sự cố ${incident.incidentId}.`);
            navigate(`/incidents/${incident.ID}`);
        },
    });

    const submit = (e: FormEvent) => {
        e.preventDefault();
        setSubmitted(true);
        if (Object.keys(validate(form)).length) return void toast.error('Còn trường chưa hợp lệ. Xem các dòng báo lỗi.');
        save.mutate();
    };

    if (!can('report')) {
        return (
            <>
                <PageHeader title="Ghi nhận sự cố" back={{ to: '/incidents', label: 'Danh sách sự cố' }} />
                <Notice tone="warning">{deniedReason('report')}</Notice>
            </>
        );
    }

    const sourceOptions: [string, string][] = [
        [DIRECT_SOURCE, 'Người báo ghi nhận trực tiếp'],
        ...form.sources.map((s): [string, string] => [s.sourceId, `${s.sourceId} · ${s.title || 'Chưa đặt tên'}`]),
    ];
    const patchSource = (i: number, change: Partial<IncidentSource>) => update({ sources: patchAt(form.sources, i, change) });
    const patchCheck = (i: number, change: Partial<CheckForm>) => update({ checks: patchAt(form.checks, i, change) });
    const patchTime = (i: number, change: Partial<TimeRow>) => update({ times: patchAt(form.times, i, change) });

    return (
        <>
            <PageHeader
                title="Ghi nhận sự cố"
                description="Nhập những gì biết được. Trường chưa biết hãy để trống; không ghi tên hay thông tin người bệnh."
                back={{ to: '/incidents', label: 'Danh sách sự cố' }}
            />
            <form onSubmit={submit} noValidate className="space-y-4">
                <Section title="Hỗ trợ nhập liệu" description="Không bắt buộc. Kết quả chỉ là đề xuất cho đến khi bạn xác nhận.">
                    <Tabs label="Cách hỗ trợ nhập" value={assist} onChange={setAssist} tabs={[['document', 'Từ phiếu / biên bản'], ['voice', 'Bằng giọng nói']]}>
                        {assist === 'document' ? <DocumentIntake onApply={addSource} /> : <VoiceIntake onApply={(s) => addSource(s)} />}
                    </Tabs>
                </Section>

                <Section title="Sự cố">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <Field label="Mô tả ngắn" required error={errors.symptomShortText} className="sm:col-span-2 lg:col-span-4">
                            <Input maxLength={255} {...text('symptomShortText')} />
                        </Field>
                        <Field label="Loại sự cố">
                            <Select placeholder="Chưa phân loại" options={INCIDENT_TYPE} {...text('incidentTypeCode')} />
                        </Field>
                        <Field label="Mức độ (vận hành)" required error={errors.severity}>
                            <Select placeholder="Chọn…" options={SEVERITY} {...text('severity')} />
                        </Field>
                        <Field label="Ngày phát hiện" required error={errors.foundDate}>
                            <Input type="date" {...text('foundDate')} />
                        </Field>
                        <Field label="Mã lỗi trên thiết bị">
                            <Input maxLength={30} {...text('errorCode')} />
                        </Field>
                        <Field label="Diễn biến" className="sm:col-span-2 lg:col-span-4">
                            <Textarea rows={3} maxLength={2000} {...text('description')} />
                        </Field>
                    </div>
                </Section>

                <Section title="Thiết bị">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <Field label="Thiết bị" hint={equipment.isError ? errorMessage(equipment.error) : undefined}>
                            <Select
                                value={otherEquipment ? OTHER : form.equipmentId}
                                placeholder="Chưa xác định"
                                options={[
                                    ...(equipment.data ?? []).map((e): [string, string] => [e.equipmentId, `${e.equipmentId} · ${e.name ?? ''}`]),
                                    [OTHER, 'Thiết bị chưa có trong danh mục'],
                                ]}
                                onChange={(e) => {
                                    if (e.target.value === OTHER) {
                                        update(equipmentFields(''));
                                        setOtherEquipment(true);
                                    } else update(equipmentFields(e.target.value));
                                }}
                            />
                        </Field>
                        <Field label="Khoa/phòng" required error={errors.departmentId}>
                            <Select placeholder="Chọn…" options={(departments.data ?? []).map((d) => [d.departmentId, d.name])} {...text('departmentId')} />
                        </Field>
                        {otherEquipment && (
                            <>
                                <Field label="Mã thiết bị"><Input maxLength={30} {...text('equipmentId')} /></Field>
                                <Field label="Tên thiết bị"><Input maxLength={160} {...text('equipmentName')} /></Field>
                                <Field label="Loại thiết bị"><Select placeholder="Chọn…" options={EQUIPMENT_CLASS} {...text('equipmentClass')} /></Field>
                                <Field label="Model"><Input maxLength={80} {...text('equipmentModel')} /></Field>
                            </>
                        )}
                        <Field label="Vị trí"><Input maxLength={120} {...text('location')} /></Field>
                    </div>
                </Section>

                <Section title="Ảnh hưởng và người liên quan" description="Ghi vai trò, không ghi họ tên.">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <Field label="Ảnh hưởng vận hành" className="sm:col-span-2"><Input maxLength={500} {...text('operationalImpact')} /></Field>
                        <Field label="Số lượng bị ảnh hưởng" hint="Để trống nếu chưa biết." error={errors.affectedCount}>
                            <Input inputMode="numeric" {...text('affectedCount')} />
                        </Field>
                        <Field label="Đơn vị"><Input maxLength={20} placeholder="mẫu, ca, lượt…" {...text('affectedUnit')} /></Field>
                        <Field label="Người báo (vai trò)"><Input maxLength={120} {...text('reportedBy')} /></Field>
                        <Field label="Người điều phối (vai trò)"><Input maxLength={120} {...text('coordinator')} /></Field>
                        <Field label="Số tham chiếu"><Input maxLength={60} {...text('referenceNumber')} /></Field>
                    </div>
                </Section>

                <Section
                    title="Nguồn thông tin"
                    description="Phiếu, biên bản, nhật ký thiết bị. Giữ nguyên văn để đối chiếu."
                    actions={
                        <Button type="button" variant="outline" size="sm" onClick={() => update({ sources: [...form.sources, { sourceId: nextSourceId(form.sources), kind: 'handover-note', title: '', text: '', origin: 'manual' }] })}>
                            <Plus className="h-4 w-4" aria-hidden /> Thêm nguồn
                        </Button>
                    }
                >
                    {!form.sources.length && <p className="text-sm text-muted-foreground">Chưa có nguồn nào.</p>}
                    <div className="space-y-3">
                        {form.sources.map((s, i) => (
                            <fieldset key={s.sourceId} className="rounded-lg border border-border p-3">
                                <legend className="px-1 text-sm font-semibold">{s.sourceId} · {ORIGIN[s.origin] ?? s.origin}</legend>
                                <div className="grid gap-3 sm:grid-cols-[14rem_1fr_auto] sm:items-end">
                                    <Field label="Loại"><Select value={s.kind} options={SOURCE_KIND} onChange={(e) => patchSource(i, { kind: e.target.value })} /></Field>
                                    <Field label="Tiêu đề"><Input value={s.title} maxLength={200} onChange={(e) => patchSource(i, { title: e.target.value })} /></Field>
                                    <RemoveButton
                                        label={`Xóa nguồn ${s.sourceId}`}
                                        onClick={() => update({
                                            sources: form.sources.filter((_, k) => k !== i),
                                            times: form.times.filter((t) => t.sourceId !== s.sourceId),
                                        })}
                                    />
                                </div>
                                <Field label="Nội dung" className="mt-3"><Textarea rows={3} value={s.text} onChange={(e) => patchSource(i, { text: e.target.value })} /></Field>
                            </fieldset>
                        ))}
                    </div>
                </Section>

                <Section
                    title="Các mốc thời gian"
                    description="Mỗi giá trị gắn với một nguồn. Nếu hai nguồn khác nhau, cứ ghi cả hai. Giờ Việt Nam."
                    actions={
                        <Button type="button" variant="outline" size="sm" onClick={() => update({ times: [...form.times, { field: 'stoppedAt', at: '', sourceId: form.sources[0]?.sourceId ?? DIRECT_SOURCE, locator: '' }] })}>
                            <Plus className="h-4 w-4" aria-hidden /> Thêm mốc
                        </Button>
                    }
                >
                    <div className="space-y-3">
                        {form.times.map((t, i) => (
                            <div key={i} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.4fr_1fr_auto] lg:items-end">
                                <Field label="Mốc"><Select value={t.field} options={TIME_FIELDS.map((f) => [f, FIELD_LABEL[f]])} onChange={(e) => patchTime(i, { field: e.target.value as TimeField })} /></Field>
                                <Field label="Thời điểm"><Input type="datetime-local" value={t.at} onChange={(e) => patchTime(i, { at: e.target.value })} /></Field>
                                <Field label="Nguồn"><Select value={t.sourceId} options={sourceOptions} onChange={(e) => patchTime(i, { sourceId: e.target.value })} /></Field>
                                <Field label="Vị trí trong nguồn"><Input value={t.locator} maxLength={120} placeholder="trang 1, dòng 4" onChange={(e) => patchTime(i, { locator: e.target.value })} /></Field>
                                <RemoveButton label="Xóa mốc" onClick={() => update({ times: form.times.filter((_, k) => k !== i) })} />
                            </div>
                        ))}
                    </div>
                    {timeline.conflicts.length > 0 ? (
                        <Notice tone="warning" className="mt-3">
                            Nguồn mâu thuẫn ở: {timeline.conflicts.map((f) => FIELD_LABEL[f]).join(', ')}. Vẫn lưu được; xác nhận giá trị đúng khi điều tra.
                        </Notice>
                    ) : (
                        <p className="mt-3 text-sm text-muted-foreground">
                            Thời gian ngừng: <strong>{fmtMinutes(timeline.downtimeMinutes)}</strong>
                            {timeline.downtimeReason ? ` (${DOWNTIME_REASON[timeline.downtimeReason]})` : ''}
                        </p>
                    )}
                </Section>

                <Section
                    title="Kết quả kiểm tra thiết bị"
                    description="Chỉ ghi số đo thực tế. Để trống kết luận nếu chưa quyết định."
                    actions={
                        <Button type="button" variant="outline" size="sm" onClick={() => update({ checks: [...form.checks, { checkItem: '', reading: '', lowerLimit: '', upperLimit: '', uom: '', result: '' }] })}>
                            <Plus className="h-4 w-4" aria-hidden /> Thêm dòng
                        </Button>
                    }
                >
                    <div className="space-y-3">
                        {form.checks.map((c, i) => (
                            <div key={i} className="grid grid-cols-2 gap-3 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_auto] lg:items-end">
                                <Field label="Hạng mục" className="col-span-2 lg:col-span-1"><Input value={c.checkItem} maxLength={160} onChange={(e) => patchCheck(i, { checkItem: e.target.value })} /></Field>
                                <Field label="Giá trị đo"><Input value={c.reading} maxLength={60} onChange={(e) => patchCheck(i, { reading: e.target.value })} /></Field>
                                <Field label="Giới hạn dưới"><Input inputMode="decimal" value={c.lowerLimit} onChange={(e) => patchCheck(i, { lowerLimit: e.target.value })} /></Field>
                                <Field label="Giới hạn trên"><Input inputMode="decimal" value={c.upperLimit} onChange={(e) => patchCheck(i, { upperLimit: e.target.value })} /></Field>
                                <Field label="Đơn vị"><Input value={c.uom} maxLength={20} onChange={(e) => patchCheck(i, { uom: e.target.value })} /></Field>
                                <Field label="Kết luận"><Select value={c.result} placeholder="Chưa kết luận" options={{ Pass: 'Đạt', Fail: 'Không đạt' }} onChange={(e) => patchCheck(i, { result: e.target.value })} /></Field>
                                <RemoveButton label="Xóa dòng kiểm tra" onClick={() => update({ checks: form.checks.filter((_, k) => k !== i) })} />
                            </div>
                        ))}
                        {!form.checks.length && <p className="text-sm text-muted-foreground">Chưa có dòng kiểm tra.</p>}
                    </div>
                    {errors.checks && <p role="alert" className="mt-2 text-sm font-medium text-destructive">{errors.checks}</p>}
                </Section>

                {save.isError && <Notice tone="danger">{errorMessage(save.error)}</Notice>}
                <div className="flex flex-wrap justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => navigate('/incidents')}>Hủy</Button>
                    <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Đang lưu…' : 'Lưu sự cố'}</Button>
                </div>
            </form>
        </>
    );
}
