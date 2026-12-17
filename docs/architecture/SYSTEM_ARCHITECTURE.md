# System Architecture

Status: NOT APPROVED (DRAFT)

This document becomes the authoritative architecture baseline only after explicit human approval.

The sections below describe the **as-built Phase 1 architecture**, verified against the repository on 2026-11-29. They are based on the former `docs/TECHNICAL_ARCHITECTURE.md` (Sprint 0 design, recoverable from git history at `53f32c0`), corrected to the actual code. Accepted decisions are recorded in `docs/decisions/`. Proposed future architecture belongs in `ARCHITECTURE_PROPOSAL.md`.

## 1. Architecture Overview

A single-page React web application talks to a Laravel JSON API over HTTPS, same-site, with Sanctum cookie sessions. One relational database is used: MySQL 8.4 in every environment (ADR-007). There are no microservices, no message broker and no separate worker service beyond Laravel queues and the scheduler.

```
Browser (React SPA, frontend/)  --HTTPS, cookies + XSRF-->  Laravel API (backend/, /api/v1)  -->  Database
                                                              |-> Queue (mail, notifications)
                                                              |-> Scheduler (entitlements:expire every 5 min)
                                                              |-> Payment providers (manual, test) + signed webhooks
```

## 2. System Context

| Actor | Access |
|---|---|
| Guest | Public site, package catalog, guest cart (localStorage), contact |
| Customer (`CUSTOMER`) | Account, cart, checkout, orders, payments, entitlements |
| Admin (`ADMIN`) | Back office under `/admin` (UI) and `/api/v1/admin` (API) |
| Payment provider | `POST /api/v1/webhooks/payments/{provider}` (HMAC-signed) |
| Mail | Verification, password reset and contact notifications (queued) |

## 3. Application Boundaries

- `frontend/` holds UI, client state, presentation of localization and theme, and API calls. It never accesses the database.
- `backend/` holds business rules, authorization, validation, persistence, payments and entitlements.
- `e2e/` holds Playwright tests against running servers.
- `scripts/` holds the local setup/start/stop tooling for macOS/Linux and Windows.
- There are no `shared/` or `mobile/` packages yet.

## 4. Frontend Architecture

- **Stack:** React 19 with TypeScript, Vite, `react-router` data router with lazy route modules, TanStack Query for server state, React Context for auth/cart/theme/toast, react-hook-form with zod for forms, plain CSS with tokens (ADR-008).
- **Layout:** `src/api` (fetch client, typed contracts, query keys), `src/components/{ui,layout,motion}`, `src/layouts`, `src/router` (routes and guards `RequireAuth`, `GuestOnly`, `RequireAdmin`), `src/pages/*` (thin route components), `src/features/*` (account, admin, auth, cart, checkout, commerce, contact, faq, home, orders, packages), `src/theme`, `src/seo`, `src/styles`, `src/test`.
- **API client:** `credentials: 'include'`, CSRF bootstrap via `/sanctum/csrf-cookie`, a single retry on 419, a global 401 handler, and typed `ApiError` parsed from the error envelope.
- **Guards are UX only.** The server enforces every permission.

## 5. Backend Architecture

```
routes/api.php -> middleware (RequestId, auth:sanctum, account.active, role:ADMIN, ensure.verified, throttle:*)
  -> Controller (thin; app/Http/Controllers/Api/V1/{Public,Auth,Account,Commerce,Admin,Webhooks})
     -> FormRequest (validation; admin requests extend AdminRequest using the admin-access gate)
     -> Policy / Gate (OwnedResourcePolicy family, admin-access, access-feature)
     -> Service (app/Services/{Admin,Cart,Entitlements,Orders,Payments,Pricing}; transactions, row locks)
        -> Eloquent models (string-backed enums with canTransitionTo)
        -> PaymentProvider interface (Manual, Test)
     -> API Resource (app/Http/Resources/Api/V1)
Errors -> app/Exceptions/ApiErrorResponder.php (single envelope)
```

- Simple reads, such as the account dashboard and the public package list, query Eloquent directly in the controller.
- The project has no Jobs, Events, Listeners or Actions directories. Mail and notifications are queued.
- Payment confirmation and entitlement grant run in one DB transaction with `lockForUpdate`. They are idempotent through unique constraints: `payment_events(provider, event_id)`, `payments(user_id, idempotency_key)` and `user_entitlements(order_item_id, sequence)`.
- Scheduler: `entitlements:expire` runs every five minutes. Access checks compute expiry live, so the job only syncs the stored status.
- The documented `CancelStalePendingOrders` job and expiry reminder emails were **not built**.

## 6. Database Architecture

See `docs/database/SCHEMA.md` and ADR-007. Seven forward-only project migrations. Money is stored as integer minor units (ADR-004). Financial foreign keys use restrict-on-delete. Orders and order items carry price snapshots.

## 7. API Architecture

See `docs/api/API_CONTRACT.md` and ADR-003.

- `/api/v1` plus an unversioned `/api/health`.
- Envelopes are `{data}` or `{data, links, meta}`.
- The error envelope is `{message, code, reason?, errors?, request_id}`.
- Writes that may be retried use an `Idempotency-Key` header.
- About 20 named rate limiters sit on top of a global limit of 240 requests per minute per signed-in user (60 per IP for guests).

## 8. Shared Modules

None yet. API types are written by hand on the frontend in `src/api/*`; no OpenAPI generation exists. Reuse for a future mobile client would happen at the API contract level.

## 9. AI Integration

Not implemented. See `docs/features/ai-learning.md` (DRAFT).

## 10. Payment Integration

See ADR-006.

- `manual` provider: bank transfer, confirmed by an admin.
- `test` provider: blocked when `APP_ENV=production`.
- There is no real gateway.
- Monthly and yearly packages grant time-limited entitlements; there is no recurring billing (ADR-005).

## 11. Localization and Theming

- **Localization:** none implemented. The UI is English only and its strings are hardcoded (decision #4). `users.locale` exists, but nothing reads it.
- **Target:** English and Vietnamese (`docs/product/LOCALIZATION.md`, DRAFT).
- **Theming:** Light, Dark and System are implemented (`ThemeProvider`, a no-flash inline script, `tokens.css`). The preference is stored in localStorage only.

## 12. Security

- Cookie sessions stored in the database, with CSRF protection.
- Server-side role and ownership checks.
- Signed, deduplicated webhooks.
- Audit log of admin and security events.
- Logo upload restricted to PNG, JPEG or WebP, with metadata stripped.
- Open findings SEC-01..05 (production cookie and origin defaults, the test-provider guard, trusted proxies, security headers, the session driver) are tracked in `.claude/context/knowledge/KNOWN_ISSUES.md`. The full review is in `docs/qa/security-review.md`.

## 13. Infrastructure

- **Local:** `scripts/setup|start|stop` (`.sh`, `.ps1`, `.cmd`). The API runs on `127.0.0.1:8000` and the web app on `:5173`; mail uses the log mailer.
- **No CI pipeline exists.** No deployment has been performed or approved.
- **Production checklist:** `docs/operations/RUNBOOK.md`.

## 14. Related ADRs

ADR-001 to ADR-009 in `docs/decisions/`.

## 15. Approval History

| Date | Change | Approved by |
|---|---|---|
| 2026-11-29 | As-built sections documented from code (AI-generated, DRAFT) | Pending |
