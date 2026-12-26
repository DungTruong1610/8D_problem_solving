import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button, Input } from '@cnma/react-ui';
import { Braces, CalendarClock, CheckCircle2, Clock, Database, FileSpreadsheet, FolderSearch, History, Info, Layers, OctagonPause, RefreshCw, Sparkles } from 'lucide-react';
import { computeTimeline, FIELD_LABEL } from '../../../../../shared/incident-timeline';
import { Markdown } from '@/components/markdown';
import {
    ErrorState, Facts, Field, Loading, Modal, Notice, PageHeader, Pill, ReportStatusPill, Section, SeverityPill, Tabs,
} from '@/components/ui';
import { callAction, EIGHTD, errorMessage, http } from '@/lib/api';
import { deniedReason, useAuth } from '@/lib/auth';
import { fmtDate, fmtMinutes, fmtNumber, parseJson } from '@/lib/format';
import { CLOSURE_NOTICE } from '@/lib/labels';
import type { Report } from '@/lib/types';
import { GateList } from './closing';
import { exportReport } from './export-excel';
import { contextOf, effectivenessOf, getPath, useEvidence, useReport, useStops, useWrite, type Data } from './model';
import { AuditTab, EvidenceTab, RefereeTab, SimilarTab, StopList, TimelineTab } from './panels';
import { StepsTab } from './steps';

function CommitmentsDialog({ report, onClose }: { report: Report; onClose: () => void }) {
    const [dueDate, setDueDate] = useState(report.dueDate ?? '');
    const [coordinator, setCoordinator] = useState(report.coordinator ?? '');
    const save = useWrite<void>(report.ID, () => callAction('setCaseCommitments', { reportID: report.ID, dueDate, coordinator }), 'Đã cập nhật.');
    return (
        <Modal
            open
            onClose={onClose}
            title="Hạn và người điều phối"
            footer={
                <>
                    <Button type="button" variant="outline" onClick={onClose}>Hủy</Button>
                    <Button type="button" disabled={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>Lưu</Button>
                </>
            }
        >
            <div className="space-y-3">
                <Field label="Hạn hoàn tất" hint="Để trống để xóa hạn."><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
                <Field label="Người điều phối (vai trò)"><Input value={coordinator} maxLength={100} onChange={(e) => setCoordinator(e.target.value)} /></Field>
            </div>
        </Modal>
    );
}

/** Gaps were noted when the analysis ran; drop the ones the D-steps have covered since. */
function openGaps(report: Report, gaps: string[]): string[] {
    const assigned = (code: string, key: string) => {
        const result = parseJson<Data>(report.disciplines?.find((d) => d.code === code)?.resultJson, {});
        const tasks = getPath(result, `${key}.assignedActions`);
        return Array.isArray(tasks) && tasks.length > 0;
    };
    const covered: [RegExp, boolean][] = [
        [/nguyên nhân gốc được người/, Boolean(report.rootCauseCategory)],
        [/biện pháp tạm thời/, assigned('D3', 'containment')],
        [/hành động khắc phục/, assigned('D5', 'corrective')],
        [/hành động phòng ngừa/, assigned('D7', 'preventive')],
        [/nhóm điều tra/, Boolean(report.teamLeader)],
    ];
    return gaps.filter((gap) => !covered.some(([pattern, done]) => done && pattern.test(gap)));
}

function Overview({ report }: { report: Report }) {
    const context = contextOf(report);
    const timeline = computeTimeline(context.observations);
    const all = report.disciplines ?? [];
    const effect = effectivenessOf(all.find((d) => d.code === 'D6'));
    const gaps = openGaps(report, context.gaps ?? []);
    return (
        <div className="space-y-4">
            <Section title="Thông tin hồ sơ" icon={Info}>
                <Facts
                    items={[
                        ['Khoa/phòng', report.departmentName],
                        ['Thiết bị', [report.equipmentId, report.equipmentName].filter(Boolean).join(' · ')],
                        ['Mã lỗi', report.errorCode],
                        ['Ngày phát hiện', fmtDate(report.foundDate)],
                        ['Thời gian ngừng', fmtMinutes(timeline.downtimeMinutes)],
                        ['Ảnh hưởng vận hành', report.operationalImpact],
                        ['Số lượng bị ảnh hưởng', report.affectedCount === null ? 'Chưa biết' : `${fmtNumber(report.affectedCount)} ${report.affectedUnit ?? ''}`],
                        ['Trưởng nhóm', report.teamLeader || 'Chưa chốt (D1)'],
                        ['Người điều phối', report.coordinator],
                        ['Hạn hoàn tất', fmtDate(report.dueDate)],
                        ['Hiệu quả hành động', effect ? (effect.result === 'effective' ? 'Có hiệu quả' : 'Chưa hiệu quả') : 'Chưa xác minh'],
                    ]}
                />
            </Section>
            {!!gaps.length && (
                <Notice tone="warning">
                    <strong>Dữ liệu còn thiếu hoặc cần chú ý</strong>
                    <ul className="list-disc pl-5">{gaps.map((g, i) => <li key={i}>{g}</li>)}</ul>
                </Notice>
            )}
            {report.internalSummary && (
                <Section ai icon={Sparkles} title="Tóm tắt do AI soạn" description="Soạn tại thời điểm phân tích; không cập nhật theo các bước duyệt sau đó." actions={report.aiProvider === 'mock' ? <Pill tone="warning">MOCK</Pill> : undefined}>
                    <div className="text-sm"><Markdown>{report.internalSummary}</Markdown></div>
                </Section>
            )}
            <Section title="Tiến độ phê duyệt" icon={CheckCircle2}><GateList all={all} /></Section>
            <Notice>{CLOSURE_NOTICE}</Notice>
        </div>
    );
}

/** The dataset the analysis read. It is large, so it is fetched only when asked for. */
function SourceJson({ reportID }: { reportID: string }) {
    const query = useQuery({
        queryKey: ['report', reportID, 'payload'],
        queryFn: async () => (await http.get<{ sourcePayload: string | null }>(`${EIGHTD}/Reports(${encodeURIComponent(reportID)})?$select=ID,sourcePayload`)).data.sourcePayload ?? '',
    });
    if (query.isLoading) return <Loading />;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
    const data = parseJson<unknown>(query.data, null);
    return <pre tabIndex={0} aria-label="Dữ liệu gốc" className="max-h-[65vh] overflow-auto rounded-lg bg-muted p-4 font-mono text-xs break-words whitespace-pre-wrap">{data ? JSON.stringify(data, null, 2) : query.data || 'Hồ sơ này không lưu dữ liệu gốc.'}</pre>;
}

/** Opened over the page. They keep their old `?tab=` links, so a stored link still lands on them. */
const DIALOGS = ['stops', 'audit', 'referee', 'json'];

export default function EightDDetailPage() {
    const { id = '' } = useParams();
    const { can } = useAuth();
    const [params, setParams] = useSearchParams();
    const [dialog, setDialog] = useState<'commit' | 'reanalyze' | null>(null);
    const [exporting, setExporting] = useState(false);
    const query = useReport(id);
    const report = query.data;
    // Stops follow the report data: a new status or analysis means a new list.
    const stops = useStops(id, `${report?.status}|${report?.disciplines?.map((d) => `${d.reviewStatus}${d.workState}`).join()}`);
    const evidence = useEvidence(id);
    const reanalyze = useWrite<void>(id, () => callAction('reanalyze', { reportID: id }), 'Đã gửi yêu cầu phân tích lại.');

    if (query.isLoading) return <Loading />;
    if (query.isError || !report) return <ErrorState error={query.error} retry={() => void query.refetch()} />;

    const asked = params.get('tab') ?? 'steps';
    const linked = DIALOGS.includes(asked);
    const tab = linked ? 'steps' : asked;
    const panel = linked ? asked : params.get('open');
    const step = params.get('step') ?? (asked === 'referee' ? 'D4' : '');
    const go = (next: Record<string, string>) => setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)), { replace: true });
    const show = (name: string) => go({ tab, step, open: name });
    const hide = () => go({ tab, step });
    const open = (stops.data ?? []).filter((s) => s.status === 'open');
    const timeline = computeTimeline(contextOf(report).observations);
    const analyzing = report.status === 'Analyzing';
    const mayReanalyze = can('investigate') && !analyzing && report.status !== 'Closed';

    const download = async () => {
        setExporting(true);
        try {
            await exportReport(report);
        } catch (e) {
            toast.error(errorMessage(e));
        } finally {
            setExporting(false);
        }
    };

    return (
        <>
            <PageHeader
                back={{ to: '/8d', label: 'Báo cáo 8D' }}
                title={
                    <span className="flex flex-wrap items-center gap-2">
                        <span className="font-mono">{report.incidentId}</span>
                        <ReportStatusPill value={report.status} />
                        <SeverityPill value={report.severity} />
                        {report.aiProvider === 'mock' && <Pill tone="warning">MOCK</Pill>}
                    </span>
                }
                description={
                    <>
                        <span className="block">{report.symptomShortText}</span>
                        <span className="mt-1 block">Thiết bị <span className="font-mono text-foreground">{report.equipmentId || '—'}</span>{report.equipmentName && ` · ${report.equipmentName}`}</span>
                    </>
                }
                actions={
                    <span data-tour="case-actions" className="flex flex-wrap items-center gap-2">
                        <Button type="button" variant="outline" size="sm" className="border-emerald-500/30 font-semibold text-emerald-700 hover:bg-emerald-500/10 hover:text-emerald-700" disabled={exporting || analyzing} onClick={() => void download()}>
                            <FileSpreadsheet className="h-4 w-4" aria-hidden /> {exporting ? 'Đang xuất…' : 'Xuất Excel'}
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => show('stops')}>
                            <OctagonPause className="h-4 w-4" aria-hidden /> Điểm dừng
                            {open.length > 0 && <span className="rounded-full bg-primary px-1.5 text-xs leading-5 text-primary-foreground tabular-nums">{open.length}</span>}
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => show('audit')}><History className="h-4 w-4" aria-hidden /> Nhật ký</Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => show('json')}><Braces className="h-4 w-4" aria-hidden /> JSON gốc</Button>
                        <Button type="button" variant="outline" size="sm" disabled={!can('work') || report.status === 'Closed'} title={can('work') ? undefined : deniedReason('work')} onClick={() => setDialog('commit')}>
                            <CalendarClock className="h-4 w-4" aria-hidden /> Hạn & điều phối
                        </Button>
                        <Button type="button" variant="outline" size="sm" disabled={!mayReanalyze} title={can('investigate') ? undefined : deniedReason('investigate')} onClick={() => setDialog('reanalyze')}>
                            <RefreshCw className="h-4 w-4" aria-hidden /> Phân tích lại
                        </Button>
                    </span>
                }
            />

            <div className="space-y-4">
                {analyzing && <Notice tone="info"><span role="status">AI đang soạn các bước. Trang tự cập nhật; bạn có thể xem dữ kiện và dòng thời gian trong lúc chờ.</span></Notice>}
                {report.status === 'Failed' && <Notice tone="danger">Phân tích lỗi: {report.errorMessage || 'không rõ nguyên nhân'}. Sửa nguyên nhân rồi bấm “Phân tích lại”.</Notice>}
                {timeline.conflicts.length > 0 && (
                    <Notice tone="danger">
                        Nguồn mâu thuẫn: <strong>{timeline.conflicts.map((f) => FIELD_LABEL[f]).join(', ')}</strong>.{' '}
                        <button type="button" className="cursor-pointer font-semibold text-primary underline" onClick={() => go({ tab: 'timeline' })}>Mở dòng thời gian</button>
                    </Notice>
                )}

                <div data-tour="case-tabs">
                    <Tabs
                        label="Nội dung hồ sơ"
                        className="max-w-4xl"
                        value={tab}
                        onChange={(next) => go({ tab: next })}
                        tabs={[
                            ['steps', 'Các bước 8D', Layers],
                            ['timeline', 'Dòng thời gian', Clock],
                            ['evidence', 'Bằng chứng', Database],
                            ['similar', 'Sự cố tương tự', FolderSearch],
                            ['overview', 'Tổng quan', Sparkles],
                        ]}
                    >
                        {tab === 'timeline' ? <TimelineTab report={report} />
                            : tab === 'evidence' ? <EvidenceTab report={report} evidence={evidence.data ?? []} />
                                : tab === 'similar' ? <SimilarTab report={report} />
                                    : tab === 'overview' ? <Overview report={report} />
                                        : <StepsTab report={report} stops={stops.data ?? []} evidence={evidence.data ?? []} step={step} onStep={(next) => go({ tab: 'steps', step: next })} onReferee={() => show('referee')} />}
                    </Tabs>
                </div>
            </div>

            <Modal open={panel === 'stops'} wide onClose={hide} title="Điểm dừng" description="Chỗ AI giao quyết định cho người thay vì đoán. Cách xử lý được ghi vào nhật ký.">
                {stops.isError ? <ErrorState error={stops.error} retry={() => void stops.refetch()} />
                    : stops.isLoading ? <Loading />
                        : stops.data?.length ? <StopList reportID={id} stops={stops.data} /> : <Notice>Không có điểm dừng nào cho hồ sơ này.</Notice>}
            </Modal>
            <Modal open={panel === 'audit'} wide onClose={hide} title={`Nhật ký ${report.incidentId}`} description="Mọi quyết định của người: làm gì, khi nào, dựa trên dữ liệu nào và vì sao. Chỉ ghi thêm, không sửa, không xóa."><AuditTab reportID={id} /></Modal>
            <Modal open={panel === 'referee'} wide onClose={hide} title="AI Referee: kiểm tra độc lập" description="Phân tích lại mà không được xem kết luận đã ghi, để phát hiện kết luận thiếu căn cứ. Đây là ý kiến tham khảo, không phải phê duyệt."><RefereeTab report={report} /></Modal>
            <Modal open={panel === 'json'} wide onClose={hide} title={`Dữ liệu gốc ${report.incidentId}`} description="Dữ liệu sự cố mà lượt phân tích đã đọc."><SourceJson reportID={id} /></Modal>

            {dialog === 'commit' && <CommitmentsDialog report={report} onClose={() => setDialog(null)} />}
            <Modal
                open={dialog === 'reanalyze'}
                onClose={() => setDialog(null)}
                title="Phân tích lại hồ sơ?"
                description="Bản nháp D1–D8 hiện tại được thay bằng bản mới. Chỉ chạy được khi chưa bước nào được duyệt."
                footer={
                    <>
                        <Button type="button" variant="outline" onClick={() => setDialog(null)}>Hủy</Button>
                        <Button type="button" onClick={() => { setDialog(null); reanalyze.mutate(); }}>Phân tích lại</Button>
                    </>
                }
            >
                <p className="text-sm">Nên xử lý mâu thuẫn dòng thời gian trước khi phân tích lại.</p>
            </Modal>
        </>
    );
}
