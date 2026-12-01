# ADR-013: Recharts and Fluent Emoji for the Dashboard and Sidebar

Status: Accepted (user decision, 2026-12-01).

## Context
The customer Dashboard is being redesigned around learning progress. The user asked for charts rather than plain numbers, and for casual, colourful icons (a friendly, game-like feel) on the Dashboard and the signed-in sidebar instead of plain line icons. The project had no chart library and used only `lucide-react` line icons. ADR-009 requires approval for new dependencies.

## Decision
- **Charts: Recharts** (npm `recharts`, MIT), pinned to an exact 3.x version. It is imported only by the Dashboard home blocks, which load in the lazy dashboard route chunk, so it does not enlarge the public pages' bundle. Chart colours come from design tokens. Every chart has a text summary for screen readers, and animation is off under `prefers-reduced-motion`.
- **Icons: Fluent Emoji, Flat style** (Microsoft, MIT). Only the SVGs in use are vendored into `frontend/src/assets/fluent-emoji/`, unmodified, from the official `microsoft/fluentui-emoji` repository at a pinned commit. The licence is copied next to them, with a README recording the source URL, commit and file list. They are rendered through `components/ui/Emoji.tsx` (decorative by default). No npm package and no runtime CDN request.
- Fluent Emoji is used for Dashboard blocks. Utility controls (menus, chevrons, close, kebab) keep `lucide-react`.
- **Amendment (2026-12-01, user decision):** the sidebar tabs went back to `lucide-react` line icons; the sidebar-only emoji files were removed from the vendored set.
- **Licence notices:** `THIRD_PARTY_NOTICES.md` at the repository root holds the full MIT texts for both, and `frontend/public/third-party-notices.txt` ships the same text with every build.

## Alternatives Considered
- **Hand-written SVG charts.** No dependency, but tooltips, axes and responsiveness would be rebuilt by hand.
- **A custom illustrated icon set.** Fully on-brand, but needs a designer; the vendored files can be replaced later without code changes beyond the asset map.
- **Duolingo or other branded assets.** Rejected: proprietary.

## Consequences
- Two new third-party assets to maintain: Recharts upgrades follow ADR-009; adding an emoji means vendoring one more file and updating the README table.
- The dashboard chunk grows by the Recharts size (see the build output in PROGRESS.md).
- Fluent Emoji are emoji-style images, so icons may read as emoji rather than a bespoke icon family.
- **Amendment (2026-12-01, ADR-014):** a set of 12 animal Fluent Emoji (Flat) is vendored as profile avatars, same licence handling.
