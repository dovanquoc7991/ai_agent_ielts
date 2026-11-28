# API Contract

Base URL (dev): `http://localhost:8000` (`php artisan serve`). Frontend reads it from `VITE_API_URL` (no trailing slash). Vite dev origin: `http://localhost:5173`.

Versioning: all product endpoints live under `/api/v1`. `/api/health` stays unversioned.

## Conventions

- Send `Accept: application/json`. All `/api/*` responses are JSON.
- Success: single resource `{ "data": {...} }`; list `{ "data": [...], "links": {...}, "meta": {...} }` (Laravel pagination: `meta.current_page, per_page, total, last_page, ...`).
- Money: `{ "amount": 2900, "currency": "USD" }`, `amount` is an integer in minor units (cents). Format on the client with `Intl.NumberFormat`.
- Dates: ISO 8601.
- Every response carries `X-Request-Id` (inbound `X-Request-Id` matching `[A-Za-z0-9._-]{8,64}` is echoed, otherwise a ULID is generated).
- Rate limit: 60 requests/min per IP (per user when authenticated) on `/api/*` except `/api/health`; 429 with `Retry-After`.

### Error envelope (all non-2xx on `/api/*`)

```json
{ "message": "Human readable summary", "code": "validation_failed", "errors": { "field": ["..."] }, "request_id": "01J..." }
```

`errors` is present only for 422. `code` values: `validation_failed` (422), `unauthenticated` (401), `forbidden` (403), `not_found` (404), `method_not_allowed` (405), `conflict` (409), `csrf_token_mismatch` (419), `rate_limited` (429), `server_error` (5xx, no internals unless APP_DEBUG), `http_error` (other).

## GET /api/health

- Auth: none. No DB, no session, no throttle.
- 200: `{ "status": "ok", "time": "2026-11-28T10:15:30+00:00" }` (ISO 8601).
- 405 for non-GET methods (error envelope).

## GET /api/v1/packages

Public. Returns only packages with status ACTIVE and not archived (DRAFT, INACTIVE, soft-deleted never appear).

Query params (all optional, validated; invalid -> 422):

| param | values |
|---|---|
| `type` | `TEST_QUANTITY`, `MONTHLY`, `YEARLY`, `HYBRID` |
| `validity_unit` | `DAY`, `MONTH`, `YEAR` |
| `validity_value` | integer 1..65535 (combine with `validity_unit`) |
| `unlimited` | boolean; `1` unlimited-tests only, `0` limited only |
| `tests_min`, `tests_max` | integer range on `tests_total` (unlimited packages have null and never match a range) |
| `featured` | `1` featured only |
| `q` | search in name and short description, max 100 chars |
| `sort` | `display_order` (default), `price_asc`, `price_desc`, `popularity` (paid order count, then display order), `newest` |
| `page`, `per_page` | default 12, max 50 |

200 item shape (list and detail):

```json
{
  "id": 1, "slug": "sample-20-tests", "name": "20 Tests Pack", "short_description": "...",
  "type": "TEST_QUANTITY",
  "price": { "amount": 5900, "currency": "USD" },
  "original_price": { "amount": 7900, "currency": "USD" },
  "discount_percent": 25,
  "tests_total": 20, "unlimited_tests": false,
  "validity": { "value": 1, "unit": "MONTH" },
  "expires_with_duration": true,
  "is_featured": true, "max_quantity_per_order": 5,
  "features": [ { "label": "...", "feature_key": null, "is_highlight": true } ]
}
```

`original_price`, `discount_percent` (derived, integer %), `validity`, `tests_total` are `null` when not applicable. `validity: null` = no expiry.

## GET /api/v1/packages/{slug}

Public. Same item plus `description`, `usage_restrictions`, `meta_title`, `meta_description`, `updated_at` inside `data`, and a top-level `related` array (up to 3 active packages of the same type, same item shape without the detail fields):

```json
{ "data": { ... }, "related": [ ... ] }
```

404 `not_found` for unknown, DRAFT, INACTIVE or archived slugs.

## GET /api/v1/settings/public

Public. `{ "data": { "<key>": <value>, ... } }`, a flat object of settings flagged public (empty settings serialize as `{}`). Values may be string, boolean, null, array. Seeded keys: `site_name`, `site_tagline`, `logo_path`, `currency`, `tax_rate` (null = off), `email_verification_required_for_checkout`, `contact_email`, `phone`, `address`, `social_facebook|instagram|youtube|x`, `hero_title`, `hero_subtitle`, `faq` (array), `seo_title`, `seo_description`, `og_image`. Empty string/null/[] means "not configured": the UI must hide the element, never invent content. Private keys (e.g. bank transfer instructions) are never returned. Server-cached; updated when a setting changes.

Additional optional public keys (empty by default, hide when empty): `support_hours`, `social_linkedin`, `social_tiktok`. The `faq` settings key is legacy/unused; FAQs come from `GET /api/v1/faqs`.

## POST /api/v1/contact

Public. Body: `name` (required, 2..120), `email` (required, valid, max 254), `subject` (optional, max 200), `message` (required, 10..5000), `website` (honeypot: must be sent empty/omitted by the UI; hidden field). Input is trimmed, tags stripped.

- 201: `{ "message": "Thank you. Your message has been received." }`. The honeypot case returns the identical 201 and stores nothing.
- 422 `validation_failed` with `errors`.
- 429 `rate_limited` with `Retry-After`: limit 5 per hour per IP + email (in addition to the global limit).
- A notification mail is queued to env `MAIL_SUPPORT_ADDRESS`, else the public `contact_email` setting; if neither is configured the message is stored and a log line is written. Response never reveals either.

## GET /api/v1/faqs

Public. Optional `scope=home|packages` (else 422). Returns active entries ordered by `sort_order`, then `id` (all scopes if no scope given):
`{ "data": [ { "id", "question", "answer", "scope", "sort_order" } ] }`. Seeded entries are neutral product-mechanics text and are editable by admin later (table `faqs`).

## GET /api/v1/sitemap-data

Public. `{ "data": { "static_routes": ["/", "/packages", "/faq", "/contact"], "packages": [ { "slug", "updated_at" } ] } }`, only ACTIVE non-archived packages. Frontend route for a package: `/packages/{slug}`.

## GET /sitemap.xml

Not under `/api`. `application/xml` sitemap with absolute URLs built from env `FRONTEND_URL` (default `http://localhost:5173`): static routes plus `/packages/{slug}` with `lastmod`, only ACTIVE non-archived packages. Stateless: no session/cookies (no `Set-Cookie`), sent with `Cache-Control: public, max-age=3600`.

## CORS and cookies (Sanctum SPA mode)

- Applies to `/api/*` and `/sanctum/csrf-cookie`. Allowed origins: `http://localhost:5173` and `http://127.0.0.1:5173` (env `CORS_ALLOWED_ORIGINS`; never wildcard).
- `Access-Control-Allow-Credentials: true`. Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS. Allowed headers: `Content-Type, Accept, Authorization, X-XSRF-TOKEN, X-Requested-With, Idempotency-Key, X-Request-Id`. Exposed: `X-Request-Id, Retry-After`.
- Stateful SPA domains: env `SANCTUM_STATEFUL_DOMAINS` (default includes `localhost:5173`, `127.0.0.1:5173`). Frontend must use `credentials: 'include'`, call `GET /sanctum/csrf-cookie` before the first state-changing request, and send `X-XSRF-TOKEN`.
- Preflight `OPTIONS /api/health` with `Origin: http://localhost:5173` returns 2xx with `Access-Control-Allow-Origin: http://localhost:5173`.
- Auth endpoints are implemented in Sprint 3 (see below). Requests must come from an allowed origin (`Origin`/`Referer` header, sent by browsers) to be treated as stateful; otherwise `login` returns 403.

# Authentication and customer area (Sprint 3)

Mode: Sanctum SPA cookie auth, no tokens. Flow: `GET /sanctum/csrf-cookie` (204, sets `XSRF-TOKEN`), then send header `X-XSRF-TOKEN` (the decoded cookie value) on every POST/PUT/PATCH/DELETE, with `credentials: 'include'`. Missing/invalid CSRF gives 419 `csrf_token_mismatch`. Sessions are stored server-side (database driver, table `sessions`). Guests calling an auth-required endpoint get 401 `unauthenticated`.

Common error codes: 401 `unauthenticated`, 403 `forbidden`, 419 `csrf_token_mismatch`, 422 `validation_failed` (with `errors`), 429 `rate_limited` (with `Retry-After`; same envelope). Throttle buckets are in addition to the global 60/min.

User object (`data` of register/login/me/profile):

```json
{ "id": 1, "name": "Ann Lee", "email": "ann@example.test", "phone": null, "locale": null,
  "role": "CUSTOMER", "email_verified": false, "email_verified_at": null, "created_at": "2026-11-28T10:00:00+00:00" }
```

No password, tokens, status or internal fields are ever returned. `role` is `CUSTOMER` or `ADMIN` and can never be set through any request.

Password policy (register, reset, change): min 10, max 72 chars, at least one lowercase, one uppercase, one letter and one number, must match `password_confirmation`; must differ from the email (register/reset) and from the current password (change).

## POST /api/v1/auth/register
Body: `name` (2..120, tags stripped), `email` (valid, max 254, stored lowercase, unique), `password`, `password_confirmation`. `role`/`status`/other keys are ignored; the account is always an unverified `CUSTOMER`. Queues a verification email and logs the user in (session regenerated).
- 201 `{ "data": User }`. 422 (e.g. `errors.email` when already registered: register can reveal existence, mitigated by throttling). Throttle `register`: 5/min and 10/hour per IP.

## POST /api/v1/auth/login
Body: `email`, `password`. Unknown email and wrong password return the identical response. Session id is regenerated on success.
- 200 `{ "data": User }`.
- 422 `{ "message": "The given data was invalid.", "code": "validation_failed", "errors": { "email": ["Invalid credentials."] } }` (unknown email or wrong password).
- 403 `forbidden` "This account is currently unavailable. Please contact support." (suspended account, only after a correct password). 403 also if the request is not from a stateful origin.
- 429: throttle `login`: 5/min per IP + email, and 30/min per IP. Lockouts are written to `audit_logs` (`auth.login_locked_out`).

## POST /api/v1/auth/logout
Idempotent, CSRF still applies. 204 (also for guests). Invalidates the session.

## POST /api/v1/auth/forgot-password
Body: `email` (format only). Always 202 `{ "message": "If an account exists for that email address, a password reset link has been sent." }` whether or not the account exists (mail is queued after the response). 422 only for a malformed email. Throttle `forgot`: 3/min per IP + email, 10/hour per IP. Link in the email: `{FRONTEND_URL}/reset-password?token=...&email=...`; token valid 60 min, single use.

## POST /api/v1/auth/reset-password
Body: `token`, `email`, `password`, `password_confirmation`. 200 `{ "message": "..." }`; all sessions of the user are revoked (the user must log in again). 422 `errors.token` for an invalid, expired or already used token, `errors.password` for policy violations. Throttle `reset`: 5/min per IP.

## Email verification
Mail link (queued; log mailer in dev, `php artisan queue:work` must run with the database queue): `{FRONTEND_URL}/verify-email?id={id}&hash={sha1(email)}&expires={unix}&signature={sig}`. The SPA page forwards the four values to:

`POST /api/v1/auth/email/verify/{id}/{hash}?expires={expires}&signature={signature}` (no login required; CSRF applies)
- 200 `{ "message": "...", "data": { "email_verified": true } }` (idempotent when already verified).
- 403 `forbidden` for expired (60 min), tampered signature, wrong hash/id, or a link issued for a previous email address. Throttle `verification`: 10/min per IP.

`POST /api/v1/auth/email/resend` (auth). Always 202 `{ "message": "..." }` (nothing is sent when already verified). Throttle `resend`: 3/min per user.

Server-side gating for later sprints: middleware `ensure.verified` returns 403 `forbidden` ("Your email address must be verified to continue.") for unverified users unless the public setting `email_verification_required_for_checkout` is `false`.

## GET /api/v1/me (auth)
200 `{ "data": User }`.

## PATCH /api/v1/me (auth)
Body (all optional, `sometimes`): `name` (2..120), `phone` (nullable, 6..32 chars of digits, `+()-. ` and spaces), `locale` (nullable, `en` or `en-US` form), `email`, `current_password`. Changing `email` requires `current_password` (422 `errors.current_password` if missing/wrong), resets `email_verified` to false and queues a new verification email. 200 `{ "data": User }`. Throttle `profile`: 20/min per user.

## PUT or PATCH /api/v1/me/password (auth)
Body: `current_password`, `password`, `password_confirmation`. 200 `{ "message": "..." }`. 422 `errors.current_password` when wrong. Every other session of the user is revoked; the current one stays. Throttle `password-change`: 5/min per user.

## Sessions (auth)
- `GET /api/v1/me/sessions` -> 200 `{ "data": [ { "id": "<64 hex, opaque HMAC>", "current": true, "ip_address": "...", "user_agent": "...", "last_active_at": "ISO" } ] }`. Only the caller's own sessions; raw session ids are never returned. Newest activity first (max 50).
- `DELETE /api/v1/me/sessions/{id}` -> 204. 404 for an unknown id or another user's session; 422 when `id` is the current session (use logout).
- `DELETE /api/v1/me/sessions` -> 200 `{ "data": { "revoked": 2 } }`: revokes all sessions except the current one.

## GET /api/v1/admin/ping (auth + ADMIN)
Authorization-matrix probe. Guest 401, customer 403 (audited as `authz.denied`), admin 200 `{ "data": { "status": "ok" } }`. All future admin routes live under `/api/v1/admin/*` with `auth:sanctum`, `account.active`, `role:ADMIN`.

## Customer dashboard (auth, strictly owner-scoped)
Another user's data is never returned; foreign ids give 404. Paginated lists use `page` and `per_page` (default 15, max 50, 422 above) and return `{ data, links, meta }`. Money uses the `{amount, currency}` shape.

`GET /api/v1/account/overview` ->
```json
{ "data": { "active_packages_count": 0, "active_package": null,
  "tests_remaining": { "limited": 0, "has_unlimited": false },
  "nearest_expiry": null, "total_orders": 0, "recent_transactions": [ Payment ] } }
```
`active_package` is the usable entitlement (Entitlement shape) with the earliest expiry (no expiry last). `tests_remaining.limited` sums remaining tests of usable limited entitlements. `nearest_expiry` is the earliest `expires_at` among usable entitlements. `recent_transactions`: latest 5 payments.

`GET /api/v1/account/packages?status=active|expired` (omit for all; other value 422). `active` = held (ACTIVE or SUSPENDED, not past `expires_at`, tests remaining or unlimited; includes scheduled), ordered by expiry; `expired` = everything else (EXPIRED, EXHAUSTED, REVOKED, or lapsed by date/usage), newest first. Entitlement shape:
```json
{ "id": 1, "package_name": "20 Tests Pack", "package_slug": "sample-20-tests", "kind": "TEST_CREDITS", "source": "PURCHASE",
  "state": "ACTIVE", "tests_total": 20, "tests_used": 4, "tests_remaining": 16, "unlimited_tests": false,
  "starts_at": "ISO|null", "expires_at": "ISO|null" }
```
`state` is computed: `ACTIVE`, `SCHEDULED`, `SUSPENDED`, `EXPIRED`, `EXHAUSTED`, `REVOKED`. `tests_total`/`tests_remaining` are null when unlimited.

`GET /api/v1/account/orders`, newest first. Order shape (`items` are immutable purchase-time snapshots):
```json
{ "id": "<ULID public id>", "status": "PENDING", "payment_status": "PENDING",
  "subtotal": Money, "discount": Money, "total": Money, "coupon_code": null,
  "created_at": "ISO", "fulfilled_at": null, "cancelled_at": null,
  "items": [ { "package_name": "...", "package_type": "TEST_QUANTITY", "quantity": 1, "unit_price": Money,
    "original_unit_price": Money|null, "line_total": Money, "tests_total": 10, "unlimited_tests": false,
    "validity": { "value": 1, "unit": "MONTH" } | null } ] }
```
`GET /api/v1/account/orders/{id}` -> `{ "data": Order }`, 404 when not the caller's.

`GET /api/v1/account/payments`, newest first. Payment shape: `{ "id": "<ULID>", "order_id": "<order ULID>", "provider": "manual", "method": "bank_transfer", "status": "PENDING", "amount": Money, "is_test": false, "paid_at": "ISO|null", "created_at": "ISO" }` (no provider payloads or references).

## Audit log (internal)
`audit_logs` records: `auth.registered`, `auth.login`, `auth.login_failed` (keyed hash of the email, never the raw password), `auth.login_locked_out`, `auth.login_blocked_suspended`, `auth.password_changed`, `auth.password_change_failed`, `auth.password_reset`, `auth.email_changed`, `auth.email_change_failed`, `auth.session_revoked`, `auth.sessions_revoked_others`, `authz.denied`. No secrets, passwords or session ids.

## Environment variables
`FRONTEND_URL` (mail links), `SESSION_DRIVER=database`, `SANCTUM_STATEFUL_DOMAINS`, `CORS_ALLOWED_ORIGINS`, `MAIL_MAILER=log` (dev), `QUEUE_CONNECTION`, `ADMIN_EMAIL`/`ADMIN_PASSWORD`, optional local-only `DEMO_CUSTOMER_EMAIL`/`DEMO_CUSTOMER_PASSWORD` (seeder skips silently when unset).
