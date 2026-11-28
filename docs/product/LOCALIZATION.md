# Localization Requirements

Status: DRAFT

## Supported Languages

- English: en
- Vietnamese: vi

## Current Implementation (verified 2026-11-29)

- Accepted Phase 1 decision #4: English-only UI with an i18n-ready structure. This document proposes superseding it with English and Vietnamese.
- The frontend has no i18n library, no translation resources and no language switcher. All user-facing strings are inline in components, and `index.html` sets `lang="en"`.
- `Intl` formatters use the browser locale in some places and `'en'` in others.
- The backend has a nullable `users.locale` column, editable through `PATCH /api/v1/me` but never read. There is no `Accept-Language` handling and there are no translated content columns.
- Gap: every requirement below is unmet. Choosing an i18n library is a new dependency and needs approval (ADR-009).

## Requirements

- All interface text must support localization.
- Do not hardcode user-facing strings in components.
- Use translation keys and centralized translation resources.
- Keep translation keys stable and meaningful.
- Support language switching.
- Persist user language preference.
- Support user-specific language preference across sessions.
- Define fallback behavior for missing translations.
- Localize dates, numbers, currencies and time formats.
- Handle Vietnamese diacritics correctly.
- Avoid concatenating translated fragments to construct sentences.

## Important Distinction

UI language and learning-content language are separate preferences.

A user may use Vietnamese UI while studying English content.

## Content Localization

Define which learning materials, course descriptions, explanations, notifications and AI feedback must support both languages.

## Open Questions

- Default language selection.
- Translation management workflow.
- Whether all AI feedback must support Vietnamese.
- Whether course content is bilingual.
- Language-specific SEO requirements.
