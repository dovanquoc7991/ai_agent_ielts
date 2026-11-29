---
name: design-system
description: Creates, maintains, and improves the application's design system, including design tokens, component guidelines, typography, color, themes, and responsive visual conventions. Use when changing shared visual standards or UI consistency.
---

# Design System Workflow

## Purpose

Maintain a consistent and maintainable design system for the IELTS
learning application.

The system must support the Web experience and allow appropriate
future reuse of design tokens and guidelines.

## Step 1: Inspect the Existing Design System

Read:

- `docs/design-system/README.md`
- `docs/design-system/DESIGN_PRINCIPLES.md`
- `docs/design-system/DESIGN_TOKENS.md`
- `docs/design-system/COMPONENT_GUIDELINES.md`

Inspect existing frontend theme definitions, tokens, and components
when implementation is involved.

Identify whether the requested visual property or component
already exists.

## Step 2: Understand the Design Requirement

Identify:

- Which user experience needs improvement.
- Which screens or components are affected.
- Whether the change is global or local.
- Which existing tokens or guidelines apply.
- Whether the change affects multiple pages.

Do not redesign the entire design system for a local UI issue.

## Step 3: Maintain Design Tokens

Use semantic tokens for applicable properties:

- Color.
- Typography.
- Spacing.
- Radius.
- Borders.
- Elevation.
- Focus and interaction states.
- Theme-specific values.

Prefer semantic names that express purpose rather than appearance.

Avoid:

- Duplicate tokens.
- One-off tokens without a reusable reason.
- Hardcoded theme-specific colors in components.
- Excessive token levels.
- Tokens for values that are unlikely to be reused.

Do not introduce a token abstraction beyond what the project needs.

## Step 4: Theme Support

Support:

- Light.
- Dark.
- System.

Ensure relevant tokens have correct values across themes.

Check:

- Contrast.
- Text readability.
- Borders.
- Disabled states.
- Focus states.
- Interactive states.
- Exam interface readability.

Do not create a separate visual system for each theme.

## Step 5: Localization and Layout

Support English and Vietnamese.

Consider:

- Longer translated labels.
- Text wrapping.
- Button width.
- Form layout.
- Font rendering.
- Responsive behavior.

Keep application UI language separate from learning-content language.

## Step 6: Component Guidelines

Define shared component behavior only when it improves consistency.

Specify:

- Purpose.
- Variants when justified.
- Interaction states.
- Accessibility.
- Theme behavior.
- Responsive behavior.

Avoid unnecessary variants and complex configuration.

## Step 7: Implementation and Verification

When implementation is assigned:

- Reuse existing components and tokens.
- Update only affected areas.
- Check both Light and Dark themes.
- Check relevant responsive sizes.
- Check both supported languages.
- Verify keyboard and focus behavior where applicable.

## Step 8: Documentation

Update the existing design-system documents.

Do not create new documentation files unless the current structure
cannot reasonably represent the required information.

## Completion Criteria

The design-system change is complete when:

- Existing conventions are respected.
- New values or components have a clear purpose.
- Themes remain consistent.
- Localization is supported.
- Relevant UI has been verified.
- Documentation reflects meaningful changes.
