import { useState } from 'react';
import { Button, cn } from '@cnma/react-ui';
import { Check, CheckCircle2, Loader2, Play, RotateCcw, Sparkles } from 'lucide-react';
import { normalizeActionStatus } from '../../../../../shared/action-task';
import { blockedBy, STEP_ORDER, stepProgress, type StepCode } from '../../../../../shared/step-status';
import { Markdown } from '@/components/markdown';
import { Modal, Notice, Pill, ReasonModal, Section } from '@/components/ui';
import { callAction } from '@/lib/api';
import { deniedReason, useAuth } from '@/lib/auth';
import { fmtDateTime, parseJson } from '@/lib/format';
import { confidenceText, STEP_TITLE } from '@/lib/labels';
import type { CaseStop, Discipline, Report, TaskEvidence } from '@/lib/types';
import { Gaps, ProblemBody, RefereeLine, RootCauseBody, TeamBody } from './bodies';
import { ClosureBody, PreventionBody, VerificationBody } from './closing';
import {
    approvalBlockers, asStrings, dataOf, getPath, isApproved, isInProgress, lockedBy, TASK_PREFIX, tasksOf, useWrite,
} from './model';
import { StopList } from './panels';
import { TaskList } from './tasks';

function stepState(d: Discipline, all: Discipline[]): { text: string; tone: string; badge: string } {
    if (isApproved(d)) return { text: 'Đã duyệt', tone: 'text-success', badge: 'bg-success text-white' };
    if (d.reviewStatus === 'ChangeRequested') return { text: 'Yêu cầu sửa', tone: 'text-warning', badge: 'bg-warning text-white' };
    if (d.workState === 'InProgress') return { text: 'Đang làm', tone: 'font-medium text-primary', badge: 'border border-primary bg-primary/10 text-primary' };
    return { text: lockedBy(d.code, all).length ? 'Đang khóa' : 'Chưa bắt đầu', tone: 'text-muted-foreground', badge: 'border border-border text-muted-foreground' };
}

function ReviewBar({ report, discipline, all, stops, evidence }: {
    report: Report; discipline: Discipline; all: Discipline[]; stops: CaseStop[]; evidence: TaskEvidence[];
}) {
    const { can } = useAuth();
    const reviewPerm = discipline.code === 'D8' ? 'close' : 'review';
    const [ask, setAsk] = useState<'reopen' | 'request-change' | 'approve-close' | null>(null);
    const [blocked, setBlocked] = useState<string[] | null>(null);
    const locked = lockedBy(discipline.code, all);
    const state = stepState(discipline, all);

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
        <div data-tour="case-review" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 px-4 py-3">
            <div className="min-w-0 flex-1 basis-60 text-sm">
                <h2 id="step-title" className="text-base font-semibold">{discipline.code} - {STEP_TITLE[discipline.code]}</h2>
                <p className={cn('mt-0.5', state.tone)}>{state.text}{isInProgress(discipline) ? ': chỉnh sửa và xác nhận đang mở' : isApproved(discipline) && discipline.reviewedBy ? <> bởi <strong className="font-semibold">{discipline.reviewedBy}</strong></> : null}</p>
                {discipline.reviewedAt && <p className="text-muted-foreground tabular-nums">{!isApproved(discipline) && discipline.reviewedBy ? `${discipline.reviewedBy} · ` : ''}{fmtDateTime(discipline.reviewedAt)}</p>}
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
                description="Hồ sơ đã đóng được đưa vào Kho hồ sơ đã đóng."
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

function StepPanel({ report, discipline, all, stops, evidence, onReferee }: {
    report: Report; discipline: Discipline; all: Discipline[]; stops: CaseStop[]; evidence: TaskEvidence[]; onReferee: () => void;
}) {
    const { can } = useAuth();
    const editable = can('work') && isInProgress(discipline) && report.status !== 'Closed';
    const sources = parseJson<string[]>(discipline.sources, []);
    const props = { report, discipline, editable };
    const code = discipline.code;
    const data = dataOf(discipline);
    const mine = evidence.filter((e) => e.disciplineCode === code);

    return (
        <section aria-labelledby="step-title" className="min-w-0 space-y-4">
            <ReviewBar report={report} discipline={discipline} all={all} stops={stops} evidence={evidence} />
            {code === 'D4' && <RefereeLine report={report} onOpen={onReferee} />}
            <StopList reportID={report.ID} stops={stops.filter((s) => s.step === code)} />
            {discipline.dataBacked === false && (
                <Notice tone="warning">Bước này còn thiếu dữ liệu nguồn hoặc dựa trên dữ liệu chưa được xác nhận. Cần người kiểm chứng trước khi dùng.</Notice>
            )}
            {(discipline.summary || discipline.content) && (
                <Section
                    ai
                    icon={Sparkles}
                    title="Bản nháp của AI"
                    actions={
                        <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                            {report.aiProvider === 'mock' && <Pill tone="warning">MOCK</Pill>} Độ tin cậy: {confidenceText(discipline.confidence)}
                        </span>
                    }
                >
                    <div className="space-y-2 text-sm leading-relaxed">
                        {discipline.summary && <p className="font-medium">{discipline.summary}</p>}
                        {discipline.content && <Markdown>{discipline.content}</Markdown>}
                    </div>
                </Section>
            )}

            {/* key: local drafts must not leak from one step to another */}
            <div key={discipline.ID} className="space-y-4">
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

/** Progress of the eight steps and the way between them. While the AI is drafting, missing steps say what they wait for. */
function Stepper({ all, stops, active, analyzing, onStep }: {
    all: Discipline[]; stops: CaseStop[]; active: string; analyzing: boolean; onStep: (code: string) => void;
}) {
    const done = all.filter(isApproved).length;
    const drafted = all.map((d) => d.code as StepCode);
    return (
        <div data-tour="case-stepper" className="overflow-hidden rounded-xl border border-border bg-card shadow-sm lg:sticky lg:top-0">
            <div className="px-3 pt-4 pb-3">
                <p className="text-base font-semibold">Tiến độ</p>
                <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-border">
                    <div className={cn('h-full rounded-full', done === 8 ? 'bg-success' : 'bg-primary')} style={{ width: `${(done / 8) * 100}%` }} />
                </div>
                <p className="mt-1 text-sm text-muted-foreground tabular-nums">Đã duyệt {done}/8 bước</p>
            </div>
            <nav aria-label="Các bước 8D">
                <ol className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-1">
                    {STEP_ORDER.map((code, index) => {
                        const d = all.find((x) => x.code === code);
                        const drafting = !d && stepProgress(code, drafted, analyzing) === 'generating';
                        const state = d ? stepState(d, all) : {
                            text: drafting ? 'AI đang soạn…' : analyzing ? `Chờ ${blockedBy(code, drafted).join(', ')}` : 'Chưa có nội dung',
                            tone: drafting ? 'text-info' : 'text-muted-foreground',
                            badge: drafting ? 'border border-info bg-info/10 text-info' : 'border border-border text-muted-foreground',
                        };
                        const stopped = stops.some((s) => s.step === code && s.blocking && s.status === 'open');
                        return (
                            <li key={code}>
                                <button
                                    type="button"
                                    disabled={!d}
                                    aria-current={code === active ? 'step' : undefined}
                                    onClick={() => onStep(code)}
                                    className={cn(
                                        'flex h-full w-full items-start gap-2.5 border-l-2 px-3 py-2.5 text-left text-sm transition-colors enabled:cursor-pointer',
                                        code === active ? 'border-l-primary bg-primary/[0.06]' : 'border-l-transparent enabled:hover:bg-muted/60',
                                    )}
                                >
                                    <span aria-hidden className={cn('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold', state.badge)}>
                                        {d && isApproved(d) ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : drafting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : index + 1}
                                    </span>
                                    <span className="min-w-0">
                                        <span className={cn('block leading-snug', code === active ? 'font-semibold' : 'font-medium')}>{code} · {STEP_TITLE[code]}</span>
                                        <span className={cn('block', stopped ? 'font-semibold text-destructive' : state.tone)}>{stopped ? 'Có điểm dừng' : state.text}</span>
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ol>
            </nav>
        </div>
    );
}

export function StepsTab({ report, stops, evidence, step, onStep, onReferee }: {
    report: Report; stops: CaseStop[]; evidence: TaskEvidence[]; step: string; onStep: (code: string) => void; onReferee: () => void;
}) {
    const all = report.disciplines ?? [];
    const analyzing = report.status === 'Analyzing';
    const current = all.find((d) => d.code === step) ?? all.find((d) => !isApproved(d)) ?? all[0];
    const select = (code: string) => {
        onStep(code);
        // Below the desktop layout the step list sits above the content, so bring the content into view.
        if (window.innerWidth < 1024) setTimeout(() => document.getElementById('step-title')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    };
    return (
        <div className="grid items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
            <Stepper all={all} stops={stops} active={current?.code ?? ''} analyzing={analyzing} onStep={select} />
            {current
                ? <StepPanel report={report} discipline={current} all={all} stops={stops} evidence={evidence} onReferee={onReferee} />
                : <Notice>{analyzing ? 'AI đang soạn D1 và D2. Nội dung tự hiện khi xong.' : 'Hồ sơ chưa có nội dung D1–D8. Hãy chạy lại phân tích.'}</Notice>}
        </div>
    );
}
