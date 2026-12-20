# Sellable Exam Bundles (practice test packs)

Status: DRAFT (architect proposal, 2026-12-19). PO decisions of 2026-12-20 (section 9, ADR-023) supersede every earlier sentence that differs: bundles use a required `validity_days` (no lifetime), price 0 is a free trial, items are soft-removable, `exam_bundle_grants` carries no status column (usable = not revoked and inside its window), and prices are not required to be positive. Backend implemented 2026-12-20 (admin and student API in `docs/api/API_CONTRACT.md` section "Exam bundles"); paid purchase stays 503 until a payment provider exists.
Owner: architect. Related: `docs/decisions/ADR-005-packages-and-entitlements.md`, `ADR-018-subscription-plans-and-monthly-exam-quotas.md`, `ADR-004-money-minor-units-single-currency.md`, `docs/architecture/EXAM_ENGINE_ARCHITECTURE.md`, `docs/architecture/EXAM_IMPORT.md`, `docs/database/SCHEMA.md` sections 11-13, 22-23.

PO intent: admins pick from existing full tests and single-part tests (exam sets of kind PART_TEST / SKILL_TEST / FULL_MOCK, Reading and Listening) and sell them as a pack, for example "20 Reading Part 1 tests", "30 Reading Part 1+2+3 tests", "10 full Reading exams", "10 full Listening exams".

Terminology: "bundle" is used on purpose. "Package" is the retired Phase 1 commerce model and must not be confused with it.

## 1. As built today and the gap

### 1.1 What the repository actually contains (differs from the older SCHEMA sections 2-4)

The sections of `docs/database/SCHEMA.md` about `packages`, `package_features`, `package_entitlement_rules`, `user_entitlements`, `entitlement_features`, `entitlement_usages`, carts, orders and coupons are historical. The migration `2026_12_10_160000_remove_legacy_purchase_tables` drops all of them and the `exam_attempts.entitlement_id` / `entitlement_usage_id` columns. `docs/api/API_CONTRACT.md` marks the package, cart, order, coupon and admin package endpoints as retired. There is no `Package`, `PackageEntitlementRule` or entitlement service in `backend/app`, and no `access-feature` use in the exam path. Consequence: there is no per-test purchase mechanism to extend. The request cannot be met by "adding rules to packages".

What exists instead (ADR-018, SCHEMA section 22-23):

| Concern | As built |
|---|---|
| Sellable item | Only subscription plans (`subscription_plans`: PLUS / PREMIUM, MONTHLY / YEARLY). ADR-018 states "sell subscriptions only, no more per-test credit packs". |
| Who may start an exam | Any signed-in, onboarded learner may start ANY published, non-archived set of a served skill. No set-level restriction exists (only the schedule window, ADR-019). |
| Limit | Monthly quota per exam mode (FULL_MOCK / SKILL_TEST / PART_TEST) by tier (FREE 1/3/5, PLUS 30/50/70, PREMIUM unlimited), `PlanService::quota` and `assertCanStart`. Checked only when a NEW attempt is started, inside the user-row-locked transaction of `AttemptStartService::start`. Order of checks: schedule, quota (`403 quota_exceeded`), 24 h start cap (`429 practice_start_limit`). Resume, replay, autosave, submit and audio grants are never refused. |
| Catalog | `StudentExam.access = {allowed, reason}`, batched per page from the quota; reasons `quota_exceeded`, `exam_not_open`, `exam_closed`. |
| Payments | `POST /billing/checkout` takes a `plan_code`, always answers 503 `payment_provider_unavailable` (`UnavailablePaymentGateway`). `payment_transactions` has a restrict FK to `subscription_plans`; `refund_requests` hang off `payment_transactions`. Refund completion records an external refund only and revokes nothing. No cart, no coupon, no order. |
| Part number of a set | No column. `ExamAdminService` derives it from `exam_parts.label` ("Part 2") with a regex filter `part_number`; the compose flow (`/exam-sets/compose`, EXAM_IMPORT) builds a full skill from single-part sets. |

### 1.2 Gap versus the requirement

1. No concept of "this learner owns these specific tests". Needed: set-scoped access.
2. No way to make a test available only to buyers. Today every published test is reachable under the free quota, so a pack would sell nothing unless owned tests bypass the quota and/or some tests are sale-only (see 2.2).
3. No sellable object other than a subscription plan, and no way to price a list of tests.
4. No purchase fulfilment path: the payment provider does not exist (503). Online sale of anything is blocked by that independent gap, not by this design.
5. ADR-018 explicitly rejected credit packs. A bundle is not a credit (it is a fixed list, not a counter), but it reverses "subscriptions only" for sales, so a new ADR is mandatory.

## 2. Smallest sufficient design

### 2.1 Decisions in one table (all DRAFT)

| Question | Proposal | Why |
|---|---|---|
| How a bundle references tests | Explicit list of exam sets (`exam_bundle_items`). | Count and price are exact and honest ("20 tests"). Matches how people shop. |
| Rules ("any N published Reading Part 1")? | Not stored. The admin UI offers "add all matching filter" which copies the current matches into the explicit list. | A stored rule changes what a buyer owns over time and makes "20 tests" untrue. A snapshot helper gives the rule convenience at zero runtime cost. |
| Access semantics | All-in-list. | "Pick N of M" and quota-style credits need a per-buyer consumption ledger, selection UI and repeat-pick rules (the retired credit model). Not required by the PO examples. |
| Interaction with quotas | Attempts started on a test the learner owns through a bundle do NOT count toward the monthly mode quota and are not blocked by it. | Otherwise a FREE buyer with a "20 Reading Part 1" bundle is still capped at 5 part tests a month, and the purchase is worthless. |
| Sale-only tests | New boolean `exam_sets.sale_only` (default false). A sale-only set can be started only with an active grant (admins always pass). Non-sale-only sets stay under the plan quota exactly as today, and bundling them sells quota-free access. | Without it nothing in a bundle is exclusive. PO decides whether exclusivity is wanted (Q2); if not, drop the column. |
| Editing the list | Superseded by section 9: bundles are fully editable. Additions reach holders immediately (live list); a removal is soft (`removed_at`) and a set a grant already had stays available to it (rule in SCHEMA 28). | Never shrinks what was paid for; the old "removal refused" rule was replaced. |
| Already-owned / repeat purchase | One usable grant per (user, bundle) at a time. Buying again while one is usable: 409 `bundle_already_owned`. After expiry or revocation a new grant may be bought. Overlap between different bundles is allowed (access is OR), the UI shows "you already own X of N". | Simple; no proration engine (see Q5). |
| Expiry | `validity_days` required (>= 1), no lifetime (section 9). Grant stores `starts_at` and `expires_at`. | One column; edits never change existing grants. |
| Subscription interaction | Independent and additive. Tier decides quota for non-owned tests. PREMIUM does not unlock sale-only sets unless PO says so (Q3). Admin accounts pass every gate. | Keeps `PlanService::tierFor` untouched. |

### 2.2 Access decision at attempt start (backend, one place)

In `AttemptStartService::start`, inside the existing transaction and after the schedule check, resolve `grant = usable grant of this user whose bundle contains this exam_set_id` (one indexed query, section 3.3):

1. Existing order: replay by key, resume of IN_PROGRESS attempt (unchanged, never refused).
2. Schedule check (unchanged).
3. If a grant exists: skip `PlanService::assertCanStart`, keep `assertStartCap`, create the attempt with `bundle_grant_id = grant.id`.
4. Else if `set.sale_only` and user is not Admin: refuse 403 `bundle_required`.
5. Else existing quota path.

`PlanService::quota` and its open-attempts query exclude attempts with `bundle_grant_id IS NOT NULL` so owned attempts never reduce `remaining`. The 24 h start cap still applies to every start (anti-abuse, ADR-018).

Error contract (additive to the reason table of API_CONTRACT "Error reasons"): `403`, `code: forbidden`, `reason: bundle_required`, extra top-level `bundles: [{ id, slug, title, price_amount, currency }]` (up to 3 active bundles containing the set) and `links: { bundles: "/bundles" }`. Ordering: `exam_not_open` / `exam_closed`, then `bundle_required`, then `quota_exceeded`. Nothing is created.

Catalog: `StudentExam.access.reason` gains `bundle_required`; add `owned_via_bundle: boolean` (true when a usable grant covers the set, which also forces `access.allowed = true` when the schedule is open). Computed in the existing batched `hydrate` step with one extra query for the page's set ids (no N+1). Sale-only sets are listed (locked) so the catalog can advertise them; detail returns metadata but, as today, no questions before an attempt.

### 2.3 Purchase and fulfilment

- Checkout is one bundle per request (no cart; carts are retired, ADR-018). `POST /billing/bundle-checkout` mirrors `/billing/checkout`: verified email, `Idempotency-Key`, price re-read server side, amount in minor units (ADR-004), same 503 until a provider is configured.
- To avoid a second payment table, extend `payment_transactions`: make `subscription_plan_id` nullable, add nullable `exam_bundle_id` (restrict FK), and the service enforces exactly one of the two. Refund requests then work unchanged. Verify the current nullability and FK in the migration before writing the new one.
- Fulfilment (future provider adapter calls the same function that an admin uses): `ExamBundleService::grant(user, bundle, source, transaction?)` inserts `exam_bundle_grants` once, guarded by a unique idempotency key (the payment transaction id), so duplicate webhooks cannot grant twice.
- Until a provider exists, the only live path is ADMIN_GRANT (admin gives a bundle to a user, for example after a manual bank transfer, audited). This makes the whole feature testable and usable without payments and is the recommended first slice.

## 3. Data model (forward-only migrations, new tables are justified)

Reuse assessment: `package_entitlement_rules` and `user_entitlements` no longer exist; recreating them would revive the credit/time model ADR-018 removed. Their `tests_total/tests_used` counters and `kind` are irrelevant for a fixed list. The grant here is a very small new table instead.

### 3.1 New tables

| table | columns (beyond id/timestamps) | constraints and indexes |
|---|---|---|
| `exam_bundles` | `public_id` string(26) ULID; `slug` string(160); `title` string(190); `description` text null; `thumbnail_path` string(255) null; `price_amount` unsigned bigint (minor units, ADR-004); `original_price_amount` unsigned bigint null (strike-through); `currency` char(3); `validity_days` unsigned smallint null; `status` string(16) default DRAFT (DRAFT/ACTIVE/ARCHIVED); `display_order` int default 0; `created_by` FK users restrict; `deleted_at` null | unique(public_id), unique(slug), index(status, display_order) |
| `exam_bundle_items` | `exam_bundle_id` FK restrict; `exam_set_id` FK exam_sets restrict; `position` smallint | unique(exam_bundle_id, exam_set_id); index(exam_set_id, exam_bundle_id) (the access check and "which bundles contain this set") |
| `exam_bundle_grants` | `public_id` string(26); `user_id` FK users restrict; `exam_bundle_id` FK restrict; `source` string(16) (PURCHASE / ADMIN_GRANT); `payment_transaction_id` FK payment_transactions null; `granted_by` FK users null; `starts_at` timestamp; `expires_at` timestamp null; `status` string(16) default ACTIVE (ACTIVE / REVOKED); `revoked_at` null, `revoke_reason` string(255) null; `price_amount` bigint null and `currency` char(3) null (snapshot) | unique(public_id); unique(payment_transaction_id) (webhook idempotency; NULLs repeat); index(user_id, exam_bundle_id, status, expires_at) (usable-grant lookup, duplicate-purchase check); index(exam_bundle_id) |

Usable grant (computed, like the old entitlement rule): `status = ACTIVE AND starts_at <= now AND (expires_at IS NULL OR expires_at > now)`. No sweep job is needed; no stored EXPIRED state.

### 3.2 Altered tables (additive, nullable or defaulted)

| table | change | reason |
|---|---|---|
| `exam_sets` | `sale_only` boolean NOT NULL default false | exclusivity gate (Q2) |
| `exam_attempts` | `bundle_grant_id` FK exam_bundle_grants null, indexed | excluded from quota counts; per-bundle usage analytics; audit |
| `payment_transactions` | `subscription_plan_id` nullable; `exam_bundle_id` FK null | one payment ledger (section 2.3) |

### 3.3 Access query

```
select 1 from exam_bundle_grants g
join exam_bundle_items i on i.exam_bundle_id = g.exam_bundle_id
where g.user_id = ? and g.status = 'ACTIVE' and g.starts_at <= now()
  and (g.expires_at is null or g.expires_at > now()) and i.exam_set_id in (?)
```

Batched for a catalog page (`in` list of the page's set ids). Cost is bounded by the learner's own grants.

### 3.4 Integrity rules (service-enforced)

- Publish (DRAFT to PUBLISHED; the status names are DRAFT/PUBLISHED/ARCHIVED, not ACTIVE) only when: at least one current item, `validity_days >= 1`, price >= 0 (0 = trial), a non-empty English title. Sets must be PUBLISHED when they are added (checked at add time, not re-checked later).
- Superseded by section 9: items stay editable after sales (soft remove / re-add, no `bundle_items_locked`). Price and duration edits apply to future grants only (no price snapshot on the grant; the money lives in `payment_transactions`). To retire a sold bundle: ARCHIVE it (hidden from sale, existing grants keep working).
- If an item set is later archived or unpublished, the grant keeps pointing at it; the learner sees it as unavailable ("N of M available"). The admin set-archive action warns when the set belongs to an ACTIVE or sold bundle (list returned by the API, section 5).
- Hard delete of a bundle with items or grants is refused (restrict FKs); archive only.

## 4. Flows

### 4.1 Admin authoring

1. Admin > Bundles > New: title, description, thumbnail (reuse the exam thumbnail upload and `ImageSanitizer`), price, optional original price, validity (days or lifetime), display order.
2. Test picker (modal over `GET /admin/exam-sets` with extra filters): skill (Reading / Listening), kind (Part test / Skill test / Full mock), part number 1-4 (reuses the existing `part_number` filter derived from the part label), module, status = PUBLISHED, sale_only, text search `q`. Multi-select with a "select all matching (N)" button, which snapshots the matching ids into the list. Already-selected sets are marked; drag to reorder.
3. Live summary under the picker: count, breakdown by skill / kind / part ("20 x Reading Part 1"), warnings (an unpublished or archived set, a set that is also in another active bundle, price per test).
4. Save as DRAFT; "Preview as learner" shows the catalog card; Publish = status ACTIVE after the integrity checks of 3.4. Archive hides it.
5. Optional per set: toggle `sale_only` from the same page (bulk "mark selected as sale-only") so the PO's exclusivity choice is one click.
6. Admin grant: from a user page or the bundle page, "Grant to user" (email), audited.

### 4.2 Student side

- Public `/bundles` (or a section of `/pricing`): active bundle cards with title, thumbnail, count breakdown, price, "includes" preview of up to 5 titles, and the validity. Logged-in users also see `owned` state and "you own X of N".
- Bundle detail: full list of titles with skill/kind/part, no content.
- "My tests": `GET /me/bundles` lists grants (status, expiry, progress: sets attempted / completed using existing attempt history) with a link to open each set in the existing exam player. Optional catalog filter `GET /exams?bundle={slug}` or `owned=1`.
- Start gating as in 2.2. A locked sale-only card shows the `bundle_required` reason and "Get this in <bundle title>". An expired grant: learner can finish an in-progress attempt (same rule as lapsed plans), cannot start a new one; the card shows "Access expired" with buy-again.

### 4.3 Analytics and refund

- Usage per bundle: attempts with `bundle_grant_id`, submitted rate, average score, tests used of M. Revenue: `payment_transactions` filtered by `exam_bundle_id` (and admin grants counted separately by `source`). No new reporting table.
- Refund: full refund completed (`refund_requests` complete, `approved_amount = amount`) sets the grant REVOKED in the same transaction (new bundle-specific rule, differing from the subscription rule "no revoke before period end", because a bundle has no consumed period). Partial refund does not revoke. Admin can revoke manually with a reason (audited `bundle.grant_revoked`). Revoked grants block new starts, an in-progress attempt may be finished, and past attempts, results and quotas history stay. Suspending a user follows existing `account.active`.
- Audit actions: `bundle.created|updated|activated|archived`, `bundle.items_changed`, `bundle.granted`, `bundle.grant_revoked`, `exam_set.sale_only_changed`.

## 5. API additions (DRAFT; extend `docs/api/API_CONTRACT.md` only after approval)

Admin (auth + ADMIN, write routes under the existing `$w` middleware, ULID ids, standard envelope):

| route | purpose |
|---|---|
| `GET /admin/exam-bundles` | list (filters: status, q, page) with item counts and sold counts |
| `POST /admin/exam-bundles` | create DRAFT; body: title, description?, price_amount, original_price_amount?, currency, validity_days?, display_order?, exam_set_ids[] |
| `GET /admin/exam-bundles/{id}` | detail with items (skill, kind, part, status) and issues |
| `PUT/PATCH /admin/exam-bundles/{id}` | edit fields; `exam_set_ids` replace is allowed only while there are no grants, otherwise only additions (409 `bundle_items_locked`) |
| `POST /admin/exam-bundles/{id}/activate` , `/archive` , `/restore` | lifecycle with the checks of 3.4 |
| `POST /admin/exam-bundles/{id}/thumbnail`, `DELETE ...` | reuse exam thumbnail handling |
| `POST /admin/exam-bundles/{id}/grants` | admin grant (`user_id` or `email`, optional `expires_at`), idempotent per (user, bundle) usable grant |
| `POST /admin/exam-bundle-grants/{id}/revoke` | body `reason` |
| `GET /admin/exam-bundles/{id}/stats` | grants, revenue, attempts, completion |
| `GET /admin/exam-sets` | extra filters `part_number` (exists), `sale_only`, `in_bundle` ; response adds `sale_only` and `bundles_count` |
| `PATCH /admin/exam-sets/{id}` | accepts `sale_only` |

Public / student:

| route | purpose |
|---|---|
| `GET /bundles` (public, cacheable for guests) | active bundles, `{ id, slug, title, description, thumbnail_url, price_amount, currency, validity_days, counts: {total, by_skill, by_kind, by_part}, preview_titles[] }`; with auth adds `owned: { granted, expires_at, owned_count }` |
| `GET /bundles/{slug}` | detail with the full item list (title, kind, skill, part number only) |
| `POST /billing/bundle-checkout` | `bundle_slug`, `Idempotency-Key`; 403 `email_verification_required`, 409 `bundle_already_owned`, 404 inactive bundle, 503 `payment_provider_unavailable` |
| `GET /me/bundles` | caller's grants with progress |
| `GET /exams` | new filters `bundle={slug}` and `owned=1`; new `access.reason` `bundle_required` and `owned_via_bundle` |
| `POST /exams/{slug}/attempts` | new 403 reason `bundle_required` (section 2.2) |

## 6. Task breakdown

| agent | tasks |
|---|---|
| architect / main session | PO answers; write ADR-023 (amends ADR-018 "subscriptions only": fixed-list bundles allowed, credits remain retired); update SCHEMA, API_CONTRACT, ARCHITECTURE docs after approval. |
| database-engineer | Migration A: `exam_bundles`, `exam_bundle_items`, `exam_bundle_grants`. Migration B: `exam_sets.sale_only`, `exam_attempts.bundle_grant_id`, `payment_transactions` change (inspect the live definition first; MySQL 8.4, forward-only, empty `down()`). Index review against the queries in 3.3 and the admin list. No data backfill. |
| backend-engineer | Models and `ExamBundleService` (create/activate/archive/grant/revoke/ownership lookup; extend an existing exam service namespace, no repositories). Extend `AttemptStartService` (2.2) and the catalog hydrate step; `PlanService` quota and open queries exclude bundle attempts. Admin controllers, FormRequests, resources, audit logging; public and student endpoints; throttles; refund-completion hook (full refund revokes); `bundle-checkout` delegating to the existing gateway abstraction (returns 503 now). Policies and 404 for archived bundles. |
| frontend-engineer | Admin bundles list/editor with the picker, bulk select and live summary; sale-only toggle on exam sets; grant/revoke UI; public bundle cards and detail on the pricing area; "My tests" page; lock state and "get this bundle" on exam cards; `bundle_required` handling in the start flow; en and vi strings (i18n is in-house, ADR-010). |
| qa-engineer | Backend feature tests: start gating matrix (no grant / grant / expired / revoked / sale-only / admin / replay / resume), quota exclusion and unchanged quota for non-owned, duplicate purchase 409, items locked after sale, webhook idempotency (unique transaction), refund revoke, N+1 guard on the catalog, authorization on every admin route, mass-assignment and price tampering. Frontend component tests and one Playwright flow (admin creates and activates, learner is granted, starts a test without quota use). Regression of existing quota tests. |
| security-reviewer | Price and ownership checks server side, grant idempotency, IDOR on `/me/bundles`, no content leak through sale-only detail or bundle detail. |

Implementation status (2026-12-20): backend done (services `app/Services/Bundles/`, tests `ExamBundleAdminTest`, `ExamBundleAccessTest`); the full-refund revoke hook exists in `RefundRequestService::markRefunded` but can only fire once a provider creates bundle payments; `POST /bundles/{slug}/purchase` answers 503. Suggested order: (1) ADR and PO answers; (2) migrations and service with ADMIN_GRANT only; (3) admin authoring; (4) student catalog and gating; (5) checkout and refund hook once a payment provider is chosen (separate workstream).

## 7. Risks

| risk | mitigation |
|---|---|
| Payments do not exist; "sold" is not achievable online yet | ADMIN_GRANT first slice; checkout returns 503 like plans; the provider adapter is a separate approved decision. |
| Reverses ADR-018 "no per-test packs"; commercial overlap with PLUS/PREMIUM quotas can confuse pricing | New ADR; PO fixes the positioning (Q1-Q3). |
| Quota bypass changes plan economics (owned tests uncounted) | Intended; the 24 h start cap still applies; monitor via `bundle_grant_id` analytics. |
| Selling content with unverified copyright (imported sets, EXAM_IMPORT attestation) | Admin picker shows the originality attestation; PO policy that only attested sets may be sold (Q8). |
| Live-resolved items: an admin appends many tests and dilutes value perception | Append-only plus audit; price edits do not touch past grants. |
| Set archived or unpublished after sale | Visible "unavailable" state, admin warning on archive, refund path; Q6 asks for the policy. |
| Sale-only gate bypass through other routes (result, resume, audio) | Gate only at new-attempt start (consistent with the plan model); content endpoints are already attempt-scoped. Test it. |
| Complexity creep towards pick-N or dynamic rules | Explicitly out of scope; revisit only with a PO requirement. |

## 8. Open questions for the PO (recommended default first)

1. Is selling fixed-list bundles allowed alongside subscriptions, amending ADR-018? Default: yes, as a separate add-on that never uses credits.
2. Should bundled tests be exclusive (sale-only, not available under the free quota) or only quota-free for the buyer? Default: admin chooses per set with `sale_only`; new sets are not sale-only.
3. Do PREMIUM subscribers get sale-only tests? Default: no (they unlock quotas only); admins always can.
4. Access length: lifetime or N days? Default: lifetime (`validity_days` null) with the field available per bundle.
5. Repeat purchase and overlap: block rebuying a usable bundle; no discount for overlapping tests. Default: yes, block; no proration.
6. If a test in a sold bundle is archived: keep the grant unchanged and show it unavailable, or auto-substitute? Default: keep, show unavailable, admin may append a replacement.
7. Refund policy: full refund revokes access; partial does not. Default: as proposed. Is there a "no refund after first attempt" rule?
8. May only sets with the originality attestation (imported, EXAM_IMPORT) be sold? Default: yes.
9. Should the "add all matching" helper later become an automatic rule ("includes new Reading Part 1 tests")? Default: no.
10. Bundle prices: single currency per ADR-004 (VND or USD)? Default: the deployment currency used by plans.
11. Coupons for bundles? Coupons are retired. Default: none in v1.
12. Is "pick N of M" (choose which tests to unlock) wanted? Default: no.

## 9. PO decisions 2026-12-20

Recorded in `docs/decisions/ADR-023-sellable-exam-bundles.md`; they supersede the defaults above where they differ.

- Bundles are sold alongside subscriptions (question 1: yes). Duration in days is required, no lifetime (question 4). Price 0 is a free trial bundle claimable without payment.
- Repeat purchase of an active bundle returns 409; overlap between different bundles is allowed. A full refund revokes the grant, a partial one does not.
- Owned-bundle attempts bypass the monthly quota but keep the 24-hour start cap. `sale_only` sets need a grant (admins pass).
- Bundles are fully editable (add and remove tests, price, duration, title, description, status). Changes apply to new grants; existing grants keep their stored dates and the sets they had, plus sets appended while active. Archiving hides a bundle from the shop but keeps grants valid.
- First slice: admin grants and free trial claims; paid checkout waits for a payment provider.
- Still open: PREMIUM access to `sale_only` sets (default no), archived set behavior (default keep), and whether removed sets are also taken from existing grants (default no).
