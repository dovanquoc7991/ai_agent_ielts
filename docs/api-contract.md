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

Not under `/api`. `application/xml` sitemap with absolute URLs built from env `FRONTEND_URL` (default `http://localhost:5173`): static routes plus `/packages/{slug}` with `lastmod`, only ACTIVE non-archived packages.

## CORS and cookies (Sanctum SPA mode)

- Applies to `/api/*` and `/sanctum/csrf-cookie`. Allowed origins: `http://localhost:5173` and `http://127.0.0.1:5173` (env `CORS_ALLOWED_ORIGINS`; never wildcard).
- `Access-Control-Allow-Credentials: true`. Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS. Allowed headers: `Content-Type, Accept, Authorization, X-XSRF-TOKEN, X-Requested-With, Idempotency-Key, X-Request-Id`. Exposed: `X-Request-Id, Retry-After`.
- Stateful SPA domains: env `SANCTUM_STATEFUL_DOMAINS` (default includes `localhost:5173`, `127.0.0.1:5173`). Frontend must use `credentials: 'include'`, call `GET /sanctum/csrf-cookie` before the first state-changing request, and send `X-XSRF-TOKEN`.
- Preflight `OPTIONS /api/health` with `Origin: http://localhost:5173` returns 2xx with `Access-Control-Allow-Origin: http://localhost:5173`.
- Auth endpoints (login/register/logout) are not implemented yet (Sprint 3).
