# 8D Healthcare Copilot

Nền tảng hỗ trợ phòng Quản lý chất lượng và phòng Vật tư – Thiết bị y tế điều tra sự cố vận hành bệnh viện theo quy trình 8D. Bản đầu tập trung vào **thiết bị xét nghiệm ngừng ngoài kế hoạch**. Dự thi VNPT AI Hackathon *Sovereign Intelligence, NOW!*, Track 1, đề 02 (Y tế).

> Dữ liệu trong kho là **giả lập**. AI và VNPT mặc định chạy chế độ **MOCK** và được ghi nhãn trên màn hình. Chưa có bệnh viện nào sử dụng.

Hệ thống **không** chẩn đoán, kê đơn, điều trị, quyết định thiết bị an toàn hay cho phép đưa máy vào sử dụng.

## Bài toán

Khi máy xét nghiệm dừng, thông tin nằm ở phiếu báo, biên bản bàn giao, nhật ký máy, sổ bảo trì và trí nhớ của người trực. Giờ ghi lệch nhau, nguyên nhân được chốt theo cảm tính, hành động "đã làm" không ai kiểm có hiệu quả. Người dùng: quản lý chất lượng, kỹ sư thiết bị y tế, khoa xét nghiệm, ban quản lý.

## Chức năng

- Ghi sự cố bằng form, JSON, tệp (OCR) hoặc giọng nói; người dùng xác nhận trước khi lưu.
- Dòng thời gian mà mỗi giá trị trỏ về nguồn; thời gian ngừng do mã tính; nguồn mâu thuẫn thì chặn duyệt cho tới khi người có quyền xác nhận kèm căn cứ.
- D1–D8 có AI soạn nháp và một lượt phân tích độc lập (AI Referee); người duyệt từng bước.
- Hành động cần người phụ trách, hạn, bằng chứng; "đã làm" khác "có hiệu quả".
- Tìm sự cố tương tự có giải thích; không đủ giống thì nói không có.
- Đóng hồ sơ bởi Manager, ghi vào kho tri thức; nhật ký chỉ thêm; xuất Excel.

![Tổng quan](docs/vnpt-healthcare/screenshots/after/01-dashboard-1366x768.png)
![Dòng thời gian](docs/vnpt-healthcare/screenshots/after/07-8d-timeline-1366x768.png)
![Nguồn mâu thuẫn](docs/vnpt-healthcare/screenshots/after/demo-b-conflict.png)

## Kiến trúc

React 19 + Vite → SAP CAP (Node, TypeScript) → SQLite. Khóa AI và VNPT chỉ ở máy chủ. Chi tiết: [kiến trúc](docs/vnpt-healthcare/02-ARCHITECTURE.md), [dữ liệu](docs/vnpt-healthcare/03-DATABASE-DESIGN.md), [luồng AI](docs/vnpt-healthcare/04-AI-PIPELINE.md), [VNPT](docs/vnpt-healthcare/05-VNPT-AI-INTEGRATION.md).

## Chạy thử

Cần Node 22.20.0.

```powershell
npm ci
npm ci --prefix app/8D_hackathon_ui
Copy-Item .env.example .env
npm run deploy:sqlite
npm run dev
# cửa sổ khác, khi backend đã sẵn sàng:
npm run seed:demo
```

Mở http://localhost:5554 và chọn một vai trò dùng thử (AI giả lập), hoặc đăng ký tài khoản rồi gắn khóa API của DeepSeek, OpenAI, Gemini, Claude… để chạy AI thật. Tài khoản quản trị khai trong `.env`. Hướng dẫn đầy đủ: [12](docs/vnpt-healthcare/12-SETUP-AND-RUN.md). Kịch bản demo: [09](docs/vnpt-healthcare/09-DEMO-SCRIPT.md).

## Kiểm tra

`npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`. Kết quả và đầu ra thô: [07](docs/vnpt-healthcare/07-TEST-REPORT.md).

## Giới hạn

VNPT SmartReader đã gọi thật, SmartVoice chưa chạy được; chất lượng AI mới đo trên dữ liệu giả lập với một mô hình nước ngoài ([17](docs/vnpt-healthcare/17-LIVE-AI-EVALUATION.md)); đăng nhập Google chưa thử với Client ID thật; SQLite một kết nối; sáu gói `@cnma/*` cần văn bản cho phép. Đầy đủ: [13](docs/vnpt-healthcare/13-REMAINING-ISSUES.md).

## Nguồn gốc

Chuyển đổi từ 8D Copilot cho chất lượng sản xuất (nhánh `main`). Những gì dùng lại, đổi, bỏ: [06](docs/vnpt-healthcare/06-MIGRATION-REPORT.md). Các tài liệu khác trong `docs/` ngoài `vnpt-healthcare/` thuộc bản sản xuất.
