# Current Task

## Status

`IN_REVIEW` (implemented and verified by tests, not committed). Sprint 8 is done; the PO asked to STOP before Sprint 9.

## Task Information

- **Task ID:** P2-S8
- **Task:** Phase 2, Sprint 8: Listening Practice and Part Test (attempt engine, Exam Player shell, entitlement gating)
- **Started At:** 2026-12-03
- **Last Updated:** 2026-12-03
- **Priority:** High

## Objective

Student-facing Listening: exam catalog and detail, idempotent attempt start with entitlement gating, the Exam Player (timer, autosave, navigator, submission summary, audio), server-side Listening scoring, attempt history and result pages.

## Scope

### Included

Migrations `2026_12_03_100000` (exam_attempts, attempt_answers, scoring_records) and `2026_12_03_110000` (attempt_media_plays), applied to the dev DB `ielts`; `backend/app/Services/Exams/{AttemptStart,AttemptState,AnswerSave,AttemptSubmit,ListeningScoring,AudioGrant,AttemptContent}Service`, student exam/attempt/media routes, `attempts:expire` command (scheduler every minute); `frontend/src/features/exam-player/**`, `frontend/src/api/exams.ts`, student routes under `/dashboard/exams`, `/dashboard/attempts`, `/exam/attempts/:id`; i18n `exam` group (en, vi); `e2e/s8-listening.spec.ts` (not executed); docs: `docs/api/API_CONTRACT.md` (Student exam API), `docs/database/SCHEMA.md` section 12.

### Excluded

Reading, Writing, Speaking, Full Mock, analytics, AI scoring (Sprints 9-14). Git commits.

## Requirements and References

`docs/product/PHASE_2_ROADMAP.md` (Sprint 8), `docs/architecture/EXAM_ENGINE_ARCHITECTURE.md`, `SCORING_AND_ANALYTICS.md`, `docs/design-system/EXAM_PLAYER_UI_SPEC.md`, ADR-015/016/017.

## Assigned Work

Main Session; `database-engineer`, `backend-engineer`, `frontend-engineer` (done); `security-reviewer`, `code-reviewer` (done; findings remediated in two rounds).

## Current Status

Implemented, reviewed, remediated. Verified by the Main Session on 2026-12-03: backend `php artisan test` 679 tests, 676 passed, 2 errors (known: GD extension missing, OnboardingTest avatar), 1 skipped; frontend `npx tsc -b` and `npm run lint` exit 0, `npm run build` ok, `npm run test` 1215 passed, 3 failed (known, also fail on clean HEAD: 2 in `social.test.tsx`, 1 in `ProgressPage.test.tsx`).

## Refinement after PO screenshots (2026-12-03)

The PO supplied reference screenshots of a third-party player (never inspected, only the screenshots) and asked for an exact look. Done: player restyled (full-width layout, Arial, header, part box, inline gaps, drag/keyboard matching with column headings, map overlay with x/y, single/multi choice, footer with progress line and part cells, audio gate, Options panel with contrast and text size); backend accepts template HTML subset, map `x`/`y`, matching `items_heading`/`options_heading`; admin editors gained position picker, headings, template helpers with live preview, and "Preview as student" (real player, read-only, no save). Sample exam: `ListeningSampleSeeder` (3 parts, 28 questions, silent audio) published as version 3, trial entitlement for customers. Demo accounts (dev only): `student@example.com` / `Student12345`. Open the site on `http://localhost:5173` (the frontend calls the API on localhost; `127.0.0.1` gives 419). Scratch visual tools are outside the repo (Temp\claude\shots). Reading split pane, bell/notes icons and a pixel-exact match are not done; Vietnamese strings need native review.

## Free trial and Sprint 9 checkpoint (2026-12-05)

- PO asked for Sprint 9 (Reading), then reprioritised: release Listening with a free trial first. Free trial done: 3 attempts per skill (Practice and Part Test both count), new and existing customers, once per account, no expiry; paid access is charged first. Grant on `Registered` (listener) plus `php artisan entitlements:grant-trials` (backfill, idempotent). No migration. Trial rows are hidden from the customer packages list and overview (`excludingTrials`). Catalog/detail `access` gained `via`, `trial_remaining`, `trial_total`.
- Reading is built but switched off: backend `exam.served_skills` (default `['LISTENING']`), frontend `READING_ENABLED = false` (`features/exam-player/logic/release.ts`). `ReadingSampleSeeder` exists and was run on the dev DB (invisible while gated). Remaining for Sprint 9: matching-heading slots in the passage (needs paragraph references), real-browser checks, flipping both flags, generic catalog title, Library menu link, Playwright run.
- Verified by the Main Session: backend 717 tests / 715 passed / 2 skipped; frontend tsc, lint, build ok; exam-player tests 240/240; full Vitest shows only known or load-flaky failures (each rerun alone passes, except the known social x2 and ProgressPage). Live check in Edge: trial badge, start note and exhausted state with "Buy a package".

## Blockers

None. Not verified: Playwright e2e (s7/s8 specs not executed), real browser audio playback, visual/responsive/dark/vi checks, true parallel concurrency (only two-connection interleaving tested), GD image path, hosting capabilities, official IELTS timings (1800 s Listening fallback) and band tables.

## Next Action

Wait for the PO. Sprint 9 (Reading) must not start until the PO says so. Before then the user should review the Sprint 7/8 UI in the browser and decide on a commit. See SESSION_HANDOFF.md.

---

## Update Rules

Update this file when:

- A new task starts.
- The task objective or scope changes.
- The task is completed, cancelled, or blocked.

Keep only the current active task here.

Do not store the full implementation history in this file.
