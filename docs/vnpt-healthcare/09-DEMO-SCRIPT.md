# 09 — Kịch bản demo (10 phút)

Trước khi diễn: tạo lại DB, khởi động, rồi `npm run seed:demo` (xem 12). Mỗi lần diễn nên bắt đầu từ DB mới.

Người diễn chọn vai trò ở cột **Dùng thử** của trang đăng nhập: Người báo sự cố (`reporter`), Kỹ sư thiết bị (`engineer`), Quản lý chất lượng (`quality`), Lãnh đạo phê duyệt (`manager`). Bốn vai trò này luôn là MOCK. Muốn hiện **LIVE** thì đăng nhập bằng email quản trị trong `.env`.

Nói ngay từ đầu: dữ liệu giả lập; AI và VNPT mặc định ở chế độ **MOCK** (nhãn hiện trên màn hình). Có khóa VNPT trong `.env` thì đọc phiếu hiện **LIVE**; access token SmartReader hết hạn sau khoảng một ngày, nên lấy lại và thử một phiếu ngay trước khi diễn. Đừng diễn phần giọng nói ở chế độ live khi SmartVoice còn trả 423.

## A — Một sự cố từ đầu đến đóng hồ sơ (5 phút)

1. `engineer` → **Dữ liệu gốc** → **Sự cố** → INC-2026-0001 (LAB-A01). Chỉ hai nguồn và các mốc giờ.
2. Mở 8D. Tab **Dòng thời gian**: ngừng 08:05, khôi phục 08:47, **42 phút** do mã tính; mỗi mốc bấm ra nguồn.
3. Tab **Sự cố tương tự**: chỉ ra vì sao khớp (mã lỗi, loại thiết bị) và hồ sơ đang xét không nằm trong đó.
4. **D1**: chốt trưởng nhóm. `quality` đăng nhập, duyệt D1–D3 (thử duyệt D4 trước D3 để thấy bị chặn).
5. **D4**: bấm **AI Referee** để xem ý kiến riêng; người đánh dấu nguyên nhân rồi mới duyệt được.
6. **D5/D6**: giao việc; D6 bị chặn khi chưa có bằng chứng PDF và chưa ghi hiệu quả. Tải PDF, ghi "hiệu quả".
7. **D7**, rồi `manager` duyệt **D8**. Sự cố chuyển "Hoàn tất", hồ sơ vào **Dữ liệu gốc → Kho hồ sơ đã đóng**. Bấm **Nhật ký** ở đầu hồ sơ, rồi **Xuất Excel**.
8. Nói rõ: đóng hồ sơ không phải cho phép máy chạy lại.

## B — Hai nguồn mâu thuẫn (3 phút)

1. INC-2026-0002: biên bản ghi 08:15, nhật ký ghi 08:05. Hệ thống hiện cả hai, không tự chọn, thời gian ngừng để trống.
2. Thử duyệt D4: bị chặn. Ghi chú không gỡ được.
3. `engineer` → **Dòng thời gian** → chọn 08:05 là giờ ngừng, đổi 08:15 thành giờ báo, nhập căn cứ.
4. Thời gian ngừng tính lại 42 phút; lịch sử quyết định còn nguyên; D2 trở đi phải duyệt lại.

## C — Thiết bị mới, thiếu bằng chứng (2 phút)

1. INC-2026-0003 (MIC-ID01). **Sự cố tương tự**: "Không có tiền lệ đủ điều kiện", kèm lý do.
2. **D4 → AI Referee**: chưa đủ bằng chứng. D4 không duyệt được; nút **Điểm dừng** nói còn thiếu gì.

## Nếu có thời gian

`reporter` → ghi sự cố mới bằng ảnh phiếu chữ in (SmartReader thật nếu có khóa, nếu không là mock): xem trước, người dùng xác nhận rồi mới lưu.

## Câu hỏi khó, trả lời thẳng

| Câu hỏi | Trả lời |
|---|---|
| VNPT chạy thật chưa? | SmartReader rồi: 153/155 trường đúng trên 30 phiếu giả lập chữ in. SmartVoice có khóa nhưng dịch vụ trả lỗi 423. SmartBot chưa tích hợp. |
| AI chính xác bao nhiêu? | Trên 24 ca giả lập mới, GPT-6.1 Terra nêu cùng nguyên nhân với hồ sơ ở 93% câu trả lời theo nhóm đọc, 81% theo mô hình đọc lại. Đáp án do phía nhóm viết; chưa đo trên hồ sơ thật và mô hình trong nước (17). |
| Bệnh viện nào dùng? | Chưa có. |
| Dữ liệu có rời bệnh viện? | Với mô hình đám mây thì có. Phương án tại chỗ có mã, chưa kiểm thử. |
