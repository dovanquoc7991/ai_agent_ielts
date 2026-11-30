# ADR-010: In-house Localization Module (English and Vietnamese)

Status: Accepted (user decision, 2026-11-29). Supersedes Phase 1 decision #4 ("English only, i18n-ready").

## Context
The product requires English and Vietnamese UI (`docs/product/LOCALIZATION.md`, DEC-003). The frontend had no i18n layer and all strings were hard-coded English. ADR-009 requires approval for new dependencies.

## Decision
- Use a small in-house module in `frontend/src/i18n/` rather than an i18n library:
  - typed message dictionaries: `messages/en.ts` is the source of truth; `messages/vi.ts` is a typed partial;
  - an `I18nProvider` and `useT()` hook with `{var}` interpolation;
  - `Intl` for numbers, money and dates.
- Missing Vietnamese keys fall back to English.
- Locale resolution, in order:
  1. the user's explicit choice (`localStorage`);
  2. `users.locale` from the account;
  3. a browser language starting with `vi`;
  4. `en`.
- When signed in, changing the language saves `users.locale` via `PATCH /api/v1/me`. No backend change is needed.
- A language switcher sits in the header (public header, auth layout, dashboard topbar).
- Scope of the first step: the shared shell (header, footer, navigation, user menu, overview page, auth pages). Other pages are migrated incrementally.

## Alternatives Considered
- `react-i18next`: more features (namespaces, lazy loading, plurals), but a new dependency. Not needed for two languages without complex plural rules.

## Consequences
- No new dependency; the type system catches missing English keys.
- Vietnamese copy needs native review.
- Pages not yet migrated stay in English until they are converted.
