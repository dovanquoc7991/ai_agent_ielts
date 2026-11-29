---
name: release-checklist
description: Performs a pre-release readiness review of application code, tests, configuration, migrations, security, localization, and operational readiness. Use when preparing a release or checking whether a version is ready to ship.
disable-model-invocation: true
---

# Release Readiness Checklist

## Purpose

Evaluate whether the current application changes are ready for release.

This skill performs a readiness review.

It does not authorize deployment or production operations.

## Important Safety Boundary

Do not deploy, publish, push tags, create releases, run production
migrations, alter production configuration, or execute destructive
operations as part of this checklist.

Those actions require a separate explicit user instruction and
the relevant operational approvals.

Do not expose secrets or credentials.

## Step 1: Identify Release Scope

Determine:

- Release or version being evaluated.
- Included changes.
- Target environment.
- Relevant commits or branches, if available.
- Known release blockers.

Do not invent a version number or release date.

## Step 2: Requirement and Change Review

Check:

- Changes match approved requirements.
- Acceptance criteria are satisfied.
- DRAFT requirements have not been treated as approved.
- Relevant documentation is updated.
- Known limitations are documented.

## Step 3: Build and Automated Checks

Check actual availability and results of:

- Frontend build.
- Backend validation.
- Linting.
- Type checking.
- Automated tests.
- Integration tests.
- Relevant static analysis.

Do not claim success without executing the check or inspecting
reliable recorded evidence.

Separate failed checks from checks that were not run.

## Step 4: Database and Migration Readiness

Review relevant migrations:

- Migration order.
- Compatibility with MySQL.
- Existing data impact.
- Required backup or rollback considerations.
- Destructive changes.
- Index and constraint changes.

Do not execute production migrations.

Record migration risks clearly.

## Step 5: Security and Privacy

Review applicable areas:

- Authentication.
- Authorization.
- Sensitive data exposure.
- Environment secrets.
- File access.
- API security.
- AI-related user data.
- Payment verification.
- Subscription entitlements.

Escalate unresolved Critical or High findings.

## Step 6: Product-Wide Requirements

Check relevant release behavior:

- English localization.
- Vietnamese localization.
- Light theme.
- Dark theme.
- System theme.
- Responsive Web layout.
- Accessibility.
- User permissions.
- Subscription restrictions.
- Error and empty states.

## Step 7: External Integrations

When applicable, verify:

- Environment configuration.
- AI provider credentials and quota assumptions.
- Storage configuration.
- Email or notification integration.
- Payment sandbox or test-mode behavior.
- Webhook verification.
- External service failure handling.

Never expose actual secrets in reports.

Do not assume production credentials or integrations are configured.

## Step 8: Operational Readiness

Review available evidence for:

- Environment configuration.
- Logging.
- Error monitoring.
- Backup strategy.
- Rollback plan.
- Queue and scheduled-job behavior.
- Storage capacity.
- Deployment instructions.

Do not invent missing operational capabilities.

## Step 9: Release Decision Report

Return a checklist using:

- PASS: Verified successfully.
- FAIL: Confirmed problem.
- NOT VERIFIED: Insufficient evidence or not executed.
- NOT APPLICABLE: Does not apply to this release.

Summarize:

1. Release scope.
2. Passed checks.
3. Failed checks.
4. Unverified checks.
5. Critical blockers.
6. Recommended actions.

Use one final status:

- READY: No known blocking issues based on verified checks.
- NOT READY: One or more blocking issues remain.
- INSUFFICIENT EVIDENCE: Important checks have not been verified.

This is a readiness assessment, not authorization to deploy.
