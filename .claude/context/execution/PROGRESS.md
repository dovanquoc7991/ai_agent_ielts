# Project Progress

## Current Status

`PHASE_1_RELEASE_CANDIDATE`

Phase 1 (commerce foundation) is implemented and covered by automated tests. Sprint 6 QA sign-off is pending. Phase 2+ (learning features) has not started.

## Completed Milestones

Verified by repository inspection on 2026-11-29: the code exists and the test files exist. Tests were not re-run during this audit.

| Sprint | Delivered |
|---|---|
| 1 | Design tokens and themes, UI components, `/dev/ui`, migrations, models, seeders, Sanctum, error envelope, public packages and settings API |
| 2 | Public site (home, catalog, detail, About, Contact, legal drafts), SEO Tier 1, sitemap |
| 3 | Auth flows, sessions, roles, throttling, customer dashboard |
| 4 | Cart and guest merge, coupons, pricing, idempotent checkout, manual/test providers, signed webhooks, entitlements, expiry command |
| 5 | Admin back office (overview, packages, users, orders, payments, coupons, settings, FAQ, messages, audit) |

Test inventory: about 268 PHPUnit tests, about 399 Vitest cases and 16 Playwright specs.

## In Progress

- Sprint 6 QA and release (no sign-off; see `KNOWN_ISSUES.md` ISSUE-004).

## Blocked

None recorded.

## Recent Changes

### 2026-11-29 - Frontend code review and fixes

- **Status:** Completed (pending final targeted re-review)
- **Summary:**
  - Delegated per CLAUDE.md §4. Reviews: 2× `code-reviewer` + `security-reviewer`, which found 1 High, 6 Medium and about 13 Low issues.
  - Fixes: 2× `frontend-engineer` (storefront and admin, files kept separate). Tests: `qa-engineer`.
  - Re-review: `code-reviewer` found a High regression in the new checkout merge gate; it was fixed by `frontend-engineer`. `security-reviewer` confirmed S1, S2, F3 and F1 fixed.
- **Verification:**
  - `npx vitest run`: 562 passed (522 before), stable over repeated runs.
  - `npx tsc -b`: clean. `npm run lint`: 0 errors.
  - `npm run build` succeeds, with no source maps and no dev gallery in `dist/`.
  - Spot-checks confirmed that tests fail when a fix is reverted (F1, F5).
- **Remaining Work:** ISSUE-014.

### 2026-11-29 - Backend code review and fixes

- **Status:** Completed
- **Summary:** Three read-only reviews (commerce, platform, security) found 2 High, 3 Medium and about 15 Low issues. All High and Medium issues are fixed, plus the cheap Low ones. The queue rule was clarified with the user: only subscriptions queue (ADR-005). The 2038 limit is handled with validation caps; there is no schema change.
- **Verification:**
  - `php artisan test` on MySQL: 287 passed (268 existing + 19 new), 3080 assertions.
  - Regression tests were confirmed to fail with the fix removed for: H1 concurrency, checkout replay, Bearer 500, audit wildcard, expired sessions.
  - Pint is clean on the new code; the remaining Pint findings predate this change.
- **Remaining Work:** deferred items in KNOWN_ISSUES ISSUE-013; production hardening ISSUE-001..003.

### 2026-11-29 - Switched to MySQL, SQLite removed

- **Status:** Completed
- **Summary:** MySQL 8.4 is now the only engine (ADR-007). Config, phpunit, setup scripts and e2e QA env were updated; the local `database.sqlite` file was deleted on the user's instruction.
- **Verification:** `php artisan test` ran on MySQL `ielts_testing`: 268 passed, 2998 assertions. Dev database `ielts` was migrated and seeded (seeded twice, idempotent).
- **Remaining Work:** The user updates `backend/.env` and `.env.example` (agents cannot edit them). The Windows `setup.ps1` change is untested.

### 2026-11-29 - Project audit and context alignment

- **Status:** Completed (documentation only)
- **Summary:** Audited the code against the new AI-dev configuration. The as-built API, schema, architecture, tokens, runbook and approved decisions were migrated into the new `docs/` structure, and the context, rules and agents were updated. No application code changed.
- **Verification:** Reference and consistency checks over the documentation. Route coverage was checked with `php artisan route:list`.

## Upcoming Milestones

1. Product Owner decisions: Phase 2+ scope and the subscription model.
2. Close ISSUE-001..004 and sign off Sprint 6.
3. Specify the first Phase 2 domain (assessment) and localization.

## Progress Log

Record meaningful milestones using this format:

### YYYY-MM-DD - Milestone title

- **Status:** Completed / In Progress / Blocked
- **Summary:** What changed.
- **Related Task:** Reference to the active task.
- **Files or Areas:** Relevant implementation areas.
- **Verification:** Actual commands and results.
- **Remaining Work:** Only when applicable.

---

## Update Rules

- Update after meaningful project milestones.
- Do not record every small file edit.
- Distinguish documentation completion from feature implementation.
- Record only verified progress.
- Do not claim a feature is complete merely because files were created.
- Record actual test results.
- Keep recent progress concise and useful.
