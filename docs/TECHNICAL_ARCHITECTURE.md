# Technical Architecture (Sprint 0, design only)

## 0. Current baseline (inspected)
- Backend: Laravel ^13.17, PHP ^8.3, `laravel/tinker`, dev: pint, pail, pao, phpunit ^12.5 (Pest and Sanctum NOT installed). Migrations: users, cache, jobs only. Routes: `GET /api/health` -> `HealthController` (invokable, no DB). Tests: `Feature/HealthTest`, examples.
- Frontend: React 19, Vite 8, TypeScript 7, oxlint, Testing Library, vitest, jsdom. Files: `App.tsx`, `HealthPage.tsx(+css,+test)`, `api/health.ts(+test)`. No router, no `test` script in package.json yet (CLAUDE.md mentions `npx vitest run`).
- Contract: `docs/api-contract.md` documents only health + CORS (origins from `CORS_ALLOWED_ORIGINS`).

## 1. Backend layering
```
routes/api.php  ->  Middleware (auth, role, throttle, verified)
  -> Controller (thin: authorize, validate, call service, return Resource)
     -> FormRequest (validation + authorize())
     -> Policy / Gate
     -> Service / Action classes (business rules, transactions)
        -> Eloquent Models (relations, scopes, casts to enums)
        -> PaymentProvider interface (adapters)
     -> API Resource (output shaping; never return models directly)
  Events -> Listeners (queued) / Jobs / Notifications / Scheduler
```
Directory plan under `app/`:
- `Http/Controllers/Api/V1/{Public,Auth,Customer,Admin}/...`, `Http/Requests/...`, `Http/Resources/...`, `Http/Middleware/EnsureRole`, `RequestId`.
- `Models/`, `Enums/`, `Policies/`.
- `Services/`: `PackageService`, `CartService`, `PricingService` (totals, coupon math, pure and unit-tested), `CouponService`, `CheckoutService` (create order + payment intent), `PaymentService` (confirm/fail/refund), `EntitlementService` (activate, can, consume, expire), `AuditLogger`, `SettingsService`.
- `Payments/`: `PaymentProvider` interface, `ManualPaymentProvider`, `TestPaymentProvider`, `PaymentProviderManager` (resolves by config), DTOs `PaymentIntent`, `WebhookResult`.
- `Events/`: `OrderPlaced`, `PaymentConfirmed`, `PaymentFailed`, `EntitlementActivated`, `EntitlementExpiring`. `Listeners/` queued (emails). `Jobs/`: `ExpireEntitlements`, `SendEntitlementExpiryReminder`, `CancelStalePendingOrders`.
Rule: controllers hold no business logic; services never touch `Request`; order logic never imports a concrete provider.

### 1.1 Payment provider abstraction
```php
interface PaymentProvider {
  public function name(): string;
  public function createPayment(Order $order, Payment $payment): PaymentIntent; // redirect url / instructions / client secret
  public function verifyCallback(Request $r): WebhookResult; // signature check, returns event id, provider ref, status, amount
  public function refund(Payment $p, int $amount): RefundResult; // may throw Unsupported
}
```
- Config `config/payments.php`: `default` from env `PAYMENT_PROVIDER`, per-provider credentials from env only. Registered providers: `manual` and `test`.
- `manual`: customer sees bank-transfer instructions (from website_settings), payment stays PENDING; an ADMIN confirms via admin endpoint (authorized, audited, stores `confirmed_by`). This is the production-safe default with no credentials.
- `test`: instantly "pays" through a sandbox-labelled flow. HARD GUARD: provider refuses to register unless `app()->environment(['local','testing'])` or explicit `PAYMENT_ALLOW_TEST_PROVIDER=true` and never in `production`; every payment carries `is_test=true`; UI shows a visible TEST banner. Never simulates success in production.
- Real gateways (Stripe, VNPay, etc.) are added later as new classes; they need credentials, which only the owner can supply (do not invent).
- Confirmation only through `PaymentService::confirm()` fed by (a) verified webhook route `POST /api/v1/payments/webhooks/{provider}` (no auth, signature verified, CSRF-exempt, throttled, raw body kept) or (b) admin confirm. Redirect/return URLs from the browser never activate anything.

### 1.2 Confirmation + activation transaction
See DATABASE_DESIGN section 6. Single `DB::transaction` with `lockForUpdate`, idempotent via `payment_events` unique + `orders.fulfilled_at` + unique(order_item_id, sequence). Events dispatched `afterCommit`. Queue connection `database` in dev, `sync` in tests.

### 1.3 Scheduled expiry
`routes/console.php`: `Schedule::job(ExpireEntitlements)->everyFiveMinutes()->withoutOverlapping()`; `CancelStalePendingOrders` hourly (pending > N hours per config); daily expiry reminders. Needs a real cron (`* * * * * php artisan schedule:run`) in production plus a queue worker (supervisor/systemd). Access checks never rely on the job (computed from `expires_at`), the job only syncs status and sends notices.

## 2. Authentication and authorization
Decision: Laravel Sanctum, SPA cookie (stateful) mode. Justification: first-party SPA on same registrable domain (e.g. `app.example.com` + `api.example.com`, or same-origin behind a reverse proxy `/api`); HttpOnly session cookie is not readable by XSS (unlike a bearer token in localStorage), gives server-side session revocation, "session management" (list/logout other devices via `sessions` table or `logoutOtherDevices`), and built-in CSRF protection. Costs: needs CSRF cookie round trip (`GET /sanctum/csrf-cookie`), `SESSION_DOMAIN`, `SANCTUM_STATEFUL_DOMAINS`, CORS `supports_credentials=true` with explicit origins, and same-site hosting (different registrable domains would break it; fallback: Sanctum personal access tokens with short expiry, kept in memory, same policies). This is a major architecture decision: request owner approval (Sprint 0 gate).
- Dev: Vite dev server proxy `/api` + `/sanctum` to `localhost:8000` so cookies are same-origin and CORS is moot; alternatively `localhost:5173` + `localhost:8000` (same site) with credentials.
- Endpoints (v1): register, login, logout, `GET /me`, forgot-password, reset-password, email verification (`/email/verify/{id}/{hash}` signed, resend throttled), change password, update profile.
- Passwords: bcrypt/argon2 via Laravel `Hash` (default), rules `Password::min(10)->uncompromised()` in production, regenerate session on login, invalidate on password change.
- Roles: `users.role` enum. Middleware `role:ADMIN` (alias registered in `bootstrap/app.php`) on the entire `/api/v1/admin/*` group, plus per-resource Policies (defense in depth). Admin routes return 403 for customers (404 optional to hide existence). Suspended users blocked at login and by middleware. Gate `access-feature` for Phase 2.
- Email verification: required (`verified` middleware) for checkout and dashboard purchase actions; browse and register work unverified. Mail via `log` driver in dev, SMTP in prod (env). Assumption: verification required before paying (open decision).
- Rate limiting (named limiters in `AppServiceProvider`): `login` 5/min per email+IP, `register` 10/hour per IP, `password-reset` 5/hour, `contact` 5/hour per IP, `checkout` 20/min per user, `api` 60/min default, `webhook` 120/min per IP, admin 120/min per user. 429 uses the standard error format with `Retry-After`.

## 3. API design
- Prefix `/api/v1`. `GET /api/health` stays unversioned (infra probe, contract already published). Breaking changes go to `/v2`; additive changes stay in v1. Deprecation via `Deprecation`/`Sunset` headers.
- Public: `GET /packages` (filters `type, min_duration, tests, q`, `sort=price|-price|popular`, pagination), `GET /packages/{slug}`, `GET /settings/public`, `POST /contact`, `POST /coupons/validate` (throttled).
- Customer (auth): cart (`GET/PUT/DELETE /cart`, items), `POST /checkout` (Idempotency-Key header), `GET /orders`, `GET /orders/{publicId}`, `POST /orders/{id}/cancel` (if unpaid), `GET /payments`, `GET /entitlements`, `GET /dashboard/overview`, profile.
- Admin (`/admin/...`): dashboard stats, packages CRUD + archive/restore, users (list/search/filter/show/suspend), orders (list/show/cancel/refund), payments (list/confirm manual/fail), coupons CRUD, settings, contact messages, audit logs (read-only).
- Pagination: `paginate()` with `meta` + `links`, max `per_page` 50. Lists use eager loading and `select` of needed columns; Resources use `whenLoaded`.
- Success shape: `{ "data": ..., "meta": {...} }` (Laravel Resource default). Dates ISO 8601 UTC. Money returned as `{ "amount": 12900, "currency": "USD" }` integers; frontend formats via `Intl.NumberFormat`.
- Error format (all API errors, forced JSON via `Accept` middleware and exception renderer in `bootstrap/app.php`):
```json
{ "message": "Human readable summary", "code": "validation_failed", "errors": { "email": ["..."] }, "request_id": "01J..." }
```
 `code` is a stable machine string (`unauthenticated`, `forbidden`, `not_found`, `validation_failed`, `rate_limited`, `payment_unverified`, `coupon_invalid`, `conflict`, `server_error`). Statuses: 401, 403, 404, 409 (state conflicts), 422 (validation), 429, 5xx without stack traces when `APP_DEBUG=false`. `errors` only on 422.
- Contract maintenance: every endpoint added to `docs/api-contract.md` first (backend owns it). Consider generating OpenAPI later (Scribe or Scramble) to keep frontend types in sync (open decision, dev-only dependency).

## 4. Logging and observability
- `RequestId` middleware sets `X-Request-Id` (accept inbound or generate ULID), added to log context and error body.
- Channels: `daily` (14 days) for app, dedicated `payments` channel (all provider calls/webhooks, redacted: never log card data, secrets, full payloads with PII), `audit` is DB table (admin actions) not log. Production errors to stderr/JSON for the host plus optional Sentry (needs DSN, owner decision). Laravel `pail` for dev.
- Log levels: auth failures `warning`, webhook signature failures `warning` with IP, unexpected `error`. Never log passwords/tokens (`dontFlash`).
- Health: keep `/api/health` DB-free (liveness). Optionally add `/api/health/ready` (DB + cache ping) later, not public-detailed.

## 5. Security checklist (OWASP-aligned)
- A01 Access control: server-side Policies on every owned resource (`order->user_id === auth id`), admin middleware, scoped queries (`auth()->user()->orders()`), `public_id` instead of incrementing ids, IDOR tests.
- A02 Crypto: HTTPS only (HSTS at proxy), Laravel `Hash`, `APP_KEY` secret, encrypted cookies, secure+HttpOnly+SameSite=Lax cookies (`SESSION_SECURE_COOKIE=true` in prod).
- A03 Injection: Eloquent/query builder bindings only, no raw SQL with user input, whitelist sort/filter columns, Form Request validation, output through Resources; React escapes by default, never `dangerouslySetInnerHTML` (admin-authored HTML such as detailed descriptions rendered as sanitized markdown, e.g. DOMPurify, or plain text).
- A04 Insecure design: server-calculated prices, state machines, idempotency, coupon limits under lock, no entitlement before verified payment.
- A05 Misconfig: `APP_DEBUG=false` in prod, no `.env` in git, security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options/frame-ancestors`, CSP set on the frontend host with nonce-free strict policy), CORS explicit origins (no `*` with credentials), disable unused routes (`web.php` welcome).
- A06 Components: `composer audit`, `npm audit` in CI, Dependabot/Renovate.
- A07 Auth failures: throttling, lockout via limiter, password policy, session regeneration, email verification, generic messages on login/forgot (no account enumeration; register may leak existence, mitigate with throttle).
- A08 Integrity: webhook signature verification and constant-time compare, lock files committed, signed email URLs.
- A09 Logging: audit_logs for admin actions, request ids.
- A10 SSRF: no server-side fetch of user URLs. File uploads (logo only, admin): mimes whitelist, size cap, store on non-executable disk, re-encode if possible, SVG avoided or sanitized.
- Mass assignment: `$fillable` explicit, never `$guarded=[]`; `role`, `status`, `email_verified_at` never fillable from requests.
- CSRF: Sanctum SPA cookie flow + `X-XSRF-TOKEN` (axios/fetch wrapper reads cookie). Webhook routes excluded from CSRF only (they use signatures).
- Secrets: all in env (`.env.example` documents names with empty values): `APP_KEY`, `DB_*`, `MAIL_*`, `PAYMENT_*`, `SEED_ADMIN_*`, `SANCTUM_STATEFUL_DOMAINS`, `SESSION_DOMAIN`, `CORS_ALLOWED_ORIGINS`, `FRONTEND_URL`. Frontend `VITE_*` vars are public by definition: never put secrets there.
- Privacy: Terms/Privacy/Refund pages, contact message retention policy, account deletion/anonymization (decision).
- Contact form: honeypot + throttle (+ optional captcha later, needs vendor key).

## 6. Testing strategy
- Backend: PHPUnit is installed; add Pest (`pestphp/pest`, `pest-plugin-laravel`) for readability (the agent definition and CLAUDE.md mention Pest/PHPUnit; both can coexist, existing tests keep running). `RefreshDatabase` on in-memory SQLite, factories everywhere, `Queue/Event/Mail::fake()`.
  - Unit: `PricingService` (discount math, rounding, caps), enum transitions, entitlement `isUsable`.
  - Feature: every endpoint for 200/401/403/404/422/429; authorization matrix (customer vs admin vs guest, other user's order); checkout totals ignore client prices; coupon limits; payment webhook idempotency (same event twice = one activation); concurrent activation protection (constraint); manual confirm by admin only; test provider disabled in production env; expiry job; entitlement consume and exhaust; price snapshot stays after package edit/archive; audit log rows written.
  - Run: `php artisan test` (in `backend/`), `vendor/bin/pint --test`. Add a MySQL/PG CI job for locking behavior.
- Frontend: Vitest + RTL (add `"test": "vitest run"` script and vitest config; jsdom setup exists), MSW for API mocks, type-check `tsc -b`, `oxlint`. Component tests for design-system components (a11y roles) and forms.
- E2E (qa-engineer, `e2e/`): Playwright flows: browse -> register -> verify (mail log) -> add to cart -> checkout manual -> admin confirms -> entitlement visible; dark/light; viewports 320/768/1024/1440; axe accessibility scan.
- Quality gate per sprint: build + typecheck + tests green, evidence recorded in `docs/qa/`.

## 7. Frontend architecture
- Stack: React 19 + TS + Vite. Folder layout: `src/app` (providers, router), `src/features/{packages,auth,cart,checkout,orders,dashboard,admin,contact}` (api, hooks, components, types), `src/components/ui` (design-system primitives), `src/components/layout`, `src/lib` (api client, format, env), `src/styles` (tokens), `src/pages` (route components), `src/test`.
- Routing: `react-router` v7 (data router). Route groups: public layout, auth layout, customer dashboard layout (`RequireAuth`), admin layout (`RequireRole ADMIN`; UI guard only, server enforces). All page components `React.lazy` with Suspense skeletons; admin bundle is a separate chunk never loaded by customers. Route-level error boundaries; 404 page.
- Server state: TanStack Query (caching, retries, invalidation after mutations, devtools in dev). Client state: React context for auth user and theme, a small store (context + reducer, or Zustand if needed) for cart (guest cart in localStorage merged on login). Avoid Redux.
- API client: single `src/lib/api.ts` wrapping `fetch` (no axios needed): base URL from `VITE_API_URL` (empty in proxy mode), `credentials: 'include'`, JSON headers, CSRF cookie bootstrap and `X-XSRF-TOKEN`, response parsing into typed `ApiError {status, code, message, errors}`, 401 handling (clear auth, redirect to login), 419 retry once after refreshing CSRF, request abort via signals, request id surfaced in error toasts. The existing `api/health.ts` becomes the first consumer pattern.
- Types: hand-written TS types per feature mirroring the contract; optional later generation from OpenAPI. Zod schemas for runtime validation of forms (and optionally responses).
- Forms: React Hook Form + Zod resolver; client validation mirrors server rules, server 422 `errors` mapped onto fields; accessible labels, `aria-invalid`, `aria-describedby`.
- Theming: CSS custom properties tokens (color, type scale, spacing, radius, shadow, motion, breakpoints) in `src/styles/tokens.css`; `[data-theme="dark|light"]` on `<html>`; first visit follows `prefers-color-scheme`, choice persisted in localStorage; an inline script in `index.html` sets the theme before paint to avoid flash; `transition` on colors with reduced-motion override. Plain CSS modules or a single global CSS with BEM-like classes (no Tailwind decision: owner/ui-ux to confirm; minimal dependency path = CSS variables + CSS modules). Fonts self-hosted (variable font, `font-display: swap`).
- Animation: CSS transitions first; `motion` (framer-motion successor, tree-shakeable, ~lazy domMax) only for page transitions/scroll reveal if needed, or `IntersectionObserver` + CSS for reveal; counters via small rAF hook. All gated by `prefers-reduced-motion`.
- Images: optimized (WebP/AVIF, `srcset`, width/height to avoid CLS, `loading="lazy"` below the fold, hero `fetchpriority=high`), logo SVG.
- Performance: route code splitting, vendor chunk splitting via `build.rollupOptions.output.manualChunks`, bundle budget (initial JS < ~200 KB gzip), Lighthouse checks in QA.
- Accessibility: semantic landmarks, focus management on route change, focus-trapped modals (native `<dialog>` or Radix primitives, see dependencies), keyboard-operable dropdowns, contrast AA in both themes, skip link.
- Money/dates formatting with `Intl`. i18n: English only in Phase 1 (decision), strings centralized to allow later i18n.

### 7.1 SEO strategy and SPA risks
Risk: a client-rendered SPA serves an empty `<div id="root">` to crawlers that do not run JS well (Googlebot does render but delayed; Bing/social scrapers/Open Graph previews often do not). Package pages and the home page are the revenue-critical SEO surfaces.
Mitigation tiers (recommend Tier 1 now, decide Tier 2 at S2 kickoff, owner approval since architecture-level):
1. Tier 1 (default, no extra infra): `react-helmet-async` (or React 19 native `<title>/<meta>` hoisting) for per-route title/description/canonical/OG; real `<a href>` links with clean URLs (`/packages/{slug}`, history mode, server fallback to index.html); semantic HTML; `sitemap.xml` generated by the backend from active packages (`/sitemap.xml`) and `robots.txt` disallowing `/admin`, `/dashboard`, `/checkout`; JSON-LD (`Organization`, `Product`/`Offer` for packages) injected client-side; static-ish `index.html` with default meta and a `<noscript>` content summary; fast LCP. Honest expectation: indexable by Google, weaker on social previews.
2. Tier 2 (if SEO is a business priority): prerender public routes at build time (e.g. `vite-plugin-ssg`/`vite-react-ssg` or a prerender step with Playwright for static pages: Home, About, Contact, legal; package pages need data so use build-time fetch plus webhook rebuild, or a prerender-on-demand proxy such as a Node edge function). Full SSR (Next.js/Remix) would be a rewrite of the stack and is NOT recommended unless the owner changes the decision.
3. Authenticated areas (dashboard, admin, checkout) are `noindex`.
Also: social preview images, canonical URLs to avoid filter-param duplicates (`/packages?type=...` canonical to `/packages`), 404 status for unknown package slug is impossible with pure SPA without server help (soft 404 risk): mitigate with prerender or reverse-proxy rule that returns 404 for unknown slugs via a backend lookup.

## 8. Reuse of the existing health endpoint and page
- Keep `GET /api/health` exactly as contracted (unversioned, DB-free, CORS verified by `HealthTest`). Use it as: (a) deploy liveness probe and uptime monitor, (b) smoke test target for QA/E2E, (c) frontend connectivity check.
- `HealthController` pattern (invokable, thin) is the template for new controllers; its CORS config and `CORS_ALLOWED_ORIGINS` env are extended (add `supports_credentials`, `allowed_methods` all, header `X-XSRF-TOKEN, X-Requested-With, Idempotency-Key`) and the contract updated.
- Frontend: `api/health.ts` is refactored onto the shared API client (keeping its test passing); `HealthPage` is retained as a hidden diagnostics route `/status` (useful to QA, noindex, may be restricted in production), and `App.tsx` is replaced by the router shell. Existing tests (`HealthTest`, `HealthPage.test`, `health.test`) remain as regression gates throughout all sprints.

## 9. Dependencies to add (nothing installed during Sprint 0)
Backend (composer):
- `laravel/sanctum` (SPA cookie auth, CSRF, optional tokens). Run `php artisan install:api` flow is not needed in cookie mode; publish config and migration only if tokens used.
- `pestphp/pest` + `pestphp/pest-plugin-laravel` (dev) per project convention; optional `pestphp/pest-plugin-arch` to enforce layering (controllers must not use DB facade).
- Optional/dev: `dedoc/scramble` or Scribe for OpenAPI docs (decision); `larastan/larastan` for static analysis (recommended, dev); `spatie/laravel-query-builder` NOT adding (small whitelist filters in-house keeps dependencies minimal). `sentry/sentry-laravel` only with owner DSN. Payment SDKs only when a real gateway is approved.
- Note: backend `CLAUDE.md` contains Laravel Boost bootstrap instructions (`composer require laravel/boost --dev`); not executed in Sprint 0 because installing is out of scope. Decide at S1 whether to add it (dev-only).
Frontend (npm), kept minimal:
- `react-router` (routing), `@tanstack/react-query` (data fetching/cache), `react-hook-form` + `zod` + `@hookform/resolvers` (forms), `clsx` (class names), `react-helmet-async` (SEO tier 1; skip if React 19 head hoisting suffices), `dompurify` + a small markdown renderer only if admin-authored rich text is adopted, `motion` or none (lightweight animation), accessible primitives: `@radix-ui/react-dialog`, `-dropdown-menu`, `-toast` OR native `<dialog>`/own implementations (decision: prefer Radix for a11y correctness over hand-rolling focus traps), `lucide-react` icons (tree-shaken), chart lib for admin overview only if charts are required (`recharts`, lazy-loaded in the admin chunk; otherwise sparkline in SVG).
- Dev: `msw`, `@playwright/test` (root `e2e/`), `@axe-core/playwright`, vitest `@vitest/coverage-v8`. Add `test` and `typecheck` scripts.
- Rejected for now: Redux, axios, Tailwind/MUI (distinctive custom design system required), moment (use `Intl`).

## 10. Deployment notes (no deployment is performed without owner approval)
- Topology: static frontend build (`dist/`) on CDN/Nginx; Laravel behind PHP-FPM (Nginx) or Octane; same registrable domain (`example.com` + `api.example.com`) or reverse proxy `/api` to the same origin (preferred: removes CORS/cookie issues and simplifies SEO).
- Nginx: SPA fallback `try_files $uri /index.html`, long cache for hashed assets, no-cache `index.html`, gzip/brotli, security headers, HSTS.
- Backend release: `composer install --no-dev -o`, `php artisan config:cache route:cache event:cache view:cache`, `php artisan migrate --force` (forward-only, DB backup first), `storage:link`, queue worker under supervisor with restart on deploy (`queue:restart`), cron for `schedule:run`.
- Env per environment, secrets from host secret manager; `APP_ENV=production`, `APP_DEBUG=false`, `PAYMENT_ALLOW_TEST_PROVIDER` unset. Database: MySQL 8/PostgreSQL managed with automated backups; SQLite never in production.
- CI (GitHub Actions or equivalent): backend (pint, larastan, tests on SQLite + one MySQL/PG job, composer audit), frontend (oxlint, tsc, vitest, build, npm audit), E2E on preview. Artifacts: build output only; `.env*` never committed.
- Observability: uptime check on `/api/health`, error tracking, log shipping, backup restore drill before launch.
- Production deploy requires explicit owner approval (working rules).

## 11. Decisions needing owner approval (summary)
1. Auth mode: Sanctum SPA cookie (recommended) and same-site hosting. 2. Payment: launch with manual bank-transfer confirmation or provide a real gateway and credentials; test provider restricted to non-production. 3. Email verification required before purchase. 4. SEO tier (1 vs prerender). 5. Production DB engine and hosting. 6. Entitlement business rules A1-A11 in DATABASE_DESIGN section 10. 7. Currency and tax/invoice requirements. 8. Refund policy and who may refund. 9. Styling approach (CSS variables + modules vs Tailwind) with ui-ux-designer. 10. Add Laravel Boost / Larastan / OpenAPI tooling.
