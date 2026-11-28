# Component Guidelines

Status: DRAFT

## Component Principles

- One clear responsibility per component.
- Explicit and predictable props.
- Composition over excessive configuration.
- Separate presentation from business logic.
- Separate generic UI primitives from feature-specific components.
- Handle loading, empty, error and success states where applicable.
- Support keyboard and touch interactions.
- Use shared design tokens.
- Avoid browser-specific dependencies in shared business logic.
- Do not assume React Web components are directly compatible with React Native.

## Documentation

Document component purpose, API, variants, states, accessibility and responsive behavior where relevant.

## Implemented Component Inventory (as-built)

Generic primitives live in `frontend/src/components/ui/` (barrel `index.ts`); shells in `frontend/src/components/layout/` and `frontend/src/layouts/`; motion helpers in `frontend/src/components/motion/`. A dev-only gallery is served at `/dev/ui` (stripped from production builds). Admin screens also use helpers in `frontend/src/features/admin/ui.tsx` (overlap with `components/ui` is a known consolidation item).

Reuse an existing component before creating a new one. The specifications below are migrated from the former `docs/design/components.md` (Sprint 1); the code is authoritative where they differ (for example, styling is plain global CSS per component, not CSS Modules).

---

Target: `frontend/src/components/ui/*` (primitives), `components/layout/*` (shells). Tokens: `docs/design-system/DESIGN_TOKENS.md`. Styling: plain CSS (CSS Modules or per-component CSS), semantic tokens only. Every component: typed props, `forwardRef` where it renders one root element, accepts `className`, no inline hex, works in both themes, no horizontal overflow at 320px. Icons: `lucide-react`, 20px default, `aria-hidden="true"` when decorative. Router links: components that navigate accept `to` (rendered via react-router `Link`) or `href` (external, adds `rel="noopener noreferrer"`).

Global conventions
- Focus: `outline: 2px solid var(--focus-ring); outline-offset: 2px` on `:focus-visible`. Inside clipped containers use `outline-offset: -2px`.
- Hover styles only inside `@media (hover: hover)`.
- Touch: on `(pointer: coarse)` every interactive target has a 44x44 hit area (pad with `::after` inset -4px when visual is smaller).
- Reduced motion: all transitions below collapse to <= 1ms except opacity fades (<= 100ms). Global rule is in tokens.md section 6; "RM:" notes below say what changes.
- Disabled: `opacity: .5; cursor: not-allowed`, no hover/active effect. Use `aria-disabled="true"` plus ignoring clicks when a tooltip/explanation is needed; otherwise native `disabled`.

---

### 1. Button (`Button.tsx`)

Props: `variant: 'primary'|'accent'|'secondary'|'ghost'|'danger'|'link'` (default `primary`), `size: 'sm'|'md'|'lg'` (36/44/52px height; default `md`), `loading?: boolean`, `leftIcon?`, `rightIcon?`, `fullWidth?`, `iconOnly?` (square, requires `aria-label`, TS enforces via union), `to?`/`href?` (renders `<a>`), `type` default `"button"`, native button props.

Variants (light/dark via tokens):
- primary: bg `--primary`, text `--on-primary`; hover bg `--primary-hover`.
- accent: bg `--accent`, text `--on-accent`; hover `--accent-hover`. Aurora gradient only for the `featured`/hero CTA via `className` (text >= 16px/600).
- secondary: transparent, 1px `--border-strong`, text `--text`; hover bg `--bg-subtle`.
- ghost: transparent, text `--text`; hover bg `--bg-subtle`.
- danger: bg `--error`, text `--on-error`; hover darken via `filter: brightness(.92)` (light) / `brightness(1.08)` (dark).
- link: text `--primary`, underline, no padding, height auto.

Geometry: radius `--r-md` (sm: `--r-sm`), padding-inline 16/20/24px, font 600 `--fs-sm` (sm) / `--fs-body` (md, lg), gap 8px, `min-width` = height.

States: default; hover (`translateY(-1px)` + `--shadow-md`, 150ms `--ease-out`); active (`scale(.98)`, 100ms); focus-visible (ring); disabled; loading (leading 16px spinner replaces `leftIcon`, width preserved, `aria-busy="true"`, `aria-disabled="true"`, clicks and Enter ignored, label unchanged, plus `<span class="visually-hidden">Loading</span>`). RM: no translate/scale, spinner becomes static three-dot "..." glyph.
Keyboard: Enter and Space activate (native). Link-variant `<a>` activates on Enter only.
Copy standards: "Buy now", "Add to cart", "Go to cart", "Log in", "Create account", "Save changes", "Cancel", "Try again", "Clear filters".

### 2. Form fields (`FormField.tsx`, `TextField`, `PasswordField`, `SearchField`, `Textarea`, `Select`, `Checkbox`, `Radio`, `Switch`)

Shared props: `label: string` (required, visible), `hint?`, `error?: string`, `required?`, `disabled?`, `readOnly?`, `id?` (auto `useId`), `leftIcon?`, `rightSlot?`, native input props. `FormField` is the wrapper that renders label, control slot, hint, error and wires ids.

Layout: label above (600 `--fs-sm`, color `--text`), control 44px (`--control-h-md`), radius `--r-md`, 1px `--border-strong`, bg `--surface`, text `--text`, font-size 16px (never smaller, avoids iOS zoom), padding-inline 12px (16px with leftIcon 40px). Hint below in `--text-muted` `--fs-sm`. Error below with 16px alert icon + text in `--error`, `--fs-sm`.
Required: label shows text " (required)" visually (not asterisk-only); native `required`; forms use `noValidate` and own validation. Optional fields show nothing.

States:
- default; hover (border `--text-muted`); focus (border `--accent`, ring `0 0 0 3px color-mix(in srgb, var(--focus-ring) 35%, transparent)` plus 2px outline is not doubled: use the box-shadow ring only, which meets 3:1 via the border).
- filled; disabled (bg `--bg-subtle`, text `--text-muted`, not-allowed); read-only (bg `--bg-subtle`, normal text, focusable).
- error: border `--error` 1.5px, `aria-invalid="true"`, `aria-describedby` = error id (+ hint id). Error text is not `role="alert"` individually; the form summary is.
- success (optional prop `valid`): check icon at right, `aria-hidden`, no text change.
- loading (SearchField, async validation): spinner in `rightSlot`, `aria-busy`.

Components:
- `TextField` `type: text|email|tel|url|number` with correct `inputmode`, `autocomplete`.
- `PasswordField`: trailing icon button toggles visibility; `aria-pressed`, `aria-label` "Show password"/"Hide password"; input keeps value and caret; paste allowed; default `autocomplete="current-password"` (`new-password` via prop).
- `SearchField`: `type="search"`, leading search icon, clear button (appears when non-empty, `aria-label="Clear search"`, Esc also clears), `onDebouncedChange` 300ms, wrapped in `role="search"` by the caller.
- `Textarea`: min 4 rows, vertical resize only, optional `maxLength` with counter below right "0/2000" (`aria-live="off"`; announced at 90% and at limit via polite region: "10 characters left").
- `Select`: native `<select>` styled (appearance none + chevron), always native on touch devices. Placeholder option `""` "Select an option" disabled.
- `Checkbox`: 20px box (hit area 44px incl. label), radius 6px, checked fill `--primary` with `--on-primary` check, supports `indeterminate` (dash). Label to the right is clickable; `description?` below label.
- `Radio` / `RadioGroup`: `<fieldset><legend>`; arrows move and select (native); 20px circle.
- `Switch`: `role="switch"` on a button/checkbox, `aria-checked`, 44x24 track, thumb 20px, thumb moves 200ms `--ease-out`; on = `--primary`. State always shown with text label ("On"/"Off" via label context), not color only. RM: instant.
Keyboard: Tab order follows DOM; Space toggles checkbox/switch; Esc in SearchField clears.
Form behavior (hook contract with react-hook-form): validate on blur, then on change after first error; on invalid submit focus first invalid field and render `FormErrorSummary` (`role="alert"`, `tabindex="-1"`, title "Please fix the following", list of links to fields). Server 422 errors map to field `error`. Never clear input on error.
Standard messages: required "Enter your {label}." ; email "Enter a valid email address." ; min length "Use at least {n} characters." ; mismatch "Passwords do not match."

### 3. Card (`Card.tsx`) and PackageCard, StatCard

`Card` props: `variant: 'default'|'interactive'|'featured'|'glass'`, `as` (default `div`; `article`/`li` allowed), `padding: 'none'|'sm'|'md'|'lg'` (12/16/24px, default md), `to?` (whole-card link only when the card has one action).
- default: bg `--surface`, 1px `--border`, `--r-lg`, `--shadow-sm`.
- interactive: hover lift `translateY(-4px)` + `--shadow-md`, 200ms; focus-within ring; cursor pointer only when `to`. RM: no lift, border color change only.
- featured: 1px aurora gradient border (via `background: linear-gradient(var(--surface),var(--surface)) padding-box, var(--grad-aurora) border-box; border:1px solid transparent`), `--shadow-glow` on hover only.
- glass: `--glass-*` tokens, only for floating overlays.
Dark: shadows replaced by 1px `--border` ring (tokens do this).

`PackageCard` props: `pkg: PackagePublic` (API shape: `id, slug, name, short_description, type, type_label, entitlement_summary, tests_count|null (null = unlimited), duration_days|null, price (minor units), original_price|null, discount_percent|null, features: string[], featured: boolean`), `currency: string`, `inCart?: boolean`, `onAddToCart(pkg)`, `onBuyNow(pkg)`, `loading?`. Unknown `type` renders `entitlement_summary` in place of the chip row.
Anatomy top to bottom: type badge (`type_label`), `h3` name (link to detail), short description (clamp 3 lines), meta row (`ScoreChip` tests: number or "Unlimited"; validity "30 days" or "No expiry"), price (`--fs-price`, tabular, `Intl.NumberFormat`), original price `<s>` with `<span class="visually-hidden">Original price </span>`, discount badge "-20%" (text "20% off" visually hidden prefix), benefits list max 4 (check icons) + link "+{n} more", actions: primary Button "Buy now" (full width), secondary Button "Add to cart", ghost link "View details".
States: default; hover; featured (badge "Recommended", gradient border); loading (Skeleton card with the same height); in-cart (Add to cart becomes disabled "In cart" with check, plus link "Go to cart"); error on action (toast "Could not add to cart. Try again."). Layout: single column; padding md; min-height equalized in grid with `grid-auto-rows: 1fr` and actions pinned to bottom.
a11y: card is `<article aria-labelledby=nameId>`; only the name is the link (no whole-card link, because there are several actions). Price group has `aria-label` e.g. "Price: $49.00, was $59.00".

`StatCard` props: `label`, `value: number|string|null`, `format?`, `icon?`, `hint?`, `loading?`, `error?`, `onRetry?`. States: loading (Skeleton stat), empty (`value=null` shows "--" with `aria-label="No data"`), error (inline "Could not load" + "Try again" link button), normal (Counter animates once, 900ms `--ease-out`, `aria-label` = final value, RM: final value immediately).

### 4. Modal (`Modal.tsx`)

Props: `open`, `onClose`, `title: string` (required), `description?`, `size: 'sm'|'md'|'lg'` (max-width 480/640/800), `dismissible?: boolean` (default true; false while submitting), `footer?: ReactNode`, `initialFocusRef?`, `role?: 'dialog'|'alertdialog'` (alertdialog for destructive confirms), `children`. Companion `ConfirmDialog` props: `title, description, confirmLabel, cancelLabel="Cancel", destructive?, loading?, onConfirm, onCancel`.
Implementation: native `<dialog>` + `showModal()` (focus trap, inert background, Esc). `aria-labelledby` title id, `aria-describedby` description id. Backdrop `--scrim`; click on backdrop closes if dismissible. Lock body scroll (`overflow:hidden` + scrollbar-gutter stable). Restore focus to the trigger on close. Initial focus: first focusable in body, else title; for `alertdialog` the Cancel button.
Layout (>= 640px): centered, radius `--r-xl`, glass panel (`--glass-bg`; if body has long text/forms use solid `--surface`), header (h2 `--fs-h3` + close icon button `aria-label="Close dialog"`), scrolling body, footer right-aligned (Cancel secondary, confirm primary), max-height `90dvh`.
Layout (< 640px): bottom sheet: full width, bottom-anchored, radius `--r-xl` top corners only, max-height `90dvh`, drag handle (36x4px visual, decorative, no gesture requirement), padding-bottom `env(safe-area-inset-bottom)`, sticky footer, buttons full width stacked (confirm on top).
Motion: enter 200ms fade + scale .96 to 1 (desktop) or 260ms translateY(100%) to 0 (sheet), `--ease-out`; exit 150ms `--ease-in`. Backdrop fade 200ms. RM: opacity only 100ms, no scale/slide.
States: default; submitting (confirm loading, Cancel and close and Esc disabled); error (inline `Alert` variant error at top of body, `role="alert"`). Landscape phone: max-height 90dvh with internal scroll.
Copy examples: destructive "Archive this package?" / "It will no longer appear on the site. Existing orders keep their original price." / [Archive] [Cancel]. Session expired: "Your session expired" / "Log in again to continue. Your cart is saved." / [Log in].

### 5. Dropdown / Menu (`Menu.tsx`: `Menu`, `MenuTrigger`, `MenuItem`, `MenuSeparator`)

Props: `Menu`: `placement: 'bottom-start'|'bottom-end'|'top-start'|'top-end'` (default `bottom-start`, auto-flip), `trigger` (a Button or icon button), `items`/children. `MenuItem`: `onSelect`, `to?`, `icon?`, `destructive?`, `disabled?`, `shortcut?`.
Panel: glass (solid on `forced-colors`), radius `--r-md`, `--shadow-lg`, padding 4px, min-width = trigger width (min 180px), max-height `min(320px, 60dvh)` scroll, z `--z-dropdown`. Item: 40px (44px coarse), radius `--r-sm`, 12px padding; hover/active-descendant bg `--bg-subtle`; destructive text `--error`; disabled opacity .5 and skipped by arrows? No: disabled items remain focusable per APG? Decision: skipped by arrows, `aria-disabled="true"`.
ARIA: trigger `aria-haspopup="menu"`, `aria-expanded`, `aria-controls`; panel `role="menu"` `aria-labelledby` trigger; items `role="menuitem"` (`menuitemradio` for theme/sort choices with `aria-checked`), separators `role="separator"`.
Keyboard: Enter/Space/ArrowDown on trigger opens and focuses first item (ArrowUp: last); ArrowUp/Down move (wrap); Home/End; type-ahead (500ms buffer); Enter/Space select and close; Esc closes and returns focus to trigger; Tab closes (focus continues naturally); click outside closes.
Positioning: `@floating-ui/react` (or Radix DropdownMenu, FE choice; same behavior), 8px offset, flip and shift with 8px viewport padding.
Motion: 150ms opacity + translateY(-4px to 0); exit 100ms. RM: opacity only.
States: closed, open, item hover/focus/disabled/destructive, empty ("No options"), loading (one disabled item "Loading..." with spinner, `aria-busy`).
Mobile: sort/filter selects use native `<select>` or the Modal sheet; menus (user menu, row actions) stay as menus, panel max-width `calc(100vw - 16px)`.
`Select` for filters (custom listbox) is out of scope for S1; use native `Select`.

### 6. Toast (`ToastProvider`, `useToast`)

API: `const toast = useToast(); toast.success(msg, opts?)`, `.error`, `.info`, `.warning`; `opts: { id?, title?, action?: {label, onClick}, duration?: number }`. Provider mounts two regions: polite `role="status" aria-live="polite"` (success/info/warning) and assertive `role="alert"` (error); regions exist in DOM from first render (empty), messages inserted later so SRs announce.
Layout: desktop top-right below header (`top: calc(var(--header-h) + 12px)`, right 16px, width 360px). Mobile: bottom, `left/right: 12px`, `bottom: calc(12px + env(safe-area-inset-bottom) + var(--tabbar-h) when dashboard tab bar visible)`. Max 3 visible, newest closest to the anchor; extras queue.
Card: glass, radius `--r-md`, 4px left bar in the semantic color, 20px icon (check-circle, alert-circle, info, alert-triangle) + text (`--fs-sm`, `--text`) + optional action (ghost sm Button) + close icon button `aria-label="Dismiss notification"`. Color is never the only signal (icon + bar + text).
Timing: success/info 5s, warning 6s, error 8s, with action 10s. Pauses on hover, focus-within, and while tab hidden. Swipe right (desktop) / swipe down (mobile) dismisses on touch. Esc while focus is in a toast dismisses it.
Motion: enter 200ms translateX(16px)/translateY(16px) + fade, exit 150ms fade. RM: fade only.
Not for critical info: form errors also inline.
Copy: success "Message sent. We'll reply as soon as we can." (do not promise a time unless supplied by settings); error "Could not send your message. Check your connection and try again."; "Changes saved."; "Added to cart."; offline "You appear to be offline."; generic "Something went wrong. Please try again."

### 7. Skeleton (`Skeleton.tsx`)

Props: `variant: 'text'|'title'|'avatar'|'card'|'table-row'|'stat'|'rect'`, `width?`, `height?`, `lines?` (for text, last line 60% wide), `delayMs=150`. Wrapper helper `SkeletonRegion({loading, children, skeleton, label="Loading"})` renders container `aria-busy="true"` + `<span class="visually-hidden" role="status">Loading...</span>`; shapes `aria-hidden`.
Look: base `--bg-subtle`, dark `--surface-raised`; shimmer = linear-gradient sweep highlight (white 40% light / white 8% dark) translateX across, 1.4s linear infinite; radius matches target (`--r-sm` text, `--r-lg` card, full avatar). Dimensions mirror real components to avoid CLS (PackageCard skeleton equals card min-height).
Behavior: appears only if loading exceeds `delayMs` (150ms); once shown, stays at least 300ms. RM: static tone, no shimmer.

### 8. EmptyState (`EmptyState.tsx`)

Props: `icon?` (default ruler glyph SVG), `title`, `description?`, `action?: ReactNode`, `align: 'start'|'center'` (default center), `size: 'sm'|'md'` (sm for in-card), `headingLevel` (default 2; caller sets correct level).
Layout: 64px icon in `--accent-soft` circle, title `--fs-h3`, description `--text-muted` max 44ch, action below with 16px gap, padding 48px 16px (sm: 24px 16px). Not an alert; no role.
Copy table (title / description / action):
- No filter results: "No packages match your filters" / "Try removing a filter or searching a different term." / "Clear filters"
- No packages: "No packages available yet" / "Check back soon." / admin only "Create package"
- No orders: "No orders yet" / "When you buy a package, it will appear here." / "Explore packages"
- No active package: "You don't have an active package" / "Choose a package to start practicing." / "Explore packages"
- Empty cart: "Your cart is empty" / "Add a package to get started." / "Explore packages"
- No payments: "No payments yet" / "Payments for your orders will appear here." / none
- Admin list: "No results" / "Try changing or clearing your filters." / "Clear filters"

### 9. ErrorState (`ErrorState.tsx`)

Props: `variant: 'inline'|'page'|'404'|'403'|'offline'` (default inline), `title?`, `message?`, `onRetry?: () => void | Promise<void>`, `retrying?`, `requestId?`, `homeHref?`.
Defaults:
- inline: "Something went wrong" / "We couldn't load this content. Check your connection and try again." / [Try again]. Container `role="alert"`.
- page (error boundary / 500): same copy as inline, plus [Go to home page], and if `requestId`: "Reference: {id}" in mono with copy button `aria-label="Copy reference"`. On mount focus moves to the `h1` (`tabindex="-1"`).
- 404: "Page not found" / "The page you're looking for doesn't exist or has moved." / [Go to home page] [Browse packages].
- 403: "You don't have access to this page" / "If you think this is a mistake, contact support." / [Go to dashboard].
- offline: "You're offline" / "Check your internet connection, then try again." / [Try again].
Layout: left-aligned within a section (inline) or centered in `--container-narrow` (page variants), icon 48px (alert-triangle `--error` / compass / lock / wifi-off), action Buttons wrap and are full width < 480px. Retry button shows loading state while `retrying`. After a failed retry the message stays and the title is announced again (re-render `role="alert"`).
A top-level `ErrorBoundary` renders `variant="page"` with `onRetry = reset`.

### 10. Badge / StatusChip (`Badge.tsx`, `StatusChip.tsx`)

`Badge` props: `tone: 'neutral'|'accent'|'success'|'warning'|'error'|'info'`, `size: 'sm'|'md'` (22/26px), `icon?`, `variant: 'soft'|'outline'`. Soft: bg `--{tone}-soft` (`neutral`: `--neutral-soft`, `accent`: `--accent-soft`), text color token (`--success` etc.; accent uses `--accent-text`, neutral `--text-muted`), radius `--r-xs`, `--fs-xs` 600, uppercase tracking .06em for `md` only? Use sentence case for status chips (readability); uppercase only for type labels.
`StatusChip` props: `kind: 'payment'|'order'|'entitlement'|'package'`, `status: string`. Always icon + text (icon 14px `aria-hidden`), never color alone. Map (status to tone, icon, label):
- payment: pending warning clock "Pending"; paid success check "Paid"; failed error x-circle "Failed"; cancelled neutral ban "Cancelled"; refunded info undo "Refunded".
- order: pending/processing warning clock "Pending"/"Processing"; completed success check "Completed"; cancelled neutral ban "Cancelled"; refunded info undo "Refunded".
- entitlement: active success check "Active"; expiring (<= 7 days) warning hourglass "Expiring soon"; expired neutral clock "Expired"; exhausted neutral minus-circle "No tests left".
- package (admin): draft neutral pencil "Draft"; active success check "Active"; inactive warning pause "Inactive"; archived neutral archive "Archived".
Unknown status: neutral, label = status title-cased. Non-interactive; no focus. Inside tables the chip text is in the DOM (not a tooltip).
`ScoreChip` props: `value: number|'unlimited'`, `label?`: pill `--r-full`, `--accent-soft` bg, `--accent-text`, tabular Plus Jakarta numerals 700, e.g. "10 tests", unlimited shows infinity glyph with `aria-label="Unlimited tests"`.

### 11. Navigation: Header, MobileMenu, ThemeToggle, user menu (`layout/Header.tsx`)

Structure: `<header>` containing a skip link (first focusable in the document: "Skip to main content" targets `#main`), `<nav aria-label="Main">`.
Height: 56px (< 1024px), 72px (>= 1024px). Sticky, `z-index: --z-sticky`. At scrollY 0: transparent over `--bg`; after scroll > 8px: glass + bottom 1px `--border` (class `is-scrolled`; solid `--surface` on mobile to avoid blur cost). Padding-inline `--gutter`, inner max-width `--container`. Landscape phone: never taller than 56px.
Items from `website_settings` (nav labels default "Home", "IELTS Packages", "About", "Contact"): logo (wordmark `site_name`, optional `logo_url`, fallback ruler glyph + name) left; links; right cluster: ThemeToggle, Cart icon button (always visible; `aria-label="Cart, {n} items"`, count badge, hides badge at 0; label "Cart, empty"), then guest: [Log in] ghost + [Register] primary; logged in: user Menu (trigger shows avatar initials + name at >= 1024px, avatar only below; items "Dashboard", "Orders", "Profile", "Admin" (if admin), separator, "Log out").
Active link: `aria-current="page"`, 2px `--primary` underline offset 6px, text `--text`; others `--text-muted` (hover `--text`).
Breakpoints:
- >= 1024px: inline links + right cluster as above.
- < 1024px: links hidden; right cluster = ThemeToggle (icon), Cart, hamburger button.
Hamburger: `aria-expanded`, `aria-controls="mobile-menu"`, `aria-label="Open menu"`/"Close menu" (icon swaps menu/x).
MobileMenu: full-height sheet under the header (position fixed, top `--header-h`, bottom 0, `100dvh`), solid `--bg` (no glass), padding-bottom safe area; content: vertical links 56px rows (font `--fs-h4`), divider, guest: [Log in] secondary full width, [Register] primary full width; logged in: Dashboard, Orders, Profile, [Log out]. Behavior: opens 260ms translateY(-8px)+fade (RM: fade 100ms); focus moves to the first link; focus trapped while open (menu is modal: rest of page `inert`); Esc closes and returns focus to hamburger; route change closes; body scroll locked; closes if viewport becomes >= 1024px. Links tap target 56px.
ThemeToggle:
- >= 1024px: segmented control `role="radiogroup" aria-label="Theme"` with three `role="radio"` icon buttons (sun "Light", moon "Dark", monitor "System"), arrows move selection, each with `aria-label` and tooltip-free (labels in sr text). Placed in the right cluster; may be inside the user menu as `menuitemradio` items when logged in? Decision: keep standalone in header for all users.
- < 1024px: single icon button cycling light, dark, system; `aria-label` = "Theme: {current}. Switch to {next}." and a polite `visually-hidden` live region announces "Theme set to {mode}". Icon shows the current mode.
Cart count updates announced via the same polite region: "Cart updated, {n} items".

### 12. Footer (`layout/Footer.tsx`)

`<footer>`, bg `--bg-subtle`, top border `--border`, padding 48px (mobile) / 64px (desktop), inner `--container`.
Desktop (>= 1024): 4 columns (Brand + blurb | Product: "IELTS Packages", "FAQ" | Company: "About", "Contact" | Legal: "Terms", "Privacy", "Refund policy"), below a divider row: copyright left, social icons right. Tablet (640-1023): brand full width, 3 columns of links. Mobile: stacked single column, link groups as `<nav aria-label="Product">` etc., legal links wrap inline with 16px gaps (each target 44px high). Each group heading is an `h2` styled `--fs-xs` uppercase (visually small, semantically h2).
Content: all from `website_settings` (site name, blurb, links, social, contact email); social items and contact render only if set, no placeholders. Copyright "© {year} {site_name}. All rights reserved." Social links `aria-label="{Network} (opens in new tab)"`. If settings failed to load: footer shows only copyright with site name fallback "IELTS Practice" and no error UI.
Text color `--text-muted`, links underline on hover/focus, ruler-motif divider above the bottom row (decorative SVG, `aria-hidden`).

### 13. Dashboard shell (`layout/DashboardShell.tsx`)

Used by `/dashboard/*` (customer) and `/admin/*` (admin variant `variant="admin"` adds a slim "Admin" Badge (warning tone) in the topbar and a 3px `--warning` top border).
Props: `variant: 'customer'|'admin'`, `navItems: {to, label, icon, badge?}[]`, `title?`, `children` (via `<Outlet/>`).
Regions: topbar (56px: product logo/title, user Menu, ThemeToggle), nav, `<main id="main" tabIndex={-1}>` (focused on route change), content container `--container-wide`, padding `--gutter`.
Customer nav items: Overview, My packages, Orders, Payments, Profile. Admin: Overview, Packages, Users, Orders, Payments, Coupons, Website settings.
Breakpoints:
- < 640px: customer: fixed bottom tab bar (`--tabbar-h` 56px + safe-area, 5 items, icon 22px + label 11px min... use label `--fs-xs` 12px, active item `--primary` + 3px top indicator, `aria-current="page"`, glass NOT used: solid `--surface` + top border). Content bottom padding = tab bar height + 16px. Admin: hamburger in topbar opens left drawer (modal, 280px, same focus rules as MobileMenu, items 48px).
- 640-1279px: icon rail `--rail-w` 72px fixed left; icons 24px, label via accessible name and a tooltip on hover/focus (appears after 300ms; also shown on focus); active item has `--accent-soft` bg pill + `aria-current`. Content margin-left rail width. iPad landscape (1024-1279) uses the rail.
- >= 1280px: full sidebar `--sidebar-w` 248px: logo, nav items with icon + label (44px rows), bottom: user card (avatar, name, email truncated, "Log out"). Sticky, `100dvh`, own scroll.
Sidebar surface: `--surface`, right border `--border`; item hover `--bg-subtle`; active `--accent-soft` + `--accent-text` text and 3px left indicator.
Optional collapse toggle at >= 1280 ("Collapse sidebar"/"Expand sidebar", `aria-expanded`), persisted `localStorage['sidebar']` (`full|rail`); default full.
Landmarks: `<nav aria-label="Dashboard">` (bottom bar and rail/sidebar are the same nav, rendered once, restyled by CSS to avoid duplicate landmarks).
States: auth loading shows full-page skeleton (never flash login); 403 renders ErrorState 403 inside shell; page-level loading uses Skeletons in content only (shell stays).
Motion: drawer 260ms slide, rail/sidebar collapse width 200ms (RM: instant).

### 14. Responsive table (`DataTable.tsx`)

Props: `columns: { key: string; header: string; priority: 1|2|3; render?: (row) => ReactNode; align?: 'start'|'end'; sortable?: boolean; mobileLabel?: string; isPrimary?: boolean; nowrap?: boolean }[]`, `rows: T[]`, `rowKey`, `caption: string` (required), `sort?: {key, dir}`, `onSortChange?`, `loading?`, `error?`, `onRetry?`, `emptyState: ReactNode`, `rowActions?: (row) => MenuItem[]`, `onRowClick?` (discouraged; use a link in the primary cell), `pagination?: {page, pageCount, onChange}`, `mobileMode: 'cards'|'scroll'` (default cards).
Breakpoints:
- >= 1024: all columns.
- 640-1023: columns with `priority 3` hidden (CSS class, still in the mobile card).
- < 640: renders `<ul class="cards" role="list">`; each `<li>` is a Card: primary column as title row with the StatusChip (if present) to the right; remaining columns as `<dl>` pairs (term = `mobileLabel ?? header`, `--text-muted` `--fs-sm`, value `--text`), amount aligned right and tabular; row actions as kebab Menu (44px) at top right, or the "Details" link as a text button bottom right. No horizontal scrolling anywhere. (Alternative `mobileMode:'scroll'` only for dense admin tables, wrapped in a focusable `role="region" aria-label="{caption}"` scroll container.)
Desktop table: real `<table>`, `<caption class="visually-hidden">`, sticky `<thead>` bg `--bg-subtle`, `<th scope="col">`, row height 56px, hover row `--bg-subtle`, numeric columns right aligned with `tabular-nums`, long IDs `--font-mono` with `overflow-wrap:anywhere`. Sortable headers contain a `<button>` with sort icon, `aria-sort="ascending|descending|none"` on the `th`; clicking cycles asc, desc, none.
States: loading (5 `table-row` skeletons / 3 card skeletons, region `aria-busy`), empty (`emptyState` inside, spanning table via `<td colspan>`), error (ErrorState inline with retry replaces body, header stays), partial row action pending (row `aria-busy`, actions disabled).
Pagination: `<nav aria-label="Pagination">` with Previous/Next + page numbers (desktop, `aria-current="page"`); mobile shows "Load more" button (loading state) and text "Showing {n} of {total}". After page change announce "Page {n} of {m}" (polite) and keep focus on the table caption/heading.
Results count live region: "{n} results" after filter changes.

### 15. Alert (supporting component used by Modal, forms)

Props: `tone: 'info'|'success'|'warning'|'error'`, `title?`, `children`, `onDismiss?`, `action?`. Soft background `--{tone}-soft`, 1px border mixed 30% tone, icon + text, `role="alert"` for error/warning that appear dynamically, `role="status"` for info/success. Used for test/manual payment labels later (copy defined in S4-1).

---

### 16. Component gallery route `/dev/ui` (dev only)

Purpose: single page to review and QA every component in both themes and at all breakpoints.
Gating: route registered only when `import.meta.env.DEV` is true (lazy `import('./pages/dev/UiGallery')` inside that branch so it is tree-shaken from the production build). In production `/dev/ui` falls through to the 404 page. QA must assert the production build contains no "UiGallery" chunk and the route returns 404. Add `<meta name="robots" content="noindex">` while visible. No data fetching; all sample data is local constants inside the gallery file (this is the only place sample copy like "Sample package" may live; it is never shipped).
Layout: `main` with sticky top toolbar (not the site Header): ThemeToggle, a "Direction/viewport" note, "Reduced motion preview" checkbox (adds `data-force-reduced-motion` class that applies the RM rules), and a table of contents (anchor links, `nav aria-label="Components"`; left column >= 1024, `<details>` on mobile). Sections each with `h2` id and a bordered "specimen" area on `--surface` with a variant matrix:
1. Tokens: color swatches (name, hex via `getComputedStyle`, contrast vs `--bg`), type scale, spacing, radii, shadows.
2. Button: variant x size x state (default, hover-forced class, focus, disabled, loading), icon-only, full width, link rendering.
3. Fields: each control in default, filled, focus, error, disabled, read-only, success; password toggle; search clear; textarea counter; checkbox indeterminate; radio group; switch.
4. Card: default, interactive, featured, glass (over a gradient backdrop); PackageCard (all 4 type labels: quantity, monthly, yearly, hybrid, one unknown type, one unlimited, discounted, in-cart, loading); StatCard (loading, empty, error, value).
5. Modal: buttons opening sm/md/lg, destructive confirm, submitting, error body, long content scrolling; shows the bottom sheet when viewport < 640.
6. Menu: basic, with icons, destructive item, disabled, radio items, empty, loading.
7. Toast: buttons firing each tone, with action, long text, burst of 5 (verify max 3).
8. Skeleton: all variants plus a "loading to loaded" demo with 2s delay toggle.
9. EmptyState and ErrorState: every copy variant from this doc.
10. Badge/StatusChip: every status in the four maps, plus unknown; ScoreChip.
11. Nav: static render of Header (guest, logged in, cart count 0/3), MobileMenu forced open in an iframe-free container, ThemeToggle both forms, Footer (full and empty settings).
12. DashboardShell: embedded preview in a bordered container with `container-type: inline-size` is not required; link buttons instead to `/dev/ui/shell/customer` and `/dev/ui/shell/admin` (also dev-only) that mount the shell with stub pages.
13. DataTable: 8 sample rows with statuses; toggles: loading, empty, error; resize note.
Each section has a "Dark/Light" independence: the toolbar toggle changes the whole page; additionally every specimen has an optional "Force dark" `data-theme="dark"` wrapper switch for side-by-side checks.
Accessibility of the gallery itself: valid headings, landmarks, axe run in QA (component tests `jest-axe` on each specimen). Dev-only copy is exempt from the "no placeholder" gate but must not ship.

### 17. Accessibility summary and testing hooks

- Every component test: role query, keyboard path above, `jest-axe` no violations, both `data-theme` values rendered.
- Required test ids: none; use roles/labels. Gallery anchors use `id="{component}"`.
- Reduced-motion hook `useReducedMotion()` in `frontend/src/theme/` reads the media query and the gallery override.
- Focus order: skip link, header, main, footer; modals trap; toasts are not focus stops unless they contain an action.

### 18. Open questions

1. Menu disabled-item behavior (skipped by arrows, `aria-disabled`) deviates from some APG examples that keep them focusable; confirm acceptable.
2. Toast success copy avoids a reply-time promise until settings supply one (open question 7 in UI_UX_GUIDELINES).
3. Admin mobile uses a drawer, customer mobile uses a bottom tab bar (guideline question 16): confirmed here as the default.
4. Sidebar collapse persistence at >= 1280px is optional; drop if time-boxed.
5. FE chooses Radix vs `@floating-ui/react` + native `<dialog>` for Menu; no Radix was in the approved dependency list, so default is native `<dialog>` and `@floating-ui/react` only if the user approves that dependency, otherwise a small custom positioner (flip/shift only).
