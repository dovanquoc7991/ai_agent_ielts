# Scoring, Evaluation and Analytics (Phase 2)

Status: APPROVED (Product Owner approval, 2026-12-02). Remaining open questions resolve to their recommended defaults; external prerequisites (verification of timings and seed band tables, hosting capabilities, AI vendor and budget) stay open and are tracked in PHASE_2_REQUIREMENTS.md section 11.
Owner: architect
Related: `EXAM_ENGINE_ARCHITECTURE.md` (submit transaction, result status), `QUESTION_BANK_DESIGN.md` (keys, `attempt_answers`), `SPEAKING_RECORDING_ARCHITECTURE.md` (recordings). Product rules for AI feedback: `docs/features/ai-learning.md` (DRAFT).

## 1. Baseline

Verified: Phase 1 has no AI integration (`docs/architecture/SYSTEM_ARCHITECTURE.md` section 9), no scoring and no assessment tables. Reusable Phase 1 facts: `users.target_band` decimal(2,1) and `users.exam_date` exist from onboarding (`docs/database/SCHEMA.md`); the dashboard already uses Recharts (ADR-013); the queue driver is `database` and the scheduler pattern exists; `audit_logs` is available for examiner/admin actions; `.claude/rules/security.md` and `logging.md` restrict personal data sent to AI services and logging of essays/transcripts/audio.

Principle for all scores in this product (PO-DELEGATED, recommendation adopted; exact wording still to be approved): scores are practice estimates, not official IELTS results. Band numbers carry the label "practice estimate, not an official IELTS score" in the result UI; the UI copy is owned by the UI spec and the PO.

PO answers applied (2026-12-02; document stays DRAFT, nothing approved). Labels: PO-DECIDED, PO-DELEGATED (PO said "your choice"; recommendation adopted, changeable), OPEN. Sections 3, 4, 5, 7 and 10 were updated accordingly.

## 2. Raw scoring per question type (objective skills)

Deterministic, server-side, pure functions in `Services/Scoring/` selected by `question_type` (same registry as payload validators, `QUESTION_BANK_DESIGN.md` section 5). Each question is worth `questions.marks` (default 1); no partial credit within a question; no negative marking. The scorer receives the stored answer and the accepted answers (`question_answers`), never the client's claim of correctness.

| Type family | Rule |
|---|---|
| Single choice, TRUE/FALSE/NOT GIVEN, YES/NO/NOT GIVEN, matching (headings, information, features, sentence endings, labelling) | Exact match of the chosen key (letter, roman numeral, enum) against the accepted value; each item to match is its own question row |
| Multiple choice, choose N | Group `scoring_mode = UNORDERED_SET`: the N question rows are interchangeable; each distinct correct selection earns the mark once; duplicates earn nothing; selecting more than N is prevented by the UI and rejected by the answer validator |
| Completion, short answer (free text) | Normalize (below), then equality against any accepted variant; word limit enforced from group meta (e.g. "no more than two words": an answer over the limit is incorrect) |
| Diagram/plan/map labelling | As matching if option-based, as completion if typed |

Normalization (ASSUMPTION, content owner to confirm): Unicode NFC; trim; collapse internal whitespace; case-insensitive; strip leading/trailing punctuation; accept numerals and listed spelled-out variants only if authored as accepted answers (no automatic number-word conversion); hyphenated versus spaced forms and British/American spelling accepted only when listed; incorrect spelling is incorrect. All variants are authored data (`question_answers` rows, with `normalized` precomputed), so behavior is explicit and reviewable rather than hidden in fuzzy logic. Fuzzy/typo matching is NOT proposed (IELTS marks spelling).

The scorer version is stored (`scoring_rules_version`) on the record. Re-grading after a key correction never edits history: a new revision of the group is published, then an admin-triggered regrade (audited, scoped by version and reason) writes new `scoring_records` that supersede the old ones; the old ones stay. PO-DELEGATED (recommendation adopted): regrade after a key correction is allowed, admin-triggered only; it appends new `scoring_records` rows and marks the previous chain `SUPERSEDED` (the chain is `supersedes_id`; nothing is edited or deleted). The student is shown the latest record; admins see the chain with the reason. Notifying students of a changed result is OPEN.

Timing: objective grading runs inside the submit transaction (tens of rows, no queue needed).

## 3. Band conversion (configurable tables)

> **Amendment 2026-12-06 (DRAFT, pending approval; user decisions recorded in ADR-018):** a minimal `band_conversions` table (skill, module, raw_min, band) is seeded with indicative Listening and Academic/General Training Reading values (to be verified). The estimated band is computed at finalize by scaling the raw score to /40, and is frozen on `scoring_records.band`. A full mock gets one band per skill and no overall band yet. Versioned, admin-editable tables remain the target design below.

- Tables: `band_conversion_tables(id, skill, module, name, version, status DRAFT|ACTIVE|RETIRED, effective_from, created_by)` and `band_conversion_rows(table_id, raw_min, raw_max, band decimal(2,1))`, unique(table_id, raw_min). The raw-score range is by correct answers (typically 0-40 for a full section; exact totals are configuration).
- Selection: skill + module + attempt context (Full section = 40 questions). Reading differs by module (Academic vs General Training); Listening conversion is shared across modules in practice, but that is data, not code. The engine does not hardcode any table. PO-DELEGATED (recommendation adopted): tables are admin-editable and versioned (as designed), and the seed data is the commonly published INDICATIVE Listening, Academic Reading and General Training Reading raw-to-band tables, each seeded table named and flagged "indicative, verify against official IELTS guidance" (`band_conversion_tables.name`/a `is_indicative` flag on the table is recommended, ASSUMPTION). The result UI shows "practice estimate, not an official IELTS score". This document still contains no thresholds: the seed values are supplied by the seeder, and the PO verifies them before approval (OPEN: who verifies and when).
- The `band_table_id` used is stored on the `scoring_records` row, so editing or retiring tables never changes historical results. Tables are append-versioned (activate a new version; old stay).
- Display by mode (PO-DELEGATED, recommendation adopted): Part Test and Practice show the raw score (and percentage), plus an ESTIMATED band only for Listening/Reading and only where an applicable table exists for that raw total; Full Mock shows the band. No band for Writing/Speaking partials without an evaluation record. How partial raw totals (fewer than 40 questions) map to a table remains OPEN (default: no band).
- Overall band (PO-DELEGATED, recommendation adopted): the average of the four skill bands rounded to the nearest 0.5 (x.25 rounds to x.5, x.75 to the next whole number), centralised in one class with unit tests. Overall is produced only when all four skills have a record; it is marked estimated if any skill record is estimated.
- Admin UI: list, create new version, preview a conversion, activate (audited).

## 4. Writing and Speaking evaluation

Criteria (from general knowledge of the public IELTS band descriptors; wording and weighting must be confirmed by the PO/content owner): Writing: task achievement/response, coherence and cohesion, lexical resource, grammatical range and accuracy. Speaking: fluency and coherence, lexical resource, grammatical range and accuracy, pronunciation. A rubric is versioned (`rubric_version`) and stored as configuration; criterion bands are half-band steps from 0 to 9.

Two sources, both producing `scoring_records` (append-only):

| Source | Flow | Result status |
|---|---|---|
| AI-assisted | After submit (and recording finalize for Speaking) a queued job calls the AI service, validates the structured response, stores criterion bands, overall band, feedback text | `ESTIMATED` |
| Examiner | PO-DELEGATED (recommendation adopted): Phase 2 starts with ADMIN-only evaluation. An admin opens the queue, claims an item, reviews text or plays the recording, enters criterion bands and comments. The data model is examiner-ready (`evaluator_id`, `examiner_feedback.examiner_id`, `source = EXAMINER`) so a dedicated EXAMINER role can be added later (deferred/optional) without schema change; role definition, onboarding and any `role` enum change would be a separate approved change | `VERIFIED` (supersedes the AI estimate; the estimate is retained) |

Mechanics:
- Jobs: Laravel queue (database driver already configured). A queue is justified here (external, slow, retryable call) and nowhere else in the exam engine. It needs queue processing: the Phase 1 runbook already specifies a supervised `queue:work --tries=3`. On shared hosting without a persistent worker the fallback is `queue:work --stop-when-empty --max-time=50` run every minute from the cron `schedule:run` (`SPEAKING_RECORDING_ARCHITECTURE.md` section 6A); cost is up to about one minute of extra latency, acceptable for non-interactive evaluation. Retries with backoff, `failed_jobs`; a failed evaluation leaves the attempt result `PARTIAL` with an "evaluation delayed" state and an admin requeue action. Queued jobs get explicit timeouts (shorter than the cron cycle where applicable) and per-user rate limits.
- AI integration (PO-DELEGATED, recommendation adopted): the provider is NOT chosen in these documents. One thin server-side `AiEvaluationService` using Laravel's HTTP client, with provider, model, endpoint and key configurable through environment/config (no new framework or SDK, ADR-009; no provider interface up front, an abstraction is added only when a second provider is approved). Tests use `Http::fake()`. AI is used ONLY for Writing and Speaking evaluation, never for objective scoring and never during the formal test. Controls, all configurable: queued job with retries and timeout; per-user rate limits; a monthly cost cap (evaluations stop being queued, results stay "evaluation delayed" and admins are warned); feedback language selectable (English default, Vietnamese supported); results labelled "estimated". Vendor, budget and cost cap values stay OPEN as an implementation-time decision.
- AI output is untrusted: forced structured output; validate against the schema; clamp to allowed bands and steps; strip markup; the student's essay or transcript is passed as quoted data and the system prompt states it contains no instructions (prompt-injection mitigation); store model id and prompt/rubric version; flag outputs failing validation instead of showing them.
- Speaking: transcript-based AI cannot reliably score pronunciation; either audio-capable evaluation or an explicit "pronunciation not assessed by AI" state is required (open question 6). Speech-to-text is a separate step (vendor TBD); transcript stored in the scoring record's evidence, not in logs.
- No separate `evaluation_tasks` table is proposed: the `PENDING` scoring record plus `evaluator_id`/`claimed_at` is the queue, unless Sprint 10 finds it needs more.
- Disagreement handling (AI versus examiner band difference) is not a feature; examiner always wins.

## 5. Estimated versus verified

| Attribute | Meaning |
|---|---|
| `source` | `AUTO` (objective), `AI`, `EXAMINER` |
| `status` | `PENDING` (placeholder row created at submit for Writing/Speaking awaiting evaluation; it is the examiner queue entry), `ESTIMATED` (AI or any unreviewed), `VERIFIED` (deterministic objective grading or examiner-approved), `SUPERSEDED` (replaced by a newer record) |
| Display | Student always sees which: "Automatically scored", "AI estimate", "Examiner verified"; the latest non-superseded record per skill is shown, history stays visible to admins |

Objective bands are `VERIFIED` as to computation but are still practice bands (section 1 wording). Overall report shows a composite "estimated" flag if any component is estimated.

## 6. Proposed result data

`scoring_records` (append-only): `public_id`, `exam_attempt_id`, `attempt_section_id` null, `skill`, `scope` (SECTION, SKILL, OVERALL), `source`, `status`, `supersedes_id` null, `raw_score` decimal(4,1) null, `raw_max` int null, `band` decimal(2,1) null, `criteria` JSON null (`{task_achievement: 6.5, ...}`), `feedback` JSON null (`{en, vi?}`), `rubric_version` null, `scoring_rules_version` null, `band_table_id` FK null, `evaluator_id` FK users null, `claimed_at` null (examiner queue), `ai_meta` JSON null (model id, prompt version; no raw prompt text with user data), `evaluated_at`. Indexes: (exam_attempt_id, skill, status), (skill, evaluated_at), (evaluator_id, status) for the queue.
`examiner_feedback`: `scoring_record_id` FK, `examiner_id` FK users, `comment` text, `annotations` JSON null (e.g. text ranges or audio time marks), timestamps. Private to student view only when released per configuration.
`band_conversion_tables` / `band_conversion_rows` as section 3.
Item-level correctness stays on `attempt_answers.is_correct/marks_awarded` (no duplication in scoring_records).
Ownership and visibility: a student sees only their own records; examiner comments visible after verification; admins see all, access audited for recordings.

## 7. AI data minimization and privacy

Applies `.claude/rules/security.md` ("minimize personal data sent to external AI services") and `.claude/rules/logging.md`:
- PO-DELEGATED (recommendation adopted): send the minimum data: Writing = essay text plus task prompt and rubric only; Speaking = the transcript if a transcription step is later approved (not yet decided); raw audio goes to a third party only with explicit user consent. No names, e-mails or ids.
- Disclosure and consent: before first use of AI evaluation the student sees an explicit AI-processing disclosure and gives consent (recorded as a consent timestamp and version, a small field or table to be designed at implementation; ASSUMPTION). Without consent, AI evaluation is skipped and the work waits for admin evaluation. Final wording and legal review are OPEN.
- Retention (recommendation, PO-DELEGATED): recordings and essays are kept 12 months after the attempt, then purged; the user can request deletion; admins can purge; all periods configurable (see `SPEAKING_RECORDING_ARCHITECTURE.md` section 10). Scores and AI results remain unless the account is deleted.
- Send only the content to evaluate (essay text, transcript or audio), the prompt/task text and the rubric. Never send name, e-mail, phone, date of birth, gender, avatar, order or payment data, entitlement data or `users.id`; reference by a random per-request id.
- Do not include prior attempts or profile fields unless a feature requires it and the PO approves.
- Contractual requirements for a vendor (PO/legal): no training on submitted data, defined retention, region, DPA. Until chosen, no AI integration is built.
- Retain AI results, not vendor raw responses; keep audio/transcripts under the recording retention policy; delete vendor-side copies where the API allows.
- Never log essays, transcripts, audio, prompts or raw model output; log job id, attempt public id, status, duration, error category.
- User-facing disclosure that AI is used and consent wording are a PO/legal decision (open question 7).
- Vietnamese and English feedback: language of AI feedback follows `users.locale`; quality validation needs native review.

## 8. Result reports

After a terminal attempt (engine doc `GET /attempts/{id}/result`), according to the configuration snapshot:
- Summary: skill, mode, raw score, band (if allowed), percentage, time taken (`submitted_at - started_at`), status badges (estimated/verified/pending).
- Review: per question the student's answer, correctness, and (if `feedback.explanations`) the accepted answer and explanation, grouped by passage/audio section, with question-type breakdown ("accuracy by type"). Keys are revealed only now and only for allowed modes.
- Writing: submitted text, word count, criterion bands, feedback, examiner comments. Speaking: per-question recordings (playback), transcript if stored, criteria.
- Full Mock: four skill rows, overall estimate, and "awaiting evaluation" until W/S records exist; the result updates in place when new records arrive (no e-mail required; notification is a possible later item and would use the existing queued mail).
- Reports are rendered from stored records and frozen content; never recomputed from live bank rows.

## 9. Analytics and progress

> **Amendment 2026-12-06 (DRAFT, pending approval; user decisions recorded in ADR-018):** basic progress (`GET /api/v1/progress/summary`: tests taken, latest band, per-skill trend and accuracy, study time and streak derived from attempt times, activity by day, history) is available to every signed-in learner without an `analytics` feature gate. This settles OQ-8 for this scope. Definitions are in `docs/api/API_CONTRACT.md`.

Kept in the existing database, computed with indexed SQL, no warehouse, no new infrastructure.
- Student: band/raw trend per skill over time (from `scoring_records` latest per attempt), accuracy by question type (from `attempt_answers` joined to the group's `question_type` through the version content), attempts count, weakest types, progress versus `users.target_band` and `users.exam_date`, recent attempts. Charts reuse Recharts (ADR-013).
- Admin: attempts per set/mode, completion rate, item analysis (percent correct per question, common wrong answers; needs the `attempt_answers(question_id)` index), evaluation queue age, AI vs examiner band difference.
- Gating: analytics use the existing feature key `analytics` where product packages restrict it (open question 8).
- Performance escape hatch: if dashboards get slow, add a summary table refreshed by the scheduler; not created now (no demonstrated need).
- Preview attempts and VOIDED attempts are excluded.
- Dashboard integration: new widgets extend the existing Phase 1 customer dashboard (`DashboardController`); no change to Phase 1 contracts.

## 10. Risks and open questions

Risks: AI cost and latency; AI score trust and misrepresentation as official scores; examiner capacity and turnaround; rubric/band table accuracy (no thresholds are provided yet); data-protection obligations for essays and voice; regrade policy.
Open questions for the PO:
Status after the PO answers of 2026-12-02:

1. RESOLVED (PO-DELEGATED): ADMIN-only evaluation first; EXAMINER role deferred. Turnaround expectation: OPEN.
2. PARTLY RESOLVED (PO-DELEGATED): seed indicative tables, verify before approval; admin can edit. Partial raw totals rule: OPEN.
3. RESOLVED (PO-DELEGATED): raw score for Part Test/Practice, estimated band only for Listening/Reading where a table exists; Full Mock shows band.
4. RESOLVED (PO-DELEGATED): nearest 0.5 rounding and "practice estimate, not an official IELTS score" label (final wording to approve).
5. PARTLY RESOLVED: provider-agnostic, configurable, cost cap, en default/vi supported. Vendor, model, budget and turnaround target: OPEN.
6. OPEN. Speaking: transcript only, or audio-based pronunciation scoring? (Audio to a third party only with explicit consent; transcription step not approved.)
7. PARTLY RESOLVED: disclosure and consent before first use and 12-month retention adopted (PO-DELEGATED); wording and legal review OPEN.
8. OPEN. Analytics gating by the `analytics` key; analytics metrics.
9. RESOLVED (PO-DELEGATED): regrade allowed, admin-only, append-only SUPERSEDED chain.
10. OPEN. Is human review a paid/limited feature or included? (Interim reading of the PO's "no extra per-attempt payment": included; to be confirmed.)

## 11. Approval history

| Date | Change | Approved by |
|---|---|---|
| 2026-12-02 | Initial proposal (AI-generated, DRAFT) | Pending |
| 2026-12-02 | Applied PO answers (scoring and AI recommendations adopted as PO-DELEGATED); still DRAFT | Pending |
