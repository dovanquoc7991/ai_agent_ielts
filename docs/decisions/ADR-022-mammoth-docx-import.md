# ADR-022: `mammoth` for Word import of exam parts

Status: Accepted (product owner, 2026-12-19)

## Context
Reading and Listening parts must be importable from the Word files used by the references site (question paper plus answer key) and from the references JSON (`docs/architecture/EXAM_IMPORT.md`, which stays DRAFT for the parts not decided here). Neither the frontend nor the backend can read `.docx` today. ADR-009 requires approval for new dependencies.

## Decisions
- Add `mammoth` (BSD-2-Clause) to the frontend at the exact version `1.13.1` (pinned, no range). It converts `.docx` to HTML in the browser, as the references importer does, so both sites read the same files.
- `mammoth` is loaded with a dynamic `import()` on the admin import page only (separate chunk, not in the main bundle).
- `jszip` is not added as a direct dependency. It is only a transitive dependency of `mammoth` (dual MIT or GPL-3.0-or-later; the MIT option applies). The colour/highlight pass of the references parser, the only direct use of `jszip`, is not ported. The zip structure pre-check reads the central directory with about 50 lines of own code.
- Images in Word files are dropped in v1 and reported as a warning (the question bank has no image support in passages or templates).
- Listening import is JSON-only in this release. Word import for Listening is optional later work.
- No export feature. The importer accepts the references JSON (single object, array, or `{tests: []}`).
- The two reference sample `.docx` files may be committed as test fixtures (`frontend/src/features/admin/examImport/fixtures/`), by PO decision.
- The browser only produces a draft. The server converts, sanitizes and validates it (`/admin/exam-imports/convert`, `/admin/exam-imports`).

## Consequences
- One more dependency (and its transitive packages: jszip, xmldom, bluebird and others) to keep patched.
- The zip-bomb and XML-entity behaviour of `mammoth` is covered by client size and entry-count pre-checks only; the server never receives a `.docx`.
- Rejected alternatives: PHP-only parsing (needs our own docx-to-HTML reader and a PHP port of the parser; more effort, higher divergence from the references behaviour) and an AI-based reader (cost, privacy).
