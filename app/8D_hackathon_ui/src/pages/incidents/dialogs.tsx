import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { toast } from 'sonner';
import { Button, Input, Textarea } from '@cnma/react-ui';
import { computeTimeline, FIELD_LABEL } from '../../../../../shared/incident-timeline';
import type { IncidentPayload } from '../../../../../srv/src/domain/eightd/types';
import { Facts, Field, FileButton, Modal, Notice, Pill, Select, SeverityPill } from '@/components/ui';
import { callAction, EIGHTD, errorMessage, list, odataString } from '@/lib/api';
import { fmtMinutes, today } from '@/lib/format';
import { parsePayload, type SampleEntry } from '@/lib/incident';
import type { Incident } from '@/lib/types';

/** "Bắt đầu điều tra 8D" for a recorded incident. */
export function StartEightDDialog({ incident, onClose }: { incident: Incident; onClose: () => void }) {
    const navigate = useNavigate();
    const client = useQueryClient();
    const [title, setTitle] = useState(incident.symptomShortText ?? '');
    const [dueDate, setDueDate] = useState('');
    const [coordinator, setCoordinator] = useState(incident.coordinator ?? '');
    const past = Boolean(dueDate) && dueDate < today();
    const start = useMutation({
        mutationFn: () => callAction<string>('startEightD', { incidentKey: incident.ID, title, dueDate, coordinator }),
        onSuccess: (reportID) => {
            void client.invalidateQueries();
            toast.success('Đã mở hồ sơ điều tra 8D.');
            navigate(`/8d/${reportID}`);
        },
        onError: (e) => toast.error(errorMessage(e)),
    });

    return (
        <Modal
            open
            onClose={onClose}
            title="Bắt đầu điều tra 8D"
            description={`${incident.incidentId}. Máy chủ lấy dữ liệu đã lưu của sự cố để phân tích.`}
            footer={
                <>
                    <Button type="button" variant="outline" onClick={onClose}>Hủy</Button>
                    <Button type="button" disabled={start.isPending || past} onClick={() => start.mutate()}>
                        {start.isPending ? 'Đang mở hồ sơ…' : 'Bắt đầu điều tra'}
                    </Button>
                </>
            }
        >
            <div className="space-y-3">
                <Field label="Tên hồ sơ">
                    <Input value={title} maxLength={255} onChange={(e) => setTitle(e.target.value)} />
                </Field>
                <Field label="Hạn hoàn tất" hint="Để trống nếu chưa cam kết." error={past ? 'Hạn không được ở quá khứ.' : undefined}>
                    <Input type="date" min={today()} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </Field>
                <Field label="Người điều phối (vai trò)">
                    <Input value={coordinator} maxLength={100} onChange={(e) => setCoordinator(e.target.value)} />
                </Field>
            </div>
        </Modal>
    );
}

const isConflict = (error: unknown) => isAxiosError(error) && error.response?.status === 409;

/** Route of the record that already holds this incident id: its 8D report first, else the incident. */
async function findExisting(incidentId: string): Promise<string | null> {
    const params = { filter: `incidentId eq ${odataString(incidentId)}`, select: 'ID', top: 1 };
    const report = (await list<{ ID: string }>(`${EIGHTD}/Reports`, params)).rows[0];
    if (report) return `/8d/${report.ID}`;
    const incident = (await list<{ ID: string }>(`${EIGHTD}/Incidents`, params)).rows[0];
    return incident ? `/incidents/${incident.ID}` : null;
}

async function fetchJson(path: string): Promise<string> {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`Không tải được ${path} (${res.status}).`);
    return res.text();
}

/** JSON import: preview what was read, then analyse it. */
export function ImportDialog({ onClose }: { onClose: () => void }) {
    const navigate = useNavigate();
    const client = useQueryClient();
    const [text, setText] = useState('');
    const [sample, setSample] = useState('');
    const samples = useQuery({
        queryKey: ['samples'],
        queryFn: async () => {
            const parsed = JSON.parse(await fetchJson('./samples/index.json')) as SampleEntry[] | { samples: SampleEntry[] };
            return (Array.isArray(parsed) ? parsed : parsed.samples).filter((s) => s.file);
        },
    });

    let payload: IncidentPayload | null = null;
    let problem = '';
    if (text.trim()) {
        try {
            payload = parsePayload(text);
        } catch (e) {
            problem = errorMessage(e);
        }
    }
    const timeline = payload ? computeTimeline(payload.observations) : null;

    const analyze = useMutation({
        mutationFn: (body: string) => callAction<string>('analyzeFromJson', { payload: body, title: payload?.symptomShortText ?? '' }),
        onSuccess: (reportID) => {
            void client.invalidateQueries();
            toast.success('Đã nhập dữ liệu, đang phân tích.');
            navigate(`/8d/${reportID}`);
        },
        onError: (e) => {
            if (!isConflict(e)) toast.error(errorMessage(e));
        },
    });
    // Tied to the text that was sent, so editing the JSON clears the message.
    const conflictId = isConflict(analyze.error) && analyze.variables === text ? payload?.incidentId : undefined;
    const existing = useQuery({
        queryKey: ['existing', conflictId],
        enabled: Boolean(conflictId),
        queryFn: () => findExisting(conflictId ?? ''),
    });

    const pickSample = async (file: string) => {
        setSample(file);
        if (!file) return;
        try {
            setText(await fetchJson(`./samples/${file.replace(/^.*\//, '')}`));
        } catch (e) {
            toast.error(errorMessage(e));
        }
    };

    const pickFile = async (file: File) => {
        if (file.size > 2 * 1024 * 1024) return void toast.error('Tệp JSON lớn hơn 2 MB.');
        setSample('');
        setText(await file.text());
    };

    return (
        <Modal
            open
            wide
            onClose={onClose}
            title="Nhập sự cố từ JSON"
            description="Xem trước nội dung đã đọc, sau đó nhập và phân tích 8D."
            footer={
                <>
                    <Button type="button" variant="outline" onClick={onClose}>Hủy</Button>
                    <Button type="button" disabled={!payload || analyze.isPending} onClick={() => analyze.mutate(text)}>
                        {analyze.isPending ? 'Đang gửi…' : 'Nhập và phân tích 8D'}
                    </Button>
                </>
            }
        >
            <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Mẫu dữ liệu giả lập" hint={samples.isError ? 'Chưa có danh sách mẫu.' : undefined}>
                        <Select
                            value={sample}
                            onChange={(e) => void pickSample(e.target.value)}
                            placeholder="Chọn mẫu…"
                            options={(samples.data ?? []).map((s) => [s.file, `${s.incidentId} · ${s.symptom}`])}
                        />
                    </Field>
                    <div className="self-end">
                        <FileButton label="Hoặc chọn tệp .json" accept=".json,application/json" onFile={(f) => void pickFile(f)} />
                    </div>
                </div>
                <Field label="Nội dung JSON" error={problem || undefined}>
                    <Textarea rows={8} className="font-mono text-xs" value={text} spellCheck={false} onChange={(e) => { setSample(''); setText(e.target.value); }} />
                </Field>
                {payload && timeline && (
                    <div className="rounded-lg border border-border p-3">
                        <h3 className="mb-2 text-sm font-semibold">Xem trước</h3>
                        <Facts
                            items={[
                                ['Mã sự cố', payload.incidentId],
                                ['Mô tả', payload.symptomShortText],
                                ['Mức độ', <SeverityPill value={payload.severity} />],
                                ['Khoa/phòng', payload.department?.name],
                                ['Thiết bị', [payload.equipment?.equipmentId, payload.equipment?.name].filter(Boolean).join(' · ')],
                                ['Ngày phát hiện', payload.foundDate],
                                ['Số nguồn', payload.sources?.length ?? 0],
                                ['Số mốc/quan sát', payload.observations?.length ?? 0],
                                ['Số kết quả kiểm tra', payload.checks?.length ?? 0],
                                ['Thời gian ngừng', fmtMinutes(timeline.downtimeMinutes)],
                            ]}
                        />
                        {timeline.conflicts.length > 0 && (
                            <Notice tone="warning" className="mt-3">
                                Nguồn mâu thuẫn: {timeline.conflicts.map((f) => <Pill key={f} tone="danger" className="mr-1">{FIELD_LABEL[f]}</Pill>)}
                                Cần xác nhận trong tab Dòng thời gian.
                            </Notice>
                        )}
                    </div>
                )}
                {conflictId && (
                    <div role="alert" ref={(el) => el?.scrollIntoView({ block: 'nearest' })}>
                        <Notice tone="warning">
                            <p className="break-words">{errorMessage(analyze.error)}</p>
                            {existing.data ? (
                                <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => navigate(existing.data ?? '/incidents')}>Mở hồ sơ hiện có</Button>
                            ) : <p className="mt-1">{existing.isFetching ? 'Đang tìm hồ sơ hiện có…' : 'Không tìm thấy hồ sơ để mở.'}</p>}
                        </Notice>
                    </div>
                )}
            </div>
        </Modal>
    );
}
