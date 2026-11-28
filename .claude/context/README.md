# Project Context

Concise operational context for Claude Code sessions. Formal, authoritative documentation lives in `docs/`; when the two conflict, `docs/` (and approved decisions in `docs/decisions/`) win.

| Folder | Purpose | Read when |
|---|---|---|
| `project/` | Stable project knowledge: `PROJECT`, `TECH_STACK`, `ARCHITECTURE`, `DOMAIN`, `DECISIONS`, `ROADMAP` | Starting non-trivial work in an unfamiliar area |
| `execution/` | Current work state: `CURRENT_TASK`, `IMPLEMENTATION_PLAN`, `SESSION_HANDOFF`, `PROGRESS` | Continuing or reporting on work |
| `knowledge/` | Reusable learnings: `CONVENTIONS`, `KNOWN_ISSUES`, `LESSONS_LEARNED` | Before implementing, testing or reviewing |

## Loading Order

1. `execution/SESSION_HANDOFF.md` and `execution/CURRENT_TASK.md`, when continuing work.
2. Only the `project/` files relevant to the task.
3. `knowledge/CONVENTIONS.md` and `knowledge/KNOWN_ISSUES.md` for the affected area.

These files are not loaded automatically; read them explicitly. Keep them short, use references instead of copies, and never store secrets.
