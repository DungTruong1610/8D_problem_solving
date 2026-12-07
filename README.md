# 8D Copilot · SE215

Nhánh SE215-main dùng giao diện React, dịch vụ SAP CAP và cấu trúc báo cáo D1–D8 của dự án 8D gốc. Dữ liệu của nhánh mô phỏng sự cố tại chuỗi bán lẻ bánh Trung thu. Ca chính CA-1039 theo dõi phản ánh bánh nướng thập cẩm có đốm mốc trước hạn tại ba điểm bán.

## Chạy localhost

Dùng Node.js 22.20.0, mở terminal tại thư mục gốc của worktree SE215 và chạy:

```powershell
npm ci --legacy-peer-deps
npm ci --prefix app/8D_hackathon_ui --legacy-peer-deps
npm run dev
```

Mở [8D Reports](http://localhost:5545/#/8d) và chọn **Open sample case** để mở [CA-1039](http://localhost:5545/#/8d/CA-1039). Dữ liệu demo gồm 10 báo cáo với 8 bước cho mỗi báo cáo. [Hướng dẫn DB](RUNNING-LOCAL.md).
