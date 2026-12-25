import { useState } from 'react';
import { Button, Textarea } from '@cnma/react-ui';
import { Field, Modal, Notice, Pill, type Tone } from '@/components/ui';
import { callAction } from '@/lib/api';
import { deniedReason, useAuth } from '@/lib/auth';
import { fmtDateTime, fmtNumber } from '@/lib/format';
import { CONTROL_TYPE, label } from '@/lib/labels';
import type { Discipline } from '@/lib/types';
import { dataOf, getPath, useSaveField, useWrite } from './model';

export interface Proposal {
    id: string;
    controlType: string;
    task: string;
    interval?: { limit: number; actual: number | null; unit: string; sourceText: string } | null;
    owner: string | null;
    sourceCaseIds?: string[];
    status: 'Proposed' | 'Approved' | 'Rejected';
    decidedBy?: string | null;
    decidedAt?: string | null;
    note?: string | null;
}
interface Plan { refusal: string | null; proposals: Proposal[]; generatedAt: string }

export const PROPOSAL_STATUS: Record<string, [string, Tone]> = {
    Proposed: ['Đang đề xuất', 'warning'], Approved: ['Đã duyệt', 'success'], Rejected: ['Từ chối', 'danger'],
};

export function ProposalItem({ proposal, actions }: { proposal: Proposal; actions?: React.ReactNode }) {
    const [text, tone] = PROPOSAL_STATUS[proposal.status] ?? [proposal.status, 'neutral' as Tone];
    return (
        <li className="rounded-lg border border-border p-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="min-w-0 flex-1 basis-52 font-semibold break-words">{proposal.task}</p>
                <Pill tone={tone}>{text}</Pill>
            </div>
            <p className="text-muted-foreground">
                {[
                    label(CONTROL_TYPE, proposal.controlType),
                    proposal.owner && `Phụ trách: ${proposal.owner}`,
                    proposal.interval && `Chu kỳ: ${fmtNumber(proposal.interval.limit)} ${proposal.interval.unit} (${proposal.interval.sourceText})`,
                    proposal.sourceCaseIds?.length && `Nguồn: ${proposal.sourceCaseIds.join(', ')}`,
                ].filter(Boolean).join(' · ')}
            </p>
            {proposal.decidedBy && <p>Quyết định bởi {proposal.decidedBy}, {fmtDateTime(proposal.decidedAt)}{proposal.note ? `: ${proposal.note}` : ''}</p>}
            {actions}
        </li>
    );
}

/** D7: preventive maintenance proposals derived from the approved D4 cause. */
export function MaintenancePlan({ reportID, discipline, editable }: { reportID: string; discipline: Discipline; editable: boolean }) {
    const { can } = useAuth();
    const plan = getPath(dataOf(discipline), 'preventive.maintenancePlan') as Plan | undefined;
    const save = useSaveField(reportID, discipline.ID);
    const [pending, setPending] = useState<{ id: string; decision: 'approve' | 'reject' } | null>(null);
    const [note, setNote] = useState('');
    const propose = useWrite<void>(reportID, async () => {
        const next = await callAction<Plan>('proposeMaintenancePlan', { reportID });
        await save.mutateAsync(['preventive.maintenancePlan', next]);
    });
    const decide = useWrite<{ id: string; decision: string }>(reportID, (input) =>
        callAction('decideMaintenanceProposal', { reportID, proposalId: input.id, decision: input.decision, note: note.trim() }), 'Đã ghi quyết định.');

    return (
        <div className="rounded-lg border border-border p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold">Đề xuất bảo trì phòng ngừa</h4>
                {editable && (
                    <Button type="button" size="sm" variant="outline" disabled={propose.isPending} onClick={() => propose.mutate()}>
                        {propose.isPending ? 'Đang lập…' : plan ? 'Lập lại đề xuất' : 'Lập đề xuất'}
                    </Button>
                )}
            </div>
            {!plan && <p className="text-sm text-muted-foreground">Chưa lập đề xuất.</p>}
            {plan?.refusal && <Notice tone="warning">{plan.refusal}</Notice>}
            <ul className="space-y-2">
                {plan?.proposals?.map((p) => (
                    <ProposalItem
                        key={p.id}
                        proposal={p}
                        actions={editable && p.status === 'Proposed' && (
                            can('review') ? (
                                <div className="mt-2 flex gap-2">
                                    <Button type="button" size="sm" onClick={() => { setNote(''); setPending({ id: p.id, decision: 'approve' }); }}>Duyệt</Button>
                                    <Button type="button" size="sm" variant="outline" onClick={() => { setNote(''); setPending({ id: p.id, decision: 'reject' }); }}>Từ chối</Button>
                                </div>
                            ) : <p className="mt-1 text-muted-foreground">{deniedReason('review')}</p>
                        )}
                    />
                ))}
            </ul>
            {pending && (
                <Modal
                    open
                    onClose={() => setPending(null)}
                    title={pending.decision === 'approve' ? 'Duyệt đề xuất bảo trì' : 'Từ chối đề xuất bảo trì'}
                    footer={
                        <>
                            <Button type="button" variant="outline" onClick={() => setPending(null)}>Hủy</Button>
                            <Button type="button" onClick={() => { decide.mutate(pending); setPending(null); }}>Ghi quyết định</Button>
                        </>
                    }
                >
                    <Field label="Ghi chú (không bắt buộc)"><Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
                </Modal>
            )}
        </div>
    );
}
