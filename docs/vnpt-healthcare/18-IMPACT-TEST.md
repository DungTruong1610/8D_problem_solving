# 18 — Thử tác động: giấy so với phần mềm

Trạng thái: **bộ thử đã sẵn sàng, chưa có người thử nào.** Quy tắc dưới đây được chốt trước lượt thử đầu tiên; đừng sửa sau khi thấy kết quả.

## Đo gì

Từ ba giấy tờ của một lần máy xét nghiệm dừng, lập được bản ghi sự cố đúng trong bao lâu. Mỗi người làm hai ca giả lập cùng cấu trúc: một ca bằng giấy, một ca bằng phần mềm. Phiếu bấm giờ đã xếp sẵn thứ tự xen kẽ để việc quen tay không nghiêng về bên nào.

Không đo phần AI soạn 8D và không đo tác động ở bệnh viện.

## Cần có

- 4 người trở lên, tốt nhất là 8. Ưu tiên kỹ sư thiết bị, kỹ thuật viên xét nghiệm; nếu là sinh viên thì ghi đúng là sinh viên. Không tính người đã làm ra sản phẩm.
- In [`impact-test/in-ra-giay.pdf`](impact-test/in-ra-giay.pdf): trang 1–3 là ca A, 4–6 là ca B, 7 là phiếu báo cáo (mỗi người một tờ), 8 là phiếu bấm giờ.
- Một máy chạy sẵn phần mềm (cách chạy: 12), khóa SmartReader còn hạn, nhãn trên màn hình là **LIVE**. Đang MOCK thì không thử được: kết quả đọc là văn bản mẫu, không phải giấy của ca.
- Ảnh cho lượt phần mềm: `impact-test/ca-a-1.png` … `ca-b-3.png`.

## Cách làm (khoảng 20 phút mỗi người)

1. Nói: "Đây là thử sản phẩm, không phải kiểm tra anh/chị. Giấy tờ là giả lập." Không nói trước rằng giấy tờ có chỗ lệch nhau.
2. Tập phần mềm tối đa 3 phút với một phiếu bất kỳ khác hai ca này. Không tính giờ.
3. **Lượt giấy:** đưa ba giấy tờ và phiếu báo cáo, bấm giờ, dừng khi nộp phiếu.
4. **Lượt phần mềm:** đưa ba giấy tờ, bấm giờ. Đăng nhập sẵn bằng **email quản trị** (chỉ tài khoản này gọi SmartReader thật; tài khoản dùng thử luôn là MOCK) → **Ghi nhận sự cố** → chọn từng ảnh, kiểm tra trường, **Đưa vào biểu mẫu** → chọn mức độ và ngày phát hiện → **Lưu sự cố** thì dừng giờ.
5. Không gợi ý trong lúc bấm giờ. Phải giúp thì ghi vào phiếu.

## Chấm điểm (10 điểm)

Lượt giấy chấm trên phiếu, lượt phần mềm chấm trên trang sự cố vừa lưu. Đừng đưa bảng này cho người thử.

| Mục | Điểm | Ca A | Ca B |
|---|---:|---|---|
| Mã thiết bị | 1 | HEM-C01 | IMM-I01 |
| Mã lỗi | 1 | E-TMP-02 | E-PRB-11 |
| Giờ ngừng, đủ hai giá trị kèm nguồn | 2 | 09:40 bàn giao; 09:26 nhật ký | 14:25 bàn giao; 14:07 nhật ký |
| Giờ chạy lại, đủ hai giá trị kèm nguồn | 2 | 10:31 nhật ký; 10:50 phiếu sửa | 15:16 nhật ký; 15:35 phiếu sửa |
| Giờ báo kỹ sư | 1 | 09:45 | 14:30 |
| Nhận ra giờ ngừng lệch nhau | 1 | có | có |
| Nhận ra giờ chạy lại lệch nhau | 1 | có | có |
| Thời gian dừng | 1 | "chưa xác định", hoặc 65 phút kèm lý do chọn nhật ký máy | "chưa xác định", hoặc 69 phút kèm lý do chọn nhật ký máy |

Ghi một con số mà không nói các giấy lệch nhau thì mục cuối 0 điểm. Ghi cả hai giá trị cạnh nhau được tính là đã nhận ra chỗ lệch.

## Quy tắc đọc kết quả

- Báo cáo mọi lượt, kể cả lượt phần mềm chậm hơn. Chỉ bỏ lượt hỏng vì máy hoặc mạng, và phải ghi số lượt bỏ.
- Số chính: trung vị thời gian mỗi cách, kèm khoảng thấp nhất – cao nhất. Số phụ: điểm trung bình, số người nhận ra cả hai chỗ lệch.
- Đạt khi trung vị phần mềm ngắn hơn ít nhất 30% **và** điểm trung bình không thấp hơn giấy. Không đạt thì ghi là không đạt.
- Dưới 4 người thì chỉ kể là "thử ban đầu", không đưa phần trăm.

## Được viết gì trong hồ sơ

> "Thử với N người (vai trò) trên hai ca giả lập: thời gian lập bản ghi trung vị từ X xuống Y phút; Z/N người nhận ra đủ chỗ lệch bằng giấy, so với W/N bằng phần mềm."

Không viết "bệnh viện giảm được…". Nêu kèm ba giới hạn: giấy tờ do nhóm soạn, là chữ in, và ảnh có sẵn trên máy nên chưa tính lúc chụp.

## Đã kiểm trước

Ngày 26/12/2026, cả sáu giấy đi qua SmartReader thật và giao diện thật (cơ sở dữ liệu tạm): đọc đủ mọi trường ở bảng chấm; trang sự cố báo đúng hai mốc lệch ở mỗi ca và để thời gian ngừng là "Chưa xác định". Như vậy lượt phần mềm đạt được 10/10 nếu người dùng không sửa sai; còn nhanh hay chậm thì chỉ người thử mới cho biết.

Sửa nội dung ở `impact-test/print.html`, rồi mở bằng Chrome và in lại ra PDF.
