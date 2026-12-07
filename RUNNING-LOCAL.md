# Chạy bản SE215 trên máy

## Khởi động

Tại thư mục gốc của nhánh `SE215-main`, dùng Node.js 22.20.0 và cài frontend một lần:

```powershell
npm ci --prefix app/8D_hackathon_ui --legacy-peer-deps
npm run dev
```

Truy cập [8D Retail Copilot](http://127.0.0.1:5544/). `npm start`, `npm run dev:local` và `.\start-dev.ps1` cũng mở bản retail. Cổng 5544 phải trống. Ứng dụng dùng SQLite tích hợp trong Node và chạy được mà không cần khoá AI hoặc máy chủ SAP.

## Dữ liệu và kiểm chứng

- `retail/cases.json` là bộ dữ liệu phát hành cùng nhánh. `retail/se215.sqlite` là DB cục bộ được tạo khi chạy. Có thể tạo DB trước bằng `npm run seed:sqlite`. Chạy lại chỉ thêm mã ca còn thiếu.
- API đọc danh sách tại `/api/retail/cases`. Nhật ký theo ca nằm ở `/api/retail/cases/CA-1039/reviews`. Quyết định và bước mới được ghi trong cùng giao dịch SQLite.
- Muốn chạy thử trên DB riêng, đặt biến môi trường `SE215_DB_PATH` thành đường dẫn tệp SQLite mới trước khi khởi động. Các tệp DB sản xuất mô phỏng của dự án đời trước không được dùng trong luồng retail.
- Chạy `npm run test:retail` để kiểm tra seed, chuyển bước, tình huống D6 không đạt và lưu lại sau khi mở DB lần nữa. Chạy `npm run build` rồi `npm run preview --prefix app/8D_hackathon_ui` để xem bản build có API cục bộ.
