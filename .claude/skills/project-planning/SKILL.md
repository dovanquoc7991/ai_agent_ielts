---
name: project-planning
description: Creates and maintains practical project plans, milestones, work breakdowns, dependencies, risks, and delivery sequencing. Use when planning a project, development phase, major feature group, or technical initiative.
---

# Project Planning Workflow

## Purpose

Create realistic, concise plans that connect approved product goals
to implementable work.

This skill plans work. It does not implement features or approve
product and architecture decisions.

## Step 1: Understand the Planning Scope

Determine whether the request concerns:

- Overall project planning.
- A development phase.
- A feature group.
- A technical initiative.
- A release milestone.

Do not create a full project plan for a small isolated task.

## Step 2: Inspect Existing Project State

Review relevant sources:

- `docs/product/PRODUCT_BRIEF.md`
- `docs/product/PRODUCT_REQUIREMENTS.md`
- `docs/product/FEATURE_CATALOG.md`
- `docs/product/USER_JOURNEYS.md`
- `docs/product/NON_FUNCTIONAL_REQUIREMENTS.md`
- `docs/product/CONSTRAINTS.md`
- `docs/architecture/`
- `docs/decisions/`
- `.claude/context/project/`
- `.claude/context/execution/PROGRESS.md`

Inspect the actual repository state when planning implementation work.

Do not assume that planned features are already implemented.

## Step 3: Define the Objective and Scope

State:

- Desired outcome.
- Included work.
- Excluded work.
- Dependencies.
- Assumptions.
- Decisions requiring human approval.

Separate confirmed requirements from proposed work.

## Step 4: Identify Workstreams

Break work into meaningful areas only.

For this project, relevant workstreams may include:

- Application foundation.
- User management.
- Assessment.
- AI learning.
- Vocabulary learning.
- Gamification.
- Video courses.
- Learning analytics.
- Monetization.
- Future mobile platform.

Do not automatically create a workstream for every feature.

## Step 5: Define Milestones and Sequence

Identify:

- Meaningful deliverables.
- Required dependencies.
- Implementation order.
- Approval gates.
- Verification requirements.

Keep milestones outcome-oriented.

Do not invent delivery dates, team capacity, or effort estimates
without supporting information.

## Step 6: Identify Risks

Consider relevant risks:

- Incomplete requirements.
- Architectural uncertainty.
- External service dependency.
- Payment provider uncertainty.
- AI cost and reliability.
- Data privacy.
- Localization.
- Migration risk.
- Testing gaps.

Separate confirmed blockers from potential risks.

## Step 7: Define the Plan

Use the existing planning documents where appropriate.

Keep the plan readable and actionable.

Do not create separate planning documents for every small workstream.

Use `docs/` for formal approved roadmaps and project decisions.

Use `.claude/context/execution/` for active operational planning.

## Step 8: Review Readiness

Before treating a plan as ready, confirm:

- Scope is clear.
- Dependencies are identified.
- Major assumptions are visible.
- Approval requirements are known.
- Milestones have verifiable outcomes.

Mark proposals as DRAFT.

Do not approve plans or make Product Owner decisions.

## Completion Criteria

The plan should clearly communicate:

1. What must be delivered.
2. Why it is needed.
3. What is included and excluded.
4. Dependencies and sequence.
5. Risks and open decisions.
6. How completion will be verified.
