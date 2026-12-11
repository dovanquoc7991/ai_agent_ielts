# Monetization Domain

Status: DRAFT

## Current Implementation

- The frontend pricing page presents plan information only; it does not initiate a purchase.
- Backend plan definitions and subscription records use `subscription_plans` and `subscriptions`.
- The current plan and monthly exam quota are returned by `GET /api/v1/me/plan` and the account overview. Quotas are enforced by the backend.
- VND and USD plan-price variants are seeded with indicative values. Checkout is intentionally unavailable and returns `503 payment_provider_unavailable`.
- Provider-neutral payment/refund records and account history APIs are implemented. Customer refund requests require Admin approval; an Admin must execute the refund outside the app and then record its reference. Manual subscription cancellation retains service through the current period; provider-backed cancellation is unavailable.
- Customer billing screens, Admin refund-review UI, provider callbacks/webhooks, auto-renewal, and provider-backed payment/refund/cancellation are not implemented.
- One-time package sales, carts, orders, coupons, payments, and purchase entitlements have been retired. Their legacy tables are removed by the forward-only `2026_12_10_160000_remove_legacy_purchase_tables` migration when it is applied.

## Deferred

MoMo integration is deferred pending verified merchant documentation and sandbox access. Recurring billing, automated refund-request rules, final pricing, and additional paid entitlements remain undecided or unimplemented.

Refer to [Billing and Subscription Requirements](../product/BILLING_AND_SUBSCRIPTIONS.md) and ADR-018 for the approved plan and quota direction. Implemented behavior is defined by the backend routes and API contract, not this future-work list.
