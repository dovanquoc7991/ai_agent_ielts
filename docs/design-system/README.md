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

Exam player UI specification (Phase 2, DRAFT): [EXAM_PLAYER_UI_SPEC.md](EXAM_PLAYER_UI_SPEC.md).

## Brand Assets and Placeholders

These are temporary placeholders. Replace them without code changes:

| Asset | Where | How to replace |
|---|---|---|
| Logo (public header, signed-in app shell sidebar, auth pages, exam header) | `frontend/public/brand/ttr-logo-full.png` (light theme), `ttr-logo-full-dark.png` (dark theme: white wordmark), `ttr-logo-mark.png` (square TTR mark, collapsed dashboard sidebar); rendered 40px high, 32px below 1280px in the public header and below 1024px elsewhere. Favicon: `ttr-favicon.ico`, `ttr-favicon-512.png` (also the desktop-notification icon), `ttr-apple-touch-icon.png`, linked in `frontend/index.html`. | High-resolution masters (transparent PNG, ~4× the source) are in `docs/design-system/brand/`; the served copies are 160px high, 256-colour PNGs. Overwrite the files, keeping the names. The paths are defined once as `DEFAULT_LOGO` in `frontend/src/layouts/siteInfo.ts`; `Brand` picks the version by theme and sidebar state (the exam header always uses the light logo). A logo uploaded by an admin (Admin → Settings → Logo, public setting `logo_url`) takes precedence over all versions and is shown as is (cropped to a square in the collapsed sidebar). |
| Promotion strip (the info bar above the header) | `frontend/src/config/banner.ts` with the dummy promotion "Spring sale — 20% off all packages" and code `SPRING20` | Edit `BANNER = { text: { en, vi }, code?, href? }`. The text is HTML (no artwork), centred on the full-width brand gradient `--grad-aurora`; the optional code shows in a dashed chip. With an `href` the whole strip is a link; external links open in a new tab. Set `BANNER` to `null` to remove the strip. Shown at every width (smaller text below 640px, it wraps on phones). A periodic shine sweeps across it (off under reduced motion). |

Theme control: one press-to-cycle icon button (Light → Dark → Auto) in `frontend/src/theme/ThemeToggle.tsx`; the icon shows the current mode (sun, moon, half sun/half moon for Auto) and the accessible name states the next one. It has the same size and ghost style as the language button (36px, 44px on touch screens). It is used in the public header, in the auth page header and in the signed-in app shell (the mini footer: in the right rail, or at the bottom of the content column on phones; see "Signed-in app shell (3-column)").

Public shell layout:

- **Info bar** (top, not sticky, scrolls away): only the promotion strip from `frontend/src/config/banner.ts`, full width with centred light text on `--grad-aurora` (a region named "Advertisement"). Omitted when `BANNER` is `null`.
- **Header** (sticky, 64px at every width, `--header-h`): logo on the left, the navigation tabs right after it, then on the right language, theme and Sign In / Sign Up (or the account menu when signed in). Below 1024px the tabs and Sign In / Sign Up move into the mobile menu and the menu button appears (logo, language, theme, menu button). Between 1024px and 1279px the logo (32px), tab padding, Home tab and action gaps are tightened so the Vietnamese labels fit on one row. The moved controls are light-on-dark in both themes: white ghost buttons with a translucent white hover, an outlined Sign In and a Sign Up filled with `--header-active-bg`. Tabs (`mainNav()` in `frontend/src/layouts/navItems.ts`): Home (a 56px icon tab, 48px between 1024px and 1279px), Library (drop-down: Listening, Reading, Writing, Speaking, Full test), Courses, Pricing (`/packages`), Contact. Signed-in users see Dashboard or Admin instead of Home. Entries without a page carry `comingSoon: true`: they are focusable but `aria-disabled`, do nothing, and say "Coming soon". When a page ships, give the entry a `to` and drop the flag. The mobile menu lists the same entries plus Sign In / Sign Up and the signed-in account links. The header is a dark band in both themes: tokens `--header-bg`, `--header-fg`, `--header-fg-muted`, `--header-active-bg` and `--header-border` in `frontend/src/styles/tokens.css` (AA contrast is checked in `tokens.contrast.test.ts`). Tabs are edge-to-edge rectangles as tall as the header; the active tab fills with `--header-active-bg`, and the white focus ring is drawn inset. The About page has no header tab; it is linked from the footer.
- **Wording:** the account buttons read "Sign In" and "Sign Up" in English (title case, a deliberate exception to sentence case) and "Đăng nhập" / "Đăng ký" in Vietnamese, on the header, the mobile menu and the auth dialog. The language button shows a chevron that turns while its menu is open.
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
- Desktops and tablets have three columns: left sidebar | content (fluid) | right rail. From 1280px the sidebar is 264px and the rail 320px; narrower widths use 72px icon bars (see **Responsive**).
- Sidebar and rail are sticky, full viewport height (`100dvh`), on `var(--surface)` with `var(--border)` separators. Use existing spacing (`--space-*`), radius (`--r-*`) and layering (`--z-*`) tokens.

**Left sidebar** (a single column, top to bottom)

- Logo (`Brand`) at the top.
- Navigation is one flat list with no group headings or submenus. Each tab shows a 20px decorative lucide line icon and a text label; the active tab uses the existing active / primary-tint styling. (Fluent Emoji were tried on the sidebar and reverted at the user's request on 2026-12-01; emoji stay on the Dashboard home only.)
- Tab icons, customer: Home `House`, My schedule `CalendarDays`, Learn `GraduationCap`, Library `Library`, Practice `Gamepad2`, Progress `ChartNoAxesColumnIncreasing`, Help `HelpCircle`, Settings `Settings`.
- Tab icons, admin: Overview `LayoutDashboard`, Users `Users`, Orders `Receipt`, Payments `CreditCard`, Packages `Package`, Coupons `Ticket`, Messages `Inbox`, FAQ `HelpCircle`, Settings `Settings`, Audit `ScrollText`.
- Customer tabs: Home, My schedule, Learn, Library, Practice, Progress, Help, Settings. Library and Practice are single tabs; their former submenu entries are not shown in the sidebar.
- Admin tabs (the existing admin pages):
  - Overview, Users, Orders, Payments, Packages, Coupons, Messages, FAQ, Settings, Audit.
- **Coming soon tabs** (no page yet) follow the public header convention: focusable, `aria-disabled`, they do not navigate, they are shown muted, and they carry a "Coming soon" hint (tooltip / `title` plus visually hidden text).
- **Overflow:** when the tabs do not fit the viewport height, the trailing items are hidden and a "More" / "Xem thêm" item appears. Hover, focus, click or Enter opens a popover menu listing the hidden tabs. The menu supports arrow keys, and Esc closes it and returns focus to "More".
- **User panel** (pinned to the bottom):
  - Avatar, then the name with the plan badge beside it. The badge shows the active package name, "No package" when there is none, or "Admin" for admins.
  - A kebab icon button on the right opens a context menu: Profile, Browse packages, Admin / Customer area switch, Log out.

**Right rail** (`<aside>`)

- Mini header at the top: the collapse toggle (from 1280px), then for learners the study streak and hearts, then notifications.
- On the learner Home page, show the "Today's goal" card with a daily-minute progress ring and a seven-day study chart. Use the learner's configured daily goal and study progress; the dashed chart line marks that goal. The collapsed rail exposes the card through a ring dock item and popover.
- Other pages keep their existing page-specific rail widgets; the Home goal card does not appear on Progress, where the dedicated progress goal widget remains.
- Mini footer at the bottom in small muted text: About, Contact, Payment methods and Refund policy links, "© year site name", then language and theme. A slim rail keeps only language and theme.

**Responsive**

- The sidebar and the rail can each be collapsed to an icon bar by the user where there is room for the full column (sidebar from 1024px, rail from 1280px).
- 1024-1279px: the rail is always an icon bar; its widgets open in popovers. The footer links and copyright move to the bottom of the content column.
- Tablets (744-1023px wide and at least 600px high): as 1024-1279px, and the sidebar is always an icon bar too.
- Phones (below 744px, or below 1024px wide and under 600px high, such as a landscape phone): the sidebar becomes an off-canvas drawer. A compact bar at the top of the content column holds the menu button, the logo (held upright: the square TTR mark only; in landscape: the full logo; an uploaded logo is cropped to a square when upright), then for learners the streak and hearts, and notifications. The mini footer, with language and theme, is at the bottom of the content column. The streak and hearts panels are bottom sheets here: a tap opens one over a dimmed backdrop; the X button, the backdrop or Esc closes it. Notifications open the same way as a full-height sheet that lists the whole feed and scrolls (no "Show N more").
  - Opening moves focus into the drawer and makes the background `inert`.
  - Esc, a backdrop click or a navigation closes it, and focus returns to the menu button.
  - The slide animation is off under `prefers-reduced-motion`.
- The bottom tab bar is removed at every width.

**Accessibility**

- Landmarks: one `<nav>` for the sidebar, `<aside>` for the rail, `<main id="main">` for the content.
- Focus is visible on every tab, the disclosure, "More", the kebab button and the menu items.
- Menus (More, kebab) use menu-button semantics; the Library disclosure uses `aria-expanded` and `aria-controls`.
- Check that every label fits in both languages at 264px (for example "Học với AI", "Xem thêm"); long names in the user panel are truncated, with the full name in `title`.

## Dashboard home (customer)

The `/dashboard` content column inside the signed-in shell. A casual, friendly feel (in the spirit of Duolingo, but original: no third-party brand assets) comes from emoji, rounded shapes and colour, not from new components. Recent transactions are no longer on the dashboard.

**Icons**

- Fluent Emoji Flat SVGs (Microsoft, MIT), vendored in `frontend/src/assets/fluent-emoji/` and rendered by `components/ui/Emoji.tsx` as an `<img>`. Decorative by default (`alt=""`, `aria-hidden`); pass a label only when the emoji is the sole carrier of meaning.
- Used for dashboard blocks and legacy emoji avatars only (the sidebar uses lucide line icons; see "Auth dialog and onboarding wizard").
- Sizes: block headers 24-28px, list rows 20px.
- Attribution: "Icons: Fluent Emoji © Microsoft Corporation, MIT"; full licence text in `THIRD_PARTY_NOTICES.md`.

**Cards and shared rules**

- Every block is an existing Card. Default cards use `--surface` (white in light mode), `--border`, `--r-lg` (hero `--r-xl`) and `--shadow-sm`; feature-specific cards may override the fill, such as Today. Padding is `--space-5`/`--space-6`, with `--space-6` between blocks. Block title: header emoji + `h2` at `--fs-h4`.
- Blocks still on sample data carry a small neutral tag "Sample data" / "Dữ liệu mẫu" (`--neutral-soft` background, `--text-muted`, `--fs-xs`, `--r-full`) next to the title.
- Coming soon blocks use the existing Coming soon badge and do not navigate.
- Band deltas show sign and arrow as text (for example "+0.5 ↑"), coloured `--success` / `--error`; never colour alone.
- AI scores are marked "*estimate, not official IELTS" wherever they appear.

**Blocks (top to bottom)**

1. **Greeting hero:** date (`--text-muted`, `--fs-sm`) and "Chào {firstName}" / "Hi {firstName}" (`--fs-h2`); the user's name uses `--accent-text`. When an unfinished test exists, ask whether to continue it and link the primary arrow CTA directly to that attempt; otherwise introduce the test library and link there. Course progress is not currently available to this card. The hero no longer shows a "Coming soon" badge. Illustration on the right: the product owner's student illustration (`frontend/src/assets/dashboard/hero-student-640.webp`, decorative `<img alt="">`), anchored to the bottom edge. Background echoes its palette: a `--info-soft` → `--surface` → `--accent-soft` wash, a `--surface` halo behind the illustration, a purple (`--accent`) chat-bubble shape, a dashed `--info` flight path and yellow circles (`--dh-sun` #f6b928, illustration-only colour). Dark mode uses the same tokens; yellow shapes are stronger there. Below ~560px the illustration and the busy shapes (bubble, path) hide.
2. **Today card:** in light mode, the card uses a pale warm-peach fill with a subtle light shape in the upper-right, dark warm title, and white rounded task rows. The top-right completion count is muted, unboxed text. Completed task labels fade without a strike-through; incomplete check indicators are softer than completed ones. The card displays live tasks only: daily study-time goal, due vocabulary review, upcoming personal study sessions and scheduled tests/courses in priority order, up to three tasks total; system events are excluded. New-vocabulary learning fills remaining slots. A schedule item counts as complete after its end time. Rows use a check indicator, task name, and a progress value or action link.
3. **Row: Goal | Package.**
   - Goal 🎯: radial gauge of current band against the target band, plus exam countdown (days).
   - Package 💎 (real data from `/account/overview`): donut of tests remaining / total, or a full "Unlimited" ring; expiry date; "View packages" / "Renew". Empty state: short text + "Browse packages".
4. **Continue learning:** rows of skill emoji (20px), test name, progress bar (track `--neutral-soft`, fill `--primary`), "Continue" button.
5. **Skills:** shares a two-column row with Recent results on wide content and stacks above it on narrow content. The light card uses a pale blue fill with a subtle light shape and four horizontal average-band meters. Each meter shows the real all-time average on a 0–9 scale; missing averages display localized "No data" / "Chưa có". There is no goal marker or target feature. The card has no title icon and links to Progress. Dark mode uses the shared card surface and raised meter tracks; loading and errors use the shared states.
6. **Recent results:** shares the Skills row and uses a soft pink card (`#FBE9EF`) with a subtle light shape, three white rounded result rows, clear test titles and relative dates, and a band pill. The header's "See all" action links to `/dashboard/progress`. The card uses the three most recent submitted or expired attempts from the shared progress summary; missing bands display a dash. Loading, error/retry, and empty states are localized. Practice bands retain the estimate disclaimer.
7. **Library:** a soft lavender card titled "Library · latest", with up to three newest tests from the student exam catalog. Each tile reuses the Library gradient cover treatment and watermark, uses the test thumbnail when available, and shows the live title, server-provided "New" status, test mode and duration. Up to two courses with the nearest future session appear as compact side-by-side tiles. "View library" opens `/dashboard/library`; tests and courses load and retry independently.
8. **Vocabulary:** a soft mint card titled "Vocabulary · new decks", with the three newest system decks. Each tile uses a topic-based icon with the same gradient cover treatment and watermark as Library, and shows the live title, CEFR level and word count. The card requests `sort=newest` so pagination cannot hide newer system decks; the API's default deck order remains unchanged. A single white summary row shows total words and mastered/learning/new counts; learning combines the API's LEARNING and REVIEWING states. With no saved words, the same summary remains visible with zero counts. The review action shows the due-today count and switches to learning new words when nothing is due. "View word bank" opens `/dashboard/vocabulary`; deck and account data load independently with localized loading, error/retry and empty states.
9. **Band progress:** line chart of overall band over 3 months with a selectable skill (segmented control or select from existing form controls).
10. **Row: AI feedback ✨ | Recommended 💡** (Recommended is Coming soon, non-navigating).
11. **Courses in progress 🎓:** Coming soon.

**Charts (Recharts)**

- Colours come from tokens only, read from CSS variables so themes switch (no hex in components). Suggested mapping until chart tokens exist: overall `--primary`, Listening `--info`, Reading `--success`, Writing `--accent`, Speaking `--warning`, target band / grid `--border-strong` / `--border`, axis text `--text-muted`.
- Each chart has a visually hidden text summary (values and trend). Tooltips are a bonus: all data is also present as text, so nothing depends on hover or keyboard tooltips.
- Animation is off under `prefers-reduced-motion`.
- Donut / ring centres show the key value as real text (for example "7 / 10").

**Responsive**

- Rows of two collapse to one column when the content width is below ~720px (use a container query on the content column, since the sidebar and rail change the available width).
- Hero: illustration and busy shapes hide under ~560px; CTA stays full-width on phones.
- Charts keep a fixed min height and scale horizontally; the radar keeps a square aspect.

**States and i18n**

- Loading: skeletons per card (existing shimmer, `--shimmer`). Error on the Package and Today cards: inline message + retry; other blocks may use sample data.
- Test every title, chip and CTA in Vietnamese (longer, for example "Tiếp tục học", "Ôn tập ngay"); titles wrap, buttons do not truncate.

## Auth dialog and onboarding wizard

Sign in, sign up and forgot password open as one dialog over the current page; after sign up, onboarding continues in the same dialog. Reset password and verify email stay pages (`AuthLayout`).

**Opening and URL**

- Driven by `?auth=login|register|forgot` on the current URL; closing removes the parameter and the page underneath keeps its state and scroll.
- The old `/login`, `/register` and `/forgot-password` URLs open the dialog over the home page (keeping `next` and `social_error`).
- Header Sign In / Sign Up, the mobile menu and in-page sign-in prompts set the parameter instead of navigating.

**Container**

- Existing `Modal` (`components/ui/Modal.tsx`), `size="md"` (max 640px, `--r-xl`, `--surface`, `--shadow-lg`, `--scrim` backdrop). Below 640px it is the existing bottom sheet (handle, sticky full-width footer buttons, safe-area padding). No new container.
- Reduced motion: the existing 100ms fade only; step changes swap content without a slide.

**Header row**

- Left: back-arrow icon button (lucide `ArrowLeft` 20px, ghost, 40px target, `aria-label` "Back" / "Quay lại") on every step after the first of a flow; absent on the first step. Back keeps entered values.
- Title (`h2`, existing `.modal__title`, `--fs-h3`): centred when no back arrow is shown, otherwise right after the arrow. Pick one alignment in implementation and keep it for every step.
- Right: close (X) icon button with a translated label ("Close" / "Đóng"), hidden on non-dismissible steps.
- Under the header on onboarding steps only: "Step x of 5" / "Bước x / 5" text (`--fs-sm`, `--text-muted`) plus decorative dots (`aria-hidden`; done/current `--accent`, upcoming `--neutral-soft`). The text carries the meaning.

**Auth steps (dismissible: X, Esc and backdrop close)**

- **Login:** email, password (`PasswordField`), "Remember me" checkbox and the "Forgot password?" link button on one row (wrap in Vietnamese), primary "Sign In", then `SocialSignIn` ("or" divider, Google / Facebook), then "No account? Sign Up" switching to Register step 1 (no back arrow: it is a flow switch, not a step back).
- **Forgot:** reached from Login (back arrow returns to Login). Email + primary "Send reset link"; on success the same step shows the sent confirmation (lucide `MailCheck` icon, email echoed, "Back to sign in" button). Reset itself happens on the reset-password page from the email link.
- **Register 1:** email (no "(required)" marker, keeps `aria-required`), primary "Sign Up", `SocialSignIn`, "Have an account? Sign In".
- **Register 2:** back arrow to step 1; email shown read-only, name (focused), password + `PasswordStrength`, confirm password, terms `Checkbox`; primary "Create account".
- Errors: existing `FormFeedback` / `FormErrorSummary`, inline field errors, throttle messages and `SocialErrorAlert` as on the former pages.

**Onboarding steps (non-dismissible)**

- Start right after a successful sign up; `dismissible={false}`: Esc and backdrop do nothing and the X is not rendered (not merely disabled). Back arrow from step 2 on.
- 1 **Name:** the name the website should call the user (`TextField`, prefilled from sign up).
- 2 **Avatar and about you:** choose one of ten bundled portrait images or upload a personal photo; date of birth (native `<input type="date">` through `TextField`; age 10-100, error "Enter a date of birth for an age between 10 and 100"); optional gender as segmented choices Male / Female / Other / Prefer not to say. The ten portrait tiles are radios with translated labels, at least 56px, and a 2px `--accent` ring + `--accent-soft` fill + check when selected (not colour alone). A photo upload accepts PNG/JPEG, 64-2048px per side, up to 2 MB. Preview the selected avatar at 64px with the user's name. Uploaded images are private, sanitized and accessible only to their owner.
- 3 **Why IELTS:** text-only choice cards (one answer) Study abroad / Immigration / Work / School or graduation / Other; do not show decorative icons on these choices.
- 4 **Current level:** Beginner / about 4.0-5.0 / about 5.5-6.5 / 7.0+.
- 5 **Target:** target band 4.0-9.0 in 0.5 steps as a chip grid (11 chips, radio group; 4 columns on phones, 6 from 640px); exam date (native date, today or later) or checkbox "Not booked yet" / "Chưa đăng ký thi", which disables and clears the date.
- Footer: primary "Continue" / "Tiếp tục", "Finish" / "Hoàn tất" on step 5 (loading state while saving). Finishing closes the dialog and lands on the safe `next` target when the flow started with one (for example Buy now → sign up → onboarding → checkout), otherwise `/dashboard`. Step 1 also has a secondary "Sign out" link so a user on a shared device or the wrong account can leave the required survey.

**Choice styling (casual, consistent with the dashboard home)**

- All onboarding pickers (gender, avatar, goal, level, band) are native radios in a `fieldset` with a `legend` (the `RadioGroup` semantics), arrow keys move within a group. Visually: rounded cards (`--r-lg`; segmented choices and band chips `--r-full`), `--surface` with `--border`, hover `--border-strong`, selected `--accent-soft` fill + `--accent` border + `--accent-text` label + check icon. Focus uses the shared `--focus-ring`.
- One shared choice style for all of them (a `RadioGroup` visual variant is preferred over a new component).
- Buttons: the same flat `--r-full` pills as the dashboard home (weight 700, no shadow or lift).
- Emoji are decorative (`alt=""`) wherever a text label is present.

**Validation, focus and announcements**

- Validate on Continue; errors inline under the field (existing `field__error`), focus the first invalid field. Optional fields never block.
- On every step change, focus moves to the step heading (`tabIndex={-1}`, as `modal__title` already allows), and a polite live region announces "Step x of 5: {title}" (auth steps: the title only).
- Keyboard: Tab order header (back, close) → fields → footer; Esc only on dismissible steps.

**Avatar component**

- `Avatar` shows a selected portrait image, an authenticated private photo, or a legacy emoji avatar when present; initials otherwise. It stays decorative (`aria-hidden`) and is used in the sidebar user panel, account menu and wizard preview.

**Responsive, theme and i18n**

- Desktop/tablet: centred 640px dialog, body scrolls inside `max-height: 90dvh`. Below 640px: bottom sheet; footer buttons full-width and sticky; choice cards one per row (goal, level) or 2 columns (gender).
- Dark mode: the same tokens (`--accent-soft` is dark violet, `--accent-text` light); check selected-state contrast and portrait tiles on `--neutral-soft`.
- Vietnamese is longer ("Quên mật khẩu?", "Ghi nhớ đăng nhập", "Không muốn trả lời", "Du học"): titles and card labels wrap, buttons never truncate, segmented choices wrap to two rows rather than shrink text. UI language does not change the content of the answers stored.

**Open questions**

- Resolved (2026-12-01): `Modal` has `onBack`/`backLabel`, a translated close label and `showClose={false}` for onboarding; an interrupted survey reopens on the next visit (answers are saved only on Finish); Google/Facebook sign-ups also do onboarding (name prefilled); `Avatar` has a 64px size.

## About page

- **About page** (`frontend/src/pages/AboutPage.tsx`): localized English and Vietnamese content for the mission, four values, five learner resources and call to action; no decorative illustration.

## Contact panel and Zalo button

- **Contact panel** (`frontend/src/features/home/ContactCta.tsx`): the last overview section, "Get advice today" / "Liên hệ tư vấn ngay hôm nay", on the normal alternating background (subtle, after the default FAQ). The title block sits at the top like other panels but left-aligned (split title with `.section__hl`, plain muted subtitle without accent lines). Below it the form card and, to its right from 1024px (after it on smaller screens), a "Contact us" card (`features/contact/ContactInfo.tsx`, shared with the contact page: contact email and social icons, no phone). The form card holds: name, email, "Phone number (optional)" with at least 8 digits and no hint text, message, Cloudflare Turnstile robot check; compact widget when narrower than 300px), posting to `POST /api/v1/contact` with a fixed subject so admins can tell the source. See ADR-011.
- **Zalo button** (`frontend/src/layouts/ZaloButton.tsx`): a fixed 56px image button using `frontend/public/brand/zalo-chat-icon.png` with a transparent background at the bottom right of every public page, linking to `https://zalo.me/<digits of the site phone>`. It is hidden when no phone is set in Admin → Settings, shakes periodically unless reduced motion is enabled, stops shaking on hover or focus, sits below the header, menus, dialogs and toasts, hides while the mobile menu is open and moves above the package sticky buy bar on phones. Its accessible name includes "(opens in new tab)".
- **Site phone:** never displayed on pages (footer, contact page and contact panel show no phone; user decision 2026-11-30). It is used only to build the Zalo button link.
- **Footer first column** (`frontend/src/layouts/Footer.tsx`): the header logo (`Brand`, links to `/`), the optional tagline, the contact email (`mailto:` with a mail icon), the address if set, then Facebook, TikTok and YouTube icons (shared `components/ui/SocialIcons.tsx`, also used by the contact card). The icons are not links yet (`<span role="img">`, not focusable); wire them to the `social_*` settings when URLs exist. The bottom row holds only the copyright line.
- **Auth pages** (`frontend/src/layouts/AuthLayout.tsx`): only reset password and verify email remain pages. Sign in, sign up and forgot password are now steps of the auth dialog (see "Auth dialog and onboarding wizard"); their former page layout (520px card, two-step sign up) is superseded by that section. The remaining pages keep a transparent full-width header (no background, no divider) with the logo on the left and the language and theme buttons on the right, then the form card centred (520px), with the Terms and Privacy links below. No decorative side panel.
- **Social sign-in** (`frontend/src/features/auth/SocialSignIn.tsx`): on the sign in and sign up dialog steps, under the form, an "or" divider and "Continue with Google" / "Continue with Facebook" link buttons with the brand marks. Both buttons are always shown; a provider without OAuth credentials answers with `?social_error=unavailable`. (`social_providers` in the public settings still drives the profile Connected accounts card.) `?social_error=` codes show a localised alert that removes the parameter. Profile has a "Connected accounts" card (`features/account/profile/ConnectedAccountsCard.tsx`).
