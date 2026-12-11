---
name: project-planning
description: Create or maintain practical scope, milestones, dependencies, risks, and sequencing for projects, features, releases, or technical initiatives
---
# Project Planning Workflow

## Purpose and boundaries

Create realistic, concise plans connecting approved goals to implementable work. This skill plans; it does not implement features or approve product/architecture decisions.

## 1. Understand scope and current state

Determine whether this is project, phase, feature-group, technical-initiative, or release planning; do not make a full plan for a small isolated task. Inspect relevant product requirements, journeys, constraints, architecture, decisions, `.claude/context/project/`, and active execution context. Inspect the repository for implementation planning. Do not assume planned work is implemented.

## 2. Define scope and work

State desired outcome, inclusions, exclusions, dependencies, assumptions, and decisions requiring human approval. Separate confirmed requirements from proposals. Break work into meaningful domain workstreams only; do not create one per feature automatically.

## 3. Sequence, risks, and readiness

Identify deliverables, dependencies, implementation order, approval gates, and verifiable outcomes. Do not invent dates, capacity, or estimates. Consider relevant risks such as incomplete requirements, architecture, external services, payment, AI cost/reliability, privacy, migrations, and testing; distinguish blockers from potential risks.

## 4. Record the plan

Use existing planning docs where appropriate. Put formal approved roadmaps/decisions in `docs/` and active operational planning in `.claude/context/execution/`. Keep plans concise and avoid a new plan file for every small workstream. Mark proposals DRAFT; do not approve plans or make Product Owner decisions.

## Completion

The plan states deliverables and rationale, included/excluded scope, dependencies/sequence, risks/open decisions, and verification criteria. Report unresolved approvals to the Orchestrator.
