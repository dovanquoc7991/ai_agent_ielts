---
name: refactoring
description: Improve existing code structure and maintainability while preserving observable behavior
---
# Refactoring Workflow

## 1. Define objective and boundaries

Identify the code/module, concrete maintenance problem, desired improvement, behavior to preserve, and files in scope. Do not recommend refactoring solely for stylistic preference.

## 2. Inspect behavior and baseline

Read implementation and relevant tests. Identify public/API/data contracts, side effects, dependencies, and test coverage. Run existing checks before changes when practical and record baseline failures honestly.

## 3. Choose and perform the smallest refactor

Prefer focused changes such as demonstrated deduplication, simpler conditions, clearer names, genuinely reusable functions, reduced coupling, or safely confirmed dead-code removal. Do not automatically add repositories, service layers, interfaces, frameworks, split every function/component, replace modules, or change architecture.

Make incremental changes, preserve conventions, avoid unrelated cleanup, and verify after meaningful steps. Do not change business rules, API/data behavior, workflows, validation, or authorization; route desired behavior changes as a separate approved requirement.

## 4. Test for regression

Run relevant tests/checks and verify behavior, contracts, data, user flows, and error handling remain intact. Update tests only where needed to validate preserved behavior or fix inadequate coverage. Never weaken tests.

## 5. Report

Explain the original problem, focused changes, maintainability benefit, behavior-preservation evidence, checks/results, and remaining limitations to the Orchestrator.

## Completion

The structural improvement is achieved without unintended behavior changes or unrelated scope.
