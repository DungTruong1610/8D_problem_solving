# 14 — Bàn giao

## Ở đâu

- Worktree `E:\8D_problem_solving-healthcare-vnpt`, nhánh `claude/8d-healthcare-vnpt`, tách từ `main` `0b6f66e`. Đã push lên `origin` ngày 26/12/2026 tới `33785d6` (kho công khai), chưa merge. Các commit sau đó chỉ có ở máy.
- Proposal vòng 1: `docs/vnpt-healthcare/proposal/`.
- Prompt cho người làm video và slide: `docs/vnpt-healthcare/19-VIDEO-SLIDE-HANDOFF.md`.

## Việc của chủ dự án, theo thứ tự

1. **Hạn vòng 1: 26/12/2026** (trang không ghi giờ). Điền thành viên vào `proposal/team.json` (tên đội UIT_4Lovpe đã có); đăng ký và nộp tại https://hackathon.vnptai.io/.
2. Giữ sẵn bản sao văn bản cho phép dùng `@cnma/*` (chủ dự án cho biết đã có).
3. Gỡ lỗi 423 của SmartVoice (gói cước hoặc BTC), rồi làm tiếp mục "Việc cần làm khi có khóa" ở 05.
4. Có số đo tác động: thử với 4–8 người theo 18 (giấy tờ và phiếu đã soạn xong).
5. Thêm khóa AI trả phí và `GOOGLE_CLIENT_ID` vào `.env` (12), rồi đo lại AI Referee: `npx tsx scripts/eval-referee.ts ket-qua.json`.
6. Nếu vào Top 20: xem cột "Cách nâng" ở 10; vòng 2 đóng 02/01/2027.

## Đọc mã từ đâu

| Cần | Tệp |
|---|---|
| Tính thời gian, mâu thuẫn | `shared/incident-timeline.ts` |
| Luật duyệt | `shared/discipline-completion.ts` |
| Luật dừng | `srv/src/domain/eightd/stops.ts` |
| Trình duyệt được ghi gì | `srv/src/domain/eightd/clientWrite.ts` |
| Pipeline AI | `srv/src/domain/eightd/eightDAnalyzer.ts`, `postProcess.ts` |
| Đăng nhập, tài khoản, khóa API | `srv/auth.ts`, `srv/src/domain/accounts/`, `srv/src/services/authService.ts` |
| Ai dùng AI nào, danh sách nhà cung cấp | `srv/src/core/ai/access.ts`, `providerRegistry.ts` |
| Chờ và gọi lại khi mô hình quá tải | `srv/src/core/ai/http.ts` |
| VNPT | `srv/src/integrations/vnpt/` |
| Kịch bản E2E | `scripts/e2e-healthcare.mjs`, `scripts/e2e-accounts.mjs` |

## Quy tắc khi sửa tiếp

- Luật mới đặt ở server; UI chỉ phản ánh.
- Mỗi đường ghi mới phải trả lời: client gửi `null`, chuỗi, ID trùng, hoặc đi qua đường dẫn liên kết thì sao? Hai vòng review đều tìm lỗi đúng ở đây.
- Chạy `npm test` và `npm run test:e2e` trước khi commit.
- Không để lỗi VNPT thật rơi về mock.
