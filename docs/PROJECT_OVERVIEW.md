# Project Overview: Premium IELTS Mock Test & Practice Platform

Source of truth: `docs/REQUIREMENTS.md`. Status: Sprint 0 (analysis). No source changes until the user approves.

## 1. Scope
An e-commerce platform that SELLS access to IELTS mock tests and practice. Customers compare packages, buy them, and manage orders, payments, and entitlements. Phase 1 is the foundation plus core e-commerce. Phase 2 (the Listening, Reading, Writing and Speaking exam interface) is future work. Phase 1 must expose an entitlement-check service ("can user X use feature Y?") that Phase 2 can call.

### In scope (Phase 1)
- Design system with dark and light themes, plus responsive layout from 320px up.
- Public site: Home, Package list, Package detail, About, Contact, and legal pages (Terms, Privacy, Refund).
- Auth: register, login, logout, forgot and reset password, email verification, roles CUSTOMER and ADMIN.
- Customer dashboard: overview, my packages, orders, payments, profile.
- Cart, checkout, coupons, and orders.
- Payment provider abstraction, with a clearly labeled manual or test flow when no credentials exist.
- Entitlement activation, which is idempotent and transactional.
- Admin: overview, packages, users, orders, payments, coupons, website settings, audit log.
- Package types: A test quantity, B monthly, C yearly, D hybrid. All are configurable in Admin and nothing is hard-coded in the frontend. The entitlement model must be extensible to new types.

### Out of scope
- Online courses, classes, teacher or student management, video teaching, instructor booking.
- The real exam or practice UI, question bank, timer, scoring, and results (Phase 2).
- Production deployment (needs explicit approval).
- Real payment credentials. We never invent them.

## 2. Personas
| Persona | Goals | Key screens |
|---|---|---|
| Visitor / prospect | Understand the product, compare packages, trust the brand | Home, Packages, Detail, FAQ, About, Contact |
| Customer (IELTS candidate) | Buy a package, see remaining tests and expiry, get invoices and history | Cart, Checkout, Dashboard, Orders, Payments, Profile |
| Admin / operator | Manage the catalog, coupons, orders, manual payment verification, refunds, site content | Admin area |
| Phase 2 module (system actor) | Ask whether a user may access feature X and consume one test | Entitlement service API |

## 3. Current state of the codebase (inspected)
| Area | State |
|---|---|
| backend/ | Laravel `^13.17` (PHP 8.3) scaffold. Has `HealthController` and `GET /api/health`, which does no DB access. Has `config/cors.php`, `HealthTest`, and the default `User` model. Has no Sanctum, no domain models, and no migrations beyond the defaults. |
| frontend/ | Vite 8, React 19, TypeScript. Has `HealthPage.tsx`, `api/health.ts`, `App.tsx`, `main.tsx`, Vitest setup, and tests. Has oxlint config. Has no router, no state or data library, no design system, and no CSS-token layer. |
| e2e/ | Playwright 1.65 with `health.spec.ts` and a config file. |
| docs/ | `api-contract.md` (health and CORS only), `tasks/health-check.md`, `qa/` (health report and screenshots), `REQUIREMENTS.md`. |
| Tooling | `.claude/` agents and a deny-list of destructive commands. Windows environment. SQLite for dev. |

### Reusable pieces
- The `/api/health` endpoint, as a smoke check for CI and QA.
- The CORS config, which is env-driven (`CORS_ALLOWED_ORIGINS`). It needs `supports_credentials` and the added methods and headers when Sanctum arrives.
- The pattern in `frontend/src/api/health.ts`, which is the seed of the centralized API client.
- The Vitest + RTL setup, the Playwright setup, and the e2e health spec.
- The `docs/qa` report format, including screenshots at 375, 768, and 1280px.

## 4. Missing dependencies and gaps
| Gap | Needed for | Proposed handling |
|---|---|---|
| Laravel Sanctum | Auth | `composer require laravel/sanctum` in S1 or S3. This is a dependency change, so the user should approve it. Default: cookie-based SPA auth. Fallback: bearer tokens. |
| Frontend router | Multi-page SPA | react-router (minimal dependency). |
| Data fetching | Caching and error states | Small typed fetch client plus TanStack Query (optional, to be decided in the architecture doc). |
| Animation | Reveal, transitions, counters | Lightweight: CSS plus `motion` or IntersectionObserver. Respect `prefers-reduced-motion`. |
| Forms and validation | Many forms | react-hook-form + zod (or hand-rolled). Decide in the architecture doc. |
| Mail | Verification, reset, order receipts, contact | Use the `log` mailer in dev, plus Mailpit or SMTP via env. Production provider is undecided (see D8). |
| Queue | Mail, webhooks | `database` queue driver, which needs no extra infrastructure. |
| Payment provider | Real payments | None yet. Build a `PaymentProvider` interface, a `ManualProvider` (admin confirms), and a `SandboxProvider` (labeled, disabled in production). Real providers (Stripe, PayPal, VNPay, etc.) are added only when credentials and a business decision exist. |
| Image handling | Logo and package images | `public` disk with a storage link. Use WebP and lazy loading. |
| Pest/PHPUnit | Backend tests | PHPUnit exists. Use factories and seeders. |
| Rate limiting | Auth, contact, coupon | Laravel RateLimiter. |
| Audit log | Admin actions | `audit_logs` table (see DATABASE_DESIGN.md). |
| Invoices or PDF | Optional | Out of scope unless requested. |

## 5. Risks
| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | SEO for a React SPA (client rendering, weak crawlers, link previews) | High for a marketing site | Per-route `<title>` and meta via a head manager. Add `sitemap.xml` and `robots.txt`, semantic HTML, JSON-LD for Product and FAQ. Serve OG tags with a Laravel-rendered meta shell or a prerender step for public routes. Evaluate SSG or prerender (e.g. vite-plugin-ssg or prerender at build) in S2 and escalate to the user if SSR is wanted. Flag: SSR is a major architecture decision that needs approval. |
| R2 | Payment correctness: duplicate callbacks, double activation | Critical | Unique constraint on `(payment, provider_reference)`. Activation is idempotent, runs in a DB transaction, and takes a row lock. Webhook signature verification. Entitlements activate only after verified payment or admin confirmation. |
| R3 | Simulated payment leaking to production | Critical | The sandbox and manual providers are gated by config. They must refuse to run when `APP_ENV=production` unless explicitly enabled, and the UI labels them. |
| R4 | Business rules not decided (see the list in the roadmap report) | High | Use reversible defaults, store the rules as config or columns, and document the assumptions. |
| R5 | Sanctum SPA cookie auth and CORS or CSRF on Windows dev (localhost vs 127.0.0.1) | Medium | Use one host consistently. Set `SANCTUM_STATEFUL_DOMAINS`. Verify early with an e2e login test. |
| R6 | Admin API exposure | Critical | Policies and gates, an `admin` middleware, and a QA authorization matrix test. |
| R7 | Price integrity | High | Compute totals only on the server. Snapshot price and package data in `order_items`. Never trust client prices. |
| R8 | Scope creep into teaching features | Medium | Reject per the requirements. The About page states the scope clearly. |
| R9 | Large frontend scope and visual consistency | Medium | S1 builds the design system first and gates it with the designer's review. |
| R10 | SQLite limits (concurrent locking, `lockForUpdate` is a no-op) | Medium | Idempotency enforced through unique indexes plus transactions. Keep the code portable to MySQL or Postgres. Test on SQLite and note the production DB as a decision. |
| R11 | Windows environment quirks (PATH, line endings) | Low | Documented in CLAUDE.md. |
| R12 | Dependency approval (Sanctum, router, etc.) | Low | List them in the S1 plan for approval. |

## 6. Assumptions
1. The primary language is English (i18n-ready structure, not translated).
2. Single currency (see D1).
3. Phase 1 has no real exam consumption flow. A "consume test" service and an internal admin or test endpoint exist so quantity logic can be verified.
4. Coupons apply per order, one coupon per order.
5. Roles are stored as an enum column (`customer`, `admin`) unless the database design finds a table necessary.
6. The cart is persisted server-side for authenticated users, with a local guest cart merged at login (to be confirmed in the architecture doc).
