# ADR-002: Authentication — Sanctum SPA Cookie Mode

Status: Accepted (user-approved 2026-11-28, decision #21, also #10, #11; migrated 2026-11-29)

## Context
The React SPA and Laravel API are served same-site.

## Decision
- Laravel Sanctum in stateful SPA mode: session cookie + `XSRF-TOKEN`/`X-XSRF-TOKEN` CSRF flow, database session driver.
- No bearer tokens. No tokens in web storage.
- Roles: `CUSTOMER`, `ADMIN` (`App\Enums\Role`), enforced server-side (`role:ADMIN` middleware plus the `admin-access` gate).
- Email verification is required before checkout (toggle setting); checkout requires an account; the guest cart merges at login.

## Alternatives Considered
Token (bearer) auth — not chosen for Phase 1.

## Consequences
- Frontend and API must be hosted same-site; CORS allows explicit origins with credentials.
- A future mobile client will need a separate auth decision (Sanctum tokens require the `personal_access_tokens` table, which does not exist; `User` includes `HasApiTokens` unused).
