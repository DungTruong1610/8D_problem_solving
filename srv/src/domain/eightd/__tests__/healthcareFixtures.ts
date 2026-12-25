/**
 * Synthetic hospital equipment incidents used by the tests. No real person,
 * patient, hospital or device; people are named by role.
 */

import type { IncidentPayload } from '../types';

export const AT = (hhmm: string) => `2026-03-10T${hhmm}:00+07:00`;

/** An open incident with a device log: stop 08:05, restore 08:47, one failing check. */
export function openIncident(): IncidentPayload {
    return {
        schemaVersion: 'hc-1',
        incidentId: 'SC-2026-0001',
        symptomShortText: 'Máy phân tích sinh hóa dừng giữa mẻ, báo lỗi áp suất kim hút',
        description: 'Máy dừng khi đang chạy mẻ buổi sáng.',
        recordStatus: 'In Process',
        severity: 'High',
        foundDate: '2026-03-10',
        hospital: { hospitalId: 'BV-01', name: 'Bệnh viện Mẫu' },
        department: { departmentId: 'KHOA-XN', name: 'Khoa Xét nghiệm' },
        equipment: {
            equipmentId: 'XN-SH-01', name: 'Máy phân tích sinh hóa', equipmentClass: 'CHEMISTRY',
            model: 'Mẫu A', location: 'Phòng Hóa sinh',
        },
        incidentType: { code: 'STOP', text: 'Thiết bị dừng hoạt động' },
        errorCode: 'E-204',
        operationalImpact: { description: 'Mẫu sinh hóa buổi sáng trả chậm', affectedCount: 37, affectedUnit: 'mẫu' },
        sources: [
            { sourceId: 'S1', kind: 'incident-slip', title: 'Phiếu báo sự cố', text: 'KTV Hóa sinh 1 ghi: máy dừng rồi chạy lại trong buổi sáng.', origin: 'manual' },
            { sourceId: 'S2', kind: 'device-log', title: 'Nhật ký máy', text: '08:05 E-204 SAMPLE PROBE PRESSURE\n08:47 READY', origin: 'import' },
        ],
        observations: [
            { observationId: 'O1', sourceId: 'S2', field: 'stoppedAt', value: AT('08:05') },
            { observationId: 'O2', sourceId: 'S2', field: 'restoredAt', value: AT('08:47') },
            { observationId: 'O3', sourceId: 'S1', field: 'equipmentId', value: 'XN-SH-01' },
        ],
        checks: [{ checkItem: 'Áp suất kim hút', reading: '0.8', lowerLimit: 1.2, upperLimit: 1.6, uom: 'bar', result: 'Fail' }],
        responsibility: { reportedBy: 'KTV Hóa sinh 1', departmentRep: 'Trưởng khoa Xét nghiệm' },
    };
}

/** Same incident, but the slip and the device log disagree on when it stopped. */
export function conflictIncident(): IncidentPayload {
    const incident = openIncident();
    incident.incidentId = 'SC-2026-0002';
    incident.sources![0].text = 'KTV Hóa sinh 1 ghi: máy dừng khoảng 08:15.';
    incident.observations!.push({ observationId: 'O4', sourceId: 'S1', field: 'stoppedAt', value: AT('08:15') });
    return incident;
}

/** New equipment: no reading, no device log, no times, nothing to conclude from. */
export function sparseIncident(): IncidentPayload {
    return {
        incidentId: 'SC-2026-0003',
        symptomShortText: 'Thiết bị mới đưa vào dùng tự khởi động lại',
        department: { departmentId: 'KHOA-HSCC', name: 'Khoa Hồi sức cấp cứu' },
        equipment: { equipmentId: 'HS-NEW-07', name: 'Thiết bị theo dõi', equipmentClass: 'MONITOR' },
        sources: [{ sourceId: 'S1', kind: 'handover-note', title: 'Sổ bàn giao', text: 'Máy tự khởi động lại trong ca đêm.', origin: 'manual' }],
    };
}

/** A closed case whose conclusion people recorded. */
export function investigatedIncident(): IncidentPayload {
    return {
        ...openIncident(),
        incidentId: 'SC-2025-0042',
        recordStatus: 'Completed',
        completionDate: '2026-03-20',
        causesIshikawa: [
            { category: 'Machine', description: 'Màng lọc kim hút bị tắc làm sụt áp khi hút mẫu', metricValue: '0.8 bar', isRootCause: true },
            { category: 'Method', description: 'Lịch vệ sinh kim hút không có bước xem màng lọc' },
        ],
        fiveWhyChain: [
            { stepNo: 1, question: 'Vì sao máy dừng giữa mẻ?', answer: 'Áp suất kim hút xuống dưới giới hạn', evidenceCitation: 'sources.S2' },
            { stepNo: 2, question: 'Vì sao áp suất kim hút giảm? (nguyên nhân gốc)', answer: 'Màng lọc bị tắc do chưa được thay định kỳ', evidenceCitation: 'checks#1' },
        ],
        actions: [
            { actionType: 'Containment', actionText: 'Chuyển mẫu sang máy dự phòng trong thời gian chờ', status: 'Completed', taskProcessor: 'KTV Hóa sinh 1' },
            { actionType: 'Corrective', actionText: 'Thay màng lọc kim hút và hiệu chuẩn lại đường hút', status: 'Completed', taskProcessor: 'Kỹ sư TBYT 1' },
            { actionType: 'Preventive', actionText: 'Bổ sung bước xem màng lọc vào phiếu bảo dưỡng tuần', status: 'In Process' },
        ],
        teamAssignments: [
            { partnerId: 'P1', partnerName: 'Kỹ sư TBYT 1', functionTitle: 'Kỹ sư thiết bị y tế', partnerRole: '8D Team Leader' },
            { partnerId: 'P2', partnerName: 'KTV Hóa sinh 1', functionTitle: 'Kỹ thuật viên xét nghiệm', partnerRole: '8D Team Member' },
        ],
        riskLink: { riskId: 'RR-XN-007', description: 'Tắc đường hút mẫu làm máy phân tích dừng' },
        lessonsLearned: {
            whatWorked: 'Có máy dự phòng nên mẫu vẫn được xử lý',
            whatDidnt: 'Không ai theo dõi xu hướng áp suất hằng ngày',
        },
    };
}
