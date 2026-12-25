/**
 * Reading and settling the evidence timeline of one investigation. The rules
 * live in `shared/incident-timeline.ts`; this file only stores their outcome.
 */

import {
    applyResolution,
    computeTimeline,
    OBSERVED_FIELDS,
    type Observation,
    type ObservedField,
    type Resolution,
} from '../../../../shared/incident-timeline';
import { mapCase } from '../eightd/caseMapper';
import { assertReportOpen, recordReviewEvent, timeColumns } from '../eightd/eightDRepository';
import type { CaseContext } from '../eightd/types';
import { derivedTimes, INCIDENTS } from './incidents';

const REPORTS = 'cnma.proresolve.Reports';
const DISCIPLINES = 'cnma.proresolve.Disciplines';
const EVENTS = 'cnma.proresolve.ReviewEvents';
const OBSERVATIONS = 'cnma.proresolve.IncidentObservations';
const EQUIPMENT = 'cnma.proresolve.MedicalEquipment';
/** D1 is the team; every later step rests on what happened when. */
const DEPENDENT_STEPS = ['D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8'];

const fail = (code: number, message: string) => Object.assign(new Error(message), { code });

async function loadReport(reportID: string) {
    const report = await SELECT.one.from(REPORTS)
        .columns('ID', 'incidentId', 'sourceIncidentId', 'status', 'caseContext', 'sourcePayload')
        .where({ ID: reportID }) as any;
    if (!report) throw fail(404, `Không tìm thấy báo cáo ${reportID}.`);
    let context: CaseContext;
    try {
        context = JSON.parse(report.caseContext);
    } catch {
        throw fail(422, 'Báo cáo chưa có dữ liệu hồ sơ để dựng trục thời gian.');
    }
    return { report, context };
}

export async function getCaseTimeline(reportID: string) {
    const { report, context } = await loadReport(reportID);
    const events = await SELECT.from(EVENTS)
        .where({ reportID, eventType: 'timeline-resolved' }).orderBy('at') as any[];
    return {
        reportID,
        incidentId: report.incidentId,
        timeline: computeTimeline(context.observations),
        sources: context.sources ?? [],
        observations: context.observations ?? [],
        history: events.map((e) => {
            let facts: any = {};
            try { facts = JSON.parse(e.inputSnapshotJson) ?? {}; } catch { /* old row */ }
            return {
                at: e.at, actor: e.actor, note: e.reason,
                field: facts.field ?? null, observationId: e.subjectId,
                before: facts.before ?? null, after: facts.after ?? null,
            };
        }),
    };
}

export function parseRelabel(relabelJson: unknown): NonNullable<Resolution['relabel']> {
    const text = String(relabelJson ?? '').trim();
    if (!text) return [];
    let list: unknown;
    try {
        list = JSON.parse(text);
    } catch {
        throw fail(400, 'relabelJson không phải JSON hợp lệ.');
    }
    if (!Array.isArray(list)) throw fail(400, 'relabelJson phải là một mảng.');
    return list.map((x: any) => ({ observationId: String(x?.observationId ?? ''), field: x?.field as ObservedField }));
}

export async function resolveTimelineConflict(
    reportID: string,
    input: { field: string; observationId: string; relabelJson?: string | null; note: string },
    actor: string,
) {
    const { report, context } = await loadReport(reportID);
    await assertReportOpen(reportID);
    if (report.status === 'Analyzing') throw fail(409, 'Báo cáo đang được phân tích. Thử lại sau.');

    const field = input.field as ObservedField;
    if (!(OBSERVED_FIELDS as readonly string[]).includes(field)) throw fail(400, `Trường ${input.field} không hợp lệ.`);
    const note = String(input.note ?? '').trim();
    if (note.length > 500) throw fail(400, `Căn cứ dài ${note.length} ký tự; tối đa 500.`);
    const relabel = parseRelabel(input.relabelJson);
    const before = computeTimeline(context.observations);

    let observations: Observation[];
    try {
        observations = applyResolution(context.observations ?? [], {
            field, observationId: input.observationId, relabel, note, actor, at: new Date().toISOString(),
        });
    } catch (e: any) {
        throw fail(400, e.message);
    }

    let payload: any;
    try {
        payload = JSON.parse(report.sourcePayload);
    } catch {
        throw fail(422, 'Báo cáo không còn dữ liệu gốc để cập nhật.');
    }
    const oldGaps = new Set(mapCase(payload).gaps);
    payload.observations = observations;

    // A settled equipment code also settles whose name, class and model this is.
    const equipmentTouched = field === 'equipmentId' || relabel.some((r) => r.field === 'equipmentId');
    const code = equipmentTouched ? computeTimeline(observations).fields.equipmentId.value : null;
    if (code && code.toUpperCase() !== String(payload.equipment?.equipmentId ?? '').toUpperCase()) {
        const known = await SELECT.one.from(EQUIPMENT).where({ equipmentId: code.toUpperCase() }) as any;
        payload.equipment = {
            equipmentId: known?.equipmentId ?? code,
            name: known?.name ?? null,
            equipmentClass: known?.equipmentClass ?? null,
            model: known?.model ?? null,
            location: known?.location ?? null,
        };
    }

    const fresh = mapCase(payload);
    const next: CaseContext = {
        ...context,
        asset: fresh.asset,
        observations: fresh.observations,
        timeline: fresh.timeline,
        checks: fresh.checks,
        // Keep what database enrichment added on top of the mapper's own gaps.
        gaps: [...fresh.gaps, ...(context.gaps ?? []).filter((g) => !oldGaps.has(g) && !fresh.gaps.includes(g))],
    };

    await UPDATE(REPORTS).set({
        sourcePayload: JSON.stringify(payload),
        caseContext: JSON.stringify(next),
        equipmentId: next.asset.equipmentId || null,
        equipmentName: next.asset.equipmentName || null,
        equipmentClass: next.asset.equipmentClass || null,
        equipmentModel: next.asset.equipmentModel || null,
        ...timeColumns(next),
    }).where({ ID: reportID });

    await syncIncident(report.sourceIncidentId, observations);

    const steps = await SELECT.from(DISCIPLINES).columns('ID', 'code', 'reviewStatus')
        .where({ report_ID: reportID, code: { in: DEPENDENT_STEPS } }) as any[];
    const after = computeTimeline(observations);
    const facts = (t: typeof after) => JSON.stringify([OBSERVED_FIELDS.map((f) => t.fields[f].value), t.conflicts, t.downtimeMinutes]);
    const approved = facts(before) === facts(after) ? [] : steps.filter((s) => s.reviewStatus === 'Approved');
    for (const step of approved) {
        await UPDATE(DISCIPLINES).set({
            reviewStatus: 'Draft', workState: 'InProgress', reviewedBy: null, reviewedAt: null,
            reviewNote: 'Trục thời gian đã thay đổi; cần xem lại và duyệt lại.',
        }).where({ ID: step.ID });
    }

    await recordReviewEvent({
        reportID,
        disciplineCode: 'D2',
        eventType: 'timeline-resolved',
        subjectId: input.observationId,
        reason: note,
        snapshot: {
            field,
            before: before.fields[field].value,
            after: after.fields[field].value,
            relabel,
            downtimeMinutes: [before.downtimeMinutes, after.downtimeMinutes],
            revertedSteps: approved.map((s) => s.code).sort(),
        },
        actor,
    });

    return getCaseTimeline(reportID);
}

/** The incident the report came from shows the same settled readings. */
async function syncIncident(incidentId: string | null, observations: readonly Observation[]): Promise<void> {
    if (!incidentId) return;
    const incident = await SELECT.one.from(INCIDENTS).columns('ID').where({ incidentId }) as any;
    if (!incident) return;
    const rows = await SELECT.from(OBSERVATIONS).where({ incident_ID: incident.ID }) as any[];
    for (const row of rows) {
        const settled = observations.find((o) => o.observationId === row.observationId && o.value === row.value);
        if (!settled) continue;
        const patch = {
            field: settled.field,
            originalField: settled.originalField ?? null,
            status: settled.status ?? 'recorded',
            note: settled.note ?? null,
            confirmedBy: settled.confirmedBy ?? null,
            confirmedAt: settled.confirmedAt ?? null,
        };
        await UPDATE(OBSERVATIONS).set(patch).where({ ID: row.ID });
        Object.assign(row, patch);
    }
    await UPDATE(INCIDENTS).set(derivedTimes(rows)).where({ ID: incident.ID });
}
