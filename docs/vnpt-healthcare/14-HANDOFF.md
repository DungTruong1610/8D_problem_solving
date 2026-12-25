# 14 — Bàn giao

## Ở đâu

- Worktree `E:\8D_problem_solving-healthcare-vnpt`, nhánh `claude/8d-healthcare-vnpt`, tách từ `main` `0b6f66e`. Chưa push, chưa merge.
- Proposal vòng 1: `docs/vnpt-healthcare/proposal/`.

## Việc của chủ dự án, theo thứ tự

1. **Hạn vòng 1: 26/12/2026** (trang không ghi giờ). Điền tên đội, thành viên; đăng ký và nộp tại https://hackathon.vnptai.io/.
2. Xin văn bản cho phép dùng `@cnma/*` (Conarum), hoặc nói rõ trong hồ sơ.
3. Xin khóa VNPT từ BTC, rồi làm mục "Việc cần làm khi có khóa" ở 05.
4. Nếu vào Top 20: xem cột "Cách nâng" ở 10; vòng 2 đóng 02/01/2027.

## Đọc mã từ đâu

| Cần | Tệp |
|---|---|
| Tính thời gian, mâu thuẫn | `shared/incident-timeline.ts` |
| Luật duyệt | `shared/discipline-completion.ts` |
| Luật dừng | `srv/src/domain/eightd/stops.ts` |
| Trình duyệt được ghi gì | `srv/src/domain/eightd/clientWrite.ts` |
| Pipeline AI | `srv/src/domain/eightd/eightDAnalyzer.ts`, `postProcess.ts` |
| VNPT | `srv/src/integrations/vnpt/` |
| Kịch bản E2E | `scripts/e2e-healthcare.mjs` |

## Quy tắc khi sửa tiếp

- Luật mới đặt ở server; UI chỉ phản ánh.
- Mỗi đường ghi mới phải trả lời: client gửi `null`, chuỗi, ID trùng, hoặc đi qua đường dẫn liên kết thì sao? Hai vòng review đều tìm lỗi đúng ở đây.
- Chạy `npm test` và `npm run test:e2e` trước khi commit.
- Không để lỗi VNPT thật rơi về mock.
