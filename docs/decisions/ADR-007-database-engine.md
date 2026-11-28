# ADR-007: Database Engine — MySQL Everywhere

Status: Accepted (user decision, 2026-11-29). Supersedes Phase 1 decision #15.

## Context

Decision #15 (accepted 2026-11-28) said: SQLite in development, and a production engine (MySQL or PostgreSQL) still to be decided, with code kept portable. The project documentation names MySQL as the database. Running SQLite in development and tests hid MySQL-specific behavior: string length limits, LIKE escaping, real row locks and concurrency.

## Decision

- MySQL 8.4 is the only database engine for every environment: local development, automated tests, QA and production.
- SQLite has been removed. There is no SQLite connection in `config/database.php`, no SQLite file, no SQLite test setup and no SQLite setup step.
- Character set `utf8mb4`, collation `utf8mb4_unicode_ci`, InnoDB, strict mode (Laravel defaults in `config/database.php`).
- Local databases:

  | Database | Used for | Configured in |
  |---|---|---|
  | `ielts` | Development (default name) | `backend/.env` |
  | `ielts_testing` | PHPUnit | `backend/phpunit.xml` |
  | `ielts_qa_s3`, `ielts_qa_s6` | Playwright QA | `e2e/qa-env*.sh` |

- `scripts/setup.sh` and `scripts/setup.ps1` create the databases and write the `DB_*` values to `backend/.env`.

## Alternatives Considered

- Keep SQLite for development and tests and use MySQL in production. Rejected: behavior differs between the two engines.
- PostgreSQL. Not chosen; the project stack names MySQL.

## Consequences

- MySQL must be running for local development and for `php artisan test`.
- On 2026-11-29 the full backend suite (268 tests) passed on MySQL 8.4.13 without any code change.
- Package search LIKE escaping (`addcslashes`) is now correct; it did not work on SQLite.
- Row locks (`lockForUpdate`) now behave as they will in production.
- A schema change must be valid in MySQL strict mode.
