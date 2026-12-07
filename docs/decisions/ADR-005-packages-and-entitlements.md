# ADR-005: Packages and Entitlements Access Model

Status: Accepted (user-approved 2026-11-28, decisions #5, #6, #7, #8, #12, #13, #14; migrated 2026-11-29)

> Note (2026-12-06): the user decided to replace per-test charging for exams with monthly plan quotas and to sell subscriptions only; see ADR-018 (DRAFT, formal approval pending). The charging rules below no longer apply to exam attempts once ADR-018 ships.

## Context
Phase 1 sells access to IELTS practice. Future learning modules must check "can this user access feature X?".

## Decision
- Package types: `TEST_QUANTITY`, `MONTHLY`, `YEARLY`, `HYBRID`, configured by admins.
- A paid order grants `user_entitlements` (credits and/or a validity window) with feature scope in `entitlement_features`; consumption is recorded in `entitlement_usages` with an idempotency key.
- Hybrid packages end at the earlier of tests exhausted or duration elapsed (`expires_with_duration`); pure quantity packages never expire.
- Stacking: same-type quantity packages add up. Only subscriptions (entitlement kind `TIME_ACCESS`: MONTHLY, YEARLY, unlimited tests + duration) queue, and only behind other subscriptions; test packs and hybrids always start immediately (clarified by the user, 2026-11-29).
- A full refund of a subscription moves the user's queued subscriptions up (each keeps its own duration), so there is no gap without access.
- Refunds: full refund revokes access; partial refunds are rejected (409); refunds are admin-only. Customers may cancel their own Pending orders.
- Cart quantity only for quantity packages; time-based packages capped at 1.
- Coupons: one per order, on subtotal, never below 0, per-user limit 1, usage counts paid orders only.
- Server-side access check: `EntitlementService` and the `access-feature` gate.
- Monthly/yearly packages are one-off time-limited grants, NOT recurring subscriptions.

## Consequences
- New learning features (assessment, AI, vocabulary, courses) should authorize through the `access-feature` gate rather than a new mechanism.
- Recurring subscriptions (new `docs/product/BILLING_AND_SUBSCRIPTIONS.md` draft) are an open product decision and would extend, not replace, this model unless a new ADR supersedes it.
