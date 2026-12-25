# 01 — Yêu cầu cuộc thi và yêu cầu sản phẩm

Nguồn: https://vnptai.io/sovereign-intelligence-now, đọc ngày 25–26/12/2026. Trang có thể đổi; kiểm lại trước khi nộp.

## 1. Lịch Track 1

| Ngày | Việc |
|---|---|
| **26/12/2026** | Đóng cổng đăng ký và nộp vòng 1 (trang không ghi giờ) |
| 27/12 | Chấm |
| 29/12 | Công bố Top 20 |
| **02/01/2027** | Đóng vòng 2 |
| 04/01 | Công bố Top 05 |
| 07/01 | Chung kết |

Đề 02 (Y tế): "Xây dựng giải pháp AI hỗ trợ công tác khám chữa bệnh/ vận hành bệnh viện/ nâng cao trải nghiệm người bệnh."

## 2. Bài nộp

- Vòng 1: proposal (DOCX hoặc slide), **song ngữ Việt–Anh**, dùng API trong danh mục BTC. Video không bắt buộc. Bản đã soạn: `proposal/8D-Healthcare-Copilot_Proposal_VI-EN.docx`.
- Vòng 2: MVP chạy và kiểm thử được, tài liệu thuyết minh song ngữ. Video không bắt buộc.
- Chung kết: trình bày 10 phút, hỏi đáp 5 phút.

## 3. Rubric

Vòng 1: phù hợp đề bài 20 · giá trị và tiềm năng 15 · đổi mới 15 · phương pháp AI 25 · thiết kế, kiến trúc 15 · khả thi và rủi ro 10. Lấy 20 đội, từ 70 điểm. Tính mới: chứng minh không có sản phẩm tương tự hoặc khác biệt ≥ 30% tính năng cốt lõi.

Vòng 2: năng lực AI 25 (tích hợp VNPT AI 10, chất lượng 10, kiểm soát rủi ro 5) · hoàn thiện MVP 30 · triển khai và mở rộng 20 · tiếp cận thị trường 25.

## 4. Công nghệ VNPT AI trong danh mục

eKYC, vnFace, SmartVoice, SmartBot, SmartReader, vnSocial, SmartVision, SmartUX, GenAI Robot, Camera AI. Track 1 được đề xuất kết hợp thêm AI bên ngoài.

## 5. Sở hữu trí tuệ và dữ liệu

Đội giữ quyền với sản phẩm và mã tự phát triển. Dùng mã, mô hình, ý tưởng bên thứ ba cần được phép bằng văn bản; phần mềm mã nguồn mở phải tuân thủ license. Cấm dữ liệu xâm phạm riêng tư. Khung pháp lý hiện hành về dữ liệu cá nhân: Luật 91/2025/QH15 (hiệu lực 01/01/2026).

## 6. Yêu cầu sản phẩm (từ đề bài của chủ dự án)

Người dùng: phòng Quản lý chất lượng, phòng Vật tư – Thiết bị y tế, khoa xét nghiệm, kỹ sư thiết bị, nhân viên vận hành, ban quản lý.

Use case MVP: điều tra sự cố thiết bị xét nghiệm ngừng ngoài kế hoạch, đối chiếu biên bản và nhật ký, xác định nguyên nhân có bằng chứng, đề xuất hành động và phòng ngừa.

Không làm: chẩn đoán, kê đơn, điều trị, tự quyết định an toàn thiết bị hoặc cho phép đưa máy vào sử dụng.

Ba kịch bản bắt buộc:
- **A**: LAB-A01 ngừng 08:05, khôi phục 08:47, hệ thống tính 42 phút, hoàn thành D1–D8 khi đủ bằng chứng.
- **B**: biên bản ghi 08:15, nhật ký ghi 08:05; phát hiện, hiện cả hai nguồn, chặn duyệt, cho người xác nhận 08:15 là giờ báo, lưu lịch sử.
- **C**: thiết bị mới, không tiền lệ, thiếu bằng chứng; không bịa case, nguyên nhân, số liệu; không tự đóng.
