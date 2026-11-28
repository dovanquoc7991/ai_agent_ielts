# Public Pages Spec (S2-1)

Status: ready for S2-3 (FE) and S2-4 (SEO). Builds on `docs/design/tokens.md`, `docs/design/components.md`, `docs/UI_UX_GUIDELINES.md`, `docs/DECISIONS.md`, and the real API in `docs/api-contract.md`. Where this file and an older doc disagree, this file wins for the public pages; where it disagrees with `api-contract.md` on data, the contract wins.

Routes (already registered): `/`, `/packages`, `/packages/:slug`, `/about`, `/contact`, `/terms`, `/privacy`, `/refund`. Shell (Header, Footer, skip link, `<main id="main">`) exists in `PublicLayout`; this spec only covers `<main>` content.

## 0. Findings from the current code and Sprint 1 screenshots (what changes)

1. Home is only a title plus one button on white; the hero has no art, no sections. Replace fully.
2. `/packages` renders an unfiltered grid, page-only query sync, 3 skeletons, and a toast "Cart and checkout are not available yet." on Add to cart. Replace with the toolbar and filters below.
3. `PackageCard` shows "Buy now" and "Add to cart" even though cart does not exist until Sprint 4. At 375px a single card is about 480px tall, so 7 cards make a very long page. See section 3.7 (purchase-disabled mode, and compact density on mobile).
4. The API has NO facets endpoint (older docs assumed `/packages/facets`). Filter options for duration and tests are derived on the client (section 3.3).
5. Detail page currently has no sticky price block, FAQ, validity block, or breadcrumbs. Contact has no form. Legal pages are stubs.
6. Dev seed packages say "Sample package for local development." That is seed data, not shipped content; the UI never hard-codes it.
7. The footer already omits unset social links. Keep that rule everywhere.

Shared constants for FE: `FEATURES.cartEnabled = false` (flip in S4), `LEGAL_REVIEWED = false`, `PAGE_SIZE = 12`.

## 1. Global rules for all public pages

### 1.1 Page frame
- Existing `.page` container (max `--container` 1200px, padding `--gutter`). Marketing sections on Home use full-bleed bands with an inner `.page`-width container; add `Section` (props: `tone: 'default'|'subtle'|'aurora'`, `id`, `aria-labelledby`) with vertical padding 48 / 64 / 96px (mobile / tablet / desktop) from guidelines.
- One `h1` per page. Sections use `h2`, cards `h3`. No skipped levels.
- Text left aligned; center only for Final CTA and empty states.
- Section overline (`--fs-xs`, 600, uppercase, tracking .06em, `--accent-text`) above each `h2`. Overlines are real words, never decorative numbers.

### 1.2 Copy tone
- Precise, calm, encouraging, no hype. Short sentences. Sentence case headlines. No exclamation marks. No superlatives ("best", "#1", "guaranteed"). No urgency tricks.
- Never imply teaching: do not use "course", "class", "lesson", "tutor", "teacher", "learn from experts", "improve your band guaranteed". Allowed nouns: mock test, practice, package, access, test.
- Never invent: statistics, user counts, pass rates, testimonials, awards, partner logos, "official" claims, response-time promises, refund periods, delivery times.
- Honest scope: Phase 1 sells access; the exam and practice interface ships in Phase 2. Public copy must describe what the packages are (access to mock tests and practice) and must not describe features that are not live (timers, automatic scoring, review screens, stats). Benefit copy below is written to respect this. Business must confirm (open question 1).
- Currency/number formatting only via `formatMoney` and `Intl`. Dates via `Intl.DateTimeFormat`.
- CTA verbs: "Explore packages", "Learn more", "View details", "Send message", "Create account", "Log in", "Clear filters", "Try again". Avoid "Buy now" where purchase is disabled (section 3.7).

### 1.3 Data and settings
- `usePublicSettings()` keys used: `site_name`, `site_tagline`, `hero_title`, `hero_subtitle`, `faq`, `contact_email`, `phone`, `address`, `social_*`, `seo_title`, `seo_description`, `og_image`, `currency`. Empty string / null / `[]` = not configured: hide that element, no fallback invention. The exceptions are the fixed fallbacks listed in the copy tables (hero title fallback = `site_name`; those are neutral, not claims).
- Settings failing to load must never block a page: use fallbacks (`site_name` fallback "IELTS Practice" as in Footer spec), render the rest.
- Each data block has its own loading / error state; one failing block never breaks the page.

### 1.4 Motion primitives (shared by all pages; FE builds once in `frontend/src/components/motion/`)

`useReducedMotion()` already exists (`frontend/src/theme/useReducedMotion.ts`); use it plus the CSS media query.

**Reveal** (`<Reveal as? delay? >`)
- Progressive enhancement: content is visible by default. After mount, JS adds `html.js-reveal`; only then `.reveal:not(.is-in)` is `opacity:0; transform: translateY(12px)`. If JS fails, nothing is hidden.
- One shared `IntersectionObserver` (`rootMargin: '0px 0px -10% 0px'`, `threshold: 0.12`), unobserve after first intersect (once only). Transition `opacity` and `transform` 400ms (`--dur-emph`) `--ease-out`.
- Stagger for siblings in a grid: `--reveal-delay = index * 60ms`, cap at index 5 (max 300ms). Elements already in the viewport on load reveal immediately without delay beyond stagger.
- Never reveal: the `h1`, hero text, anything above the fold on first paint (avoids LCP delay and layout flash), error/empty states, form fields, toasts.
- Reduced motion: no transform; `.reveal` is shown instantly (no transition). Do not add `.js-reveal` at all when reduced motion is on.
- Safety: an element that has not intersected after 3s while in the viewport is forced visible; route change disconnects the observer.

**Counter** (`<Counter value:number format?: Intl.NumberFormatOptions duration=900 />`)
- Renders the FINAL formatted value in the DOM from first render (SSR/no-JS/crawlers see it), with `aria-label` unnecessary because the text is correct. Animation is visual: a child `<span aria-hidden>` shows the tweened number while the real value sits in a visually hidden span.
- Starts when 60% visible, once. rAF tween 0 to value, 900ms (`--dur-counter`), `--ease-out`, integers only (rounded), `font-variant-numeric: tabular-nums` so width does not jitter (reserve width with the final value's `ch`).
- Reduced motion or `document.hidden` at trigger time: show final value, no tween.
- A Counter is allowed ONLY when its value comes from a real API field (section 2.2 "At a glance"). If the value is `null`, `0`, or the request failed, the whole item is omitted, not shown as 0.

**Hero ambient animation** (section 2.1): CSS keyframes only; paused when off-screen (IntersectionObserver toggles `data-play="false"` and `animation-play-state: paused`) and when `document.hidden`. Reduced motion: all animations removed (`animation: none`), art renders in its final composed state.

**Card hover / button micro-interactions** are already in the UI kit; do not duplicate.

**Page transition**: handled in the layout (not here).

### 1.5 Images and illustrations
- Zero raster images on Home/Packages/Detail/About/Contact/Legal. All illustrations are inline SVG/CSS (no network cost, theme-aware via `currentColor` and tokens). Inline SVG sprites for icons come from `lucide-react` (named imports only).
- `frontend/src/assets/hero.png`, `react.svg`, `vite.svg` must not be used on public pages.
- If an admin-supplied `og_image` or logo exists: `loading="lazy"` (never on the logo in the header), `decoding="async"`, explicit `width`/`height`, `alt` = site name for logo, `alt=""` for decorative.
- Illustrations are decorative: `aria-hidden="true"`, `focusable="false"`, not in tab order. Any text inside them is `aria-hidden` and must not carry meaning that is absent from the real DOM.
- Both themes: stroke/fill from tokens (`--primary`, `--accent`, `--border-strong`, `--surface`, `--bg-subtle`); aurora gradient only on the hero art accent and final CTA.

### 1.6 Page-level states (applies everywhere)
- Loading: skeleton matching final layout (CLS-safe), appears after 150ms.
- Error: inline `ErrorState` inside the failing block with "Try again" (`QueryError` exists); filters/search preserved.
- Route focus: handled by layout (`useRouteFocus`) to `<main>`/`h1`.
- `useDocumentTitle` is replaced in S2-4 by the SEO component (section 9); until then keep it.

---

## 2. Home (`/`)

### 2.1 Goals and flow
Goal: in one screen explain what this is (IELTS mock test and practice access, sold as packages), show how it is scored-themed ("Band Scale"), and send the visitor to `/packages`. Secondary: "Learn more" scrolls to benefits. Flow: land, read hero, scan benefits, see featured packages, understand steps, read FAQ, final CTA, to `/packages` or `/register`.

Section order and ids: Hero `#top`, At a glance (optional), Benefits `#benefits`, Featured `#featured`, How it works `#how-it-works`, Why choose us `#why`, FAQ `#faq`, Final CTA `#get-started`.

Backgrounds alternate: Hero (aurora-tinted `--bg` with ruler line art), Benefits `--bg`, Featured `--bg-subtle`, How `--bg`, Why `--bg-subtle`, FAQ `--bg`, Final CTA aurora band.

### 2.2 Section specs

**Hero** (`HomeHero`)
- Overline: "IELTS mock tests and practice".
- `h1` (display size): `settings.hero_title` else `site_name`. Do not append marketing text. (Fallback headline when both missing: "IELTS mock tests and practice".)
- Sub (`--fs-h4`, `--text-muted`, max 56ch): `settings.hero_subtitle` else `site_tagline` else the fixed line "Choose a package by number of tests or by time, and practice when it suits you."
- CTAs: primary `Button size="lg" to="/packages"` "Explore packages"; secondary `Button size="lg" variant="secondary"` "Learn more" (anchor to `#benefits`; smooth scroll, instant under reduced motion; sets focus to the Benefits `h2` via `tabIndex=-1` after scroll).
- Trust microcopy under CTAs (only facts): "Prices shown include any applicable taxes." only if `tax_rate` is null AND decision #3 stands; otherwise omit. Default: omit. Reserve a slot, render nothing.
- Hero art (`BandScaleArt`, section 2.3) right/below the text.

**At a glance** (`GlanceStrip`, optional, real data only)
- Source: the packages query already fetched for Featured plus one cheap count: `GET /api/v1/packages?per_page=1` returns `meta.total` (active packages). Items: "Active packages" = `meta.total`. A second item "Package types" = count of distinct `type` among a `per_page=50` fetch is allowed only if that fetch is already cached from the Packages page; otherwise skip it (no extra request).
- Rules: render the strip only when at least one item has a real value greater than 0. With a single item the strip is a single centered chip. If the request fails, fewer than 1 item, or total is 0: omit the section entirely with no placeholder. No user counts, no tests-taken counts, no pass rates (no data source exists).
- Uses `Counter` (section 1.4). Item markup: `<dl>` with `<dt>` label ("Active packages") and `<dd>` Counter. Glass allowed for the desktop floating chips only (tokens rule), solid on mobile.
- This is deliberately modest. If PM prefers no numbers at all, delete the section; nothing else depends on it (open question 2).

**Benefits** (`#benefits`, `h2` "What you get")
- Overline "Benefits". Intro (one line): "Everything is sold as simple access, so you always know what you are buying."
- Four `BenefitCard`s (icon 24px in `--accent-soft` circle, `h3`, one sentence). Static copy (not data-driven; generic and honest per section 1.2):
  1. Icon `ListChecks`. Title: "Mock tests and practice in one place". Text: "Packages give you access to IELTS-style mock tests and practice, grouped by what you need."
  2. Icon `Layers`. Title: "Choose by tests or by time". Text: "Pick a set number of tests, a monthly or yearly plan, or a mix of both."
  3. Icon `Tag`. Title: "Clear pricing". Text: "Each package shows its price, any discount, and exactly what is included."
  4. Icon `CalendarClock`. Title: "Access that fits your schedule". Text: "Packages without a time limit stay available until you use them. Plans run for the period shown."
  (Benefit 4 text is worded to match DECISIONS #5: quantity packages without duration never expire; hybrids may end with their duration.)
- Layout: 1 col (mobile), 2 col (tablet), 4 col (desktop). `Reveal` stagger.
- A ruler divider (decorative SVG, ticks every 0.5, bold on whole numbers) sits above the section at desktop.

**Featured packages** (`#featured`, `h2` "Featured packages")
- Data: `GET /api/v1/packages?featured=1&per_page=3&sort=display_order` via existing `usePackages`. Currency from each `price.currency`.
- Cards: `PackageCard` in purchase-disabled mode while `FEATURES.cartEnabled` is false (section 3.7). Featured cards carry the "Recommended" badge and gradient edge already.
- Desktop: 3 columns; featured card scale 1.0 (no 1.03 scale; avoids layout shift and overflow). Tablet: 2 columns and the 3rd wraps. Mobile: vertical stack of up to 3 (no carousel; a carousel hides content and adds a11y burden, overriding the earlier guideline).
- Below: link-button "View all packages" (`Button variant="secondary" to="/packages"`), always shown when at least one card shown.
- States: loading = 3 `Skeleton variant="card"` in a `SkeletonRegion` label "Loading featured packages"; empty (0 featured) = hide the entire section (no heading, no message), and also drop the "Featured" nav in-page link; error = section stays with heading and an inline `ErrorState` + "Try again" (only this section).

**How it works** (`#how-it-works`, `h2` "How it works")
- Overline "Four steps". Ordered list `<ol>` (semantic), each step: number badge (score-chip style, tabular), `h3`, one sentence.
  1. "Create an account" / "Register with your email so your purchases stay in one place."
  2. "Select a package" / "Compare packages and choose the one that fits how you practice."
  3. "Pay" / "Check out and pay. Your order shows its payment status at every step."
  4. "Access" / "Once payment is confirmed, your package is activated on your account."
- Do not name payment methods (undecided; Phase 1 is manual/test, see DECISIONS #9). Do not promise instant activation.
- Layout: mobile vertical stepper with a left ruler line; tablet 2x2; desktop 4 horizontal steps joined by a ruler line with ticks, number badges sitting on the line. The connecting line is `aria-hidden` decoration.
- Reveal: each step staggered; the line draws via `stroke-dashoffset` 600ms on first reveal (reduced motion: fully drawn).

**Why choose us** (`#why`, `h2` "Why choose us")
- Desktop: two columns; left sticky heading + one paragraph, right 2x2 grid (4 items; the earlier "2x3" is dropped because there are 4 honest points). Mobile: one column list.
- Points (static, factual, no claims we cannot back):
  1. "Transparent pricing" / "Original price, discount and final price are shown on every package."
  2. "Flexible package types" / "Quantity, monthly, yearly and hybrid packages are all available, as listed in the catalog."
  3. "Your purchases in one place" / "Orders, payments and active packages are kept together in your account." (Account area is Sprint 3: mark as FE-conditional; if S3 slips, hide this item.)
  4. "Support when you need it" / "Questions about a package or an order? Contact us." Link "Contact us" to `/contact`.
- Left paragraph: "We sell access to IELTS-style mock tests and practice. We keep the buying process simple and the details visible."

**FAQ** (`#faq`, `h2` "Frequently asked questions")
- Source: `settings.faq` (array). Expected item shape `{ "question": string, "answer": string }` (open question 3 for BE to confirm). Skip items missing either field. Answers are plain text; split on blank lines into paragraphs; no HTML.
- If the array is empty or missing: omit the whole FAQ section and its JSON-LD. No hard-coded FAQ (it would require inventing policies).
- Component `Accordion` (`items`, `allowMultiple=false`): each item is a heading (`h3`) containing a `<button aria-expanded aria-controls>`; panel `role="region" aria-labelledby`. Enter/Space toggles; Up/Down/Home/End move between headers (APG, optional but implement); one open at a time; first item closed by default. Chevron rotates 200ms; panel height animates via `grid-template-rows: 0fr to 1fr` 220ms; reduced motion: instant.
- Desktop two columns (heading left sticky, accordion right); mobile single column.
- Add a link under the list only if `contact_email` or the Contact page exists: "Still have a question? Contact us" (Contact page always exists, so always shown).

**Final CTA** (`#get-started`)
- Aurora panel (`--grad-aurora`, white text, `--r-xl`, centered, padding 48 / 64 / 80px). Text on gradient at least 24px bold for the `h2` per tokens rule; the sub text sits on the dark side of the gradient (left 60%).
- `h2`: "Find the package that fits your practice". Sub: "Compare quantity, monthly, yearly and hybrid packages side by side."
- CTAs: primary white-fill button "Explore packages" (token override on this surface: bg `#FFFFFF`, text `--primary`... use the light-theme primary value `#2B2F8F` literal in both themes because the band is always dark; document as a scoped component rule `.cta-band .btn--on-aurora`), secondary ghost-on-aurora "Create account" (`to="/register"`, hidden when the user is logged in; when logged in show nothing for the second button).
- Contrast: white on `#1B1F6B` to `#3A32C8` passes; keep all text within the left 70% where the gradient is at most `#3A32C8` (per tokens note).

### 2.3 Band Scale hero art (`BandScaleArt`)

Concept: a calm "score report" paper stack with a 0 to 9 band ruler. Pure inline SVG + CSS, about 4 KB, no JS beyond the play/pause observer.

Composition (viewBox 480x420, scales with width; `aria-hidden`):
1. Back card: rounded rect offset 24px right/16px down, `--bg-subtle` fill, `--border` stroke (paper stack layer 3).
2. Middle card: offset 12px/8px, `--surface`, `--border`.
3. Front card ("score report preview", `--surface`, `--shadow-lg`, `--r-xl`):
   - Header row: a small ruler glyph and a pill "Illustrative preview" (real text, `--fs-xs`, `--text-muted`). The pill is the honesty label and is the only text; keep it `aria-hidden` with the whole art but it is visible so sighted users are not misled.
   - Four skill bars labelled with the four IELTS sections "Listening", "Reading", "Writing", "Speaking" (these are the exam's sections, a fact, not a feature claim). Each bar is a rounded track (`--bg-subtle`) with a fill (`--accent`, one fill is `--primary`); fills are fixed illustrative widths (e.g. 78%, 64%, 52%, 70%) and carry NO numbers.
   - Band ruler below: horizontal line with ticks every 0.5 (short) and whole numbers 0 to 9 (long ticks with tiny numerals 0..9 in `--text-faint`, `--fs-xs`). A marker (diamond, `--accent`) sits on the ruler at an arbitrary position and has no label.
4. Floating chips (desktop only, glass allowed): a "Reading" mini chip top-left and a ruler-tick chip bottom-right (decorative shapes, no numbers). Hidden below 1024px.

Animation (CSS, ambient, 8s loops, `ease-inout`, transform/opacity only):
- Back/middle cards drift: translate +-6px and +-3px in opposite phases.
- Skill bar fills grow from 0 to their width once on first view (600ms, staggered 100ms), then idle.
- Ruler marker slides gently between two ticks (translateX up to 24px, 8s alternate).
- Floating chips bob +-4px, 6s.
- Pause when hero is off-screen or tab hidden. Reduced motion: no keyframes; bars at final width; marker static.

Layout: desktop art column 5/12, offset down 24px, max-width 480px; tablet art centered below text, max 420px; mobile art below CTAs at 100% of container width up to 360px. The art must not push CTAs below the fold on 375x667: on mobile the order is overline, h1, sub, CTAs, art.
Hero background: faint full-width ruler line art (SVG `background-image` data URI is NOT allowed due to CSP uncertainty; use inline SVG element) at 8% opacity behind the text, aria-hidden.
Performance: art is part of the initial HTML bundle (no lazy) because it is above the fold, but keep under 6 KB gzipped; LCP is the `h1` text.

### 2.4 Wireframes

375 (mobile)
```
+-----------------------------+
| [ruler] Name         [t] [=]|  header 56
+-----------------------------+
| IELTS MOCK TESTS AND PRACTICE
| Hero title (display, left)  |
| Sub paragraph               |
| [   Explore packages      ] |
| [   Learn more            ] |
|  +-----------------------+  |
|  |  paper stack art      |  |
|  |  bars + band ruler    |  |
|  +-----------------------+  |
+-----------------------------+
| (At a glance: 1 chip, opt.) |
| BENEFITS  h2                |
| [icon] title / text  x4     |
+-----------------------------+  bg-subtle
| FEATURED PACKAGES           |
| [PackageCard] x up to 3     |
| [ View all packages ]       |
+-----------------------------+
| HOW IT WORKS  (vertical)    |
| (1)--Create an account      |
| (2)--Select a package       |
| (3)--Pay                    |
| (4)--Access                 |
+-----------------------------+  bg-subtle
| WHY CHOOSE US  list x4      |
+-----------------------------+
| FAQ accordion (if settings) |
+-----------------------------+
| [aurora CTA, centered]      |
+-----------------------------+
| Footer                      |
```

768 (tablet)
```
| header                                            |
| overline / H1 / sub / [Explore] [Learn more]      |  (buttons inline, auto width)
|            [ art, centered, 420px ]               |
| Benefits: 2 x 2                                   |
| Featured: 2 cols (3rd card wraps, left)           |
| How it works: 2 x 2 steps                         |
| Why: heading on top, 2 x 2 grid                   |
| FAQ: single column                                |
| CTA band                                          |
```

1280 (desktop)
```
| [ruler] Name   Home Packages About Contact        [t t t] Log in [Register] |
|---------------------------------------------------------------------------|
| overline                                  |  +----------------------------+ |
| H1 display (7/12)                         |  | paper stack art (5/12)     | |
| sub                                       |  |  [chip]   bars   [chip]    | |
| [Explore packages] [Learn more]           |  +----------------------------+ |
|---------------------------------------------------------------------------|
| ---- ruler divider ----                                                    |
| BENEFITS  [card][card][card][card]                                         |
| FEATURED  [PackageCard][PackageCard][PackageCard]     [View all packages]  |
| HOW IT WORKS  (1)------(2)------(3)------(4) on one ruler line            |
| WHY (sticky left heading) | [item][item]                                   |
|                           | [item][item]                                   |
| FAQ  heading (left)       | accordion (right)                              |
| [==================== aurora CTA band =================================]   |
```

### 2.5 Home accessibility
- Landmark per section via `aria-labelledby` the `h2`. Hero `h1` only once.
- "Learn more" is an in-page link: a `<a href="#benefits">` styled as a button (works without JS). Focus moves to the target heading.
- How-it-works is an `<ol>`; the numbers are in the DOM text, not CSS counters alone.
- Counter and art: `aria-hidden` rules above. Accordion per APG. Final CTA white button contrast: `#2B2F8F` on `#FFFFFF` 11:1.
- Reduced motion: section 1.4 rules; verified manually and in the QA checklist.

---

## 3. Package listing (`/packages`)

### 3.1 Goals and flow
Let a visitor compare packages, narrow by type, validity and tests, search by text, and sort, with a shareable URL. Flow: arrive (from nav, Home, or a shared link), see all active packages sorted by recommended order, filter/search/sort, open a package.

### 3.2 URL query sync (exact params)

Params map 1:1 to `GET /api/v1/packages`; FE `PackageListParams` already exists.

| URL param | Values | UI control | Default (omitted in URL) |
|---|---|---|---|
| `q` | text, trimmed, max 100 chars | SearchField | empty |
| `type` | `TEST_QUANTITY` `MONTHLY` `YEARLY` `HYBRID` | Type radio group | none |
| `validity_unit` + `validity_value` | `DAY`/`MONTH`/`YEAR` + integer 1..65535, always together | Validity select (one control writes both) | none |
| `unlimited` | `1` (unlimited only) or `0` (limited only) | part of Tests control ("Unlimited" writes `unlimited=1`) | none |
| `tests_min`, `tests_max` | integers >= 0 | Tests control (exact N writes both equal to N) | none |
| `featured` | `1` | Switch "Recommended only" | none |
| `sort` | `display_order` `price_asc` `price_desc` `popularity` `newest` | Sort select | `display_order` |
| `page` | integer >= 1 | Pagination | `1` |

Rules:
- `per_page` is fixed to 12 (`PAGE_SIZE`) in the request, never in the URL.
- Omit params that equal default or empty; keep param order stable: `q, type, validity_unit, validity_value, unlimited, tests_min, tests_max, featured, sort, page` (stable URLs for sharing and caching).
- URL is the single source of truth: derive state from `useSearchParams`; the SearchField keeps a local input state and writes `q` after the 300ms debounce.
- History: typing in search uses `replace`; any other change uses `push` so Back undoes a filter. Any filter, search, or sort change deletes `page` (resets to 1). Pagination uses `push`.
- Sanitizing on read: unknown param values are dropped silently (not errors); `validity_unit` without a valid `validity_value` (or vice versa) is dropped; `unlimited=1` together with `tests_*` drops the tests range; `tests_min > tests_max` swaps; `q` truncated to 100. If sanitizing changed the URL, `replace` the cleaned URL. Because the API returns 422 on invalid values, FE must never send unsanitized values.
- A `page` larger than `meta.last_page` after a successful response: `replace` to `last_page`. If `last_page` is 0 (no results) drop `page`.
- Filtered/searched/sorted/page-2 URLs are `noindex,follow` with canonical `/packages` (section 9).

### 3.3 Filter option sources (no facets endpoint exists)
- Type: the four enum values are system constants (labels from `typeLabel`: "Quantity", "Monthly", "Yearly", "Hybrid"; in filter UI use the longer labels "Test quantity", "Monthly", "Yearly", "Hybrid"). A type with zero active packages is still shown but with the count if known (see below).
- Validity and Tests options: derived from an "options source" query = `GET /api/v1/packages?per_page=50` (no filters), cached with a long `staleTime` (5 min) under its own query key. Build distinct sets:
  - Validity options: unique `validity` `{value, unit}` pairs (excluding null), sorted by approximate length (DAY < MONTH < YEAR then value). Labels: "1 month", "3 months", "1 year" (singular/plural). The select also has "Any validity" (value `""`) and, if any package has `validity: null`, no option for it (API has no "no expiry" filter, so do not offer one).
  - Tests options: unique `tests_total` values among non-unlimited packages, ascending, labelled "5 tests", "20 tests"; plus "Unlimited" if any package is unlimited; plus "Any number".
- If the options-source query fails or is pending: type group still works; validity and tests controls render disabled with hint "Options are loading" / on error hide those two controls (filters via URL still apply). Never invent option values.
- If the catalog has more than 50 active packages the derived lists may be incomplete: noted as risk (open question 4: ask BE for `GET /api/v1/packages/filters`).
- Per-option result counts are NOT shown (no API support).
- An option that is currently selected via URL but missing from the derived set is still shown as the selected option (so shared URLs round-trip).

### 3.4 Layout per breakpoint

Page header: `h1` "IELTS Packages", intro line under it `--text-muted`: "Compare mock test packages by number of tests, time, or both." Result count (live region) right of header on desktop, under it on mobile: "{total} packages" / "1 package"; with filters active: "{total} packages match your filters"; searching: `{total} results for "{q}"`.

Toolbar (`PackageToolbar`): Search + Sort + (mobile) Filters button.

375 (mobile < 640)
```
IELTS Packages (h1)
Compare mock test packages by ...
[ (search icon) Search packages.. (x) ]   role="search"
[ Filters (2) ]        [ Sort: Recommended v ]   <- two 50% buttons, 44px
 chips: [Monthly x] [1 month x]  [Clear filters]   (wrap, only when active)
 12 packages match your filters                     (aria-live polite)
 [PackageCard] (1 column, density="compact")
 ...
 [ Load more ]  Showing 12 of 30      (see 3.6)
```
Filters button opens a bottom-sheet `Modal` (size lg, sheet below 640): title "Filters"; body groups; sticky footer: [Show {n} results] primary (closes) and [Reset] secondary. Changes inside the sheet are DRAFT state, applied only on "Show results"; the count in the button updates by debounced request (`per_page=1` request with draft params, only the `meta.total` is used; while loading shows "Show results"). Esc/backdrop/close discards the draft. Sort stays outside as a native `<select>` (touch friendly).

768 (tablet 640 to 1023)
```
IELTS Packages                                        12 packages
[ Search ...................... ] [ Sort: Recommended v ]
[ Type v ] [ Validity v ] [ Tests v ] [ Recommended only (switch) ] [Clear filters]
 chips (active)
 [Card] [Card]        <- 2 columns
 [Card] [Card]
 Pagination (numbered, with prev/next)
```
Tablet filter controls are native selects (Type, Validity, Tests) in a wrapping row; each applies immediately. No sheet.

1280 (desktop >= 1024)
```
IELTS Packages                                  Sort: [Recommended v]
Compare ...                                     [ Search ............ ]
+----------------+  12 packages            chips (active) [Clear filters]
| FILTERS        |  [Card] [Card] [Card]
| (sticky aside, |  [Card] [Card] [Card]
|  260px, top =  |  [Card] [Card] [Card]
|  header+16)    |  Pagination (numbered)
| Type (radio)   |
| Validity (sel) |
| Tests (radio)  |
| Recommended    |
|  only (switch) |
| [Clear filters]|
+----------------+
```
Grid: 1 column (<640), 2 (640 to 1023), 3 (>=1024; at 1024 to 1279 with the 260px aside use 2 columns, 3 from 1280). Container 1200. Filters apply immediately on desktop.

### 3.5 Components (FE, `frontend/src/features/packages/`)

| Component | Props | Notes |
|---|---|---|
| `PackagesPage` | none | Reads URL, builds request, renders below |
| `usePackageFilters()` | returns `{ filters, setFilter(key, value), setMany(partial), clear(), activeCount, queryParams }` | Implements 3.2 incl. sanitize |
| `PackageToolbar` | `filters`, `onSearch`, `onSort`, `total?`, `onOpenFilters` | Search + sort (+ Filters button < 640) |
| `FilterPanel` | `filters`, `options`, `onChange`, `variant: 'aside'\|'row'\|'sheet'`, `disabledGroups?` | Renders groups for each layout |
| `FilterChips` | `filters`, `options`, `onRemove(key)`, `onClear` | Chip = `<button>` with label and X, `aria-label="Remove filter: Monthly"`; wrapped in `<ul>` |
| `PackageGrid` | `items`, `loading`, `purchaseEnabled` | `<ul aria-label="Packages">`, `grid-auto-rows: 1fr` |
| `Pagination` | `page`, `pageCount`, `onChange`, `mode: 'numbers'\|'loadmore'` | See 3.6 |
| `ResultCount` | `total`, `filtered`, `q`, `loading` | Visible text plus `aria-live="polite"` region |

Filter groups:
- Type: `RadioGroup` legend "Type": "All types" (value ""), "Test quantity", "Monthly", "Yearly", "Hybrid".
- Validity: `Select` label "Validity", options "Any validity" plus derived.
- Tests: `RadioGroup` legend "Number of tests": "Any number", each derived "N tests", "Unlimited" (desktop/sheet); native `Select` on tablet row.
- Recommended: `Switch` label "Recommended only" (writes `featured=1`).
- Search: `SearchField` label "Search packages" (visible on desktop/tablet; on mobile label is visually hidden but present; placeholder "Search by name or description").
- Sort: `Select` label "Sort by": "Recommended" (`display_order`), "Most popular" (`popularity`), "Price: low to high" (`price_asc`), "Price: high to low" (`price_desc`), "Newest" (`newest`).

### 3.6 Pagination
- Server pagination, 12 per page, `meta.last_page`.
- >= 640px: `<nav aria-label="Pagination">` with Previous, page numbers (`aria-current="page"`, window: first, last, current +-1, ellipsis as non-interactive `<span aria-hidden>` "..."), Next. On change: push URL, scroll to top of the results region (instant under reduced motion, smooth otherwise), move focus to the results heading (`h2` visually hidden "Results", `tabIndex=-1`), and announce "Page {n} of {m}" via polite region.
- < 640px: "Load more" appends the next page (accumulate pages in memory via `useInfiniteQuery`; URL `page` reflects the highest loaded page for sharing; reload loads pages 1..N is NOT done: reload shows page N only, with a "Show earlier packages" button above when N > 1; simpler acceptable alternative: numbered pager on mobile too (FE may choose, spec prefers Load more per components.md DataTable convention). Text "Showing {loaded} of {total}". Button loading state while fetching; focus stays on the button; after load, move focus to the first newly added card's heading.
- Hide pagination entirely when `last_page <= 1`.

### 3.7 PackageCard changes (shared, used by Home, Listing, Detail related)

Adapter note: the current `PackageCard` takes the legacy `PackagePublic` shape via `toCardPackage`. Keep that adapter; additionally FE must stop using the legacy `type` keys fallback: unknown/API types render `entitlement_summary` (current behavior, fine).

New props:
- `purchaseEnabled?: boolean` (default `false` until S4; pages pass `FEATURES.cartEnabled`).
- `density?: 'comfortable'|'compact'` (compact on < 640: hides the benefits list beyond 3 and trims padding to `--space-4`).
- `highlight?: boolean` (alias of featured visual; `featured` remains from data).

Behavior when `purchaseEnabled=false` (Sprint 2 to 3):
- Actions area contains ONE primary `Button to=detailHref` labelled "View details" (full width). No "Buy now", no "Add to cart", no separate "View details" text link, no toast.
- Reason: a visible Buy button that only shows an apology toast is a dead-end interaction.
When `purchaseEnabled=true` (S4): current behavior: "Buy now", "Add to cart" / "In cart", "View details" link. Buy now = add to cart then `/checkout`; a guest is sent to `/login?next=/checkout` (cart persists per DECISIONS #11).

Recommended highlight: featured cards show badge "Recommended" (already) plus gradient border; they keep their sorted position (never pinned). Both badge and border are non-color-only signals (badge text).

Price group: unchanged. Validity text: use API-native text "Valid for 1 month" / "No expiry" (current `entitlementSummary`), not day counts.

### 3.8 States
- Loading (initial): toolbar renders immediately and is interactive; grid shows 6 skeleton cards (3 on mobile) in a `SkeletonRegion` label "Loading packages". Skeleton card height equals card min-height (CLS).
- Refetch (filter change): keep previous data visible dimmed (`opacity .6`, `aria-busy="true"` on the grid) using `placeholderData: keepPreviousData`; result count shows "Updating results..." (polite). No skeleton flash for refetch.
- Empty with filters/search: `EmptyState` title "No packages match your filters", description "Try removing a filter or searching a different term.", action `Button variant="secondary"` "Clear filters" (clears all params including `q`; focus moves to the search field).
- Empty, no filters (catalog empty): title "No packages available yet", description "Check back soon.", no action. Toolbar and filter panel are hidden in this case.
- Error: `QueryError` inline in the results region: "Something went wrong" / "We couldn't load this content. Check your connection and try again." / [Try again]. Filters and search stay interactive and preserved. 422 (should never happen after sanitizing): treat as error, plus `console` log via the API layer; offer "Clear filters".
- Options-source error: hide Validity and Tests controls only (3.3).
- Offline: the `ErrorState` offline variant text.
- Search no-result echo: `No results for "{q}"` is part of the empty-state description: "No packages match "{q}". Try a different term." when `q` is the only active filter.

### 3.9 Accessibility
- Search wrapped in `<form role="search" aria-label="Search packages">`; Enter submits immediately (bypasses debounce); Esc clears.
- Filter groups are `fieldset`/`legend`; aside is `<aside aria-label="Filters">`; on mobile the Filters button has `aria-haspopup="dialog"` and text "Filters (2)" where 2 = active count (also in accessible name: "Filters, 2 active").
- Chips are buttons in a list; removing a chip announces "Filter removed: Monthly" via the polite region and returns focus to the chip list heading (or the next chip).
- Result count live region (polite, atomic) updates after each completed fetch (not while loading) "{n} packages found".
- Sort select has a visible label. Sticky aside never covers focused elements (`scroll-padding-top`).
- Cards: `ul > li > article`; heading level `h3` under an `h2` "Results" (visually hidden).

### 3.10 Responsive checks
No horizontal overflow at 320px: toolbar buttons wrap; chips wrap; long package names wrap (`overflow-wrap:anywhere`); grid uses `minmax(min(100%, 300px), 1fr)` (existing `pkg-grid`).

---

## 4. Package detail (`/packages/:slug`)

### 4.1 Goals and flow
Give all information needed to decide: what it is, price, what is included, limits, validity rules, questions, alternatives. Flow: from listing/Home/shared link, read, then purchase (Sprint 4) or go back / pick a related package. Draft/inactive/archived slugs return 404 from the API.

### 4.2 Data mapping (`GET /api/v1/packages/{slug}`)
| UI | Field |
|---|---|
| Type badge | `type` via `typeLabel` |
| Recommended badge | `is_featured` |
| `h1` | `name` |
| Lead | `short_description` |
| Fact chips | tests: `unlimited_tests` ? "Unlimited tests" : `tests_total` "{n} tests"; validity: `validity` ? "Valid for 1 month" : "No expiry"; type label |
| Price block | `price`, `original_price`, `discount_percent` |
| About this package | `description` (plain text, `white-space: pre-line`; no HTML) |
| What is included | `features[]` (`label`; items with `is_highlight` render bold and sort first, order otherwise preserved) |
| Usage restrictions | `usage_restrictions` |
| Validity conditions | derived (4.4), not a stored field |
| FAQ | package-level FAQ not in API: show the site `settings.faq` ONLY if present, same Accordion, heading "Frequently asked questions". Otherwise omit (open question 5) |
| Related | `related[]` (up to 3, same type) |
| Quantity limit note | `max_quantity_per_order` when quantity package and not null: "You can buy up to {n} per order." (shown only in S4+, when `purchaseEnabled`) |

Every section renders only when its data is non-empty. Order of sections: Hero, Benefits ("What is included"), About, Usage restrictions, Validity conditions, FAQ, Related.

### 4.3 Layout per breakpoint

375
```
Packages > {Name}                        (breadcrumb, truncates with ellipsis on 1 line; full name in h1)
[Quantity] [Recommended]
H1 name
Lead paragraph
[ 20 tests ] [ Valid for 1 month ] ...   (fact chips wrap)
+---------------------------------+
| $59.00  was $79.00  [-25%]      |   price card (id=price-block)
| Price includes applicable taxes |   (only if tax_rate is null: omit if unsure; see 4.5)
| [ View details unavailable.. ]  |   purchase area (4.6)
+---------------------------------+
What is included  (check list)
About this package
Usage restrictions   (Alert tone="info", title "Usage restrictions")
Validity conditions
FAQ (settings, optional)
Related packages  (stack, compact cards, up to 3)
=== sticky bottom bar: price + [action] (after price card leaves viewport) ===
```
Sticky bar: appears via IntersectionObserver on `#price-block` (bar visible when the price block is NOT intersecting and the page is scrolled past it). Fixed bottom, solid `--surface`, top border, padding-bottom `env(safe-area-inset-bottom)`, height 64px, shows "$59.00" and the same action as the price card. Adds `padding-bottom: 80px` to the page so it never covers the footer links. Hidden when a modal is open. Never glass.

768
```
Breadcrumb
[badges]  H1                             +----------------------+
Lead                                     | price card (sticky)  |
fact chips                               +----------------------+
Included | About (single column, max 68ch)
Restrictions, Validity, FAQ
Related: 2 columns (3rd wraps)
```
At tablet the price card sits in the right column (4/8) only if width >= 768; two-column grid `1fr 300px`, sticky `top: calc(var(--header-h) + 16px)`. The mobile sticky bar is not used from 640px.

1280
```
Breadcrumb
+--------------------------------------------+  +-------------------+
| [badges] H1                                 |  | PURCHASE CARD     |
| Lead                                        |  | price, was, -25%  |
| fact chips                                  |  | fact list         |
| What is included (2 cols if > 6 items)      |  | [action]          |
| About this package                          |  | Refund policy link|
| Usage restrictions (Alert)                  |  | (sticky, top 88px)|
| Validity conditions                         |  +-------------------+
| FAQ                                         |
+--------------------------------------------+
| Related packages: 3 cards in a row                                  |
```
Grid 12 col: content 8, purchase card 4 (gap 32px). Container 1200.

### 4.4 Validity conditions block (`ValidityConditions`)
Built only from API fields and DECISIONS; plain list under `h2` "Validity conditions". Each line appears only when applicable:
- `validity` present: "Access runs for {value} {unit(s)}, counted from the date your package is activated." (DECISIONS: expiry computed from activation; the "activated" wording avoids promising a date.)
- `validity` null and not unlimited: "This package has no expiry date. Tests stay available until you use them."
- `tests_total` and `validity` both present and `expires_with_duration`: "Access ends when all tests are used or the validity period ends, whichever comes first." (DECISIONS #5)
- `tests_total` and `validity` and `expires_with_duration` false: "Unused tests stay available after the validity period ends." Per decision 5 the flag only controls ending with duration; if false the interpretation is not fully specified. Show this line ONLY after the business confirms (open question 6); until then render nothing for this case.
- `unlimited_tests` true: "Unlimited tests during the validity period." (only when `validity` present).
- Stacking line (all packages): omit until approved copy exists (DECISIONS #6 is internal). Not shown.
- If no line applies the section is hidden.

### 4.5 Price block (`PriceBlock`, props: `pkg`, `variant: 'card'|'bar'`)
- Amount at `--fs-price`, tabular, Plus Jakarta 800; original price `<s>` with visually hidden "Original price "; discount `Badge tone="success"` "-25%" with hidden "Discount: ". Group `role="group"` `aria-label="Price: $59.00, was $79.00"`. Currency formatting by `formatMoney`.
- Tax note: DECISIONS #3 says prices are tax-inclusive. Line under price: "Tax included." only when `tax_rate` is null in settings is NOT a valid trigger (null means off). Decision: show nothing about tax in Sprint 2 (open question 7).
- Savings line (optional, computed): "You save $20.00" = original minus price (both from the API) when `original_price` > `price`.

### 4.6 Purchase area (`PurchasePanel`) and Sprint 4 gating

Props: `pkg`, `variant: 'card'|'bar'`, `cartEnabled: boolean`.

When `cartEnabled === false` (Sprint 2 and 3):
- Render a primary-looking but disabled button: `Button aria-disabled="true"` (not native `disabled`, so the explanation is reachable), label "Add to cart", no click handler (click and Enter do nothing, no toast, no navigation, `aria-describedby` = id of the note below).
- Note text (`--fs-sm`, `--text-muted`, icon `Info`, visible always, not tooltip-only): "Online purchase is not open yet." plus link "Contact us about this package" to `/contact?subject=` (no pre-fill logic required; plain `/contact`).
- No "Buy now". No fake cart. No redirect.
- Sticky mobile bar shows price plus the same disabled "Add to cart" and no note (the note sits in the price card above, and the bar button has `aria-describedby` to it). If the price card is off-screen, the bar includes a short line "Not open for purchase yet" under the price at `--fs-xs` (>= 12px, `--text-muted`).
- Also render a secondary link "Back to all packages" under the button on desktop card.

When `cartEnabled === true` (S4, specified now so FE builds once):
- Primary `Button` "Buy now": adds item (qty 1) and navigates to `/checkout`; guests: navigate to `/login?next=%2Fcheckout` (cart is kept per DECISIONS #11).
- Secondary `Button` "Add to cart": adds item, success toast "Added to cart.", button becomes disabled "In cart" with check icon plus link "Go to cart".
- Quantity stepper only for `TEST_QUANTITY` where `max_quantity_per_order` > 1; hidden otherwise (DECISIONS #8).
- Loading state on both buttons while the mutation runs (`loading`); error toast "Could not add to cart. Try again."

### 4.7 States
- Loading: breadcrumb and `h1` skeleton, price card skeleton, 3 text skeletons (existing pattern, extend to the two-column layout).
- 404 (`isNotFound`): `ErrorState variant="404"` title "Package not found", message "This package doesn't exist or is no longer available.", actions [Browse packages]. Document title "Package not found | {site}". `<meta name="robots" content="noindex">`. HTTP 404 cannot be set in an SPA; flagged for S2-4.
- Error (network/5xx): `QueryError` with retry (page shell remains, breadcrumb "Packages" link available).
- Related empty: hide section. Related loading is covered by the main request (it is in the same response).
- Slug changes (navigating between related packages): scroll to top, move focus to `h1`, show skeleton only if not cached.

### 4.8 Related packages
`h2` "Related packages". Up to 3 `PackageCard`s (same component, `purchaseEnabled` from the flag, `density` compact on mobile). 1 column mobile, 2 tablet, 3 desktop.

### 4.9 Accessibility
- Breadcrumb `<nav aria-label="Breadcrumb"><ol>` last item `aria-current="page"` (not a link).
- Sticky bar: `role="region" aria-label="Purchase"` shown/hidden by CSS and `inert`/`hidden` when not visible so it is not a hidden tab stop. Does not obscure focus: page bottom padding plus `scroll-padding-bottom: 80px` on `html` while the bar is mounted.
- Disabled "Add to cart" uses `aria-disabled` plus `aria-describedby`; it IS focusable, and styled with `opacity .5; cursor: not-allowed`.
- Usage restrictions `Alert tone="info"` uses `role="status"` only if inserted dynamically; here static, so no role (the Alert component's default `role` for info is `status`: pass `role={undefined}` or render as a plain `section` with the Alert visual styling).
- Check icons `aria-hidden`; features are a real `<ul>`.

---

## 5. About (`/about`)

### 5.1 Goals
Explain who this is and what is sold, in a way that cannot be mistaken for a teaching service. Content is mostly static and generic; any admin-supplied text is added later (no settings key exists; do not invent one).

### 5.2 Structure and copy
`h1`: "About {site_name}". Lead: "{site_name} sells access to IELTS-style mock tests and practice, in packages you can compare and choose from."

1. Mission (`h2` "Our mission"): "To make IELTS mock test and practice access simple to find, compare and buy. We want you to know exactly what a package includes and what it costs before you pay." Layout: text left; right a ruler-themed decorative SVG (`aria-hidden`), hidden on mobile.
2. Values (`h2` "What we value"), 3 cards (`h3` + text):
   - "Clarity": "Plain descriptions, visible prices, and no hidden terms."
   - "Fairness": "The price you see is the price you pay for the package shown, with any discount clearly marked."
   - "Respect for your time": "Quantity, monthly, yearly and hybrid packages, so you can choose how you want to practice."
   (Avoid "Privacy" as a value unless the privacy page backs it; skip.)
3. Product scope (`h2` "What we provide"), two columns:
   - Column A, heading "What you can get": bullets: "Access to IELTS-style mock tests and practice, sold as packages."; "Packages by number of tests, by time (monthly or yearly), or both."; "An account to keep your purchases and active packages together."
   - Column B, heading "What we do not offer": bullets: "Courses, classes or lessons."; "Tutoring or teacher feedback."; "Booking for the official IELTS exam."
   Each column is a `Card`; Column B uses a neutral (not error) tone with an `X`-less style: a `Minus` icon in `--text-muted`, to avoid a negative feel.
   Note on features not yet live (Phase 2): copy says "mock tests and practice" generically; do not describe the test-taking interface.
4. Independence note (small, `--fs-sm`, `--text-muted`), only after business confirmation (open question 8): "{site_name} is an independent provider and is not affiliated with the owners of the IELTS exam." Render behind the constant `SHOW_AFFILIATION_NOTE = false` until confirmed.
5. CTA band (non-aurora, `--bg-subtle` card, left aligned): `h2` "Ready to look at the packages?" button "Explore packages", secondary link "Contact us".

### 5.3 Layout
375: stacked; Values cards 1 col; scope columns stacked. 768: Values 3 cols becomes 1 col? use 3 columns from 768 (short text) and scope 2 columns. 1280: Mission 7/12 text + 5/12 art; values 3 cols; scope 2 cols; CTA card full width.
```
375                      768                          1280
h1 / lead                h1 / lead                    h1 / lead
Mission text             Mission text                 Mission (7)  | art (5)
Value card               [Value][Value][Value]        [Value][Value][Value]
Value card               [ What you get | What not ]  [ What you get | What not ]
Value card               CTA card                     CTA card (wide)
What you get
What we do not offer
CTA card
```
### 5.4 States and a11y
No data fetching except `site_name` (fallback "IELTS Practice"). Loading of settings does not block render (use fallback name until loaded, avoid layout shift by reserving no space). Lists are real `<ul>`; icons `aria-hidden`. `Reveal` on cards.

---

## 6. Contact (`/contact`)

### 6.1 Goals and flow
Let a visitor send a message; show support details if configured. Flow: fill form, validate, send, see confirmation. Replace the current EmptyState-only page.

### 6.2 API (proposal, S2-2 to confirm: open question 9)
`POST /api/v1/contact` (roadmap writes `/api/contact`; prefix per DECISIONS #21 is `/api/v1`), JSON body `{ name, email, subject, message, website }`. 201 `{ "data": { "id": ..., "received": true } }` (or any 2xx; FE ignores the body). 422 error envelope maps `errors.{field}` to inline errors. 429 `rate_limited`. Needs `credentials: 'include'` and the CSRF cookie call like other writes.

### 6.3 Form fields (react-hook-form + zod, `ContactForm`)
Form `noValidate`, `aria-labelledby` h2 "Send us a message".

| Field | Component | Rules | Messages |
|---|---|---|---|
| `name` "Full name" (required) | `TextField autocomplete="name"` | trim, 2..100 | required: "Enter your full name." ; min: "Use at least 2 characters." ; max: "Use 100 characters or fewer." |
| `email` "Email address" (required) | `TextField type="email" autocomplete="email" inputmode="email"` | valid email, max 190 | required: "Enter your email address." ; invalid: "Enter a valid email address." |
| `subject` "Subject" (optional) | `TextField` | max 150 | max: "Use 150 characters or fewer." |
| `message` "Message" (required) | `Textarea` rows 6, `maxLength=2000`, counter "0/2000" | trim, 10..2000 | required: "Enter your message." ; min: "Use at least 10 characters." ; max: "Use 2000 characters or fewer." |
| `website` honeypot | `<input>` inside a wrapper `aria-hidden="true"`, `tabIndex=-1`, `autocomplete="off"`, visually off-screen (not `display:none`), label text "Leave this field empty" | must be empty | If filled the client still posts; server discards. UI shows normal success to the bot. |

Hint under Email: none. Hint under Message: none (counter only). The standard required label text " (required)" per components.md.
Validation: on blur, then on change after first error; invalid submit: focus the first invalid field and render `FormErrorSummary` ("Please fix the following" with links). Server 422: set each field error, re-focus first.
Submit button: "Send message" (`Button size="lg"`, full width on mobile, auto width from 640). Below the button: link text "By sending this message you agree to our [Privacy policy]." only if `/privacy` exists (it does); link opens same tab.
Do NOT pre-fill when logged in in Sprint 2 (auth is Sprint 3); allowed to prefill name/email from the session later (note for S3).

### 6.4 States
- Idle: empty form.
- Submitting: button `loading`, fields `readOnly` (not disabled so values stay readable), `aria-busy` on form; double submit prevented.
- Success: toast `toast.success("Message sent. We'll reply as soon as we can.")` AND the form is replaced by an inline confirmation panel (`role="status"`, focus moved to its heading, `tabIndex=-1`): icon `CheckCircle`, `h2` "Message sent", text "Thank you for contacting us. We'll reply as soon as we can.", button `variant="secondary"` "Send another message" (resets and returns focus to Name). No reply-time number is promised (no setting exists).
- Server/network error: toast `toast.error("Could not send your message. Check your connection and try again.")` AND inline `Alert tone="error"` at top of the form (same text), fields keep values, button re-enabled, focus on the alert.
- 422: field errors inline plus summary; no toast required (an error toast is optional and not shown for validation).
- 429: inline `Alert tone="error"` and toast "Too many messages. Please try again in a few minutes." If `Retry-After` header exists and is <= 3600: "Too many messages. Please try again in {n} minutes." (round up).
- Offline (`navigator.onLine === false`): same as network error but message "You appear to be offline."
- Leaving with unsaved text: no guard (low value); keep the draft in `sessionStorage` key `contact-draft` (name, email, subject, message) and restore on load; clear on success. If storage is blocked, skip silently.

### 6.5 Support information blocks (`ContactInfo`)
Each block renders only when its setting is a non-empty string; there are no placeholders and no invented hours or response times.
- Email: icon `Mail`, label "Email", `<a href="mailto:{contact_email}">`.
- Phone: icon `Phone`, label "Phone", `<a href="tel:{digits}">` (existing digit sanitization).
- Address: icon `MapPin`, label "Address", `white-space: pre-line`.
- Social: heading "Follow us" with icon links for configured `social_facebook|instagram|youtube|x` only; `aria-label="{Network} (opens in new tab)"`, `target="_blank" rel="noopener noreferrer"`.
- If none exist: the info column is omitted, and the form card is centered in `--container-narrow`. If settings are loading: 3 `Skeleton text` lines in the info column (does not block the form). If settings errored: omit info silently (form still works).
- Info blocks are `Card variant="default"` with `<dl>` pairs, copy buttons are not needed.

### 6.6 Layout
```
375                                  768                           1280
h1 Contact us                        h1 + intro                    h1 + intro
intro line                           [ form card (full width) ]    [ form card 7/12 | info 5/12 sticky ]
[ info card(s) ] (if any)            [ info cards in 2 columns ]
[ form card ]                        
```
Intro: "Questions about a package or your order? Send us a message." On mobile, info blocks come first only if they are at most 3 short items; to keep the form reachable the order on mobile is: h1, intro, form, info (form first). Final: mobile form first, info after.
Max form width 640px inside the card; fields are single column at all sizes (name and email may be 2 columns from 1024 in the 7/12 card).

### 6.7 Accessibility
Labels visible; errors associated (`aria-describedby`, `aria-invalid`); summary `role="alert"`; honeypot hidden from AT; success panel focus; counter announcements per components.md; `autocomplete` tokens; contact links have discernible text; phone/email links are text links (underlined in prose).

---

## 7. Legal pages (`/terms`, `/privacy`, `/refund`)

### 7.1 Layout (`LegalPage`, props: `title`, `intro?`, `sections: {id, heading, body: string[]}[]`, `updated?: string`)
- `.page.page--narrow` (720px), `h1` = title ("Terms of Service", "Privacy Policy", "Refund Policy"). Existing nav labels keep "Terms", "Privacy", "Refund policy"; page titles use the longer names.
- Notice at the top (`Alert tone="warning"`, `role` none (static), icon `AlertTriangle`): title "Draft for review" text "This page is a neutral draft and is to be reviewed by the business before it is relied on." Visible on all three pages while `LEGAL_REVIEWED=false`; after review the constant flips and the notice disappears.
- "Last updated" line: omit (no real date). When the business supplies a date, add `updated`.
- Table of contents: shown at >= 1024 as a sticky right rail (`nav aria-label="On this page"`, anchors to section ids); on mobile/tablet a collapsed `<details><summary>On this page</summary>` before the content. Only when sections >= 4 (all three pages qualify).
- Body: `.prose` (68ch, headings `h2` numbered in text "1. ..." typed in the heading string, paragraphs, lists). Headings have `id`s; focusable `scroll-margin-top` = header + 16px. Links underlined.
- Footer of page: "Questions about this page? Contact us." link to `/contact`.
- Data source: static content modules in `frontend/src/content/legal/{terms,privacy,refund}.ts` (typed `LegalDocument`). Not from settings in Sprint 2 (open question 10). Text is plain; no HTML injection.
- States: no loading/error (static). Print styles: hide header/footer/TOC (`@media print`), black on white.

### 7.2 Neutral draft content (to be reviewed by the business)
Copy for FE to put in the content modules. It states only what the product does per DECISIONS and avoids numbers, periods, jurisdictions, and company details that the business has not provided. `{site_name}` from settings.

**Terms of Service**
1. Introduction: "These terms describe how you may use {site_name} and buy packages from it. By creating an account or placing an order you agree to them."
2. The service: "{site_name} sells access to IELTS-style mock tests and practice in packages. We do not provide courses, classes or tutoring."
3. Accounts: "You are responsible for the accuracy of your account details and for keeping your password confidential. Tell us if you think your account has been used without permission."
4. Packages and access: "Each package page states what the package includes, its price, and any limits on tests or time. Access is activated on your account after payment is confirmed. Time-based access starts when the package is activated."
5. Prices and payment: "Prices are shown in the currency displayed on the site. An order is confirmed only when payment is confirmed."
6. Acceptable use: "Do not share your account, copy or redistribute test content, or use the service in a way that harms it or other users."
7. Changes to the service and these terms: "We may update packages, prices and these terms. Orders already placed keep the price and conditions shown at the time of purchase."
8. Liability: "The service is provided as described on the site. We do not guarantee any particular exam result."
9. Contact: "Use the contact page for questions about these terms."

**Privacy Policy**
1. Introduction: "This policy explains what personal information {site_name} collects and how it is used."
2. Information we collect: "Account details (name, email), order and payment records, and messages you send through the contact form. Technical data needed to run the site, such as a session cookie while you are logged in."
3. How we use it: "To create and manage your account, process orders and activate packages, respond to your messages, and keep the service secure."
4. Your preferences on this device: "Your theme choice (light, dark or system) is saved in your browser's local storage on your device."
5. Sharing: "We share information only with providers needed to operate the service, such as payment and email providers, or where the law requires it."
6. Retention: "We keep information for as long as needed for the purposes above and for legal and accounting needs."
7. Your rights: "You can ask to access, correct or delete your personal information, subject to legal requirements. Contact us to make a request."
8. Security: "We take reasonable measures to protect information, but no system is completely secure."
9. Changes and contact: "We may update this policy. Questions can be sent through the contact page."

**Refund Policy**
1. Overview: "This policy explains how cancellations and refunds work for packages bought on {site_name}."
2. Cancelling an unpaid order: "You can cancel your own order while its payment is still pending."
3. Refund requests: "Refunds for paid orders are decided and issued by our team. To ask for one, contact us with your order number."
4. Full refunds: "If a full refund is approved, the access granted by that order is removed."
5. Partial refunds and used tests: "If tests from the package have already been used, or a partial refund is requested, we review the request case by case."
6. How refunds are paid: "Approved refunds are returned using the method described when the refund is confirmed."
7. Contact: "Use the contact page for any question about a refund."
No refund period, percentage, or timeline is stated (not decided). Business must supply them (open question 11).

### 7.3 Wireframes
```
375                        768                        1280
h1                         h1                         h1                     | On this page
[Draft notice]             [Draft notice]             [Draft notice]         | 1. ...
<details>On this page      <details>On this page      1. Heading             | 2. ...
1. Heading                 1. Heading                 text (68ch)            | (sticky)
text                       text                       2. Heading
...                        ...                        ...
Contact link               Contact link               Contact link
```

### 7.4 Accessibility
Single `h1`, sections `h2`; TOC links are real anchors; notice not conveyed by color alone (icon and the words "Draft for review"); skip link still works; `scroll-margin-top` prevents header overlap.

---

## 8. Shared component list (new for Sprint 2)

| Component | Location | Props | States |
|---|---|---|---|
| `Section` | `components/layout/Section.tsx` | `tone`, `id`, `labelledBy`, `children` | n/a |
| `Reveal` | `components/motion/Reveal.tsx` | `as?`, `delay?`, `children` | hidden, in, reduced-motion |
| `Counter` | `components/motion/Counter.tsx` | `value`, `format?`, `duration?` | idle, running, done, reduced |
| `BandScaleArt` | `features/home/BandScaleArt.tsx` | `className?` | playing, paused, static |
| `BenefitCard` | `features/home/` | `icon`, `title`, `children` | default |
| `StepList` | `features/home/` | `steps: {title, text}[]` | default |
| `Accordion` | `components/ui/Accordion.tsx` | `items: {id, title, content}[]`, `allowMultiple?` | collapsed, expanded, focus |
| `Breadcrumb` | `components/ui/Breadcrumb.tsx` | `items: {label, to?}[]` | current |
| `PriceBlock`, `PurchasePanel`, `StickyPurchaseBar`, `ValidityConditions` | `features/packages/` | see section 4 | see section 4 |
| `PackageToolbar`, `FilterPanel`, `FilterChips`, `Pagination`, `ResultCount` | `features/packages/` | see section 3.5 | see 3.8 |
| `ContactForm`, `ContactInfo` | `features/contact/` | see section 6 | see 6.4, 6.5 |
| `LegalPage` | `pages/legal/LegalPage.tsx` | see 7.1 | static |
| `Seo` | `frontend/src/seo/Seo.tsx` | `title`, `description`, `canonical?`, `noindex?`, `ogImage?`, `jsonLd?: object[]` | n/a |

Reuse as-is: `Button`, `Card`, `Badge`, `ScoreChip`, `EmptyState`, `ErrorState`, `Skeleton`/`SkeletonRegion`, `Alert`, `Modal`, `Select`, `RadioGroup`, `Switch`, `SearchField`, `TextField`, `Textarea`, `useToast`, `QueryError`.

## 9. SEO

`Seo` writes `<title>`, meta description, canonical, robots, Open Graph (`og:title`, `og:description`, `og:type`, `og:url`, `og:image` only if `og_image` is configured), `twitter:card` = `summary_large_image` if an image exists else `summary`, and JSON-LD `<script type="application/ld+json">` (JSON.stringify, `<` escaped as `<`). Canonical = `{origin}{pathname}` with no query. Unique title and description per page (Sprint 2 acceptance). `{site}` = `site_name` (fallback "IELTS Practice"). Titles at most 60 chars, descriptions 70 to 160 chars (truncate at a word boundary with an ellipsis character).

| Page | Title template | Description template | Robots | JSON-LD |
|---|---|---|---|---|
| Home | `seo_title` else `{site}: {site_tagline}` else `{site}` | `seo_description` else `site_tagline` else "Compare IELTS mock test and practice packages by tests, time or both." | index | `Organization` (name, url, logo if set, `sameAs` = configured social URLs, `contactPoint` only if `contact_email` set), `WebSite` (name, url); `FAQPage` only when FAQ rendered |
| Packages | `IELTS Packages | {site}`; page > 1: `IELTS Packages, page {n} | {site}` | "Compare IELTS mock test packages by number of tests, monthly or yearly access, and price." | index only when no `q`/filter/sort params; otherwise `noindex,follow`; page > 1: `noindex,follow`; canonical always `/packages` | `ItemList` (first 12: `itemListElement` with `ListItem` position, `url`, `name`) and `BreadcrumbList` (Home > IELTS Packages) |
| Detail | `meta_title` else `{name} | IELTS Packages | {site}` | `meta_description` else `short_description` | index; 404/error: `noindex` | `Product` (name, description, `sku` = slug, `url`, `offers`: `Offer` with `price` as decimal string using the currency's minor-unit exponent via `Intl.NumberFormat(...).resolvedOptions`, `priceCurrency`, `availability` `https://schema.org/InStock`, `url`; `category` = type label). No `aggregateRating`, no `review`, no `brand` unless `site_name` exists (then `brand` Organization), and `BreadcrumbList` (Home > IELTS Packages > name) |
| About | `About | {site}` | "Learn what {site} offers: access to IELTS-style mock tests and practice in packages." | index | `AboutPage` + `BreadcrumbList` |
| Contact | `Contact | {site}` | "Questions about a package or an order? Send {site} a message." | index | `ContactPage` (and `Organization` contact details only when configured) |
| Terms | `Terms of Service | {site}` | "The terms for using {site} and buying packages." | `noindex,follow` while `LEGAL_REVIEWED=false`, then index | `WebPage` |
| Privacy | `Privacy Policy | {site}` | "How {site} collects and uses personal information." | same as Terms | `WebPage` |
| Refund | `Refund Policy | {site}` | "How cancellations and refunds work for {site} packages." | same as Terms | `WebPage` |
| 404 / not found | `Page not found | {site}` | none | `noindex` | none |

Notes: sitemap includes `/`, `/packages`, `/about`, `/contact`, each active package URL; legal pages added once reviewed. SPA risk (client-rendered meta) remains a flagged risk (DECISIONS #16): prerender only if the user asks. Heading hierarchy and server HTML status codes (404 for missing packages) cannot be guaranteed in a SPA.

## 10. Accessibility checklist (page-level, in addition to per-section notes)
- Axe: no serious/critical on all 8 routes in light and dark.
- Keyboard-only pass: skip link, header, filters, accordion, form, sticky bar, pagination. Focus never hidden under the sticky header or sticky bar.
- Contrast: gradient band and white-on-aurora rules from tokens.md; text on glass chips uses 80% surface tint.
- Reduced motion: no Reveal transforms, no counter tween, no hero keyframes, no smooth scroll, no accordion height tween.
- 320px: no horizontal scroll; 200% zoom reflows.
- Language `en`; links vs buttons semantics honored ("Learn more" is a link, "Clear filters" a button).
- Live regions: results count and pagination are polite; form errors are summarized with `role="alert"`.

## 11. Tokens

No new tokens are required. Scoped additions to record (also appended to `docs/design/tokens.md` section "Public pages additions"):
- `--section-pad-y: 48px` (mobile), `64px` (>= 640), `96px` (>= 1024).
- `--reveal-distance: 12px`, `--reveal-stagger: 60ms`, `--hero-loop: 8s`.
- `--sticky-bar-h: 64px`.
- `.btn--on-aurora` scoped rule: bg `#FFFFFF`, text `#2B2F8F`, hover bg `#EFEAFE`, used only on the aurora band in both themes.

## 12. Open questions

1. Phase 1 has no test-taking interface. Business to confirm public copy about "mock tests and practice" is acceptable now, or whether pages should say access to test content is delivered when it launches. This spec wording stays generic.
2. "At a glance" strip uses only `meta.total`. Keep, or drop the section entirely?
3. `settings.faq` item shape is not defined in `api-contract.md`. This spec assumes `[{question, answer}]`. BE (S2-2) to confirm or amend.
4. No facets endpoint: derived option lists come from `per_page=50`. Ask BE for `GET /api/v1/packages/filters` returning distinct validity pairs, test counts and per-type counts.
5. Per-package FAQ is not in the API (guidelines asked for it). This spec shows only the site-level FAQ on detail pages. Add `faq` to package detail later?
6. When `expires_with_duration` is false on a package with both tests and duration, what do users get after the period ends? Needed for the validity line.
7. Tax display: prices are tax-inclusive (decision 3) but no setting exists to state it. Add a setting or leave silent.
8. Affiliation disclaimer for the IELTS trademark: business/legal to confirm wording and whether to show it.
9. Contact endpoint path and shape (`/api/v1/contact` assumed) and whether a reply-time setting will exist.
10. Legal texts: stay as FE static content, or move to admin-editable settings (website_settings) in Sprint 5?
11. Refund policy needs the business's actual refund period, conditions and timeline; none stated here.
12. Mobile "Load more" versus numbered pagination: FE may choose numbered if infinite-query complexity is a risk; behavior remains URL-synced.
13. Legal pages are `noindex` until reviewed: confirm.
