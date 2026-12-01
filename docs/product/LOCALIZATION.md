# Localization Requirements

Status: DRAFT

## Supported Languages

- English: en
- Vietnamese: vi

## Current Implementation (2026-11-29, ADR-010)

- **Module:** in-house `frontend/src/i18n/`, with no dependency.
  - `messages/en.ts` is the source of truth (typed keys; a misspelled key fails `tsc`).
  - `messages/vi.ts` is a partial dictionary; any missing key falls back to English.
  - `useT()` provides `t`, `{var}` interpolation, and `Intl` formatters for numbers, money and dates.
- **Language switcher (English / Tiếng Việt)** appears in:
  - the public header (desktop, plus the mobile menu);
  - the top of the auth layout;
  - the dashboard and admin topbar.
- **Locale resolution, in order:**
  1. the explicit choice saved on the device (`localStorage`);
  2. the account's `users.locale`;
  3. a browser language starting with `vi`;
  4. English.
- **Persistence:** a signed-in user's change is saved to `users.locale` (`PATCH /api/v1/me`, best effort, failures ignored silently).
- **Sync:** `<html lang>` follows the locale, and a change in one tab applies to the others.
- **Translated (shared shell):** header, footer, navigation (public, dashboard and admin nav labels), user menu, theme toggle, the overview page (`/`), the auth pages (login, register, forgot, reset, verify email) and their validation messages, the session dialogs and banners, password strength, and the show/hide password control.
- **Still English** (to migrate incrementally): the dashboard, account, cart, checkout, order and admin page content, plus the internal text of generic UI components (loading, dismiss, close).
- **Kept as entered or as sent:**
  - Admin-entered content (site name, tagline, SEO text, hero text) is shown as entered.
  - Server validation messages are shown in English, because the backend has no `Accept-Language` handling.
- **Review needed:** the Vietnamese copy needs native review.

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
