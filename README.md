# 8D Retail Copilot · SE215

Ứng dụng localhost cho đồ án Giao tiếp người–máy. Cửa hàng trưởng và nhóm chất lượng chuỗi cùng xử lý sự cố bánh Trung thu từ D1 đến D8. Tất cả dữ kiện là dữ liệu mô phỏng.

## Chạy demo

Dùng Node.js 22.20.0 theo `.node-version`. Từ thư mục gốc của nhánh `SE215-main`, chạy:

```powershell
npm ci --prefix app/8D_hackathon_ui --legacy-peer-deps
npm run dev
```

Mở [danh sách hồ sơ](http://127.0.0.1:5544) hoặc [ca bánh mốc CA-1039](http://127.0.0.1:5544/#CA-1039). Ứng dụng React và API dùng chung cổng. SQLite tự khởi tạo lần đầu. Xem [hướng dẫn chạy và kiểm tra](RUNNING-LOCAL.md).

## Ca demo chính

Khách phản ánh bánh nướng thập cẩm lô L-2408-17 có đốm mốc trước hạn. Hồ sơ mở ở D4, sau bước khoanh vùng. Người đánh giá đối chiếu phiếu phản ánh, đường đi của lô, nhật ký độ ẩm và tình trạng thiết bị, ghi căn cứ rồi xác nhận hoặc yêu cầu bổ sung. Khi kiểm chứng D6 không đạt, hồ sơ quay về D5. Nhật ký và trạng thái được lưu qua các lần mở lại ứng dụng.

Danh sách còn có ca nhãn dị ứng, vận chuyển, giá, tồn kho mùa vụ, thay đổi nguyên liệu nhà cung cấp, chuỗi lạnh, POS, đơn nhận tại quầy và vệ sinh kho. Có thể lọc theo nhóm, trạng thái, mã lô hoặc điểm bán. Hướng điều tra từng bước được soạn sẵn cho các ca demo. Tên người đánh giá là thông tin người dùng nhập trong phiên trình diễn cục bộ.
