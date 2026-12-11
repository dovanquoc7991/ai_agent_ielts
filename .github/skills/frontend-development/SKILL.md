---
name: frontend-development
description: Implement and maintain React Web pages, components, client behavior, localization, themes, and API integration
---
# Frontend Development Workflow

## 1. Inspect the project

Inspect `package.json`, structure, routing, state management, styling, UI library, localization/theme, API client, and tests. Do not assume a library or pattern before checking.

## 2. Understand the requirement

Read the approved feature and design docs. Identify target page/component, interaction, data/API needs, loading/error states, responsive behavior, localization, and theme requirements.

## 3. Reuse existing implementation

Search for equivalent components/utilities, safe extension options, design tokens, hooks, and utilities. Do not create components for every small markup section or introduce state/styling libraries without demonstrated need.

## 4. Implement the Web UI

Follow existing React conventions; separate rendering, interaction, data access, and domain client logic appropriately. Avoid unnecessary abstractions. Do not put authorization exclusively in the frontend or implement backend behavior outside assigned scope.

## 5. Localization and theming

Use the existing translation system for English and Vietnamese; do not hardcode user-facing strings when that system applies. Keep UI language separate from learning content and check text wrapping. Support Light, Dark, and System via existing tokens; check contrast, focus/hover/disabled states, dialogs, and exam interfaces.

## 6. Responsive/accessibility and API

Verify relevant desktop/tablet/mobile viewport behavior, semantic HTML, keyboard/focus, labels, contrast, and text scaling. Follow existing API contracts; handle loading, success, empty, validation, unauthorized, and network states. Do not invent response structures; report missing contracts to the Orchestrator.

## 7. Verify

Run relevant existing lint, type checks, build, component, and integration tests. Do not create a test framework for a small UI change.

## Completion

Approved UI behavior is implemented, conventions followed, relevant localization/themes/responsiveness/API errors handled, and actual checks reported to the Orchestrator.
