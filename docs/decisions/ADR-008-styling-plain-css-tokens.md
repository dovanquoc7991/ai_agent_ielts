# ADR-008: Styling with Plain CSS and Design Tokens

Status: Accepted (user-approved 2026-11-28, decision #20; migrated 2026-11-29)

## Decision
- Plain CSS with CSS custom properties; no UI framework (MUI/Ant) and no CSS-in-JS runtime.
- Tokens in `frontend/src/styles/tokens.css`; Light, Dark and System themes via `data-theme` and `ThemeProvider`.

## Consequences
Token specification: `docs/design-system/DESIGN_TOKENS.md`. A platform-neutral token export for mobile does not exist yet.
