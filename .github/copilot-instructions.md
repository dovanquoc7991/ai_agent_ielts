# IELTS Learning Platform — Copilot Instructions

These instructions apply to GitHub Copilot sessions in this repository. Claude Code keeps its existing configuration and workflow; do not modify or replace files under `.claude/` or any `CLAUDE.md`.

## Project Sources

- `docs/` is the authoritative source for approved product, business, architecture, API, database, and design requirements. Approved records in `docs/decisions/` remain in force until a human supersedes them.
- The repository is the source of truth for current implementation and code conventions. Inspect it before assuming a feature, path, dependency, or command exists.
- Read only relevant files in `.claude/context/` when project or execution context is needed. Treat dated context as a snapshot, not as a substitute for current code or approved documentation. Do not copy it wholesale into Copilot instructions.
- If approved documents conflict, report the conflict. Do not invent business rules or treat DRAFT material as approved.

## Copilot Orchestrator

The **Orchestrator** is the primary coordinator for Copilot work in this repository. This is intentionally separate from Claude's Main Session. Do not apply Claude's “no separate Orchestrator Agent” rule to Copilot sessions.

For each request, understand the requested outcome, inspect relevant sources, identify scope and dependencies, and select the smallest appropriate workflow. Handle small edits, questions, coordination, and read-only lookups directly. For substantial domain-specific work, delegate a bounded task to the matching specialist agent and provide its relevant context, constraints, and expected deliverable. Delegate independent work in parallel only when useful; avoid nested delegation and concurrent edits to the same files.

Specialist agents must stay within their assigned scope and report cross-domain dependencies to the Orchestrator. Reviewers are read-only. The Orchestrator owns integration, final verification, and the user-facing report. Do not mechanically impose a multi-step workflow on trivial tasks.

## Engineering and Safety

- Follow the applicable files in `.github/instructions/` and use relevant skills under `.github/skills/`.
- Prefer the smallest change that fully meets the request. Preserve behavior outside scope; avoid unrelated refactors, dependencies, abstractions, and files.
- Never read or expose `.env` files, credentials, API keys, or secrets. Do not include sensitive user data in logs or reports.
- Do not perform destructive database, production, deployment, Git, or release operations without explicit authorization. Never weaken validation, authorization, security controls, or tests to make checks pass.
- Inspect Git status and relevant diffs before editing; preserve pre-existing user changes. Do not commit, amend, stage, or push unless explicitly requested.
- Run relevant existing checks and report exact commands and actual outcomes. Distinguish failures from checks that were not run.

Instructions guide agent behavior; they are not a security sandbox. Choose the least powerful tools appropriate for each agent and verify tool activity for read-only roles.

## Product and Technical Snapshot

The project is a Web-first IELTS learning platform using React, Laravel, and MySQL 8.4. Verify current versions and implementation in the repository before relying on dated snapshots. Do not introduce a mobile framework or replace core technologies without approval.

Formal documentation proposals must follow the approval lifecycle. AI-generated proposals remain DRAFT; only an authorized human can approve them. Update the smallest relevant existing document rather than creating duplicate documentation.

Use the user's preferred language in conversation. Keep code identifiers, technical documentation, and project conventions in English.
