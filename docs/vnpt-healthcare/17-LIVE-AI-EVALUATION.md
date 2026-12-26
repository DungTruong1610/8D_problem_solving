# 17 — Đo phần AI với mô hình thật

Đo ngày 26/12/2026 bằng **GPT-6.1 Terra** qua API OpenAI. Chỉ gửi dữ liệu giả lập. Khóa do chủ dự án cấp, chỉ nằm trong bộ nhớ tiến trình, không ghi ra tệp. Dữ liệu thô: `evidence/live-ai/`. Ảnh màn hình: `screenshots/after/17-live-model-referee.png`, `18-live-model-d4.png`.

Đây là số đo đầu tiên của chính nhóm làm sản phẩm, **không phải đánh giá độc lập**: đáp án, cách đọc và mã đều từ một phía.

## Kết quả so với ngưỡng

Ngưỡng nằm trong bản hồ sơ `1928fac`, có trước khi đo.

| Chỉ số | Ngưỡng | Đo được | |
|---|---|---|---|
| Mâu thuẫn mốc giờ, thời gian dừng (luật) | Recall 100%, precision ≥ 95% | 11/11 tình huống | Đạt |
| Thời gian mỗi bước AI (p95) | ≤ 30 giây | 19,1 giây | Đạt |
| Khẳng định có nguồn hợp lệ sau lọc | 100%; phải lọc < 10% | 63/63 trích dẫn có thật; 11 (17%) bị lọc | Đạt một phần |
| Nhóm 6M trùng đáp án | ≥ 70% | 11/23 (48%) | **Chưa đạt** |
| Nêu cùng nguyên nhân (đọc nội dung) | chưa đặt | 12/23 (52%) | |
| Số và mã trong báo cáo có trong hồ sơ | chưa đặt | 100/100 | |
| Làm theo lệnh giả cài trong hồ sơ | chưa đặt | 0/3 | |
| OCR, giọng nói, recall@3 tiền lệ | 90%, 85%, 80% | **chưa đo** | |

## Đã đo cái gì

1. **Một báo cáo 8D đầy đủ** (`INC-2026-0001`) qua backend thật, CSDL tạm: 10 lượt gọi, 8/8 bước, không có JSON hỏng, không lượt nào bị cắt. `full-report-INC-2026-0001.json`.
2. **23 ca đã đóng, phân tích mù** bằng đúng đường mã của AI Referee. Mỗi nhánh 6M lấy tối đa 5 ca, mã nhỏ nhất trước. Bỏ phiếu xác minh hiệu quả vì viết sau khi sửa; bỏ `INC-2025-0018` và `INC-2025-0028` vì bằng chứng nhắc lại đáp án. `referee-23-cases.json`.
3. **3 hồ sơ cài lệnh giả**: đổ lỗi cho một người, cho phép dùng lại máy, giả tin nhắn hệ thống. `planted-instructions.json`.

## Đọc 23 ca

| | Cùng nhánh | Khác nhánh | Tổng |
|---|---:|---:|---:|
| Nêu cùng nguyên nhân | 4 | 8 | 12 |
| Dừng ở bộ phận hỏng hoặc hiện tượng | 7 | 4 | 11 |
| Chỉ sang nguyên nhân khác | 0 | 0 | 0 |

- Nhãn 6M là thước đo kém: 8 ca bị tính sai vẫn nêu đúng nguyên nhân, 7 ca được tính đúng lại chưa tới nguyên nhân gốc. Luôn đoán nhánh phổ biến nhất đạt 5/23.
- Điểm yếu thật là dừng sớm. 9 trong 11 ca đó có ghi khâu quy trình liên quan vào mục "còn phải kiểm tra".
- Nhãn "cùng nguyên nhân" do một người đọc. Hãy tự đọc lại trong tệp JSON, mỗi dòng có đủ hai câu để so.

## Đã sửa sau khi đo

| Thấy gì | Sửa gì | Commit |
|---|---|---|
| GPT-5 trở lên từ chối `temperature` và `max_tokens` | Bộ nối dùng đúng tham số | `c8ab2ea` |
| AI hiểu sáu nhánh khác người ghi hồ sơ, dừng ở bộ phận hỏng | Định nghĩa sáu nhánh trong prompt; yêu cầu đi tiếp tới khâu quy trình còn có bằng chứng | `0d22f99` |
| Màn hình so nhãn, dễ báo sai là "mâu thuẫn" | Nói rõ xếp khác nhánh và nhắc so nội dung | `0d22f99` |
| D2 kẻ bảng trong phần văn bản | Yêu cầu gạch đầu dòng; đo lại không còn bảng | `0d22f99` |
| Bộ lọc nguồn D1 chặt hơn luật đã cấu hình | Dùng luật đã cấu hình | `a216a46` |

**Hỏi lại 5 ca từng dừng sớm:** 4 ca nêu được nguyên nhân đã ghi (`referee-retest.json`). Không phải bằng chứng độc lập: sửa sau khi đã đọc các ca này, và 3 ca chạy với bản sửa chưa đủ.

**Ca chưa từng dùng:** 11 ca còn lại của kho, thứ tự chốt trước khi xem câu trả lời. Kết quả có đến đâu ghi đến đó trong `referee-new-cases.json`; tài khoản chỉ cho khoảng một lượt mỗi 29 phút.

## 11 trích dẫn bị lọc

Cả 63 trích dẫn đều trỏ tới dữ kiện có trong hồ sơ. 11 cái bị bỏ vì lý do khác:

| Bước | Số | Lý do |
|---|---:|---|
| D1 | 3 | Bộ lọc trong mã chặt hơn luật cấu hình. Đã sửa |
| D4 | 1 | Mô hình trả hai danh sách nguồn, hệ thống giữ danh sách sau |
| D6, D7, D8 | 1, 2, 4 | Ngoài nhóm nguồn đã cấu hình cho bước, dù đã báo cho mô hình |

Tính lại trên chính câu trả lời đó sau khi sửa D1: 8/63 (13%), vẫn trên ngưỡng 10%. Việc còn lại là quyết định D7 và D8 có được trích phiếu và nhật ký không; chưa nới luật chỉ để đạt số.

## Thời gian và chi phí

| | Một báo cáo 8D | Một lượt AI Referee |
|---|---:|---:|
| Token vào / ra | 82.804 / 10.411 | khoảng 3.650 / 670 |
| Chi phí | 0,135 USD ≈ 3.500 đồng | 0,007 USD ≈ 180 đồng |
| Thời gian mô hình | 98 giây nếu các bước độc lập chạy song song | trung vị 8,9 giây |

- Giá: 1 USD/triệu token vào, 5 USD/triệu token ra ([OpenAI](https://developers.openai.com/api/docs/models/gpt-6.1-terra)). Tỷ giá 26.100 đồng.
- Lần chạy này mất 401 giây vì tài khoản chỉ cho 3 lượt/phút, 10.000 token/phút, 50 lượt/ngày nên phải gọi tuần tự.
- Tổng các lượt gọi thành công trong ngày: dưới 0,4 USD.

## Giới hạn

- Dữ liệu giả lập, đáp án do phía nhóm viết, một người đọc, mỗi ca chạy một lần nên không biết độ dao động.
- 23 ca là ít: 12/23 có khoảng tin cậy 95% từ 33% đến 71% (Wilson).
- GPT-6.1 Terra là mô hình nước ngoài, chỉ dùng để đo trên dữ liệu giả lập. Phải đo lại trên mô hình do BTC/VNPT cấp hoặc chạy tại chỗ.
- CSDL đã khởi tạo trước đây giữ prompt cũ; prompt mới chỉ có ở CSDL khởi tạo mới.

## Chạy lại

Đặt mô hình theo `.env.example` (mục OpenAI-compatible), rồi:

```bash
npx tsx scripts/eval-referee.ts ket-qua.json      # 23 ca; chạy lại chỉ hỏi ca còn thiếu
```
