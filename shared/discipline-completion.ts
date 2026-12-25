/**
 * Một bước D được phép DUYỆT chưa — tính từ chính dữ liệu task, không từ lời
 * khai của người bấm.
 *
 * ── Vì sao có file này ──
 * Trước đây duyệt D3/D5/D7 trên UI đi kèm một vòng `map(status: 'Done')` lên
 * TOÀN BỘ task: bước được duyệt thì mọi việc trong nó "đã xong", dù chưa ai làm
 * việc nào. Đó là máy tự quyết thay người, đúng chỗ mà một bản 8D phải chứng
 * minh ngược lại. Giờ task chỉ thành Done qua thao tác riêng của người phụ trách
 * (upload bằng chứng, hoặc ghi chú thực thi khi bằng chứng không bắt buộc), và
 * bước chỉ duyệt được khi từng task đã như vậy.
 *
 * Đặt ở `shared/` để backend chặn (nguồn quyết định) và UI hiện checklist dùng
 * CÙNG một luật — hai bản luật thì sớm muộn sẽ nói hai điều khác nhau.
 */

import { normalizeActionStatus, normalizeTasks, type ActionTask } from './action-task';

/**
 * Bước nào phải DUYỆT xong thì bước này mới được bắt đầu / duyệt.
 *
 * Gần như nối đuôi D1→D8, trừ cặp D5/D6: D5 giao việc, D6 theo dõi chính những
 * việc đó tới Done — hai bước chạy song song, cùng mở khi D4 xong. D7 là chỗ hai
 * nhánh gặp lại, nên đợi cả hai. Backend (cổng thật) và UI cùng đọc bảng này.
 */
export const STEP_PREREQUISITES: Record<string, readonly string[]> = {
    D1: [],
    D2: ['D1'],
    D3: ['D2'],
    D4: ['D3'],
    D5: ['D4'],
    D6: ['D4'],
    D7: ['D5', 'D6'],
    D8: ['D7'],
};

/** Các bước tiên quyết của `code` chưa duyệt — rỗng nghĩa là đã mở khoá. */
export function blockingPrerequisites(code: string, isApproved: (code: string) => boolean): string[] {
    return (STEP_PREREQUISITES[code] ?? []).filter((prev) => !isApproved(prev));
}

/** Bước có task giao cho người, và nhánh JSON chứa task của từng bước. */
export const ACTION_STEP_PREFIX: Record<string, 'containment' | 'corrective' | 'preventive'> = {
    D3: 'containment',
    D5: 'corrective',
    D7: 'preventive',
};

export type CompletionIssue =
    | 'no-actions'
    | 'not-done'
    | 'no-assignee'
    | 'evidence-missing'
    | 'prerequisite-open'
    | 'not-effective'
    | 'no-root-cause'
    | 'no-team';

export interface CompletionBlocker {
    /** Bước đang bị chặn. */
    code: string;
    issue: CompletionIssue;
    /** Task gây chặn, nếu chặn ở mức task. */
    taskId?: string;
    taskName?: string;
    /** Câu đọc được cho người — nêu đích danh task và việc còn thiếu. */
    message: string;
}

export interface CompletionVerdict {
    canApprove: boolean;
    blockers: CompletionBlocker[];
}

/** Task đã chốt (assignedActions) của một bước, chịu được cả hai kiểu lưu cũ/mới. */
export function assignedTasksOf(code: string, result: Record<string, any> | null | undefined): ActionTask[] {
    const prefix = ACTION_STEP_PREFIX[code];
    if (!prefix || !result) return [];
    return normalizeTasks(result?.[prefix]?.assignedActions ?? result?.assignedActions);
}

/** AI đã đề xuất hành động nào chưa (chưa cần ai nhận). */
function suggestedActionsOf(code: string, result: Record<string, any> | null | undefined): unknown[] {
    const prefix = ACTION_STEP_PREFIX[code];
    const list = prefix ? result?.[prefix]?.actions : null;
    return Array.isArray(list) ? list : [];
}

function parse(value: unknown): Record<string, any> | null {
    if (!value) return null;
    if (typeof value === 'object') return value as Record<string, any>;
    try {
        const parsed = JSON.parse(String(value));
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
}

export interface CompletionInput {
    code: string;
    /** `resultJson` của bước đang duyệt — chuỗi hoặc đã parse. */
    resultJson: unknown;
    /**
     * Task id đã có file bằng chứng (bảng `TaskEvidences`) của bước sở hữu task:
     * chính bước này với D3/D7, và D5 khi đang duyệt D6 (task D5 nộp bằng chứng
     * ở màn hình D6 nhưng vẫn lưu dưới mã D5). Thiếu tham số nghĩa là không biết
     * — coi như chưa có bằng chứng nào, vì "không tra được" không phải là "đã có".
     */
    evidenceTaskIds?: Iterable<string>;
    /** Các bước anh em, cho luật liên bước (D6 đọc task của D5). */
    siblings?: { code: string; resultJson: unknown }[];
}

const label = (task: ActionTask) => `${task.name || task.id}`;

const STATUS_LABEL = { Planned: 'đã lên kế hoạch', Open: 'đang mở', Done: 'đã xong' } as const;

/**
 * Từng task phải có người phụ trách, đã Done, và có bằng chứng NẾU task đó yêu
 * cầu bằng chứng. Task không yêu cầu bằng chứng thì KHÔNG bị đòi thêm — "không
 * yêu cầu" khác "đang thiếu".
 *
 * `code` là bước đang duyệt (bị chặn); `owner` là bước sở hữu task — khác nhau
 * khi D6 duyệt task của D5.
 */
function taskExecutionBlockers(
    code: string,
    owner: string,
    tasks: ActionTask[],
    evidenceTaskIds: Iterable<string> | undefined,
): CompletionBlocker[] {
    const blockers: CompletionBlocker[] = [];
    const evidence = new Set(evidenceTaskIds ?? []);
    for (const task of tasks) {
        const ref = { code, taskId: task.id, taskName: task.name };
        if (!task.assignee) {
            blockers.push({ ...ref, issue: 'no-assignee', message: `Tác vụ ${owner} "${label(task)}" chưa có người phụ trách.` });
        }
        const status = normalizeActionStatus(task.status);
        if (status !== 'Done') {
            blockers.push({ ...ref, issue: 'not-done', message: `Tác vụ ${owner} "${label(task)}" chưa hoàn thành (trạng thái ${STATUS_LABEL[status]}).` });
        }
        // Bằng chứng: file trong TaskEvidences, hoặc file đính kèm lưu sẵn trong
        // task (dữ liệu nạp từ kho/seed mang theo `attachments`).
        const required = task.evidenceRequired ?? true;
        const hasEvidence = evidence.has(task.id) || task.attachments.length > 0;
        if (required && !hasEvidence) {
            blockers.push({
                ...ref,
                issue: 'evidence-missing',
                message: `Tác vụ ${owner} "${label(task)}" yêu cầu bằng chứng hoàn thành nhưng chưa có tệp nào.`,
            });
        }
    }
    return blockers;
}

/**
 * Luật duyệt cho từng bước. Trả danh sách chặn rỗng nghĩa là duyệt được.
 *
 * - D3/D7: luật thực thi đầy đủ cho từng task (xem `taskExecutionBlockers`).
 *   D7 còn cần ít nhất một hành động.
 * - D5: chỉ là GIAO VIỆC — duyệt được ngay khi có ít nhất một task đã có người
 *   nhận. Việc làm xong và nộp bằng chứng thuộc về D6, nên D5 không đòi Done.
 * - D6: quản lý thực thi task của D5 — mọi task D5 phải có người, Done, và có
 *   bằng chứng nếu bắt buộc; D5 chưa giao task nào thì chưa có gì để kiểm. Ngoài
 *   ra phải có kết quả xác minh "effective" do người ghi.
 * - Bước khác: không có luật task — cổng D8 nằm ở `evaluateClosureGate`.
 */
export function evaluateDisciplineCompletion(input: CompletionInput): CompletionVerdict {
    const { code } = input;
    const blockers: CompletionBlocker[] = [];
    const result = parse(input.resultJson);

    if (code === 'D5') {
        if (!assignedTasksOf('D5', result).some((t) => t.assignee)) {
            blockers.push({
                code,
                issue: 'no-actions',
                message: 'D5 chưa giao hành động khắc phục nào - hãy giao ít nhất một việc cho một người.',
            });
        }
    } else if (ACTION_STEP_PREFIX[code]) {
        const tasks = assignedTasksOf(code, result);
        if (code === 'D7' && tasks.length === 0 && suggestedActionsOf(code, result).length === 0) {
            blockers.push({
                code,
                issue: 'no-actions',
                message: 'D7 chưa có hành động phòng ngừa - hãy thêm hoặc nhận ít nhất một hành động.',
            });
        }
        blockers.push(...taskExecutionBlockers(code, code, tasks, input.evidenceTaskIds));
    }

    // An approved D1 names who answers for the investigation; placeholders do not count.
    if (code === 'D1') {
        const named = (result?.team?.assignedRoster ?? []).some((r: any) => r?.partnerRole === '8D Team Leader'
            && !['', 'Chưa phân công', 'Unassigned'].includes(String(r?.partnerName ?? '').trim()));
        if (!named) {
            blockers.push({
                code,
                issue: 'no-team',
                message: 'D1 chưa chốt nhóm: cần một trưởng nhóm có tên trong “Nhóm điều tra đã chốt”.',
            });
        }
    }

    // The same rule as `personRootCause`: a chosen category, or exactly one row a person marked.
    if (code === 'D4') {
        const marked = (result?.rootCause?.ishikawa ?? []).filter((r: any) => r?.isRootCause === true);
        if (!String(result?.confirmedRootCategory ?? '').trim() && marked.length !== 1) {
            blockers.push({
                code,
                issue: 'no-root-cause',
                message: 'D4 chưa có nguyên nhân gốc do người điều tra đánh dấu. Bản nháp AI không được tính; nếu chưa đủ bằng chứng thì chưa duyệt D4.',
            });
        }
    }

    if (code === 'D6') {
        const d5 = (input.siblings ?? []).find((s) => s.code === 'D5');
        const d5Tasks = assignedTasksOf('D5', parse(d5?.resultJson));
        if (d5Tasks.length === 0) {
            blockers.push({
                code,
                issue: 'prerequisite-open',
                message: 'D5 chưa giao hành động khắc phục nào nên chưa có gì để xác minh.',
            });
        }
        blockers.push(...taskExecutionBlockers(code, 'D5', d5Tasks, input.evidenceTaskIds));
        // Recorded by a person through `recordEffectiveness`; nothing else writes it.
        if (result?.verification?.effectiveness?.result !== 'effective') {
            blockers.push({
                code,
                issue: 'not-effective',
                message: result?.verification?.effectiveness
                    ? 'Kết quả xác minh là KHÔNG hiệu quả: cần quay lại phân tích hoặc khắc phục trước khi duyệt D6.'
                    : 'Chưa ghi kết quả xác minh hiệu quả: D6 chỉ duyệt được khi kết quả là "Hiệu quả".',
            });
        }
    }

    return { canApprove: blockers.length === 0, blockers };
}

/** Một câu gộp cho thông báo lỗi 400. */
export function describeBlockers(blockers: CompletionBlocker[]): string {
    if (blockers.length === 0) return '';
    const head = `Chưa duyệt được ${blockers[0].code}: còn ${blockers.length} việc.`;
    return [head, ...blockers.map((b) => `• ${b.message}`)].join('\n');
}
