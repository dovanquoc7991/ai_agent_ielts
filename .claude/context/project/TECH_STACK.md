# Technology Stack

## Confirmed Stack

| Layer | Technology | Status |
|---|---|---|
| Frontend | React | Confirmed |
| Backend | Laravel | Confirmed |
| Database | MySQL 8.4 (all environments) | Confirmed (ADR-007) |
| Initial Platform | Web | Confirmed |
| Future Platform | Mobile (React Native planned) | Planned, not approved |

## Installed Versions (read from the repository on 2026-11-29; re-check the manifests before relying on them)

| Area | Packages |
|---|---|
| Backend (`backend/composer.json`) | PHP ^8.3, Laravel ^13.17, Sanctum ^4.5, PHPUnit ^12.5, Pint |
| Frontend (`frontend/package.json`) | React ^19.3, TypeScript ~7.0, Vite ^8.4, react-router ^8.5, @tanstack/react-query ^5, react-hook-form ^7 + zod ^4, lucide-react, Vitest ^5, oxlint |
| E2E (`e2e/package.json`) | @playwright/test, @axe-core/playwright |
| Not installed | Laravel Boost (not approved), Pest, any i18n library, any payment SDK, any CSS framework |

## Frontend

- React is the frontend framework.
- Develop the Web application first.
- Follow the existing repository conventions.
- Do not assume a package, routing library, state management library,
  styling framework, or UI library without checking the project.
- Inspect `package.json` and existing source code to determine
  the actual installed versions and dependencies.

## Backend

- Laravel is the backend framework.
- Follow the Laravel version and conventions already used.
- Inspect `composer.json` and existing source code before choosing
  framework-specific implementation details.
- Prefer existing framework capabilities over unnecessary dependencies.

## Database

- MySQL 8.4 is used for development, tests, QA and production (ADR-007). SQLite has been removed.
- Local databases: `ielts` (dev), `ielts_testing` (PHPUnit), `ielts_qa_s3`/`ielts_qa_s6` (QA).
- Do not use PostgreSQL-specific syntax or assumptions.
- Inspect Laravel database configuration and existing migrations
  before making schema changes.
- Follow established migration, naming, and relationship conventions.

## Mobile Strategy

- Mobile development is planned for a later phase.
- The mobile framework has not been finalized.
- Do not introduce React Native, Flutter, or another mobile framework
  without an approved decision.
- Reuse API contracts, domain logic, and design tokens where appropriate.
- Do not assume Web UI components can be reused directly on mobile.

## Cross-Cutting Requirements

### Localization
- Application UI languages: English (`en`) and Vietnamese (`vi`).
- UI language and learning-content language are separate.

### Theming
- Light mode.
- Dark mode.
- System preference.

### Payment
- Payment and subscription functionality are in product scope.
- Implemented: `manual` and `test` providers behind a `PaymentProvider` interface (ADR-006). There is no real gateway.
- Payment provider and business policies remain subject to approval.

### Authentication
- Laravel Sanctum in SPA cookie mode, same-site hosting, `/api/v1` (ADR-002, ADR-003).

### Styling
- Plain CSS with CSS custom properties; no UI framework (ADR-008).

## Version and Dependency Rules

Exact versions and dependencies must be determined from the current
repository configuration.

Do not invent technology versions. The versions above are a dated snapshot of the manifests; update them when the manifests change.

Do not add a new dependency unless it solves a demonstrated requirement
that cannot be reasonably satisfied with the existing stack.

## Authoritative References

- `CLAUDE.md`
- `.claude/rules/`
- `docs/product/CONSTRAINTS.md`
- `docs/architecture/`
- `docs/decisions/`
- `package.json`
- `composer.json`
- Laravel configuration and database migrations
