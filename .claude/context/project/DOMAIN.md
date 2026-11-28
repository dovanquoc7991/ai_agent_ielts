# Domain Context

## Purpose

This file provides a concise map of the product's business domains.

It does not define detailed business rules, scoring rules, workflows,
or database schemas.

Refer to approved feature specifications and domain documentation
before implementing domain behavior.

## 1. User Management

Responsible for:

- Authentication.
- User profile.
- User preferences.
- Account-related settings.
- UI language preference.
- Theme preference.

References:
- `docs/features/user-management.md`

## 2. Assessment

Responsible for:

- Full Practice Test.
- Full Mock Exam.
- IELTS practice workflows.
- Questions and answers.
- Test attempts and submissions.
- Exam progress and results.

Reference:
- `docs/features/assessment.md`

## 3. AI Learning

Responsible for:

- AI Feedback.
- Transcript.
- AI-assisted learning workflows.
- Evaluation and feedback history.

Reference:
- `docs/features/ai-learning.md`

AI-generated IELTS evaluations must not be represented as official
IELTS results unless an approved requirement explicitly establishes
a different use case.

## 4. Vocabulary Learning

Responsible for:

- Vocabulary Builder.
- Flashcards.
- Vocabulary collections.
- Learning and review progress.

Reference:
- `docs/features/vocabulary-learning.md`

## 5. Gamification

Responsible for:

- Game Practices.
- Learning engagement.
- Practice-related game mechanics.

Reference:
- `docs/features/gamification.md`

## 6. Video Courses

Responsible for:

- Video Courses.
- Course content.
- Learning progression.
- Course-related completion information.

Reference:
- `docs/features/video-courses.md`

## 7. Learning Analytics

Responsible for:

- User Analysis.
- Learning progress.
- Performance summaries.
- Learning insights.

Reference:
- `docs/features/learning-analytics.md`

## 8. Monetization

Responsible for:

- Payment.
- Subscription.
- Plans.
- Entitlements.
- Usage limits.
- Payment transactions.

Reference:
- `docs/features/monetization.md`

Payment provider, pricing, currencies, taxes, trial rules,
renewal policies, and refund policies must not be assumed.

**Implemented:** packages, cart, coupons, orders, payments (manual/test) and entitlements, under ADR-004..006. Future domains must authorize access through the entitlement model (`access-feature` gate).

## 9. Administration and Platform (implemented)

Responsible for:

- Admin back office: packages, users, orders, payments, coupons, settings, FAQ, contact messages and the audit log.
- Public website, SEO, contact form and FAQ.

References:
- `docs/api/API_CONTRACT.md` (Admin API section)
- `docs/operations/RUNBOOK.md`

## Domain Rules

- Keep domain responsibilities clear.
- Reuse existing domain behavior instead of creating duplicate implementations.
- Do not create additional domains without a demonstrated product need.
- Do not invent business rules.
- Confirm unclear rules through approved product documentation
  or the Product Owner.
- Do not treat this summary as a substitute for feature specifications.

## Authoritative References

- `docs/domain/DOMAIN_MODEL.md`
- `docs/features/`
- `docs/product/PRODUCT_REQUIREMENTS.md`
- `docs/product/FEATURE_CATALOG.md`
