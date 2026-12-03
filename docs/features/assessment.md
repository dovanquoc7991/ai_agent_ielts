# Assessment Domain

Status: DRAFT

## 1. Full Practice Test

### Purpose
Allow learners to practice individual IELTS skills and question types.

### Skills
- Listening
- Reading
- Writing
- Speaking

### Proposed Capabilities
- Browse and select practice tests.
- View instructions and test information.
- Start and manage practice sessions.
- Answer questions using suitable interaction types.
- Save progress where supported.
- Submit answers.
- View results and explanations.
- Review previous attempts.

### Reference
IELTSX provides computer-delivered practice, Reading explanations and Listening audio.

## 2. Full Mock Exam

### Purpose
Simulate a complete IELTS examination experience.

### Proposed Capabilities
- Full exam configuration.
- Timed examination sessions.
- Skill sequence and exam instructions.
- Answer navigation and review.
- Submission and completion handling.
- Results and performance summary.
- Historical attempts.

## 3. Shared Requirements

- Question bank and content management.
- Question types and answer validation.
- Test versioning.
- Session state management.
- Time tracking.
- Scoring rules.
- Attempt history.

## 4. Phase 2 Direction (DRAFT, added 2026-12-02)

Detailed requirements: `docs/product/PHASE_2_REQUIREMENTS.md`. Delivery plan: `docs/product/PHASE_2_ROADMAP.md` (Sprints 7-14). Nothing here is approved.

### Three delivery modes (proposed)
- Practice: flexible timing, immediate or delayed feedback, explanations, retry; per question type, part or passage. This refines section 1.
- Part Test: exam-like single part with configurable timer and navigation; no answer key during the test; result after submit.
- Full Mock Test: full Listening, Reading, Writing and Speaking workflow (refines section 2).

Behaviour of each mode comes from configuration, not hard-coded components.

### Central Question Bank (Product Owner decision A)
One shared bank feeds all modes; the same passage, audio, question group or question is reused across exam configurations without duplication. Published exam versions are immutable for existing attempts.

### Integrated Speaking (Product Owner decision B)
Speaking is recorded in the browser inside the Full Mock Test and is also available as independent Practice. Recordings are stored privately outside relational tables, with chunked upload, retry and locking on submission.

### Exam UI reference (Product Owner decision C)
The Inspera Assessment Player is the primary UX reference. It has not yet been inspected (access returned HTTP 403); player behaviour not verified against it is marked as an assumption. The PO decided to proceed on the documented assumptions; screenshots remain an optional later verification.

### Entitlements
Attempts are authorised through the Phase 1 `access-feature` gate and `EntitlementService` (ADR-005). PO direction: a package buyer uses exam features with no extra per-attempt charge (interpretation to confirm); per-mode `entitlement.cost` is configuration (OQ-17).

### Content, exam rules and scoring (PO answers, still DRAFT)
- Admins author all content; no licensing workflow (closed).
- Exam rules follow the official IELTS standard as configurable defaults (PO to verify).
- Band tables are admin-editable and versioned with indicative seed values; AI scores are "estimated", admin-reviewed scores "verified"; evaluation is ADMIN-only in Phase 2.
- AI use only for Writing/Speaking with disclosure and consent; audio stored on a private filesystem disk, hosting backend configurable.

## 5. Open Questions

The Phase 2 open questions (OQ-1 to OQ-22) are tracked with status in `docs/product/PHASE_2_REQUIREMENTS.md` section 11. Still open for the PO:

- Academic or General Training support (OQ-2) and the final question-type list (OQ-3).
- Listening transfer-time value; Reading highlight/notes (OQ-5, OQ-6).
- Speaking re-record in Full Mock (OQ-10).
- Second tab/device behaviour (OQ-12).
- Retake limits, cooldown and abandoned/expired refunds (OQ-14).
- Analytics metrics and gating (OQ-16).
- NFR numeric targets, minimum browser/OS (OQ-19); WCAG target and extra-time accommodations (OQ-21).
- AI vendor and budget (OQ-7, OQ-18); whether verified scoring is paid (OQ-9).
- Sprint 6 sign-off dependency (OQ-22).

Resolved or decided in direction: reference handling (OQ-1), Listening replay and exam rules (OQ-4, OQ-5), AI approach (OQ-7), evaluator role (OQ-8), retention (OQ-11), content licensing (OQ-13, OQ-20), scoring/bands (OQ-15), entitlement (OQ-17).
