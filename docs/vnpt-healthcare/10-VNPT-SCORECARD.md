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

### Sau bản hồ sơ thứ hai (26/12, `proposal/content.py` + `build_submission.py`)

Thêm: bảng đối chiếu tiêu chí, quy định và nghiên cứu có nguồn, sơ đồ trước/sau, kiến trúc AI và hệ thống, quy trình và rào chắn, một ca mẫu, kế hoạch đánh giá có ngưỡng, TAM/SAM/SOM, mô hình kinh doanh, ma trận rủi ro, khai báo giấy phép.

| Tiêu chí (tối đa) | Tự chấm | Cần gì để lên cao hơn |
|---|---:|---|
| Phù hợp đề bài (20) | 16 | Phỏng vấn người dùng thật (`16-INTERVIEW-GUIDE.md`) |
| Giá trị, tiềm năng (15) | 11 | Số đo thời gian tiết kiệm; giá được người mua xác nhận |
| Đổi mới (15) | 12 | Dùng thử giải pháp đối chiếu thay vì chỉ đọc trang công khai |
| Phương pháp AI (25) | 19 | Số đo với mô hình thật |
| Thiết kế, kiến trúc (15) | 13 | Gói triển khai chạy được |
| Khả thi, rủi ro (10) | 8 | Gọi được API thật |
| **Tổng (100)** | **79** | |

Khoảng hợp lý 72–85. **Chưa đạt mục tiêu 90–95**: phần còn thiếu là bằng chứng từ bên ngoài (người dùng, mô hình thật), viết thêm không bù được.

### Sau khi đo với mô hình thật và đọc tài liệu của bệnh viện Việt Nam (26/12, `17-LIVE-AI-EVALUATION.md`)

| Tiêu chí (tối đa) | Tự chấm | Vì sao | Cần gì để lên cao hơn |
|---|---:|---|---|
| Phù hợp đề bài (20) | 17 | Số liệu đã công bố của năm bệnh viện Việt Nam trả lời một phần năm câu hỏi chính | Phỏng vấn người dùng thật |
| Giá trị, tiềm năng (15) | 11 | Có chi phí mô hình đo được, chưa có thời gian tiết kiệm | Số đo tác động; giá được người mua xác nhận |
| Đổi mới (15) | 12 | Không đổi | Dùng thử giải pháp đối chiếu |
| Phương pháp AI (25) | 21 | Có số đo so với ngưỡng đặt trước, nêu cả chỉ số chưa đạt và việc đã sửa | Đo trên mô hình BTC cấp, đáp án do người ngoài viết |
| Thiết kế, kiến trúc (15) | 13 | Không đổi | Gói triển khai chạy được |
| Khả thi, rủi ro (10) | 8 | Không đổi | Gọi được API VNPT |
| **Tổng (100)** | **82** | | |

Khoảng hợp lý 75–87, vẫn do chính bên làm chấm. **Mục tiêu 90–95 chưa đạt được bằng cách viết thêm**: còn thiếu người dùng thật và số đo tác động.

### Bản nộp (26/12, sau ba lượt đo và đợt tìm nguồn 2021–2026)

| Tiêu chí (tối đa) | Tự chấm | Vì sao | Cần gì để lên cao hơn |
|---|---:|---|---|
| Phù hợp đề bài (20) | 17 | Tám bệnh viện Việt Nam có số liệu; vẫn chưa hỏi ai | Phỏng vấn người dùng thật |
| Giá trị, tiềm năng (15) | 12 | Có mốc tham chiếu về thời gian điều tra, chưa có số đo của nhóm | Số đo tác động; giá được người mua xác nhận |
| Đổi mới (15) | 12 | Không đổi | Dùng thử giải pháp đối chiếu |
| Phương pháp AI (25) | 23 | 13/14 chỉ số đạt ngưỡng đặt trước, có 24 ca mới, SmartReader đo bằng dịch vụ thật; đáp án vẫn do phía nhóm viết | Đo trên mô hình BTC cấp, đáp án do người ngoài viết |
| Thiết kế, kiến trúc (15) | 13 | Không đổi | Gói triển khai chạy được |
| Khả thi, rủi ro (10) | 9 | Đã gọi thật SmartReader | SmartVoice chạy được; giấy phép nền tảng |
| **Tổng (100)** | **86** | | |

Khoảng hợp lý 78–90, vẫn do chính bên làm chấm. **90–95 chưa đạt**: phần còn thiếu nằm ở phỏng vấn và số đo tác động, không nằm ở câu chữ.

## Vòng 2

| Tiêu chí (tối đa) | Trước | Sau | Bằng chứng | Điểm yếu | Cách nâng |
|---|---:|---:|---|---|---|
| Năng lực AI (25) | 8 | 12 | Bộ nối VNPT, chế độ rõ ràng, lọc đầu ra; ba lượt đo với mô hình thật (17) | SmartVoice chưa chạy được; đáp án do phía nhóm viết | Gỡ lỗi SmartVoice, đo lại trên mô hình được cấp |
| Hoàn thiện MVP (30) | 12 | 22 | 127+ E2E, demo trên trình duyệt | Giọng nói còn mock | Chạy SmartVoice thật |
| Triển khai, mở rộng (20) | 8 | 6 | Build đạt | Chưa có đường triển khai cho bản y tế | SSO, PostgreSQL, đóng gói |
| Tiếp cận thị trường (25) | 3 | 8 | Đối tượng xác định | Chưa có bệnh viện thí điểm, chưa kiểm giá | Thư quan tâm, mô hình giá |
| **Tổng (100)** | **31** | **48** | | | |

"Triển khai" giảm so với trước vì cấu hình Vercel/Render của bản cũ đã bị gỡ khỏi bản y tế và chưa có gì thay.
