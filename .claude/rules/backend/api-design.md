---
paths:
  - "backend/routes/**/*"
  - "backend/app/Http/**/*"
  - "backend/tests/Feature/**/*"
  - "docs/api/**/*"
---

# API Design Rules

- Follow REST conventions and the project's established endpoint structure.
- Keep request and response contracts explicit and consistent.
- Validate request data on the backend, regardless of frontend validation.
- Enforce authentication, authorization, and resource ownership for protected endpoints.
- Use appropriate HTTP methods and status codes.
- Apply consistent error responses according to the approved API contract.
- Support pagination, filtering, and sorting for collection endpoints when required.
- Avoid exposing internal database fields or sensitive information.
- Consider idempotency for operations that may be retried.
- Maintain API documentation and shared contracts when endpoint behavior changes.
- Avoid breaking existing clients without an approved migration or versioning strategy.
