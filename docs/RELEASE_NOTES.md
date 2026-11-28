# Release Notes: Phase 1

Status: release candidate pending Sprint 6 QA. The final Sprint 6 QA reports (regression, security review, re-verification and release sign-off in `docs/qa/`) will be appended to this document by the main agent. Until then nothing here is a sign-off. No deployment has been done or approved.

## Delivered scope vs the original spec (Modules 1 to 9)

| Module | Delivered | Notes and gaps |
|---|---|---|
| 1 Design system | Tokens as CSS variables, light and dark themes (system preference on first visit, persisted, no flash), button, inputs, card, modal, menu, toast, skeleton, empty and error states, tables with mobile layout, dev-only gallery at `/dev/ui`. | Plain CSS, no UI framework (decision 20). |
| 2 Public site | Home, package list (filters, sort, search, URL sync), package detail with related packages, About, Contact (honeypot, throttling, queued notification), FAQ content, legal pages, per-route SEO (meta, canonical, JSON-LD), sitemap and robots. | Legal pages are drafts, `noindex` until reviewed. No public `/faq` page although the sitemap lists it. SPA: soft 404s and generic social previews. Favicon is the Vite default. |
| 3 Auth | Register, login, logout, forgot and reset password, email verification, sessions list and revoke, profile and password change, roles CUSTOMER and ADMIN, throttling, server-side authorization, audit of security events. | Sanctum SPA cookie mode. Registering an existing email reveals that it exists (throttled). |
| 4 Customer dashboard | Overview, My Packages, orders with detail and timeline, payments, profile settings. | Orders and payments list filters are client-side only. |
| 5 Cart and checkout | Server-side cart, guest cart merge, coupons, server-side pricing, idempotent checkout, price snapshot, order cancel, payment provider abstraction with `manual` and `test` providers, signed test webhook, idempotent confirmation, entitlement grant, stacking, expiry command. | No real gateway, no PDF invoices, no customer retry-payment. |
| 6 Admin | Overview stats, packages (CRUD, archive, restore), users (search, suspend, role change), orders (cancel, refund), payments (confirm, fail, review), coupons, website settings with logo upload, FAQ editor, contact messages, audit log. Every admin route is covered by an automated authorization test. | Partial refunds are rejected by the API. |
| 7 Database and backend | Normalised schema, status machines, unique-index idempotency, DB transactions around confirmation, audit log, price snapshots, soft deletes. | No separate `subscriptions` table (covered by entitlements). Production DB engine undecided. |
| 8 Responsive | Mobile-first from 320px, tablet layouts, tables with mobile card layouts. | Verified in Sprints 1 to 3; Sprint 6 matrix pending. |
| 9 Animation | Page transitions, scroll reveal, hero animation, counters, skeleton shimmer, micro-interactions, all respecting reduced motion. | Verified in earlier sprints. |

## Deferred (not in Phase 1)
Exam and practice interface (Phase 2); real payment gateway and credentials; PDF invoices; tax calculation; internationalisation; prerender or SSR; recurring billing and auto-renew; partial refunds; a create-admin command; the `CancelStalePendingOrders` job and expiry reminder emails described in the architecture document (only `entitlements:expire` exists).

## Known issues (from `docs/BACKLOG.md`)

Sprint 3 fixes that were delivered but never re-verified on real servers (to be confirmed in the Sprint 6 QA):

| ID | Severity | Issue |
|---|---|---|
| S3-01 | Medium | A 429 during startup could log a valid user out (fixed: probe `GET /auth/session`, keeps state on 429 or 5xx). |
| S3-02 | Medium | Account menu not keyboard operable (fixed in shared Menu). |
| S3-03 | Medium | axe label-content-name-mismatch on the account menu trigger (fixed). |
| S3-04 | Low | No message after a 429 login lock when returning to login (fixed). |
| S3-05 | Low | Logout from the dashboard landed on a login URL with `next` (fixed, lands on home). |
| S3-06 | Low | Console 401 for guests (fixed, probe always returns 200). |
| S3-07 | Low | Successful logins counted toward the login throttle (fixed, only failures count). |

Open items:
- `backend/.env.example` may lack variables added since Sprint 2 (FRONTEND_URL, MAIL_SUPPORT_ADDRESS, QUEUE_CONNECTION, ADMIN_*, DEMO_CUSTOMER_*, PAYMENTS_*, LOGO_MAX_KB). See `docs/RUNBOOK.md` for the full list.
- Mail is queued; a queue worker must run (or `QUEUE_CONNECTION=sync` in dev).
- Orders and payments list filters are client-side only.
- Vite template leftovers: `frontend/src/App.css`, `frontend/src/assets/*`, `pages/legal/LegalStub.tsx`.
- Favicon is still the Vite logo; brand name and logo pending; legal pages are drafts (`LEGAL_REVIEWED=false`).
- Lint warnings (react-hook-form watch, only-export-components, set-state-in-effect).
- Register with an existing email returns 422 (reveals account existence; mitigated by throttling).
- Laravel Boost instructions in `backend/CLAUDE.md` are intentionally not followed (not approved).
- E2E ran only on Microsoft Edge (Chromium download blocked by the proxy); e2e specs for Sprints 4 and 5 do not exist yet; some Sprint 3 e2e selectors and tests need updating (see the backlog).
- Documentation inconsistencies found while writing the final docs: the sitemap lists `/faq` but the SPA has no such route; the admin design allows SVG logos but the API rejects them; `docs/DATABASE_DESIGN.md` mentions `app:create-admin` and `SEED_ADMIN_*` which do not exist (real: `ADMIN_*` and the seeder); `docs/TECHNICAL_ARCHITECTURE.md` names `PAYMENT_PROVIDER` where the code uses `PAYMENTS_*`; `frontend/README.md` structure lists only some feature modules; `docs/design/admin.md` offers partial refunds and a payments "Verify" amount field that the API does not support.

## Sprint 6 QA reports
To be appended by the main agent: S6-1 regression, S6-2 security review, S6-6 re-verification and release sign-off.
