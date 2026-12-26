import { useState } from 'react';
import { Button, Textarea } from '@cnma/react-ui';
import { Award, BookMarked, CheckCircle2, Circle, ShieldCheck, Sparkles, StickyNote, ThumbsUp, TrendingUp, type LucideIcon } from 'lucide-react';
import { DataTable, Field, Notice, Pill, Section, Select } from '@/components/ui';
import { callAction } from '@/lib/api';
import { deniedReason, useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import { CLOSURE_NOTICE, STEP_TITLE } from '@/lib/labels';
import type { Discipline, Report, TaskEvidence } from '@/lib/types';
import { Gaps, type BodyProps } from './bodies';
import { Editable } from './editable';
import { MaintenancePlan } from './maintenance';
import {
    asRows, asStrings, asText, contextOf, dataOf, effectivenessOf, getPath, isApproved, useRisks, useSaveField, useWrite, type Data,
} from './model';
import { TaskList } from './tasks';

// ── D6 ──────────────────────────────────────────────────────────────────────
export function VerificationBody({ report, discipline, all, editable, evidence }: BodyProps & { all: Discipline[]; evidence: TaskEvidence[] }) {
    const { can } = useAuth();
    const data = dataOf(discipline);
    const d5 = all.find((d) => d.code === 'D5');
    const current = effectivenessOf(discipline);
    const [result, setResult] = useState('');
    const [criteria, setCriteria] = useState(current?.criteria ?? '');
    const [note, setNote] = useState('');
    const record = useWrite<void>(report.ID, () =>
        callAction('recordEffectiveness', { disciplineID: discipline.ID, result, criteria: criteria.trim(), note: note.trim() }), 'Đã ghi kết luận hiệu quả.');
    const plan = asRows(getPath(data, 'verification.plan'));

    return (
        <div className="space-y-4">
            <section>
                <h3 className="mb-2 text-base font-semibold">1. Việc đã làm và bằng chứng (công việc của D5)</h3>
                {d5 ? <TaskList reportID={report.ID} discipline={d5} editable={editable} fixed evidence={evidence.filter((e) => e.disciplineCode === 'D5')} />
                    : <p className="text-sm text-muted-foreground">Chưa có bước D5.</p>}
            </section>

            {plan.length > 0 && (
                <Section ai icon={Sparkles} title="Kế hoạch xác minh AI đề xuất">
                    <DataTable
                        caption="Kế hoạch xác minh"
                        rows={plan.map((p, i) => ({ ...p, key: String(i) }) as Data & { key: string })}
                        rowKey={(p) => p.key}
                        columns={[
                            { header: 'Chỉ số', render: (p) => asText(p.measure) },
                            { header: 'Cỡ mẫu', render: (p) => asText(p.sampleSize) || '—' },
                            { header: 'Thời gian theo dõi', render: (p) => asText(p.period) || '—' },
                            { header: 'Tiêu chí đạt', render: (p) => asText(p.acceptanceCriterion) || '—' },
                            { header: 'Người ký', render: (p) => asText(p.signOff) || '—' },
                        ]}
                    />
                </Section>
            )}

            <Section icon={ShieldCheck} title="2. Kết luận hiệu quả" description="Tách riêng với việc hoàn thành công việc: làm xong chưa có nghĩa là có hiệu quả. D6 chỉ duyệt được khi kết luận “Có hiệu quả”.">
                {current ? (
                    <div className="mb-3 text-sm">
                        <Pill tone={current.result === 'effective' ? 'success' : 'danger'}>{current.result === 'effective' ? 'Có hiệu quả' : 'Chưa hiệu quả'}</Pill>
                        <p className="mt-1">Tiêu chí: {current.criteria}</p>
                        {current.note && <p>Ghi chú: {current.note}</p>}
                        <p className="text-muted-foreground">{current.verifiedBy} · {fmtDateTime(current.verifiedAt)}</p>
                    </div>
                ) : <p className="mb-3 text-sm text-warning">Chưa có kết luận.</p>}
                {!can('verify') ? <p className="text-sm text-muted-foreground">{deniedReason('verify')}</p> : !editable ? <p className="text-sm text-muted-foreground">Ghi kết luận khi bước D6 đang ở trạng thái “Đang làm”.</p> : (
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Kết quả" required>
                            <Select value={result} placeholder="Chọn…" options={{ effective: 'Có hiệu quả', 'not-effective': 'Chưa hiệu quả' }} onChange={(e) => setResult(e.target.value)} />
                        </Field>
                        <Field label="Tiêu chí đã đối chiếu" required><Textarea rows={2} value={criteria} onChange={(e) => setCriteria(e.target.value)} /></Field>
                        <Field label="Ghi chú, số liệu theo dõi" className="sm:col-span-2"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
                        <div className="sm:col-span-2 sm:text-right">
                            <Button type="button" disabled={!result || !criteria.trim() || record.isPending} onClick={() => record.mutate()}>Ghi kết luận</Button>
                        </div>
                    </div>
                )}
            </Section>
        </div>
    );
}

// ── D7 ──────────────────────────────────────────────────────────────────────
export function PreventionBody({ report, discipline, editable, evidence }: BodyProps & { evidence: TaskEvidence[] }) {
    const data = dataOf(discipline);
    const save = useSaveField(report.ID, discipline.ID);
    const risks = useRisks();
    const equipmentClass = contextOf(report).asset?.equipmentClass;
    const link = (getPath(data, 'preventive.fmea') ?? {}) as Data;
    const riskId = asText(link.riskId) || asText(link.fmeaId);
    const options = (risks.data ?? []).filter((r) => !equipmentClass || !r.equipmentClass || r.equipmentClass === equipmentClass || r.riskId === riskId);

    return (
        <div className="space-y-4">
            <TaskList reportID={report.ID} discipline={discipline} editable={editable} evidence={evidence} />
            <Section icon={BookMarked} title="Sổ rủi ro thiết bị cần cập nhật">
                <Field label="Mục rủi ro">
                    <Select
                        value={riskId}
                        disabled={!editable || save.isPending}
                        placeholder="Chưa liên kết"
                        options={[
                            ...options.map((r): [string, string] => [r.riskId, `${r.riskId} · ${r.description ?? ''}`]),
                            ...(riskId && !options.some((r) => r.riskId === riskId) ? [[riskId, riskId] as [string, string]] : []),
                        ]}
                        onChange={(e) => save.mutate(['preventive.fmea', { ...link, riskId: e.target.value, description: options.find((r) => r.riskId === e.target.value)?.description ?? '' }])}
                    />
                </Field>
                <div className="mt-2">
                    <Editable label="Nội dung cần bổ sung vào sổ rủi ro" value={asText(link.change)} editable={editable} busy={save.isPending} onSave={(v) => save.mutate(['preventive.fmea', { ...link, change: v }])} />
                </div>
            </Section>
            <MaintenancePlan reportID={report.ID} discipline={discipline} editable={editable} />
        </div>
    );
}

// ── D8 ──────────────────────────────────────────────────────────────────────
const LESSONS: [key: string, name: string, icon: LucideIcon, tint: string][] = [
    ['lessonsWhatWorked', 'Điều đã làm tốt', ThumbsUp, 'bg-emerald-500/10 text-emerald-600'], ['lessonsWhatDidNot', 'Điều cần cải thiện', TrendingUp, 'bg-orange-500/10 text-orange-600'],
    ['teamRecognition', 'Ghi nhận đóng góp của nhóm', Award, 'bg-amber-500/10 text-amber-600'], ['notes', 'Ghi chú đóng hồ sơ', StickyNote, 'bg-blue-500/10 text-blue-600'],
];

export function GateList({ all }: { all: Discipline[] }) {
    return (
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {all.filter((d) => d.code !== 'D8').map((d) => (
                <li key={d.ID} className="flex items-center gap-2">
                    {isApproved(d) ? <CheckCircle2 className="h-4 w-4 text-success" aria-hidden /> : <Circle className="h-4 w-4 text-muted-foreground" aria-hidden />}
                    <span>{d.code} {STEP_TITLE[d.code]}: <strong>{isApproved(d) ? 'đã duyệt' : 'chưa duyệt'}</strong></span>
                </li>
            ))}
        </ul>
    );
}

export function ClosureBody({ report, discipline, all, editable }: { report: Report; discipline: Discipline; all: Discipline[]; editable: boolean }) {
    const data = dataOf(discipline);
    const save = useSaveField(report.ID, discipline.ID);
    return (
        <div className="space-y-4">
            <Notice tone="warning"><strong>{CLOSURE_NOTICE}</strong></Notice>
            <Section icon={CheckCircle2} title="Điều kiện đóng hồ sơ"><GateList all={all} /></Section>
            <div className="grid gap-3 sm:grid-cols-2">
                {LESSONS.map(([key, name, icon, tint]) => (
                    <Editable key={key} icon={icon} tint={tint} label={name} value={asText(getPath(data, `closure.${key}`))} editable={editable} busy={save.isPending} onSave={(v) => save.mutate([`closure.${key}`, v])} />
                ))}
            </div>
            <Gaps title="Còn mở khi đóng" items={asStrings(getPath(data, 'closure.openItems'))} />
        </div>
    );
}
