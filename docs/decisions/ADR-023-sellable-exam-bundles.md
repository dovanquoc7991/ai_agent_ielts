# ADR-023: Sellable Exam Bundles Alongside Subscriptions

Status: Accepted (PO decision 2026-12-20). Technical design details remain DRAFT in `docs/architecture/EXAM_BUNDLES.md`.

Amends ADR-018 (subscription plans and monthly exam quotas): ADR-018 sold subscriptions only. Bundles are now sold alongside them. ADR-018 stays in force for subscriptions and quotas.

## Context
ADR-018 retired per-test credit packs and gated exams by monthly plan quotas. The PO now wants admins to curate fixed sets of existing tests and sell or give them away as time-boxed bundles. Payment: `POST /billing/checkout` currently returns 503 `payment_provider_unavailable` (ADR-006: only manual and test providers exist).

## Decision (decided by the PO on 2026-12-20)

### Bundle definition
- An admin builds a bundle from existing exam sets: full tests and single-part tests.
- Each bundle has a price in integer minor units (ADR-004) and a usage duration in days. Duration is required; there is no lifetime option.
- Price 0 makes it a free trial bundle that a learner can claim without payment.
- Bundles are listed on the student site, to buy or to claim.

### Access
- While a grant is active, the learner can start every test in the bundle's list.
- Attempts on owned-bundle tests bypass the monthly subscription quota but keep the 24-hour start cap (30 starts per rolling 24 hours, ADR-018).
- An exam set marked `sale_only` can be started only with an active grant. Admins always pass.
- Repurchasing a bundle whose grant is still active returns 409.
- Overlap between different bundles is allowed.

### Editing (PO decision added 2026-12-20)
Bundles stay fully editable after creation. Admins can add tests, remove tests, and change price, duration, title, description and status.
- Edits to the test list, price and duration apply to new grants only.
- Each grant stores its own `starts_at` and `expires_at`, so changing price or duration never alters existing grants.
- A learner with an active grant keeps access to every set the bundle held when the grant was created. A removed set is soft-removed from the bundle and does not disappear from existing grants.
- Sets appended later are also available to holders whose grant is still active.
- Archiving a bundle hides it from the shop. Existing grants stay valid.

### Refunds
A full refund revokes the grant. A partial refund does not.

### First slice
The first slice ships admin grants and free trial claims. Paid checkout stays blocked until a payment provider exists.

## Alternatives Considered
- Credit packs: retired by ADR-018, not revived.
- Lifetime bundles: rejected, duration is required.
- Append-only editing of sold bundles: replaced by full editing with grant-level protection, as above.

## Consequences
- New entities for bundles, bundle items and grants (see `docs/architecture/EXAM_BUNDLES.md`). Grants need a membership record per set so soft-removal does not affect existing holders.
- Access check at attempt start gains a bundle path before the quota check.
- API and schema docs are updated only after the design is approved and implemented.

### Open items
1. Exclusivity default: `sale_only` is optional per exam set; new sets are not sale-only by default.
2. PREMIUM subscribers do not get `sale_only` sets by default. Needs PO confirmation.
3. If a set in a sold bundle is archived: existing grants keep access (default). Needs PO confirmation.
4. Should a removed set also be taken away from existing grants (stricter behavior)? Recommended default: no.
5. Paid checkout depends on a future payment provider decision.
