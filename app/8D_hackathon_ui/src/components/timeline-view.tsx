import { useState } from 'react';
import { Button, cn, Textarea } from '@cnma/react-ui';
import {
    FIELD_LABEL, OBSERVED_FIELDS, TIME_FIELDS, type ObservedField, type Resolution,
} from '../../../../shared/incident-timeline';
import { Empty, Field, Modal, Notice, Pill, Select, SourceTag, type Tone } from '@/components/ui';
import { fmtDateTime, fmtMinutes } from '@/lib/format';
import { DOWNTIME_REASON, label, ORIGIN, SOURCE_KIND } from '@/lib/labels';
import type { IncidentSource, Observation, Timeline } from '@/lib/types';

const STATE: Record<string, [string, Tone]> = {
    missing: ['Chưa có', 'neutral'],
    recorded: ['Đã ghi nhận, chưa xác nhận', 'warning'],
    confirmed: ['Đã xác nhận', 'success'],
    conflict: ['Mâu thuẫn', 'danger'],
    invalid: ['Không hợp lệ', 'danger'],
};

const show = (field: ObservedField, value: string) => (field === 'equipmentId' ? value : fmtDateTime(value));

export type ResolveInput = Pick<Resolution, 'field' | 'observationId' | 'note'> & { relabel: NonNullable<Resolution['relabel']> };

function ResolveDialog({ field, timeline, sources, busy, onClose, onResolve }: {
    field: ObservedField; timeline: Timeline; sources: IncidentSource[]; busy?: boolean;
    onClose: () => void; onResolve: (input: ResolveInput) => void;
}) {
    const candidates = timeline.fields[field].candidates;
    const [chosen, setChosen] = useState('');
    const [relabel, setRelabel] = useState<Record<string, string>>({});
    const [note, setNote] = useState('');
    const sourceTitle = (id: string) => sources.find((s) => s.sourceId === id)?.title ?? id;
    const targets = field === 'equipmentId' ? [] : TIME_FIELDS.filter((f) => f !== field);

    return (
        <Modal
            open
            wide
            onClose={onClose}
            title={`Xác nhận: ${FIELD_LABEL[field]}`}
            description="Chọn giá trị đúng theo căn cứ. Giá trị khác không bị xóa: được đánh dấu loại bỏ hoặc đổi sang đúng loại mốc."
            footer={
                <>
                    <Button type="button" variant="outline" onClick={onClose}>Hủy</Button>
                    <Button
                        type="button"
                        disabled={busy || !chosen || !note.trim()}
                        onClick={() => onResolve({
                            field,
                            observationId: chosen,
                            note: note.trim(),
                            relabel: Object.entries(relabel)
                                .filter(([id, to]) => to && id !== chosen)
                                .map(([observationId, to]) => ({ observationId, field: to as ObservedField })),
                        })}
                    >
                        {busy ? 'Đang lưu…' : 'Ghi quyết định'}
                    </Button>
                </>
            }
        >
            <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-medium">Giá trị được chấp nhận</legend>
                {candidates.map((o) => (
                    <div key={o.observationId} className={cn('rounded-lg border p-3', chosen === o.observationId ? 'border-primary bg-primary/5' : 'border-border')}>
                        <label className="flex cursor-pointer items-start gap-2 text-sm">
                            <input type="radio" name="chosen" className="mt-1" checked={chosen === o.observationId} onChange={() => setChosen(o.observationId)} />
                            <span className="min-w-0">
                                <strong className="text-base">{show(field, o.value)}</strong>
                                <span className="block text-muted-foreground">
                                    {sourceTitle(o.sourceId)}{o.locator ? ` · ${o.locator}` : ''}
                                </span>
                            </span>
                        </label>
                        {chosen && chosen !== o.observationId && targets.length > 0 && (
                            <Field label="Giá trị này thực ra là" className="mt-2 sm:ml-6 sm:max-w-sm">
                                <Select
                                    value={relabel[o.observationId] ?? ''}
                                    onChange={(e) => setRelabel({ ...relabel, [o.observationId]: e.target.value })}
                                    placeholder="Không dùng (loại bỏ)"
                                    options={targets.map((t) => [t, FIELD_LABEL[t]])}
                                />
                            </Field>
                        )}
                    </div>
                ))}
            </fieldset>
            <Field label="Căn cứ" required hint="Ví dụ: nhật ký thiết bị ghi 08:05, 08:15 là giờ người trực gọi báo." className="mt-3">
                <Textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
        </Modal>
    );
}

/** Derived times, conflicts and the sources side by side. Values come only from shared/incident-timeline. */
export function TimelineView({ timeline, sources, observations, onResolve, busy }: {
    timeline: Timeline;
    sources: IncidentSource[];
    observations: Observation[];
    /** Present only for people allowed to settle times; resolves when saved. */
    onResolve?: (input: ResolveInput) => Promise<unknown>;
    busy?: boolean;
}) {
    const [resolving, setResolving] = useState<ObservedField | null>(null);
    const conflicted = new Set(timeline.conflicts);
    const fields = OBSERVED_FIELDS.filter((f) => f !== 'equipmentId' || timeline.fields[f].candidates.length > 0);

    return (
        <div className="space-y-4">
            {timeline.conflicts.length > 0 && (
                <Notice tone="danger">
                    <strong>Các nguồn đang mâu thuẫn:</strong> {timeline.conflicts.map((f) => FIELD_LABEL[f]).join(', ')}. Hệ thống
                    không tự chọn giá trị; cần người có thẩm quyền xác nhận kèm căn cứ.
                </Notice>
            )}
            {timeline.warnings.map((w) => <Notice key={w} tone="warning">{w}</Notice>)}

            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {fields.map((field) => {
                    const state = timeline.fields[field];
                    const [text, tone] = STATE[state.state];
                    return (
                        <div key={field} className={cn('rounded-lg border bg-card p-3', state.state === 'conflict' ? 'border-destructive' : 'border-border')}>
                            <dt className="text-sm font-semibold text-muted-foreground">{FIELD_LABEL[field]}</dt>
                            <dd className="mt-1 text-lg font-bold tabular-nums">{state.value ? show(field, state.value) : '—'}</dd>
                            <dd className="mt-1 flex flex-wrap items-center gap-2">
                                <Pill tone={tone}>{text}</Pill>
                                {onResolve && state.candidates.length > 0 && state.state !== 'confirmed' && (
                                    <Button type="button" size="sm" variant={state.state === 'conflict' ? 'default' : 'outline'} onClick={() => setResolving(field)}>
                                        {state.state === 'conflict' ? 'Giải quyết mâu thuẫn' : 'Xác nhận'}
                                    </Button>
                                )}
                            </dd>
                        </div>
                    );
                })}
                <div className="rounded-lg border border-primary/25 bg-primary/5 p-3">
                    <dt className="text-sm font-semibold text-muted-foreground">Thời gian ngừng</dt>
                    <dd className="mt-1 text-lg font-bold tabular-nums">{fmtMinutes(timeline.downtimeMinutes)}</dd>
                    <dd className="mt-1 text-sm text-muted-foreground">
                        {timeline.downtimeReason
                            ? DOWNTIME_REASON[timeline.downtimeReason]
                            : timeline.downtimeConfirmed ? 'Hai mốc đã được xác nhận' : 'Tạm tính: mốc chưa được xác nhận đủ'}
                    </dd>
                </div>
            </dl>

            <div>
                <h3 className="mb-2 text-sm font-semibold">Đối chiếu nguồn ({sources.length})</h3>
                {!sources.length && <Empty title="Chưa có nguồn nào" hint="Thêm phiếu, biên bản hoặc nhật ký thiết bị khi ghi nhận sự cố." />}
                <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
                    {sources.map((s) => (
                        <article key={s.sourceId} className="min-w-0 rounded-lg border border-border bg-card p-3">
                            <div className="mb-2 flex flex-wrap items-center gap-2">
                                <SourceTag>{s.sourceId}</SourceTag>
                                <h4 className="min-w-0 flex-1 text-sm font-semibold break-words">{s.title}</h4>
                            </div>
                            <p className="mb-2 text-xs text-muted-foreground">
                                {label(SOURCE_KIND, s.kind)} · {label(ORIGIN, s.origin)}{s.recordedBy ? ` · ${s.recordedBy}` : ''}
                            </p>
                            <ul className="mb-2 space-y-1">
                                {observations.filter((o) => o.sourceId === s.sourceId).map((o) => (
                                    <li
                                        key={o.observationId}
                                        className={cn(
                                            'rounded-md border px-2 py-1 text-sm',
                                            o.status === 'rejected' ? 'border-border text-muted-foreground line-through'
                                                : conflicted.has(o.field) ? 'border-destructive bg-error-bg' : 'border-border bg-muted/40',
                                        )}
                                    >
                                        <span className="font-medium">{FIELD_LABEL[o.field] ?? o.field}:</span> {show(o.field, o.value)}
                                        {o.locator && <span className="text-muted-foreground"> · {o.locator}</span>}
                                        {o.originalField && <span className="block text-xs">Đổi loại từ: {FIELD_LABEL[o.originalField]}</span>}
                                        {o.note && <span className="block text-xs">Căn cứ: {o.note}{o.confirmedBy ? ` (${o.confirmedBy})` : ''}</span>}
                                    </li>
                                ))}
                            </ul>
                            <pre tabIndex={0} aria-label={`Nội dung ${s.title}`} className="max-h-56 overflow-auto rounded-md bg-muted/60 p-2 font-sans text-sm break-words whitespace-pre-wrap">
                                {s.text}
                            </pre>
                        </article>
                    ))}
                </div>
            </div>

            {resolving && onResolve && (
                <ResolveDialog
                    field={resolving}
                    timeline={timeline}
                    sources={sources}
                    busy={busy}
                    onClose={() => setResolving(null)}
                    onResolve={(input) => void onResolve(input).then(() => setResolving(null), () => undefined)}
                />
            )}
        </div>
    );
}
