---
paths:
  - "frontend/**/*"
  - "backend/**/*"
  - "e2e/**/*"
  - "mobile/**/*"
  - "shared/**/*"
  - "scripts/**/*"
---

# Testing Rules

- Add or update tests when changing behavior, business logic, API contracts, or data handling.
- Cover successful behavior, validation failures, authorization, and important edge cases.
- Test observable behavior rather than internal implementation details.
- Keep tests deterministic; mock external AI services, third-party APIs, and unreliable dependencies where appropriate.
- Use the project's existing testing framework and conventions:
  - Backend: PHPUnit (`cd backend && php artisan test`; style check `vendor/bin/pint --test`).
  - Frontend: Vitest with Testing Library (`cd frontend && npm run test`), plus `npx tsc -b`, `npm run lint` and `npm run build`.
  - End-to-end: Playwright in `e2e/` (`cd e2e && npx playwright test`) against running servers.
- Run focused tests first, then relevant broader test suites.
- Do not delete, weaken, or bypass tests merely to obtain a passing result.
- Report executed test commands and actual results. Clearly identify tests that were not run.
