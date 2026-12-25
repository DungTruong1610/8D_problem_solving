# 08 — Rà soát giao diện

Người rà: chính tác nhân xây sản phẩm, bằng Playwright + Chrome trên backend thật (mock AI). Chưa có người dùng thật hay chuyên gia UX đánh giá.

## Phạm vi đã kiểm

Màn hình: đăng nhập, tổng quan, sự cố (danh sách, tạo, chi tiết), 8D (danh sách, tổng quan, dòng thời gian, D4, sự cố tương tự, điểm dừng, nhật ký), kho tri thức, thiết bị, cấu hình AI, hướng dẫn.

Khổ: 1920×1080, 1366×768, 1024×768, 768×1024, 390×844. Lần crawl cuối trước commit `b8defc0`: không lỗi console, không HTTP ≥ 400, không tràn ngang toàn trang. Bảng rộng cuộn trong khung riêng.

## Ảnh

| Trước | Sau |
|---|---|
| `screenshots/before/` (bản sản xuất) | `screenshots/after/` (chụp ở `492e320`) |

Sau `492e320` giao diện chỉ đổi: nhãn mẫu JSON, mã sự cố trong phần xem trước, câu giải thích ở hộp "Phân tích lại", ô kế hoạch bị khóa ở bước đã duyệt.

## Lỗi đã tìm và sửa khi đi thử

| Lỗi | Sửa |
|---|---|
| Trích dẫn nguồn không mở được | Bộ giải trích dẫn |
| Hiện mã kỹ thuật và giờ ISO cho người dùng | Tên đọc được, giờ địa phương bệnh viện |
| Hồ sơ đã đóng vẫn báo thiếu dữ liệu đã bổ sung | Ẩn khoảng trống đã được lấp |
| Bảng danh sách bị bóp, khó đọc | Độ rộng tối thiểu cột, cuộn trong khung |
| Tab bị cắt ở 390px (B-08) | Tab cuộn |

## Chưa làm

- Chưa kiểm bằng công cụ trợ năng (axe), trình đọc màn hình hoặc đi toàn bộ bằng bàn phím.
- Một chunk JS 776 kB (gzip 240 kB); chưa tách theo route.
- Chưa thử trên thiết bị di động thật, Firefox, Safari.
- Chuỗi tiếng Việt chủ yếu viết trực tiếp trong màn hình, chưa gom vào i18n.
