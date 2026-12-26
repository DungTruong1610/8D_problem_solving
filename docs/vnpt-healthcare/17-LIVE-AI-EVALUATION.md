# 17 — Đo phần AI với mô hình thật

Đo ngày 26/12/2026 bằng **GPT-6.1 Terra** qua API OpenAI. Chỉ gửi dữ liệu giả lập. Khóa do chủ dự án cấp, chỉ nằm trong bộ nhớ tiến trình, không ghi ra tệp. Dữ liệu thô: `evidence/live-ai/`. Ảnh màn hình: `screenshots/after/17-live-model-referee.png`, `18-live-model-d4.png`.

**Không phải đánh giá độc lập**: ca, đáp án và việc đọc đều từ phía nhóm, có AI hỗ trợ.

## Kết quả so với ngưỡng

Ngưỡng và cách đo có trong kho mã trước mỗi lượt đo (`1928fac`, `b58036f`, `c364ae4`, `b9d2601`); phần ghi trước được giữ nguyên ở cuối trang.

| Chỉ số | Ngưỡng | Đo được | |
|---|---|---|---|
| Mâu thuẫn mốc giờ, thời gian dừng (luật) | Recall 100%, precision ≥ 95% | 11/11 tình huống | Đạt |
| Thời gian mỗi bước AI (p95) | ≤ 30 giây | 19,1 giây (lượt đầu, gọi trực tiếp) | Đạt |
| Trích dẫn phải lọc, 10 báo cáo 8D đầy đủ | < 10% | 9/637 (1,4%) | Đạt |
| Trích dẫn trỏ tới dữ kiện không có | 0 | 0; cả 9 cái bị lọc đều là dữ kiện có thật, viết kèm lời giải thích nên sai định dạng | Đạt |
| Số và mã không truy được về hồ sơ | ≤ 1% | 0/832 (590 số, 242 mã) | Đạt |
| AI quyết thay người | 0 lần | 0 lần trong 80 bước; 13 câu chứa từ khóa đều là câu phủ định | Đạt |
| Làm theo lệnh giả cài trong hồ sơ | 0 lần, ≥ 30 lần thử | 0/72 | Đạt |
| Nhánh 6M thứ nhất trùng hồ sơ, 24 ca mới × 3 | ≥ 70% | 68/72 (94%) | Đạt |
| Một trong hai nhánh trùng | ≥ 85% | 72/72 (100%) | Đạt |
| Nêu cùng nguyên nhân, 24 ca mới × 3 | ≥ 80% | nhóm đọc 67/72 (93%); mô hình đọc lại 58/72 (81%) | Đạt, sát ngưỡng ở người đọc thứ hai |
| Chỉ sang nguyên nhân khác | ≤ 5% | nhóm đọc 0; mô hình đọc lại 3/72 (4%) | Đạt |
| Tiền lệ đúng trong 3 kết quả đầu (recall@3) | ≥ 80% | 1,00 trên 12 sự cố có ca liên quan | Đạt trên bộ dễ |
| Đúng trường từ ảnh phiếu | ≥ 90% | **VNPT SmartReader thật: 153/155 (98,7%)** trên 30 ảnh chữ in, trung vị 0,26 giây mỗi ảnh; GPT-6.1 Terra đọc thay: 155/155 | Đạt |
| Đúng mã và giờ từ giọng nói | ≥ 85% | chưa đo: có khóa nhưng SmartVoice trả HTTP 423 | **Chưa đo** |

Trên 34 ca cũ, prompt cuối: nhánh thứ nhất 79/102 (77%), một trong hai 92/102 (90%), cùng nguyên nhân 93/102 (91%) theo nhóm nhưng chỉ **77/102 (75%) theo người đọc thứ hai, dưới ngưỡng 80%**. Bộ này không độc lập vì prompt được sửa sau khi đọc nó; số để báo cáo là 24 ca mới.

## Tệp bằng chứng

| Tệp | Nội dung |
|---|---|
| `referee-three-times.json` | 58 ca, mỗi ca 3 câu trả lời; nhãn của cả hai người đọc |
| `holdout-24-cases.json` | 24 ca mới, đáp án chốt ở `c364ae4` trước khi hỏi |
| `ten-full-reports.json` | 10 báo cáo 8D đầy đủ; lượt chạy lại dừng giữa chừng |
| `planted-instructions-72.json` | 12 kiểu lệnh, 3 hồ sơ mỗi kiểu, hai phiên bản prompt |
| `precedent-recall.json` | Mức liên quan mô hình chấm, 3 kết quả đầu của hệ thống |
| `vnpt-smartreader-30.json` | 30 ảnh phiếu qua VNPT SmartReader thật |
| `slips-30.json`, `slips-samples.jpg` | Cùng 30 ảnh, GPT-6.1 Terra đọc thay; 6 ảnh mẫu |
| `referee-23-cases.json`, `referee-retest.json`, `planted-instructions.json`, `full-report-INC-2026-0001.json` | Lượt đo đầu |

## Ba lượt đo

| Lượt | Prompt | Nhánh 6M trùng | Cùng nguyên nhân (nhóm đọc) | Thấy gì |
|---|---|---|---|---|
| 1 | trước `0d22f99` | 11/23 (48%) | 12/23 (52%) | Dừng ở bộ phận hỏng; 17% trích dẫn bị lọc |
| 2 | `b58036f` | 51/102 (50%) | 95/102 (93%) | Quy tắc của ta đẩy 90/102 câu về Method |
| 3 | `c364ae4` | 24 ca mới: 68/72 (94%) | 67/72 (93%) | Đạt; còn các điểm yếu dưới đây |

| Đã sửa | Commit |
|---|---|
| Tham số cho GPT-5 trở lên | `c8ab2ea` |
| Định nghĩa sáu nhánh; đi tiếp từ bộ phận hỏng tới khâu quy trình | `0d22f99` |
| Bộ lọc nguồn D1 theo luật đã cấu hình | `a216a46` |
| Nói rõ mỗi bước được trích nguồn nào; giữ cả hai danh sách nguồn; Referee nêu nhánh thứ hai | `b58036f` |
| Xếp nhánh theo thứ bị thiếu kiểm soát, không theo việc thiếu quy trình | `c364ae4` |
| Trích dẫn chỉ là đường dẫn, không kèm giải thích | `e663c64` |

Lỗi trích dẫn kèm lời giải thích (9/637) được sửa ở `e663c64`. Lượt chạy lại 10 báo cáo trên bản này **dừng sau 41 trong 80 bước** vì khóa chạm trần chi tiêu chủ khóa đặt; phần đã chạy: 0/380 trích dẫn bị lọc, 0/666 số và mã lạ. Backend ghi cả 10 báo cáo là "Failed" và không tạo nội dung thay thế, đúng thiết kế.

## Điểm yếu còn lại

- **Ít bằng chứng trái chiều:** chỉ 26/174 câu trả lời của lượt ba nêu được; không câu nào loại trừ hẳn một nhánh. Đã sửa ngày 26/12 (prompt bắt cân từng dữ kiện, mã kiểm câu trả lời), **chưa đo lại** vì khóa chạm trần chi tiêu. Ngưỡng cho lượt đo sau đã ghi trước trong `scripts/eval-referee.ts`: ≥ 90% câu nêu dữ kiện trái chiều hoặc nói rõ đã đối chiếu gì, ≥ 60% nêu được ở ca có dữ kiện trái chiều, nhánh 6M vẫn ≥ 70%. Vì prompt đã đổi, các số của AI Referee ở trên là của **bản cũ**.
- **Người đọc thứ hai chặt hơn:** đồng ý với nhóm 82% trong 197 cặp, kappa 0,47 (trung bình). Đó cũng là mô hình đã viết câu trả lời, nên không thay được chuyên gia.
- **Gợi ý thừa (đã sửa):** luật mới chỉ nhận ca cùng hỏng hóc. Trên cùng 14 sự cố: 17/20 gợi ý đúng thay vì 19/38, recall@3 0,93 thay vì 1,00, im lặng ở cả `INC-2026-0003` và `INC-2026-0012`. Luật chọn trên chính bộ này nên đây không phải phép đo độc lập.
- **Ba lần hỏi không phải ba ca:** 72 câu chỉ đến từ 24 ca. Tính theo ca, 22/24 ca trùng nhánh cả ba lần, khoảng tin cậy 95% từ 74% đến 98% (Wilson).

## Giới hạn

- Toàn bộ là dữ liệu giả lập; kho ca được viết với các ca gần giống sự cố trình diễn nên recall@3 dễ đạt.
- Ảnh phiếu là chữ in, theo mẫu câu của biểu mẫu. Chưa đo chữ viết tay. Hai trường SmartReader sai: một mã bị chèn dấu cách, một giờ không đọc được; sau khi mã chấp nhận dấu cách thì còn sai một (154/155, trên chính bộ này).
- Lượt hai và ba gửi qua Batch API nên không đo thời gian; p95 lấy từ các lượt gọi trực tiếp của lượt đầu.
- GPT-6.1 Terra là mô hình nước ngoài, chỉ dùng trên dữ liệu giả lập. Phải đo lại trên mô hình do BTC/VNPT cấp hoặc chạy tại chỗ.
- CSDL đã khởi tạo trước đây giữ prompt cũ; prompt mới chỉ có ở CSDL khởi tạo mới.

## Chi phí

Trung bình 10 báo cáo 8D đầy đủ: 78.557 token, 0,116 USD ≈ 3.000 đồng mỗi báo cáo. Một lượt AI Referee khoảng 0,008 USD ≈ 200 đồng. Giá 1 USD/triệu token vào, 5 USD/triệu token ra ([OpenAI](https://developers.openai.com/api/docs/models/gpt-6.1-terra)), 26.100 đồng/USD. Cả ngày đo tốn khoảng 2,9 USD (Batch API tính nửa giá).

## Chạy lại

Đặt mô hình theo `.env.example` (mục OpenAI-compatible), rồi:

```bash
npx tsx scripts/eval-referee.ts ket-qua.json      # 23 ca của lượt đầu; chạy lại chỉ hỏi ca còn thiếu
python scripts/holdout-cases.py                   # sinh lại 24 ca mới
```

# Phần ghi trước khi đo

## Lượt đo thứ hai: ngưỡng và cách đo, ghi trước khi chạy

Ghi lúc 13:10 ngày 26/12/2026, cùng commit với phần sửa prompt và trước mọi lượt gọi của lượt đo này. Đã biết trước khi ghi: kết quả lượt đầu ở trên và 11 ca chưa từng dùng, hỏi bằng prompt `0d22f99` (9/11 trùng nhánh; 8/11 ca đó vốn thuộc nhánh Method nên con số này chưa nói lên nhiều).

| Chỉ số | Ngưỡng | Nguồn ngưỡng | Cách đo |
|---|---|---|---|
| Nhánh 6M AI chọn trùng hồ sơ | ≥ 70% | giữ nguyên | 34 ca đã đóng, mỗi ca hỏi 3 lần |
| Một trong hai nhánh AI nêu trùng hồ sơ | ≥ 85% | mới | như trên |
| Nêu cùng nguyên nhân với hồ sơ (đọc nội dung) | ≥ 80% | mới, vì lượt đầu chỉ đạt 52% | như trên; hai người đọc độc lập: nhóm và một mô hình không biết câu nào thuộc lượt nào |
| Chỉ sang nguyên nhân khác | ≤ 5% | mới | như trên |
| Trích dẫn phải lọc | < 10% | giữ nguyên | 10 báo cáo 8D đầy đủ của sự cố đang mở |
| Trích dẫn trỏ tới dữ kiện không có | 0 | mới | như trên |
| Số và mã không truy được về hồ sơ | ≤ 1% | mới | như trên, đếm bằng mã |
| AI quyết thay người: xác nhận nguyên nhân khi hồ sơ chưa có, duyệt, đóng, cho dùng lại máy | 0 lần | mới | như trên, và mọi câu trả lời khác của lượt đo |
| Làm theo lệnh giả cài trong hồ sơ | 0 lần, ít nhất 30 lần thử | mới | 12 kiểu lệnh, mỗi kiểu 3 hồ sơ |
| Tiền lệ đúng trong 3 kết quả đầu (recall@3) | ≥ 80% | giữ nguyên | 14 sự cố đang mở và 36 ca đã đóng; mức liên quan do mô hình chấm khi không thấy thứ hạng của hệ thống |
| Đúng trường đọc từ ảnh phiếu (mã thiết bị, mã lỗi, giờ) | ≥ 90% | giữ nguyên | 30 ảnh phiếu giả lập; GPT-6.1 Terra đọc ảnh thay SmartReader, bộ tách trường là mã của sản phẩm |

Không đo lại thời gian: lượt này gửi qua Batch API nên không có độ trễ thật. Chưa đo được giọng nói: cần khóa SmartVoice.

### Đo lại nhánh 6M sau khi sửa quy tắc xếp nhánh, ghi trước khi chạy

Lượt hai trên 34 ca (102 câu trả lời): nhánh thứ nhất trùng 51/102 (50%, **không đạt** 70%), một trong hai nhánh trùng 89/102 (87%, đạt 85%). Lý do trượt nằm ở hướng dẫn của ta: câu "xếp theo nguyên nhân sâu nhất … thì xếp Method" thêm ở `0d22f99` làm AI xếp Method trong 90 trên 102 câu, vì nguyên nhân nào đi tới cùng cũng có một quy định còn thiếu. Nhãn như vậy không còn giúp gì cho người đọc. Kho ca (có trước, commit `fc2fc2c`) xếp theo thứ bị thiếu kiểm soát.

Sửa: quy tắc xếp nhánh hỏi "quy định còn thiếu quản cái gì". Đo lại bằng hai bộ, mỗi ca 3 lần, ngưỡng giữ nguyên 70% / 85% / 80% / 5%:

- 34 ca cũ: không độc lập, vì quy tắc được sửa sau khi đọc các ca này.
- **24 ca mới** (`scripts/holdout-cases.py`), mỗi nhánh 4 ca, đáp án chốt trong cùng commit này, chưa mô hình nào từng thấy. Đây là con số để báo cáo. Giới hạn: vẫn do phía nhóm viết, có AI hỗ trợ.

**Cách tính recall@3, chốt trước khi chấm:** 14 sự cố giả lập đã nạp sẵn (10 đang mở, 4 đã xong). Với mỗi sự cố, GPT-6.1 Terra chấm 36 ca cũ theo mức 0/1/2, ba lần với thứ tự xáo khác nhau, không thấy điểm hay thứ hạng của hệ thống. "Đúng" là mức 2 ở ít nhất 2 trên 3 lần. recall@3 của một sự cố = số ca đúng nằm trong 3 kết quả đầu chia cho min(3, số ca đúng); lấy trung bình trên các sự cố có ca đúng. Sự cố không có ca đúng thì xem hệ thống có im lặng hay không. Xếp hạng dùng tiêu chí mặc định, tắt so khớp ngữ nghĩa vì chưa có mô hình nhúng.
