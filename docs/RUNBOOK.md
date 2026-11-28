# Runbook

Operations guide for the backend (`backend/`) and the frontend build (`frontend/`). Secrets must never be committed. Production deployment needs the owner's explicit approval.

## 1. Environment variables

Backend variables live in `backend/.env` (template: `backend/.env.example`; some variables below may be missing from it, see `docs/BACKLOG.md`). Config values are read through `config/*.php`, so they work with `config:cache`. "Secret" means it must come from a secret store and never be committed or logged.

### Backend: application and database

| Name | Required | Default | Example | Purpose | Secret |
|---|---|---|---|---|---|
| `APP_NAME` | no | `Laravel` | `IELTS Store` | Name used in the session cookie name and mail from-name. The public site name comes from the admin setting `site_name`. | no |
| `APP_ENV` | yes | `production` in Laravel | `local`, `production` | `production` disables the test payment provider and demo seeders. | no |
| `APP_KEY` | yes | none | `base64:...` | Encryption key; generate with `php artisan key:generate`. Changing it logs everyone out. | yes |
| `APP_DEBUG` | yes | `true` in the skeleton | `false` | Must be `false` in production (no stack traces to clients). | no |
| `APP_URL` | yes | `http://localhost` | `https://api.example.com` | Base of the `public` disk URL config. | no |
| `DB_CONNECTION` | yes | `sqlite` | `mysql`, `pgsql` | Database driver. Production engine is still undecided. | no |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME` | for MySQL/PostgreSQL | sqlite file | `db.internal`, `3306`, `ielts`, `ielts_app` | Standard Laravel connection settings. | username: yes |
| `DB_PASSWORD` | for MySQL/PostgreSQL | none | | Database password. | yes |
| `LOG_CHANNEL`, `LOG_LEVEL` | no | Laravel defaults | `daily`, `warning` | Logging. Use a rotating channel in production. | no |

### Backend: SPA authentication, CORS, sessions

| Name | Required | Default | Example | Purpose | Secret |
|---|---|---|---|---|---|
| `FRONTEND_URL` | yes | `http://localhost:5173` | `https://www.example.com` | Links in emails (verify, reset) and absolute URLs in `/sitemap.xml`. Keep equal to `VITE_SITE_URL`. | no |
| `SANCTUM_STATEFUL_DOMAINS` | yes | `localhost:5173,127.0.0.1:5173` (plus app host) | `www.example.com` | Hosts (with port) whose requests use cookie sessions. Without a match, login returns 403. | no |
| `CORS_ALLOWED_ORIGINS` | yes | `http://localhost:5173,http://127.0.0.1:5173` | `https://www.example.com` | Comma-separated exact origins. Never a wildcard (credentials are allowed). | no |
| `SESSION_DRIVER` | yes | `database` | `database` | Must stay `database` (session list and revoke, revoke on suspend use the `sessions` table). | no |
| `SESSION_SECURE_COOKIE` | yes in production | unset | `true` | Send the session cookie only over HTTPS. | no |
| `SESSION_DOMAIN` | when API and SPA are on different subdomains | unset | `.example.com` | Cookie domain for the shared registrable domain. | no |
| `SESSION_SAME_SITE` | no | `lax` | `lax` | Cookie SameSite policy. | no |
| `SESSION_LIFETIME` | no | `120` | `120` | Session lifetime in minutes. | no |

### Backend: mail and queue

| Name | Required | Default | Example | Purpose | Secret |
|---|---|---|---|---|---|
| `MAIL_MAILER` | yes | `log` | `smtp` | `log` writes emails to `storage/logs` (dev). Use a real transport in production. | no |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_SCHEME` | with `smtp` | `127.0.0.1`, `2525` | `smtp.provider.com`, `587` | SMTP connection. | username: yes |
| `MAIL_PASSWORD` | with `smtp` | none | | SMTP password. | yes |
| `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` | yes in production | `hello@example.com`, `APP_NAME` | `no-reply@example.com` | Sender of all emails. | no |
| `MAIL_SUPPORT_ADDRESS` | recommended | unset | `support@example.com` | Receives contact-form notifications. If unset, the public `contact_email` setting is used; if neither exists the message is stored and logged only. | no |
| `QUEUE_CONNECTION` | yes | `database` | `database`, `sync` | Mail is queued. With `database` a worker must run. `sync` is for development only. | no |

### Backend: seeders (local only)

| Name | Required | Default | Example | Purpose | Secret |
|---|---|---|---|---|---|
| `ADMIN_EMAIL` | to seed an admin | unset | `admin@example.test` | Email of the administrator created by `AdminUserSeeder`. | no |
| `ADMIN_PASSWORD` | to seed an admin | unset | | Password of that admin (policy: 10 to 72 characters, upper, lower, number). Remove after seeding. | yes |
| `DEMO_CUSTOMER_EMAIL`, `DEMO_CUSTOMER_PASSWORD` | no | unset | | Local demo customer; skipped silently when unset. Never set in production. | password: yes |

### Backend: payments and uploads

| Name | Required | Default | Example | Purpose | Secret |
|---|---|---|---|---|---|
| `PAYMENTS_DEFAULT_PROVIDER` | no | `manual` | `manual` | Provider used for zero-total orders and listed first. | no |
| `PAYMENTS_MANUAL_ENABLED` | no | `true` | `true` | Enables bank transfer confirmed by an admin. | no |
| `PAYMENTS_TEST_PROVIDER_ENABLED` | no | `false` | `false` | Enables the labelled test provider. Ignored (always off) when `APP_ENV=production`. Keep `false` outside dev and QA. | no |
| `PAYMENTS_TEST_WEBHOOK_SECRET` | no | unset | long random string | HMAC secret for `POST /api/v1/webhooks/payments/test`; unset means that endpoint answers 404. Never needed in production. | yes |
| `PAYMENTS_WEBHOOK_TOLERANCE` | no | `300` | `300` | Allowed clock skew (seconds) for `X-Webhook-Timestamp`. | no |
| `LOGO_MAX_KB` | no | `2048` | `2048` | Maximum logo upload size in KB. | no |

### Frontend (build time, public)

| Name | Required | Default | Example | Purpose | Secret |
|---|---|---|---|---|---|
| `VITE_API_URL` | yes for production builds | `http://localhost:8000` | `https://api.example.com` | Backend origin, no trailing slash. Also used for `robots.txt` and the sitemap link. | no (public) |
| `VITE_SITE_URL` | yes for production builds | `window.location.origin` at runtime | `https://www.example.com` | Public origin for canonical URLs, Open Graph and JSON-LD. Keep equal to `FRONTEND_URL`. | no (public) |

Values are baked into the bundle at `npm run build`; changing them requires a rebuild. Other variables not listed (`REDIS_*`, `AWS_*`, `SQS_*`, `BEANSTALKD_*`, `SANCTUM_TOKEN_PREFIX`, `SESSION_*` extras) exist in the framework config but are not used by this project.

## 2. Production checklist

Do not deploy without the owner's approval.

Environment
- `APP_ENV=production`, `APP_DEBUG=false`, a unique `APP_KEY` (back it up; losing it invalidates sessions).
- HTTPS everywhere with HSTS at the proxy. `SESSION_SECURE_COOKIE=true`. SPA and API on the same registrable domain (cookie auth), `SESSION_DOMAIN` if on sibling subdomains.
- `FRONTEND_URL`, `SANCTUM_STATEFUL_DOMAINS`, `CORS_ALLOWED_ORIGINS` set to the real origin(s), no wildcard.
- Real mail transport and `MAIL_FROM_*`, `MAIL_SUPPORT_ADDRESS`.
- `PAYMENTS_TEST_PROVIDER_ENABLED=false` and `PAYMENTS_TEST_WEBHOOK_SECRET` unset. The test provider is hard-blocked in production, but do not rely on that alone.
- No `ADMIN_PASSWORD` or `DEMO_CUSTOMER_*` left in the environment.

Database
- Production engine (MySQL or PostgreSQL) is NOT decided yet; SQLite must not be used in production. Decide, then run `php artisan migrate --force` (forward-only, back up first, no rollback). The code avoids engine-specific SQL, but row locking and parallel-confirmation behaviour should be verified once on the chosen engine (SQLite ignores `lockForUpdate`; unique indexes carry the guarantee there).
- Automated backups and a tested restore. Take a backup before every migration.

Deploy steps (backend)
```
composer install --no-dev --optimize-autoloader
php artisan migrate --force
php artisan db:seed --force          # settings and FAQs only in production (idempotent)
php artisan storage:link             # once per environment
php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan queue:restart
```
Create the first admin with `php artisan db:seed --class=AdminUserSeeder --force` with `ADMIN_EMAIL`/`ADMIN_PASSWORD` set temporarily, then unset the password and change it in the UI. There is no create-admin command.

Processes
- Queue worker under a supervisor (supervisord or systemd), restarted on deploy: `php artisan queue:work --tries=3`. Without it no verification, reset or contact email is sent.
- Scheduler: cron entry `* * * * * cd /path/to/backend && php artisan schedule:run >> /dev/null 2>&1`. It runs `entitlements:expire` every 5 minutes. Access checks never depend on it (they compute expiry live); it only syncs stored status for reports.
- Writable directories for the PHP user: `storage/` and `bootstrap/cache/`. `public/storage` must be a symlink to `storage/app/public`.
- Web server: serve `frontend/dist/` as static files with fallback to `index.html`; send `/api`, `/sanctum`, `/sitemap.xml` and `/storage` to Laravel `public/`. Long cache for hashed assets, no-cache for `index.html`.
- Uptime check on `GET /api/health` (no database, no session).

Frontend build
```
cd frontend
npm ci
npm run build        # tsc -b then vite build, with VITE_API_URL and VITE_SITE_URL set
```

Logging and monitoring
- Use a rotating channel (for example `daily`, 14 days) and ship logs. Each response has `X-Request-Id`; ask users for it when debugging. Logs must not contain passwords or secrets; audit rows are in the `audit_logs` table (admin actions are append-only through the API).
- Review `audit_logs` for `payment.refund_needs_review`, `payment.transition_rejected`, `coupon.limit_overshoot` and `authz.denied`.

Security headers and CSP (guidance, set at the proxy or frontend host; not implemented in the repository)
- `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `frame-ancestors 'none'` (or `X-Frame-Options: DENY`).
- CSP: `default-src 'self'`; `script-src 'self'`; `style-src 'self'`; `img-src 'self' data:` plus the logo origin; `connect-src 'self'` plus the API origin if different; `font-src 'self'` (fonts are self-hosted). The theme script in `index.html` is inline: either allow its hash or move it to a file before enforcing CSP. Test in report-only mode first.

Before go-live also run `composer audit` and `npm audit`, and confirm the legal pages have been reviewed by the business (see section 6).

## 3. Manual payment operations (bank transfer)

How it works: a customer places an order and chooses Bank transfer. The order and payment are `PENDING`. No access is granted yet. The customer sees the bank details the admin configured and must quote the order number (for example `ORD-7K3M9QXA`) as the transfer reference.

Setting up instructions (once)
1. Admin, Settings: fill the private payment instructions (free text and optional label/value fields such as account name, IBAN). If empty, customers are told to contact support.
2. Check the currency setting before the first order; it cannot change once any order exists.

Confirming a payment
1. Admin, Payments: filter by status Pending, or search by order number, customer email or payment id.
2. Match the bank statement line to the order: same order number as reference, same amount and currency, expected customer.
3. Open the payment and choose "Verify payment" (the API action is "confirm"). Enter the bank's transaction reference (optional in the API, the admin design asks for it) and a note. A reference already used for another payment is rejected. Button wording may differ slightly from this text.
4. Result: payment `PAID`, order `CONFIRMED`, access granted exactly once (repeating the action grants nothing more), coupon use recorded, audit entry `payment.confirmed` with the admin recorded.

If the money did not arrive or does not match: use "Mark as failed" with a reason (the order stays Pending and can still be confirmed later), or cancel the order. A customer may cancel their own Pending order.

Refunds do not move money. Refund in the admin only changes the records: payment and order become `REFUNDED`, access is revoked, and a coupon use is released. The actual bank refund must be made by the business outside the system, and the amount should be agreed first.
- A full refund of an order whose tests were not used is processed directly.
- If tests were already used, the admin must explicitly confirm the decision (otherwise the system answers that a decision is required).
- Partial refunds are not supported in Phase 1 (rejected with no change).
- Only admins can refund; customers cannot.

Test payment provider: shows a "test" label, takes no money and is not available in production. Test payments never count as revenue.

## 4. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Login returns 403 or the session is lost, CORS errors in the console | Origin mismatch. Use one host consistently: either `localhost` or `127.0.0.1` for BOTH the SPA and the API (cookies are per host). Check `SANCTUM_STATEFUL_DOMAINS`, `CORS_ALLOWED_ORIGINS`, `FRONTEND_URL`, `VITE_API_URL`. Clear cookies after changing them, and run `php artisan config:clear` if config was cached. |
| 419 `csrf_token_mismatch` | The CSRF cookie is missing or stale. The SPA calls `GET /sanctum/csrf-cookie` first; make sure the browser allows cookies for the API host and that `credentials: include` is not blocked by CORS. Reload the page. |
| Verification or reset email never arrives | Mail is queued. Start `php artisan queue:work` (or set `QUEUE_CONNECTION=sync` for dev). With `MAIL_MAILER=log` read `backend/storage/logs/laravel.log`. Check `php artisan queue:failed` for failed jobs. |
| 429 Too Many Requests | Throttling. Global limit is 60 requests per minute per IP (per user when signed in); login allows 5 failed attempts per minute per IP and email; register, forgot and reset, contact (5 per hour), checkout (10 per minute) and others have their own limits. Wait for `Retry-After`. Heavy automated tests hit this; space the requests. |
| Logo upload rejected | The server accepts only PNG, JPEG or WebP (checked from file content), up to `LOGO_MAX_KB`, 16 to 4096 px per side. SVG and GIF are refused (the admin design document mentions SVG; the API wins). |
| Logo shows 404 | `php artisan storage:link` was not run in this environment, or the web server does not serve `/storage`. |
| Sitemap links go to `/faq` and show "not found" | Known issue: the backend lists `/faq` but the SPA has no public FAQ page (see release notes). |
| Orders stay Pending after paying | Expected for bank transfer: an admin must confirm. For the test provider, it must be enabled (non-production only). |
| Access is not expiring in reports | The scheduler is not running. Access itself is still enforced live. Check the cron entry or `schedule:work`. |
| Blank pages or old data after deploy | Run `php artisan config:clear` and the cache commands again; rebuild the frontend if `VITE_*` values changed. |
| Cannot create an admin | There is no create-admin command. See the seeder instructions in section 2. |

## 5. Intentionally not built in Phase 1

- The exam and practice interface (Listening, Reading, Writing, Speaking, timers, scoring, question bank, results). Phase 2. Only the entitlement checks (`EntitlementService::canAccess`, `consume`) exist for it.
- A real payment gateway (Stripe, VNPay and others) and card payments. Needs a business decision and credentials from the owner.
- PDF invoices (the order detail page is the receipt) and tax calculation (prices are tax-inclusive, tax rate setting is off).
- Internationalisation (English only; strings are structured for later).
- Recurring billing and auto-renewal (renewal means buying again), partial refunds, a customer "retry payment" button, a separate subscriptions table.
- Server-side rendering or prerendering (SEO Tier 1 only: per-route meta, sitemap, JSON-LD; social link previews show generic text).
- Courses, classes, teachers, videos, booking: out of product scope.
- A create-admin command, guest checkout, multiple currencies.

## 6. Other notes

- Legal pages (Terms, Privacy, Refund) are neutral drafts marked "to be reviewed by the business" and set `noindex` until the `LEGAL_REVIEWED` flag in `frontend/src/features/constants.ts` is changed by a developer after review.
- The site name, logo, contact details, social links, hero text, FAQ and SEO fields come from Admin settings; empty values are hidden, never invented.
- Favicon is still the Vite default until the brand is final.
