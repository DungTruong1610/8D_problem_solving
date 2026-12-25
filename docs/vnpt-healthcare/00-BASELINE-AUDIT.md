# 00 — Baseline audit (trước khi chuyển đổi)

Ngày đo: 25–26/12/2026. Commit gốc: `main` `0b6f66ee50a51f08444f9d3b2b0f37e48803e29f`.
Mọi phép đo chạy trong worktree riêng `E:\8D_problem_solving-healthcare-vnpt` (nhánh `claude/8d-healthcare-vnpt`) hoặc trong một bản sao bỏ đi của `main` ở thư mục tạm. Repo gốc chỉ được đọc.

## 1. Trạng thái repo gốc trước khi làm

| Mục | Giá trị |
|---|---|
| Nhánh, commit | `main`, `0b6f66e` |
| Thay đổi chưa commit | `app/8D_hackathon_ui/public/samples/index.json`, `db.sqlite`, thư mục `.serena/` |
| `db.sqlite` SHA-256 | `1bf12639cb2f92c51629f3798929deee37ea3045269e07fe35c4d80361e9938f` |
| `db.sqlite-wal` SHA-256 | `accddafdcc02c9c1ae9497e94213ffc5dacc4ef6d01bca6d40eb30a20823133f` |
| `samples/index.json` SHA-256 | `d4652c6c70b914b0bdec9d3c07745f797e5e63c9ad7c5cadb7ddbcb283e14918` |
| Worktree khác đang có | 3 worktree trong `.claude/worktrees/` (không đụng tới) |

Số dòng chính trong DB gốc, đọc trên **bản sao** (gồm cả dữ liệu còn trong WAL): 36 Defects, 30 Reports, 236 Disciplines, 27 HistoricalCases, 108 InspectionLots, 102 ReviewEvents.

## 2. Kết quả kiểm tra bản gốc

| Lệnh | Exit | Kết quả |
|---|---|---|
| `npm ci` (gốc và `app/8D_hackathon_ui`) | 0 | npm 12 **chặn install script** của better-sqlite3, sqlite3, esbuild |
| `npx jest --ci` | 0 | 52/53 suite pass, 1 suite skip; 1446 test pass, 22 skip, 0 fail (tổng 1468) |
| `npx tsc --noEmit -p tsconfig.json` | 0 | 0 lỗi |
| `npm run build` | 0 | Build CDS và biên dịch 72 file |
| `npm run build` (UI) | 0 | Một chunk JS 6,08 MB (gzip 1,47 MB); Vite cảnh báo kích thước |
| `npm audit --omit=dev` | 1 | 8 lỗ hổng: 1 critical (`proxy-addr`), 5 high, 2 moderate |

Con số "17 suite, 516 test" trong tài liệu cũ không còn đúng.

Chưa kiểm chứng ở bản gốc: gọi model thật, embedding, engine graph (cần SAP HANA), PostgreSQL, triển khai SAP BTP.

## 3. Kiến trúc bản gốc (tóm tắt)

React 19 + Vite → OData/action của SAP CAP (Node, TypeScript) → SQLite. Một case đi: `Defects` hoặc JSON → validator → `caseMapper` (CaseContext) → truy hồi tiền lệ → LLM sinh D1–D8 theo đợt + lượt phân tích độc lập → `postProcess` → `Reports`/`Disciplines` → người duyệt từng bước → ghi vào kho tiền lệ.

Tái sử dụng tốt: điều phối theo đồ thị phụ thuộc, lượt phân tích mù, luật dừng viết bằng code, cổng duyệt ở server, nhật ký chỉ-thêm, truy hồi có giải thích, bộ test miền.

Gắn chặt với sản xuất: mô hình dữ liệu (plant, material, batch, inspection lot, CoPQ, Q1/Q2/Q3), prompt, luật dừng (xử lý lô, thông báo khách hàng), trọng số tiền lệ, danh mục F4, dữ liệu mẫu, `scripts/bundle-library.mjs` và `srv/server.ts` tự nạp lại dữ liệu sản xuất.

## 4. Audit website bản gốc

Cách làm: chạy bản sao của `main` (backend 4028, frontend 5564), dùng Playwright + Chrome ở 1366×768 và 390×844. Ảnh ở `screenshots/before/`. Các route đã đi: `/8d`, `/8d/:id` (D2, D4, D5, D7, D8, Evidence, AI Stops), `/master-data`, `/workflow`, `/guide`, hộp thoại Create 8D Report. Không có route Login hay Dashboard. Không thấy lỗi console hoặc HTTP ≥ 400 trên các màn đã mở. Chưa thử: Import JSON, export Excel, sửa master data, chạy AI.

## 5. Phát hiện

| ID | Mức | Phát hiện | Bằng chứng | Nguyên nhân | Ảnh hưởng | Cách sửa | Test hồi quy |
|---|---|---|---|---|---|---|---|
| B-01 | P0 | Mọi người truy cập web đều là admin | `vite.config.ts:16` chèn sẵn header `Authorization` của admin; không có trang đăng nhập | Cấu hình dev dùng làm cách xác thực duy nhất | Không có phân quyền; "ai duyệt" luôn là admin | Đăng nhập theo vai trò, proxy không chèn header, kiểm vai trò ở server | Gọi action trái quyền phải 403 |
| B-02 | P1 | `/api/verify/*` không cần đăng nhập | `GET /api/verify/sprint1` không auth trả 200; `POST /api/verify/judge-input` trả 200 (`srv/server.ts:103-122`) | Route Express gắn ngoài lớp auth của CAP | Ai cũng chạy được mã đánh giá và đọc DB | Bỏ harness | Đường dẫn trả 404 |
| B-03 | P1 | CORS phản chiếu mọi origin kèm credentials | `Origin: https://evil.example` → `Access-Control-Allow-Origin` giống hệt, `Allow-Credentials: true` (`srv/server.ts:47-52`) | `callback(null, true)` | Trang lạ gọi API bằng phiên của người dùng | Danh sách origin cho phép | Origin lạ không được cấp header |
| B-04 | P1 | Bản gốc không khởi động được trên Node đang cài | Máy có Node 24.19.0; binary `better-sqlite3` của repo gốc biên dịch cho ABI 127 (Node 22), nạp bằng Node 24 báo `ERR_DLOPEN_FAILED` | Node hệ thống mới hơn `.node-version` (22.20.0) | Demo không chạy | Dùng Node 22 (bản portable trong `.tools/`) | Ghi trong hướng dẫn chạy |
| B-05 | P2 | Đơn vị bị lặp "0.32 mm mm" | Tab Inspection History; CSV có `measuredValue='0.32 mm'` và `unit='mm'` | Dữ liệu trộn giá trị và đơn vị | Đọc khó, so ngưỡng dễ sai | Tách `reading` và `uom` | Kiểm dữ liệu trong `validate.mjs` |
| B-06 | P2 | Trang AI Configuration báo engine "Knowledge Graph" đang hoạt động trên SQLite | Ảnh `16-ai-config`; engine graph chỉ chạy trên HANA | UI đọc cấu hình, không phản ánh engine thật | Nói quá năng lực | Bỏ engine graph khỏi bản y tế | Không còn mục graph |
| B-07 | P2 | Bước đã duyệt trước khi có luật dừng vẫn coi là hợp lệ | Modal AI Stops: "D8 was approved by admin before this check existed" | Luật thêm sau, không xét lại hồ sơ cũ | Hồ sơ đóng khi còn lần dừng chưa gỡ | Dữ liệu demo mới sinh qua đúng cổng duyệt | Test cổng D8 |
| B-08 | P2 | Tab bị cắt ở 390px | Ảnh `02-detail-390x844`: "Case Overview" tràn | Tab không cuộn/xuống dòng | Khó dùng trên điện thoại | Tab cuộn trong khung | Kiểm overflow Playwright |
| B-09 | P2 | Một chunk JS 6 MB | Log build | Không tách theo route | Tải chậm | Lazy load theo route | Đo lại sau build |
| B-10 | P2 | Thư viện phụ thuộc có lỗ hổng | `npm audit` (mục 2) | Phiên bản cũ | Rủi ro bảo mật khi triển khai | `npm audit fix` không phá tương thích | Chạy lại audit và test |
| B-11 | P3 | Mã lỗi giữ chỗ lộ ra người dùng | D2 hiển thị `DEF-GENERIC / DEF-1233` | Danh mục thiếu mã thật | Trông như dữ liệu giả | Bỏ cùng danh mục sản xuất | — |

## 6. Ràng buộc pháp lý và rủi ro dự thi

- Sáu gói `@cnma/*` trong `packages/` là mã đóng của Conarum (`UNLICENSED`). Thể lệ yêu cầu có văn bản cho phép khi dùng mã bên thứ ba. **Cần người chủ dự án xử lý.**
- Trang thể lệ còn dẫn Nghị định 13/2023; nghị định này đã bị thay bởi Luật 91/2025/QH15 và NĐ 356/2025 từ 01/01/2026.

Ghi chú về thứ tự: các phép đo ở mục 1–4 chạy trên mã chưa sửa (worktree vừa tạo và bản sao của `main`). Tài liệu này được viết sau khi đã bắt đầu sửa lược đồ dữ liệu.
