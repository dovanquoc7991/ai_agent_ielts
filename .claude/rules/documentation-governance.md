---
paths:
  - "docs/*.md"
  - "docs/**/*.md"
---

# Documentation Governance

## 1. Authoritative Source

- `docs/` is the authoritative source for formal product,
  business, domain, architecture, API, database, and design knowledge.
- `.claude/context/` stores concise operational project context.
- `.claude/agents/` defines specialized agent responsibilities.
- `.claude/skills/` defines task-specific workflows.
- `CLAUDE.md` and `.claude/rules/` define project-wide instructions.

Do not treat context notes, agent responses, skill instructions,
or Claude Code Auto Memory as replacements for approved documentation.

When information conflicts, use the approved formal documentation
as the source of truth.

If approved documents conflict with each other, report the conflict
instead of silently choosing an interpretation.

## 2. Document Approval Lifecycle

Use the following lifecycle where document approval is applicable:

DRAFT -> IN_REVIEW -> APPROVED -> DEPRECATED

### DRAFT

- New AI-generated product requirements, feature specifications,
  architecture proposals, and technical decision proposals
  must initially be DRAFT.
- DRAFT means the content is proposed and has not been approved.

### IN_REVIEW

- Documents may enter review when they are ready for human evaluation.
- Clearly identify unresolved questions and requested decisions.

### APPROVED

- Only an authorized human can approve a document.
- AI agents must never approve their own documents.
- Do not set a document to APPROVED based on your own assessment,
  confidence, or successful implementation.

### DEPRECATED

- Use when a document or decision is formally superseded
  or no longer applicable.
- Preserve relevant historical references when appropriate.

Do not change document status without the appropriate authorization.

## 3. Requirements and Implementation

- Implementation must follow approved requirements and architecture
  when the approval workflow applies.
- Do not implement unapproved product behavior as if it were confirmed.
- Do not invent business rules to fill missing requirements.
- Report unresolved decisions to the Main Session.
- Distinguish confirmed requirements from assumptions,
  recommendations, and open questions.

A recommendation or technical proposal does not become
an approved decision merely because it appears in a document.

## 4. Documentation Structure

- Prefer updating an existing relevant document.
- Keep related feature documentation grouped by domain.
- Do not create a separate folder for every small feature.
- Do not create duplicate documents describing the same subject.
- Do not split content into multiple files without a clear
  navigation or maintenance benefit.
- Follow the existing documentation structure and naming conventions.

Use the appropriate existing locations:

- `docs/product/`
- `docs/features/`
- `docs/domain/`
- `docs/architecture/`
- `docs/decisions/`
- `docs/api/`
- `docs/database/`
- `docs/design-system/`

## 5. Documentation Quality

Documents should be:

- Clear and specific.
- Consistent with approved decisions.
- Structured according to their purpose.
- Concise without omitting necessary requirements.
- Understandable by product, design, engineering, and QA roles.

When documenting uncertain information:

- Label assumptions explicitly.
- Record open questions.
- Identify decisions requiring Product Owner approval.
- Do not present recommendations as confirmed facts.

Avoid copying entire contents from one document into another.

Prefer references to authoritative documents.

## 6. Updating Existing Documentation

Before editing a document:

1. Read its existing content.
2. Understand its purpose and status.
3. Identify the specific content that needs to change.
4. Check related documents for dependencies or conflicts.
5. Preserve valid existing information.
6. Make the smallest sufficient update.

Do not rewrite an entire document merely to change a small requirement.

When changing an approved document:

- Identify the reason for the change.
- Preserve the existing approval status only when authorized
  by the project's approval process.
- Do not silently overwrite established decisions.
- Report material changes to the Main Session.

## 7. Technical Decisions

Significant architecture and technical decisions should be
recorded in the existing architecture or decision documents.

When appropriate, record:

- Decision context.
- Problem being addressed.
- Considered alternatives.
- Chosen approach.
- Reasons and trade-offs.
- Consequences.
- Approval status.

Do not create a formal decision record for every minor
implementation choice.

## 8. Documentation and Project Context

Formal documentation belongs in `docs/`.

Operational execution context belongs in `.claude/context/execution/`.

Concise project knowledge belongs in `.claude/context/project/`.

Reusable project-specific knowledge belongs in `.claude/context/knowledge/`.

Do not copy entire formal specifications into context files.

Update project context only when a meaningful confirmed project
state or decision changes.

## 9. Final Documentation Check

Before completing a documentation task, verify:

- The correct existing document was updated.
- The content matches approved requirements and decisions.
- Assumptions and open questions are clearly identified.
- The document status is correct.
- No duplicate documentation was introduced.
- Related references are still valid.

Report the documents created or updated and any approval
still required.
