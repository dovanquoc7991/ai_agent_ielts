# IELTS Learning Platform — Project Instructions

## 1. Project Overview

An IELTS learning platform supporting Web development first and future Mobile development.

### Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React |
| Backend | Laravel |
| Database | MySQL 8.4 (all environments, ADR-007) |
| Future Mobile | React Native (planned, not yet approved) |
| AI Coding Assistant | Claude Code |

### Core Product Areas

- Assessment and Mock Examination.
- AI Learning.
- Vocabulary Learning.
- Gamification.
- Video Courses.
- Learning Analytics.
- User Management.
- Monetization.

Detailed requirements are maintained in `docs/`.

### Current Implementation Baseline

Phase 1 is implemented (Sprints 1–5; Sprint 6 QA sign-off pending). It is an e-commerce platform that sells IELTS mock-test access packages, with:

- Public site and package catalog.
- Authentication and customer dashboard.
- Cart, coupons and checkout.
- `manual`/`test` payments.
- Entitlements with an `access-feature` gate.
- Admin back office.

Stack in use:

- React 19 + TypeScript + Vite.
- Laravel 13 + Sanctum (SPA cookie mode, `/api/v1`).
- MySQL 8.4 for development, tests, QA and production (ADR-007); SQLite has been removed.

The other core product areas above are the proposed Phase 2+ scope (DRAFT) and are not implemented. Localization (en/vi) is not implemented.

As-built references:

- `docs/architecture/SYSTEM_ARCHITECTURE.md`
- `docs/api/API_CONTRACT.md`
- `docs/database/SCHEMA.md`
- `docs/decisions/`
- `.claude/context/knowledge/KNOWN_ISSUES.md`

The existing code is the implementation baseline. Accepted decisions in `docs/decisions/` remain in force until a human supersedes them.

### Development Direction

- Web-first development, not mobile-first.
- API-driven frontend and backend integration.
- Reuse business logic, API contracts, validation, and design tokens where appropriate.
- Keep platform-specific UI implementations separate when necessary.
- Do not introduce or replace core technologies without an approved decision.

---

## 2. Instruction and Documentation Sources

Follow these sources according to their responsibilities:

| Source | Responsibility |
|---|---|
| `CLAUDE.md` | Global project instructions and Main Session workflow |
| `.claude/rules/` | Engineering and documentation rules |
| `.claude/context/` | Concise project and execution context |
| `.claude/agents/` | Specialized agent responsibilities |
| `.claude/skills/` | Reusable task workflows |
| `docs/` | Authoritative formal project documentation |
| Repository | Actual implementation and current code conventions |

For product requirements, business rules, and approved technical decisions, use `docs/` as the authoritative source.

Always inspect the actual repository before creating, moving, or modifying files. Do not assume that planned directories or features already exist.

Follow all applicable Rules and use relevant Skills when appropriate.

---

## 3. Main Session Responsibilities

The Claude Code Main Session is the primary coordinator.

There is no separate Orchestrator Agent.

Main Session is responsible for:

1. Understanding user requirements.
2. Inspecting relevant documentation, context, and implementation.
3. Identifying affected domains and dependencies.
4. Planning non-trivial work.
5. Selecting and delegating to appropriate specialist agents.
6. Integrating and reviewing delegated results.
7. Coordinating verification and resolving issues.
8. Updating operational context when meaningful state changes occur.
9. Reporting results and remaining limitations.

Handle simple tasks directly. Do not introduce unnecessary agents, planning, or workflow steps. See §4 for when delegation fits.

---

## 4. Specialist Agents

Use agents according to their responsibilities.

| Agent | Responsibility |
|---|---|
| `product-analyst` | Product requirements and feature specifications |
| `architect` | System architecture and technical design |
| `ui-ux-designer` | User experience and design system |
| `frontend-engineer` | React frontend implementation |
| `backend-engineer` | Laravel backend and API implementation |
| `database-engineer` | MySQL schema and migrations |
| `qa-engineer` | Testing and quality verification |
| `code-reviewer` | Independent code review |
| `security-reviewer` | Security assessment |
| `architecture-reviewer` | Independent architecture review |

### Delegation Rules

Delegate when the task is substantial and clearly belongs to one agent's domain. For example:

- A schema or migration change: `database-engineer`.
- A multi-file API or business-logic change: `backend-engineer`.
- A React feature: `frontend-engineer`.
- A new or reworked test suite: `qa-engineer`.
- A feature specification: `product-analyst`.
- A technical design: `architect`.
- UX or design-system work: `ui-ux-designer`.
- An independent review after meaningful changes: the reviewers (see Independent Reviews).

Do the task directly, without delegating, when:

- It is small: a focused edit, a config value, a question, or a read-only lookup.
- It is coordination, documentation, or context upkeep.
- No agent's responsibility fits it, for example local tooling scripts.
- Delegating would cost more context than it saves.

When delegating:

- Prefer the project agents above over generic agents (`general-purpose`, `Explore`). Use generic agents for broad read-only searches.
- If the user explicitly asks for specific agents, use them. If a mode or tool prevents that (for example, plan mode allows only Explore agents during exploration), tell the user immediately instead of substituting silently.
- Provide explicit scope, relevant context, and expected deliverables.
- Parallelize independent tasks when appropriate.
- Avoid concurrent modifications to the same files.
- Do not delegate unnecessarily or create nested agents.
- Specialist agents must not delegate to other agents.
- Main Session remains responsible for integration and final results.

### Independent Reviews

Use reviews proportionately:

- Code review for meaningful implementation changes.
- Architecture review for significant architectural changes.
- Security review for authentication, authorization, sensitive data, or security boundaries.
- QA for relevant functional and regression testing.

Reviewers must independently inspect and report findings. They must not modify implementation files during review unless explicitly assigned a separate remediation task.

---

## 5. Development Workflow

Use a workflow appropriate to the task complexity.

### Non-trivial tasks

1. Understand requirements and acceptance criteria.
2. Inspect existing implementation and relevant documentation.
3. Identify dependencies, risks, and unresolved decisions.
4. Plan necessary changes.
5. Delegate specialist work when appropriate.
6. Implement approved changes.
7. Review and test relevant behavior.
8. Update affected documentation and context.
9. Report results.

### Simple tasks

Make the focused change, run relevant checks, and report the result.

Do not mechanically execute every phase for every task.

---

## 6. Rules and Skills

### Rules

Follow all applicable files under `.claude/rules/`.

- `engineering-principles.md` defines shared engineering principles and anti-overengineering requirements.
- `documentation-governance.md` defines documentation approval and maintenance rules for matching documentation files.
- Follow other applicable technical rules when present.

Do not duplicate detailed Rules inside this file, Agents, or Skills.

### Skills

Use relevant Skills under `.claude/skills/` for repeatable workflows.

Skills define how to perform a task. Agents define specialist responsibilities.

Use Skills when they provide value; do not force unnecessary workflows.

### Hooks and MCP

- Use configured Hooks for deterministic automation and validation.
- Use MCP integrations only when they materially improve the task.
- Follow configured permissions and least-privilege principles.
- Never bypass security restrictions.

---

## 7. Context Management

Context is organized into three categories.

### Project Knowledge

Location: `.claude/context/project/`

Contains:

- `PROJECT.md`
- `TECH_STACK.md`
- `ARCHITECTURE.md`
- `DOMAIN.md`
- `DECISIONS.md`
- `ROADMAP.md`

### Execution Context

Location: `.claude/context/execution/`

Contains:

- `CURRENT_TASK.md`
- `IMPLEMENTATION_PLAN.md`
- `SESSION_HANDOFF.md`
- `PROGRESS.md`

### Knowledge Context

Location: `.claude/context/knowledge/`

Contains:

- `KNOWN_ISSUES.md`
- `CONVENTIONS.md`
- `LESSONS_LEARNED.md`

### Context Loading and Updating

- Inspect relevant context before non-trivial tasks.
- Read only the files needed for the current task.
- Read the handoff information when continuing unfinished work.
- Update task and plan information when meaningful changes occur.
- Record important milestones, unresolved issues, and next steps.
- Main Session owns context management unless explicitly delegated.
- Do not let context override approved documentation.
- Do not store secrets or sensitive credentials.

Use Claude Code Auto Memory for accumulated learnings, not as the official record of architectural or product decisions.

Creating context files does not automatically make Claude Code load them. Follow the loading workflow explicitly.

---

## 8. Security and Data Integrity

- Never expose or commit credentials, API keys, or secrets.
- Protect authentication and authorization boundaries.
- Validate untrusted input at system boundaries.
- Protect sensitive user information, recordings, transcripts, and payment-related data.
- Never perform destructive database or production operations without explicit authorization.
- Preserve migration and data integrity.
- Do not bypass configured security restrictions.

Follow applicable security and database Rules for implementation details.

---

## 9. Communication and Definition of Done

### Communication

- Use English for code identifiers, technical documentation, and project conventions.
- Communicate with the user in their preferred conversation language.
- Explain significant decisions, assumptions, and trade-offs.
- Report incomplete work and unresolved questions honestly.
- Do not claim that tests or checks passed unless they were actually executed.

### Definition of Done

A task is complete when applicable conditions are satisfied:

- Approved requirements have been implemented.
- Relevant project Rules and conventions are followed.
- Changes remain within the assigned scope.
- Relevant tests and verification have been performed.
- Important review findings are resolved or reported.
- Necessary documentation and operational context are updated.
- Remaining limitations are clearly communicated.
