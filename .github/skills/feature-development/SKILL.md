---
name: feature-development
description: Deliver an approved product feature from requirements and design through implementation, testing, review, and documentation
---
# Feature Development Workflow

## Purpose

Guide end-to-end feature work without unnecessary process or implementation complexity. The Orchestrator remains responsible for coordination and delegation.

## 1. Understand and check readiness

Identify the user problem, outcome, users, domain, related capabilities, acceptance criteria, scope, and exclusions. Read approved documents under `docs/product/`, `docs/features/`, and `docs/domain/`; inspect current implementation.

If requirements are unclear, identify missing decisions, use the Product Analyst when structured analysis is useful, update an existing grouped feature document, mark new proposals DRAFT, and seek required human approval. Do not invent business rules or implement behavior that requires approval before it is approved.

## 2. Determine necessary work

Assess whether the feature needs architecture, UX, API, database, AI, payment, or entitlement work. Involve only relevant specialists (architect, UI/UX designer, database, frontend/backend, QA). Do not involve every agent automatically.

## 3. Define minimum scope and implement

Identify reusable functionality, likely files/modules, dependencies, failure states, and acceptance criteria. Implement only approved scope, incrementally, following React/Laravel/MySQL, API, localization, theme, authorization, privacy, and responsive Web conventions. Do not add unnecessary architecture, dependencies, or unrelated improvements.

## 4. Verify and review

Verify relevant user journeys, validation, permissions, errors, loading/empty states, persistence, localization, themes, responsive behavior, and entitlement rules. Use existing test infrastructure. Request independent code, security, architecture, or QA review only when useful for the actual risk.

## 5. Document and complete

Update relevant existing product/API/database/architecture/design docs when behavior or decisions change. Keep formal docs in `docs/`; update execution context only for meaningful confirmed state changes. Complete only when approved criteria, implementation, checks, important review findings, and docs are addressed. Report remaining limitations to the Orchestrator.
