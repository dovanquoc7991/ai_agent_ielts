# Project Documentation

Official product and technical documentation for the IELTS Learning Platform.

## Structure

| Directory | Responsibility | Key documents |
|---|---|---|
| product/ | Product vision, requirements and global capabilities | `PRODUCT_REQUIREMENTS.md` (includes the implemented Phase 1 baseline), `FEATURE_CATALOG.md` |
| features/ | Feature domain specifications | One document per domain |
| domain/ | Shared business concepts and domain models | `DOMAIN_MODEL.md` |
| architecture/ | Proposed and approved system architecture | `SYSTEM_ARCHITECTURE.md` (as-built, not approved), `ARCHITECTURE_PROPOSAL.md` |
| decisions/ | Architecture Decision Records | `ADR-001`…`ADR-009` (index in `decisions/README.md`) |
| api/ | API contracts and conventions | `API_CONTRACT.md` (as-built) |
| database/ | Database design and schema | `SCHEMA.md` (as-built) |
| design-system/ | Visual foundations and component guidelines | `DESIGN_TOKENS.md`, `COMPONENT_GUIDELINES.md` |
| operations/ | Runbook, production checklist and user guide | `RUNBOOK.md` |
| qa/ | Historical QA reports and the security review (Sprints 1–3, health check) | `security-review.md`, `sprint-*.md` |

"As-built" documents describe implemented behavior verified against code. They stay DRAFT until a human approves them, but they are the best available description of the current system. When an as-built document and the code disagree, the code is the baseline: report the discrepancy and update the document.

Former top-level documents (`REQUIREMENTS.md`, `DECISIONS_RECORD.md`, `api-contract.md`, `DATABASE_DESIGN.md`, `TECHNICAL_ARCHITECTURE.md`, `docs/design/*`, `RUNBOOK.md`, `USER_GUIDE.md`, `BACKLOG.md`, `RELEASE_NOTES.md` and others) were migrated into this structure on 2026-11-29. The originals are recoverable from git history at commit `53f32c0`.

## Documentation Rules

- This directory is the source of truth for approved product and technical requirements.
- DRAFT and PROPOSED content must not be treated as approved requirements.
- Only authorized human approval can change a document to APPROVED.
- Do not invent undocumented business rules.
- Identify assumptions, dependencies and open questions.
- Avoid duplicating information across documents.
- Update affected documentation when approved requirements change.
- Keep documentation consistent with actual implementation.

## Document Status

- DRAFT
- IN_REVIEW
- APPROVED
- DEPRECATED

ADRs use: Proposed, Accepted, Superseded, Deprecated. "Accepted (migrated)" marks decisions the user approved on 2026-11-28.
