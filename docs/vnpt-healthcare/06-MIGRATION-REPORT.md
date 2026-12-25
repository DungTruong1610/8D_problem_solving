# 06 — Báo cáo chuyển đổi

Từ "8D Copilot" (chất lượng sản xuất) sang "8D Healthcare Copilot" (điều tra sự cố vận hành bệnh viện). Làm trên nhánh `claude/8d-healthcare-vnpt`; `main` không đổi.

Quy mô ở commit `492e320`: 692 tệp thay đổi, thêm 28.789 dòng, xóa 131.324 dòng (phần lớn là dữ liệu mẫu và màn hình sản xuất). Xem số hiện tại: `git diff --shortstat main...HEAD`.

## Ánh xạ khái niệm

| Sản xuất | Y tế |
|---|---|
| Defect notification | Sự cố (`Incidents`) |
| Vật tư, lô, inspection lot | Thiết bị, khoa/phòng, số đo kiểm tra |
| Kết quả kiểm lô | Nguồn (biên bản, nhật ký) và quan sát có nguồn |
| CoPQ, Q1/Q2/Q3 | Mức độ vận hành, thời gian ngừng, số mẫu bị ảnh hưởng |
| Xử lý lô, báo khách hàng | Biện pháp tạm thời; không đưa thiết bị lại vào dùng |
| Danh mục mã lỗi sản xuất | Danh mục loại sự cố và mã lỗi thiết bị |

## Đã bỏ

| Phần | Lý do |
|---|---|
| Engine Knowledge Graph | Chỉ chạy trên SAP HANA; bản SQLite báo "đang hoạt động" là sai |
| Harness `/api/verify/*`, màn verify/judge | Không cần đăng nhập, đọc được DB |
| Benchmark ngoại tuyến và test đi kèm | Dựa trên dữ liệu sản xuất |
| Màn master-data, workflow, object-schema, walkthrough, trình sửa prompt theo layout | Thiết kế cho mô hình cũ; thay bằng màn mới gọn hơn |
| `mock-data/`, `db/src/` (artifact HANA), `ProresolveService`, `SampleEntity` | Dữ liệu và mã mẫu |
| Rewrite Vercel trỏ tới backend sản xuất trên Render | Tránh bản y tế gọi nhầm backend cũ |

Đây là mất chức năng so với bản sản xuất. Cần lại phần nào thì lấy từ `main`.

## Còn sót từ bản cũ (chưa dọn)

`docs/` (ngoài `vnpt-healthcare/`), `docs_sprint2/`, `presentation/`, `render.yaml`, `packages/@cnma/*`, tên kỹ thuật `cnma.proresolve`, tệp `db.sqlite` của bản sản xuất (được theo dõi trong git, bản y tế không dùng).

## Dữ liệu

Không chuyển dữ liệu. Bản y tế dùng `db.healthcare.sqlite` mới. Quay lại bản sản xuất = dùng `main`.
