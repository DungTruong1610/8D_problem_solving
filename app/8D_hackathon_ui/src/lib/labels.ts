/** Value helps of the product (code → Vietnamese label). */
export const INCIDENT_TYPE: Record<string, string> = {
    'EQ-DOWNTIME': 'Ngừng hoạt động ngoài kế hoạch',
    'EQ-ERROR': 'Báo lỗi lặp lại',
    'EQ-QC-FAIL': 'Nội kiểm không đạt',
    'EQ-DAMAGE': 'Hư hỏng vật lý',
    'EQ-CONSUMABLE': 'Gián đoạn do vật tư/hóa chất',
    'IT-INTERFACE': 'Gián đoạn kết nối dữ liệu',
    'SERVICE-EXT': 'Sự cố dịch vụ bên ngoài',
};

export const EQUIPMENT_CLASS: Record<string, string> = {
    'chemistry-analyzer': 'Máy sinh hóa',
    'immunoassay-analyzer': 'Máy miễn dịch',
    'hematology-analyzer': 'Máy huyết học',
    'coagulation-analyzer': 'Máy đông máu',
    'urine-analyzer': 'Máy phân tích nước tiểu',
    centrifuge: 'Máy ly tâm',
    refrigerator: 'Tủ lạnh bảo quản',
    incubator: 'Tủ ấm',
    'water-system': 'Hệ thống nước tinh khiết',
    'microbiology-system': 'Hệ thống vi sinh',
};

export const SEVERITY: Record<string, string> = { Low: 'Thấp', Medium: 'Trung bình', High: 'Cao', Critical: 'Nghiêm trọng' };

export const SOURCE_KIND: Record<string, string> = {
    'incident-slip': 'Phiếu báo sự cố',
    'device-log': 'Nhật ký thiết bị',
    'handover-note': 'Biên bản bàn giao',
    'maintenance-record': 'Hồ sơ bảo trì',
    'inspection-report': 'Biên bản kiểm tra',
    other: 'Khác',
};

export const ORIGIN: Record<string, string> = {
    manual: 'Nhập tay',
    import: 'Nhập từ tệp',
    smartreader: 'VNPT SmartReader',
    'smartreader-mock': 'SmartReader (MOCK)',
    smartvoice: 'VNPT SmartVoice',
    'smartvoice-mock': 'SmartVoice (MOCK)',
};

export const INCIDENT_STATUS: Record<string, string> = {
    Open: 'Mới ghi nhận',
    InProcess: 'Đang xử lý',
    'In Process': 'Đang xử lý',
    Completed: 'Hoàn tất',
    Closed: 'Đã đóng',
};

export const REPORT_STATUS: Record<string, string> = {
    Draft: 'Chưa phân tích',
    Analyzing: 'Đang phân tích',
    Analyzed: 'Đang điều tra',
    Failed: 'Phân tích lỗi',
    Closed: 'Đã đóng hồ sơ',
};

/** UI labels of the six Ishikawa keys kept from the data model. */
export const ISHIKAWA: Record<string, string> = {
    Man: 'Con người & tổ chức',
    Machine: 'Thiết bị',
    Method: 'Quy trình',
    Material: 'Vật tư, hóa chất, phụ kiện',
    Measurement: 'Đo lường & dữ liệu',
    Environment: 'Môi trường',
};

export const STEP_TITLE: Record<string, string> = {
    D1: 'Lập nhóm điều tra',
    D2: 'Mô tả sự cố',
    D3: 'Biện pháp tạm thời',
    D4: 'Phân tích nguyên nhân gốc',
    D5: 'Hành động khắc phục',
    D6: 'Xác minh hiệu quả',
    D7: 'Phòng ngừa tái diễn',
    D8: 'Đóng hồ sơ',
};

export const TASK_STATUS: Record<string, string> = { Planned: 'Đã lên kế hoạch', Open: 'Đang thực hiện', Done: 'Hoàn thành' };
export const PRIORITY: Record<string, string> = { High: 'Cao', Medium: 'Trung bình', Low: 'Thấp' };
export const TEAM_ROLE: Record<string, string> = { '8D Team Leader': 'Trưởng nhóm', '8D Team Member': 'Thành viên' };
export const DOWNTIME_REASON: Record<string, string> = {
    'missing-stop': 'Chưa có thời điểm ngừng',
    'missing-restore': 'Chưa có thời điểm khôi phục',
    conflict: 'Các nguồn mâu thuẫn về thời điểm',
    'invalid-value': 'Có thời điểm không hợp lệ',
    'restore-before-stop': 'Khôi phục sớm hơn thời điểm ngừng',
};

export const ACTION_TYPE: Record<string, string> = { Containment: 'Tạm thời', Corrective: 'Khắc phục', Preventive: 'Phòng ngừa' };
export const CHECK_RESULT: Record<string, string> = { Pass: 'Đạt', Fail: 'Không đạt' };
export const OBSERVATION_STATUS: Record<string, string> = { recorded: 'Đã ghi nhận', confirmed: 'Đã xác nhận', rejected: 'Đã loại' };
export const REVIEW_STATUS: Record<string, string> = { Draft: 'Bản nháp', Approved: 'Đã duyệt', ChangeRequested: 'Yêu cầu sửa' };
export const AUDIT_EVENT: Record<string, string> = {
    approve: 'Duyệt bước', 'request-change': 'Yêu cầu sửa', reopen: 'Mở lại bước', 'task-done': 'Hoàn thành công việc',
    'stop-resolved': 'Gỡ điểm dừng', 'maintenance-decision': 'Quyết định đề xuất bảo trì',
    'timeline-resolved': 'Xác nhận mốc thời gian', 'effectiveness-recorded': 'Kết luận hiệu quả', 'analysis-run': 'Chạy phân tích AI',
};
export const CONTROL_TYPE: Record<string, string> = {
    'preventive-maintenance': 'Bảo trì phòng ngừa',
    calibration: 'Hiệu chuẩn',
    'error-proofing': 'Chống sai lỗi thao tác',
    'work-instruction': 'Hướng dẫn công việc',
    'incoming-inspection': 'Kiểm tra vật tư đầu vào',
    'condition-monitoring': 'Giám sát điều kiện vận hành',
    'inspection-frequency': 'Tần suất kiểm tra',
};

export const NOT_ASSESSED = 'Chưa đánh giá';

/** 0, null and non-numbers all mean nobody assessed it, so they are never shown as 0%. */
export function confidenceText(value: number | string | null | undefined): string {
    const n = Number(value);
    return n > 0 ? `${Math.round(n <= 1 ? n * 100 : n)}%` : NOT_ASSESSED;
}

export const label = (map: Record<string, string>, code: string | null | undefined): string =>
    (code && map[code]) || code || '—';

export const CLOSURE_NOTICE =
    'Đóng hồ sơ 8D chỉ kết thúc việc điều tra chất lượng. Việc này không cho phép đưa thiết bị vào sử dụng; người có thẩm quyền quyết định theo quy trình của bệnh viện.';
