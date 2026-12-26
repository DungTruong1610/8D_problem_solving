import { useState, type ChangeEvent } from 'react';
import { toast } from 'sonner';
import { Button, Input, Textarea } from '@cnma/react-ui';
import { Download, ListChecks, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import { actionLabel, isAccepted, normalizeActionStatus, taskFromAction } from '../../../../../shared/action-task';
import { Empty, Field, Modal, Pill, Section, Select, type Tone } from '@/components/ui';
import { errorMessage, EIGHTD, http } from '@/lib/api';
import { deniedReason, useAuth } from '@/lib/auth';
import { fmtDate, today } from '@/lib/format';
import { label, PRIORITY, TASK_STATUS } from '@/lib/labels';
import type { Discipline, TaskEvidence } from '@/lib/types';
import {
    asRows, asText, dataOf, downloadEvidence, getPath, TASK_PREFIX, tasksOf, uploadEvidence, useSaveField, useWrite, type Task,
} from './model';

const TONE: Record<string, Tone> = { Planned: 'neutral', Open: 'info', Done: 'success' };

function TaskModal({ task, planLocked, onClose, onSave }: { task: Task; planLocked: boolean; onClose: () => void; onSave: (task: Task) => void }) {
    const [draft, setDraft] = useState(task);
    const set = (change: Partial<Task>) => setDraft((t) => ({ ...t, ...change }));
    return (
        <Modal
            open
            wide
            onClose={onClose}
            title={task.name ? 'Sửa công việc' : 'Thêm công việc'}
            footer={
                <>
                    <Button type="button" variant="outline" onClick={onClose}>Hủy</Button>
                    <Button type="button" disabled={!draft.name.trim()} onClick={() => onSave({ ...draft, name: draft.name.trim(), published: draft.status !== 'Planned' })}>
                        Lưu công việc
                    </Button>
                </>
            }
        >
            {planLocked && <p className="mb-3 text-sm text-muted-foreground">Bước đã duyệt: chỉ đổi được trạng thái và ghi chú thực hiện.</p>}
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Công việc" required className="sm:col-span-2"><Input disabled={planLocked} value={draft.name} maxLength={240} onChange={(e) => set({ name: e.target.value })} /></Field>
                <Field label="Mô tả" className="sm:col-span-2"><Textarea disabled={planLocked} rows={2} value={draft.description} onChange={(e) => set({ description: e.target.value })} /></Field>
                <Field label="Người phụ trách (vai trò)"><Input disabled={planLocked} value={draft.assignee} maxLength={120} onChange={(e) => set({ assignee: e.target.value })} /></Field>
                <Field label="Hạn hoàn thành"><Input disabled={planLocked} type="date" value={draft.plannedEndDate} onChange={(e) => set({ plannedEndDate: e.target.value })} /></Field>
                <Field label="Ưu tiên"><Select disabled={planLocked} value={draft.priority ?? ''} placeholder="Chưa xếp" options={PRIORITY} onChange={(e) => set({ priority: e.target.value })} /></Field>
                <Field label="Trạng thái"><Select value={normalizeActionStatus(draft.status)} options={TASK_STATUS} onChange={(e) => set({ status: e.target.value })} /></Field>
                <Field label="Tiêu chí hiệu quả" className="sm:col-span-2" hint="Đo bằng gì, đạt khi nào.">
                    <Textarea disabled={planLocked} rows={2} value={draft.successCriteria ?? ''} onChange={(e) => set({ successCriteria: e.target.value })} />
                </Field>
                <Field label="Ghi chú thực hiện" className="sm:col-span-2"><Textarea rows={2} value={draft.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                    <input type="checkbox" disabled={planLocked} checked={draft.evidenceRequired ?? true} onChange={(e) => set({ evidenceRequired: e.target.checked })} />
                    Bắt buộc có bằng chứng hoàn thành (PDF)
                </label>
            </div>
        </Modal>
    );
}

/** Task table of D3 / D5 / D7. D6 reuses it on the D5 tasks without add/remove. */
export function TaskList({ reportID, discipline, editable, fixed, evidence }: {
    reportID: string; discipline: Discipline; editable: boolean; fixed?: boolean; evidence: TaskEvidence[];
}) {
    const { can } = useAuth();
    const save = useSaveField(reportID, discipline.ID);
    const [editing, setEditing] = useState<Task | null>(null);
    const prefix = TASK_PREFIX[discipline.code];
    const tasks = tasksOf(discipline);
    const suggestions = asRows(getPath(dataOf(discipline), `${prefix}.actions`));
    const write = (next: Task[]) => save.mutate([`${prefix}.assignedActions`, next]);
    const upload = useWrite<[string, File]>(reportID, ([taskId, file]) => uploadEvidence(reportID, discipline.code, taskId, file), 'Đã tải bằng chứng.');
    const remove = useWrite<string>(reportID, (id) => http.delete(`${EIGHTD}/TaskEvidences(${id})`), 'Đã xóa bằng chứng.');
    const mayAttach = editable && can('evidence');
    // The server keeps an approved plan as it is; only progress moves.
    const planLocked = discipline.reviewStatus === 'Approved';
    const mayPlan = !fixed && !planLocked;

    const pick = (taskId: string) => (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) upload.mutate([taskId, file]);
    };

    return (
        <div className="space-y-4">
            {mayPlan && suggestions.length > 0 && (
                <Section ai icon={Sparkles} title="Hành động AI đề xuất" description="Chưa phải việc đã giao.">
                    <ul className="space-y-2">
                        {suggestions.map((s, i) => (
                            <li key={i} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                <span className="min-w-0 flex-1 basis-52 break-words">
                                    {actionLabel(s)}
                                    {asText(s.owner) && <span className="text-muted-foreground"> · đề xuất: {asText(s.owner)}</span>}
                                </span>
                                {isAccepted(s, tasks) ? <Pill tone="success">Đã nhận vào bảng việc</Pill> : editable && (
                                    <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => write([...tasks, taskFromAction(s, `${Date.now()}-${i}`)])}>
                                        Nhận vào bảng việc
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                </Section>
            )}

            <Section
                icon={ListChecks}
                title={`Công việc đã giao (${tasks.length})`}
                actions={mayPlan && editable && (
                    <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => setEditing({ ...taskFromAction({ action: '' }, `${Date.now()}`), origin: 'User added' })}>
                        <Plus className="h-4 w-4" aria-hidden /> Thêm công việc
                    </Button>
                )}
            >
            {!tasks.length && <Empty title="Chưa có công việc nào" />}
            <ul className="space-y-2">
                {tasks.map((task) => {
                    const status = normalizeActionStatus(task.status);
                    const files = evidence.filter((e) => e.taskId === task.id);
                    const late = status !== 'Done' && task.plannedEndDate && task.plannedEndDate < today();
                    return (
                        <li key={task.id} className="rounded-xl border border-border p-3 text-sm">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <p className="min-w-0 flex-1 basis-52 font-semibold break-words">{task.name}</p>
                                <span className="flex flex-wrap items-center gap-1">
                                    <Pill tone={TONE[status]}>{label(TASK_STATUS, status)}</Pill>
                                    {editable && <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => setEditing(task)}>Cập nhật</Button>}
                                    {mayPlan && editable && (
                                        <Button type="button" size="icon" variant="ghost" disabled={save.isPending} aria-label={`Xóa công việc ${task.name}`} onClick={() => write(tasks.filter((t) => t.id !== task.id))}>
                                            <Trash2 className="h-4 w-4" aria-hidden />
                                        </Button>
                                    )}
                                </span>
                            </div>
                            <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                                <div><dt className="inline text-muted-foreground">Phụ trách: </dt><dd className="inline">{task.assignee || 'Chưa giao'}</dd></div>
                                <div>
                                    <dt className="inline text-muted-foreground">Hạn: </dt>
                                    <dd className={late ? 'inline font-semibold text-destructive' : 'inline'}>{fmtDate(task.plannedEndDate)}{late ? ' (quá hạn)' : ''}</dd>
                                </div>
                                <div><dt className="inline text-muted-foreground">Ưu tiên: </dt><dd className="inline">{label(PRIORITY, task.priority)}</dd></div>
                                <div><dt className="inline text-muted-foreground">Tiêu chí hiệu quả: </dt><dd className="inline break-words">{task.successCriteria || 'Chưa đặt'}</dd></div>
                                {task.note && <div className="sm:col-span-2"><dt className="inline text-muted-foreground">Ghi chú: </dt><dd className="inline break-words">{task.note}</dd></div>}
                            </dl>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                                {files.map((f) => (
                                    <span key={f.ID} className="inline-flex max-w-full items-center rounded-md border border-border">
                                        <Button type="button" size="sm" variant="ghost" className="min-w-0" onClick={() => void downloadEvidence(f).catch((e) => toast.error(errorMessage(e)))}>
                                            <Download className="h-3.5 w-3.5" aria-hidden /> <span className="truncate">{f.fileName}</span>
                                        </Button>
                                        {mayAttach && (
                                            <Button type="button" size="icon" variant="ghost" disabled={remove.isPending} aria-label={`Xóa tệp ${f.fileName}`} onClick={() => remove.mutate(f.ID)}>
                                                <Trash2 className="h-3.5 w-3.5" aria-hidden />
                                            </Button>
                                        )}
                                    </span>
                                ))}
                                {mayAttach && (
                                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-dashed border-border px-2 py-1.5 focus-within:outline-2">
                                        <Upload className="h-3.5 w-3.5" aria-hidden /> Tải bằng chứng PDF
                                        <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={upload.isPending} onChange={pick(task.id)} />
                                    </label>
                                )}
                                {!files.length && (task.evidenceRequired ?? true) && <span className="text-warning">Chưa có bằng chứng</span>}
                                {editable && !can('evidence') && <span className="text-muted-foreground">{deniedReason('evidence')}</span>}
                            </div>
                        </li>
                    );
                })}
            </ul>
            </Section>
            {editing && (
                <TaskModal
                    task={editing}
                    planLocked={planLocked}
                    onClose={() => setEditing(null)}
                    onSave={(next) => {
                        write(tasks.some((t) => t.id === next.id) ? tasks.map((t) => (t.id === next.id ? next : t)) : [...tasks, next]);
                        setEditing(null);
                    }}
                />
            )}
        </div>
    );
}
