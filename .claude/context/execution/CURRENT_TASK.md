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

## Sprint 9 (Reading) status (2026-12-08)

- Implemented and live-checked in Edge with the dev backend: Reading served by default (`EXAM_SERVED_SKILLS`, default `LISTENING,READING`; frontend `VITE_READING_ENABLED`, default on; both can hold Reading back). Split pane with draggable/keyboard divider (tabs below 732 px), full-width Part box, tri-state answers, inline gaps, Listening renderers for the other groups, matching headings with slots in the passage (optional `paragraph` payload letter, `<strong>A</strong>` paragraph convention), drag-out removal (no × button), shared footer fixes (overflow clip + `minmax(0,1fr)`; footer lift bug root-caused). Sample exam `sample-reading-practice` is version 4 (labels Part 1-3, 43 questions), seeded by `ReadingSampleSeeder`.
- Open: PL-11 highlight/notes (OQ-6), matching group as one footer cell (PO decision), Help link position, bell/notes icons, Playwright `e2e/s9-reading.spec.ts` never run, keyboard path of heading slots and two contrast sets only covered by Vitest, Vietnamese strings, `.env.example` lines (`EXAM_SERVED_SKILLS`, `EXAM_MEDIA_*`). Demo student has two in-progress attempts with test data.
- Sprint 10 (Writing) NOT started: the roadmap requires the AI vendor and budget (OQ-7) to be chosen first; waiting for the PO.

## Priority change (2026-12-08): Vocabulary Track first

- PO PAUSED Sprint 10 (Writing, Gemini free tier AI) and Sprint 11 (Speaking recording). Do not resume until the PO says so.
- Partial Speaking work was PARKED outside the repo: `C:\Users\a5150405\AppData\Local\Temp\claude\parked-speaking\` (MANIFEST.txt lists enums, models, factories, migration `2026_12_10_100000`, schema test, frontend recorder and speaking files). The Speaking migration is therefore not in the repo.
- Leftover Speaking edits still in tracked files: `config/exam.php` `recordings` block, `docs/database/SCHEMA.md` (+~30 lines), `release.ts` `SPEAKING_ENABLED` (default off), en/vi Speaking strings.
- New task: plan for Vocabulary learning, vocabulary games and Listening spelling/numbers practice. Product spec in `docs/features/vocabulary-learning.md` (product-analyst) and technical design in `docs/architecture/VOCABULARY_ARCHITECTURE.md` (architect), both DRAFT, awaiting PO decisions. No implementation until the PO approves.

## Vocabulary Track status (paused by PO on 2026-12-08, resume later)

- PO accepted all recommendations of `docs/features/vocabulary-learning.md` and `docs/architecture/VOCABULARY_ARCHITECTURE.md` (both still DRAFT) and asked to build VT-1..VT-5 in order.
- DONE and tested: VT-1 (word bank, my words, decks, admin, CSV import; reviewed and remediated), VT-2 (Leitner SRS, review queue/API, flashcard UI, progress), VT-3 backend (games, XP ledger, shared streak with freezes, FREE daily game cap; `games:expire`). Backend full suite passed 978/980 after VT-2.
- VT-3 FRONTEND done (2026-12-08, resumed): games hub/play/results, 4 renderers, pure game machine, XP/level/streak card, home hero + PlayLearn live for shipped games only. Verified by Main Session: backend full `php artisan test` 1038 tests, 1036 passed, 2 skipped; `layouts.test.tsx` 52/52 on an idle machine (failed only while the backend suite ran: load). Frontend tsc clean; agent reported 17+26 new tests passing; `social.test.tsx` 'can be dismissed' still the known failure. Not reviewed yet: VT-2/VT-3 code and security review (VT-1 was reviewed), shared change in `frontend/src/api/errors.ts` (keeps `minimum`/`available`).
- Vocabulary UI redesign (mobile-first, motion, confetti, themed games) implemented 2026-12-09 per `docs/design-system/VOCABULARY_UI_SPEC.md` (DRAFT). Main Session verified: tsc clean, vocabulary + styles Vitest 257/257. Agent reported full suite 1647/1649 (only social.test.tsx). Only checked in Edge mobile viewport against mocked API; not seen on a real phone, not with Vietnamese text, 320px or reduced motion. Demo data: run `php artisan migrate`, `db:seed --class=VocabularySeedSeeder`, `db:seed --class=VocabularyDemoSeeder` (user runs migrate). Pending PO feedback on the look; VT-4 needs audio/TTS decision.
- VT-4 (Spelling lab: ALPHABET/NAME/PHONE/ADDRESS, TRAINING with browser speech; SIMULATION off by config) and VT-5 (adaptive WEAK_SPOTS, DATE_TIME/EMAIL_WEB, badges/quests, save-from-Listening-transcript, spelling recommendation after Listening, extra progress analytics) implemented 2026-12-11. Backend full suite 1226/1228 (2 skipped); frontend agent report 1809/1810 (only social 'can be dismissed'). User must run `php artisan migrate` (adds spell tables 2026_12_14, badges/quests 2026_12_15) then `db:seed --class=SpellPoolSeeder`. Not done: audio clip bank/TTS (needs PO approval and key), SIMULATION mode release, Reading save (review page has no passage), Quick test, admin UI for spell pool, leaderboard, phone range verification (SPL-50). Vocabulary Track VT-1..VT-5 code-complete; VT-2..VT-5 not independently code/security reviewed. Sprints 10/11 still paused.
- Backend suite crash ("Premature end of PHP process" at CsvImportExportTest) no longer reproduces after the backend agent's changes; root cause not reported (agent's final report was not delivered). `AdminUserTest` was edited ('Ray' -> 'Rayzor': random faker admin name could match the search). Watch for recurrence.
- Not started: VT-4 (Spelling and Numbers Lab; audio needs the PO's TTS approval/key), VT-5. Quick test (VOC-43) and topic/deck study deferred. Dev DB needs `php artisan migrate` (user runs it), then `db:seed --class=VocabularyTopicSeeder` and `VocabularySeedSeeder`.
- Open for the PO: mount the home-page vocabulary block, Vietnamese review of all new vi strings and seed meanings/IPA, XP/cap/plan numbers are placeholders.

## Blockers

None. Not verified: Playwright e2e (s7/s8 specs not executed), real browser audio playback, visual/responsive/dark/vi checks, true parallel concurrency (only two-connection interleaving tested), GD image path, hosting capabilities, official IELTS timings (1800 s Listening fallback) and band tables.

## Next Action

Wait for the PO to review the Vocabulary Track spec and architecture drafts and decide the open questions. Sprints 10 and 11 stay paused. The PO should also review the Sprint 7-9 UI and decide on a commit. See SESSION_HANDOFF.md.

---

## Update Rules

Update this file when:

- A new task starts.
- The task objective or scope changes.
- The task is completed, cancelled, or blocked.

Keep only the current active task here.

Do not store the full implementation history in this file.
