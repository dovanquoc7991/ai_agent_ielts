# Session Handoff

## Status

`NO_ACTIVE_HANDOFF`

## Last Session

- **Date:** 2026-11-29
- **Task:** ALIGN-001 Project audit and context alignment (completed).
- **Session State:** The rebase is finished and PR #1 is merged into `main` (by the user). The current branch is `improve-ui`, with uncommitted frontend, backend and doc changes from this session.

## Work Completed

No handoff information recorded.

## Current Implementation State

No unfinished implementation state has been documented.

## Remaining Work

- Vocabulary redesign and IELTS vocabulary admin (2026-12-17) on branch `vobcabulary`, uncommitted. The dev DB is migrated and seeded; elsewhere run `php artisan migrate` (deletes the old sample vocabulary) and `php artisan db:seed --class=VocabularySeeder`. Open: ISSUE-024.
- Dataset v3 for topics 3-12 is still to come: replace the JSON and add a migration like `2026_12_29_100000` (check the `source_version` and slugs).
- Vocabulary for stations 13-100 is done (2026-12-21): all 100 topics are in `ielts_vocabulary.json` (v4.0, `source_version` `v4_added`, new topics carry `name_vi`) and loaded on the dev DB by migrations `2027_01_02_100000` (topics 13-22) and `2027_01_02_100100` (topics 23-100). Other servers: `php artisan migrate`. The content was written by the assistant and needs review by a native speaker (Vietnamese meanings, IPA). `roadmap/upcoming.ts` no longer adds any "coming soon" station on a loaded DB; it can be removed or kept for fresh databases. Deck list `per_page` max is now 500 (300 system decks).
- Uncommitted on `improve-ui`: earlier Buy now / header / slider work (see PROGRESS.md, DEC-009) plus UI-001 Overview redesign (2026-11-30). The user has not asked for a commit.
- UI-001 open items are in KNOWN_ISSUES ISSUE-015 (copy claim "real questions", stale sample months, CTA focus visibility during fade-in, 1024px header fit not covered by e2e, intro overline duplicates fallback title).
- Not run: Playwright e2e (needs backend). Vietnamese copy needs native review.
- UI-003 dashboard home redesign + Recharts + Fluent Emoji (ADR-013, 2026-12-01): implemented, uncommitted.
- UI-002 signed-in 3-column shell (2026-12-01): implemented, uncommitted; open items in ISSUE-019.
- "Remember me" on sign in (2026-12-01): implemented, uncommitted; see PROGRESS.md.
- Google/Facebook sign-in (ADR-012, 2026-12-01): implemented and hardened; needs the user's OAuth credentials for a real round trip (ISSUE-017).
- Also uncommitted (2026-11-30): contact panel + Cloudflare Turnstile (ADR-011, phone column migration), floating Zalo button, AI panel cards + timeline, site phone hidden from pages, footer first column (logo, email, social icons). Dev DB placeholders: site phone `000000000`, contact email `contact@example.com`; one QA contact message ("QA Test Visitor"). Open: ISSUE-016 (Turnstile keys); user decision pending on failing closed when the production secret is missing.

## Relevant Files

No active task files recorded.

## Important Decisions and Assumptions

None recorded.

Refer to approved project documentation for confirmed decisions.

## Blockers

None recorded.

## Verification State

UI-001 (2026-11-30): `npx tsc -b` ok, `npm run lint` 0 errors, `npx vitest run` 731/731, `npm run build` ok, browser preview checked. Earlier items: see PROGRESS.md.

## Phase 2 / Sprint 7 (2026-12-02 to 2026-12-03)

- Phase 2 docs approved by the PO on 2026-12-02 (`docs/product/PHASE_2_*.md`, `docs/architecture/{EXAM_ENGINE_ARCHITECTURE,QUESTION_BANK_DESIGN,SPEAKING_RECORDING_ARCHITECTURE,SCORING_AND_ANALYTICS}.md`, `docs/design-system/EXAM_PLAYER_UI_SPEC.md`, ADR-015/016/017). Inspera reference was never inspected (HTTP 403); the UI spec rests on documented assumptions A1-A10.
- Sprint 7 implemented, reviewed, remediated, uncommitted (see CURRENT_TASK.md). Sprint 6 QA sign-off (ISSUE-004) is still pending.
- Still open (external prerequisites): verification of official IELTS timings and seed band tables, hosting capabilities (PHP upload limits, disk quota, cron/queue, no ffmpeg), AI vendor and budget, Listening transfer-time value, credit interpretation A-9, Academic vs General Training scope in content, Vietnamese wording review.
- Environment notes: `.env.example` still needs `EXAM_MEDIA_DISK`, `EXAM_MEDIA_MAX_AUDIO_KB`, `EXAM_MEDIA_MAX_IMAGE_KB`; local PHP limits (2M upload, 8M post) block audio upload; GD extension is not installed (2 OnboardingTest failures); run frontend tests from PowerShell, not Git Bash (Vitest "failed to find the current suite"); `scripts/start.sh` and `dev.sh` need `lsof` (not on Windows), so run `php artisan serve` and `npm run dev` directly.
- Git: many files are staged by something other than this session; nothing was committed.

## Phase 2 / Sprint 8 (2026-12-03)

- Sprint 8 (Listening Practice and Part Test) implemented, reviewed (security + code, two remediation rounds), uncommitted. Details in CURRENT_TASK.md. Dev DB `ielts` is migrated through Sprint 8.
- Verification (Main Session runs): backend 679 tests / 676 passed / 2 known GD errors / 1 skipped; frontend tsc, lint, build ok; vitest 1215 passed / 3 known pre-existing failures.
- Deferred: re-issue of no-replay audio after a lost grant response (needs a `fetched_at` column, new migration). `attempts:expire` needs a cron running `php artisan schedule:run` in production.
- Env: `.env.example` still lacks `EXAM_MEDIA_DISK`, `EXAM_MEDIA_MAX_AUDIO_KB`, `EXAM_MEDIA_MAX_IMAGE_KB` (file is blocked for agents). PHP limits were raised locally (32M upload / 40M post). Dev admin password is `Admin12345` (change it).
- The PO asked to STOP after Sprint 8: do not start Sprint 9 (Reading), 10 (Writing), 11 (Speaking), 12 (Full Mock), 13 (Scoring/analytics), 14 (QA/security/perf) until told.

## Sprint 8 refinement and admin authoring (2026-12-03)

- Player restyled to the PO's reference screenshots (never the reference site itself) and admin editors extended (position picker, matching headings, template helpers with live preview, "Preview as student"). Details in CURRENT_TASK.md and the appendix of `docs/design-system/EXAM_PLAYER_UI_SPEC.md`. Backend payload additions are documented in `docs/api/API_CONTRACT.md`.
- Sample content: `php artisan db:seed --class=ListeningSampleSeeder` (local/testing only, idempotent, version 3, silent audio, trial entitlement for customers). Dev accounts: `student@example.com` / `Student12345`, admin `Admin12345` (change both). Open the site on `http://localhost:5173`, not `127.0.0.1` (419 CSRF).
- Verification (Main Session): backend 696 tests / 694 passed / 2 skipped; frontend `tsc`, `lint`, `build` ok; vitest 1304 passed / 3 failed when run alone (the same 3 known failures: 2 in `social.test.tsx`, 1 in `ProgressPage.test.tsx`). A run concurrent with the backend suite showed 5 extra failures (auth/headerNav tests) that did not reproduce alone, so they are load-related.
- Not verified: Playwright e2e (s7/s8), real audio playback, dark/phone/vi visuals of the new UI, admin picker clicks in the live app, AA contrast of dark contrast modes. Pixel-exact match is not claimed; Reading split pane (Sprint 9) is not built.
- Nothing is committed. Still open: `EXAM_MEDIA_*` in `.env.example`, cron for `schedule:run`, Vietnamese string review, Sprint 6 sign-off.

## Recommended Next Action

1. User reviews the Sprint 7/8 UI in the browser, then decides on a commit.
2. When the PO says so, start Sprint 9 (Reading).
3. Close Sprint 6 sign-off (ISSUE-004).

---

## Handoff Update Rules

When a session ends with unfinished work, update this file with:

1. Active task and objective.
2. Work completed.
3. Current implementation state.
4. Files created or modified.
5. Remaining work.
6. Commands and tests executed.
7. Actual verification results.
8. Known blockers.
9. Relevant confirmed decisions and unresolved assumptions.
10. Exact next action.

Do not claim unfinished work is complete.

Keep the handoff concise and sufficient for another session
to continue without repeating completed investigation.

Do not duplicate the entire implementation plan or product requirements.
