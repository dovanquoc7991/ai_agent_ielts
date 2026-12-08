# Exam Engine Architecture (Phase 2)

Status: APPROVED (Product Owner approval, 2026-12-02). Remaining open questions resolve to their recommended defaults; external prerequisites (verification of timings and seed band tables, hosting capabilities, AI vendor and budget) stay open and are tracked in PHASE_2_REQUIREMENTS.md section 11.
Owner: architect
Requirements source: Product Owner brief for Phase 2 (confirmed directions A, B, C). Decisions: `docs/decisions/ADR-015-central-question-bank.md`, `ADR-016-integrated-speaking-recording.md`, `ADR-017-exam-player-reference.md` (all DRAFT / Proposed).
Related: `QUESTION_BANK_DESIGN.md` (data model), `SPEAKING_RECORDING_ARCHITECTURE.md`, `SCORING_AND_ANALYTICS.md`, `docs/design-system/EXAM_PLAYER_UI_SPEC.md` (UI, owned by another document), `docs/product/PHASE_2_*.md` (roadmap and requirements).

## 0. Verified baseline versus assumptions

Verified in the repository (2026-12-02):

| Fact | Source |
|---|---|
| API is `/api/v1`, envelope `{data}` / `{message, code, reason?, errors?, request_id}`, `Idempotency-Key` header (8..100 chars `[A-Za-z0-9_.:-]`), replay answered 200 + `Idempotent-Replayed: true` | `docs/decisions/ADR-003-api-v1-and-error-envelope.md`, `backend/app/Http/Controllers/Api/V1/Commerce/CheckoutController.php`, `CheckoutRequest.php` |
| Layering: thin controller -> FormRequest -> Service -> Resource; no Jobs/Events/Actions/Repositories | `docs/architecture/SYSTEM_ARCHITECTURE.md` section 5, `.claude/rules/backend/laravel.md` |
| `EntitlementService::canAccess/findUsable/consume`; `consume()` runs in a transaction, picks a usable entitlement, does ONE guarded `UPDATE ... tests_used + cost <= tests_total`, then inserts an `entitlement_usages` row; a repeated key returns the already-charged entitlement | `backend/app/Services/Entitlements/EntitlementService.php` lines 179-241 |
| `access-feature` gate = `canAccess($user, $feature)`; denial from `consume` is `EntitlementDeniedException` (renders 403 `forbidden`, no `reason`) | `backend/app/Providers/AppServiceProvider.php` lines 76-77, `EntitlementDeniedException.php` |
| `entitlement_usages` has `reference_type` string(64), `reference_id` bigint, `idempotency_key` string(100); unique is `(user_entitlement_id, idempotency_key)`, NOT `(user_id, key)`. A `TEST_REFUNDED` usage type is described in SCHEMA.md but no refund method exists in code | `backend/database/migrations/2026_11_28_100300_create_entitlement_tables.php`, grep of `backend/app` |
| Entitlement `feature_key` values documented: `listening, reading, writing, speaking, mock_test, practice, question_bank, analytics, *`; an entitlement with no feature rows covers everything | `docs/database/SCHEMA.md` (entitlement_features), `EntitlementService::usableQuery` |
| Scheduler pattern: `entitlements:expire` every 5 minutes; checks compute expiry live, the job only syncs stored status | `docs/architecture/SYSTEM_ARCHITECTURE.md` section 5, `ExpireEntitlements.php` |
| Queue default driver `database`, session driver `database`, session lifetime default 120 minutes (idle based), `app.timezone = UTC` | `backend/config/queue.php`, `session.php`, `app.php` |
| Disks: `local` (private, `storage/app/private`), `public`, `s3` template. Avatars already use the private local disk and an authenticated endpoint | `backend/config/filesystems.php`, `docs/database/SCHEMA.md` (users avatar) |
| Global rate limit is 60 requests/min per user on `/api/*`; `GET /auth/session` has its own bucket as precedent | `docs/api/API_CONTRACT.md` conventions |
| Roles are only `CUSTOMER` and `ADMIN`; `audit_logs` is append-only with `action`, `subject_type/id`, `before/after`, `request_id` | `docs/database/SCHEMA.md` |
| No AI integration, no audio/media upload (other than logo and avatar), no exam/question tables exist | repository inspection |

Assumptions are marked "ASSUMPTION" and collected in the open questions (section 14).

PO answers applied (2026-12-02; the document stays DRAFT and nothing is approved). Labels: PO-DECIDED (PO answered), PO-DELEGATED (PO said "your choice"; recommendation adopted, still changeable), OPEN. Applied here: exam rules follow the official IELTS standard (PO-DECIDED direction, section 4A); package entitlement covers all attempt types (PO-DECIDED, with an interpretation that needs PO confirmation, section 8); Inspera reference not provided, design proceeds on the documented assumptions (PO-DECIDED, ADR-017).

## 1. Goals and non-goals

Goals: one engine serving Practice, Part Test and Full Mock from one question bank; behavior driven by mode plus configuration; server-authoritative timing; no lost answers on refresh or reconnect; no duplicate submission or duplicate entitlement consumption; answer keys never sent to the client during an active attempt.

Non-goals: a lockdown or secure browser (not claimed; see `SPEAKING_RECORDING_ARCHITECTURE.md` and the UI spec for honest wording), proctoring, real-time collaboration, microservices, event sourcing, a generic rules engine, a separate worker service, mobile implementation (React Native is not approved; only the API contract is kept reusable).

## 2. Module map

Backend modules are folders under existing `app/Services/` plus the usual controllers and resources. No repositories, no new patterns.

| Module | Responsibility | Backend location (proposed) | Sprint |
|---|---|---|---|
| Question Bank | Passages, groups, questions, keys, media; per-type payload validation; copy-on-write revisions | `Services/QuestionBank/` | 7 |
| Exam Management | Exam sets, versions, sections, parts, items, config validation, publish/archive, admin preview | `Services/Exams/ExamPublishingService` | 7 |
| Attempt engine | Create attempt (with entitlement), section start/submit, timers, state machine, expiry sweep | `Services/Exams/AttemptService` | 8-12 |
| Answer service | Batch autosave, flags, duplicate-safe writes, restore | `Services/Exams/AnswerService` | 8-12 |
| Recording | Speaking recordings and chunked upload | `Services/Speaking/` (see recording doc) | 11-12 |
| Scoring | Objective scoring, band conversion, writing/speaking evaluation records | `Services/Scoring/` (see scoring doc) | 8-13 |
| Entitlement integration | Existing `EntitlementService`, unchanged in principle | existing | reuse |
| Player shell (frontend) | Shared layout, header, timer, navigator, footer, submission summary | `frontend/src/features/exam-player/` | 8-12 |
| Skill workspaces (frontend) | Listening, Reading, Writing, Speaking workspaces plugged into the shell | `frontend/src/features/exam-player/workspaces/*` | 8-12 |

The three engines are NOT three code paths. They are one `AttemptService` and one player; "Practice", "Part Test" and "Full Mock" are values of `exam_attempts.mode` that select a configuration profile (section 4). A separate engine class per mode would duplicate the lifecycle and is rejected.

```
React player shell + skill workspace (exam-player feature, TanStack Query, in-memory + localStorage unsynced queue)
   |  /api/v1  (Sanctum cookie, XSRF, Idempotency-Key on start/submit)
Controllers (Student/Exams, Admin/QuestionBank, Admin/Exams) -> FormRequests -> Services -> Eloquent
   |  DB transactions + lockForUpdate (MySQL 8.4 InnoDB)        |  Laravel filesystem disks (audio, recordings)
Scheduler: attempts:expire (every minute)    Queue (database driver): AI evaluation jobs (Sprint 10-11 only)
```

## 3. Workflow (admin to result)

1. Admin authors bank content (passages, question groups with questions and keys, media) in DRAFT. See `QUESTION_BANK_DESIGN.md`.
2. Admin composes an exam set: creates a draft version, adds sections > parts > items (items reference bank passages/groups), sets mode configuration, runs admin preview (an attempt flagged preview: no entitlement, no analytics).
3. Admin publishes the version: validation runs (every group READY and keyed, numbering computed, media present, config valid), referenced bank rows are frozen, version becomes immutable and is set as the set's current published version. Audit log `exam.version_published`.
4. Student browses the catalog, opens an exam, chooses a mode allowed by the version, and starts an attempt: access check, entitlement consumption, attempt creation in one transaction (section 8).
5. Player loads state and section content (no keys), the student answers; autosave persists answers (section 6).
6. Student submits a section (Full Mock) or the whole attempt, or the server expires it. Answers lock.
7. Scoring: objective answers graded in the submit transaction; Writing/Speaking create PENDING scoring records for AI/examiner evaluation (`SCORING_AND_ANALYTICS.md`).
8. Result is available: immediate for objective skills (per configuration), later "estimated" or "verified" for Writing/Speaking.

## 4. Mode plus configuration model

Behavior is data, never `if (mode === 'FULL_MOCK')` in components or services. A configuration is a validated JSON document.

Resolution at attempt creation (server, once):

```
effective_config = code defaults for mode  (config/exam.php, validated by a schema class)
                 + exam_versions.config[mode]      (admin-authored override per allowed mode)
                 + exam_sections.config            (per-section override, e.g. timer, audio rules)
```

The result is stored on the attempt as `config_snapshot` (JSON). The attempt then ignores later changes to code defaults or admin config, so historical behavior is reproducible. The client receives the snapshot (it contains no secrets) and renders accordingly; the SERVER enforces every rule that matters (timer, navigation lock, section lock, feedback visibility, replay).

Configuration keys (PROPOSED; unconfirmed values are ASSUMPTION):

| Key | Meaning | Examples |
|---|---|---|
| `timer.scope` / `timer.seconds` / `timer.enforced` | none, per attempt, per section, per part; hard server expiry or advisory count-up | Practice: advisory; Part Test: per part enforced; Full Mock: per section enforced |
| `navigation.order` | `free`, `forward_only`; `navigation.return_to_previous_section` | Full Mock: sections forward only (ASSUMPTION) |
| `feedback.mode` | `immediate`, `after_submit`, `none`; `feedback.explanations` | Practice: immediate allowed; others: after_submit |
| `audio.replay` / `audio.pausable` | Listening audio rules | Part Test and Full Mock: play once, no pause (PO-DECIDED official-standard direction, section 4A); Practice: replay allowed |
| `review.flagging`, `review.highlight`, `review.notes` | review tools | |
| `retry.allowed` | new attempt of same version allowed | |
| `entitlement.feature_key`, `entitlement.cost` | access feature and credits charged at start; `cost: 0` = gate only | see section 8 |
| `speaking.*` | prep and response timing, part order, playback allowed | see recording doc |
| `autosave.interval_ms`, `autosave.grace_seconds` | client batching hint; server write grace after deadline | 3000 and 10 (ASSUMPTION) |
| `scoring.show_band`, `scoring.band_table` | visibility and conversion table binding | see scoring doc |

Validation lives in one `ExamConfigSchema` class (plain PHP validation rules, like existing `Http/Requests`), used by admin FormRequests and by attempt creation. No generic rules engine.

### 4A. Official-IELTS timing and rule defaults (PO-DECIDED direction, values must be verified)

The PO decided that exam rules follow the international (official IELTS) standard. That direction replaces the earlier "assumption" for the formal modes (Part Test, Full Mock). The numbers below are the standard computer-delivered conventions as understood by the architect, are NOT verified here, and must be checked by the PO against current official IELTS guidance before approval. They are configuration defaults in `config/exam.php` (overridable per exam version/section), never hard-coded behavior:

| Skill | Default (configurable) |
|---|---|
| Listening | about 30 min, 4 sections, 40 questions; audio played ONCE (no replay, no pause) in Part Test and Full Mock; Practice may allow replay and pause; review time at the end per config (`timer.review_seconds`). Transfer time is OPEN: the exact value is not decided and defaults to the config value set by the PO |
| Reading | 60 min, 3 passages, 40 questions; no separate transfer time |
| Writing | 60 min total; Task 1 recommended 20 min, minimum 150 words; Task 2 recommended 40 min, minimum 250 words; Task 2 carries more weight (scoring doc). The recommended split is advisory (one section timer; the student manages time) unless config enforces per-task timers. Minimum words is shown as guidance, not a submit blocker (ASSUMPTION) |
| Speaking | about 11-14 min: Part 1 (introduction and familiar topics), Part 2 (cue card, 1 min preparation, up to 2 min talk), Part 3 (discussion, about 4-5 min) |
| Order and sitting | Listening, Reading, Writing in one sitting, forward only; Speaking may be taken in the same or a separate session (`full_mock.speaking_same_session` config) |
| Pause | None in formal modes (the earlier "no pause" assumption is now consistent with the PO direction). Practice remains flexible (advisory timer, replay, free navigation) |

Consequence for the design: the Listening section deadline is `audio length + configured review/transfer seconds`, so no code change is needed once the PO fixes the number.

Engine profiles (defaults; formal-mode rules follow 4A, the rest remains ASSUMPTION):

| | Practice | Part Test | Full Mock |
|---|---|---|---|
| Content scope | question type, passage or part | one part or one skill section | L, R, W, S in order |
| Timer | advisory or off | enforced, per part | enforced per section |
| Navigation | free | configurable | forward only between sections |
| Feedback | immediate or after submit, explanations | after submit | after submit |
| Entitlement | gate only, cost 0 (recommendation) | cost 1 (recommendation) | cost 1 (recommendation) |
| Speaking | independent practice mode | not applicable | integrated, locked at submit |

Note 2026-12-08 (product decision): the mode value PRACTICE was renamed SKILL_TEST, and a Skill Test is a real timed test of one whole skill; the kinds are FULL_MOCK, SKILL_TEST and PART_TEST (see `docs/api/API_CONTRACT.md` and `docs/database/SCHEMA.md` section 20). As built, the SKILL_TEST defaults replace the Practice column: section timer enforced (`exam.section_seconds` of the skill), free navigation within the section, feedback after submit with explanations, audio once without pause, entitlement cost 1. No mode uses immediate feedback by default.

## 5. Attempt lifecycle and state machine

Two separate status columns, mirroring the Phase 1 order/payment split (`docs/database/SCHEMA.md` section 3 orders). Transitions are enforced by backed-enum `canTransitionTo` methods (existing convention), unit tested.

`exam_attempts.status`: `IN_PROGRESS` -> `SUBMITTED` (student submit) | `EXPIRED` (server timer; answers submitted as they were) | `ABANDONED` (practice idle sweep) | `VOIDED` (admin, audited). `SUBMITTED`, `EXPIRED`, `ABANDONED`, `VOIDED` are terminal for answers.
`exam_attempts.result_status`: `PENDING` -> `PARTIAL` (objective done, Writing/Speaking pending) -> `COMPLETE`.
`attempt_sections.status` (Full Mock and any sectioned attempt): `NOT_STARTED` -> `IN_PROGRESS` -> `SUBMITTED` | `EXPIRED`. A section never reopens.

Client-visible states from the brief (initializing, saving, saved, connection lost, reconnecting, submission pending, submitted, expired) are CLIENT states derived from request outcomes plus the server status; only the server statuses above are persisted. Pause: not supported in formal modes (consistent with the PO's official-standard direction, section 4A); Practice with an advisory timer needs no server pause state.

## 6. Server-validated timers

- The client never decides expiry. At section start the server sets `attempt_sections.deadline_at = started_at + duration` (duration from `config_snapshot`; for Listening, audio length plus configured review/transfer time; the transfer value is OPEN, see section 4A) and, for single-section attempts, `exam_attempts.deadline_at`.
- Every attempt response carries `server_now` and `deadline_at` (ISO 8601 UTC, ADR-003). The client computes `offset = server_now - client_now` and counts down locally; it re-syncs on every response. Local clock changes cannot extend time.
- Writes are accepted while `now() <= deadline_at + grace_seconds` (receipt time on the server). Later writes get 409 `reason: attempt_expired`; already saved answers are kept. The grace covers in-flight autosaves, not extra time.
- Expiry is enforced lazily (any request touching an overdue section transitions it to EXPIRED inside the lock) and by the scheduler `attempts:expire` every minute (same pattern as `entitlements:expire`; no delayed-job infrastructure, no Redis). Auto-submit grades what is saved. A late sweeper never extends access because every write re-checks the deadline.
- Entitlement expiry during an attempt does not terminate it (ASSUMPTION: access is checked at start only).

## 7. Autosave, recovery and idempotent submission

Autosave
- `PUT /api/v1/attempts/{attempt}/answers` with a batch `{ answers: [{ question_id, value, client_seq, flagged? }] }`. Client debounces (about 3 s, ASSUMPTION), flushes on navigation, blur, `visibilitychange` and before submit. Typical load is under 20 requests/min, so the endpoint needs its OWN rate-limit bucket (precedent: `session-probe`); the global 60/min per user would otherwise be shared with everything else.
- Duplicate and reorder safety: `client_seq` is a per-question monotonically increasing integer owned by the client. The server upserts `attempt_answers` only when `client_seq > stored client_seq`; stale or duplicate writes are accepted as no-ops (200, `applied: false`). Retrying a batch is therefore always safe, with no idempotency key needed on this endpoint.
- Single writer per attempt: `exam_attempts.active_client_id` (random id the client generates per tab/device). `POST /attempts/{attempt}/resume` claims it. A write from another client id gets 409 `reason: attempt_taken_over`, and that tab shows "continued in another window". Prevents two tabs overwriting each other; `client_seq` is the second line of defense.
- Answer payload is validated against the question type schema (`QUESTION_BANK_DESIGN.md` section 5) and size-capped (Writing text cap, ASSUMPTION 20,000 characters). Answers are never logged (`.claude/rules/logging.md`).

Recovery
- On load/refresh the client calls `GET /attempts/{attempt}` which returns status, `server_now`, deadlines, current section content, saved answers (with `client_seq`) and flags. The client resumes on the saved position (`last_position` stored on the attempt/section, ASSUMPTION).
- Unsynced edits: the client keeps a queue in memory and mirrors it to `localStorage` keyed by attempt; on resume it replays entries whose `client_seq` is higher than the server's. Server state wins otherwise. Cleared on submit/logout (shared-computer risk is stated in the UI spec). IndexedDB is not required.
- Connection loss: writes retry with backoff; UI shows connection lost / reconnecting; the timer keeps running against the last known offset. A 401 mid-exam (session expiry, default lifetime 120 min idle, refreshed by autosave traffic) must not discard the queue: the player prompts re-authentication and then replays.

Submission (duplicate-safe)
- `POST /attempts/{attempt}/submit` (optionally with a final `answers` batch and an `Idempotency-Key`). In one transaction: `SELECT ... FOR UPDATE` on the attempt row; if status is terminal, return the existing result with `Idempotent-Replayed: true` (no re-grading); otherwise apply the final batch under the same `client_seq` rule, set `submitted_at = now()` (server time), set status, lock sections, grade objective answers, create pending scoring records, commit. Double click or two tabs yield one submission.
- Section submit `POST /attempts/{attempt}/sections/{section}/submit` follows the same pattern and locks that section.
- Immutability: after a terminal status, any write to `attempt_answers` returns 409 `attempt_closed`. Historical attempts and their results are never edited; corrections create a new `scoring_records` row that supersedes the old one.

## 8. Entitlement integration (grounded in `EntitlementService`)

> **Amendment 2026-12-06 (DRAFT, pending approval; user decisions recorded in ADR-018):** exam attempts are no longer charged against credits or free trials. A start is allowed when the learner's plan (FREE / PLUS / PREMIUM, from active subscription entitlements) has monthly quota left for the mode: `counted this month + open uncounted attempts < limit`. The check runs inside the user-row lock. An attempt is counted (`exam_attempts.counted_at`) at 10% answered or on submit. Resume and audio are not re-gated. The start cap (30 per rolling 24 h) applies to every start. A full mock contains exactly the served skills (Listening + Reading), and its time limit sums the sections. Uncounted ended attempts get no review. The text below describes the superseded credit model and stays for history.

Requirement: package access is checked before creating an attempt; consumption is transactional, concurrency-safe, never double-counted; reuse ADR-005, the `access-feature` gate and `entitlement_usages` idempotency.

PO answer (2026-12-02): a user who buys a package uses the exam features under that package with no extra per-attempt payment. INTERPRETATION recorded by the architect, NEEDS PO CONFIRMATION: all attempt types (Practice, Part Test, Full Mock, and Speaking/Writing evaluation) are covered by the purchased package's entitlement under the existing ADR-005 rules (`tests_total/tests_used` credits and/or TIME_ACCESS), with no separate charge. Whether Practice and Part Test consume a "test" credit or only require a covering feature is an exact-numbers detail. Recommendation (PO-DELEGATED in effect, changeable): keep `entitlement.cost` as per-mode configuration, editable by admin per exam version, defaults Practice 0 (gate only), Part Test 1, Full Mock 1. Because it is configuration, the final numbers are a data decision, not a code change. Open: how this interacts with TIME_ACCESS packages (unlimited attempts within the window?) and whether a credit package without a covering feature row should cover Practice.

Findings from the real code that shape the design:
1. `consume()` is atomic against OVERSPENDING (guarded UPDATE), but its idempotency lookup `where user_id, idempotency_key, feature_key` is a plain read with no DB unique across entitlements. Two parallel calls with the same key could both miss the lookup; with the same entitlement the second `entitlement_usages` insert violates `unique(user_entitlement_id, idempotency_key)` and rolls back (safe); but with two usable entitlements they could charge two different ones (double consumption).
2. The checkout pattern already solves this class of problem: "Parallel request with the same Idempotency-Key lost the race: return the winner's order" (`CheckoutService.php` line 66), via a unique key on the owning row.
3. There is no refund-of-consumption method, though `TEST_REFUNDED` is documented.
4. A denial renders as 403 `forbidden` with no `reason`.

Design: make the attempt row the idempotency owner and call `consume()` inside the same transaction, using a key derived from the attempt, not from the client.

```
POST /api/v1/exams/{slug}/attempts   Idempotency-Key: <client key>   body: { mode }
1. Cheap pre-check (no lock): version published and allows mode; Gate::allows('access-feature', feature_key) when cost >= 0.
2. DB::transaction:
   a. INSERT exam_attempts (user_id, start_key = client key, status IN_PROGRESS, config_snapshot, ...)
      unique(user_id, start_key). Duplicate-key => the first request already won:
      roll back, load the existing attempt, return 200 + Idempotent-Replayed: true. (Concurrent twin blocks on the unique index until the winner commits.)
   b. If config.entitlement.cost >= 1:
      EntitlementService::consume($user, feature_key, 'attempt:'.$attempt->public_id, 'exam_attempt', $attempt->id, cost)
      Throws EntitlementDeniedException => the whole transaction (including the attempt insert) rolls back; response 403.
   c. Store exam_attempts.entitlement_id / entitlement_usage_id (back-reference for audit and refunds).
   d. Create attempt_sections rows (NOT_STARTED).
3. Commit; return 201 with attempt id.
```

Why this satisfies the requirement:
- No double consumption: only the request that wins the `(user_id, start_key)` insert reaches `consume()`; the usage key is unique per attempt (`attempt:{public_id}`), so even a bug that called it twice hits `consume()`'s prior-lookup or the `(user_entitlement_id, idempotency_key)` unique. Resuming, refreshing, or re-opening an attempt never calls `consume()`.
- No overspending: guarded UPDATE in `consume()` (existing); no new locking needed. `consume()` opens its own `DB::transaction`; nested inside ours it becomes a savepoint, so denial rolls back cleanly (to be confirmed by a test in Sprint 8).
- Transactional usage record: the usage row and the attempt commit or roll back together.
- Attempt `reference_type = 'exam_attempt'` (string(64) holds it) and `reference_id` = attempt id link usage to attempt for reports.
- `start_key` being client-supplied but `consume()` key being server-derived prevents a client from replaying one key across different attempts to skip charges, and from colliding keys across users (the unique is per user).

Related rules (PROPOSED):
- Gate-only modes (`cost: 0`, e.g. free practice if the PO decides) call `canAccess` and never write usage.
- Retakes are new attempts and charge again. Resuming and recovery never charge.
- Charge at START (recommended, prevents start-and-abort abuse). Refund only on system failure or admin void, via a NEW method `EntitlementService::refundConsumption(usage)` writing `TEST_REFUNDED` (the type exists in the schema document but not in code); idempotent on the attempt. Policy for expired/abandoned attempts is a PO decision (open question 7).
- Add `reason: entitlement_required` to the 403 produced for denied starts so the UI can offer the packages page (small change to `EntitlementDeniedException`/responder; frontend must branch on `reason`, per API contract).
- Admin preview attempts (`is_preview = true`) bypass entitlement and are excluded from analytics.
- Feature keys per mode (ASSUMPTION; verify against seeded packages): Practice `practice`, Part Test the skill key (`listening`, `reading`, `writing`, `speaking`), Full Mock `mock_test`. Entitlements without feature rows or with `*` cover all (existing behavior).
- Because `usableQuery` is not locking, two simultaneous starts for the last remaining credit are resolved by the guarded UPDATE: the loser gets 403, and its attempt insert rolls back.

## 9. Concurrency summary

| Scenario | Mechanism |
|---|---|
| Double click on Start / retry after timeout | `unique(user_id, start_key)` on attempts, replay returns the winner |
| Two starts, one credit left | Guarded UPDATE in `consume()`, loser rolled back |
| Double submit / two tabs submit | `FOR UPDATE` on the attempt row + terminal-state check |
| Two tabs autosaving | `active_client_id` (409 taken over) + per-question `client_seq` |
| Reordered or retried autosave batches | Upsert only if `client_seq` is higher |
| Submit racing the expiry sweep | Both take `FOR UPDATE` on the attempt; first wins, second sees a terminal state |
| Admin publishes while students attempt | Published versions are immutable; attempts reference the version they started on (`QUESTION_BANK_DESIGN.md`) |
| Deadlocks | Fixed lock order: user (only when granting) -> attempt -> sections -> answers; transaction retries 3 like payment confirmation |

## 10. Answer-key protection

- Keys live in separate tables (`question_answers`, `question_explanations`); client-facing queries and API Resources never join them. Question `payload` JSON is public by construction and its schema forbids key fields.
- Student content endpoints use explicit whitelist Resources. A backend test walks every attempt endpoint response for an IN_PROGRESS attempt and fails if any key, explanation, or transcript field appears (Sprint 14 hardening, written from Sprint 8).
- Practice immediate feedback is a server call `POST /attempts/{attempt}/questions/{question}/check`, allowed only when `feedback.mode = immediate`; it returns correctness for that question only and is rate limited. Part Test and Full Mock configs cannot enable it (config validation rejects it for those modes).
- After a terminal status, `GET /attempts/{attempt}/result` returns keys and explanations according to `feedback.explanations`.
- Listening transcripts are withheld until result time. Audio is served through an authenticated or short-lived signed URL (not a public path); Full Mock audio is not exposed before the section starts.
- Section content is delivered lazily per started section, so later sections of a Full Mock are not scraped early.
- Honest limit: a determined student can still copy or screenshot visible content; the design prevents server-side key leakage, not capture. No lockdown capability is claimed.

## 11. API surface outline (all under `/api/v1`, Sanctum cookie, envelope per ADR-003)

PROPOSED; the formal contract goes to `docs/api/API_CONTRACT.md` per sprint (the as-built file is not edited here).

Student (auth, verified e-mail and onboarding middleware as for other customer routes):

| Method and path | Purpose |
|---|---|
| `GET /exams`, `GET /exams/{slug}` | Catalog of published sets (filters: skill, module, kind, mode), no keys, shows allowed modes |
| `POST /exams/{slug}/attempts` | Create attempt (section 8). 201, or 200 + `Idempotent-Replayed` |
| `GET /attempts`, `GET /attempts/{id}` | My attempts (paginated, owner scoped, foreign ids 404); attempt state, deadlines, saved answers |
| `POST /attempts/{id}/resume` | Claim active client, return state |
| `POST /attempts/{id}/sections/{section}/start` | Start section, set `deadline_at`, return that section's content |
| `PUT /attempts/{id}/answers` | Autosave batch |
| `POST /attempts/{id}/questions/{question}/check` | Practice immediate feedback (configuration gated) |
| `POST /attempts/{id}/sections/{section}/submit`, `POST /attempts/{id}/submit` | Lock and grade |
| `GET /attempts/{id}/result` | Result and review after terminal state |
| Recording endpoints | See `SPEAKING_RECORDING_ARCHITECTURE.md` |

Admin (`role:ADMIN`, `AdminRequest`, audit log on every write):

| Method and path | Purpose |
|---|---|
| `/admin/question-bank/passages`, `/groups`, `/media` (CRUD, `POST .../{id}/revise`) | Bank authoring |
| `/admin/exam-sets` (CRUD), `POST /admin/exam-sets/{id}/versions` | Sets and new draft versions |
| `PUT /admin/exam-versions/{id}` (sections, parts, items, config; DRAFT only) | Composition |
| `POST /admin/exam-versions/{id}/publish`, `.../archive` | Lifecycle |
| `POST /admin/exam-versions/{id}/preview` | Preview attempt (no entitlement) |
| `GET /admin/attempts`, `POST /admin/attempts/{id}/void` | Attempt management |
| `/admin/band-tables`, examiner queue | See scoring doc |

Error `reason` values introduced (frontend branches on these): `entitlement_required`, `attempt_expired`, `attempt_closed`, `attempt_taken_over`, `mode_not_allowed`, `version_not_published`, `section_locked`.

## 12. Frontend architecture notes (UI details live in the UI spec)

- One `exam-player` feature: `ExamPlayerLayout` shell consuming a normalized attempt state; skill workspaces register by skill; question-type answer components register by question type (a typed map, not a plugin framework). Server state through TanStack Query (existing); local player state in a small reducer/context (existing patterns; no new state library, ADR-009).
- The player is a dedicated route outside the dashboard layout (no site chrome), lazy-loaded.
- Audio uses the native `<audio>` element; recording uses native `MediaRecorder` (no dependencies).
- Types for the answer payloads and config are hand-written in `src/api` (as today); shareable with a future mobile client at the contract level only.
- i18n: all player strings through the in-house module (ADR-010); exam content itself is English (IELTS) and is not translated; explanations may carry `en`/`vi` text (see bank doc).

## 13. Operations, security and risks

- New scheduler entry `attempts:expire` (every minute): the only new operational component. Database queue driver already exists; Writing/Speaking AI jobs need queue processing. Phase 1 `docs/operations/RUNBOOK.md` already assumes a supervised `queue:work --tries=3` and a per-minute cron `schedule:run` (verified). If the production hosting (PO-DECIDED direction: "hosting") offers cron but no persistent worker, the fallback is a scheduled `queue:work --stop-when-empty` run from `schedule:run` (details in `SPEAKING_RECORDING_ARCHITECTURE.md` section 6A). Exam timing never depends on the queue or on cron frequency because expiry is also enforced lazily (section 6). Audio and media use the filesystem disk abstraction on a private disk.
- Authorization: attempts, answers, recordings and results are owner-scoped (policy family `OwnedResourcePolicy`, foreign ids 404 per the dashboard convention). Admin endpoints require `admin-access`.
- Logging: no answers, essays, transcripts or audio content in logs; log attempt public id, status transitions, request id.
- Audit: admin publish/archive/void/score override, admin access to recordings (`audit_logs`). Student answering is not audit-logged (volume); attempt rows are the record.
- Performance: attempt open = 1 content read (section), autosave = one upsert batch; Full Mock content is a few hundred KB at most. Index plan in the bank doc. No cache layer needed initially; HTTP caching of immutable content by version id is a later option.
- Risks: (1) the existing session lifetime and 60/min limiter interplay with autosave; (2) entitlement semantics for non-test modes undecided; (3) `consume()` race fixed only by calling convention; a regression test with two parallel starts on MySQL is mandatory; (4) copy-on-write bank complexity (bank doc); (5) Listening timing rules unconfirmed.

## 14. Open questions for the Product Owner

Status after the PO answers of 2026-12-02:

1. PARTLY RESOLVED. PO: package purchase covers exam use with no extra per-attempt payment (interpretation to confirm, section 8). Exact credit numbers: recommendation Practice 0, Part Test 1, Full Mock 1, configurable. Whether Practice is free for all registered users: OPEN.
2. OPEN. Charge at start remains the recommendation. Refund policy for expired/abandoned attempts, and admin void-and-refund: OPEN.
3. RESOLVED (PO-DECIDED direction): no pause in formal modes, following the official standard; Practice is flexible.
4. PARTLY RESOLVED: order is Listening, Reading, Writing in one sitting; Speaking same or separate session (config). Breaks, and leaving between sections for hours or days: OPEN.
5. PARTLY RESOLVED: audio played once, no pause in formal modes (section 4A). The exact Listening transfer/review value: OPEN (config).
6. OPEN. Maximum attempts and retake cooldown.
7. OPEN. Design assumes entitlement is checked at start only.
8. OPEN. Academic vs General Training scope (per exam set or per user profile).
9. OPEN. Feature keys per mode; seeded packages may need `mock_test`/`practice` feature rows.
10. RESOLVED (PO-DELEGATED, recommendation adopted): ADMIN-only evaluation in Phase 2; EXAMINER role deferred (see scoring doc).
11. OPEN (new). Second tab/device behavior beyond the single active client rule; minimum browser/OS (iOS); non-functional numeric targets; WCAG target and extra-time accommodations; speaking re-record in Full Mock.

## 15. Approval history

| Date | Change | Approved by |
|---|---|---|
| 2026-12-02 | Initial Phase 2 proposal (AI-generated, DRAFT) | Pending |
| 2026-12-02 | Applied PO answers (official-standard defaults, entitlement interpretation, hosting fallback); still DRAFT | Pending |
