# Phỏng vấn người dùng (khoảng 10 phút)

Đối tượng: kỹ sư thiết bị y tế, kỹ thuật viên xét nghiệm, cán bộ phòng Quản lý chất lượng. Một người trả lời cũng đã có giá trị.

## Lời mở đầu (gửi Zalo hoặc nói miệng)

> "Em đang làm đề tài thi AI hỗ trợ điều tra sự cố máy xét nghiệm. Anh/chị cho em hỏi 10 phút được không ạ? Em không ghi tên người bệnh, cũng không ghi tên anh/chị."

## 5 câu bắt buộc

Hỏi về chuyện đã xảy ra, đừng hỏi "anh/chị có thích không".

1. Lần gần nhất máy xét nghiệm dừng đột xuất là khi nào? Kể từ lúc phát hiện đến lúc máy chạy lại.
2. Một tháng khoa gặp khoảng mấy lần như vậy?
3. Giờ máy dừng và chạy lại được ghi ở đâu? Đã bao giờ các nơi ghi lệch nhau chưa, lúc đó xử lý thế nào?
4. Ai viết báo cáo nguyên nhân, mất khoảng mấy giờ công, theo mẫu nào?
5. Đã có lỗi nào sửa rồi vẫn lặp lại chưa? Sau khắc phục có ai kiểm tra hiệu quả không, bằng cách nào?

## Tài liệu đã trả lời được gì

Đọc ngày 26/12/2026, chỉ tài liệu đã công bố. Đây **không phải phỏng vấn**: không ghi vào `interviews.json`.

| Câu | Tài liệu cho biết | Còn phải hỏi |
|---|---|---|
| 1. Dừng bao lâu | [BVĐK tỉnh Đồng Nai, 2016](https://tapchiyhcd.vn/index.php/yhcd/en/article/view/1484): 2/30 thiết bị chẩn đoán sửa trên 10 ngày vì chờ linh kiện nhập, còn lại dưới 5 ngày | Thời gian dừng từng lần của máy xét nghiệm |
| 2. Mấy lần mỗi tháng | [BVĐK tỉnh Bắc Giang, 2023](https://tapchiyhcd.vn/index.php/yhcd/article/download/1693/1117/1319): 81/223 sự cố được báo cáo là thiết bị y tế, gần 7 mỗi tháng toàn viện. [CDC Tiền Giang, 2022](https://tapchiyhocvietnam.vn/index.php/vmj/article/view/5105): 17/110 thiết bị chẩn đoán hỏng và đang sửa | Số lần của riêng khoa xét nghiệm |
| 3. Ghi ở đâu, có lệch không | [Biểu mẫu theo tiêu chí 2429](https://chatluongxetnghiem.com/huong-dan-ghi-chep-cac-bieu-mau-cua-ho-so-quan-ly-trang-thiet-bi-theo-2429/): sự cố ghi ở nhật ký sử dụng, lần sửa ghi ở lý lịch thiết bị. [BVĐKKV Tiểu Cần, 2020](https://jhds.edu.vn/uploads/article/4__SKPT_21_005.pdf): hồ sơ chủ yếu thiếu nhật ký vận hành | Có lệch nhau không, xử lý thế nào |
| 4. Mấy giờ công | Không tìm thấy. [BVĐK Mê Linh, 2025](https://tapchidieuduong.vn/kien-thuc-thai-do-va-thuc-trang-ve-bao-cao-su-co-y-khoa-cua-nhan-vien-y-te-benh-vien-da-khoa-me-linh-nam-2025-7086.html): 33,2% không có thời gian báo cáo, 12,5% thấy phiếu quá dài, 52,6% e ngại | Giờ công cho một báo cáo nguyên nhân |
| 5. Có lặp lại, có kiểm hiệu quả không | [BVĐKKV Tiểu Cần, 2020](https://jhds.edu.vn/uploads/article/4__SKPT_21_005.pdf): kiểm định sau sửa chữa chưa được thực hiện | Lỗi có lặp lại không, ai xác nhận đã hết |

Không thể phủ hết bệnh viện Việt Nam: phần lớn số liệu này không được công bố.

## Nếu còn thời gian

6. Lần đó mẫu và kết quả bị chậm bao lâu?
7. Khi sự cố xảy ra, anh/chị có tra lại lần trước không, tra ở đâu?
8. Nhật ký lỗi của máy có xuất ra được không (USB, phần mềm, in)?
9. Khoa có theo ISO 15189 hoặc tiêu chí 2429 không? Đoàn đánh giá hỏi gì về sự cố thiết bị?
10. Phần nào mất công nhất? Điều gì sẽ khiến anh/chị **không** dùng một công cụ như vậy?
11. Ai quyết định mua phần mềm loại này? Đơn vị từng chi khoảng bao nhiêu cho phần mềm quản lý thiết bị hoặc chất lượng?

## Câu cuối

- "Em được ghi trong hồ sơ: *một [vai trò] tại một bệnh viện [loại] cho biết…* không ạ?"
- "Nếu khoa muốn thử, anh/chị xác nhận quan tâm qua một tin nhắn được không?"

## Ghi chép

Ghi con số cụ thể (lần/tháng, giờ công) và 1–2 câu nguyên văn. Chỉ ghi điều người trả lời thật sự nói; câu nào không hỏi thì để trống.

| Người trả lời (vai trò, loại bệnh viện) | Câu | Trả lời | Đồng ý trích dẫn? |
|---|---|---|---|
| | | | |

## Đưa kết quả vào hồ sơ

Tạo `proposal/interviews.json`, mỗi người một mục, rồi chạy `python build_submission.py`. Mục 1.4 của hồ sơ và slide sẽ tự đổi từ "kế hoạch phỏng vấn" sang "kết quả phỏng vấn".

```json
[
  {
    "role_vi": "Kỹ sư thiết bị, bệnh viện tuyến tỉnh",
    "role_en": "Biomedical engineer, provincial hospital",
    "finding_vi": "…",
    "finding_en": "…"
  }
]
```
