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

CSDL có từ trước khi có tài khoản: không cần tạo lại, máy chủ tự thêm ba bảng tài khoản khi khởi động.

## Tài khoản

- **Dùng thử:** chọn một trong bốn vai trò ở trang đăng nhập. Không cần mật khẩu, luôn là MOCK. Tắt bằng `DEMO_ACCOUNTS=false`.
- **Tài khoản riêng:** tab **Đăng ký**. Vẫn là MOCK cho tới khi gắn khóa API ở trang **Tài khoản & khóa API**.
- **Quản trị:** đặt trong `.env` rồi khởi động lại máy chủ.

| Biến | Ý nghĩa |
|---|---|
| `ADMIN_EMAILS` | Email quản trị, phân tách bằng dấu phẩy |
| `ADMIN_PASSWORD` | Mật khẩu quản trị, ít nhất 8 ký tự. Để trống nếu chỉ dùng Google |
| `APP_ENCRYPTION_KEY` | Ít nhất 32 ký tự. Thiếu thì không ai gắn được khóa API. Đổi thì mọi người phải gắn lại |
| `GOOGLE_CLIENT_ID` | Bật nút Google. Trống thì nút không hiện |

Tạo Google Client ID: vào https://console.cloud.google.com/apis/credentials → **Create credentials** → **OAuth client ID** → **Web application** → thêm `http://localhost:5554` và `http://localhost` (và địa chỉ thật của giao diện nếu đã triển khai) vào **Authorized JavaScript origins**. Không cần client secret. Màn hình đồng ý còn ở trạng thái **Testing** thì chỉ các Gmail khai trong **Test users** đăng nhập được; bấm **Publish app** để mở cho mọi người. Dán Client ID vào `GOOGLE_CLIENT_ID` rồi khởi động lại máy chủ. Gmail nằm trong `ADMIN_EMAILS` là quản trị; Gmail khác là người dùng thường và tự gắn khóa.

## Cài mới từ git

```powershell
# cài Node 22.20.0 trước
npm ci
npm ci --prefix app/8D_hackathon_ui
Copy-Item .env.example .env
```

Đã chạy thử từ một bản sạch lấy từ Git ngày 26/12/2026 (Windows): cài, build backend, build giao diện và chạy production đều đạt. Sáu gói `@cnma/*` lấy từ `packages/`.

## Chế độ AI

Khóa trong `.env` chỉ dành cho tài khoản quản trị: `DEEPSEEK_API_KEY`, `GEMINI_API_KEY`, `LOCAL_LLM_URL`, hoặc `<TÊN>_API_KEY` và `<TÊN>_MODEL` của nhà cung cấp khác (`OPENAI`, `ANTHROPIC`, `FPT`, `GROQ`…). Có nhiều khóa thì chọn bằng `AI_PROVIDER`. `MOCK_LLM=true` ép mọi người dùng mock. VNPT xem 05.

Ví dụ dùng GPT-6.1 Terra của OpenAI:

```
OPENAI_API_KEY=<khóa>
OPENAI_MODEL=gpt-6.1-terra
AI_PROVIDER=openai
```

Không đặt `OPENAI_BASE_URL` (biến đó dành cho mô hình chạy tại chỗ). Khởi động lại máy chủ; trang **Tài khoản & khóa API** của quản trị phải hiện "OpenAI (GPT)" và `gpt-6.1-terra`.

Người dùng khác gắn khóa của họ ở trang **Tài khoản & khóa API**: 14 nhà cung cấp có sẵn, thêm mục "Khác" cho mọi dịch vụ tương thích OpenAI.

Tài khoản OpenAI hạng thấp chỉ có 10.000 token mỗi phút và 50 lượt gọi mỗi ngày: một hồ sơ mất khoảng 9 phút (app tự chờ theo thời gian OpenAI báo) và mỗi ngày chỉ được vài hồ sơ. Thêm phương thức thanh toán để nâng hạng.

## Triển khai

Giao diện đặt trên **Vercel**. Máy chủ đặt ở nơi chạy liên tục, mặc định là **Render** (`render.yaml`): Vercel Functions gói Hobby dừng sau 300 giây và không giữ ổ đĩa, Vercel Daemons không nhận truy cập từ web, trong khi một lượt phân tích có thể lâu hơn thế và dữ liệu nằm trong SQLite.

1. **Máy chủ:** mở https://render.com/deploy?repo=https://github.com/DungTruong1610/8D_problem_solving/tree/claude/8d-healthcare-vnpt, đăng nhập, điền `ADMIN_EMAILS`, `ADMIN_PASSWORD`, `GOOGLE_CLIENT_ID`, `OPENAI_API_KEY`. Đợi `https://uit4lovpe-8d-healthcare.onrender.com/health` trả `ok`. Render cấp tên khác thì sửa địa chỉ trong `vercel.json` và `app/8D_hackathon_ui/vercel.json`.
2. **Giao diện:** nối kho Git với một dự án Vercel (Root Directory để trống), hoặc chép `dist` cùng `vercel.json` sang một thư mục riêng rồi chạy `vercel deploy --prod` ở đó. Đừng chạy lệnh này ở thư mục gốc: nó sẽ tải cả `.env` lên.
3. **Google:** thêm địa chỉ Vercel vào **Authorized JavaScript origins**.
4. **VNPT:** trong Render, mở dịch vụ → **Environment** → **Add variable** → **Import from .env**, dán sáu dòng `VNPT_SMART…` của `.env`, rồi **Save and deploy**. Access token SmartReader chỉ sống khoảng một ngày: hết hạn thì lấy token mới và sửa `VNPT_SMARTREADER_ACCESS_TOKEN` ở đó.

Gói Render miễn phí ngủ sau 15 phút không ai dùng, lần mở sau mất khoảng một phút, và **dữ liệu trở về ban đầu** (tài khoản, hồ sơ, khóa đã gắn). Muốn giữ dữ liệu thì dùng gói có Render Disk. Trên địa chỉ công khai, hãy đặt `ADMIN_PASSWORD` khó đoán hoặc để trống và chỉ đăng nhập quản trị bằng Google: ai vào được tài khoản này sẽ tiêu khóa AI trả phí.

## Kiểm tra

```powershell
npm run typecheck
npm test
npm run test:e2e           # DB tạm riêng, cổng 4029 và 4031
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
