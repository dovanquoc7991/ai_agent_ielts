---
applyTo: 'docs/**/*.md'
---
# Documentation Governance

## Authority and approval

- `docs/` is authoritative for formal product, business, domain, architecture, API, database, and design knowledge. Approved documentation takes precedence over context notes, agent responses, skills, and memory.
- If approved documents conflict, report the conflict instead of silently choosing an interpretation.
- New AI-generated requirements, specifications, architecture proposals, and technical decision proposals start as DRAFT. Documents may move through DRAFT → IN_REVIEW → APPROVED → DEPRECATED only according to the project's approval process.
- Only an authorized human can approve a document. Agents must never approve their own documents or change status without authorization.
- Do not implement unapproved product behavior as confirmed. Distinguish requirements, assumptions, recommendations, and open questions; report unresolved decisions to the Orchestrator.

## Structure and quality

- Prefer updating an existing relevant document. Group related feature documents by domain; avoid duplicate documents or folders for small features.
- Use the existing locations: `docs/product/`, `docs/features/`, `docs/domain/`, `docs/architecture/`, `docs/decisions/`, `docs/api/`, `docs/database/`, and `docs/design-system/`.
- Be clear, specific, concise, consistent with approved decisions, and understandable across product, design, engineering, and QA.
- Label assumptions and open questions. Identify decisions requiring Product Owner approval. Never present recommendations as confirmed facts.
- Before editing, read the document and related sources, understand its purpose and status, and make the smallest sufficient update. Preserve valid information and do not silently overwrite approved decisions.
- Record significant technical decisions in existing architecture or decision documents when appropriate; do not create an ADR for every minor implementation choice.

## Context and completion

- Formal documentation belongs in `docs/`. Operational execution, project, and knowledge context belongs in the existing `.claude/context/` locations; do not copy formal specifications into context.
- Update context only when meaningful confirmed state changes. Do not let context override approved documentation.
- Before completing documentation work, verify the target, approval status, assumptions, references, and absence of duplicate content. Report documents changed and any approval still needed.
