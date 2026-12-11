---
name: reusable-component
description: Evaluate, design, or implement reusable React UI components using existing design-system conventions
---
# Reusable Component Workflow

## 1. Identify the reuse problem

Determine the pattern, current locations, existing equivalents, genuinely shared behavior, and whether it belongs to the design system or a feature. Similar appearance alone does not require a shared component.

## 2. Inspect existing components

Inspect relevant component directories/APIs, tokens, patterns, state/styling conventions, accessibility, and themes. Prefer existing components where appropriate.

## 3. Decide whether extraction is justified

Extract only when it eliminates actual duplication, standardizes repeated interaction, improves consistency, or provides a stable shared primitive. Keep local UI local when clearer; do not build hypothetical generic abstractions.

## 4. Define and implement a focused API

Specify only necessary props, values, callbacks, variants, states, and accessibility behavior. Avoid excessive props/variants, deep configuration, generic rendering APIs, and exposing internals.

Follow React/styling conventions and reuse tokens, theme, localization, and component patterns. Implement only relevant states (default, hover, focus, active, disabled, loading, error).

## 5. Verify usage and document

Check semantic HTML, accessible names, keyboard/focus, contrast, responsive behavior, English/Vietnamese text, Light/Dark themes, and relevant usage locations. Do not migrate every similar-looking element without evaluating behavior. Update existing component guidance only when a shared convention changes.

## Completion

Reuse is justified, API focused, conventions followed, accessibility/theme behavior correct, usages verified, and no needless abstraction introduced. Report outcome to the Orchestrator.
