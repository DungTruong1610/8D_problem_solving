import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@cnma/react-ui';
import { Database, Download, FileText, Gauge, History, Link2, Paperclip } from 'lucide-react';
import { resolveEvidencePath } from '../../../../../shared/evidence-path';
import { FIELD_LABEL } from '../../../../../shared/incident-timeline';
import { parseStoredPrecedents, normalizePrecedents } from '../../../../../shared/precedent-shape';
import type { Resolution } from '../../../../../shared/incident-timeline';
import { ChecksTable } from '@/components/checks-table';
import { TimelineView, type ResolveInput } from '@/components/timeline-view';
import { Empty, ErrorState, Facts, Loading, Notice, Pill, ReasonModal, Section, SeverityPill, SourceTag } from '@/components/ui';
import { callAction, callFunction, errorMessage } from '@/lib/api';
import { deniedReason, ROLE_LABEL, useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, parseJson } from '@/lib/format';
import {
    ACTION_TYPE, AUDIT_EVENT, CHECK_RESULT, confidenceText, EQUIPMENT_CLASS, INCIDENT_TYPE, ISHIKAWA, label, NOT_ASSESSED, OBSERVATION_STATUS,
    REVIEW_STATUS, SEVERITY, STEP_TITLE, TASK_STATUS,
} from '@/lib/labels';
import type { CaseStop, CaseTimeline, Report, TaskEvidence } from '@/lib/types';
import { Gaps } from './bodies';
import { asText, contextOf, downloadEvidence, getPath, useWrite, type Data } from './model';

// ── Timeline ────────────────────────────────────────────────────────────────
export function TimelineTab({ report }: { report: Report }) {
    const { can } = useAuth();
    const query = useQuery({
        queryKey: ['report', report.ID, 'timeline'],
        queryFn: () => callFunction<CaseTimeline>('getCaseTimeline', { reportID: report.ID }),
    });
    const resolve = useWrite<ResolveInput>(report.ID, (input) =>
        callAction('resolveTimelineConflict', {
            reportID: report.ID,
            field: input.field,
            observationId: input.observationId,
            relabelJson: JSON.stringify(input.relabel satisfies Resolution['relabel']),
            note: input.note,
        }), 'Đã ghi quyết định. Các bước D2–D8 trở về bản nháp để duyệt lại.');

    if (query.isLoading) return <Loading />;
    if (query.isError || !query.data) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
    const { timeline, sources, observations, history } = query.data;
    const mayResolve = can('investigate') && report.status !== 'Closed';

    return (
        <div className="space-y-4">
            {!can('investigate') && <Notice>Xác nhận mốc thời gian: {deniedReason('investigate')}</Notice>}
            <TimelineView
                timeline={timeline}
                sources={sources}
                observations={observations}
                busy={resolve.isPending}
                onResolve={mayResolve ? (input) => resolve.mutateAsync(input) : undefined}
            />
            <Section title="Lịch sử quyết định" icon={History}>
                {!history.length ? <p className="text-sm text-muted-foreground">Chưa có quyết định nào.</p> : (
                    <ol className="space-y-2 text-sm">
                        {history.map((h, i) => (
                            <li key={i} className="rounded-md border border-border p-2">
                                <strong>{h.actor}</strong> · {fmtDateTime(h.at)} · {h.observationId}
                                <span className="block">Căn cứ: {h.note}</span>
                                <span className="block text-xs break-words text-muted-foreground">
                                    Trước: {describe(h.before)} → Sau: {describe(h.after)}
                                </span>
                            </li>
                        ))}
                    </ol>
                )}
            </Section>
        </div>
    );
}

const KEY_LABEL: Record<string, string> = {
    checkItem: 'Hạng mục', reading: 'Kết quả đo', limitText: 'Giới hạn', lowerLimit: 'Giới hạn dưới', upperLimit: 'Giới hạn trên', uom: 'Đơn vị',
    result: 'Kết luận', outOfLimit: 'Ngoài giới hạn', category: 'Nhóm', description: 'Mô tả', metricValue: 'Số đo', isRootCause: 'Nguyên nhân gốc',
    stepNo: 'Bước', question: 'Câu hỏi', answer: 'Trả lời', evidenceCitation: 'Bằng chứng', field: 'Mốc', value: 'Giá trị', status: 'Trạng thái',
    source: 'Nguồn', sourceId: 'Nguồn', locator: 'Vị trí', note: 'Căn cứ', actionType: 'Loại', actionText: 'Nội dung', severity: 'Mức độ',
    equipmentId: 'Mã thiết bị',
};
const VALUE_LABEL: Record<string, Record<string, string>> = {
    result: CHECK_RESULT, category: ISHIKAWA, field: FIELD_LABEL, actionType: ACTION_TYPE, severity: SEVERITY,
    status: { ...TASK_STATUS, ...OBSERVATION_STATUS }, source: { recorded: 'Ghi trong hồ sơ', proposed: 'AI đề xuất' },
};

function show(key: string, value: unknown): string {
    if (typeof value === 'boolean') return value ? 'Có' : 'Không';
    const text = String(value);
    return VALUE_LABEL[key]?.[text] ?? (/^\d{4}-\d\d-\d\dT/.test(text) ? fmtDateTime(text) : text);
}

/** A recorded fact as one Vietnamese line. `key` names a scalar so its enum value can be translated. */
function describe(value: unknown, key = ''): string {
    if (value === null || value === undefined) return '—';
    if (typeof value !== 'object') return show(key, value);
    return Object.entries(value as Data)
        .filter(([, v]) => v !== null && v !== '' && typeof v !== 'object')
        .map(([k, v]) => `${KEY_LABEL[k] ?? k}: ${show(k, v)}`)
        .join(', ') || JSON.stringify(value);
}

// ── Evidence ────────────────────────────────────────────────────────────────
export function EvidenceTab({ report, evidence }: { report: Report; evidence: TaskEvidence[] }) {
    const context = contextOf(report);
    const asset = context.asset;
    const cited = (report.disciplines ?? [])
        .map((d) => ({ code: d.code, paths: parseJson<string[]>(d.sources, []) }))
        .filter((d) => d.paths.length);

    return (
        <div className="space-y-4">
            <Section title="Dữ kiện đã ghi nhận" icon={Database}>
                <Facts
                    items={[
                        ['Thiết bị', [asset?.equipmentId, asset?.equipmentName].filter(Boolean).join(' · ')],
                        ['Loại thiết bị', asset?.equipmentClass ? label(EQUIPMENT_CLASS, asset.equipmentClass) : ''],
                        ['Khoa/phòng', asset?.departmentName],
                        ['Loại sự cố', asset?.incidentTypeCode ? label(INCIDENT_TYPE, asset.incidentTypeCode) : asset?.incidentTypeText],
                        ['Mã lỗi', asset?.errorCode],
                        ['Vị trí', asset?.location],
                    ]}
                />
            </Section>
            <Section title="Kết quả kiểm tra" icon={Gauge}><ChecksTable checks={context.checks ?? []} /></Section>
            <Section title="Văn bản nguồn" icon={FileText}>
                {!context.sources?.length && <p className="text-sm text-muted-foreground">Không có văn bản nguồn.</p>}
                <div className="space-y-2">
                    {context.sources?.map((s) => (
                        <details key={s.sourceId} className="rounded-md border border-border p-2 text-sm">
                            <summary className="cursor-pointer font-medium">{s.sourceId} · {s.title}</summary>
                            <pre className="mt-2 font-sans break-words whitespace-pre-wrap">{s.text}</pre>
                        </details>
                    ))}
                </div>
            </Section>
            <Section icon={Link2} title="Trích dẫn của từng bước" description="Đường dẫn được đối chiếu lại với dữ kiện đã ghi nhận.">
                {!cited.length && <p className="text-sm text-muted-foreground">Chưa có trích dẫn.</p>}
                <div className="space-y-3">
                    {cited.map((d) => (
                        <div key={d.code} className="overflow-hidden rounded-xl border border-border">
                            <h3 className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-2 text-sm font-semibold">
                                <span><span className="font-mono">{d.code}</span> {STEP_TITLE[d.code]}</span>
                                <span className="font-normal text-muted-foreground">{d.paths.length} nguồn</span>
                            </h3>
                            <ul className="divide-y divide-border text-sm">
                                {d.paths.map((path) => {
                                    const found = resolveEvidencePath(context, path);
                                    return (
                                        <li key={path} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                                            <span className="min-w-0 flex-1 basis-60 break-words">
                                                {found.found ? describe(found.value, path.split(/[.#]/).pop())
                                                    : path.startsWith('precedents#') ? 'Hồ sơ tương tự (tab Sự cố tương tự)'
                                                        : <span className="text-warning">Không tìm thấy trong dữ kiện</span>}
                                            </span>
                                            <SourceTag>{path}</SourceTag>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    ))}
                </div>
            </Section>
            <Section title="Tệp bằng chứng hoàn thành" icon={Paperclip}>
                {!evidence.length ? <Empty title="Chưa có tệp bằng chứng" hint="Tải PDF tại công việc của bước D3, D5 hoặc D7." /> : (
                    <ul className="space-y-1 text-sm">
                        {evidence.map((e) => (
                            <li key={e.ID} className="flex flex-wrap items-center gap-2">
                                <Pill>{e.disciplineCode}</Pill>
                                <Button type="button" variant="ghost" size="sm" onClick={() => void downloadEvidence(e).catch((err) => toast.error(errorMessage(err)))}>
                                    <Download className="h-4 w-4" aria-hidden /> {e.fileName}
                                </Button>
                                <span className="text-muted-foreground">{e.uploadedBy} · {fmtDateTime(e.uploadedAt)}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </Section>
        </div>
    );
}

// ── Independent check ("AI Referee") ────────────────────────────────────────
interface Analysis {
    finding?: {
        rootCauseCategory?: string;
        rootCauseStatement?: string;
        derivedFiveWhy?: { question: string; answer: string; evidence: string }[];
        ruledOut?: { category: string; reason: string }[];
        runnerUpCategory?: string | null;
        runnerUpReason?: string | null;
        supportingEvidence?: string[];
        contradictingEvidence?: string[];
        contradictionCheck?: string;
        confidence?: number;
        evidenceGaps?: string[];
    };
    verdict?: { recordedCategory: string | null; agrees: boolean | null };
    leaks?: string[];
}

export function RefereeTab({ report }: { report: Report }) {
    const { finding, verdict, leaks } = parseJson<Analysis>(report.aiFinding, {});
    if (!finding) return <Empty title="Chưa có kết quả kiểm tra độc lập" hint="Có sau khi phân tích xong và đủ bằng chứng." />;
    // No category means the check could not judge: say so instead of showing a verdict or 0%.
    const assessed = Boolean(finding.rootCauseCategory);
    return (
            <div className="space-y-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                    {report.aiProvider === 'mock' && <Pill tone="warning">MOCK</Pill>}
                    {!assessed ? <Pill>{NOT_ASSESSED}</Pill>
                        : verdict?.agrees === true ? <Pill tone="success">Trùng với kết luận đã ghi</Pill>
                            : verdict?.agrees === false ? <Pill tone="warning">Xếp khác nhánh đã ghi ({label(ISHIKAWA, verdict.recordedCategory)}): so nội dung hai kết luận</Pill>
                                : <Pill>Chưa có kết luận ghi sẵn để so sánh</Pill>}
                    <span className="text-muted-foreground">Độ tin cậy: {confidenceText(assessed ? finding.confidence : null)}</span>
                </div>
                <p><strong>{assessed ? label(ISHIKAWA, finding.rootCauseCategory) : NOT_ASSESSED}:</strong> {finding.rootCauseStatement}</p>
                <div className="grid gap-3 md:grid-cols-2">
                    {([
                        ['Bằng chứng ủng hộ', finding.supportingEvidence, ''],
                        ['Bằng chứng trái chiều', finding.contradictingEvidence, finding.contradictionCheck],
                    ] as const).map(([title, items, checked]) => (
                        <div key={title} className="rounded-xl border border-border p-3">
                            <h3 className="font-semibold">{title}</h3>
                            {items?.length ? <ul className="list-disc pl-5">{items.map((item, i) => <li key={i} className="break-words">{item}</li>)}</ul>
                                : <p className="text-muted-foreground">{checked ? `Không thấy dữ kiện trái chiều. ${checked}` : 'Chưa ghi nhận.'}</p>}
                        </div>
                    ))}
                </div>
                {!!finding.derivedFiveWhy?.length && (
                    <ol className="list-decimal space-y-1 pl-5">
                        {finding.derivedFiveWhy.map((w, i) => <li key={i}>{w.question} <strong>{w.answer}</strong><span className="block text-muted-foreground">Bằng chứng: {w.evidence || 'không có'}</span></li>)}
                    </ol>
                )}
                {!!finding.ruledOut?.length && (
                    <div>
                        <h3 className="font-semibold">Đã loại trừ</h3>
                        <ul className="list-disc pl-5">{finding.ruledOut.map((r, i) => <li key={i}>{label(ISHIKAWA, r.category)}: {r.reason}</li>)}</ul>
                    </div>
                )}
                {finding.runnerUpCategory && <p>Khả năng tiếp theo: {label(ISHIKAWA, finding.runnerUpCategory)}. {finding.runnerUpReason}</p>}
                <Gaps title="Còn thiếu" items={finding.evidenceGaps ?? []} />
                {!!leaks?.length && <Notice tone="danger">Kiểm tra độc lập có thể đã nhìn thấy đáp án: {leaks.join('; ')}</Notice>}
            </div>
    );
}

// ── Similar incidents ───────────────────────────────────────────────────────
interface Similar {
    incidentId?: string;
    notificationId?: string;
    score?: number;
    maxScore?: number;
    breakdown?: { criterionKey: string; label: string; level: string; matchedOn: string | null; points: number; maxPoints: number }[];
    explanation?: string;
    rerankReason?: string | null;
    symptomShortText?: string | null;
    completionDate?: string | null;
    equipmentName?: string | null;
    equipmentId?: string | null;
    departmentName?: string | null;
    severity?: string | null;
    rootCauseCategory?: string | null;
    actions?: { actionType: string; actionText: string }[];
}

/** The score breakdown carries stored codes; show their names. */
function matchedLabel(criterion: string, value: string, departmentName?: string | null): string {
    if (criterion === 'equipmentClass') return label(EQUIPMENT_CLASS, value);
    if (criterion === 'incidentType') return label(INCIDENT_TYPE, value);
    if (criterion === 'department') return departmentName || value;
    return value;
}

export function SimilarTab({ report }: { report: Report }) {
    const stored = parseStoredPrecedents<Similar>(report.precedentsJson);
    const query = useQuery({
        queryKey: ['report', report.ID, 'precedents'],
        enabled: !stored,
        queryFn: async () => normalizePrecedents<Similar>(await callFunction('findPrecedents', { reportID: report.ID })),
    });
    const result = stored ?? query.data;
    if (query.isLoading) return <Loading text="Đang tìm hồ sơ tương tự…" />;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
    if (!result?.precedents.length) {
        return <Empty title="Không có tiền lệ đủ điều kiện" hint={`Hệ thống không trích dẫn hồ sơ kém liên quan. ${result?.reason ?? ''}`} />;
    }
    return (
        <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Tiền lệ là gợi ý để kiểm tra, không phải nguyên nhân của sự cố hiện tại.</p>
            {result.precedents.map((p) => {
                const id = p.incidentId ?? p.notificationId ?? '';
                return (
                    <Section
                        key={id}
                        title={<Link className="text-primary hover:underline" to={`/library?q=${encodeURIComponent(id)}`}>{id} · {p.symptomShortText}</Link>}
                        actions={<Pill tone="info">Điểm {p.score}/{p.maxScore}</Pill>}
                    >
                        <div className="space-y-2 text-sm">
                            <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
                                {[p.equipmentName ?? p.equipmentId, p.completionDate && `đóng ${fmtDate(p.completionDate)}`].filter(Boolean).join(' · ')}
                                {p.severity && <SeverityPill value={p.severity} />}
                                {p.rootCauseCategory && <span>Nguyên nhân đã xác minh: {label(ISHIKAWA, p.rootCauseCategory)}</span>}
                            </p>
                            <div>
                                <h3 className="font-semibold">Vì sao giống</h3>
                                <ul className="list-disc pl-5">
                                    {p.breakdown?.filter((b) => b.level !== 'none').map((b) => (
                                        <li key={b.criterionKey}>{b.label}{b.matchedOn ? `: ${matchedLabel(b.criterionKey, b.matchedOn, p.departmentName)}` : ''} (+{b.points})</li>
                                    ))}
                                </ul>
                                {p.rerankReason && <p>{p.rerankReason}</p>}
                            </div>
                            {!!p.actions?.length && (
                                <details>
                                    <summary className="cursor-pointer font-medium">Hành động đã làm khi đó ({p.actions.length})</summary>
                                    <ul className="list-disc pl-5">{p.actions.map((a, i) => <li key={i}>{a.actionText}</li>)}</ul>
                                </details>
                            )}
                        </div>
                    </Section>
                );
            })}
        </div>
    );
}

// ── Stops ───────────────────────────────────────────────────────────────────
export function StopList({ reportID, stops }: { reportID: string; stops: CaseStop[] }) {
    const { can } = useAuth();
    const [resolving, setResolving] = useState<CaseStop | null>(null);
    const resolve = useWrite<{ stopId: string; note: string }>(reportID, (input) =>
        callAction('resolveStop', { reportID, ...input }), 'Đã gỡ điểm dừng.');
    if (!stops.length) return null;
    return (
        <ul className="space-y-2">
            {stops.map((s) => (
                <li key={s.id} className={`rounded-r-lg border-l-4 py-2.5 pr-3 pl-3 text-sm ${s.status === 'open' ? (s.blocking ? 'border-destructive bg-destructive/5' : 'border-warning bg-warning/5') : 'border-border bg-muted/40'}`}>
                    <div className="flex flex-wrap items-center gap-2">
                        <Pill tone={s.status !== 'open' ? 'success' : s.blocking ? 'danger' : 'warning'}>
                            {s.status !== 'open' ? 'Đã xử lý' : s.blocking ? 'Dừng: chặn duyệt' : 'Cảnh báo'}
                        </Pill>
                        <span className="rounded border border-border bg-card px-1.5 font-mono font-semibold">{s.step}</span>
                        <span className="text-muted-foreground">Người có thẩm quyền: {label(ROLE_LABEL, s.requiredRole)}</span>
                    </div>
                    <p className="mt-1 break-words">{s.reason}</p>
                    <p className="mt-0.5 break-words"><span className="text-muted-foreground">Câu hỏi cho người: </span><span className="font-medium">{s.questionForHuman}</span></p>
                    {s.facts?.length > 0 && <ul className="list-disc pl-5 text-muted-foreground">{s.facts.map((f, i) => <li key={i} className="break-words">{f}</li>)}</ul>}
                    {s.resolution && <p>Cách xử lý: {s.resolution} ({s.resolvedBy}, {fmtDateTime(s.resolvedAt)})</p>}
                    {s.status === 'open' && (
                        <Button type="button" size="sm" variant="outline" className="mt-2" disabled={resolve.isPending || !can('resolveStop')} title={can('resolveStop') ? undefined : deniedReason('resolveStop')} onClick={() => setResolving(s)}>
                            Ghi cách xử lý
                        </Button>
                    )}
                </li>
            ))}
            <ReasonModal
                open={Boolean(resolving)}
                onClose={() => setResolving(null)}
                title="Gỡ điểm dừng"
                description="Ghi đã kiểm tra gì và quyết định ra sao. Ghi chú không thay cho việc xác nhận mốc thời gian ở tab Dòng thời gian."
                confirmLabel="Ghi và gỡ"
                busy={resolve.isPending}
                onConfirm={(note) => { if (resolving) resolve.mutate({ stopId: resolving.id, note }); setResolving(null); }}
            />
        </ul>
    );
}

// ── Audit trail ─────────────────────────────────────────────────────────────
interface Event {
    ID: string;
    disciplineCode: string;
    fromStatus: string | null;
    toStatus: string | null;
    note: string | null;
    reason?: string | null;
    actor: string;
    at: string;
    eventType?: string | null;
    subjectId?: string | null;
    inputSnapshotJson?: string | null;
}

export function AuditTab({ reportID }: { reportID: string }) {
    const query = useQuery({
        queryKey: ['report', reportID, 'trail'],
        queryFn: () => callFunction<{ trail?: Event[] }>('getReviewTrail', { reportID }),
    });
    if (query.isLoading) return <Loading />;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
    const trail = query.data?.trail ?? [];
    if (!trail.length) return <Empty title="Chưa có sự kiện nào trong nhật ký" />;
    return (
            <ol className="space-y-3 text-sm">
                {trail.map((e) => {
                    const snapshot = parseJson<Data>(e.inputSnapshotJson, {});
                    const basis = asText(getPath(snapshot, 'summary'));
                    return (
                        <li key={e.ID} className="border-l-2 border-primary pl-3">
                            <p>
                                <strong>{AUDIT_EVENT[e.eventType ?? ''] ?? e.eventType ?? 'Cập nhật'}</strong> · {e.disciplineCode}
                                {e.toStatus && REVIEW_STATUS[e.toStatus] ? ` · ${REVIEW_STATUS[e.fromStatus ?? ''] ?? '—'} → ${REVIEW_STATUS[e.toStatus]}` : ''}
                            </p>
                            <p className="text-muted-foreground">{e.actor} · {fmtDateTime(e.at)}</p>
                            {(e.reason || e.note) && <p className="break-words">Lý do: {e.reason || e.note}</p>}
                            {basis && <p className="break-words text-muted-foreground">Nội dung khi quyết định: {basis}</p>}
                        </li>
                    );
                })}
            </ol>
    );
}
