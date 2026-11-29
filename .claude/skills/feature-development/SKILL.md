---
name: feature-development
description: Guides end-to-end development of an approved product feature, from requirements and design through implementation, testing, and documentation. Use when adding a new feature or making a substantial feature enhancement.
---

# Feature Development Workflow

## Purpose

Provide a consistent workflow for delivering product features
without unnecessary process or implementation complexity.

This is an end-to-end workflow skill.

Main Session remains responsible for coordination and delegation.
This skill does not define a separate Orchestrator Agent.

## Step 1: Understand the Feature

Identify:

- User problem.
- Desired outcome.
- Target users.
- Relevant product domain.
- Existing related capabilities.
- Acceptance criteria.
- Explicit scope and exclusions.

Read the relevant approved documents under:

- `docs/product/`
- `docs/features/`
- `docs/domain/`

Inspect current implementation before proposing new functionality.

## Step 2: Check Requirement Readiness

If requirements are unclear or incomplete:

- Identify the missing product decisions.
- Use the Product Analyst when structured analysis is needed.
- Update the existing grouped feature document.
- Mark new documentation as DRAFT.
- Request Product Owner approval when required.

Do not invent business rules.

Do not proceed with implementation when a required approval is missing.

## Step 3: Determine Necessary Design Work

Evaluate whether the feature requires:

- Architecture changes.
- UI/UX design.
- API changes.
- Database changes.
- AI integration.
- Payment or entitlement changes.

Involve the relevant specialist only when required.

Examples:

- Architect: meaningful system-level changes.
- UI/UX Designer: new or materially changed user experience.
- Database Engineer: schema or migration changes.
- Frontend Engineer: React implementation.
- Backend Engineer: Laravel implementation.
- QA Engineer: test planning and verification.

Do not involve every agent automatically.

## Step 4: Define the Minimum Implementation Scope

Identify:

- Existing functionality to reuse.
- Files and modules likely to change.
- Necessary dependencies.
- Important failure states.
- Acceptance criteria.

Prefer an incremental implementation.

Do not create additional architecture, abstractions, or dependencies
without a concrete requirement.

## Step 5: Implement

Implement only the approved feature scope.

Respect:

- Existing React and Laravel conventions.
- MySQL data rules.
- API contracts.
- Localization.
- Theme requirements.
- Authorization and data privacy.
- Responsive Web behavior.

Do not implement unrelated improvements.

## Step 6: Verify the Feature

Verify applicable behavior:

- Main user journey.
- Validation.
- Permissions.
- Error handling.
- Loading and empty states.
- Data persistence.
- Localization.
- Theme behavior.
- Responsive behavior.
- Subscription and entitlement restrictions when relevant.

Use existing test infrastructure.

Do not claim completion without verification.

## Step 7: Review

When useful, request independent review for:

- Correctness.
- Security.
- Architecture.
- Regression risk.

Use reviewers selectively according to actual risk.

Do not require every review type for every small change.

## Step 8: Documentation and Context

Update relevant existing product, API, database, architecture,
or design documentation when behavior or decisions change.

Keep formal documentation in `docs/`.

Update execution context only when meaningful project state changes.
Main Session owns context management unless explicitly delegated.

## Completion Criteria

A feature is complete when:

- Approved acceptance criteria are satisfied.
- Required implementation is complete.
- Relevant tests and checks are performed.
- Important review findings are resolved or documented.
- Relevant formal documentation is updated.
- Remaining limitations are reported.
