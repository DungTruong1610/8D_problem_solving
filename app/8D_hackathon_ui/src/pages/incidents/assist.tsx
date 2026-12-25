import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button, Input, Textarea } from '@cnma/react-ui';
import { Mic, Square } from 'lucide-react';
import { Field, FileButton, ModeBadge, Notice, Select } from '@/components/ui';
import { callAction, errorMessage } from '@/lib/api';
import { readBase64, toWav } from '@/lib/format';
import { SOURCE_KIND } from '@/lib/labels';
import { useIntegrationStatus } from '@/lib/queries';
import type { IncidentSource, ServiceMode } from '@/lib/types';
import { timeFieldOf, toProposals, type Proposal } from './form-model';

const MAX_BYTES = 10 * 1024 * 1024;

interface Extraction {
    mode: ServiceMode;
    provider: string;
    text: string;
    fields: { field: string; value: string; locator?: string; label?: string }[];
    message: string | null;
}
interface Transcription {
    mode: ServiceMode;
    provider: string;
    transcript: string;
    message: string | null;
}

export type NewSource = Omit<IncidentSource, 'sourceId'>;

const MIME: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic' };

function useMode(service: 'smartreader' | 'smartvoice') {
    return useIntegrationStatus().data?.services.find((s) => s.id === service);
}

export function DocumentIntake({ onApply }: { onApply: (source: NewSource, proposals: Proposal[]) => void }) {
    const status = useMode('smartreader');
    const [result, setResult] = useState<Extraction | null>(null);
    const [proposals, setProposals] = useState<Proposal[]>([]);
    const [text, setText] = useState('');
    const [kind, setKind] = useState('incident-slip');
    const [fileName, setFileName] = useState('');

    const extract = useMutation({
        mutationFn: async (file: File) => {
            const mediaType = MIME[file.name.split('.').pop()?.toLowerCase() ?? ''];
            if (!mediaType) throw new Error('Chỉ nhận tệp PDF, JPG, PNG hoặc HEIC.');
            if (file.size > MAX_BYTES) throw new Error('Tệp lớn hơn 10 MB.');
            return callAction<Extraction>('extractDocument', { fileName: file.name, mediaType, content: await readBase64(file) });
        },
        onSuccess: (data) => {
            setResult(data);
            setText(data.text ?? '');
            setProposals(toProposals(data.fields ?? []));
        },
    });

    const pick = (file: File) => {
        setResult(null);
        setFileName(file.name);
        extract.mutate(file);
    };

    const patch = (index: number, change: Partial<Proposal>) =>
        setProposals((list) => list.map((p, i) => (i === index ? { ...p, ...change } : p)));

    const apply = () => {
        onApply(
            { kind, title: fileName, text, origin: result?.mode === 'mock' ? 'smartreader-mock' : 'smartreader' },
            proposals.filter((p) => p.use && p.value.trim()),
        );
        toast.success('Đã đưa các trường đã chọn vào biểu mẫu. Hãy kiểm tra lại trước khi lưu.');
        setResult(null);
    };

    return (
        <div className="space-y-3">
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                Đọc phiếu báo sự cố hoặc biên bản (chữ in). <ModeBadge mode={result?.mode ?? status?.mode} />
                {status?.mode === 'mock' && <span>Kết quả MOCK là dữ liệu giả lập, không phải nội dung tệp của bạn.</span>}
            </p>
            <div className="flex flex-wrap items-center gap-2">
                <FileButton label="Chọn tệp phiếu / biên bản" accept=".pdf,.jpg,.jpeg,.png,.heic" onFile={pick} disabled={extract.isPending} />
                <span className="text-xs break-all text-muted-foreground">PDF, JPG, PNG, HEIC, tối đa 10 MB{fileName ? ` · đã chọn: ${fileName}` : ''}</span>
            </div>
            {extract.isPending && <p role="status" className="text-sm">Đang đọc tài liệu…</p>}
            {extract.isError && <Notice tone="danger">{errorMessage(extract.error)}</Notice>}
            {result && result.mode === 'unavailable' && <Notice tone="warning">{result.message || 'Dịch vụ đọc tài liệu chưa sẵn sàng. Hãy nhập tay.'}</Notice>}
            {result && result.mode !== 'unavailable' && (
                <div className="space-y-3 rounded-lg border border-border p-3">
                    {result.message && <Notice>{result.message}</Notice>}
                    <div className="grid gap-3 lg:grid-cols-2">
                        <Field label="Văn bản đọc được (sửa được, sẽ lưu làm nguồn)">
                            <Textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} />
                        </Field>
                        <div className="min-w-0 space-y-2">
                            <p className="text-sm font-medium">Trường đề xuất: xác nhận hoặc sửa từng trường</p>
                            {!proposals.length && <p className="text-sm text-muted-foreground">Không đề xuất được trường nào.</p>}
                            {proposals.map((p, i) => (
                                <div key={`${p.field}-${i}`} className="rounded-md border border-border p-2">
                                    <label className="flex items-center gap-2 text-sm font-medium">
                                        <input type="checkbox" checked={p.use} onChange={(e) => patch(i, { use: e.target.checked })} />
                                        {p.label}
                                    </label>
                                    <Input
                                        type={timeFieldOf(p.field) ? 'datetime-local' : 'text'}
                                        aria-label={`Giá trị ${p.label}`}
                                        className="mt-1 w-full"
                                        value={p.value}
                                        onChange={(e) => patch(i, { value: e.target.value, use: Boolean(e.target.value) })}
                                    />
                                    <p className="mt-1 text-xs break-words text-muted-foreground">
                                        Đọc được: “{p.raw}”{p.locator ? ` · ${p.locator}` : ''}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="flex flex-wrap items-end justify-between gap-2">
                        <Field label="Loại nguồn" className="w-56">
                            <Select value={kind} onChange={(e) => setKind(e.target.value)} options={SOURCE_KIND} />
                        </Field>
                        <Button type="button" onClick={apply} disabled={!text.trim()}>Đưa vào biểu mẫu</Button>
                    </div>
                </div>
            )}
        </div>
    );
}

export function VoiceIntake({ onApply }: { onApply: (source: NewSource) => void }) {
    const status = useMode('smartvoice');
    const recorder = useRef<MediaRecorder | null>(null);
    const [recording, setRecording] = useState(false);
    const [transcript, setTranscript] = useState('');
    const [result, setResult] = useState<Transcription | null>(null);

    const transcribe = useMutation({
        mutationFn: async (audio: { blob: Blob; mediaType: string }) => {
            if (audio.blob.size > MAX_BYTES) throw new Error('Đoạn âm thanh lớn hơn 10 MB. Hãy ghi ngắn hơn.');
            return callAction<Transcription>('transcribeAudio', { mediaType: audio.mediaType, content: await readBase64(audio.blob) });
        },
        onSuccess: (data) => {
            setResult(data);
            setTranscript(data.transcript ?? '');
        },
    });

    const start = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const chunks: Blob[] = [];
            const media = new MediaRecorder(stream);
            media.ondataavailable = (e) => chunks.push(e.data);
            media.onstop = () => {
                stream.getTracks().forEach((t) => t.stop());
                toWav(new Blob(chunks, { type: media.mimeType })).then(
                    (blob) => transcribe.mutate({ blob, mediaType: 'audio/wav' }),
                    () => toast.error('Không chuyển đổi được bản ghi âm. Hãy tải tệp WAV hoặc MP3.'),
                );
            };
            media.start();
            recorder.current = media;
            setRecording(true);
        } catch {
            toast.error('Không truy cập được micro. Kiểm tra quyền của trình duyệt hoặc tải tệp âm thanh.');
        }
    };

    const stop = () => {
        recorder.current?.stop();
        setRecording(false);
    };

    const pick = (file: File) => {
        const mediaType = /\.mp3$/i.test(file.name) ? 'audio/mpeg' : /\.wav$/i.test(file.name) ? 'audio/wav' : '';
        if (!mediaType) return void toast.error('Chỉ nhận tệp WAV hoặc MP3.');
        transcribe.mutate({ blob: file, mediaType });
    };

    return (
        <div className="space-y-3">
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                Ghi âm hoặc tải lời tường trình, sửa lại văn bản trước khi dùng. <ModeBadge mode={result?.mode ?? status?.mode} />
                {status?.mode === 'mock' && <span>Kết quả MOCK là câu mẫu, không phải lời bạn vừa nói.</span>}
            </p>
            <div className="flex flex-wrap items-end gap-3">
                {recording ? (
                    <Button type="button" variant="destructive" onClick={stop}><Square className="h-4 w-4" aria-hidden /> Dừng ghi</Button>
                ) : (
                    <Button type="button" variant="outline" onClick={() => void start()} disabled={transcribe.isPending}>
                        <Mic className="h-4 w-4" aria-hidden /> Ghi âm
                    </Button>
                )}
                <FileButton label="Tải tệp WAV hoặc MP3" accept=".wav,.mp3,audio/wav,audio/mpeg" onFile={pick} disabled={recording || transcribe.isPending} />
            </div>
            {recording && <p role="status" className="text-sm font-medium text-destructive">Đang ghi âm…</p>}
            {transcribe.isPending && <p role="status" className="text-sm">Đang chuyển thành văn bản…</p>}
            {transcribe.isError && <Notice tone="danger">{errorMessage(transcribe.error)}</Notice>}
            {result && result.mode === 'unavailable' && <Notice tone="warning">{result.message || 'Dịch vụ chuyển giọng nói chưa sẵn sàng. Hãy nhập tay.'}</Notice>}
            {result && result.mode !== 'unavailable' && (
                <div className="space-y-2">
                    <Field label="Văn bản (sửa được)">
                        <Textarea rows={4} value={transcript} onChange={(e) => setTranscript(e.target.value)} />
                    </Field>
                    <Button
                        type="button"
                        disabled={!transcript.trim()}
                        onClick={() => {
                            onApply({
                                kind: 'other', title: 'Tường trình bằng giọng nói', text: transcript.trim(),
                                origin: result.mode === 'mock' ? 'smartvoice-mock' : 'smartvoice',
                            });
                            setResult(null);
                        }}
                    >
                        Thêm làm nguồn
                    </Button>
                </div>
            )}
        </div>
    );
}
