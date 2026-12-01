# Design System

Defines visual foundations and reusable UI component specifications.

## Scope

- Design principles.
- Design tokens.
- Light and Dark themes.
- Typography.
- Color and spacing.
- Component guidelines.
- Interaction patterns.
- Responsive behavior.
- Accessibility.
- Platform adaptation.

Web and Mobile may have different rendering implementations while sharing design principles and tokens.

## Brand Assets and Placeholders

These are temporary placeholders. Replace them without code changes:

| Asset | Where | How to replace |
|---|---|---|
| Logo (public header, signed-in app shell sidebar, auth pages) | `frontend/public/brand/logo.svg` (placeholder 160×40, rendered 40px high, 32px below 1280px in the public header and below 1024px elsewhere) | Overwrite the file, keeping the name. The path is defined once as `DEFAULT_LOGO_SRC` in `frontend/src/layouts/siteInfo.ts`. A logo uploaded by an admin (Admin → Settings → Logo, public setting `logo_url`) takes precedence over the file. |
| Promotion strip (the info bar above the header) | `frontend/src/config/banner.ts` with the dummy promotion "Spring sale — 20% off all packages" and code `SPRING20` | Edit `BANNER = { text: { en, vi }, code?, href? }`. The text is HTML (no artwork), centred on the full-width brand gradient `--grad-aurora`; the optional code shows in a dashed chip. With an `href` the whole strip is a link; external links open in a new tab. Set `BANNER` to `null` to remove the strip. Shown at every width (smaller text below 640px, it wraps on phones). A periodic shine sweeps across it (off under reduced motion). |

Theme control: one press-to-cycle icon button (Light → Dark → Auto) in `frontend/src/theme/ThemeToggle.tsx`; the icon shows the current mode (sun, moon, half sun/half moon for Auto) and the accessible name states the next one. It has the same size and ghost style as the language button (36px, 44px on touch screens). It is used in the public header, in the auth page header and in the signed-in app shell (right rail mini header, or the compact bar below 1280px; see "Signed-in app shell (3-column)").

Public shell layout:

- **Info bar** (top, not sticky, scrolls away): only the promotion strip from `frontend/src/config/banner.ts`, full width with centred light text on `--grad-aurora` (a region named "Advertisement"). Omitted when `BANNER` is `null`.
- **Header** (sticky, 64px at every width, `--header-h`): logo on the left, the navigation tabs right after it, then on the right language, theme and Sign In / Sign Up (or the account menu when signed in). Below 1024px the tabs and Sign In / Sign Up move into the mobile menu and the menu button appears (logo, language, theme, menu button). Between 1024px and 1279px the logo (32px), tab padding, Home tab and action gaps are tightened so the Vietnamese labels fit on one row. The moved controls are light-on-dark in both themes: white ghost buttons with a translucent white hover, an outlined Sign In and a Sign Up filled with `--header-active-bg`. Tabs (`mainNav()` in `frontend/src/layouts/navItems.ts`): Home (a 56px icon tab, 48px between 1024px and 1279px), Library (drop-down: Listening, Reading, Writing, Speaking, Full test), Courses, Pricing (`/packages`), Contact. Signed-in users see Dashboard or Admin instead of Home. Entries without a page carry `comingSoon: true`: they are focusable but `aria-disabled`, do nothing, and say "Coming soon". When a page ships, give the entry a `to` and drop the flag. The mobile menu lists the same entries plus Sign In / Sign Up and the signed-in account links. The header is a dark band in both themes: tokens `--header-bg`, `--header-fg`, `--header-fg-muted`, `--header-active-bg` and `--header-border` in `frontend/src/styles/tokens.css` (AA contrast is checked in `tokens.contrast.test.ts`). Tabs are edge-to-edge rectangles as tall as the header; the active tab fills with `--header-active-bg`, and the white focus ring is drawn inset. The About page has no header tab; it is linked from the footer.
- **Wording:** the account buttons read "Sign In" and "Sign Up" in English (title case, a deliberate exception to sentence case) and "Đăng nhập" / "Đăng ký" in Vietnamese, on the header, the mobile menu and the auth pages. The language button shows a chevron that turns while its menu is open.
- **Overview hero slider** (`frontend/src/features/home/HeroSlider.tsx`): the guest home opens with a 4-slide horizontal slider (introduction, then AI feedback, flashcards and game practice marked "Coming soon") on a tinted band (`--hero-bg`). It follows the WAI-ARIA carousel pattern: hidden slides are `inert`; floating previous/next buttons sit at the left and right edges, dots at the bottom; arrow keys and swipe work. It slides automatically every 7s, and manual navigation restarts the timer. There is no Pause button (product decision). Instead, automatic sliding pauses while a mouse hovers it, while keyboard focus is inside it and while the tab is hidden, stops after a tap or swipe on a touch screen (until the overview page is opened again), and never runs under reduced motion. Each slide has an overline, a title, a subtitle and two buttons. On each slide change the badge, title and subtitle rise in from below in a short stagger; the buttons follow one after the other, rising slowly from 48px below while fading in from transparent (1100ms each, starting at 450ms and 700ms). While a slide is shown its art animates: the test sheet's bars grow, its timer hand turns, an answer is ticked and the sheet and band-score card float; the essay is scanned by a highlight with a blinking cursor, an AI chip with sparkles, comment bubbles popping in one by one and a floating band badge; the flashcard turns over once. All of it is off under reduced motion. Edit the slides in `frontend/src/features/home/heroSlides.ts` and the copy under `home.slides.*`; art is inline SVG in `features/home/slideArt/`. Coming-soon slides keep their badge and link only to existing pages; when a feature ships, set `comingSoon` to false and point the button at its page.
- **Overview page order** (`frontend/src/pages/OverviewPage.tsx`): hero slider, the four-step section ("How it works"), Latest IELTS tests, Flashcards and games, AI feedback, FAQ, contact panel. There is no featured-packages section. Section backgrounds alternate default / subtle (`Section` `tone`): How it works default, Latest IELTS tests subtle, Flashcards and games default, AI feedback subtle, FAQ default. In dark mode a subtle band also gets a 1px top and bottom border, because `--bg` and `--bg-subtle` are very close.
- **How it works step cards** (`HowItWorks` in `frontend/src/features/home/HomeSections.tsx`): four cards in an ordered list, two per row from 768px. Each card shows its number top-left and its title top-right, then the text on the left and an inline SVG illustration (`features/home/stepArt/`) on the right; on narrow cards (below about 400px of card width, for example phones and the two-per-row layout at 768px) the illustration stacks under the text. The section title is "4 steps to master IELTS with us" / "4 bước để chinh phục IELTS cùng chúng tôi", centred with no overline: the "4" sits in a tilted gradient badge, "IELTS" uses a two-tone gradient (the step tones), and a subtitle follows in the same style as the Latest IELTS tests subtitle (shared class `.section__tagline` in `components/layout/section.css`: centred muted text with a short accent line on each side). The copy is split into `home.steps.titleNumber/titleBefore/titleHighlight/titleAfter` so each language keeps its word order. The background is only a soft gradient: steps 1 and 3 use `--step-a-bg`/`--step-a-fg`, steps 2 and 4 use `--step-b-bg`/`--step-b-fg` (AA contrast checked in `tokens.contrast.test.ts`). Each card rises in when it scrolls into view, so on phones (one card per row) every card animates as the user reaches it; from 768px, where the cards usually enter together, a 150ms step per position keeps the order 1 to 4. Nothing moves under reduced motion.
- **Latest IELTS test cards** (`features/home/LatestTests.tsx`): the decorative cover uses only a large circle and a rotated square.
- **Flashcards and games panel** (`frontend/src/features/home/PlayLearn.tsx`, art in `features/home/playArt/`): a "Coming soon" panel for planned features. Centred split title with the shared gradient highlight `.section__hl` (`components/layout/section.css`, shared by the four-step, Latest IELTS tests and this panel titles), a "Coming soon" badge and a `.section__tagline` subtitle. A bento layout: Flashcards and Leaderboard cards (two columns from 1024px), then four game cards (Word Match, Spell It, Sentence Builder, Speed Quiz; 1, 2 or 4 columns), then Create account and Explore packages buttons (existing pages only). Each illustration is an inline SVG with CSS keyframe loops; they run only while the panel is in view (`data-in-view` from `useInView`) and never under reduced motion, where a meaningful static frame shows.
- **AI feedback panel** (`frontend/src/features/home/AiFeedback.tsx`, art in `features/home/aiArt/`): same heading treatment as the flashcards and games panel (split gradient title, "Coming soon" badge, `.section__tagline`, hidden "(coming soon)" on the two row headings via `home.soonSr`, loops gated by `data-in-view` and reduced motion), with two compact boxed cards (panel content capped at 960px) side by side from 1024px (Writing feedback and Speaking feedback: animated art, heading and short text, no checklist), then one full-width card below holding a numbered timeline (Submit, AI analyses, Get your report) whose connecting line draws in when the steps come into view (vertical below 768px). A note says scores are AI estimates, not official IELTS results. Error highlights use `--error`.
- **Entrance animations on the overview:** only the four-step cards rise in one by one. The other panels show their cards straight away; one-time art entrances start the first time the panel is in view (`data-seen`, `useSeenOnce` in `components/motion/useInView.ts`).
- **Overview "Latest IELTS tests"** (`frontend/src/features/home/LatestTests.tsx`, replaces the former Benefits section): the second band of the guest home, `#latest-tests`, which the intro slide's "Learn more" scrolls to. A centred `h2` whose highlighted words use `--accent-text` ("Latest **IELTS tests**" / "**Đề IELTS** mới nhất"; the copy is split into `titleBefore` / `titleHighlight` / `titleAfter` so each language keeps its word order), a subtitle with short accent lines either side, then four static sample test cards (4 columns from 1024px, 2 from 640px, 1 below). Each card is a link to `/packages` with a decorative token-drawn cover (`aria-hidden`: period pill, "IELTS", "Mock test", orb, tile, dot grid and wave in one of four tones mapped to `--primary`, `--accent`, `--info`, `--error`), an `h3` title and a meta row (skills, number of questions, minutes). No ratings or vote counts. Below them a bold uppercase "Explore the test library" pill on `--grad-aurora` with an arrow is Coming soon: focusable, `aria-disabled` (shown at full strength, not the faded shared disabled style), described by hidden "Coming soon" text, with a visible accent badge, and it does nothing. The section uses the default page background (no tint or decoration). Under `prefers-reduced-motion: no-preference` only, cards lift on hover while their cover shapes zoom slightly. Edit the cards in `frontend/src/features/home/latestTestsConfig.ts` and the copy under `home.latestTests.*`; when the test library ships, point the cards and the button at it and drop the Coming soon state.

## Signed-in app shell (3-column)

Replaces the former dashboard shell (top header, sidebar / icon rail, bottom tab bar). Used by both `/dashboard` (customer) and `/admin`.

**Layout**

- No top header. Admin keeps a warning-coloured top accent to distinguish the back office.
- From 1280px: left sidebar 264px | content (fluid) | right rail 320px.
- Sidebar and rail are sticky, full viewport height (`100dvh`), on `var(--surface)` with `var(--border)` separators. Use existing spacing (`--space-*`), radius (`--r-*`) and layering (`--z-*`) tokens.

**Left sidebar** (a single column, top to bottom)

- Logo (`Brand`) at the top.
- Navigation with two group headings, "My desk" and "Menu" (small uppercase muted label).
- Each tab shows a 20-24px lucide icon and a text label. The active tab uses the existing active / primary-tint styling.
- Customer tabs:
  - My desk: Dashboard, My schedule, Library.
  - Menu: Courses, Games, Flashcards, Learn with AI, Help, Settings.
- Library is a disclosure button (`aria-expanded`) with the sub-tabs Listening, Reading, Writing, Speaking and Full tests.
- Admin tabs (the existing admin pages):
  - My desk: Overview, Users, Orders, Payments.
  - Menu: Packages, Coupons, Messages, FAQ, Settings, Audit.
- **Coming soon tabs** (no page yet) follow the public header convention: focusable, `aria-disabled`, they do not navigate, they are shown muted, and they carry a "Coming soon" hint (tooltip / `title` plus visually hidden text).
- **Overflow:** when the tabs do not fit the viewport height, the trailing items are hidden and a "More" / "Xem thêm" item appears. Hover, focus, click or Enter opens a popover menu listing the hidden tabs. The menu supports arrow keys, and Esc closes it and returns focus to "More".
- **User panel** (pinned to the bottom):
  - Avatar, then the name with the plan badge beside it. The badge shows the active package name, "No package" when there is none, or "Admin" for admins.
  - A kebab icon button on the right opens a context menu: Profile, Browse packages, Admin / Customer area switch, Log out.

**Right rail** (`<aside>`)

- Mini header at the top: language switcher and theme toggle.
- Body slot for per-tab content. It is not designed yet and stays empty for now.
- Mini footer at the bottom in small muted text: About, Contact, Terms, Privacy and Refund policy links, then "© year site name".

**Responsive**

- 1024-1279px: the rail is hidden. A compact bar at the top of the content column holds language and theme, and the mini footer moves to the bottom of the content column.
- Below 1024px: the sidebar becomes an off-canvas drawer, opened by a menu button in the compact bar.
  - Opening moves focus into the drawer and makes the background `inert`.
  - Esc, a backdrop click or a navigation closes it, and focus returns to the menu button.
  - The slide animation is off under `prefers-reduced-motion`.
- The bottom tab bar is removed at every width.

**Accessibility**

- Landmarks: one `<nav>` for the sidebar, `<aside>` for the rail, `<main id="main">` for the content.
- Focus is visible on every tab, the disclosure, "More", the kebab button and the menu items.
- Menus (More, kebab) use menu-button semantics; the Library disclosure uses `aria-expanded` and `aria-controls`.
- Check that every label fits in both languages at 264px (for example "Học với AI", "Xem thêm"); long names in the user panel are truncated, with the full name in `title`.

## Contact panel and Zalo button

- **Contact panel** (`frontend/src/features/home/ContactCta.tsx`): the last overview section, "Get advice today" / "Liên hệ tư vấn ngay hôm nay", on the normal alternating background (subtle, after the default FAQ). The title block sits at the top like other panels but left-aligned (split title with `.section__hl`, plain muted subtitle without accent lines). Below it the form card and, to its right from 1024px (after it on smaller screens), a "Contact us" card (`features/contact/ContactInfo.tsx`, shared with the contact page: contact email and social icons, no phone). The form card holds: name, email, "Phone number (optional)" with at least 8 digits and no hint text, message, Cloudflare Turnstile robot check; compact widget when narrower than 300px), posting to `POST /api/v1/contact` with a fixed subject so admins can tell the source. See ADR-011.
- **Zalo button** (`frontend/src/layouts/ZaloButton.tsx`): a fixed 56px button at the bottom right of every public page, `--zalo` blue, linking to `https://zalo.me/<digits of the site phone>`. It is hidden when no phone is set in Admin → Settings, wobbles with a pulse ring every few seconds (paused on hover and focus, none under reduced motion), sits below the header, menus, dialogs and toasts, hides while the mobile menu is open and moves above the package sticky buy bar on phones. Its accessible name includes "(opens in new tab)".
- **Site phone:** never displayed on pages (footer, contact page and contact panel show no phone; user decision 2026-11-30). It is used only to build the Zalo button link.
- **Footer first column** (`frontend/src/layouts/Footer.tsx`): the header logo (`Brand`, links to `/`), the optional tagline, the contact email (`mailto:` with a mail icon), the address if set, then Facebook, TikTok and YouTube icons (shared `components/ui/SocialIcons.tsx`, also used by the contact card). The icons are not links yet (`<span role="img">`, not focusable); wire them to the `social_*` settings when URLs exist. The bottom row holds only the copyright line.
- **Auth pages** (`frontend/src/layouts/AuthLayout.tsx`: sign in, sign up, forgot and reset password, verify email): a transparent full-width header (no background, no divider) with the logo on the left and the language and theme buttons on the right, then the form card centred (520px). Sign up has two steps: first only the email, the Sign Up button and the Google/Facebook buttons; a valid email opens the full form (email prefilled, focus on the name, the Google/Facebook buttons below instead of a Back link; no Terms/Privacy links under the terms checkbox, they stay in the page footer links). The single email field of step 1 has no "(required)" marker (it keeps `aria-required`) with the Terms and Privacy links below. No decorative side panel.
- **Social sign-in** (`frontend/src/features/auth/SocialSignIn.tsx`): on sign in and sign up, under the form, an "or" divider and "Continue with Google" / "Continue with Facebook" link buttons with the brand marks. Both buttons are always shown; a provider without OAuth credentials answers with `?social_error=unavailable`. (`social_providers` in the public settings still drives the profile Connected accounts card.) `?social_error=` codes show a localised alert that removes the parameter. Profile has a "Connected accounts" card (`features/account/profile/ConnectedAccountsCard.tsx`).
