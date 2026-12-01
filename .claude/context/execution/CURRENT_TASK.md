# Current Task

## Status

`COMPLETED` (not committed)

## Task Information

- **Task ID:** UI-001
- **Task:** Overview page redesign (header, info bar banner, hero slider, Latest IELTS tests section)
- **Started At:** 2026-11-30
- **Last Updated:** 2026-11-30
- **Priority:** Medium

## Objective

Redesign the guest Overview page per the user's requests: logo and site actions in the header, a full-width text banner, calmer slide CTA motion, livelier slide art, richer slide copy without checklists, and a "Latest IELTS tests" section (static sample cards, Coming-soon library button, no decorative background) replacing Benefits.

## Scope

### Included

`frontend/src/layouts/{Header,InfoBar}.tsx`, `layout.css`, `config/banner.ts`, `styles/tokens.css` (`--header-h` 64px), `features/home/**` (HeroSlider, slide art, LatestTests, latestTestsConfig), `pages/OverviewPage.tsx`, i18n messages, related tests, `docs/design-system/README.md`.

### Excluded

Backend, API contract, database, git commits.

## Requirements and References

User requests in session 2026-11-30; `docs/design-system/README.md` (Header, Info bar, Overview hero slider, Latest IELTS tests).

## Assigned Work

Main Session; `frontend-engineer` (implementation), `code-reviewer` (independent review).

## Acceptance Criteria

- Requested layout and visuals in place in en/vi, light/dark, desktop and mobile.
- `npx tsc -b`, `npm run lint`, `npx vitest run`, `npm run build` pass.
- Review findings fixed or recorded (KNOWN_ISSUES ISSUE-015).

## Current Status

Completed and verified in the browser preview (1440px light, 1024px vi, 375px dark). Not committed.

## Blockers

None.

## Next Action

User reviews in the browser; product owner decides the open copy items in ISSUE-015; then commit on `improve-ui`.

---

## Update Rules

Update this file when:

- A new task starts.
- The task objective or scope changes.
- The task is completed, cancelled, or blocked.

Keep only the current active task here.

Do not store the full implementation history in this file.
