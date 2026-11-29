---
paths:
  - "frontend/**/*"
  - "backend/**/*"
  - "mobile/**/*"
  - "shared/**/*"
  - "docs/architecture/**/*"
  - "docs/decisions/**/*"
---

# Architecture Rules

- Preserve clear boundaries between frontend, backend, database, and shared modules.
- Frontend communicates with backend through documented APIs; it must not access the database directly.
- Backend owns authoritative business rules, authorization, and data integrity.
- Keep shared code platform-independent and free from frontend or backend framework dependencies.
- Keep PHP and Laravel-specific code inside backend/.
- Define or update API contracts before implementing cross-layer changes.
- Avoid duplicating authoritative business logic across frontend and backend.
- Follow approved architecture decisions. Propose and document significant architectural changes before implementing them.
- Do not introduce additional architectural layers or patterns without a concrete benefit.
