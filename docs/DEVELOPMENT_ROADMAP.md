# Development Roadmap (Sprints 1-6)

Agents: PM = project-manager (docs/), UX = ui-ux-designer (docs/design/), BE = backend-developer (backend/, docs/api-contract.md), FE = frontend-developer (frontend/), QA = qa-engineer (e2e/, test dirs, docs/qa/).
Inputs for all sprints: REQUIREMENTS.md, PROJECT_OVERVIEW.md, TECHNICAL_ARCHITECTURE.md, DATABASE_DESIGN.md, UI_UX_GUIDELINES.md.

## Global rules
- Before each sprint starts, PM updates `docs/api-contract.md` (or BE does, since BE owns it) and `docs/tasks/<sprint>.md`. FE and BE work against the contract in parallel.
- Parallel only when owned paths do not overlap. BE owns `backend/` and the contract. FE owns `frontend/`. QA owns `e2e/`, test dirs and `docs/qa/`.
- Migrations are additive only. No `migrate:fresh`, `rollback`, or `db:wipe`. Never read `.env*`. Use `.env.example`.
- Every sprint ends with a QA run on real servers, then a fix pass, then a QA re-verification, then a sprint report to the user.

## Quality gates (every sprint)
1. UI: consistent, dark and light, responsive (320, 375, 768 portrait and landscape, 1280, 1920), no horizontal overflow, no broken interactions, no placeholder content.
2. Functional: forms validate on client and server, APIs persist, authorization enforced, errors handled with user-facing messages.
3. Technical: `npx tsc --noEmit`, lint, `npx vitest run`, `npm run build`, `php artisan test` all pass. No critical console errors. No secrets committed.
4. QA: report in `docs/qa/<sprint>.md` with run, passed, failed, remaining. Critical and high bugs fixed and re-verified. Never claim done without evidence.

## Definition of done (project)
All sprint acceptance criteria met. QA PASS on real execution (servers running, curl and Playwright evidence). Production build succeeds. Security review complete. README and env docs updated. Unresolved business decisions either resolved by the user or recorded as accepted defaults.

---

## Sprint 1: Foundation (design system, theme, layout, DB foundation)
Dependencies: user approval of the Sprint 0 docs and of new dependencies (Sanctum, router).

| ID | Owner | Owned paths | Depends on | Task |
|---|---|---|---|---|
| S1-1 | UX | docs/design/ | S0 | Component specs and states: tokens, button, input, card, modal, dropdown, toast, skeleton, empty and error states, nav, footer, dashboard shell, tables with mobile layout. |
| S1-2 | BE | backend/database/migrations, backend/app/Models, backend/database/factories, backend/database/seeders, backend/composer.json | S0 | Migrations for all entities in DATABASE_DESIGN.md, models, relationships, factories, seeders (admin user from env, sample packages of all 4 types). Install Sanctum. Config for CORS credentials. Standard JSON error envelope and exception handler. |
| S1-3 | BE | backend/app/Http, backend/routes | S1-2 | Public package read endpoints (`GET /api/packages`, `/api/packages/{slug}`) and a settings endpoint (`GET /api/settings/public`). Update the contract. |
| S1-4 | FE | frontend/src/styles, frontend/src/components/ui, frontend/src/theme | S1-1 | Tokens as CSS variables, theme provider (system preference on first visit, persisted, smooth transition), UI components, and a dev-only component gallery. |
| S1-5 | FE | frontend/src/layouts, frontend/src/router, frontend/src/api | S1-4 | Router, public and dashboard layouts, responsive nav, footer, centralized typed API client and error handling, route-level lazy loading, 404 and error boundary. |
| S1-6 | QA | e2e/, docs/qa/sprint-1.md | S1-3, S1-5 | Theme toggle and persistence, responsive nav, API client errors, migration run on a copy of the dev DB, component tests. |
| S1-7 | all | | S1-6 | Bug fixes, then QA re-verification. |

Parallel groups: G1 = S1-1 and S1-2 in parallel. G2 = S1-3 and S1-4 in parallel (S1-4 needs S1-1). G3 = S1-5. G4 = S1-6, then S1-7.

Acceptance:
- Migrations run on a clean SQLite database (a new file, not a destructive reset) and the seeder produces data.
- Theme defaults to system preference, then persists. There is no flash of the wrong theme.
- All base components have documented variants, with keyboard and ARIA support, in both themes.
- Layout has no horizontal overflow at 320px.
- Packages API returns active packages only.
- The contract is updated.

## Sprint 2: Public website
Dependencies: S1.

| ID | Owner | Owned paths | Depends on | Task |
|---|---|---|---|---|
| S2-1 | UX | docs/design/ | S1 | Page specs: Home, Packages, Detail, About, Contact, legal pages. |
| S2-2 | BE | backend/app, backend/routes | S1-3 | Package list with filter (type, duration, tests), sort (price, popularity), search, pagination, related packages, featured. `POST /api/contact` with validation, rate limit, and storage in `contact_messages`. Mail notification to support, queued. Public settings and FAQ content. Sitemap data. |
| S2-3 | FE | frontend/src/pages/public, frontend/src/features/packages, frontend/src/features/contact | S2-1, S2-2 contract | All public pages, with data from the API (never hard-coded packages). Hero animation, scroll reveal, animated counters (reduced-motion aware), skeletons, empty and error states. |
| S2-4 | FE | frontend/src/seo, frontend/public | S2-3 | Per-route title and meta, OG tags, JSON-LD, sitemap.xml and robots.txt, image optimization and lazy loading. Prerender or SSR decision is made with the user (R1). |
| S2-5 | QA | e2e/, docs/qa/sprint-2.md | S2-3, S2-4 | Filter, sort and search, contact form success and error, a11y checks (axe), Lighthouse snapshot, responsive screenshots in both themes. |
| S2-6 | all | | S2-5 | Fixes and re-verification. |

Parallel groups: G1 = S2-1 and S2-2. G2 = S2-3, then S2-4. G3 = S2-5, then S2-6.

Acceptance:
- All package data shown comes from the DB. Changing a package in the DB is reflected on the site.
- The filter, sort and search combination works, with URL query sync.
- The contact form validates on both sides and shows toasts.
- Draft and inactive packages are never reachable by slug (404).
- Every public page has a unique title and description.
- Axe has no serious or critical violations. Reduced motion is respected.

## Sprint 3: Auth and customer area
Dependencies: S1 (Sanctum installed), S2 for nav and layout.

| ID | Owner | Owned paths | Depends on | Task |
|---|---|---|---|---|
| S3-1 | UX | docs/design/ | S2 | Auth screens, dashboard pages, profile, mobile table layouts. |
| S3-2 | BE | backend/app, backend/routes, backend/config | S1 | Register, login, logout, forgot and reset password, email verification, `GET /api/me`, profile update, password change, session list and revoke, throttling, role middleware, policies. Dashboard endpoints: overview, my packages (from entitlements), orders, payments. These return empty data until S4. |
| S3-3 | FE | frontend/src/features/auth, frontend/src/pages/account, frontend/src/router | S3-1, S3-2 contract | Forms, auth context, protected and role-aware routes, redirect to the intended page after login, dashboard pages, profile settings. |
| S3-4 | QA | e2e/, backend/tests, docs/qa/sprint-3.md | S3-2, S3-3 | Auth flows, verification email via the log mailer, an authorization matrix (a customer cannot reach admin APIs: 403, a guest gets 401), throttling, CSRF and cookie behavior. |
| S3-5 | all | | S3-4 | Fixes and re-verification. |

Parallel groups: G1 = S3-1 and S3-2. G2 = S3-3. G3 = S3-4, then S3-5.

Acceptance:
- A user can register, verify, log in, log out, and reset their password end to end.
- Passwords are hashed. Sessions are revocable. Auth endpoints are rate limited.
- Protected routes redirect guests. A customer receives 403 on any `/api/admin/*` route.
- The profile and password change persist. Validation errors map to form fields.
- No user enumeration on forgot password.

## Sprint 4: E-commerce
Dependencies: S3, and the business decisions on currency, VAT, stacking, refund and expiry (see the decisions list).

| ID | Owner | Owned paths | Depends on | Task |
|---|---|---|---|---|
| S4-1 | UX | docs/design/ | S3 | Cart, checkout, payment status, order confirmation, manual payment instructions, with all states. |
| S4-2 | BE | backend/app/Services/{Cart,Pricing,Orders,Payments,Entitlements}, migrations (additive) | S3 | Cart API, coupon validation, server-side pricing, order and order_items creation with price snapshot, the `PaymentProvider` interface with Manual and Sandbox providers (config-gated), webhook endpoint with signature check, idempotent activation in a DB transaction, the entitlement service (`canAccess`, `consume`, expiry), expiry scheduler command, order and payment status machines. |
| S4-3 | FE | frontend/src/features/cart, frontend/src/features/checkout, frontend/src/pages/account | S4-1, S4-2 contract | Cart (persisted, guest merge), checkout with validation, coupon input, payment status polling, order and payment history, my packages with live remaining tests and expiry. |
| S4-4 | BE | backend/tests | S4-2 | Feature tests: double webhook yields one activation, price tampering, coupon limits, expired coupon, transaction rollback, status transitions. |
| S4-5 | QA | e2e/, docs/qa/sprint-4.md | S4-3, S4-4 | Full purchase through the manual flow with admin confirmation (via API until S5), entitlements correct for types A, B, C, D, expiry behavior, concurrency (parallel callbacks), sandbox refused in production config. |
| S4-6 | all | | S4-5 | Fixes and re-verification. |

Parallel groups: G1 = S4-1 and S4-2. G2 = S4-3 and S4-4 (separate directories: frontend/ and backend/tests, but S4-4 shares backend/ with S4-2, so run S4-4 after S4-2). G3 = S4-5, then S4-6.

Acceptance:
- Every purchase creates an order. Order status and payment status are separate and tracked.
- No entitlement exists before a verified or admin-confirmed payment.
- Replaying the same payment confirmation 10 times (including in parallel) yields exactly one entitlement.
- Order items keep the price snapshot after the package is edited.
- Totals are computed on the server. Tampered client values are ignored.
- The sandbox provider is unavailable in production config and labeled in the UI otherwise.
- Hybrid packages enforce both limits. Expired packages restrict access.

## Sprint 5: Admin
Dependencies: S4.

| ID | Owner | Owned paths | Depends on | Task |
|---|---|---|---|---|
| S5-1 | UX | docs/design/ | S4 | Admin shell, data tables with filters and mobile layout, forms, confirm dialogs. |
| S5-2 | BE | backend/app/Http/Controllers/Admin, backend/routes, backend/app/Services | S4 | Admin APIs: overview stats, package CRUD and archive and feature list, user list, search, detail, status change, entitlements view, order list, detail, cancel, refund (per the decided policy), payments list, verify manual payment, review failed, coupon CRUD, website settings CRUD, logo upload, audit log writes for every mutation. |
| S5-3 | FE | frontend/src/pages/admin, frontend/src/features/admin | S5-1, S5-2 contract | Admin UI, with admin routes lazy-loaded and guarded. |
| S5-4 | QA | e2e/, backend/tests, docs/qa/sprint-5.md | S5-2, S5-3 | Admin CRUD, authorization matrix for every admin route, audit entries, and the cycle package edit, then the storefront reflects it. |
| S5-5 | all | | S5-4 | Fixes and re-verification. |

Parallel groups: G1 = S5-1 and S5-2. G2 = S5-3. G3 = S5-4, then S5-5.

Acceptance:
- A customer or guest cannot call any admin endpoint (403 or 401), covered by an automated test per route.
- Packages can be created, edited, archived and featured, and the public site reflects it. Past orders are unchanged.
- Manual payment verification activates entitlements exactly once, in a transaction.
- Every admin mutation writes an audit log (actor, action, target, before and after, IP).
- Website settings drive the nav, footer, and contact info with no code change.

## Sprint 6: QA and release
Dependencies: S5.

| ID | Owner | Owned paths | Depends on | Task |
|---|---|---|---|---|
| S6-1 | QA | e2e/, docs/qa/ | S5 | Full regression: functional, API, responsive matrix, dark mode, accessibility, performance, cross-browser (Chromium, Firefox, WebKit if available). |
| S6-2 | BE and QA | backend/, docs/qa/ | S5 | Security review: OWASP checklist, authorization, mass assignment, rate limits, headers, upload validation, secrets, logging without PII or secrets, dependency audit (`composer audit`, `npm audit`). |
| S6-3 | FE | frontend/ | S6-1 | Fixes, bundle size review, production build, unused code cleanup. |
| S6-4 | BE | backend/ | S6-2 | Fixes, `.env.example` complete, production config checklist (`APP_DEBUG=false`, caching commands, queue, scheduler). |
| S6-5 | PM | docs/ | S6-1 | README and runbook, user guide, API contract final, release notes, known issues, the decisions record. |
| S6-6 | QA | e2e/, docs/qa/release.md | S6-3, S6-4 | Re-verification and release sign-off. |

Parallel groups: G1 = S6-1 and S6-2. G2 = S6-3, S6-4, and S6-5 (separate paths). G3 = S6-6.

Acceptance:
- Zero open critical or high bugs. Medium bugs are documented.
- All test suites pass. The production build succeeds. A smoke test on the built output passes.
- No secrets in the repo. Dependency audit has no unaddressed critical issues.
- Docs are complete. The user approves before any deploy.

## Sprint report template (to the user after every sprint)
Summary (features, files, DB, API), agent activities, QA results (run, passed, failed, remaining), next sprint (tasks, dependencies, risks).
