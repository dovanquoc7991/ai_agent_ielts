---
name: refactoring
description: Improves existing code structure and maintainability while preserving observable behavior. Use when cleaning up duplicated code, simplifying implementation, improving readability, or restructuring existing code.
---

# Refactoring Workflow

## Purpose

Improve existing code without changing its intended external behavior.

Refactoring must solve an actual maintenance or implementation problem.

Do not refactor merely because another style appears more elegant.

## Step 1: Define the Refactoring Objective

Identify:

- The specific code or module.
- The problem being solved.
- Why the current implementation is difficult to maintain.
- What behavior must remain unchanged.
- What files are explicitly in scope.

If no concrete problem exists, do not recommend unnecessary refactoring.

## Step 2: Inspect Existing Behavior

Read relevant implementation and tests.

Identify:

- Public interfaces.
- API contracts.
- Data contracts.
- Important side effects.
- Existing dependencies.
- Current test coverage.

Run relevant existing checks before changing code when practical.

Record baseline failures rather than hiding them.

## Step 3: Select the Smallest Refactoring

Prefer focused changes such as:

- Removing demonstrated duplication.
- Simplifying complex conditions.
- Improving names.
- Extracting a genuinely reusable function.
- Reducing unnecessary coupling.
- Removing dead code when confirmed safe.

Do not automatically:

- Introduce repositories.
- Add service layers.
- Add interfaces.
- Create generic frameworks.
- Split every function or component.
- Replace the entire module.
- Change the architecture.

Every structural change must have a concrete benefit.

## Step 4: Preserve Behavior

Do not change:

- Business rules.
- API behavior.
- Data semantics.
- User workflows.
- Validation behavior.
- Authorization rules.

Any desired behavior change must be handled as a separate
approved feature or bug-fix requirement.

## Step 5: Refactor Incrementally

- Make small changes.
- Preserve existing conventions.
- Avoid unrelated cleanup.
- Verify after meaningful changes.
- Keep the diff focused.
- Avoid changing multiple layers when one is sufficient.

## Step 6: Test for Regression

Run relevant existing tests and checks.

Verify that:

- Existing behavior remains intact.
- API contracts are unchanged.
- Data behavior remains unchanged.
- Relevant user flows still work.
- No new error or regression is introduced.

Update tests only when necessary to validate preserved behavior
or correct inadequate test coverage.

Do not weaken tests to make refactoring pass.

## Step 7: Report

Explain:

- The original problem.
- The focused changes.
- Why maintainability improved.
- Confirmation of behavior preservation.
- Tests and checks performed.
- Any remaining limitations.

## Completion Criteria

Refactoring is complete when the intended structural improvement
is achieved without unintended behavior changes or unrelated scope.
