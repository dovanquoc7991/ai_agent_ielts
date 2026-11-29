# QA-only process env overrides for Sprint 6 (sourced by the QA shell; no dotenv files are read or written)
export PATH="$LOCALAPPDATA/Microsoft/WinGet/Packages/PHP.PHP.8.3_Microsoft.Winget.Source_8wekyb3d8bbwe:$PATH"
export QA_DIR="$(cygpath -m /tmp/qa_s6)"
# Isolated MySQL QA database (create once, then migrate and seed with this env loaded):
#   mysql -uroot -e "CREATE DATABASE IF NOT EXISTS ielts_qa_s6 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
#   (cd ../backend && php artisan migrate --seed --no-interaction)
export DB_CONNECTION=mysql DB_DATABASE=ielts_qa_s6
export SESSION_DRIVER=database QUEUE_CONNECTION=sync MAIL_MAILER=log APP_ENV=local
export CACHE_STORE=database
export LOG_CHANNEL=stderr LOG_LEVEL=debug
export FRONTEND_URL=http://localhost:5173
export SANCTUM_STATEFUL_DOMAINS="localhost:5173,127.0.0.1:5173,localhost:8000"
export CORS_ALLOWED_ORIGINS="http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173"
export ADMIN_EMAIL=qa-admin@example.test ADMIN_PASSWORD='QaAdminPass#2026x'
export DEMO_CUSTOMER_EMAIL=qa-demo@example.test DEMO_CUSTOMER_PASSWORD='QaDemoPass#2026x'
export PAYMENTS_TEST_PROVIDER_ENABLED=true PAYMENTS_TEST_WEBHOOK_SECRET=qa-test-webhook-secret-s6
export PHP_CLI_SERVER_WORKERS=4
