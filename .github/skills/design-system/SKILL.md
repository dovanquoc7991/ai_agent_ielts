---
name: design-system
description: Maintain shared design tokens, component guidance, typography, colors, themes, responsive visual conventions, and UI consistency
---
# Design System Workflow

## 1. Inspect the existing system

Read relevant files among `docs/design-system/README.md`, `DESIGN_PRINCIPLES.md`, `DESIGN_TOKENS.md`, and `COMPONENT_GUIDELINES.md`. Inspect implementation tokens, themes, and components when needed. Identify whether the requested property/pattern already exists.

## 2. Understand scope

Identify the user experience, screens/components, global vs local impact, applicable tokens/guidelines, and affected pages. Do not redesign the entire system for a local issue.

## 3. Maintain tokens and components

Use semantic tokens for color, typography, spacing, radius, borders, elevation, focus, and interaction states. Add/modify tokens centrally. Avoid duplicate/one-off tokens, hard-coded theme colors, excessive token levels, unnecessary component variants, and complex configuration.

## 4. Themes, localization, and layout

Support Light, Dark, and System. Check contrast, readability, borders, disabled/focus/interactive states, and exam readability. Support English and Vietnamese, longer translated labels, wrapping, buttons, forms, and font rendering. Keep UI language distinct from learning-content language.

## 5. Implement, verify, and document

When assigned implementation, reuse existing tokens/components, update only affected areas, and verify relevant themes, responsive sizes, languages, keyboard/focus behavior, and accessibility. Update existing design-system docs; create files only when the current structure cannot reasonably express the information.

## Completion

Existing conventions remain consistent, new values/components have a clear purpose, relevant themes/localization/UI are verified, and meaningful documentation is updated. Report results and open decisions to the Orchestrator.
