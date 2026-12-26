# 13 — Vấn đề còn lại

## Chặn việc nộp hoặc triển khai

| # | Vấn đề | Ai xử lý |
|---|---|---|
| R-01 | Đã xử lý (26/12): sáu gói `@cnma/*` là mã đóng của Conarum (`UNLICENSED`); chủ dự án cho biết đã có văn bản cho phép, hồ sơ ghi như vậy (mục 6.4). Giữ sẵn văn bản để trình khi BTC hỏi. | Chủ dự án |
| R-02 | Proposal chưa có tên đội, thành viên. Chưa đăng ký, chưa nộp. | Chủ dự án |
| R-03 | Xác thực là `mocked` với mật khẩu `demo`; `render.yaml` cũng vậy. **Không đưa lên địa chỉ công khai.** | Trước khi triển khai |

## Chưa kiểm chứng

- VNPT SmartReader, SmartVoice: chưa gọi thật. SmartBot: chưa tích hợp.
- Chất lượng AI trên hồ sơ thật và với mô hình trong nước; embedding. Lần đo đầu trên dữ liệu giả lập ở `17-LIVE-AI-EVALUATION.md`: nhóm 6M trùng 48% (ngưỡng 70%), phải lọc 17% trích dẫn (ngưỡng 10%).
- PostgreSQL, SAP BTP, triển khai bất kỳ.
- Cài từ bản clone sạch.
- Chuyên gia thiết bị y tế/xét nghiệm đánh giá quy trình và dữ liệu giả lập.

## Giới hạn đã biết

- Bộ lọc đầu ra AI và luật vượt thẩm quyền dựa trên mẫu câu tiếng Việt; diễn đạt khác có thể lọt.
- AI hay dừng ở bộ phận hỏng thay vì khâu quy trình phía sau (11/23 ca khi đo). Prompt đã sửa, chưa đủ ca mới để kết luận.
- D7 và D8 không được trích phiếu và nhật ký theo luật cấu hình, dù mô hình trích đúng dữ kiện có thật; cần người phụ trách chất lượng quyết định luật.
- Khi mô hình trả lỗi 429 hoặc hết thời gian, `eightDAnalyzer.ts` coi như bị từ chối schema và gọi lại ngay với khung phẳng, tốn thêm một lượt lúc đang bị giới hạn.
- CSDL đã khởi tạo giữ prompt cũ của các bước; prompt mới chỉ có ở CSDL khởi tạo mới.
- Trước khi mở 8D, sửa một số đo không mâu thuẫn không lưu lịch sử giá trị cũ (chỉ có người và giờ sửa cuối).
- Sự cố đã có 8D không sửa được dữ kiện ngoài mốc thời gian.
- Phân tích lại giữ việc người đã ghi nhưng thay phần văn bản; không chạy được khi còn bước đã duyệt.
- Xóa hồ sơ bởi `admin` không để lại nhật ký riêng.
- Ghi qua đường dẫn của dịch vụ identity chưa được thử.
- Một kết nối CSDL SQLite: không phù hợp nhiều người dùng đồng thời.
- Giao diện: `npm audit` còn 2 lỗ hổng (`xlsx` mức cao, chưa có bản vá, chỉ dùng để ghi tệp xuất; `i18next` mức vừa, cần nâng phá tương thích). Công cụ phát triển còn `tar`.
- Chuỗi JS 776 kB; chưa kiểm trợ năng.
- Tài liệu và cấu hình của bản sản xuất còn nằm trong nhánh (xem 06).
