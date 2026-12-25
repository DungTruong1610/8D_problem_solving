/**
 * What a browser is allowed to change inside a step's stored JSON. The field
 * whitelist says which keys; these rules say what a write to a key may carry,
 * so a typed payload cannot grant itself a decision or a piece of evidence.
 */

import { normalizeTasks } from '../../../../shared/action-task';

const PLAN_KEY = 'preventive.maintenancePlan';
/** The only things that may move on a task once its step is approved: progress and its note. */
const PROGRESS_KEYS = new Set(['status', 'note', 'published', 'attachments']);

type Data = Record<string, any>;

const fail = (message: string, code = 409) => Object.assign(new Error(message), { code });

const read = (source: unknown, path: string): unknown =>
    path.split('.').reduce<unknown>((node, key) => (node && typeof node === 'object' ? (node as Data)[key] : undefined), source);

const parse = (json: unknown): Data => {
    try {
        const value = JSON.parse(String(json ?? '{}'));
        return value && typeof value === 'object' ? value : {};
    } catch {
        return {};
    }
};

const plan = (list: unknown) => normalizeTasks(list).map((task) =>
    JSON.stringify(Object.entries(task).filter(([key]) => !PROGRESS_KEYS.has(key))));

/** Attachments count as evidence, so a client can only keep the ones already stored. */
function assignedActions(value: unknown, stored: unknown, approved: boolean): unknown {
    if (!Array.isArray(value) || value.some((task) => !task || typeof task !== 'object' || Array.isArray(task))) {
        throw fail('Danh sách việc phải là một mảng các việc.', 400);
    }
    // Evidence is matched by task id, so one file would satisfy every task sharing it.
    // Compared as they will be read back: trimmed, and with the ids filled in for tasks without one.
    const ids = normalizeTasks(value).map((task) => String(task.id).trim());
    if (new Set(ids).size !== ids.length) throw fail('Mỗi việc phải có mã riêng.', 400);
    const before = Array.isArray(stored) ? stored as Data[] : [];
    if (approved && JSON.stringify(plan(value)) !== JSON.stringify(plan(before))) {
        throw fail('Bước đã duyệt: chỉ đổi được trạng thái và ghi chú thực hiện. Mở lại bước để sửa kế hoạch.');
    }
    const kept = new Map(before.map((task) => [String(task?.id), task?.attachments]));
    return value.map((task: Data) => {
        const { attachments: _claimed, ...rest } = task;
        const own = kept.get(String(rest.id));
        return own ? { ...rest, attachments: own } : rest;
    });
}

/** A proposal is decided only through `decideMaintenanceProposal`; a saved preview cannot decide it. */
function maintenancePlan(value: unknown, stored: unknown): unknown {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw fail('Kế hoạch bảo trì không hợp lệ.', 400);
    const next = value as Data;
    const decided = new Map<string, Data>(
        ((stored as Data)?.proposals ?? [])
            .filter((p: Data) => p?.status && p.status !== 'Proposed')
            .map((p: Data) => [String(p.id), p]),
    );
    const proposals = (Array.isArray(next.proposals) ? next.proposals as Data[] : []).map((p) => {
        const old = decided.get(String(p?.id));
        decided.delete(String(p?.id));
        return old ?? { ...p, status: 'Proposed', decidedBy: null, decidedAt: null, note: null };
    });
    return { ...next, proposals: [...proposals, ...decided.values()] };
}

export function guardClientValue(fieldKey: string, value: unknown, storedJson: unknown, approved: boolean): unknown {
    const stored = read(parse(storedJson), fieldKey);
    if (fieldKey === PLAN_KEY) return maintenancePlan(value, stored);
    if (fieldKey === 'assignedActions' || fieldKey.endsWith('.assignedActions')) {
        return assignedActions(value, stored, approved);
    }
    return value;
}
