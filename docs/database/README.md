# Database Documentation

## Technology

- Database: MySQL 8.4 in all environments (ADR-007).
- ORM: Laravel Eloquent.

## Scope

- Database architecture.
- Entity relationship diagrams.
- Table specifications.
- Constraints and indexes.
- Migration strategy.
- Data retention.
- Query optimization.

Keep schema documentation consistent with migrations.
Do not treat candidate domain concepts as approved schema.

## Documents

- SCHEMA.md: as-built schema and the differences from the original design (owner: database-engineer).

Engine: MySQL 8.4 everywhere (`docs/decisions/ADR-007-database-engine.md`). Local databases: `ielts` (dev), `ielts_testing` (PHPUnit), `ielts_qa_s3`/`ielts_qa_s6` (Playwright QA).
