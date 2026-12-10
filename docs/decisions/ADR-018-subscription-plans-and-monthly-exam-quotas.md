# ADR-018: Subscription Plans and Monthly Exam Quotas

Status: DRAFT / Proposed. The product rules below were decided by the user in chat on 2026-12-06 ("user decision"). The technical choices marked "proposed" were made by the Main Session. Formal approval of this record is pending.

Amends ADR-005 (packages and entitlements): exams are no longer charged per test.

## Context
Phase 1 sold one-off packages that became per-user entitlements: test credits and/or a time window. Phase 2 added three free trial attempts per skill (PO decision 2026-12-05). The product direction is Basic / Plus / Premium plans (`docs/product/BILLING_AND_SUBSCRIPTIONS.md`; Basic maps to the internal `FREE` tier), but that existed only in frontend copy. On 2026-12-06 the user decided to:
- sell subscriptions only, with no more per-test credit packs;
- gate exams by monthly quotas per plan instead of credits and trials.

## Decision

### Plans (user decision)
- Every sellable package is a time-boxed subscription (MONTHLY or YEARLY) with a tier: **PLUS** or **PREMIUM**.
- A learner's plan is the highest tier among their usable, non-trial PURCHASE or ADMIN_GRANT entitlements. A learner with none is on **FREE**.
- The tier is copied onto the entitlement when it is granted, so later package edits do not change past purchases (ADR-005 snapshot principle). Entitlements granted before this ADR fall back to the package's current tier.
- Existing credit and hybrid packages are set INACTIVE. They are not deleted, because past orders reference them.

### Monthly quotas (user decision)
The month is the calendar month in Vietnam time (Asia/Ho_Chi_Minh, UTC+7). It resets at 00:00 on the 1st.

| Plan | Full test (FULL_MOCK: Listening + Reading) | Skill test (PRACTICE: one whole skill) | Part test (PART_TEST: one part of a skill) |
|---|---|---|---|
| FREE | 1 | 3 | 5 |
| PLUS | 30 | 50 | 70 |
| PREMIUM | unlimited | unlimited | unlimited |

Note 2026-12-08 (product decision): the mode value PRACTICE was renamed SKILL_TEST, and a Skill Test is a real timed test of one whole skill; the kinds are FULL_MOCK, SKILL_TEST and PART_TEST (see `docs/api/API_CONTRACT.md` and `docs/database/SCHEMA.md` section 20). The quota key and attempt mode PRACTICE above is now SKILL_TEST; existing attempts were migrated, so monthly counts carry over.

How attempts count:
- An attempt counts once when at least 10% of its questions are answered (minimum 1 question), or when it is submitted, whichever comes first. A retake of a finished exam is a new attempt and counts again.
- An unfinished attempt below 10% that expires or is abandoned never counts.
- An unfinished attempt can always be continued and its audio played, even when the quota is used up or the plan has lapsed. Starting an attempt is the only check.
- The anti-abuse cap (30 starts per rolling 24 hours) applies to every start.

### Release scope (user decision)
- Learners are served Listening and Reading.
- A full mock contains exactly the served skills (Listening + Reading).

### Technical choices (proposed)
- **Quota usage:** counted from `exam_attempts.counted_at`, which is set once (guarded by `counted_at IS NULL`). There is no separate counter table.
- **Start check:** the check runs inside the existing transaction that locks the user row. A start is refused when `counted this month + open uncounted attempts >= limit`. Counting open attempts stops a learner from starting many attempts in parallel to get past the limit.
  - Refusal: HTTP 403, code `quota_exceeded`. The response carries the quota and a `/pricing` link.
- **Free trials retired:** trial entitlements are no longer granted or charged. Existing trial rows stay in the database, are hidden, and never set a plan.
- **Exam thumbnails:** stored on the public disk under a random name (`exam-thumbnails/{set}-{random}.png|jpg`), re-encoded by `ImageSanitizer`. They are non-sensitive cover art, following the `LogoService` precedent. Exam content media stays on the private disk.
- **"New" label:** shown for 7 days from `exam_sets.first_published_at`, which is set at the first publish and never reset.
- **Estimated band:** Listening and Reading only. The raw score is scaled to /40 and looked up in a small `band_conversions` table seeded with indicative values. The band is stored on `scoring_records.band` at finalize, so history does not change when the table is edited. It is labelled "practice estimate, not an official IELTS score".
- **Progress endpoint:** `GET /api/v1/progress/summary` is available to every signed-in learner, with no `analytics` feature gate. This settles OQ-8 for basic progress.

## Alternatives Considered
- **Keep credits and add the quota on top:** two counters for the user. Rejected by the user.
- **Rolling 7-day or 30-day windows:** the user chose the calendar month.
- **Count at start:** this would charge learners who open an exam by mistake. The user chose the 10% rule.
- **Counter table per user and month:** redundant with `exam_attempts`, and it can drift.
- **Thumbnails as private `media_assets`:** would need an authenticated stream per image, with no security gain for cover art.

## Consequences
- Credit fields (`tests_total`, `tests_used`, `entitlement_usages`) stay in the schema but exams no longer use them.
- Learners holding credit packs fall to FREE unless an admin grants a subscription. This needs a PO decision before production data exists.
- The catalog `access` object becomes `{allowed, reason}`. The trial and credit fields are removed, so the frontend ships in the same release.
- The band seed values must be verified against official IELTS guidance before release. A full-mock OVERALL band is not stored yet.
