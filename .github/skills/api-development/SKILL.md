---
name: api-development
description: Design, implement, modify, and verify Laravel APIs, validation, authorization, response formats, API contracts, and frontend-backend integration
---
# API Development Workflow

## Purpose

Apply a consistent workflow to API changes in the existing React/Laravel application. This skill does not replace the responsibilities of the Backend Engineer or Database Engineer.

## 1. Understand the requirement

Identify the business capability, expected behavior, calling client, permissions, input/output, error cases, and relevant existing behavior. Read the approved feature specification and API documentation. If behavior is unclear, report the missing decision to the Orchestrator rather than inventing a contract.

## 2. Inspect existing conventions

Inspect only relevant routes, controllers, Form Requests, models/policies, API Resources, existing services, exception handling, auth middleware, tests, and API docs. Follow the established style; do not introduce a new API architecture or response framework without need.

## 3. Define the contract

Specify applicable method/route, authentication, authorization, request, validation, success/error response, status codes, pagination/filtering/sorting, idempotency, and rate limiting. Do not add unnecessary fields/options or contradict approved business requirements.

## 4. Implement

When implementation is assigned, follow Laravel conventions; reuse models, policies, validation, response handling, and services. Validate at the API boundary, authorize server-side, avoid leaking exception details, and use transactions when data consistency requires them. Avoid unnecessary service/repository/abstraction layers and unrelated frontend/database changes.

## 5. Check security and reliability

Consider unauthorized access, cross-user resources, input validation, sensitive data, SQL injection, duplicate requests, race conditions, and payment-webhook authenticity/idempotency where applicable. Add mechanisms only for demonstrated needs.

## 6. Verify and document

Run relevant API, feature, validation, authorization, and integration tests. Check success, invalid input, unauthorized access, missing resources, and requirement-relevant edge cases. Update existing `docs/api/` documentation when the contract changes.

## Completion

Approved behavior is implemented; contract and code agree; authorization and validation are handled; relevant tests pass; docs are updated; and remaining limitations are reported to the Orchestrator.
