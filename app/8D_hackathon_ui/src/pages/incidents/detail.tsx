import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@cnma/react-ui';
import { Clock, Gauge, Info, Sparkles } from 'lucide-react';
import { computeTimeline } from '../../../../../shared/incident-timeline';
import { ChecksTable } from '@/components/checks-table';
import { TimelineView } from '@/components/timeline-view';
import {
    Code, ErrorState, Facts, IncidentStatusPill, Loading, Notice, PageHeader, Section, SeverityPill,
} from '@/components/ui';
import { EIGHTD, http, list, odataString } from '@/lib/api';
import { deniedReason, useAuth } from '@/lib/auth';
import { fmtDate, fmtNumber } from '@/lib/format';
import { INCIDENT_TYPE, label } from '@/lib/labels';
import type { Incident, Report } from '@/lib/types';
import { StartEightDDialog } from './dialogs';

export default function IncidentDetailPage() {
    const { id = '' } = useParams();
    const { can } = useAuth();
    const [starting, setStarting] = useState(false);

    const query = useQuery({
        queryKey: ['incidents', id],
        queryFn: async () => (await http.get<Incident>(`${EIGHTD}/Incidents(${encodeURIComponent(id)})?$expand=sources,observations,checks`)).data,
    });
    const incident = query.data;
    const report = useQuery({
        queryKey: ['reports', 'of', incident?.incidentId],
        enabled: Boolean(incident),
        queryFn: async () => (await list<Report>(`${EIGHTD}/Reports`, {
            select: 'ID,status', filter: `sourceIncidentId eq ${odataString(incident!.incidentId)}`, top: 1,
        })).rows[0] ?? null,
    });

    if (query.isLoading) return <Loading />;
    if (query.isError || !incident) return <ErrorState error={query.error} retry={() => void query.refetch()} />;

    const observations = incident.observations ?? [];
    const sources = [...(incident.sources ?? [])].sort((a, b) => a.sourceId.localeCompare(b.sourceId));

    return (
        <>
            <PageHeader
                back={{ to: '/incidents', label: 'Danh sách sự cố' }}
                title={incident.symptomShortText || incident.incidentId}
                description={
                    <span className="flex flex-wrap items-center gap-2">
                        <Code className="text-foreground">{incident.incidentId}</Code> <SeverityPill value={incident.severity} /> <IncidentStatusPill value={incident.status} />
                    </span>
                }
                actions={
                    report.data ? (
                        <Button asChild><Link to={`/8d/${report.data.ID}`}>Mở hồ sơ 8D</Link></Button>
                    ) : incident.status === 'Completed' ? undefined : (
                        <Button
                            type="button"
                            disabled={!can('investigate') || report.isLoading || report.isError}
                            title={can('investigate') ? undefined : deniedReason('investigate')}
                            onClick={() => setStarting(true)}
                        >
                            <Sparkles className="h-4 w-4" aria-hidden /> Bắt đầu điều tra 8D
                        </Button>
                    )
                }
            />
            <div className="space-y-4">
                {report.data === null && incident.status === 'Completed' && <Notice>Sự cố đã hoàn tất và không có hồ sơ 8D.</Notice>}
                {report.data === null && incident.status !== 'Completed' && !can('investigate') && <Notice>Sự cố chưa được điều tra. {deniedReason('investigate')}</Notice>}
                {report.isError && <ErrorState error={report.error} retry={() => void report.refetch()} />}
                <Section title="Thông tin sự cố" icon={Info}>
                    <Facts
                        items={[
                            ['Loại sự cố', incident.incidentTypeCode ? label(INCIDENT_TYPE, incident.incidentTypeCode) : incident.incidentTypeText],
                            ['Khoa/phòng', incident.departmentName],
                            ['Thiết bị', [incident.equipmentId, incident.equipmentName].filter(Boolean).join(' · ')],
                            ['Model', incident.equipmentModel],
                            ['Vị trí', incident.location],
                            ['Mã lỗi', incident.errorCode],
                            ['Ngày phát hiện', fmtDate(incident.foundDate)],
                            ['Người báo (vai trò)', incident.reportedBy],
                            ['Người điều phối', incident.coordinator],
                            ['Số tham chiếu', incident.referenceNumber],
                            ['Ảnh hưởng vận hành', incident.operationalImpact],
                            ['Số lượng bị ảnh hưởng', incident.affectedCount === null ? 'Chưa biết' : `${fmtNumber(incident.affectedCount)} ${incident.affectedUnit ?? ''}`],
                        ]}
                    />
                    {incident.description && <p className="mt-3 text-sm break-words whitespace-pre-wrap">{incident.description}</p>}
                </Section>
                <Section icon={Clock} title="Dòng thời gian và nguồn" description={report.data ? 'Mâu thuẫn được xử lý trong hồ sơ 8D để có nhật ký.' : undefined}>
                    <TimelineView timeline={computeTimeline(observations)} sources={sources} observations={observations} />
                </Section>
                <Section title="Kiểm tra thiết bị" icon={Gauge}>
                    <ChecksTable checks={incident.checks ?? []} />
                </Section>
            </div>
            {starting && <StartEightDDialog incident={incident} onClose={() => setStarting(false)} />}
        </>
    );
}
