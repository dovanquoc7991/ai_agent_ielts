# Phase 1 Security Review (static, OWASP Top 10)

Task S6-2. Scope: whole Phase 1 codebase (`backend/`, `frontend/`, `e2e/`). Method: code reading, grep scans, `npm audit`, git hygiene checks. No server was started, no `.env*` file was read, the dev SQLite DB was not touched, `php artisan test` was not run (this was a static review).

Verdict: no Critical findings and no exploitable code-level High finding. The code is carefully built (server-side pricing, owner-scoped lookups, signed webhooks, atomic confirmation). The High and Medium items are almost all deployment configuration that is unsafe by default (cookie flags, trusted proxies, security headers, test provider gate). They must be closed before go-live.

## Summary of findings

| ID | Sev | Title |
|----|-----|-------|
| SEC-01 | High (deploy) | Production session/CORS/Sanctum defaults are localhost and cookie is not `Secure` unless env is set |
| SEC-02 | Medium | Test-payment hard block only checks `APP_ENV === production`; staging with the flag lets any customer self-pay |
| SEC-03 | Medium | Trusted proxies / trusted hosts not configured (rate limits, lockout, audit IP, logo URL host) |
| SEC-04 | Medium | No security headers anywhere (CSP, HSTS, nosniff, Referrer-Policy, frame-ancestors, Permissions-Policy) |
| SEC-05 | Medium | Session revocation (password change/reset, suspension) only works with `SESSION_DRIVER=database` |
| SEC-06 | Low | Registration / email change confirm whether an email exists (422 unique) |
| SEC-07 | Low | Contact form limiter keyed on IP+email: rotating emails bypasses it; honeypot only |
| SEC-08 | Low | `composer audit` could not run (proxy SSL); PHP dependency CVE status unverified |
| SEC-09 | Low | `e2e/node_modules` (232 files) and `e2e/test-results` tracked in git; no `.gitignore` in `e2e/`; `frontend/.gitignore` lacks `.env*` |
| SEC-10 | Low | Logo fallback path (no GD) keeps WebP bytes unmodified; decompression memory at 4096x4096 |
| SEC-11 | Low | Reset/verify tokens live in SPA URLs: needs Referrer-Policy and token scrubbing |
| SEC-12 | Low | `logo_url` and sitemap host derived from request Host (`url()`) |
| SEC-13 | Info | Webhook accepts signed events without `amount`; single static secret, no rotation |
| SEC-14 | Info | Production admin bootstrap path undefined; QA credentials in repo test scripts |
| SEC-15 | Info | Sessions not encrypted, no absolute lifetime, `LOG_LEVEL` default debug |
| SEC-16 | Info | Suspended-account login returns 403 only after a correct password (minor oracle) |

## OWASP Top 10 checklist

| OWASP | Result |
|-------|--------|
| A01 Broken access control | Pass in code. Every customer query is scoped by `user_id` (cart `CartService.php` cartFor, orders `DashboardController.php:76-80`, `OrderService::cancelOwn`, payments, entitlements, test-complete `TestPaymentController.php:25`). Cross-user access is a 404, not 403. Admin group `routes/api.php:93` = `auth:sanctum` + `account.active` + `role:ADMIN` (+ `admin-access` Gate in `AdminRequest`). |
| A02 Cryptographic failures | Passwords `hashed` cast; HMAC-SHA256 + `hash_equals` for webhooks and session ids; session ids never exposed (HMAC-derived opaque id). Gaps: SEC-01 (cookie Secure), SEC-04 (HSTS), SEC-15. |
| A03 Injection | Pass. No user input reaches raw SQL (see section 3). XSS: see section 4. |
| A04 Insecure design | Strong: server-side price calculation, `expected_total` check, idempotency keys, single confirmation service, last-admin protection. SEC-02, SEC-07. |
| A05 Security misconfiguration | Fail until deployed correctly: SEC-01, 03, 04. |
| A06 Vulnerable components | `npm audit`: 0 vulnerabilities (frontend, frontend `--omit=dev`, e2e). `composer audit`: not run (SEC-08). |
| A07 Identification and authentication failures | Pass: session regeneration, failure-only login limiter, constant-ish work for unknown email, password policy min 10 mixed. SEC-05, 06. |
| A08 Software and data integrity | Webhook signature + timestamp window + event ledger unique `(provider,event_id)`. No unsafe deserialization found. CI dependency pinning not reviewed. |
| A09 Logging and monitoring | Audit trail with redaction (`AuditLogger.php:70`), request ids, authz denials audited. Failed webhooks logged with IP only. SEC-15. |
| A10 SSRF | No server-side fetch of user URLs found (social/og URLs are only rendered client-side). |

## 1. Authentication and session

What is correct:
- Sanctum SPA cookie mode only; `statefulApi()` in `bootstrap/app.php:19`. No bearer tokens are issued (`auth:sanctum` falls back to the `web` guard, `config/sanctum.php` guard `['web']`).
- Login (`LoginController.php`): `session()->regenerate()` after `login()` (fixation guard), one hash operation for unknown email, identical 422 `Invalid credentials.` for both cases, `abort_unless(hasSession())` so non-stateful origins cannot log in.
- Register also regenerates (`RegisterController.php:29`). Logout: `logout()`, `invalidate()`, `regenerateToken()` (`LogoutController.php`).
- Login limiter (`ThrottleLoginFailures.php`): 5 failures/min per IP+email and 30/min per IP, counted before the controller runs (no parallel-guess race), refunded on success.
- CSRF: the stateful middleware applies `ValidateCsrfToken` to every request whose Origin/Referer is in `SANCTUM_STATEFUL_DOMAINS`. Every state-changing route is in the `api` group, so all of them are covered (register, login, logout, forgot/reset, cart, checkout, admin, contact). Only `/webhooks/payments/{provider}` opts out (HMAC instead) and `GET /sitemap.xml` (read-only). Requests without Origin/Referer get no session and therefore cannot use cookie auth.
- Password/email change require `current_password`; password change and reset revoke other sessions (`UserSessions::revokeOthers`); suspension kills sessions and `EnsureAccountActive` blocks the next request.
- CORS (`config/cors.php`): explicit origin list (no `*`), `supports_credentials=true`, restricted headers/methods, paths limited to `api/*` and `sanctum/csrf-cookie`.

Findings:

### SEC-01 (High, deployment) Cookie and origin defaults
- `config/session.php:172` `'secure' => env('SESSION_SECURE_COOKIE')` is null by default, so the session and `XSRF-TOKEN` cookies are NOT `Secure` unless set. `domain` defaults to null, `same_site` to `lax`, `encrypt` to false.
- `config/sanctum.php:19` default stateful list is `localhost,...:5173,127.0.0.1:8000,::1`; `config/cors.php:9` default origins are `http://localhost:5173,http://127.0.0.1:5173`. If production env omits these, localhost origins stay trusted (a malicious local web app on the user's machine counts as a stateful origin) and the real SPA origin is not stateful, so login fails with 403.
- Scenario: deploy over HTTPS with only `APP_ENV=production`; cookies may be sent over a downgraded http request and are sniffable on hostile networks.
- Fix (production `.env`, no secrets): `SESSION_SECURE_COOKIE=true`, `SESSION_SAME_SITE=lax` (SPA and API must be same-site: e.g. `app.example.com` and `api.example.com`), `SESSION_DOMAIN=.example.com` (required so the SPA JS can read the `XSRF-TOKEN` cookie set by the API subdomain; omit only if both run on one host behind one proxy), `SESSION_HTTP_ONLY=true`, `SANCTUM_STATEFUL_DOMAINS=app.example.com` (host[:port], no scheme), `CORS_ALLOWED_ORIGINS=https://app.example.com`, `FRONTEND_URL=https://app.example.com`, `APP_URL=https://api.example.com`. Add a boot-time assertion (or deploy checklist item) that fails when `APP_ENV=production` and any of these still contain `localhost`/`127.0.0.1`. Consider `SESSION_ENCRYPT=true`.

### SEC-05 (Medium) Revocation depends on the database driver
- `UserSessions.php:17` `enabled()` returns false for any driver other than `database`; `revokeOthers` then returns 0. Password change (`ProfileController.php:70`), password reset (`PasswordResetController.php:47`) and suspension (`UserAdminService.php:44`) would silently leave stolen sessions alive on Redis/file/cookie drivers. (Suspension is still caught by `EnsureAccountActive` on the next request; password change/reset is not.)
- Fix: keep `SESSION_DRIVER=database` in production (document it as a requirement), or add `AuthenticateSession` (password-hash binding) to the stateful stack so other sessions die when the password hash changes, and assert the driver at boot.

### SEC-06 (Low) Account enumeration
- `RegisterRequest.php:26` `unique:users,email` returns 422 "email already taken" and `UpdateProfileRequest` does the same. Forgot-password and resend are correctly generic (202, work after response). Mitigated by `throttle:register` (5/min, 10/h per IP).
- Fix (optional): always answer 201/202 on register and send "you already have an account" mail; low priority for a public commerce site.

### SEC-16 (Info)
- `LoginController.php:44` returns 403 "account unavailable" only after a correct password, so an attacker needs the password already. Acceptable.

## 2. Authorization

Route table review (`routes/api.php`, `routes/web.php`):

| Group | Middleware | Ownership / role check | Result |
|-------|-----------|------------------------|--------|
| `/health`, `/packages`, `/faqs`, `/settings/public`, `/sitemap-data`, `/payment-methods`, `/sitemap.xml` | none (public) | read-only; settings via `publicMap()` excludes private keys twice (`is_public` and `privateKeys()`) | OK |
| `/contact` | throttle:contact | honeypot; stored plain text | OK (SEC-07) |
| `/webhooks/payments/{provider}` | throttle:webhooks, no session/CSRF | HMAC; 404 when provider disabled or secret unset | OK |
| `/auth/*` | per-route throttles | `resend` requires auth+active | OK |
| `/me*`, `/me/sessions*` | auth:sanctum, account.active | sessions resolved only among caller's own rows; opaque HMAC id; cannot revoke the current session | OK |
| `/account/*` | auth+active | queries `where user_id`; `Gate::authorize('view')` on top; 404 for foreign ids | OK |
| `/cart/*` | auth+active | cart resolved from `user_id`; item lookup `where cart_id` | OK (no IDOR) |
| `/checkout` | + ensure.verified, throttle:checkout | prices recomputed server-side; idempotency scoped `user_id` + fingerprint | OK |
| `/payments/{id}/test-complete` | auth+active | `user_id`, `provider=test`, `is_test`; 404 when provider not enabled | OK (SEC-02) |
| `/admin/*` | auth+active+`role:ADMIN` (single group, `routes/api.php:93`) + `admin-access` Gate in FormRequests | role denial is audited | OK |

- All admin routes live in the one `role:ADMIN` group; no admin route is outside it. The audit log is read-only (no write route).
- Mass assignment: `User::$fillable = name,email,password,phone,locale`; `role`, `status`, `email_verified_at` are only set with `forceFill` server-side (`RegisterController.php:20`, `UserAdminService.php`). Registration reads `safe()->only([name,email,password])`. Profile update uses `safe()->only([name,phone,locale])`. Order/Payment/Package `$fillable` contains sensitive columns, but a grep found no `$request->all()`/`create($request->...)` usage; every create goes through services with explicit arrays.
- Admin role changes: cannot change own role, last-admin protected, promotion requires verified + active, sensitive limiter 5/min, audited.
- No finding.

## 3. Input validation and SQL injection

- Form Requests exist for all auth, cart, checkout, contact and admin writes; inline `validate()` is used in `PaymentConfirmationController`, `TestPaymentController`, `uploadLogo`. Route parameters are constrained with `where()` (ULID `[A-Za-z0-9]{26}`, numeric ids, slug regex, 64-hex session id).
- Raw SQL: grep found `orderByRaw('expires_at IS NULL')` (`DashboardController.php:29,56`, `EntitlementService.php:203`), `selectRaw('COALESCE(SUM(tests_total - tests_used),0)')`, `selectRaw('status, count(*)')` (`OverviewController.php:48`) and `DB::raw('tests_used + '.(int) $cost)` (`EntitlementService.php:152`). All are constant strings or `(int)`-cast; no user input. No `whereRaw`/`DB::select`/`DB::statement` in `app/`.
- LIKE: admin search strips `%`, `_`, `\` (`AdminRequest.php:22-27`); the audit action filter does the same (`AuditLogController.php:38`); public package search (`Public/PackageController.php:44`) should be confirmed to use the same stripping (value is bound, so this is only a wildcard/perf matter, not injection).
- Sanitizing: `strip_tags` on names/contact fields is input-side hygiene; real protection is output encoding (React, mail text view). Note `strip_tags` can mangle legitimate text containing `<`; that is a UX issue, not security.
- Pagination caps (`perPage` max 50) prevent unbounded reads. No finding.

## 4. Output encoding, XSS and redirects

- Frontend grep (`src/`, non-test): the only `dangerouslySetInnerHTML` is `seo/JsonLd.tsx:7`, fed by `serializeJsonLd` (`seo/utils.ts:64`) which escapes `<`, `>`, `&`, U+2028/2029, so a `</script>` in a package name cannot break out. No `innerHTML`, `eval`, `new Function`, `document.write`, `postMessage`.
- Payment instructions (`features/orders/PaymentInstructions.tsx`) and contact messages (`pages/admin/MessagesPage.tsx`) are rendered as React text nodes. Mail template `mail/contact-received.blade.php` uses `{{ }}` (escaped, text mail). No `{!! !!}` in Blade.
- Links from admin-controlled settings: social/og URLs are validated server-side (`url:http,https` + `^https?://` regex, `SettingDefinitions.php:26`), so `javascript:` URLs cannot be stored. They are rendered with `rel="noopener noreferrer"`. The frontend does not re-validate scheme (`useContactInfo.ts:20`); defence in depth would be a scheme check in `settingUrl`.
- `mailto:`/`tel:` hrefs: tel strips non-digits; mailto uses admin-validated `email:rfc` (`encodeURIComponent` is used for admin message email).
- Open redirect: `features/auth/redirect.ts` `getSafeNext` rejects non-`/` starts, `//`, `\`, `://`, control chars, off-origin after `new URL`, auth paths, and `/admin` for non-admins, checking raw and once-decoded value. No other `window.location.href/assign/replace` assignment exists (only `reload()` and origin reads). No finding.
- API reset/verify links are built from `config('site.frontend_url')`, not from the Host header (good).

## 5. File upload (logo)

`LogoService.php` + `SettingsController::uploadLogo` (admin only, `throttle:admin-upload` 10/min):
- Type from content (`finfo` buffer + `getimagesizefromstring`, both must agree); whitelist png/jpeg/webp; SVG rejected; size limit `LOGO_MAX_KB` (2048) enforced both in validator and service; dimension 16..4096 px.
- GD re-encode strips metadata and any appended payload; fallback strips PNG ancillary chunks and JPEG APPn/COM by hand.
- Stored as `branding/logo-<32 hex random>.<ext>` with server-chosen extension (no client name, no traversal); delete only matches `^branding/logo-[a-f0-9]{32}\.(png|jpg|webp)$`.
- Served by the web server from `public/storage` with a content type derived from the extension.
- SEC-10 (Low): without the GD extension WebP is only header-checked (`validWebp` allows trailing bytes), so metadata/polyglot payload can persist, and `getimagesizefromstring` + GD decode of 4096x4096 needs about 64 MB. Fix: require `ext-gd` in `composer.json`, drop the manual fallback for WebP (reject), and serve `/storage` with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'` for that path. Ensure PHP execution is disabled for `public/storage`.

## 6. Payments

- Webhook (`PaymentWebhookController.php`, `WebhookSignature.php`): disabled (404) unless provider enabled AND secret configured; body capped at 64 KB; signature = HMAC-SHA256 over `"{timestamp}.{rawBody}"` using the raw body, `ctype_digit` timestamp, tolerance 300 s, `hash_equals`. Bad signatures are never written to the ledger. Replays: unique `(provider, event_id)` + `insertOrIgnore` returns DUPLICATE; business replay also blocked by state machine.
- Confirmation (`PaymentConfirmationService.php`): one DB transaction, order then payment row locks (fixed order), amount and currency re-checked in minor units (`int`), `fulfilled_at` NULL-guard + unique `(order_item_id, sequence)` for exactly-once entitlements, reference uniqueness, refunds only when full and untouched (otherwise `NEEDS_REVIEW`). Admin confirm and refund go through the same service (`PaymentConfirmationController.php`).
- Test provider hard block in every path: registry `usable()` (`PaymentProviderRegistry.php:62`), provider `isEnabled()` (`TestProvider.php:57`), `webhookSecret()` null when disabled, `guard()` in `initiate`/`parseWebhook`, `PaymentConfirmationController.php:30`, `TestPaymentController.php:24` (404 when not enabled), and `/payment-methods` lists only enabled providers.
- No secrets in logs: webhook rejection logs provider and IP only; audit redaction regex covers password/secret/token/authorization/api key/cookie; private settings (bank instructions) are replaced by `[redacted: private setting]` in the audit trail (`SettingsAdminService.php:17`).

### SEC-02 (Medium) Gate is exactly `APP_ENV === 'production'`
- `app()->environment('production')` is the only guard. A public staging/pre-prod host with `APP_ENV=staging` (or a typo such as `prod`) plus `PAYMENTS_TEST_PROVIDER_ENABLED=true` lets any verified customer call `POST /payments/{id}/test-complete` and obtain paid orders and entitlements for free.
- Fix: keep `PAYMENTS_TEST_PROVIDER_ENABLED=false` (the default) on every internet-facing environment; add a boot check that refuses to start when the flag is true and `APP_URL` is not a local/`.test` host; document in the deploy checklist. Also set `PAYMENTS_TEST_WEBHOOK_SECRET` only where the test provider is allowed.

### SEC-13 (Info)
- `TestProvider::parseWebhook` allows events without `amount`/`currency`, so the amount check is skipped (signed, so trusted). A real gateway adapter must require amount+currency for `payment.succeeded`.
- Single shared secret, no key id, no rotation window. For a real gateway use per-provider secrets, allow two active secrets during rotation, and keep the tolerance small. Webhook secret must come only from env/secret store.

## 7. Rate limits

| Endpoint | Limit |
|----------|-------|
| login | 5 failed/min per IP+email, 30 failed/min per IP |
| register | 5/min, 10/h per IP |
| forgot-password | 3/min per IP+email, 10/h per IP |
| reset-password | 5/min per IP |
| verify email | 10/min per IP; resend 3/min per user |
| password change | 5/min per user; profile 20/min |
| contact | 5/h per IP+email |
| cart writes 40/min, coupon 10/min, checkout 10/min, order cancel 10/min, test payment 20/min |
| webhooks | 120/min per IP+provider |
| admin | write 60/min, upload 10/min, confirm 30/min, role/refund 5/min |
| everything else | `api` 60/min per user or IP; session probe 120/min |

### SEC-07 (Low) Contact limiter bypass
- `AppServiceProvider.php:84` keys on `ip|email`; an attacker rotating the email field gets up to the global 60/min per IP of stored rows and queued mails (storage growth, support-inbox flooding). Fix: add a second `perHour(20)->by($ip)` bucket (and optionally CAPTCHA/Turnstile), cap message table growth with retention.

### SEC-03 (Medium) Trusted proxies and hosts not configured
- `bootstrap/app.php` has no `trustProxies()`/`trustHosts()`. Behind a load balancer, `$request->ip()` is the proxy IP: all users share one `login:ip` bucket (30 failed logins/min from anybody locks out everyone, and the per-IP register/forgot/contact limits become global), and audit `ip_address` is useless. If instead all proxies are blindly trusted, clients can spoof `X-Forwarded-For` to dodge per-IP limits.
- Fix: `$middleware->trustProxies(at: [<your LB CIDRs>], headers: Request::HEADER_X_FORWARDED_FOR | HEADER_X_FORWARDED_PROTO | HEADER_X_FORWARDED_HOST | HEADER_X_FORWARDED_PORT)` driven by env; `$middleware->trustHosts(at: [...])`.

### SEC-12 (Low)
- `LogoService::url()` uses `url('storage/...')`, so the public `logo_url` is built from the request Host. With a poisoned Host header the response (and any shared cache of `/settings/public`) can carry an attacker host. Fix with `TrustHosts` (SEC-03) or `config('app.url')`.

## 8. Sensitive data exposure

- `UserResource` exposes id, name, email, phone, locale, role, verification, created_at only; `password`, `remember_token` hidden. `AdminOrderResource` includes `ip_address`, `AdminContactMessageResource` ip (admin only, PII, document retention). Customer `OrderResource` does not expose `ip_address`, idempotency keys or `raw_payload`.
- Error envelope (`ApiErrorResponder.php`): 5xx message is `Server error.` unless `APP_DEBUG=true`; stack traces are never serialized; includes `request_id`. `APP_DEBUG` must be false in production (see section 12). `RequestId.php` only accepts `^[A-Za-z0-9._-]{8,64}$` (no log injection).
- Authenticated GETs rely on Laravel's default `Cache-Control: no-cache, private`; sensitive ones also send `no-store, private` (session probe, cart, checkout).
- SEC-15 (Info): `LOG_LEVEL` defaults to `debug`; set `LOG_LEVEL=warning` (or `error`) and `LOG_STACK=daily` in production. Email is hashed (HMAC) in failed-login audit rows (good); audit stores raw IP and user agent (GDPR retention policy needed). Sessions are stored unencrypted in the DB.

## 9. Security headers (SEC-04, Medium)

Neither Laravel nor the frontend sends any security header (grep for Strict-Transport-Security, Content-Security-Policy, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy found nothing in `backend/app`, `backend/public`, `frontend/index.html`, `frontend/public`). Vite builds static files; headers must be configured where they are served.

Where to configure:
- SPA (HTML + `/assets`): the static host/CDN/web server (nginx `add_header`, Caddy `header`, Netlify `_headers`, etc.). Laravel is not involved.
- API (`/api`, `/sanctum`, `/storage`): web server in front of PHP-FPM (preferred, also covers static `/storage` files) or a small global Laravel middleware for API responses.

Recommended SPA headers:
```
Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-xexW9EvyRz/I0ktXf5USp0dvaDDDTZlr1RocvDHwfok='; style-src 'self'; img-src 'self' data: https://api.example.com https:; font-src 'self'; connect-src 'self' https://api.example.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
Cross-Origin-Opener-Policy: same-origin
```
Recommended API headers: `X-Content-Type-Options: nosniff`, `Strict-Transport-Security` (same), `Referrer-Policy: no-referrer`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `Cache-Control: no-store` on authenticated JSON. `X-Frame-Options` is superseded by `frame-ancestors` (add `DENY` for legacy). `/storage/branding/*` additionally `Content-Security-Policy: default-src 'none'`.

CSP facts verified from the build:
- The only inline script is the theme bootstrap in `frontend/index.html:7-20` (reads `localStorage.theme`, sets `data-theme`). Its SHA-256 (identical in `frontend/index.html` and `frontend/dist/index.html`, 696 chars, LF line endings) is `sha256-xexW9EvyRz/I0ktXf5USp0dvaDDDTZlr1RocvDHwfok=`. Without the hash (or a nonce) a strict `script-src 'self'` blocks it and the first paint flashes the wrong theme.
- The hash is fragile: any edit, minification, or a CRLF checkout (`core.autocrlf`) changes it. Compute it in the build (small Vite plugin like `vite-plugins/robots.ts`, or a CI step that fails when the hash in the server config differs). Alternative: move the script to `/theme-init.js` (a file in `frontend/public/`, allowed by `'self'`), which removes the hash maintenance entirely (loses a little render-blocking performance only if not placed in head synchronously; it can stay a synchronous head script).
- JSON-LD `<script type="application/ld+json">` is a data block and is not governed by `script-src`. No inline `<style>`/`style=` in `dist/index.html`; React `style={{}}` uses CSSOM and is allowed without `'unsafe-inline'` (6 files use it; verify visually after enabling CSP). Fonts are self-hosted `@fontsource` (no Google Fonts); no third-party scripts. `img-src` must include the API origin (logo) and any admin-provided https `og_image` is only a meta tag (not fetched).
- Roll out first as `Content-Security-Policy-Report-Only`, then enforce.
- Note: cross-origin XHR is governed by `connect-src` (API origin) and `form-action`/`frame-ancestors` have no fallback to `default-src`, so list them explicitly as above.

## 10. Frontend storage

Findings from the grep: no tokens, passwords, or session data are stored. Inventory:
- `localStorage`: `theme` (light/dark/system), `cart.v1` (guest cart: package ids, slugs, quantities; validated and clamped on read, `guestCart.ts`).
- `sessionStorage`: verification-resend cooldown timestamp, banner dismissal flag, `post-verify-next` (`/checkout`), contact-form draft (name, email, subject, message; removed on submit, `ContactForm.tsx:25-52`; PII but tab-scoped), checkout idempotency key + fingerprint (`idempotency.ts`).
- `document.cookie` is only read for `XSRF-TOKEN` (`api/client.ts:40`), which is intentionally JS-readable. The session cookie is HttpOnly (`SESSION_HTTP_ONLY` default true).
- Any XSS would expose the contact draft and guest cart but not credentials. No finding.

## 11. Dependency audit

| Check | Result |
|-------|--------|
| `npm audit` in `frontend/` | found 0 vulnerabilities |
| `npm audit --omit=dev` in `frontend/` | found 0 vulnerabilities |
| `npm audit` in `e2e/` | found 0 vulnerabilities |
| `composer audit` | NOT RUN: `curl error 60 ... self-signed certificate in certificate chain` fetching `https://packagist.org/api/security-advisories/` (corporate proxy) |

SEC-08 (Low): PHP advisory status is unverified. Locked versions for reference: laravel/framework v13.44.1, laravel/sanctum v4.5.0, symfony/http-foundation and http-kernel v7.4.25, league/commonmark 2.10.10, league/flysystem 3.36.0, monolog 3.13.0, nesbot/carbon 3.15.1, guzzlehttp/guzzle 8.6.0. Action: run `composer audit --locked` from an unproxied machine or CI before release, and add both audits to CI.

## 12. Secrets and repository hygiene

- Secret scan (grep for `password|secret|token|api_key = '<literal>'` in `backend/app,config,routes,database/seeders`, `frontend/src`, `e2e`): no production secret, key, token, or private key committed. No `.env` is tracked (only `backend/.env.example`; its content was not read per instructions). `git ls-files` shows no `*.sqlite`, `*.key`, `*.pem`, or log files.
- `git check-ignore` confirms ignored: `backend/.env`, `database/database.sqlite`, `backend/vendor`, `frontend/node_modules`, `frontend/dist`, `backend/storage/logs/*`, `backend/storage/app/public/*`, `backend/public/storage`.
- Hardcoded test credentials exist only in QA scripts: `e2e/qa-env.sh:11-12`, `e2e/qa-env-s6.sh:11-13` (`qa-admin@example.test`, `qa-demo@example.test`, `qa-test-webhook-secret-s6`), `e2e/s3-helpers.ts:11`. They are throwaway values for a local temp DB, but they follow a predictable pattern; never reuse them anywhere real.

### SEC-09 (Low) Git hygiene
- `e2e/node_modules/**` (232 tracked files) and `e2e/test-results/.last-run.json` are committed; `e2e/` has no `.gitignore`. `frontend/.gitignore` does not list `.env`/`.env.*`, so a future `frontend/.env.production` would be committed (only `VITE_*` public values belong there, but the pattern invites mistakes).
- Fix: add `e2e/.gitignore` (`node_modules`, `test-results`, `playwright-report`), `git rm -r --cached e2e/node_modules e2e/test-results` (non-destructive to the working tree), and add `.env`, `.env.*`, `!.env.example` to `frontend/.gitignore`.

### SEC-14 (Info)
- `DatabaseSeeder` seeds the admin only in `local`/`testing`; `AdminUserSeeder` itself has no environment check (it only needs `ADMIN_EMAIL/ADMIN_PASSWORD`). There is no documented production admin bootstrap. Provide an `artisan` command or runbook step that creates the first admin interactively (strong password, verified) and warn against running `db:seed --class=AdminUserSeeder` with weak env passwords.

## 13. Laravel production checklist

Required before go-live (none of these can be proven from code):
1. `APP_ENV=production`, `APP_DEBUG=false`, a generated unique `APP_KEY` (also used by `UserSessions::opaque` and `AuditLogger::emailHash` HMACs, so rotating it invalidates sessions and email references), `APP_URL=https://...`.
2. Cookie/origin variables from SEC-01; `SESSION_DRIVER=database` (SEC-05); `SESSION_LIFETIME` per policy.
3. `PAYMENTS_TEST_PROVIDER_ENABLED=false` (default) and no `PAYMENTS_TEST_WEBHOOK_SECRET` (SEC-02); `PAYMENTS_MANUAL_ENABLED=true` with bank instructions entered in admin settings.
4. `composer install --no-dev --optimize-autoloader`; `php artisan config:cache route:cache event:cache view:cache`; never run `config:cache` before env is final (the env file is not read after caching).
5. `php artisan migrate --force`; seed only `WebsiteSettingsSeeder` and `FaqSeeder` (the `DatabaseSeeder` already restricts the rest to local/testing).
6. Queue worker (supervisor/systemd): `php artisan queue:work` with `QUEUE_CONNECTION=database|redis`. Verification, reset and contact emails are `ShouldQueue`; without a worker they are never delivered (`config/queue.php` default is `database`).
7. Scheduler: cron `* * * * * php artisan schedule:run` for `entitlements:expire` (`routes/console.php`, every 5 minutes). Access checks compute effective state on the fly, so a missed run is a reporting issue, not a security one.
8. `php artisan storage:link` (logo served from `public/storage`); web root must be `backend/public`; deny dotfiles, `storage/`, `vendor/`; no PHP execution under `public/storage`.
9. HTTPS everywhere with redirect, HSTS (SEC-04), trusted proxies/hosts (SEC-03).
10. Mail: real SMTP credentials via env, SPF/DKIM; `MAIL_SUPPORT_ADDRESS` or `contact_email` setting set.
11. Logging: `LOG_LEVEL=warning`, `LOG_STACK=daily`, log rotation, no `debug` in production. Monitor `authz.denied`, `auth.login_locked_out`, `payment.transition_rejected`, `payment.refund_needs_review`, `coupon.limit_overshoot` audit actions.
12. Backups of the database; DB user with least privilege; ensure the sqlite file is not used in production (use MySQL/PostgreSQL) and is not under the web root.
13. Remove or protect the default `/` welcome view (`routes/web.php:21`) and the `/up` health route if not needed publicly (they leak only liveness).

## Positive observations (keep)

Server-side price and coupon computation with `expected_total` mismatch handling; owner-scoped lookups returning 404; idempotent checkout bound to user and parameter fingerprint; single audited state-machine service for all payment transitions; webhook ledger and HMAC; last-admin and self-demotion guards; opaque session ids; generic forgot-password response with timing parity; redaction of secrets/private settings in the audit trail; strict `next` redirect validation; JSON-LD escaping; hardened logo pipeline.

## Prioritized remediation list

1. SEC-01 production env (Secure cookie, domain, stateful domains, CORS, URLs) plus a boot-time assertion.
2. SEC-04 security headers and CSP (hash `sha256-xexW9EvyRz/I0ktXf5USp0dvaDDDTZlr1RocvDHwfok=` or externalize the theme script), HSTS, nosniff.
3. SEC-03 trusted proxies and hosts.
4. SEC-02 guard the test provider beyond `production` string match; checklist.
5. SEC-05 enforce database session driver or add `AuthenticateSession`.
6. SEC-08 run `composer audit` off-proxy; add audits to CI.
7. SEC-09 untrack `e2e/node_modules` and fix `.gitignore` files.
8. SEC-07, 06, 10, 11, 12 hardening items; SEC-13 to 16 as documentation/runbook items.

## Commands actually run

- Reading and grep over `backend/app`, `backend/config`, `backend/routes`, `backend/database`, `frontend/src`, `frontend/index.html`, `e2e/`.
- `git ls-files`, `git check-ignore -v ...`, `git status --short` (read-only).
- `node -e` SHA-256 of the inline script in `frontend/index.html` and `frontend/dist/index.html`.
- `php composer.phar audit --no-interaction` (blocked: curl error 60, self-signed certificate in chain).
- `npm audit` in `frontend/`, `frontend/ --omit=dev`, and `e2e/` (0 vulnerabilities each).
- Not run by design: any server, `php artisan test`, anything touching `.env*` or the dev DB.
