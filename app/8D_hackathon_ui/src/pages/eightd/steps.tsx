import { useState } from 'react';
import { Button, cn } from '@cnma/react-ui';
import { AlertTriangle, CheckCircle2, Circle, Lock, Play, RotateCcw } from 'lucide-react';
import { normalizeActionStatus } from '../../../../../shared/action-task';
import { Markdown } from '@/components/markdown';
import { Modal, Notice, Pill, ReasonModal, type Tone } from '@/components/ui';
import { callAction } from '@/lib/api';
import { deniedReason, useAuth } from '@/lib/auth';
import { fmtDateTime, parseJson } from '@/lib/format';
import { confidenceText, STEP_TITLE } from '@/lib/labels';
import type { CaseStop, Discipline, Report, TaskEvidence } from '@/lib/types';
import { Gaps, ProblemBody, RootCauseBody, TeamBody } from './bodies';
import { ClosureBody, PreventionBody, VerificationBody } from './closing';
import {
    approvalBlockers, asStrings, dataOf, getPath, isApproved, isInProgress, lockedBy, TASK_PREFIX, tasksOf, useWrite,
} from './model';
import { StopList } from './panels';
import { TaskList } from './tasks';

function stepState(d: Discipline, all: Discipline[]): [string, Tone, typeof Circle] {
    if (isApproved(d)) return ['Đã duyệt', 'success', CheckCircle2];
    if (d.reviewStatus === 'ChangeRequested') return ['Yêu cầu sửa', 'warning', AlertTriangle];
    if (d.workState === 'InProgress') return ['Đang làm', 'info', Play];
    if (lockedBy(d.code, all).length) return ['Đang khóa', 'neutral', Lock];
    return ['Chưa bắt đầu', 'neutral', Circle];
}

function ReviewBar({ report, discipline, all, stops, evidence }: {
    report: Report; discipline: Discipline; all: Discipline[]; stops: CaseStop[]; evidence: TaskEvidence[];
}) {
    const { can } = useAuth();
    const reviewPerm = discipline.code === 'D8' ? 'close' : 'review';
    const [ask, setAsk] = useState<'reopen' | 'request-change' | 'approve-close' | null>(null);
    const [blocked, setBlocked] = useState<string[] | null>(null);
    const locked = lockedBy(discipline.code, all);
    const [stateText, tone] = stepState(discipline, all);

    const review = useWrite<{ decision: string; note?: string }>(report.ID, ({ decision, note }) =>
        callAction('reviewDiscipline', { disciplineID: discipline.ID, decision, note: note ?? '' }), 'Đã ghi quyết định duyệt.');

    const start = useWrite<void>(report.ID, async () => {
        await callAction('setDisciplineWorkState', { disciplineID: discipline.ID, workState: 'InProgress' });
        // Planned tasks become open so their owners can attach evidence; none becomes done here.
        const tasks = TASK_PREFIX[discipline.code] ? tasksOf(discipline) : [];
        if (tasks.length) {
            await callAction('saveDisciplineField', {
                disciplineID: discipline.ID,
                fieldKey: `${TASK_PREFIX[discipline.code]}.assignedActions`,
                valueJson: JSON.stringify(tasks.map((t) => ({ ...t, status: normalizeActionStatus(t.status) === 'Planned' ? 'Open' : t.status }))),
            });
        }
    }, `Đã bắt đầu ${discipline.code}.`);

    const approve = () => {
        const reasons = approvalBlockers(discipline, all, stops, evidence);
        if (reasons.length) return setBlocked(reasons);
        if (discipline.code === 'D8') return setAsk('approve-close');
        review.mutate({ decision: 'approve' });
    };

    const busy = review.isPending || start.isPending;
    return (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 p-3">
            <div className="min-w-0 text-sm">
                <Pill tone={tone}>{stateText}</Pill>
                {discipline.reviewedBy && <span className="ml-2 text-muted-foreground">{discipline.reviewedBy} · {fmtDateTime(discipline.reviewedAt)}</span>}
                {discipline.reviewNote && <p className="mt-1">Ghi chú duyệt: {discipline.reviewNote}</p>}
                {!isApproved(discipline) && locked.length > 0 && <p className="mt-1 text-muted-foreground">Cần duyệt {locked.join(' và ')} trước.</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
                {report.status === 'Closed' && discipline.code !== 'D8' ? null : isApproved(discipline) ? (
                    <Button type="button" variant="outline" size="sm" disabled={busy || !can(reviewPerm)} title={can(reviewPerm) ? undefined : deniedReason(reviewPerm)} onClick={() => setAsk('reopen')}>
                        <RotateCcw className="h-4 w-4" aria-hidden /> Mở lại
                    </Button>
                ) : (
                    <>
                        {!isInProgress(discipline) && (
                            <Button type="button" size="sm" disabled={busy || locked.length > 0 || !can('work')} onClick={() => start.mutate()}>
                                <Play className="h-4 w-4" aria-hidden /> Bắt đầu làm
                            </Button>
                        )}
                        {isInProgress(discipline) && (
                            <>
                                <Button type="button" size="sm" variant="outline" disabled={busy || !can(reviewPerm)} onClick={() => setAsk('request-change')}>Yêu cầu sửa</Button>
                                <Button type="button" size="sm" disabled={busy || !can(reviewPerm)} onClick={approve}>
                                    <CheckCircle2 className="h-4 w-4" aria-hidden /> {discipline.code === 'D8' ? 'Duyệt đóng hồ sơ' : 'Duyệt bước'}
                                </Button>
                            </>
                        )}
                    </>
                )}
            </div>
            {!can(reviewPerm) && <p className="w-full text-xs text-muted-foreground">Duyệt và mở lại: {deniedReason(reviewPerm)}</p>}
            {!can('work') && <p className="w-full text-xs text-muted-foreground">Chỉnh sửa nội dung: {deniedReason('work')}</p>}

            <Modal
                open={blocked !== null}
                onClose={() => setBlocked(null)}
                title={`Chưa thể duyệt ${discipline.code}`}
                description="Cần xử lý các mục sau."
                footer={<Button type="button" onClick={() => setBlocked(null)}>Đã hiểu</Button>}
            >
                <ul className="list-disc space-y-1 pl-5 text-sm">{blocked?.map((b, i) => <li key={i}>{b}</li>)}</ul>
            </Modal>
            <Modal
                open={ask === 'approve-close'}
                onClose={() => setAsk(null)}
                title="Đóng hồ sơ 8D?"
                description="Hồ sơ đã đóng được đưa vào Kho tri thức."
                footer={
                    <>
                        <Button type="button" variant="outline" onClick={() => setAsk(null)}>Hủy</Button>
                        <Button type="button" onClick={() => { setAsk(null); review.mutate({ decision: 'approve' }); }}>Đóng hồ sơ</Button>
                    </>
                }
            >
                <Notice tone="warning">Đóng hồ sơ không cho phép đưa thiết bị vào sử dụng.</Notice>
            </Modal>
            <ReasonModal
                open={ask === 'reopen' || ask === 'request-change'}
                onClose={() => setAsk(null)}
                title={ask === 'reopen' ? `Mở lại ${discipline.code}` : `Yêu cầu sửa ${discipline.code}`}
                description={ask === 'reopen' ? 'Rút lại phê duyệt. Bước phải được duyệt lại.' : 'Người thực hiện sẽ thấy nội dung cần sửa.'}
                confirmLabel="Xác nhận"
                busy={busy}
                onConfirm={(note) => { review.mutate({ decision: ask as string, note }); setAsk(null); }}
            />
        </div>
    );
}

function StepPanel({ report, discipline, all, stops, evidence }: {
    report: Report; discipline: Discipline; all: Discipline[]; stops: CaseStop[]; evidence: TaskEvidence[];
}) {
    const { can } = useAuth();
    const editable = can('work') && isInProgress(discipline) && report.status !== 'Closed';
    const sources = parseJson<string[]>(discipline.sources, []);
    const props = { report, discipline, editable };
    const code = discipline.code;
    const data = dataOf(discipline);
    const mine = evidence.filter((e) => e.disciplineCode === code);

    return (
        <section aria-labelledby="step-title" className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-4">
            <h2 id="step-title" className="text-lg font-semibold">{code} · {STEP_TITLE[code]}</h2>
            <ReviewBar report={report} discipline={discipline} all={all} stops={stops} evidence={evidence} />
            <StopList reportID={report.ID} stops={stops.filter((s) => s.step === code)} />
            {discipline.dataBacked === false && (
                <Notice tone="warning">Bước này còn thiếu dữ liệu nguồn hoặc dựa trên dữ liệu chưa được xác nhận. Cần người kiểm chứng trước khi dùng.</Notice>
            )}
            {(discipline.summary || discipline.content) && (
                <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
                    <p className="mb-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-muted-foreground uppercase">
                        Bản nháp của AI
                        {report.aiProvider === 'mock' && <Pill tone="warning">MOCK</Pill>}
                        <span className="normal-case">độ tin cậy: {confidenceText(discipline.confidence)}</span>
                    </p>
                    {discipline.summary && <p className="font-medium">{discipline.summary}</p>}
                    {discipline.content && <Markdown>{discipline.content}</Markdown>}
                </div>
            )}

            {/* key: local drafts must not leak from one step to another */}
            <div key={discipline.ID} className="space-y-3">
                {code === 'D1' && <TeamBody {...props} />}
                {code === 'D2' && <ProblemBody {...props} />}
                {code === 'D3' && (
                    <>
                        <Gaps title="Khoảng trống biện pháp tạm thời" items={asStrings(getPath(data, 'containment.gaps'))} />
                        <TaskList reportID={report.ID} discipline={discipline} editable={editable} evidence={mine} />
                    </>
                )}
                {code === 'D4' && <RootCauseBody {...props} />}
                {/* D5 only assigns, so its tasks stay writable after approval. */}
                {code === 'D5' && <TaskList reportID={report.ID} discipline={discipline} editable={editable || (can('work') && isApproved(discipline) && report.status !== 'Closed')} evidence={mine} />}
                {code === 'D6' && <VerificationBody {...props} all={all} evidence={evidence} />}
                {code === 'D7' && <PreventionBody {...props} evidence={mine} />}
                {code === 'D8' && <ClosureBody {...props} all={all} />}
            </div>

            {sources.length > 0 && (
                <p className="text-xs break-words text-muted-foreground">
                    Trích dẫn: {sources.join(', ')} (xem nội dung ở tab Bằng chứng)
                </p>
            )}
        </section>
    );
}

export function StepsTab({ report, stops, evidence, step, onStep }: {
    report: Report; stops: CaseStop[]; evidence: TaskEvidence[]; step: string; onStep: (code: string) => void;
}) {
    const all = report.disciplines ?? [];
    const current = all.find((d) => d.code === step) ?? all.find((d) => !isApproved(d)) ?? all[0];
    if (!current) return <Notice>Hồ sơ chưa có nội dung D1–D8. Chờ phân tích xong hoặc chạy lại phân tích.</Notice>;

    return (
        <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
            <nav aria-label="Các bước 8D">
                <ol className="grid grid-cols-4 gap-1.5 lg:grid-cols-1">
                    {all.map((d) => {
                        const [text, , Icon] = stepState(d, all);
                        const stopped = stops.some((s) => s.step === d.code && s.blocking && s.status === 'open');
                        return (
                            <li key={d.ID}>
                                <button
                                    type="button"
                                    aria-current={d.ID === current.ID ? 'step' : undefined}
                                    onClick={() => onStep(d.code)}
                                    aria-label={`${d.code} ${STEP_TITLE[d.code]}, ${stopped ? 'có điểm dừng' : text}`}
                                    className={cn(
                                        'flex h-full w-full cursor-pointer items-start gap-2 rounded-lg border bg-card p-2 text-left text-sm',
                                        d.ID === current.ID ? 'border-primary ring-1 ring-primary' : 'border-border',
                                    )}
                                >
                                    <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', stopped ? 'text-destructive' : isApproved(d) ? 'text-success' : 'text-muted-foreground')} aria-hidden />
                                    <span className="min-w-0">
                                        <span className="block font-semibold">{d.code}</span>
                                        <span className="hidden leading-snug sm:block">{STEP_TITLE[d.code]}</span>
                                        <span className={cn('hidden text-xs sm:block', stopped ? 'font-semibold text-destructive' : 'text-muted-foreground')}>{stopped ? 'Có điểm dừng' : text}</span>
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ol>
            </nav>
            <StepPanel report={report} discipline={current} all={all} stops={stops} evidence={evidence} />
        </div>
    );
}
