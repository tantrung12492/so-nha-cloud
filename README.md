# Sổ Nhà · Local và Vercel + Supabase

## Mở trên laptop

1. Cài Node.js 22 trở lên nếu máy chưa có.
2. Mở thư mục này và nhấp **Mo-So-Nha.cmd**.
3. Trình duyệt mở tại http://localhost:3002. Giữ cửa sổ lệnh đang chạy khi sử dụng. Nhấn Ctrl+C để dừng.

Có thể chạy bằng PowerShell từ thư mục này với `npm install` (lần đầu) rồi `npm start`. Chế độ mặc định lưu ở `data/` trên laptop, không cần tài khoản cloud. Bản sao dữ liệu từ Sổ Nhà cũ nằm trong thư mục này và được loại khỏi Git/Vercel. Bản localhost:3000 cũ vẫn độc lập.

## Chuẩn bị Supabase

1. Tạo dự án tại https://supabase.com/dashboard.
2. Trong SQL Editor, chạy nội dung `sql/schema.sql`.
3. Trong Storage, tạo bucket **sonha-photos**, chọn loại private.
4. Trong Authentication, tạo một người dùng email và mật khẩu cho tài khoản sử dụng Sổ Nhà.
5. Lấy Project URL, publishable/anon key, secret/service_role key và chuỗi kết nối PostgreSQL từ mục Connect. Dùng chuỗi pooler phù hợp với ứng dụng serverless.

## Triển khai Vercel

1. Đưa thư mục dự án lên một repository GitHub. Không đưa `data/` hoặc `.env` vào repository.
2. Tại https://vercel.com/new, import repository này. Framework là Other, thư mục gốc là thư mục chứa `package.json` và `vercel.json`.
3. Trong Environment Variables, nhập `SONHA_MODE=cloud`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` và `DATABASE_URL` bằng giá trị của dự án Supabase. Các giá trị này chỉ dùng ở phía máy chủ.
4. Deploy. Mở URL Vercel được cấp và đăng nhập bằng tài khoản đã tạo.

Vercel và Supabase có các gói và giới hạn riêng. Vercel Hobby dành cho cá nhân/phi thương mại. Kiểm tra giá hiện hành trước khi dùng cho công việc.

## Chuyển dữ liệu từ laptop

Dữ liệu local và cloud tách riêng. Sau khi đã triển khai và kiểm tra đăng nhập, có thể nhập bản sao local bằng lệnh `npm run import:local`. Đặt tạm `SONHA_IMPORT_URL` (URL app cloud), `SONHA_IMPORT_EMAIL` và `SONHA_IMPORT_PASSWORD` trong tệp `.env` cục bộ. Mặc định đọc `data/listings.json`, hoặc đặt `SONHA_IMPORT_FILE` để chọn tệp khác. Xóa các thông tin nhập tạm khỏi `.env` sau khi xong.

Lệnh này tạo bản ghi mới và tải ảnh lên, không xóa dữ liệu gốc. Chạy lại sẽ tạo bản trùng. Nếu lỗi giữa chừng, kiểm tra các bản đã nhập trước khi chạy lại.

## Thử cloud từ localhost

Sao chép `.env.example` thành `.env`, điền các giá trị Supabase và đổi `SONHA_MODE=cloud`. Chạy `npm start`, mở http://localhost:3002 và đăng nhập. Dữ liệu lúc này dùng dự án Supabase đã chọn. Đổi lại `SONHA_MODE=local` và khởi động lại để dùng dữ liệu laptop.

## Cập nhật sau này

Sửa và thử trên localhost, cập nhật GitHub, rồi triển khai bản mới trên Vercel. Khi dùng preview cloud, nên chọn một dự án Supabase thử riêng để tránh sửa giỏ hàng đang dùng.

Namecheap, Cloudflare, Stripe, Resend, Clerk, PostHog, Sentry, Upstash và Pinecone là các dịch vụ tùy chọn. Bản này chưa tích hợp các dịch vụ đó. URL Vercel mặc định đủ để thử, chưa cần mua tên miền.

## Kiểm tra

`npm test` chạy kiểm thử API cloud với dịch vụ giả lập. Kiểm thử tích hợp thực tế cần dự án Supabase và cấu hình của ông.
