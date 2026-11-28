# ADR-003: API Versioning and Response Envelope

Status: Accepted (user-approved 2026-11-28, decision #21; envelope as implemented in Sprints 1–5; migrated 2026-11-29)

## Decision
- Product endpoints live under `/api/v1`; `/api/health` stays unversioned.
- Success: `{ data }` or paginated `{ data, links, meta }` via Laravel API Resources.
- Errors (all non-2xx on `/api/*`): `{ message, code, reason?, errors?, request_id }`, produced centrally by `app/Exceptions/ApiErrorResponder.php`.
- Every response carries `X-Request-Id`.
- Retry-safe writes (checkout) accept an `Idempotency-Key` header.

## Consequences
Details: `docs/api/API_CONTRACT.md`. Breaking changes require a new version or an approved migration plan.
