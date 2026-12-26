# 04 — Luồng AI

> Kiểm thử tự động và ba kịch bản trình diễn chạy bằng **mock provider**. Mock sắp xếp lại dữ liệu của hồ sơ theo luật, không suy luận, và luôn được ghi nhãn MOCK. Phần AI đã đo ba lượt với mô hình thật trên dữ liệu giả lập ngày 26/12/2026: `17-LIVE-AI-EVALUATION.md`.

## Các bước (`srv/src/domain/eightd`)

1. **Kiểm và map** payload (`caseMapper`): thiếu trường bắt buộc thì dừng trước khi ghi.
2. **Bổ sung từ CSDL:** lịch sử kiểm tra, mục rủi ro (chỉ khi có đúng một mục khớp).
3. **Lượt độc lập (AI Referee):** nhận bằng chứng đã che kết luận ghi sẵn (`blindEvidence.ts`), kiểm rò rỉ mỗi lần chạy. Không có số đo hoặc nhật ký thiết bị thì trả "chưa đủ bằng chứng" mà không gọi mô hình. Đây là ý kiến tham khảo, không phải phê duyệt. Mỗi câu trả lời phải xét đủ sáu nhánh 6M và cân từng dữ kiện trái chiều mà mã đã liệt kê (số đo trong giới hạn, giờ đang tranh chấp); thiếu thì hệ thống hỏi lại một lần.
4. **Truy hồi tiền lệ** theo từng bước.
5. **Sinh D1–D8** theo đồ thị phụ thuộc, đầu ra theo schema.
6. **Lọc đầu ra** (`postProcess.ts`): bỏ trích dẫn không tồn tại hoặc ngoài nhóm nguồn cấu hình cho bước; thay mã, giờ, số phút không có trong hồ sơ; lược câu khẳng định thiết bị an toàn/được dùng lại, đã phê duyệt, đã xác nhận nguyên nhân, hoặc nội dung y khoa.
7. **Người duyệt.** AI không đánh dấu nguyên nhân gốc, không duyệt, không đóng hồ sơ.

## Truy hồi

| Tiêu chí | Trọng số |
|---|---:|
| Trùng mã lỗi | 4 |
| Triệu chứng chung từ khóa | 3 |
| Cùng loại thiết bị / model / loại sự cố | 2 |
| Cùng khoa | 1 |
| Gần nghĩa (embedding, sàn 0,7; chỉ khi có nhà cung cấp) | 5 |

Ngưỡng 6, tối đa 3 kết quả, chỉ hồ sơ đã đóng; loại chính sự cố đang xét và hồ sơ bị mở lại. Loại thiết bị + khoa không đủ điểm. Không đạt ngưỡng thì nói rõ là không có tiền lệ. Ngoài điểm, ca cũ phải là **cùng hỏng hóc**: cùng loại thiết bị và khớp ít nhất một trong các dấu hiệu mã lỗi, triệu chứng, độ gần về nghĩa. Trùng máy mà khác hỏng hóc thì không gợi ý.

Re-rank bằng LLM có sẵn nhưng **tắt** vì chưa đánh giá. Sàn 0,7 đo trên kho cũ, cần đo lại.

## Điểm dừng (`stops.ts`, luật bằng mã)

- `unverified-facts`: mốc thời gian mâu thuẫn, hoặc không có bằng chứng cho nguyên nhân → chặn D4. Mâu thuẫn thời gian không gỡ được bằng ghi chú.
- `outside-scope`: không có tiền lệ.
- `exceeds-authority`: đưa thiết bị trở lại dùng, bỏ qua chức năng an toàn, đổi tài liệu kiểm soát.

## Cổng duyệt (`shared/discipline-completion.ts`)

D1 cần trưởng nhóm có tên. D4 cần người đánh dấu nguyên nhân. D5 cần việc có người nhận. D6 cần mọi việc D5 xong, đủ bằng chứng và hiệu quả = "effective" do người ghi. D7 cần hành động phòng ngừa. D8 chỉ Manager.

## Giới hạn

- Bộ lọc dựa trên mẫu câu tiếng Việt: diễn đạt khác có thể lọt; câu có từ phủ định được giữ.
- Kiểm trích dẫn xác nhận nguồn tồn tại, không xác nhận nguồn chứng minh được câu đó.
- **Khi mô hình quá tải:** máy chủ chờ rồi mới gọi lại, tối đa 4 lượt (2, 4, 8 giây, hoặc đúng thời gian nhà cung cấp yêu cầu; quá 60 giây thì báo lỗi). Hết hạn mức, sai khóa hoặc bị từ chối thì báo lỗi ngay, không gọi lại (`core/ai/http.ts`).
- **Chủ quyền dữ liệu:** DeepSeek và Gemini là dịch vụ ngoài Việt Nam. Muốn dữ liệu không rời bệnh viện phải dùng mô hình chạy tại chỗ (`LOCAL_LLM_URL`, ví dụ Ollama/vLLM); đường này đã chạy thật với một API tương thích OpenAI, chưa thử với Ollama hay vLLM. OpenAI cũng là dịch vụ ngoài Việt Nam, chỉ dùng với dữ liệu giả lập.
- Chưa có chuyên gia y tế/thiết bị đánh giá nội dung sinh ra.
