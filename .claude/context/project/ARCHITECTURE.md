# Architecture Context

## Architecture Direction

The initial application architecture consists of:

- React Web frontend.
- Laravel backend.
- MySQL database.

Web is the first delivery platform. Mobile is a future platform.

The actual application architecture must be verified against
the current repository and approved architecture documentation.

## As-Built Summary (verified 2026-11-29)

- **Frontend:** React SPA (`frontend/`) using a cookie-authenticated fetch client to talk to the Laravel JSON API (`backend/`, `/api/v1`).
- **Backend layering:** thin controller → FormRequest → `app/Services/*` → API Resource, with one error envelope.
- **Payments and access:** a payment provider interface, plus entitlements with an `access-feature` gate for future learning modules.
- **Infrastructure:** one relational database, queued mail, and a scheduler (`entitlements:expire`).
- **Not present:** CI, a shared or mobile package, an i18n layer.

Full description: `docs/architecture/SYSTEM_ARCHITECTURE.md` (as-built, not approved), `docs/api/API_CONTRACT.md`, `docs/database/SCHEMA.md`.

## Architectural Boundaries

### Frontend

Responsible for:

- User interface and interaction.
- Page and component rendering.
- Client-side state required by the UI.
- Frontend validation for user experience.
- API communication.
- Localization and theme presentation.

### Backend

Responsible for:

- Business rules and application workflows.
- Authentication and authorization.
- API validation.
- Data access and persistence.
- Subscription and entitlement enforcement.
- Integration with external services.
- Background processing when required.

### Database

MySQL stores persistent application data.

Schema and relationships must follow approved domain requirements
and the existing database conventions.

## Important Domain Areas

- User Management.
- Assessment and Mock Examination.
- AI Learning.
- Vocabulary Learning.
- Gamification.
- Video Courses.
- Learning Analytics.
- Monetization.

Refer to `docs/features/` and `docs/domain/` for formal details.

## Cross-Platform Direction

- Web is implemented first.
- API contracts and domain rules should be reusable where appropriate.
- Design tokens may be shared when suitable.
- Platform-specific rendering remains separate when required.
- Do not assume React DOM components are directly reusable
  in React Native or another future mobile framework.

## Architecture Constraints

- Prefer the simplest architecture that satisfies approved requirements.
- Follow the actual project structure and established conventions.
- Do not add unnecessary architectural layers.
- Do not introduce microservices without a demonstrated need.
- Do not introduce CQRS, event sourcing, repository layers,
  factories, managers, or generic abstractions by default.
- Avoid duplicating functionality already provided by the framework.
- Do not optimize for hypothetical future scale.
- Do not redesign unrelated modules.

Every proposed architectural addition must have a clear problem
and a justified benefit.

## Architecture References

Formal architecture:
- `docs/architecture/ARCHITECTURE_PROPOSAL.md`
- `docs/architecture/SYSTEM_ARCHITECTURE.md`

Technical decisions:
- `docs/decisions/`

Implementation conventions:
- `CLAUDE.md`
- `.claude/rules/`

## Important

This file provides concise architectural context only.

It does not establish unapproved architectural proposals as final decisions.

When this file conflicts with approved architecture documentation,
the approved documentation takes precedence.
