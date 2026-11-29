# Project Conventions

## Purpose

Store concise, reusable project-specific implementation conventions.

This file supplements, but does not replace:

- `CLAUDE.md`
- `.claude/rules/`
- Approved architecture documentation.
- Existing code conventions.

## General Rules

- Inspect existing code before introducing a new convention.
- Prefer consistency with established project patterns.
- Avoid changing conventions in unrelated areas.
- Do not introduce abstractions without a demonstrated need.
- Keep implementation focused on the assigned requirements.
- Prefer the smallest solution that satisfies the requirement.
- Do not introduce dependencies without clear justification.
- Do not duplicate existing functionality.
- Do not create unnecessary files, folders, layers, or design patterns.

## Frontend Conventions

- Frontend framework: React.
- Follow the actual project structure and installed dependencies.
- Reuse existing UI components and design tokens where appropriate.
- Keep user-facing strings in the localization system.
- Support English and Vietnamese.
- Respect Light, Dark, and System themes.
- Do not assume React Web UI is directly reusable on mobile.

Confirmed in code (2026-11-29):

- TypeScript and Vite. Routes are defined in `src/router/routes.tsx` (react-router data router, lazy pages). Guards are in `src/router/auth.tsx`.
- Feature code lives in `src/features/<domain>/`. Route components in `src/pages/` stay thin. Generic primitives live in `src/components/ui/` (import through the barrel).
- Server state uses TanStack Query, with query keys in `src/api/queryKeys.ts` (admin: `features/admin/keys.ts`). App state uses React Context (auth, cart, theme, toast).
- All HTTP goes through `src/api/client.ts` (Sanctum cookies, CSRF, `ApiError`). API types are written by hand in `src/api/*.ts`.
- Forms use react-hook-form with zod.
- Styling is plain CSS next to components, using tokens from `src/styles/tokens.css` only. Breakpoints are mobile-first `min-width` at 640, 1024 and 1280.
- Tests use Vitest and Testing Library, placed next to the code, with helpers in `src/test/`.
- Checks: `npm run test`, `npx tsc -b`, `npm run lint` (oxlint), `npm run build`.
- Localization: none exists yet (decision #4). Until an i18n layer is approved, do not invent a translation mechanism.

## Backend Conventions

- Backend framework: Laravel.
- Follow the existing Laravel version and project structure.
- Prefer existing framework capabilities.
- Validate data at system boundaries.
- Enforce backend authorization.
- Keep business logic in the appropriate existing application layer.
- Avoid unnecessary service, repository, manager, and factory layers.

Confirmed in code (2026-11-29):

- Routes are in `routes/api.php` under `/api/v1`, with named `throttle:*` limiters defined in `AppServiceProvider`.
- Layering: thin controllers in `app/Http/Controllers/Api/V1/<Area>/` → FormRequest → `app/Services/<Domain>/` for business logic, transactions and row locks → API Resource.
- Errors use the single envelope from `app/Exceptions/ApiErrorResponder.php`. Throw `ApiProblemException` (409) or `ReasonedValidationException` (422) to add a `reason`.
- Enums are string-backed PHP enums in `app/Enums`; state machines expose `canTransitionTo()`.
- Money is an integer in minor units (`{amount, currency}`); never use floats.
- Retry-safe writes accept an `Idempotency-Key` header and enforce uniqueness at the database level.
- Admin and security events are recorded with `App\Support\AuditLogger`.
- Customer data is always queried by owner. Cross-user access returns 404.
- Tests: PHPUnit feature tests in `tests/Feature/<Area>/` on the MySQL database `ielts_testing` (MySQL must be running). Run `php artisan test` and `vendor/bin/pint --test`.

## Database Conventions

- Database: MySQL 8.4 in every environment (ADR-007). SQLite is not used; do not add SQLite-specific code or config.
- Migrations are forward-only (empty `down()`). Never edit an applied migration; add a new one.
- Enums are stored as strings, not as database ENUM types. Financial foreign keys restrict on delete.
- Follow existing Laravel migration conventions.
- Use appropriate relationships and constraints.
- Add indexes based on actual query requirements.
- Avoid destructive migrations without explicit approval.
- Do not assume PostgreSQL behavior or syntax.

## Documentation Conventions

- `docs/` is the authoritative source for formal project knowledge.
- Group related feature documentation by domain.
- Prefer updating an existing document over creating a duplicate.
- AI-created or modified proposals must follow the approval workflow.
- Do not mark AI-generated documents as APPROVED.

## End-to-End and Local Environment

- Playwright specs live in `e2e/` and run against running servers (`cd e2e && npx playwright test`). Edge is the only configured browser.
- Start local servers with `bash scripts/dev.sh` (foreground, Ctrl+C stops) or `scripts/start.sh` (background) on macOS/Linux, and `scripts\dev.cmd` on Windows: API at `127.0.0.1:8000`, web at `127.0.0.1:5173`. The scripts check MySQL, sync dependencies and run migrations first (`scripts/README.md`).
- Mail uses the log mailer. `scripts/last-mail.*` prints the latest verification or reset link.
- Agents must never read `.env` files (denied in `.claude/settings.json`).

## Agent Collaboration

- Main Session is responsible for coordination.
- Specialized agents work within their assigned responsibilities.
- There is no separate Orchestrator Agent.
- Agents must report cross-domain dependencies to the Main Session.
- Specialized agents do not independently delegate to other agents.

## Recording New Conventions

Add a convention only when it:

- Is confirmed by existing implementation or an approved decision.
- Is reusable across future tasks.
- Prevents recurring inconsistencies.
- Is not already documented in a more authoritative location.

Do not turn a one-time implementation choice into a project-wide rule.

When a convention changes, update its authoritative source first
and then synchronize this summary when appropriate.
