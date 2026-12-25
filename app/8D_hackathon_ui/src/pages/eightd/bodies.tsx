import { useState } from 'react';
import { Button, Input, Textarea } from '@cnma/react-ui';
import { Plus, Trash2 } from 'lucide-react';
import { ISHIKAWA_CATEGORIES } from '../../../../../srv/src/domain/eightd/types';
import { DataTable, Field, Notice, Pill, Select, type Tone } from '@/components/ui';
import { ISHIKAWA, label, TEAM_ROLE } from '@/lib/labels';
import { callAction } from '@/lib/api';
import { parseJson } from '@/lib/format';
import type { Discipline, Report } from '@/lib/types';
import { Editable } from './editable';
import { asRows, asStrings, asText, contextOf, dataOf, getPath, useSaveField, useWrite, type Data } from './model';

export interface BodyProps {
    report: Report;
    discipline: Discipline;
    editable: boolean;
}

export function Gaps({ title, items }: { title: string; items: string[] }) {
    if (!items.length) return null;
    return (
        <Notice tone="warning">
            <strong>{title}</strong>
            <ul className="mt-1 list-disc pl-5">{items.map((g, i) => <li key={i}>{g}</li>)}</ul>
        </Notice>
    );
}

// ── D1 ──────────────────────────────────────────────────────────────────────
interface Member { partnerId: string; partnerName: string; functionTitle: string; partnerRole: string }

export function TeamBody({ report, discipline, editable }: BodyProps) {
    const data = dataOf(discipline);
    const suggested = asRows(getPath(data, 'team.roster'));
    const saved: Member[] = asRows(getPath(data, 'team.assignedRoster')).map((m) => ({
        partnerId: asText(m.partnerId), partnerName: asText(m.partnerName),
        functionTitle: asText(m.functionTitle), partnerRole: asText(m.partnerRole) || '8D Team Member',
    }));
    const [draft, setDraft] = useState<Member[] | null>(null);
    const rows = draft ?? saved;
    const save = useWrite<Member[]>(report.ID, (roster) =>
        callAction('saveTeamRoster', { disciplineID: discipline.ID, roster: JSON.stringify(roster) }), 'Đã lưu nhóm điều tra.');

    const patch = (i: number, change: Partial<Member>) => setDraft(rows.map((r, k) => (k === i ? { ...r, ...change } : r)));
    const add = (partnerName: string, functionTitle: string, partnerRole = '8D Team Member') =>
        setDraft([...rows, { partnerId: `U-${Date.now()}-${rows.length}`, partnerName, functionTitle, partnerRole }]);
    const problem = rows.some((r) => !r.partnerName.trim()) ? 'Mỗi dòng cần tên vai trò/thành viên.'
        : rows.filter((r) => r.partnerRole === '8D Team Leader').length > 1 ? 'Chỉ được một trưởng nhóm.' : '';

    return (
        <div className="space-y-3">
            {asText(getPath(data, 'team.objective')) && <Notice>{asText(getPath(data, 'team.objective'))}</Notice>}
            <Gaps title="Năng lực còn thiếu" items={asStrings(getPath(data, 'team.uncoveredCapabilities'))} />

            {suggested.length > 0 && (
                <div className="rounded-lg border border-border p-3">
                    <h4 className="mb-2 text-sm font-semibold">Vai trò được đề xuất</h4>
                    <ul className="space-y-2">
                        {suggested.map((s, i) => {
                            // "Unassigned" is the token the pipeline checks; people read Vietnamese.
                            const raw = asText(s.name) || asText(s.partnerName);
                            const name = !raw || raw === 'Unassigned' ? 'Chưa phân công' : raw;
                            const title = asText(s.organizationalRole) || asText(s.functionTitle);
                            const added = rows.some((r) => r.functionTitle === title && (name === 'Chưa phân công' || r.partnerName === name));
                            return (
                                <li key={i} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                    <span className="min-w-0 flex-1 basis-56">
                                        <strong>{name}</strong>{title && ` · ${title}`}
                                        <span className="block text-muted-foreground">
                                            {[asText(s.caseResponsibility), asText(s.selectionReason)].filter(Boolean).join(' — ')}
                                            {asText(s.sourceCase) && ` (nguồn: ${asText(s.sourceCase)})`}
                                        </span>
                                    </span>
                                    {added ? <Pill tone="success">Đã trong nhóm</Pill> : editable && (
                                        <Button type="button" size="sm" variant="outline" onClick={() => add(name === 'Chưa phân công' ? '' : name, title, /leader|trưởng/i.test(asText(s.assigned8DRole)) && !rows.some((r) => r.partnerRole === '8D Team Leader') ? '8D Team Leader' : '8D Team Member')}>
                                            Thêm vào nhóm
                                        </Button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}

            <div className="rounded-lg border border-border p-3">
                <h4 className="mb-2 text-sm font-semibold">Nhóm điều tra đã chốt</h4>
                {!rows.length && <p className="text-sm text-muted-foreground">Chưa chốt thành viên nào.</p>}
                {editable ? (
                    <div className="space-y-2">
                        {rows.map((r, i) => (
                            <div key={r.partnerId || i} className="grid gap-2 sm:grid-cols-[1fr_1fr_10rem_auto] sm:items-end">
                                <Field label="Thành viên"><Input value={r.partnerName} maxLength={100} onChange={(e) => patch(i, { partnerName: e.target.value })} /></Field>
                                <Field label="Chức năng"><Input value={r.functionTitle} maxLength={100} onChange={(e) => patch(i, { functionTitle: e.target.value })} /></Field>
                                <Field label="Vai trò"><Select value={r.partnerRole} options={TEAM_ROLE} onChange={(e) => patch(i, { partnerRole: e.target.value })} /></Field>
                                <Button type="button" variant="ghost" size="icon" aria-label={`Xóa ${r.partnerName}`} onClick={() => setDraft(rows.filter((_, k) => k !== i))}>
                                    <Trash2 className="h-4 w-4" aria-hidden />
                                </Button>
                            </div>
                        ))}
                        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
                        <div className="flex flex-wrap justify-between gap-2">
                            <Button type="button" size="sm" variant="outline" onClick={() => add('', '')}><Plus className="h-4 w-4" aria-hidden /> Thêm thành viên</Button>
                            {draft && (
                                <span className="flex gap-2">
                                    <Button type="button" size="sm" variant="outline" onClick={() => setDraft(null)}>Hoàn tác</Button>
                                    <Button type="button" size="sm" disabled={Boolean(problem) || save.isPending} onClick={() => save.mutate(rows, { onSuccess: () => setDraft(null) })}>Lưu nhóm</Button>
                                </span>
                            )}
                        </div>
                    </div>
                ) : (
                    <ul className="space-y-1 text-sm">
                        {rows.map((r, i) => <li key={i}><strong>{r.partnerName}</strong>{r.functionTitle && ` · ${r.functionTitle}`} <Pill>{label(TEAM_ROLE, r.partnerRole)}</Pill></li>)}
                    </ul>
                )}
            </div>
        </div>
    );
}

// ── D2 ──────────────────────────────────────────────────────────────────────
const W2H: [string, string][] = [
    ['what', 'Cái gì xảy ra'], ['where', 'Ở đâu'], ['when', 'Khi nào'],
    ['who', 'Ai liên quan (vai trò)'], ['how', 'Phát hiện / diễn ra thế nào'], ['extent', 'Mức độ, số lượng'],
];

export function ProblemBody({ report, discipline, editable }: BodyProps) {
    const data = dataOf(discipline);
    const save = useSaveField(report.ID, discipline.ID);
    const read = (key: string) => asText(getPath(data, `problem.${key}`));
    const field = (key: string, name: string) => (
        <Editable key={key} label={name} value={read(key)} editable={editable} busy={save.isPending} onSave={(v) => save.mutate([`problem.${key}`, v])} />
    );
    const measured = asRows(getPath(data, 'problem.measuredEvidence'));

    return (
        <div className="space-y-3">
            <Editable
                label={read('statementOverride') ? 'Phát biểu vấn đề (đã chỉnh sửa)' : 'Phát biểu vấn đề'}
                value={read('statementOverride') || read('statement')}
                editable={editable}
                busy={save.isPending}
                onSave={(v) => save.mutate(['problem.statementOverride', v])}
            />
            <div>
                <h4 className="mb-2 text-sm font-semibold">5W2H</h4>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{W2H.map(([key, name]) => field(key, name))}</div>
            </div>
            <div>
                <h4 className="mb-2 text-sm font-semibold">Is / Is-Not (Có / Không xảy ra)</h4>
                <div className="grid gap-2 sm:grid-cols-2">
                    {(['is', 'isNot'] as const).map((key) => (
                        <Editable
                            key={key}
                            lines
                            label={key === 'is' ? 'Có (Is)' : 'Không (Is-Not)'}
                            value={asStrings(getPath(data, `problem.${key}`))}
                            editable={editable}
                            busy={save.isPending}
                            empty="Chưa đủ dữ liệu so sánh."
                            onSave={(v) => save.mutate([`problem.${key}`, v])}
                        />
                    ))}
                </div>
                <div className="mt-2">{field('isIsNotBasis', 'Căn cứ của Is / Is-Not')}</div>
            </div>
            {measured.length > 0 && (
                <div className="rounded-lg border border-border p-3">
                    <h4 className="mb-2 text-sm font-semibold">Số đo làm bằng chứng</h4>
                    <DataTable
                        caption="Số đo làm bằng chứng"
                        rows={measured.map((m, i) => ({ ...m, key: String(i) }) as Data & { key: string })}
                        rowKey={(m) => m.key}
                        columns={[
                            { header: 'Hạng mục', render: (m) => asText(m.characteristic) },
                            { header: 'Đo được', render: (m) => asText(m.measured) },
                            { header: 'Giới hạn', render: (m) => asText(m.specification) },
                            { header: 'Nhận xét', render: (m) => asText(m.assessment) },
                        ]}
                    />
                </div>
            )}
            <Gaps title="Dữ liệu còn thiếu" items={asStrings(getPath(data, 'problem.gaps'))} />
        </div>
    );
}

// ── D4 ──────────────────────────────────────────────────────────────────────
interface Referee {
    finding?: {
        rootCauseCategory?: string;
        ruledOut?: { category: string; reason: string }[];
    };
}

interface Why { step: number; why: string; answer: string; evidence: string }

function WhyChain({ report, discipline, editable }: BodyProps) {
    const data = dataOf(discipline);
    const save = useSaveField(report.ID, discipline.ID);
    const saved: Why[] = asRows(getPath(data, 'rootCause.fiveWhy') ?? data.whyChain).map((w, i) => ({
        step: i + 1, why: asText(w.why) || asText(w.question), answer: asText(w.answer), evidence: asText(w.evidence) || asText(w.evidenceCitation),
    }));
    const [draft, setDraft] = useState<Why[] | null>(null);
    const rows = draft ?? saved;
    const patch = (i: number, change: Partial<Why>) => setDraft(rows.map((r, k) => (k === i ? { ...r, ...change } : r)));
    const renumber = (next: Why[]) => next.map((r, i) => ({ ...r, step: i + 1 }));

    return (
        <div className="rounded-lg border border-border p-3">
            <h4 className="text-sm font-semibold">5 Whys (hỏi tại sao)</h4>
            <p className="mb-2 text-xs text-muted-foreground">Dừng ở nơi hết bằng chứng; không bắt buộc đủ năm câu.</p>
            {!rows.length && <p className="text-sm text-muted-foreground">Chưa đủ bằng chứng để lập chuỗi.</p>}
            <ol className="space-y-2">
                {rows.map((w, i) => (
                    <li key={i} className="rounded-md border border-border bg-muted/30 p-2 text-sm">
                        {draft ? (
                            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                                <Field label={`Tại sao ${i + 1}`}><Textarea rows={2} value={w.why} onChange={(e) => patch(i, { why: e.target.value })} /></Field>
                                <Field label="Trả lời"><Textarea rows={2} value={w.answer} onChange={(e) => patch(i, { answer: e.target.value })} /></Field>
                                <Field label="Bằng chứng"><Textarea rows={2} value={w.evidence} onChange={(e) => patch(i, { evidence: e.target.value })} /></Field>
                                <Button type="button" variant="ghost" size="icon" aria-label={`Xóa câu ${i + 1}`} onClick={() => setDraft(renumber(rows.filter((_, k) => k !== i)))}>
                                    <Trash2 className="h-4 w-4" aria-hidden />
                                </Button>
                            </div>
                        ) : (
                            <>
                                <p className="font-semibold">{i + 1}. {w.why}</p>
                                <p>{w.answer || 'Chưa trả lời được.'}</p>
                                <p className={w.evidence ? 'text-xs text-muted-foreground' : 'text-xs font-semibold text-warning'}>
                                    {w.evidence ? `Bằng chứng: ${w.evidence}` : 'Chưa có bằng chứng'}
                                </p>
                            </>
                        )}
                    </li>
                ))}
            </ol>
            {editable && (
                <div className="mt-2 flex flex-wrap justify-end gap-2">
                    {draft ? (
                        <>
                            <Button type="button" size="sm" variant="outline" onClick={() => setDraft([...rows, { step: rows.length + 1, why: '', answer: '', evidence: '' }])}><Plus className="h-4 w-4" aria-hidden /> Thêm câu</Button>
                            <Button type="button" size="sm" variant="outline" onClick={() => setDraft(null)}>Hủy</Button>
                            <Button type="button" size="sm" disabled={save.isPending || rows.some((r) => !r.why.trim())} onClick={() => save.mutate(['rootCause.fiveWhy', rows], { onSuccess: () => setDraft(null) })}>Lưu chuỗi</Button>
                        </>
                    ) : (
                        <Button type="button" size="sm" variant="outline" onClick={() => setDraft(rows.length ? rows : [{ step: 1, why: '', answer: '', evidence: '' }])}>Sửa chuỗi 5 Whys</Button>
                    )}
                </div>
            )}
        </div>
    );
}

export function RootCauseBody({ report, discipline, editable }: BodyProps) {
    const data = dataOf(discipline);
    const save = useSaveField(report.ID, discipline.ID);
    const context = contextOf(report);
    const board = asRows(getPath(data, 'rootCause.ishikawaBoard'));
    const referee = parseJson<Referee>(report.aiFinding, {});
    // The AI never marks a root cause. A person's mark is stored in `confirmedRootCategory` (maintenance rules)
    // and `rootCause.ishikawa` (audit trail, maintenance rules); the AI never writes either key.
    const confirmed = asText(data.confirmedRootCategory);
    const recorded = asRows(getPath(data, 'rootCause.ishikawa')).length ? '' : asText(board.find((r) => r.isRootCause === true)?.category);
    const rootCategory = confirmed || recorded;
    const hypotheses = ISHIKAWA_CATEGORIES.map((category) => {
        const row = board.find((r) => asText(r.category) === category);
        const raw = asText(row?.finding) || asText(row?.description);
        return {
            category,
            row,
            finding: /^(not assessed|chưa (được )?đánh giá|—|-)$/i.test(raw.trim()) ? '' : raw,
            recorded: (context.ishikawa ?? []).filter((r) => r.category === category && r.description),
            against: (referee.finding?.ruledOut ?? []).filter((r) => r.category === category),
        };
    });
    const mark = useWrite<string>(report.ID, async (chosen) => {
        const marks = hypotheses.map((h) => ({
            category: h.category,
            finding: h.finding || h.recorded.map((r) => r.description).join('; '),
            isRootCause: h.category === chosen,
        }));
        const write = (fieldKey: string, value: unknown) =>
            callAction('saveDisciplineField', { disciplineID: discipline.ID, fieldKey, valueJson: JSON.stringify(value) });
        await write('rootCause.ishikawa', marks);
        await write('confirmedRootCategory', chosen);
    }, 'Đã lưu đánh dấu nguyên nhân gốc.');
    const statement = asText(getPath(data, 'rootCause.statementOverride')) || asText(getPath(data, 'rootCause.statement'));

    return (
        <div className="space-y-3">
            <Editable
                label="Nguyên nhân gốc (giả thuyết cần người xác nhận)"
                value={statement}
                editable={editable}
                busy={save.isPending}
                empty="Chưa đủ bằng chứng để nêu nguyên nhân."
                onSave={(v) => save.mutate(['rootCause.statementOverride', v])}
            />
            <Gaps title="Dữ liệu còn thiếu" items={asStrings(getPath(data, 'rootCause.evidenceGaps'))} />

            <div>
                <h4 className="text-sm font-semibold">Giả thuyết theo Ishikawa: bằng chứng ủng hộ và phản bác</h4>
                <p className="mb-2 text-xs text-muted-foreground">Ưu tiên nguyên nhân hệ thống và quy trình; không mặc định quy lỗi cho cá nhân. AI không đánh dấu nguyên nhân gốc: người điều tra đánh dấu khi bước D4 đang “Đang làm”.</p>
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                    {hypotheses.map(({ category, row, finding, recorded, against }) => {
                        const isRoot = rootCategory === category;
                        const [tone, state]: [Tone, string] = isRoot ? ['danger', confirmed ? 'Nguyên nhân gốc (người xác nhận)' : 'Nguyên nhân gốc ghi trong hồ sơ']
                            : against.length ? ['neutral', 'Kiểm tra độc lập đã loại']
                                : finding || recorded.length ? ['info', 'Đang xem xét'] : ['neutral', 'Chưa đánh giá'];
                        return (
                            <article key={category} className={`rounded-lg border p-3 text-sm ${isRoot ? 'border-destructive bg-error-bg' : 'border-border'}`}>
                                <h5 className="font-semibold">{ISHIKAWA[category]}</h5>
                                <Pill tone={tone} className="my-1">{state}</Pill>
                                <p className="mt-1 text-xs font-semibold text-muted-foreground uppercase">Ủng hộ</p>
                                {finding || recorded.length ? (
                                    <ul className="list-disc pl-4">
                                        {finding && <li>{finding} <span className="text-muted-foreground">({row?.source === 'recorded' ? 'ghi trong hồ sơ' : 'AI đề xuất'})</span></li>}
                                        {recorded.filter((r) => r.description !== finding).map((r, i) => <li key={i}>{r.description}{r.metricValue ? ` (${r.metricValue})` : ''}</li>)}
                                    </ul>
                                ) : <p className="text-muted-foreground">Chưa có.</p>}
                                <p className="mt-1 text-xs font-semibold text-muted-foreground uppercase">Phản bác</p>
                                {against.length ? <ul className="list-disc pl-4">{against.map((r, i) => <li key={i}>{r.reason}</li>)}</ul> : <p className="text-muted-foreground">Chưa ghi nhận.</p>}
                                {editable && (
                                    <Button type="button" size="sm" variant="outline" className="mt-2" disabled={mark.isPending} onClick={() => mark.mutate(confirmed === category ? '' : category)}>
                                        {confirmed === category ? 'Bỏ đánh dấu' : 'Đánh dấu nguyên nhân gốc'}
                                    </Button>
                                )}
                            </article>
                        );
                    })}
                </div>
            </div>
            <WhyChain report={report} discipline={discipline} editable={editable} />
        </div>
    );
}
