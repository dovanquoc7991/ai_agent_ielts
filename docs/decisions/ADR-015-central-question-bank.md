# ADR-015: Central Question Bank Shared by All Exam Modes

Status: Accepted (Product Owner approval, 2026-12-02; the PO delegated remaining choices to the recommendations recorded here).

## Context
Phase 2 adds Practice, Part Test and Full Mock Test for Listening, Reading, Writing and Speaking. The same passage, audio or question group must be reusable across modes (for example a Reading passage in passage practice, a Part Test and a Full Mock) without copies. Published exams must stay reproducible for existing attempts. IELTS has many question types; a table per type is undesirable. Phase 1 has no assessment tables (verified); it provides MySQL 8.4 only (ADR-007), the entitlement model (ADR-005), `api/v1` (ADR-003) and forward-only migrations.

## PO update (2026-12-02)
- Content: PO-DECIDED that admins author all test content and ensure no copyrighted exam material is used. No licensed-content import pipeline; a minimal origin/attestation field (`source` plus an "original content" confirmation) is recommended in `QUESTION_BANK_DESIGN.md` section 4. The licensing question is closed; responsibility sits with admins and the PO.
- Media (Listening audio, images) use the filesystem disk abstraction on a private disk, compatible with the hosting storage direction (ADR-016).
- Entitlement: PO says a purchased package covers exam use with no extra per-attempt payment; the architect's interpretation (per-mode configurable `entitlement.cost`, defaults Practice 0, Part Test 1, Full Mock 1) needs PO confirmation (`EXAM_ENGINE_ARCHITECTURE.md` section 8).
- Status unchanged: DRAFT / Proposed, not approved. Still open: Academic vs General Training scope, final question-type list.

## Decision (proposed)
- One bank: `media_assets`, `passages`, `question_groups`, `questions`, `question_answers`, `question_explanations`. Exams reference bank rows through `exam_sets` > `exam_versions` > `exam_sections` > `exam_parts` > `exam_items`. Execution data (`exam_attempts`, `attempt_sections`, `attempt_answers`, recordings, scoring) is separate from content, and configuration (on versions) is separate from attempts (`config_snapshot`).
- Question types are a code-level enum with a per-type payload validator and scorer. Questions carry a validated JSON payload; no table per type, no `question_types` or `skills` tables.
- Answer keys and explanations live in separate tables never joined by student-facing endpoints.
- Versioning: aggregate copy-on-write. Passages, question groups (with children) and media assets are revisioned (`lineage_id`, `revision`); anything referenced by a published exam version is frozen and never updated. Attempts reference the exam version plus a configuration snapshot.
- Behavior is configuration: mode plus version/section configuration decide timers, navigation, feedback, audio rules and entitlement cost.
- Numbering is computed per exam item at publish, so one group has different numbers in different exams.
- Academic and General Training via a `module` attribute.

Details: `docs/architecture/QUESTION_BANK_DESIGN.md`, `docs/architecture/EXAM_ENGINE_ARCHITECTURE.md`.

## Alternatives Considered
- A separate question store per mode: duplicates content, contradicts the confirmed requirement.
- Full JSON snapshot per exam version: easy reproducibility, but duplicated content, no usage queries or item analysis, harder reuse.
- A table per question type or EAV for payloads: many migrations or untypeable data; JSON with validators is simpler. Cost: no DB-level constraints on payload fields (mitigated by validation and tests).
- Per-entity revisions for every table: flexible but complex; the group is the sufficient unit.
- Dynamic question-type practice selected live from the bank: deferred; curated practice sets share one execution path.

## Consequences
- New tables and a content-management admin area (Sprint 7); no change to Phase 1 tables.
- Editing published content means creating a revision; admin UX must make that clear.
- Maintenance: one validator and scorer per question type, JSON schema discipline, revision cleanup.
- Operations: media storage on a private disk; MySQL JSON usage must be verified on 8.4.
- Open items for the PO are listed in `QUESTION_BANK_DESIGN.md` section 12 and `EXAM_ENGINE_ARCHITECTURE.md` section 14.
