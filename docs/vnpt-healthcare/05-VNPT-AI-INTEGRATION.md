# 05 — Tích hợp VNPT AI

## Trạng thái thật

| Dịch vụ | Dùng để | Mã gọi thật | Đã gọi thật | Hiện đang chạy |
|---|---|---|---|---|
| SmartReader | OCR phiếu sự cố (ưu tiên P0) | Có | **Chưa** (không có khóa) | MOCK |
| SmartVoice | Đọc ghi âm thành chữ | Có | **Chưa** | MOCK |
| SmartBot | Hỏi quy trình | **Không** (chưa tìm thấy tài liệu API công khai) | Chưa | MOCK: tìm từ khóa trong 5 quy trình giả lập |

"Có mã gọi thật" nghĩa là viết theo tài liệu công khai và kiểm bằng `fetch` giả trong `__tests__/vnpt.test.ts`. Chưa ai xác nhận đúng với dịch vụ thật.

## Chế độ

`VNPT_MODE=mock` (mặc định) | `live` | `off`. Giao diện hiện MOCK, LIVE hoặc UNAVAILABLE theo `getIntegrationStatus`.

Ở `live`, lỗi VNPT được báo là lỗi. **Không** rơi về kết quả giả. Thiếu khóa → UNAVAILABLE, người dùng nhập tay.

## Endpoint đã dùng (base `https://api.idg.vnpt.vn`)

| Dịch vụ | Gọi |
|---|---|
| SmartReader | `POST /file-service/v1/addFile` (multipart) → `object.hash`; `POST /rpa-service/aidigdoc/v1/ocr/scan` `{file_hash, file_type, details:false}` → `object.lines` |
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

1. Chạy một phiếu giả lập qua SmartReader; so `object.lines` thật với giả định trong `smartReader.ts`.
2. Làm tương tự với SmartVoice bằng ghi âm tiếng Việt.
3. Đo độ chính xác trích trường (`extractFields.ts`) trên vài chục phiếu giả lập.
4. Xin tài liệu SmartBot từ BTC, rồi viết đường gọi thật trong `smartBot.ts`.
5. Xác nhận nơi VNPT xử lý và lưu dữ liệu trước khi đưa dữ liệu bệnh viện thật.
