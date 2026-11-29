---
name: reusable-component
description: Evaluates, designs, and implements reusable React UI components using existing design-system conventions. Use when creating a shared component, extracting a repeated UI pattern, or improving component reuse.
---

# Reusable Component Workflow

## Purpose

Create reusable components only when reuse provides a real benefit.

The goal is maintainability and consistency, not maximizing
the number of reusable components.

## Step 1: Identify the Reuse Problem

Determine:

- Which UI pattern needs to be reused.
- Where it currently appears.
- Whether existing components already solve the problem.
- Whether behavior is genuinely shared.
- Whether the component belongs to the design system or a feature.

Do not assume that similar-looking UI requires the same component.

## Step 2: Inspect Existing Components

Inspect:

- Existing component directories.
- Existing component APIs.
- Design tokens.
- Related patterns.
- Current state and styling conventions.
- Accessibility behavior.
- Theme support.

Prefer reusing an existing component when appropriate.

## Step 3: Decide Whether Extraction Is Justified

A reusable component is justified when it provides a meaningful benefit,
such as:

- Eliminating actual duplicated implementation.
- Standardizing repeated interaction behavior.
- Improving consistency across multiple use cases.
- Providing a stable shared UI primitive.

Do not extract a component just because a section of JSX exists.

Do not create a generic abstraction for hypothetical future reuse.

If a local component is simpler and clearer, keep it local.

## Step 4: Define a Focused Component API

Define only the necessary:

- Props.
- Required and optional values.
- Events and callbacks.
- Variants.
- States.
- Accessibility behavior.

Avoid:

- Excessive props.
- Too many variants.
- Deep configuration objects.
- Unnecessary callback customization.
- Generic rendering APIs.
- Abstractions that expose internal implementation details.

Prefer a simple API that reflects actual use cases.

## Step 5: Implement

Follow existing React and styling conventions.

Use:

- Existing design tokens.
- Existing theme mechanisms.
- Existing localization mechanisms.
- Existing component patterns.

Support relevant states:

- Default.
- Hover.
- Focus.
- Active.
- Disabled.
- Loading.
- Error.

Only implement states relevant to the component.

## Step 6: Accessibility and Responsiveness

Verify:

- Semantic HTML.
- Accessible names.
- Keyboard navigation.
- Focus visibility.
- Contrast.
- Responsive behavior.
- English and Vietnamese text lengths.
- Light and Dark themes.

## Step 7: Verify Usage

Check all relevant usage locations.

Confirm that the new component does not introduce regressions
or unnecessary coupling between unrelated features.

Do not migrate every similar-looking element without evaluating
whether it truly shares the same behavior.

## Step 8: Documentation

Update existing component guidelines only when the component
establishes or changes a shared design-system convention.

Do not create documentation for every small component.

## Completion Criteria

A reusable component is complete when:

- Its reuse is justified.
- Its API remains focused.
- Existing conventions are respected.
- Accessibility and theme behavior are correct.
- Relevant usages are verified.
- No unnecessary abstraction has been introduced.
