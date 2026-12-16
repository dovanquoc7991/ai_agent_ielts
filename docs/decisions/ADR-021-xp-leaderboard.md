# ADR-021: XP leaderboard

Status: Accepted (product owner, 2026-12-14)

## Decisions

- Boards by day, week (Monday to Sunday) and all time, in the learning timezone (`vocabulary.timezone`, GMT+7).
- Ranked XP = all XP received, with no daily cap (the earlier 200 review XP cap was removed by the PO on 2026-12-14). Level and profile XP are unchanged.
- Only XP whose local day is in the current week is ranked, so backdated (offline) reviews never add to a finished week. Total XP, daily activity and streaks are unaffected.
- Ties: whoever reached the total first ranks higher.
- Every learner is shown; there is no setting to hide (removed by the PO on 2026-12-14). Only active learners with ranked XP in the period appear; admins take part like any learner (PO decision 2026-12-14); suspended and deleted accounts never do.
- Shown identity: the call name (`nickname`) and avatar; never the full name, email or internal id. Without a call name the entry is an anonymous "Learner #code". Acceptance of the terms is taken at sign-up and does not filter the boards. AMENDMENT 2026-12-16 (user request, DRAFT, needs human approval): replaces the 2026-12-15 full-name fallback. There is still no setting to hide; consent is taken with the terms, which legal review should confirm is sufficient (Law 91/2025 asks for consent per purpose).
- Rank change compares with the previous period (day: yesterday; week: last week; all time: end of yesterday).
- The top 3 of each week are stored when the week closes; first place earns the `weekly_champion` badge.
- Weekly leagues (5 tiers with promotion and demotion) were built and then removed before release (PO decision 2026-12-14).

## Consequences

- Nicknames and uploaded pictures are visible to other learners without prior moderation, including those of minors. Accepted for this release; a default-hidden rule for under-16s and picture moderation are not decided.
- Ranked XP has no daily cap and some sources rely on browser-reported practice results, so it can be farmed.
- `leaderboard:close-week` needs the Laravel scheduler. It runs hourly and is idempotent, so a missed or failed close is retried within the hour.
