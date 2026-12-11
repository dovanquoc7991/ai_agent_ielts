---
name: test-and-debug
description: Reproduce, investigate, test, diagnose, and fix defects or failing tests using evidence and minimal changes
---
# Test and Debug Workflow

## 1. Understand the failure

Identify expected/actual behavior, reproduction, environment, module, errors, related changes, and whether the request is diagnosis-only, test creation, bug fixing, or regression verification. Do not modify code during diagnosis-only work.

## 2. Reproduce and isolate

Use the smallest reliable reproduction. Inspect relevant logs, stack traces, test output, browser/network errors, API responses, safe database state, and configuration. Avoid destructive actions and exposure of secrets or user data.

Investigate likely causes systematically: business logic, data, validation, authorization, API mismatch, state, races, constraints, environment, and external services. Separate confirmed causes from hypotheses.

## 3. Establish baseline and choose a fix

Run relevant existing checks before fixing when practical; record existing, new, and environment-related failures, and tests that cannot run. Fix the confirmed root cause with the smallest necessary change. Preserve unrelated behavior, avoid speculative refactors/dependencies, and never suppress errors to pass tests. Report scope conflicts to the Orchestrator.

## 4. Add tests and verify

Add the smallest useful regression test. Reproduce before the fix when possible, then verify expected behavior, important edge cases, and existing behavior. Use existing frameworks and run relevant checks. Where applicable, verify frontend, API, persistence, permissions, localization, themes, and responsive behavior. Never run destructive production operations.

## 5. Report

Return problem summary, reproduction, confirmed root cause or remaining hypotheses, files changed, tests added/executed, actual results, and remaining risks. Never report an unverified guess as root cause.

## Completion

The issue is understood, the assigned fix is implemented if requested, and relevant verification is accurately reported to the Orchestrator.
