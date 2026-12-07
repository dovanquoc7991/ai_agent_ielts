# Phase 2 Requirements: IELTS Exam and Practice Engine

Status: APPROVED (Product Owner approval, 2026-12-02). Remaining open questions resolve to their recommended defaults; external prerequisites (verification of timings and seed band tables, hosting capabilities, AI vendor and budget) stay open and are tracked in PHASE_2_REQUIREMENTS.md section 11.

Scope: documentation only. No code, migration or API change is authorised by this document.

Sources: Product Owner brief (decisions A, B, C), the Phase 1 baseline (`docs/decisions/ADR-005-packages-and-entitlements.md`, `docs/database/SCHEMA.md`, `backend/app/Services/Entitlements/EntitlementService.php`), and the existing product documents. The delivery plan is `docs/product/PHASE_2_ROADMAP.md`. The assessment domain summary is `docs/features/assessment.md`.

Design documents owned by other roles (referenced by path only; this document does not duplicate them):

- `docs/architecture/EXAM_ENGINE_ARCHITECTURE.md`
- `docs/architecture/QUESTION_BANK_DESIGN.md`
- `docs/architecture/SPEAKING_RECORDING_ARCHITECTURE.md`
- `docs/architecture/SCORING_AND_ANALYTICS.md`
- `docs/design-system/EXAM_PLAYER_UI_SPEC.md`

Labelling used below: **[Confirmed]** = Product Owner decision in the brief. **[Assumption]** = analyst assumption, to be validated. **[Recommendation]** = proposed default, not decided. **OQ-n** = open question (section 11).

---

## 1. Problem and Outcome

Phase 1 sells access to IELTS mock-test packages, but no test can be taken yet (the `access-feature` gate has no consumer). Phase 2 delivers the learning engine that gives those packages value: students practise Listening, Reading, Writing and Speaking, take Part Tests, and sit a Full Mock Test in a computer-based exam experience, then receive results.

Outcome: a paying student can start an attempt only if their package allows it, complete it in a reliable exam-style player, and see a result; admins can author content once and reuse it across modes.

## 2. Scope

In scope (Sprints 7-14):

- Central Question Bank and Exam Management.
- Three delivery modes: Practice, Part Test, Full Mock Test.
- Listening, Reading, Writing, Speaking workspaces on one shared Exam Player Shell.
- Browser Speaking recording, integrated in Full Mock and available as independent Practice.
- Scoring, band conversion, estimated vs verified scores, analytics, entitlement integration, QA/security/performance hardening.

Out of scope for Phase 2 (not requested; do not build): vocabulary, flashcards, games, video courses, recurring subscriptions, mobile apps, lockdown/secure-browser features, live proctoring, content licensing workflow (closed by PO: admins author all content, see OQ-13/OQ-20), AI provider contract and cost model beyond the evaluation hooks described here.

## 3. Confirmed Decisions

| ID | Decision | Status |
|---|---|---|
| A | One Combined Central Question Bank shared by Practice, Part Test and Full Mock. No per-mode question stores. The same question, passage, question group and media asset are reused across exam configurations; modes differ only by session rules, timers, scoring rules and access permissions. | Confirmed |
| B | Speaking is integrated in the Full Mock Test with in-browser recording (MediaRecorder or equivalent, HTTPS required), and is also available as independent Practice. Recordings are not stored as blobs in relational tables. Recordings must not be assumed to survive browser close before upload completes. | Confirmed |
| C | The Inspera Assessment Player is the primary Exam UI/UX reference. We do not copy its trademarks, logos, assets or source. The interface must feel like a professional computer-based exam, not a quiz or LMS page. | Confirmed |

Important fact about decision C: the reference URL returned HTTP 403 when fetched by the Main Session (it needs an active assessment session). **The reference has not been inspected.** Any exam-player behaviour in this document or the UI spec that relies on general knowledge of computer-based exam players is **assumption - unverified against reference**. Optional later verification material (PO-DECIDED: design proceeds on the documented assumptions A1-A10 in the UI spec; screenshots were not provided and the "unverified" label stays): screenshots or a screen recording of (1) the instructions/start screen, (2) a Listening question view with audio controls, (3) a Reading split-pane view, (4) a Writing view, (5) the question navigator in all states (answered, unanswered, flagged, current), (6) the review/submission summary and confirmation dialog, (7) connection-lost and time-expired states. See OQ-1.

### 3.1 Exam rules direction (PO-DECIDED direction: follow the official IELTS standard)

The defaults below are the standard IELTS computer-delivered conventions as understood by the analyst. They are **configurable defaults, not verified facts**: the PO must verify them against current official IELTS guidance before approval.

| Skill | Default |
|---|---|
| Listening | About 30 min, 4 sections, 40 questions; audio played once in Part Test and Full Mock (no replay, no pause); Practice may allow replay; review time at end per configuration. Exact transfer time: OPEN. |
| Reading | 60 min, 3 passages, 40 questions; no transfer time. |
| Writing | 60 min total. Task 1 recommended 20 min, minimum 150 words. Task 2 recommended 40 min, minimum 250 words; Task 2 weighs more. |
| Speaking | 11-14 min. Part 1 introduction/familiar topics; Part 2 cue card, 1 min preparation, up to 2 min talk; Part 3 discussion, 4-5 min. |
| Order and sitting | Listening, Reading, Writing in one sitting; Speaking in the same or a separate session (configuration). No pause in formal modes; Practice stays flexible. |

### 3.2 AI direction (PO-DELEGATED, recommendation adopted; changeable)

- AI is used only for Writing and Speaking evaluation; results are labelled "estimated".
- Thin server-side integration; provider and model configurable by environment; no new framework (ADR-009). The vendor and budget are not chosen (OPEN).
- Minimum data sent: no name, email or ids; text only for Writing; for Speaking prefer a transcript if a transcription step is later approved; raw audio goes to a third party only with explicit consent.
- Explicit AI-processing disclosure and consent before first use.
- Queued job with retries, timeouts, per-user rate limits and a monthly cost cap, all configurable. Feedback language selectable (en default, vi supported).
- Retention of recordings and essays: 12 months after the attempt then purge; user can request deletion; admin can purge; configurable.

### 3.3 Scoring direction (PO-DELEGATED, recommendation adopted; changeable)

- Band conversion tables are admin-editable and versioned, seeded with commonly published indicative Listening, Academic Reading and General Training Reading tables, labelled "indicative, verify against official IELTS guidance"; the result UI states "practice estimate, not an official IELTS score".
- Overall band = average of the four skill bands rounded to the nearest 0.5 (x.25 to x.5, x.75 to the next whole).
- Writing/Speaking: AI gives ESTIMATED scores; admin review gives VERIFIED. Phase 2 evaluation is ADMIN-only; a dedicated EXAMINER role is deferred/optional; the data model stays examiner-ready (`examiner_feedback`).
- Part Test and Practice show the raw score, plus an estimated band only for Listening/Reading and only where a table exists. Full Mock shows the band.
- Regrade after key correction: allowed by admin, creates a new append-only `scoring_records` entry (SUPERSEDED chain).

### 3.4 Content and storage direction (PO-DECIDED)

- Admins author all test content and ensure no copyrighted exam material is used. There is no licensed-content import pipeline.
- Audio (Listening exam audio and Speaking recordings) will later be stored on web hosting, not necessarily S3. Storage must go through the Laravel filesystem disk abstraction on a private (never public) disk; the concrete backend is configurable (local/hosting disk now, S3-compatible or other later). The exact hosting product is unknown.

## 4. Personas and Workflows

Existing personas are in `docs/product/USER_PERSONAS.md`. Roles in the system today: customer (student) and admin. Phase 2 human evaluation is performed by ADMIN only; a dedicated **examiner** role is deferred/optional (OQ-8, PO-DELEGATED).

### 4.1 Admin (content author)

1. Create or import passages, audio, images and questions in the Central Question Bank, tagged by skill, question type, IELTS module (Academic / General Training), level and topic.
2. Group questions into question groups that share a passage or audio.
3. Compose an exam set from sections, parts and items; set per-mode configuration (timers, navigation, replay, feedback, scoring).
4. Preview in the player in each mode, as a student would see it but with admin-only visibility of keys.
5. Publish (creates an immutable version) or archive. Editing a published item creates a new version; existing attempts are unaffected.

### 4.2 Student

- **Practice:** pick a skill, question type, part or passage; flexible timing; immediate or delayed feedback and explanations; retry allowed.
- **Part Test:** exam-like timed single part (for example Reading Passage 1, Listening Part 1); no answer key during the test; summary; result after submit.
- **Full Mock Test:** Listening, Reading, Writing, Speaking in sequence with per-section timing, autosave, integrated recording, submission summary, final submission, then results.
- Common: resume after refresh or reconnect, view attempt history and results.

### 4.3 Examiner

Reviews Writing and Speaking submissions, scores against the IELTS criteria, adds feedback. Verified score replaces or accompanies the estimated score. In Phase 2 the reviewer is an admin working from a queue; assignment and whether verification is paid remain open (OQ-9).

## 5. Functional Requirements

Priority: M = must for the sprint where listed; S = should. Sprint numbers refer to `PHASE_2_ROADMAP.md`. All items are proposed [Recommendation] until approved, except where tied to A, B or C.

### 5.1 Central Question Bank (Sprint 7) - decision A

| ID | Requirement |
|---|---|
| QB-01 | Admin can create, edit, archive and search bank content: passages, audio and image/diagram media, question groups, questions, options, answer keys and explanations. |
| QB-02 | A question belongs to exactly one skill and one question type from a configurable list; question types are data, not one table or one component hard-coded per type. |
| QB-03 | Supported question types cover all IELTS Listening and Reading types (for example multiple choice, matching, matching headings, sentence/summary/note/table/flow-chart completion, short answer, diagram labelling, True/False/Not Given, Yes/No/Not Given, map labelling). Writing tasks and Speaking prompts and cue cards are also bank items. Final type list: OQ-3. |
| QB-04 | Each item is tagged Academic, General Training or both (OQ-2). |
| QB-05 | A question group may share a passage or audio section. Order and displayed question numbers are defined by the exam configuration, not only by the bank item. |
| QB-06 | Content is reusable: the same bank item can be referenced by many exam configurations and modes without copying. |
| QB-07 | Answer validation rules per question (for example accepted answers, case/spelling tolerance, word limit) are stored with the question and applied by the server. |
| QB-08 | Answer keys, accepted answers and explanations are never returned to a student client while an attempt is in progress (see NFR-SEC-01). |
| QB-09 | Media uploads are validated for type and size and stored outside relational tables; students access media through controlled URLs. Storage uses the Laravel filesystem private disk abstraction (section 3.4); Listening audio shares it with Speaking recordings. |
| QB-10 | Minimal content-origin attestation: each item/media carries a `source` and an "original content" confirmation by the admin author; the admin UI shows a short copyright policy note. No licensing workflow (OQ-13 closed). |

### 5.2 Exam Management (Sprint 7)

| ID | Requirement |
|---|---|
| EX-01 | Admin can create an exam set composed of sections, parts and items (bank references), and one or more configurations per mode. |
| EX-02 | Exam versions: publishing creates an immutable version. Existing attempts keep the version and content they started with. |
| EX-03 | Admin can publish, unpublish and archive exam sets; archived sets are hidden from students but remain readable in historical results. |
| EX-04 | Admin preview renders any configuration in the player, with an explicit "preview" indicator, and never creates a student attempt or consumes entitlement. |
| EX-05 | Configuration drives behaviour: timer per exam/section/part, navigation freedom, replay rules, feedback timing, scoring rule, entitlement cost, whether review/flagging is shown. Components must not hard-code mode behaviour. |
| EX-06 | Publish validation: an exam set cannot be published with missing media, empty groups, items without answer keys (where objectively scored), or inconsistent numbering. |

### 5.3 Exam Player Shell (Sprints 8-12) - decision C

Component names follow the brief; names are proposals for `docs/design-system/EXAM_PLAYER_UI_SPEC.md`: ExamPlayerLayout, ExamHeader, ExamTimer, ConnectionIndicator, SaveStatusIndicator, ExamWorkspace, QuestionPanel, AnswerPanel, QuestionNavigator, QuestionNavigatorItem, ExamFooter, SubmissionSummary, SubmissionConfirmationDialog, ExamInstructions, ExamExitDialog.

| ID | Requirement |
|---|---|
| PL-01 | One shared shell for all skills with a specialised workspace per skill; shell and workspaces are driven by exam configuration. |
| PL-02 | Header shows exam title, skill, current section/part, countdown (prominent but quiet), connection status, save/sync status and exam controls. |
| PL-03 | Navigator shows question numbers with states: current, answered, unanswered, flagged; supports quick jump; collapsible on tablet/mobile. |
| PL-04 | Footer offers Previous, Next, Review (where configured) and Submit (only when the configuration allows). |
| PL-05 | Flag-for-review on any question where the configuration enables it. |
| PL-06 | Submission summary shows total, answered, unanswered, flagged, a warning for incomplete work, and a confirmation step before final submit. |
| PL-07 | Instructions screen before start (ExamInstructions); exit dialog (ExamExitDialog) explains consequences of leaving per mode. |
| PL-08 | Player states: initializing, in progress, saving, saved, connection lost, reconnecting, submission pending, submitted, expired. Each has a visible, accessible indicator. |
| PL-09 | Split panes with independent scrolling; no unnecessary page navigation; answers preserved when navigating. |
| PL-10 | Desktop/laptop first; tablets and mobile supported without horizontal overflow; touch-usable audio and recording controls. |
| PL-11 | Highlight and notes in Reading only if enabled by configuration (OQ-6). |
| PL-12 | Behaviour assumptions drawn from general computer-based exam players (header/footer/navigator layout, review screen) are **assumption - unverified against reference** until the PO supplies the material in section 3. |

### 5.4 Listening (Sprint 8)

| ID | Requirement |
|---|---|
| LI-01 | Question-type practice, Part 1-4 practice and Part Test over bank content. |
| LI-02 | Audio player with progress; controls (play/pause/seek/replay) are set per mode by configuration. Practice may allow replay; formal modes follow exam rules: audio played once, no replay, no pause (OQ-4, section 3.1). |
| LI-03 | Current audio section is indicated; all Listening question types are supported by answer components. |
| LI-04 | The audio URL and timing metadata never reveal answer keys. |

### 5.5 Reading (Sprint 9)

| ID | Requirement |
|---|---|
| RD-01 | Question-type and passage practice, and Part Test (one passage per part). |
| RD-02 | Split-pane workspace: passage on the left, questions on the right, independent scroll; handles long passages and large groups. |
| RD-03 | All Reading question types supported by answer components; answers preserved across navigation. |

### 5.6 Writing (Sprint 10)

| ID | Requirement |
|---|---|
| WR-01 | Task 1 and Task 2 practice and Part Test; task prompt (with chart/diagram image where applicable), text editor, live word count, Task 1/2 navigation. |
| WR-02 | Autosave with an indicator; reliable preservation and loss prevention (warn before leaving with unsaved text); keyboard-friendly. |
| WR-03 | No AI feedback during a formal test unless configured. Feedback is requested after submission. |
| WR-04 | AI-assisted evaluation (estimate, labelled as estimate) and examiner evaluation. Direction in section 3.2 (vendor open, OQ-7); the student sees an AI-processing disclosure and gives consent before first use. Writing submissions are untrusted content sent to an external service only per approved privacy rules (security rules). |

### 5.7 Speaking (Sprint 11 for practice, Sprint 12 for integration) - decision B

| ID | Requirement |
|---|---|
| SP-01 | Practice Parts 1, 2 and 3 with question display and Part 2 cue card. |
| SP-02 | Preparation countdown and response countdown controlled by configuration (Part 2 preparation time per exam rules; values OQ-5). |
| SP-03 | Microphone permission flow with clear status (not requested, granted, denied, unavailable) and instructions when denied. HTTPS is required; the UI explains when recording is unavailable. |
| SP-04 | Recording using the browser MediaRecorder API or equivalent; supported MIME types determined at runtime; unsupported browser shows a clear message and the attempt does not silently fail. |
| SP-05 | Visible recording state: recording, paused (where supported), uploading, saved, failed. |
| SP-06 | Playback before submit where the mode allows it; in Full Mock, whether playback and re-recording are allowed is open (OQ-10). |
| SP-07 | Chunked/incremental upload with retry and progress; do not assume recordings survive browser close before upload completes; recover pending segments where feasible; size and duration limits enforced server-side. |
| SP-08 | Recording metadata (attempt, question/section, segment order, status, duration) is autosaved; audio itself is held in private object-style storage, not in relational tables. |
| SP-09 | Recording is associated with attempt and question/section; upload status is tracked; clear user feedback on microphone or upload failure. |
| SP-10 | Submission locks recordings per exam rules; students can play back only their own recordings through short-lived private URLs. |
| SP-11 | Full Mock: the exam controls the order of Parts 1, 2, 3, displays questions and cue cards, and controls preparation and response timing from configuration. |
| SP-12 | AI-assisted and examiner evaluation of Speaking; AI transcript optional (OQ-7). |
| SP-13 | Recording retention defaults to 12 months after the attempt, then purge; user-requested deletion and admin purge supported; configurable (OQ-11, PO-DELEGATED). |
| SP-14 | Hosting constraints (storage is likely shared hosting): keep upload segments small; enforce per-recording size and duration limits; playback signed or streamed through the app; no ffmpeg assumed; account for PHP upload/post limits, disk quota, backup and bandwidth. |

### 5.8 Modes and Attempts (Sprints 8-12)

| ID | Requirement |
|---|---|
| MD-01 | **Practice:** flexible timing, immediate or delayed feedback, explanations, retry, per-question-type and per-part practice. |
| MD-02 | **Part Test:** exam-like, configurable timer and navigation, no answer key during the test, summary, result after submit. |
| MD-03 | **Full Mock Test:** full workflow Listening, Reading, Writing, Speaking; per-section timing; autosave; integrated speaking; submit and results. Section order and whether sections can be revisited: OQ-5. |
| MD-04 | An attempt is created server-side after the entitlement check (section 7). It stores a snapshot of the content and configuration at start so results stay reproducible. |
| MD-05 | Server persists answers (debounced/batched autosave) and can restore an in-progress attempt after refresh, reconnect or device change (policy for second device: OQ-12). |
| MD-06 | Timer expiry is validated by the server; late answers after expiry are rejected or flagged per configuration. |
| MD-07 | Final submission is idempotent: a double click or retry never produces two submissions. Submission timestamps are recorded. Submitted and historical attempts are immutable. |
| MD-08 | Students can list their attempts and reopen results; in-progress attempts can be resumed or abandoned (abandon rules: OQ-14). |

### 5.9 Scoring and Analytics (Sprint 13)

| ID | Requirement |
|---|---|
| SC-01 | Automatic raw scoring for objective questions (Listening, Reading) using server-held keys. |
| SC-02 | Band conversion through configurable tables per skill and module (Academic/General Training Reading differ). Tables are admin-editable and versioned, seeded with indicative values labelled as such (section 3.3; OQ-15). |
| SC-03 | Writing and Speaking carry **estimated** scores (AI) and **verified** scores (examiner). Labels must never present an estimate as an official IELTS score. |
| SC-04 | Overall band computed from skill bands per a configurable rule (rounding rule: OQ-15). |
| SC-05 | Result report per attempt: raw score, band, per-question review where the mode allows, evaluation feedback. |
| SC-06 | Skill analytics and learning progress for the student (replacing the Phase 1 "Sample data" dashboard blocks with real data where covered by Phase 2). Exact metrics: OQ-16. |
| SC-07 | Scoring results are stored with the version of conversion table, rubric and model used, so historical results are reproducible. |

### 5.10 Admin results and examiner (Sprints 10, 11, 13)

| ID | Requirement |
|---|---|
| AD-01 | Admin or examiner sees a queue of Writing and Speaking submissions awaiting verification, can open the response (with recording playback for Speaking), score by criteria and add feedback. |
| AD-02 | Examiner actions are audited using the existing audit mechanism (Phase 1 admin audit log). |
| AD-03 | Admin can view per-exam usage and basic result statistics (depth: OQ-16). |

## 6. Business Rules

- BR-1: Modes differ only by configuration (timers, navigation, replay, feedback, scoring, access); content is never duplicated per mode.
- BR-2: A published version never changes; edits create a new version. Existing attempts keep their snapshot.
- BR-3: Content (bank) is separate from execution (attempts, answers, recordings); configuration is separate from attempts.
- BR-4: No answer key, accepted answer or explanation (unless the mode allows after-submit feedback) is sent to the client while an attempt is in progress.
- BR-5: Estimated scores are labelled as estimates; only examiner-verified scores are labelled verified.
- BR-6: One attempt consumes entitlement at most once (idempotent).
- BR-7: The preview of an exam never creates an attempt or consumes entitlement.
- BR-8: The product does not claim lockdown or secure-browser capability.

## 7. Entitlement Requirements

> **Amendment 2026-12-06 (DRAFT, pending approval; user decisions recorded in ADR-018):** access to exams follows monthly plan quotas instead of credits and trials (FREE 1 full / 3 skill / 5 part tests; PLUS 30 / 50 / 70; PREMIUM unlimited), and only subscriptions are sold. The release serves Listening and Reading, and a full mock contains those two skills. Video courses and course plan labels remain out of scope.

Existing Phase 1 rules (ADR-005, as built, verified in `backend/app/Services/Entitlements/EntitlementService.php` and `docs/database/SCHEMA.md`):

- Credits are "tests" on `user_entitlements` (`tests_total`, `tests_used`, `is_unlimited_tests`), time windows via `starts_at`/`expires_at`; feature scope in `entitlement_features.feature_key` (documented keys: `listening`, `reading`, `writing`, `speaking`, `mock_test`, `practice`, `question_bank`, `analytics`, `*`).
- `EntitlementService::canAccess/findUsable` check; `consume($user, $feature, $idempotencyKey, $referenceType, $referenceId, $cost)` atomically decrements with a guarded UPDATE and writes an `entitlement_usages` row (unique per entitlement and idempotency key; `reference_type`/`reference_id` intended for a Phase 2 attempt). The `access-feature` gate (`Gate::allows('access-feature', 'listening')`) is the documented Phase 2 entry point.
- Usage is chosen soonest-expiry first, unlimited before credits.

Requirements:

| ID | Requirement |
|---|---|
| EN-01 | Creating an attempt must go through the `access-feature` gate / `EntitlementService`, server-side. No new access mechanism. |
| EN-02 | Consumption is recorded in one transaction with attempt creation, with an idempotency key derived from the attempt, `reference_type`/`reference_id` pointing at the attempt. |
| EN-03 | Concurrent starts (double click, two tabs) must not consume twice or overspend credits; resuming an attempt never consumes again. |
| EN-04 | If consumption fails (no usable entitlement), no attempt is created and the student sees a clear message with a link to packages. |
| EN-05 | Preview, admin test runs and resume do not consume. |
| EN-06 | Mapping between a package and what an attempt costs must be visible to admins when configuring exams (cost per configuration). |

PO answer (OQ-17): a user who buys a package uses the exam features under that package with no extra per-attempt payment. **Interpretation recorded, to be confirmed by the PO**: every attempt type is covered by the purchased package's entitlement through the existing ADR-005 rules (credits `tests_total`/`tests_used` and/or time access), with no separate charge. Whether Practice and Part Test consume a "test" credit or only need a covering feature is an exact-numbers detail, kept as configuration: `entitlement.cost` per mode and per exam version, defaults editable by admin.

Default mapping [Recommendation, configurable, not approved]:

| Activity | Feature key checked | Credit cost (tests) |
|---|---|---|
| Practice (any skill) | `practice` plus skill key | 0 credits by default; requires an active entitlement covering the feature |
| Part Test | skill key (`listening`, `reading`, `writing`, `speaking`) | 1 credit per attempt at start |
| Full Mock Test | `mock_test` | 1 credit per attempt at start |
| AI evaluation of Writing/Speaking | skill key | included in the attempt cost; rate limits and monthly cost cap per section 3.2 (OQ-18) |

Existing fact to resolve: the `access-feature` gate takes only a feature key and cost 1, while `consume` accepts a cost. If a configuration needs cost other than 1 or 0 the gate call must pass the cost; confirming the API shape is architecture work. Credits are called "tests" in Phase 1; whether a Part Test equals a "test" is part of OQ-17. Unlimited time-access packages (MONTHLY/YEARLY) consume nothing.

When an attempt is abandoned or expires, whether the credit is refunded (`TEST_REFUNDED` usage type exists in the schema) is OQ-14.

## 8. Non-Functional Requirements

General NFRs are in `docs/product/NON_FUNCTIONAL_REQUIREMENTS.md`. Phase 2 specifics (all [Recommendation] until measured targets are approved):

| ID | Requirement |
|---|---|
| NFR-REL-01 | Autosave is debounced/batched; an answer given is persisted to the server within a short interval (target value: OQ-19) and the UI shows saving/saved/failed. |
| NFR-REL-02 | After refresh, reconnect or temporary network loss, the attempt resumes with all saved answers and the correct remaining time. Unsent answers are retained locally and retried. |
| NFR-REL-03 | Concurrent writes to the same attempt are safe (last-writer rules defined by the architecture; no silent overwrite of newer answers). |
| NFR-REL-04 | Final submission is idempotent and survives a mid-submission disconnect (state "submission pending" until confirmed). |
| NFR-SEC-01 | Answer keys, accepted answers and explanations are never sent to a client during an active test; not logged. Verified by automated tests. |
| NFR-SEC-02 | Authorization is enforced server-side: a student can read and write only their own attempts, answers, recordings and results; examiner/admin access is role-checked; no insecure direct object references. |
| NFR-SEC-03 | Recordings are private: stored on a private filesystem disk (never public) outside relational tables, accessed through authenticated, short-lived URLs; upload validated for type, size and duration; never logged (logging rule). |
| NFR-PRIV-01 | Recordings, transcripts and essays are sensitive; retention (default 12 months) and deletion are defined (OQ-11); only the minimum personal data goes to external AI services; the student sees an AI-processing disclosure and gives consent before first use (section 3.2). |
| NFR-PERF-01 | The player loads and becomes interactive, and moving between questions is immediate (no network wait); numeric targets are set after Sprint 14 baselines (OQ-19). Audio streams without full download blocking the start. |
| NFR-PERF-02 | Large passages, large question groups and many concurrent attempts must not degrade scrolling or typing. |
| NFR-A11Y-01 | Keyboard navigation of all player controls, visible focus, accessible labels, sufficient contrast, clear disabled vs active states, accessible timer announcements that do not spam screen readers, no unnecessary animation during active exams. Target WCAG level: OQ-21. |
| NFR-I18N-01 | All player and admin strings in Vietnamese and English via the in-house i18n (ADR-010). Content language (exam text) is English; instructions UI is localised. |
| NFR-THEME-01 | Light and dark themes via existing design tokens (ADR-008); no hard-coded colours. |
| NFR-RESP-01 | Desktop first; tablet and mobile supported; no horizontal overflow at 320 px width; adaptive split panes; collapsible navigator. |
| NFR-DEP-01 | No new third-party dependency without ADR-009 approval. The browser MediaRecorder API is a platform API, not a dependency. |
| NFR-COMPAT-01 | Phase 1 behaviour (catalog, checkout, entitlements, admin) must not regress; verified in Sprint 14. |

## 9. Data Requirements (requirement level)

Detailed design lives in `docs/architecture/QUESTION_BANK_DESIGN.md` and `docs/architecture/EXAM_ENGINE_ARCHITECTURE.md`. The brief's logical entities are: skills, question_types, passages, question_groups, questions, question_options, question_answers, media_assets, exam_sets, exam_versions, exam_sections, exam_parts, exam_items, exam_attempts, attempt_answers, speaking_recordings, recording_segments, scoring_records, examiner_feedback (not mandatory table names).

The data model must provide:

- DR-1: reusable questions across exams and modes; Academic and General Training; groups sharing a passage or audio;
- DR-2: many question types without one table per type;
- DR-3: ordering and numbering defined by the exam;
- DR-4: answer validation and scoring rules;
- DR-5: published versions immutable for existing attempts; attempts preserving original content and answer configuration (snapshots);
- DR-6: consistent timestamps and time zones (Phase 1 uses UTC storage);
- DR-7: secure storage for answer keys and recordings; no audio blobs in relational tables;
- DR-8: reuse of existing tables where appropriate: `users`, `user_entitlements`, `entitlement_features`, `entitlement_usages` (reference to attempt), audit log, settings. No Phase 1 table change is required beyond new feature-key values (data, not schema).

## 10. States and Error Conditions (summary)

- Attempt: not started, in progress, paused (modes that allow, OQ-5), submission pending, submitted, expired (timer), abandoned, scored, verified.
- Recording: idle, permission pending, permission denied, recording, paused, uploading, uploaded, failed (retryable), locked.
- Errors with specific user messages: no entitlement, entitlement exhausted/expired, exam archived while in progress (attempt continues on its version), microphone denied or missing, unsupported browser, upload failure, connection lost, server rejected late answer, duplicate submit.
- Empty states: no exams published, no attempts yet.

## 11. Open Questions (decisions needed from the Product Owner)

Recommendations are not decisions. Status labels (updated after the Product Owner answers): **PO-DECIDED** = decided by the PO; **PO-DELEGATED** = PO said "your choice", so the analyst recommendation is adopted but remains changeable and unapproved; **OPEN** = no answer yet. On 2026-12-02 the PO approved implementation per the proposed design: every question still marked OPEN below resolves to its Recommendation column. Exceptions that need outside input and stay open as prerequisites: verification of official timings and seed band tables, hosting capabilities, AI vendor and budget, Listening transfer-time value, and the entitlement interpretation in A-9 (the PO approved the proposal as written).

Resolved: OQ-1, OQ-4, OQ-5 (direction), OQ-7 (direction), OQ-8, OQ-11, OQ-13, OQ-15, OQ-17 (direction, interpretation to confirm), OQ-18 (direction), OQ-20. Still open: OQ-2, OQ-3, OQ-5 (Listening transfer time value), OQ-6, OQ-7 (vendor/budget), OQ-9, OQ-10, OQ-12, OQ-14, OQ-16, OQ-19, OQ-21, OQ-22.

| # | Question | Recommendation | Status |
|---|---|---|---|
| OQ-1 | Provide Inspera reference screenshots/recording (list in section 3) so player behaviour can be verified. | Supply before Sprint 8 UI design is finalised. | **PO-DECIDED**: proceed on documented assumptions (A1-A10 in the UI spec). Screenshots not provided; reference stays "unverified". Checklist in section 3 is an optional later verification and no longer blocks design. |
| OQ-2 | Support Academic and General Training from the start? (Brief requires data support for both.) | Model both from Sprint 7; seed content Academic first. | **OPEN** |
| OQ-3 | Final list of question types per skill. | All official IELTS Listening and Reading types as listed in QB-03. | **OPEN** |
| OQ-4 | Listening replay rules per mode. | Practice: replay allowed; Part Test and Full Mock: single play, no seeking back (IELTS rule). | **PO-DECIDED** (follow the official IELTS standard): audio played once in Part Test and Full Mock; Practice may allow replay (configurable). |
| OQ-5 | Official timings (Listening, Reading, Writing, Speaking prep/response), section order, pause/resume, and whether sections can be revisited in Full Mock. | Standard IELTS timings in configuration; no pause in Part Test and Full Mock; no returning to a finished section in Full Mock. | **PO-DECIDED direction** (follow official IELTS standard); concrete defaults in section 3.1 as configurable defaults, to be verified by the PO against current official IELTS guidance before approval. No pause in formal modes; Practice flexible. **OPEN**: exact Listening transfer-time value. Revisit rules inside a section follow the configuration. |
| OQ-6 | Highlight and notes in Reading: needed? | Defer (not in MVP); configuration flag reserved only if approved. | **OPEN** (not addressed by PO answers) |
| OQ-7 | AI provider(s), transcription, languages, latency, rubric versions, student consent wording. Not decided in Phase 1 (`ai-learning.md` open). | Decide before Sprint 10. AI work behind a provider abstraction as noted in `ai-learning.md`. | **PO-DELEGATED, recommendation adopted** (section 3.2): thin server-side integration, provider/model by env, no new framework (ADR-009); AI only for Writing/Speaking evaluation; minimum data; disclosure and consent before first use; feedback language en default, vi supported. **OPEN**: AI vendor, budget, transcription step (implementation-time decision). |
| OQ-8 | Examiner role: internal staff only or external? Separate role from admin? | Separate `examiner` role with minimal access; needs an ADR on role model. | **PO-DELEGATED, recommendation adopted (revised)**: Phase 2 starts with ADMIN-only evaluation; a dedicated EXAMINER role is deferred/optional; data model stays examiner-ready (`examiner_feedback`). No role ADR needed for Phase 2. |
| OQ-9 | Examiner assignment, turnaround, and whether students pay for verified scores. | Manual pick from a queue; verified scoring is a paid/limited feature only if approved (links to OQ-17). | **OPEN** (assignment/turnaround reduce to admin queue under OQ-8; whether verified scoring is paid is unanswered; the PO answer on free package use may imply included, to confirm) |
| OQ-10 | Speaking in Full Mock: playback allowed before submit? Re-record allowed? | Playback and one re-record in Practice; no re-record in Full Mock. | **OPEN** (re-record in Full Mock) |
| OQ-11 | Recording retention period, deletion on account closure, student-initiated deletion. | Fixed retention (value to be set by PO and legal) plus deletion on request. | **PO-DELEGATED, recommendation adopted**: recordings and essays kept 12 months after the attempt, then purged; user can request deletion; admin can purge; all values configurable. Legal review of the period remains advisable. |
| OQ-12 | Can an in-progress attempt continue on a second device or tab? | Single active session per attempt; the newest takes over and the older becomes read-only. | **OPEN** |
| OQ-13 | Content licensing and source of exam content (ownership, third-party material, audio rights). Open since `assessment.md`. | Admin-authored or licensed content only; record a source/licence field. | **PO-DECIDED, closed**: admins author all content and ensure no copyrighted exam material is used; responsibility sits with admins/PO. No licensed-content import pipeline. Minimal content-origin attestation (QB-10) and a copyright note in the admin UI. |
| OQ-14 | Attempt limits, abandonment and expiry rules, and whether abandoned/expired attempts refund credits. | Credit consumed at start; refunded only for platform faults by admin action. | **OPEN** (attempt limits/cooldown and abandoned/expired refund policy) |
| OQ-15 | Band conversion tables (Academic and General Training Reading, Listening) and overall-band rounding. | PO supplies tables; admin-editable, versioned; round to nearest 0.5 per IELTS convention (to confirm). | **PO-DELEGATED, recommendation adopted** (section 3.3): editable versioned tables seeded with commonly published indicative tables, labelled "indicative, verify against official IELTS guidance"; overall band rounding to nearest 0.5. PO must verify the seed values before approval. |
| OQ-16 | Which analytics metrics and admin reports are in Phase 2 MVP. | Per-skill band trend, accuracy by question type, attempt history. | **OPEN** (metrics, and analytics gating) |
| OQ-17 | Credit mapping per activity (section 7); does Practice consume credits; is a Part Test one "test"? | As the table in section 7. | **PO-DECIDED direction, interpretation to confirm**: a package buyer uses exam features at no extra per-attempt charge, under existing ADR-005 rules. Exact per-mode cost stays configuration (section 7). |
| OQ-18 | AI evaluation usage limits and cost control per package. | Included in attempt cost; per-user daily cap configurable. | **PO-DELEGATED, recommendation adopted**: queued job, retries, timeouts, per-user rate limits and a monthly cost cap, all configurable. **OPEN**: numeric values and budget (with AI vendor). |
| OQ-19 | Numeric targets: autosave interval, load time, concurrent attempts, upload size/duration limits. | Set measurable targets at the start of Sprint 14 using baselines; interim autosave target of a few seconds. | **OPEN** (NFR numeric targets, minimum browser/OS incl. iOS) |
| OQ-20 | Is licensing/content workflow part of Phase 2? | No. | **PO-DECIDED, closed** (see OQ-13): no licensing workflow in Phase 2. |
| OQ-21 | Accessibility conformance target and any accommodations (extra time) support. | WCAG 2.1 AA for player; extra-time accommodation deferred. | **OPEN** (WCAG target, extra-time accommodations) |
| OQ-22 | Sprint 6 QA sign-off: must it close before Sprint 7 begins? | Yes for Phase 1 regression baseline; Sprint 7 design work may start in parallel. | **OPEN** (Sprint 6 sign-off dependency) |

## 12. Assumptions

- A-1: Phase 2 sprints continue after Phase 1 Sprints 1-6 and are numbered 7-14 (see the numbering check in `PHASE_2_ROADMAP.md`).
- A-2: Existing stack and ADRs hold (React 19, Laravel 13, MySQL 8.4, plain CSS tokens, in-house i18n, Sanctum SPA cookie mode); no new core technology is introduced by this document.
- A-3: Phase 1 `entitlement_features` keys already cover the skill, `practice` and `mock_test` features.
- A-4: Exam content is authored in English; UI chrome is en/vi.
- A-5: Estimated Writing/Speaking scores can be shown to students without examiner verification, always labelled estimates (consistent with `ai-learning.md`).
- A-6: Desktop and laptop are primary; mobile browsers are supported but a native mobile app is out of scope.
- A-7: General exam-player patterns are assumption - unverified against reference. PO-DECIDED: proceed on these (UI spec A1-A10); no longer blocking.
- A-8: Exam-rule defaults in section 3.1 and indicative band tables in section 3.3 are analyst knowledge of IELTS conventions and must be verified by the PO against official IELTS guidance before approval.
- A-9: The OQ-17 reading "package covers all attempts, no extra per-attempt charge" is an interpretation awaiting PO confirmation.

Resolved assumptions moved to confirmed requirements: content is admin-authored with no licensing workflow (section 3.4, QB-10); Phase 2 evaluation is ADMIN-only (section 3.3); storage via filesystem disk abstraction (section 3.4).

## 13. Dependencies and Risks

See the consolidated list in `docs/product/PHASE_2_ROADMAP.md` section 4. Principal items: unverified Inspera reference (accepted by PO, proceed on assumptions), undecided AI vendor and budget, band table values needing PO verification, hosting capabilities unconfirmed (prerequisite before Sprint 11), Phase 1 Sprint 6 sign-off, recording reliability on mobile Safari and other browsers.

## 14. Acceptance Criteria (Phase 2 level)

Per-sprint acceptance criteria are in `PHASE_2_ROADMAP.md`. Phase 2 as a whole is accepted when:

1. A student with a suitable package can complete a Practice, a Part Test and a Full Mock including Speaking, and see results; a student without entitlement cannot start a counted attempt.
2. The same bank item is used in more than one mode without duplication.
3. Published versions are unchanged for in-progress and historical attempts.
4. No answer key reaches the client during an active attempt (automated test).
5. Refresh, reconnect and mid-upload failure recover without losing saved answers.
6. Recordings are accessible only to their owner and authorised reviewers via short-lived URLs.
7. Vietnamese/English, light/dark and responsive layouts pass QA; Phase 1 regression passes.
8. Product Owner has approved this document and the architecture documents (no AI agent may approve).
