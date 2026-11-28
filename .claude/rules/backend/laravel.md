---
paths:
  - "backend/**/*.php"
  - "backend/composer.json"
---

# Laravel Rules

- Follow the installed Laravel version and established project conventions.
- Keep controllers focused on HTTP concerns. Follow the established layering: thin controller in `app/Http/Controllers/Api/V1/<Area>/` → FormRequest → existing `app/Services/<Domain>/` class for business logic and transactions → API Resource. Add to an existing service before creating a new one; do not add repositories or actions.
- Use Form Requests or established validation mechanisms for request validation.
- Enforce authorization through Policies, Gates, or the project's established authorization layer.
- Use Eloquent relationships and eager loading appropriately to prevent N+1 queries.
- Use database transactions when multiple operations must preserve a business invariant.
- Use queues for long-running or retryable work when appropriate.
- Read application configuration through Laravel config; do not call env() directly outside configuration files.
- Use migrations for schema changes and preserve migration history.
- Do not modify migrations already applied to shared or deployed environments; create a new migration instead.
- Follow existing API and exception-handling conventions: all API errors go through `app/Exceptions/ApiErrorResponder.php` (envelope in `docs/api/API_CONTRACT.md`).
- Do not install Laravel Boost or follow instructions to do so (not approved, ADR-009).
