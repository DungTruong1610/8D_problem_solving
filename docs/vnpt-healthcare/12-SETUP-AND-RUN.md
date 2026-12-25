# 12 — Cài đặt và chạy (Windows, PowerShell)

Cần **Node 22.20.0** (xem `.node-version`). Node 24 không nạp được `better-sqlite3` đã biên dịch. Trong worktree này đã có bản portable ở `.tools\` (thư mục không nằm trong git).

## Chạy trong worktree này

```powershell
cd E:\8D_problem_solving-healthcare-vnpt
$env:Path = "$PWD\.tools\node-v22.20.0-win-x64;$env:Path"
npm run deploy:sqlite      # tạo lại db.healthcare.sqlite (XÓA dữ liệu cũ trong tệp này)
npm run dev                # backend 4018 + giao diện 5554
```

Cửa sổ PowerShell thứ hai, khi backend đã sẵn sàng, để có sẵn việc ở nhiều trạng thái:

```powershell
cd E:\8D_problem_solving-healthcare-vnpt
$env:Path = "$PWD\.tools\node-v22.20.0-win-x64;$env:Path"
npm run seed:demo
```

Mở http://localhost:5554

## Tài khoản demo (mật khẩu `demo`)

| Tài khoản | Vai trò |
|---|---|
| `reporter` | Ghi sự cố |
| `engineer` | Điều tra |
| `quality` | Duyệt D1–D7 |
| `manager` | Đóng và mở lại hồ sơ |
| `admin` | Mọi quyền (chỉ để kiểm thử) |

## Cài mới từ git

```powershell
# cài Node 22.20.0 trước
npm ci
npm ci --prefix app/8D_hackathon_ui
Copy-Item .env.example .env
```

Đường cài mới này **chưa được chạy thử** từ một bản clone sạch. Sáu gói `@cnma/*` lấy từ `packages/`.

## Chế độ AI

Không có khóa nào thì chạy mock. Trong `.env`: `MOCK_LLM=true` ép mock; `DEEPSEEK_API_KEY`, `GEMINI_API_KEY` hoặc `LOCAL_LLM_URL` chọn mô hình; VNPT xem 05.

## Kiểm tra

```powershell
npm run typecheck
npm test
npm run test:e2e           # DB tạm riêng, cổng 4029
npx tsx data/healthcare/validate.mjs
npm run build
npm run build --prefix app/8D_hackathon_ui
```

## Sự cố thường gặp

| Triệu chứng | Cách xử lý |
|---|---|
| `ERR_DLOPEN_FAILED` | Đang dùng sai Node; đặt lại `$env:Path` |
| Cổng 4018 hoặc 5554 bận | Tắt tiến trình đang giữ cổng |
| Trang trắng dữ liệu | Chưa `deploy:sqlite` |
