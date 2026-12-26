# 02 — Kiến trúc

## Tổng thể

```mermaid
flowchart LR
  U[Người dùng theo vai trò] --> UI[React 19 + Vite<br/>app/8D_hackathon_ui]
  UI -- OData / action, mã phiên --> CAP[SAP CAP 8, Node + TypeScript<br/>EightDService]
  CAP --> DB[(SQLite<br/>db.healthcare.sqlite)]
  CAP --> CODE[Luật bằng mã: timeline, điểm dừng,<br/>cổng duyệt, chặn ghi]
  CAP --> AI[LLM: mock / khóa của người dùng / khóa máy chủ<br/>DeepSeek, OpenAI, Gemini, Claude, FPT, tương thích OpenAI]
  CAP --> VNPT[Bộ nối VNPT<br/>SmartReader, SmartVoice; SmartBot giả lập]
```

Khóa AI và VNPT chỉ nằm ở máy chủ. Trình duyệt chỉ nói chuyện với CAP.

## Lớp và trách nhiệm

| Thư mục | Việc |
|---|---|
| `app/8D_hackathon_ui/src` | Đăng nhập, tổng quan, sự cố, nhập liệu (tay, JSON, OCR, giọng nói), 8D, dữ liệu gốc (sự cố, thiết bị, kho hồ sơ đã đóng), cấu hình AI, hướng dẫn và hướng dẫn nhanh |
| `srv/src/services` | Handler OData: `eightDService`, `healthcareHandlers`, `aiAdminService`, `identityService` |
| `srv/src/domain/healthcare` | Sự cố (server cấp số, khóa sau khi có 8D), dòng thời gian, bảng điều khiển, trích trường từ văn bản |
| `srv/src/domain/eightd` | Pipeline 8D, truy hồi tiền lệ, điểm dừng, duyệt, nhật ký, chặn ghi (`clientWrite.ts`), bảo trì |
| `srv/src/integrations/vnpt` | Một nơi duy nhất gọi VNPT |
| `shared` | Luật dùng chung cho UI và server: `incident-timeline.ts`, `discipline-completion.ts`, `action-task.ts` |
| `data/healthcare` | Dữ liệu giả lập: hồ sơ đã đóng, ca demo, quy trình, fixtures |

## Một hồ sơ đi qua hệ thống

1. Ghi sự cố: form, JSON, tệp qua OCR hoặc giọng nói. Người dùng xem và xác nhận trước khi lưu.
2. Server tính mốc thời gian và thời gian ngừng từ các quan sát có nguồn. Không đủ dữ liệu thì để trống.
3. Mở 8D: AI soạn bản nháp D1–D8, kèm một lượt phân tích độc lập (AI Referee).
4. Người duyệt từng bước. Server kiểm vai trò, thứ tự bước, điểm dừng và bằng chứng.
5. Manager duyệt D8: hồ sơ đóng, sự cố hoàn tất, một bản ghi vào kho tiền lệ. Mở lại D8 thì rút bản ghi đó.

Đóng hồ sơ **không** phải là cho phép thiết bị hoạt động lại. Hệ thống không có chức năng đó.

## Phân quyền

| Vai trò | Được làm |
|---|---|
| Reporter | Ghi và sửa sự cố chưa có 8D; OCR, giọng nói, hỏi quy trình |
| Engineer | Thêm: mở 8D, sửa nội dung, giao việc, nộp bằng chứng, xác nhận mốc thời gian mâu thuẫn |
| Quality | Thêm: duyệt D1–D7, ghi hiệu quả hành động |
| Manager | Duyệt và mở lại D8, gỡ điểm dừng cần cấp quản lý |
| admin | Quản trị hệ thống: mọi vai trò, cấu hình AI, người dùng, xóa dữ liệu |

## Tài khoản và AI

`srv/auth.ts` xác định người gọi ở mọi yêu cầu, rồi CAP kiểm vai trò như trước.

| Ai | Vào bằng | AI | VNPT |
|---|---|---|---|
| Dùng thử | Chọn vai trò ở trang đăng nhập, không cần đăng ký | Luôn MOCK | MOCK |
| Tài khoản đã đăng ký | Email và mật khẩu, hoặc Google | MOCK, cho tới khi tự gắn khóa API | MOCK |
| Quản trị (email trong `ADMIN_EMAILS`) | Google, hoặc `ADMIN_PASSWORD` | Khóa trả phí trong `.env`, hoặc khóa riêng nếu gắn | Theo `VNPT_MODE` |

- Người mới có vai trò Người báo sự cố và Kỹ sư thiết bị. Quyền duyệt do quản trị cấp ở trang **Người dùng**.
- Khóa API gọi thử một câu ngắn trước khi lưu, mã hóa AES-256-GCM bằng `APP_ENCRYPTION_KEY`, không bao giờ gửi lại trình duyệt; giao diện chỉ thấy bốn ký tự cuối.
- Mật khẩu băm bằng scrypt; mã phiên chỉ lưu dạng băm, sống 12 giờ; đăng xuất, đổi mật khẩu hoặc khóa tài khoản hủy phiên ngay. Đăng nhập và đăng ký có giới hạn số lần thử.
- Địa chỉ dịch vụ AI người dùng tự nhập phải là https và không trỏ vào mạng nội bộ, trừ khi quản trị bật `ALLOW_PRIVATE_AI_URLS`.
- Nhật ký 8D ghi `Tên hiển thị #mã`, không ghi email.
- Mã: `srv/src/domain/accounts/`, `srv/src/core/ai/access.ts` (chọn AI theo người gọi), `providerRegistry.ts` (danh sách nhà cung cấp).

## Tái sử dụng, thay đổi, mới

- **Dùng lại:** điều phối bước theo đồ thị phụ thuộc, lượt phân tích mù, cơ chế điểm dừng, cổng duyệt, nhật ký chỉ-thêm, truy hồi có giải thích, cấp số, cấu hình prompt.
- **Sửa nhiều:** lược đồ dữ liệu, mapper, prompt, luật dừng, trọng số tiền lệ, toàn bộ giao diện.
- **Mới:** sự cố và quan sát có nguồn, `shared/incident-timeline.ts`, giải quyết mâu thuẫn, xác minh hiệu quả, `integrations/vnpt`, mock provider, `clientWrite.ts`, đăng nhập theo vai trò, bộ E2E.
- **Bỏ:** xem 06.
