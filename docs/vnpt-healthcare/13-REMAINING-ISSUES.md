# 13 — Vấn đề còn lại

## Chặn việc nộp hoặc triển khai

| # | Vấn đề | Ai xử lý |
|---|---|---|
| R-01 | Đã xử lý (26/12): sáu gói `@cnma/*` là mã đóng của Conarum (`UNLICENSED`); chủ dự án cho biết đã có văn bản cho phép, hồ sơ ghi như vậy (mục 6.4). Giữ sẵn văn bản để trình khi BTC hỏi. | Chủ dự án |
| R-02 | Tên đội đã điền: UIT_4Lovpe. Proposal chưa có thành viên. Chưa đăng ký, chưa nộp. | Chủ dự án |
| R-03 | Đã xử lý (26/12): mỗi người một tài khoản, khóa API mã hóa, quản trị theo email. Trước khi đưa lên địa chỉ công khai: đặt `APP_ENCRYPTION_KEY`, `ADMIN_EMAILS`, chạy HTTPS, quyết định có giữ tài khoản dùng thử không. Gói Render miễn phí không có ổ đĩa bền nên **mất tài khoản sau mỗi lần máy ngủ hoặc triển khai lại**. | Trước khi triển khai |

## Chưa kiểm chứng

- VNPT SmartVoice: mọi lượt gọi trả 423 (vượt mức xử lý cho phép), chưa rõ nguyên nhân. SmartReader đã gọi thật với chữ in, chưa thử chữ viết tay. SmartBot: chưa tích hợp.
- Chất lượng AI trên hồ sơ thật và với mô hình trong nước; embedding. Đo trên dữ liệu giả lập đạt 13/14 ngưỡng (`17-LIVE-AI-EVALUATION.md`), nhưng đáp án do phía nhóm viết. Giọng nói chưa đo.
- Đăng nhập Google tới bước cuối với một Gmail thật: Client ID thật đã được Google chấp nhận và cửa sổ đăng nhập mở đúng, nhưng chỉ chủ tài khoản mới đăng nhập được.
- Khóa thật của từng nhà cung cấp trong danh sách: luồng gọi mới thử với dịch vụ giả; chỉ OpenAI đã từng chạy thật.
- PostgreSQL, SAP BTP, triển khai bất kỳ.
- Chuyên gia thiết bị y tế/xét nghiệm đánh giá quy trình và dữ liệu giả lập.

## Giới hạn đã biết

- Bộ lọc đầu ra AI và luật vượt thẩm quyền dựa trên mẫu câu tiếng Việt; diễn đạt khác có thể lọt.
- AI đôi khi dừng ở bộ phận hỏng: 5–11 trong 72 câu trên 24 ca mới, tùy người đọc.
- AI Referee ít nêu bằng chứng trái chiều (26/174 câu ở lượt đo ba). Đã sửa: prompt bắt xét đủ sáu nhánh và cân từng dữ kiện trái chiều, mã kiểm và hỏi lại một lần nếu thiếu. Một ca thật ngày 26/12 (INC-2026-0001, GPT-6.1 Terra) đã nêu một bằng chứng trái chiều và loại trừ một nhánh; **chưa đo lại trên cả bộ**, ngưỡng ghi sẵn trong `scripts/eval-referee.ts`.
- Tiền lệ: đã sửa để chỉ gợi ý ca cùng hỏng hóc. Trên 14 sự cố đã chấm: 17/20 gợi ý đúng (trước là 19/38), recall@3 0,93 (trước là 1,00), im lặng đúng ở cả hai sự cố không có ca liên quan. Luật được chọn trên chính bộ này nên cần bộ mới để đo độc lập.
- 10 báo cáo đầy đủ được đo ở `b58036f`; bản cuối `e663c64` mới chạy lại 41/80 bước vì khóa chạm trần chi tiêu.
- Không có quên mật khẩu qua email: quản trị đặt lại ở trang Người dùng. Không xác minh email khi đăng ký bằng mật khẩu.
- Ai tự gắn khóa thì tự trả phí; hệ thống không đặt trần chi tiêu.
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
