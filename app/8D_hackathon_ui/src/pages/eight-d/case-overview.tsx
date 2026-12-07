import { Badge, Card } from '@cnma/react-ui';
import { History, Layers } from 'lucide-react';
import type { Report8D } from '@/services/eightd-service';
import { CaseCommitments } from './case-commitments';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <div className="text-xs font-semibold tracking-wide text-muted-foreground">{label}</div>
            <div className="text-sm mt-0.5">{children ?? '-'}</div>
        </div>
    );
}

function formatEur(v: number | null) {
    if (v == null) return '-';
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'EUR',
        maximumFractionDigits: 0,
    }).format(v);
}

export function CaseOverview({ report, customerFacing }: { report: Report8D; customerFacing: boolean }) {
    return (
        <Card className="overflow-hidden p-0">
            <div className="flex flex-wrap items-start justify-between gap-4 border-l-4 border-primary bg-primary/5 px-6 py-5">
                <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Material · {report.materialId}
                    </p>
                    <h2 className="mt-1 text-2xl font-semibold">
                        {report.materialDesc || report.materialId || 'Case material'}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">{report.workCenterDesc}</p>
                </div>
                <div className="rounded-lg border bg-card px-4 py-2">
                    <Field label="Batch">
                        <span className="font-mono text-sm">{report.batchId}</span>
                    </Field>
                </div>
            </div>
            <div className="grid gap-4 border-b bg-card px-6 py-4 sm:grid-cols-3">
                <Field label="Extent">
                    {report.defectQuantity != null
                        ? `${report.defectQuantity}${report.defectQuantityUom ? ` ${report.defectQuantityUom}` : ''}`
                        : report.quantityExtent || '-'}
                </Field>
                <Field label="Severity">
                    <Badge
                        variant="outline"
                        className={
                            report.defectClass === 'Critical'
                                ? 'border-destructive/35 bg-destructive/10 text-destructive'
                                : ''
                        }
                    >
                        {report.defectClass || '—'}
                    </Badge>
                </Field>
                <Field label="Defect status">{report.sapStatus}</Field>
            </div>
            <div className="grid divide-y md:grid-cols-2 md:divide-x md:divide-y-0">
                <section className="space-y-4 p-5">
                    <h3 className="flex items-center gap-2 font-semibold">
                        <Layers className="size-4 text-primary" />
                        Incident details
                    </h3>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Origin">{report.origin}</Field>
                        <Field label="Found">{report.foundDate ?? '-'}</Field>
                        <Field label="Defect">
                            <span className="font-mono text-sm">
                                {report.defectCodeGroup ? `${report.defectCodeGroup} / ` : ''}
                                {report.defectCode}
                            </span>
                            <div className="text-sm text-muted-foreground">{report.defectText}</div>
                        </Field>
                        <Field label="Root cause">
                            {report.rootCauseCategory || 'Awaiting confirmation'}
                        </Field>
                        <Field label="Work center">
                            <span className="font-mono text-sm">{report.workCenterId}</span>
                            <div className="text-sm text-muted-foreground">{report.workCenterDesc}</div>
                        </Field>
                        <Field label="Cost of poor quality">{formatEur(report.copqEur)}</Field>
                    </div>
                </section>
                <section className="space-y-4 p-5">
                    <h3 className="flex items-center gap-2 font-semibold">
                        <History className="size-4 text-primary" />
                        Ownership &amp; commitments
                    </h3>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <CaseCommitments report={report} customerFacing={customerFacing} />
                        <Field label="Team size">{report.teamSize ?? '-'}</Field>
                        <Field label="Reference no.">
                            <span className="font-mono text-sm">{report.referenceNumber || '-'}</span>
                        </Field>
                        <Field label="FMEA">{report.fmeaId ?? '-'}</Field>
                        <Field label="Plant">{report.plant}</Field>
                    </div>
                </section>
            </div>
        </Card>
    );
}
