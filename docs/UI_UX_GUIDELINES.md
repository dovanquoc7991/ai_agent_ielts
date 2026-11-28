# UI/UX Guidelines (Sprint 0)

Status: proposal for approval. Source: docs/REQUIREMENTS.md. Existing frontend is only the health pilot (Vite react-ts, `HealthPage`, Vite-template `src/index.css`). The template `#root { width:1126px; border-inline; text-align:center }`, purple `--accent: #aa3bff`, and 18px base font MUST be replaced in Sprint 1 (they cause the "template look" and center-aligned text everywhere). `HealthPage` can move to `/health` (dev/admin diagnostic).

Contrast ratios below are computed against WCAG 2.2 relative luminance and are approximate (+/-0.2). Sprint 1 must add a token contrast check (script or test) that fails below the stated minimums.

---

## 1. Visual identity and concept

**Concept: "The Band Scale."** IELTS is scored in half-band steps (0-9). The brand borrows that: a precise, calm, measured look. Signature elements, used consistently, make it non-generic:

1. **Band ruler motif**: a thin horizontal ruler with ticks every 0.5 and emphasized ticks at whole numbers. Used as section divider, as the hero background line art, and as the progress bar for "tests remaining" (each tick = one test). Pure SVG/CSS, no image weight.
2. **Score-chip numerals**: prices, test counts and counters use tabular, slightly condensed numerals in a rounded "score chip" (e.g. `7.5`-style pill). Numbers are the hero of a package card, not the name.
3. **Indigo-to-violet "aurora" gradient** only on hero, final CTA and the featured card edge; everything else is flat and quiet. Gradient is a reward, not wallpaper.
4. **Glass only on floating layers** (sticky nav, modals, dropdowns, toasts, featured-card overlay), never on body content cards.
5. **Asymmetric editorial layouts**: left-aligned text, 12-col grid, offset hero with a layered "test paper" card stack illustration (CSS/SVG) instead of stock photos.

Tone of voice: precise, encouraging, no hype. Never imply teaching, classes or tutors (out of scope). Copy comes from website_settings where editable; no lorem ipsum/placeholder in shipped screens.

Logo: wordmark from `website_settings.site_name` + optional `logo_url`; fallback is a ruler-glyph + name.

---

## 2. Design tokens

Implement as CSS custom properties on `:root` (light) and `[data-theme="dark"]`. Components reference semantic tokens only, never raw hex. Mirror in `frontend/src/styles/tokens.css`.

### 2.1 Color: light

| Token | Value | Use | Contrast |
|---|---|---|---|
| `--bg` | #FFFFFF | page | - |
| `--bg-subtle` | #F5F6FB | alt sections, table header | - |
| `--surface` | #FFFFFF | cards | - |
| `--surface-raised` | #FFFFFF + shadow-md | popovers | - |
| `--border` | #E2E4F0 | dividers | decorative (3:1 not required) |
| `--border-strong` | #8B90B0 | input borders | 3.3:1 on white (>=3:1 UI) |
| `--text` | #0B1030 | body/headings | ~18:1 on bg |
| `--text-muted` | #4A5072 | secondary | ~7.8:1 on bg, ~7.1:1 on bg-subtle |
| `--text-faint` | #6A7090 | placeholder, captions (>=14px only) | ~5.0:1 |
| `--primary` | #2B2F8F | primary button, links, headings accent | ~11:1 vs white |
| `--primary-hover` | #22267A | | ~13:1 |
| `--on-primary` | #FFFFFF | text on primary | ~11:1 |
| `--accent` | #6D3DF2 | accent buttons, highlights, focus ring | ~5.8:1 vs white |
| `--accent-soft` | #EFEAFE | chip/badge bg | text `--primary` on it ~9:1 |
| `--success` / `--success-soft` | #0B7A4B / #E3F6EC | | ~5.4:1 / text on soft ~4.9:1 |
| `--warning` / `--warning-soft` | #8A5A00 / #FFF3D6 | | ~5.9:1 / ~5.2:1 |
| `--error` / `--error-soft` | #C0262D / #FDE8E9 | | ~5.9:1 / ~5.2:1 |
| `--info` | #1F5FD6 | | ~5.9:1 |
| `--focus-ring` | #6D3DF2 | 2px + 2px offset | >=3:1 vs adjacent |

Gradients: `--grad-aurora: linear-gradient(135deg,#1B1F6B 0%,#3A32C8 55%,#7C4DFF 100%)` (white text on every stop >=7:1 at least; lightest stop #7C4DFF ~4.7:1, so keep text <= 60% of gradient width or use large text >=24px there). `--grad-text` for headline emphasis only on >=32px text.

### 2.2 Color: dark (deep navy/charcoal, not pure black)

| Token | Value | Contrast |
|---|---|---|
| `--bg` | #0A0E24 | - |
| `--bg-subtle` | #0F1430 | - |
| `--surface` | #131841 | - |
| `--surface-raised` | #1A2050 | - |
| `--border` | #2A3163 | decorative |
| `--border-strong` | #6C74A8 | ~4.0:1 on bg |
| `--text` | #E8EAF8 | ~15.8:1 on bg, ~13:1 on surface |
| `--text-muted` | #A3A9CC | ~8.3:1 on bg, ~6.8:1 on surface |
| `--text-faint` | #8087B0 | ~5.2:1 on bg |
| `--primary` | #8FA0FF (interactive on dark) | ~7.5:1 on bg |
| `--on-primary` | #0A0E24 | ~7.5:1 on primary |
| `--accent` | #9B7BFF | ~6.0:1 on bg, ~5.5:1 on surface |
| `--accent-soft` | #251D5C | accent text on it ~4.9:1 |
| `--success` | #3DDC97 | >9:1 |
| `--warning` | #F5B83D | >9:1 |
| `--error` | #FF7A80 | ~7.6:1 |
| `--info` | #6EA2FF | ~7:1 |
| `*-soft` | semantic color at 16% alpha over surface | text uses the full semantic color (>=4.5:1) |

Rules: never use pure #000/#FFF text in dark; do not rely on color alone (icon + text on status). Elevation in dark is expressed by lighter surface + border, shadows are subtle.

### 2.3 Typography

Fonts (self-hosted via `@fontsource-variable`, `font-display: swap`, preload only the two used weights axes; subset latin):
- Headings/numerals: **Plus Jakarta Sans** variable (geometric, friendly-premium). Fallback `system-ui`.
- Body/UI: **Inter** variable. Fallback `system-ui, 'Segoe UI', Roboto, sans-serif`.
- Mono (transaction IDs): `ui-monospace, Consolas, monospace`.
- Use `font-variant-numeric: tabular-nums` for prices, tables, counters.

Fluid scale (clamp, mobile 320 -> desktop 1280):

| Token | Size | Line height | Weight | Use |
|---|---|---|---|---|
| `--fs-display` | clamp(2.25rem, 1.4rem + 4vw, 4rem) | 1.05 | 800, tracking -0.03em | hero H1 |
| `--fs-h1` | clamp(1.875rem, 1.4rem + 2vw, 2.75rem) | 1.15 | 700 | page title |
| `--fs-h2` | clamp(1.5rem, 1.2rem + 1.2vw, 2rem) | 1.2 | 700 | section |
| `--fs-h3` | 1.25rem | 1.3 | 600 | card title |
| `--fs-h4` | 1.0625rem | 1.4 | 600 | subsection |
| `--fs-body` | 1rem (16px, never below on mobile inputs to avoid iOS zoom) | 1.6 | 400 | body |
| `--fs-sm` | 0.875rem | 1.5 | 400/500 | meta, table cells |
| `--fs-xs` | 0.75rem | 1.4 | 600, uppercase tracking 0.06em | badges, overlines |
| `--fs-price` | clamp(2rem, 1.6rem + 1.5vw, 2.75rem) | 1 | 800 | package price |

Text is left-aligned by default; center only for hero-less short sections (final CTA, empty states). Max line length 68ch.

### 2.4 Spacing (4px base)

`--space-0:0; 1:4px; 2:8px; 3:12px; 4:16px; 5:20px; 6:24px; 8:32px; 10:40px; 12:48px; 16:64px; 20:80px; 24:96px`. Section vertical padding: 48px mobile, 64px tablet, 96px desktop. Page gutter: 16px (<640), 24px (640-1024), 32px (>1024). Container max-width 1200px (content), 1440px (dashboards/admin), 720px (forms/prose).

### 2.5 Radii, shadows, borders

Radii: `--r-xs 6px` (badge), `--r-sm 8px` (input, button small), `--r-md 12px` (button, input), `--r-lg 16px` (card), `--r-xl 24px` (modal, hero card), `--r-full 999px` (chips, avatars).

Shadows (light; dark uses same offsets with rgba(0,0,0,.5) plus 1px `--border` ring):
- `--shadow-sm: 0 1px 2px rgba(11,16,48,.06)`
- `--shadow-md: 0 6px 16px -4px rgba(11,16,48,.12), 0 2px 4px rgba(11,16,48,.06)`
- `--shadow-lg: 0 20px 40px -12px rgba(43,47,143,.28)`
- `--shadow-glow: 0 0 0 1px var(--accent), 0 12px 32px -8px rgba(109,61,242,.45)` (featured/hover only)

Z-index scale: base 0, sticky 100, dropdown 200, modal 300, toast 400.

### 2.6 Glassmorphism rules

- Allowed on: sticky header (after scroll), modal panel, dropdown/menu, toast, featured-card badge strip, hero floating stat chips.
- Forbidden on: body text containers, tables, forms, anything with long text, checkout summary.
- Recipe: `background: color-mix(in srgb, var(--surface) 72%, transparent); backdrop-filter: blur(14px) saturate(140%); border: 1px solid color-mix(in srgb, var(--text) 10%, transparent)`.
- Text contrast is measured against the WORST case backdrop, so the tint must be >=72% opaque. Provide `@supports not (backdrop-filter: blur(1px))` fallback to 96% opaque solid surface. Also use solid when `prefers-reduced-transparency: reduce`.
- Max one blurred layer stacked at a time; no blur on mobile lists (performance).

---

## 3. Breakpoints and layout

Mobile-first, `min-width` queries. Use CSS Grid/flex and `clamp`; no fixed widths; `overflow-x` must never occur at 320px (test in QA).

| Name | Range | Devices | Grid |
|---|---|---|---|
| `xs` base | 320-479 | small phones | 4 col, 16px gutter |
| `sm` | 480-639 | large phones | 4 col |
| `md` | 640-1023 | tablets, **iPad portrait (768/820/834)** | 8 col, 24px |
| `lg` | 1024-1279 | **iPad landscape (1024/1112/1180)**, small laptops | 12 col, 32px |
| `xl` | 1280-1599 | desktop | 12 col, container 1200 |
| `2xl` | >=1600 | large displays | 12 col, container capped (1200 content / 1440 dashboards), centered, extra whitespace; never stretch text |

Notes:
- Spec breakpoints (mobile <640, tablet 640-1024, desktop >1024) map to: mobile = base+sm, tablet = md, desktop = lg and up. iPad landscape (1024) receives the desktop layout but with the sidebar collapsed to icon rail (dashboards) and 2-3 card columns.
- Use `100dvh`, `env(safe-area-inset-*)` for fixed bars (notch/home indicator).
- Touch targets >=44x44px (min 40px visual with 44px hit area) on `(pointer: coarse)`; 8px min gap between targets.
- Hover-only affordances must have focus/tap equivalents; wrap hover styles in `@media (hover:hover)`.

Package grid columns: 1 (xs-sm), 2 (md), 3 (lg+), 4 never (cards need room). Dashboards: single column + bottom tab bar (<md), icon rail (md-lg), full sidebar 248px (xl).

---

## 4. Data contract (nothing hard-coded)

All package, price, discount, feature, FAQ-for-package, featured and ordering content is rendered from the API. UI contains only generic labels and layout.

| UI | API source (names indicative, finalize with TECHNICAL_ARCHITECTURE) |
|---|---|
| Home featured packages | `GET /api/packages?featured=1&status=active` |
| Package list + filters | `GET /api/packages?type=&duration=&tests=&q=&sort=&page=`; filter option lists (types, available durations, test quantities) derived from `GET /api/packages/facets` so no value is hard-coded |
| "Recommended" highlight | `featured` flag (or `recommended`) from API, not by position |
| Package detail, related | `GET /api/packages/{slug}` (+ `related` list, per-package `features`, `restrictions`, `validity_terms`, `faq`) |
| Currency/formatting | `website_settings.currency` + `Intl.NumberFormat`; prices are integer minor units from API |
| Discount % | API field; if absent compute from original/price, never typed in UI |
| Site name, logo, contact info, social links, footer links, homepage hero/benefits/FAQ/why-us text, SEO meta | `GET /api/site-settings` (website_settings). Defaults only as an explicit empty state, not fake copy |
| Auth, user, role | `GET /api/me` |
| Dashboard overview, packages, orders, payments | `/api/me/overview`, `/api/me/entitlements`, `/api/me/orders`, `/api/me/payments` |
| Cart/checkout, coupons, payment providers/methods | `/api/cart`, `/api/coupons/validate`, `/api/checkout`, `/api/payment-providers` (enabled providers and whether in test/manual mode) |
| Admin | `/api/admin/*` only after server role check |

Package-type labels ("Test quantity", "Monthly", "Yearly", "Hybrid") come from an enum label map delivered by API (`type_label`) so new entitlement types render without frontend change; unknown types fall back to a generic card layout showing `entitlement_summary` string from API.

Loading, empty and error states are required for every one of these calls (see section 6).

---

## 5. Theme behavior

- Modes: `light`, `dark`, `system` (default on first visit). Toggle UI is a 3-state segmented control in header menu (sun / moon / monitor) on desktop; on mobile a single icon button that cycles light, dark, system with `aria-label` stating the current mode and next action. A simple 2-state button is acceptable if the team prefers (open question).
- First visit: no stored value -> follow `prefers-color-scheme`, and keep following live changes via `matchMedia('change')` while mode is `system`.
- Persist: `localStorage['theme']` = `light|dark|system` (try/catch for blocked storage; fall back to in-memory). Syncs across tabs via `storage` event.
- **No flash**: inline blocking `<script>` in `index.html` `<head>` (before CSS) reads storage/matchMedia and sets `document.documentElement.dataset.theme` and `style.colorScheme` before first paint. Add `<meta name="color-scheme" content="light dark">` and update `<meta name="theme-color">` per theme. The React `ThemeProvider` reads the same attribute at init (no hydration mismatch).
- Theme transition: 200ms on `background-color, color, border-color, fill, stroke` applied via a temporary `.theme-transition` class on `<html>` for 250ms around the switch only (not always on, to avoid slowing interaction and avoid animating on first load). Disabled under reduced motion.
- Images/illustrations: SVG uses `currentColor`/tokens; raster images get dark variants via `<picture media>` only where needed.
- Replace existing `@media (prefers-color-scheme: dark)` block in `index.css` with the `[data-theme]` approach.

---

## 6. Component inventory and states

Location: `frontend/src/components/ui/`. Each has a typed props interface, forwards `ref`, and supports `className`. Tests: render, keyboard, a11y role.

### Button
Props: `variant: primary|accent|secondary|ghost|danger|link`, `size: sm(36)|md(44)|lg(52)`, `loading`, `leftIcon`, `rightIcon`, `fullWidth`, `as` (link rendering via router `Link`), native button props.
- Primary: `--primary` bg, `--on-primary` text. Accent: `--grad-aurora` with white text (text >=16px bold or on dark stop only). Secondary: transparent, 1px `--border-strong`. Ghost: text only. Danger: `--error`.
- States: default; hover (bg shifts one step, `translateY(-1px)`, shadow-md, only `(hover:hover)`); active (`scale(.98)`, 80ms); focus-visible (2px `--focus-ring` + 2px offset); disabled (`aria-disabled`, 45% opacity but text still readable; no hover effects; use native `disabled` only when not needing tooltip explanation); loading (spinner replaces icon, width preserved, `aria-busy="true"`, click ignored, label stays for SR).
- Icon-only buttons need `aria-label`.

### Input (TextField, PasswordField, Textarea, Select, Checkbox, Radio, Switch, SearchField)
Props: `label` (required, visible), `hint`, `error`, `required`, `leftIcon`, `rightSlot`, `id` auto, `type`.
- Layout: label above, 44px height, 12px radius, 1px `--border-strong`, 16px font.
- States: default; hover (border to `--text-muted`); focus (2px accent ring, border accent); filled; disabled (bg `--bg-subtle`, not-allowed); read-only; error (border `--error`, icon + message below with `aria-describedby`, `aria-invalid="true"`, message role not alert except on submit summary); success (optional check). Required marked with "(required)" text or `*` with legend, not color only.
- Password: show/hide toggle button (`aria-pressed`). Search: clear button, `type="search"`, debounce 300ms.
- Validate on blur, then on change after first error; on submit focus first invalid field and show summary at form top (`role="alert"`). Server field errors (422) map to fields.

### Card
Variants: `default` (surface, 1px border, r-lg, shadow-sm), `interactive` (hover lift 4px + shadow-md, whole card focusable link only if single action), `featured` (aurora 1px gradient border + glow + "Recommended" badge), `glass` (floating only).
- **PackageCard** (data from API): type badge, name, short description, `ScoreChip` tests count (or "Unlimited"), validity ("30 days"), price (large), original price struck-through (`<s>` with `aria-label="Original price"`), discount badge "-20%", up to 4 benefits with check icons ("+N more" link), primary button "Buy now"/"Add to cart", secondary link "View details". States: default, hover, featured, loading (skeleton), out-of-stock/inactive (not shown in public), in-cart ("In cart" disabled button + "View cart"), already-owned info line (optional).
- **StatCard** (dashboards): label, animated counter, delta/hint, icon; states loading/empty ("--")/error.

### Modal (Dialog)
Props: `open`, `onClose`, `title`, `description`, `size: sm|md|lg`, `dismissible`, `footer`. Use native `<dialog>` with `showModal()` (free focus trap, Esc, inert background) or Radix-equivalent behavior.
- Desktop: centered, max 480/640/800px, glass panel over 50% navy scrim. Mobile (<640): bottom sheet, full width, max-height 90dvh, drag handle (visual), content scrolls, footer sticky.
- Behavior: focus first focusable (or title), return focus to trigger, lock body scroll, `aria-labelledby/describedby`. Destructive confirm modals focus the safe button (Cancel). Enter 200ms fade+scale(.96->1) / sheet slide-up 260ms; exit 150ms.
- States: default, submitting (buttons loading, dismiss disabled), error (inline `Alert` in body).

### Dropdown (Menu / Select / Popover)
Menu button pattern: trigger `aria-haspopup="menu" aria-expanded`; items `role="menuitem"`; arrow keys, Home/End, type-ahead, Esc closes and returns focus; Tab closes. Panel is glass, r-md, shadow-lg, min-width = trigger, flips to avoid viewport edge (use a tiny positioning lib, see section 11). On mobile, filter/sort selects use native `<select>` or bottom-sheet for touch. States: closed, open, item hover/active/focus, item disabled, item destructive (error color), empty ("No options"), loading.
Used for: user menu (Dashboard, Orders, Profile, Logout / Admin), sort, theme, row actions.

### Toast
Props via `toast.success|error|info|warning(message, {action, duration})`. Region `aria-live="polite"` (error: `assertive`, `role="alert"`). Top-right desktop (below header), bottom full-width above safe area on mobile. Max 3 stacked. Auto-dismiss 5s (error 8s, with action 10s), pause on hover/focus, dismiss button always present, swipe-to-dismiss on touch. Left icon + color bar (not color only). Never the sole carrier of critical info (form errors also inline). Example copy: "Message sent. We'll reply within 2 business days." (reply window must come from settings, see open questions); "Could not send message. Check your connection and try again."

### Skeleton
Shapes: `text`, `title`, `avatar`, `card`, `table-row`, `stat`. Shimmer: 1.4s linear gradient sweep, base `--bg-subtle`, highlight 8% lighter; `aria-hidden` on shapes with container `aria-busy="true"` and a visually hidden "Loading..." status. Dimensions mirror final layout to avoid CLS. Reduced motion: static tone, no shimmer. Show only if load >150ms to avoid flicker; keep for min 300ms once shown.

### Empty state
`EmptyState({icon, title, description, action})`. Left/center aligned, ruler-motif illustration (inline SVG). Variants with copy:
- No packages match: "No packages match your filters" / "Try removing a filter or searching a different term." / [Clear filters]
- No packages at all: "No packages available yet" / "Check back soon." (+ admin: [Create package])
- No orders: "No orders yet" / "When you buy a package, it will appear here." / [Explore packages]
- No active package: "You don't have an active package" / [Explore packages]
- Empty cart: "Your cart is empty" / [Explore packages]
- Admin lists: "No results" with filter reset.

### Error state
`ErrorState({title, message, onRetry, requestId?, variant: inline|page|404|403})`. `role="alert"` on inline, focus moved to heading on page-level. Copy: "Something went wrong" / "We couldn't load this content. Check your connection and try again." / [Try again]. 404: "Page not found". 403: "You don't have access to this page." 500 shows request id (from API header) in mono for support. Network offline gets distinct message. Retry button shows loading state. A top-level React Error Boundary renders the page variant.

### Other shared components
`Badge/StatusPill` (see status map below), `Alert` (info/success/warning/error, inline), `Tabs`, `Pagination`, `DataTable` (with mobile card mode), `Breadcrumbs`, `Accordion` (FAQ; `<details>`-like semantics, one-open optional), `Tooltip` (supplement only), `Spinner`, `Avatar`, `ScoreChip`, `RulerProgress`, `Counter` (animated), `Reveal`, `PageHeader`, `Container`, `Section`, `ThemeToggle`, `FormField`.

Status color map (always icon + text): Payment: Pending=warning, Paid=success, Failed=error, Cancelled=neutral, Refunded=info. Order: Pending/Processing=warning, Completed=success, Cancelled=neutral, Refunded=info. Entitlement: Active=success, Expiring (<=7 days)=warning, Expired=neutral, Exhausted(0 tests)=neutral. Package (admin): Draft=neutral, Active=success, Inactive=warning, Archived=neutral.

---

## 7. Motion principles

- Purposeful, short, never blocking: no animation delays input; interactions respond immediately, animation is decoration of the result.
- Durations: micro 80-120ms (press, toggle), standard 180-240ms (hover, dropdown, modal), emphasis 320-450ms (page, reveal), counters 900ms, hero loop >=8s ambient. Nothing over 600ms except ambient.
- Easing tokens: `--ease-out: cubic-bezier(.22,1,.36,1)` (entering), `--ease-in: cubic-bezier(.64,0,.78,0)` (leaving), `--ease-inout: cubic-bezier(.65,0,.35,1)`. Exit faster than enter (about 70%).
- Animate only `transform` and `opacity` (plus color for theme). No layout-property animation.
- Page transitions: 200ms fade + 8px translate-y of main content on route change; header persistent; focus moves to `<h1>`/main and route announced via live region. Use View Transitions API when available (progressive), else CSS.
- Scroll reveal: IntersectionObserver, once per element, 12px rise + fade, 60ms stagger (max 6 items), content visible by default if JS fails (`.reveal` hidden only after JS adds `.js-reveal`).
- Hero: ambient slow drift of paper-stack layers and ruler tick pulse; paused when tab hidden/offscreen.
- Counters: count up once when visible, `aria-label` holds final value; shows final value instantly under reduced motion.
- Card hover: lift 4px + shadow, 200ms. Button press scale .98.
- **prefers-reduced-motion: reduce**: disable transforms/parallax/shimmer/counters/auto-loops, keep opacity crossfades at <=100ms or none; global `@media (prefers-reduced-motion: reduce) { *,*::before,*::after { animation-duration:.01ms !important; animation-iteration-count:1 !important; transition-duration:.01ms !important; scroll-behavior:auto !important } }`. Also expose it to JS via a `useReducedMotion()` hook.
- Never auto-play anything with sound; no flashing >3Hz.

---

## 8. Accessibility rules (WCAG 2.2 AA target)

- Semantic landmarks: one `<header>`, `<nav aria-label="Main">`, one `<main id="main">`, `<footer>`; skip link "Skip to main content" as first focusable element. One `<h1>` per page, no skipped levels.
- Contrast: text >=4.5:1 (large >=3:1), UI boundaries/icons/focus >=3:1, in BOTH themes; verified for tokens by automated test.
- Focus: visible 2px ring everywhere (never `outline:none` without replacement), `:focus-visible`; order follows DOM; focus not obscured by sticky header (`scroll-padding-top` = header height); trap in modals only; restore after close; route change focuses `<h1>`.
- Keyboard: every action reachable and operable; menus/tabs/accordion per WAI-ARIA APG; no keyboard traps; Esc closes layers.
- Forms: visible labels (placeholder is never the label), `autocomplete` attributes (`email`, `current-password`, `new-password`, `name`, `tel`, `cc-*` not used since card data handled by provider), correct `inputmode`, errors programmatically associated and announced, don't clear input on error, `aria-live` for async validation like coupon.
- Tables: real `<table>` with `<caption>` (can be visually hidden), `<th scope>`; in mobile card mode keep semantics via `role="table"`/`row`/`cell` or labelled definition lists (see 9.7); sortable headers are buttons with `aria-sort`.
- Status never by color alone; icons have `aria-hidden` when decorative, labels otherwise. Images need `alt` (decorative `alt=""`). Provide width/height to prevent CLS.
- Text resizes to 200% and reflows at 320px without horizontal scroll; no text in images; support user font-size changes (rem units); line spacing overridable.
- Target size >=24px (AA), we use 44px.
- Dynamic content: loading regions `aria-busy`, results count announced after filter ("12 packages found") via polite live region; toasts per section 6.
- Links vs buttons: links navigate, buttons act; links in prose underlined; external links note "(opens in new tab)" with `rel="noopener noreferrer"`.
- Language: `<html lang="en">`; per-page `<title>` ("Page | Site name") updated on route change.
- Checkout and auth: no CAPTCHA that blocks AT users without alternative; session-timeout warning before logout where applicable; avoid cognitive tests (WCAG 3.3.8); allow paste in password fields.
- Testing: `vitest` + Testing Library queries by role/label (existing pattern in HealthPage tests), add `jest-axe` in component tests, manual keyboard and screen reader pass in S6.

---

## 9. Page wireframes

Global shell (all public pages)

Mobile (<640):
```
+--------------------------------+
| [Logo]            [theme] [=]  |  sticky 56px, glass after scroll
+--------------------------------+
| (menu opens as full-height     |
|  sheet: Home, IELTS Packages,  |
|  About, Contact, [Login],      |
|  [Register] primary)           |
```
Desktop (>=1024):
```
| [Logo]  Home  IELTS Packages  About  Contact     [theme] Login [Register] |  72px
```
Logged in: Login/Register replaced by cart icon (count badge, `aria-label="Cart, 2 items"`) + user menu dropdown. Cart icon is also visible for guests. Active nav link has underline + `aria-current="page"`.
Footer: 4 columns desktop (Brand+blurb | Product: Packages, FAQ | Company: About, Contact | Legal: Terms, Privacy, Refund) + social icons row + copyright; mobile: stacked, legal links wrap. All text/links from site-settings.

### 9.1 Home

Mobile:
```
[Header]
HERO
 overline: "IELTS mock tests & practice"      (copy from settings)
 H1 (display, left)
 sub paragraph
 [Explore Packages]  (primary, full width)
 [Learn More]        (secondary, full width -> scrolls to #benefits)
 paper-stack art (below, 70% width, ruler ticks)
 stat chips (counters; from settings/API stats, hide if none)
BENEFITS   (1 col, icon + title + text, x4)
FEATURED PACKAGES  (horizontal scroll-snap carousel, 85% card width, dots; or stacked)
HOW IT WORKS (vertical stepper 1-4: Create account, Select package, Pay, Access)
WHY CHOOSE US (1 col list)
FAQ (accordion)
FINAL CTA (aurora panel, [Explore Packages])
[Footer]
```
Desktop:
```
HERO: [ text col 7/12 | art col 5/12 offset, floating glass stat chips ]
BENEFITS: 4 columns, ruler divider above
FEATURED: 3 cards in row (API order = display_order), featured card scaled 1.03 w/ glow
HOW IT WORKS: horizontal 4 steps connected by ruler line with ticks
WHY: 2-col, left heading sticky, right 2x3 grid
FAQ: 2-col (heading left, accordion right)
FINAL CTA: wide aurora band
```
States: featured section loading = 3 skeleton cards; empty (no featured) = section hidden entirely (no empty message on Home); error = inline ErrorState with retry inside the section only (rest of page still renders).
"Learn More" scrolls smoothly to Benefits (instant under reduced motion).

### 9.2 Package list (`/packages`)

Mobile:
```
H1 "IELTS Packages"   (count: "12 packages")
[Search........................]
[Filters (2)]   [Sort: Popular v]     <- Filters opens bottom sheet
 active filter chips (removable)  [Clear all]
 PackageCard (1 col) ...
 [Pagination / Load more]
```
Bottom-sheet filters: Type (radio/checkbox), Duration, Test quantity, [Show N results] [Reset].
Desktop:
```
H1 + search (right aligned)                          Sort: [Popular v]
+-----------+  chips row
| Filters   |  [Card][Card][Card]
| (sticky   |  [Card][Card][Card]
|  aside    |  pagination
|  260px)   |
+-----------+
```
Tablet: filters become a horizontal toolbar with dropdowns, 2-col grid.
Sort options: Popularity, Price low-high, Price high-low (and Newest if API supports). Filters/sort/search/page reflected in URL query (shareable, back button works). Recommended (featured) card shows badge and gradient border but keeps sorted position.
States: loading (6 skeleton cards, controls stay interactive), empty-filtered (EmptyState with Clear filters), error (ErrorState with retry, filters preserved), results announced via live region.

### 9.3 Package detail (`/packages/:slug`)

Mobile:
```
Breadcrumbs: Packages > Name
[type badge] H1 name
short description
ScoreChip tests | validity | type
Price block (price, original struck, -X%)
Benefits (check list)
Detailed description
Usage restrictions (Alert info style)
Validity conditions
FAQ (accordion)
Related packages (carousel)
-- sticky bottom bar: price + [Buy now] --  (appears after price block scrolls out)
```
Desktop:
```
| Breadcrumbs                                                     |
| H1, badges, description, benefits, restrictions, FAQ  | sticky   |
|   (col 8/12)                                          | purchase |
|                                                       | card     |
|                                                       | (col 4)  |
| Related packages: 3 cards                                        |
```
Purchase card: price, original, discount, [Buy now] (-> cart then checkout), [Add to cart], secure payment note, refund policy link. States: loading skeleton, 404 not-found ErrorState (inactive/draft packages return 404 publicly), error retry, in-cart (button becomes "Go to cart"), already owned (info note, still purchasable; rules TBD).
SEO: dynamic `<title>`, meta description, canonical, JSON-LD `Product/Offer` from API data (SPA SEO risk flagged in architecture; recommend prerender of public routes).

### 9.4 About

Mobile: H1 + mission paragraph; Values (stacked cards); "What we provide" (product scope: mock tests and practice access) ; explicit "What we are not" note: "We provide practice and mock test access. We do not offer courses or tutoring." (confirm copy); CTA to packages.
Desktop: mission left / ruler art right; values 3 columns; scope 2 columns; CTA band. Content from site-settings (rich text sanitized). States: loading skeleton; error retry.

### 9.5 Contact

Mobile:
```
H1 Contact us
Support info cards (email, phone?, hours) from settings
Form: Name*, Email*, Subject, Message* (counter 0/2000) [Send message]
```
Desktop: 2 cols: form (7/12) card | support info + social (5/12).
States: idle; field errors inline; submitting (button loading, fields readonly); success (toast "Message sent..." plus inline confirmation panel replacing form with [Send another]); error (toast + inline Alert, input preserved); rate limited 429 ("Too many messages. Please try again in a few minutes."). Honeypot field hidden from AT (`aria-hidden`, tabindex -1); no blocking CAPTCHA.

### 9.6 Auth (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`)

Mobile: single column form, logo top, H1, fields, primary full-width button, secondary link ("New here? Create an account"). No side art.
Desktop: split layout, left 5/12 aurora panel with ruler art and one-line value statement (from settings), right form card max 420px.
Login: Email, Password (show/hide), "Forgot password?", [Log in]. Register: Name, Email, Password (rules shown live: min length per backend, strength meter text), Confirm password, terms checkbox with links, [Create account]. Forgot: email -> neutral success "If an account exists, we sent reset instructions." (no account enumeration). Reset: new password + confirm. Verify email: states pending (resend button with 60s cooldown), success, expired link.
States: submitting, invalid credentials (generic "Email or password is incorrect"), locked/throttled, server error. Redirect back to intended route after login (`?next=` validated as internal path). Protected route while session loading shows full-page skeleton, not a flash of login. Session expiry: modal "Your session expired. Log in again" preserving cart. Role redirect: ADMIN to /admin, CUSTOMER to /dashboard (UI only; server enforces authorization).

### 9.7 Customer dashboard (`/dashboard/*`)

Sections: Overview, My Packages, Orders, Payments, Profile.

Mobile: top bar (title + user menu) and **fixed bottom tab bar** (Overview, Packages, Orders, Payments, Profile; 5 items, icon+label, 56px + safe area).
```
Overview
 "Welcome back, {name}"
 Active package card: name, RulerProgress "7 of 10 tests left", expires "12 Mar 2027 (in 24 days)", [Buy more]
 StatCards 2x2: Remaining tests | Expiry | Total orders | Active packages
 Recent transactions (list, 5) [View all]
```
Desktop (>=1280 full sidebar 248px; 1024-1279 icon rail; 640-1023 icon rail):
```
| Sidebar | Welcome row                         |
|         | [Active pkg (8/12)] [Stat stack 4/12]|
|         | Recent transactions table            |
```
Mobile table layout (Orders, Payments, My Packages): below 640px each row becomes a card; above, a normal table (tablet may hide low-priority columns: payment method, updated).
```
Orders - mobile (card per row)
+--------------------------------+
| #ORD-1042            [Paid]    |  id mono + status pill
| 10 Tests Pack                  |  package (snapshot name)
| 12 Nov 2026         $49.00     |  date left, amount right (tabular)
| Order: Completed   [Details >] |
+--------------------------------+
```
Implementation: `DataTable` takes `columns[{key,header,priority,render, mobileLabel}]`; at <640 renders `<ul>` of cards with `<dl>` pairs (term = header), primary column as card title; filters collapse into sheet; pagination "Load more" button on mobile. Payments card: transaction id (mono, copy button), method, date, amount, status. My Packages card: name, status pill, RulerProgress remaining tests, activated, expires, [Renew/Buy again] (renewal for yearly per API flag); tabs Active | Expired.
Profile: sections Personal info, Change password (current, new, confirm), Account settings; each its own form card with its own save button and success toast; unsaved-change guard on navigation.
States for all: skeletons matching layout, empty variants (section 6), error with retry per card, partial failure isolates (one failing card does not break the page). Order details open as a side drawer (desktop) / full page (mobile) showing item snapshot price, payment status separately from order status.

### 9.8 Admin dashboard (`/admin/*`, role ADMIN)

Visually distinct cue: slim "Admin" badge in header and a warning-tinted top border so admins know the context; same tokens.

Navigation: Overview, Packages, Users, Orders, Payments, Coupons, Website settings. Mobile: hamburger drawer (not bottom bar, 7 items); desktop: sidebar 248px; iPad landscape icon rail with tooltips.
Mobile Overview:
```
StatCards (2 col): Users | Active packages | Orders | Revenue | Pending payments
Recent transactions (cards)
```
Desktop: 5 stat cards in row (counters), revenue chart optional (see open questions), recent transactions table + pending payments queue side by side.
List screens share a pattern: PageHeader (title + primary action e.g. [New package]) -> toolbar (search, filter dropdowns, bulk) -> DataTable -> pagination. Mobile: toolbar collapses to search + [Filters] sheet; rows become cards with a kebab menu for actions.
- Packages: table (order handle, name, type, price, tests, validity, status, featured star, updated); drag or numeric input for display order (keyboard-operable alternative required); form in a full page (sections: Basics, Type & limits, Pricing, Features list (add/remove/reorder), Visibility: status Draft/Active/Inactive, featured). Type selection reveals relevant fields (tests count, duration with unit, unlimited toggles; hybrid shows both); live preview of PackageCard on desktop. Archive/disable use confirm modal; price changes note "Existing orders keep their original price."
- Users: search, filter role/status, detail page with entitlements, orders, account status switch (confirm).
- Orders: filters (status, payment status, date, search), detail with item snapshots, [Cancel]/[Refund] only if authorized (hidden/disabled with explanation otherwise), confirm modal requiring reason.
- Payments: transactions, filter, "Pending manual payments" tab with [Verify payment] (confirm modal: shows amount, reference; copy "This will activate the customer's access."), failed review.
- Coupons: table; form (code, type %/fixed, value, valid from/to, usage limit, enable switch).
- Website settings: tabbed form (General, Contact, Social, Homepage content, SEO); logo upload with preview; Save sticky bar.
States: all list/forms need loading, empty, error, forbidden (403 page), optimistic-free saves (wait for server), success toast, destructive confirm.

### 9.9 Cart and Checkout (`/cart`, `/checkout`, `/orders/:id/confirmation`)

Cart mobile:
```
H1 Cart (2 items)
Item card: name, type badge, unit price, quantity stepper (only if API says quantity allowed, else hidden), line total, [Remove]
Coupon: [Code input][Apply]  (applied: chip with remove)
Summary: Subtotal, Discount, Total
-- sticky bottom: Total + [Checkout] --
```
Cart desktop: items list (8/12) + sticky summary card (4/12).
Checkout (requires login; guest is redirected with `next`, cart persists):
```
Steps indicator: 1 Review  2 Payment  3 Confirmation
Mobile: accordion-like single column: Order review -> Billing details (name, email prefilled; fields per business decision) -> Payment method (radio list from /payment-providers) -> Terms checkbox -> [Place order - {total}]
Desktop: form column (7/12) + sticky order summary (5/12, non-glass)
```
Payment method UI: only enabled providers returned by API. If provider is sandbox/test or manual, show a prominent persistent `Alert` badge "TEST MODE: no real payment will be taken" or for manual: "Manual payment: your access activates after we confirm your payment. Instructions follow after you place the order." Never show a fake "Payment successful" screen. Production never shows test mode.
Confirmation page states mirror payment status: Pending ("Awaiting payment confirmation. Your access will activate once payment is confirmed." + manual instructions + reference), Paid ("Payment confirmed. Your package is now active." [Go to dashboard]), Failed ("Payment failed" + [Try again]), Cancelled, Refunded. Page polls order status (every 5s, max 2 min, back off) while Pending and announces changes in a live region. Double-submit protected (button loading + idempotency key). Price changes since add-to-cart show a warning Alert and require re-confirm.
Cart states: empty, loading, item no longer available (inline error on item, blocks checkout), coupon invalid ("This code isn't valid or has expired."), coupon applied, server error.
Cart persistence: guest cart in localStorage (ids only; prices always re-fetched), merged into server cart on login.

---

## 10. Responsive/table/overflow checklist (for QA)

- 320, 375, 414, 768, 820, 1024 (iPad landscape), 1180, 1280, 1440, 1920, 2560: no horizontal scroll, no clipped text, cards not stretched past 1200/1440 container.
- Long strings (package names, emails, transaction IDs) wrap with `overflow-wrap:anywhere` or truncate with title + accessible full text.
- Images: `loading="lazy"`, `decoding="async"`, `width/height`, `srcset`, AVIF/WebP; hero illustration is SVG/CSS (LCP text-first).
- Landscape phone: header does not exceed 56px; modals max 90dvh scroll internally.
- iPad: no hover-dependent menus; split-view widths (320-500) must work.

---

## 11. Library recommendations (only if justified)

Current deps: react, react-dom only. Keep it minimal.

| Need | Recommendation | Why |
|---|---|---|
| Routing | `react-router` (v7, data/library mode) | Required; nested layouts, protected routes, lazy routes |
| Server state | `@tanstack/react-query` | Caching, retries, loading/error states for the many API calls; avoids custom hooks sprawl. Justified; optional if team prefers hand-rolled |
| Forms/validation | `react-hook-form` + `zod` | Many forms (auth, contact, admin); typed schemas shared with API types. Justified |
| Accessible primitives | `@radix-ui/react-dialog`, `react-dropdown-menu`, `react-tabs`, `react-accordion`, `react-tooltip`, `react-select` per need (or `@floating-ui/react` + native `<dialog>`) | Hardest a11y behavior (focus trap, menus, positioning) is error-prone; tree-shakeable. Justified |
| Animation | CSS + IntersectionObserver first (reveal, hover, shimmer, counters via rAF hook). `motion` (framer-motion successor) only for route/presence transitions if CSS proves insufficient, import `LazyMotion` (~5KB domAnimation) | Meets "lightweight"; avoid GSAP |
| Icons | `lucide-react` (named imports) | Consistent, tree-shaken |
| Fonts | `@fontsource-variable/inter`, `@fontsource-variable/plus-jakarta-sans` | Self-hosted, no third-party request |
| Toasts | custom ~80 LOC provider, or `sonner` (~4KB) if time-boxed | a11y-friendly default |
| Charts (admin, optional) | `recharts` is heavy; prefer a tiny SVG sparkline component, decide in S5 | Avoid weight |
| Not recommended | CSS-in-JS runtimes, MUI/Ant (conflicts with distinct identity, heavy), Tailwind (viable but not required; this doc uses CSS variables + CSS Modules) | |

Styling approach: CSS custom properties + CSS Modules (or plain CSS per component as in existing `HealthPage.css`), no runtime CSS-in-JS. Money via `Intl.NumberFormat`; dates via `Intl.DateTimeFormat` (no moment/dayjs unless needed).

---

## 12. Suggested folder structure (for Sprint 1)

```
frontend/src/
  styles/ tokens.css base.css motion.css
  components/ui/      Button, Input, Card, Modal, Menu, Toast, Skeleton, EmptyState, ErrorState ...
  components/layout/  Header, Footer, AppShell, DashboardShell, AdminShell
  features/           packages, cart, checkout, auth, dashboard, admin, contact
  lib/                api client, format, theme, motion hooks
  routes/             route definitions, guards
```
Tokens documentation of record: docs/design/tokens.md will mirror section 2 once Sprint 1 starts.

---

## 13. Open design questions

1. Brand: is there an existing name, logo or color preference? "Band Scale" concept and indigo/violet palette are proposals pending approval.
2. Currency, tax/VAT display (inclusive vs exclusive), and number of supported locales/languages (RTL needed?). Affects formatting and layout.
3. Is "popularity" sort based on sales count (server computed) or the featured flag/display order? Needs API field.
4. Is quantity editable in cart for any package type, or always 1 (likely for subscriptions)? Can a user hold two active packages of the same kind (stack/extend/renew)? Business rule needed for "Buy again"/"Renew" UX and the "already owned" notice.
5. Guest checkout allowed, or login required (this spec assumes login required, cart kept for guests)?
6. Which payment providers/methods and what manual-payment instructions text and verification SLA? Copy for "we'll confirm within X" must come from settings.
7. Contact: support reply-time promise, phone/hours availability, and whether messages need a reference id.
8. Social proof (testimonials, user counts, pass stats) is not in the spec: do we have real, verifiable data? Otherwise omit; no fabricated claims.
9. Admin overview: need revenue charts or only counters/tables? Date range selector?
10. Theme toggle: 3-state (light/dark/system) or 2-state after first choice?
11. Legal pages (Terms, Privacy, Refund): who supplies the text; rendered from website settings as rich text?
12. Package FAQ and restrictions: free-text fields per package, or structured? Needs DB support (affects DATABASE_DESIGN).
13. SEO: SPA risk for public pages. Recommend prerendering (Vite SSG/prerender plugin) or a Laravel-served meta shell for packages and detail pages; decision for architecture.
14. Email verification: required before purchase, or only recommended?
15. Fonts: Plus Jakarta Sans + Inter acceptable, or a licensed brand font?
16. Admin sidebar items in mobile: drawer vs. "More" tab, confirm.
17. Does the "Unlimited practice" tests value display as "Unlimited" ScoreChip with an infinity glyph? Confirm wording with business ("fair use" limits?).
