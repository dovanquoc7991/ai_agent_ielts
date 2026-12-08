# Central Question Bank and Exam Data Design (Phase 2)

Status: APPROVED (Product Owner approval, 2026-12-02). Remaining open questions resolve to their recommended defaults; external prerequisites (verification of timings and seed band tables, hosting capabilities, AI vendor and budget) stay open and are tracked in PHASE_2_REQUIREMENTS.md section 11.
Owner: architect. Database review by `database-engineer` is required before any migration.
Decision record: `docs/decisions/ADR-015-central-question-bank.md`.
Related: `EXAM_ENGINE_ARCHITECTURE.md` (lifecycle, entitlement), `SPEAKING_RECORDING_ARCHITECTURE.md`, `SCORING_AND_ANALYTICS.md`.
`docs/database/SCHEMA.md` remains the as-built record and is NOT edited by this proposal; on approval and implementation the tables below move there.

PO answers applied (2026-12-02; stays DRAFT, nothing approved): content is authored by admins themselves and admins ensure no copyrighted exam material is used (PO-DECIDED). Consequence: no licensed-content import pipeline; a minimal content-origin/attestation field is recommended (section 4, passages/question_groups/media_assets); Listening audio and other media use the filesystem disk abstraction on a private disk (hosting-compatible, `SPEAKING_RECORDING_ARCHITECTURE.md` section 6A).

## 1. Phase 1 conventions reused (verified)

| Convention | Source |
|---|---|
| MySQL 8.4 only, InnoDB, utf8mb4, forward-only migrations (empty `down()`), never edit applied migrations | ADR-007, `.claude/rules/database/mysql.md`, `docs/database/SCHEMA.md` |
| `id` bigint internal; `public_id` ULID string(26) for anything exposed (orders, payments) | SCHEMA.md section 1 |
| Enums stored as strings backed by PHP enums, `canTransitionTo` | SCHEMA.md section 5 |
| Timestamps `timestamp` columns, UTC (`app.timezone = UTC`), API output ISO 8601 | `backend/config/app.php`, API_CONTRACT conventions, migration `create_entitlement_tables` |
| `restrictOnDelete` for history, `cascadeOnDelete` only for pure child rows, soft delete = archive | SCHEMA.md section 1 |
| JSON only for flexible attributes | `.claude/rules/database/mysql.md` |
| `entitlement_usages.reference_type/reference_id` already hold the attempt link | `2026_11_28_100300_create_entitlement_tables.php` |

Time handling for Phase 2: all timestamps stored UTC. Durations are integers (milliseconds or seconds), never intervals. The server decides every authoritative time (`started_at`, `deadline_at`, `submitted_at`); client times are advisory and, if stored at all, are suffixed `client_` (for example `client_saved_at`). Timestamp precision follows Phase 1 (seconds). Sub-second precision is NOT required: deadlines and grace are in seconds. User-local display uses `Intl` in the browser (ADR-010). Exam dates in the profile remain `date` (no zone).

## 2. Design principles

1. One bank, many exams: content rows are referenced, never copied per mode. Practice, Part Test and Full Mock reference the same passage/group rows.
2. Content versus execution: bank and exam tables hold authored content; attempt tables hold what a student did. Attempts reference content by id and never edit it.
3. Configuration versus attempts: mode configuration lives on exam versions; the resolved configuration is snapshotted onto the attempt.
4. Published means immutable. Edits after publication create a new revision (copy-on-write); no row referenced by a published version is ever updated.
5. Question types are code, not tables: a PHP backed enum `QuestionType` plus a per-type payload validator. A new type needs code and a validator, not a migration.
6. Keys are structurally separated from client-visible content.

## 3. Entity list (PROPOSED)

Logical entities from the brief mapped to proposed tables. Skills and question types are intentionally enums, not tables (they are fixed code-level vocabularies; a table would add joins and admin UI with no data to manage).

| Group | Table | Purpose | Brief entity |
|---|---|---|---|
| Bank | `media_assets` | Audio, images, diagrams (metadata; bytes on a filesystem disk) | media_assets |
| Bank | `passages` | Reading passage, Listening section (audio + optional transcript), shared stimulus | passages |
| Bank | `question_groups` | A set of questions of one type sharing instructions, option list/word bank, diagram, optionally a passage. Unit of reuse and versioning | question_groups |
| Bank | `questions` | One numbered, scorable slot (or a Writing task / Speaking prompt) | questions |
| Bank | `question_answers` | Accepted answers (key); separate from `questions` | question_answers |
| Bank | `question_explanations` | Explanation per question, locale map | (explanations) |
| Exam | `exam_sets` | Stable container identity (title, slug, kind, module, current published version) | exam_sets |
| Exam | `exam_versions` | Immutable once published; carries configuration | exam_versions |
| Exam | `exam_sections` | A skill block inside a version (Listening, Reading, Writing, Speaking) | exam_sections |
| Exam | `exam_parts` | Listening part / Reading passage / Writing task / Speaking part; may bind a passage | exam_parts |
| Exam | `exam_items` | Ordered reference from a part to a question group, with computed numbering | exam_items |
| Execution | `exam_attempts` | One student attempt, mode, config snapshot, status, deadlines, entitlement link | exam_attempts |
| Execution | `attempt_sections` | Per-section status and deadline (Full Mock sequencing and timers) | (new) |
| Execution | `attempt_answers` | One row per question per attempt | attempt_answers |
| Execution | `speaking_recordings` | One finalized recording per attempt question/take; metadata only | speaking_recordings |
| Execution | `recording_segments` | Chunk-level upload tracking | recording_segments |
| Result | `scoring_records` | Raw score, band, source (auto/AI/examiner), estimated or verified | scoring_records |
| Result | `examiner_feedback` | Human comments and criterion notes on a scoring record | examiner_feedback |
| Config | `band_conversion_tables`, `band_conversion_rows` | Configurable raw-to-band tables | (scoring) |

Not created: `skills`, `question_types`, `question_options` (options are part of the typed payload, section 5; they are never queried individually), a table per question type.
Reused Phase 1 tables: `users`, `user_entitlements`, `entitlement_features`, `entitlement_usages`, `audit_logs`.

## 4. Columns, keys, indexes (design level)

All tables: `id` bigint PK, `created_at`, `updated_at`. FKs `restrictOnDelete` unless stated. Types are indicative; the database-engineer finalizes.

### media_assets
`public_id` ULID unique; `kind` (AUDIO, IMAGE, DIAGRAM); `disk` string(32); `path` string(255) (generated name, never user input); `mime_type` string(100); `size_bytes` bigint; `duration_ms` int null (audio); `width/height` int null; `sha256` char(64); `original_name` string(190) null (display only); `alt_text` JSON null (`{en, vi}`); `status` (UPLOADED, READY, REJECTED); `uploaded_by` FK users.
Indexes: unique(public_id), index(sha256) (dedupe), index(kind, status). Immutable: replacing a file creates a new asset row. Files are content-addressed by generated path, so a revision never changes bytes under a published version.

### passages
`public_id` unique; `lineage_id` bigint (first revision's id, groups all revisions); `revision` smallint; `skill` (LISTENING, READING); `module` (ACADEMIC, GENERAL_TRAINING, BOTH); `title`; `body` mediumtext null (sanitized structured text/HTML subset for Reading); `audio_asset_id` FK media_assets null (Listening); `transcript` mediumtext null (admin and post-result only); `status` (DRAFT, READY, ARCHIVED); `frozen_at` timestamp null; `created_by` FK users.
Indexes: unique(lineage_id, revision), index(skill, module, status). Full-text on title is deferred (Phase 1 also defers search).

### question_groups
`public_id` unique; `lineage_id`; `revision`; `skill` (LISTENING, READING, WRITING, SPEAKING); `module`; `question_type` string(40) (enum); `passage_id` FK passages null; `title` string(190); `instruction` text (en); `payload` JSON (group-level typed payload: shared option list, word bank, diagram/table template, media ids); `scoring_mode` (ORDERED, UNORDERED_SET; e.g. "choose TWO" answers any order); `difficulty` tinyint null (assumption: PO may not want it); `tags` JSON null; `status` (DRAFT, READY, ARCHIVED); `frozen_at` null; `created_by`.
Indexes: unique(lineage_id, revision), index(skill, question_type, module, status) (practice by question type), index(passage_id).
Group is the revision unit: revising a group copies its questions, answers and explanations as new rows.

### questions
`question_group_id` FK cascadeOnDelete (pure child; revisions are separate groups, deletes only of never-frozen drafts); `position` smallint; `marks` tinyint default 1; `payload` JSON (typed prompt, per-question options, blank metadata; NEVER contains keys); `slot_label` string(20) null.
Unique(question_group_id, position). Number shown to the student is NOT stored here (a question has different numbers in different exams); it is computed per exam item (section 7).

### question_answers (key)
`question_id` FK cascadeOnDelete; `value` string(500) (accepted answer in canonical authoring form); `normalized` string(500) (precomputed per the scoring normalization rules, indexed for exact match); `position` smallint (slot index for multi-blank questions); `is_primary` bool; `meta` JSON null (e.g. word limit, allowed variants).
Index(question_id, position). Several rows per question = alternative accepted answers. Writing/Speaking questions have no rows (rubric scoring).

### question_explanations
`question_id` FK unique cascadeOnDelete; `body` JSON `{en, vi}` (text with optional evidence reference such as paragraph label or audio timestamp).

### exam_sets
`public_id` unique; `slug` unique; `title`; `kind` (FULL_MOCK, PART_TEST, PRACTICE; PRACTICE renamed SKILL_TEST on 2026-12-08) (catalog grouping and default allowed modes, not behavior); `skill` null (null for Full Mock); `module`; `status` (DRAFT, PUBLISHED, ARCHIVED); `current_version_id` FK exam_versions null; `created_by`; soft deletes (archive).
Indexes: unique(slug), index(status, kind, skill, module).

### exam_versions
`exam_set_id` FK; `version` smallint; `status` (DRAFT, PUBLISHED, ARCHIVED); `config` JSON (per-mode overrides; schema in engine doc section 4); `allowed_modes` JSON (list); `published_at`, `published_by` FK users null; `content_hash` char(64) null (hash of ordered item ids and config at publish, tamper and reproducibility check); `notes` text null.
Unique(exam_set_id, version). Once PUBLISHED no UPDATE is allowed except status -> ARCHIVED (service-enforced and unit tested; a MySQL trigger is NOT proposed).

### exam_sections / exam_parts / exam_items
- `exam_sections`: `exam_version_id` FK cascade (child of a draft; published rows are never deleted), `skill`, `position`, `title`, `config` JSON null (section overrides). Unique(exam_version_id, position).
- `exam_parts`: `exam_section_id` FK cascade, `position`, `label` (e.g. "Part 1", "Passage 2", "Task 1"), `passage_id` FK null, `instruction` text null. Unique(exam_section_id, position).
- `exam_items`: `exam_part_id` FK cascade, `position`, `question_group_id` FK, `number_start` smallint, `number_end` smallint (computed at publish, section 7). Unique(exam_part_id, position), index(question_group_id) (usage lookups: "where is this group used").
Publish validation: each item's group `passage_id` equals the part's passage (or null); group/passage frozen; media READY.

### exam_attempts
`public_id` ULID unique; `user_id` FK; `exam_version_id` FK; `mode` (PRACTICE, PART_TEST, FULL_MOCK; PRACTICE renamed SKILL_TEST on 2026-12-08); `status`, `result_status` (engine doc section 5); `is_preview` bool; `config_snapshot` JSON; `start_key` string(100); `active_client_id` string(36) null; `entitlement_id` FK user_entitlements null; `entitlement_usage_id` FK entitlement_usages null; `started_at`, `deadline_at` null, `submitted_at` null, `last_activity_at`; `last_position` JSON null.
Unique(user_id, start_key) (idempotent creation). Indexes: (user_id, status, started_at), (status, deadline_at) (expiry sweep), (exam_version_id).

### attempt_sections
`exam_attempt_id` FK cascade-free (restrict), `exam_section_id` FK, `status`, `started_at`, `deadline_at`, `submitted_at`. Unique(exam_attempt_id, exam_section_id); index(status, deadline_at).

### attempt_answers
`exam_attempt_id` FK, `question_id` FK, `answer` JSON null (typed value; Writing carries the text), `client_seq` int unsigned, `is_flagged` bool, `answered_at` timestamp (server receipt), `is_correct` bool null, `marks_awarded` decimal(4,1) null (set at grading), `word_count` int null.
Unique(exam_attempt_id, question_id) (upsert target; duplicate-safe); index(question_id) for item analysis. Rows are created on first answer or flag (an unanswered question has no row; summaries derive from the plan).

### speaking_recordings / recording_segments
Protocol in `SPEAKING_RECORDING_ARCHITECTURE.md` section 3: `speaking_recordings(public_id, exam_attempt_id, question_id, client_recording_id, take_no, status, mime_type, duration_ms, size_bytes, sha256, disk, path, segment_count, finalized_at, locked_at, retain_until, deleted_at)` unique(exam_attempt_id, question_id, client_recording_id), unique(exam_attempt_id, question_id, take_no); `recording_segments(speaking_recording_id, seq, size_bytes, sha256, path, received_at)` unique(speaking_recording_id, seq). No audio bytes in any table.

### scoring_records / examiner_feedback / band tables
Defined in `SCORING_AND_ANALYTICS.md` section 6. Append-only: a correction inserts a new record that `supersedes_id` the old one.

### Content origin and attestation (recommendation, kept minimal)

Applies to `passages`, `question_groups` and `media_assets` (the aggregates that carry authored material). Add two columns each: `source` string(190) null (free text: where the material came from, e.g. "authored by <admin>", or a reference to the original work the admin wrote), and `original_content_confirmed_at` timestamp null plus `original_content_confirmed_by` FK users null (the admin ticked "I confirm this is original content and contains no copyrighted exam material"). Rules: publishing an exam version fails validation if any referenced passage, group or media asset lacks the confirmation (PROPOSED check); the admin UI shows a short copyright policy note beside the checkbox. Responsibility for the declaration sits with the admins and the PO (PO-DECIDED); the platform records who declared and when, it does not verify originality. Not proposed: a licensed-import pipeline, license/rights tables, per-item license types, plagiarism detection. If an admin later imports third-party licensed material, that is a new requirement needing a PO decision and a design change (the free-text `source` is the extension point). Copyright text and whether confirmation is per item or per upload batch: OPEN, wording to approve.

## 5. Many question types without a table per type

Mechanism: `question_groups.question_type` (enum) selects a PHP class pair, registered in one map: a payload validator (admin authoring) and an answer validator + scorer (runtime). Both group and question carry a `payload` JSON.

PROPOSED type vocabulary (names are ours; the IELTS task types are from general knowledge of the test and should be reviewed by the content owner):

| Skill | Types |
|---|---|
| Reading | `MULTIPLE_CHOICE_SINGLE`, `MULTIPLE_CHOICE_MULTI`, `TRUE_FALSE_NOT_GIVEN`, `YES_NO_NOT_GIVEN`, `MATCHING_HEADINGS`, `MATCHING_INFORMATION`, `MATCHING_FEATURES`, `MATCHING_SENTENCE_ENDINGS`, `SENTENCE_COMPLETION`, `SUMMARY_COMPLETION` (free text or word bank), `NOTE_TABLE_FLOWCHART_COMPLETION`, `DIAGRAM_LABEL_COMPLETION`, `SHORT_ANSWER` |
| Listening | `MULTIPLE_CHOICE_SINGLE/MULTI`, `MATCHING`, `PLAN_MAP_DIAGRAM_LABELLING`, `FORM_NOTE_TABLE_FLOWCHART_SUMMARY_COMPLETION`, `SENTENCE_COMPLETION`, `SHORT_ANSWER` |
| Writing | `WRITING_TASK_1_ACADEMIC`, `WRITING_TASK_1_GENERAL`, `WRITING_TASK_2` |
| Speaking | `SPEAKING_PART_1`, `SPEAKING_PART_2` (cue card), `SPEAKING_PART_3` |

Reading passage convention: each lettered paragraph of a body starts with `<strong>A</strong>` (a leading strong tag whose text is the single letter). `MATCHING_HEADINGS` / `MATCHING_INFORMATION` questions may carry an optional `payload.paragraph` (one capital letter A-Z) so the player can place the slot at that paragraph; see the payload table in `docs/api/API_CONTRACT.md`.

Answer value shapes (client to server, in `attempt_answers.answer`): `{choice: "B"}`, `{choices: ["A","C"]}`, `{text: "..."}`, `{value: "iv"}` (matching: one question row per item to match, so a value is always scalar-like). Completion with several blanks = several `questions` rows (each numbered). This keeps scoring uniform (one row = one mark).

Payload schema discipline: JSON Schema-like rules implemented as Laravel validation rules per type (no new dependency, ADR-009), executed at admin save and at publish; unknown keys rejected; the public schema has no field that can hold a key. Stored payload carries `schema_version` so a future change migrates content explicitly.
Trade-off recorded: JSON payload loses column-level constraints and SQL-queryability of payload fields. Accepted because payload fields are never filtered on (filters use the real columns: skill, module, question_type, passage); validators plus tests compensate.

## 6. Versioning, immutability and snapshots

Copy-on-write revisions (PROPOSED, see ADR-015 for the alternative):
- Passage, question group (with its questions, answers, explanations) and media asset are the versioned aggregates. Each has `lineage_id` plus `revision`.
- `frozen_at` is set (in the publish transaction) on every passage and group referenced by a published version. A frozen row is never updated; services reject it, and tests prove it.
- Editing frozen content: admin calls revise; the service clones the aggregate as revision N+1 in DRAFT. Published exam versions keep pointing at revision N. A new draft exam version may swap in revision N+1 (the admin UI lists "newer revision available").
- A DRAFT unfrozen row is edited in place.
- Historical reproducibility: an attempt references `exam_version_id`; the version references frozen item rows; the attempt also stores `config_snapshot`. Result review re-reads the frozen rows (question text, accepted answers as they were). Band conversion table id and rubric version are stored on `scoring_records`.
- Practice built from dynamic bank selectors is NOT in the first design: all attempts run on a published version (see Alternatives). Curated practice sets are ordinary `PRACTICE` exam sets. Note 2026-12-08 (product decision): the mode value PRACTICE was renamed SKILL_TEST, and a Skill Test is a real timed test of one whole skill; the kinds are FULL_MOCK, SKILL_TEST and PART_TEST (see `docs/api/API_CONTRACT.md` and `docs/database/SCHEMA.md` section 20). Curated sets are SKILL_TEST or PART_TEST sets.
- Archive: an exam version or set is archived (hidden from the catalog), never deleted while attempts exist (restrict FKs). Bank rows are archived, not deleted, once frozen.
- Deletion of never-frozen drafts is allowed (cascade children).

Alternatives considered:
- Full JSON snapshot per published version or per attempt: simplest reads and trivially reproducible, but duplicates large content per version, makes "where is this passage used" and item analysis hard, and complicates reuse that the PO explicitly requires.
- Row revisions at every entity (passages, groups, questions, options, answers each versioned separately): maximum flexibility, more joins and rules; rejected for complexity.
- Chosen aggregate copy-on-write keeps relational reuse and costs one clone operation in the bank service.

## 7. Ordering and numbering

- Order is explicit integer `position` at every level.
- Student-facing numbers are computed at publish: walking sections, parts, items in order, `exam_items.number_start/number_end` assigns consecutive numbers per section by the count of the group's questions (Reading 1-40, Listening 1-40 as the PO configures). The same group therefore shows different numbers in different exams without any copy.
- Writing tasks and Speaking prompts are not numbered (labelled Task 1/2, Part 1/2/3).
- Answer rows store `question_id`; the display number is looked up through the item.

## 8. Academic and General Training

- `module` on passages, groups and exam sets: `ACADEMIC`, `GENERAL_TRAINING`, `BOTH` (Listening and Speaking content is typically shared; Reading and Writing Task 1 differ). A reusable group can be `BOTH` only if the PO confirms the content is valid for both.
- Writing Task 1 types are separate (`..._ACADEMIC` chart/diagram, `..._GENERAL` letter).
- Band conversion differs for Reading (Academic vs General Training); handled by `band_conversion_tables(skill, module)` (scoring doc).
- A publish check requires that an exam set's content modules are compatible with the set's module.
- Profile preference (which module a student prepares for) is an open question; no `users` change is proposed here.

## 9. Media assets

- Bytes live on a Laravel filesystem disk, never in tables (brief constraint). Content media (audio, images) on a private disk, using the same abstraction as recordings (PO-DECIDED direction: hosting storage now, S3-compatible later; configuration only). Delivered via authenticated route or short-lived signed URL (a signed route streaming from the hosting `local` disk with Range support first; `Storage::temporaryUrl` only if S3 is later adopted). Admin audio upload size must fit the hosting PHP limits (`SPEAKING_RECORDING_ARCHITECTURE.md` section 6A, OPEN until the host is known). Public-bucket delivery of exam audio is not recommended (Full Mock audio would be downloadable before the exam).
- Upload validation: allowed MIME by content sniffing, size caps, image re-encoding to strip metadata (the logo upload already does this for PNG/JPEG/WebP; reuse that approach), audio duration measured server-side.
- Audio format for Listening: choose one widely supported format (for example MP3 or AAC/M4A, MP3 assumed) and support range requests so seeking and iOS playback work. To be verified on target browsers.
- Virus scanning is out of scope (flag in security review).

## 10. Indexing summary (from expected queries)

Catalog: exam_sets(status, kind, skill, module). Practice by type: question_groups(skill, question_type, module, status). Usage lookup: exam_items(question_group_id). Player open: PK lookups by attempt, attempt_sections(attempt), attempt_answers(unique attempt+question). History: exam_attempts(user_id, status, started_at). Expiry sweep: exam_attempts(status, deadline_at), attempt_sections(status, deadline_at). Analytics: attempt_answers(question_id), scoring_records(user via attempt, skill, created_at) (scoring doc). No redundant single-column indexes where a composite leftmost prefix serves (same rule as `social_accounts`).

## 11. Migration strategy versus existing tables

- All changes are NEW additive migrations after `2026_12_02_100000`; no Phase 1 table is altered (the attempt link uses existing `entitlement_usages.reference_type/reference_id`). Optional later: index on `entitlement_usages(reference_type, reference_id)` for attempt lookups (decision at Sprint 8, only if a query needs it).
- Suggested migration grouping: Sprint 7 (bank + exam management tables), Sprint 8 (attempts, sections, answers), Sprint 11 (recordings, segments), Sprint 13 (scoring, examiner feedback, band tables; `scoring_records` may land earlier with Sprint 8 for objective scoring, then be extended additively).
- Backfill: none (no existing assessment data). Seeders: a small demo bank in local/testing only (clearly marked sample content, authored originally; the licensing question is closed by the PO: admins author all content and ensure no copyrighted material is used, see the origin/attestation recommendation in section 4).
- Forward-only, no destructive operations, MySQL 8.4 checks before using JSON features. Concurrency tests (two parallel attempt starts, double submit) must run on MySQL (ADR-007; SQLite is gone, so this is now possible in CI).

## 12. Risks and open questions

Risks: copy-on-write complexity and admin UX for revisions; JSON payload drift without schema discipline; media storage quota on the hosting; originality is attested by admins and not verified by the platform (residual copyright risk sits with admins/PO).
Open questions: (1) OPEN Is `difficulty`/`tags` wanted? (2) OPEN Dynamic question-type practice built from the live bank versus curated sets only? (3) OPEN Explanation languages (en only, or en+vi)? (4) PARTLY RESOLVED: admins author all content (PO-DECIDED); a dedicated content-editor role is not proposed. (5) OPEN Audio format and maximum length/size limits (depends on hosting). (6) OPEN Are Listening transcripts shown after submit? (7) CLOSED (PO-DECIDED): licensing of real IELTS material; no import pipeline. Also OPEN from the PO list: final question-type list and Academic vs General Training scope.

## 13. Approval history

| Date | Change | Approved by |
|---|---|---|
| 2026-12-02 | Initial proposed data design (AI-generated, DRAFT) | Pending |
| 2026-12-02 | Applied PO answers (original admin-authored content, attestation recommendation, hosting media storage); still DRAFT | Pending |
