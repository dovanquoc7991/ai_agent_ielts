# API Contract (as-built)

Status: DRAFT (as-built record of the implemented Phase 1 API)
Source: migrated from the former `docs/api-contract.md` (Sprints 1–5), re-checked on 2026-11-29 against `php artisan route:list --path=api` (82 routes; every route is described below).
Owner: backend-engineer. Keep this document synchronized with `backend/routes/api.php`.

Related decisions: `docs/decisions/ADR-002-auth-sanctum-spa-cookie.md`, `ADR-003-api-v1-and-error-envelope.md`, `ADR-004-money-minor-units-single-currency.md`, `ADR-006-payment-providers-manual-test.md`.
Future Mobile note: the API is cookie/SPA only; bearer-token auth for a mobile client is NOT implemented (see `.claude/context/knowledge/KNOWN_ISSUES.md`).

---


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
- `Access-Control-Allow-Credentials: true`. Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS. Allowed headers: `Content-Type, Accept, Authorization, X-XSRF-TOKEN, X-Requested-With, Idempotency-Key, X-Request-Id`. Exposed: `X-Request-Id, Retry-After, Idempotent-Replayed`.
- Stateful SPA domains: env `SANCTUM_STATEFUL_DOMAINS` (default includes `localhost:5173`, `127.0.0.1:5173`). Frontend must use `credentials: 'include'`, call `GET /sanctum/csrf-cookie` before the first state-changing request, and send `X-XSRF-TOKEN`.
- Preflight `OPTIONS /api/health` with `Origin: http://localhost:5173` returns 2xx with `Access-Control-Allow-Origin: http://localhost:5173`.
- Auth endpoints are implemented in Sprint 3 (see below). Requests must come from an allowed origin (`Origin`/`Referer` header, sent by browsers) to be treated as stateful; otherwise `login` returns 403.

# Authentication and customer area (Sprint 3)

Mode: Sanctum SPA cookie auth, no tokens. Flow: `GET /sanctum/csrf-cookie` (204, sets `XSRF-TOKEN`), then send header `X-XSRF-TOKEN` (the decoded cookie value) on every POST/PUT/PATCH/DELETE, with `credentials: 'include'`. Missing/invalid CSRF gives 419 `csrf_token_mismatch`. Sessions are stored server-side (database driver, table `sessions`). Guests calling an auth-required endpoint get 401 `unauthenticated`.

Common error codes: 401 `unauthenticated`, 403 `forbidden`, 419 `csrf_token_mismatch`, 422 `validation_failed` (with `errors`), 429 `rate_limited` (with `Retry-After`; same envelope). Throttle buckets are in addition to the global 60/min (except `GET /auth/session`, which has its own 120/min bucket instead).

User object (`data` of register/login/me/profile):

```json
{ "id": 1, "name": "Ann Lee", "email": "ann@example.test", "phone": null, "locale": null,
  "role": "CUSTOMER", "email_verified": false, "email_verified_at": null, "created_at": "2026-11-28T10:00:00+00:00",
  "avatar_emoji": null, "avatar_id": "portrait-03", "avatar_image_url": null,
  "date_of_birth": "2004-05-17", "gender": "female",
  "learning_goals": { "target_band": 7.5, "exam_date": "2027-03-15", "study_purpose": "study_abroad", "current_level": "band_5_6" },
  "onboarding_completed": true }
```

Profile fields (ADR-014): `avatar_emoji` (legacy allow-list value or null), `avatar_id` (`portrait-01` through `portrait-10` or null), `avatar_image_url` (owner-only `/api/v1/me/avatar` URL or null), `date_of_birth` (`YYYY-MM-DD` or null), `gender` (`male|female|other|prefer_not_to_say` or null), `learning_goals` (all keys always present, values nullable; `target_band` is a JSON number 4–9 in 0.5 steps (whole bands serialise without a decimal, e.g. `7`), `exam_date` `YYYY-MM-DD`, `study_purpose` `study_abroad|immigration|work|school|other`, `current_level` `beginner|band_4_5|band_5_6|band_7_plus`). `onboarding_completed` is always true for `ADMIN` accounts and false for customer accounts created after 2026-12-01 until `POST /me/onboarding` succeeds (accounts that existed before were backfilled as completed; admins are never gated). When a Google sign-in claims an unverified local account, profile fields, avatar image and onboarding completion are reset. Existing emoji values remain readable for compatibility but are no longer offered.

`GET /api/v1/me/avatar` (auth) streams the caller's image from private local storage; it returns 404 if the caller has no image. It uses `Cache-Control: no-store, private`, `Pragma: no-cache` and `X-Content-Type-Options: nosniff`. The URL does not expose a storage path and cannot be used by another account.

No password, tokens, status or internal fields are ever returned. `role` is `CUSTOMER` or `ADMIN` and can never be set through any request.

Password policy (register, reset, change): min 10 characters, max 72 BYTES (bcrypt limit; accented characters count 2–4 bytes), at least one lowercase, one uppercase, one letter and one number, must match `password_confirmation`; must differ from the email (register/reset) and from the current password (change).

## POST /api/v1/auth/register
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
- Throttle `session-probe`: 120/min per IP, separate bucket from the global 60/min `api` limiter (the probe does not consume it). 429 `rate_limited` with `Retry-After` beyond that.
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

Server-side gating for later sprints: middleware `ensure.verified` returns 403 `forbidden` ("Your email address must be verified to continue.") for unverified users unless the public setting `email_verification_required_for_checkout` is `false`.

## GET /api/v1/me (auth)
200 `{ "data": User }`.

## PATCH /api/v1/me (auth)
Body (all optional, `sometimes`): `name` (2..120), `phone` (nullable, 6..32 chars of digits, `+()-. ` and spaces), `locale` (nullable, `en` or `en-US` form), the profile fields of `POST /me/onboarding` with the same rules except that each is optional (`date_of_birth`, avatar choice, `target_band`, `study_purpose`, `current_level` cannot be cleared once onboarding is complete), `avatar_image` (PNG/JPEG, 64–2048 px each side, max 2 MB), `email`, `current_password`. A photo upload is sent as multipart POST with `_method=PATCH`; it replaces any preset/legacy avatar. Changing `email` requires `current_password` (422 `errors.current_password` if missing/wrong), resets `email_verified` to false and queues a new verification email. 200 `{ "data": User }`. Throttle `profile`: 20/min per user.

## POST /api/v1/me/onboarding (auth)
Completes the five-page post-sign-up survey (preferred name; avatar, date of birth and gender; study purpose; current level; target band and exam date). Body: `name` (2..120, tags stripped), `date_of_birth` (required, `YYYY-MM-DD`, on or before today minus 10 years and after today minus 101 years), `gender` (optional, nullable, enum above), one of `avatar_id` (`portrait-01` through `portrait-10`), `avatar_image` (PNG/JPEG, 64–2048 px each side, max 2 MB), or a legacy `avatar_emoji` allow-list value, `target_band` (required, number 4–9, multiple of 0.5, written as one digit with an optional single decimal: `7`, `7.5`, `"9.0"`; `"7.50"` or `"7e0"` are 422), `exam_date` (optional, nullable, `YYYY-MM-DD`, today .. today + 3 years), `study_purpose` (required, enum), `current_level` (required, enum). Uploaded files are sanitized and stored privately; their path is never returned. Saves the values, sets the completion time on the first success and writes audit `user.onboarded` with `after = {"first": true|false}` only (no field values). Re-submitting updates the values (idempotent). 200 `{ "data": User }`. 422 `validation_failed`. Throttle `profile`: 20/min per user.

Gate: for every non-admin account with `onboarding_completed: false`, the `account/*`, `cart`, `checkout` and `payments/{publicId}/test-complete` endpoints answer 403 `{ "message": "Please complete your profile to continue.", "code": "onboarding_required" }`. `/auth/*`, `GET/PATCH /me`, `/me/onboarding`, `/me/password`, `/me/sessions` and public endpoints are not gated; `ADMIN` accounts are never gated.

## PUT or PATCH /api/v1/me/password (auth)
Body: `current_password`, `password`, `password_confirmation`. 200 `{ "message": "..." }`. 422 `errors.current_password` when wrong. Every other session of the user is revoked; the current one stays. Throttle `password-change`: 5/min per user.

## Sessions (auth)
- `GET /api/v1/me/sessions` -> 200 `{ "data": [ { "id": "<64 hex, opaque HMAC>", "current": true, "ip_address": "...", "user_agent": "...", "last_active_at": "ISO" } ] }`. Only the caller's own sessions; raw session ids are never returned. Newest activity first (max 50). Expired sessions (inactive longer than `SESSION_LIFETIME`) are not listed.
- `DELETE /api/v1/me/sessions/{id}` -> 204. 404 for an unknown id or another user's session; 422 when `id` is the current session (use logout). Also rotates the remember token so the revoked device cannot sign back in with its "remember me" cookie (the current device stays signed in through its session, but its own "remember me" also ends: once that session expires it must sign in again).
- `DELETE /api/v1/me/sessions` -> 200 `{ "data": { "revoked": 2 } }`: revokes all sessions except the current one and rotates the remember token. Remembered devices whose session has already expired are not listed but are signed out by this rotation.

## Google / Facebook sign-in (ADR-012)
`{provider}` is `google` or `facebook` (lowercase); anything else is 404 `not_found` (JSON envelope). Both GET routes are TOP-LEVEL BROWSER NAVIGATIONS (`<a href>` / `window.location`), never fetch/XHR. They always use the web session (cookie) whatever the `Origin`/`Referer`, need no CSRF header, and always answer 302. Throttle `social-auth`: 20/min per IP (shared by both routes), plus the global 60/min; when it trips, the answer is a 302 to `{FRONTEND_URL}/login?social_error=rate_limited` (with `Retry-After`), not a JSON 429.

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

`GET /api/v1/account/orders?status=PENDING|CONFIRMED|CANCELLED|REFUNDED&page&per_page`, newest first (`status` optional, other value 422). Order shape (`items` are immutable purchase-time snapshots; see "Order payload (Sprint 4)" below for the complete shape incl. `number`, `payment`, `refunded_at`):
```json
{ "id": "<ULID public id>", "number": "ORD-7K3M9QXA", "status": "PENDING", "payment_status": "PENDING",
  "subtotal": Money, "discount": Money, "total": Money, "coupon_code": null,
  "created_at": "ISO", "fulfilled_at": null, "cancelled_at": null, "refunded_at": null,
  "items": [ { "package_name": "...", "package_type": "TEST_QUANTITY", "quantity": 1, "unit_price": Money,
    "original_unit_price": Money|null, "line_total": Money, "tests_total": 10, "unlimited_tests": false,
    "validity": { "value": 1, "unit": "MONTH" } | null } ],
  "payment": Payment-in-order|null }
```
`GET /api/v1/account/orders/{id}` -> `{ "data": Order }` plus `payments[]` (all payment attempts, incl. `instructions` while PENDING) and `timeline[]`; 404 when not the caller's. `POST /api/v1/account/orders/{id}/cancel`: see Sprint 4.

`GET /api/v1/account/payments`, newest first. Payment shape: `{ "id": "<ULID>", "order_id": "<order ULID>", "provider": "manual", "method": "bank_transfer", "status": "PENDING", "amount": Money, "is_test": false, "paid_at": "ISO|null", "created_at": "ISO" }` (no provider payloads or references).

## Audit log (internal)
`audit_logs` records: `auth.registered`, `auth.login`, `auth.login_failed` (keyed hash of the email, never the raw password), `auth.login_locked_out`, `auth.login_blocked_suspended`, `auth.password_changed`, `auth.password_change_failed`, `auth.password_reset`, `auth.email_changed`, `auth.email_change_failed`, `auth.session_revoked`, `auth.sessions_revoked_others`, `authz.denied`. No secrets, passwords or session ids.
ADR-012 adds: `auth.registered`, `auth.login` and `auth.login_blocked_suspended` with `after: { "via": "google|facebook" }` for social sign-ins, `auth.social_linked` / `auth.social_unlinked` `{ "via": "..." }`, and `auth.social_claimed_unverified` `{ "via": "google" }` when a Google sign-in claims an unverified account (that claim writes no separate `auth.social_linked`). All carry the request IP, user agent and request id. No provider tokens, provider ids or emails are written.

## Environment variables
`FRONTEND_URL` (mail links), `SESSION_DRIVER=database`, `SANCTUM_STATEFUL_DOMAINS`, `CORS_ALLOWED_ORIGINS`, `MAIL_MAILER=log` (dev), `QUEUE_CONNECTION`, `ADMIN_EMAIL`/`ADMIN_PASSWORD`, optional local-only `DEMO_CUSTOMER_EMAIL`/`DEMO_CUSTOMER_PASSWORD` (seeder skips silently when unset).

Sprint 4 additions (agents cannot edit `.env.example`; whoever owns it must copy these in). Read through `config/payments.php`, so they work with a cached config:

| Variable | Default | Meaning |
|---|---|---|
| `PAYMENTS_DEFAULT_PROVIDER` | `manual` | Provider used when an order has nothing to pay (100% coupon) and the preferred one in `GET /payment-methods` ordering. |
| `PAYMENTS_MANUAL_ENABLED` | `true` | Enable the bank-transfer provider (admin confirms). |
| `PAYMENTS_TEST_PROVIDER_ENABLED` | `false` | Enable the clearly labelled test provider. IGNORED (always off) when `APP_ENV=production`. |
| `PAYMENTS_TEST_WEBHOOK_SECRET` | unset | HMAC secret for `POST /webhooks/payments/test`. Unset = that webhook endpoint answers 404 (disabled). Never commit a real value; use a long random string. |
| `PAYMENTS_WEBHOOK_TOLERANCE` | `300` | Allowed clock skew in seconds for `X-Webhook-Timestamp`. |

Private website settings (Admin, S5; `is_public=false`, never returned by `/settings/public`): `payment_manual_instructions` (free text bank-transfer instructions, falls back to the older `bank_transfer_instructions`), `payment_manual_instruction_fields` (optional JSON list `[{ "label": "IBAN", "value": "..." }]`). Public settings used by commerce: `currency` (ISO code, default `USD`), `email_verification_required_for_checkout`.

Operations: the scheduler must run (`php artisan schedule:work` in dev, `* * * * * php artisan schedule:run` in production) for `entitlements:expire` (every 5 minutes). Access checks never depend on it.

# Commerce (Sprint 4)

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
The cart is resolved from the session user; there is no cart id. Another user's cart item id gives 404. Throttle `cart-write` 40/min per user on mutations (plus the global 60/min), `coupon` 10/min per user on `POST /cart/coupon`.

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
- Grant (inside confirmation) from the order-item `entitlement_plan` snapshot: one row per unit of quantity, `unique(order_item_id, sequence)`. Type A (`TEST_QUANTITY`): `tests_total` credits, no expiry unless the package has a validity AND `expires_with_duration`. B/C (`MONTHLY`/`YEARLY`): unlimited tests, `expires_at = starts_at + duration`. D (`HYBRID`): both limits when both are configured (`kind HYBRID`), or unlimited tests with a duration.
- Stacking (decision #6): quantity credits add up (the overview sums them); time-based entitlements queue: `starts_at` = the user's latest unexpired `expires_at` (state `SCHEDULED` until then). All units of one order item share one window.
- `canAccess(user, feature = '*', cost = 1)` and Gate `access-feature`; `consume(user, feature, idempotencyKey?, referenceType?, referenceId?, cost = 1)` atomically increments `tests_used` with ONE guarded UPDATE (never overspends under concurrency), writes `entitlement_usages` (`TEST_CONSUMED`) and throws `EntitlementDeniedException` (403) when nothing usable covers the feature. Selection: soonest expiry first, then unlimited before credits, so credits are preserved. An entitlement without feature rows covers every feature (`*`).
- Effective state is computed (expired/exhausted/scheduled/revoked) and never depends on the sweep: Artisan `entitlements:expire` (scheduled every 5 minutes) only flips stored status to `EXPIRED` / `EXHAUSTED`.

## Throttles added in Sprint 4
`cart-write` 40/min per user, `coupon` 10/min per user, `checkout` 10/min per user, `order-cancel` 10/min per user, `test-payment` 20/min per user, `admin-confirm` 30/min per user, `webhooks` 120/min per IP and provider. 429 `rate_limited` with `Retry-After`. All are in addition to the global 60/min (the webhook route uses only its own bucket).

## Notes and decisions to confirm (reversible defaults)
- Order number format `ORD-` + 8 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`; payment reference = order number.
- Free (total 0) orders stay PENDING until the confirmation service/admin confirms; the payment row has amount 0 and no instructions.
- Provider failures: a FAILED payment keeps the order PENDING; there is no customer "retry payment" endpoint in Phase 1 (place a new order).
- The Idempotency-Key fingerprint covers only `payment_method`; the cart contents are not part of it (the cart is consumed by the first request).

# Admin API (Sprint 5)

Everything under `/api/v1/admin/*` is ONE route group with `auth:sanctum`, `account.active`, `role:ADMIN` (the admin Form Requests re-check the `admin-access` gate). Guest 401 `unauthenticated`, customer 403 `forbidden` (audited `authz.denied`), suspended admin 403. An automated test iterates every `api/v1/admin` route in the router and asserts these four outcomes plus the middleware stack, so a new unprotected admin route fails the build. The standard error envelope applies. State-changing calls need the Sanctum CSRF header as usual.

Lists are paginated `{ data, links, meta }` (`page`, `per_page` default 15, max 50; audit log default 25, max 100) and invalid filter values give 422. `q` searches are `LIKE %term%` (the characters `%`, `_` and `\` are removed from the term). Dates `from`/`to` are `YYYY-MM-DD`, inclusive, applied to `created_at` (`to` must be >= `from`). Money is `{amount, currency}`. Every mutation below writes an `audit_logs` row (actor id and role, action, subject type and id, `before`, `after`, IP, user agent, request id). Keys named like `password|secret|token|authorization|api_key|remember|cookie` are replaced by `[redacted]`, and values of PRIVATE settings are never stored. A no-op (nothing changed) writes no row.

Additional error `reason` values (409 unless noted): `cannot_suspend_self`, `last_admin`, `cannot_change_own_role`, `role_requires_verified_active`, `order_not_cancellable`, `order_not_refundable`, `refund_requires_decision`, `partial_refund_unsupported`, `coupon_in_use`, `coupon_redeemed`, `currency_locked`, `not_confirmable`, plus the Sprint 4 confirmation reasons (`invalid_transition`, ...).

## GET /admin/overview?range=today|7d|30d|90d|all (default 30d)
```json
{ "data": { "range": "30d", "from": "ISO|null", "to": "ISO",
  "users": { "total": 12, "new_in_range": 3 }, "packages": { "active": 5, "total": 9 },
  "orders": { "total": 7, "by_status": { "PENDING": 1, "CONFIRMED": 5, "CANCELLED": 0, "REFUNDED": 1 } },
  "revenue": { "gross": Money, "refunded": Money, "net": Money },
  "pending_payments": { "count": 2, "amount": Money },
  "recent_transactions": [ AdminPayment ] } }
```
`gross` = real payments whose `paid_at` is in range, `refunded` = REFUNDED payments whose `refunded_at` is in range, `net = gross - refunded`, in the `currency` setting. TEST-provider payments (`is_test`) never count as revenue. `users.total`, `packages` and `pending_payments` are current totals (not range-bound); `orders` counts orders created in range. `recent_transactions`: latest 10 payments.

## Packages
| Method + path | Notes |
|---|---|
| `GET /admin/packages` | Filters `status`, `type`, `q` (name, slug, short description), `featured` (0/1), `archived=none` (default) / `with` / `only`, `sort=display_order` (default) / `newest` / `price_asc` / `price_desc` / `name`. |
| `POST /admin/packages` | 201 `{data: AdminPackage}`. |
| `GET /admin/packages/{id}` | Archived packages are viewable. |
| `PUT or PATCH /admin/packages/{id}` | Partial update; the MERGED state is re-validated. `validity_value` is capped per unit: DAY ≤ 3650, MONTH ≤ 120, YEAR ≤ 10 (entitlement dates are MySQL `TIMESTAMP`, limit 2038-01-19); same caps on create. `features`, when present, REPLACES the list (array order = display order); omitted = untouched. |
| `DELETE /admin/packages/{id}` | Archive (soft delete), 200 with `archived_at`. Idempotent. Hidden from the storefront; order history untouched. |
| `POST /admin/packages/{id}/restore` | Un-archive, 200. Idempotent. |

Body: `name` (2..160), `slug` (optional, `[a-z0-9-]`, unique including archived ones; generated from the name with `-2`, `-3` suffixes when omitted), `short_description` (2..300), `description`, `usage_restrictions`, `meta_title`, `meta_description`, `type`, `price_amount` (integer minor units, 0 only while not ACTIVE), `original_price_amount` (must be > price), `tests_total` (>=1), `unlimited_tests`, `validity_value` (1..65535) + `validity_unit` (`DAY|MONTH|YEAR`, set together), `expires_with_duration`, `status` (default DRAFT), `is_featured`, `display_order`, `max_quantity_per_order` (1..50), `features: [{ label, feature_key?, is_highlight? }]` (max 30). Tags are stripped from text. `currency` is NOT accepted: it follows the `currency` setting.

Type rules (422 with the field in `errors`): `TEST_QUANTITY` needs `tests_total` or `unlimited_tests`. `MONTHLY` needs a validity in `MONTH`, `YEARLY` in `YEAR`; both are stored with unlimited tests and `tests_total = null` (sending a `tests_total` is a 422) and `max_quantity_per_order` must be 1. `HYBRID` needs a validity and `tests_total` or `unlimited_tests`. `unlimited_tests = true` forbids `tests_total`. ACTIVE needs price > 0.

AdminPackage: the public package item fields plus `description, usage_restrictions, status, display_order, meta_title, meta_description, features: [{id, label, feature_key, is_highlight, sort_order}], order_items_count, archived_at, created_at, updated_at`. Audit: `package.created|updated|archived|restored` (full before/after snapshot incl. features). Editing or archiving a package never changes existing `order_items` snapshots or entitlements.

## Users
- `GET /admin/users` filters `q` (name or email), `role`, `status`, `verified` (0/1), `from`/`to` (registration date). Item: `{ id, name, email, phone, role, status, email_verified, orders_count, last_login_at, created_at }`.
- `GET /admin/users/{id}`: item plus `locale`, `avatar_emoji`, `learning_goals`, `onboarding_completed` (date of birth and gender are never exposed to admins, ADR-014), `orders_summary { count, by_status, total_paid }`, `entitlements` (customer Entitlement shape, latest 50) and `recent_orders` (latest 5).
- `PATCH /admin/users/{id}/status` body `{ status: ACTIVE|SUSPENDED, reason }` (`reason` 3..500, required when suspending). Suspending revokes every session of the user and rotates its remember token ("remember me" cookies stop working). 409 `cannot_suspend_self`; 409 `last_admin` when no other ACTIVE admin would remain. Same status again is a no-op. Audit `user.suspended|activated` (`after.reason`).
- `PATCH /admin/users/{id}/role` body `{ role: CUSTOMER|ADMIN, current_password }`: re-authenticates the acting admin (422 `errors.current_password`). 409 `cannot_change_own_role`, `last_admin` (demotion), `role_requires_verified_active` (promotion needs an ACTIVE user with a verified email). Throttle `admin-sensitive` 5/min. Audit `user.role_changed`.
- There is no other user write endpoint: roles and statuses can never be set through mass assignment.

## Orders
- `GET /admin/orders` filters `status`, `payment_status`, `user_id`, `from`/`to`, `q` (order number, public id, billing email, customer name or email), newest first. Item = the Order shape plus `user {id, name, email}`, `billing_email`, `cancel_reason`.
- `GET /admin/orders/{id}` ({id} = order ULID): detailed order payload (payments, timeline) plus `ip_address`, `entitlements[]` and `refund { refundable, tests_consumed, amount }`.
- `POST /admin/orders/{id}/cancel` body `{ reason? }`: PENDING only; payment becomes CANCELLED, order CANCELLED (`cancel_reason: admin_cancelled`). Idempotent for CANCELLED; 409 `order_not_cancellable` for paid/refunded orders. Audit `order.cancelled` (+ `payment.cancelled`).
- `POST /admin/orders/{id}/refund` body `{ reason?, amount?, allow_consumed? }`, throttle `admin-sensitive`. Decision #7 through `PaymentConfirmationService::refund()`. A FULL refund (omit `amount` or send the paid amount) of an order whose tests were not consumed revokes its entitlements (`revoke_reason: refund`), sets payment and order REFUNDED and releases the coupon redemption: 200 `{ data: Order, meta: { outcome: "processed", entitlements_revoked } }`. Consumed tests: 409 `refund_requires_decision` (`data.tests_consumed: true`, audit `payment.refund_needs_review`) until the admin resends with `allow_consumed: true`. `amount` below the paid amount (partial): 409 `partial_refund_unsupported` (`data.paid_amount`; Phase 1 has no partial state, nothing changes). `amount` above the paid amount or `< 1`: 422. Already REFUNDED: 200 with `outcome: "ignored"`. Not paid: 409 `order_not_refundable`. Audit `order.refunded` (`after.reason`, `allow_consumed`, `tests_consumed`) + `payment.refunded`.

## Payments
- `GET /admin/payments` filters `status` (use `FAILED` to review failed payments), `provider`, `is_test`, `from`/`to`, `q` (payment id, provider reference, order number, customer email). Item: `{ id, order_id, order_number, order_status, user, provider, method, status, amount, provider_reference, is_test, failure_reason, paid_at, failed_at, refunded_at, created_at }`.
- `GET /admin/payments/{id}`: item plus `confirmed_by` and `events[]` (`type, result, signature_valid, processed_at, created_at`; no payloads).
- `POST /admin/payments/{id}/confirm`: unchanged from Sprint 4 (idempotent; replays grant nothing and return `meta.already_confirmed: true`). Throttle `admin-confirm`.
- `POST /admin/payments/{id}/fail` body `{ reason }` (required, 3..255): marks a PENDING manual payment FAILED (order stays PENDING, can still be verified later). Idempotent; 409 `invalid_transition` once PAID/REFUNDED/CANCELLED, 409 `not_confirmable` for providers without manual control. Returns `{ data: AdminOrder (detailed), meta: { outcome } }`. Audit `payment.failed`.

## Coupons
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
`admin-write` 60/min per admin (other admin mutations), `admin-upload` 10/min (logo), `admin-sensitive` 5/min (role change, refund), `admin-confirm` 30/min (unchanged). All in addition to the global 60/min; 429 `rate_limited`.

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
