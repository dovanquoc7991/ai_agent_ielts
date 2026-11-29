# Product and Technical Roadmap Context

## Purpose

This file provides a concise view of the intended development direction.

It is not a dated project schedule, approved delivery commitment,
or replacement for a formal product roadmap.

Actual priority and sequencing must be confirmed from approved
product requirements and Product Owner decisions.

## Current Position (verified 2026-11-29)

- **Phase 1 (commerce foundation):** implemented in Sprints 1–5. This covers the design system, public site, auth, customer area, cart and checkout, payments, entitlements and admin.
- **Sprint 6 (QA and release):** in progress, with no sign-off yet. Open items are in `KNOWN_ISSUES.md` (ISSUE-001..004).
- **Phase 2+:** the learning features below. Not started, and the scope still needs approval.

## Overall Direction

1. Establish the Web application foundation.
2. Build the core IELTS learning and assessment experience.
3. Expand AI-assisted learning capabilities.
4. Introduce additional learning and engagement experiences.
5. Deliver subscription and payment functionality according
   to approved business requirements.
6. Consider mobile development after the Web foundation
   and cross-platform requirements are sufficiently understood.

## Indicative Work Areas

### Foundation

- Project setup and architecture.
- Design system.
- Authentication and user profile.
- Localization.
- Theme preferences.
- Core API and database foundations.

### Assessment

- Full Practice Test.
- Full Mock Exam.
- Test progress and results.

### AI Learning

- AI Feedback.
- Transcript.

### Learning and Engagement

- Vocabulary Builder.
- Flashcards.
- Game Practices.
- Video Courses.
- User Analysis and Learning Analytics.

### Monetization

- Payment.
- Subscription.
- Entitlements.
- Usage limits.

### Future Platform

- Evaluate mobile requirements.
- Determine a suitable mobile framework.
- Reuse API contracts, domain logic, and design tokens where appropriate.
- Keep platform-specific UI concerns separate.

## Prioritization Rules

- Approved Product Requirements take precedence over this indicative outline.
- Do not assume a listed feature is already implemented.
- Do not invent delivery dates or commitments.
- Do not independently change feature priorities.
- Do not begin unapproved work merely because it appears in this outline.
- Keep the roadmap concise.
- Update only when project direction or approved priorities meaningfully change.

## Authoritative References

- `docs/product/PRODUCT_REQUIREMENTS.md`
- `docs/product/FEATURE_CATALOG.md`
- `docs/product/USER_JOURNEYS.md`
- `docs/features/`
- `docs/architecture/`
- `docs/decisions/`
