# Theme Requirements

Status: DRAFT

## Supported Themes

- Light
- Dark
- System

## Current Implementation (verified 2026-11-29)

- Light, Dark and System are implemented in `frontend/src/theme/ThemeProvider.tsx`, with tokens in `frontend/src/styles/tokens.css` and a no-flash inline script in `frontend/index.html`.
- The default mode is System. An explicit choice persists in `localStorage` and syncs across tabs. Theme transitions are skipped under reduced motion.
- A WCAG contrast test covers both themes (`tokens.contrast.test.ts`).
- Not yet applicable: charts, media controls and exam interfaces, because these features do not exist yet.
- Gap: the preference is stored per browser only, not per user account (see Open Questions).

## Requirements

- Provide a theme selection control.
- Support automatic system preference detection.
- Persist explicit user preference.
- Apply themes consistently across the application.
- Use semantic design tokens.
- Ensure readable contrast in both themes.
- Avoid hardcoded theme-specific colors in components.
- Support charts, media controls, forms, dialogs and exam interfaces in both themes.
- Avoid flashing the wrong theme during initial application load.
- Keep shared design tokens independent from platform-specific rendering.

## Open Questions

- Default theme.
- Whether theme preference is synchronized across devices.
- Whether exam interface uses a dedicated theme.
