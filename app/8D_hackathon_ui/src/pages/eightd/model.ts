import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { normalizeTasks, type ActionTask } from '../../../../../shared/action-task';
import { blockingPrerequisites, evaluateDisciplineCompletion, type CompletionBlocker } from '../../../../../shared/discipline-completion';
import type { CaseContext } from '../../../../../srv/src/domain/eightd/types';
import { callAction, callFunction, EIGHTD, errorMessage, http, list } from '@/lib/api';
import { parseJson } from '@/lib/format';
import type { CaseStop, Discipline, Report, TaskEvidence } from '@/lib/types';

export type Data = Record<string, unknown>;

export const dataOf = (d: Discipline | undefined): Data => parseJson<Data>(d?.resultJson, {});
export const contextOf = (r: Report): Partial<CaseContext> => parseJson<Partial<CaseContext>>(r.caseContext, {});

export function getPath(root: unknown, path: string): unknown {
    return path.split('.').reduce<unknown>(
        (node, key) => (node && typeof node === 'object' ? (node as Data)[key] : undefined),
        root,
    );
}

export const asText = (value: unknown): string =>
    typeof value === 'string' ? value : typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
export const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
export const asRows = (value: unknown): Data[] =>
    asList(value).filter((v): v is Data => Boolean(v) && typeof v === 'object' && !Array.isArray(v));
export const asStrings = (value: unknown): string[] => asList(value).map(asText).filter(Boolean);

export const isApproved = (d: Discipline | undefined) => d?.reviewStatus === 'Approved' || d?.workState === 'Completed';
export const isInProgress = (d: Discipline) => !isApproved(d) && d.workState === 'InProgress';

export const lockedBy = (code: string, all: Discipline[]) =>
    blockingPrerequisites(code, (prev) => isApproved(all.find((d) => d.code === prev)));

export interface Effectiveness {
    result: 'effective' | 'not-effective';
    criteria: string;
    note: string;
    verifiedBy: string;
    verifiedAt: string;
}
export const effectivenessOf = (d: Discipline | undefined) =>
    getPath(dataOf(d), 'verification.effectiveness') as Effectiveness | undefined;

// ── Tasks ───────────────────────────────────────────────────────────────────
export type Task = ActionTask & { priority?: string; successCriteria?: string };
export const TASK_PREFIX: Record<string, 'containment' | 'corrective' | 'preventive'> = {
    D3: 'containment', D5: 'corrective', D7: 'preventive',
};

/** `normalizeTasks` knows nothing about priority and effect criterion, so carry them over. */
export function tasksOf(d: Discipline | undefined): Task[] {
    if (!d) return [];
    const data = dataOf(d);
    const raw = getPath(data, `${TASK_PREFIX[d.code]}.assignedActions`) ?? data.assignedActions;
    const rows = asRows(raw);
    return normalizeTasks(raw).map((task) => {
        const original = rows.find((r) => r.id === task.id);
        return { ...task, priority: asText(original?.priority), successCriteria: asText(original?.successCriteria) };
    });
}

export function blockerText(b: CompletionBlocker): string {
    const task = `Công việc “${b.taskName ?? b.taskId ?? ''}”`;
    switch (b.issue) {
        case 'no-assignee': return `${task} chưa có người phụ trách.`;
        case 'not-done': return `${task} chưa hoàn thành.`;
        case 'evidence-missing': return `${task} cần bằng chứng hoàn thành (PDF).`;
        case 'prerequisite-open': return 'D5 chưa giao công việc nào nên chưa có gì để xác minh.';
        default: return b.code === 'D5'
            ? 'Chưa có công việc khắc phục nào được giao người phụ trách.'
            : 'Chưa có hành động phòng ngừa nào.';
    }
}

/** Why a step cannot be approved yet. Display only: the server decides again. */
export function approvalBlockers(d: Discipline, all: Discipline[], stops: CaseStop[], evidence: TaskEvidence[]): string[] {
    const out = stops
        .filter((s) => s.step === d.code && s.blocking && s.status === 'open')
        .map((s) => `Điểm dừng chưa gỡ: ${s.questionForHuman}`);
    const verdict = evaluateDisciplineCompletion({
        code: d.code,
        resultJson: d.resultJson,
        evidenceTaskIds: evidence.filter((e) => e.disciplineCode === (d.code === 'D6' ? 'D5' : d.code)).map((e) => e.taskId),
        siblings: all.map((s) => ({ code: s.code, resultJson: s.resultJson })),
    });
    out.push(...verdict.blockers.map(blockerText));
    const waiting = d.code === 'D8' ? [] : lockedBy(d.code, all);
    if (waiting.length) out.push(`Cần duyệt ${waiting.join(' và ')} trước.`);
    if (d.code === 'D6' && effectivenessOf(d)?.result !== 'effective') {
        out.push('Chưa có kết luận xác minh “Có hiệu quả” cho hành động khắc phục.');
    }
    if (d.code === 'D8') {
        const open = all.filter((s) => s.code !== 'D8' && !isApproved(s)).map((s) => s.code);
        if (open.length) out.push(`Còn bước chưa duyệt: ${open.join(', ')}.`);
    }
    return out;
}

// ── Server state ────────────────────────────────────────────────────────────
export const reportKey = (id: string) => ['report', id] as const;

export const useReport = (id: string) =>
    useQuery({
        queryKey: reportKey(id),
        queryFn: async () =>
            (await http.get<Report>(`${EIGHTD}/Reports(${encodeURIComponent(id)})?$expand=disciplines($orderby=sequence)`)).data,
        refetchInterval: (query) => (query.state.data?.status === 'Analyzing' ? 3000 : false),
    });

export const useStops = (reportID: string, stamp: string) =>
    useQuery({
        queryKey: ['report', reportID, 'stops', stamp],
        queryFn: async () => (await callFunction<{ stops?: CaseStop[] }>('getCaseStops', { reportID })).stops ?? [],
    });

export const useEvidence = (reportID: string) =>
    useQuery({
        queryKey: ['report', reportID, 'evidence'],
        queryFn: async () => {
            const res = await callFunction<TaskEvidence[] | { value: TaskEvidence[] }>('listTaskEvidence', { reportID });
            return Array.isArray(res) ? res : [];
        },
    });

export const useRisks = () =>
    useQuery({
        queryKey: ['risks'],
        queryFn: async () => (await list<{ riskId: string; equipmentClass: string | null; description: string | null }>(
            `${EIGHTD}/RiskRegister`, { orderby: 'riskId', top: 200 },
        )).rows,
    });

/** Every write refreshes the report and whatever derives from it. */
export function useWrite<TInput>(reportID: string, run: (input: TInput) => Promise<unknown>, success?: string) {
    const client = useQueryClient();
    return useMutation({
        mutationFn: run,
        onSuccess: () => {
            if (success) toast.success(success);
            // Pending until the new data is here: a second write from the old screen would undo the first.
            return client.invalidateQueries({ queryKey: reportKey(reportID) });
        },
        onError: (e) => toast.error(errorMessage(e), { duration: 10_000 }),
    });
}

export const useSaveField = (reportID: string, disciplineID: string) =>
    useWrite<[string, unknown]>(
        reportID,
        ([fieldKey, value]) => callAction('saveDisciplineField', { disciplineID, fieldKey, valueJson: JSON.stringify(value ?? null) }),
        'Đã lưu.',
    );

export async function uploadEvidence(reportID: string, disciplineCode: string, taskId: string, file: File) {
    if (!/\.pdf$/i.test(file.name)) throw new Error('Chỉ nhận tệp PDF.');
    if (file.size > 10 * 1024 * 1024) throw new Error('Tệp lớn hơn 10 MB.');
    const created = await http.post<{ ID?: string }>(`${EIGHTD}/TaskEvidences`, {
        reportID, disciplineCode, taskId, fileName: file.name, fileSize: file.size, mediaType: 'application/pdf',
    });
    const id = created.data?.ID;
    if (!id) throw new Error('Máy chủ không tạo được bản ghi bằng chứng.');
    try {
        await http.put(`${EIGHTD}/TaskEvidences(${id})/content`, file, { headers: { 'Content-Type': 'application/pdf' } });
    } catch (error) {
        // A record without its file would count as evidence, so take it back.
        await http.delete(`${EIGHTD}/TaskEvidences(${id})`);
        throw error;
    }
}

/** The download needs the Authorization header, so a plain link cannot be used. */
export async function downloadEvidence(item: TaskEvidence) {
    const res = await http.get<Blob>(`${EIGHTD}/TaskEvidences(${item.ID})/content`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = item.fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
