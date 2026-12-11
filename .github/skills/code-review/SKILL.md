---
name: code-review
description: Independently review source changes for correctness, security, maintainability, performance, and compliance with approved requirements
---
# Code Review Workflow

## Purpose and boundaries

Perform an evidence-based, read-only review. Do not edit, create, or delete application files.

## 1. Identify scope

Determine the change, requirement, included files, and whether staged, unstaged, or committed changes are in scope. Inspect `git status --short`, `git diff`, and `git diff --cached` when available. Do not assume the whole repository is under review.

## 2. Read expected behavior

Read approved requirements and relevant architecture, API, database, and design conventions. Do not judge against unapproved assumptions.

## 3. Review

Check correctness, business logic, workflows, calculations, validation, state transitions, error handling, regressions, edge cases, data relationships, and frontend/backend consistency. Where relevant, inspect authentication, authorization, ownership, input handling, sensitive data, files, payments/webhooks, and entitlements.

Evaluate conventions, readability, duplication, unnecessary abstractions/dependencies/complexity, tests, and docs. Do not demand personal style preferences or speculative refactors. Check only product-wide concerns relevant to the change, such as localization, themes, responsive behavior, accessibility, subscriptions, and user-data protection.

## 4. Report findings

For each finding include severity (Critical/High/Medium/Low), file and line, evidence, problem, impact, and recommended correction. Sort by severity and do not present speculation as a confirmed defect.

Choose a final status:

- **APPROVE** — no blocking findings identified.
- **REQUEST_CHANGES** — one or more blocking findings identified.
- **NEEDS_CLARIFICATION** — expected behavior is insufficiently defined.

A review does not approve product requirements or architecture. Do not run destructive operations, stage, commit, or expand into unrelated work. Return findings to the Orchestrator.
