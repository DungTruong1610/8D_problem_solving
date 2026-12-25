/**
 * Danh mục mã tác vụ cho hành động D3/D5/D7 và bộ luật gán mã.
 *
 * Mã nói VIỆC GÌ; bước D nói việc đó phục vụ mục đích gì. Mã được suy ra bằng
 * luật từ câu hành động — mô hình không bao giờ tự đặt mã. Không nhận ra thì trả
 * null: một mã sai trông y hệt mã đúng và sẽ được đếm như nhau.
 *
 * Module thuần, không import `cds`. Đây là danh mục giả định cho bản trình diễn,
 * không phải danh mục của một bệnh viện thật.
 */

export const TASK_CODE_GROUPS = [
    { key: 'HC-CNT', text: 'Ngăn chặn tạm thời' },
    { key: 'HC-CHK', text: 'Kiểm tra và xác minh' },
    { key: 'HC-EQP', text: 'Thiết bị và bảo trì' },
    { key: 'HC-SUP', text: 'Nhà cung cấp và vật tư' },
    { key: 'HC-PRC', text: 'Quy trình và tài liệu' },
    { key: 'HC-PPL', text: 'Đào tạo và hướng dẫn' },
    { key: 'HC-SYS', text: 'Phòng ngừa hệ thống' },
];

export const TASK_CODES = [
    { key: 'TSK-1010', text: 'Treo nhãn, tạm ngừng sử dụng thiết bị', codeGroup: 'HC-CNT' },
    { key: 'TSK-1020', text: 'Chuyển sang phương án dự phòng', codeGroup: 'HC-CNT' },
    { key: 'TSK-1030', text: 'Rà soát công việc trong khoảng thời gian bị ảnh hưởng', codeGroup: 'HC-CNT' },
    { key: 'TSK-1040', text: 'Thông báo đơn vị liên quan', codeGroup: 'HC-CNT' },
    { key: 'TSK-2010', text: 'Kiểm tra, đo thông số thiết bị', codeGroup: 'HC-CHK' },
    { key: 'TSK-2020', text: 'Chạy nội kiểm, hiệu chuẩn hoặc thẩm định', codeGroup: 'HC-CHK' },
    { key: 'TSK-3010', text: 'Thay thế linh kiện, phụ kiện', codeGroup: 'HC-EQP' },
    { key: 'TSK-3020', text: 'Sửa chữa, vệ sinh, bảo dưỡng', codeGroup: 'HC-EQP' },
    { key: 'TSK-4010', text: 'Sửa đổi quy trình, biểu mẫu, tài liệu', codeGroup: 'HC-PRC' },
    { key: 'TSK-5010', text: 'Yêu cầu nhà cung cấp hoặc đơn vị dịch vụ xử lý', codeGroup: 'HC-SUP' },
    { key: 'TSK-5020', text: 'Cách ly lô hóa chất, vật tư nghi ngờ', codeGroup: 'HC-SUP' },
    { key: 'TSK-6010', text: 'Đào tạo, hướng dẫn nhân viên', codeGroup: 'HC-PPL' },
    { key: 'TSK-7010', text: 'Thêm điểm kiểm tra vào bảng kiểm', codeGroup: 'HC-SYS' },
    { key: 'TSK-7020', text: 'Đưa vào kế hoạch bảo trì định kỳ', codeGroup: 'HC-SYS' },
    { key: 'TSK-7030', text: 'Thêm cảnh báo hoặc giám sát tự động', codeGroup: 'HC-SYS' },
];

const GROUP_OF = new Map(TASK_CODES.map((t) => [t.key, t.codeGroup]));
const TEXT_OF = new Map(TASK_CODES.map((t) => [t.key, t.text]));

export interface TaskCodeRef {
    taskCode: string;
    taskCodeGroup: string;
}

/** Luật khớp đầu tiên thắng: hẹp đứng trước rộng. Neo `^` vào động từ mở đầu. */
const TASK_CODE_RULES: ReadonlyArray<{ code: string; pattern: RegExp }> = [
    { code: 'TSK-5020', pattern: /^(cách ly|niêm phong|thu hồi|loại bỏ)[^.]*(lô |hóa chất|hoá chất|thuốc thử|vật tư)/ },
    { code: 'TSK-5010', pattern: /^(yêu cầu|liên hệ|gọi|mời|đề nghị)[^.]*(nhà cung cấp|hãng|đơn vị (bảo trì|dịch vụ)|kỹ sư hãng)/ },
    { code: 'TSK-1030', pattern: /^(rà soát|xem lại|đối soát)[^.]*(kết quả|mẫu|công việc|chỉ định|hồ sơ)/ },
    { code: 'TSK-7030', pattern: /^(lắp|cài|thiết lập|thêm|bổ sung)[^.]*(cảnh báo|báo động|giám sát|cảm biến)/ },
    { code: 'TSK-7020', pattern: /^(thêm|bổ sung|đưa|lập)[^.]*(bảo trì định kỳ|kế hoạch bảo trì|lịch bảo trì)/ },
    { code: 'TSK-7010', pattern: /^(thêm|bổ sung|đưa|lập)[^.]*(điểm kiểm tra|bảng kiểm|kiểm tra (hằng|hàng) ngày|checklist)/ },
    { code: 'TSK-4010', pattern: /^(sửa đổi|cập nhật|ban hành|bổ sung|thay đổi|chỉnh sửa|soạn|sửa)[^.]*(sop|quy trình|tài liệu|biểu mẫu|hướng dẫn)/ },
    { code: 'TSK-1010', pattern: /^(treo (nhãn|biển)|dán nhãn|tạm ngừng|tạm dừng|ngừng sử dụng|cô lập)/ },
    { code: 'TSK-1020', pattern: /^(chuyển|sử dụng)[^.]*(dự phòng|thiết bị khác|máy khác|tủ khác|đơn vị khác)/ },
    { code: 'TSK-1040', pattern: /^(thông báo|báo cáo|báo cho)/ },
    { code: 'TSK-2020', pattern: /^(hiệu chuẩn|thẩm định)|^(chạy|thực hiện)[^.]*(nội kiểm|hiệu chuẩn|thẩm định|qc)/ },
    { code: 'TSK-6010', pattern: /^(đào tạo|hướng dẫn|tập huấn|phổ biến|nhắc)/ },
    { code: 'TSK-3010', pattern: /^(thay(?! đổi)|lắp)/ },
    { code: 'TSK-3020', pattern: /^(sửa chữa|vệ sinh|bảo dưỡng|bảo trì|thông tắc|khử|làm sạch)/ },
    { code: 'TSK-2010', pattern: /^(kiểm tra|đo|ghi lại|theo dõi|đối chiếu|xác minh|trích xuất)/ },
];

/** Mệnh đề đầu của hành động là việc chính. */
function headClause(text: string): string {
    return text.split(/\s+(?:và|rồi|sau đó)\s+|;|,\s*sau đó\s+/)[0].trim();
}

export function classifyTaskCode(actionText: unknown): TaskCodeRef | null {
    const full = String(actionText ?? '').normalize('NFC').toLowerCase()
        .replace(/^\s*(đề xuất|kiến nghị)\s*:\s*/, '').trim();
    if (!full) return null;

    const head = headClause(full);
    for (const subject of head === full ? [full] : [head, full]) {
        const rule = TASK_CODE_RULES.find((r) => r.pattern.test(subject));
        if (rule) return { taskCode: rule.code, taskCodeGroup: GROUP_OF.get(rule.code)! };
    }
    return null;
}

/** Nhóm của một mã, hoặc null nếu mã không có trong danh mục. */
export function taskCodeGroupOf(code: unknown): string | null {
    return GROUP_OF.get(String(code ?? '').trim().toUpperCase()) ?? null;
}

/** Mô tả của một mã, hoặc null. */
export function taskCodeTextOf(code: unknown): string | null {
    return TEXT_OF.get(String(code ?? '').trim().toUpperCase()) ?? null;
}
