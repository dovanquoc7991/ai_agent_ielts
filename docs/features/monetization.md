# Monetization Domain

Status: DRAFT

## Current Implementation

- The frontend pricing page presents plan information only; it does not initiate a purchase.
- Backend plan definitions and subscription records use `subscription_plans` and `subscriptions`.
- The current plan and monthly exam quota are returned by `GET /api/v1/me/plan` and the account overview. Quotas are enforced by the backend.
- No subscription checkout, payment processing, renewal, cancellation workflow, or transaction history is implemented.
- One-time package sales, carts, orders, coupons, payments, and purchase entitlements have been retired. Their legacy tables are removed by the forward-only `2026_12_10_160000_remove_legacy_purchase_tables` migration when it is applied.

## Deferred

Payment-provider selection and integration, recurring billing, refunds, cancellation policy, subscription history, and additional paid entitlements require separate product and implementation approval.

Refer to [Billing and Subscription Requirements](../product/BILLING_AND_SUBSCRIPTIONS.md) and ADR-018 for the approved plan and quota direction. Implemented behavior is defined by the backend routes and API contract, not this future-work list.
