# Chạy hai phiên bản trên cùng máy

| Worktree | Giao diện | CAP API | DB SQLite (tính từ thư mục gốc từng worktree) |
|---|---|---|---|
| main · sản xuất | http://localhost:5544 | http://localhost:4008 | db.sqlite |
| SE215-main · bán lẻ | http://localhost:5545 | http://localhost:4015 | retail/cap-se215.sqlite |

Chạy `npm run dev` trong worktree muốn mở. Cài dependencies theo [README](README.md) lần đầu. Giữ mỗi tiến trình trong terminal riêng. Tệp SQLite của bản SE215 được tạo từ các CSV của nhánh nếu chưa tồn tại. Các lần khởi động sau tiếp tục dùng cùng DB, bao gồm các quyết định người dùng đã lưu. Không cần chép DB từ main. Có thể dùng chế độ AI mô phỏng mặc định của dự án.

- `npm run deploy:sqlite` khởi tạo DB bán lẻ nếu thiếu.
- `npm run seed:sqlite` nạp cấu hình và tiền lệ bán lẻ.
- Nguồn cho 10 ca là `retail/cases.json`. Sau khi sửa dữ liệu nguồn để phát hành cho DB mới, chạy `npx tsx retail/generate-seeds.ts` và `npm run bundle:library` để tạo CSV CAP, tệp nhập mẫu và kho tiền lệ.
- API OData của giao diện: `http://localhost:5545/api/cnma/EIGHTD_SRV/Reports`. CA-1039 mở ở D4. CA-1031 là ca đã đóng để tra tiền lệ.
- Trang hướng dẫn và các fixture kiểm thử kỹ thuật kế thừa từ dự án gốc. Chúng tách khỏi danh sách báo cáo demo trong DB.
