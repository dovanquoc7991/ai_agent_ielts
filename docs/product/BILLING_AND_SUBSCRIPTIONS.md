# Billing and Subscription Requirements

Status: DRAFT

## Current Implementation (Phase 1, accepted decisions)

- **Model:** one-off purchases of access packages, no recurring billing. Package types are `TEST_QUANTITY`, `MONTHLY`, `YEARLY` and `HYBRID`. Monthly and yearly packages grant a time-limited entitlement and do not renew (ADR-005).
- **Money:** single currency, default USD, integer minor units, prices tax-inclusive, no tax and no PDF invoices (ADR-004).
- **Payment:** `manual` bank transfer confirmed by an admin, plus a `test` provider blocked in production. There is no real gateway (ADR-006).
- **Already implemented security requirements:**
  - Server-side verification and idempotent confirmation.
  - Signed webhooks with event deduplication.
  - Entitlements granted only after a confirmed payment.
- **Lifecycle:**
  - Order and payment statuses have explicit allowed transitions (`OrderStatus`, `PaymentStatus` enums). Payment statuses are Pending, Paid, Failed, Cancelled and Refunded.
  - Customers may cancel their own Pending orders.
  - Admins refund paid orders. A full refund revokes access; partial refunds are rejected.
- **Coupons:** one per order, applied to the subtotal, per-user limit 1, and usage counts paid orders only.

The recurring-subscription model below is a **proposal**. Whether it replaces or extends packages is an open decision.

## Business Model

Proposed model:
- Free plan.
- Paid subscription plans.
- Monthly and yearly billing options, subject to approval.

## Plan Management

- Display available plans.
- Define plan pricing and billing periods.
- Define feature entitlements.
- Define usage limits.
- Display current subscription status.
- Support plan upgrades and downgrades according to approved rules.

## Payment

- Secure checkout.
- Payment success and failure handling.
- Transaction history.
- Payment confirmation.
- Idempotent payment processing.
- Server-side payment verification.
- Webhook signature verification.

## Subscription Lifecycle

- Pending.
- Active.
- Past due.
- Cancelled.
- Expired.
- Failed.

Exact states and transitions require payment-provider and business review.

## Cancellation and Refunds

- Define cancellation policy.
- Define access after cancellation.
- Define refund eligibility and workflow.
- Maintain transaction audit history.

## Entitlements

- Backend must enforce paid feature access.
- Frontend visibility must not be used as authorization.
- Usage limits must be validated server-side.
- Handle entitlement changes consistently.

## Security

- Never store raw card details unless explicitly supported by an approved compliant payment architecture.
- Never trust frontend payment success.
- Verify provider callbacks and webhooks.
- Prevent duplicate payment processing.

## Open Questions

- Payment provider.
- Supported currencies.
- Supported countries.
- Tax and invoice requirements.
- Free plan limits.
- Premium feature matrix.
- Trial period.
- Auto-renewal policy.
- Refund policy.
- Subscription grace period.
- Local payment methods.
- Whether recurring subscriptions replace or extend the current package and entitlement model.

### Phase 1 assumptions awaiting business confirmation (implemented as reversible defaults)

- A3: Validity starts when payment is confirmed.
- A4: A package grants all modules (`*`) by default.
- A6: Coupon minimum order and maximum discount fields.
- A7: Tests are consumed soonest-expiry first, then unlimited before credits.
- A10: Free (price 0) packages are not sellable; a 100% coupon order still waits for admin confirmation.
- B1: Order number format is `ORD-` + 8 characters and doubles as the bank transfer reference.
- B2: A failed payment keeps the order Pending, with no customer retry (place a new order).
- B3: Coupons are not reserved at checkout; redemption is recorded when the order is paid.
- B4: The Idempotency-Key fingerprint covers only the payment method.
- B13: No expiry reminder emails and no automatic cancellation of stale pending orders.
