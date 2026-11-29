# Non-Functional Requirements

Status: DRAFT

## Performance

- Define measurable page-load and API response targets.
- Optimize media delivery and large learning content.
- Avoid unnecessary database queries.
- Support asynchronous processing for long-running AI tasks.

## Scalability

- Design for increasing users, tests, submissions and learning records.
- Evaluate background queues and caching where appropriate.
- Avoid unnecessary architectural complexity before scale requirements are known.

## Security

- Secure authentication and authorization.
- Validate untrusted inputs.
- Protect personal and learning data.
- Secure payment workflows.
- Apply least privilege.

## Reliability

- Preserve submitted answers and learning progress.
- Handle AI and external-service failures.
- Support safe retry of appropriate operations.
- Maintain payment and subscription consistency.

## Accessibility

- Semantic UI.
- Keyboard accessibility.
- Sufficient contrast.
- Accessible form validation.
- Respect reduced-motion preferences.

## Maintainability

- Modular frontend and backend.
- Automated testing.
- Documented API contracts.
- Consistent coding conventions.

## Open Questions

Define measurable availability, latency, concurrency, recovery and retention targets.
