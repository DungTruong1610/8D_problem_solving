/**
 * The dashboard numbers. Each one is a count or a sum over stored rows, and its
 * formula is returned with it so a reader can check it. Unknown downtime is
 * reported as unknown, never added as zero.
 */

import { assignedFieldFor, normalizeActionStatus, normalizeTasks } from '../../../../shared/action-task';

export interface DashboardIncident {
    incidentId: string;
    status?: string | null;
    foundDate?: string | null;
    departmentId?: string | null;
    departmentName?: string | null;
    equipmentClass?: string | null;
    downtimeMinutes?: number | null;
}

export interface DashboardReport {
    ID: string;
    incidentId?: string | null;
    sourceIncidentId?: string | null;
    status?: string | null;
    dueDate?: string | null;
}

export interface DashboardDiscipline {
    report_ID: string;
    code: string;
    reviewStatus?: string | null;
    resultJson?: string | null;
}

export const DEFINITIONS = {
    total: 'Số sự cố có ngày phát hiện trong khoảng đã chọn.',
    open: 'Sự cố chưa ở trạng thái Hoàn tất và hồ sơ 8D (nếu có) chưa đóng.',
    awaitingVerification: 'Hồ sơ chưa đóng có D5 đã duyệt nhưng D6 chưa duyệt.',
    overdue: 'Hồ sơ 8D chưa đóng có hạn hoàn tất trước ngày hôm nay.',
    closed: 'Hồ sơ 8D đã được lãnh đạo duyệt đóng ở D8.',
    totalDowntimeMinutes: 'Tổng số phút ngừng của các sự cố đã xác định được thời gian ngừng.',
    downtimeKnownCount: 'Số sự cố xác định được thời gian ngừng.',
    downtimeUnknownCount: 'Số sự cố chưa xác định được thời gian ngừng (thiếu mốc hoặc mốc mâu thuẫn); không cộng vào tổng.',
};

/** Where accepted tasks of an action step live in `resultJson`. */
const TASK_FIELDS = { D3: 'containment.actions', D5: 'corrective.actions', D7: 'preventive.actions' } as const;

function sumKnown(rows: readonly DashboardIncident[]): number | null {
    const known = rows.filter((r) => r.downtimeMinutes != null);
    return known.length ? known.reduce((sum, r) => sum + Number(r.downtimeMinutes), 0) : null;
}

function group<T>(rows: readonly DashboardIncident[], key: (r: DashboardIncident) => string, head: (r: DashboardIncident) => T) {
    const buckets = new Map<string, DashboardIncident[]>();
    for (const row of rows) buckets.set(key(row), [...(buckets.get(key(row)) ?? []), row]);
    return [...buckets.values()].map((list) => ({ ...head(list[0]), count: list.length, downtimeMinutes: sumKnown(list) }));
}

function pendingTasks(report: DashboardReport, discipline: DashboardDiscipline) {
    const field = TASK_FIELDS[discipline.code as keyof typeof TASK_FIELDS];
    if (!field) return [];
    const [node, key] = assignedFieldFor(field).split('.');
    let tasks: unknown;
    try {
        tasks = JSON.parse(String(discipline.resultJson ?? '{}'))?.[node]?.[key];
    } catch {
        return [];
    }
    return normalizeTasks(tasks)
        .filter((t) => normalizeActionStatus(t.status) !== 'Done')
        .map((t) => ({
            reportID: report.ID,
            incidentId: report.incidentId ?? '',
            step: discipline.code,
            taskName: t.name,
            assignee: t.assignee || null,
            dueDate: t.plannedEndDate || null,
            status: t.status,
        }));
}

export function computeDashboard(
    input: {
        incidents: readonly DashboardIncident[];
        reports: readonly DashboardReport[];
        disciplines: readonly DashboardDiscipline[];
    },
    range: { from?: string | null; to?: string | null },
    today: string,
) {
    const from = range.from || null;
    const to = range.to || null;
    const incidents = input.incidents.filter((i) => {
        if (!from && !to) return true;
        const day = String(i.foundDate ?? '').slice(0, 10);
        return !!day && (!from || day >= from) && (!to || day <= to);
    });
    const reportOf = new Map(input.reports.map((r) => [r.sourceIncidentId || r.incidentId || r.ID, r]));
    const reports = incidents.flatMap((i) => reportOf.get(i.incidentId) ?? []);
    const openReports = reports.filter((r) => r.status !== 'Closed');
    const approved = (reportID: string, code: string) => input.disciplines
        .some((d) => d.report_ID === reportID && d.code === code && d.reviewStatus === 'Approved');
    const known = incidents.filter((i) => i.downtimeMinutes != null).length;

    return {
        range: { from, to },
        totals: {
            total: incidents.length,
            open: incidents.filter((i) => i.status !== 'Completed' && reportOf.get(i.incidentId)?.status !== 'Closed').length,
            awaitingVerification: openReports.filter((r) => approved(r.ID, 'D5') && !approved(r.ID, 'D6')).length,
            overdue: openReports.filter((r) => r.dueDate && r.dueDate < today).length,
            closed: reports.length - openReports.length,
            totalDowntimeMinutes: sumKnown(incidents) ?? 0,
            downtimeKnownCount: known,
            downtimeUnknownCount: incidents.length - known,
        },
        byDepartment: group(incidents, (i) => i.departmentId || '', (i) =>
            ({ departmentId: i.departmentId || '', departmentName: i.departmentName || '' })),
        byEquipmentClass: group(incidents, (i) => i.equipmentClass || '', (i) => ({ equipmentClass: i.equipmentClass || '' })),
        trend: group(incidents.filter((i) => i.foundDate), (i) => String(i.foundDate).slice(0, 7), (i) =>
            ({ month: String(i.foundDate).slice(0, 7) })).sort((a, b) => a.month.localeCompare(b.month)),
        pendingActions: openReports.flatMap((r) =>
            input.disciplines.filter((d) => d.report_ID === r.ID).flatMap((d) => pendingTasks(r, d)))
            .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')),
        definitions: DEFINITIONS,
    };
}

export async function loadDashboard(fromDate: string | null, toDate: string | null) {
    for (const [name, value] of [['fromDate', fromDate], ['toDate', toDate]]) {
        if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            throw Object.assign(new Error(`${name} phải có dạng YYYY-MM-DD.`), { code: 400 });
        }
    }
    const incidents = await SELECT.from('cnma.proresolve.Incidents').columns(
        'incidentId', 'status', 'foundDate', 'departmentId', 'departmentName', 'equipmentClass', 'downtimeMinutes');
    const reports = await SELECT.from('cnma.proresolve.Reports').columns(
        'ID', 'incidentId', 'sourceIncidentId', 'status', 'dueDate');
    const disciplines = await SELECT.from('cnma.proresolve.Disciplines')
        .columns('report_ID', 'code', 'reviewStatus', 'resultJson')
        .where({ code: { in: ['D3', 'D5', 'D6', 'D7'] } });
    // Hospital time: the server may run in UTC.
    const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
    return computeDashboard(
        { incidents: incidents as any[], reports: reports as any[], disciplines: disciplines as any[] },
        { from: fromDate, to: toDate },
        today,
    );
}
