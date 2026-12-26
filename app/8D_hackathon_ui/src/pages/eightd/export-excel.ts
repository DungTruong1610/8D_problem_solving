import { computeTimeline, FIELD_LABEL } from '../../../../../shared/incident-timeline';
import { callFunction } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtMinutes, parseJson } from '@/lib/format';
import {
    AUDIT_EVENT, CLOSURE_NOTICE, EQUIPMENT_CLASS, INCIDENT_TYPE, ISHIKAWA, label, ORIGIN, PRIORITY, REPORT_STATUS, SEVERITY, SOURCE_KIND, STEP_TITLE, TASK_STATUS,
} from '@/lib/labels';
import type { Report } from '@/lib/types';
import { asRows, asText, contextOf, dataOf, effectivenessOf, getPath, isApproved, tasksOf } from './model';
import { normalizeActionStatus } from '../../../../../shared/action-task';

type Cell = string | number;

export async function exportReport(report: Report) {
    const XLSX = await import('xlsx');
    const context = contextOf(report);
    const disciplines = report.disciplines ?? [];
    const observations = context.observations ?? [];
    const timeline = computeTimeline(observations);
    const book = XLSX.utils.book_new();
    const sheet = (name: string, rows: Cell[][], widths: number[]) => {
        // Strings become string cells, so user text is never evaluated as a formula.
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = widths.map((wch) => ({ wch }));
        XLSX.utils.book_append_sheet(book, ws, name);
    };

    const asset = context.asset;
    const effect = effectivenessOf(disciplines.find((d) => d.code === 'D6'));
    sheet('Tổng quan', [
        ['Hồ sơ 8D', report.incidentId],
        ['Mô tả', report.symptomShortText ?? ''],
        ['Trạng thái', label(REPORT_STATUS, report.status)],
        ['Mức độ', label(SEVERITY, report.severity)],
        ['Khoa/phòng', report.departmentName ?? ''],
        ['Thiết bị', [report.equipmentId, report.equipmentName].filter(Boolean).join(' · ')],
        ['Loại thiết bị', label(EQUIPMENT_CLASS, report.equipmentClass)],
        ['Loại sự cố', label(INCIDENT_TYPE, asset?.incidentTypeCode)],
        ['Mã lỗi', report.errorCode ?? ''],
        ['Ngày phát hiện', fmtDate(report.foundDate)],
        ['Hạn hoàn tất', fmtDate(report.dueDate)],
        ['Trưởng nhóm / điều phối', report.teamLeader || report.coordinator || ''],
        ['Thời gian ngừng', fmtMinutes(timeline.downtimeMinutes)],
        ['Mốc còn mâu thuẫn', timeline.conflicts.map((f) => FIELD_LABEL[f]).join(', ') || 'Không'],
        ['Nguồn AI', report.aiProvider === 'mock' ? 'MOCK (dữ liệu giả lập)' : report.aiProvider ?? ''],
        ['Lưu ý', CLOSURE_NOTICE],
    ], [28, 90]);

    sheet('Dòng thời gian', [
        ['Nguồn', 'Loại nguồn', 'Xuất xứ', 'Mốc', 'Giá trị', 'Vị trí', 'Trạng thái', 'Căn cứ'],
        ...observations.map((o) => {
            const source = context.sources?.find((s) => s.sourceId === o.sourceId);
            return [
                source?.title ?? o.sourceId, label(SOURCE_KIND, source?.kind), label(ORIGIN, source?.origin), FIELD_LABEL[o.field] ?? o.field,
                o.field === 'equipmentId' ? o.value : fmtDateTime(o.value), o.locator ?? '',
                o.status === 'confirmed' ? 'Đã xác nhận' : o.status === 'rejected' ? 'Đã loại' : 'Đã ghi nhận', o.note ?? '',
            ];
        }),
    ], [30, 22, 20, 26, 20, 18, 14, 50]);

    sheet('D1-D8', [
        ['Bước', 'Tên bước', 'Trạng thái duyệt', 'Người duyệt', 'Thời điểm duyệt', 'Tóm tắt', 'Nội dung'],
        ...disciplines.map((d) => {
            const data = dataOf(d);
            const override = asText(getPath(data, 'problem.statementOverride')) || asText(getPath(data, 'rootCause.statementOverride'));
            return [
                d.code, STEP_TITLE[d.code] ?? '', isApproved(d) ? 'Đã duyệt' : 'Chưa duyệt', d.reviewedBy ?? '',
                d.reviewedAt ? fmtDateTime(d.reviewedAt) : '', override || d.summary || '', (d.content ?? '').slice(0, 32_000),
            ];
        }),
    ], [8, 30, 18, 16, 20, 60, 100]);

    const d4 = dataOf(disciplines.find((d) => d.code === 'D4'));
    sheet('Nguyên nhân', [
        ['Nhóm Ishikawa / Câu hỏi', 'Phát hiện / Trả lời', 'Bằng chứng / Nguồn'],
        ...asRows(getPath(d4, 'rootCause.ishikawaBoard')).map((r) => [
            label(ISHIKAWA, asText(r.category)) + (asText(d4.confirmedRootCategory) === asText(r.category) ? ' (nguyên nhân gốc, người xác nhận)' : ''), asText(r.finding), r.source === 'recorded' ? 'Ghi trong hồ sơ' : 'AI đề xuất',
        ]),
        ...asRows(getPath(d4, 'rootCause.fiveWhy')).map((w) => [asText(w.why), asText(w.answer), asText(w.evidence)]),
    ], [50, 80, 40]);

    sheet('Hành động', [
        ['Bước', 'Công việc', 'Phụ trách', 'Hạn', 'Ưu tiên', 'Tiêu chí hiệu quả', 'Trạng thái', 'Ghi chú'],
        ...['D3', 'D5', 'D7'].flatMap((code) => tasksOf(disciplines.find((d) => d.code === code)).map((t) => [
            code, t.name, t.assignee, fmtDate(t.plannedEndDate), label(PRIORITY, t.priority), t.successCriteria ?? '',
            label(TASK_STATUS, normalizeActionStatus(t.status)), t.note ?? '',
        ])),
        [],
        ['Xác minh hiệu quả', effect ? (effect.result === 'effective' ? 'Có hiệu quả' : 'Chưa hiệu quả') : 'Chưa kết luận'],
        ['Tiêu chí', effect?.criteria ?? ''],
        ['Người xác minh', effect ? `${effect.verifiedBy} · ${fmtDateTime(effect.verifiedAt)}` : ''],
    ], [20, 60, 24, 14, 12, 40, 18, 40]);

    const { trail = [] } = await callFunction<{ trail?: { at: string; actor: string; disciplineCode: string; eventType?: string; reason?: string; note?: string; inputSnapshotJson?: string }[] }>('getReviewTrail', { reportID: report.ID });
    sheet('Nhật ký', [
        ['Thời điểm', 'Người thực hiện', 'Bước', 'Sự kiện', 'Lý do'],
        ...trail.map((e) => [fmtDateTime(e.at), e.actor, e.disciplineCode, AUDIT_EVENT[e.eventType ?? ''] ?? e.eventType ?? '', e.reason || e.note || parseJson<{ note?: string }>(e.inputSnapshotJson, {}).note || '']),
    ], [20, 18, 8, 24, 70]);

    XLSX.writeFile(book, `8D-${report.incidentId}.xlsx`);
}

/** The worklist as it is filtered on screen. */
export async function exportWorklist(reports: Report[]) {
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.aoa_to_sheet([
        ['Mã sự cố', 'Mô tả', 'Mức độ', 'Trạng thái', 'Bước đã duyệt', 'Khoa/phòng', 'Mã thiết bị', 'Thiết bị', 'Phụ trách', 'Hạn hoàn tất', 'Ngày phát hiện', 'Mở hồ sơ', 'Nguyên nhân gốc', 'Nguồn AI'],
        ...reports.map((r) => [
            r.incidentId, r.symptomShortText ?? '', label(SEVERITY, r.severity), label(REPORT_STATUS, r.status),
            `${(r.disciplines ?? []).filter(isApproved).length}/8`, r.departmentName ?? '', r.equipmentId ?? '', r.equipmentName ?? '',
            r.teamLeader || r.coordinator || '', fmtDate(r.dueDate), fmtDate(r.foundDate), fmtDateTime(r.createdAt), label(ISHIKAWA, r.rootCauseCategory),
            r.aiProvider === 'mock' ? 'MOCK (dữ liệu giả lập)' : r.aiProvider ?? '',
        ]),
    ]);
    ws['!cols'] = [16, 60, 14, 18, 14, 24, 16, 30, 24, 14, 14, 18, 26, 22].map((wch) => ({ wch }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, ws, 'Báo cáo 8D');
    XLSX.writeFile(book, 'Danh-sach-8D.xlsx');
}
