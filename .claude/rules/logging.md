---
paths:
  - "frontend/**/*"
  - "backend/**/*"
  - "mobile/**/*"
  - "shared/**/*"
  - "infrastructure/**/*"
---

# Logging and Observability Rules

## Logging Principles
- Use the project's centralized logging mechanism.
- Use appropriate log levels: DEBUG, INFO, WARNING, ERROR, and CRITICAL where supported.
- Prefer structured logs with meaningful context.
- Log actionable events, errors, and operational failures.
- Avoid excessive, duplicate, or meaningless logs.
- Never use console output or temporary debugging logs as a permanent logging solution.

## Security and Privacy
- Never log passwords, tokens, API keys, credentials, or secrets.
- Do not log full transcripts, essay answers, audio content, AI prompts, or other sensitive learning data.
- Avoid logging personally identifiable information unless explicitly required and approved.
- Do not expose internal errors, stack traces, or sensitive details to end users.
- Follow approved data retention and access-control policies.

## Backend Logging
- Use Laravel's configured logging facilities.
- Include relevant context such as request ID, operation, and error category.
- Log unexpected exceptions with sufficient diagnostic information.
- Log important background job failures and external service failures.
- Avoid logging full request bodies or database records.
- Prevent duplicate exception logging across multiple application layers.

## Frontend Logging
- Avoid leaving console.log, console.debug, or temporary debugging statements in production code.
- Use the project's centralized error-reporting mechanism when available.
- Handle user-facing errors separately from internal diagnostic information.
- Do not send sensitive user content to external monitoring services.

## Audit and Analytics
- Keep operational logs separate from audit trails and product analytics.
- Record security-sensitive and business-critical actions through an explicitly designed audit mechanism.
- Do not treat application logs as the source of truth for user activity or business transactions.