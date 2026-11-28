---
name: frontend-development
description: Implements and maintains React Web interfaces, pages, components, client-side behavior, localization, themes, and API integration. Use for frontend coding, UI fixes, and React feature implementation.
---

# Frontend Development Workflow

## Purpose

Implement focused, maintainable React Web changes following
the existing project architecture and approved UI requirements.

## Step 1: Inspect the Project

Inspect:

- `package.json`.
- Existing application structure.
- Routing.
- State management.
- Styling approach.
- UI component library.
- Localization implementation.
- Theme implementation.
- API client.
- Existing tests.

Do not assume a particular library or pattern before checking
the actual repository.

## Step 2: Understand the Requirement

Read the approved feature specification and relevant design guidelines.

Identify:

- Target page or component.
- Expected interaction.
- Data requirements.
- API dependencies.
- Loading and error states.
- Responsive behavior.
- Localization requirements.
- Theme requirements.

## Step 3: Reuse Existing Implementation

Before creating a new component or utility:

- Search for an existing equivalent.
- Check whether an existing component can be extended safely.
- Check current design tokens.
- Check existing hooks and utilities.

Do not create components for every small markup section.

Do not introduce a new state-management or styling library
without a demonstrated need.

## Step 4: Implement the Web UI

Follow existing React conventions.

Keep concerns appropriately separated:

- UI rendering.
- User interaction.
- Data access.
- Domain-related client logic.

Avoid unnecessary abstraction.

Do not put business authorization exclusively in the frontend.

Do not implement backend behavior outside the assigned scope.

## Step 5: Localization

- Support English and Vietnamese.
- Use the existing translation system.
- Never hardcode user-facing strings.
- Keep UI language separate from learning-content language.
- Check translated text length and layout wrapping.

## Step 6: Theming

Support:

- Light.
- Dark.
- System.

Use existing theme tokens.

Check:

- Text contrast.
- Backgrounds.
- Borders.
- Focus and hover states.
- Disabled states.
- Dialogs and overlays.
- Exam interfaces where applicable.

Do not add duplicate theme logic.

## Step 7: Responsive and Accessible UI

Design for the Web experience.

Verify relevant desktop, tablet, and mobile viewport behavior.

Pay attention to:

- Semantic HTML.
- Keyboard interaction.
- Focus visibility.
- Labels and accessible names.
- Contrast.
- Text scaling.
- Responsive layout.

Mobile viewport support does not mean introducing a separate
mobile application architecture.

## Step 8: API Integration

Follow existing API contracts.

Handle:

- Loading.
- Success.
- Empty data.
- Validation errors.
- Unauthorized responses.
- Network failures.

Do not invent response structures.

Report missing backend contracts to Main Session.

## Step 9: Verification

Run relevant existing:

- Lint.
- Type checks.
- Build.
- Component tests.
- Frontend integration tests.

Do not create a new test framework for a small UI change.

## Completion Criteria

The frontend change is complete when:

- Approved UI behavior is implemented.
- Existing conventions are followed.
- Localization and themes work.
- Responsive behavior is verified.
- Relevant API errors are handled.
- Relevant checks are reported.
