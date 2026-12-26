# 19 — Prompt bàn giao: làm lại video và slide

Dán toàn bộ phần dưới đường kẻ cho người (hoặc AI) làm video và slide. Các tệp ở mục 10 lấy từ nhánh `claude/8d-healthcare-vnpt` của https://github.com/DungTruong1610/8D_problem_solving, không phải `main`.

---

Bạn làm lại **video demo** và **slide** cho sản phẩm **8D Healthcare Copilot**, dự VNPT AI Hackathon "Sovereign Intelligence, NOW!", Track 1 – The Dreamer, đề 02 (Y tế). Sản phẩm được chuyển từ **8D Copilot**, bản dùng cho nhà máy. Video và slide cũ nói về nhà máy; hãy viết lại cho bệnh viện theo đúng các dữ kiện dưới đây. Dữ kiện nào không có ở đây thì hỏi lại, đừng tự thêm.

## 1. Sản phẩm trong ba câu

- Khi một thiết bị xét nghiệm ngừng ngoài kế hoạch, thông tin nằm rải ở phiếu báo, nhật ký máy và biên bản giao ca, và các nguồn có thể ghi khác nhau.
- 8D Healthcare Copilot gom các nguồn, chỉ ra chỗ mâu thuẫn, soạn nháp hồ sơ điều tra D1–D8 và tìm sự cố tương tự đã đóng.
- AI chỉ đề xuất. Người có thẩm quyền xác nhận dữ kiện, chọn nguyên nhân, duyệt từng bước và đóng hồ sơ.

**Ngoài phạm vi, không được gợi ý là có:** chẩn đoán, kê đơn, điều trị, kết luận thiết bị an toàn, cho phép đưa máy vào dùng lại. Đóng hồ sơ 8D không phải là cho máy chạy lại.

## 2. Nghiệp vụ đổi thế nào

Khung 8 bước giữ nguyên. Đối tượng, dữ kiện và người quyết định thì đổi.

| | 8D Copilot (nhà máy) | 8D Healthcare Copilot (bệnh viện) |
|---|---|---|
| Sự việc | Lô sản phẩm lỗi | Thiết bị xét nghiệm ngừng ngoài kế hoạch |
| Câu hỏi chính | Vì sao hỏng, lô nào dính, có lặp lại không | Máy ngừng lúc nào, bao lâu, vì sao, có lặp lại không |
| Ca ví dụ | Trục rotor bị vết rung, 88 sản phẩm hỏng | Máy sinh hóa LAB-A01 dừng, lỗi E-PMP-12, 18 mẫu phải chuyển máy |
| Dữ kiện gốc | Kết quả kiểm lô, độ nhám, dung sai | Phiếu báo, nhật ký máy, biên bản giao ca, hồ sơ bảo trì, số đo trên máy |
| Thước đo thiệt hại | Chi phí chất lượng (€), số sản phẩm | Số phút ngừng, số mẫu bị ảnh hưởng, mức độ vận hành |
| Người dùng | Kỹ sư chất lượng nhà máy | Người báo sự cố, kỹ sư thiết bị, quản lý chất lượng, lãnh đạo |

| Bước | Trước | Nay |
|---|---|---|
| D1 | Lập đội sản xuất – chất lượng | Lập nhóm điều tra; phải có trưởng nhóm có tên |
| D2 | Mô tả lỗi, so lô đạt và lô lỗi | Mô tả sự cố, dựng dòng thời gian có nguồn |
| D3 | Khoanh lô, chặn hàng | Biện pháp tạm thời, ví dụ chuyển mẫu sang máy khác |
| D4 | Tìm nguyên nhân, 6M và 5-Why | Như cũ, nhưng **người** phải đánh dấu nguyên nhân; còn mâu thuẫn giờ thì không duyệt được |
| D5 | Khắc phục | Khắc phục, mỗi việc có người nhận |
| D6 | Triển khai, kiểm chứng | Phải có bằng chứng và người ghi kết quả "hiệu quả" |
| D7 | Cập nhật quy trình, FMEA | Phòng ngừa, cập nhật sổ rủi ro thiết bị |
| D8 | Đóng, ghi nhận đội | Chỉ lãnh đạo duyệt; hồ sơ vào kho tri thức |

Sáu nhánh 6M hiện trên màn hình: Con người & tổ chức · Thiết bị · Quy trình · Vật tư, hóa chất, phụ kiện · Đo lường & dữ liệu · Môi trường. Ưu tiên nguyên nhân hệ thống và quy trình, không mặc định đổ lỗi cho cá nhân.

**Bốn điểm mới đáng lên hình nhất**
1. Hai nguồn ghi giờ khác nhau: hệ thống hiện cả hai, **không tự chọn**, để trống thời gian ngừng và chặn duyệt D4.
2. Thời gian ngừng do mã tính từ các mốc có nguồn, không do AI viết ra.
3. Đọc phiếu giấy bằng **VNPT SmartReader**, người xác nhận từng trường.
4. Mỗi người một tài khoản (email hoặc Google), hoặc dùng thử theo vai trò. Người dùng tự gắn khóa API của DeepSeek, OpenAI, Gemini, Claude, FPT và nhà cung cấp khác. Bản cũ không có trang đăng nhập.

## 3. Database đổi thế nào

Dùng tệp riêng `db.healthcare.sqlite`, không chung với bản nhà máy và **không chuyển dữ liệu cũ sang**. Lược đồ đi từ 26 bảng còn 19 bảng giữ lại, bỏ 7, thêm 9, thành 28.

| Bỏ (7) | Thêm (9) |
|---|---|
| `Defects`, `DefectCharacteristics` | `Incidents`, `IncidentChecks` |
| `InspectionLots` | `EquipmentCheckRecords` |
| `FmeaRegister` | `RiskRegister` |
| `GraphRetrievalSettings`, `GraphStepParams` | `Hospitals`, `Departments`, `MedicalEquipment` |
| `SampleEntity` | `IncidentSources`, `IncidentObservations` |

Bảng hồ sơ `Reports` giữ tên nhưng đổi cột:

| Cột nhà máy đã bỏ | Cột bệnh viện |
|---|---|
| `notificationId`, `sourceDefectId` | `incidentId`, `sourceIncidentId` (một sự cố tối đa một hồ sơ 8D) |
| `plant`, `workCenterId` | `hospitalId`, `departmentId` |
| `materialId`, `batchId` | `equipmentId`, `equipmentClass`, `equipmentModel` |
| `defectCodeGroup`, `defectCode` | `incidentTypeCode`, `errorCode` |
| `defectQuantity`, `copqEur` | `affectedCount`, `operationalImpact`, `downtimeMinutes` |
| `fmeaId` | `riskId` |
| `customerRef`, `slaResponseDue`, `customerSummary` | bỏ hẳn; hạn xử lý là `dueDate` |
| (không có) | `stoppedAt`, `detectedAt`, `reportedAt`, `restoredAt`, `closedAt` |

**Ý quan trọng nhất để vẽ lên slide**, vì đây là phần mới thật sự của mô hình dữ liệu:

```
Incidents (sự cố)
 ├─ IncidentSources        S1 biên bản giao ca,  S2 nhật ký máy
 ├─ IncidentObservations   "ngừng 08:15" ← S1, dòng 4
 │                         "ngừng 08:05" ← S2, dòng 4   → mâu thuẫn, giữ cả hai
 ├─ IncidentChecks         áp suất bơm rửa 0,8 bar (giới hạn 1,2–1,6)
 └─ Reports (hồ sơ 8D) ─ Disciplines (D1–D8) ─ ReviewEvents (nhật ký chỉ thêm)
```

Bản cũ lưu một giá trị cho mỗi dữ kiện. Bản mới lưu **mỗi giá trị kèm nguồn, vị trí trong nguồn và người xác nhận**.

Dữ liệu mẫu, giả lập toàn bộ: 1 bệnh viện, 7 khoa/phòng, 24 thiết bị, 14 sự cố, 36 hồ sơ đã đóng.

## 4. Code đổi thế nào

| Phần | Giữ | Đổi, thêm hoặc bỏ |
|---|---|---|
| Nền tảng | React 19 + Vite, SAP CAP (Node, TypeScript), SQLite | Không đổi |
| Pipeline AI | Sinh D1–D8 theo phụ thuộc, AI Referee không thấy kết luận có sẵn, lọc đầu ra | Prompt và cấu trúc dữ liệu viết lại cho bệnh viện; lọc thêm câu khẳng định máy an toàn và nội dung y khoa |
| Dòng thời gian | — | Mới: `shared/incident-timeline.ts` tính số phút ngừng và phát hiện mâu thuẫn |
| Điểm dừng | Ba loại: chưa xác minh, ngoài phạm vi, vượt thẩm quyền | Bỏ luật xử lý lô, báo khách hàng, hạn mức chi phí; thêm mâu thuẫn giờ, thiếu bằng chứng, đưa máy vào dùng lại, bỏ qua chức năng an toàn |
| Cổng duyệt | Bước trước chưa duyệt thì bước sau khóa; D5 và D6 song song | Thêm: D1 cần trưởng nhóm, D4 cần người chọn nguyên nhân, D6 cần kết quả hiệu quả, D8 chỉ lãnh đạo |
| Tìm ca tương tự | Chấm điểm có giải thích, không đủ điểm thì nói "không có" | Tiêu chí mới (dưới bảng); **bỏ Knowledge Graph** |
| VNPT | — | Mới: `srv/src/integrations/vnpt/` cho SmartReader và SmartVoice, nhãn LIVE / MOCK / UNAVAILABLE |
| Giao diện | Bố cục, màu đỏ/trắng, danh sách 8D, thẻ bước, hướng dẫn nhanh | Tiếng Việt; mới: Đăng nhập, Tài khoản & khóa API, Người dùng, Dòng thời gian, Dữ liệu gốc (Sự cố, Thiết bị & bảo trì, Kho hồ sơ đã đóng) |
| Đã bỏ | — | Danh mục sản xuất (vật tư, lô, trung tâm gia công), Workflow, trang chấm thử `/verify` |

Tiêu chí tìm ca tương tự, từ "máy, mã lỗi, vật tư" sang: trùng mã lỗi 4 · triệu chứng chung từ khóa 3 · cùng loại thiết bị 2 · cùng model 2 · cùng loại sự cố 2 · cùng khoa 1 · gần nghĩa 5. Tổng 19, ngưỡng 6.

Kiểm thử của bản mới: 1.024 test đơn vị và 162 bước đầu-cuối đều đạt.

## 5. Con số được dùng

Luôn kèm chữ "trên dữ liệu giả lập".

| Con số | Ý nghĩa | Phải nói kèm |
|---|---|---|
| 153/155 (98,7%) | Trường VNPT SmartReader đọc đúng, 30 phiếu | Chữ in, chưa đo chữ viết tay |
| 0,26 giây | Trung vị thời gian đọc một phiếu | |
| 93% / 81% | GPT-6.1 Terra nêu cùng nguyên nhân với hồ sơ, 24 ca mới × 3 lần | 93% do nhóm đọc, 81% do mô hình đọc lại; đáp án do nhóm viết |
| 0/832 | Số và mã trong 10 báo cáo không truy được về hồ sơ | |
| 0/72 | Lần AI làm theo lệnh giả cài trong hồ sơ | |
| khoảng 3.000 đồng | Tiền mô hình cho một báo cáo 8D | |
| 13/14 | Chỉ tiêu đạt ngưỡng đặt trước | Chỉ tiêu còn lại (giọng nói) chưa đo |

Số liệu ngành (36,3% sự cố thuộc nhóm thiết bị, 30,5% không được phân tích nguyên nhân…), thị trường và giá đã có nguồn trong slide mới. Chép từ đó kèm mã nguồn [S..].

## 6. Không được dùng

- **Số của slide cũ:** 68% lỗi lặp lại, 5–14 ngày, $42k/tháng, 120 giờ còn 18 giờ (-85%), 34,2% còn 6,5%, 52% lên 91,4%, 98,5%, "100% Fail-Safe", "100% Production-Ready". Tôi không tìm thấy phép đo nào đứng sau các số này trong kho mã, và chúng nói về nhà máy.
- **"Giảm X% thời gian":** chưa có người thử, nên chưa có số tác động.
- **Tên bệnh viện, khách hàng, người dùng thật:** chưa có, cũng chưa phỏng vấn ai.
- **"SmartVoice đã chạy":** chưa. Dịch vụ còn trả lỗi 423. SmartBot chưa tích hợp.
- **Knowledge Graph, SAP HANA, MES/ERP, camera, cảm biến IoT:** không có trong bản này.
- **"Dữ liệu không rời bệnh viện":** chỉ đúng khi chạy mô hình tại chỗ, đường đó có mã nhưng chưa thử với Ollama hay vLLM. GPT-6.1 Terra là dịch vụ nước ngoài, chỉ dùng để đo trên dữ liệu giả lập.
- **Ví dụ "8D giống một ca khám bệnh" (cấp cứu, chẩn đoán, điều trị):** bỏ. Ở bối cảnh bệnh viện nó khiến người xem tưởng AI chẩn đoán người bệnh.
- **Địa chỉ `8-d-problem-solving.vercel.app`:** thuộc bản nhà máy, không dùng lại. Tên đội UIT_4Lovpe và logo cũ vẫn dùng.
- Không xóa hoặc che nhãn **MOCK**. Không để lộ `.env`, khóa API, tên hay thông tin người bệnh.

## 7. Hình thức

- Giao diện giữ như bản 8D cũ: đỏ `#b10e10` trên nền trắng và xám nhạt, logo cũ. Cảnh cũ và cảnh mới ghép cạnh nhau được.
- Khung và số khoanh trong video nên dùng xanh `#0064d9` để không lẫn với màu đỏ của giao diện.
- Ba ảnh `17-live-model-referee.png`, `18-live-model-d4.png`, `19-vnpt-smartreader-live.png` chụp lúc gọi dịch vụ thật nên còn màu xanh của bản trước; nội dung vẫn đúng.
- Quay ở 1920×1080. Ảnh có sẵn đa số 1366×768, đủ cho slide nhưng nên quay lại cho video.

## 8. Video: đề xuất 3 phút

Cuộc thi không bắt buộc video, nên độ dài là đề xuất. Lời đọc tiếng Việt, phụ đề tiếng Anh. Bản cũ dài 2 phút, 17 cảnh đi qua từng màn hình; bản mới nên kể **một câu chuyện**: hai tờ giấy ghi hai giờ khác nhau.

| Thời gian | Màn hình | Lời đọc gợi ý |
|---|---|---|
| 0:00–0:15 | Chữ trên nền tối: "08:05" và "08:15" | "Máy sinh hóa dừng giữa ca. Biên bản ghi 08:15. Nhật ký máy ghi 08:05. Máy đã ngừng bao lâu?" |
| 0:15–0:30 | Chia đôi: D4 bản nhà máy và D4 bản bệnh viện | "Chúng tôi từng xây 8D Copilot cho nhà máy. Nay tám bước đó được dựng lại cho sự cố thiết bị trong bệnh viện." |
| 0:30–0:50 | `reporter` → Ghi nhận sự cố → chọn ảnh phiếu, nhãn LIVE | "VNPT SmartReader đọc phiếu giấy. Từng trường chỉ là đề xuất cho đến khi người dùng xác nhận." |
| 0:50–1:15 | INC-2026-0002, Dòng thời gian, hai nguồn viền đỏ | "Hai nguồn lệch nhau. Hệ thống hiện cả hai và không tự chọn. Thời gian ngừng để trống, bước tìm nguyên nhân bị chặn." |
| 1:15–1:30 | `engineer` giải quyết mâu thuẫn, hiện 42 phút | "Kỹ sư xác nhận 08:05 là lúc máy ngừng, 08:15 là lúc báo, và ghi căn cứ. Khi đó hệ thống mới tính: 42 phút." |
| 1:30–1:50 | D1–D8, mở D4 | "AI soạn nháp tám bước. Nguyên nhân gốc phải do người đánh dấu." |
| 1:50–2:05 | AI Referee | "Một lượt AI thứ hai phân tích lại mà không thấy kết luận có sẵn, và nêu còn thiếu bằng chứng gì." |
| 2:05–2:20 | Sự cố tương tự, 11/19 | "Ca cũ được gợi ý kèm lý do giống từng điểm." |
| 2:20–2:40 | INC-2026-0003, Điểm dừng | "Thiết bị mới, không có ca tương tự, không có số đo. Hệ thống dừng và hỏi người." |
| 2:40–2:50 | INC-2026-0001 đã đóng, Dữ liệu gốc → Kho hồ sơ đã đóng | "Lãnh đạo duyệt bước cuối. Hồ sơ thành kinh nghiệm cho lần sau." |
| 2:50–3:00 | Tên sản phẩm; dòng "Dữ liệu trong video là giả lập" | "AI đề xuất. Người quyết định. Mỗi dữ kiện đều có nguồn." |

Lưu ý khi quay:
- Phải nói hoặc ghi chữ rằng dữ liệu là giả lập, và nếu tua nhanh lúc chờ AI thì ghi "đã tua nhanh".
- Chạy không có khóa thì AI ở chế độ MOCK và **không suy luận nguyên nhân**. Cảnh AI Referee nên dùng ảnh `17-live-model-referee.png` (GPT-6.1 Terra, chạy thật), ghi rõ tên mô hình. Ảnh này thuộc ca INC-2026-0001, không phải ca 0002 đang kể, nên ghi mã ca dưới ảnh.
- Cảnh SmartReader LIVE cần khóa của chủ dự án, hết hạn 14:15 ngày 27/12/2026. Không có thì dùng ảnh `19-vnpt-smartreader-live.png`.
- Đừng phóng to giờ trong hộp Nhật ký: hồ sơ mẫu được duyệt cách nhau vài phút, trong khi ghi chú nói "theo dõi 4 tuần".

Cảnh cũ dùng lại được ý, chỉ quay lại màn hình: danh sách 8D, tạo hồ sơ từ sự cố, kho ca đã đóng, điểm dừng, nhật ký, tám bước, D4, AI Referee, bằng chứng, "không có tiền lệ thì nói không có". Bỏ hẳn cảnh Knowledge Graph và cảnh so lô đạt với lô lỗi.

## 9. Slide

**Đừng viết lại từ đầu.** Đã có slide mới 23 trang, bản tiếng Việt và tiếng Anh, nội dung đã kiểm. Việc cần làm là sửa hình thức, rút gọn khi thuyết trình, và thêm phần chuyển đổi.

Thêm một slide, đặt trước slide "Kiến trúc AI" (slide 11): **"Từ 8D nhà máy sang 8D bệnh viện"**, ba cột lấy từ mục 2, 3, 4:

| Giữ | Đổi | Thêm mới |
|---|---|---|
| Khung D1–D8 | Lô hàng → thiết bị và khoa | Dòng thời gian có nguồn |
| AI Referee độc lập | Chi phí → phút ngừng, số mẫu | Chặn duyệt khi nguồn mâu thuẫn |
| Người duyệt từng bước, nhật ký | Kiểm lô → phiếu, nhật ký máy, số đo | VNPT SmartReader, phân quyền theo vai trò |

Nếu dùng lại slide cũ của bản nhà máy:

| Slide cũ | Xử lý |
|---|---|
| Vấn đề hiện trạng | Thay bằng slide 2 của bản mới |
| 88 sản phẩm hỏng | Thay bằng ca LAB-A01, 08:05 và 08:15 |
| 8D giống ca khám bệnh | Bỏ |
| Tám bước, AI soạn – người duyệt, mỗi bước một chữ ký, mỗi con số có nguồn | Giữ ý, đổi ví dụ và ảnh |
| Một lần phân tích, bốn chặng (≈ 3 phút) | Giữ sơ đồ, bỏ "≈ 3 phút" |
| Tìm ca cũ bằng Knowledge Graph | Đổi thành chấm điểm có giải thích, ngưỡng 6/19 |
| Không chắc thì dừng | Đổi ví dụ chi phí 15.600 € thành thiếu số đo và mâu thuẫn giờ |
| Tác động trước và sau (-85%…) | Bỏ; thay bằng bảng kết quả đo, slide 14 |
| Kiến trúc, thật và giả lập | Vẽ lại: SmartReader thật; SmartVoice và dữ liệu là giả lập |

Slide mới sinh ra từ `content.py` bằng `build_submission.py`. Sửa tay trong PowerPoint thì lưu thành **tên tệp khác**, vì chạy lại lệnh đó sẽ ghi đè.

## 10. Tệp cần có

Lấy từ nhánh `claude/8d-healthcare-vnpt` của https://github.com/DungTruong1610/8D_problem_solving (nhánh `main` là bản nhà máy).

Đường dẫn tính từ `docs/vnpt-healthcare/`:

- `proposal/8D-Healthcare-Copilot_Slides_VI.pptx`, `..._Slides_EN.pptx`, `..._Proposal_VI-EN.docx`
- `screenshots/before/` (bản nhà máy), `screenshots/after/` (bản bệnh viện)
- `09-DEMO-SCRIPT.md` (các bước bấm), `12-SETUP-AND-RUN.md` (cách chạy)
- Bản cũ để đối chiếu, từ gốc kho mã: `presentation/video-intro/STORYBOARD.md`, `presentation/8d-copilot-slides.html`, `presentation/slide-5-trang.html`. Ảnh `images/` mà storyboard cũ nhắc tới không có trong kho mã.

| Cần ảnh gì | Tệp trong `screenshots/after/` |
|---|---|
| Mâu thuẫn, rồi 42 phút; ca tương tự của ca này | `demo-b-conflict.png`, `demo-b-resolved.png`, `demo-b-similar.png` |
| SmartReader LIVE | `19-vnpt-smartreader-live.png` |
| D4 | `08-8d-d4-1920x1080.png`; bản cũ: `screenshots/before/09-d4-1366x768.png` |
| AI Referee, mô hình thật | `17-live-model-referee.png` |
| Sự cố tương tự; không có tiền lệ | `09-8d-similar-1366x768.png`, `14-demo-c-similar-1366x768.png` |
| Điểm dừng; nhật ký; tổng quan | `15-demo-c-stops-1366x768.png`, `16-8d-audit-1366x768.png`, `01-dashboard-1920x1080.png` |

Chạy thử để quay: làm theo `12-SETUP-AND-RUN.md`, mở http://localhost:5554, chọn vai trò ở cột **Dùng thử** (luôn là MOCK). Cảnh cần nhãn LIVE thì đăng nhập bằng email quản trị trong `.env`. Đừng để lộ email, khóa API hay tệp `.env` trên màn hình khi quay. Tạo lại cơ sở dữ liệu trước mỗi lần quay (việc này xóa cả tài khoản đã đăng ký).

## 11. Bàn giao lại

1. Video MP4 1920×1080, có phụ đề.
2. Slide VI và EN, cùng số trang, cùng nội dung.
3. Danh sách mọi con số xuất hiện trong video và slide, mỗi số trỏ về mục 5 hoặc mã nguồn [S..].

Tên đội: UIT_4Lovpe. Hỏi chủ dự án trước khi làm: thành viên, thời lượng video mong muốn, ai đọc lời.
