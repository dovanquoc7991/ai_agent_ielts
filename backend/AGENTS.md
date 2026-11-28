# Backend (Laravel) — Agent Instructions

Follow the root `CLAUDE.md` and the rules in `.claude/rules/` (especially `backend/laravel.md`, `backend/api-design.md`, `database/mysql.md`, `security.md`, `testing.md`).

- API contract: `docs/api/API_CONTRACT.md`. Schema: `docs/database/SCHEMA.md`. Decisions: `docs/decisions/`.
- Do not install Laravel Boost (not approved, ADR-009).
- Never read `.env` files. Migrations are forward-only.
- Checks: `php artisan test` and `vendor/bin/pint --test`.
