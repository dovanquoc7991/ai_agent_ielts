# ADR-020: Daily Vocabulary Hearts

Status: DRAFT / Proposed. Product rules were decided by the user in chat on 2026-12-11 and 2026-12-13 ("user decision"). Formal approval is pending.

Complements ADR-018 (monthly exam quotas, unchanged).

## Context
Vocabulary review, games and the spelling lab needed a plan-based limit that does not use exam quotas. The earlier proposal of per-day session-start caps for FREE was replaced by a shared heart balance.

## Decision (user decision)
- FREE (Basic) learners receive 5 hearts per Vietnam-local day (Asia/Ho_Chi_Minh), no rollover, refilled at local midnight. PLUS and PREMIUM have unlimited hearts.
- A heart is spent by an accepted SRS `AGAIN` review and by an incorrect game or spelling-practice answer. Correct answers, session starts, idempotent replays and IELTS exams spend none.
- At zero hearts a FREE learner is blocked for the rest of the day: game and spelling sessions cannot start, answers (correct ones included) are refused, and every review event is rejected without being persisted. Read endpoints and replays of stored answers keep working. The error is 403 `hearts_exhausted` with the current `hearts` object.
- The "Practice to restore hearts" button in the UI is a placeholder for a future mechanic; hearts currently refill only at midnight. A replacement is proposed (DRAFT, not approved) in `docs/features/vocabulary-learning.md` section 7.1.
- Free trial (7 days, one per account, payment method required), recurring charges and cancellation are product rules but are NOT implemented: they need a payment provider.

## Technical choices
- Usage is stored in `daily_heart_usages` (`user_id`, `usage_date`, `used_count`, unique per user and date; saturates at 255). The spend runs inside the answer or review transaction under the user row lock.
- Limits and timezone live in `config('vocabulary.hearts')`; `PlanService::heartQuota`, `chargeHeart` and `assertHasHearts` enforce them server side. `GET /api/v1/me/plan` exposes `hearts`.

## Consequences
- Heart days use server receipt time, not client time.
- Changing a limit is a config change; there is no admin UI.
