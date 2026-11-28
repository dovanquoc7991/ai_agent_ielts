# Approved decisions (user approved all defaults on 2026-11-28)

New dependencies approved: Laravel Sanctum, optional Pest; react-router, @tanstack/react-query, react-hook-form + zod, lucide-react, @fontsource-variable fonts. Laravel Boost is NOT approved (skip).

1. Brand: no final name/logo; use a neutral working name from website_settings (editable in Admin). Never invent testimonials/statistics.
2. Currency: single currency, ISO code in website_settings, default USD, prices in integer minor units.
3. Tax: prices tax-inclusive, no tax computed (nullable tax_rate setting, off).
4. Language: English only, i18n-ready structure.
5. Hybrid packages: access ends at the earlier of tests exhausted or duration elapsed; per-package `expires_with_duration` flag. Pure quantity packages without duration never expire.
6. Stacking: same-type quantity packages add up; time-based packages queue (new one starts when current expires); admin can override.
7. Refunds: full refund revokes entitlement; partial refund or consumed tests require an admin decision. Refunds are admin-only.
8. Cart quantity: only for quantity-type packages (N units = N times tests); subscriptions capped at 1; per-package `max_quantity`.
9. Payments in Phase 1: NO real gateway. PaymentProvider interface + `manual` (bank-transfer instructions from website_settings, order stays Pending until admin marks Paid) and `test` (hard-blocked in production, clearly labeled) providers. Never invent credentials.
10. Email verification required before checkout, not before browsing (toggle).
11. Checkout requires an account; guest local cart merges at login; server-side cart for logged-in users.
12. Customer may cancel own Pending order; paid orders only refunded by admin.
13. Coupons: one per order, applied to subtotal, never below 0, per-user limit 1, usage limit counts paid orders only.
14. Popularity sort = paid order count, fallback display order.
15. Dev DB SQLite; production DB (MySQL/PostgreSQL) undecided, keep code portable (unique indexes for idempotency, no SQLite-only SQL).
16. SEO: Tier 1 (per-route meta, sitemap, JSON-LD); prerender/SSR only if requested later.
17. No PDF invoices in Phase 1 (order detail page is the receipt).
18. Legal pages: neutral drafts clearly marked "to be reviewed by the business".
19. Contact info and social links come from Admin website settings; leave empty if unset, never invent.
20. Styling: plain CSS with CSS variables; no MUI/Ant/CSS-in-JS runtime.
21. Auth: Sanctum SPA cookie mode, same-site hosting; API prefix /api/v1 (keep /api/health unversioned).
