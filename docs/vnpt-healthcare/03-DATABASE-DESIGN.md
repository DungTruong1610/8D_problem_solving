# 03 — Thiết kế cơ sở dữ liệu

Namespace CDS `cnma.proresolve`. File SQLite riêng `db.healthcare.sqlite`; không dùng chung với bản sản xuất.

## Bảng nghiệp vụ

| Nhóm | Entity (`db/schema/`) | Ghi chú |
|---|---|---|
| Danh mục | `Hospitals`, `Departments`, `MedicalEquipment` | `incidents.cds` |
| Sự cố | `Incidents` | Năm mốc riêng: xảy ra, phát hiện, báo, khôi phục, đóng |
| Nguồn | `IncidentSources` | Biên bản, nhật ký thiết bị, phiếu... |
| Quan sát | `IncidentObservations` | Mỗi giá trị thời gian trỏ về một nguồn, có trạng thái ghi nhận/xác nhận/bác bỏ |
| Kiểm tra | `IncidentChecks` | Số đo trên thiết bị |
| Hồ sơ 8D | `Reports`, `Disciplines`, `ReviewEvents`, `TaskEvidences` | `eight-d.cds`; `ReviewEvents` chỉ thêm |
| Kho tiền lệ | `HistoricalCases`, `HistoricalTeamMembers`, `HistoricalActions` | Chỉ đọc và xóa |
| Thiết bị | `EquipmentCheckRecords`, `RiskRegister` | `equipment-records.cds` |
| Cấu hình | `AiSettings`, `SimilarityCriteria`, `Retrieval*`, `ProfileCriteria`, `StepPrompts`, `NumberRanges` | |
| Đánh giá | `Eval*`, `SuggestionAudit` | Giữ lược đồ; phần benchmark ngoại tuyến đã bỏ |

## Quy tắc server giữ (client gửi cũng bị bỏ qua hoặc từ chối)

| Dữ liệu | Quy tắc |
|---|---|
| `incidentId` | Server cấp. JSON dán vào chỉ tạo sự cố mới; trùng mã đã biết → 409 |
| Mốc thời gian suy ra, `downtimeMinutes` | Tính bằng mã từ quan sát; `null` khi không biết |
| Xác nhận quan sát | Chỉ qua `resolveTimelineConflict`, cần lý do, lưu lịch sử |
| Sự cố đã có 8D hoặc đã hoàn tất | Không sửa được (409) |
| Tệp bằng chứng | Chỉ PDF (`%PDF-`), ≤ 10 MB, tải một lần; khóa sau khi D5/D6 được duyệt |
| `attachments` trong task | Client không tự thêm được |
| Đề xuất bảo trì | Chỉ quyết định qua `decideMaintenanceProposal` |
| Task của bước đã duyệt | Chỉ đổi trạng thái và ghi chú |
| Kho tiền lệ | Chỉ ghi khi Manager duyệt D8 hoặc khi nạp dữ liệu; không sửa |

## Dữ liệu mẫu (giả lập toàn bộ)

1 bệnh viện, 7 khoa/phòng, 24 thiết bị, 14 sự cố, 29 nguồn, 65 quan sát, 21 số đo, 64 bản ghi kiểm tra, 8 mục rủi ro, 36 hồ sơ đã đóng, 11 fixtures, 5 quy trình. Kiểm: `npx tsx data/healthcare/validate.mjs` (`evidence/dataset-check.txt`).

## Deploy lại

`cds deploy --to sqlite:...` **xóa và tạo lại bảng**. Sao lưu `db.healthcare.sqlite` trước. Chi tiết: `data/healthcare/SEED.md`.

## Chuyển dữ liệu từ bản sản xuất

Không có. Mô hình nghiệp vụ khác nhau; bản y tế bắt đầu từ cơ sở dữ liệu mới. DB sản xuất không bị đọc hay sửa.
