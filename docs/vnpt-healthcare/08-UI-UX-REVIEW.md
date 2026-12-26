# 08 — Rà soát giao diện

Người rà: chính tác nhân xây sản phẩm, bằng Playwright + Chrome trên backend thật (mock AI). Chưa có người dùng thật hay chuyên gia UX đánh giá.

## Phạm vi đã kiểm

Màn hình: đăng nhập, tổng quan, sự cố (danh sách, tạo, chi tiết), 8D (danh sách, tám bước, dòng thời gian, bằng chứng, sự cố tương tự, tổng quan; hộp điểm dừng, nhật ký, AI Referee, JSON gốc), thiết bị, kho hồ sơ đã đóng, cấu hình AI, tài khoản, người dùng, hướng dẫn, hướng dẫn nhanh.

Khổ: 1920×1080, 1366×768, 1024×768, 768×1024, 390×844. Lần crawl cuối trước commit `b8defc0`: không lỗi console, không HTTP ≥ 400, không tràn ngang toàn trang. Bảng rộng cuộn trong khung riêng.

## Ảnh

| Trước | Sau |
|---|---|
| `screenshots/before/` (bản sản xuất) | `screenshots/after/` (chụp lại 26/12 sau khi trả về giao diện gốc; `17`, `18`, `19` là ảnh lúc gọi mô hình và SmartReader thật nên giữ nguyên, còn màu của bản trước) |

Bản y tế đầu tiên dùng giao diện xanh viết mới. Ngày 26/12, theo yêu cầu của chủ dự án, giao diện trở về bố cục và màu đỏ/trắng của 8D Copilot gốc (`main`): thanh bên thu gọn được, danh sách 8D, thẻ bước, hộp thoại, hướng dẫn nhanh. Mọi tính năng y tế giữ nguyên; nhãn vẫn là tiếng Việt.

## Lỗi đã tìm và sửa khi đi thử

| Lỗi | Sửa |
|---|---|
| Trích dẫn nguồn không mở được | Bộ giải trích dẫn |
| Hiện mã kỹ thuật và giờ ISO cho người dùng | Tên đọc được, giờ địa phương bệnh viện |
| Hồ sơ đã đóng vẫn báo thiếu dữ liệu đã bổ sung | Ẩn khoảng trống đã được lấp |
| Bảng danh sách bị bóp, khó đọc | Độ rộng tối thiểu cột, cuộn trong khung |
| Tab bị cắt ở 390px (B-08) | Tab cuộn |
| Lưu một công việc rồi xóa việc khác ngay khi máy chậm làm mất việc vừa lưu | Nút khóa cho tới khi dữ liệu mới về |
| Bấm lại "Ghi cách xử lý" trong lúc tải lại báo lỗi khó hiểu | Như trên |

## Chưa làm

- Chưa kiểm bằng công cụ trợ năng (axe), trình đọc màn hình hoặc đi toàn bộ bằng bàn phím.
- Một chunk JS 776 kB (gzip 240 kB); chưa tách theo route.
- Chưa thử trên thiết bị di động thật, Firefox, Safari.
- Chuỗi tiếng Việt chủ yếu viết trực tiếp trong màn hình, chưa gom vào i18n.
