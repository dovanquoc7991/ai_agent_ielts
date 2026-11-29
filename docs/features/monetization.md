# Monetization Domain

Status: DRAFT

## Purpose

Manage paid access, payment processing and subscription entitlements.

## Components

- Plans and pricing.
- Checkout.
- Payments.
- Subscriptions.
- Entitlements.
- Usage limits.
- Transaction history.
- Refund and cancellation workflows.

## Business Requirements

- Users can inspect available plans.
- Users can purchase eligible plans.
- Payment status is verified by the backend.
- Subscription status determines feature access.
- Entitlements are enforced server-side.
- Payment events must be idempotent.
- Failed payments must not grant unauthorized access.

## Current Implementation (verified 2026-11-29)

| Component | State | Where |
|---|---|---|
| Plans and pricing | Admin-managed packages with price, original price and discount | `backend/app/Http/Controllers/Api/V1/Admin`, `Public/PackageController` |
| Checkout | Server-side cart and pricing, `Idempotency-Key`, `expected_total` check | `app/Services/{Cart,Pricing,Orders}` |
| Payments | `manual` and `test` providers, HMAC webhooks, idempotent confirmation | `app/Services/Payments` |
| Subscriptions | Time-limited entitlements only; no renewals | ADR-005 |
| Entitlements | Credits, validity, feature scope, usage ledger, expiry command | `app/Services/Entitlements`, `access-feature` gate |
| Usage limits | `entitlement_usages` with an idempotency key | — |
| Transaction history | Customer orders and payments, admin audit log | `/api/v1/account/*`, `/api/v1/admin/audit-logs` |
| Refund and cancellation | Customer cancels Pending orders; admin issues full refunds only | ADR-005 |

All business requirements in this document are met by the current implementation, apart from recurring subscriptions.

## Open Questions

See docs/product/BILLING_AND_SUBSCRIPTIONS.md.
