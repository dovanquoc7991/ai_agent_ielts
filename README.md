refer website https://ieltsx.uz/

chat gpt prompt
https://chatgpt.com/share/6b0ab995-a8c0-83ec-aa6a-3d5a48397536

1. Chạy bản dev
Mở 3 terminal riêng.

Terminal 1: Backend (cổng 8000)


$env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
cd c:\Users\a5150405\Videos\2027\others\web\AI_agent\backend
php artisan serve --host=127.0.0.1 --port=8000
Terminal 2: Frontend (cổng 5173)


cd c:\Users\a5150405\Videos\2027\others\web\AI_agent\frontend
npm run dev -- --host 127.0.0.1 --port 5173
Terminal 3 (tùy chọn): hàng đợi email. Email xác thực và đặt lại mật khẩu gửi qua queue, nên cần khi muốn nhận mail:


cd c:\Users\a5150405\Videos\2027\others\web\AI_agent\backend
php artisan queue:work
Cách khác, đặt QUEUE_CONNECTION=sync trong backend/.env để mail gửi ngay, không cần terminal này. Với mailer log, nội dung mail nằm trong backend/storage/logs/.

Mở trình duyệt tại http://127.0.0.1:5173. Hãy dùng 127.0.0.1, vì localhost:5173 đang bị dự án HuyNguyen chiếm.

2. Chạy lần đầu (nếu máy mới)

cd backend
composer install
copy .env.example .env      # nếu chưa có .env
php artisan key:generate
php artisan migrate
php artisan db:seed         # dữ liệu mẫu: gói, FAQ, cài đặt, mã giảm giá
php artisan storage:link    # để logo tải lên hiển thị được
cd ..\frontend
npm install
Muốn có tài khoản admin, đặt ADMIN_EMAIL và ADMIN_PASSWORD trong backend/.env rồi chạy lại php artisan db:seed.

3. Build production

cd c:\Users\a5150405\Videos\2027\others\web\AI_agent\frontend
npm run build         # chạy tsc kiểm tra kiểu rồi build, kết quả nằm trong frontend/dist
npm run preview -- --host 127.0.0.1 --port 4173    # xem thử bản build tại http://127.0.0.1:4173
Khi preview ở cổng 4173, cổng này phải nằm trong CORS_ALLOWED_ORIGINS của backend, nếu không trang gói sẽ báo lỗi API. Khi build thật, đặt VITE_API_URL (địa chỉ API) và VITE_SITE_URL (địa chỉ web công khai) trước khi build, vì chúng được nhúng vào bản build và dùng sinh robots.txt.

Backend không cần build. Khi đưa lên production, chạy:


php artisan config:cache
php artisan route:cache
php artisan view:cache
4. Chạy test

cd backend;  php artisan test
cd ..\frontend; npm test; npm run lint; npx tsc --noEmit -p tsconfig.app.json
