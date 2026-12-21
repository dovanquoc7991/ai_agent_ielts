# API Contract (as-built)

Status: DRAFT (as-built record; historical sprint contracts are explicitly marked)
Source: route descriptions must match `backend/routes/api.php`; current route list is authoritative.
Owner: backend-engineer. Keep this document synchronized with `backend/routes/api.php`. Sprint 7 (Phase 2) adds 35 admin routes (sections "Media" to "Exam versions"); Sprint 8 adds the student exam API (last section, "Student exam API (Sprint 8)").

Related decisions: `docs/decisions/ADR-002-auth-sanctum-spa-cookie.md`, `ADR-003-api-v1-and-error-envelope.md`, `ADR-004-money-minor-units-single-currency.md`, `ADR-006-payment-providers-manual-test.md`.
Future Mobile note: the API is cookie/SPA only; bearer-token auth for a mobile client is NOT implemented (see `.claude/context/knowledge/KNOWN_ISSUES.md`).

---

> **Current commerce status:** the one-time package/cart/order/coupon/payment API has been retired. The corresponding legacy routes return 404 and must not be used as current API documentation. The pricing page is frontend-only. The implemented plan/quota endpoints are `GET /api/v1/me/plan` and the account overview.


Base URL (dev): `http://localhost:8000` (`php artisan serve`). Frontend reads it from `VITE_API_URL` (no trailing slash). Vite dev origin: `http://localhost:5173`.

Versioning: all product endpoints live under `/api/v1`. `/api/health` stays unversioned.

## Conventions

- Send `Accept: application/json`. All `/api/*` responses are JSON.
- Success: single resource `{ "data": {...} }`; list `{ "data": [...], "links": {...}, "meta": {...} }` (Laravel pagination: `meta.current_page, per_page, total, last_page, ...`).
- Money: `{ "amount": 2900, "currency": "USD" }`, `amount` is an integer in minor units (cents). Format on the client with `Intl.NumberFormat`.
- Dates: ISO 8601.
- Every response carries `X-Request-Id` (inbound `X-Request-Id` matching `[A-Za-z0-9._-]{8,36}` is echoed — 36 is the length stored in the audit log, otherwise a ULID is generated).
- Numeric `{id}` route parameters accept at most 18 digits; longer values are 404.
- Authentication is cookie-only: an `Authorization: Bearer ...` header is ignored (401 when there is no session).
- Rate limit: 60 requests/min per IP (per user when authenticated) on `/api/*` except `/api/health`; 429 with `Retry-After`.

### Error envelope (all non-2xx on `/api/*`)

```json
{ "message": "Human readable summary", "code": "validation_failed", "errors": { "field": ["..."] }, "request_id": "01J..." }
```

`errors` is present only for 422. `code` values: `validation_failed` (422), `unauthenticated` (401), `forbidden` (403), `not_found` (404), `method_not_allowed` (405), `conflict` (409), `onboarding_required` (403, see onboarding), `csrf_token_mismatch` (419), `rate_limited` (429), `server_error` (5xx, no internals unless APP_DEBUG), `http_error` (other).

## GET /api/health

- Auth: none. No DB, no session, no throttle.
- 200: `{ "status": "ok", "time": "2026-11-28T10:15:30+00:00" }` (ISO 8601).
- 405 for non-GET methods (error envelope).

## Retired package API (historical)

`GET /api/v1/packages` and `GET /api/v1/packages/{slug}` are not implemented. The frontend `/packages` route is a pricing page and does not fetch these endpoints.

## GET /api/v1/settings/public

Public. `{ "data": { "<key>": <value>, ... } }`, a flat object of settings flagged public (empty settings serialize as `{}`). Values may be string, boolean, null, array. Seeded keys include `site_name`, `site_tagline`, `logo_path`, `currency`, `contact_email`, `phone`, `address`, `social_facebook|instagram|youtube|x`, `hero_title`, `hero_subtitle`, `faq` (array), `seo_title`, `seo_description`, `og_image`. Empty string/null/[] means "not configured": the UI must hide the element, never invent content. Server-cached; updated when a setting changes.

Sprint 5: when `logo_path` exists the response also carries `logo_url` (absolute URL of the uploaded logo, or `null`); see "Website settings" in the Admin API section. Private keys can never be returned, even if a row is wrongly flagged public.

Additional optional public keys (empty by default, hide when empty): `support_hours`, `social_linkedin`, `social_tiktok`. The `faq` settings key is legacy/unused; FAQs come from `GET /api/v1/faqs`.

ADR-012: the response ALWAYS carries `social_providers`, a list of the sign-in providers whose OAuth client id and secret are both configured, in a fixed order: `[]`, `["google"]`, `["facebook"]` or `["google", "facebook"]`. It is computed from server config on every request (not a stored setting, not cached). The SPA shows a "Continue with ..." button only for listed providers. With no stored settings the body is `{ "data": { "social_providers": [] } }`.

## POST /api/v1/contact

Public. Body: `name` (required, 2..120), `email` (required, valid, max 254), `phone` (optional; see below), `subject` (optional, max 200), `message` (required, 10..5000), `website` (honeypot: must be sent empty/omitted by the UI; hidden field), `turnstile_token` (Cloudflare Turnstile token; see below). Input is trimmed, tags stripped.

- `phone`: optional string. Leading/trailing whitespace is trimmed and internal whitespace runs collapse to one space; an empty or whitespace-only value is stored as `null`. After that it must be 8..20 characters of digits, spaces and `+ ( ) - .`, of which at least 8 are digits (`^(?=(?:\D*\d){8})[+0-9 ()\-.]{8,20}$`), else 422 on `phone` (so `........` or `--------` are rejected). Stored in the normalised form.
- `turnstile_token` (ADR-011): required only when the server has `TURNSTILE_SECRET_KEY` configured (always in production); otherwise ignored. The server verifies it with Cloudflare `siteverify` (secret, token, client IP; 5 s timeout, no retry) only after all other fields are valid, so a field error does not consume the token. Tokens are single-use: the UI must reset the widget after every submit, whatever the result. Honeypot submissions skip the check (no Cloudflare call) and get the usual fake 201.
- 201: `{ "message": "Thank you. Your message has been received." }`. The honeypot case returns the identical 201 and stores nothing.
- 422 `validation_failed` with `errors`.
- 422 `validation_failed` for the robot check, on field `turnstile_token`:
  - token missing: `errors.turnstile_token = ["Please complete the robot check."]`;
  - token rejected by Cloudflare, in production a token whose `hostname` differs from the host of the configured frontend URL (`FRONTEND_URL`), or Cloudflare unreachable / timed out / non-2xx (fails closed; a warning is logged without the token or personal data): `errors.turnstile_token = ["The robot check failed. Please try again."]`.
  Example: `{ "message": "The given data was invalid.", "code": "validation_failed", "errors": { "turnstile_token": ["The robot check failed. Please try again."] }, "request_id": "..." }`.
- 429 `rate_limited` with `Retry-After`: limit 5 per hour per IP + email (in addition to the global limit (`api`: 240/min per signed-in user, 60/min per IP for guests; raised from 60 on 2026-12-17)).
- A notification mail is queued to env `MAIL_SUPPORT_ADDRESS`, else the public `contact_email` setting; if neither is configured the message is stored and a log line is written. Response never reveals either.

## GET /api/v1/faqs

Public. Optional `scope=home|packages` (else 422). Returns active entries ordered by `sort_order`, then `id` (all scopes if no scope given):
`{ "data": [ { "id", "question", "answer", "scope", "sort_order" } ] }`. Seeded entries are neutral product-mechanics text and are editable by admin later (table `faqs`).

## GET /api/v1/sitemap-data

Public. Returns static routes only; it does not include package records or package-detail URLs.

## GET /sitemap.xml

Not under `/api`. `application/xml` sitemap with absolute URLs built from env `FRONTEND_URL` (default `http://localhost:5173`): static routes only. Stateless: no session/cookies (no `Set-Cookie`), sent with `Cache-Control: public, max-age=3600`.

## CORS and cookies (Sanctum SPA mode)

- Applies to `/api/*` and `/sanctum/csrf-cookie`. Allowed origins: `http://localhost:5173` and `http://127.0.0.1:5173` (env `CORS_ALLOWED_ORIGINS`; never wildcard).
- `Access-Control-Allow-Credentials: true`. Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS. Allowed headers: `Content-Type, Accept, Authorization, X-XSRF-TOKEN, X-Requested-With, Idempotency-Key, X-Request-Id`. Exposed: `X-Request-Id, Retry-After, Idempotent-Replayed`.
- Stateful SPA domains: env `SANCTUM_STATEFUL_DOMAINS` (default includes `localhost:5173`, `127.0.0.1:5173`). Frontend must use `credentials: 'include'`, call `GET /sanctum/csrf-cookie` before the first state-changing request, and send `X-XSRF-TOKEN`.
- Preflight `OPTIONS /api/health` with `Origin: http://localhost:5173` returns 2xx with `Access-Control-Allow-Origin: http://localhost:5173`.
- Auth endpoints are implemented in Sprint 3 (see below). Requests must come from an allowed origin (`Origin`/`Referer` header, sent by browsers) to be treated as stateful; otherwise `login` returns 403.

# Authentication and customer area (Sprint 3)

Mode: Sanctum SPA cookie auth, no tokens. Flow: `GET /sanctum/csrf-cookie` (204, sets `XSRF-TOKEN`), then send header `X-XSRF-TOKEN` (the decoded cookie value) on every POST/PUT/PATCH/DELETE, with `credentials: 'include'`. Missing/invalid CSRF gives 419 `csrf_token_mismatch`. Sessions are stored server-side (database driver, table `sessions`). Guests calling an auth-required endpoint get 401 `unauthenticated`.

Common error codes: 401 `unauthenticated`, 403 `forbidden`, 419 `csrf_token_mismatch`, 422 `validation_failed` (with `errors`), 429 `rate_limited` (with `Retry-After`; same envelope). Throttle buckets are in addition to the global limit (except `GET /auth/session`, which has its own 120/min bucket instead).

User object (`data` of register/login/me/profile):

```json
{ "id": 1, "name": "Ann Lee", "nickname": "Ann", "email": "ann@example.test", "phone": null, "locale": null,
  "role": "CUSTOMER", "email_verified": false, "email_verified_at": null, "created_at": "2026-11-28T10:00:00+00:00",
  "avatar_emoji": null, "avatar_id": "portrait-03", "avatar_image_url": null,
  "date_of_birth": "2004-05-17", "gender": "female",
  "learning_goals": { "target_band": 7.5, "exam_date": "2027-03-15", "study_purpose": "study_abroad", "current_level": "band_5_6", "daily_study_minutes": 90, "weekly_study_minutes": 600, "monthly_study_minutes": null },
  "onboarding_completed": true }
```

`nickname` (DRAFT 2026-12-08): the optional name the user wants to be called, string up to 60 characters or null = not set (clients then show `name`, which stays the full name). It is reset to null when a Google sign-in claims an unverified local account.

Profile fields (ADR-014): `avatar_emoji` (legacy allow-list value or null), `avatar_id` (`portrait-01` through `portrait-10` or null), `avatar_image_url` (owner-only `/api/v1/me/avatar` URL or null), `date_of_birth` (`YYYY-MM-DD` or null), `gender` (`male|female|other|prefer_not_to_say` or null), `learning_goals` (all keys always present, values nullable; `target_band` is a JSON number 4–9 in 0.5 steps (whole bands serialise without a decimal, e.g. `7`), `exam_date` `YYYY-MM-DD`, `study_purpose` `study_abroad|immigration|work|school|other`, `current_level` `beginner|band_4_5|band_5_6|band_7_plus`, `daily_study_minutes`/`weekly_study_minutes`/`monthly_study_minutes` integer minutes or null = never set; clients show the defaults 60 / 480 / 1800; DRAFT 2026-12-07). `onboarding_completed` is always true for `ADMIN` accounts and false for customer accounts created after 2026-12-01 until `POST /me/onboarding` succeeds (accounts that existed before were backfilled as completed; admins are never gated). When a Google sign-in claims an unverified local account, profile fields, avatar image and onboarding completion are reset. Existing emoji values remain readable for compatibility but are no longer offered.

`GET /api/v1/me/avatar` (auth) streams the caller's image from private local storage; it returns 404 if the caller has no image. It uses `Cache-Control: no-store, private`, `Pragma: no-cache` and `X-Content-Type-Options: nosniff`. The URL does not expose a storage path and cannot be used by another account.

No password, tokens, status or internal fields are ever returned. `role` is `CUSTOMER` or `ADMIN` and can never be set through any request.

Password policy (register, reset, change): min 10 characters, max 72 BYTES (bcrypt limit; accented characters count 2–4 bytes), at least one lowercase, one uppercase, one letter and one number, must match `password_confirmation`; must differ from the email (register/reset) and from the current password (change).

## POST /api/v1/auth/register

DRAFT 2026-12-16: the body must include `accept_terms: true` (422 otherwise). The account stores `terms_version` (`config/legal.php`) and `terms_accepted_at`; accounts created by Google or Facebook sign-in store them too.
Body: `name` (2..120, tags stripped), `email` (valid, max 254, stored lowercase, unique), `password`, `password_confirmation`. `role`/`status`/other keys are ignored; the account is always an unverified `CUSTOMER` with `onboarding_completed: false` (Google/Facebook sign-ups too). Queues a verification email and logs the user in (session regenerated).
- 201 `{ "data": User }`. 422 (e.g. `errors.email` when already registered: register can reveal existence, mitigated by throttling). Throttle `register`: 5/min and 10/hour per IP.

## POST /api/v1/auth/login
Body: `email`, `password`, optional `remember` (boolean, default false; any other value is 422 `errors.remember`). Unknown email and wrong password return the identical response. Session id is regenerated on success. With `remember: true` the response also sets the framework "remember me" cookie (`remember_web_*`, HttpOnly, 30 days, guard config `auth.guards.web.remember`), so the user stays signed in after the session expires (`SESSION_LIFETIME`). The remember token is one per user: logout, password change/reset and revoking sessions (below) rotate it, which ends "remember me" on every device.
- 200 `{ "data": User }`.
- 422 `{ "message": "The given data was invalid.", "code": "validation_failed", "errors": { "email": ["Invalid credentials."] } }` (unknown email or wrong password).
- 403 `forbidden` "This account is currently unavailable. Please contact support." (suspended account, only after a correct password). 403 also if the request is not from a stateful origin.
- 429 `rate_limited` (with `Retry-After`): the login throttle counts FAILED attempts only (unknown email and wrong password count identically): 5 failures/min per IP + email, and a 30 failures/min per IP safety cap. Successful logins never count and clear the IP + email counter. While locked out, even a correct password is rejected with 429 until the window (60 s) passes; after that the next success works normally. Lockouts are written once per window to `audit_logs` (`auth.login_locked_out`). A 403 (suspended / non-stateful origin) is not counted.

## GET /api/v1/auth/session
Public session probe for the SPA bootstrap. Uses the stateful session guard (send cookies, `credentials: 'include'`; no CSRF needed for GET). It ALWAYS answers 200, never 401:
- Signed in: `200 { "data": User }` (identical shape to `GET /me`, no sensitive fields).
- Guest (no/expired session, or a request without a stateful origin): `200 { "data": null }`.
- Suspended account (status changed after login): `200 { "data": null }` and the session is ended (consistent with `account.active`, which makes `/me` return 403).
- Headers: `Cache-Control: no-store, private`, `Pragma: no-cache`, `Vary: Origin, Cookie`. The usual framework session/XSRF cookies may be set as for any stateful request; nothing else.
- Throttle `session-probe`: 120/min per IP, separate bucket from the global `api` limiter (the probe does not consume it). 429 `rate_limited` with `Retry-After` beyond that.
- `GET /api/v1/me` is unchanged: 401 `unauthenticated` for guests, 403 for suspended accounts.

## POST /api/v1/auth/logout
Idempotent, CSRF still applies. 204 (also for guests). Invalidates the session and rotates the user's remember token ("remember me" ends on all devices).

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

`POST /api/v1/billing/checkout` specifically returns 403 `email_verification_required` for an unverified user. This check is enforced in the backend regardless of the public email-verification display setting.

## GET /api/v1/me (auth)
200 `{ "data": User }`.

## GET /api/v1/me/plan (auth + `account.active`; onboarding NOT required)
The learner's subscription plan and monthly exam quotas (ADR-018). 200:
```json
{ "data": { "tier": "FREE", "resets_at": "2026-12-31T17:00:00+00:00", "timezone": "Asia/Ho_Chi_Minh",
  "hearts": { "daily_limit": 5, "used_today": 0, "remaining": 5,
              "resets_at": "2026-12-11T00:00:00+07:00", "timezone": "Asia/Ho_Chi_Minh",
              "next_heart_at": null, "regen_minutes": 60,
              "restore": { "eligible": false, "restored_today": 0, "restore_cap": 3, "items": 8, "need_correct": 7 } },
  "quotas": {
    "FULL_MOCK":  { "limit": 1, "used": 0, "open": 0, "remaining": 1 },
    "SKILL_TEST": { "limit": 3, "used": 2, "open": 1, "remaining": 0 },
    "PART_TEST":  { "limit": 5, "used": 1, "open": 0, "remaining": 4 } } } }
```
- `tier`: `PREMIUM` for Admin accounts; otherwise, the highest tier among the user's current (ACTIVE or CANCELED, started, not expired) subscriptions, or `FREE` without one.
- Limits (`config('exam.plan_quotas')`, user decision): FREE 1 / 3 / 5, PLUS 30 / 50 / 70, PREMIUM unlimited (FULL_MOCK / SKILL_TEST / PART_TEST). The `SKILL_TEST` key was `PRACTICE` until 2026-12-08 (breaking rename; existing attempts were migrated, so used counts carry over). `limit` and `remaining` are `null` for unlimited.
- `used`: attempts of the mode whose `counted_at` falls in the current calendar month of `timezone` (any status, a VOIDED attempt still counts). `open`: IN_PROGRESS attempts of the mode not counted yet whose deadline (if any) plus 120 s has not passed. `remaining = max(0, limit - used - open)`.
- `resets_at`: start of the next month in `timezone` (00:00 on the 1st), as UTC ISO 8601.
- `hearts`: shared daily vocabulary balance. FREE receives 5 hearts per Vietnam-local calendar day with no rollover; PLUS and PREMIUM have unlimited hearts (`daily_limit`, `remaining` and `resets_at` are null). `used_today` counts chargeable incorrect/Again events (saturates at 255, the maximum of the shared unsigned-tiny-integer counter; this never limits a paid answer). A heart is charged for each accepted SRS `AGAIN` review, each incorrect vocabulary-game or spelling-practice answer and each wrong deck-practice answer (`POST /vocabulary/decks/{id}/practice-misses`, 404 for a deck the learner cannot see, 403 `hearts_exhausted` at zero, returns `data.hearts`; `POST /vocabulary/practice-misses` is the same for practice of the learner's own words with no deck); not for session starts, correct answers, duplicate/idempotent replays, or IELTS exam answers. Heart days use server receipt time, independent of a client review timestamp. At zero, game/spelling session creation and answer endpoints (correct answers included) return 403 `reason: hearts_exhausted` with the current `hearts` object; review batches reject only that event as described below. The balance resets at local midnight.
- `hearts` additions (DRAFT, heart restoration HRT-01..09): `next_heart_at` (ISO 8601, null when the balance is full or the plan is unlimited) is when the next heart regenerates: a FREE learner below the limit regains 1 heart every `regen_minutes` (60, `vocabulary.hearts.regen_minutes`) counted from the moment the balance first dropped below the limit, or from the last regained heart. `remaining` already includes regenerated hearts; `used_today` is unchanged (the raw count of charges today). `restore` is null for unlimited plans, else `{ eligible, restored_today, restore_cap, items, need_correct }`: `eligible` is true when the learner has at least `min_mistakes` (4) usable mistake words, today's cap (`restore_cap` 3) is not used up and hearts are below the limit; `items` (8) and `need_correct` (ceil(8 x 80%) = 7) describe a full restore session (a learner with fewer than 8 usable mistake words gets a shorter session, see below). The same keys appear in the `hearts` object of `hearts_exhausted` errors except `restore` (not computed there). Midnight still refills the full limit.
- An attempt counts once (`counted_at` set once, never moved) when answers exist for at least `ceil(exam.quota_count_threshold (0.10) x questions)` questions (minimum 1; a flag or a cleared value is not an answer), or when the learner submits it, whichever comes first. An attempt that expires or is abandoned below the threshold never counts.

### Spelling practice additions (Practice area)

- `POST /vocabulary/spelling/sessions/{id}/answer` accepts an optional boolean `assisted` (the learner opened the transcript before answering; the answer still scores normally). It is stored per item.
- The finish summary (`POST .../finish`, and a repeated call) adds `assisted_count`, `duration_ms` (sum of the items' `response_ms`), `avg_response_ms` (null when none) and `best_streak` (longest run of right answers in position order); each `results[]` row adds `assisted` and `response_ms`.
- `GET /vocabulary/spelling/stats` (auth) returns `data`: one row per game (`ALPHABET`, `NAME`, `PHONE`, `ADDRESS`, `DATE_TIME`, `EMAIL_WEB`, `WEAK_SPOTS`) with `category`, `level` (tracked level or null), `sessions` (submitted), `best_score_pct`, `avg_score_pct_30d`, `last_score_pct`, `last_played_at` (null until played). Only the caller's own sessions are counted.

- `POST .../answer` also accepts an optional boolean `retry`. For an item already answered wrong in a TRAINING session it checks the new answer and returns `{ correct, expected, diff, error_tags, explanation, recorded: false, retry: true }` without storing, scoring, charging a heart or resolving the mistake (the practice pages show a wrong item again, up to 3 attempts in all). For any other item the normal idempotent answer applies.
- `GET /vocabulary/spelling/stats` no longer includes `WEAK_SPOTS` (six rows). The Practice area has no weak-spots game; wrong answers feed the mistakes list instead.
- `GET /vocabulary/spelling/mistakes` (auth) returns `{ data: [{ id, category, level, expected, miss_count, last_missed_at }], count }`: the caller's unresolved mistakes, newest first (max 200). A wrong answer in any spelling session files the item (once per category + expected text, `miss_count` +1 on repeats); a right answer to the same expected text resolves it.
- `POST /vocabulary/spelling/mistakes/sessions` (auth, `throttle:spell-write`) body `{ accent, item_count? }` starts a session over up to `item_count` unresolved mistakes (most missed first); 201 with the usual session payload, `category: "WEAK_SPOTS"` (items keep their own category; tracked levels are untouched). 422 `no_mistakes` when there are none; hearts and answers behave as in any session.

## Billing foundation (auth + `account.active`, onboarding not required)

Paid checkout is intentionally unavailable until a payment provider is configured. No route in this section reports a successful purchase unless a future provider adapter has verified it.

- `POST /api/v1/billing/checkout` body: `plan_code` (active paid plan code), `payment_method` (`MOMO_WALLET` or `BANK_CARD`), and required `Idempotency-Key` header (max 80 chars). Unverified email: 403 `email_verification_required`; Admin: 409 `admin_premium_default`; active subscription: 409 `subscription_already_active`; unavailable provider: 503 `payment_provider_unavailable`. The unavailable gateway creates no transaction. `MOMO_WALLET` and `BANK_CARD` are accepted request values only; no provider or payment channel is integrated.
- `GET /api/v1/me/subscription` returns the effective `tier` and a current subscription summary (`plan`, billing interval, price/currency, period bounds, cancellation flag), or `subscription: null`.
- `POST /api/v1/me/subscription/cancel` schedules a local/manual subscription to end at its current period end and returns `service_until`. Access remains active until that date. A provider-backed subscription returns 503 `payment_provider_unavailable`; cancellation is not falsely reported as complete.
- `GET /api/v1/me/payment-transactions` and `GET /api/v1/me/refund-requests` return caller-owned records, newest first, 20 per page, with `meta.current_page`, `meta.per_page`, and `meta.total`. Payment transactions expose the public ULID as `id`; numeric database IDs are not exposed.
- `POST /api/v1/me/payment-transactions/{publicId}/refund-requests` body: `reason` (5..1000 chars), optional integer `amount` (defaults to the remaining refundable balance). Only successful or partially-refunded owner payments qualify; one REQUESTED/APPROVED request per payment is allowed. Other users' payments return 404. Amounts above the remaining balance return 409 `refund_amount_invalid`.
- `GET /api/v1/admin/refund-requests?status=REQUESTED&per_page=25` lists requests (status optional; page size 1..100). Admin only.
- `POST /api/v1/admin/refund-requests` creates a request on a customer's behalf; body: `payment_id` (public payment ULID), `reason`, optional integer `amount`.
- `POST /api/v1/admin/refund-requests/{publicId}/approve` body: optional `amount` (cannot exceed the requested or remaining amount) and optional `note`.
- `POST /api/v1/admin/refund-requests/{publicId}/reject` body: required `note` (3..1000 chars).
- `POST /api/v1/admin/refund-requests/{publicId}/complete` body: `provider_refund_reference`. This records an already-executed external refund; it does not call a payment provider. Refund completion does not revoke service before the current subscription period ends.

Refund creation/review/completion and local cancellation are audited. MoMo checkout, card processing, callback/webhook verification, recurring renewal, provider-backed cancellation/refunds, and billing UI are not implemented. Seeded prices are indicative, not a payment offer.

## PATCH /api/v1/me (auth)
Body (all optional, `sometimes`): `name` (2..120), `nickname` (DRAFT 2026-12-08; nullable string, trimmed and tags stripped like `name`, max 60 characters counted after cleaning; `null`, `""`, whitespace or a tags-only value clear it to null; errors: `"The nickname field must not be greater than 60 characters."`, `"The nickname field must be a string."`), `phone` (nullable, 6..32 chars of digits, `+()-. ` and spaces), `locale` (nullable, `en` or `en-US` form), the profile fields of `POST /me/onboarding` with the same rules except that each is optional (`date_of_birth`, avatar choice, `target_band`, `study_purpose`, `current_level` cannot be cleared once onboarding is complete), `avatar_image` (PNG/JPEG, 64–2048 px each side, max 2 MB), study goals `daily_study_minutes` (nullable integer 5..720), `weekly_study_minutes` (5..5040), `monthly_study_minutes` (5..21600) (DRAFT 2026-12-07; null clears a value; after merging with the stored values `weekly >= daily` and `monthly >= weekly` whenever both are non-null, otherwise 422 `validation_failed` with the message on the field being sent, the longer period when both are sent, e.g. `weekly_study_minutes`: "The weekly study minutes must be at least the daily study minutes."; omitted fields keep their stored value; not part of onboarding), `email`, `current_password`. A photo upload is sent as multipart POST with `_method=PATCH`; it replaces any preset/legacy avatar. Changing `email` requires `current_password` (422 `errors.current_password` if missing/wrong), resets `email_verified` to false and queues a new verification email. 200 `{ "data": User }`. Throttle `profile`: 20/min per user.

## POST /api/v1/me/onboarding (auth)
Completes the five-page post-sign-up survey (preferred name; avatar, date of birth and gender; study purpose; current level; target band and exam date). Body: `nickname` (DRAFT 2026-12-08: the "What should we call you?" answer; nullable string, trimmed and tags stripped, max 60, an empty or tags-only value counts as missing; stored in `nickname`, the full `name` from sign-up is kept), `name` (legacy, 2..120, tags stripped: older clients send the answer here and it overwrites the full name as before; a null `name` is ignored, never cleared). At least one of `nickname` / `name` is required, otherwise 422 with `errors.nickname = ["The nickname field is required when name is not present."]` and `errors.name = ["The name field is required when nickname is not present."]`; when both are sent both are validated and written. `date_of_birth` (required, `YYYY-MM-DD`, on or before today minus 10 years and after today minus 101 years), `gender` (optional, nullable, enum above), one of `avatar_id` (`portrait-01` through `portrait-10`), `avatar_image` (PNG/JPEG, 64–2048 px each side, max 2 MB), or a legacy `avatar_emoji` allow-list value, `target_band` (required, number 4–9, multiple of 0.5, written as one digit with an optional single decimal: `7`, `7.5`, `"9.0"`; `"7.50"` or `"7e0"` are 422), `exam_date` (optional, nullable, `YYYY-MM-DD`, today .. today + 3 years), `study_purpose` (required, enum), `current_level` (required, enum). Uploaded files are sanitized and stored privately; their path is never returned. Saves the values, sets the completion time on the first success and writes audit `user.onboarded` with `after = {"first": true|false}` only (no field values). Re-submitting updates the values (idempotent). 200 `{ "data": User }`. 422 `validation_failed`. Throttle `profile`: 20/min per user.

Gate: for every non-admin account with `onboarding_completed: false`, `/account/overview` and exam/attempt endpoints answer 403 `{ "message": "Please complete your profile to continue.", "code": "onboarding_required" }`. Former cart, checkout, and `payments/{publicId}/test-complete` routes are retired. The current `/billing/checkout` and `/me/*` routes are not onboarding-gated; `/auth/*`, `/me/onboarding`, and public endpoints are also not gated. `ADMIN` accounts are never gated.

## PUT or PATCH /api/v1/me/password (auth)
Body: `current_password`, `password`, `password_confirmation`. 200 `{ "message": "..." }`. 422 `errors.current_password` when wrong. Every other session of the user is revoked; the current one stays. Throttle `password-change`: 5/min per user.

## Sessions (auth)
- `GET /api/v1/me/sessions` -> 200 `{ "data": [ { "id": "<64 hex, opaque HMAC>", "current": true, "ip_address": "...", "user_agent": "...", "last_active_at": "ISO" } ] }`. Only the caller's own sessions; raw session ids are never returned. Newest activity first (max 50). Expired sessions (inactive longer than `SESSION_LIFETIME`) are not listed.
- `DELETE /api/v1/me/sessions/{id}` -> 204. 404 for an unknown id or another user's session; 422 when `id` is the current session (use logout). Also rotates the remember token so the revoked device cannot sign back in with its "remember me" cookie (the current device stays signed in through its session, but its own "remember me" also ends: once that session expires it must sign in again).
- `DELETE /api/v1/me/sessions` -> 200 `{ "data": { "revoked": 2 } }`: revokes all sessions except the current one and rotates the remember token. Remembered devices whose session has already expired are not listed but are signed out by this rotation.

## Google / Facebook sign-in (ADR-012)
`{provider}` is `google` or `facebook` (lowercase); anything else is 404 `not_found` (JSON envelope). Both GET routes are TOP-LEVEL BROWSER NAVIGATIONS (`<a href>` / `window.location`), never fetch/XHR. They always use the web session (cookie) whatever the `Origin`/`Referer`, need no CSRF header, and always answer 302. Throttle `social-auth`: 20/min per IP (shared by both routes), plus the global limit; when it trips, the answer is a 302 to `{FRONTEND_URL}/login?social_error=rate_limited` (with `Retry-After`), not a JSON 429.

`GET /api/v1/auth/{provider}/redirect?next=/path`
- Provider not configured (id or secret missing): 302 to `{FRONTEND_URL}/login?social_error=unavailable` (plus `&next=` when a safe next was given, see signed-out errors).
- Otherwise stores a safe `next` in the session and 302s to the provider (Google: `accounts.google.com`, scopes `openid profile email`, `prompt=select_account`; Facebook: `www.facebook.com`, scope `email` only). The `redirect_uri` sent to the provider is always the absolute `{APP_URL}/api/v1/auth/{provider}/callback` (`APP_URL` with any trailing `/` removed), never derived from the request `Host` header. Socialite's `state` value in the session protects the round trip (CSRF).
- `next` is kept only when it is a relative path with the same rules as the SPA's `getSafeNext`: starts with `/`, not `//` or `/\`, no `\`, no `://`, no control characters, no whitespace in the path, max 512 characters, the same after one round of percent-decoding, no `.`/`..` segments, and not an auth page (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, including sub-paths). Anything else is silently dropped (default landing is used). `/admin...` paths (compared case-insensitively after one round of percent-decoding, so `/ADMIN` and `/%61dmin` count) are kept only when the signed-in user turns out to be an ADMIN.

`GET /api/v1/auth/{provider}/callback` (registered as the OAuth redirect URI: `{APP_URL}/api/v1/auth/{provider}/callback`)
- Account resolution, in order:
  1. A known (`provider`, provider user id) signs in its user. A soft-deleted user: `failed`. An ADMIN user: `link_admin` (admins sign in with a password only). A SUSPENDED user: `suspended`.
  2. No email from the provider: `no_email`, nothing created.
  3. The email belongs to an existing account. Checked in this order, before anything is written: soft-deleted: `failed`; SUSPENDED: `suspended` (no link row, `auth.login_blocked_suspended` audited); ADMIN: `link_admin`; provider is Facebook: `link_required` (Facebook NEVER links automatically: sign in with the password, then Connect from the profile); Google did not confirm the email (`email_verified` not true): `link_required`.
  4. Google-confirmed email, local account VERIFIED: the identity is linked automatically (`auth.social_linked`), unless the account already has a different Google identity (`failed`).
  5. Google-confirmed email, local account NOT verified (`email_verified_at` null): the Google user is treated as the owner and CLAIMS the account. In one transaction the password is replaced by an unusable random value, the remember token is rotated, all other linked identities of the account are removed, pending password-reset tokens for the email are deleted, the email is marked verified and the Google identity is linked; then every existing session of the account is revoked before the new sign-in. Audited as `auth.social_claimed_unverified`. The owner can set a password with "Forgot password".
  6. No account with that email: if the provider did not confirm the email (Google `email_verified` not true): `unverified_email`, nothing created. Otherwise a new `CUSTOMER` is created (provider name, lowercase email, verified, unusable random password, `locale` = server locale). Facebook returns only confirmed emails, so a returned Facebook email counts as confirmed here.
- On success: web-session login, session id regenerated, `last_login_at` updated, 302 to `{FRONTEND_URL}{next}` or, without a safe next, the role's default page (`/admin` for ADMIN, `/dashboard` otherwise). The SPA then picks the user up with `GET /auth/session`.
- Signed-in user ("Connect" from the profile page): the identity is linked to the CURRENT user (no email matching, no new login), then 302 to `{FRONTEND_URL}{next or default page}`. Errors in this mode go to the same page with `social_error` appended (`?social_error=` or `&social_error=`), not to `/login`: `link_admin` (admins cannot connect providers), `verify_email` (the current account's email is not verified yet), `already_linked` (identity belongs to another account, or the user already has a different identity for this provider), `cancelled`, `failed`, `unavailable`. A suspended signed-in user is signed out and sent to `/login?social_error=suspended`.
- Signed-out errors: 302 to `{FRONTEND_URL}/login?social_error=<code>`, followed by `&next=<percent-encoded safe next>` when the redirect step stored one (the SPA re-validates it with `getSafeNext`). `suspended` and `rate_limited` never carry `next`. Provider data never appears in the URL.

`social_error` codes:

| Code | Meaning |
|---|---|
| `unavailable` | Provider not configured on the server. |
| `cancelled` | Consent denied or dialog closed at the provider (`?error=...` on the callback). |
| `failed` | State mismatch (CSRF/expired session), provider/token error, invalid provider data, soft-deleted account, or the matched verified account already has a different identity for this provider. |
| `no_email` | The provider returned no email (typically Facebook). Sign up with email or Google instead. |
| `link_required` | An account with that email exists and cannot be linked automatically: the provider is Facebook, or Google did not confirm the email. Sign in with the password, then use Connect on the profile page. |
| `unverified_email` | No account with that email exists and the provider did not confirm the email (Google `email_verified` false): no account is created. Use a confirmed Google account or sign up with email. |
| `link_admin` | The email or the known identity belongs to an admin account (admins never sign in with a provider), or an admin tried to connect a provider. |
| `suspended` | The account is suspended. |
| `already_linked` | Connect mode only (see above). |
| `verify_email` | Connect mode only: the signed-in account's email is not verified; verify it first, then connect. |
| `rate_limited` | The `social-auth` throttle tripped (on either route). Try again in a minute. |

## Linked sign-in providers (auth)
- `GET /api/v1/me/social-accounts` -> 200 `{ "data": [ { "provider": "facebook", "email": "ann@example.test", "linked_at": "ISO" }, { "provider": "google", "email": null, "linked_at": "ISO" } ] }`. Caller's own links only, ordered by provider name; `email` is the address the provider reported when linking (may be null). `[]` when none.
- `DELETE /api/v1/me/social-accounts/{provider}` (CSRF applies) -> 204. Always allowed, even when it was the only way to sign in: a social-only account has an unusable random password and can set one with "Forgot password" (the UI should say so). 404 `not_found` when that provider is not linked or `{provider}` is unknown. Throttle `profile`: 20/min per user.
- To connect a provider, navigate to `GET /api/v1/auth/{provider}/redirect?next=/dashboard/profile` while signed in (see above).

## GET /api/v1/admin/ping (auth + ADMIN)
Authorization-matrix probe. Guest 401, customer 403 (audited as `authz.denied`), admin 200 `{ "data": { "status": "ok" } }`. All future admin routes live under `/api/v1/admin/*` with `auth:sanctum`, `account.active`, `role:ADMIN`.

## Customer dashboard (auth)

`GET /api/v1/account/overview` returns `{ "data": { "plan": Plan, "vocabulary": VocabularySummary } }`. `plan` has the same shape as `GET /api/v1/me/plan`; vocabulary counters are the caller's own dashboard summary. The former account package, order, and payment endpoints are retired and return 404.

## Audit log (internal)
`audit_logs` records: `auth.registered`, `auth.login`, `auth.login_failed` (keyed hash of the email, never the raw password), `auth.login_locked_out`, `auth.login_blocked_suspended`, `auth.password_changed`, `auth.password_change_failed`, `auth.password_reset`, `auth.email_changed`, `auth.email_change_failed`, `auth.session_revoked`, `auth.sessions_revoked_others`, `authz.denied`. No secrets, passwords or session ids.
ADR-012 adds: `auth.registered`, `auth.login` and `auth.login_blocked_suspended` with `after: { "via": "google|facebook" }` for social sign-ins, `auth.social_linked` / `auth.social_unlinked` `{ "via": "..." }`, and `auth.social_claimed_unverified` `{ "via": "google" }` when a Google sign-in claims an unverified account (that claim writes no separate `auth.social_linked`). All carry the request IP, user agent and request id. No provider tokens, provider ids or emails are written.

## Environment variables
`FRONTEND_URL` (mail links), `SESSION_DRIVER=database`, `SANCTUM_STATEFUL_DOMAINS`, `CORS_ALLOWED_ORIGINS`, `MAIL_MAILER=log` (dev), `QUEUE_CONNECTION`, `ADMIN_EMAIL`/`ADMIN_PASSWORD`, optional local-only `DEMO_CUSTOMER_EMAIL`/`DEMO_CUSTOMER_PASSWORD` (seeder skips silently when unset).

Operations: the scheduler must run (`php artisan schedule:work` in dev, `* * * * * php artisan schedule:run` in production). Access checks never depend on an expiry sweep.

# Retired commerce contract (historical Sprint 4; not implemented)

Everything in this historical section describes endpoints and services that have been removed. The former commerce routes return 404. Do not treat the following material as a current API contract.

Everything below is under `/api/v1`, uses the standard error envelope and `Money = { "amount": int minor units, "currency": "USD" }`. All commerce endpoints except `GET /payment-methods` and the webhook require a session (401 `unauthenticated` otherwise). Every price, discount and total is computed on the server from live packages: the client only ever sends package ids, quantities, a coupon code and a payment method. Unknown/extra body keys (prices, totals, items...) are ignored.

## Error envelope extension: `reason`
409 and some 422 responses carry a machine-readable top-level `reason` (the frontend must branch on it, never on `message`). Some 409s also carry the refreshed cart in a top-level `data` (see checkout).

```json
{ "message": "Prices changed since you added these items.", "code": "conflict", "reason": "price_changed", "data": { "...cart..." }, "request_id": "01J..." }
```

| reason | status | where |
|---|---|---|
| `price_changed`, `item_unavailable`, `quantity_exceeded`, `coupon_invalid`, `empty_cart` | 409 | `POST /checkout` (with `data` = cart) |
| `idempotency_key_reuse` | 409 | `POST /checkout` (same key, different `payment_method`) |
| `item_unavailable`, `cart_full`, `empty_cart` | 422 | cart item / coupon endpoints (with `errors`) |
| `coupon_invalid`, `coupon_already_used` | 422 | `POST /cart/coupon` (with `errors.code`) |
| `order_not_cancellable` | 409 | `POST /account/orders/{id}/cancel` |
| `invalid_transition`, `order_not_pending`, `order_already_paid`, `already_fulfilled`, `reference_in_use`, `reference_mismatch`, `order_not_refundable`, `not_confirmable` | 409 | payment confirmation (webhook, admin confirm) |
| `amount_mismatch` | 422 | payment confirmation (webhook amount/currency differs from the payment) |

## Cart (auth, owner-scoped, `Cache-Control: no-store, private`)
The cart is resolved from the session user; there is no cart id. Another user's cart item id gives 404. Throttle `cart-write` 40/min per user on mutations (plus the global limit), `coupon` 10/min per user on `POST /cart/coupon`.

Cart object (every cart endpoint returns `{ "data": Cart }`):

```json
{ "items": [ { "id": 12, "quantity": 2, "max_quantity": 5, "quantity_exceeded": false, "available": true,
    "package": { "id": 1, "slug": "sample-20-tests", "name": "20 Tests Pack", "type": "TEST_QUANTITY", "tests_total": 20,
      "unlimited_tests": false, "validity": { "value": 1, "unit": "MONTH" } | null },
    "unit_price": Money, "original_unit_price": Money|null, "line_total": Money } ],
  "item_count": 2, "currency": "USD",
  "subtotal": Money, "discount": Money, "total": Money,
  "coupon": { "code": "SAVE10", "label": "10% off", "discount_type": "PERCENT", "discount_value": 10 } | null,
  "coupon_removed_reason": null,
  "requires_payment": true, "has_unavailable_items": false }
```
- `max_quantity` is server-authoritative: `MONTHLY`/`YEARLY` always 1; `TEST_QUANTITY` and `HYBRID` use the package `max_quantity_per_order` (default 1, so HYBRID is capped at 1 unless the package says otherwise). The client must not derive it from `type`.
- `available: false` (package no longer ACTIVE/archived/unpriced): excluded from the totals; checkout is blocked (409 `item_unavailable`) until it is removed. `quantity_exceeded: true` = quantity above the current max (package edited): checkout 409 `quantity_exceeded`; PATCH it down.
- `coupon_removed_reason` is `"invalid"` or `"already_used"` exactly ONCE, on the response where a previously applied coupon stopped being valid (it is detached then); otherwise null.
- `requires_payment` is `false` when `total` is 0 (100% coupon). The order is still created PENDING and waits for confirmation: no entitlement exists before a confirmed payment.
- A per-line "price changed" flag does not exist (the cart stores no prices); use `expected_total` at checkout.

Endpoints. Extra top-level keys on mutation responses: `adjusted` (list of `{ package_id, name, requested, applied, max }` when a quantity was clamped to the maximum; empty list when nothing was adjusted) and, for add, `meta.result` = `added | updated | unchanged`.

| Method + path | Body | Result |
|---|---|---|
| `GET /cart` | | 200 Cart |
| `POST /cart/items` | `package_id` (int) or `slug`; `quantity` (int 1..1000, default 1) | 200 Cart + `meta.result` + `adjusted`. A package already in the cart: quantity packages increment up to the max (clamped, reported in `adjusted`); packages with max 1 are a no-op (`unchanged`). 422 `item_unavailable` for DRAFT/INACTIVE/archived/unknown/free packages; 422 `cart_full` beyond 20 lines |
| `PATCH /cart/items/{itemId}` | `quantity` (int 1..1000) | 200 Cart; clamped to `max_quantity` (reported in `adjusted`); 404 for an item not in the caller's cart; 422 `item_unavailable` if the package is gone |
| `DELETE /cart/items/{itemId}` | | 200 Cart; 404 for a foreign/unknown item |
| `DELETE /cart` | | 200 Cart (empty, coupon detached) |
| `POST /cart/coupon` | `code` (1..64 chars, case-insensitive, trimmed) | 200 Cart with the coupon applied. 422 `coupon_invalid` (`errors.code`: ONE generic message for unknown, inactive, not started, expired, over total limit, below min order, not applicable: "This code isn't valid or has expired."), 422 `coupon_already_used` ("You've already used this code."), 422 `empty_cart`. Guests have no coupon endpoint (401) |
| `DELETE /cart/coupon` | | 200 Cart |
| `POST /cart/merge` | `items`: `[{ package_id` or `slug, quantity }]` (max 50; `[]` allowed) | 200 Cart + `adjusted` + `dropped` (`[{ package_id, slug, reason: "unavailable" \| "cart_full" }]`). Per package the result is `min(max, max(server, local))`, so a retried merge is idempotent. Unpurchasable items are dropped, never an error. Intended to be called once after login with a guest cart. Not used by the web client since the move to single-package "Buy now" (the web checkout calls `DELETE /cart` then `POST /cart/items`); kept for other clients |

## GET /api/v1/payment-methods (public)
Only ENABLED providers, default first; `no-store`. The test provider is never listed when `APP_ENV=production` or when `PAYMENTS_TEST_PROVIDER_ENABLED` is off. No instructions, secrets or credentials are ever returned here.

```json
{ "data": [
  { "id": "manual", "label": "Bank transfer", "description": "Pay by bank transfer. We confirm your payment manually, then activate your access.", "method": "bank_transfer", "is_test": false },
  { "id": "test", "label": "Test payment", "description": "For testing only. No real payment is taken.", "method": "test", "is_test": true } ] }
```

## POST /api/v1/checkout (auth, verified email, throttled)
Middleware: `auth:sanctum`, `account.active`, `ensure.verified` (403 `forbidden` "Your email address must be verified to continue." unless public setting `email_verification_required_for_checkout` is `false`), throttle `checkout` 10/min per user.

Headers: `Idempotency-Key` (optional but recommended; 8..100 chars of `A-Za-z0-9_.:-`, else 422 `errors.idempotency_key`). Body:

| field | rules |
|---|---|
| `payment_method` | provider id from `GET /payment-methods`. Required when the cart total is > 0 (422 `errors.payment_method`: missing, unknown, disabled, test provider in production). Optional when the total is 0: the default provider is used |
| `accept_terms` | required, must be true (422 `errors.accept_terms`: "You must accept the terms to place your order.") |
| `expected_total` | optional `{ "amount": int, "currency": "USD" }`: the total the customer saw. A mismatch with the server total creates nothing and returns 409 `price_changed` |

Behaviour: items and coupon come from the SERVER cart (the client sends no prices). In one transaction the server re-validates every line (ACTIVE, priced, quantity within max), re-prices from live packages, applies the coupon, creates the order (`PENDING` / `PENDING`, `number` = `ORD-` + 8 uppercase alphanumerics), the order items (price + entitlement plan SNAPSHOT: later package edits never change it), and one payment row (`PENDING`, `amount` = order total, `is_test` for the test provider) through the selected provider; then empties the cart. No entitlement is created.

- 201 `{ "data": Order }` (detailed order payload, includes `payment.instructions` for manual payments).
- 200 + header `Idempotent-Replayed: true` and the SAME order when the `Idempotency-Key` was already used by this user with the same `payment_method` (also when the cart has been refilled since). Same key + different `payment_method`: 409 `idempotency_key_reuse`. Keys are scoped per user. Without a key, a double submit finds an empty cart: 409 `empty_cart`. With a key, a second request that raced the first one (it saw the cart emptied by it) also gets the replay instead of `empty_cart`.
- 409 with `reason` and `data` (refreshed cart) for `empty_cart`, `item_unavailable`, `quantity_exceeded`, `coupon_invalid` (the coupon is detached; `data.coupon` is null) and `price_changed` (nothing created; resubmit with the new `expected_total` to confirm).
- 401, 403 (unverified), 422, 429 as usual.

Coupon redemption design: a coupon is NOT reserved at checkout. `coupon_redemptions` and `coupon_codes.times_redeemed` are written when the order is PAID (usage limits count paid orders only, decision #13); a refund releases it. The per-user limit (default 1 when the coupon has none) also counts the user's other PENDING orders holding the same coupon, so one user cannot stack a single-use coupon on several unpaid orders (cancelling frees it). If a limit is exceeded by the time of payment (race), the customer keeps what they paid for and the audit log gets `coupon.limit_overshoot` for review. Discount math: integer minor units, percent rounded down, optional `max_discount_amount`, `min_order_amount`, `applies_to_package_ids`, never exceeding the subtotal (total never below 0).

## Order payload (Sprint 4)
`Order` as in the customer dashboard section plus:
- `number`: short human reference (`ORD-XXXXXXXX`, unique). The payment reference to quote with a bank transfer is the order number.
- `refunded_at`: ISO or null.
- `payment`: the latest payment, or `null` (omitted from payloads that do not load payments):

```json
{ "id": "<ULID>", "provider": "manual", "method": "bank_transfer", "status": "PENDING", "is_test": false,
  "reference": "ORD-7K3M9QXA", "amount": Money, "paid_at": null, "refunded_at": null, "created_at": "ISO" }
```
- Detailed payloads (checkout, `GET /account/orders/{id}`, cancel, admin confirm, test-complete) add to every payment `failure_reason` and `instructions`: `{ "text": "free text, plain, keep line breaks", "fields": [ { "label": "IBAN", "value": "..." } ] }` or `null`. `instructions` is non-null only while the payment is PENDING, only when the admin configured private settings (`payment_manual_instruction_fields`, `payment_manual_instructions`), and ONLY inside these authenticated owner-scoped payloads (never in lists, `/settings/public` or `/payment-methods`). `null` for a manual payment means "not configured: tell the customer to contact support". The test provider returns a text labelled "Test mode". The detailed payload also has `payments` (all attempts, oldest first) and `timeline`: `[ { "event": "order.created|payment.created|payment.paid|payment.failed|payment.refunded|order.fulfilled|order.cancelled|order.refunded", "at": "ISO" } ]` derived from stored timestamps (oldest first, nothing invented).
- `is_test: true` always marks test-provider payments. Statuses of order and payment are separate and validated by the status machines: order `PENDING -> CONFIRMED | CANCELLED`, `CONFIRMED -> REFUNDED`; payment `PENDING -> PAID | FAILED | CANCELLED`, `FAILED -> PENDING | PAID`, `PAID -> REFUNDED`. A FAILED payment leaves the order PENDING; a CANCELLED payment cancels the order.

## POST /api/v1/account/orders/{id}/cancel (auth, owner-scoped)
`{id}` is the order ULID. Cancels the caller's own PENDING order (decision #12): the pending payment becomes CANCELLED, the order CANCELLED (`cancelled_at`, `cancel_reason: customer_cancelled`), nothing is granted, no coupon was consumed (a pending-order coupon reservation is freed). Throttle `order-cancel` 10/min.
- 200 `{ "data": Order }` (detailed). Idempotent: cancelling an already CANCELLED order returns 200 again.
- 409 `conflict` with `reason: order_not_cancellable` when the order is CONFIRMED or REFUNDED (paid orders are refunded by admins only).
- 404 for another user's or unknown order. 401 for guests.

## POST /api/v1/payments/{id}/test-complete (auth, owner-scoped, TEST provider only)
Simulates the gateway callback of the test provider for the caller's own test payment, through the same confirmation service as webhooks. Body `outcome`: `success` (default) or `failure` (422 otherwise). 200 `{ "data": Order }` (detailed; `payment.is_test` is true). Idempotent (replays are no-ops). 404 when the test provider is not enabled (ALWAYS in production), for payments of other providers and for other users' payments. Throttle `test-payment` 20/min.

## POST /api/v1/webhooks/payments/{provider} (server to server)
No session, no CSRF, no cookies. Built-in provider with a webhook: `test` (404 for `manual` and unknown providers). The endpoint is DISABLED (404) unless the provider is enabled (never `test` in production) AND an HMAC secret is configured (`PAYMENTS_TEST_WEBHOOK_SECRET`). Throttle `webhooks` 120/min per IP and provider. Max body 64 KiB (413).

Authentication, verified over the RAW body before anything is parsed or stored:
```
X-Webhook-Timestamp: <unix seconds, within PAYMENTS_WEBHOOK_TOLERANCE (default 300 s)>
X-Webhook-Signature: hex(HMAC_SHA256(secret, "<timestamp>.<raw body>"))   ("sha256=" prefix accepted)
```
A missing/invalid signature, a wrong secret or a stale/future timestamp gives 401 and writes NOTHING (no event row, so legitimate event ids cannot be burnt); a warning without payload is logged.

Body (JSON), test provider format:

| field | rules |
|---|---|
| `event_id` | required string <= 128; unique per provider: the replay key |
| `type` | `payment.succeeded`, `payment.failed`, `payment.cancelled`, `payment.refunded` |
| `payment_id` | the payment ULID (`payment.id`), or instead `provider_reference` (the test provider uses `TEST-<payment id>`) |
| `amount`, `currency` | optional; when sent they must equal the payment (else 422 `amount_mismatch`) |
| `reason` | optional failure reason (<= 255) |
| `refund_amount` | optional (minor units); below the payment amount = partial refund |

Responses: 200 `{ "data": { "status": "processed" | "duplicate" | "ignored" | "needs_review", "payment_id", "payment_status", "order_status" } }`. `duplicate` = the same `event_id` seen before (nothing done), `ignored` = the payment was already in that state (new event id, nothing done), `needs_review` = a partial refund or a refund of consumed tests: nothing changes and the audit log gets `payment.refund_needs_review` for an admin decision (decision #7). 404 unknown payment/disabled endpoint, 409 `invalid_transition` (e.g. paying a CANCELLED payment; the money question is for an admin and is audit logged as `payment.transition_rejected`), 422 malformed body or `amount_mismatch`, 401 bad signature.

## POST /api/v1/admin/payments/{id}/confirm (auth + ADMIN)
Minimal admin endpoint so the manual flow works before Sprint 5. `{id}` is the payment ULID. Guest 401, customer 403 (audited `authz.denied`). Body (optional): `provider_reference` (<= 128, unique per provider), `note` (<= 500). Throttle `admin-confirm` 30/min.
- 200 `{ "data": Order (detailed), "meta": { "outcome": "processed|ignored", "already_confirmed": false, "entitlements_granted": 1 } }`. Idempotent: confirming an already PAID payment returns 200 with `already_confirmed: true` and grants nothing. Sets `payments.confirmed_by`, payment PAID, order CONFIRMED + `fulfilled_at`, grants the entitlements from the order-item snapshot, records the coupon redemption, writes audit `payment.confirmed`.
- 409 `invalid_transition` (CANCELLED/REFUNDED payment), `order_not_pending`, `order_already_paid`, `reference_in_use`, `not_confirmable` (test provider in production), 404 unknown payment.

## Payment confirmation guarantees (single service)
Webhook, test provider, admin confirmation, customer cancellation and (S5) admin refunds all go through `PaymentConfirmationService`. One DB transaction per call: order row locked, then payment row (`lockForUpdate`); provider event recorded in `payment_events` with `unique(provider, event_id)` (insert-or-ignore: a duplicate is a no-op); transition validated with the status enums; amount and currency re-checked; fulfilment guarded by `UPDATE orders SET fulfilled_at ... WHERE fulfilled_at IS NULL` and, as the last defence, `unique(order_item_id, sequence)` on entitlements. Any exception rolls EVERYTHING back (including the event row, so the provider's retry succeeds): no partial entitlement set can exist. Replaying a confirmation any number of times, sequentially or from stale instances, yields exactly one entitlement set. On MySQL (ADR-007) row locks and the unique constraints both hold; the guarded UPDATE is an extra safeguard. Audit actions written: `order.created`, `payment.confirmed`, `payment.failed`, `payment.cancelled`, `payment.refunded`, `payment.refund_needs_review`, `payment.transition_rejected`, `coupon.limit_overshoot`.

Refund policy (decision #7) implemented in the service: a FULL refund of an order whose tests were not consumed revokes its entitlements (`REVOKED`, `revoke_reason: refund`), sets payment and order REFUNDED (`refunded_at`) and releases the coupon redemption. Partial refunds and refunds after consumption return `needs_review` unless an admin passes the explicit decision (service flag `allowConsumedRefund`; admin refund endpoint comes in S5). Remaining time of queued time-based entitlements is not pulled forward after a revocation.

## Entitlements (server-side API for Phase 2)
No HTTP endpoint is needed by the SPA: `GET /account/overview` and `GET /account/packages` return the live data. Server code uses `App\Services\Entitlements\EntitlementService`:
- Grant (inside confirmation) from the order-item `entitlement_plan` snapshot: one row per unit of quantity, each carrying the plan `tier` of the snapshot (ADR-018; `null` for snapshots taken before it), `unique(order_item_id, sequence)`. Type A (`TEST_QUANTITY`): `tests_total` credits, no expiry unless the package has a validity AND `expires_with_duration`. B/C (`MONTHLY`/`YEARLY`): unlimited tests, `expires_at = starts_at + duration`. D (`HYBRID`): both limits when both are configured (`kind HYBRID`), or unlimited tests with a duration.
- Stacking (decision #6): quantity credits add up (the overview sums them); time-based entitlements queue: `starts_at` = the user's latest unexpired `expires_at` (state `SCHEDULED` until then). All units of one order item share one window.
- `canAccess(user, feature = '*', cost = 1)` and Gate `access-feature`; `consume(user, feature, idempotencyKey?, referenceType?, referenceId?, cost = 1)` atomically increments `tests_used` with ONE guarded UPDATE (never overspends under concurrency), writes `entitlement_usages` (`TEST_CONSUMED`) and throws `EntitlementDeniedException` (403) when nothing usable covers the feature. Selection: soonest expiry first, then unlimited before credits, so credits are preserved. An entitlement without feature rows covers every feature (`*`).
- Effective state is computed (expired/exhausted/scheduled/revoked) and never depends on the sweep: Artisan `entitlements:expire` (scheduled every 5 minutes) only flips stored status to `EXPIRED` / `EXHAUSTED`.

## Throttles added in Sprint 4
`cart-write` 40/min per user, `coupon` 10/min per user, `checkout` 10/min per user, `order-cancel` 10/min per user, `test-payment` 20/min per user, `admin-confirm` 30/min per user, `webhooks` 120/min per IP and provider. 429 `rate_limited` with `Retry-After`. All are in addition to the global limit (the webhook route uses only its own bucket).

## Notes and decisions to confirm (reversible defaults)
- Order number format `ORD-` + 8 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`; payment reference = order number.
- Free (total 0) orders stay PENDING until the confirmation service/admin confirms; the payment row has amount 0 and no instructions.
- Provider failures: a FAILED payment keeps the order PENDING; there is no customer "retry payment" endpoint in Phase 1 (place a new order).
- The Idempotency-Key fingerprint covers only `payment_method`; the cart contents are not part of it (the cart is consumed by the first request).

# Admin API (Sprint 5)

Everything under `/api/v1/admin/*` is ONE route group with `auth:sanctum`, `account.active`, `role:ADMIN` (the admin Form Requests re-check the `admin-access` gate). Guest 401 `unauthenticated`, customer 403 `forbidden` (audited `authz.denied`), suspended admin 403. An automated test iterates every `api/v1/admin` route in the router and asserts these four outcomes plus the middleware stack, so a new unprotected admin route fails the build. The standard error envelope applies. State-changing calls need the Sanctum CSRF header as usual.

Current admin overview and user-detail payloads contain no commerce metrics or order/entitlement summaries. The Packages, Orders, Payments, and Coupons subsections below are retained only as historical Sprint 5 notes; those endpoints are retired and return 404.

Lists are paginated `{ data, links, meta }` (`page`, `per_page` default 15, max 50; audit log default 25, max 100) and invalid filter values give 422. `q` searches are `LIKE %term%` (the characters `%`, `_` and `\` are removed from the term). Dates `from`/`to` are `YYYY-MM-DD`, inclusive, applied to `created_at` (`to` must be >= `from`). Money is `{amount, currency}`. Every mutation below writes an `audit_logs` row (actor id and role, action, subject type and id, `before`, `after`, IP, user agent, request id). Keys named like `password|secret|token|authorization|api_key|remember|cookie` are replaced by `[redacted]`, and values of PRIVATE settings are never stored. A no-op (nothing changed) writes no row.

Additional error `reason` values (409 unless noted): `cannot_suspend_self`, `last_admin`, `cannot_change_own_role`, `role_requires_verified_active`, `order_not_cancellable`, `order_not_refundable`, `refund_requires_decision`, `partial_refund_unsupported`, `coupon_in_use`, `coupon_redeemed`, `currency_locked`, `not_confirmable`, plus the Sprint 4 confirmation reasons (`invalid_transition`, ...).

## GET /admin/overview?range=today|7d|30d|90d|all (default 30d)
```json
{ "data": { "range": "30d", "from": "ISO|null", "to": "ISO",
  "users": { "total": 12, "new_in_range": 3 } } }
```
`users.total` is the current user count; `new_in_range` counts users created since the requested range start.

## Packages (retired; historical)
| Method + path | Notes |
|---|---|
| `GET /admin/packages` | Filters `status`, `type`, `q` (name, slug, short description), `featured` (0/1), `archived=none` (default) / `with` / `only`, `sort=display_order` (default) / `newest` / `price_asc` / `price_desc` / `name`. |
| `POST /admin/packages` | 201 `{data: AdminPackage}`. |
| `GET /admin/packages/{id}` | Archived packages are viewable. |
| `PUT or PATCH /admin/packages/{id}` | Partial update; the MERGED state is re-validated. `validity_value` is capped per unit: DAY ≤ 3650, MONTH ≤ 120, YEAR ≤ 10 (entitlement dates are MySQL `TIMESTAMP`, limit 2038-01-19); same caps on create. `features`, when present, REPLACES the list (array order = display order); omitted = untouched. |
| `DELETE /admin/packages/{id}` | Archive (soft delete), 200 with `archived_at`. Idempotent. Hidden from the storefront; order history untouched. |
| `POST /admin/packages/{id}/restore` | Un-archive, 200. Idempotent. |

Body: `name` (2..160), `slug` (optional, `[a-z0-9-]`, unique including archived ones; generated from the name with `-2`, `-3` suffixes when omitted), `short_description` (2..300), `description`, `usage_restrictions`, `meta_title`, `meta_description`, `type` (create/update accept only `MONTHLY` or `YEARLY`, ADR-018), `tier` (`PLUS` or `PREMIUM`; required on create; `FREE` is implicit and rejected), `price_amount` (integer minor units, 0 only while not ACTIVE), `original_price_amount` (must be > price), `tests_total` (>=1), `unlimited_tests`, `validity_value` (1..65535) + `validity_unit` (`DAY|MONTH|YEAR`, set together), `expires_with_duration`, `status` (default DRAFT), `is_featured`, `display_order`, `max_quantity_per_order` (1..50), `features: [{ label, feature_key?, is_highlight? }]` (max 30). Tags are stripped from text. `currency` is NOT accepted: it follows the `currency` setting.

Type rules (422 with the field in `errors`): sending `type` `TEST_QUANTITY` or `HYBRID` is a 422 `errors.type` (ADR-018: subscriptions only); legacy packages of those types can still be edited (for example deactivated) when `type` is not sent, and their rules below still apply to the merged state. A `MONTHLY` / `YEARLY` package needs a `tier` in the merged state (a pre-ADR-018 subscription without one gets 422 `errors.tier` on its next edit). `TEST_QUANTITY` needs `tests_total` or `unlimited_tests`. `MONTHLY` needs a validity in `MONTH`, `YEARLY` in `YEAR`; both are stored with unlimited tests and `tests_total = null` (sending a `tests_total` is a 422) and `max_quantity_per_order` must be 1. `HYBRID` needs a validity and `tests_total` or `unlimited_tests`. `unlimited_tests = true` forbids `tests_total`. ACTIVE needs price > 0.

AdminPackage: the public package item fields (including `tier`) plus `description, usage_restrictions, status, display_order, meta_title, meta_description, features: [{id, label, feature_key, is_highlight, sort_order}], order_items_count, archived_at, created_at, updated_at`. Audit: `package.created|updated|archived|restored` (full before/after snapshot incl. features). Editing or archiving a package never changes existing `order_items` snapshots or entitlements.

## Users
- `GET /admin/users` filters `q` (name or email), `role`, `status`, `verified` (0/1), `from`/`to` (registration date). Item: `{ id, name, email, phone, role, status, email_verified, orders_count, last_login_at, created_at }`.
- `GET /admin/users/{id}`: item plus `locale`, `avatar_emoji`, `learning_goals`, `onboarding_completed` (date of birth and gender are never exposed to admins, ADR-014), `orders_summary { count, by_status, total_paid }`, `entitlements` (customer Entitlement shape, latest 50) and `recent_orders` (latest 5).
- `PATCH /admin/users/{id}/status` body `{ status: ACTIVE|SUSPENDED, reason }` (`reason` 3..500, required when suspending). Suspending revokes every session of the user and rotates its remember token ("remember me" cookies stop working). 409 `cannot_suspend_self`; 409 `last_admin` when no other ACTIVE admin would remain. Same status again is a no-op. Audit `user.suspended|activated` (`after.reason`).
- `PATCH /admin/users/{id}/role` body `{ role: CUSTOMER|ADMIN, current_password }`: re-authenticates the acting admin (422 `errors.current_password`). 409 `cannot_change_own_role`, `last_admin` (demotion), `role_requires_verified_active` (promotion needs an ACTIVE user with a verified email). Throttle `admin-sensitive` 5/min. Audit `user.role_changed`.
- There is no other user write endpoint: roles and statuses can never be set through mass assignment.

## Orders (retired; historical)
- `GET /admin/orders` filters `status`, `payment_status`, `user_id`, `from`/`to`, `q` (order number, public id, billing email, customer name or email), newest first. Item = the Order shape plus `user {id, name, email}`, `billing_email`, `cancel_reason`.
- `GET /admin/orders/{id}` ({id} = order ULID): detailed order payload (payments, timeline) plus `ip_address`, `entitlements[]` and `refund { refundable, tests_consumed, amount }`.
- `POST /admin/orders/{id}/cancel` body `{ reason? }`: PENDING only; payment becomes CANCELLED, order CANCELLED (`cancel_reason: admin_cancelled`). Idempotent for CANCELLED; 409 `order_not_cancellable` for paid/refunded orders. Audit `order.cancelled` (+ `payment.cancelled`).
- `POST /admin/orders/{id}/refund` body `{ reason?, amount?, allow_consumed? }`, throttle `admin-sensitive`. Decision #7 through `PaymentConfirmationService::refund()`. A FULL refund (omit `amount` or send the paid amount) of an order whose tests were not consumed revokes its entitlements (`revoke_reason: refund`), sets payment and order REFUNDED and releases the coupon redemption: 200 `{ data: Order, meta: { outcome: "processed", entitlements_revoked } }`. Consumed tests: 409 `refund_requires_decision` (`data.tests_consumed: true`, audit `payment.refund_needs_review`) until the admin resends with `allow_consumed: true`. `amount` below the paid amount (partial): 409 `partial_refund_unsupported` (`data.paid_amount`; Phase 1 has no partial state, nothing changes). `amount` above the paid amount or `< 1`: 422. Already REFUNDED: 200 with `outcome: "ignored"`. Not paid: 409 `order_not_refundable`. Audit `order.refunded` (`after.reason`, `allow_consumed`, `tests_consumed`) + `payment.refunded`.

## Payments (retired; historical)
- `GET /admin/payments` filters `status` (use `FAILED` to review failed payments), `provider`, `is_test`, `from`/`to`, `q` (payment id, provider reference, order number, customer email). Item: `{ id, order_id, order_number, order_status, user, provider, method, status, amount, provider_reference, is_test, failure_reason, paid_at, failed_at, refunded_at, created_at }`.
- `GET /admin/payments/{id}`: item plus `confirmed_by` and `events[]` (`type, result, signature_valid, processed_at, created_at`; no payloads).
- `POST /admin/payments/{id}/confirm`: unchanged from Sprint 4 (idempotent; replays grant nothing and return `meta.already_confirmed: true`). Throttle `admin-confirm`.
- `POST /admin/payments/{id}/fail` body `{ reason }` (required, 3..255): marks a PENDING manual payment FAILED (order stays PENDING, can still be verified later). Idempotent; 409 `invalid_transition` once PAID/REFUNDED/CANCELLED, 409 `not_confirmable` for providers without manual control. Returns `{ data: AdminOrder (detailed), meta: { outcome } }`. Audit `payment.failed`.

## Coupons (retired; historical)
`GET /admin/coupons` (filters `state=active|disabled|scheduled|expired|exhausted`, `discount_type`, `q`), `POST /admin/coupons` (201), `GET|PUT|PATCH|DELETE /admin/coupons/{id}`.

Body: `code` (3..64, `A-Z0-9_-`, uppercased, unique including deleted), `description`, `discount_type` `PERCENT|FIXED`, `discount_value` (PERCENT 1..100; FIXED minor units >= 1), `max_discount_amount` (PERCENT only; switching a coupon to FIXED clears it), `min_order_amount`, `starts_at`, `ends_at` (> `starts_at`; both between 1970-01-02 and 2038-01-18), `usage_limit_total`, `usage_limit_per_user` (1..4294967295), `is_active` (enable/disable with a PATCH), `applies_to_package_ids` (existing package ids). Item adds `state` and `usage { times_redeemed, remaining, unique_users, total_discount_amount, redemptions_total }`. DELETE: 204 for a never-used coupon; 409 `coupon_in_use` once it was redeemed or an order references it (disable instead); the `code` of a redeemed coupon cannot change (409 `coupon_redeemed`). Audit `coupon.created|updated|enabled|disabled|deleted`.

## Website settings
Whitelist (an unknown key in a batch is 422 `errors.settings.<key>`, on single-key routes 404). Visibility is fixed by the server per key, never client input.

| Public keys | Validation |
|---|---|
| `site_name` | required, 1..120 |
| `site_tagline`, `support_hours`, `hero_title`, `hero_subtitle`, `address`, `seo_title`, `seo_description` | text, max 200 / 200 / 150 / 300 / 300 / 120 / 320 |
| `contact_email` | email, max 254 |
| `phone` | digits and `+()-. `, max 32 |
| `social_facebook`, `social_instagram`, `social_youtube`, `social_x`, `social_linkedin`, `social_tiktok`, `og_image` | `http://` or `https://` URL only, max 255 (no `javascript:`, `data:`, `ftp:`, protocol-relative) |
| `currency` | ISO 4217 code from a built-in list, uppercase. Locked (409 `currency_locked`) once any order exists; before that all packages follow it |
| `tax_rate` | number 0..100 or null (off) |
| `email_verification_required_for_checkout` | boolean |

PRIVATE keys (never in `/settings/public`; only here and inside owner-scoped order payloads): `payment_manual_instructions` (text, max 2000), `payment_manual_instruction_fields` (max 10 of `{label 1..60, value 1..200}`), `bank_transfer_instructions` (legacy text). Read-only keys: `logo_path` (use the logo endpoints), `faq` (legacy). Text is trimmed and tag-stripped.

- `GET /admin/settings` returns `{ data: [ { key, group, value, is_public, type, editable, updated_at } ], meta: { logo_url } }` (includes private values).
- `GET /admin/settings/{key}`; `PUT /admin/settings/{key}` body `{ value }`; `PATCH /admin/settings` body `{ settings: { key: value, ... } }` (atomic: one invalid key rejects the batch; 200 `{ data: { changed: [keys] } }`); `DELETE /admin/settings/{key}` resets to the default (the row stays). Audit: one `settings.updated` row per CHANGED key, target = the setting row, `after { key, value, is_public }`, `before { value }`. Values of private settings are stored as `[redacted: private setting]` (or null when empty).
- `POST /admin/settings/logo` (multipart field `logo`, throttle `admin-upload` 10/min): 201 `{ data: { logo_path, logo_url } }`. Accepted: PNG, JPEG, WebP detected from the file CONTENT (client name and Content-Type are ignored), at most `LOGO_MAX_KB` (default 2048) KB, 16..4096 px per side. SVG, GIF, scripts and anything else: 422 `errors.logo`. Stored on the `public` disk as `branding/logo-<32 random hex>.<png|jpg|webp>`. Metadata is removed: re-encoded with GD when the extension is loaded, otherwise PNG ancillary chunks and any data after `IEND`, and JPEG APPn/COM segments, are stripped by hand (WebP is only structurally validated). The previous logo file (only files of that naming scheme) is deleted. Audit `settings.logo_updated`.
- `DELETE /admin/settings/logo` clears the logo. Audit `settings.logo_removed`.
- `GET /api/v1/settings/public` additionally returns `logo_url`: the ABSOLUTE URL (`<request origin>/storage/branding/...`) of `logo_path`, or `null` when none; the key is present whenever `logo_path` is. Uploaded files are served from `public/storage`, so `php artisan storage:link` must be run once per environment (symlink `public/storage` to `storage/app/public`); without it `logo_url` returns 404.

## FAQs
`GET /admin/faqs` (filters `scope=home|packages`, `is_active`, `q`; ordered by scope, `sort_order`, id), `POST /admin/faqs` (201; `question` 3..255, `answer` 3..5000, `scope`, optional `sort_order` (default: last in scope), `is_active` default true), `GET|PUT|PATCH|DELETE /admin/faqs/{id}` (DELETE 204), `POST /admin/faqs/reorder` body `{ ids: [3,1,2], scope? }`: `sort_order` becomes the 1-based position; every id must exist, be distinct and (when `scope` is given) belong to that scope (422). Item: `{ id, question, answer, scope, sort_order, is_active, created_at, updated_at }`. Audit `faq.created|updated|deleted|reordered`. The public `GET /faqs` reflects changes immediately (inactive entries are hidden).

## Contact messages
`GET /admin/contact-messages` (filters `status=NEW|READ|REPLIED|SPAM`, `from`/`to`, `q` over name, email, subject, message), `GET /admin/contact-messages/{id}`, `PATCH /admin/contact-messages/{id}` body `{ status }` (only `status` is writable; "handled" = `REPLIED` or `SPAM`, exposed as `handled`). Item: `{ id, name, email, phone, subject, message, status, handled, user, ip_address, created_at, updated_at }` (`phone` is a string or `null`). Audit `contact_message.status_changed`.

## Audit log (read-only)
`GET /admin/audit-logs`, newest first. Filters: `action` (exact, or a pattern with `*`, e.g. `payment.*` or `auth.login_failed*`; other characters, including `_`, match literally), `actor_id`, `subject_type` (`Package`, `Order`, `Payment`, `User`, `CouponCode`, `WebsiteSetting`, `Faq`, `ContactMessage`), `subject_id`, `request_id`, `from`/`to`. `GET /admin/audit-logs/{id}`. Item: `{ id, action, actor {id,name,email}|null, actor_role, subject {type,id}, before, after, ip_address, user_agent, request_id, created_at }`. There is no write route.

Admin audit actions added: `package.created|updated|archived|restored`, `user.suspended|activated|role_changed`, `order.cancelled|refunded`, `coupon.created|updated|enabled|disabled|deleted`, `settings.updated|logo_updated|logo_removed`, `faq.created|updated|deleted|reordered`, `contact_message.status_changed`, plus the Sprint 4 payment actions (now also written for admin fail, confirm and refund).

## Throttles added in Sprint 5
`admin-write` 60/min per admin (other admin mutations), `admin-upload` 10/min (logo), `admin-sensitive` 5/min (role change, refund), `admin-confirm` 30/min (unchanged). All in addition to the global limit; 429 `rate_limited`.

## Environment variables (complete list, Sprints 1-5)
| Variable | Default | Meaning |
|---|---|---|
| `APP_URL` | `http://localhost` | Base of the `public` disk URL config; `logo_url` itself is built from the request origin. |
| `FRONTEND_URL` | `http://localhost:5173` | Mail links, sitemap. |
| `SESSION_DRIVER` | `database` | Sessions (needed for session revocation on suspend). |
| `SANCTUM_STATEFUL_DOMAINS` | localhost:5173,... | SPA cookie auth. |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Never a wildcard. |
| `MAIL_MAILER`, `QUEUE_CONNECTION`, `MAIL_SUPPORT_ADDRESS` | see Sprint 2/3 | Mail and queue. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DEMO_CUSTOMER_EMAIL`, `DEMO_CUSTOMER_PASSWORD` | unset | Local seeders only. |
| `PAYMENTS_DEFAULT_PROVIDER`, `PAYMENTS_MANUAL_ENABLED`, `PAYMENTS_TEST_PROVIDER_ENABLED`, `PAYMENTS_TEST_WEBHOOK_SECRET`, `PAYMENTS_WEBHOOK_TOLERANCE` | see Sprint 4 | Payments. |
| `LOGO_MAX_KB` | `2048` | NEW in Sprint 5. Max logo upload size in KB (`config/site.php`). Agents cannot edit `.env.example`: its owner must add this line. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | unset | ADR-012. Google sign-in; enabled only when both are set (`config/services.php`). Callback: `{APP_URL}/api/v1/auth/google/callback`, so `APP_URL` must be the API's public origin. |
| `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET` | unset | ADR-012. Facebook sign-in; enabled only when both are set. Callback: `{APP_URL}/api/v1/auth/facebook/callback`. See `docs/operations/RUNBOOK.md`. |

No new migrations in Sprint 5 (all tables already existed). One-off step per environment: `php artisan storage:link`.

---

# Admin API (Sprint 7): central question bank and exam management

Status: implemented (backend only; no frontend yet). Design: `docs/architecture/QUESTION_BANK_DESIGN.md`, `EXAM_ENGINE_ARCHITECTURE.md`, ADR-015. Tables: `docs/database/SCHEMA.md` section 11. There are NO student-facing endpoints, attempts, entitlement consumption or scoring in this sprint; Phase 1 behavior is unchanged.

All routes live in the single `/api/v1/admin` group (see "Admin API (Sprint 5)": guest 401, customer 403, suspended admin 403; the router-wide authorization test covers every route below). Ids in paths and bodies are ULID `public_id` strings (`[A-Za-z0-9]{26}`), never internal ids; `{version}` is the 1-based version number of the set (`[0-9]{1,5}`). Lists are paginated with the standard `{data, links, meta}` envelope (`page`, `per_page` default 15, max 50; Laravel resource-collection `meta`). `q` is a `LIKE` search with `% _ \` removed. Invalid enum filters are 422. Writes use throttle `admin-write` (60/min), media upload `admin-upload` (10/min), publish `admin-publish` (10/min per admin), and `GET .../validate` plus `GET .../preview` share their own bucket `admin-exam-check` (30/min per admin); all in addition to the global limit, 429 `rate_limited`. Errors use the standard envelope; 409 conflicts add a `reason`, publish failures are 422 with `reason: publish_validation_failed`.

Enumerations: `Skill` LISTENING, READING, WRITING, SPEAKING; `Module` ACADEMIC, GENERAL_TRAINING, BOTH; `ExamMode` FULL_MOCK, SKILL_TEST, PART_TEST (also the set `kind`; product decision 2026-12-08: exactly these three test kinds. `SKILL_TEST` replaces the former `PRACTICE` value, which is now rejected with 422; stored data was converted by migration `2026_12_11_100000`); content status DRAFT, READY, ARCHIVED (passages, groups); publication status DRAFT, PUBLISHED, ARCHIVED (sets, versions); media kind AUDIO, IMAGE, DIAGRAM.

Question types (22; the string is stored in a `string(40)` column): Reading and Listening `MULTIPLE_CHOICE_SINGLE`, `MULTIPLE_CHOICE_MULTI`, `SENTENCE_COMPLETION`, `SUMMARY_COMPLETION`, `NOTE_TABLE_FLOWCHART_COMPLETION`, `SHORT_ANSWER`; Reading only `TRUE_FALSE_NOT_GIVEN`, `YES_NO_NOT_GIVEN`, `MATCHING_HEADINGS`, `MATCHING_INFORMATION`, `MATCHING_FEATURES`, `MATCHING_SENTENCE_ENDINGS`, `DIAGRAM_LABEL_COMPLETION`; Listening only `MATCHING`, `PLAN_MAP_DIAGRAM_LABELLING`, `FORM_COMPLETION`; Writing `WRITING_TASK_1_ACADEMIC`, `WRITING_TASK_1_GENERAL`, `WRITING_TASK_2`; Speaking `SPEAKING_PART_1`, `SPEAKING_PART_2`, `SPEAKING_PART_3`. (Deviation from the design vocabulary: `FORM_NOTE_TABLE_FLOWCHART_SUMMARY_COMPLETION` has 44 characters and does not fit the column, so Listening completion reuses `SUMMARY_COMPLETION` / `NOTE_TABLE_FLOWCHART_COMPLETION` and adds `FORM_COMPLETION`.)

New error `reason` values (409 unless noted): `bank_item_frozen`, `bank_item_in_use`, `newer_revision_exists` (extra `data.latest_revision_id`, `data.latest_revision`), `media_in_use`, `media_frozen`, `version_immutable`, `already_published`, `draft_exists`, `version_not_published`, `exam_set_published`, `exam_set_locked`, `exam_set_archived`, and 422 `publish_validation_failed`.

## Media (QB-09, QB-10)

| Method + path | Notes |
|---|---|
| `GET /admin/media` | Filters `kind`, `status` (UPLOADED, READY, REJECTED), `q` (original name, source, id). Newest first. |
| `POST /admin/media` | Multipart: `kind` (required), `file` (required), `source` (max 190), `confirm_original` (bool), `alt_text {en, vi}` (max 255 each), `duration_ms` (optional integer, advisory). 201 `{data: AdminMedia}`. Throttle `admin-upload`. |
| `GET /admin/media/{id}` | AdminMedia with `uploaded_by` and `original_content_confirmed_by` `{id, name, email}`. |
| `GET /admin/media/{id}/file` | Authorized stream (admin only) with `Content-Type` = stored MIME, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store, private`, inline. HTTP `Range` (206) is supported on local disks; a remote disk (for example S3) streams without Range. 404 when the row or the file is missing. |
| `PUT or PATCH /admin/media/{id}` | Metadata only: `source`, `alt_text`, `confirm_original`. The bytes, kind, path and hash never change (upload a new asset instead). `confirm_original: true` records the acting admin and time (kept if already set); `false` clears it. 409 `media_frozen` when the asset is used by a FROZEN passage or group (published exam version) and the request would change `source` or `alt_text` or clear the confirmation (re-sending the current values, or `confirm_original: true`, is allowed); assets that are unreferenced or used only by draft content stay editable. |
| `DELETE /admin/media/{id}` | 204 and the file is deleted. 409 `media_in_use` while a passage (`audio`) or a group payload (`image_asset_id`) references it. |

Upload rules: the type is detected from the file CONTENT, never from the client name or Content-Type. AUDIO accepts MP3 (`audio/mpeg`) and M4A/AAC (`audio/mp4`, stored as `audio/mp4`). Because libmagic reports many real `.m4a` files (brands `mp42`, `isom`) as `video/mp4`, such a file is accepted only when its name ends in `.m4a` AND the container is audio-only: the first box is `ftyp`, and the `moov` box has a sound handler (`hdlr` = `soun`) and no video handler (`vide`); a `.mp4` name, a video track, or a file without `moov` is 422. Audio size limit `EXAM_MEDIA_MAX_AUDIO_KB` (default 20480). IMAGE and DIAGRAM accept PNG and JPEG (SVG and WebP are rejected), 16..4096 px per side, up to `EXAM_MEDIA_MAX_IMAGE_KB` (default 5120); metadata is stripped with the same sanitizer as avatars (GD re-encode when loaded, otherwise byte-level stripping; in that fallback a JPEG is cut right after its end-of-image marker, so appended bytes are dropped, and a JPEG without an end-of-image marker is 422). Anything else, a kind/content mismatch, an empty or oversize file: 422 `errors.file`. PHP limits (`upload_max_filesize`, `post_max_size`) apply before the application sees the file; a rejected transfer is reported as 422 `errors.file` naming those limits. Files are stored on the PRIVATE disk `EXAM_MEDIA_DISK` (default `local` = `storage/app/private`; a public disk is refused by the service) at `exam-media/<kind>/<yyyy>/<mm>/<40 random chars>.<ext>`; the client file name is kept only as display metadata (`original_name`). The response never exposes `disk` or `path`. Duration cannot be measured without ffmpeg (no new dependency), so `duration_ms` is null unless the admin supplies it. Audio is stored as uploaded (no transcoding). Virus scanning is out of scope.

AdminMedia: `{ id, kind, status, mime_type, size_bytes, duration_ms, width, height, sha256, original_name, alt_text, source, original_content_confirmed_at, original_content_confirmed_by?, uploaded_by?, file_url, created_at, updated_at }`. Audit `media.uploaded|updated|deleted`.

## Passages

| Method + path | Notes |
|---|---|
| `GET /admin/passages` | Filters `skill` (READING, LISTENING), `module`, `status`, `latest_only` (bool: only the newest revision of each lineage), `q` (title, source, id). Includes `groups_count`. |
| `POST /admin/passages` | 201 `{data: AdminPassage}`. |
| `GET /admin/passages/{id}` | |
| `PUT or PATCH /admin/passages/{id}` | Partial update. Unfrozen: edited in place (200, `meta.revised: false`). FROZEN: the row is never changed; a new revision is created (201, `meta.revised: true`, `meta.revised_from`, `data.status` is always `DRAFT` even when `READY` is sent; mark it READY again), see "Revisions". |
| `DELETE /admin/passages/{id}` | 204. 409 `bank_item_frozen` (published) or `bank_item_in_use` (groups or exam parts reference it). |
| `POST /admin/passages/{id}/archive`, `.../restore` | Status only (allowed on frozen rows). Restore gives DRAFT (READY when frozen). Idempotent. |

Body: `skill` (READING or LISTENING), `module`, `title` (1..190), `body` (Reading text), `audio_asset_id` (id of an AUDIO media asset, Listening only), `transcript` (admin and post-result only), `explanation_html` (optional rich answer explanation of the whole part; sanitised with the completion-template allow-list `p br strong b em i u sup sub ul ol li h3 h4 dl dt dd table thead tbody tr th td` plus colspan/rowspan; admin and post-submit review only, never in a student response before the attempt is submitted), `status` (DRAFT default, or READY), `source` (max 190), `confirm_original` (bool). READY needs `body` for Reading and `audio_asset_id` for Listening. `body` is PARSED as HTML and rebuilt from the parsed tree: only `p br strong em b i u sup sub ul ol li h3 h4 blockquote` survive, always without attributes; other tags are unwrapped to their text, `script style iframe object embed svg math` and similar are dropped with their content, comments are dropped and text is escaped. Titles and sources are tag-stripped. Changing the `skill` of a passage that is used by a question group or an exam part is 422 `errors.skill` (create a new passage); a frozen passage never changes its skill (a revision is a new row).

AdminPassage: `{ id, lineage_id, revision, skill, module, title, body, audio?, transcript, explanation_html, status, is_frozen, frozen_at, source, original_content_confirmed_at, groups_count?, created_at, updated_at }`. Audit `passage.created|updated|revised|deleted|archived|restored`.

**Rich HTML allow-list (Reading `body`, `explanation_html`, completion `payload.template`; DRAFT 2026-12-20).** Imported Word formatting is preserved. Tags: `p br hr span strong em b i u s strike sup sub mark ul ol li dl dt dd h1-h6 blockquote table caption colgroup col thead tbody tfoot tr th td`. Attributes: `style` on any allowed tag; `colspan`/`rowspan` (1..99) on `th`/`td`; `width` (whole number 1..9999, no unit) on `th`/`td`/`col`; `span` (1..99) on `col`/`colgroup`. `style` keeps only these declarations: `text-align` (left|right|center|justify), `text-indent` (may be negative), `margin-left`, `padding-left` (`0` or a number with px/pt up to 600, em/rem up to 40), `font-weight` (normal|bold|bolder|lighter|100..900), `font-style` (normal|italic|oblique), `text-decoration` (none, underline, line-through), `color`/`background-color` (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` or `rgb()`/`rgba()` with numbers). Any other property or value (url(), expression, import, var(), escapes, comments) is dropped silently; script, style, iframe, svg, object, img, links, event handlers and all other attributes are removed. The stored HTML is returned as-is to admins, the exam player and the result review. `[[n]]` markers keep working inside any allowed markup. Per-question `explanation` text stays plain text. Imported groups get the title = question type label only (no "Questions a-b:" prefix).

## Question groups (with questions, keys and explanations)

| Method + path | Notes |
|---|---|
| `GET /admin/question-groups` | Filters `skill`, `question_type`, `module`, `status`, `passage_id`, `latest_only`, `q` (title, instruction, id). Includes `questions_count` and the passage summary. |
| `POST /admin/question-groups` | 201 `{data: AdminQuestionGroup}`. |
| `GET /admin/question-groups/{id}` | Full group with questions, answers and explanations; `meta.usage` lists the exam versions that reference it `[{exam_set_id, title, version, status}]`. |
| `PUT or PATCH /admin/question-groups/{id}` | FULL replacement of the group and its questions (same body as create; `skill` and `question_type` cannot change, 422). Unfrozen: in place, 200. Frozen: a new revision, 201, `meta.revised_from`, `data.status` is always `DRAFT` even when `READY` is sent (mark it READY again with a second update). |
| `DELETE /admin/question-groups/{id}` | 204. 409 `bank_item_frozen` or `bank_item_in_use` (an exam version, draft or published, references it). |
| `POST /admin/question-groups/{id}/archive`, `.../restore` | As for passages. |

Body: `skill`, `module`, `question_type` (the skill must be valid for the type), `passage_id` (optional; same skill, compatible module, not archived; Writing/Speaking have none), `title`, `instruction`, `payload` (group-level, per family below), `status` (DRAFT default or READY), `source`, `confirm_original`, and `questions: [ { payload, answers: [ { value, is_primary? } ], marks? (1..10, default 1), slot_label?, explanation?: { en, vi } } ]` (max 60; array order = `position` 1..n). `scoring_mode` is derived, not accepted: UNORDERED_SET for `MULTIPLE_CHOICE_MULTI`, otherwise ORDERED.

Payload rules (validated per FAMILY by one validator; every payload is a strict whitelist, unknown keys are 422, `schema_version` 1 is stamped on save). Answer keys travel ONLY in `answers` and are stored ONLY in `question_answers`; a payload can never carry a key. Option labels are 1..4 letters or digits, unique case-insensitively (`A`, `B`, `iv`); an answer refers to a label. READY additionally requires complete keys and counts; a DRAFT only needs a valid structure. Error paths look like `questions.1.answers`, `payload.template`, `questions.0.payload.options.1.label`.

| Family (types) | Group `payload` | Question `payload` | Answers |
|---|---|---|---|
| single choice (`MULTIPLE_CHOICE_SINGLE`) | `{}` | `{prompt, options:[{label,text}] (2..8)}` | exactly 1 label of that question's options |
| multi choice (`MULTIPLE_CHOICE_MULTI`) | `{prompt, options (3..10), select_count (2..n-1)}` | `{}` | exactly `select_count` questions, one distinct option label each (any order) |
| true/false/not given, yes/no/not given | `{}` | `{statement}` | exactly 1 of `TRUE FALSE NOT_GIVEN` / `YES NO NOT_GIVEN` (case and spaces tolerated, stored canonical) |
| matching (`MATCHING_HEADINGS`, `_INFORMATION`, `_FEATURES`, `_SENTENCE_ENDINGS`, `MATCHING`) | `{options (2..26; each `{label, text}`, `text` is shown to students, e.g. researcher names), options_reusable (default true), items_heading?, options_heading? (plain text, max 60: column headings above the stems and above the options), display? (`TABLE` or `DRAG`; presentation only, returned to students; `TABLE` = statements as rows with one radio column per option label plus the option list titled by `options_heading`; absent/`DRAG` = current drop-box behaviour)}` | `{prompt, paragraph?}` (`paragraph`: optional single capital letter A-Z, only for `MATCHING_HEADINGS` and `MATCHING_INFORMATION`; for headings it names the passage paragraph the slot stands for, it must NOT hold the answer of a `MATCHING_INFORMATION` question) | exactly 1 option label; distinct across questions when `options_reusable` is false |
| completion (`SENTENCE_`, `SUMMARY_`, `NOTE_TABLE_FLOWCHART_`, `FORM_COMPLETION`, `SHORT_ANSWER`) | `{max_words (1..10, required without a word bank), template? (up to 20000 characters: text with [[n]] placeholders, n = question position, each once, optionally with the HTML subset below), word_bank? (2..30 options)}` | `{prompt}` (optional when the group has a `template`) | 1..10 accepted answers (alternatives), normalized and de-duplicated, each within `max_words`; with a `word_bank` exactly 1 bank label |
| diagram (`DIAGRAM_LABEL_COMPLETION`, `PLAN_MAP_DIAGRAM_LABELLING`) | `{image_asset_id (IMAGE or DIAGRAM media, required), max_words?, options?}` | `{prompt?, marker?, x?, y?}` (prompt or marker required; `x`/`y` = position of the gap box as a percent of the image width/height, numbers 0..100, both or neither) | as completion, or 1 label when `options` are given |
| Writing (3 types) | `{min_words (1..2000, default 150 Task 1 / 250 Task 2), suggested_minutes? (1..180, display hint only, not enforced; omitted when unset), image_asset_id? (Task 1 only)}` | `{prompt}` (plain text, 5000 chars; paragraphs separated by a blank line; `**text**` marks a bold run, shown as typed to the AI and admin views), exactly 1 question | none (rubric scored; keys are rejected) |
| Speaking (3 types) | `{topic?}` | `{prompt, response_seconds? (5..600)}`; Part 2 also `bullets` (max 6), `prep_seconds` (0..600) and exactly 1 question | none |

Completion `template` markup: a template containing `<` is parsed and rebuilt server-side from this allow-list only: `p br strong b em i u sup sub ul ol li h3 h4 dl dt dd table thead tbody tr th td`. No element keeps any attribute except `colspan`/`rowspan` on `th`/`td`, kept only as a whole number 1..99. Everything else (script, style, iframe, links, images, classes, ids, event handlers, comments) is removed; text is escaped. `[[n]]` placeholders may sit inside cells and list items and are validated and counted on the cleaned template (a placeholder split by a tag is not a placeholder). A template without `<` is stored as typed. The student payload carries the stored template and the diagram question `x`/`y` unchanged; they are not secret, answer keys stay out of every payload.

Accepted-answer normalization (`question_answers.normalized`): Unicode NFC, trim, collapse whitespace, lower case, strip leading and trailing punctuation; no fuzzy matching, no number-word conversion (variants are authored rows). The first answer is primary unless one is flagged `is_primary` (at most one).

AdminQuestionGroup: `{ id, lineage_id, revision, skill, module, question_type, passage_id?, passage?, title, instruction, payload, scoring_mode, status, is_frozen, frozen_at, source, original_content_confirmed_at, questions_count?, questions?: [ { id, position, marks, slot_label, payload, answers: [ { value, is_primary, position } ], explanation: {en, vi}|null } ], created_at, updated_at }`. This resource carries keys and explanations and is admin-only. Audit `question_group.created|updated|revised|deleted|archived|restored`.

### Revisions (copy-on-write) and content origin (QB-10)

A passage or group becomes FROZEN (`frozen_at`) when a published exam version uses it. A frozen row is never updated: `PUT`/`PATCH` creates revision N+1 (same `lineage_id`, new `id`, DRAFT, not frozen; for a group its questions, keys and explanations are created from the request) and the old row, its questions and keys are untouched. Published versions keep pointing at revision N; a new draft version may adopt N+1. Editing a frozen revision when a newer one already exists is 409 `newer_revision_exists` (edit the newer one). Only `status` (archive/restore) changes on a frozen row. `source` and `confirm_original` record the content-origin attestation (who, when); a new revision does NOT inherit the confirmation, the admin must confirm it again. The same holds for an in-place edit: when the content of an UNFROZEN passage (`body`, `audio_asset_id`, `transcript`) or group (`instruction`, `payload`, questions, keys, explanations) actually changes, the confirmation is withdrawn (`original_content_confirmed_at` becomes null) unless the same request sends `confirm_original: true`; a request that leaves the content unchanged (for example a title edit) keeps it. Audit snapshots of passages and groups carry `original_content_confirmed` (true/false), so a grant or a withdrawal is visible in `before`/`after`. Publishing requires the confirmation on every passage, group and media asset used. The admin UI is expected to show the copyright note (no text is stored by the API).

## Exam sets

| Method + path | Notes |
|---|---|
| `GET /admin/exam-parts` | Parts of `PART_TEST` sets to pick from when composing a full test. Filters `skill` (READING/LISTENING), `part_number` (1-4, read from the part label, e.g. "Part 2"), `status` (set status), `module`, `composable` (true = PUBLISHED set whose current version is published), `q` (title); `page`, `per_page`. 200 `{data: [{exam_set_id, title, skill, module, status, version, part_number, label, passage: {id, title, has_audio, duration_ms}, groups_count, composable}], meta: {current_page, last_page, per_page, total}}`. `composable` is false when the set is not published or the label has no trailing number. |
| `POST /admin/exam-sets/compose` | Full Reading (parts 1-3) or Listening (parts 1-4) test from existing parts. Body `title`, `skill`, `module?` (default: the one non-BOTH module of the parts, else BOTH), `parts: [{part_number, exam_set_id}]` (exactly one per number), `audio?: {mode: PARTS (default) or FULL, asset_id}` (FULL = one new audio, Listening only). Creates a DRAFT `SKILL_TEST` set whose single section references the parts' passages and groups (nothing copied); numbers run on across parts at publish; publish it through the normal flow. 201 AdminExamSet. 422 `reason`: `part_number_invalid`, `part_number_duplicate`, `part_number_missing`, `part_not_found`, `part_skill_mismatch`, `part_not_single` (source set has more than one section/part), `part_number_mismatch` (label number differs), `part_module_mismatch`, `audio_invalid`. 409 `part_not_composable` (`data.parts` lists sets that are not PUBLISHED). Audit `exam_set.composed`. |
| `GET /admin/exam-sets` | Filters `status`, `kind`, `skill`, `module`, `q` (title, slug, id). Includes `current_version`. Archived sets are listed (admins see everything). |
| `POST /admin/exam-sets` | Body `title` (3..190), `slug?` (unique, generated from the title otherwise), `kind`, `skill` (required unless `kind` is FULL_MOCK, then it must be empty), `module`. 201 with draft version 1 (`allowed_modes: [kind]`). |
| `GET /admin/exam-sets/{id}` | With `current_version` and `versions: [{version, status, published_at}]`. |
| `PUT or PATCH /admin/exam-sets/{id}` | `title` always; `slug`, `kind`, `skill`, `module` only before any version was published (409 `exam_set_locked` after; `slug: null` counts as "unchanged"). Turning a set into `FULL_MOCK` without sending `skill` clears the skill; turning a full mock into `PART_TEST`/`SKILL_TEST` must send the `skill` (422 `errors.skill` otherwise). |
| `DELETE /admin/exam-sets/{id}` | 204 only while every version is DRAFT; 409 `exam_set_published` otherwise (archive it). |
| `POST /admin/exam-sets/{id}/archive`, `.../restore` | Hides the set from (future) student listings; admins still see it. Idempotent. Restore gives PUBLISHED when a current version exists, else DRAFT. Publishing a version of an archived set is 409 `exam_set_archived`. |
| `POST /admin/exam-sets/{id}/thumbnail` | Cover image (ADR-018, proposed). Multipart field `thumbnail` (required file, max 2048 KB). Type and size are read from the file content: PNG or JPEG only (SVG, GIF, WebP are 422 `errors.thumbnail`), 64..4096 px per side; the image is re-encoded (metadata and trailing bytes dropped) and stored on the PUBLIC disk as `exam-thumbnails/{set id}-{32 hex}.png|jpg`, never under the client name. Allowed in every status (catalog metadata, not exam content). Replaces any previous cover; after commit the old file is deleted only when it matches that pattern for this set. Audit `exam_set.thumbnail_updated` (`before/after.thumbnail_path`). 200 `{ data: AdminExamSet }`. Throttle `admin-upload`. |
| `PUT /admin/exam-sets/{id}/schedule` | ADR-019 (DRAFT). Body `{ scheduled_start_at: ISO8601\|null, scheduled_end_at: ISO8601\|null }`, both keys required (null clears both); an end requires a start (422 `errors.scheduled_start_at` when only an end is sent); when both are set the end must be after the start (422 `errors.scheduled_end_at`). Datetimes need an explicit offset. Legacy end-only rows are still tolerated when read (OPEN until the end, then CLOSED). Allowed in every status. Offsets are normalised to UTC. 200 `{ data: AdminExamSet }`. Audit `exam_set.schedule_updated` (`before`/`after`: `scheduled_start_at`, `scheduled_end_at`). Throttle `admin-write`. Gating: see `schedule` in StudentExam. |
| `DELETE /admin/exam-sets/{id}/thumbnail` | Clears the cover (audit `exam_set.thumbnail_removed`, file deleted under the same rule). Idempotent: without a cover nothing is written. 200 `{ data: AdminExamSet }` with `thumbnail_url: null`. |

AdminExamSet: `{ id, slug, title, kind, skill, module, status, thumbnail_url, first_published_at, scheduled_start_at, scheduled_end_at, current_version?, versions?, attempts_count?, in_use?, created_at, updated_at }`. `thumbnail_url` is an absolute public URL (`{app}/storage/exam-thumbnails/...`) or null; `first_published_at` (ISO 8601 or null) is set by the first publish of any version and never reset by a republish (ADR-018). Student visibility helper (no endpoint yet): `ExamSet::visibleToStudents()` = status PUBLISHED and current version PUBLISHED. Audit `exam_set.created|updated|deleted|archived|restored|thumbnail_updated|thumbnail_removed`.

## Exam versions (EX-01, EX-02, EX-06)

| Method + path | Notes |
|---|---|
| `POST /admin/exam-sets/{id}/versions` | New DRAFT version cloned (references, config, modes) from the latest PUBLISHED version, else the latest one. 201 AdminExamVersion. 409 `draft_exists` while a draft exists. |
| `GET /admin/exam-sets/{id}/versions/{version}` | AdminExamVersion with composition. 404 for an unknown number. |
| `PUT or PATCH /admin/exam-sets/{id}/versions/{version}` | DRAFT only (409 `version_immutable` once PUBLISHED or ARCHIVED). Body (all optional): `allowed_modes` (1..3 distinct modes), `config`, `notes`, `sections`. `sections`, when present, REPLACES the composition. |
| `DELETE /admin/exam-sets/{id}/versions/{version}` | 204, DRAFT only. Bank rows are never deleted by this. |
| `GET /admin/exam-sets/{id}/versions/{version}/validate` | Dry run of the publish checks: `{data: {valid, issues: {path: [messages]}}}`; nothing changes. |
| `POST /admin/exam-sets/{id}/versions/{version}/publish` | See below. 200 AdminExamVersion. Throttle `admin-publish` (10/min). |
| `POST /admin/exam-sets/{id}/versions/{version}/archive` | PUBLISHED to ARCHIVED (the only change a published version accepts); idempotent; 409 `version_not_published` for a draft. When it was the current version, the set's current version moves to the newest remaining PUBLISHED version; with none left the set becomes ARCHIVED. |
| `GET /admin/exam-sets/{id}/versions/{version}/preview` | See "Preview". |

Composition body: `sections: [ { skill, title, config?, parts: [ { label (1..100), passage_id?, instruction?, items: [ { question_group_id } ] } ] } ]` (max 8 sections, 20 parts per section, 40 items per part; array order = position). Items and parts REFERENCE bank rows by id, nothing is copied. While drafting the API rejects unknown or archived ids, a group whose skill differs from its section, and a passage of the wrong skill (422, path like `sections.0.parts.1.items.2.question_group_id`).

`config` is an object keyed by mode, each value overriding the code defaults in `config/exam.php` (unverified official-IELTS defaults): `timer {scope: none|attempt|section|part, seconds: 1..21600|null, enforced, review_seconds}`, `navigation {order: free|forward_only, return_to_previous_section}`, `feedback {mode: immediate|after_submit|none, explanations}`, `audio {replay, pausable}`, `review {flagging, highlight, notes}`, `retry {allowed}`, `entitlement {cost: 0..100}`. Unknown keys are 422 (Speaking, autosave and scoring keys arrive in later sprints). A section `config` is a flat object of the same shape, applied in every mode. Effective configuration = defaults(mode), then `config[mode]`, then the section config; a section timer without seconds falls back to `exam.section_seconds` for the skill.

AdminExamVersion: `{ version, status, is_current?, immutable, allowed_modes, config, notes, published_at, content_hash, sections?: [ { skill, position, title, config, parts: [ { position, label, instruction, passage: {id,title,skill,revision,status}|null, items: [ { position, number_start, number_end, group: {id,title,skill,question_type,revision,status,is_frozen,questions_count} } ] } ] } ], created_at, updated_at }`.

### Publish (EX-06) and immutability

Publish runs in one transaction. Before validating it locks (`FOR UPDATE`, ascending id: groups, then passages, then media) every group, passage and media asset the version reaches, so a concurrent edit, archive or delete of that content waits for the publish. The `exam_version.published` audit row is written inside the transaction and is NOT best-effort here: if it cannot be written the publish fails (500) and nothing changes. A version that is not DRAFT is 409 (`already_published` or `version_immutable`). Validation failures are 422 `{ message, code: "validation_failed", reason: "publish_validation_failed", errors: { "<path>": ["<specific message>", ...] } }` where the path is `version`, `allowed_modes`, `config...` or `sections.<i>.parts.<j>.items.<k>`; nothing is changed on failure. Checks: at least one section; every section has a part and every part has a group; the set skill matches the sections; allowed modes are valid, FULL_MOCK needs a set without a single skill and contains exactly the served skills of `exam.served_skills` (ADR-018: `LISTENING` + `READING`; a missing served skill and any other skill such as WRITING or SPEAKING are both reported on `allowed_modes`), and config exists only for allowed modes; each group is READY, belongs to the section skill, has questions with contiguous positions (numbering gap check), complete keys (missing key, wrong option label, word limit, template placeholders), is bound to the part's passage (or none), is used once per section, has a compatible module (a set tagged ACADEMIC or GENERAL_TRAINING accepts that module or BOTH; a BOTH set only BOTH); every part passage has the skill of its section (message keyed by the part path, `... is a LISTENING passage but the section is READING`); Reading parts need a READY passage with text; Listening parts need a passage whose audio asset is READY and present on the disk; image assets of groups are READY and present; passages, groups and media carry the original-content confirmation (QB-10).

On success: `number_start`/`number_end` are computed per section (consecutive, one number per question; Writing and Speaking groups are not numbered), every passage and group used is frozen, `content_hash` (sha256 of the ordered composition, numbering, modes and config), `published_at` and `published_by` are set, and the set's `current_version_id` points at the version with set status PUBLISHED. Older published versions keep status PUBLISHED and their content; students will start only the current one. Audit `exam_version.published|created|updated|deleted|archived`.

### Preview (EX-04)

`GET .../preview?mode=FULL_MOCK|SKILL_TEST|PART_TEST&include_keys=0|1`. Any version status; `mode` defaults to the first allowed mode and must be one of the version's `allowed_modes` (422 `errors.mode`). Read-only: it creates no attempt, reads no entitlement and records no usage (`EntitlementService` is not involved). A preview without keys writes no audit row; a preview with `include_keys=1` writes exactly one audit row `exam_version.previewed_with_keys` (`after`: `exam_set`, `version`, `mode` only; no content). `Cache-Control: no-store, private`. Response `{ data: { is_preview: true, mode, exam: {id,title,kind,skill,module,version,version_status,allowed_modes}, config (resolved for the mode), sections: [ { skill, title, position, config (resolved with the section override and the timer fallback), parts: [ { label, position, instruction, passage: StudentPassage|null, items: [ { position, number_start, number_end, group: StudentGroup } ] } ] } ] } }`. Numbers of a draft are the numbers it would receive at publish (not stored). The composition is built from the STUDENT-SAFE serializers (`Resources/Api/V1/Exam/*`): `StudentGroup {id, skill, question_type, title, instruction, scoring_mode, payload, passage_id, questions: [{id, position, marks, slot_label, payload}]}`, `StudentPassage {id, skill, title, body, audio: {id, kind, mime_type, duration_ms, width, height, alt_text}|null}` (audio additionally carries `admin_file_url` in preview only). They never contain accepted answers, explanations, transcripts, file paths or hashes. With `include_keys=1` (admin only) each question gets `key: {answers: [{value, is_primary}], explanation}` and each passage its `transcript`. This is the only admin response that exposes keys besides the bank resources.

## Environment variables (Sprint 7)

| Variable | Default | Meaning |
|---|---|---|
| `EXAM_MEDIA_DISK` | `local` | Private filesystem disk for exam media (`config/exam.php`). `public` is refused. Agents cannot edit `.env.example`: its owner must add these lines. |
| `EXAM_MEDIA_MAX_AUDIO_KB` | `20480` | Max audio upload in KB; also capped by PHP `upload_max_filesize` and `post_max_size` (the hosting limits are still unconfirmed, SPEAKING_RECORDING_ARCHITECTURE section 6A). |
| `EXAM_MEDIA_MAX_IMAGE_KB` | `5120` | Max image/diagram upload in KB. |

New migrations in Sprint 7: `2026_12_02_110000_create_question_bank_tables`, `2026_12_02_120000_create_exam_management_tables`. Run `php artisan migrate` once per environment.

---

# Student exam API (Sprint 8)

Listening and Reading Skill Test, Part Test and Full Mock (`config('exam.served_skills')`, default `['LISTENING', 'READING']` since ADR-018; the env var `EXAM_SERVED_SKILLS`, a comma list, overrides it, for example `LISTENING` holds Reading back: the catalog `skill=READING` filter is then 422 and Reading sets are 404). Design: `docs/architecture/EXAM_ENGINE_ARCHITECTURE.md` sections 4-10, `SCORING_AND_ANALYTICS.md`; tables: `docs/database/SCHEMA.md` section 12. Sprint 8 adds 11 student routes and 1 admin route.

Scope and rules in force (Sprint 8):
- An attempt runs against the CURRENT PUBLISHED version of one exam set whose `kind` equals the requested `mode` (`FULL_MOCK`, `SKILL_TEST` or `PART_TEST`). SKILL_TEST (one whole skill, a timed test) and PART_TEST sets have one `skill` among the served skills (`config('exam.served_skills')`: `LISTENING`, `READING`, ADR-018); a FULL_MOCK set has `skill: null` and contains the served skills. There is no separate practice kind: "Question-type practice" and "Part 1-4 practice" are curated SKILL_TEST or PART_TEST sets authored by admins (no generation from the bank). Writing is served only when `EXAM_SERVED_SKILLS` includes `WRITING`, Speaking only when it includes `SPEAKING` (otherwise not listed by the catalog; 404 on detail/start).
- Access (ADR-018, proposed): exams are gated by the monthly plan quota of `GET /me/plan`, checked ONLY when a new attempt is started. Nothing is charged at start; entitlement credits and `entitlement_usages` are no longer used by exams. Free trials are retired (no grant on sign-up, the `entitlements:grant-trials` command is removed); trial rows granted earlier stay hidden and never set a plan.
- Reading (Sprint 9, served since ADR-018): same endpoints and shapes with `skill = READING`. The passage text arrives as `passage.body` (sanitized HTML subset, `audio` null; by convention each lettered paragraph starts with `<strong>A</strong>`, a leading strong tag whose text is the single paragraph letter, and the sanitizer keeps it). Question payloads are the bank payloads of `docs/architecture/QUESTION_BANK_DESIGN.md` unchanged. `MATCHING_HEADINGS`: the group `payload.options` are the headings (label such as `i`, `ii`, text), each question's `payload.prompt` names the paragraph (for example `Paragraph B`) and its optional `payload.paragraph` carries the letter (`B`; clients fall back to parsing the prompt when absent), and the answer is a heading label; `MATCHING_INFORMATION`: options are the paragraph letters, each question prompt is the statement. Scoring is the shared server-side rule set (by question-type family, no fuzzy matching, no partial credit, unanswered = incorrect). A diagram image is still granted through `POST /attempts/{id}/media/{mediaId}/grant`; Reading has no audio, so play-once logic never applies.
- All student routes use middleware `auth:sanctum`, `account.active`, `onboarded` (admins pass `onboarded`) and are ownership-scoped: another user's attempt id is 404. Student attempt responses carry `Cache-Control: no-store, private`.
- Ids are ULIDs: set `id`, attempt `id`, question `id`, media `id` are the `public_id` values. No numeric id, storage path or hash is ever returned.
- Time is server-authoritative. Every attempt response carries `server_now` (ISO 8601, UTC) next to `started_at` and `deadline_at`; the client counts down against `deadline_at - server_now`.
- Idempotency: `Idempotency-Key` header (8..100 chars of `A-Za-z0-9_.:-`, else 422 `errors.idempotency_key`) on start, as for checkout. Autosave is idempotent through `client_seq`; submit is idempotent by attempt state.

## Error reasons (envelope `{message, code, reason, request_id}`)

| status | reason | where |
|---|---|---|
| 403 | `quota_exceeded` | start of a NEW attempt only: this month's `used + open >= limit` for the mode on the user's plan. `code` is `forbidden`. Extra top-level keys `quota: { mode, tier, limit, used, open, remaining, resets_at, timezone }` and `links: { "pricing": "/pricing" }`. Nothing is created. Replay, resume, audio grants, autosave and submit are never refused for quota or a lapsed plan. (Replaces `entitlement_required`, which the student exam API no longer returns.) |
| 403 | `exam_not_open` / `exam_closed` | start of a NEW attempt (including `restart: true`) of a scheduled exam (ADR-019, DRAFT): `exam_not_open` while `schedule.state` is `UPCOMING`, `exam_closed` once it is `CLOSED`. `code` is `forbidden`; extra top-level key `schedule: { starts_at, ends_at, state }`. Checked BEFORE the quota (a closed exam answers `exam_closed` even when the quota is also exhausted). Nothing is created and a refused restart leaves the running attempt untouched. Replay by `Idempotency-Key`, resuming an existing IN_PROGRESS attempt, autosave, submit and audio grants are never refused for the schedule. |
| 409 | `mode_not_allowed` | start: `mode` differs from the set `kind`, or the version does not allow it |
| 409 | `idempotency_key_reuse` | start: the key was already used for a different exam or mode |
| 409 | `attempt_taken_over` | any write: `client_id` is not the attempt's active client (another tab/device resumed it). The tab must stop writing and show "continued in another window" |
| 409 | `attempt_expired` | write after `deadline_at + autosave.grace_seconds`. Saved answers are kept; the attempt is now `EXPIRED` and graded |
| 409 | `attempt_closed` | write to an attempt that already ended (for example `SUBMITTED` or `ABANDONED`), including `submit` of an `ABANDONED` attempt |
| 409 | `attempt_not_finished` | `GET .../result` while the attempt is `IN_PROGRESS` |
| 409 | `audio_already_played` | media grant: the audio plays once (`audio.replay: false`) and a grant was already issued for this attempt |
| 422 | validation | bad body; `errors` keyed by path, for example `answers.2.question_id` |
| 403 | `bundle_required` | start of a NEW attempt of a `sale_only` set without a usable bundle grant (see "Exam bundles"). `code` `forbidden`; extra top-level `bundles`, `links.bundles`. |
| 409 | `bundle_already_owned` / `trial_already_claimed` / `bundle_not_free` / `bundle_is_free` / `bundle_not_publishable` / `bundle_needs_items` | bundle endpoints, see "Exam bundles". |
| 503 | `payment_provider_unavailable` | `POST /bundles/{slug}/purchase` (and `/billing/checkout`) |
| 429 | `practice_start_limit` | start: the user already began `exam.attempt.start_limit` (30) attempts of ANY mode within the rolling `start_window_hours` (24) (ADR-018 anti-abuse cap; the reason keeps its historical name). Checked after the quota. `code` is `rate_limited` and the `message` is the generic 429 text; branch on `reason`. Resuming or replaying an existing attempt is never counted or refused |
| 404 | `not_found` | unknown, archived or unsupported exam; unknown or foreign attempt; media that is not part of the attempt's exam |

## Admin: exam import, Reading and Listening (auth + ADMIN; design `docs/architecture/EXAM_IMPORT.md`; status DRAFT, 2026-12-19)

Fast import of one or more PARTS (one passage or audio plus its question groups) from the "references" JSON format (`format: "ielts-single-test"`). Word files are parsed in the BROWSER into the same shape; the server never receives a `.docx`/`.json` file, only JSON. No export endpoint exists. Both endpoints are admin only, responses carry answer keys and `Cache-Control: no-store`.

| Method + path | Notes |
|---|---|
| `POST /admin/exam-imports/convert` | Pure: no DB write, no audit, no side effect. Throttle `admin-exam-check` (30/min). 200 `{data: ImportDraft}`. |
| `POST /admin/exam-imports` | Commit in ONE transaction (all parts or none). Throttle `admin-write`. 201 `{data: ImportResult}`; with `dry_run: true` 200 and nothing is stored. |

Limits (`config/exam.php` `import`): request body <= 2048 KB (413 above), `parts` <= 8, `groups` per part <= 30, `questions` per group <= 60. Over the cap: 422 on the array path (`parts`, `parts.0.groups`, ...), body size 413.

### convert request

`{ skill: "READING"|"LISTENING", module?: "ACADEMIC"|"GENERAL_TRAINING"|"BOTH" (default BOTH), parts: [ReferencePart], type_overrides?: { "<partIndex>.<groupIndex>": "<question_type>" }, client_warnings?: [{code, path?, message?}] (max 50, shown as WARNING issues) }`.

`ReferencePart` is one object of the references format. The client unwraps a single object, an array or `{tests: []}` into `parts`. Parsing is tolerant: unknown fields (ids, timestamps, `section_id`, ...) are ignored; `answers[]` is accepted as well as `answer`; `passage` may be a string or an array of paragraphs; `format` may be absent (docx-derived), but when present it must be `ielts-single-test`. Read fields: `type`, `title`, `part_number`, `passage`, `audio_url` (never fetched), `explanation`, `time`, `isBasic`, `backgroundImageURL`, `groups[]` (`type`, `instruction`, `paragraph`, `choices`, `imgContent`, `questions[]` with `number`, `question`, `options`, `answer`). Optional `audio_asset_id` (Listening, id of an uploaded AUDIO asset from `POST /admin/media`) is echoed back and checked.

### ImportDraft (convert response)

`{ skill, module, parts: [DraftPart], issues: [Issue] }` (top-level `issues`: request-level items such as `client_warnings`). Parts are sorted by `part_number`.

- `DraftPart`: `{ index (position in the request), importable (false when a part-level ERROR exists: skill_mismatch, unsupported_format, part_number_invalid, part_number_duplicate), part_number, passage: { title, body (sanitized HTML, Reading) | null, transcript (plain, Listening) | null, explanation_html (sanitised HTML) | null, audio_asset_id | null }, groups: [DraftGroup], source ("import:<sha256>", the idempotency key of the part), duplicate: null | { passage_id, title }, issues: [Issue] }`.
- `DraftGroup`: `{ index, source_type (reference type), skipped (true: not importable as is, do not send it to commit), detected_type, question_type, alternatives: [question_type] (same family; re-call convert with `type_overrides` to change), title, instruction, payload, questions: [{ payload, answers: [{value}] }], reference_numbers: { first, last } | null }`. `title`, `instruction`, `payload`, `questions` are exactly the `QuestionGroupRequest` shape. A skipped group has `question_type: null`, empty `payload`/`questions`.
- `Issue`: `{ severity: "ERROR"|"WARNING"|"INFO", code, path ("parts.0.groups.2.questions.1" style), params (numbers and short strings), message (English) }`. The client translates by `code` (ADR-010). ERROR: the group or part cannot be imported as is, or its key is incomplete (it stays DRAFT). WARNING: imported, review needed. INFO: collapsed.
- Codes: `unsupported_format`, `skill_mismatch`, `part_number_invalid`, `part_number_duplicate`, `title_missing` (WARNING, fallback title "Part n"), `passage_missing`, `time_ignored`, `field_ignored`, `audio_missing`, `audio_url_ignored`, `audio_asset_not_found`, `image_dropped`, `html_downgraded`, `unknown_type`, `type_not_allowed_for_skill`, `type_override_invalid`, `no_questions`, `question_text_missing`, `options_invalid`, `answer_not_in_options`, `answer_invalid`, `tri_state_default_key` (INFO, every NOT GIVEN key), `prompt_derived`, `select_count_invalid`, `legend_missing`, `dropdown_downgraded`, `paragraph_unresolved`, `placeholder_missing`, `placeholder_orphan`, `template_missing`, `template_too_long`, `max_words_inferred`, `numbers_not_contiguous`, `numbering_recomputed` (INFO), `validation_failed` (a payload rule of the question bank failed; `params.message`), `client_warning`.

Type mapping (reference to ours): `TFNG` to `TRUE_FALSE_NOT_GIVEN` and `YNNG` to `YES_NO_NOT_GIVEN` (Reading only); `MCQ` and `DROPDOWN` to `MULTIPLE_CHOICE_SINGLE`; `MULTI` to `MULTIPLE_CHOICE_MULTI` (one question per correct label); `MATCH_TABLE` to `MATCHING_FEATURES` (Reading, `MATCHING_INFORMATION` when the instruction mentions "paragraph") or `MATCHING` (Listening); `MATCHING_HEADER` to `MATCHING_HEADINGS` (Reading only; paragraph letters resolved from the `{n}` markers of the passage); `DRAG_DROP` to `SUMMARY_COMPLETION` with `word_bank`; `FILL_BLANKS` to `SUMMARY_COMPLETION` (`NOTE_TABLE_FLOWCHART_COMPLETION` when the paragraph holds a table or list; alternatives `SENTENCE_COMPLETION`, and `FORM_COMPLETION` for Listening). `{n}` blanks become `[[k]]` (k = position in the group). Reference question numbers are used only for ordering and blank resolution; our numbers are computed at publish. Lossy conversions (images, styling, explanation, `time`, `audio_url`, drag-and-drop interaction, dropdown rendering) are reported as issues, never silent.

### commit request (`POST /admin/exam-imports`)

`{ skill, module? (default BOTH), confirm_original: true (required, must be true), dry_run?: bool, allow_duplicate?: bool, mark_ready?: bool (default false), target?: { mode: "bank"|"new_set"|"existing_version" (default bank), title? (new_set, 3..190), set_id + version (existing_version) }, parts: [ { part_number (1..3 Reading, 1..4 Listening, unique), passage: { title, body?, transcript?, explanation_html?, audio_asset_id? }, groups: [ { question_type, title, instruction?, payload, questions: [ { payload, answers: [{value, is_primary?}], explanation?: {en?, vi?} (plain, max 2000) } ] } ] } ] }`. The parts are the reviewed `DraftPart`s without skipped groups. Everything is created as DRAFT, with `source = "import:<sha256 of the part>"` on passage and groups and the originality confirmation recorded for the acting admin. By default everything is DRAFT. With `mark_ready: true` the passage and every group are created READY in the same transaction; the bank's READY validation applies (Reading body, Listening audio, complete keys) and any gap is a 422 keyed by `parts.<i>...` that rolls back the whole import (nothing is stored). The import never publishes. `explanation_html` is sanitised and stored on the passage; it and per-question `explanation` are NOT part of the `source` hash (re-importing the same content with a different explanation is still a duplicate; edit the passage via PATCH instead). Convert accepts the reference `explanation` (HTML or text) and `explanations` (`{"3": "text"}` or `[{number, text}]`, applied to the question with that reference number) and returns them as `passage.explanation_html` and `questions[].explanation.en`. A PUT of a group without `source` keeps its stored `import:<hash>` source. `target`: `bank` only creates passages and groups; `new_set` also creates an exam set (kind `PART_TEST` for one part, `SKILL_TEST` for several; title defaults to the passage title) with draft version 1 holding one section and one part per passage labelled "Part n"; `existing_version` appends the parts to the given DRAFT version (section of the same skill, created when missing).

`ImportResult`: `{ dry_run, created: { passages, groups, questions }, passages: [{ id, part_number, title, group_ids: [] }], exam_set: { id, slug, title, version } | null }` (`passages` empty and `exam_set` null on `dry_run`, which runs the whole create inside a rolled-back transaction and so surfaces payload and media errors that `convert` cannot).

Errors: 401/403 guest/non-admin; 413 body too large; 422 `errors` keyed by `parts.<i>.passage.<field>` or `parts.<i>.groups.<j>.<field>` (including payload errors such as `parts.0.groups.1.questions.0.answers` and an unknown or non-AUDIO `audio_asset_id`); 409 `import_duplicate` (a passage of the same skill with the same `source` exists; `data.duplicates: [{ part_number, passage_id, title }]`; send `allow_duplicate: true` to import anyway); 409 `version_immutable` (existing_version target is not a draft); 404 unknown `set_id`/version. Audit `exam_import.committed` (counts, target mode and source hashes only, never content), plus the usual `passage.created`, `question_group.created`, `exam_set.created`, `exam_version.updated` rows. Not audited: `convert` and `dry_run`.

Sample files: `docs/samples/exam-import/` (synthetic, original content).

## Student objects

StudentExam (list item): `{ id, slug, title, kind, skill, module, version, question_count, access: { allowed, reason }, schedule, active_attempt_id, time_limit_seconds, unfinished, last_result, thumbnail_url, first_published_at, is_new }` (`skill` is null for a FULL_MOCK). `access` (ADR-018) tells whether a NEW start of the set's mode fits the user's monthly quota right now: `{ "allowed": true, "reason": null }`, or `{ "allowed": false, "reason": "quota_exceeded" }` when the mode's `remaining` is 0 (unlimited is always allowed). For a scheduled set (ADR-019, DRAFT) `access` is `{ allowed: false, reason: "exam_not_open" }` while `schedule.state` is UPCOMING and `{ allowed: false, reason: "exam_closed" }` while CLOSED; these win over `quota_exceeded`. `schedule` is `{ starts_at, ends_at, state }` (ISO 8601 or null for the times; `state`: `UPCOMING` before `starts_at`, `CLOSED` at or after `ends_at`, otherwise `OPEN`) or `null` when the set has neither `scheduled_start_at` nor `scheduled_end_at` (it then behaves as before). Computed from the set row only (no extra queries), same value in list and detail. The quota is read once per request. Continuing `active_attempt_id` is always possible whatever `access` says. `active_attempt_id` is the user's IN_PROGRESS attempt of this exam set and mode (null when none). It is matched per SET, so after a republish it still points at an attempt that runs on an older version. `time_limit_seconds` (list and detail, same value) is the hard limit in seconds a new attempt of the set's own `kind` would get (the start's timer rule: `timer.seconds`, else audio length + `review_seconds`, else the skill default; a FULL_MOCK adds its sections); null when untimed (no mode is untimed by default; for example a version that sets `timer.enforced: false`). `unfinished` is `{ attempt_id, answered, total }` for the `active_attempt_id` attempt ONLY once it has `counted_at` (at least 10% answered, ADR-018): `answered` = questions holding an answer, `total` = numbered questions of that attempt's version; null when there is no active attempt or it is not counted yet. `last_result` is the user's most recent COMPLETED attempt of the set, or null: `{ attempt_id, submitted_at (ISO 8601), score }`. Completed means status SUBMITTED only (expired, abandoned, voided and in-progress attempts never count), any version and mode of the set, owned by the requester; latest by `submitted_at` then id. `score` is the same object as the attempt history's `score` (`{ raw_score, raw_max, percentage, band, bands: [ { skill, raw_score, raw_max, band } ] }`, `band` null for a full mock) or null when no verified scoring record exists. List and detail return the same value. The values are batched per request (no per-item queries). The detail adds `config` (allowlist: `timer`, `navigation`, `feedback`, `audio`, `review`, `retry`, `autosave`; the entitlement cost is exposed as `access`), and `sections: [ { title, skill, position, parts: [ { label, position, instruction, question_count } ] } ]`. It contains NO passages, audio, questions or keys.

Catalog metadata (ADR-018, proposed), on list items and the detail: `thumbnail_url` (absolute public URL of the cover image or null), `first_published_at` (ISO 8601 or null) and `is_new` (true while `first_published_at >= now - exam.new_badge_days` days, default 7; false when never published).

StudentAttempt: `{ id, mode, status, result_status, exam: { id, slug, title, kind, skill, module, version }, config, started_at, deadline_at, submitted_at, expired_at, server_now, last_position, answers: [ { question_id, value, client_seq, flagged } ], content }`.
- `status`: `IN_PROGRESS`, `SUBMITTED`, `EXPIRED`, `ABANDONED` (an idle no-deadline attempt closed by the sweep: ungraded, `result_status` stays `PENDING`, no result; `GET .../result` is 404, writes are 409 `attempt_closed`; it appears in the history with `score: null`). `VOIDED` is reserved. `result_status`: `PENDING`, or `COMPLETE` once a Listening or Reading attempt ended (objective only).
- `content` is present only while `IN_PROGRESS` (null afterwards; use the result): `{ sections: [ { title, skill, position, audio: {id, kind, mime_type, duration_ms}|null (full-test Listening audio when the section config has `audio.full_asset_id`, granted through the usual media grant; null = play each part passage audio in part order), parts: [ { label, position, instruction, passage: StudentPassage|null, items: [ { position, number_start, number_end, group: StudentGroup } ] } ] } ] }`, built from the student-safe serializers of Sprint 7 (`StudentPassage`, `StudentGroup`); each question additionally carries `number` (its student-facing number). While `IN_PROGRESS` no response contains accepted answers, normalized answers, correctness, marks, explanations, transcripts, storage paths, disks or hashes (tests walk every response).
- `answers[].value` is the saved answer string, or null for a flag-only row. Audio and diagram images are NOT addressed by URL in `content`: use the media grant below with the media `id` found in `passage.audio.id` or `group.payload.image_asset_id`.
- `last_position`: the object last sent with an autosave (`question_id`, `number`, `part`) or null.
- `config` is the snapshot resolved ONCE at start (code defaults, `exam_versions.config[mode]`, the section override when the version has a single section); later edits never change a running attempt.

## GET /api/v1/exams (auth)
Published, non-archived sets of the supported scope. Filters: `kind` (`FULL_MOCK`, `SKILL_TEST`, `PART_TEST`), `skill` (a served skill: `LISTENING`, plus `READING` once released; anything else is 422), `module`, `q` (title), `page`, `per_page` (max 30). `sort`: `title` (default, then id) or `newest` (`first_published_at` descending, then id descending); anything else is 422. `{ data: [StudentExam], links, meta }`.

## GET /api/v1/exams/{slug} (auth)
`{ data: StudentExam + detail }`. 404 for drafts, archived sets, an unpublished current version or an unsupported kind/skill.

## POST /api/v1/exams/{slug}/attempts (auth, throttle `exam-start` 10/min per user)
Body: `mode` (`FULL_MOCK`, `SKILL_TEST` or `PART_TEST`, must equal the set `kind`), `client_id` (8..36 chars of `A-Za-z0-9-`, generated by the client per tab/device; becomes the attempt's active client). Header `Idempotency-Key` (optional; a random key is generated when absent). Optional boolean `restart` (default false): see below.

In ONE transaction (the user row is locked first, so parallel starts of one user are serialized): (1) a start with the same key returns the existing attempt; (2) an existing IN_PROGRESS attempt of this user for the same exam SET and mode is RESUMED instead of creating a second one (two tabs, double click, different keys, and a republish in between: the resumed attempt keeps its own version and snapshot; `data.exam.version` tells which version it runs on); (3) otherwise the plan quota is checked (`PlanService::assertCanStart`, locking reads of this month's counted attempts and the open uncounted ones: 403 `quota_exceeded`), then the 24-hour start cap (429 `practice_start_limit`), then the attempt is inserted (`unique(user_id, start_key)`), the effective configuration is snapshotted and `deadline_at` is set when the timer is enforced. A refusal rolls everything back (no attempt row). Nothing is charged: `entitlement_id` / `entitlement_usage_id` stay null and no `entitlement_usages` row is written; the attempt counts toward the quota later (see `GET /me/plan`). Replay and resume are never checked, so an unfinished attempt can always be continued.

`restart: true` ("start over"): when the user has an IN_PROGRESS attempt of this set and mode, it is abandoned (`ABANDONED`, ungraded, no result, exactly like the idle sweep) inside the same locked transaction BEFORE the new attempt is created, instead of being resumed. If the quota or start cap then refuses the new attempt (403 `quota_exceeded` / 429), the transaction rolls back and the old attempt stays IN_PROGRESS. The new attempt is a normal new one (`meta.resumed` false, 201); an abandoned attempt that was already counted stays counted. A replayed `Idempotency-Key` still returns the original new attempt and abandons nothing again. Without an existing attempt `restart` behaves as a normal start. The abandoned attempt is closed: writes, submit and audio grants answer 409 `attempt_closed`.

- 201 `{ data: StudentAttempt, meta: { resumed: false } }`.
- 200 `{ data: StudentAttempt, meta: { resumed: false } }` plus header `Idempotent-Replayed: true` for a repeated `Idempotency-Key` (the sent `client_id` becomes the active client again).
- 200 `{ data: StudentAttempt, meta: { resumed: true } }` for an existing IN_PROGRESS attempt found without a matching key.
- 403 `quota_exceeded` (new attempts only), 404, 409 `mode_not_allowed` / `idempotency_key_reuse`, 422, 429 (`rate_limited` throttle, or `practice_start_limit`).

Timer: `deadline_at = started_at + seconds` when `timer.enforced` is true and `timer.scope != none`. `seconds` = `timer.seconds` when set, else the total audio length of the version plus `timer.review_seconds` (default 0) when every audio duration is known, else `exam.section_seconds.<SKILL>` of the set skill (LISTENING 1800, READING 3600; unverified defaults; a Reading passage has no audio, so Reading always uses the default). A FULL_MOCK adds up its sections: each audio section takes its audio length + `timer.review_seconds` when all its lengths are known (else its skill default), each section without audio takes its skill default (Listening + Reading with known audio = audio + review + 3600). SKILL_TEST default (`timer.scope: section`, enforced): `timer.seconds` resolves to `exam.section_seconds.<SKILL>` of the set skill (LISTENING 1800, READING 3600) unless the version sets `timer.seconds`, so the audio length is not used. No mode is advisory by default; a version can still make the timer advisory (`timer.enforced: false` or `timer.scope: none`), and then `deadline_at` is null.

## GET /api/v1/attempts (auth)
History of the user's own attempts, newest first. Filters: `status`, `mode`, `counted` (boolean; `1` returns only attempts with `counted_at` set, used to offer unfinished counted attempts), `page`, `per_page` (max 30). Item: `{ id, mode, status, result_status, exam: {id, slug, title, kind, skill, module, version}, started_at, deadline_at, submitted_at, expired_at, score: { raw_score, raw_max, percentage, band, bands: [ { skill, raw_score, raw_max, band } ] }|null, progress: { answered, total }|null }` (`score` only after the attempt ended; `progress` only while it is IN_PROGRESS: questions that hold an answer over the numbered questions of the version). `score` totals the latest VERIFIED (non-superseded) record of each skill (a full mock adds Listening and Reading); `band` is the practice estimate of a single-skill attempt and null for a full mock; `bands` lists every skill record.

## GET /api/v1/attempts/{id} (auth, owner only)
Read-only state: `{ data: StudentAttempt }`. Any access applies lazy expiry first (an overdue attempt becomes `EXPIRED` and is graded before the response). Does not change the active client.

## POST /api/v1/attempts/{id}/resume (auth, owner only)
Body `client_id`. Claims the attempt for this tab/device (`active_client_id`) and returns `{ data: StudentAttempt }`. The previous client's next write gets 409 `attempt_taken_over`. On an ended attempt nothing is claimed and the state is returned (`content` null). Never consumes anything and is never refused for quota or a lapsed plan (ADR-018).

## POST /api/v1/attempts/{id}/heartbeat (auth, owner only; throttle `exam-heartbeat` 12/min per user and attempt)
No body. Tells the server the learner is actively working on the attempt, so study time counts active time only. Response 204 (no body). Errors: 404 (not the owner's), 409 `attempt_closed` / `attempt_expired` (not `IN_PROGRESS`), 429. It never changes the active client and is not subject to the quota or plan checks. Suggested client cadence: every 30-60 s while the tab is visible and the learner is interacting.

`active_seconds` semantics (`exam_attempts.active_seconds`, not exposed in any response): under the attempt row lock the server adds `elapsed = now - last_activity_at` only when `elapsed <= exam.attempt.heartbeat_gap_seconds` (default 90); a longer gap is idle or browsing and adds 0. In both cases `last_activity_at = now`. The same single rule runs on attempt start (`active_seconds = 0`), resume, answers save, heartbeat and submit (final segment); an expiry adds nothing. Only attempts started after this change are tracked (`active_seconds_tracked = true`); older attempts keep the wall-clock estimate in the progress summary.

## POST /api/v1/progress/heartbeat (auth, onboarded learner; throttle `study-heartbeat` 30/min per user)
Body: `{ "active": true|false }`. The student website sends `active: true` immediately and every 30 seconds while its page is visible. It sends `active: false` when the page is hidden or the learner enters the full-screen exam player. A true heartbeat adds the elapsed gap since the prior heartbeat to `daily_activity.study_seconds` only when the gap is at most `exam.attempt.heartbeat_gap_seconds` (default 90); false flushes that final visible segment and clears the active marker. Counts are assigned to the local date in `exam.quota_timezone` (default `Asia/Ho_Chi_Minh`). Response 204; invalid/missing `active` is 422, unauthenticated is 401, and throttled is 429.

The progress summary adds website time to active attempt time. The full-screen exam player keeps using its attempt heartbeat, and the website heartbeat pauses there to avoid double counting. Legacy untracked attempts keep their prior wall-clock estimate.

### Plan lapse and quota (ADR-018)
Starting a new attempt is the only plan check. A running attempt can always be resumed (also by a start that resumes), its audio and images granted, answers saved, submitted and its result read, even when the month's quota is used up or the subscription lapsed since the start. Idle no-deadline attempts are closed by the sweep (see the scheduler section).

## PUT /api/v1/attempts/{id}/answers (auth, owner only; throttle `exam-autosave` 90/min per user, the global limit does not apply)
Body: `client_id` (required, must be the active client), `answers` (1..60 items; was 100), `last_position?` (`{question_id?, number?, part?}`). Item: `{ question_id, client_seq (int >= 1), value?, flagged? }`; at least one of `value` / `flagged` is required. `value` is a string (max 500; max `exam.writing.max_chars`, default 20000, for a Writing task answer) or null to clear. A Writing answer is stored as `{text}` with a server-computed `attempt_answers.word_count` (whitespace-separated tokens, `App\Support\WordCount`, the only counting rule; null when cleared); any other answer over 500 characters is 422 `errors.answers.N.value`; for option-based question types it must be one of the option labels (tri-state: `TRUE|FALSE|NOT_GIVEN` or `YES|NO|NOT_GIVEN`), otherwise 422 `errors.answers.N.value`; free text is trimmed. `question_id` must belong to the attempt's exam (422 otherwise).

Writes are accepted while `IN_PROGRESS` and `now <= deadline_at + autosave.grace_seconds` (default 10). Per question the row is written only when `client_seq` is greater than the stored one (duplicates and older writes are accepted as no-ops), so retrying a batch is always safe and reordered batches cannot overwrite newer answers. A flag-only change therefore needs a new `client_seq`. Response 200:

```json
{ "data": { "server_now": "...", "deadline_at": "...|null", "status": "IN_PROGRESS",
  "results": [ { "question_id": "01J...", "applied": true, "client_seq": 7 } ] } }
```
`applied: false` is a stale or duplicate write; `client_seq` is the stored value. Errors: 409 `attempt_taken_over`, `attempt_expired`, `attempt_closed`; 422; 429. Answers are never logged.

## POST /api/v1/attempts/{id}/submit (auth, owner only; throttle `exam-submit` 10/min per user)
Optional body: `client_id` and a final `answers` batch (same item rules, same `client_seq` rule, 1..60 items). `client_id` is REQUIRED whenever `answers` is non-empty (422 `errors.client_id` otherwise) and must then be the active client (409 `attempt_taken_over`, nothing applied) unless the attempt already ended; a plain submit without `answers` may omit it (checked only by ownership). In one transaction with `SELECT ... FOR UPDATE` on the attempt: applies the final batch, sets `submitted_at` (server time) and `status = SUBMITTED`, grades every question, inserts one `scoring_records` row per section skill of the version (`skill` `LISTENING` or `READING`; a FULL_MOCK gets one row for each, with its own raw score; no OVERALL row yet), each `scope SKILL`, `source AUTO`, `status VERIFIED`, `raw_score`, `raw_max` and `band` (the practice estimate below, stored so history never changes) and sets `result_status = COMPLETE` (Sprint 10: Writing has no key and no raw score, so no AUTO record is written for the `WRITING` skill; the skill score is N/A. Each answered Writing task instead gets one PENDING `scoring_records` placeholder (`source EXAMINER`, the examiner queue entry) and `result_status = PARTIAL` until an admin verifies every task). Response 200 `{ data: StudentAttemptResult }`.
- A repeated submit (double click, two tabs, retry after a lost response) returns the existing result with header `Idempotent-Replayed: true`; nothing is graded twice and a second scoring record is never written. A submitted attempt is immutable.
- Submit after `deadline_at + grace`: the attempt is expired and graded as saved. A plain submit gets the result of the EXPIRED attempt with `Idempotent-Replayed: true`; a submit that carries final answers gets 409 `attempt_expired` (those answers were not applied).
- Expiry (lazy on any access, plus the scheduled `attempts:expire` every minute) sets `status = EXPIRED`, `expired_at`, grades what was saved and writes the same scoring record.

## GET /api/v1/attempts/{id}/result (auth, owner only)
409 `attempt_not_finished` while `IN_PROGRESS`; 404 for `ABANDONED`/`VOIDED`. StudentAttemptResult:

```json
{ "data": { "attempt": { "id": "...", "mode": "PART_TEST", "status": "SUBMITTED", "started_at": "...", "submitted_at": "...", "expired_at": null, "time_taken_seconds": 1500, "exam": { } },
  "score": { "raw_score": 31.0, "raw_max": 40, "percentage": 77.5, "source": "AUTO", "status": "VERIFIED" },
  "band": 7.5,
  "bands": [ { "skill": "LISTENING", "raw_score": 31.0, "raw_max": 40, "band": 7.5 } ],
  "review": null,
  "writing": [ ] } }
```
`speaking` (Sprint 11): one entry per spoken question, `[]` without recordings (see Speaking recording below). `speaking` (Sprint 11): one entry per spoken question, `[]` without recordings (see Speaking recording below). `writing` (Sprint 10): one `WritingTask` per answered Writing task (see Writing evaluation below), `[]` for attempts without Writing. `score` totals the latest VERIFIED record of each skill (a full mock: Listening + Reading). `band` (ADR-018, proposed) is the stored practice estimate of a single-skill attempt, null for a full mock (no OVERALL band yet) and for records without a band; `bands` lists every skill record (two for a full mock). Estimate: Listening and Reading only; `scaled = round(raw_score / raw_max * 40)` clamped 0..40, then the `band_conversions` row with the largest `raw_min <= scaled` (Listening: module-agnostic rows; Reading: GENERAL_TRAINING sets use the General Training table, ACADEMIC and BOTH the Academic table). The seed values are indicative and unverified; the UI must label bands and scores as practice estimates, not official IELTS scores. `review` follows the attempt's `config.feedback`: `mode: none` gives `review: null` (raw score only); otherwise `review: { sections: [...] }` with the same shape as `content` plus, on every question, `result: { answer, is_correct, marks_awarded }`; when `feedback.explanations` is true it also carries `result.correct_answers` (accepted values, primary first), `result.explanation` and, on passages, `transcript`. Defaults from `config/exam.php`: SKILL_TEST and FULL_MOCK `after_submit` + explanations; Part Test `after_submit` WITHOUT explanations (product default: the review carries the raw score and the per-question `result: { answer, is_correct, marks_awarded }` only, no `correct_answers`, `explanation` or passage `transcript`). A version can opt a Part Test in with `config.PART_TEST.feedback.explanations: true`. Result data is read from stored rows, never recomputed.

## GET /api/v1/progress/summary (auth)
Learner progress (ADR-018, proposed; every signed-in learner, no feature gate). Query `range`: `week` (current Monday-based week), `month` (default; the last 30 local days including today), `quarter` (last 90 local days), `all` (no lower bound); anything else is 422. Days are local dates in `exam.quota_timezone` (Asia/Ho_Chi_Minh, +07:00) and every attempt is placed on the local date of its `started_at`. Only the user's own attempts; `VOIDED` attempts are excluded everywhere. Response `Cache-Control: no-store, private`:

```json
{ "data": {
  "range": "month", "from": "2026-11-11T00:00:00+07:00", "to": "2026-12-10T19:00:00+07:00", "timezone": "Asia/Ho_Chi_Minh",
  "tests_taken": { "count": 3, "previous": 1 },
  "latest_band": { "band": 5.5, "skill": "LISTENING", "at": "2026-12-08T18:00:00+00:00", "previous": 7 },
  "skills": [
    { "skill": "LISTENING", "attempts": 2, "latest_band": 5.5, "average_band": 6.3, "average_accuracy": 0.625,
      "trend": [ { "date": "2026-12-08", "band": 7, "accuracy": 0.75 }, { "date": "2026-12-09", "band": 5.5, "accuracy": 0.5 } ] },
    { "skill": "READING", "attempts": 0, "latest_band": null, "average_band": null, "average_accuracy": null, "trend": [] },
    { "skill": "WRITING", "attempts": 0, "latest_band": null, "average_band": null, "average_accuracy": null, "trend": [] },
    { "skill": "SPEAKING", "attempts": 0, "latest_band": null, "average_band": null, "average_accuracy": null, "trend": [] } ],
  "study": { "total_seconds": 3600, "streak": { "current": 2, "longest": 4, "freezes_available": 0 },
    "by_day": [ { "date": "2026-11-11", "seconds": 0, "attempts": 0 } ] },
  "history": [ { "attempt_id": "01J...", "status": "SUBMITTED", "mode": "PART_TEST", "started_at": "...", "submitted_at": "...",
    "raw_score": 20.0, "raw_max": 40, "band": 5.5,
    "exam": { "title": "...", "slug": "...", "skill": "LISTENING", "kind": "PART_TEST", "thumbnail_url": null } } ] } }
```
- `from` is the local start of the range (null for `all`); `to` is now (local).
- `tests_taken.count`: ended attempts (`SUBMITTED` or `EXPIRED`) started in the range; `previous`: the same count for the equally long period just before (previous week for `week`), null for `all`.
- Scores use the latest VERIFIED (non-superseded) scoring record per skill of each ended attempt. `latest_band`: the band of the most recently started attempt in the range that has one (`at` = its submit or expiry time), `previous` = the band of the same skill on the user's attempt before it (any time) or null; `latest_band` is null without any band in the range.
- `skills`: always four entries. `attempts` = ended attempts in the range with a record of that skill (a full mock counts for Listening and Reading), `latest_band` = band of the newest such attempt, `average_band` = mean of the stored band of every such skill record in the range (latest VERIFIED record per skill and attempt; records without a band are skipped; rounded to 1 decimal; null when there is no band), `average_accuracy` = mean of `raw_score / raw_max` (0..1, 4 decimals, null without records), `trend` = one point per local date in ascending order (`accuracy` = mean of that day, `band` = the day's last band).
- `study.total_seconds`: per attempt, a tracked attempt (`active_seconds_tracked`, started after the heartbeat change) contributes `min(active_seconds, cap)` (active time only, see the heartbeat endpoint); a legacy attempt contributes `min(end - started_at, cap)` where end = `submitted_at`, else `expired_at`, else `last_activity_at`, else now; cap = `deadline_at - started_at` when there is a deadline, else 3 hours. All non-VOIDED attempts count (also `IN_PROGRESS` and `ABANDONED`). `by_day` has one entry for every local date of the range up to today (`all`: the last 365 days), zero-filled.
- `streak` (independent of `range`; VT-3 changed it, DRAFT): the ONE streak of the platform. Active days = distinct local start dates of the user's attempts UNION local dates whose vocabulary daily goal was met (`daily_activity.goal_met`), over the last 400 days. `current` counts back from today, or from yesterday when today has none; `longest` is the longest run; `freezes_available` is the number of held streak freezes. Freezes (GAM-22, never bought): one is earned each time a run reaches a multiple of 7 active days (max 2 held); a single missed day consumes a held freeze automatically and the run continues (the bridged day itself does not count), a longer gap, or a single missed day without a freeze, restarts the run at 1 (held freezes are kept, `longest` is kept). With no vocabulary activity and runs shorter than 7 days the numbers equal the old ones; `freezes_available` is a new additive key. Computed from dates on every call (nothing is stored); the same object appears in `GET /vocabulary/progress` and `GET /vocabulary/gamification`.
- `history`: the newest 10 attempts of the range (any non-VOIDED status), newest first. `raw_score`/`raw_max` total the skill records (null while there is no result); `band` only for a single-skill attempt.
- 401 without a session; 422 for a bad `range`.

## POST /api/v1/attempts/{id}/media/{mediaId}/grant (auth, owner only; throttle `exam-media` 30/min per user)
Body `client_id` (active client). `mediaId` is `passage.audio.id` (a part passage or a group-level passage) or `group.payload.image_asset_id` of this attempt's exam (404 for any other media). Never refused for quota or a lapsed plan (ADR-018). The attempt must be `IN_PROGRESS` (lazy expiry applies; 409 `attempt_expired` / `attempt_closed`). One grant per play, NOT per HTTP Range request: `{ data: { url, expires_at, replay_allowed, pausable } }`. `url` is a relative, time-limited signed path (`/api/v1/attempts/{id}/media/{mediaId}/stream?expires=...&signature=...`); its lifetime is the audio length + 60 s (3600 s when the duration is unknown, and for images); ask for a new grant for a replay-allowed audio instead of reusing an old URL.
- Audio with `audio.replay: false` (default of every mode): the first grant inserts `attempt_media_plays(attempt, media)`; every later grant, from any tab, is 409 `audio_already_played` (the unique key makes first-play-wins atomic). Audio with `audio.replay: false` is the default of every mode (SKILL_TEST included). Audio with `audio.replay: true` (a per-version override) is granted every time and writes no play row. Images are always granted.
- Lost response: the play-once marker is written when the grant is issued, not when the file is fetched, and a grant is never re-issued for the same attempt and audio in a no-replay mode. If the grant response never reaches the browser (network drop), that audio cannot be played again in that attempt; the player should say so and let the student continue. Re-issuing only when nothing was fetched would need a `fetched_at` column, which was deliberately not added.
- Honest limit: play-once and no-pause are enforced where the server can, at the grant. A browser can still download the bytes during the lifetime of an issued URL; no lockdown or DRM is claimed.

## GET /api/v1/attempts/{id}/media/{mediaId}/stream (signed URL only, no session; throttle `exam-stream` 120/min per IP and attempt)
Middleware `signed:relative` (a tampered or expired URL is 403 `forbidden`). Streams the file from the private disk with HTTP Range support, `Cache-Control: no-store, private`, `X-Content-Type-Options: nosniff`. 404 when the media is not part of the attempt's exam or the attempt is no longer `IN_PROGRESS`.

## Writing evaluation (Sprint 10; student, auth + onboarded, owner only: another user's attempt is 404)
Evaluation is one `scoring_records` row per Writing task (`attempt_answer_id`). AI result: `source AI`, `status ESTIMATED`; examiner result: `source EXAMINER`, `status VERIFIED`, which marks every other live record of the task `SUPERSEDED` (kept as history). The AI result is ALWAYS an estimate (`estimate.label = "ESTIMATE"`), the examiner result `verified.label = "VERIFIED"`. Only the owner (these routes and the attempt routes) and ADMIN (below) can read a submission. The payload sent to the AI provider is text only (task type, task prompt, essay, feedback language, minimum words): no name, email or ids; essay text and raw model output are never logged or stored outside `attempt_answers.answer`.

`WritingTask`:
```json
{ "question_id": "01J...", "task_type": "WRITING_TASK_2", "word_count": 263, "min_words": 250, "meets_min_words": true,
  "status": "NOT_REQUESTED|PENDING|PROCESSING|FAILED|ESTIMATED|VERIFIED",
  "can_request": true, "can_retry": false, "unavailable_reason": null,
  "estimate": { "label": "ESTIMATE", "status": "COMPLETED", "error_code": null, "message": null, "band": 6.5,
    "criteria": { "task_response": 6.5, "coherence_cohesion": 6.0, "lexical_resource": 6.5, "grammatical_range": 6.0 },
    "feedback": "...", "feedback_language": "en", "evaluated_at": "..." },
  "verified": { "label": "VERIFIED", "band": 7.0, "criteria": { }, "comment": "...", "evaluated_at": "..." } }
```
`estimate` and `verified` are null when absent; once verified, `estimate` is null (the student sees the verified result). `min_words` is the group's `min_words` or the default of `exam.writing.min_words` (Task 1 150, Task 2 250); guidance only, never enforced. `unavailable_reason` is the attempt-level block (`attempt_not_finished`, `ai_not_allowed_in_part_test`, `ai_unavailable`) or null. The overall band is computed server-side as the mean of the four criteria rounded to the nearest half band.

- `GET /api/v1/ai-consent`: `{ data: { version, consented, consented_at, disclosure: { en, vi }, providers: [{ id, label }] } }` (`disclosure` names the vendor(s) that currently receive the essay: the active provider; `providers` lists it for the UI) (draft wording, legal review open). `POST /api/v1/ai-consent` body `{ version }` (must equal the current version, else 422) records the consent (idempotent per user and version), returns the same shape; throttle `exam-submit`.
- `GET /api/v1/attempts/{id}/writing`: `{ data: { consent: { required, version }, tasks: [WritingTask] } }`. `GET /api/v1/attempts/{id}/writing/{questionId}`: `{ data: WritingTask }` (poll while `PENDING|PROCESSING`; 404 for a task without an answer).
- `POST /api/v1/attempts/{id}/writing/{questionId}/evaluation` (throttle `writing-ai`, `exam.writing.ai.rate_per_minute` default 3/min per user): body `{ feedback_language?: "en"|"vi" }` (default the user's locale if en or vi, else en). 202 `{ data: WritingTask }`; the evaluation is queued (`EvaluateWritingJob`, 3 tries, backoff 30 s / 120 s, timeout 90 s). Counts one request in `ai_usage_counters`. Errors (envelope `reason`): 409 `ai_consent_required` (nothing is sent without the consent of the current version), 409 `attempt_not_finished`, 409 `ai_not_allowed_in_part_test` (Part Test attempt unless `exam.writing.ai_in_part_test`), 409 `ai_unavailable` (disabled or no provider key), 409 `evaluation_exists`, 409 `evaluation_verified`, 429 `ai_user_limit_reached` (`exam.writing.ai.monthly_user_limit`, per user and UTC month), 503 `ai_capacity_reached` (`monthly_global_cap`), 429 `rate_limited`, 404.
- `POST /api/v1/attempts/{id}/writing/{questionId}/evaluation/retry` (throttle `writing-ai`): for a `FAILED` evaluation only (409 `nothing_to_retry` otherwise); same gates and errors as the request; counts one more request. 202 `{ data: WritingTask }`.
- Failure: a provider error (timeout, 429, 5xx, invalid output) is retried by the queue; after the last try (or a permanent error such as a rejected key or blocked content) the record is `FAILED` with a machine `estimate.error_code` and a clear `estimate.message`. The submission and the placeholder stay intact and the student can retry.

## Admin: Writing evaluation (auth + ADMIN only; there is no examiner role)
- `GET /api/v1/admin/writing/queue?filter=pending|failed|ai_done|verified&page=&per_page=` (default `pending`): `pending` = tasks awaiting an examiner (oldest first), `failed` = AI evaluations in `FAILED`, `ai_done` = live AI estimates, `verified` = examiner results. Response `{ data: [ { id, source, status, evaluation_status, error_code, band, attempt_id, exam_title, mode, student: {id, name}, task_type, word_count, submitted_at, created_at, evaluated_at } ], meta: { filter, current_page, last_page, per_page, total } }`. `id` identifies the submission in the routes below (any record of a task resolves the same task). 422 for an unknown `filter`.
- `GET /api/v1/admin/writing/submissions/{publicId}`: `{ data: { submission_id, attempt_id, mode, exam: {title}, student: {id, name}, task: { question_id, task_type, prompt, image_asset_id, min_words }, essay, word_count, submitted_at, records: [ { id, source, status, evaluation_status, error_code, band, criteria, feedback, feedback_language, rubric_version, provider, model, evaluator, examiner_comments, created_at, evaluated_at } ] } }` (all records of the task, including superseded ones). Audited as `writing.opened`.
- `POST /api/v1/admin/writing/submissions/{publicId}/score` (throttle `admin-write`): body `{ criteria: { task_response, coherence_cohesion, lexical_resource, grammatical_range }, comment? }`; each criterion 0..9 in 0.5 steps (422 otherwise), `comment` max 5000 (tags stripped). Creates the VERIFIED record (`evaluator_id`, band = rounded mean), stores `comment` in `examiner_feedback`, marks the other live records of the task SUPERSEDED, sets the attempt `result_status` to COMPLETE when no task still waits. 201 `{ data: { id, status: "VERIFIED", band, criteria } }`. A task can be re-scored (the new record supersedes the previous one). Audited as `writing.verified` (before/after band and criteria; comment text is not copied to the audit log).

Configuration (`config/exam.php` `writing`, `config/services.php` `gemini`, `openai`, `anthropic`, `openai_compatible`): `min_words`, `max_chars`, `ai_in_part_test`, `rubric_version`, `ai.{enabled, provider (gemini|openai|anthropic|openai_compatible|fake), timeout, connect_timeout, consent_version, monthly_user_limit, monthly_global_cap, rate_per_minute, job_tries, job_backoff, job_timeout, disclosure}`; env `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_BASE_URL`, `GEMINI_TIMEOUT`, `GEMINI_CONNECT_TIMEOUT`, `WRITING_AI_ENABLED`, `WRITING_AI_PROVIDER`, `WRITING_AI_TIMEOUT`, `WRITING_AI_CONNECT_TIMEOUT`, `WRITING_AI_{OPENAI,ANTHROPIC,OPENAI_COMPATIBLE}_{API_KEY,MODEL,BASE_URL}`, `WRITING_AI_MONTHLY_USER_LIMIT`, `WRITING_AI_MONTHLY_GLOBAL_CAP`, `WRITING_AI_RATE_PER_MINUTE`, `EXAM_WRITING_MAX_CHARS`, `EXAM_WRITING_AI_IN_PART_TEST`. Writing attempts are served only when `EXAM_SERVED_SKILLS` includes `WRITING`. The queue needs a worker (`queue:work`) or the cron fallback.

## Speaking recording (Sprint 11, DRAFT; student, auth + onboarded, owner only: another user's attempt or recording is 404)
Design: `docs/architecture/SPEAKING_RECORDING_ARCHITECTURE.md`. One take (`speaking_recordings`) per recording of one Speaking question; a take is uploaded as ordered raw byte slices (`recording_segments`) of ONE MediaRecorder stream and assembled by stream copy (no transcoding). Speaking attempts are served only when `EXAM_SERVED_SKILLS` includes `SPEAKING` (the default stays `LISTENING,READING`; a Full Mock must then also contain a Speaking section). Every response below is `Cache-Control: no-store, private`. Errors use the standard envelope with a machine `reason`. No audio, transcript or storage path is ever returned or logged.

Speaking content (`GET/POST attempts`, `content.sections[].parts[].items[].group.questions[]`): Speaking groups keep `payload {topic?}`; each question keeps `payload {prompt, bullets? (Part 2 cue card, max 6), prep_seconds?, response_seconds?}` and gains `timing: { part: 1|2|3, prep_seconds, response_seconds, max_duration_ms }` (the question payload wins over `exam.speaking.parts`; defaults Part 1 0/60, Part 2 60/120, Part 3 0/90; `max_duration_ms = min(exam.recordings.max_duration_ms, response_seconds*1000 + duration_tolerance_ms)` is the server cap of a take). Countdowns are client driven; the server enforces only the caps. Speaking questions have no `number`. A text answer (`PUT answers` with `value`) for a Speaking question is 422.

`Recording` (student view):
```json
{ "id": "01J...", "question_id": "01J...", "take_no": 1,
  "status": "RECORDING|UPLOADING|ASSEMBLING|COMPLETE|INTERRUPTED|FAILED|DISCARDED|DELETED",
  "mime_type": "audio/webm;codecs=opus", "duration_ms": null, "size_bytes": null, "segment_count": null,
  "received_seqs": [[0, 4], [6, 6]], "next_seq": 5, "locked": false, "upload_deadline_at": null,
  "can_play": false, "created_at": "...", "finalized_at": null }
```
`received_seqs` = compact inclusive ranges of stored segments; `next_seq` = the first seq not yet stored (resume point; seqs after a gap may be sent in any order). `locked` = the attempt ended; `upload_deadline_at` = `locked_at + exam.recordings.upload_grace_seconds` (unfinished takes may still be completed until then), else null. `can_play` = the mode allows student playback AND the take is COMPLETE with audio.

- `POST /api/v1/attempts/{id}/recordings` (throttle `speaking-write`): body `{ question_id (ULID of a Speaking question of the attempt), client_recording_id (UUID, idempotency key), mime_type }`; `mime_type` must be `audio/webm|audio/ogg|audio/mp4` optionally followed by `;codecs=...` (422 `errors.mime_type`, 422 `errors.question_id`). 201 `{ data: Recording + upload: { timeslice_ms, segment_max_bytes, max_segments, max_duration_ms, max_total_bytes } }`; a replay of the same `(attempt, question, client_recording_id)` returns 200 with header `Idempotent-Replayed: true` and the same row. `take_no` is allocated under the attempt lock. Errors (409 unless noted): `attempt_closed` / `attempt_expired` (attempt not IN_PROGRESS), `recording_in_progress` (another take of the attempt is open and active within `open_take_idle_seconds` = 60 s; an idler one is moved to INTERRUPTED instead), `take_limit_reached` (`exam.speaking.modes.{MODE}.max_takes`, counts every take including discarded), `out_of_order` (FULL_MOCK forward-only: an earlier Speaking question has no take yet).
- `PUT /api/v1/recordings/{id}/segments/{seq}` (throttle `speaking-upload`, 30/min per user and recording): raw request body = the bytes of the slice (NOT multipart or JSON); header `Content-Type` = the recorded type (its base type must equal the take's); optional `X-Segment-Sha256` (hex; 422 `checksum_mismatch` if it differs from the server hash). `seq` is 0-based and `< max_segments`; the body must be `<= segment_max_bytes` (default 262144, also capped to PHP `upload_max_filesize`/`post_max_size`). 200 `{ data: Recording }`; a repeat of the same `seq` with the same bytes is a 200 no-op with `Idempotent-Replayed: true` (any arrival order is accepted; gaps are detected at finalize). Errors: 413 `segment_too_large`, 413 `recording_too_large` (sum over `max_total_bytes`), 415 `unsupported_media_type` (not webm/ogg/mp4, or different from the take), 415 `invalid_audio` (seq 0 magic bytes are not EBML `1A45DFA3` / `OggS` / `ftyp` for the declared type), 422 `segment_empty|segment_out_of_range|checksum_mismatch`, 409 `segment_conflict` (same seq, different bytes), 409 `recording_closed` (take is COMPLETE/DISCARDED/DELETED/...), 409 `upload_window_closed` (locked longer than the grace ago), 409 `attempt_closed|attempt_expired`.
- `POST /api/v1/recordings/{id}/finalize` (throttle `speaking-write`): body `{ segment_count (1..max_segments), total_bytes, duration_ms (1..question cap), sha256? (hex of the whole file) }`. Verifies that the stored segments are exactly `0..segment_count-1` and sum to `total_bytes`, assembles them in order into the private `recordings` disk, checks the container magic bytes, stores size and sha256, sets `COMPLETE`, deletes the temporary segments and counts the attempt toward the monthly quota. 200 `{ data: Recording }`; idempotent (a COMPLETE take replays with `Idempotent-Replayed: true`). Errors: 409 `segments_missing` with extra key `missing: [seq,...]` (max 100; status unchanged, re-send those and finalize again), 422 `segment_count_mismatch|size_mismatch|duration_exceeded|attempt_audio_limit|checksum_mismatch`, 422 `invalid_audio` (take becomes `FAILED`), 503 `assembly_failed|storage_unavailable` (take `FAILED`; finalize may be retried). When the upload grace is already over, finalize returns 200 with `status: INTERRUPTED` (the contiguous prefix that arrived is assembled so an examiner can still hear it) instead of an error.
- `GET /api/v1/recordings/{id}`: `{ data: Recording }` (resume: read `next_seq`). `GET /api/v1/attempts/{id}/recordings`: `{ data: [Recording], meta: { max_takes, playback_allowed, pausable, segment_max_bytes } }` ordered by creation.
- `DELETE /api/v1/recordings/{id}` (discard a take, throttle `speaking-write`): 204; only before the lock and only when `max_takes > 1` (409 `discard_not_allowed`, 409 `recording_locked`); idempotent. Removes the audio (a COMPLETE take becomes `DELETED`, others `DISCARDED`, `deleted_reason DISCARD`).
- `DELETE /api/v1/recordings/{id}/audio` (user-requested deletion, throttle `speaking-write`): 204; only after the lock (409 `recording_not_locked` otherwise); removes the audio and keeps metadata and scores (`DELETED`, reason `USER`); audited as `recording.deleted_by_user`; idempotent.
- `GET /api/v1/recordings/{id}/playback` (throttle `speaking-playback`): `{ data: { url, expires_at, mime_type, duration_ms } }`. `url` is a relative signed URL valid `exam.recordings.playback_ttl_seconds` (90 s) for `GET /api/v1/recordings/{id}/stream` (no session needed, the signature authorizes it, so `<audio src>` works; Range requests are supported on the local disk, 206). 403 `playback_not_allowed` (mode), 409 `recording_not_ready` (take not COMPLETE or audio deleted), 404 for another user's take. The stream sends `Content-Type` (base type), `X-Content-Type-Options: nosniff`, `Cache-Control: no-store, private`, `Content-Disposition: inline`; an expired, altered or unsigned URL is 403, a deleted recording 404.
- Locking: submit and expiry set `locked_at` on every take of the attempt and `retain_until = locked_at + exam.recordings.retention_months` (12). After the lock a COMPLETE take is immutable, no take can be created or discarded, and takes still uploading may continue for `upload_grace_seconds` (600), after which `recordings:sweep` marks them `INTERRUPTED`.

Attempt result (`GET result`, `POST submit` response): `data.speaking` (like `writing`; `[]` without recordings): one entry per spoken question that has audio:
```json
{ "question_id": "01J...", "question_type": "SPEAKING_PART_2", "part": 2, "prompt": "...", "takes": 2,
  "recording": { "id": "01J...", "take_no": 2, "status": "COMPLETE", "duration_ms": 91000, "can_play": true },
  "incomplete": false, "status": "PENDING|VERIFIED", "estimate": null,
  "verified": { "label": "VERIFIED", "band": 6.5, "criteria": { "fluency_coherence": 6.5, "lexical_resource": 6.0, "grammatical_range": 6.0, "pronunciation": 7.0 }, "comment": "...", "evaluated_at": "..." } }
```
The evaluated take is the latest COMPLETE one (else the latest with audio). `incomplete` = that take never finished uploading. `estimate` is always null (AI evaluation of audio is deferred). No Speaking skill score or AUTO record is written (N/A like Writing); each question with audio gets one PENDING `scoring_records` placeholder (`skill SPEAKING`, `source EXAMINER`, linked through an `attempt_answers` row whose `answer` is `{recording_id}`), and `result_status` is `PARTIAL` until an admin verifies all of them.

## Admin: Speaking evaluation (auth + ADMIN only; there is no examiner role; non-admin 403)
- `GET /api/v1/admin/speaking/queue?filter=pending|failed|verified&page=&per_page=` (default `pending`): `pending` = questions awaiting an examiner (oldest first), `failed` = pending questions with no COMPLETE take (the upload-failure list), `verified` = examiner results. Item: `{ id, status, band, attempt_id, exam_title, mode, student: {id, name}, question_type, part, recording_status, duration_ms, submitted_at, created_at, evaluated_at }`; meta as the Writing queue; 422 for an unknown filter. `id` identifies the submission below.
- `GET /api/v1/admin/speaking/submissions/{publicId}`: `{ data: { submission_id, attempt_id, mode, exam: {title}, student: {id, name}, task: { question_id, question_type, part, topic, prompt, bullets }, recording: Take|null (the evaluated take), takes: [Take], submitted_at, records: [as Writing] } }`, `Take = { id, take_no, status, mime_type, duration_ms, size_bytes, failure_code, can_play, evaluated, retain_until, deleted_at, deleted_reason, created_at }`. Audited as `speaking.opened`.
- `GET /api/v1/admin/recordings/{id}/playback` (throttle `speaking-playback`): `{ data: { url, expires_at, mime_type, duration_ms } }`, the same signed stream as the student one; COMPLETE or INTERRUPTED-with-audio takes; every grant is audited as `recording.accessed` (subject: the recording). 409 `recording_not_ready`.
- `POST /api/v1/admin/speaking/submissions/{publicId}/score` (throttle `admin-write`): body `{ criteria: { fluency_coherence, lexical_resource, grammatical_range, pronunciation }, comment? }`, each criterion 0..9 in 0.5 steps (422 otherwise), `comment` max 5000 (tags stripped). Creates the VERIFIED record (`rubric_version` = `exam.speaking.rubric_version`, band = mean rounded to a half band), supersedes the question's other live records and sets the attempt `result_status` to COMPLETE when nothing waits. 201 `{ data: { id, status: "VERIFIED", band, criteria } }`. Audited as `speaking.verified`.
- `DELETE /api/v1/admin/recordings/{id}` (throttle `admin-sensitive`): admin purge of one take's audio: 200 `{ data: { id, status: "DELETED", deleted_at } }` (`deleted_reason ADMIN`, metadata kept, idempotent). Audited as `recording.purged` (strict: no purge without its audit row).

Maintenance: `php artisan recordings:purge` (daily 03:20; removes the audio of takes with `retain_until <= now`, tolerates missing files, `status DELETED`, `deleted_reason RETENTION`, keeps metadata; batch `purge_batch`; not audited per row) and `php artisan recordings:sweep` (every 10 min: open takes idle for `stale_after_hours` or past the grace become `INTERRUPTED` with the contiguous prefix assembled; takes of ended attempts without a lock get `locked_at`/`retain_until`; leftover segment files of DISCARDED/DELETED/INTERRUPTED/FAILED takes older than `orphan_after_hours` are removed). Both need the cron `schedule:run`; no queue worker is used.

Configuration (`config/exam.php`; all values are ASSUMPTIONS, OQ-19): `recordings.{disk (EXAM_RECORDINGS_DISK; private disk `recordings`, root EXAM_RECORDINGS_ROOT), timeslice_ms 5000, segment_max_bytes 262144, max_segments 150, max_duration_ms 300000, max_total_bytes 26214400, max_attempt_duration_ms 3600000, upload_grace_seconds 600, stale_after_hours 24, retention_months 12, playback_ttl_seconds 90, purge_batch 200, duration_tolerance_ms 10000, open_take_idle_seconds 60, orphan_after_hours 24}`, `speaking.{ai_enabled (EXAM_SPEAKING_AI_ENABLED, false; reserved, nothing implements it), rubric_version, parts.{1,2,3}.{prep_seconds, response_seconds}, modes.{FULL_MOCK,SKILL_TEST,PART_TEST}.{max_takes (1/3/3), playback_allowed (false/true/true), pausable (false)}}`. Throttles: `speaking-upload` 30/min per user and recording, `speaking-write` 30/min, `speaking-playback` 30/min, the stream route `exam-stream`. Deployment: PHP `upload_max_filesize` and `post_max_size` must exceed `segment_max_bytes` (the server caps the effective segment size to them); the `recordings` disk root must be outside the web root.

## GET /api/v1/admin/exam-sets/{id}/attempts (auth + ADMIN, read only)
Filters `status`, `mode`, `version`, `q` (user name or email), `page`, `per_page`. Item: `{ id, mode, status, result_status, version, user: {id, name, email}, started_at, deadline_at, submitted_at, expired_at, raw_score, raw_max }`. No answers and no keys. `AdminExamSet` additionally carries `attempts_count` and `in_use` (`attempts_count > 0`) in the list and detail responses.

## Throttles, scheduler and configuration (Sprint 8)
- Throttles: `exam-start` 10/min, `exam-autosave` 90/min (replaces the global limit on that route; the player autosaves about every 3 s, roughly 20/min per tab), `exam-submit` 10/min, `exam-media` 30/min (per user), `exam-stream` 120/min per IP and attempt (replaces the global bucket; leaves room for Range/seek bursts). 429 `rate_limited` with `Retry-After`.
- Artisan `attempts:expire` (every minute, `withoutOverlapping(10)`): for every `IN_PROGRESS` attempt whose `deadline_at` has passed it locks the row, re-checks `deadline_at + grace`, sets `EXPIRED` and grades. It then abandons attempts WITHOUT a deadline whose `last_activity_at` (or `started_at`) is older than `exam.attempt.idle_abandon_days` (7; 0 disables): `status = ABANDONED`, no grading, no scoring record. Each attempt is processed in isolation (a failing row is reported through the exception handler and retried on the next run). Expiry never depends on it having run (lazy expiry) and no queue worker is needed. Unanswered questions get no `attempt_answers` row (grading writes only to existing rows); the review reads them as `answer: null, is_correct: false, marks_awarded: 0`.
- `config/exam.php` gains `modes.*.autosave` (`interval_ms` 3000, `grace_seconds` 10, overridable per version) and `attempt.*` (media grant slack 60 s and default 3600 s, sweep batch size, `idle_abandon_days`, `start_limit` (was `practice_start_limit`), `start_window_hours` (was `practice_start_window_hours`)). ADR-018 adds `plan_quotas`, `quota_timezone` (`Asia/Ho_Chi_Minh`), `quota_count_threshold` (0.10) and `new_badge_days` (7), and `served_skills` becomes `['LISTENING', 'READING']`. The version `config` validator accepts `autosave.interval_ms` (500..60000) and `autosave.grace_seconds` (0..120).
- Publish validation (admin): a version that allows PART_TEST or FULL_MOCK must resolve `entitlement.cost >= 1` for that mode (defaults, `config[MODE]`, and for a single-section version its section override); otherwise 422 `publish_validation_failed` with `errors` keyed `config.PART_TEST.entitlement.cost` (or `sections.0.config.entitlement.cost`). Note 2026-12-08: every mode now defaults to `entitlement.cost: 1` (SKILL_TEST, formerly PRACTICE, was 0); this publish check is not present in the current `ExamPublishService` (monthly quotas, ADR-018, replaced per-attempt cost).
- Migrations: none new in this step (tables come from `2026_12_03_100000` and `2026_12_03_110000`). Run `php artisan migrate` once per environment.


# Schedule, notifications and courses (ADR-019, DRAFT)

All new, additive; pending approval of ADR-019. Times are ISO 8601 UTC instants (`2026-12-10T09:00:00+00:00`). Every datetime INPUT (events, course sessions, exam schedule, learner `from`/`to`) must be an ISO 8601 date-time with an explicit offset, `Z` or `+hh:mm` (for example `2026-12-10T09:00:00Z`); date-only, offset-less or other formats are 422 on that field. Offsets are normalised to UTC. Learner endpoints need `auth:sanctum`, `account.active` and a completed onboarding (like `/attempts`), are owner-scoped and send `Cache-Control: no-store, private` (not on 204).

## GET /api/v1/me/schedule?from=&to= (auth, onboarded)
`from` and `to` are required ISO date-times with an offset, `to` after `from`, range at most 62 days (422 otherwise). Returns the items that OVERLAP the half-open range `[from, to)` (a point item without `ends_at` counts when `from <= starts_at < to`), sorted by `starts_at` then `id`:

```json
{ "data": [ {
  "id": "event:01H...|exam:01H...|session:42",
  "kind": "exam | course | event",
  "ref_id": "event public id | exam slug | course public id",
  "title": "string (course session: \"{course title} · {session title}\")",
  "description": "string|null",
  "starts_at": "ISO8601", "ends_at": "ISO8601|null", "all_day": false,
  "link": "/dashboard/exams/{slug} for exams, else null"
} ] }
```
Visibility: events with status ACTIVE (everyone); exam sets with `scheduled_start_at` that are PUBLISHED with a PUBLISHED current version (`ends_at` null when only a start is set); sessions of PUBLISHED, non-deleted courses the user is enrolled in. Draft/archived courses and cancelled events never appear. Constant query count (one per source).

## GET /api/v1/me/notifications (auth, onboarded)
Derived, nothing stored per user. The items are the ones of `/me/schedule` plus the user's own personal study sessions (`kind: "study"`, item id `study:{public id}`, `item_title` = the session title, `link: null`, owner only). Every visible item has four triggers: `starts_at - 30 min` (`BEFORE_30`), `starts_at - 15 min` (`BEFORE_15`), `starts_at` (`START`) and `ends_at` (`END`, only when set). A trigger is listed when `fired_at <= now` and `fired_at >= max(now - 7 days, user.created_at)` (both ends inclusive), newest first, at most 30. Key = `"{item id}:{base36 epoch of starts_at, or of ends_at for END}:{TRIGGER}"` (at most 80 chars, e.g. `event:01H...:q3k9xz:START`); the start token means a re-scheduled item gets fresh keys, so a read mark of the old time never hides the new notice.

Rules on top of the window: a `BEFORE_30` / `BEFORE_15` trigger is listed only when its trigger time is on or after the moment the item became known to this user (events, exam sets and study sessions: `schedule_changed_at`, else `created_at`; course sessions: the later of that and the user's `enrolled_at`), so an item created, re-scheduled or enrolled late never produces a false "starts in 30 minutes". `schedule_changed_at` is set when the item is created and when its start or end actually changes (compared as instants); editing a title, description or notes leaves it, so notices that are already due stay listed. It is also set when an item becomes visible late (event re-activated, course PUBLISHED, scheduled exam set first published or restored from archive; not a new version of a visible set). `START` and `END` are not affected. All-day events (`all_day: true`) only produce `START`; their dates are anchored to the admin's local midnight sent as UTC instants.
```json
{ "data": { "unread_count": 3, "server_now": "ISO8601", "next_trigger_at": "ISO8601|null",
  "items": [ { "key": "...", "kind": "exam|course|event|study", "trigger": "BEFORE_30|BEFORE_15|START|END",
    "item_title": "string", "fired_at": "ISO8601", "starts_at": "ISO8601", "ends_at": "ISO8601|null",
    "all_day": false, "link": "string|null", "read": false } ] } }
```
`read` is true when `fired_at <= users.notifications_read_before` or a `notification_reads` row exists. `unread_count` counts ALL unread fired triggers in the window, not just the (at most 30) listed ones. Exam items exist only while the exam is PUBLISHED. Cancelled events and non-published courses produce nothing.

`next_trigger_at` is the earliest trigger strictly after `server_now` and at most 24 hours ahead over the same items (all-day items: `START` only), or null. A client may refetch at that moment; it does not announce later changes to the schedule, so periodic polling is still needed.

Rewards are listed in the same feed, window, order and limit (derived from `user_badges`, `user_quests` and `xp_ledger`, nothing new stored): `kind: "badge" | "quest" | "level"`, `trigger: "EARNED"`, `item_title` = the badge key, the quest key or the level reached, `fired_at` = `starts_at` = when it was earned, `ends_at: null`, `all_day: false`, `link: "/dashboard/quests"`. Keys: `badge:{key}`, `quest:{key}:{period}`, `level:{n}`. They are marked read like any other item and never affect `next_trigger_at`. Plain XP gains are not listed.

## POST /api/v1/me/notifications/read (auth, onboarded, throttle `notification-read` 60/min per user)
Body `{ "keys": [string, ...] }` (1..100 keys, each a string of at most 80 chars, in the new key format) or `{ "all": true }`. `all` sets `users.notifications_read_before = now`. `keys` are marked read only when they are fired notifications of this user in the window; unknown, future, malformed or other users' keys are silently ignored (no error, nothing written). Idempotent. 204. 422 when neither `keys` nor `all: true` is sent, more than 100 keys, or a key longer than 80 chars.

## GET /api/v1/courses (auth, onboarded)
Published, non-deleted courses ordered by title: `{ data: [ { id (public id), title, description, enrolled, sessions_count, next_session_at (earliest session start >= now, ISO 8601 or null) } ] }`. No paging.

## POST /api/v1/courses/{id}/enroll, DELETE /api/v1/courses/{id}/enroll (auth, onboarded, throttle `course-enroll` 30/min per user)
`{id}` is the course public id. 204, idempotent (enrolling twice or leaving when not enrolled is still 204). Enroll is 404 for an unknown, draft, archived or deleted course. Leave works in any status (a draft or archived course cannot trap a learner) and is 404 only for an unknown or deleted course. Enrollment makes the course's sessions appear in `GET /me/schedule` and `/me/notifications` for that user only.

## Personal study sessions (auth, onboarded)
Per-account sessions stored on the server (they replace the old browser-only storage). Owner-scoped: another user's id is 404 (never 403). Not part of `/me/schedule`, but they notify their owner through `/me/notifications`. A user keeps at most 1000 sessions. Item: `{ "id": "public id (26 chars)", "title": "string", "starts_at": "ISO8601 UTC", "ends_at": "ISO8601 UTC", "notes": "string|null" }`.

| Method + path | Notes |
|---|---|
| `GET /me/study-sessions?from=&to=` | Same range rules as `/me/schedule` (ISO with offset, `to` after `from`, at most 62 days, 422 otherwise). Sessions overlapping `[from, to)`, ordered by `starts_at` then id. 200 `{ data: [item] }`, `Cache-Control: no-store, private`. Default throttle. |
| `POST /me/study-sessions` | Body `title` (1..70), `starts_at`, `ends_at` (both required, ISO with offset, `ends_at` after `starts_at`, else 422 `errors.ends_at`), `notes` (optional, null or up to 500). `title` and `notes` are plain text: tags are stripped and the value trimmed. Offsets are normalised to UTC. 201 `{ data: item }`. 422 `errors.title` when the user already has 1000 sessions. 422 `schedule_conflict` on an overlap (see below). |
| `PATCH /me/study-sessions/{id}` | Any subset of the same fields; when only one of `starts_at`/`ends_at` is sent it is checked against the stored value. 200 `{ data: item }`. 404 for an unknown or another user's id. 422 `schedule_conflict` when a changed start or end overlaps (see below). |
| `DELETE /me/study-sessions/{id}` | 204. 404 for an unknown or another user's id. |

Writes are throttled by `study-session-write` (60/min per user, in addition to the global limit).

No overlaps: a session may not overlap another study session of the same user, or a session of a PUBLISHED, non-deleted course the user is enrolled in. The ranges are half-open (`existing.starts_at < new.ends_at` and `existing.ends_at > new.starts_at`), so touching times are allowed. Exams and events never block. Checked on create, and on update only when the start or end changes (the session itself is excluded), so existing overlapping sessions can still be renamed. Enrolling in a course, or an admin adding or moving a course session, is not blocked. The refusal has no `errors` key and reports the earliest-starting conflict:

```json
{ "message": "This time overlaps another session in your schedule.", "code": "validation_failed",
  "reason": "schedule_conflict", "request_id": "...",
  "conflict": { "kind": "study|course", "title": "string (course: \"{course title} · {session title}\")",
                "starts_at": "ISO8601", "ends_at": "ISO8601" } }
```

## Admin: events (auth + ADMIN, mutations throttle `admin-write`)
| Method + path | Notes |
|---|---|
| `GET /admin/events` | Filters `status` (`ACTIVE`, `CANCELLED`), `q` (title, description), `from`/`to` (applied to `starts_at`), `page`, `per_page`. Newest `starts_at` first. |
| `POST /admin/events` | Body `title` (1..160, tags stripped), `description` (null or up to 2000 chars, tags stripped), `starts_at` (required), `ends_at` (null or >= `starts_at`, else 422 `errors.ends_at`), `all_day` (bool, default false; all-day dates are anchored to the admin's local midnight sent as UTC instants, and notify only at the start), `status` (default `ACTIVE`). 201 `{ data: AdminEvent }`. Audit `event.created`. |
| `GET /admin/events/{id}` | `{id}` = public id (26 chars). 404 unknown. |
| `PUT or PATCH /admin/events/{id}` | Same fields, all optional; the end-after-start rule is checked against the stored value for fields not sent. Audit `event.updated` (`before`/`after`). |
| `DELETE /admin/events/{id}` | Hard delete, 204. Audit `event.deleted`. |

AdminEvent: `{ id, title, description, starts_at, ends_at, all_day, status, created_at, updated_at }`.

## Admin: courses (auth + ADMIN, mutations throttle `admin-write`)
| Method + path | Notes |
|---|---|
| `GET /admin/courses` | Filters `status` (`DRAFT`, `PUBLISHED`, `ARCHIVED`), `q`, `page`, `per_page`. Newest first. Sessions are included. |
| `POST /admin/courses` | Body `title` (1..160), `description` (null or up to 2000), `status` (default `DRAFT`), `sessions` (optional, max 100: `[ { id?, title (1..160), starts_at, ends_at } ]`, `ends_at` must be after `starts_at`, 422 `errors.sessions.N.ends_at`). 201 `{ data: AdminCourse }`. Audit `course.created`. |
| `GET /admin/courses/{id}` | `{id}` = public id. |
| `PUT or PATCH /admin/courses/{id}` | Same fields, all optional. When `sessions` is present it REPLACES the list in one transaction: a row with an `id` of this course updates that session, a row without `id` creates one, sessions not listed are deleted (an `id` of another course is 422 `errors.sessions.N.id` and nothing changes); `sessions: []` removes all; omitting `sessions` leaves them untouched. Audit `course.updated` (before/after include the sessions). |
| `DELETE /admin/courses/{id}` | Soft delete, 204 (learners stop seeing it; enrollments are kept). Audit `course.deleted`. |

AdminCourse: `{ id, title, description, status, enrolled_count, sessions_count, sessions: [ { id (number), title, starts_at, ends_at } ] (ordered by start), created_at, updated_at }`.

## GET /api/v1/admin/schedule?type=&status=&page=&per_page= (auth + ADMIN)
Unified list for the admin Schedule page, newest `starts_at` first (then id), paginated `{ data, links, meta }`. `type`: `EXAM`, `COURSE`, `EVENT` (422 otherwise); `status` filters the item's own status value (exam: `DRAFT|PUBLISHED|ARCHIVED`, course: `DRAFT|PUBLISHED|ARCHIVED`, event: `ACTIVE|CANCELLED`). Soft-deleted courses are excluded.
```json
{ "type": "EXAM|COURSE|EVENT", "id": "public id", "title": "string",
  "starts_at": "ISO8601|null", "ends_at": "ISO8601|null", "status": "string",
  "extra": { "skill": "READING|...|null", "kind": "PART_TEST|..." }  // EXAM
         | { "sessions_count": 2, "enrolled_count": 1 }              // COURSE
         | {} }                                                       // EVENT
```
Exams are listed only when they have `scheduled_start_at` (`starts_at`; `ends_at` = `scheduled_end_at`). A course uses its first session start and last session end; a course without sessions has `starts_at: null` and sorts last.

## Notes (ADR-019, DRAFT)
- Throttles added: `notification-read` 60/min, `course-enroll` 30/min, `study-session-write` 60/min (per user, in addition to the global limit). `GET /me/notifications` polling every 60 s uses the global bucket.
- Audit actions added: `event.created|updated|deleted`, `course.created|updated|deleted`, `exam_set.schedule_updated`.
- Schema: tables and columns were added by the Database Engineer in `2026_12_08_100000_create_schedule_tables.php`; this step adds none. `schedule_changed_at` (events, exam sets, course sessions, study sessions) was added by `2026_12_10_100000_add_schedule_changed_at.php`; it is not exposed by any endpoint.

---

# Vocabulary Track VT-1 (DRAFT)

Aligned with `docs/features/vocabulary-learning.md` (VOC-20..23, 26, 27, 29..33) and `docs/architecture/VOCABULARY_ARCHITECTURE.md`; both are DRAFT, so this section is DRAFT too. All additive. Learner routes need `auth:sanctum`, `account.active` and a completed onboarding (like `/attempts`), are owner-scoped (another user's row or deck is 404, never 403), have no entitlement gate in VT-1 and send `Cache-Control: no-store, private`. Learners only ever see PUBLISHED words and PUBLISHED system decks. Per-learner caps (`config/vocabulary.php`, `limits.user_words` 5000, `limits.decks` 100, `limits.deck_words` 500) are enforced inside the creating transaction and return 422 with `reason: limit_reached` (removing an item frees a slot; restoring a removed word counts). Learner writes are throttled by `vocab-write` (60/min per user, in addition to the global limit). Public ids are ULIDs (26 chars). Text input is plain text: tags are stripped, whitespace collapsed, trimmed. Duplicate keys use the normalised form (Unicode NFC, lower case, collapsed whitespace, boundary punctuation stripped), so `Break  Even` equals `break even`.

New error reasons (envelope `{message, code, reason, request_id}`): `already_saved` (409, `data.id` = existing user word), `limit_reached` (422, on the field of the capped resource: `term`, `title` or `word`), `duplicate_word` (409, `data.id` = existing bank word), `invalid_transition` (409), `topic_in_use` (409), `word_not_publishable` (422, `errors` keyed by field), `invalid_header`, `invalid_encoding`, `too_many_rows` (422 on `errors.file`).

## Learner: word bank
| Method + path | Notes |
|---|---|
| `GET /vocabulary/topics` | `{ data: [ { slug, name_en, name_vi, words_count } ] }` (PUBLISHED words only), not paged. |
| `GET /vocabulary/words` | Filters `q` (contains, matches headword; prefix matches first; `% _ \` are removed), `topic` (slug), `cefr` (A1..C2), `pos`, `page`, `per_page` (1..50, default 20). Paginated `{ data, links, meta }`, ordered by headword. Item: `{ id, headword, pos, ipa_uk, ipa_us, cefr, band_min, band_max, meaning_vi, definition_en (first sense), topics: [ { slug, name_en, name_vi } ], saved: bool, user_word_id: string|null }`. |
| `GET /vocabulary/words/{id}` | Item plus `frequency_rank, word_family[], usage_note_en, usage_note_vi, senses: [ { position, definition_en, meaning_vi, example_en, example_vi, collocations[], synonyms[], antonyms[] } ]`. 404 unless PUBLISHED. |

## Learner: my words
`UserWord`: `{ id, kind: "bank"|"custom", term, pos|null, meaning, example, note, source (MANUAL|BANK|READING|LISTENING|MISTAKE), state (NEW|LEARNING|REVIEWING|MASTERED), due_on, leech, suspended, word_available, word: WordItem|null, created_at, updated_at }`. For a bank save, `meaning`/`example` come from the first sense. When the bank word is no longer PUBLISHED, `word` is null, `word_available` false and the saved row stays (VOC-32).

| Method + path | Notes |
|---|---|
| `GET /vocabulary/my-words` | Filters `state`, `source`, `q` (term or meaning), `deck` (deck public id; unknown or not visible gives an empty list), `due` (boolean; only words that need review: not suspended and `due_on` on or before today in the learner's timezone, most overdue first, `sort` ignored), `missed` (boolean; `true`: only words whose latest applied review was wrong, suspended ones left out; `false`: every other word; combine `due=1&missed=0` for words due by time only), `sort` (`recent` default = newest saved first, or `alpha` = by normalised term A-Z; anything else is 422), `page`, `per_page`. Extra top-level `counts: { NEW, LEARNING, REVIEWING, MASTERED, total, leech, suspended, due, missed }` (`due` = words that need review, `missed` = words last answered wrong) over all of the learner's words, ignoring filters. |
| `POST /vocabulary/my-words` | Either `{ word_id }` (a PUBLISHED bank word, optional `note`) or a custom word `{ term (1..120), meaning (1..1000), pos? (letters, spaces, `.` `-`, up to 24, stored lower case), example? (300), note? (300) }`; mixing `word_id` with `term`/`pos`/`meaning`/`example` is 422. 201 `{ data: UserWord, restored: false }`. Same normalised term + pos already saved: 409 `already_saved` with `data.id`. A previously removed row is restored (progress kept, content replaced) and returned with 200 and `restored: true`. Caps: 422 `limit_reached` on `term` when the learner already keeps 5000 words. Unknown or unpublished `word_id`: 422 `errors.word_id`. |
| `PATCH /vocabulary/my-words/{id}` | Custom words: any of `term, pos, meaning, example, note`; changing term or pos onto another LIVE row is 409 `already_saved` (also when a concurrent write wins the unique key; never 500); onto the learner's own removed row it succeeds and that removed row is permanently deleted. Sending `null` for `pos`, `example` or `note` clears it (`pos` becomes empty). Bank saves: `note` only; other fields are 422. |
| `DELETE /vocabulary/my-words/{id}` | Soft delete, 204. |

## Learner: decks
Deck: `{ id, title, description, kind: "SYSTEM"|"PERSONAL", topic (slug|null), level, word_count, created_at }`.

| Method + path | Notes |
|---|---|
| `GET /vocabulary/decks` | PUBLISHED system decks, then the learner's own decks. Paginated (`per_page` max 500, so a picker can load every deck at once: 300 IELTS station decks since dataset v4; default 20). Optional `scope` (`all` default, `mine` = own decks only); `sort` (`newest`: `created_at` desc within each group; `alpha`: title A-Z then id; `words`: `word_count` desc then title; without `sort` the existing `position`, title, id order is preserved); `word` (26-char public id of a bank word or own saved word): each item then gets `has_word` (boolean, one query); `q` (title contains, literal `%` and `_`). Unknown `scope`/`sort` values and `per_page` > 50 are 422. Each deck has `cover_url` (absolute URL of the cover route with a `?v=` cache-buster, or null). `word_count` counts visible (PUBLISHED bank, non-removed own) words. |
| `GET /vocabulary/decks/{id}` | Deck plus `words: [ { position, word: WordItem|null, user_word: UserWord|null } ]` (exactly one is set). 404 for another user's deck and for non-published system decks. System decks add `pack` and `group` (slugs of the station's pack and type; absent when the deck has no pack), `title_vi` (the deck's own `title_vi`, else the Vietnamese topic name when the deck is named after its topic, else null), `ielts_level` (its roadmap level), `steps: [ { kind: SESSION|QUIZ, number, from, to, questions, completed, unlocked, best_correct, best_total } ]` (`from`/`to` are 1-based places in `words`) and `progress: { steps_done, steps_total, percent, status: NOT_STARTED|IN_PROGRESS|COMPLETED }`. |
| `GET /vocabulary/groups` (DRAFT) | Hub tiles of the visible types in order: `[ { slug, name, name_vi, lead, lead_vi, art, packs_count, topics_count, coming_soon, progress: { steps_done, steps_total, percent } } ]`. Only PUBLISHED packs with at least one visible station (PUBLISHED station deck with a visible word) count; `topics_count` is the number of distinct topics of those visible stations over all counted packs (an IELTS topic has a station in each of the three packs and counts once); `coming_soon` is true when there is none. Progress = steps done / total over those stations, percent rounded down. |
| `GET /vocabulary/groups/{type}/packs` (DRAFT) | `{ group: { slug, name, name_vi }, current_pack: slug\|null, packs: [ { slug, name, name_vi, description, description_vi, difficulty, range_label, target_words, art, stations_count, words_count, progress, is_new, learners_started } ] }` by difficulty, then position. `is_new` = pack created within the last 14 days (there is no `published_at` column yet). `learners_started` = distinct learners with a finished step in the pack. `current_pack` = pack practised last. 404 for an unknown or hidden type. |
| `GET /vocabulary/groups/{type}/packs/{pack}/journey` (DRAFT) | `{ group, pack: PackCard, packs: [ { slug, name, name_vi, range_label, percent } ], stations: [ Deck + title_vi + steps_done, steps_total, percent, status ], current_station: deck id }` in map order; `current_station` = practised last, else the first not completed. 404 for an unknown, hidden, non-PUBLISHED or empty pack, or a pack of another type. |
| `GET /vocabulary/roadmap` (DRAFT) | IELTS roadmap (unchanged adapter, still driven by `ielts_level`): `{ current_level, levels: [ { level: BASIC|FUNDAMENTAL|ADVANCED, steps_done, steps_total, percent, stages: [ Deck + title_vi + steps_done, steps_total, percent, status ] } ], steps_done, steps_total, percent }`. Stages are the PUBLISHED system decks with at least one visible word, by `position`; a deck without `ielts_level` counts as FUNDAMENTAL. `current_level` is the level practised last, else the first one with stages. `percent` is rounded down. |
| `POST /vocabulary/decks/{id}/steps` (DRAFT) | `{ kind, number, correct, total }` marks a session or quiz as finished; answers `{ steps, progress }`. Repeating it keeps the best score. The score is reported by the client and gives no reward. 404 for personal and non-published decks; 422 with reason `step_unknown`, `step_locked` (the previous step is not finished) or `step_total` (more than the step's words). Throttle `vocab-write`. Step sizes: `config/vocabulary.php` `steps`. |
| `GET /vocabulary/decks/{id}/cover` | Streams the deck cover (`Cache-Control: private, no-cache`, `X-Content-Type-Options: nosniff`). Own deck or PUBLISHED system deck, else 404; 404 when the deck has no cover. |
| `POST /vocabulary/decks` | `{ title (1..120), description? (500), cover? (PNG/JPEG file, multipart, <= 2048 KB, 64..2048 px per side), remove_cover? (boolean) }`, 201. JSON-only requests still work. A `cover` upload replaces the old file; `remove_cover` deletes it (`cover` wins if both are sent); invalid covers are 422 on `cover`. Covers are re-encoded and stored on the private disk. Learner create/update are limited to 10 per minute per user (429, admin: `admin-upload`). Soft delete of a personal deck removes its cover; a system deck keeps it until hard delete. Personal decks are always PUBLISHED. At most 100 decks per learner (422 `limit_reached` on `title`). |
| `POST /vocabulary/decks/{id}/clone` | `{ title? (1..120) }`, 201 with the new personal deck. Copies a visible deck (PUBLISHED system or own) with its description and visible words in order; the cover is not copied. Title defaults to the source title. Same deck cap as create (422 `limit_reached` on `title`); a source longer than the deck-word cap is cut at the cap. Draft, archived or foreign decks are 404. Throttled by `vocab-write`. |
| `PATCH /vocabulary/decks/{id}`, `DELETE /vocabulary/decks/{id}` | Same `cover`/`remove_cover` on PATCH; multipart is sent as `POST` with `_method=PATCH`. Own decks only (system decks and other users' decks are 404). DELETE is a soft delete, 204. |
| `PUT /vocabulary/decks/{id}/words/{ref}`, `DELETE ...` | `ref` is the public id of one of the learner's saved words OR of a PUBLISHED bank word; the service stores it as `user_word_id` or `word_id` (never both). Own decks only; unknown, unpublished (PUT) or foreign `ref` is 404. Idempotent, 204. A deck holds at most 500 words (422 `limit_reached` on `word`; re-adding an existing word is still 204). |

## Learner: settings
`GET /vocabulary/settings` returns `{ data: { daily_new_cards, accent, show_vi, sound, speech_rate } }` (defaults `10, en-GB, true, true, 1.0` until the first PUT; GET writes nothing). `PUT /vocabulary/settings` accepts any subset (omitted fields keep their value) and creates the row lazily: `daily_new_cards` in 5, 10, 15, 20; `accent` in `en-GB`, `en-AU`, `en-US`; `show_vi`, `sound` booleans; `speech_rate` 0.5..1.5 with at most one decimal. 422 otherwise.

## Admin: IELTS vocabulary (auth + ADMIN, writes throttle `admin-write`, all writes audited)
Changed 2026-12-17 (DRAFT): replaces the word workflow (statuses), topic and deck management and CSV import/export. Changed (DRAFT): admins can add a topic (`POST /admin/vocabulary/topics`) and add words in bulk, also from AI drafts. A topic can be renamed and (when unused) deleted, see below. The seeder only upserts the topics of its file, so admin-created topics survive it.

AdminWord (same keys as the vocabulary JSON): `{ id, word, part_of_speech, ipa_uk|null, vietnamese_meaning, english_definition, examples[] }`. Levels are named `Basic`, `Fundamental`, `Advanced`. A word belongs to one topic and level, is unique by `word` + `part_of_speech` in the whole bank (accents and case ignored) and is visible to learners at once.

| Method + path | Notes |
|---|---|
| `GET /admin/vocabulary/topics` | `{ data: [ { id (slug), name, name_vi, words_count, levels: [ { name, band_range, words_count } ] } ] }`, not paged. |
| `GET /admin/vocabulary/topics/{id}` | `{ data: { id, name, name_vi, revision, levels: [ { name, band_range, words: AdminWord[] } ] } }` with words in deck order. `revision` changes with the content. |
| `PUT /admin/vocabulary/topics/{id}` | `{ dry_run, revision, id?, levels: [ { name, words: [...] } ] }`. Each given level holds exactly these words in this order afterwards; a word left out is deleted, a level left out is untouched. A word is recognised by `id`, else by word + part of speech. At most 200 words per level. Returns `{ data: { added[], updated[], deleted[], unchanged, topic? } }` (`topic` as above, after a save only); `dry_run: true` writes nothing. 409 `stale` when `revision` is old; 422 `duplicate_word` or field errors keyed like `levels.0.words.3.examples`. Audit `vocab_topic.words_replaced`. |
| `POST /admin/vocabulary/topics` | `{ slug, name, name_vi }`. `slug` kebab-case `[a-z0-9-]`, 1..60, unique; `name` 1..80 unique (English); `name_vi` 1..80. The topic goes to the end of the list with its three empty system decks (Basic, Fundamental, Advanced). 201 `{ data: <topic as in the list> }` (`words_count` 0). 422 with field errors. Audit `vocab_topic.created`. |
| `POST /admin/vocabulary/topics/{id}/words` | `{ level, ...word }`, added at the end of the level. 201 AdminWord. Audit `vocab_word.created`. |
| `POST /admin/vocabulary/topics/{id}/words/bulk` | `{ words: [ { level, ...word } ] }`, 1..30 words, each validated like the single add (any invalid row = 422 `words.N.field`, nothing saved). One transaction. A word that already exists (bank or earlier in the list) is skipped, not an error. 201 `{ data: { created: [ { index, id, word } ], skipped: [ { index, word, reason: "duplicate_word", message } ] } }`. Audit `vocab_word.created` per word. |
| `PUT /admin/vocabulary/words/{id}` | `{ level?, ...word }` (all fields; `level` moves an IELTS word; without it the word keeps its level, and a word without an IELTS topic (a pack word) has none). Audit `vocab_word.updated`. |
| `DELETE /admin/vocabulary/words/{id}` | 204. Audit `vocab_word.deleted`. Deletes the bank word from every station. |
| `PATCH /admin/vocabulary/topics/{id}` | (DRAFT) `{ name?, name_vi? }` (at least one; `name` unique), renames the topic in every pack; stations still carrying the old name follow. Audit `vocab_topic.updated`. |
| `DELETE /admin/vocabulary/topics/{id}` | (DRAFT) 204. 409 `topic_in_use` (extra `stations_count`) while any station, even a removed one, uses it. Audit `vocab_topic.deleted`. |

`GET /admin/vocabulary/topics` lists the IELTS topics only: a topic used by stations of other types and by no IELTS deck is left out. `?scope=all` lists every topic as `{ id, name, name_vi, packs_count, in_pack, removed_from_pack }` (`?pack=<pack id>` fills the last two).

Rules: `word` 1..120, `part_of_speech` 1..24 (lower-case English), `ipa_uk` up to 80, meaning and definition 1..1000, `examples` 1..10 of up to 300 characters. 422 `duplicate_word` on `word` when it exists (any topic); 409 `word_gone` when another admin deleted it meanwhile.

Learners' saved copies: a rename renames them (a learner who already has another word with the new name keeps the old copy as a custom word); deleting a word turns them into custom words with their meaning, example, progress and place in the learner's decks. Adding the same word again links copies that are still unchanged.

### Admin: vocabulary types, packs and stations (DRAFT, 2026-12-19; design `docs/architecture/VOCABULARY_GROUPS_AND_PACKS.md`, schema `SCHEMA.md` section 27)
Same auth, throttle and audit as above. Type slugs are `[a-z0-9-]` (1..40); pack, station and word ids are 26-character public ids (a station is a system deck). Every write locks the pack row and runs in one transaction; a word is in at most one active station per pack; a bank word and its learners' `user_words` rows are never deleted or duplicated by these endpoints. A removed station is ARCHIVED with its words and the learners' step rows (adding the topic again restores it). Responses are `{ data }`; writes without a body answer 204. `learners_started` = learners with at least one finished step (0 for a DRAFT pack).

Shapes: Type `{ id (slug), name_en, name_vi, lead_en, lead_vi, art (ielts\|toeic\|talk\|generic), visible, position, packs_count, words_count }`. Pack `{ id, type (slug), slug, name_en, name_vi, description_en, description_vi, difficulty (1..5), range_label, target_words, art, status (DRAFT\|PUBLISHED\|ARCHIVED), position, stations_count, words_count, learners_started }`. Station `{ id, pack, topic: { id (slug), name, name_vi }, title, title_vi, renamed, position, status, words_count, learners_started }`.

| Method + path | Notes |
|---|---|
| `GET /admin/vocabulary/groups` | All types with counts (hidden ones too). |
| `POST /admin/vocabulary/groups` | `{ slug, name_en, name_vi, lead_en?, lead_vi? (160), art?, visible?, position? }`, 201. 422 `duplicate_group`. Audit `vocab_group.created`. |
| `PATCH /admin/vocabulary/groups/{slug}` | Any of the above except `slug` (422 when sent). No delete: hide with `visible`. Audit `vocab_group.updated`. |
| `GET /admin/vocabulary/groups/{slug}/packs` | Packs of the type by difficulty then `position`; `?status=` filters (no filter = every status). |
| `POST /admin/vocabulary/groups/{slug}/packs` | `{ slug (1..60), name_en, name_vi (1..100), difficulty (1..5), range_label? (40), target_words?, description_en/vi? (255), art? }`, 201 DRAFT. 422 `duplicate_pack`. Audit `vocab_pack.created`. |
| `PUT /admin/vocabulary/groups/{slug}/packs/order` | `{ ids: [pack ids] }` first to last; unlisted packs follow; unknown or repeated id is 422 `invalid_order`. Returns the packs. Audit `vocab_pack.reordered`. |
| `GET /admin/vocabulary/packs/{id}` | Pack plus `revision`, `checks: { min_station_words (10), can_publish, stations_under_min, empty_stations, below_target }` and `stations: [ Station + words: [ AdminWord + position + also_in: [ { id, name, type } ] ] ]` in map order. |
| `PATCH /admin/vocabulary/packs/{id}` | Details (not `slug`) and `status` DRAFT or PUBLISHED (also restores an ARCHIVED pack). Publishing needs one station with at least 10 published words (422 `pack_too_small`) and publishes its active stations. Returns the pack as above. Audit `vocab_pack.updated`. |
| `DELETE /admin/vocabulary/packs/{id}` | 204. ARCHIVES the pack (never a hard delete). Audit `vocab_pack.archived`. |
| `POST /admin/vocabulary/packs/{id}/stations` | `{ topic: "<slug>" }` (existing topic) or `{ topic: { slug, name, name_vi } }` (created and placed), added as the last station, 201 Station. A removed station of the topic is restored. 422 `duplicate_station` (already a station), `duplicate_topic`. Audit `vocab_station.added`. |
| `PUT /admin/vocabulary/packs/{id}/stations/order` | `{ ids: [station ids] }` as for packs; returns the pack. Audit `vocab_station.reordered`. |
| `PATCH /admin/vocabulary/stations/{id}` | `{ title?, title_vi? (120; null or empty = the topic's name), position? (1-based) }` (pack-level rename and move). Returns the Station. Audit `vocab_station.renamed` / `vocab_station.reordered`. |
| `DELETE /admin/vocabulary/stations/{id}` | 204; body or query `confirm`. 409 `station_confirm_required` (extra `learners_started`) when learners have started it and `confirm` is not true. Audit `vocab_station.removed`. |
| `POST /admin/vocabulary/stations/{id}/words` | One of `{ word_id }`, `{ word_ids: [] }` (bank words) or a word in full (fields of AdminWord, optional `level`): created in the bank (no topic, no band) or, when the bank has that word + part of speech, attached. Appended at the end. 201 `{ data: { created: [ { id, word } ], attached: [ { id, word } ], skipped: [ { id, word, reason, message } ] } }`. 409 `word_in_pack` (extra `station: { id, title }`) when the word is in another station of the pack (use move); a word already in this station is `skipped` as `already_in_station`. Audit `vocab_station.word_added` (and `vocab_word.created`). |
| `POST /admin/vocabulary/stations/{id}/words/bulk` | `{ word_ids?: [], words?: [ AdminWord + level? ] }`, up to 50 each, same report; `word_in_pack`, `word_not_found` and `already_in_station` are `skipped`, nothing aborts. |
| `PUT /admin/vocabulary/stations/{id}/words/order` | `{ ids: [word ids] }`, 204 (unlisted words follow). Audit `vocab_station.reordered`. |
| `DELETE /admin/vocabulary/stations/{id}/words/{wordId}` | 204. Removes the word from this station only. 409 `word_not_in_station`. Audit `vocab_station.word_removed`. |
| `POST /admin/vocabulary/stations/{id}/words/{wordId}/move` | `{ to_station }`, 204. Same pack only, to the end of the target, atomic. 422 `invalid_station` (other pack, or the same station). Audit `vocab_station.word_moved`. |
| `GET /admin/vocabulary/words` | Word bank picker: `q` (headword or Vietnamese meaning contains), `type` (type slug), `pack` (+ `not_in_pack=1`), `page`, `per_page` (max 50, default 20). `{ data: [ AdminWord + also_in[] + station: { id, title }\|null (in `pack`) ], meta: { current_page, per_page, total, last_page } }`; published words only, by headword. |
| `POST /admin/vocabulary/packs/{id}/distribute` | `{ mode: rebalance (default)\|append, stations?: [ids] (default all), word_ids? (append), words_per_station?, dry_run?, confirm? }`. `rebalance` re-splits the words of the chosen stations (map order, word order) into consecutive blocks differing by at most 1, first stations taking the remainder. `append` adds `word_ids` not yet in the pack, smallest station first (ties: earlier station); with `words_per_station` it only reports `stations_needed`. 200 `{ data: { mode, dry_run, applied, learners_started, confirm_required, words_total, stations: [ { id, title, before, after, change } ], moved_count, moved: [ { id, word, from_station\|null, to_station } ], skipped: [], stations_needed } }`. `dry_run` writes nothing. Rebalancing a PUBLISHED pack that learners have started and that would move words needs `confirm: true`, else 409 `rebalance_confirm_required` (extra `learners_started`). 422 `pack_has_no_stations`, `invalid_station`. One transaction; audit `vocab_pack.distributed`. Never creates or deletes bank words. |
| `POST /admin/vocabulary/packs/{id}/words/bulk` | `{ distribute: true, word_ids?, words? }` (as the station bulk): creates or attaches the words and appends them over the stations with the helper. 201 report plus `distribution`. 422 `pack_has_no_stations` (nothing is created). |

New `reason` values: `duplicate_group`, `duplicate_pack`, `duplicate_station`, `pack_too_small`, `topic_in_use`, `word_in_pack`, `word_not_in_station`, `pack_has_no_stations`, `rebalance_confirm_required`, `station_confirm_required`, `invalid_order`, `invalid_station`. Words made in the pack editor get the provenance `source` "Admin entry or AI draft, human reviewed", `licence` "Not specified" (assumption, content owner to confirm).

### AI drafts (admin, nothing is saved)
Both are `POST`, throttle `admin-ai-draft` (10/min per admin), use the active AI provider and model of `/admin/ai-settings`, and return drafts that the admin must review and then save with the endpoints above. Only the admin's `theme`/`notes`/`language`, the topic's English name and the English headwords already in that topic are sent to the AI; never learner data or accounts. Prompts and replies are not logged. A reply that is not the expected JSON is requested once more (2 attempts); each item is validated with the same rules as the manual endpoints and invalid or repeated items are dropped and counted.

| Method + path | Notes |
|---|---|
| `POST /admin/vocabulary/ai/topics/draft` | `{ theme (1..200), count (1..10), language? (max 20) }`. 200 `{ data: { drafts: [ { slug, name, name_vi } ], requested, dropped: { invalid, duplicate }, provider, model } }`. `slug` is made unique (`-2`, ...); topics whose name exists are dropped as `duplicate`. Save each reviewed draft with `POST /admin/vocabulary/topics`. |
| `POST /admin/vocabulary/ai/words/draft` | `{ topic_slug? (existing), theme? (max 200; one of the two is required), count (1..30), level? (Basic\|Fundamental\|Advanced; forces every draft to it), notes? (max 300) }`. 200 `{ data: { drafts: [ { level, word, part_of_speech, ipa_uk\|null, vietnamese_meaning, english_definition, examples[], duplicate_of: null \| { id, word, part_of_speech, topic (slug\|null) } } ], requested, dropped: { invalid, duplicate }, provider, model } }`. A draft is the body of the single word add plus `duplicate_of` (set when the word + part of speech is already in the bank; the UI should warn and not save it; the bulk add would skip it). Repeats inside the reply are dropped as `duplicate`. Save the reviewed drafts with `POST /admin/vocabulary/topics/{id}/words/bulk` (omit `duplicate_of`; extra keys are ignored). (DRAFT) Also accepts `station` (station id; no topic or theme needed) or `pack` (pack id, with `topic_slug` or `theme`) instead of the IELTS topic: the prompt follows the type (IELTS, TOEIC workplace, Conversation everyday words and short phrases with part of speech `phrase`), up to 300 words already in the station (pack) are excluded, drafts of non-IELTS packs have `level: null`, and the `level` of an IELTS pack follows its slug. Save the reviewed drafts with `POST /admin/vocabulary/stations/{id}/words/bulk`. |

AI errors use the standard envelope with `reason` = the AI error code and, for provider failures, `detail` (admin-only, sanitized, may be null): `ai_disabled` 503 (AI switched off in settings); `provider_not_configured`, `provider_rejected`, `provider_model_not_found`, `provider_blocked` 422; `provider_rate_limited` 503; `provider_timeout`, `provider_unavailable`, `provider_connection_failed`, `provider_error`, `invalid_output` 502. 429 `rate_limited` from the throttle. AI usage is not counted in `ai_usage_counters` (admin content, not a per-student feature).

## Notes (VT-1, DRAFT)
- Throttle added: `vocab-write` 60/min per user. Audit actions: `vocab_word.created/updated/deleted`, `vocab_topic.words_replaced`.
- Seeder (not in `DatabaseSeeder`): `VocabularySeeder` loads `database/seeders/data/ielts_vocabulary.json` (100 topics, 3 levels, 3090 words; at least 10 words per level per topic): topics and one deck per level always, words only for a topic that is new, so a second run keeps what admins changed. More words for loaded topics come from a migration that calls `VocabularySeeder::extend()` once (first: `2026_12_29_100000`, 90 words for Education and Work). To add a topic, a developer adds it to the JSON with `name_vi` (the first twelve take theirs from `NAMES_VI`); its `id` must be the slug of its station picture. On a loaded database a migration calls `VocabularySeeder::addTopics()` once (`2027_01_02_100000`: topics 13-22, 300 words; `2027_01_02_100100`: topics 23-100, 2340 words); it skips topics that exist and words already in another topic. The JSON is the portable package: on a new server, `php artisan migrate` then `php artisan db:seed --class=VocabularySeeder`.
- Not in VT-1: audio endpoints, review/SRS endpoints, saving from exam results, linking a custom word to a matching bank word (VOC-26 offer).

# Vocabulary Track VT-2 (DRAFT): SRS flashcards, daily review, progress

Aligned with `docs/features/vocabulary-learning.md` (VOC-10..15, 40..47, 60 basics) and `docs/architecture/VOCABULARY_ARCHITECTURE.md` section 2; both are DRAFT, so this section is DRAFT too. All additive, same middleware group as VT-1 (`auth:sanctum`, `account.active`, `onboarded`, `Cache-Control: no-store, private`), owner-scoped. Scheduler: Leitner, 5 boxes, intervals from `config/vocabulary.php` `srs.intervals` (default 1, 2, 4, 8, 16 days). Every "day" (`due_on`, `day_key`, daily caps) is a local date in `vocabulary.timezone` (default `exam.quota_timezone`, `Asia/Ho_Chi_Minh`). The client never sends scheduler state and has no scheduler copy.

## Learner: review queue
`GET /vocabulary/review/queue?limit=&offset=` (`limit` 1..50, default 30 = `daily.review_batch`; `offset` >= 0, default 0). No server session: the queue is rebuilt on each call, so after answering a batch call it again with `offset=0` to continue (answered cards leave the due list; AGAIN cards are due tomorrow). Order: due reviews (`suspended = 0`, `due_on <= today`) by `due_on`, then deterministic topic interleave (`id % 3`) and `box`, `id` within one `due_on`; then new cards (state NEW, by `id`) up to the day's allowance. Response:
```json
{ "data": [ { "user_word_id": "ULID", "kind": "bank|custom", "term": "curriculum", "pos": "noun|null", "is_new": false, "state": "LEARNING",
    "box": 1, "due_on": "2026-12-08|null", "leech": false, "ipa": "string|null (learner accent: en-US gives ipa_us, else ipa_uk)",
    "meaning": "custom words: own meaning, else null", "example": "custom words only", "note": "...|null", "context_sentence": "...|null",
    "word_available": true,
    "senses": [ { "definition_en": "", "meaning_vi": "", "example_en": "", "example_vi": "" } ] } ],
  "meta": { "counts": { "due": 0, "new_available": 0, "new_today": 0, "reviewed_today": 0, "goal": 10 },
            "has_more": false, "next_offset": null, "accent": "en-GB", "show_vi": true } }
```
`senses` is empty for custom words and for bank words that are no longer PUBLISHED (`word_available` false). `goal` = `daily_new_cards` (VOC-12 daily target; no separate goal field or migration). `new_today` = SRS log rows of today with `box_before = 0`; `new_available` = new cards still startable today (allowance left, bounded by existing NEW cards). `due` counts all due reviews, not only the batch.

## Learner: submit reviews
`POST /vocabulary/reviews` (throttle `vocab-review` 120/min per user, in addition to the global limit). Body:
```json
{ "events": [ { "client_event_id": "ULID (26)", "user_word_id": "ULID", "rating": "AGAIN|HARD|GOOD|EASY",
                "client_reviewed_at": "ISO 8601|null", "latency_ms": 0 } ] }
```
`events` 1..100 (422 `errors.events` otherwise); structural errors (bad ULID, rating, negative `latency_ms` up to 3600000) are 422 on `events.N.field` and nothing is applied. Events are applied in order, one transaction each; the log `vocab_reviews` is append-only. Response 200 (always, even when some events are rejected):
```json
{ "data": [ { "client_event_id": "...", "user_word_id": "...", "ok": true, "box": 2, "due_on": "2026-12-10",
              "state": "LEARNING", "leech": false, "duplicate": false },
            { "client_event_id": "...", "user_word_id": "...", "ok": false, "error": { "reason": "unknown_word", "message": "..." } } ],
  "meta": { "counts": { "due": 0, "new_available": 0, "new_today": 0, "reviewed_today": 0, "goal": 10 } } }
```
- Idempotency: a repeated `(user, client_event_id)` returns the stored result (`duplicate: true`, `box` and `due_on` from the log, `state` and `leech` current) and is never re-applied, whatever the payload says.
- Rejection reasons (per event): `unknown_word` (unknown, another user's, or removed word; the same answer for all three, so existence is never leaked), `event_failed` (storage failure, retry).
- On FREE at zero hearts, every event (any rating, not only `AGAIN`) is returned within its event as `{ "ok": false, "error": { "reason": "hearts_exhausted", "message": "...", "hearts": { ...current daily quota... } } }`. It is not persisted and does not fail other events in the batch; later events are independently rejected; replays of already stored events still return the stored result. PLUS/PREMIUM remain unlimited. The day charged is based on server receipt time, not `client_reviewed_at`.
- Effective time: `client_reviewed_at` is used when within `[now - 72h, now + 2min]` and not earlier than the word's `last_reviewed_at`; otherwise `max(server time, last_reviewed_at)`. The effective time decides `day_key` and `due_on` (local day + interval). Raw client time is kept in the log.
- Transitions for rating on box `b` (new card `b = 0`): AGAIN to box 1 (`lapses++` unless a failure already happened on the same local day; `consecutive_correct = 0`), HARD `max(b, 1)`, GOOD `min(b + 1, 5)`, EASY `min(b + 2, 5)`. State: box 1-2 LEARNING, 3-5 REVIEWING, MASTERED at box 5 with `consecutive_correct >= 2`. Leech: set when a new lapse brings `lapses >= 5` (once per failure episode, never auto-suspends); cleared by 3 consecutive GOOD/EASY.
- VT-2 accepts `source = SRS` only (applied). Suspended words may still be reviewed (offline replay) but never appear in the queue.

## Learner: my words additions
`POST /vocabulary/practice-results` (auth, throttle `vocab-write`) body `{ results: [{ client_event_id (ULID), user_word_id | word_id, correct (boolean) }] }` (1..100): the outcome of each word at the end of a deck-style practice round; a deck word the learner has not saved is sent as `word_id` (bank word id). Every answered word earns `xp.review_card` XP and `review` quest progress, once per `client_event_id`; a `word_id` entry changes nothing else. A word that needs review and was answered right is rescheduled as a GOOD review (learned again); a missed word is rescheduled as AGAIN and set due today (needs review); a right answer for a word that is not due changes nothing. Unknown or foreign words are skipped; a replayed `client_event_id` is a no-op. No heart is charged (each wrong answer already spent one through `practice-misses`). Returns `{ data: { due } }`, the number of words that need review afterwards. Each applied result is logged in `vocab_reviews` with `source` `PRACTICE`.

`PATCH /vocabulary/my-words/{id}` also accepts `suspended` (boolean; suspend/unsuspend, allowed for bank words too) and `leech: false` (un-flag a difficult word, VOC-15; `true` is 422, only the scheduler sets it). `UserWord.leech` and `suspended` were already readable; `GET /vocabulary/my-words` already filters by `state` and returns `counts.leech`.

## Learner: progress
`GET /vocabulary/progress` ->
```json
{ "data": { "timezone": "Asia/Ho_Chi_Minh", "today": "2026-12-08",
  "words": { "NEW": 0, "LEARNING": 0, "REVIEWING": 0, "MASTERED": 0, "total": 0, "leech": 0, "suspended": 0 },
  "due_today": 0,
  "goal": { "daily_new_cards": 10, "new_today": 0, "reviewed_today": 0, "met_today": false },
  "streak": { "current": 0, "longest": 0, "freezes_available": 0 },
  "xp": { "xp_total": 0, "level": 1, "xp_to_next": 100, "today": 0 },
  "last_14_days": [ { "date": "2026-11-25", "reviews": 0, "accuracy": null } ],
  "accuracy_14d": null,
  "forecast_7d": [ { "date": "2026-12-08", "due": 0 } ] } }
```
`goal.met_today` is true when `new_today >= daily_new_cards`, or when no new card is left to start and something was reviewed today. `accuracy` = (GOOD + EASY) / reviews (4 decimals, `null` without reviews); `last_14_days` has 14 zero-filled entries ending today; `forecast_7d` has 7 entries starting today, where today includes overdue cards and suspended words are excluded. `streak` is the shared streak from `ProgressService::streak()` (same object as `GET /progress/summary` `study.streak`; since VT-3 it also counts days with a met daily goal and has `freezes_available`). VT-3 adds `xp` (`xp_total`, `level`, `xp_to_next` = XP missing for the next level, null at the top level, and `today` = XP earned today).

## Dashboard
`GET /account/overview` gains an additive `data.vocabulary`: `{ due_today, new, learning, reviewing, mastered, total }` (word counts by state; `learning` = LEARNING, `reviewing` = REVIEWING). It feeds the dashboard vocabulary block.

## Notes (VT-2, DRAFT)
- Throttle added: `vocab-review` 120/min per user. Config added in `config/vocabulary.php`: `timezone`, `srs.*`, `daily.*` (`new_per_day_choices` now also drives the `daily_new_cards` validation of `PUT /vocabulary/settings`, same values 5, 10, 15, 20).
- No schema change. Learner vocabulary and ratings are not logged.
- Not in VT-2: GAME/LESSON_TEST events, deck-filtered queue, a reset-progress endpoint (not required by VOC-15). XP and the combined streak arrived in VT-3.

# Vocabulary Track VT-3 (DRAFT): games, XP, shared streak

Aligned with `docs/features/vocabulary-learning.md` (GAM-01, 02, 04, 05, 10..14, 20..23) and `docs/architecture/VOCABULARY_ARCHITECTURE.md` (1.5, 6, 8); both DRAFT, so this section is DRAFT. Same middleware group as VT-1/VT-2 (`auth:sanctum`, `account.active`, `onboarded`, `Cache-Control: no-store, private`), owner-scoped: another learner's session is 404. Not built (Later): badges/quests (GAM-24), leaderboard (GAM-25), Quick Test (VOC-43, see Notes). All numbers below are ASSUMPTIONS in `config/vocabulary.php` for the PO.

## Learner: start a game
`POST /vocabulary/games` (throttle `vocab-write` 60/min). Body: `game` (`MULTIPLE_CHOICE|MATCH_PAIRS|TYPE_WORD|CLOZE`), `source_kind` (`DECK|TOPIC|MY_WORDS`), `source_ref` (required for `DECK`: deck public id, own deck or PUBLISHED system deck; for `TOPIC`: topic slug; ignored for `MY_WORDS`), optional `difficulty` (`EASY|NORMAL|HARD`, default `NORMAL`), optional `round_count` (1..20; default 10, `MATCH_PAIRS` default 5 boards, max 10). The server draws a random `seed` and builds the rounds; the same seed always gives the same rounds. A word needs a meaning (bank: the first sense's English definition, else the Vietnamese meaning; custom: its own meaning); suspended words and unpublished bank words are skipped; words are de-duplicated by term + part of speech. Response 201:
```json
{ "data": { "id": "ULID", "game": "MULTIPLE_CHOICE", "difficulty": "NORMAL", "source_kind": "MY_WORDS", "source_ref": null,
  "status": "ACTIVE", "round_count": 10, "started_at": "ISO", "expires_at": "ISO", "finished_at": null,
  "rounds": [ { "position": 1, "kind": "CHOICE", "direction": "WORD_TO_MEANING|MEANING_TO_WORD|CLOZE", "prompt": "...", "pos": "noun|null",
                "options": ["...", "...", "...", "..."], "answered": false } ] } }
```
Round kinds (the answer key is NEVER in this response): `CHOICE` (multiple choice and cloze; 4 options; distractors come from the same part of speech and topic where possible, then other words of the source, then PUBLISHED bank words; EASY asks word -> meaning only, the other levels mix both directions; cloze blanks every whole-word occurrence of the headword in an example, words without such an example are skipped, no inflection matching); `TYPE` (`prompt` = the meaning with the headword masked as `_____`, `pos`, `hint`: EASY `{ first_letter, length }`, else null); `MATCH` (`left`: 6 terms, `right`: 6 meanings in another order; tiles are identified by their index). `round_count` is capped by the number of usable words (one round per word; a match board never repeats a word). Positions are 1-based.
Errors: 422 `not_enough_words` (fewer than `games.min_words` = 6 usable words for this game and source, `MATCH_PAIRS` at least 6 distinct meanings; extra top-level keys `minimum`, `available`; nothing is created); 404 unknown topic, or a deck that is not visible to the learner; 422 validation. Session start is not heart-charged and is available at zero balance.

## Learner: answer a round
`POST /vocabulary/games/{id}/answer` (throttle `vocab-game` 90/min per user; the global limit does not apply). Body `{ "position": 1, "response": ..., "response_ms": 1200 }` (`response_ms` optional, 0..3600000, stored only; no speed bonus exists). `response` by round kind: `CHOICE` an option index `0..3` (integer); `TYPE` a string up to 120 chars; `MATCH` a list of 6 integers, for each left tile (by index) the chosen right tile index. An accepted incorrect answer spends one heart (an incorrect Match Pairs board is one answer event, regardless of missed pairs); at zero, 403 `hearts_exhausted` with `hearts` quota metadata and the answer is not stored. Correct answers and duplicate re-sends do not spend a heart. Session start is always available. Response 200, the key is revealed only now and only for this round:
```json
{ "data": { "position": 1, "correct": true, "correct_answer": { "index": 2, "text": "..." }, "explanation": "example sentence|null",
            "pairs_correct": null, "duplicate": false } }
```
`correct_answer` is `{ index, text }` (CHOICE), `{ text }` (TYPE) or `{ pairs: [rightIndexForEachLeft...] }` (MATCH, with `pairs_correct` 0..6; a board is correct only when all pairs are). Typed answers compare by the shared normaliser (case, spacing, edge punctuation ignored; no typo tolerance because the spec defines none). A round can be answered once: a re-send (any `response`) returns the stored result with `duplicate: true` and changes nothing, also after the session ended. Rounds may be answered in any order. Errors: 422 `unknown_round` (no such position), 422 `invalid_response` (not stored), 409 `session_expired` (the session passed `expires_at`, it is now `ABANDONED`), 409 `session_finished`, 404 foreign or unknown session.

## Learner: finish
`POST /vocabulary/games/{id}/finish` (throttle `vocab-write`). No body; the client never sends a score. The server scores from the stored responses (unanswered rounds count as not correct and do not touch counters), sets `FINISHED`, awards XP once (ledger key `game:{id}`) and increments `user_words.times_correct` / `times_wrong` of the learner's saved words (per word; a match board counts each pair). Games never change `box`, `due_on` or `state`, and write no `vocab_reviews` rows (games feed XP only, PO decision #5). Response 200:
```json
{ "data": { "id": "ULID", "game": "...", "difficulty": "...", "source_kind": "...", "source_ref": null, "status": "FINISHED", "round_count": 10,
  "started_at": "ISO", "expires_at": "ISO", "finished_at": "ISO", "answered": 10, "correct_count": 8, "accuracy": 0.8,
  "score": 80, "duration_ms": 123456, "xp_awarded": 21, "xp": { "xp_total": 21, "level": 1, "xp_to_next": 79 },
  "missed": [ { "position": 4, "term": "curriculum" } ] } }
```
`accuracy` = correct / `round_count` (4 decimals); `score` = correct rounds * `games.points_per_correct` (10), no penalty; `duration_ms` = finish time - `started_at`. Repeating the call returns the same summary and pays nothing. Finishing an `ABANDONED` session is 409 `session_expired`. XP: `game_round_correct` (2) per correct round + `game_completion_bonus` (5) when every round was answered, limited by the daily game cap; `xp_awarded` is what was actually granted.

## Learner: read and list
`GET /vocabulary/games/{id}`: the session as in "start" (status of any kind); rounds that were answered also carry `result` (same object as the answer response). A not yet answered round never shows its key. `GET /vocabulary/games?page=&per_page=` (default 15, max 50): newest first, own sessions of every status, `{data, links, meta}`; a row has `id, game, difficulty, source_kind, source_ref, status, round_count, correct_count, accuracy, score, duration_ms, xp_awarded, started_at, finished_at` (no rounds, no keys; `correct_count`, `accuracy`, `score` are null until finished).

## Sessions expire
An `ACTIVE` session has `expires_at` = start + `games.session_ttl_minutes` (60). Answer, finish and show check it lazily and mark the session `ABANDONED` (no XP); the scheduled command `games:expire` (every 5 minutes) sweeps the rest. Access never depends on the command.

**Practice-area additions (2026-12-14, additive).**
- `source_kind` also accepts `REVIEW`: the learner's own words that need review now (not suspended, due day reached); `source_ref` is ignored. Fewer than the minimum usable words gives 422 `not_enough_words` as before.
- `POST /vocabulary/games/{id}/answer` accepts `"skipped": true` instead of `response`: the round counts as wrong (a heart is spent, the answer is revealed, stored response is `null`). Without `skipped`, `response` is still required (422).
- `POST /vocabulary/games/{id}/finish`: after scoring, the learner's own words that were answered wrong are set due today and the right ones may leave review (same rules as `POST /vocabulary/practice-results`, source `PRACTICE`, no heart); this is the exception to "games write no `vocab_reviews` rows". The summary also has `avg_response_ms` (mean `response_ms` of answered rounds, null if none) and `best_streak` (longest run of right rounds in position order).
- `GET /vocabulary/games/stats`: one row per game type, own finished sessions only: `{ game, sessions, best_score_pct, avg_score_pct_30d, last_score_pct, last_played_at }` (score % = correct / `round_count`; null when never played).

## Learner: gamification
`GET /vocabulary/gamification` ->
```json
{ "data": { "xp_total": 0, "level": 1, "xp_to_next": 100,
  "today": { "date": "2026-12-08", "xp": 0, "reviews": 0, "game_rounds": 0, "goal_met": false },
  "streak": { "current": 0, "longest": 0, "freezes_available": 0 },
  "games": { "plan": "FREE", "games_per_day": null, "used_today": 0, "remaining": null, "resets_at": "ISO" } } }
```
Level L starts at `xp.level_step * (L - 1) * L / 2` XP (100, 300, 600, 1000, ...; max level 50); XP and level never go down. `today` is the learner-local day (`vocabulary.timezone`). `goal_met` is the VT-2 daily goal rule (the single definition: `goal.met_today` of `GET /vocabulary/progress`), stored once met and never reverted that day. `games.games_per_day` and `remaining` are null for every plan; session starts have no daily cap. `streak`: see `GET /progress/summary`.

## XP rules (ASSUMPTIONS, `config/vocabulary.php` `xp.*`)
Append-only ledger `xp_ledger`, unique `(user_id, dedupe_key)`, delta always > 0, written in the same transaction as the event that earns it: an SRS review card +1 (`review:{client_event_id}`, inside the review transaction, so a replayed review never pays twice), a game finish (`game:{id}`), the daily goal bonus +10 once per local day when the goal is first met (`goal:{date}`, event type `DAILY_GOAL`, added to the enum, no schema change). XP has no daily limit. `daily_activity` counts `reviews`, `game_rounds`, `xp`, `goal_met` per local day. The streak counts a day only when `goal_met` (the VT-2 rule: a game-only day does not extend it; GAM-21 lists a game round as a possible goal, which is a PO decision to revisit).

## Heart restoration: practice to restore (DRAFT, user-approved 2026-12-15, not APPROVED)
A restore session is an ordinary game session (`POST /vocabulary/games`, same answer/finish/read endpoints, same game pages) with `purpose: "HEART_RESTORE"`, built from the learner's own mistakes. FREE only; PLUS/PREMIUM never run out.

`POST /vocabulary/games` additionally accepts `"restore": true` (boolean, default false). With `restore: true`: `source_kind`, `source_ref` and `round_count` are ignored (source is `MISTAKES`, rounds = `hearts.restore.items` = 8, fewer when the learner has fewer usable mistake words, never fewer than `min_mistakes` = 4); `game` is optional (`MULTIPLE_CHOICE|TYPE_WORD|CLOZE`; `MATCH_PAIRS` is 422 with restore) and when omitted the server picks one at random among the types that can run on the mistake pool; `difficulty` optional. Body example: `{ "restore": true }`. Same throttle as other game starts (`vocab-write`).
- Response 201 (new session) or 200 (the learner already has an ACTIVE unexpired restore session; it is returned as is, HRT-06): the usual session payload (see "Learner: start a game") plus `purpose: "HEART_RESTORE"`, `need_correct` (int: ceil(round_count x 80%), 7 for 8 rounds) and `restore: true`. Expiry `expires_at` = start + 30 minutes (`hearts.restore.session_minutes`); after it the session is ABANDONED (lazy), answers and finish are 409 `session_expired` and nothing is awarded.
- Ordinary sessions return `purpose: "NORMAL"`, `need_correct: null` and no `restore` key. `GET /vocabulary/games/{id}` and the history rows carry `purpose` (history rows do not carry `need_correct`).
- Mistake pool (`source_kind: "MISTAKES"`, also usable by a normal game start, which then follows the normal heart rules): distinct words whose latest applied review rating is `AGAIN`, and words answered wrong in the learner's game rounds; the newest 200 of each are candidates and the session seed picks a random subset (not most-recent-first). Known limit: spelling-lab mistakes are not used (they need audio), and lapses>0 alone does not make a word a mistake once a later review was not AGAIN.
- Hearts: creating, answering and skipping a restore session NEVER check or spend hearts (works at zero hearts). Ordinary sessions are unchanged.
- Errors on `POST /vocabulary/games` with `restore: true`: 403 `not_applicable` (PLUS/PREMIUM); 422 `not_needed` (hearts are full; extra `hearts`); 422 `restore_cap_reached` (extra `restored_today`, `restore_cap`); 422 `no_mistakes` (fewer than `min_mistakes` usable words, extra `minimum`); 422 validation.
- `POST /vocabulary/games/{id}/answer` is unchanged for the learner (position/response/skipped, idempotent on position), except that wrong answers spend no heart for a restore session. Another user's session is 404.
- `POST /vocabulary/games/{id}/finish` for a restore session grades the stored answers (unanswered = wrong), sets FINISHED and awards at most once +1 heart when `correct_count >= need_correct` AND `restored_today < restore_cap` AND hearts are below the limit (in one transaction under the user row lock; regeneration earned so far is written first, `restored + regen` never exceeds `used`). No XP, quest progress, badge progress, daily activity or leaderboard points; word counters and SRS state are not touched (HRT-09). The summary has no `xp` / `xp_awarded`. Response 200, idempotent (a second call returns the stored result, awards nothing; `hearts` is the current balance):
```json
{ "data": { "restore": { "passed": true, "hearts_awarded": 1, "need_correct": 7,
                          "hearts": { "daily_limit": 5, "used_today": 5, "remaining": 1, "resets_at": "ISO", "timezone": "Asia/Ho_Chi_Minh",
                                      "next_heart_at": "ISO|null", "regen_minutes": 60,
                                      "restore": { "eligible": true, "restored_today": 1, "restore_cap": 3, "items": 8, "need_correct": 7 } } },
            "id": "ULID", "game": "MULTIPLE_CHOICE", "difficulty": "NORMAL", "source_kind": "MISTAKES", "source_ref": null, "status": "FINISHED",
            "round_count": 8, "started_at": "ISO", "expires_at": "ISO", "finished_at": "ISO", "purpose": "HEART_RESTORE", "need_correct": 7,
            "answered": 8, "correct_count": 7, "accuracy": 0.875, "score": 70, "duration_ms": 123456, "avg_response_ms": 1200, "best_streak": 5,
            "missed": [ { "position": 4, "term": "curriculum" } ] } }
```
- Restore sessions are excluded from game stats, the badge `games` metric, the `game_types` quest measure and `gamification.games.used_today`.

## Session limits and hearts
Game session starts are not limited by plan; they are refused with 403 `hearts_exhausted` only when a FREE learner has no hearts left (ADR-020). `GET /vocabulary/gamification.games` retains `games_per_day`, `used_today`, `remaining`, and `resets_at` for compatibility; `games_per_day` and `remaining` are null for every plan, while `used_today` is informational only. Shared heart behavior is specified under `GET /api/v1/me/plan`.

## Notes (VT-3, DRAFT)
- Throttle added: `vocab-game` 90/min per user (answers only). New command `games:expire` (scheduled every 5 minutes). No schema change; enum case `XpEventType::DAILY_GOAL` added.
- Quick Test (VOC-43) is not built: it needs a two-phase (choice, then typed) session that the `game_sessions.game` values do not model without a new value or a flag; deferred to VT-5 (PO/database decision).
- Games are not logged in `vocab_reviews` (counters and XP only); VOC-61 analytics can read `game_rounds`.
- Cloze matches the headword only as a whole word (no inflections); typed answers have no typo tolerance.

# Vocabulary Track VT-4 (DRAFT): Listening Spelling and Numbers Lab

Aligned with `docs/features/vocabulary-learning.md` (SPL-01..04, 10..15, 20, 21, 30, 40, 50..53) and `docs/architecture/VOCABULARY_ARCHITECTURE.md` (1.6, 3, 4, 5); both DRAFT, so this section is DRAFT. Same middleware group as VT-3 (`auth:sanctum`, `account.active`, `onboarded`, `Cache-Control: no-store, private`), owner-scoped: another learner's session is 404. All numbers are ASSUMPTIONS in `config/vocabulary.php` (`lab.*`, `xp.lab_*`, `plans.*.lab_sessions_per_day`). Paths are under `/api/v1/vocabulary/spelling`.

## Audio, the script and the key-leak limitation
No external TTS and no clip bank exist yet: the client speaks with browser speech synthesis. The server therefore sends a typed `script` (architecture 3.4) and a ready-to-speak `utterances` list, so the client holds no spoken-form logic (letter names such as `ay`, `bee`, `zed`/`zee`, `double seven`, `oh` vs `zero` follow the accent, all in `App\Services\Spelling\SpokenForms`).
- `script`: `{ "v": 1, "locale": "en-GB|en-AU|en-US", "tokens": [ ... ] }`. Tokens: `{t:"say", phrase}` (curated carrier id, e.g. `carrier.phone`, `correction.sorry`, `filler.um`), `{t:"spell", value, group, double, gap}` (letters; `double` means "double L" in UK/AU, US repeats the letter), `{t:"word", value, spoken?}` (a whole name/word; `spoken` is the pool's spoken hint), `{t:"digits", value, groups, zero:"oh"|"zero", multiples, gap}` (`multiples` = "double/triple" in UK/AU), `{t:"number", value, form:"cardinal"}` (e.g. "fifteen"), `{t:"pause", ms}`. `gap` is the pause in ms after each spoken letter/digit (the gap between digit groups is `lab.group_gap_factor` times it). Any token may later carry an optional `clip` id for recorded audio; clients must ignore unknown keys. The format is versioned by `v`.
- `utterances`: `[ { "text": "double seven", "pause_ms": 380 }, ... ]`. Plain strings, one per letter/digit/word, each followed by the pause hint (ms). Speed control (SPL-12) is the client scaling `pause_ms`; the browser starts playback only after a user tap (SPL-53).
- **Key derivability (known limitation).** Under synthesis the text to speak is the answer: the `script` and `utterances` of a TRAINING item contain the letters/digits to type (a self-correction item also contains the wrong value), so the key is derivable from the response before the item is answered. TRAINING accepts this (anti-cheating is not a goal there). SIMULATION (the real-test form simulation, SPL-40) promises an unseen key, which needs recorded clips, so it is marked experimental and NOT released: `vocabulary.lab.simulation_enabled` defaults to `false`, and while it is off a request with `mode: "SIMULATION"` is 422 `reason: not_available`. Every session response carries `audio: { "kind": "synth" }`; when clips exist the kind and the script contents change and the flag can be turned on.
- The `answer_key` (canonical value, accepted variants, distractors) never appears in a response; the expected value is revealed only as the result of that item (TRAINING) or after the session is submitted (SIMULATION).

## Learner: start a session
`POST /vocabulary/spelling/sessions` (throttle `spell-write` 30/min per user). Body: `category` (`ALPHABET|NAME|PHONE|ADDRESS`), `level` (1..5), `accent` (`en-GB|en-AU|en-US`), optional `item_count` (5..20, default 10), optional `mode` (`TRAINING` default; `SIMULATION` see above). The server draws a `seed` and builds the items (same seed, same items; `generator_version` is stored). Response 201:
```json
{ "data": { "id": "ULID", "mode": "TRAINING", "category": "PHONE", "level": 2, "accent": "en-GB", "status": "ACTIVE", "item_count": 10,
  "correct_count": null, "score_pct": null, "audio": { "kind": "synth" }, "started_at": "ISO", "expires_at": "ISO", "submitted_at": null,
  "items": [ { "position": 1, "category": "PHONE", "label": "Phone number", "input_hint": "digits", "max_plays": null,
               "script": { "v": 1, "locale": "en-GB", "tokens": [] }, "utterances": [ { "text": "oh", "pause_ms": 800 } ], "answered": false } ] } }
```
`input_hint`: `letters` (ALPHABET), `text` (names, streets, towns), `digits` (phone, house number, AU/US postcodes), `alphanumeric` (UK postcode). `label` is the form field name ("Surname", "Postcode"). `max_plays` is null in TRAINING (unlimited); SIMULATION uses `lab.simulation_plays` (SPL-11). Categories and the difficulty ladder (levels 1..5, config `lab.*`; level 1 = slow letter by letter, level 5 = natural pace):
- `ALPHABET`: a run of 3..6 letters; level 1 avoids confusable letters, level 3+ includes confusable pairs/triples (A/E/I, B/D/P/T/V, F/S, M/N, G/J, C/S/Z), level 4+ may double a letter. Z is `zed` (GB/AU) or `zee` (US).
- `NAME`: a first name or surname (levels 1-2, name spoken then spelled), first name and surname (level 3+, carrier phrases). UK/AU say "double L", US repeats the letter. Level 1 has no doubled letters.
- `PHONE`: UK/AU/US formats with grouping, "double/triple" (level 2+, UK/AU), "oh" (GB) or "zero" (AU/US; GB/AU may vary at level 4+). Only numbers inside ranges reserved for fiction are generated (Ofcom drama ranges, ACMA fictional landlines and listed mobiles, US 555-01xx); the generator refuses any format that could leave them. The ranges must be re-verified before launch (SPL-50).
- `ADDRESS`: one form field per item: `house` number (digits at levels 1-2, number words such as "fifteen" from level 3), `street`, `town`, `postcode` (UK letters and digits, AU 4 digits, US ZIP / ZIP+4).
- Level 4+: a share (`lab.filler_pct`) of items starts with a filler ("um"). Level 5: a share (`lab.correction_pct`) of PHONE and ADDRESS house-number items has a self-correction ("fifteen ... sorry, that's fifty"); the key is the corrected value and the wrong one is only a distractor, which feedback names (`distractor_taken`).
Errors: 422 `not_available` (SIMULATION while disabled, or a pool that cannot supply the category for this accent/level, nothing is created); 422 validation. Session start is not heart-charged, but a FREE learner with zero hearts is refused with 403 `hearts_exhausted` (ADR-020); a stored answer re-sent at zero balance still returns its result.

## Learner: answer an item
`POST /vocabulary/spelling/sessions/{id}/answer` (throttle `spell-answer` 90/min per user; the global limit does not apply). Body `{ "position": 1, "answer": "...", "plays": 2, "response_ms": 4200 }`: `answer` is required (may be an empty string), at most 120 characters; `plays` (0..50) and `response_ms` (0..3600000) are optional and stored only (plays beyond `max_plays` is a soft analytics flag, not an error). An incorrect answer spends one heart; at zero, 403 `hearts_exhausted` with `hearts` quota metadata and the answer is not stored. Correct answers and duplicate re-sends do not spend a heart. (If SIMULATION is enabled, this applies to the internally scored answer even though feedback remains hidden until submit.) TRAINING response 200:
```json
{ "data": { "position": 1, "recorded": true, "correct": false, "expected": "07700 900123",
  "diff": [ { "op": "match|sub|ins|del", "expected": "D", "actual": "T", "pos": 1 } ],
  "error_tags": [ { "tag": "letter_swap", "expected": "D", "actual": "T" } ],
  "explanation": "Position 2: you typed T, the answer has D.", "duplicate": false } }
```
Scoring is ALL-OR-NOTHING per item (like the real test): one wrong character is a wrong item. `diff` is a per-character alignment (Levenshtein with backtrace, upper case, `pos` = 0-based index in the expected text; for `ins` the index it was inserted before) and, like `error_tags` and `explanation`, is feedback only. Rules (`SpellingAnswerChecker`, applied after the shared `AnswerNormalizer`, whose exam behaviour is unchanged): case, leading/trailing spaces and edge punctuation ignored; typographic hyphens/apostrophes unified; characters the item's key ignores are removed (names, streets, towns, house numbers, postcodes: spaces; postcodes/ZIP also hyphens; phone numbers: spaces, hyphens, brackets; letters: spaces, hyphens, commas); explicit accepted variants (for example a name without its hyphen) are accepted; digit items take digits only, so the letter `O` for 0 and spelled-out digits are wrong (tags `letter_o_for_zero` with the hint "Type the digit 0, not the letter O.", `letter_in_digit_field`). `lab.lenient_zero_max_level` (default 0 = off) can accept the letter `O` for 0 in digit fields up to that level (beginner leniency, a PO decision). Error tags: `letter_swap`, `digit_swap`, `letter_digit_mix` (each `{tag, expected, actual}`), `transposed` (`{tag, at, chars}`), `missing_double` (`{tag, letter}`), `distractor_taken`, `wrong_grouping` (only for a key with `strict_groups`, which the generators do not set, so not emitted yet), `letter_in_digit_field`, `letter_o_for_zero`.
An item is answered once: a re-send (any `answer`) returns the stored result with `duplicate: true` and changes nothing, also after the session ended. In SIMULATION the response is only `{ position, recorded: true, duplicate }` (no result before submit). Errors: 422 `unknown_item` (no such position), 422 validation, 409 `session_expired`, 409 `session_finished` (a new answer after finish), 404 foreign or unknown session.

## Learner: finish
`POST /vocabulary/spelling/sessions/{id}/finish` (throttle `spell-write`). No body; the client never sends a score. The server scores from the stored answers (unanswered items are wrong), sets `SUBMITTED`, logs the confusions, updates the summary tables and awards XP once (ledger key `lab:{id}`). Response 200 (the session head as in "start", without `items`, plus):
```json
{ "data": { "id": "ULID", "status": "SUBMITTED", "item_count": 10, "correct_count": 7, "score_pct": 70, "answered": 9,
  "per_category": [ { "category": "PHONE", "total": 10, "correct": 7, "pct": 70 } ],
  "confusions": [ { "kind": "LETTER", "expected": "D", "actual": "T", "count": 2 } ],
  "xp_awarded": 19, "xp": { "xp_total": 19, "level": 1, "xp_to_next": 81 },
  "results": [ { "position": 1, "answered": true, "correct": true, "expected": "07700 900123", "given": "07700900123", "diff": [], "error_tags": [], "explanation": null } ] } }
```
`score_pct` = round(correct / `item_count` * 100). `confusions` = this session's top 5 (expected, actual) pairs (`actual` null = the character was missed). Confusions are logged only for answered wrong items, from `sub` and `del` ops (kind `LETTER` or `DIGIT`) plus `STRUCTURE` rows (`double`, `order`, `grouping`); the log keeps (expected, actual) pairs, not the typed answer; `spell_confusion_stats` is incremented in the same transaction and `spell_levels` is updated: `recent_pct` = share correct among the learner's last `lab.level_window` (10) answered items of the category, and when the learner practised at their tracked level with a full window, the level moves up at >= `level_up_pct` (80) or down below `level_down_pct` (50), within 1..5. Repeating the call returns the same summary and pays/logs nothing again. `xp_awarded` = `xp.lab_item_correct` (2) per correct item + `xp.lab_completion_bonus` (5) when every item was answered (event type `LAB_SESSION`, no daily limit); it also increments `daily_activity.lab_sessions`. Finishing an `EXPIRED` session is 409 `session_expired`.

## Learner: read, list, weak spots
`GET /vocabulary/spelling/sessions/{id}`: the session as in "start" (status of any kind). In TRAINING an answered item also carries `result` (same object as the answer response); in SIMULATION `result` appears only once the session is `SUBMITTED`. An unanswered item never shows a key. `GET /vocabulary/spelling/sessions?page=&per_page=` (default 15, max 50): newest first, own sessions of every status; a row has `id, mode, category, level, accent, status, item_count, correct_count, score_pct, started_at, submitted_at` (no items).
`GET /vocabulary/spelling/weak-spots` -> `{ "data": { "pairs": [ { "kind": "LETTER", "expected": "D", "actual": "T", "count": 4, "last_at": "ISO" } ], "levels": [ { "category": "PHONE", "level": 3, "recent_pct": 82 } ] } }`. `pairs` = the learner's most frequent confusions (top `lab.weak_spots_limit` = 10, `actual` null = missed; `kind` `LETTER|DIGIT|STRUCTURE`), `levels` = tracked level per category. VT-5 adds `suggested` (see "Vocabulary Track VT-5").

## Sessions expire
An `ACTIVE` session has `expires_at` = start + `lab.session_ttl_minutes` (60). Answer, finish and show check it lazily and mark the session `EXPIRED` (no XP); the scheduled command `spell:expire` (every 5 minutes) sweeps the rest. Access never depends on the command.

## Session limits and gamification
Lab session starts are not limited by plan; a FREE learner with zero hearts is refused with 403 `hearts_exhausted` (ADR-020). `GET /vocabulary/gamification.lab` retains `lab_sessions_per_day`, `used_today`, `remaining`, and `resets_at` for compatibility; `lab_sessions_per_day` and `remaining` are null for every plan, while `used_today` is informational only. `today.lab_sessions` and `today.caps.lab { earned, cap }` remain unchanged. Shared heart behavior is specified under `GET /api/v1/me/plan`.

## Admin: pools (auth + ADMIN, writes throttle `admin-write`, all writes audited)
Frontend admin UI is NOT built in VT-4; these are API only. Pools live in `spell_pool_entries`; entries are disabled, never deleted. `GET /admin/vocabulary/spell-pool?category=&enabled=&q=&page=&per_page=` (ordered by category, value; `{data, links, meta}`), `POST /admin/vocabulary/spell-pool`, `PUT|PATCH /admin/vocabulary/spell-pool/{publicId}` (set `enabled: false` to disable). A row: `{ id, category, value, locale_tags, difficulty, spoken_hint, enabled, source, licence, created_at, updated_at }`. Body: `category` (`NAME|STREET|TOWN|POSTCODE_PATTERN|PHONE_FORMAT`), `value` (max 120, markup stripped; NAME/STREET/TOWN letters, spaces, hyphen, apostrophe; `POSTCODE_PATTERN` only `A` (letter) and `9` (digit) with spaces/hyphens, e.g. `AA9A 9AA`; `PHONE_FORMAT` digits and `#` (random digit) in space-separated groups, e.g. `07700 900###`, and the format's lowest and highest number must both be inside the reserved fictional ranges, else 422), `locale_tags` (1..6 of `en-GB|en-AU|en-US` and, for NAME, exactly one of `first|surname`), `difficulty` (1..5), `spoken_hint` (optional, max 120), `enabled` (default true), `source` (max 160), `licence` (max 80). `(category, value)` is unique (422). Audit actions `spell_pool.created`, `spell_pool.updated` (with before/after). 404 unknown id; 401/403 as for every admin route. Seed content: `php artisan db:seed --class=SpellPoolSeeder` (idempotent, never overwrites existing rows, not in `DatabaseSeeder`): ~83 first names, ~84 surnames, 40 streets, 30 towns, 9 postcode patterns, 21 phone formats, source `Project original (draft)`, licence `Project original`.

## Notes (VT-4, DRAFT)
- Throttles added: `spell-answer` 90/min, `spell-write` 30/min (create and finish), per user. New command `spell:expire` (every 5 minutes). Enum `XpEventType::LAB_SESSION` already existed. No schema change.
- SIMULATION is implemented but disabled (see the audio section). With it enabled, SIMULATION stores answers, hides results until finish and uses `max_plays`.
- NAME pool rows mark first name vs surname with the tags `first` / `surname` inside `locale_tags` (no column exists); see the report for the schema follow-up.
- Out of scope: clips and TTS, the frontend (learner and admin), adaptive practice and quick "teen vs ty" drills (VT-5), email/URL/date items.

# Vocabulary Track VT-5 (DRAFT): adaptive practice, more lab categories, exam integration, badges and quests, analytics

Aligned with `docs/features/vocabulary-learning.md` (SPL-05, 06, 31, 41, VOC-24/25, GAM-24, VOC-60/61) and `docs/architecture/VOCABULARY_ARCHITECTURE.md` (4, 8, 9); both DRAFT, so this section is DRAFT. All additive. Same middleware group and ownership rules as VT-1..VT-4 (`auth:sanctum`, `account.active`, `onboarded`, `Cache-Control: no-store, private`). Numbers are ASSUMPTIONS in `config/vocabulary.php`.

## Spelling: new categories and adaptive practice
`POST /vocabulary/spelling/sessions` accepts three more `category` values (all other rules, limits and responses as in VT-4):
- `DATE_TIME` (SPL-05): a date (UK/AU "the fifteenth of March", US "March fifteenth") or a clock time ("quarter past three", "seven thirty", "half past seven in the evening"). Levels: 1 dates with days 1..12; 2 every day plus plain times; 3 years and "quarter past / ten to"; 4 am/pm spoken as letters; 5 "in the morning/afternoon/evening" and self-corrections. The key lists the accepted forms (`15 March`, `15th March`, `March 15`, `15 of March`, with a year the same; times `7:30 pm`, `7.30 pm`, `19:30`, `1930`); numeric day/month forms such as `15/03` are NOT accepted. A time with am/pm answered without it is wrong with the tag `missing_meridiem`. `input_hint` is `text`.
- `EMAIL_WEB` (SPL-06): an email address or web address read out with "dot", "at", "hyphen"/"dash", "underscore" and "slash". Hosts come from `EMAIL_DOMAIN` pool entries and are refused unless they are `example.com`, `example.org`, `example.net` or a subdomain; local parts are invented from the NAME pool, so no real address exists. Levels: 1 `beth@example.com`, 2 `beth.hall@`, 3 `_` or `-`, 4 digits and web addresses (`www.example.org/beth`; `http://` and `https://` prefixes accepted), 5 two path parts. Case-insensitive; typing the symbol words instead of the symbols is wrong with the tag `symbol_word`. Symbol mistakes create no confusion rows (letters and digits only).
- `WEAK_SPOTS` (SPL-31, adaptive): items biased to the learner's top `lab.weak_pairs_used` (3) pairs of `spell_confusion_stats`. At least `lab.weak_share_pct` (60, rounded up) of the items contain the characters of those pairs (letters in letter-by-letter and name items, digits in phone numbers, "double" letters in names), the rest are ordinary items of ALPHABET, NAME, PHONE and ADDRESS at the requested `level`. The same seed always gives the same items. Without confusion data every item is ordinary (the session is still created). Each item carries its own `category`; the session head has `category: "WEAK_SPOTS"` and the response gains `adaptive: { weak_items }` (also on `GET .../sessions/{id}`; the count of items built around a pair). Finishing scores, logs confusions, pays XP and counts toward the daily lab limit like any session but does NOT move `spell_levels` (its items belong to several categories).

Item `script` gains token types (client uses `utterances` only): `{t:"symbol", value:".|@|-|_|/", say?}`, `{t:"date", day, month, year?}`, `{t:"time", h, m, mer?, style, period?}`.

`GET /vocabulary/spelling/weak-spots` gains `suggested`: `{ "category": "WEAK_SPOTS", "level": 3, "accent": "en-GB", "item_count": 10, "adaptive": true }`. `category` is `WEAK_SPOTS` (`adaptive: true`) once the learner has any confusion row, else `ALPHABET` (`adaptive: false`); `level` is the rounded average of the tracked levels (1 when none), `accent` the learner's setting. A client posts these values as they are.

## Spelling: drill recommendation after a Listening attempt (SPL-41)
`GET /vocabulary/spelling/recommendations?attempt={attempt public id}`: advice built from the learner's own SUBMITTED attempt; a link plus a pre-selected category, never an assignment. Response 200:
```json
{ "data": { "attempt_id": "ULID", "form_completion": { "total": 3, "wrong": 2 },
  "recommendations": [ { "category": "NAME", "level": 1, "missed": 1, "reason": "prompt" } ] } }
```
A question counts when its group is `FORM_COMPLETION` and the answer is wrong or missing. The category comes from keywords in the question prompt (email/website, phone, address/street/postcode, date/time, name/surname), else from the shape of the accepted answer (only digits and punctuation, 6 or more digits: `PHONE`; any digit: `ADDRESS`); `reason` is `prompt` or `answer_shape`. Questions that cannot be classified (for example `Colour ____`) are not counted in `recommendations`. `level` is the learner's tracked level of the category (1 when none), sorted by `missed` then category. Answers and expected values are never returned. An attempt whose `feedback.mode` is `none` returns `form_completion: null` and no recommendations. Errors: 422 (`attempt` missing or not 26 characters), 404 (unknown, foreign, ABANDONED, EXPIRED or VOIDED attempt), 409 `attempt_not_finished` (IN_PROGRESS), 401.

## My words: save from a finished attempt (VOC-24, VOC-25)
`POST /vocabulary/my-words` (VT-1) additionally accepts, for either a bank word (`word_id`) or a custom word:
`"source": "READING" | "LISTENING"` and `"source_ref": { "attempt_id": "ULID", "question_number": 7, "context_sentence": "..." }` (`source` and `source_ref` go together; `attempt_id` is required, `question_number` 1..200 and `context_sentence` max 300 are optional, other keys are 422). The `MISTAKE` source is not accepted yet.
Checks (422 with `reason`; a foreign or unknown attempt is a plain validation error on `source_ref.attempt_id`, so the existence of other learners' attempts is not revealed): `attempt_not_finished` (the attempt must be SUBMITTED), `review_unavailable` (the attempt's `feedback.mode` is `none`), `source_mismatch` (no section of that skill in the attempt), `unknown_question` (no question with that number in a section of that skill). Saved: `source`, `source_ref` `{attempt_public_id, question_number}` and `context_sentence` on the row; a custom word without an `example` takes the context sentence as its example. Duplicates keep the VT-1 rule (same normalised term + pos: 409 `already_saved` with `data.id`; the existing entry is not changed; a removed word is restored and now carries the new source). `UserWord` gains `source_ref: { attempt_id, question_number, context_sentence } | null` (null for bank and manual saves). The link is returned as stored; the client hides it when the attempt can no longer be opened.

## Achievements: badges and daily quests (GAM-24)
`GET /vocabulary/achievements` (no parameters, read only):
```json
{ "data": {
  "badges": [ { "key": "first_review", "target": 1, "progress": 1, "earned": true, "awarded_at": "ISO" } ],
  "quests": { "date": "2026-12-08", "items": [ { "key": "review_10", "event": "review", "target": 10, "progress": 4, "completed": false, "completed_at": null, "xp": 10 } ] } } }
```
All defined badges are listed (earned or locked; `progress` is capped at `target`, `awarded_at` null while locked). Quests are today's (learner-local day, `vocabulary.timezone`); a quest with no activity yet shows `progress: 0`. Titles and descriptions are not sent: the client localises by `key`.
Definitions (`config('vocabulary.achievements')`, 8 badges and 3 quests, ASSUMPTIONS): badges `first_review` (1 review), `words_50` (50 saved words reviewed at least once), `reviews_500`, `goal_7_days` (daily goal met on 7 days, not necessarily in a row), `first_game`, `games_10` (finished games), `first_lab`, `lab_100_correct` (100 correct lab items); quests `review_10` (10 reviews), `play_game` (1 finished game), `spelling_session` (1 finished lab session), each +10 XP once per local day. A game or lab session that is finished with nothing answered counts for no quest.
Rules: events are evaluated inside the transaction of the review submission (quests per applied review), `games/finish` and `spelling/sessions/finish` (badges for a review batch are checked once after the batch, idempotently). Awards are idempotent: `user_badges` has PK(`user_id`,`badge_key`) and is written with insert-or-ignore; a quest completes through a guarded UPDATE and its XP uses the ledger key `quest:{key}:{day}` (`event_type` `QUEST`, outside the per-activity daily caps), so a replayed review, a repeated finish or a retry never counts or pays twice. Nothing is ever removed or reduced, and there is no leaderboard. The 3 quests can add at most 30 XP per day. Stored in `user_badges` and `user_quests` (SCHEMA 18.4).

## Progress: analytics (VOC-60, VOC-61)
`GET /vocabulary/progress` (VT-2) gains three keys (existing keys unchanged):
- `retention`: `{ "days": 30, "min_box": 3, "reviews": 12, "rate": 0.8333 }`: share of SRS reviews rated GOOD or EASY in the last `analytics.retention_days` local days on cards that were in box `min_box` (`analytics.retention_min_box`, 3) or higher before the review; `rate` null without such reviews.
- `words_learned_7d`: number of saved words whose first SRS review falls in the last `analytics.learned_days` (7) local days, today included (a rolling window, not a calendar week).
- `lab_accuracy_30d`: `[ { "category": "ALPHABET", "answered": 4, "correct": 3, "accuracy": 0.75 } ]` per item category over answered items of lab sessions submitted in the last 30 days (unanswered items are not counted here; the session score still counts them as wrong); `[]` without sessions. An adaptive session contributes to the categories of its items.
Time studied is not added: `latency_ms` is client-measured and unreliable (VOC-60 time is left to the existing study-time data). Per-letter and per-digit accuracy (VOC-61) is the existing `GET /vocabulary/spelling/weak-spots` `pairs` (counts only, no trend).

## Admin: pools
`EMAIL_DOMAIN` is now an accepted `category` of `POST|PUT|PATCH /admin/vocabulary/spell-pool` (and the list filter). The `value` must be `example.com`, `example.org`, `example.net` or a subdomain of one (letters, digits, dots, hyphens), else 422. `SpellPoolSeeder` (idempotent) adds 7 hosts (`example.com`, `example.org`, `example.net`, `mail.example.com`, `www.example.org`, `learn.example.net`, `shop.example.com`), difficulty 1..4, all accents. DATE_TIME needs no pool.

## Notes (VT-5, DRAFT)
- Database: one migration, `2026_12_15_100000_create_badges_and_quests_tables` (two new tables, SCHEMA 18.4). No existing column changed. Run `php artisan migrate` in each environment and `db:seed --class=SpellPoolSeeder` to add the email hosts.
- New classes: `Services/Gamification/BadgeService`, `QuestService`, `Spelling/Generators/DateTimeGenerator`, `EmailWebGenerator`, `WeakSpotGenerator`, `BiasedPhoneGenerator`. `PhoneGenerator` gained a protected `digit()` hook (same output for the same seed).
- Out of scope / not built: the frontend, VOC-62 admin analytics beyond what exists, the "teen vs ty" quick drill as a separate template (13/30 confusions are practised through biased phone numbers only when they are single-digit confusions), accuracy trend over time per confusion pair, saving with source `MISTAKE`, saving from an EXPIRED attempt, leaderboard (GAM-25).

## XP, levels, quests and badges (DRAFT)

Auth, active account and finished onboarding (admins pass). Everything is computed for the signed-in user.

`GET /api/v1/gamification/level` -> `{ data: { xp_total, level, xp_to_next, level_start, aura_levels: [5,10,20,30,40], aura_tier: 0..5, show_aura, title_key } }`. `title_key` is the earned tier badge whose title the learner wears, or null. `xp_to_next` is null at the top level.

`GET /api/v1/gamification` -> the level fields plus:
- `streak { current, longest, freezes_available }`
- `today { date, activity_xp, quest_xp }`: activities earn their own XP; quest bonuses are counted apart.
- `quests { daily: [], weekly: [], day_ends_at, week_ends_at }`, each item `{ key, event, target, progress, completed, completed_at, xp }`. Weeks start on Monday (Asia/Ho_Chi_Minh).
- `badges: [{ key, family, tier, target, progress, earned, awarded_at }]` (42 keys, `config('vocabulary.achievements.badges')`): 6 milestones (`family` and `tier` null; `weekly_champion` is first place of a closed leaderboard week, ADR-021, and pays no XP) and 9 families of 4 tiers (`vocabulary`, `review`, `streak`, `spelling`, `game`, `exam`, `listening`, `reading`, `level`; `tier` 1..4). Earning a tier pays 25 / 50 / 150 / 400 XP once; this is neither activity XP nor quest XP. `listening` and `reading` use the best VERIFIED `scoring_records.band` of submitted attempts, sent as the band times ten (65 = 6.5).

Reading `GET /gamification` or `GET /vocabulary/achievements` first awards (with its XP, once) any badge whose target is already reached, e.g. from activity before the badge existed.

`PUT /api/v1/gamification/settings` body `{ show_aura?: boolean, title_key?: string|null }` (at least `show_aura` when `title_key` is absent), throttle `vocab-write` -> the level fields. `title_key` must be a tier badge the user has earned, else 422 on `title_key`; null removes the title.

Activity XP outside the vocabulary pages: a SUBMITTED exam attempt with at least 50% of its questions answered earns 100 (full test), 50 (skill test) or 20 (part test), at most 200 a day. It is granted after the submit commits; a reward failure never fails the submit. There is no back-payment for earlier attempts.

`GET /vocabulary/achievements` is unchanged in shape; it now lists the 42 badges and the 9 daily quests.

## Leaderboard (ADR-021)

Middleware: `auth:sanctum`, `account.active`, `onboarded`, `Cache-Control: no-store, private`. Numbers live in `config/vocabulary.php` (`leaderboard`).

`Entry` = `{rank:int, key:string, nickname:string|null, code:string, avatar_url:string|null, avatar_id:string|null, avatar_emoji:string|null, level:int, aura_tier:int, xp:int, is_me:bool}`. `aura_tier` is 0..5, and 0 when the learner has turned the aura off. `key` is a random public key (never a user id); `code` is its last 4 characters, shown when `nickname` is null. `avatar_id` (preset) and `avatar_emoji` are the values of the user resource; `avatar_url` is set only for an uploaded picture. No name, email or user id is ever returned.

XP counts towards the boards only when its local day is in the current week: XP backdated into an earlier week (offline reviews) still counts for level, profile XP, daily activity and streaks, but not for ranking.

### GET /api/v1/leaderboard?period=day|week|all

Default `week`; other values are 422.

`{data: {period, ends_at: ISO-8601|null (null for all), entries: (Entry + {rank_change: int|null})[] (top 50), me: {rank: int|null, xp: int, rank_change: int|null, xp_to_next_rank: int|null}}}`

`rank_change` > 0 means moved up; null when not ranked in the previous period. `me.rank` is null without ranked XP; `me.xp` is always the caller's own ranked XP.

### GET /api/v1/leaderboard/last-week

`{data: {week_start: date|null, week_end: date|null, entries: Entry[] (top 3 of the last closed week; suspended or deleted learners are left out)}}`

### GET /api/v1/leaderboard/avatar/{key}

The picture of a learner who is currently visible on the leaderboard; otherwise 404.

### Visibility


## Admin: AI settings (auth + ADMIN only)
Runtime AI resources, so an operator does not edit `.env`. The admin picks ONE active provider and ONE model of that provider for Writing evaluation. The providers and their selectable models are a catalog in `config/ai_models.php` (advisory data, edited without code changes): `gemini` (Google Gemini: `gemini-2.5-flash-lite`, `gemini-2.5-flash`, `gemini-2.5-pro`), `openai` (OpenAI: `gpt-4o-mini`, `gpt-4.1-mini`, `gpt-4.1`, `gpt-4o`), `anthropic` (Anthropic Claude: `claude-haiku-4-5`, `claude-sonnet-4-5`, `claude-opus-4-5`) and `openai_compatible` (any service speaking the OpenAI Chat Completions protocol: free-text model and its own `base_url`). `fake` (canned result) is also accepted as `active_provider` outside production only; it is not listed in `providers`. Each provider has its own list of encrypted API keys (up to 10, managed only through the two key endpoints below) and its own saved model. Provider calls try the keys in order and move to the next key on `provider_rejected`, `provider_rate_limited`, `provider_unavailable` or `provider_timeout`; when every key fails the LAST error is returned. When no key was added on the website the config/`.env` key is used (`source: "environment"`). The same provider/model/keys are meant to serve any other AI feature later (e.g. vocabulary drafting), not only Writing. A saved value overrides the config/`.env` default (`exam.writing.ai.*`, `services.{gemini,openai,anthropic,openai_compatible}.*`); `null` resets a field to the default. Timeouts are config only (`exam.writing.ai.timeout`, `connect_timeout`). API keys are write-only: encrypted at rest and never returned (only masked), logged or audited. Table: `app_settings` (SCHEMA section 26). Not covered: disclosure text, consent version, job tries/backoff/timeout (config only).

- `GET /api/v1/admin/ai-settings`: `{ data: { enabled: bool, active_provider: "gemini"|"openai"|"anthropic"|"openai_compatible"|"fake", providers: [ { id: "gemini"|"openai"|"anthropic"|"openai_compatible", label: string, keys: [ { id: uuid, masked: string } ] (website keys only; masked = stars + last 4 characters, e.g. `************RQY0`; a key shorter than 8 characters is only stars), key_count: int (website keys, else the number of `.env` keys: 0 or 1), source: "website"|"environment"|"none", model: string (effective saved model, else the default), models: [ { id, label, note } ] (catalog; `[]` for a custom provider), base_url: string|null (only `openai_compatible`; null for the others and when unset), custom_model: bool (true = free-text model and `base_url`) } ] (always these four, in this order), monthly_user_limit: int, monthly_global_cap: int, rate_per_minute: int } }`. Values are the effective ones (saved, else default). A saved `model` that is not in the catalog (older data) is returned as is and keeps working until changed.
- `PUT /api/v1/admin/ai-settings` (throttle `admin-write`): partial update, only sent fields change; `null` resets a field to the `.env` default. Body: `enabled` bool; `active_provider` one of the four ids (`fake` allowed outside production); `monthly_user_limit` int 0..100000; `monthly_global_cap` int 0..10000000; `rate_per_minute` int 1..600; `providers.<id>` `{ model?: string, base_url?: string max 255 (`openai_compatible` only; ignored for the others) }`. `model` is any string max 100 `[A-Za-z0-9._:/-]` for every provider; the catalog (`providers[].models`) and the live list (`/ai-settings/models`) are suggestions only, an unknown id is rejected by the vendor (visible in the playground). `base_url` rules (SSRF guard, also re-checked before every call): `https` only, no `user:pass@`, host must not be localhost/`*.local`/`*.internal`/a numeric-IP trick or resolve to a loopback, private, link-local or reserved address; allowed unrestricted only when the app env is `local`. When the effective active provider is `openai_compatible` a non-empty `base_url` is required (422 on `providers.openai_compatible.base_url`). Unknown fields and unknown `providers.<id>` keys are ignored (including the removed `fallback_provider`, `timeout`, `connect_timeout`, `providers.<id>.api_key` and `providers.<id>.clear_api_key`: keys are managed only by the key endpoints). 200 returns the same shape as GET. 422 `errors` per field (nested fields as `providers.openai.model`). Audited as `ai_settings.updated` with the changed values; keys never appear (see the key endpoints).
- `POST /api/v1/admin/ai-settings/providers/{provider}/keys` (throttle `admin-write`): body `{ key: string }`; `{provider}` is one of the four ids. The key is trimmed; required, max 4096 characters, any non-empty string without whitespace or control characters (no format check per vendor). A duplicate (compared in constant time) is ignored: 200 and nothing changes. At most 10 keys per provider: the 11th is 422 on `key`. 200 returns the same shape as `GET /ai-settings`. 404 for an unknown provider; 422 `errors.key` otherwise. The first add/remove also moves a pre-list single key (the old `ai.<provider>.api_key` row) into the list. Audited as `ai_settings.key_added` (`provider`, `keys_total`; never the key).
- `DELETE /api/v1/admin/ai-settings/providers/{provider}/keys/{id}` (throttle `admin-write`): removes the key with that `id` (as listed in `keys[].id`). 200 returns the same shape as `GET /ai-settings`; 404 for an unknown provider or key id. Removing the last key makes the `.env` key (if any) apply again. Audited as `ai_settings.key_removed` (`provider`, `keys_total`).
- `POST /api/v1/admin/ai-settings/models` (throttle `admin-write`; live model list): body `{ provider?: <id as in active_provider> (default: the active provider) }`. Calls the vendor's model-list endpoint with the SAVED key (and the saved `base_url` for `openai_compatible`, SSRF guard applies): Gemini `GET {base}/models` (paged, only models supporting `generateContent`, `models/` prefix removed), OpenAI and Anthropic `GET {base}/models`, `openai_compatible` `GET {base_url}/models` (works without a key). Keys are tried in order (rotation as above), key in a header, no redirects, same timeouts. 200 `{ data: { provider: string, source: "provider"|"catalog", models: [ { id, label } ] (sorted by id, max 200; label = id when live), error_code: null | "provider_not_configured" | "provider_rejected" | "provider_timeout" | "provider_connection_failed" | "provider_unavailable" | "provider_rate_limited" | "provider_model_not_found", detail: object|null } }`. `detail` is admin-only diagnostics of the failed vendor call, see the `test` endpoint below (same shape and rules; null on success and when no call was made). On a missing key/base URL or any failure the response is still 200 with `source: "catalog"`, the configured catalog models and the `error_code`, so the UI keeps working. The key and raw vendor responses are never returned, logged or cached. 422 for an unknown `provider`; 401/403 as for the other admin routes. Not audited (read only).
- `POST /api/v1/admin/ai-settings/test` (throttle `admin-write`; free-text playground): body `{ provider?: <id as in active_provider> (default: the active provider), model?: string (default: that provider's saved model; validated like PUT: any string max 100 `[A-Za-z0-9._:/-]`), prompt: string required, max 2000 }`. One plain text generation (not the Writing rubric), max 512 output tokens, same timeouts as evaluation, no redirects, key sent in a header, using the SAVED API keys (tried in order; and the saved base URL), so a model change can be tried before it is saved. 200 `{ data: { ok: bool, provider: string, model: string, response_text: string|null (truncated to 4000 characters), error_code: null | "provider_not_configured" | "provider_timeout" | "provider_connection_failed" | "provider_rate_limited" | "provider_unavailable" | "provider_rejected" | "provider_blocked" | "invalid_output" | "provider_error" | "provider_model_not_found", detail: { http_status: int|null, vendor_code: string|null, message: string|null, keys_tried: int } | null, latency_ms: int } }` (`detail` is admin-only diagnostics of a failed vendor call, null on success and when no call was made (`provider_not_configured`, unsafe base URL): it describes the LAST key tried only; `http_status` = the vendor HTTP status (null for timeout/connection failures); `vendor_code` = the vendor's error status/code/type, max 100 chars; `message` = the vendor's own error message (Gemini `error.message`/`error.status`, OpenAI `error.message`/`error.code`, Anthropic `error.message`/`error.type`) as plain text, control characters stripped, max 300 chars, with every stored API key and key-like token (`Bearer ...`, `sk-...`, `AIza...`) redacted; `keys_tried` = number of keys used. It never contains the prompt, request body, headers or keys, and is never logged, audited, stored in `scoring_records` or returned by a student endpoint: the evaluation path only has `error_code`; error mapping: HTTP 401/403/400/redirect = `provider_rejected` (rotates to the next key), 404 = `provider_model_not_found` (the model/endpoint is wrong for every key, so it is NOT rotated and stops at the first key), 429 = `provider_rate_limited`, 5xx = `provider_unavailable`; `provider_timeout` = a real timeout (cURL error 28); `provider_connection_failed` = the connection could not be made (TLS/certificate error, DNS failure, refused), not retried on another key; `provider_rejected` = bad key (401), permission/region (403), bad request (400) or an unsafe base URL (nothing is sent in that case); `provider_blocked` = the vendor refused for safety reasons; `invalid_output` = the reply had no text). `fake` returns a canned string without a call. The key is never returned; neither the prompt nor the reply is logged or audited. 422 for a missing/oversize `prompt`, an unknown `provider` or an invalid `model`. Audited as `ai_settings.tested` (`provider`, `model`, `ok` only).
- 401 unauthenticated, 403 non-admin on all of these endpoints.
- Removed (breaking, same release as the admin UI): `fallback_provider` (no fallback provider; the active provider alone evaluates every request), `provider_options`, `overridden`, `timeout`, `connect_timeout`, `providers` as an object keyed by id (now a list), `providers[].suggested_models`, `providers[].base_url_required`, `providers[].key_set`, `providers[].key_hint` (replaced by `keys`, `key_count`, `source`), `PUT` `providers.<id>.api_key` and `clear_api_key` (replaced by the key endpoints), the fixed-prompt test `{ ok, provider, error_code }` (replaced by the playground above), and earlier flat fields (`provider`, `gemini_*`). Old stored values keep working (see SCHEMA section 26).
- Evaluation behaviour: the active provider evaluates every request; a retryable failure is retried by the queue against the same provider. `scoring_records.provider` and `.model` record the provider and model that produced the result.

### Section config `audio.full_asset_id` (full Listening audio)

A Listening section config (`PUT .../versions/{v}` `sections[].config`) accepts `audio.full_asset_id` (media public id of an AUDIO asset). 422 on a non-Listening section or a non-audio/unknown asset; publish checks the asset is READY, stored and original-confirmed. The asset cannot be deleted while a section references it (409 `media_in_use`). Without it, the player plays the part passage audios in part order (no server-side concatenation; ffmpeg is not used).

## Exam bundles (ADR-023, status DRAFT; design `docs/architecture/EXAM_BUNDLES.md`, schema `docs/database/SCHEMA.md` section 28)

A bundle is a priced, time-boxed list of existing exam sets (any kind: `FULL_MOCK`, `SKILL_TEST`, `PART_TEST`; any served skill). Price 0 = free trial bundle claimed without payment. A grant (a user's access window) stores its own `starts_at`/`expires_at`; editing price, currency or `validity_days` never touches existing grants. Ids: bundle `id` is a ULID (`public_id`) in admin routes; the student side addresses a bundle by `slug`. A grant has only a numeric `id`. Money: `price_amount` is an integer in minor units (ADR-004) next to `currency` (`USD` or `VND`).

### Access rule (server side, one place)
A grant gives access to set S when it is usable (`revoked_at` null and `starts_at <= now < expires_at`) and the bundle has an item for S with `removed_at` null OR `added_at <= grant.starts_at`. Sets appended later are included for holders; a set removed later stays available to grants created while it was in the bundle; a set added after the grant and removed again is lost. Archiving a bundle keeps grants valid.

### Objects
- AdminBundle: `{ id, slug, title_en, title_vi, description_en, description_vi, thumbnail_url, price_amount, currency, validity_days, is_trial, status (DRAFT|PUBLISHED|ARCHIVED), position, counts: { total, reading, listening, part_tests, full_tests }, learners_active, items?, removed_count?, created_at, updated_at }`. `counts` covers CURRENT items: `reading`/`listening` by set skill (a FULL_MOCK has no skill and counts in neither), `part_tests` = kind PART_TEST, `full_tests` = kind SKILL_TEST or FULL_MOCK. `learners_active` = distinct users with a usable grant. `items` (detail only) = current items in order; `removed_count` = soft-removed rows.
- AdminBundleItem: `{ exam_set_id (ULID), slug, title, kind, skill, module, part_number (1-4 for a PART_TEST, else null), set_status, sale_only, position, added_at }`.
- AdminBundleGrant: `{ id, user: { id, name, email }, source (PURCHASE|TRIAL|ADMIN), status (ACTIVE|EXPIRED|REVOKED), starts_at, expires_at, revoked_at, created_at }`.
- StudentBundle: `{ id, slug, title_en, title_vi, description_en, description_vi, thumbnail_url, price_amount, currency, validity_days, is_trial, tests_count, counts: { reading, listening, part_tests, full_tests }, sample_titles: string[] (first 5 test titles), owned: bool, expires_at (ISO 8601 of the active grant or null), can_claim_trial: bool }`. Only items whose set is PUBLISHED count and are listed. `can_claim_trial` is true for a trial bundle the user does not own now and never claimed before. The detail adds `items: [ { exam_set_id, slug, title, kind, skill, part_number } ]` (titles and kinds only, no content).
- MyBundle: `{ grant_id, source, status (ACTIVE|EXPIRED|REVOKED), starts_at, expires_at, revoked_at, tests_count, bundle: StudentBundle-summary (id, slug, title_en, title_vi, thumbnail_url, price_amount, currency, validity_days, is_trial) }`; `tests_count` = sets that grant reaches by the access rule.

### Admin (auth + ADMIN, writes throttled `admin-write`, thumbnail `admin-upload`; 401/403 as everywhere)
| Method + path | Notes |
|---|---|
| `GET /admin/exam-bundles` | Filters `status`, `q` (title en/vi, slug), `page`, `per_page` (max 50). `{ data: [AdminBundle], links, meta }` (no `items`). |
| `POST /admin/exam-bundles` | Body `title_en` (required, 3..190), `title_vi?` (defaults to `title_en`), `description_en?`, `description_vi?`, `price_amount` (int >= 0), `currency` (`USD`\|`VND`), `validity_days` (int 1..3650), `slug?` (generated from `title_en` otherwise, unique), `position?`, `exam_set_ids?` (ULIDs, PUBLISHED sets). Always created `DRAFT`. 201 `{ data: AdminBundle }`. |
| `GET /admin/exam-bundles/{id}` | 200 AdminBundle with `items` and `removed_count`. |
| `PUT or PATCH /admin/exam-bundles/{id}` | Any of the create fields (partial) plus `status`. Allowed at any time; affects NEW grants only. Setting `status: PUBLISHED` runs the publish rules. 200 AdminBundle. |
| `POST /admin/exam-bundles/{id}/publish` | DRAFT or ARCHIVED to PUBLISHED. Publish rules: at least one current item, `validity_days >= 1`, `price_amount >= 0`, non-empty `title_en`; else 409 `bundle_not_publishable` with `issues: string[]`. Idempotent. |
| `POST /admin/exam-bundles/{id}/archive` | To ARCHIVED (hidden from the shop, grants keep working). Idempotent. |
| `POST /admin/exam-bundles/{id}/thumbnail`, `DELETE ...` | Cover image, same rules as the exam set thumbnail (multipart `thumbnail`, PNG/JPEG, 2048 KB), stored as `bundle-thumbnails/{id}-{32 hex}.png\|jpg`. 200 AdminBundle. |
| `POST /admin/exam-bundles/{id}/items` | Body `exam_set_ids` (1..200 ULIDs). Every set must exist and be `PUBLISHED` (kind and skill unrestricted), else 422 `errors.exam_set_ids.N`. New sets are appended; a soft-removed set is re-activated on the SAME row (original `added_at` kept); a set already current is a no-op. 200 AdminBundle with `items`. |
| `DELETE /admin/exam-bundles/{id}/items/{setId}` | Soft remove (`removed_at = now`); idempotent; 404 when the set was never in the bundle. 409 `bundle_needs_items` when it would leave a PUBLISHED bundle empty. 200 AdminBundle with `items`. |
| `PUT /admin/exam-bundles/{id}/items/order` | Body `exam_set_ids` (ordered ULIDs of current items; items not listed follow in their old order). 422 when an id is not a current item. 200 AdminBundle with `items`. |
| `GET /admin/exam-bundles/{id}/grants` | Filter `status` (ACTIVE\|EXPIRED\|REVOKED), `page`, `per_page`. `{ data: [AdminBundleGrant], meta }`. |
| `POST /admin/exam-bundles/{id}/grants` | Body exactly one of `user_id` or `email`; `expires_at?` (ISO 8601 with offset, must be in the future; default `now + validity_days`). Source `ADMIN`, `starts_at = now`. 201 AdminBundleGrant. 409 `bundle_already_owned` when the user has a usable grant; 422 when the user is not found. Works for any bundle status. |
| `POST /admin/exam-bundle-grants/{id}/revoke` | Sets `revoked_at` (idempotent). 200 AdminBundleGrant. Revoked grants block NEW starts; a running attempt can be finished. |
| `GET /admin/exam-sets` (picker) | New filters: `part_number` (1-4, from the part label of a PART_TEST set), `sale_only` (bool), `bundle_id` (bundle ULID: every row then carries `in_bundle`), `in_bundle` (bool, needs `bundle_id`). Existing `status`, `kind`, `skill`, `q` apply. Rows add `sale_only` and `part_number`. |
| `PUT or PATCH /admin/exam-sets/{id}` | Also accepts `sale_only` (bool); allowed in every status. A `sale_only` set can only be started with a usable grant (admins pass). |

Audit actions: `bundle.created|updated|published|archived|items_changed|thumbnail_updated|thumbnail_removed|granted|grant_revoked`, `exam_set.updated` (sale_only).

### Student (auth + `account.active`; no onboarding needed)
| Method + path | Notes |
|---|---|
| `GET /bundles` | PUBLISHED bundles with at least one visible test, ordered by `position`, `id`. `{ data: [StudentBundle] }` (no pagination). |
| `GET /bundles/{slug}` | `{ data: StudentBundle + items }`. 404 for DRAFT/ARCHIVED/unknown. |
| `POST /bundles/{slug}/claim` | Free trial only (`price_amount = 0`). Creates a `TRIAL` grant from now for `validity_days`. 201 `{ data: MyBundle }`. 404 non-published; 409 `bundle_not_free` (price > 0, use purchase); 409 `bundle_already_owned` (usable grant exists, so a repeated claim is safe); 409 `trial_already_claimed` (a TRIAL grant of this bundle existed before, even if expired or revoked: one trial per user per bundle, ever). |
| `POST /bundles/{slug}/purchase` | Paid bundles (`price_amount > 0`), throttle `billing-checkout`. Checks in order: 404 non-published, 409 `bundle_is_free` (use claim), 403 `email_verification_required`, 409 `bundle_already_owned`, then 503 `payment_provider_unavailable`. No payment provider exists (ADR-006), so a paid purchase is blocked: nothing is written. |
| `GET /me/bundles` | The caller's grants, active and expired and revoked, newest first (max 100). `{ data: [MyBundle] }`. |

### Start gating and catalog (changes to existing endpoints)
- `POST /exams/{slug}/attempts`, order for a NEW attempt: schedule (`exam_not_open`/`exam_closed`) then usable grant covering the set, then `sale_only` check, then monthly quota, with the 24-hour start cap applied last to every start. With a covering grant the quota is skipped; the attempt stores `bundle_grant_id`, never counts toward the monthly quota and never blocks it; the 429 `practice_start_limit` cap still applies. A `sale_only` set without a grant is 403 `bundle_required` (admins pass; PREMIUM does not unlock sale-only sets): `code` `forbidden`, top-level `bundles: [ { id, slug, title_en, title_vi, price_amount, currency, is_trial } ]` (up to 3 PUBLISHED bundles currently containing the set) and `links: { bundles: "/bundles" }`. Resume and replay are never refused.
- StudentExam (`GET /exams`, `GET /exams/{slug}`) gains `sale_only: bool`, `owned_via_bundle: bool` (a usable grant covers the set) and `bundle_required: { bundles: [...] } | null` (same bundle objects as above, only when `access.reason` is `bundle_required`). `access.reason` gains `bundle_required` (after `exam_not_open`/`exam_closed`, before `quota_exceeded`). With `owned_via_bundle` the quota reason is never shown. Sale-only sets stay listed (locked).
- Full refund: marking a refund complete that brings a bundle payment to fully refunded revokes the grant created by that payment (`revoked_at`); a partial refund does not. Applies only to payments with `exam_bundle_id` (none can exist until a provider is configured).
