# 05 — Tích hợp VNPT AI

## Trạng thái thật

| Dịch vụ | Dùng để | Mã gọi thật | Đã gọi thật | Hiện đang chạy |
|---|---|---|---|---|
| SmartReader | OCR phiếu sự cố (ưu tiên P0) | Có | **Rồi**, 26/12/2026: 153/155 trường đúng trên 30 phiếu giả lập | LIVE khi có khóa, mặc định MOCK |
| SmartVoice | Đọc ghi âm thành chữ | Có | Đã gọi, **chưa lần nào thành công**: HTTP 423 "Reach limit process" (`IDG-00004023`) | MOCK |
| SmartBot | Hỏi quy trình | **Không** (chưa tìm thấy tài liệu API công khai) | Chưa | MOCK: tìm từ khóa trong 5 quy trình giả lập |

"Có mã gọi thật" nghĩa là viết theo tài liệu công khai và kiểm bằng `fetch` giả trong `__tests__/vnpt.test.ts`. SmartReader đã đối chiếu với dịch vụ thật: `object.lines` là danh sách theo từng trang, không phải danh sách phẳng như bản đầu giả định (đã sửa). SmartVoice chưa đối chiếu được.

## Chế độ

`VNPT_MODE=mock` (mặc định) | `live` | `off`. Giao diện hiện MOCK, LIVE hoặc UNAVAILABLE theo `getIntegrationStatus`. Khóa VNPT là của quản trị: chỉ tài khoản trong `ADMIN_EMAILS` gọi `live`, mọi tài khoản khác luôn thấy MOCK.

Ở `live`, lỗi VNPT được báo là lỗi. **Không** rơi về kết quả giả. Thiếu khóa → UNAVAILABLE, người dùng nhập tay. SmartBot chưa có đường gọi thật nên ở `live` vẫn tìm trong tài liệu quy trình và vẫn ghi nhãn MOCK.

## Endpoint đã dùng (base `https://api.idg.vnpt.vn`)

| Dịch vụ | Gọi |
|---|---|
| SmartReader | `POST /file-service/v1/addFile` (multipart) → `object.hash`; `POST /rpa-service/aidigdoc/v1/ocr/scan` `{file_hash, file_type, details:false}` → `object.lines` (mỗi trang một danh sách dòng) |
| SmartVoice | `POST /stt-service/v3/standard` (bytes WAV/MP3) → `object.transcript` |

Header: `Token-id`, `Token-key`, `Authorization: Bearer`. Timeout 30 giây; thử lại tối đa 1 lần khi 408 hoặc 5xx; tệp ≤ 10 MB.

## Cấu hình

`.env` ở gốc dự án (mẫu: `.env.example`, không có giá trị thật):

```
VNPT_MODE=live
VNPT_SMARTREADER_TOKEN_ID=
VNPT_SMARTREADER_TOKEN_KEY=
VNPT_SMARTREADER_ACCESS_TOKEN=
VNPT_SMARTVOICE_TOKEN_ID=
VNPT_SMARTVOICE_TOKEN_KEY=
VNPT_SMARTVOICE_ACCESS_TOKEN=
```

## Việc cần làm khi có khóa

1. SmartReader: **đã xong** (`evidence/live-ai/vnpt-smartreader-30.json`). Access token chỉ sống khoảng một ngày; hết hạn thì lấy lại ở trang quản lý token.
2. SmartVoice: dịch vụ không báo sai khóa (401) mà trả 423 ở mọi lượt gọi, khoảng 10 lượt từ 14:15 đến 14:36 ngày 26/12, cả v2 và v3. Theo tài liệu VNPT, 423 là số lượng request đang xử lý vượt mức cho phép; nguyên nhân phía tài khoản chưa rõ. Kiểm gói cước "Speech to Text" của tài khoản, hoặc hỏi BTC.
3. Đo trên phiếu viết tay; phần chữ in đã đo.
4. Xin tài liệu SmartBot từ BTC, rồi viết đường gọi thật trong `smartBot.ts`.
5. Xác nhận nơi VNPT xử lý và lưu dữ liệu trước khi đưa dữ liệu bệnh viện thật.
