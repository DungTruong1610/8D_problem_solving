# 15 — Kế hoạch qua vòng 1 và vòng 2

Lập ngày 26/12/2026. Nguồn thể lệ: https://vnptai.io/sovereign-intelligence-now.

## Mốc

| Ngày | Việc |
|---|---|
| 26/12 | Đóng **đăng ký và nộp bài** vòng 1 (trang không ghi giờ) |
| 29/12 | Công bố Top 20; đội vào vòng được cấp tài nguyên API |
| 02/01/2027 | Đóng vòng 2 (chỉ có khoảng 4 ngày sau khi có API) |
| 04/01 | Công bố Top 05 |
| 07/01 | Chung kết: trình bày 10 phút, hỏi đáp 5 phút |

## Vòng 1: việc hôm nay

1. Đăng ký đội bằng form trên trang cuộc thi (Track 1). Sau khi BTC xác nhận thì không đổi được thành viên.
2. Điền tên đội: sửa `proposal/team.json` rồi chạy `python build_submission.py`, hoặc sửa thẳng trong docx và pptx rồi nén lại.
3. Nộp `proposal/8D-Healthcare-Copilot_Round1.zip` trên Portal. Không có tài khoản thì gọi 088 956 1166 hoặc gửi vnptai@vnpt.vn.
4. Nếu kịp trước khi nộp: hỏi một người theo `16-INTERVIEW-GUIDE.md`, ghi vào `proposal/interviews.json` rồi build lại.

## Vòng 2: tiêu chí và khoảng cách

| Nhóm (điểm) | Tự chấm hiện tại | Đích | Việc quyết định |
|---|---:|---:|---|
| Năng lực AI (25): tích hợp 10, chất lượng 10, kiểm soát rủi ro 5 | 12 | 20 | Gọi thật API được cấp; đo trên bộ ca có đáp án |
| Hoàn thiện MVP (30): tính năng 10, đầu-cuối 10, UI 5, UX 5 | 22 | 25 | Chạy đầu-cuối bằng dịch vụ thật; rút gọn thao tác |
| Triển khai, mở rộng (20): sẵn sàng, mở rộng, hiệu năng và chi phí, bảo mật | 6 | 15 | Gói Docker, PostgreSQL, đăng nhập thật, số đo tải và chi phí. **Hòa điểm xét nhóm này** |
| Thị trường (25): định vị 5, mô hình kinh doanh 10, thương mại hóa 10 | 8 | 17 | Giá, chi phí mỗi ca, kế hoạch thử nghiệm, thư quan tâm của một bệnh viện |
| Tổng | 48 | 77 | |

## 27–28/12: làm trước, không cần khóa

| # | Việc | Ai | Ước lượng | Xong khi |
|---|---|---|---|---|
| 1 | Thư viện đóng `@cnma`: **đã quyết 26/12**, giữ lại vì chủ dự án đã có văn bản cho phép của Conarum. Không thay | Chủ dự án | — | Văn bản sẵn để trình khi BTC hỏi |
| 2 | Gói triển khai: Docker, PostgreSQL, bỏ đăng nhập `mocked`/mật khẩu `demo` | Agent | 1 ngày | Cài từ bản clone sạch bằng một lệnh |
| 3 | Bộ đánh giá: 40 ca, script tính chỉ số ở mục 4.6 của proposal. Đã có `scripts/eval-referee.ts`, 24 ca mới và ba lượt đo (17) | Agent viết script; **người khác viết đáp án** | 0,5 ngày + công người | Chạy một lệnh ra bảng số |
| 4 | Script thử nhanh SmartReader, SmartVoice, mô hình ngôn ngữ; xin BTC tài liệu SmartBot | Agent | 2 giờ | Dán khóa là biết API nào chạy |
| 5 | Phỏng vấn 3–5 người theo `16-INTERVIEW-GUIDE.md`; xin một thư quan tâm | Chủ dự án | Theo lịch người được hỏi | Có ghi chép, không ghi tên bệnh nhân |
| 6 | Giá giả định và chi phí mỗi ca | Cùng làm | 2 giờ | Một slide có công thức và giả định |

## 29/12 – 02/01

- 29/12: nhận khóa, chạy script thử, hỏi BTC mô hình ngôn ngữ nào được phép. Không dùng mô hình ngoài (OpenAI, DeepSeek, Gemini) nếu BTC không cho phép: đi ngược chủ đề chủ quyền.
- 30–31/12: nối thật, đo, sửa prompt theo số đo, giữ kết quả cả khi xấu.
- 01/01: đóng băng mã; tài liệu MVP và slide Việt, Anh; video demo 3 phút theo `09-DEMO-SCRIPT.md`.
- 02/01: nộp sớm.

## Rủi ro lớn nhất

- BTC không cấp mô hình ngôn ngữ: phần D1–D8 vẫn là mô phỏng và điểm AI thấp. Hỏi BTC ngay khi được xác nhận.
- Đưa bản demo lên mạng khi còn mật khẩu `demo`: không làm (R-03 trong `13-REMAINING-ISSUES.md`).
- Không có người dùng thật: nhóm thị trường khó vượt 12/25.

## Chung kết (nếu vào Top 05)

Bốn phần 25 điểm: trình bày, demo, bảo vệ kinh doanh, bảo vệ kỹ thuật. Chuẩn bị video dự phòng khi mạng lỗi và trả lời sẵn: vì sao không dùng chatbot, dữ liệu nằm ở đâu, AI sai thì sao, ai trả tiền.
