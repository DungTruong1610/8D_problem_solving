# 11 — Audit cuối: tìm, sửa, kiểm lại

## Phát hiện ở bản gốc (00)

| ID | Mức | Kết quả ở bản y tế | Bằng chứng |
|---|---|---|---|
| B-01 mọi người là admin | P0 | Đăng nhập theo vai trò, server kiểm | E2E `Reporter cannot approve` |
| B-02 `/api/verify` không auth | P1 | Đã bỏ | E2E 404 |
| B-03 CORS mọi origin | P1 | Danh sách cho phép | E2E origin lạ |
| B-04 Node 24 | P1 | Ghi rõ Node 22 | 12 |
| B-05 đơn vị lặp | P2 | Dữ liệu mới tách giá trị và đơn vị | `validate.mjs` |
| B-06 báo engine graph | P2 | Đã bỏ | 06 |
| B-07 hồ sơ đóng trước khi có luật | P2 | Dữ liệu mới đi qua đúng cổng | E2E D8 |
| B-08 tab cắt ở 390px | P2 | Đã sửa | ảnh `after/` |
| B-09 chunk 6 MB | P2 | 776 kB | `evidence/build-ui.txt` |
| B-10 phụ thuộc có lỗ hổng | P2 | Backend 0; UI còn 2 | `evidence/audit-*.txt` |
| B-11 mã giữ chỗ | P3 | Đã bỏ cùng danh mục cũ | |

## Phát hiện khi đi thử trên trình duyệt

Trích dẫn không giải được; D4 duyệt được khi chưa ai đánh dấu nguyên nhân; D1 duyệt được không có trưởng nhóm; mã và giờ thô trên màn hình; sự cố vẫn "Đang xử lý" sau khi đóng hồ sơ; bảng bị bóp. Đã sửa (`d50f7bc`, `d8ef28d`, `b8defc0`).

## Review độc lập

Người review là một tác nhân riêng, không viết mã, chạy backend riêng.

### Vòng 1: 11 phát hiện → sửa ở `8c49ac0`

P0: thay được tệp bằng chứng của hồ sơ đã đóng. P1: JSON dán vào giải quyết được mâu thuẫn; giả mạo phê duyệt bảo trì; tệp đính kèm tự khai; sửa task D5 đã duyệt; Reporter sửa sự cố đã hoàn tất; phân tích lại xóa phê duyệt; tải tệp > 100 KB lỗi 413. P2: sửa được kho tiền lệ; duyệt lại D8 đổi ngày đóng. P3: sót dịch vụ mẫu.

### Kiểm lại lần 1: 7 đóng, 4 còn hở, thêm lỗi mới → sửa ở `0de5174`

- **P0 mới** (có từ trước, review đầu cũng sót): ghi qua `IncidentSources(x)/incident` bỏ qua mọi luật sự cố, có thể làm mất sự cố.
- Kế hoạch bảo trì gửi dạng chuỗi và danh sách việc gửi `null` vẫn lọt; sửa trước 8D xóa được số đo mâu thuẫn; phân tích lại xóa kết quả hiệu quả.
- Tải tệp bị treo chặn người khác đọc; tệp bị từ chối vẫn đánh dấu việc xong; màn D6 cho sửa ô mà server từ chối.

### Kiểm lại lần 2: còn 2 chỗ lách → sửa ở `8eef319`

P1: thêm giá trị không đọc được hoặc bỏ múi giờ rồi xóa số đo. P3: mã việc trùng sau khi chuẩn hóa.

**Bản sửa `8eef319` chỉ được kiểm bằng unit test của chính tác giả, chưa qua người review.**

## Kiểm rằng test bắt được lỗi

Tạm gỡ ba bản sửa (đường dẫn liên kết, thứ tự đọc tệp, giữ số đo): E2E đỏ 5 kiểm tra đúng ở ba chỗ đó; khôi phục thì xanh.

## Kết luận

Không còn P0/P1 đã biết. Hai vòng review đều tìm thấy đường ghi mà lần trước bỏ sót, nên **không nên coi phần phân quyền đã kín**: trước khi dùng thật cần kiểm thử xâm nhập với xác thực thật.
