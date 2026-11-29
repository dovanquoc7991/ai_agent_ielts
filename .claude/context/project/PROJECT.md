# Project Overview

## Project Identity

**Project:** IELTS Learning Platform

**Purpose:**
Build a digital platform that helps learners prepare for IELTS through
structured practice, mock examinations, AI-assisted learning, and
personalized progress tracking.

## Product Scope

The application is planned to provide:

- Full Practice Test.
- Full Mock Exam.
- AI Feedback.
- Transcript.
- Vocabulary Builder.
- Flashcards.
- Game Practices.
- Video Courses.
- User Analysis and Learning Analytics.
- Authentication and User Profile.
- User Preferences.
- Payment and Subscription.

Refer to `docs/product/FEATURE_CATALOG.md` for the official feature catalog.

## Target Platforms

- Web is the initial development target.
- Mobile is a future development target.
- Web requirements and architecture should consider appropriate
  opportunities for future reuse.
- Do not assume that React Web UI components can be reused directly
  in a future mobile framework.
- The future mobile framework has not been finalized.

## User Experience Requirements

- Support English and Vietnamese application UI.
- Support Light, Dark, and System theme preferences.
- Keep application UI language separate from IELTS learning-content language.
- Provide responsive Web experiences.
- Follow accessibility and usability requirements.

Refer to:
- `docs/product/LOCALIZATION.md`
- `docs/product/THEMING.md`
- `docs/design-system/`

## Product Reference

The following website was supplied as a reference for product research:

https://ieltsx.uz

Use it as a reference for relevant product ideas and user experiences,
not as an authoritative source of this project's requirements.

Do not copy its implementation, assume its business model, or claim
any affiliation with IELTS organizations.

## Authoritative Documentation

Formal product knowledge is maintained in `docs/`.

Key references:

- `docs/product/PRODUCT_BRIEF.md`
- `docs/product/PRODUCT_REQUIREMENTS.md`
- `docs/product/FEATURE_CATALOG.md`
- `docs/product/USER_PERSONAS.md`
- `docs/product/USER_JOURNEYS.md`
- `docs/product/NON_FUNCTIONAL_REQUIREMENTS.md`
- `docs/product/CONSTRAINTS.md`

Feature specifications:
- `docs/features/`

Domain knowledge:
- `docs/domain/`

Architecture:
- `docs/architecture/`
- `docs/decisions/`

API:
- `docs/api/`

Database:
- `docs/database/`

Design:
- `docs/design-system/`

## Project Status

Verified 2026-11-29:

- **Phase 1 is implemented** (Sprints 1–5). It is an e-commerce platform selling IELTS mock-test access packages, made up of:
  - the public site and package catalog;
  - authentication and the customer dashboard;
  - cart, coupons and checkout;
  - `manual`/`test` payments;
  - entitlements;
  - the admin back office.
- Sprint 6 QA and release sign-off are pending (`.claude/context/knowledge/KNOWN_ISSUES.md`).
- **Not implemented:** assessment, AI learning, vocabulary, gamification, video courses, learning analytics, localization and recurring subscriptions. These form the proposed Phase 2+ scope (DRAFT; see `docs/product/PRODUCT_REQUIREMENTS.md` §1).
- The Phase 1 scope excluded courses and video teaching. That exclusion stands until the new scope is approved.

The feature-level implementation status is in `docs/product/FEATURE_CATALOG.md`.

Do not assume that features described above have already been implemented.

Determine actual implementation status by inspecting the repository,
official documentation, and verified project progress.

This file is a concise project overview, not a replacement for
formal requirements or implementation documentation.
