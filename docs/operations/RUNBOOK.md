# Runbook and User Guide (Phase 1)

Status: DRAFT (as-built operational guide)
Source: migrated from the former `docs/RUNBOOK.md` and `docs/USER_GUIDE.md`. Local setup scripts are documented in the root `README.md`.
Open operational items are tracked in `.claude/context/knowledge/KNOWN_ISSUES.md`.

---


Operations guide for the backend (`backend/`) and the frontend build (`frontend/`). Secrets must never be committed. Production deployment needs the owner's explicit approval.

## 1. Environment variables

Backend variables live in `backend/.env` (template: `backend/.env.example`; some variables below may be missing from it, see `.claude/context/knowledge/KNOWN_ISSUES.md`). Config values are read through `config/*.php`, so they work with `config:cache`. "Secret" means it must come from a secret store and never be committed or logged.

### Backend: application and database

| Name | Required | Default | Example | Purpose | Secret |
|---|---|---|---|---|---|
| `APP_NAME` | no | `Laravel` | `IELTS Store` | Name used in the session cookie name and mail from-name. The public site name comes from the admin setting `site_name`. | no |
| `APP_ENV` | yes | `production` in Laravel | `local`, `production` | `production` disables the test payment provider and demo seeders. | no |
| `APP_KEY` | yes | none | `base64:...` | Encryption key; generate with `php artisan key:generate`. Changing it logs everyone out. | yes |
| `APP_DEBUG` | yes | `true` in the skeleton | `false` | Must be `false` in production (no stack traces to clients). | no |
| `APP_URL` | yes | `http://localhost` | `https://api.example.com` | Base of the `public` disk URL config. Also the base of the Google/Facebook OAuth callback URL (ADR-012), so it must be the API's public origin with the same host as `VITE_API_URL`. | no |
| `DB_CONNECTION` | yes | `mysql` | `mysql` | Database driver. MySQL 8.4 is the only supported engine (ADR-007). | no |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | yes | `127.0.0.1`, `3306`, `ielts`, `root`, empty | `db.internal`, `3306`, `ielts`, `ielts_app` | Standard Laravel connection settings. | username: yes |
| `DB_PASSWORD` | for MySQL/PostgreSQL | none | | Database password. | yes |
| `LOG_CHANNEL`, `LOG_LEVEL` | no | Laravel defaults | `daily`, `warning` | Logging. Use a rotating channel in production. | no |

### Backend: SPA authentication, CORS, sessions

| Name | Required | Default | Example | Purpose | Secret |
|---|---|---|---|---|---|
| `FRONTEND_URL` | yes | `http://localhost:5173` | `https://www.example.com` | Links in emails (verify, reset) and absolute URLs in `/sitemap.xml`. Keep equal to `VITE_SITE_URL`. | no |
| `SANCTUM_STATEFUL_DOMAINS` | yes | `localhost:5173,127.0.0.1:5173` (plus app host) | `www.example.com` | Hosts (with port) whose requests use cookie sessions. Without a match, login returns 403. | no |
| `CORS_ALLOWED_ORIGINS` | yes | `http://localhost:5173,http://127.0.0.1:5173` | `https://www.example.com` | Comma-separated exact origins. Never a wildcard (credentials are allowed). | no |
| `SESSION_DRIVER` | yes | `database` | `database` | Must stay `database` (session list and revoke, revoke on suspend use the `sessions` table). | no |
| `SESSION_SECURE_COOKIE` | yes in production | unset | `true` | Send the session cookie only over HTTPS. Must be `true` in production (the session also carries the Google/Facebook sign-in `state`). | no |
| `SESSION_DOMAIN` | when API and SPA are on different subdomains | unset | `.example.com` | Cookie domain for the shared registrable domain. | no |
| `SESSION_SAME_SITE` | no | `lax` | `lax` | Cookie SameSite policy. Must stay `lax`: `strict` drops the cookie on the provider's redirect back and every Google/Facebook sign-in fails with `social_error=failed`; `none` weakens CSRF protection. | no |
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

### Backend: contact form robot check (ADR-011)

| Name | Required | Default | Example | Purpose | Secret |
|---|---|---|---|---|---|
| `TURNSTILE_SECRET_KEY` | yes in production | unset | from the Cloudflare Turnstile dashboard | Server-side secret used to verify `turnstile_token` on `POST /api/v1/contact`. Unset means no token is required (local development and automated tests only). Fail closed: if Cloudflare is unreachable, contact messages are rejected with 422. | yes |
| `TURNSTILE_SITE_KEY` | no (reference) | unset | from the same Turnstile widget | Public site key, read into `services.turnstile.site_key` for reference. The frontend uses `VITE_TURNSTILE_SITE_KEY`; set both to the same value. | no (public) |

Development: use Cloudflare's published test keys, never real keys. Always-pass pair: site key `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA`. The always-fail secret `2x0000000000000000000000000000000AA` exercises the 422 path. To develop without the widget at all, leave both unset on both sides.

### Backend: Google and Facebook sign-in (ADR-012)

| Name | Required | Default | Example | Purpose | Secret |
|---|---|---|---|---|---|
| `GOOGLE_CLIENT_ID` | no (feature off when unset) | unset | `1234-abc.apps.googleusercontent.com` | OAuth client id of the Google Cloud "Web application" client. | no |
| `GOOGLE_CLIENT_SECRET` | with `GOOGLE_CLIENT_ID` | unset | from Google Cloud | OAuth client secret. | yes |
| `FACEBOOK_CLIENT_ID` | no (feature off when unset) | unset | Meta App ID | Facebook Login app id. | no |
| `FACEBOOK_CLIENT_SECRET` | with `FACEBOOK_CLIENT_ID` | unset | Meta App Secret | Facebook Login app secret. | yes |

A provider is enabled only when BOTH its id and secret are set; otherwise its button is hidden (`social_providers` in `GET /api/v1/settings/public`) and its routes redirect to `/login?social_error=unavailable`. After changing them run `php artisan config:clear` (or re-cache). The OAuth callback (redirect URI) is built by the code as the absolute `{APP_URL}/api/v1/auth/{provider}/callback` (trailing `/` of `APP_URL` removed; never taken from the request `Host` header), so `APP_URL` must be exactly the API's public origin and that exact URI must be registered at the provider.

Setup:
- **Google** (Google Cloud Console > APIs & Services > Credentials > Create OAuth client ID > Web application). Configure the OAuth consent screen (app name, support email, privacy policy URL; scopes `openid`, `email`, `profile`). Authorised redirect URIs: development `http://127.0.0.1:8000/api/v1/auth/google/callback` (or `http://localhost:8000/...`, whichever host `APP_URL` and `VITE_API_URL` use), production `https://<api host>/api/v1/auth/google/callback`. Publish the consent screen (or add test users) before real users can sign in.
- **Facebook** (Meta for Developers > Create app > add the "Facebook Login" product). Valid OAuth Redirect URIs: development `http://127.0.0.1:8000/api/v1/auth/facebook/callback` (Facebook accepts `http` only for localhost-style development), production `https://<api host>/api/v1/auth/facebook/callback`. The app requests ONLY the `email` permission (default for Facebook Login; no App Review needed for it). Fill in the privacy policy URL and switch the app to Live mode for real users. Facebook accounts without a confirmed email return no email and are refused (`social_error=no_email`).
- The callback reads the Socialite `state` from the web session, so the API session cookie must survive the provider's redirect: keep `SESSION_SAME_SITE=lax` (not `strict`), and use the same host in `APP_URL`, `VITE_API_URL` and the registered redirect URI (`localhost` and `127.0.0.1` are different cookie hosts; a mismatch gives `social_error=failed`).
- Production: `SESSION_SECURE_COOKIE=true` and `SESSION_SAME_SITE=lax`.
- The routes are throttled at 20/min per IP; a visitor over the limit lands on `/login?social_error=rate_limited`.
- Account rules support staff may be asked about: Facebook never links to an existing account by email (the user signs in with the password and uses Connect on the profile page); a Google sign-in whose confirmed email matches a local account that was never verified takes that account over (password reset to unusable, other sessions and linked identities removed; audit `auth.social_claimed_unverified`), and the owner then sets a password with "Forgot password".
- The privacy policy must mention sign-in through Google and Facebook (ADR-012).

### Frontend (build time, public)

| Name | Required | Default | Example | Purpose | Secret |
|---|---|---|---|---|---|
| `VITE_API_URL` | yes for production builds | `http://localhost:8000` | `https://api.example.com` | Backend origin, no trailing slash. Also used for `robots.txt` and the sitemap link. | no (public) |
| `VITE_SITE_URL` | yes for production builds | `window.location.origin` at runtime | `https://www.example.com` | Public origin for canonical URLs, Open Graph and JSON-LD. Keep equal to `FRONTEND_URL`. | no (public) |
| `VITE_TURNSTILE_SITE_KEY` | yes for production builds | unset | Turnstile site key | Cloudflare Turnstile site key for the contact forms (ADR-011). Unset means the widget is not rendered; that works only if the server has no `TURNSTILE_SECRET_KEY`. Same value as backend `TURNSTILE_SITE_KEY`. | no (public) |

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
- Google / Facebook sign-in (ADR-012), if offered: production OAuth clients with the production redirect URIs `https://<api host>/api/v1/auth/{google|facebook}/callback`, `GOOGLE_*` / `FACEBOOK_*` set from the secret store, the Google consent screen published and the Facebook app in Live mode, and the privacy policy updated.
- Cloudflare Turnstile (ADR-011): `TURNSTILE_SECRET_KEY` (and `TURNSTILE_SITE_KEY`) set on the server, and the frontend built with `VITE_TURNSTILE_SITE_KEY` from the same widget. Real keys, not the test keys. In production the server also requires the token's `hostname` to equal the host of `FRONTEND_URL`, so `FRONTEND_URL` must be the exact public SPA origin (e.g. `www.` vs apex matters). Without the secret the contact form has no robot check; with the secret but no site key in the build, every contact message is rejected.

Database
- Database: MySQL 8.4 (ADR-007). Create the database with `utf8mb4` / `utf8mb4_unicode_ci`, then run `php artisan migrate --force` (forward-only, back up first, no rollback). The code avoids engine-specific SQL, and row locking is exercised by the test suite, which runs on MySQL.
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
- Cloudflare Turnstile (ADR-011): the contact forms load the widget script and render it in an iframe, so add `https://challenges.cloudflare.com` to both `script-src` and `frame-src`. Cloudflare's CSP guidance needs no `connect-src` entry for the widget itself (the server-side `siteverify` call is made by the backend, not the browser). If `frame-src` is not set, `child-src`/`default-src` apply instead and must allow that origin.

Before go-live also run `composer audit` and `npm audit`, and confirm the required terms, privacy and refund disclosures have been reviewed by the business and are available through the selected publication channel. Local policy pages are not shipped.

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
| 429 Too Many Requests | Throttling. Global limit is 60 requests per minute per IP for guests and 240 per user when signed in; login allows 5 failed attempts per minute per IP and email; register, forgot and reset, contact (5 per hour), checkout (10 per minute) and others have their own limits. Wait for `Retry-After`. Heavy automated tests hit this; space the requests. |
| Logo upload rejected | The server accepts only PNG, JPEG or WebP (checked from file content), up to `LOGO_MAX_KB`, 16 to 4096 px per side. SVG and GIF are refused (the admin design document mentions SVG; the API wins). |
| Logo shows 404 | `php artisan storage:link` was not run in this environment, or the web server does not serve `/storage`. |
| Sitemap links go to `/faq` and show "not found" | Known issue: the backend lists `/faq` but the SPA has no public FAQ page (see release notes). |
| Orders stay Pending after paying | Expected for bank transfer: an admin must confirm. For the test provider, it must be enabled (non-production only). |
| Access is not expiring in reports | The scheduler is not running. Access itself is still enforced live. Check the cron entry or `schedule:work`. |
| Blank pages or old data after deploy | Run `php artisan config:clear` and the cache commands again; rebuild the frontend if `VITE_*` values changed. |
| Contact form always answers 422 on `turnstile_token` | Missing token: the frontend was built without `VITE_TURNSTILE_SITE_KEY` while the server has `TURNSTILE_SECRET_KEY` (rebuild, or unset the secret in dev). "Robot check failed": the site key and secret come from different widgets, the domain is not allowed in the widget settings, the token's hostname differs from the host of `FRONTEND_URL` (production only), or the server cannot reach `challenges.cloudflare.com` (look for the "Turnstile verification unavailable" warning in the log; the check fails closed). A "Turnstile secret rejected by Cloudflare" warning (logged with the error codes only) means `TURNSTILE_SECRET_KEY` is wrong or empty. |
| Google/Facebook sign-in returns `social_error=failed` | The session cookie did not survive the round trip: `APP_URL`, `VITE_API_URL` and the registered redirect URI must use the same host, and `SESSION_SAME_SITE` must be `lax`. Also check that the redirect URI registered at the provider is exactly `{APP_URL}/api/v1/auth/{provider}/callback` and that the client secret is right (a provider error is logged as "Social sign-in provider error." with the exception class only). |
| Google/Facebook button missing | Both the client id and the secret must be set for that provider; run `php artisan config:clear` after changing them. |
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

- Terms (`/terms`) and Privacy (`/privacy-policy`) pages ship (2026-12-16). Run the deploy migration (`users.terms_version`); sign-up records the version in `config/legal.php`. Checkout continues to submit `accept_terms: true`.
- The site name, logo, contact details, social links, hero text, FAQ and SEO fields come from Admin settings; empty values are hidden, never invented.
- Favicon is still the Vite default until the brand is final.

---

# User Guide

This site sells access to IELTS mock tests and practice. It does not teach: there are no courses, classes or teachers. Button names below may differ slightly in the final wording.

## Part 1: For customers

### Browse packages
- Open "IELTS Packages" in the top menu. Only packages that are currently on sale are listed.
- Use search, filters (type, duration, number of tests) and sorting (price or popularity) to compare. Each card shows the price, any original price and discount, the number of tests, how long access lasts and what is included.
- Open a package for full details, usage restrictions and validity conditions.
- Package types: a number of tests; a monthly subscription; a yearly subscription; or a mix (for example tests plus a time limit). Both limits apply when a package has both, and access ends at whichever comes first when the package is set that way.

### Create an account and verify your email
1. Choose "Register" and enter your name, email and a password. The password needs at least 10 characters with an uppercase letter, a lowercase letter and a number.
2. We send a verification email. Open the link in it (it is valid for 60 minutes). You can ask for a new email from the banner shown in your account.
3. You can browse without verifying, but you must verify your email before you can check out (unless the site owner has turned this requirement off).
4. Forgot your password? Use "Forgot password" on the login page. The reset link is valid for 60 minutes and works once. For privacy, the message is the same whether or not an account exists.

### Buy a package
1. On a package, choose the buy button to add it to your cart. If you are not signed in, the cart is kept on your device and joins your account when you log in.
2. Open the cart. Quantity can be changed only for packages that allow several units (test-quantity packages); subscriptions are limited to one.
3. Enter a discount code if you have one. One code per order; it applies to the subtotal and cannot take the total below zero. Codes may have dates, usage limits and a one-use-per-customer rule.
4. Go to checkout, choose a payment method, accept the terms and place the order. The total is always calculated by the server. If a price changed while you were shopping, you are asked to review it before ordering.

### Pay by manual bank transfer
1. After you place the order, its status is Pending and you see the bank transfer instructions.
2. Make the transfer and use your order number (for example ORD-XXXXXXXX) as the payment reference, and pay the exact amount.
3. The business checks its bank account and confirms your payment by hand. This is not instant. Until then you have no access to the package.
4. When confirmed, the order becomes Confirmed and the package appears in your account.
5. If you change your mind before paying, you can cancel your own Pending order from the order page. Paid orders can only be refunded by the business.
If a "Test payment" option is shown, it is for testing only and takes no real money.

### Your account
- Overview: your active package, remaining tests, expiry date, number of orders and recent payments.
- My Packages: active and expired packages with remaining tests, start and end dates. Packages of the same test type add up; subscriptions bought while another is running start when the current one ends.
- Orders and Payments: history with status; open an order for items, totals and a timeline. The order page is your receipt (there are no PDF invoices).
- Profile: update name, phone and password. Changing your email needs your current password and requires verifying the new address again. You can see your signed-in devices and sign out others.

### Contact and support
Use the Contact page; messages go to the business. Contact details shown on the site are set by the business.

## Part 2: For administrators

Sign in with an administrator account and open the Admin area. Administrator accounts are created by the technical team; ordinary customers cannot reach it. Every change you make is recorded in the audit log (who, what, when).

### Packages
- Create a package: name, short and long description, type, price (and optional original price), number of tests or "unlimited", validity (value and unit), features list, status, featured flag, display order and maximum quantity per order.
- Status: Draft (hidden), Active (on sale; needs a price above zero), Inactive (hidden). Archive hides a package without deleting it; you can restore it.
- Editing or archiving a package never changes past orders or access customers already hold.
- Currency follows the site setting; you do not choose it per package.

### Orders
- Search and filter by order number, customer, status and date. Open an order for items, payments, access granted and timeline.
- Cancel: only for unpaid (Pending) orders.
- Refund: only for paid orders. A full refund of an order whose tests were not used revokes the access and marks the order refunded. If tests were already used, the system asks for your explicit decision first. Partial refunds are not supported. Important: refunding in the system does NOT send money; return the money through your bank yourself.

### Payments and confirming bank transfers
1. Open Payments and look at Pending payments (use the filters, or search by order number or customer email).
2. Check your bank statement for the same order number reference and the same amount.
3. Open the payment and verify it, adding the bank reference. Access is granted once, even if you click twice.
4. If the money is wrong or missing, mark the payment as failed with a reason (the order stays pending) or cancel the order.
Failed payments can be reviewed with the Failed filter. Test payments are labelled and never count as revenue.

### Coupons
Create a code (letters, numbers, dash, underscore), choose percent or fixed amount, set optional start and end dates, a minimum order, a total usage limit and a per-customer limit, and which packages it applies to. Disable a coupon to stop it at once. A coupon that has been used cannot be deleted (disable it) and its code cannot change. Usage counts paid orders only.

### Users
Search and filter users, view their orders and access. You can suspend or reactivate an account (a reason is required to suspend; the user is signed out everywhere). You cannot suspend yourself or the last remaining administrator. Changing a user's role asks for your password again.

### Website settings
Set the site name, tagline, logo (PNG, JPEG or WebP; SVG is not accepted), contact email, phone, address, social links, hero text and search-engine title and description. Anything left empty is hidden on the site; nothing is invented. Also set the private bank transfer instructions here; only customers who placed an order see them. Currency cannot be changed once an order exists.

### FAQ and messages
- FAQ: add, edit, hide, delete and reorder the questions shown on the site.
- Messages: contact form messages with status New, Read, Replied or Spam. Reply from your own email program; the system does not send replies.

### Audit log
A read-only list of admin and security actions that you can filter by action, person, item and date.
