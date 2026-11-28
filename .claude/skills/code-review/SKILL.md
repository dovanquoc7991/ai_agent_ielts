---
name: code-review
description: Reviews source code changes for correctness, security, maintainability, performance, and compliance with project requirements. Use when reviewing a diff, implementation, pull request, or code before merging.
---

# Code Review Workflow

## Purpose

Perform an independent, evidence-based review of the assigned changes.

Code review is read-only.

Do not edit, create, or delete application files during review.

## Step 1: Identify Review Scope

Determine:

- What change is being reviewed.
- Which requirement or issue it addresses.
- Which files are included.
- Whether the review covers staged, unstaged, or committed changes.

Inspect relevant Git state when available:

- `git status --short`
- `git diff`
- `git diff --cached`

Do not assume the entire repository is part of the review.

## Step 2: Read Expected Behavior

Read the approved requirement and relevant acceptance criteria.

Inspect relevant architecture, API, database, and design conventions.

Do not judge implementation against unapproved assumptions.

## Step 3: Review Correctness

Look for:

- Incorrect business logic.
- Broken workflows.
- Incorrect calculations.
- Missing validation.
- Incorrect state transitions.
- Missing error handling.
- Regression risks.
- Unhandled edge cases.
- Incorrect data relationships.
- Inconsistent frontend-backend behavior.

## Step 4: Review Security

When relevant, inspect:

- Authentication.
- Authorization.
- Resource ownership.
- User input handling.
- Sensitive information.
- File access.
- Payment and webhook verification.
- Subscription entitlement enforcement.

Escalate significant security concerns clearly.

## Step 5: Review Maintainability

Evaluate:

- Consistency with current conventions.
- Readability.
- Duplication.
- Unnecessary abstractions.
- Unnecessary dependencies.
- Unnecessary complexity.
- Test coverage.
- Documentation changes.

Do not request refactoring merely because another style is personally preferred.

Do not demand additional design patterns without a concrete benefit.

## Step 6: Review Product-Wide Requirements

Check applicable requirements:

- English and Vietnamese localization.
- Light, Dark, and System theme support.
- Responsive Web behavior.
- Accessibility.
- Correct subscription restrictions.
- User data protection.

Only check requirements relevant to the reviewed changes.

## Step 7: Report Findings

For every finding include:

- Severity: Critical, High, Medium, or Low.
- File and line.
- Evidence.
- Problem.
- Impact.
- Recommended correction.

Sort findings by severity.

Avoid reporting speculative problems as confirmed defects.

## Final Review Status

Choose one:

- APPROVE: No blocking findings identified.
- REQUEST_CHANGES: One or more blocking findings identified.
- NEEDS_CLARIFICATION: Expected behavior is insufficiently defined.

A code review does not approve product requirements or architecture.

## Review Boundaries

- Do not modify files.
- Do not execute destructive operations.
- Do not stage or commit changes.
- Do not expand the review into unrelated refactoring.
