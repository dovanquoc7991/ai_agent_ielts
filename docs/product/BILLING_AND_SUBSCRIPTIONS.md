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

The Basic/Plus/Premium subscription model is the approved product direction. Basic is the public name for the internal `FREE` tier. The public pricing page is a UI-only implementation for now: recurring checkout and subscription state are not implemented. The legacy one-off package backend remains unchanged.

Subscription UI uses "Plan" terminology in both English and Vietnamese. The account menu is labeled "Billing & subscription" / "Thanh toán & Đăng ký", and quota cards are labeled "Usage & Limits" / "Mức sử dụng & Giới hạn". "Package(s)" remains for the existing purchase and entitlement experience and internal catalog terminology.

## Business Model

Approved model:
- Basic, Plus and Premium plans.
- Monthly and yearly billing options.
- Prices: Plus 99,000 VND/month or 990,000 VND/year; Premium 199,000 VND/month or 1,990,000 VND/year. USD prices are $4.99/month or $49.99/year for Plus, and $9.99/month or $99.99/year for Premium.
- Default currency follows the browser's preferred locale (Vietnam locale defaults to VND; other locales default to USD); there is no manual currency switch or IP geolocation.
- Plan features and limits are placeholders to be filled in later.
- Each user has one current plan status; a separate plan-order history is not required. Existing package/order records are retained and are not deleted by the pricing-page change.

## Plan Management

- The pricing page displays all three plans and monthly/yearly prices.
- Paid-plan actions remain disabled until a recurring payment provider is selected and integrated.
- Display current subscription status and enforce feature entitlements after subscription state is implemented.

## Payment

The current pricing-page change does not initiate payments. No real recurring-payment provider has been selected.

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

Approved lifecycle policy for a future integration: cancellation takes effect at the end of the paid period; a failed renewal retains access for a 7-day grace period before moving the user to the Basic (`FREE`) tier.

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
- Basic plan limits. (Decided by the PO on 2026-12-05: 3 free attempts per skill. Superseded by the user decision of 2026-12-06, ADR-018: monthly quotas per plan; FREE 1 full / 3 skill / 5 part tests, PLUS 30 / 50 / 70, PREMIUM unlimited; free trials retired.)
- Premium feature matrix.
- Trial period. (Decided by the PO on 2026-12-05: see "Basic plan limits"; the trial is attempts, not time, and does not expire.)
- Auto-renewal policy.
- Refund policy.
- Subscription grace period.
- Local payment methods.
- Whether recurring subscriptions replace or extend the current package and entitlement model. (2026-12-06, ADR-018: only subscription packages (MONTHLY/YEARLY) with a PLUS or PREMIUM tier are sold; credit packs are retired. Auto-renewal is still open.)
- Plan for existing credit-pack holders, who fall to FREE under ADR-018 (open).
- How subscription refunds judge usage, now that exams no longer use credits (open).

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
