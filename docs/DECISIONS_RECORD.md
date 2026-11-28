# Decisions Record

Consolidates `docs/DECISIONS.md` (approved by the user on 2026-11-28, "all defaults") and the assumptions made during Sprints 1 to 5 (sources: `docs/DATABASE_DESIGN.md` section 10, `docs/api-contract.md`, `docs/BACKLOG.md`, `docs/design/*`).

Flags:
- USER-APPROVED DEFAULT: explicitly approved by the user in `docs/DECISIONS.md`.
- NEEDS BUSINESS CONFIRMATION: an assumption made by the team that the user did not explicitly approve, or one that requires a business input (it is implemented as a reversible default).

## A. Approved decisions (docs/DECISIONS.md)

| # | Decision | Flag | Notes |
|---|---|---|---|
| 0 | Dependencies: Laravel Sanctum, optional Pest; react-router, TanStack Query, react-hook-form + zod, lucide-react, fontsource fonts. Laravel Boost NOT approved. | User-approved default | Pest was not installed (PHPUnit is used). |
| 1 | Neutral working brand name from website settings; no invented testimonials or statistics. | User-approved default | Final name and logo still NEEDS BUSINESS CONFIRMATION (input), see C. |
| 2 | Single currency, ISO code in settings, default USD, integer minor units. | User-approved default | Currency locks once an order exists. |
| 3 | Prices tax-inclusive, no tax computed (`tax_rate` nullable, off). | User-approved default | Tax and invoice duties need business confirmation before launch (C). |
| 4 | English only, i18n-ready structure. | User-approved default | |
| 5 | Hybrid: access ends at the earlier of tests exhausted or duration elapsed (flag `expires_with_duration`); pure quantity packages never expire. | User-approved default | |
| 6 | Stacking: same-type quantity packages add up; time-based packages queue; admin override. | User-approved default | Admin override has no dedicated endpoint in Phase 1. |
| 7 | Refunds: full refund revokes access; partial or consumed tests need an admin decision; refunds admin-only. | User-approved default | Implemented: partial refunds are rejected (409, no change); consumed tests need `allow_consumed`. |
| 8 | Cart quantity only for quantity packages; subscriptions capped at 1; per-package `max_quantity`. | User-approved default | |
| 9 | No real gateway: `manual` (admin confirms) and `test` (blocked in production). | User-approved default | A real gateway needs credentials from the owner. |
| 10 | Email verification required before checkout (toggle). | User-approved default | |
| 11 | Checkout requires an account; guest cart merges at login. | User-approved default | |
| 12 | Customers may cancel own Pending orders; paid orders refunded by admin only. | User-approved default | |
| 13 | Coupons: one per order, on subtotal, never below 0, per-user limit 1, usage counts paid orders only. | User-approved default | |
| 14 | Popularity sort = paid order count, then display order. | User-approved default | |
| 15 | SQLite in dev; production MySQL or PostgreSQL undecided, code kept portable. | User-approved default | Production engine NEEDS BUSINESS CONFIRMATION (C). |
| 16 | SEO Tier 1 only (meta, sitemap, JSON-LD); prerender or SSR only if requested. | User-approved default | |
| 17 | No PDF invoices. | User-approved default | |
| 18 | Legal pages are neutral drafts marked for business review. | User-approved default | Texts NEED BUSINESS CONFIRMATION (C). |
| 19 | Contact info and social links from settings; empty if unset. | User-approved default | |
| 20 | Plain CSS with CSS variables. | User-approved default | |
| 21 | Sanctum SPA cookie mode, same-site hosting, `/api/v1`, `/api/health` unversioned. | User-approved default | |

## B. Assumptions made in Sprints 1 to 5

| Ref | Assumption | Flag |
|---|---|---|
| A1 | Pure test packages never expire unless the admin sets a validity (with `expires_with_duration`). | User-approved default (covered by #5) |
| A2 | Quantity above 1 only when `max_quantity_per_order > 1`; each unit becomes its own entitlement. | User-approved default (covered by #8) |
| A3 | Validity starts when payment is confirmed (not at purchase or first use). | NEEDS BUSINESS CONFIRMATION |
| A4 | Default feature scope of a package is all modules (`*`). | NEEDS BUSINESS CONFIRMATION (matters for Phase 2) |
| A5 | Buying the same subscription again queues a new entitlement instead of extending the old one. | User-approved default (covered by #6) |
| A6 | Coupons apply to the whole cart unless limited to listed packages; optional minimum order and maximum discount. | User-approved default (covered by #13); min order and max discount fields NEED BUSINESS CONFIRMATION |
| A7 | Test consumption order: soonest expiry first, then unlimited before credits. | NEEDS BUSINESS CONFIRMATION |
| A8 | Refund revokes unused access; consumed tests are not clawed back unless the admin decides. | User-approved default (covered by #7) |
| A9 | Single currency. | User-approved default (#2) |
| A10 | Free (price 0) packages are not sellable; a 100% coupon order is allowed but still waits for admin confirmation. | NEEDS BUSINESS CONFIRMATION |
| A11 | Unused tests expire with the validity for hybrid packages; pure quantity packages keep them. | User-approved default (covered by #5) |
| B1 | Order number format `ORD-` + 8 characters; it is the bank transfer payment reference. | NEEDS BUSINESS CONFIRMATION |
| B2 | A FAILED payment keeps the order Pending; there is no customer retry button (place a new order). | NEEDS BUSINESS CONFIRMATION |
| B3 | A coupon is not reserved at checkout; redemption is recorded when the order is paid. A user cannot hold the same single-use coupon on several unpaid orders. Race overshoot is kept and audited. | NEEDS BUSINESS CONFIRMATION |
| B4 | The Idempotency-Key fingerprint covers only the payment method. | NEEDS BUSINESS CONFIRMATION (technical, low risk) |
| B5 | Test provider payments never count as revenue. | User-approved default (consequence of #9) |
| B6 | Rate limits: global 60 requests per minute; login 5 failed attempts per minute; register 5 per minute and 10 per hour; contact 5 per hour; checkout 10 per minute; admin limits (see contract). | NEEDS BUSINESS CONFIRMATION (tunable) |
| B7 | Password policy: 10 to 72 characters with upper, lower and number. Verification and reset links valid 60 minutes. | NEEDS BUSINESS CONFIRMATION |
| B8 | Register may reveal that an email exists (422), mitigated by throttling; login and forgot-password do not. | NEEDS BUSINESS CONFIRMATION |
| B9 | Admins can be created only by seeding (no create-admin command); roles change only through a re-authenticated admin endpoint; the last active admin cannot be demoted or suspended. | NEEDS BUSINESS CONFIRMATION |
| B10 | Logo upload: PNG, JPEG or WebP only, 2048 KB default maximum (`LOGO_MAX_KB`); SVG refused for security. | NEEDS BUSINESS CONFIRMATION |
| B11 | Contact messages notify `MAIL_SUPPORT_ADDRESS`, else the public `contact_email` setting; the system sends no replies. | NEEDS BUSINESS CONFIRMATION |
| B12 | Customers can still use access after a package is archived or edited; existing orders keep price snapshots. | User-approved default (requirement 7 of the spec) |
| B13 | Entitlement expiry is computed live; the 5-minute sweep only updates stored status. No expiry reminder emails and no stale pending order cancellation in Phase 1. | NEEDS BUSINESS CONFIRMATION |
| B14 | Public sitemap lists `/`, `/packages`, `/faq`, `/contact` and active package pages (the `/faq` page does not exist in the SPA; see release notes). | NEEDS BUSINESS CONFIRMATION (fix pending) |
| B15 | Seeded sample packages, coupon `SAMPLE10`, demo customer and admin are local/testing only; production seeds settings and FAQ only. | User-approved default (database design) |

## C. Open business inputs still required before launch

All NEED BUSINESS CONFIRMATION:
1. Final brand name, logo and favicon.
2. Production database engine (MySQL or PostgreSQL) and hosting (same-site SPA and API).
3. Bank transfer details to enter in admin settings, and the actual refund procedure.
4. Final Terms, Privacy and Refund text; then set `LEGAL_REVIEWED` in the frontend (developer change).
5. Contact email, phone, address, social links, support hours.
6. Tax, VAT and invoice requirements (currently none).
7. Whether and when a real payment gateway is wanted (needs credentials from the owner).
8. SEO priority: if social previews and crawler rendering matter, approve prerendering (Tier 2).
9. Phase 2 feature keys (`listening`, `reading`, and so on) and what each package grants.
10. Approval for any production deployment.
