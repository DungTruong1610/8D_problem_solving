# 07 — Báo cáo kiểm thử

Đo ngày 26/12/2026 trên Windows 11, Node 22.20.0, mock AI và mock VNPT. Đầu ra thô trong `evidence/`, mỗi tệp ghi commit đã đo.

| Kiểm tra | Kết quả | Tệp |
|---|---|---|
| Typecheck | 0 lỗi | `evidence/typecheck.txt` |
| Unit/integration (Jest) | 1.030 pass, 57 suite, 0 fail | `evidence/unit-tests.txt` |
| E2E qua API (DB mới) | 127 pass, 0 fail | `evidence/e2e.txt` |
| E2E tài khoản và AI (hai dịch vụ AI giả, CSDL cũ chưa có bảng tài khoản) | 35 pass, 0 fail | `evidence/e2e-accounts.txt` |
| Tài khoản trên Chrome, bản build production, bản sao CSDL thật | Đạt ở bốn khổ màn hình; tìm và sửa bốn lỗi giao diện | `evidence/browser-accounts.txt` |
| Giao diện gốc trên Chrome (26/12, bản build production, bản sao CSDL): mọi màn hình ở 1920, 1366, 768, 390; hai hồ sơ từ tạo tới đóng qua ba vai trò; tài khoản; đăng nhập Google bằng khóa ký thử | Đạt; tìm và sửa hai lỗi khi bấm nhanh lúc máy chậm (08) | Kịch bản ngoài repo |
| Một ca thật từ đầu đến cuối (GPT-6.1 Terra, INC-2026-0001, 26/12) | Đủ D1–D8 và AI Referee; 540 giây, 99.482 token, 17 lần chờ vì giới hạn 10.000 token mỗi phút. Lần chạy trước đó hỏng vì hiểu nhầm giới hạn mỗi phút là hết tiền; đã sửa, có test dùng nguyên văn câu trả lời của OpenAI | Không lưu thô |
| Bản sạch lấy từ Git, đúng lệnh build của Render, chạy production | Đạt: hai hồ sơ từ tạo tới đóng, đăng nhập Google bằng khóa ký thử | Kịch bản ngoài repo |
| Dữ liệu | PASS | `evidence/dataset-check.txt` |
| Build backend, build UI | Đạt | `evidence/build-*.txt` |
| Mô hình thật (GPT-6.1 Terra) | Đo riêng: 13/14 chỉ số đạt ngưỡng, giọng nói chưa đo | `17-LIVE-AI-EVALUATION.md` |
| `npm audit` production | Backend 0; UI 2 (1 cao, 1 vừa) | `evidence/audit-*.txt` |
| Kịch bản trên trình duyệt | A, B, C, nhập liệu đạt (chạy ở `0de5174`; sau đó chỉ siết hai phép kiểm ở server, có unit test) | `evidence/browser-demos.txt` |

## So với bản gốc

`main`: 1.468 test (1.446 pass, 22 skip). Bản y tế: 1.030. Phần chênh chủ yếu vì mô-đun bị bỏ cùng test của chúng (engine graph, benchmark đánh giá, danh mục lỗi sản xuất), một phần được viết lại cho miền mới. **Số test ít hơn; đừng đọc là phủ rộng hơn.** Chưa đo độ phủ dòng.

## E2E phủ gì

Ba kịch bản demo; thứ tự và quyền duyệt; đóng và mở lại; JSON giả mạo, thiếu, hỏng; trùng sự cố; bằng chứng (không phải PDF, thay tệp, xóa sau duyệt, tải treo); ghi qua đường dẫn liên kết; phân tích lại đè phê duyệt; kho tiền lệ; tệp 9,5 MB và quá 10 MB; bảng tổng quan khớp CSDL.

`vnpt.test.ts` phủ chế độ mock/live/unavailable, timeout, thử lại, lỗi HTTP, không rơi về mock (dùng `fetch` giả).

## Đã kiểm thủ công trên trình duyệt

Khởi động lại backend giữ nguyên dữ liệu; 5 khổ màn hình; nhập sai loại tệp; gửi form trống.

## Chưa kiểm

- VNPT SmartVoice (dịch vụ trả 423). SmartReader và mô hình thật mới đo trên dữ liệu giả lập (05, 17).
- `npm run lint`: không chạy được vì `eslint` không nằm trong gói cài đặt.
- Tải đồng thời, hiệu năng, phục hồi sau mất điện giữa giao dịch.
- Kiểm thử xâm nhập. Đăng nhập Google đã chạy trọn luồng trên Chrome bằng khóa ký thử (15 phép kiểm: đúng quyền quản trị; từ chối token giả, hết hạn, của trang khác, email chưa xác minh); chưa đăng nhập bằng Client ID thật.
- AI Referee sau khi sửa prompt: mới một ca với mô hình thật, chưa chạy lại cả bộ (17).
- Trợ năng bằng công cụ; trình duyệt ngoài Chrome.
- PostgreSQL.
- Test trình duyệt là kịch bản ngoài repo, không chạy trong CI.
