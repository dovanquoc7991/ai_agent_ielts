---
name: test-and-debug
description: Reproduces, investigates, tests, diagnoses, and fixes software defects. Use when debugging errors, investigating failing tests, diagnosing incorrect behavior, or verifying bug fixes.
---

# Test and Debug Workflow

## Purpose

Diagnose problems using evidence and make the smallest justified fix
when fixing the issue is within the assigned scope.

Do not guess and apply random changes.

## Step 1: Understand the Failure

Identify:

- Expected behavior.
- Actual behavior.
- Reproduction steps.
- Environment.
- Relevant feature or module.
- Error message or test failure.
- Recent related changes.

Clarify whether the task is:

- Diagnosis only.
- Test creation.
- Bug fixing.
- Regression verification.

Do not modify code during a diagnosis-only task.

## Step 2: Reproduce the Problem

Use the smallest reliable reproduction.

Inspect relevant:

- Logs.
- Stack traces.
- Test output.
- Browser or network errors.
- API responses.
- Database state where safe.
- Configuration.

Avoid destructive actions.

Do not expose secrets or user-sensitive data.

## Step 3: Isolate the Cause

Investigate likely causes systematically:

- Incorrect business logic.
- Invalid or missing data.
- Input validation.
- Authorization.
- API contract mismatch.
- State management.
- Race conditions.
- Database constraints.
- Environment configuration.
- External service failure.

Separate confirmed causes from hypotheses.

Do not report an unverified guess as the root cause.

## Step 4: Establish a Baseline

Run the relevant existing tests or checks before fixing when practical.

Record:

- Existing failures.
- New failures.
- Environment-related failures.
- Tests that cannot run.

Do not attribute pre-existing failures to the current change.

## Step 5: Determine the Smallest Fix

When fixing is assigned:

- Fix the actual root cause where known.
- Change only the necessary files.
- Preserve existing behavior outside the defect.
- Avoid unrelated refactoring.
- Avoid adding dependencies without justification.
- Do not suppress errors merely to make tests pass.

If the root cause requires changes outside the assigned scope,
report the requirement to Main Session.

## Step 6: Add or Update Tests

Add the smallest useful regression test.

Verify:

- The original failure is reproduced before the fix when possible.
- The expected behavior passes after the fix.
- Relevant edge cases are handled.
- Existing behavior is preserved.

Follow the existing test framework and conventions.

## Step 7: Verify

Run relevant tests and checks.

When applicable, verify:

- Frontend behavior.
- Backend API behavior.
- Database persistence.
- Permissions.
- Localization.
- Themes.
- Responsive behavior.

Do not run destructive production operations.

## Step 8: Report Findings

Return:

1. Problem summary.
2. Reproduction steps.
3. Confirmed root cause or remaining hypotheses.
4. Files changed, if any.
5. Tests added or executed.
6. Actual results.
7. Remaining risks.

## Completion Criteria

A debugging task is complete when the problem is understood,
the assigned fix is implemented when requested, and relevant
verification results are reported accurately.
