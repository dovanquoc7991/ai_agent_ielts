---
name: release-checklist
description: Assess release readiness across requirements, code, tests, configuration, migrations, security, and operations without deploying
disable-model-invocation: true
---
# Release Readiness Checklist

## Purpose and safety

Assess whether the scoped changes are ready for release. This is a readiness review, not deployment authorization.

Never deploy, publish, push tags, create releases, run production migrations, alter production configuration, or perform destructive operations as part of this checklist. Those require separate explicit user instruction and operational approval. Never expose secrets.

## 1. Identify release scope

Determine release/version, included changes, target environment, relevant commits/branches if available, and known blockers. Do not invent a version or release date.

## 2. Review requirements and automated checks

Check changes against approved requirements and acceptance criteria; ensure DRAFT requirements were not treated as approved, docs are updated, and limitations are recorded.

Check actual availability/results of builds, backend validation, lint, type checks, tests, integration tests, and relevant static analysis. Do not claim success without executing checks or inspecting reliable evidence. Separate failed checks from checks not run.

## 3. Database, security, integrations, and operations

Review relevant migration order, MySQL compatibility, existing-data impact, backup/rollback considerations, destructive changes, indexes, and constraints. Never execute production migrations.

Review applicable auth, authorization, sensitive data, environment secrets, file access, API security, AI user data, payment verification, and entitlements. Escalate unresolved Critical/High findings.

When applicable, verify evidence for external-service configuration/failure handling, AI provider assumptions, storage/email, payment test mode, and webhook verification. Do not expose secrets or assume production integrations are configured.

Review available evidence for environment configuration, logging/monitoring, backup, rollback, queue/scheduler, storage, and deployment instructions. Do not invent missing capabilities.

## 4. Product-wide requirements

Check relevant English/Vietnamese localization, Light/Dark/System themes, responsive Web layout, accessibility, permissions, subscription restrictions, and error/empty states.

## 5. Report

Mark each item **PASS**, **FAIL**, **NOT VERIFIED**, or **NOT APPLICABLE**. Summarize scope, passed/failed/unverified checks, blockers, and recommended actions. Choose one final status:

- **READY** — no known blockers based on verified checks.
- **NOT READY** — one or more blockers remain.
- **INSUFFICIENT EVIDENCE** — important checks are unverified.

Report actual evidence and commands to the Orchestrator. This checklist never authorizes deployment.
