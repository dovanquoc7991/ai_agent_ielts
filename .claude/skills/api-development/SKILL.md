---
name: api-development
description: Designs, implements, modifies, and verifies application APIs. Use when creating or changing Laravel API endpoints, request validation, authorization, response formats, API contracts, or frontend-backend integration.
---

# API Development Workflow

## Purpose

Provide a consistent workflow for designing and implementing API changes
within the existing React and Laravel application.

This skill covers API-related work. It does not replace the responsibility
of the Backend Engineer or Database Engineer.

## Step 1: Understand the API Requirement

Identify:

- Business capability being supported.
- Expected API behavior.
- Calling client or application area.
- Required user permissions.
- Input and output data.
- Expected error cases.
- Relevant existing API behavior.

Read the relevant approved feature specification and API documentation.

If the expected behavior is unclear, report the missing decision
to Main Session before inventing an API contract.

## Step 2: Inspect Existing API Conventions

Inspect the existing Laravel implementation.

Check only relevant areas:

- Routes.
- Controllers.
- Form Requests.
- Models and policies.
- API Resources or response transformers.
- Existing services, if the project already uses them.
- Exception handling.
- Authentication middleware.
- Tests.
- API documentation.

Follow the existing API style.

Do not introduce a new API architecture or response framework
when the current implementation is sufficient.

## Step 3: Define the API Contract

For each endpoint, define the applicable details:

- HTTP method and route.
- Authentication requirements.
- Authorization rules.
- Request parameters and body.
- Validation rules.
- Successful response structure.
- Error response structure.
- Relevant HTTP status codes.
- Pagination, sorting, and filtering when required.
- Idempotency when required.
- Rate limiting when required.

Do not add unnecessary contract fields or options.

Ensure API behavior matches approved business requirements.

## Step 4: Implement

When implementation is assigned:

- Follow existing Laravel conventions.
- Reuse existing models, policies, validation, and response handling.
- Validate input at the API boundary.
- Enforce authorization on the backend.
- Avoid leaking internal exception details.
- Use transactions when data consistency requires them.
- Avoid unnecessary service, repository, or abstraction layers.
- Do not implement unrelated frontend or database changes.

## Step 5: Handle Security and Reliability

Check relevant risks:

- Unauthorized access.
- Access to another user's resources.
- Input validation.
- Sensitive data exposure.
- SQL injection.
- Duplicate requests.
- Race conditions.
- Payment webhook authenticity and idempotency when applicable.

Do not add infrastructure or security mechanisms without a concrete need.

## Step 6: Verify

Run the relevant existing checks:

- API tests.
- Feature tests.
- Validation tests.
- Authorization tests.
- Integration tests where applicable.

Check:

- Success behavior.
- Invalid input.
- Unauthorized access.
- Missing resources.
- Edge cases relevant to the requirement.

Do not test unrelated endpoints.

## Step 7: Update Documentation

Update the existing API documentation under `docs/api/`
when the API contract changes.

Prefer updating an existing document.

Do not create an unnecessary document for every endpoint.

## Completion Criteria

The API change is complete when:

- Approved behavior is implemented.
- Contract and implementation agree.
- Authorization and validation are handled.
- Relevant tests pass.
- Relevant documentation is updated.
- Remaining limitations are clearly reported.
