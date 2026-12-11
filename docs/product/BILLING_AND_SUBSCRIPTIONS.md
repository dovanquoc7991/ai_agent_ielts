# Billing and Subscription Requirements

Status: DRAFT

## Current Implementation

- The `/packages` frontend page is a pricing and plan overview only. Paid-plan actions do not start a checkout.
- The backend stores plan definitions in `subscription_plans` and subscription records in `subscriptions`.
- The `FREE` tier is the default for customers with no current subscription period. A canceled subscription remains current through its period end. Admin accounts default to `PREMIUM`; `GET /api/v1/me/plan` and the account overview expose the effective tier and monthly exam quotas.
- Users can open Usage & Limits from the account menu or Profile; the dialog and Profile summary visualize monthly full-test, skill-test, and part-test quotas. The home and settings side rails no longer duplicate this information.
- Subscription plan seeding and quota enforcement are implemented. VND and USD price variants are seeded as indicative values.
- Provider-neutral payment transaction and refund-request records, account history APIs, cancellation scheduling, and Admin refund review APIs exist. Customer cancellation and refund-request screens are not implemented.
- Paid checkout deliberately returns `503 payment_provider_unavailable`; no provider creates a checkout or confirms a payment. Approved refund completion is a manual Admin record after the refund has been executed outside the app. No auto-renewal or provider-backed cancellation/refund is active.
- The former one-time package, cart, order, coupon, payment, and entitlement APIs have been retired. Their tables are dropped by the forward-only `2026_12_10_160000_remove_legacy_purchase_tables` migration; that migration must be applied to remove legacy database data.

## Approved Product Direction

- Plans: Basic (`FREE` internally), Plus, and Premium.
- Billing intervals for paid tiers: monthly and yearly.
- Indicative prices seeded for provider-neutral checkout: Plus 99,000 VND/month or 990,000 VND/year; Premium 199,000 VND/month or 1,990,000 VND/year. USD values are $4.99/month or $49.99/year for Plus, and $9.99/month or $99.99/year for Premium.
- The pricing page may display the approved plans and prices, but plan actions remain unavailable until a payment provider and subscription purchase flow are implemented.
- The current FREE, PLUS, and PREMIUM monthly exam quotas are defined by ADR-018 and enforced server-side.

### User decisions recorded on 2026-12-11

These decisions were confirmed in conversation; this document remains DRAFT pending its formal approval process.

- Each account may use one seven-day trial total, for either Plus or Premium (the learner selects one plan). The trial is available with either monthly or yearly billing.
- Starting a trial requires a payment method. Unless the learner cancels before the trial ends, the selected plan is charged automatically after seven days.
- Cancellation during the trial prevents the charge and keeps access until the trial ends. Cancellation after a paid charge keeps access until the current paid period ends.
- Free accounts receive five hearts per Vietnam-local day, without rollover, refilled at Vietnam-local midnight. Plus and Premium have unlimited hearts for vocabulary review, practice, and games. Hearts are spent on an SRS “Again” review or an incorrect vocabulary practice/game answer, not on correct answers or IELTS exams. At zero hearts a Free learner cannot start a vocabulary session or submit answers/reviews until the next day (decision 2026-12-13; see ADR-020). Monthly exam quotas remain unchanged.
- Trial enrollment and recurring charges are not implemented. A payment provider must support payment-method authorization, off-session charges, and cancellation before these rules can operate. Failed-charge behavior remains undecided.

## Deferred / Not Implemented

- Integrate MoMo after merchant documentation, sandbox access, and supported card/currency/recurring capabilities are verified. No TLS verification was bypassed to retrieve provider documentation.
- Implement provider-backed checkout, signed callback/webhook verification, atomic idempotency, payment reconciliation, auto-renewal, and provider-backed cancellation/refunds.
- Build customer billing and Admin refund-review UI. Refund-request creation is currently customer-initiated or created by an Admin on a customer's behalf; automated refund criteria are not defined.
- Confirm final prices, supported countries, tax and invoice requirements, grace periods, and plan feature matrix. Seeded prices are indicative, not a payment offer.

Do not treat the future requirements in this section as existing API behavior. The API contract and current route list are authoritative for implemented endpoints.
