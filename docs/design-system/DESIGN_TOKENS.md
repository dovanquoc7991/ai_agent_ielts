# Design Tokens

Status: DRAFT
Owner: ui-ux-designer. Implementation: `frontend/src/styles/tokens.css` (source of truth for exact values), `frontend/src/theme/ThemeProvider.tsx`, no-flash script in `frontend/index.html`. Contrast is enforced by `frontend/src/styles/tokens.contrast.test.ts`.

## Token Categories

- Color
- Typography
- Spacing
- Sizing
- Border Radius
- Shadows
- Elevation
- Motion
- Breakpoints (implemented: 640 / 1024 / 1280; see KNOWN_ISSUES for outliers)
- Z-index

## Themes

- Light
- Dark
- System (follows `prefers-color-scheme`; resolves to Light or Dark)

Use semantic tokens instead of hardcoded visual values.

## Implemented Token Specification (as-built)

Migrated from the former `docs/design/tokens.md` (Sprint 1, extended in Sprints 2–4). Values were verified identical to `tokens.css` on 2026-11-29; `tokens.css` additionally defines `--danger-hover-filter`, `--admin-preview-w`, `--admin-panel-w`, `--logo-preview-h` and `--shimmer`. If this document and `tokens.css` differ, `tokens.css` wins and this document must be updated.

Future mobile: values are reusable, but the CSS-variable format is Web-specific; a platform-neutral token export is not implemented.

---

Status: final for Sprint 1 implementation (S1-4). Supersedes section 2 and 5 of the former `docs/UI_UX_GUIDELINES.md` (git history) where values differ (differences are listed in section 9). Styling: plain CSS variables, no runtime CSS-in-JS (ADR-008). Fonts: Inter (body and headings) via `@fontsource-variable/inter` (Plus Jakarta Sans dropped 2026-12-01 at the product owner's request).

Files FE creates: `frontend/src/styles/tokens.css` (sections 2-5), `base.css` (section 7), `motion.css` (section 6), `frontend/src/theme/` (ThemeProvider, section 8), inline script in `frontend/index.html` (section 8.1).

---

### 1. Theme approach

- Attribute: `<html data-theme="light|dark">` always holds the RESOLVED theme. `<html data-theme-mode="light|dark|system">` holds the user preference (used by the toggle UI only; CSS never reads it).
- Light tokens live on `:root`; dark overrides on `:root[data-theme="dark"]`. Components use semantic tokens only, never hex.
- Without JS the page is light (script cannot run). Acceptable; no `prefers-color-scheme` duplicate block.
- `color-scheme` is set per theme so native controls, scrollbars and autofill follow.

### 2. Color tokens

#### 2.1 Light (`:root`)

| Token | Value | Notes |
|---|---|---|
| `--bg` | `#FFFFFF` | page |
| `--bg-subtle` | `#F5F6FB` | alt sections, table header |
| `--surface` | `#FFFFFF` | cards |
| `--surface-raised` | `#FFFFFF` | popovers (with shadow) |
| `--border` | `#E2E4F0` | decorative dividers |
| `--border-strong` | `#7F85A8` | input and control borders (changed) |
| `--text` | `#0B1030` | |
| `--text-muted` | `#4A5072` | |
| `--text-faint` | `#5F6585` | placeholder, captions (changed) |
| `--primary` | `#0272AD` | fills; same blue as `--accent` |
| `--primary-hover` | `#075985` | |
| `--on-primary` | `#FFFFFF` | |
| `--primary-text` | `#0369A1` | links, text, thin lines and control borders; a scope that overrides `--primary` must override this too |
| `--accent` | `#0272AD` | accent button fill, focus ring |
| `--accent-hover` | `#075985` | |
| `--on-accent` | `#FFFFFF` | |
| `--accent-soft` | `#E0F2FE` | chip background |
| `--accent-text` | `#0369A1` | accent-colored text on light surfaces |
| `--success` / `--success-soft` | `#0B7A4B` / `#E3F6EC` | |
| `--warning` / `--warning-soft` | `#8A5A00` / `#FFF3D6` | |
| `--error` / `--error-soft` | `#C0262D` / `#FDE8E9` | |
| `--info` / `--info-soft` | `#1F5FD6` / `#E4EEFF` | |
| `--neutral-soft` | `#EEF0F7` | neutral badge background (new) |
| `--on-error` | `#FFFFFF` | danger button text (new) |
| `--focus-ring` | `#0272AD` | |
| `--scrim` | `rgba(10,14,36,.55)` | modal backdrop |

#### 2.2 Dark (`:root[data-theme="dark"]`)

| Token | Value |
|---|---|
| `--bg` | `#0A0E24` |
| `--bg-subtle` | `#0F1430` |
| `--surface` | `#131841` |
| `--surface-raised` | `#1A2050` |
| `--border` | `#2A3163` |
| `--border-strong` | `#6C74A8` |
| `--text` | `#E8EAF8` |
| `--text-muted` | `#A3A9CC` |
| `--text-faint` | `#8D94BD` (changed from #8087B0) |
| `--primary` | `#5CC8FA` |
| `--primary-hover` | `#7DD3FC` |
| `--on-primary` | `#0A0E24` |
| `--primary-text` | `#7DD3FC` |
| `--accent` | `#5CC8FA` |
| `--accent-hover` | `#7DD3FC` |
| `--on-accent` | `#0A0E24` |
| `--accent-soft` | `#0C3350` |
| `--accent-text` | `#A5E0FD` |
| `--success` / `--warning` / `--error` / `--info` | `#3DDC97` / `#F5B83D` / `#FF7A80` / `#6EA2FF` |
| `--*-soft` | `color-mix(in srgb, var(--success) 16%, var(--surface))` (same for warning, error, info) |
| `--neutral-soft` | `color-mix(in srgb, #A3A9CC 16%, var(--surface))` |
| `--on-error` | `#0A0E24` |
| `--focus-ring` | `#7DD3FC` |
| `--scrim` | `rgba(2,4,14,.7)` |

Gradients (both themes, text on them is always `#FFFFFF`): `--grad-aurora: linear-gradient(135deg,#0B3A6E 0%,#0369A1 55%,#0A7AB5 100%)`. In dark the featured edge uses the same gradient. Do not place text over the gradient stop lighter than #0A7AB5.

### 3. Typography tokens

```
--font-body: 'Inter Variable', system-ui, 'Segoe UI', Roboto, sans-serif;
--font-heading: 'Inter Variable', system-ui, 'Segoe UI', Roboto, sans-serif;
--font-mono: ui-monospace, Consolas, monospace;
--fs-display: clamp(2.25rem, 1.4rem + 4vw, 4rem);   --lh-display: 1.05;
--fs-h1: clamp(1.875rem, 1.4rem + 2vw, 2.75rem);    --lh-h1: 1.15;
--fs-h2: clamp(1.5rem, 1.2rem + 1.2vw, 2rem);       --lh-h2: 1.2;
--fs-h3: 1.25rem;  --lh-h3: 1.3;
--fs-h4: 1.0625rem; --lh-h4: 1.4;
--fs-body: 1rem;   --lh-body: 1.6;
--fs-sm: 0.875rem; --lh-sm: 1.5;
--fs-xs: 0.75rem;  --lh-xs: 1.4;
--fs-price: clamp(2rem, 1.6rem + 1.5vw, 2.75rem);
```
Weights used: 400, 500, 600, 700, 800. Import only the variable fonts (latin subset) in `main.tsx`: `@fontsource-variable/inter/wght.css`.

### 4. Spacing, radii, shadows, layers, sizes

```
--space-0:0; --space-1:4px; --space-2:8px; --space-3:12px; --space-4:16px; --space-5:20px;
--space-6:24px; --space-8:32px; --space-10:40px; --space-12:48px; --space-16:64px; --space-20:80px; --space-24:96px;
--r-xs:6px; --r-sm:8px; --r-md:12px; --r-lg:16px; --r-xl:24px; --r-full:999px;
--z-base:0; --z-sticky:100; --z-dropdown:200; --z-modal:300; --z-toast:400;
--header-h: 56px;                 /* 72px at >=1024px */
--gutter: 16px;                   /* 24px >=640px, 32px >=1024px */
--container: 1200px; --container-wide: 1440px; --container-narrow: 720px;
--sidebar-w: 264px; --aside-w: 320px;   /* signed-in shell: left sidebar, right rail */
--control-h-sm: 36px; --control-h-md: 44px; --control-h-lg: 52px;
```
Shadows light: `--shadow-sm: 0 1px 2px rgba(11,16,48,.06)`; `--shadow-md: 0 6px 16px -4px rgba(11,16,48,.12), 0 2px 4px rgba(11,16,48,.06)`; `--shadow-lg: 0 20px 40px -12px rgba(43,47,143,.28)`; `--shadow-glow: 0 0 0 1px var(--accent), 0 12px 32px -8px rgba(109,61,242,.45)`.
Shadows dark: same names, `rgba(0,0,0,.5)` base: `--shadow-sm: 0 1px 2px rgba(0,0,0,.4)`; `--shadow-md: 0 6px 16px -4px rgba(0,0,0,.5), 0 0 0 1px var(--border)`; `--shadow-lg: 0 20px 40px -12px rgba(0,0,0,.6), 0 0 0 1px var(--border)`; glow unchanged.

Breakpoints (media queries cannot use variables; documented constants, min-width): sm 480, md 640, lg 1024, xl 1280, 2xl 1600. Spec mapping: mobile < 640, tablet 640-1023, desktop >= 1024.

### 5. Motion tokens and glass

```
--dur-micro: 100ms; --dur-fast: 150ms; --dur-base: 200ms; --dur-slow: 260ms; --dur-emph: 400ms; --dur-counter: 900ms;
--ease-out: cubic-bezier(.22,1,.36,1); --ease-in: cubic-bezier(.64,0,.78,0); --ease-inout: cubic-bezier(.65,0,.35,1);
--glass-bg: color-mix(in srgb, var(--surface) 80%, transparent);
--glass-border: color-mix(in srgb, var(--text) 10%, transparent);
--glass-blur: blur(14px) saturate(140%);
```
Glass opacity raised from 72% to 80% for safer contrast. Fallback in `base.css`: `@supports not (backdrop-filter: blur(1px)) { :root { --glass-bg: color-mix(in srgb, var(--surface) 96%, transparent); } }` and the same override inside `@media (prefers-reduced-transparency: reduce)`.

### 6. `motion.css`

```css
.theme-transition, .theme-transition *, .theme-transition *::before, .theme-transition *::after {
  transition: background-color 200ms var(--ease-inout), color 200ms var(--ease-inout),
    border-color 200ms var(--ease-inout), fill 200ms var(--ease-inout), stroke 200ms var(--ease-inout) !important;
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important;
    transition-duration: .01ms !important; scroll-behavior: auto !important; }
}
```
`.theme-transition` is added to `<html>` by `ThemeProvider.setMode` and removed after 250ms. Never on first load.

### 7. Contrast results

Method: WCAG 2.2 relative luminance. IMPORTANT: this environment had no shell, so the numbers below were computed by hand to about +/-0.1 and the checker `docs/design/scripts/contrast.mjs` was later ported to `frontend/src/styles/tokens.contrast.test.ts`, which is the executable check. The vitest check reads `tokens.css` and fails on any pair below threshold. If a number below differs from the test, the test wins and the token must be adjusted.

Light (text min 4.5, UI min 3):

| Pair | Ratio |
|---|---|
| text on bg / bg-subtle | 18.6 / 17.2 |
| text-muted on bg / bg-subtle | 7.8 / 7.3 |
| text-faint (#5F6585) on bg / bg-subtle | 5.7 / 5.3 |
| primary on bg (links) | 11.0 |
| on-primary on primary / primary-hover | 11.0 / 12.9 |
| on-accent on accent / accent-hover | 5.8 / 7.4 |
| accent-text on accent-soft | 6.3 |
| border-strong (#7F85A8) on bg / bg-subtle (UI, min 3) | 3.6 / 3.3 |
| focus-ring on bg | 5.8 |
| success / warning / error / info on bg | 5.4 / 5.9 / 5.9 / 5.7 |
| same on own soft background | 4.8 / 5.4 / 5.0 / 4.9 |
| white on aurora stops #3A32C8 / #7C4DFF | 8.5 / 4.8 |

Dark:

| Pair | Ratio |
|---|---|
| text on bg / surface / surface-raised | 15.9 / 14.2 / 12.9 |
| text-muted on bg / surface / surface-raised | 8.3 / 7.4 / 6.7 |
| text-faint (#8D94BD) on bg / bg-subtle / surface / raised | 6.5 / 6.1 / 5.8 / 5.2 |
| primary on bg / surface | 7.9 / 7.0 |
| on-primary on primary / primary-hover | 7.9 / 9.8 |
| on-accent on accent | 7.0 |
| accent-text on accent-soft | 8.1 |
| border-strong on bg / bg-subtle / surface / raised (min 3) | 4.3 / 4.0 / 3.8 / 3.4 |
| focus-ring on bg / surface | 9.0 / 8.0 |
| success / warning / error / info on surface | 9.6 / 9.6 / 6.8 / 6.7 |
| same on own 16% soft | 7.0 / 7.0 / 5.3 / 5.1 |
| text-muted on neutral-soft | 5.6 |
| on-error on error (danger button) | 7.6 |

Fixes made vs. guidelines: light `--border-strong` #8B90B0 was 3.1 on white and 2.9 on bg-subtle (fail), now #7F85A8; light `--text-faint` #6A7090 gave about 4.6 on bg-subtle (marginal), now #5F6585; dark `--text-faint` raised for margin on surface-raised; added `--accent-text` and `--accent-hover` because #6D3DF2 text on accent-soft is about 4.9 (marginal); glass tint 72 to 80%.
Rule: `--text-faint` only for placeholder and captions at >= 14px. Disabled controls are exempt but must remain legible (opacity .5, never below 3:1 for the label where feasible).

### 8. No-flash theme script

#### 8.1 Inline script (exact; place first in `<head>` of `frontend/index.html`, before any stylesheet)

```html
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#FFFFFF">
<script>
(function () {
  try {
    var mode = 'system';
    try { var s = localStorage.getItem('theme'); if (s === 'light' || s === 'dark' || s === 'system') mode = s; } catch (e) {}
    var dark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var t = dark ? 'dark' : 'light';
    var d = document.documentElement;
    d.setAttribute('data-theme', t);
    d.setAttribute('data-theme-mode', mode);
    d.style.colorScheme = t;
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', dark ? '#0A0E24' : '#FFFFFF');
  } catch (e) { document.documentElement.setAttribute('data-theme', 'light'); }
})();
</script>
```
CSP note: this is an inline script. BE/ops must allow it via a hash (compute sha256 of the exact script text, any edit changes the hash) or a nonce. Flag for S6-2.

#### 8.2 ThemeProvider contract (FE, `frontend/src/theme/`)
- `type ThemeMode = 'light'|'dark'|'system'`; `useTheme(): { mode, resolved: 'light'|'dark', setMode(mode), cycle() }`.
- Initial state reads `document.documentElement.dataset.themeMode` and `dataset.theme` (set by script), not storage, so no mismatch.
- `setMode`: add `.theme-transition` to `<html>` (skip if reduced motion), set attributes + `colorScheme` + meta theme-color, persist `localStorage['theme']` in try/catch (in-memory fallback), remove class after 250ms.
- While mode is `system`: listen to `matchMedia('(prefers-color-scheme: dark)')` `change` and re-resolve. Listen to `storage` event (key `theme`) to sync tabs.
- Default (no stored value) is `system`; do NOT write storage until the user chooses.
- `ThemeToggle` UI is specified in components.md (section Nav).

### 9. `frontend/src/index.css` replacement plan

Current file is the Vite template: `#root{width:1126px;border-inline;text-align:center}`, 18px base, purple `--accent:#aa3bff`, `@media (prefers-color-scheme: dark)` block, `code`/`.counter` styles, `#social` rule. Plan:

1. Delete `index.css` content entirely. Replace by `src/styles/index.css` that only `@import`s: `./tokens.css`, `./base.css`, `./motion.css`. `main.tsx` imports `./styles/index.css` plus the Inter fontsource CSS file.
2. `base.css` contains:
   - Reset: `*,*::before,*::after{box-sizing:border-box}`, `body{margin:0}`, `img,svg,video{max-width:100%;display:block}`, `button,input,select,textarea{font:inherit;color:inherit}`.
   - `html{ -webkit-text-size-adjust:100%; scroll-padding-top: calc(var(--header-h) + 16px); }`, `body{ font: 400 var(--fs-body)/var(--lh-body) var(--font-body); background:var(--bg); color:var(--text); text-align:left; overflow-wrap:break-word; -webkit-font-smoothing:antialiased; font-synthesis:none; }`. Base font 16px (not 18), no letter-spacing.
   - `#root{ min-height:100dvh; display:flex; flex-direction:column; }` (no width, no border, no text-align:center).
   - Headings: `h1..h4` use `--font-heading`, sizes from section 3, `color:var(--text)`, `margin:0`, `text-wrap:balance`. `p{margin:0; max-width:68ch}` only inside `.prose`.
   - `a{color:var(--primary-text); text-underline-offset:3px}`; in `.prose` underlined.
   - `code,kbd,samp{font-family:var(--font-mono); font-size:.9em; background:var(--bg-subtle); border-radius:var(--r-xs); padding:.1em .4em}`.
   - Global focus: `:focus-visible{outline:2px solid var(--focus-ring); outline-offset:2px}`; `:focus:not(:focus-visible){outline:none}`.
   - `::selection{background:var(--accent-soft); color:var(--text)}`; `::placeholder{color:var(--text-faint); opacity:1}`.
   - `.visually-hidden` (clip pattern), `.skip-link` (off-screen until focused, then fixed top-left, z `--z-toast`, primary bg).
   - `@media (hover:hover)` guards live in component CSS.
   - Glass fallback blocks from section 5.
3. Remove the `#social`, `.counter`, `--code-bg`, `--accent-bg`, `--accent-border`, `--social-bg`, `--shadow`, `--sans`, `--heading`, `--mono`, `--text-h` variables. Migration map for existing code: `--text-h` to `--text`; old `--text` (muted) to `--text-muted`; `--sans/--heading` to `--font-body/--font-heading`; `--mono` to `--font-mono`; `--accent-bg` to `--accent-soft`; `--shadow` to `--shadow-md`; `--code-bg` to `--bg-subtle`.
4. `App.css` (template leftovers) and unused `assets/hero.png`, `react.svg`, `vite.svg`: delete if unreferenced (FE decides; `HealthPage` does not use them).
5. `HealthPage.css`: keep working; its `.health` rule is self-contained. Change its `max-width:32rem` only when moved to `/health` inside the layout (S1-5). Replace `outline: 3px solid currentColor` button focus with the global focus ring and switch its buttons to `<Button>`.
6. Verify after replacement: no horizontal overflow at 320px; headings left aligned; both themes pass the contrast test.

### 11. Auth and account additions (S3-1)

Scoped additions, see the former `docs/design/auth-account.md` (git history). No new colors. Sizes only: `--auth-card-w: 520px` (AuthCard max width), `--meter-h-sm: 8px`, `--meter-h-md: 12px` (remaining-tests Meter), `--strength-seg-h: 4px` (password strength segments, gap `--space-1`). Meter and strength tones reuse `--error`, `--warning`, `--info`, `--success`, `--primary`; tracks use `--bg-subtle` (light) / `--surface-raised` (dark) plus a 1px `--border`.

### 12. Commerce additions (S4-1)

Scoped additions, see the former `docs/design/commerce.md` (git history) section 17. No new colors. Sizes only: `--cart-drawer-w: 400px` (mini cart drawer at >= 640px; below that it is a bottom sheet), `--summary-top: calc(var(--header-h) + 16px)` (sticky offset of the cart/checkout summary card at >= 1024px), `--timeline-dot: 24px` and `--timeline-line: 2px` (order timeline marker and connector), `--qty-input-w: 56px` (quantity stepper input). Reuses `--sticky-bar-h` (64px) for the mobile cart total bar. Solid `--surface` only for summary, instructions panel and drawer (no glass on checkout).

### 10. Public pages additions (S2-1)

Scoped additions, see the former `docs/design/pages-public.md` (git history) section 11: `--section-pad-y` (48px; 64px at >=640; 96px at >=1024), `--reveal-distance: 12px`, `--reveal-stagger: 60ms`, `--hero-loop: 8s`, `--sticky-bar-h: 64px`; `.btn--on-aurora` (bg #FFFFFF, text #2B2F8F, hover bg #EFEAFE) used only on the always-dark aurora CTA band.
