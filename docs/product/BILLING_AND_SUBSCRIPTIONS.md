# Billing and Subscription Requirements

Status: DRAFT

## Current Implementation

- The `/packages` frontend page is a pricing and plan overview only. Paid-plan actions do not start a checkout.
- The backend stores plan definitions in `subscription_plans` and subscription records in `subscriptions`.
- The `FREE` tier is the default for customers with no current active subscription. Admin accounts default to `PREMIUM`; `GET /api/v1/me/plan` and the account overview expose the effective tier and monthly exam quotas.
- Users can open Usage & Limits from the account menu or Profile; the dialog and Profile summary visualize monthly full-test, skill-test, and part-test quotas. The home and settings side rails no longer duplicate this information.
- Subscription plan seeding and quota enforcement are implemented. Subscription purchase, payment processing, auto-renewal, cancellation UI/workflow, and billing history are not implemented.
- The former one-time package, cart, order, coupon, payment, and entitlement APIs have been retired. Their tables are dropped by the forward-only `2026_12_10_160000_remove_legacy_purchase_tables` migration; that migration must be applied to remove legacy database data.

## Approved Product Direction

- Plans: Basic (`FREE` internally), Plus, and Premium.
- Billing intervals for paid tiers: monthly and yearly.
- Indicative prices: Plus 99,000 VND/month or 990,000 VND/year; Premium 199,000 VND/month or 1,990,000 VND/year. USD values are $4.99/month or $49.99/year for Plus, and $9.99/month or $99.99/year for Premium.
- The pricing page may display the approved plans and prices, but plan actions remain unavailable until a payment provider and subscription purchase flow are approved and implemented.
- The current FREE, PLUS, and PREMIUM monthly exam quotas are defined by ADR-018 and enforced server-side.

## Future Work (Not Implemented)

- Select and integrate a recurring payment provider.
- Define and implement checkout, payment verification, webhook handling, idempotency, billing history, cancellation, refunds, and renewal behavior.
- Decide supported currencies, countries, tax and invoice requirements, grace periods, and final plan feature matrix.

Do not treat the future requirements in this section as existing API behavior. The API contract and current route list are authoritative for implemented endpoints.
