# 10 — Bảng điểm mô phỏng

**Đây là ước lượng của chính tác nhân xây sản phẩm, không phải giám khảo và không độc lập.** "Trước" là bản sản xuất nếu đem nộp cho đề y tế.

## Vòng 1 (ngưỡng vào Top 20: từ 70)

| Tiêu chí (tối đa) | Trước | Sau | Bằng chứng | Điểm yếu | Cách nâng |
|---|---:|---:|---|---|---|
| Phù hợp đề bài (20) | 4 | 17 | Use case vận hành bệnh viện chạy đủ D1–D8, ba kịch bản (07) | Chỉ một loại sự cố | Phỏng vấn phòng VT-TBYT |
| Giá trị, tiềm năng (15) | 4 | 9 | Bối cảnh chất lượng xét nghiệm trong proposal | Chưa có người dùng, chưa đo thời gian tiết kiệm | Đo với 2–3 kỹ sư trên ca giả lập |
| Đổi mới (15) | 6 | 9 | Đối chiếu nguồn mâu thuẫn, chặn duyệt, AI Referee mù | Chưa so sánh sản phẩm, chưa chứng minh khác biệt ≥ 30% | Bảng so sánh có nguồn |
| Phương pháp AI (25) | 14 | 14 | Truy hồi giải thích được, bộ lọc đầu ra, người quyết định (04) | Chỉ chạy mock; chưa đo chất lượng | Chạy mô hình thật trên bộ ca có đáp án |
| Thiết kế, kiến trúc (15) | 9 | 12 | 02, 03, cổng ở server, test | SQLite, xác thực demo | Sơ đồ triển khai tại bệnh viện |
| Khả thi, rủi ro (10) | 4 | 6 | 13 | Giấy phép `@cnma`, khóa VNPT | Xin văn bản, xin khóa |
| **Tổng (100)** | **41** | **67** | | | |

Ước lượng 60–70: **chưa chắc qua ngưỡng 70**. Vòng 1 chấm trên proposal; điểm thật tùy cách proposal trình bày.

### Sau khi viết lại proposal (26/12, `proposal/build_submission.py`)

| Tiêu chí (tối đa) | Tự chấm | Còn thiếu |
|---|---:|---|
| Phù hợp đề bài (20) | 16 | Chưa phỏng vấn người dùng |
| Giá trị, tiềm năng (15) | 11 | Chưa có số đo tác động |
| Đổi mới (15) | 11 | So sánh dựa trên trang công khai; chưa có giá |
| Phương pháp AI (25) | 18 | Chưa đo với mô hình thật |
| Thiết kế, kiến trúc (15) | 12 | Triển khai mới là kế hoạch |
| Khả thi, rủi ro (10) | 7 | `@cnma`, khóa VNPT |
| **Tổng (100)** | **75** | |

Khoảng hợp lý 70–80, vẫn do chính người viết chấm. Đạt 70 chưa chắc vào Top 20 nếu nhiều đội vượt ngưỡng. Kế hoạch vòng 2 ở `15-ROUND2-PLAN.md`.

## Vòng 2

| Tiêu chí (tối đa) | Trước | Sau | Bằng chứng | Điểm yếu | Cách nâng |
|---|---:|---:|---|---|---|
| Năng lực AI (25) | 8 | 10 | Bộ nối VNPT, chế độ rõ ràng, lọc đầu ra | VNPT chưa gọi thật; chưa đo chất lượng | Khóa VNPT, bộ đánh giá |
| Hoàn thiện MVP (30) | 12 | 22 | 127+ E2E, demo trên trình duyệt | OCR/giọng nói mock | Chạy dịch vụ thật |
| Triển khai, mở rộng (20) | 8 | 6 | Build đạt | Chưa có đường triển khai cho bản y tế | SSO, PostgreSQL, đóng gói |
| Tiếp cận thị trường (25) | 3 | 8 | Đối tượng xác định | Chưa có bệnh viện thí điểm, chưa kiểm giá | Thư quan tâm, mô hình giá |
| **Tổng (100)** | **31** | **46** | | | |

"Triển khai" giảm so với trước vì cấu hình Vercel/Render của bản cũ đã bị gỡ khỏi bản y tế và chưa có gì thay.
