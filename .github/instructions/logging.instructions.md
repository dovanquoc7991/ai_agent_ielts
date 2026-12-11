---
applyTo: 'frontend/**, backend/**, mobile/**, shared/**, infrastructure/**'
---
# Logging and Observability Rules

## Logging

- Use the project's centralized logging mechanism.
- Use appropriate log levels where supported and prefer structured logs with meaningful context.
- Log actionable events, errors, and operational failures. Avoid excessive, duplicate, or meaningless logs.
- Never use console output or temporary debugging logs as a permanent logging solution.

## Security and privacy

- Never log passwords, tokens, API keys, credentials, or secrets.
- Do not log full transcripts, essay answers, audio content, AI prompts, or other sensitive learning data.
- Avoid logging personally identifiable information unless explicitly required and approved.
- Do not expose internal errors, stack traces, or sensitive details to end users.
- Follow approved data retention and access-control policies.

## Backend and frontend

- Backend: use Laravel's configured logging facilities; include relevant context such as request ID, operation, and error category. Log unexpected exceptions and important job/external-service failures without full request bodies or records. Prevent duplicate exception logging across layers.
- Frontend: remove `console.log`, `console.debug`, and temporary debugging statements from production code. Use centralized error reporting when available, handle user-facing errors separately from diagnostics, and do not send sensitive user content to external monitoring.

## Audit and analytics

- Keep operational logs separate from audit trails and product analytics.
- Record security-sensitive and business-critical actions through an explicitly designed audit mechanism.
- Do not treat application logs as the source of truth for user activity or business transactions.
