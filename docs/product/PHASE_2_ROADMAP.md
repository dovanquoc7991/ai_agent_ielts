# Phase 2 Roadmap: Sprints 7-14

Status: APPROVED (Product Owner approval, 2026-12-02). Remaining open questions resolve to their recommended defaults; external prerequisites (verification of timings and seed band tables, hosting capabilities, AI vendor and budget) stay open and are tracked in PHASE_2_REQUIREMENTS.md section 11.

Scope: planning documentation only. No dates or delivery commitments are implied. Requirement IDs (QB-, EX-, PL-, LI-, RD-, WR-, SP-, MD-, SC-, AD-, EN-, NFR-, OQ-) refer to `docs/product/PHASE_2_REQUIREMENTS.md`. Design detail is in `docs/architecture/EXAM_ENGINE_ARCHITECTURE.md`, `QUESTION_BANK_DESIGN.md`, `SPEAKING_RECORDING_ARCHITECTURE.md`, `SCORING_AND_ANALYTICS.md` and `docs/design-system/EXAM_PLAYER_UI_SPEC.md`. Database and API items below are requirement level; names are proposals for the architect.

## 1. Sprint Numbering Check

Phase 1 Sprints 1-5 are delivered; Sprint 6 (QA and release) has no sign-off (`.claude/context/execution/PROGRESS.md`, ISSUE-004). Phase 2 uses Sprints 7-14, which does not collide with Phase 1 numbering. Conflicts and observations:

- Sprint 6 is still open. Sprint 7 assumes the Phase 1 baseline is stable; see OQ-22 (recommendation: start Sprint 7 design in parallel, close Sprint 6 sign-off before Sprint 7 merges).
- `.claude/context/project/ROADMAP.md` lists only indicative areas and says Phase 2+ needs Product Owner approval; it does not use sprint numbers. It should be updated by the Main Session after approval (not edited here).
- `docs/features/assessment.md` and `FEATURE_CATALOG.md` (F01 "Full Practice Test", F02 "Full Mock Exam") use two modes; the brief defines three (Practice, Part Test, Full Mock). The catalog should add Part Test when the Main Session approves (not edited here).
- `docs/database/SCHEMA.md` states `entitlement_usages.reference_type/reference_id` are intended for "Phase 2 test attempt"; consistent with EN-02.

## 2. Sprint Summary

| Sprint | Theme | Main outcome |
|---|---|---|
| 7 | Central Question Bank and Exam Management | Admin can author, version, publish and preview reusable content |
| 8 | Listening Practice and Part Test | First student-facing player (shell, audio), entitlement-gated attempts and scoring |
| 9 | Reading Practice and Part Test | Split-pane player, Reading question types |
| 10 | Writing Practice and Part Test | Editor with autosave, AI-assisted and examiner evaluation |
| 11 | Speaking Practice and Recording | Recording pipeline, Parts 1-3 practice, evaluation |
| 12 | Full Mock Test with Integrated Speaking | Full workflow, recovery, submission, attempt management |
| 13 | Scoring, Band Score and Analytics | Band tables, estimated vs verified, reports, analytics |
| 14 | QA, Security and Performance | Hardening and Phase 1 regression |

Shared names from Phase 1 to reuse: backend `app/Services/Entitlements/EntitlementService.php`, `Gate::define('access-feature')` in `AppServiceProvider`, `ApiErrorResponder`, `app/Services/Admin/*`, controllers in `app/Http/Controllers/Api/V1/Admin/` and `Account/`; frontend `frontend/src/features/admin/`, `frontend/src/features/account/`, `frontend/src/features/dashboard/`, `frontend/src/pages/admin/`; e2e specs in `e2e/` (for example `s6-admin.spec.ts`, `s6-authz.spec.ts`). New code will follow the same layering: thin controller, FormRequest, `app/Services/<Domain>/`, API Resource (`.claude/rules/backend/laravel.md`).

Test suites for all sprints: PHPUnit (`cd backend && php artisan test`, `vendor/bin/pint --test`), Vitest with Testing Library (`cd frontend && npm run test`, plus `npx tsc -b`, `npm run lint`, `npm run build`), Playwright in `e2e/` (`cd e2e && npx playwright test`). The sprint lists name test areas; exact file names are decided at implementation.

---

## 3. Sprint Details

### Sprint 7: Central Question Bank and Exam Management

**Objectives.** Establish the single reusable content bank (decision A) and exam composition, versioning and publication, so every later sprint consumes content rather than defining it.

**Scope.** QB-01..QB-09, EX-01..EX-06. Question types as data. Passages, question groups, questions, options, answer keys, explanations, media assets (audio, image, diagram). Exam sets, sections, parts, items, per-mode configurations, versions, publish/archive, admin preview in all modes (preview renders with a placeholder shell until Sprint 8). Reuse across modes proven with seed content. Out: student attempts.

**Dependencies.** Phase 1 admin shell and auth/roles; Sprint 6 sign-off (OQ-22); PO decisions OQ-2, OQ-3 (still open); OQ-13 is closed (admins author all content; no licensing workflow work in this sprint, only the minimal content-origin attestation QB-10 and an admin copyright note); architecture documents (`QUESTION_BANK_DESIGN.md`, `EXAM_ENGINE_ARCHITECTURE.md`) reviewed; media storage through the Laravel private filesystem disk abstraction (hosting backend configurable).

**Database changes.** New content-side entities: skills, question types, passages, question groups, questions, options, answers/keys, media assets; exam sets, versions, sections, parts, items, configurations. Forward-only migrations; versions immutable once published; no Phase 1 table altered.

**Backend tasks.** Admin CRUD services for bank and exam management under `app/Services/` (extend the admin service area); publish validation (EX-06); version creation; media upload validation (type, size, storage destination); preview endpoint that never touches entitlement; audit log entries for publish/archive; seed sample content for tests.

**Frontend tasks.** Admin pages in `frontend/src/pages/admin/` and components in `frontend/src/features/admin/` (or a new `features` area for exams) for bank browsing/search, question editors per type family, exam composer, version history, preview launcher; en/vi strings.

**Admin workflows.** Create passage + group + questions; attach audio/image; compose exam set; configure modes; preview; publish; archive; edit published item creating a new version.

**Student workflows.** None (no student-facing change). Confirm that Phase 1 student flows are unaffected.

**API requirements.** Admin-only endpoints under `/api/v1/admin/` for bank, exam sets, versions, media, publish, archive, preview; documented in `docs/api/API_CONTRACT.md` before implementation; standard error envelope; pagination and filters (skill, type, module, status).

**UI/UX requirements.** Follow the design system and tokens (ADR-008), light/dark, en/vi, responsive admin tables, accessible forms; question editor must prevent invalid combinations; unsaved-change warnings.

**Acceptance criteria.**
1. Admin can create each supported question type and see it in preview.
2. One passage and its group are included in two different exam configurations without copying (verified in data).
3. Publishing creates an immutable version; later edit creates a new version and the old version is unchanged.
4. Publish is blocked with specific messages when validation fails (EX-06).
5. Students and non-admins receive 403 on every bank/exam admin endpoint.
6. Preview never creates an attempt or usage record.
7. Archive hides the set from student listings but not from admin.
8. Content/media items record `source` and an "original content" confirmation; the admin UI shows the copyright note (QB-10).
9. Media is stored on a private disk through the filesystem abstraction and is never publicly reachable.

**Automated tests.** PHPUnit: bank/exam services, versioning immutability, publish validation, authorization (admin only), media validation, no answer-key leak in any non-admin resource, preview does not consume. Vitest: editors, composer, validation messages, en/vi. Playwright: admin authors and publishes an exam; non-admin blocked (extend authz specs).

**Risks.** Over-modelling question types (mitigate: types as data, build editors by type family); scope creep from content import tools (not requested); hosting storage limits for media (PHP upload size, quota); large admin forms and usability.

---

### Sprint 8: Listening Practice and Part Test

**Objectives.** Deliver the first student-facing player and the attempt lifecycle with entitlement gating, using Listening.

**Scope.** LI-01..LI-04, PL-01..PL-10 (shell built here), MD-01, MD-02, MD-04..MD-08 (attempt engine for Practice and Part Test), EN-01..EN-05, SC-01 (raw scoring). Question-type practice, Part 1-4 practice, Part Test, audio player, answer components for Listening types, results page (raw score; band display deferred to Sprint 13).

**Dependencies.** Sprint 7; OQ-1 resolved (proceed on documented assumptions; screenshots optional, no longer blocking); OQ-4 and OQ-5 resolved as configurable official-IELTS defaults (Listening transfer time still open); OQ-12 and OQ-14 still open; OQ-17 resolved in direction (per-mode `entitlement.cost` configuration, interpretation to confirm); `EXAM_PLAYER_UI_SPEC.md` reviewed.

**Database changes.** Execution-side entities: attempts (with content/configuration snapshot), attempt answers, scoring records (raw), attempt events as needed; use `entitlement_usages` with attempt reference; no change to Phase 1 tables except new feature-key data.

**Backend tasks.** Attempt start service: gate check, transactional consume with idempotency key, snapshot creation; answer save (debounced batch endpoint, idempotent); resume; server-validated timer expiry; submit (idempotent); server-side scoring for Listening; student-safe resources (no keys); audio access via controlled URL; per-mode configuration enforcement (replay, navigation).

**Frontend tasks.** Player shell components (ExamPlayerLayout, ExamHeader, ExamTimer, ConnectionIndicator, SaveStatusIndicator, ExamWorkspace, QuestionPanel, AnswerPanel, QuestionNavigator, QuestionNavigatorItem, ExamFooter, SubmissionSummary, SubmissionConfirmationDialog, ExamInstructions, ExamExitDialog); Listening workspace and audio player; answer components for Listening types; autosave queue with retry; exam browse/start pages in the customer area (the dashboard sidebar "Library" tabs are currently "Coming soon"); results page.

**Admin workflows.** Review of attempts per exam (list only); ability to see that an exam is in use. No new authoring.

**Student workflows.** Browse Listening content, start Practice or Part Test, see instructions, answer, flag, review summary, submit, see raw result and explanations (Practice), resume after refresh, view history. Blocked with message and link to packages without entitlement.

**API requirements.** Student endpoints for catalog listing, attempt start/resume, answer batch save, flag, submit, results, audio access; admin attempt list; idempotency headers/keys consistent with checkout's existing idempotency approach; contract documented first.

**UI/UX requirements.** Computer-based exam look (decision C; unverified assumptions flagged), all states from PL-08, independent scrolling, keyboard use, visible focus, light/dark, en/vi, responsive navigator collapse, no heavy animation during exams.

**Acceptance criteria.**
1. Student without a covering entitlement cannot create a counted attempt; with one, no extra payment is needed and the configured per-mode `entitlement.cost` (default Practice 0, Part Test 1) is consumed at most once.
1a. In Part Test the Listening audio plays once with no replay or pause; Practice replay follows configuration.
2. Double click or two tabs on Start consume once; resume never consumes.
3. Answers survive refresh and reconnect; timer shows server-derived remaining time.
4. Replay and seeking follow configuration for Practice vs Part Test.
5. No answer key appears in any response during an in-progress attempt (verified by test).
6. Submit is idempotent; submitted attempt is immutable.
7. Raw score matches the answer key for a fixture exam.

**Automated tests.** PHPUnit: attempt start with entitlement (success, denied, concurrent, idempotent), autosave, resume, timer expiry, submit idempotency, scoring, key-leak, authorization (own attempts only). Vitest: shell components, navigator states, autosave queue and failure display, audio controls per configuration, a11y labels. Playwright: complete a Practice and a Part Test; denied-entitlement path; refresh mid-attempt; keyboard-only run.

**Risks.** Player shell scope is large and reused by all later sprints (build carefully but minimally); audio playback differences across browsers/iOS; autosave concurrency; unverified reference design (accepted by PO, proceed on assumptions); entitlement cost values are configuration, interpretation to confirm (OQ-17).

---

### Sprint 9: Reading Practice and Part Test

**Objectives.** Add the Reading workspace on the existing shell and engine.

**Scope.** RD-01..RD-03, PL-11 (only if OQ-6 approved), MD-01/MD-02 for Reading, SC-01 for Reading. Passage and question-type practice, Part Test (one passage), split-pane player, all Reading answer components.

**Dependencies.** Sprint 8 (shell, attempt engine); Sprint 7 content; OQ-3, OQ-6.

**Database changes.** None expected beyond new configuration values and seed content; any change must be additive.

**Backend tasks.** Reading scoring rules per type (including matching headings, True/False/Not Given, completion with word limits); validation of accepted answers; endpoints reused from Sprint 8 with Reading specifics; passage delivery without keys.

**Frontend tasks.** Reading workspace (split pane, independent scroll, adaptive stacking on narrow screens); answer components for every Reading type; handling of long passages and large groups (rendering performance); optional highlight/notes if approved.

**Admin workflows.** Preview Reading in each mode; fix content found faulty (new version).

**Student workflows.** Choose passage or question type, answer, navigate with preserved answers, submit, see result and explanations (Practice) or result after submit (Part Test).

**API requirements.** Reuse Sprint 8 attempt endpoints; add Reading content resource shape; contract update.

**UI/UX requirements.** Passage left, questions right, independent scroll; tablet/mobile adapt (tab or stacked); no horizontal overflow; keyboard and screen reader access to passage and questions; text size stays readable.

**Acceptance criteria.**
1. Every Reading question type in the approved list can be answered and scored correctly.
2. Navigating between questions and groups never loses an answer.
3. A 1000+ word passage with a large group scrolls independently and smoothly at desktop and tablet widths.
4. Part Test shows no key until submit.
5. Same passage is served from the bank to two modes without duplication.

**Automated tests.** PHPUnit: scoring per type with tolerance rules, key protection. Vitest: each answer component, split-pane behaviour, navigator, preservation across navigation. Playwright: Reading Practice and Part Test end to end at desktop and tablet viewports.

**Risks.** Complexity of heading-matching and drag/selection components and their accessibility; ambiguous answer tolerance rules (spelling, hyphens); rendering performance on long content.

---

### Sprint 10: Writing Practice and Part Test

**Objectives.** Deliver the Writing workspace with reliable text preservation, and the first AI-assisted and examiner evaluation paths.

**Scope.** WR-01..WR-04, AD-01..AD-02 (examiner queue for Writing), SC-03 groundwork (estimated vs verified labels). Task 1/Task 2 practice and Part Test, editor, word count, autosave indicator, Task navigation.

**Dependencies.** Sprint 8 shell and engine; OQ-7 direction decided (PO-DELEGATED; vendor and budget still open and must be chosen before this sprint's implementation), OQ-8 resolved (ADMIN-only evaluation; no examiner role in Phase 2), OQ-18 direction decided (numbers open), OQ-9 open; privacy rules for external AI (`docs/features/ai-learning.md`).

**Database changes.** Writing responses (via attempt answers), evaluation records (AI and examiner) with rubric/model versions, examiner feedback; examiner role assignment data if approved.

**Backend tasks.** Long-text answer storage with autosave and size limits; AI evaluation job (queued, retries, timeouts, per-user rate limits, monthly cost cap, provider/model by env via a thin integration, fake provider in tests; no logging of essay text; text-only payload without name, email or ids; feedback language en/vi); AI-processing disclosure and consent record before first use; admin review queue (ADMIN-only, examiner-ready data via `examiner_feedback`), scoring by criteria, feedback; labels estimate vs verified; entitlement handling for evaluations (OQ-18); audit of examiner actions.

**Frontend tasks.** Writing workspace (prompt with image, editor, word count, Task 1/2 navigation, save indicator, unsaved-loss prevention); results page section for AI feedback (estimate label, async pending state); examiner screens in the admin area.

**Admin workflows.** Examiner queue, open submission, score by criteria, feedback, submit verification; admin can see evaluation status and failures.

**Student workflows.** Practice Task 1/2, optionally request AI evaluation after submit, wait with pending state, read feedback; Part Test with no AI feedback during the test (WR-03); later see verified score when available.

**API requirements.** Writing answer save, AI evaluation request/status, examiner queue and scoring endpoints (role-protected); contract documented.

**UI/UX requirements.** Editor usable with keyboard only, no data loss on refresh or tab close warning, accessible word count, clear AI estimate disclaimer, distinct visual treatment of estimated vs verified.

**Acceptance criteria.**
1. Text typed is recoverable after refresh, network loss and reconnect with no loss beyond the autosave interval stated in OQ-19.
2. Word count matches the agreed counting rule and is shown live.
3. No AI feedback is available during a formal Part Test unless configured.
4. AI result is always labelled an estimate; examiner result labelled verified.
5. Only the owner and authorised reviewers can read a submission.
6. AI provider failure produces a retryable state with a clear message, not a lost submission.
7. The student sees the AI-processing disclosure and consents before the first AI evaluation; without consent nothing is sent to the AI service.
8. Writing word-count guidance follows the configurable defaults (Task 1 min 150, Task 2 min 250 words).
9. Evaluation screens are available to ADMIN only; examiner role is not required.

**Automated tests.** PHPUnit: autosave and size limits, evaluation job with fake provider (success, timeout, retry), examiner authorization and audit, privacy (no text in logs by assertion on log fixtures where feasible). Vitest: editor, word count, autosave states, labels. Playwright: write, refresh, submit, examiner scores, student sees verified.

**Risks.** AI vendor, budget, cost and latency undecided (OQ-7); privacy of essays sent to a third party; word-count rules; admin capacity for verification (ADMIN-only, OQ-8/9).

---

### Sprint 11: Speaking Practice and Recording

**Objectives.** Build the browser recording pipeline and Speaking practice (decision B), reusable by Sprint 12.

**Scope.** SP-01..SP-10, SP-12, SP-13 (policy). Practice Parts 1/2/3, cue card, preparation and response timers, mic permission, recording, playback, chunked upload with retry, evaluation (AI and examiner), recording security.

**Dependencies.** Sprint 8 shell and engine; `SPEAKING_RECORDING_ARCHITECTURE.md` reviewed and approved; OQ-5, OQ-7 and OQ-11 resolved in direction (retention default 12 months, configurable); OQ-10 and OQ-19 (limits) still open. **Prerequisite before Sprint 11: confirm hosting capabilities** (PHP upload/post size limits, disk quota, queue worker or cron availability, HTTPS, no ffmpeg assumed, backup, bandwidth); HTTPS available in every environment used for testing (browsers require a secure context for mic access; localhost counts as secure).

**Database changes.** Recordings and recording segments metadata (attempt, question/section, order, status, duration, size, storage reference, checksum if designed); evaluation records reuse Sprint 10 structures; audio itself in private object storage, not in relational tables.

**Backend tasks.** Chunk/segment upload endpoints with validation (MIME type, size, duration), idempotent segment upload and retry, assembly/finalisation, status tracking, authorised short-lived playback URLs, locking on submit, retention/deletion job per OQ-11, AI transcription/evaluation job via the Sprint 10 provider abstraction, no audio or transcripts in logs.

**Frontend tasks.** Speaking workspace (question, cue card, prep and response countdowns, mic permission states, recording indicator, pause/resume where supported, playback, upload progress and retry); runtime MIME-type detection; handling denied permission and unsupported browsers; pending-upload recovery after reconnect.

**Admin workflows.** Examiner listens to the recording, scores by criteria, gives feedback (extends Sprint 10 queue); admin can see upload failures.

**Student workflows.** Practice Part 1/2/3, get prompted for mic, record, play back, retry, submit, see AI estimate and later examiner score.

**API requirements.** Recording session create, segment upload, finalise, status, playback URL; contract documented first; authorization own recordings only.

**UI/UX requirements.** Obvious state at all times (recording, paused, uploading, saved, failed); large, touch-usable controls; clear error messages for mic denied, device missing, upload failure; accessible announcements for state changes; no auto-recording without a visible indicator.

**Acceptance criteria.**
1. Recording works on the browsers in the supported list (list to be agreed in architecture; tested on at least current Chrome, Edge, Firefox, Safari).
2. Denied permission and no-device cases show instructions and do not break the attempt.
3. A dropped connection during upload retries and completes without user action when the browser stays open.
4. Closing the browser before upload completes does not corrupt state; the affected segment is reported as incomplete on return (full recovery is not promised unless the architecture supports it).
5. Another user cannot obtain a playback URL for a recording; URLs expire.
6. Limits on size and duration are enforced server-side.
7. Submission locks the recording.
8. Recordings are stored via the private filesystem disk abstraction; playback is signed or streamed through the app; segments are small enough for the confirmed hosting limits.
9. Speaking timings follow configurable defaults (Part 2: 1 min preparation, up to 2 min talk).
10. Retention purge (default 12 months), user-requested deletion and admin purge work and are configurable.

**Automated tests.** PHPUnit: segment upload (valid, invalid MIME, too large, duplicate chunk, out-of-order), authorization, URL expiry, locking, retention job, evaluation job with fake provider. Vitest: recorder state machine with a mocked MediaRecorder, permission states, retry behaviour, countdowns. Playwright: Chromium with fake media device flag for a recorded Practice flow; mic-denied path. Real-device and Safari/iOS checks are manual QA and must be reported as such.

**Risks.** Browser differences (MIME support, Safari, iOS background throttling); mobile data loss; shared-hosting limits (upload size, quota, no ffmpeg, cron-only queue) and bandwidth cost; privacy and retention (OQ-11); AI transcription accuracy and cost (OQ-7).

---

### Sprint 12: Full Mock Test with Integrated Speaking

**Objectives.** Compose the engine into the full Listening, Reading, Writing, Speaking workflow with recovery and attempt management.

**Scope.** MD-03, SP-11, PL-04/PL-06/PL-07/PL-08 for multi-section flow, MD-05..MD-08, EN for `mock_test`. Full workflow, section transitions, per-section timers, navigation rules, autosave and recovery, integrated recording, submission summary, final submission, attempt management (resume, abandon, history).

**Dependencies.** Sprints 8-11; OQ-5 resolved as configurable official-IELTS defaults (transfer time open); OQ-10, OQ-12, OQ-14 still open; OQ-17 per-mode cost configuration.

**Database changes.** Section-level attempt state (current section, section start/expiry timestamps), full-mock attempt aggregate over section attempts; additive.

**Backend tasks.** Full-mock attempt orchestration (one credit, one transaction), section state machine with server-authoritative timers, transition rules, recovery of in-progress state, final submission locking all sections and recordings, concurrency handling for multiple tabs/devices (OQ-12), abandon/expire handling and credit policy (OQ-14).

**Frontend tasks.** Full Mock flow (instructions, section transitions, break/transition screens, header with section timer), integration of the four workspaces, recording inside the player, submission summary across sections, recovery after refresh and reconnect, attempt list with resume.

**Admin workflows.** View full-mock attempts, status per section, failed uploads; admin action for platform-fault credit refund (if OQ-14 approves).

**Student workflows.** Start a Full Mock (credit consumed once), complete sections in order, record Speaking, submit, see pending/complete results; resume after interruption; see history.

**API requirements.** Full-mock attempt, section transition, section state, final submit endpoints; reuse earlier endpoints; documented.

**UI/UX requirements.** Professional exam feel, unambiguous section state, clear warnings before irreversible transitions, accessible timers, connection-lost mode that never silently discards input, light/dark, en/vi, responsive.

**Acceptance criteria.**
1. One Full Mock consumes at most the configured `entitlement.cost` (default 1) once, with no extra per-attempt payment, even with retries or two tabs.
2. Section timers are server-validated; expiry transitions deterministically.
3. Refresh mid-section restores answers, remaining time and recording status.
4. Final submit is idempotent and locks Listening, Reading, Writing answers and Speaking recordings.
5. Speaking order and timing follow configuration.
6. Submitted attempts are immutable and reproducible from the snapshot.
7. A published-version edit during an attempt does not change that attempt.

**Automated tests.** PHPUnit: state machine transitions, timer authority, concurrency/idempotency, locking, credit consumption, version immutability. Vitest: transition screens, section timers display, recovery logic. Playwright: complete Full Mock with a fake microphone; interrupted and resumed run; two-tab start.

**Risks.** Longest and most stateful flow (exact timings OQ-5); recovery edge cases; combined failure of recording and answers; credit-refund policy ambiguity.

---

### Sprint 13: Scoring, Band Score and Analytics

**Objectives.** Turn raw and evaluated data into IELTS band scores, reports and learning progress.

**Scope.** SC-01..SC-07, AD-03, replacement of Phase 1 dashboard sample blocks (`frontend/src/features/dashboard/`) with real data where available. Raw scores, band conversion (configurable tables), Writing/Speaking estimated scores, AI and examiner evaluation consolidation, estimated vs verified, overall band, result reports, skill analytics, progress.

**Dependencies.** Sprints 8-12; OQ-15 resolved in direction (editable versioned tables with indicative seed values; PO verifies the values; rounding to nearest 0.5), OQ-16 (metrics, still open), `SCORING_AND_ANALYTICS.md`; analytics display may reuse the approved chart library (ADR-013).

**Database changes.** Band conversion tables (versioned, Academic/General Training), overall-score records, analytics aggregates or materialised summaries if the architecture requires them; scoring records carry table, rubric and model versions.

**Backend tasks.** Band conversion service; overall band calculation; recalculation when an examiner verifies (history preserved); result report resources; analytics queries (per skill, per question type, trend); admin management of conversion tables with audit.

**Frontend tasks.** Result report pages, skill breakdown, estimated vs verified display, progress charts on the dashboard, attempt history filters; admin pages for band tables and basic exam statistics.

**Admin workflows.** Maintain band tables (versioned), view exam statistics, handle disputed or re-scored attempts via audited action.

**Student workflows.** View results with band and breakdown, see which parts are estimated vs verified, track progress over time.

**API requirements.** Results, analytics and admin table endpoints; documented; student sees only own data.

**UI/UX requirements.** Clear labelling (never present an estimate as official); charts accessible with text alternatives; en/vi; light/dark; no misleading "official score" wording.

**Acceptance criteria.**
1. Raw-to-band conversion matches the seeded tables for fixture cases at boundaries; seeded tables are labelled "indicative, verify against official IELTS guidance".
1a. Overall band is the average of four skill bands rounded to nearest 0.5 (x.25 to x.5, x.75 to next whole); the result UI says "practice estimate, not an official IELTS score".
1b. Part Test and Practice show the raw score (estimated band only for Listening/Reading where a table exists); Full Mock shows the band.
1c. Admin regrade after key correction creates a new append-only scoring record and marks the earlier one SUPERSEDED.
2. Changing a conversion table creates a new version and does not rewrite historical results.
3. Examiner verification updates the displayed score while keeping the estimate in history.
4. Dashboard blocks that now have real data show it; blocks still without data keep the sample label.
5. A student cannot read another student's results or analytics.

**Automated tests.** PHPUnit: band conversion boundaries, rounding, versioning, recalculation, authorization, analytics queries. Vitest: result components, labels, charts with data/empty states. Playwright: finish an attempt and view results; admin edits a band table.

**Risks.** Indicative band tables not yet verified by the PO (OQ-15); AI estimates mistaken for official scores (legal/reputation); analytics query performance; scope creep in analytics (OQ-16).

---

### Sprint 14: QA, Security and Performance

**Objectives.** Verify reliability, security, accessibility and performance of the whole Phase 2 and confirm no Phase 1 regression.

**Scope.** NFR-REL, NFR-SEC, NFR-PRIV, NFR-PERF, NFR-A11Y, NFR-I18N, NFR-THEME, NFR-RESP, NFR-COMPAT. Autosave reliability, concurrency, audio upload, connection-loss recovery, entitlement security, answer-key protection, recording security, responsive, accessibility, performance, vi/en, light/dark, Phase 1 regression. Fixes for defects found; no new features.

**Dependencies.** Sprints 7-13 complete; OQ-19 (numeric targets), OQ-21; `docs/qa/` reporting conventions; independent security and code reviews.

**Database changes.** None planned; indexes or retention jobs only if the performance or privacy review requires them.

**Backend tasks.** Fix defects; load and concurrency tests for attempt start, autosave and uploads; authorization sweep on all new endpoints; rate limits on upload and evaluation endpoints; verify logging excludes essays, transcripts, audio and keys; retention job verification.

**Frontend tasks.** Fix defects; accessibility fixes; performance fixes (bundle size of player routes, long-passage rendering); vi/en completeness; light/dark visual checks.

**Admin workflows.** Verify admin and examiner workflows under role and permission variations.

**Student workflows.** Verify end-to-end flows on supported desktop and mobile browsers; interrupted network scenarios.

**API requirements.** Confirm the API contract matches implementation; document any rate limits and error codes.

**UI/UX requirements.** Meets NFR-A11Y-01 at the agreed target, no horizontal overflow at 320 px, consistent states, vi/en parity.

**Acceptance criteria.**
1. Automated tests prove: no answer key in client responses during active attempts; IDOR checks for attempts, answers, recordings, results; entitlement cannot be bypassed or double-consumed under concurrency.
2. Connection-loss and refresh recovery pass for each skill and Full Mock.
3. Upload failure and retry paths pass; recording access is restricted and URLs expire.
4. Performance targets agreed in OQ-19 are met or exceptions are recorded.
5. Accessibility audit (keyboard, screen reader spot checks, contrast) has no open blocking issue.
6. vi/en and light/dark verified; Phase 1 regression suites (existing PHPUnit, Vitest, Playwright) pass.
7. Open issues recorded honestly; release sign-off is a Product Owner decision.

**Automated tests.** PHPUnit: security and concurrency suites, regression of Phase 1 suites. Vitest: accessibility assertions, recovery logic. Playwright: cross-skill end-to-end, authorization specs (extend `s6-authz.spec.ts` pattern), visual checks for light/dark and widths (extend `s6-visual.spec.ts` pattern), regression of existing specs. Manual (reported as manual): Safari/iOS recording, screen reader, real-network throttling.

**Risks.** Late discovery of architectural problems; test environment lacking HTTPS or real devices; Playwright is not currently installed in some environments (recorded in progress notes); schedule pressure to ship with known issues.

---

## 4. Cross-Sprint Dependencies

```
Sprint 6 (Phase 1 QA sign-off, pending)
   |
   v
Sprint 7  Question Bank + Exam Management
   |
   v
Sprint 8  Listening  (Player shell + attempt engine + entitlement gating)
   |-----------------|-----------------|
   v                 v                 v
Sprint 9 Reading   Sprint 10 Writing   Sprint 11 Speaking (recording pipeline)
   |                 |  (AI + examiner)   |  (reuses AI/examiner from 10)
   |                 |------------------->|
   |-----------------|--------------------|
                     v
              Sprint 12  Full Mock + integrated Speaking
                     |
                     v
              Sprint 13  Scoring, bands, analytics
                     |
                     v
              Sprint 14  QA, security, performance
```

Notes: Sprints 9, 10 and 11 depend only on Sprint 8 and could run in parallel with enough capacity; Sprint 11 reuses the evaluation structure from Sprint 10 (so 10 before 11 unless that structure is built first). Sprint 12 needs all four skill workspaces. Sprint 13 partly depends on Sprint 12 for full-mock aggregates but raw and band scoring can start earlier. Sprint 14 is the final gate.

Key decision dependencies: AI vendor/budget under OQ-7 (before Sprint 10); hosting capability confirmation (before Sprint 11); PO verification of band tables (OQ-15, before Sprint 13) and of exam-rule defaults (OQ-5, before approval); OQ-12 and OQ-14 (before Sprints 8 and 12); OQ-10 (before Sprint 12); OQ-19 (before Sprint 14). OQ-1, OQ-4, OQ-8, OQ-11, OQ-13, OQ-17 and OQ-20 are resolved in direction (see requirements section 11).

## 5. Risks and Dependencies (consolidated)

| # | Risk or dependency | Impact | Mitigation |
|---|---|---|---|
| R1 | Inspera reference not inspected (HTTP 403) | Player may differ from expected UX | PO-DECIDED to proceed on documented assumptions; keep "unverified" label; screenshots optional later verification (OQ-1) |
| R2 | Sprint 6 QA sign-off pending | Unstable Phase 1 baseline | Close ISSUE-001..004 first (OQ-22) |
| R3 | AI vendor, budget and latency undecided (consent/disclosure direction decided) | Blocks Sprints 10-11 evaluation | Choose vendor/budget before Sprint 10; thin env-configured integration and fake provider in tests |
| R4 | Recording reliability across browsers and mobile; no guarantee on browser close | Lost or incomplete Speaking responses | Chunked upload, retry, clear status; honest limits; device testing in Sprint 14 |
| R5 | Recording privacy; retention default 12 months is a PO-delegated recommendation | Compliance and trust risk | Private disk, short-lived URLs, no logging, configurable retention; legal review advisable |
| R6 | Seeded band tables are indicative and unverified | Wrong band shown if values are inaccurate | PO verifies before approval; labelled indicative; editable and versioned |
| R7 | Entitlement interpretation (package covers all attempts) and per-mode cost values unconfirmed | Rework of attempt start and packages | PO confirms interpretation; costs are configuration; reuse ADR-005 service and idempotency |
| R8 | Content availability: admins author all content (no licensing workflow) | Empty product regardless of engine; copyright responsibility sits with admins/PO | QB-10 attestation and copyright note; seed content for tests only |
| R15 | Hosting capabilities unconfirmed (PHP limits, disk quota, queue/cron, HTTPS, no ffmpeg) | Speaking upload and Listening audio may fail on shared hosting | Prerequisite check before Sprint 11; small segments; size/duration limits; filesystem disk abstraction |
| R9 | Autosave and concurrency bugs | Lost answers, double credit use | Idempotent writes, guarded consume, concurrency tests, Sprint 14 focus |
| R10 | Answer-key leakage | Integrity loss | Student-specific resources, tests in every sprint |
| R11 | Verification capacity (ADMIN-only in Phase 2; examiner role deferred) | Verified scores delayed | OQ-9; queue visibility for admin |
| R12 | Player scope too large for Sprint 8 | Schedule slip | Build only shell parts needed by Listening; extend later |
| R13 | New dependencies for audio, charts or editors | Violates ADR-009 without approval | Prefer platform APIs; request approval before adding any library |
| R14 | AI estimates mistaken for official IELTS scores | Reputational/legal | Mandatory labels (BR-5, SC-03) |

## 6. Approval

Approved by the Product Owner on 2026-12-02 ("implement per the proposed design"). Remaining OPEN questions resolve to the recommendations in `PHASE_2_REQUIREMENTS.md` section 11; external prerequisites stay open until supplied.
