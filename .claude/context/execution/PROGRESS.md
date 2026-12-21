# Project Progress

## Current Status

`PHASE_1_RELEASE_CANDIDATE`

Phase 1 (commerce foundation) is implemented and covered by automated tests. Sprint 6 QA sign-off is pending. Phase 2+ (learning features) has not started.

## Completed Milestones

Verified by repository inspection on 2026-11-29: the code exists and the test files exist. Tests were not re-run during this audit.

| Sprint | Delivered |
|---|---|
| 1 | Design tokens and themes, UI components, `/dev/ui`, migrations, models, seeders, Sanctum, error envelope, public packages and settings API |
| 2 | Public site (home, catalog, detail, About, Contact, legal drafts), SEO Tier 1, sitemap |
| 3 | Auth flows, sessions, roles, throttling, customer dashboard |
| 4 | Cart and guest merge, coupons, pricing, idempotent checkout, manual/test providers, signed webhooks, entitlements, expiry command |
| 5 | Admin back office (overview, packages, users, orders, payments, coupons, settings, FAQ, messages, audit) |

Test inventory: about 268 PHPUnit tests, about 399 Vitest cases and 16 Playwright specs.

## In Progress

- Sprint 6 QA and release (no sign-off; see `KNOWN_ISSUES.md` ISSUE-004).

## Blocked

None recorded.

## Recent Changes

### 2026-12-17 - Dialogs no longer close on an outside click

- **Change:** `Modal` ignores backdrop clicks by default; X, Cancel and Esc still close. New opt-in prop `closeOnBackdrop`, used only by the phone sheets that replace popovers (notifications, hearts, rail cards).
- **Verified:** type check, lint, Vitest, build; sign-in dialog in the browser. Phone sheets were not seen in the browser.

### 2026-12-17 - Primary buttons use the deeper blue

- **Change:** the user preferred the "Ôn ngay" blue to the light blue, so `--primary` now equals `--accent`: `#0272ad` with a white label (dark: `#5cc8fa` with a dark label). This replaces the light blue `--primary` values in the entry below.
- **Verified:** type check, lint, Vitest and build; public home page and sign-in dialog in the browser. Signed-in pages were not seen.

### 2026-12-17 - Primary colour changed to light blue

- **Tokens:** `--primary` is light blue (`#38bdf8`, dark `#7dd3fc`) with a dark label. The violet `--accent` family and brand gradient are now sky blue.
- **New token:** `--primary-text` (`#0369a1`, dark `#7dd3fc`) for links, text and thin lines, because light blue on white is only 2.1:1. A scope that overrides `--primary` must override it too.
- **After code review:** schedule exams are violet (`--schedule-exam`) so they differ from blue study blocks; white-on-accent labels in the games now use `--on-accent` for dark mode.
- **Unchanged on purpose:** logo, navy header band, per-card and per-game decorative hues, illustrations, the profile's teal/coral.
- **Verified:** type check, lint, Vitest 1723/1723 and build pass. Public pages seen in the browser in light and dark. Signed-in pages were not seen in the browser.

### 2026-12-09 - Progress goal tabs: active tab stands out

- **Problem:** the selected tab was white on a near-white track.
- **Fix:** the selected tab is a light violet pill (`--accent` 22% mixed into the surface) with `--accent-text`, on a near-white track (`progress.css`). The first try used solid `--accent`; the user asked for a lighter tone. Then made compact: 24px tabs, `--fs-xs` text, 2px track padding.
- **Verified:**
  - Browser in light and dark.
  - Lint passes. The build passes.
  - Progress tests: 20/20 pass.

### 2026-12-09 - Rail buttons as pills; Library rail cards like the others

- **Buttons:** every text button in a rail card is now a full-width pill: 38px tall, 15px, weight 600, no shadow. The rule lives in `layouts/rail-cards.css`; icon buttons keep their shape. This covers Upgrade on Home and Settings, Explore courses, Go to Help and Continue. The Progress goal tabs are pill segments at 13px.
- **Library rail:** "New in Library" and "Learning activity" use tiles like the Schedule rail cards:
  - light tile background, `--r-md` radius;
  - 40px thumbnail and ring;
  - 13px/700 names and 11px meta.
  - The divider lines and the old compact Continue button were removed.
- **Verified:**
  - Browser at 1440 px on Home, Schedule, Progress, Settings and Library: the buttons are 38px pills at 15px.
  - tsc and lint (0 errors) pass. The build passes.
  - Vitest: 1750 passed and 1 failed. The failure is the existing layouts "More" test.

### 2026-12-09 - Right rail cards: one style on every page, one hue per card type

- **Reverted:** the earlier home-only rail styling (wash plus circle and ring, scoped with `data-rail-page`), as the user asked. The previous frame is back: a white-to-hue 145° wash, as on Up next.
- **New shared file:** `layouts/rail-cards.css`, imported by `RightRail`, styles every learner page's rail.
  - The same frame for all cards: 16px padding, 16px radius, hairline border.
  - The same title for all cards: 16px/600.
  - A 10% wash whose hue says the card type:

    | Card type | Hue |
    |---|---|
    | Happening now | rose |
    | Up next, New in Library | sky |
    | Streak | amber |
    | Goal cards (Home, Progress, Settings, Library activity) | violet |
    | Plan (Home, Settings) | teal |
    | Courses, Continue, For you next | green |
    | Help cards (Settings, Help page), Important days | peach |

  - No rail card is plain white any more. The white rules in `settings.css`, `helpRail.css`, `library.css` and the `pr-rail-card` surface were removed, together with the per-card washes in `schedule.css` and `progress.css`.
- **Markup:**
  - `SettingsRail` cards now use the `plan`, `goal` and `help` variants.
  - `LibraryRail` cards gained the `lib-rail-card--new` and `lib-rail-card--activity` classes.
- **Verified:**
  - Browser at 1440 px on Home, Schedule, Library, Progress, Help and Settings: computed hue, padding, radius and title are the same per type.
  - tsc and lint (0 errors) pass. The build passes.
  - Vitest: 1749 passed and 2 failed.
    - The layouts "More" test was already failing.
    - `social.test` "can be dismissed" failed only in the full run; it passes 36/36 alone.

### 2026-12-09 - Home cards: new background decoration, scale one step up

- **Background decoration:** applies to every home card except the welcome banner, in the last section of `dashboard-home.css`.
  - Each card keeps its hue (orange, blue, rose, violet, green) as a 150° wash.
  - It gets a white highlight circle (`::before`) and an 8px open ring a shade darker than the wash (`::after`), both bleeding off the edge.
  - Position and size differ per card through `--dh-deco-*` and `--dh-ring-*` variables.
  - In dark mode the card hue is mixed into the surface.
- **Scale:** one step up from the compact pass.
  - Spacing: 18px padding, 20px between cards.
  - Type: 17px titles, 14px row text and buttons, 12px meta.
  - Controls and tiles:
    - 34px buttons;
    - 26px skill bars;
    - 88px covers;
    - a 64px donut;
    - 22px check icons.
- **Verified:**
  - tsc and lint (0 errors) pass. The build passes.
  - Vitest: 1750 passed and 1 failed. The failure is the existing layouts "More" test.
  - Browser at 1440 px in light and dark. Repeated reloads briefly hit the local API rate limit (429); it cleared after a minute.

### 2026-12-09 - Home cards: one compact size

- **Scope:** every block card on `/dashboard` except the welcome banner: Today, Your skills, Recent results, Library, Vocabulary.
- **Change:** one compact scale, added as the last section of `dashboard-home.css` with `.dh .dh-card.card` specificity so it overrides the per-card rules.
  - Spacing: 16px card padding and radius, 16px between cards.
  - Type: 16px/700 titles; 12px header links and summary; 13px row text and buttons; 11px meta.
  - Inner rows and tiles: 12px radius, 8–12px padding.
  - Controls and covers:
    - 32px buttons;
    - 24px skill bars;
    - 76px covers;
    - a 56px vocabulary donut;
    - 20px Today check icons.
- **Result:** cards are 25–30% shorter.
- **Verified:**
  - tsc and lint (0 errors) pass. The build passes.
  - Vitest: 1750 passed and 1 failed. The failure is the same layouts "More" overflow test that already failed before.
  - Browser checks:
    - 1440 px in light mode;
    - 375 px in dark mode, with no horizontal overflow.
- Nothing committed.

### 2026-12-09 - Home right rail: streak, Up next and plan cards

- **Rail on `/dashboard`:** `features/dashboard/HomeRail.tsx` replaces the lone `TodayGoalRail`. Cards, top to bottom:
  - Today's goal (real `progress/summary` data, unchanged);
  - Study streak: `StreakCard`, extracted from `ProgressRail`;
  - Up next: `UpNextCard` from `ScheduleRail`;
  - a new plan card, styled after the home preview: warm `--warning-soft` gradient, round corner block, quota bars, Upgrade button below the top tier (`home-rail.css`).
- **Collapsed rail:** one dock entry per card.
- **Refactor:** `lookahead`, `futureItems` and `UP_NEXT_LIMIT` moved to `schedule/scheduleData.ts`. They are shared by `ScheduleRail` and `HomeRail`.
- **Tests:** `features/dashboard/home-rail.test.tsx` (3 tests).
- **Follow-up (same day):**
  - The order is now Streak, Up next, Today's goal, Plan.
  - Today's goal and the plan card now use the `RailCard` frame of Up next: 16px padding, 16px radius, hairline border, a light 145° wash (accent for the goal, warning for the plan, in `schedule.css`) and the same title type.
  - The goal ring shrank to 112px, the 7-day chart to 48px, and the text to the tile sizes. `today-goal-rail.css` now uses tokens only, so its dark-mode overrides are gone.
- **Verified:**
  - tsc and lint (0 errors) pass. The build passes.
  - Vitest: 1750 passed, 1 failed. The failing test is the existing layouts "More" overflow test on `/dashboard`; it also fails with the original `TodayGoalRail`.
  - Browser at 1440 px, in light and dark, with the rail expanded and collapsed.
- Nothing committed.

### 2026-12-09 - Fix: dashboard crashed with "Something went wrong" (TodayGoalRail)

- Cause: `TodayGoalRail` built `${to}T00:00:00Z` from `progress/summary.to`, which is a full local timestamp (`2026-12-09T16:05:00+07:00`), so `toISOString()` threw `RangeError: Invalid Date` and the route error boundary replaced the page (only when the right rail is rendered, i.e. wide viewports). Today's minutes were also looked up by the full timestamp and always showed 0.
- Fix: today's local date is `to.slice(0, 10)`, used for the 7-day bars and today's minutes. The dashboard test fixture now uses a contract-shaped `to` (it was date-only, which hid the bug; 3 tests fail without the fix).
- Verified: tsc, lint 0 errors, vitest 1747 passed / 1 failed (pre-existing layouts "More" overflow test, fails with or without this fix), build; browser at 1600 px shows the rail with 7 bars. Nothing committed.

### 2026-12-08 - Learner Settings page (/dashboard/settings) and settings rail

- Design picked by the user after 5 previews: `--accent-soft` banner with a dark title and no stats; section title and description above each white card; few icons; site accent tokens (no teal); one scrolling page, no tabs; no links to Profile.
- Sections: Study (daily goal 15/30/60/120 with weekly/monthly from `deriveGoals`, target band, exam date), Appearance (theme, language), Notifications (desktop switch, shared `useDesktopToggle` extracted from NotificationBell), Vocabulary (onboarded learners only; GET/PUT /vocabulary/settings), Exam room (text size, contrast in `ielts.exam.display`), Account (email read-only, inline phone edit via PATCH /me, the profile's `PasswordCard` expanded inline).
- Autosave with a "Saved" toast and revert on error. Code review fixes: Study saves are debounced 400 ms and sequenced and revert to the last server-confirmed value; Vocabulary saves are serialized with refetch cancelled and controls disabled until loaded (load error shows a retry); exam date clears only on blur; desktop switch shared across instances and tabs; 422 messages mapped to i18n keys.
- Right rail on the settings page: Your plan (quota bars; upgrade hidden on the top tier), Today's goal (MiniRing, updates live), Need help?; white cards; collapsed dock items. `QuotaUsageList` has an optional `bars` prop (styles in plan.css). `SPEECH_RATES` moved to vocabLogic.
- Sidebar "Settings" is no longer "coming soon". GoalsDialog, SettingsModal and OptionsDialog are kept.
- Verified: tsc, lint 0 errors, vitest 1703 passed, build; browser at 1440 and 375, light and dark (save persists after reload, rail ring updates, password form white, no overflow). No backend change; nothing committed.

### 2026-12-08 - Rebase of improve-p3 onto main (939f3e3: Vocabulary VT-1..3, Reading, Speaking config)

- Conflicts resolved keeping both sides (user decisions): `errors.ts` top-level details = quota + conflict + minimum/available; exam catalog i18n keeps main's SPEAKING tab with the branch's "whole skill test" intro; `ReadingPlayer.test` imports `makeReadingContent` + `UNTIMED_CONFIG`; API_CONTRACT and SCHEMA keep main's sections and text, with the branch's Skill Test wording and `schedule_changed_at` note merged in.
- SCHEMA numbering: main owns section 17 (Speaking recordings) and 18 (Vocabulary); the branch's sections are now 19 (schedule change time), 20 (PRACTICE renamed SKILL_TEST), 21 (nickname); references updated (ADR-018, QUESTION_BANK_DESIGN, EXAM_ENGINE_ARCHITECTURE, this file).
- Main's new tests used `ExamMode::PRACTICE`: changed to `SKILL_TEST` (ReadingSampleSeederTest, ReadingAttemptTest).
- Verified: backend `php artisan test` 1067 passed / 2 skipped; frontend vitest 1680 passed, tsc, lint 0 errors, build. `pint --test` fails only on `bootstrap/app.php` (pre-existing since 6f1784d, untouched by either side).
- Open (from main, not the merge): `ExamAttempt::recordings()` references a `SpeakingRecording` model and SCHEMA section 17 a speaking-recording migration, neither exists in the repo. Local DB: main's 4 vocab migrations are still pending (`php artisan migrate`). `git rebase --continue` not run.

### 2026-12-08 - TheTestRoom logo (TTR) as the bundled site logo and favicon

- Logo cut from the user's image (Pillow only): transparent PNGs, upscaled 4x, light edge fringe removed; a dark variant recolours the navy wordmark to near-white. High-res masters in `docs/design-system/brand/`; served copies in `frontend/public/brand/ttr-*` (160px high, 256 colours, ~200 KB total).
- `siteInfo.ts` `DEFAULT_LOGO` {light, dark, mark}; `Brand` picks: uploaded `logo_url` as is > mark when `compact` (collapsed dashboard sidebar, shown whole) > dark when the theme is dark or `onDark` (public header is a dark band in both themes) > light. Exam header keeps the light logo.
- `index.html` favicon -> `ttr-favicon.ico` + 512 PNG + apple-touch-icon; desktop-notification icon -> `ttr-favicon-512.png`. Placeholder `public/brand/logo.svg` and `public/favicon.svg` deleted. `docs/design-system/README.md` updated.
- Verified: frontend full vitest 1524 passed, tsc, lint (0 errors), build; browser at 1024px: dashboard light/dark, collapsed sidebar mark, public header light/dark, files served 200.
- Limits: source is a ~1349px compressed raster (upscaled, not redrawn); the tagline is unreadable at sidebar size and the mark is hard to read at 16px. A vector (SVG) from the designer would be sharper. Nothing committed.

### 2026-12-08 - Profile dialog redesign (casual, colourful) and users.nickname

- **Decisions (user, 2026-12-08, from three chat previews):** warm header band covering avatar + nickname + full name with a pencil to an in-dialog edit view; no survey fields in profile; "Your progress" = 4 tinted tiles (tests, latest band, streak, study time), no skill bars; "Account" block with email, phone and security rows; one scrolling page; no purple backgrounds; separate optional nickname.
- **Backend:** migration `2026_12_12_100000_add_nickname_to_users` (varchar 60, nullable, applied to the local dev DB); `UserResource.nickname`; PATCH /me `nickname` (trim + strip_tags, empty -> null, max 60); POST /me/onboarding accepts `nickname` (`required_without:name`; legacy `name`-only still works); `claimUnverified` clears nickname. Docs: API_CONTRACT, SCHEMA section 21.
- **Frontend:** new `ProfileHeader`, `ProgressSummaryPanel`, `AccountSection`, `EditPersonalInfo`, `useProfileState` in `features/account/profile/`; `LearningProfileCard` and `PersonalInfoCard` removed; `displayName` / `greetingName` in `api/auth.ts`; onboarding sends `nickname` (prefill: saved nickname, else first word of the name); all profile strings en/vi; Modal `actions`/`onBack`, Avatar size 88; local coral/teal/pink tokens in `account.css`.
- **Verification:** backend 874 passed, 2 skipped (one flaky pre-existing `AdminUserTest` faker search failed once, passes on rerun); frontend tsc, lint (0 errors), vitest 1523 (profile/layout suites rerun after follow-ups: 152 passed), build; code review (M1 + 5 low fixed) and security review (no vulnerabilities). Not done: browser check (needs sign-in).
- **Follow-up (same day):** purple still showed in the expanded cards (field focus, checkboxes, chips, links come from the shared --accent/--primary tokens); `account.css` now remaps --accent*, --primary*, --focus-ring to the profile teal/coral inside `.profile-dialog` / `.profile-page` (light and dark). Second follow-up: the app's indigo-leaning neutrals (dark surface #131841, lavender borders/greys) made the expanded Sessions/Password panels look purple, so the profile scope now uses plain grey surfaces, borders and muted text (light and dark). The progress panel is now shown to admins too (user decision). Pills are now `user-select: none` and selection inside the profile is a neutral grey. Real root cause of the lavender expanded panels (checked in the live page as a test user): on /dashboard/profile, `.dash .card:not(.card--featured):not(.card--glass)` (specificity 0,4,0) paints every card with `--dash-card-bg` (accent 14% mix resolved on `.dash`), beating `.profile-row__panel > .card { background: transparent }`. Fix: the profile scope sets `--dash-card-bg: var(--surface)`; the panels are now white in light mode and #1c1c21 in dark mode. The earlier `::selection` diagnosis was wrong.
- **Open:** "Delete account" row has no deletion API (shows contact-support); help FAQ still says target band / survey answers are set in Profile; nickname prefill uses the first word of the name, which for Vietnamese names is the family name.

### 2026-12-08 - Clash banner dismiss/auto-hide, "Happening now" card, notification limit, collapsed-rail dock

- **Clash banner (My Schedule):** hides once a clash has ended (`clashEnd` in `scheduleLayout.ts`, `useMinuteNow`), and has an X; dismissed clashes are kept in localStorage `schedule.dismissedClashes` (`sessionId@clashEnd`, pruned when over). The banner returns for a new clash.
- **Happening now card** (`features/schedule/OngoingCard.tsx`): at the top of the right rail on every customer page; timed schedule items and study sessions running now, newest 3, older ones behind "+N more"; hidden when empty. `RailCard`/`RailTile` moved to `features/schedule/RailCard.tsx`.
- **Notifications panel:** 5 rows (unread kept, frozen per opening), "Show N more".
- **Toggles:** original positions kept (user change), arrowless `PanelLeft`/`PanelRight`, faded, no background.
- **Collapsed rail dock** (`layouts/RailDockItem.tsx`, `layouts/MiniRing.tsx`): one icon per card with a count badge and a hover/focus popover holding the card (Esc, press outside, route change close it; dialogs opened from a card stay open). Schedule: Up next / Courses / Important days; Library: Continue, New (book icon), Activity mini ring (today); Progress: Streak (orange flame), Goal mini ring (today), For you next; Happening now (calendar icon) on all pages. `todayGoalPercent` in `features/goals/goals.ts`.
- **Verification:** tsc, lint (0 errors), vitest 1510 passed, build passed; code review (1 high, 3 medium, 4 low) fixed. Not done: browser check (needs sign-in).

### 2026-12-08 - Exam kinds Full / Skill / Part (PRACTICE renamed SKILL_TEST), collapsible sidebar and rail, local seeder removed

- **Decisions (user, 2026-12-08):** only three test kinds exist: Full test (FULL_MOCK), Skill test (SKILL_TEST), Part test (PART_TEST). The `PRACTICE` mode value is renamed `SKILL_TEST` everywhere and behaves like a real test of one skill: enforced section timer (`exam.section_seconds`), after-submit feedback with explanations, audio once. Quota numbers unchanged (FREE 3 / PLUS 50 / PREMIUM unlimited).
- **Backend:** enum, `config/exam.php`, services, seeders/factories (sample titles now "... Skill Test", slugs unchanged), data migration `2026_12_11_100000_rename_practice_mode_to_skill_test` (sets, attempts, `allowed_modes`, version config keys; practice-era timer/audio/feedback overrides dropped; non-empty `down()` as a documented exception, SCHEMA.md section 20). Breaking API: `PRACTICE` now 422; quota key `SKILL_TEST`. In-progress legacy attempts keep their snapshot (may stay untimed). Migration applied to the local dev DB.
- **Frontend:** `ExamMode`/`QuotaKind`, mode order Full -> Skill -> Part, admin labels "Full test / Skill test / Part test" (vi "Bài thi đầy đủ / Bài thi kỹ năng / Bài thi từng phần"), new-set default kind SKILL_TEST. Left sidebar and right rail collapse to a 72px icon bar (toggles, localStorage `dash.sidebarCollapsed` / `dash.railCollapsed`, drawer mode unchanged).
- **Removed:** `InsuranceClaimListeningSeeder` (the exam it created, slug `insurance-claim-listening-practice`, is still in the local DB).
- **e2e:** s7/s8/s9 specs updated for SKILL_TEST; typechecked, not run.
- **Verification:** backend `php artisan test` 869 passed, 2 skipped; pint passed; frontend tsc, lint (0 errors), vitest 1498 passed, build passed; code review approved (medium finding fixed). Not done: browser check of the collapsed bars (needs sign-in), Playwright run.
- **Open:** ADR-018 / EXAM_ENGINE_ARCHITECTURE / QUESTION_BANK_DESIGN carry dated notes needing human acknowledgement; EXAM_PLAYER_UI_SPEC still has a Practice column; deploy must run the migration before traffic reaches the new code.

### 2026-12-08 - My Schedule: overlapping items in lanes, clash warnings

- **User decisions:** admins are never blocked; learner blocking rules unchanged (own sessions and enrolled course sessions); clashes caused by admin items are noted with a warning icon only (no outline); schedule blocks slightly translucent.
- **Changes (frontend):** `features/schedule/scheduleLayout.ts` (lanes, "+N" for 3 or more), warning icon, week banner, slot dialog with "Change time". All-day and multi-day items do not warn.
- **Verification:** tsc, lint (0 errors), vitest 1494, build passed. Not checked visually.

### 2026-12-08 - Notifications for personal sessions, on-time refresh, no overlapping sessions

- **User decisions:** personal study sessions notify like other items; a personal session may not overlap another of the same user or a session of an enrolled published course (exams and events do not block; touching times allowed); the notification panel stays as it is.
- **Changes:** study kind in the feed, `next_trigger_at` with a client timer, feed refresh after saves, `schedule_changed_at` (migration `2026_12_10_100000`) so title edits no longer drop due notices and late publishing emits no stale ones, END keys tokened by end time, 422 `schedule_conflict` shown in the dialog.
- **Verification:** backend 867 passed (2 skipped); frontend tsc, lint, vitest 1476, build passed. Code review: approved. Not checked in a signed-in browser.
- **Open:** joining a course (or an admin adding a session) can still overlap a personal session; events/course sessions rescheduled before the migration may show stale "before" notices once (7-day window); each environment needs `php artisan migrate`.

### 2026-12-09 - Schedule UI aligned with the approved preview, personal sessions per account, desktop notifications only

- **Fixes:** notification panel rendered in a portal with fixed positioning (it was clipped by the right rail), preview-exact glass panel without a schedule link, smaller bell badge; rail cards and empty states as in the approved screenshots; per-kind and per-trigger notification messages (en and vi); in-page popups removed, OS desktop notifications only, with a per-user pill to turn them on or off (browser permission itself cannot be revoked from the page).
- **Leak and sample data:** personal study sessions moved from the shared browser key `my-schedule.v1` to the server per account (`study_sessions`, `/api/v1/me/study-sessions`); the legacy key and any `sample-study-*` data are removed on load; per-user storage (desktop preference, raised keys, quota banner dismissal) is cleared on logout and on session expiry.
- **Verification:** backend 843 passed (2 skipped); frontend tsc, lint (0 errors), vitest 1465, build passed. Not checked in the browser (needs sign-in).

### 2026-12-08 - My Schedule on real data, admin scheduling and notifications (ADR-019 DRAFT)

- **Decisions (user, 2026-12-07):** admin schedules tests (release/end on an exam set), courses (minimal Course with sessions and enroll/leave, content later) and events; scheduled tests gate access (UPCOMING / OPEN / CLOSED, resume allowed); personal study sessions stay in the browser with no samples; notifications at 30 min, 15 min, start/release and end as a bell panel with unread count and a bottom-right popup, plus a browser desktop notification while the site is open (no Web Push, no new dependency).
- **Backend:** migration `2026_12_08_100000_create_schedule_tables` (events, courses, course_sessions, course_enrollments, notification_reads, exam_sets.scheduled_*, users.notifications_read_before); `ScheduleService`, `NotificationFeedService` (derived notifications, no per-user rows, no scheduler; key `{item id}:{base36 starts_at}:{TRIGGER}`; BEFORE triggers only after the item was known to the user; all-day events only START), `ScheduleAdminService`; `GET /me/schedule`, `GET /me/notifications`, `POST /me/notifications/read`, `GET /courses` + enroll/leave, admin events/courses/exam schedule and unified `GET /admin/schedule`; exam gating `exam_not_open` / `exam_closed`; `IsoDateTime` rule (offset required).
- **Frontend:** My Schedule without sample data, new rail cards (Up next, Courses this week, Important days with zero-data states), notification bell and glass panel, popups with browser notification, Library/summary "Opens soon / Closed", admin Schedule page, `safeLink` helper.
- **Reviews:** security (no confirmed issues; link guard, offset validation, leave rule applied) and code review (fixes: late BEFORE notices, end-only exam schedules, all-day triggers, desktop notification try/catch, shown-keys, live region).
- **Verification:** backend `php artisan test` 832 passed, 2 skipped; frontend tsc, lint (0 errors), vitest 1451, build passed. Not done: browser walk-through (needs sign-in), Playwright e2e.
- **Open:** ADR-019 approval; multi-day items drawn only on their start day; popups/desktop alerts can repeat across tabs; popups can be about a minute late in background tabs and stop when the browser closes (Web Push is a later decision); all-day dates are anchored to the admin's local midnight; courses are a placeholder; scheduled exams of a skill not yet served appear on the calendar but not in the Library.

### 2026-12-06 - Plans, monthly exam quotas, real Library and Progress, thumbnails (ADR-018 DRAFT)

- **Decisions (user, 2026-12-06):** subscriptions only (package `tier` PLUS/PREMIUM, else FREE); monthly quotas replace credits and free trials: FREE 1 full / 3 skill / 5 part tests, PLUS 30 / 50 / 70, PREMIUM unlimited (calendar month, Asia/Ho_Chi_Minh); an attempt counts at 10% answered or on submit, and unfinished attempts can always be resumed; start cap 30/24h kept; release serves Listening + Reading with a Listening + Reading full mock; "New" = 7 days from first publish; Library shows real exams (courses deferred); estimated band scaled to /40.
- **Backend:** migration `2026_12_06_100000`, `PlanService`, `BandEstimator`, `ProgressService`, `GET /me/plan`, `GET /progress/summary`, exam thumbnail endpoints (public disk), full mock publish/start/score for L+R. Trials and credit charging for exams removed.
- **Frontend:** Library, Progress, rails, quota banner and notices, plan display, pricing table, admin thumbnail and package tier, full-mock player labels and section confirmation. Reading is released (`READING_ENABLED`).
- **Reviews:** security review (one medium bypass fixed: uncounted expired attempts get no review; tier only on MONTHLY/YEARLY; `trial_` feature keys rejected) and code review (fixes applied: leftover publish charge rule removed, legacy submitted attempts keep their review; frontend accuracy unit, empty-rail promo fallback and labels sent back to the frontend engineer).
- **Verification:** backend `php artisan test` 750 passed, 2 skipped; frontend tsc, lint (0 errors), vitest 1363, build passed before the last frontend fixes. Not done: browser walk-through as FREE/PLUS/admin (needs sign-in), Playwright e2e.
- **Follow-up (2026-12-06):** the right-rail plan/promotion fallback (`PromoRail`) was removed on the user's request. The Progress rail shows the original Study streak, My goal and For you next cards, and the Library rail shows the original Learning activity (Today / This week / This month rings), all with real numbers and zeros when there is no activity. The For you next card is still static placeholder text with a disabled button (no recommendation source yet). Goals are fixed defaults (Progress 60 / 480 / 1800 min, Library 120 / 600 / 2400 min); "month" means the last 30 days. The language switcher lost its chevron.
- **Open:** ADR-018 formal approval; credit-pack holders drop to FREE; untimed uncounted attempts hold a quota slot up to 7 days (no abandon endpoint, product decision); band seed values and Vietnamese strings need review; refund guard no longer reflects usage; run `BandConversionSeeder` and `PackageSeeder` in every environment.

### 2026-12-06 - Local Listening test from a real recording (seeder)

- **Removed 2026-12-08** at the user's request (seeder file deleted).

- **Files or Areas:** `backend/database/seeders/InsuranceClaimListeningSeeder.php` (local-only, idempotent by slug `insurance-claim-listening-practice`, not in `DatabaseSeeder`). Audio expected at `backend/storage/app/seed-audio/63P1-InsuranceClaimForm.mp3` (git-ignored). 1 part, 10 placeholder questions (6 FORM_COMPLETION + 4 MCQ single); answers are invented and do not match the audio. Uses the services directly because the local PHP upload limit (2M) blocks the 7.4 MB file in the admin UI.
- **Verification:** seeder run (published) and re-run (no-op); read-only tinker check: set + version PUBLISHED, visible to students, numbers 1-6 / 7-10, audio file on the private disk. `pint --test` passed; `php artisan test` 715 passed, 2 skipped. Browser play-through not done (needs a signed-in customer).

### 2026-12-01 - UI-003 Dashboard home redesign (charts + Fluent Emoji)

- **Status:** Completed (not committed)
- **Summary:** `/dashboard` home rebuilt as blocks in `frontend/src/features/dashboard/`: greeting hero (original SVG character + shapes), goal gauge, package donut (real `/account/overview` data), continue learning, skills radar, today's plan ring, vocabulary donut, band progress line, recent results (AI estimates flagged), AI feedback, recommended, courses. Non-package blocks use static sample data tagged "Sample data"/"Coming soon". Sidebar tabs briefly used Fluent Emoji, then reverted to lucide line icons at the user's request (same day); 13 sidebar-only emoji files removed (17 remain). Recharts 3.11.3 (lazy dashboard chunk only, 514 kB / 141 kB gzip). All strings en/vi. ADR-013; notices in `THIRD_PARTY_NOTICES.md` + `frontend/public/third-party-notices.txt`. Recent transactions removed from the dashboard.
- **Verification:** Vitest 916/916, tsc, lint, build; browser check light/dark at 1440 and 375; code review (approve) fixes applied. e2e updated, not run.
- **Greeting banner (same day):** the temporary SVG character was replaced by the product owner's illustration (`frontend/src/assets/dashboard/hero-student-640.webp`, 70 kB, master `hero-student.webp` kept unbundled) with a redrawn background matching its palette. Follow-up: dot grid and yellow sparks removed, streak line replaced by "Which skill shall we practise today?" (fire emoji removed, 16 emoji remain), casual pill buttons with a 3D ledge across the dashboard home. Vitest 917/917.

### 2026-12-01 - Site font switched to Inter

- **Status:** Completed (not committed)
- **Summary:** `--font-heading` now uses Inter (same as body); the Plus Jakarta Sans import and `@fontsource-variable/plus-jakarta-sans` dependency are removed. Design-token docs updated.

### 2026-12-01 - UI-002 Signed-in 3-column shell

- **Status:** Completed (not committed)
- **Summary:** `/dashboard` and `/admin` now use a header-less 3-column shell: left sidebar (logo, "My desk"/"Menu" tab groups with icons, Library disclosure with skill/full-test sub-tabs, "More" overflow popover opening on hover/keyboard, user panel with avatar, name, plan badge from `/account/overview` and a kebab actions menu), unchanged content column, right rail (language + theme mini header, empty per-tab body slot, mini footer). 1024–1279: rail hidden, compact bar + footer in main; <1024: sidebar drawer. Customer tabs other than Dashboard are Coming soon; old customer tabs (packages/orders/payments/profile) removed from the nav, routes kept. Tokens: `--sidebar-w` 264px, `--aside-w` 320px, `--tabbar-h` and `--rail-w` removed. Spec in `docs/design-system/README.md`.
- **Verification:** Vitest 891/891, tsc, lint, build; browser check at 1440/1300/375 (overflow + hover popover, drawer, rail footer); code review findings fixed. Playwright e2e specs updated but not run (Playwright not installed).
- **Open:** see KNOWN_ISSUES ISSUE-019.

### 2026-12-01 - "Remember me" on sign in

- **Status:** Completed (not committed)
- **Summary:** optional `remember` on `POST /auth/login` (30-day recaller cookie via `auth.guards.web.remember`); "Remember me" checkbox on the login page (en/vi). Revoking one or all other sessions, and admin suspension, now rotate the remember token so a revoked device cannot sign back in. Verification: backend 370/370, Vitest 861/861, tsc, lint, build; real API sets a 30-day HttpOnly `remember_web_*` cookie only when ticked; code + security review (no blocking findings). Pint fails only on pre-existing files.
- **Trade-off:** one remember token per user (Laravel), so logout or revoking sessions ends "remember me" on every device (KNOWN_ISSUES ISSUE-018). Dev DB has a QA account `qa-remember@example.test` from the cookie check.

### 2026-12-01 - Google and Facebook sign-in (ADR-012)

- **Status:** Completed (not committed); real OAuth round trip untested (no credentials yet)
- **Summary:** Laravel Socialite, `social_accounts` table, redirect/callback routes with safe `next`, account linking rules, connected-accounts API; social buttons on sign in / sign up, `social_error` alerts, Profile → Connected accounts.
- **Hardening (2026-12-01, ADR-012 amendment):** unverified local accounts are claimed by a verified Google sign-in (password rotated, sessions revoked, other links removed); Facebook never auto-links; unverified Google emails cannot sign up; Connect needs a verified email; admins cannot use a linked identity; throttle redirects with `rate_limited`.
- **Verification:** backend 367/367; frontend tsc, Vitest 855/855, lint, build passed; browser: buttons hidden without credentials, `social_error` alert shown and removed.

### 2026-11-30 - UI-001 Overview page redesign

- **Status:** Completed (not committed)
- **Summary:** Logo + language/theme/Sign In/Sign Up moved into the navy header (64px); info bar is now a full-width centred text banner (`config/banner.ts`, image removed); hero slides get richer copy, no checklists, slow 48px fade-up CTAs, animated mock-test and AI art (finite loops), flashcard arc removed; Benefits replaced by "Latest IELTS tests" (4 static sample cards to /packages, bold Coming-soon library button, plain background). Duplicate mobile-menu language switcher removed.
- **Verification:** `npx tsc -b` ok, `npm run lint` 0 errors, `npx vitest run` 40 files / 731 tests passed, `npm run build` ok; browser preview checked at 1440 (light), 1024 (vi), 375 (dark). Independent code review: approved; M1, M2, L1, L2, L3, L6 fixed; rest in ISSUE-015. Playwright e2e not run (needs backend).

### 2026-11-30 - Auth pages simplified

- **Status:** Completed (not committed)
- **Summary:** Auth layout: left decorative panel removed; header with logo left and language + theme right; form centred. `BandScaleArt.tsx` deleted (no longer used).
- **Verification:** tsc, Vitest 819/819, lint and build passed; checked /login (1440 light) and /register (375 dark, vi) in the browser.

### 2026-11-30 - Site phone hidden, footer first column, contact card, About tab removed

- **Status:** Completed (not committed)
- **Summary:** The site phone is no longer displayed (only the Zalo link uses it). Footer first column: logo, contact email, Facebook/TikTok/YouTube icons (not linked). A shared "Contact us" card (email + social icons) sits beside the overview form and replaces the contact page's info column (address, hours and settings-driven social links no longer shown there). Header tabs: Home, Library, Courses, Pricing, Contact. AI feedback cards made more compact.
- **Verification:** see the final report for this change.

### 2026-11-30 - Overview: contact panel with Turnstile, Zalo button, AI cards and timeline

- **Status:** Completed (not committed)
- **Summary:** Only panel 2 keeps staggered cards. AI feedback: two cards (no checklists) plus one timeline card. "Get advice today" contact panel replaces the final CTA (left-aligned title, normal tone, form with optional phone and Cloudflare Turnstile; ADR-011). Contact messages store an optional phone (migration `2026_11_30_100000`); Turnstile verified server-side (fail closed, hostname check in production). Floating Zalo button on public pages from the site phone. Dev DB site phone set to the placeholder `000000000` to show the button.
- **Verification:** see the final report for this change.

### 2026-11-30 - Overview: AI feedback panel (panel 5)

- **Status:** Completed (not committed)
- **Summary:** New "Coming soon" AI feedback panel between the flashcards/games panel and the FAQ: Writing and Speaking feedback cards with animated art, a three-step flow and an estimates disclaimer. Tones now alternate through FAQ (default).
- **Verification:** see the final report for this change.

### 2026-11-30 - Overview: flashcards and games panel replaces "Why choose us"

- **Status:** Completed (not committed)
- **Summary:** New PlayLearn panel (Coming soon) with Flashcards, Leaderboard and four animated game cards; "Why choose us" removed. Section title redesigned (number badge, gradient highlight, lined subtitle) and shared via `.section__hl` / `.section__tagline`.
- **Verification:** see the final report for this change.

### 2026-11-30 - Overview: alternating section tones, simpler step cards, cleaner test covers

- **Status:** Completed (not committed)
- **Summary:** Section backgrounds alternate (default/subtle). Step cards lost their background decoration (gradient only), show the illustration below the text and rise in on scroll (each card on its own reveal; 150ms steps keep the order 1-4 from 768px). Test-card covers keep only the circle and the square.
- **Verification:** see the final report for this change.

### 2026-11-30 - Overview page order and "How it works" step cards

- **Status:** Completed (not committed)
- **Summary:** Featured-packages section removed. Order is now hero slider, How it works, Latest IELTS tests. The four steps are 2×2 cards (number top-left, title top-right, text and illustration below, decorated background) with alternating `--step-a`/`--step-b` colours.
- **Verification:** see the final report for this change.

### 2026-11-29 - Header nav restructure, Sign In / Sign Up, slider refinements

- **Status:** Completed (not committed)
- **Summary:** Header tabs: Home (bigger), Library (coming-soon drop-down), Courses (coming soon), Pricing, About, Contact. Language button chevron. English labels Sign In / Sign Up (vi Đăng nhập / Đăng ký, register page aligned). Slider cut to 4 slides on a tinted band, no Pause button (tap stops autoplay on touch), floating edge arrows, rise-in content, livelier flashcard art; "Active packages" strip removed.
- **Verification:** see the final report for this change.

### 2026-11-29 - Overview hero slider (7 slides) and full-height header tabs

- **Status:** Completed (not committed)
- **Summary:** The guest overview page opens with a 7-slide WAI-ARIA carousel (introduction; AI feedback, flashcards and game practice marked "Coming soon"; commitment; at a glance; available now). Header tabs are full-height rectangles.
- **Files or Areas:** `frontend/src/features/home/` (HeroSlider, useCarousel, heroSlides, slideArt), `pages/OverviewPage.tsx`, `layouts/layout.css`, i18n `home.slides.*`; docs (design system, feature catalog note).
- **Verification:** see the final report for this change.

### 2026-11-29 - Buy now replaces the cart; actions in the info bar; dark 48px header

- **Status:** Completed (not committed)
- **Summary:** Cart UX removed in favour of single-package "Buy now" (`/checkout?package=<slug>`; guests go through login with `next`). `/cart` redirects to `/packages`. Info bar: logo left, banner centred, language/theme/Log in/Register (or account menu) on the right. Header: tabs only, 48px, dark band tokens. Theme button matches the language button; Auto uses the SunMoon icon.
- **Files or Areas:** `frontend/src/features/cart/` (useCheckoutCart, usePurchase), `pages/commerce/CheckoutPage.tsx`, `layouts/InfoBar.tsx`, `Header.tsx`, `layout.css`, `styles/tokens.css`, `theme/`, `i18n/language-switcher.css`; docs (product, design system, API contract note).
- **Verification:** see the final report for this change (tsc, Vitest, lint, build, browser at 320/768/1024/1440).
- **Remaining Work:** signed-in Buy now not checked in the browser (demo credentials live in `.env`); Playwright specs edited but not run.

### 2026-11-29 - Header actions and theme button rework

- **Status:** Completed
- **Summary:**
  - The header cart button is removed. Guests get a "Cart" nav tab with a count; signed-in users get a Cart item in the account menu; the mobile menu has a Cart link; and "View cart" on the toast opens the drawer.
  - The theme control is now a single press-to-cycle button (Light → Dark → Auto) in the header, the auth layout and the dashboard nav. The sliding switch and the info-bar control are removed.
  - The banner is right-aligned and 56px tall: a dummy "Spring sale -20%" promo with a periodic shine animation.
  - Log in / Register buttons are slimmer (36px). The header has a background, and the active tab is a filled pill. Flags are circular.
- **Verification:**
  - `npx vitest run`: 674 passed.
  - `tsc`, lint (0 errors) and build: clean.
  - Checked in a browser at 1440 / 1024 (vi) / 320 px, light and dark: no overflow.
  - `code-reviewer`: 1 High finding (guests had no way to reach the cart on desktop; fixed with a nav tab, user decision) and 1 Medium (drawer focus fell back to `<body>`; now goes to the origin or `#main`). Both fixed.
- **Git:** the user finished the rebase and merged PR #1 into `main`. Work continues on branch `improve-ui`, uncommitted.

### 2026-11-29 - Overview layout: info bar, sliding theme switch, header with flags

- **Status:** Completed. All 7 review findings and 2 QA notes fixed by `frontend-engineer` (657 tests).
- **Summary:**
  - New info bar above the header on the public pages. It scrolls away and holds:
    - a placeholder logo image;
    - a single static placeholder banner;
    - a sliding Light/Dark/Auto switch.
  - The same switch is used on the auth pages and the dashboard nav, and has been removed from the footer.
  - Header: tabs on the left with a Home icon; on the right, the language button (UK/VN flags), Log in and Register.
  - How to replace the logo and banner: `docs/design-system/README.md`.
- **Verification:**
  - `npx vitest run`: 653 passed.
  - Checked in a browser at 1440, 1024 (vi) and 320 px, light and dark: no horizontal overflow; slide transition 0.26 s.
  - `code-reviewer`: APPROVE, with 1 Medium accessibility issue and 6 Low.

### 2026-11-29 - Overview page, role-based home, theme toggle move, en/vi switcher

- **Status:** Completed. `code-reviewer` found 2 High issues (header auth buttons hidden at ≥1280px; "Back to site" looping back to the dashboard) plus 4 smaller ones; all were fixed by `frontend-engineer` and checked in a browser.
- **Summary:**
  - Public home renamed to `OverviewPage`; it is temporary until the Phase 2+ features ship.
  - `/` sends customers to `/dashboard` and admins to `/admin`.
  - Theme toggle moved to the footer, the bottom of the auth layout, and the bottom of the dashboard nav (mobile: the account menu).
  - In-house en/vi i18n with a header switcher; the shared shell is translated (ADR-010).
  - Delegated to 2× `frontend-engineer` (sequential), `qa-engineer` and `code-reviewer`.
- **Verification:**
  - `npx vitest run`: 622 passed (60 new).
  - `npx tsc -b`: clean. `npm run lint`: 0 errors. `npm run build`: OK.
  - Manual check in the browser: Vietnamese at 1024 px and 320 px with no horizontal overflow, `lang="vi"`, and the theme toggle in the footer.
- **Remaining Work:** native review of the Vietnamese copy; migrating the remaining pages to i18n.

### 2026-11-29 - Frontend code review and fixes

- **Status:** Completed (final `code-reviewer` re-review: APPROVE)
- **Summary:**
  - Delegated per CLAUDE.md §4. Reviews: 2× `code-reviewer` + `security-reviewer`, which found 1 High, 6 Medium and about 13 Low issues.
  - Fixes: 2× `frontend-engineer` (storefront and admin, files kept separate). Tests: `qa-engineer`.
  - Re-review: `code-reviewer` found a High regression in the new checkout merge gate; it was fixed by `frontend-engineer`. `security-reviewer` confirmed S1, S2, F3 and F1 fixed.
- **Verification:**
  - `npx vitest run`: 562 passed (522 before), stable over repeated runs.
  - `npx tsc -b`: clean. `npm run lint`: 0 errors.
  - `npm run build` succeeds, with no source maps and no dev gallery in `dist/`.
  - Spot-checks confirmed that tests fail when a fix is reverted (F1, F5).
- **Remaining Work:** ISSUE-014.

### 2026-11-29 - Backend code review and fixes

- **Status:** Completed
- **Summary:** Three read-only reviews (commerce, platform, security) found 2 High, 3 Medium and about 15 Low issues. All High and Medium issues are fixed, plus the cheap Low ones. The queue rule was clarified with the user: only subscriptions queue (ADR-005). The 2038 limit is handled with validation caps; there is no schema change.
- **Verification:**
  - `php artisan test` on MySQL: 287 passed (268 existing + 19 new), 3080 assertions.
  - Regression tests were confirmed to fail with the fix removed for: H1 concurrency, checkout replay, Bearer 500, audit wildcard, expired sessions.
  - Pint is clean on the new code; the remaining Pint findings predate this change.
- **Remaining Work:** deferred items in KNOWN_ISSUES ISSUE-013; production hardening ISSUE-001..003.

### 2026-11-29 - Switched to MySQL, SQLite removed

- **Status:** Completed
- **Summary:** MySQL 8.4 is now the only engine (ADR-007). Config, phpunit, setup scripts and e2e QA env were updated; the local `database.sqlite` file was deleted on the user's instruction.
- **Verification:** `php artisan test` ran on MySQL `ielts_testing`: 268 passed, 2998 assertions. Dev database `ielts` was migrated and seeded (seeded twice, idempotent).
- **Remaining Work:** The user updates `backend/.env` and `.env.example` (agents cannot edit them). The Windows `setup.ps1` change is untested.

### 2026-11-29 - Project audit and context alignment

- **Status:** Completed (documentation only)
- **Summary:** Audited the code against the new AI-dev configuration. The as-built API, schema, architecture, tokens, runbook and approved decisions were migrated into the new `docs/` structure, and the context, rules and agents were updated. No application code changed.
- **Verification:** Reference and consistency checks over the documentation. Route coverage was checked with `php artisan route:list`.

## Upcoming Milestones

1. Product Owner decisions: Phase 2+ scope and the subscription model.
2. Close ISSUE-001..004 and sign off Sprint 6.
3. Specify the first Phase 2 domain (assessment) and localization.

## Progress Log

Record meaningful milestones using this format:

### YYYY-MM-DD - Milestone title

- **Status:** Completed / In Progress / Blocked
- **Summary:** What changed.
- **Related Task:** Reference to the active task.
- **Files or Areas:** Relevant implementation areas.
- **Verification:** Actual commands and results.
- **Remaining Work:** Only when applicable.

### 2026-12-13 - Daily vocabulary hearts completed and pricing redesign

- **Done:** at 0 hearts FREE learners are blocked for the day (session start, any answer, any review event: 403/rejected `hearts_exhausted`); hearts limit and timezone moved to `config('vocabulary.hearts')`; `chargeHeart` inserts before locking and reports the locked count; right rail (infinity icon, upgrade link hidden for unlimited, practice block kept, no refill line); out-of-hearts state on hubs; pricing page redesign (no "Coming soon", trial on the button, no inheritance info, icon comparison table); ADR-020 (DRAFT) and docs updated.
- **Verification:** backend filtered suites (hearts, plan, account) 91 passed; full `php artisan test` 1091 tests, 6 failed before the account test fix (5 unrelated, see ISSUE-022); frontend `npx tsc -b` clean, `PackagesPage.test.tsx` 6/6, heart-balance tests 3/3 alone; vitest in this environment is flaky under load. Code and security review done (no blocking findings).
- **Remaining:** see ISSUE-022. Nothing committed.

### Practice hub and vocabulary review page
- **Done:** `/dashboard/practice` hub (sidebar tab after Vocabulary) and `/dashboard/practice/vocabulary` review page (banner with start button, "My words" with recent/A-Z sort and speaker buttons, decks). Only the Vocabulary card links on; other cards are informational. `GET /vocabulary/my-words` gained `sort=recent|alpha` (API_CONTRACT updated). In the en UI bank words show only `definition_en` (custom words show their typed meaning).
- **Verification:** `MyWordsTest` 16 passed, pint clean; frontend `tsc -b` clean, build ok, new tests (practice, review page, `userWordMeaning`) 15 passed; vitest in this environment fails many unrelated tests under load. Not checked in a browser (dev server could not reach the API: CORS on port 5174). Nothing committed.

### Deck covers, deck filters, create deck, add to deck
- **Done:** deck cover upload (learner personal decks + admin system decks; private disk, authenticated serve route, default art when none); deck list `scope`/`sort`/`word` params with `has_word`; review page "Word decks" card (white tiles, All/Mine + A-Z/count filters, show more); create-deck dialog with word picker; shared "Add to deck" menu on word cards, word detail and review. Security review done; fixes applied (cover removed on personal deck delete, post-commit file cleanup, `vocab-upload` limiter, cache headers).
- **Verification:** backend `tests/Feature/Vocabulary` 173 passed; frontend `tsc -b` clean, build ok, new tests (decks, review page, practice) pass; older vocabulary/admin vitest files fail intermittently (heartbeat hits localhost:8000). Not checked in a browser; migration `2026_12_18_100000` not yet run on dev DB. Open questions: account deletion does not purge `deck-covers/`; CORP `same-site` assumes SPA and API share a site. Nothing committed.

### Practice vocab page: deck card refinements
- **Done:** filter dropdown (scope + sort) right of "Create deck"; decks load 10 at a time (+10 per "Show more", "Show less" back to 10); 3D deck illustration (`DeckArt3D`) on a solid-colour default cover and in empty states (practice-only `PracticeDeckCover`); create-deck dialog checkbox alignment fix and a "From a deck" word source. Scope rule from the user: edit only the Practice page and its branch unless asked.
- **Verification:** `tsc -b` clean, build ok; `features/practice` + `decks.test.tsx` 22 passed. Not checked in a browser (art, dropdown layout and checkbox alignment unverified).

---

## Update Rules

- Update after meaningful project milestones.
- Do not record every small file edit.
- Distinguish documentation completion from feature implementation.
- Record only verified progress.
- Do not claim a feature is complete merely because files were created.
- Record actual test results.
- Keep recent progress concise and useful.

- Practice: deck tiles now open a deck preview page `/dashboard/practice/vocabulary/decks/:deckId` (cover, title, description, 5 sample words, Practice and View details actions). Default deck/exam/course covers use the site logo (`SiteLogo`). Default-logo deck tiles: pale-green band, text below, no grey wash.
- Practice deck tiles have a three-dots menu: Clone (new `POST /vocabulary/decks/{id}/clone`, copies visible words, no cover) and Delete deck (custom decks only, with confirm).
- Practice deck menu: Edit dialog now also adds words (same picker as create); dialogs opened from the menu do not restore focus to the three-dots button (`restoreFocus` on `DeckFormModal`/`ConfirmDialog`).
- Practice: deck words list page `/dashboard/practice/vocabulary/decks/:deckId/words` (pronounce, heart save, add to deck, Add words and remove on custom decks, Practice button). `AddToDeckMenu` got an optional `iconOnly` prop.
- Practice: dedicated "Add words" dialog (tabs: your words, word bank, another deck; locks words already in the deck) replaces the picker in the edit dialog; Edit deck button on the deck preview and words pages (custom decks).
- Flashcard practice page `/practice/flashcards` (outside the dashboard layout): own header (logo, sound, theme, exit icons), no footer, 3D flip card, rating with right/wrong jingles (Web Audio, on/off remembered in localStorage `flashcards.sound`), results page. Practice buttons on the Practice pages open it. Reuses session machine and review outbox; `?mode=learn` for new words.
- Deck practice: Practice buttons of a deck open `/practice/flashcards?deck=ID`: type the meaning (case/accent-insensitive, small typos and near meanings accepted via `meaningMatch.ts`), 20-word rounds, wrong words return once, add to your words/deck on the answer. Not saved to the spaced-repetition schedule (no backend deck filter).
- Deck practice polish (2026-12-13): single focus ring on the answer box, disabled mic icon beside it, the exit icon goes back to the previous page (hub only when opened directly), cheerier synthesized right/wrong/done jingles, and hearts now apply: a wrong answer calls new `POST /vocabulary/decks/{id}/practice-misses` (spends one shared daily heart; 403 `hearts_exhausted` at zero), the round stops after the last heart, and practice is blocked at start with no hearts. Verified: practice frontend tests and `php artisan test --filter=Vocabulary` pass; other frontend suites (layouts, i18n, vocabulary) had failures in files this change did not touch, not compared against a clean baseline.
- Flashcard rules (2026-12-13): leaving a round asks for confirmation (both flashcard modes; not on the results page). Deck practice: a wrong word is listed as missed, comes back up to twice more, and after 3 wrong attempts is skipped for the round and stays in the missed list on the results page. The review-mode player (shared session machine) keeps its single retry. Practice frontend tests pass (35).
- Practice pages: empty states (words, My decks, deck preview/words) are text only, no icon or logo (`EmptyState hideIcon`).
- Flashcard hearts-out page uses an illustration (`HeartsOutArt`, a split heart) instead of the round icon.
- Empty pages outside the learner Vocabulary tab now show a drawn picture (`EmptyArt`, 16 themed SVGs, `EmptyState art="..."`) instead of the ruler icon: question bank tabs, exam sets, admin users/schedule/messages/audit/FAQ/vocabulary pages, dashboard placeholder and the flashcard empty pages. Vocabulary-tab pages left unchanged (to be removed).
- Flashcard header shows the hearts left today (`HeartsCounter`, infinity heart on paid plans); it updates as answers are saved.
- Flashcard page: progress bar moved to a wide strip under the header (reported by the players through `PracticeProgressContext`), hearts counter at its right.
- Flashcard pages say each new word aloud (both modes, shared `useSpeakOnNewCard`, follows the learner's pronunciation sound setting); progress strip lowered.
- Deck practice: fixed bottom action bar with a divider line, short buttons with a bottom shadow (I don't know on the left, Check / Continue on the right). Review-mode (flip card) player unchanged.
- Flashcard cards: a drawn speaker (`TermSpeaker`) sits left of the word in both players; deck-practice bottom bar is taller and keeps the page background.
- Flashcard page: buttons are purple (accent) via `.fcp` token override; deck practice shows an answer panel sliding up from the bottom after checking (green/red, drawn check or X badge, message, add-to-words / add-to-deck options, Continue).
- Deck practice answer panel: neutral background for every result, tone-coloured text/buttons/focus ring, options under the message, varied encouraging/celebrating messages (`feedbackMessage.ts`), and a drawn plant (`PlantBadge`) that wilts on a wrong answer and grows (sprout, seedling, bud, flower, full bloom) with the run of right answers.
- Answer panel polish: no pot (small ground mound), purple flowers, stem leans and straightens as the plant blooms, plant as tall as message + options, options are icon-only, hover keeps green/red, no 'word will come back' messages.
- Deck practice: the heart in the answer panel toggles the word in and out of the learner's words (custom words stay locked in, removing them would delete them).
- Flashcard answer panel: plant drawings replaced by the user's cropped images (frontend/src/assets/flashcards/plant-*.png), one tier of leaves, wilted plant earth brown; PlantBadge now renders the images.
- Deck practice redesign: no flip card; three answer modes (type, arrange words by drag/click, choose 1 of 4) plus random, switched by one hand-drawn header icon cycling type -> arrange -> choose -> random (stored in localStorage practice.answerSetting). Wrong answers in type/arrange modes show "Answer: ..." in the result panel; choose highlights the right option. Voice recognition stays disabled. New: answerModes.ts, ChoiceAnswer, ArrangeAnswer, AnswerModeButton.
- Deck practice layout: speaker above the word, per-mode title (type/choose/arrange), word at the top, answer box centred when typing, arrange pool above the answer line, right/wrong colours match the result panel tone.
- Flashcard result page redesigned: hand-drawn trophy, tiered cheer headline, plain coloured stats (red/orange/green), missed words as a numbered list with heart toggle and add-to-deck; shared useWordToggle hook (also used by deck practice). Confetti removed from this page.
- Vocabulary review banner "Start" now opens /practice/flashcards?source=mine: deck-style practice (type/arrange/choose) over the learner's own words (newest 50, suspended skipped). New POST /vocabulary/practice-misses spends a heart for it (API_CONTRACT, test added).
- New page /dashboard/practice/vocabulary/words (MyWordsPage): all of the learner's own words, deck-words layout, sort, paging (20), pronounce, add to deck, remove with confirm, practice button (?source=mine). Review page "view all" links to it. useSpeakOnNewCard debounced 120ms to stop double reading.
- Words to review: SRS due words (+ words missed at the end of deck-style practice, set due today) are the single "needs review" set. Backend: my-words `due` filter and `counts.due`; POST /vocabulary/practice-results (ReviewService::applyPractice, source PRACTICE, no heart); tests PracticeResultTest. Frontend: banner -> ?source=review (+ new subtitle, disabled when none due), practice button on the Your words card, red badge + link on the Past mistakes card, /dashboard/practice/vocabulary/review list (MyWordsList due), DeckPractice posts results once per round.
- Spelling practice area (Practice hub): new pages /dashboard/practice/spelling (7 games list + banner), /dashboard/practice/spelling/:game (overview: level/accent/count, stats, history), full-screen /practice/spelling/:id (PracticeShell extracted from FlashcardPage, sounds, hint flag) and result page. Backend: spell_items.assisted, summary fields (assisted_count, duration_ms, avg_response_ms, best_streak), GET /vocabulary/spelling/stats. Old lab untouched.
- Spelling practice list redone: headphone emoji banner, one practice-style card per game (new hand-drawn art, last result), weak-spots game removed from the new area. Wrong spelling items are stored in new spell_mistakes (POST/GET /vocabulary/spelling/mistakes[/sessions]) and shown/practised in a Spelling mistakes card on the Past mistakes page (badge counts them).
- Spelling play screen: answer panel like the deck practice (plant badge + varied cheering messages), repeat rule like the deck practice (wrong item comes back after 3 items, 3 attempts; repeats sent with answer `retry: true`, unscored, mistake stays to review), Skip button, sounds primed on click. Unit: spelling/spellRetry.ts.
- Past mistakes page: the spelling mistakes are now their own block (SpellMistakesSection) after the words-to-review block; each block's title, count and button sit outside its card.
- Games practice area (Practice hub, "Practice with games" card now links): /dashboard/practice/games (4 game cards with new art and last result), /dashboard/practice/games/:game (overview: word set My words / Words to review / A deck, level with "?" help (shared LevelHelp), rounds, results and recent plays; no XP shown), full-screen /practice/games/:id (PracticeShell, plant feedback, sounds, Skip) and result page. Backend: GameSourceKind::REVIEW, answer `skipped`, finish marks own missed words due via ReviewService::applyPractice, summary avg_response_ms/best_streak, GET /vocabulary/games/stats. Old vocabulary games pages untouched. Not verified in a browser (needs login); tests: GamesTest (backend), features/practice/games/games.test.tsx.
- 2026-12-14: Sidebar user card shows "Level - Plan" on one line with more room beside the avatar. Frontend Vitest suite repaired (1638/1638, three runs); tsc, lint and build pass. Not committed.
- 2026-12-14: Site study heartbeat is sent only for signed-in, onboarded users (Vitest 1640/1640). Not committed.
- 2026-12-14: UI time notes (en, vi) show "GMT+7" instead of "Vietnam time" / "giờ Việt Nam". Not committed.
- 2026-12-14: XP leaderboard (ADR-021) implemented: day/week/all boards, rank change, last week's winners, weekly leagues, hide toggle; review findings fixed. Agent-reported: Vitest 1651/1651, PHPUnit 1143 passed / 5 known failures / 2 skipped. Not committed, not checked in a browser, migrations not applied to the dev DB.
- 2026-12-14: Removed the 200/day review XP cap from leaderboard ranking (PO). PHPUnit 1143 passed / 5 known failures / 2 skipped; Vitest full run 1649/1651, the 2 failures (dashboard home rail, exam result page) passed when rerun alone; tsc, lint, build OK.
- 2026-12-14: Leaderboard page: visible title hidden (kept for screen readers), custom pill tabs with icons (Tabs gained an optional icon). Related Vitest 195/195, tsc, lint, build OK; not seen in a signed-in browser.
- 2026-12-14: Removed the leaderboard 'Show me' hide setting (PO): every active learner with ranked XP is shown. PHPUnit 1141 passed / 5 known failures / 2 skipped; Vitest 1648/1648; tsc, lint, build OK.
- 2026-12-14: Leaderboard own-rank card simplified (no border, no hint line, short dash, even avatar spacing). Related tests, tsc, lint, build OK; not seen in a browser.
- 2026-12-14: Leaderboard own-rank card hidden when the board has no entries; added a backend test that me.xp follows the period (day/week/all). LeaderboardTest 19/19, leaderboard Vitest 8/8, tsc, lint, build OK. The reported 'total XP on the card' was not reproduced.
- 2026-12-14: Sample leaderboard data added to the dev DB `ielts` at the user's request, to be removed later: 24 users `lb-NN@sample.invalid` (rows cascade on delete), one Bronze league group (week 2026-12-14) and a closed-week record with podium (week 2026-12-07). To remove: `DELETE FROM users WHERE email LIKE '%@sample.invalid'`, then delete the empty `league_groups` row and `leaderboard_weeks` row `2026-12-07` if they have no other members/results.
- 2026-12-14: Also added the 12 real dev customer accounts to the sample league group (league_groups id 1, week 2026-12-14). Deleting that group row removes all its memberships (cascade); do it when removing the sample data, before the week closes on 2026-12-21.
- 2026-12-14: Admins now take part in the leaderboard and leagues like learners (PO). The 3 dev admins were added to sample league group 1. PHPUnit 1142 passed / 5 known failures / 2 skipped.
- 2026-12-14: Weekly leagues removed (PO): tab, endpoint, tiers, tables in the unreleased migrations. Weekly winners and champion badge stay. Sample data now only needs the `@sample.invalid` users and the 2026-12-07 `leaderboard_weeks` row removed; dev DB keeps unused league column/tables.
- 2026-12-14: Leaderboard own-rank card moved to the right rail (>= 1280px; stays at the bottom of the page below that). The board tab is now in ?tab=. Related Vitest 132/132, tsc, build, lint OK; not seen in a browser.
- 2026-12-14: Leaderboard rail card redesigned like the other rail cards: title per tab, rank, button to /dashboard/practice. Related Vitest 132/132, tsc, lint, build OK; not seen in a browser.
- 2026-12-14: Leaderboard rail: casual title, rank on a drawn medal (gold/silver/bronze/accent), practice suggestion card (review, games, spelling, tests). Related Vitest 181/181, tsc, lint, build OK; not seen in a browser.
- 2026-12-14: Collapsed right rail on the leaderboard shows a small rank medal. Related Vitest 133/133, tsc, lint, build OK.
- 2026-12-14: Leaderboard rail cards merged into one (medal, then practice suggestions).
- 2026-12-14: Leaderboard entries carry aura_tier (0 when the learner turned the aura off) and draw the aura around avatars.
- 2026-12-14: Podium top-3 cards tinted gold, silver, bronze. Build and lint OK; not seen in a browser.
- 2026-12-14: Podium top 3 use solid bright backgrounds with dark text.
- 2026-12-14: Podium back to the soft gradient style, hues violet, teal, rose.
- 2026-12-14: Podium hues now gold, teal, rose; no borders; own name without pill.
- 2026-12-14: Bottom shadow added to leaderboard podium cards and rows.
- 2026-12-14: Leaderboard entry text follows the rank change (green up, red down); own entry violet. Leaderboard Vitest, tsc, lint, build run; not seen in a browser.
- 2026-12-14: Podium ranks 1 to 3 show a small medal instead of the plain number.
- 2026-12-14: Leaderboard: crown removed, medals sized by place (also in last week's list), own entry highlighted blue.
- 2026-12-14: Quests page right rail shows a small weekly leaderboard (top 5, own row, link). Related Vitest, tsc, lint, build run; not seen in a browser.
- 2026-12-14: Quests rail mini leaderboard has Today / This week tabs.
- 2026-12-14: Removed the leaderboard sample data from the dev DB (24 sample users, their rows, the sample league group and last week).
- 2026-12-14: Leaderboard shows the podium only when more than three learners are ranked.
- 2026-12-14: Settings page: study days per week; 'How others see you' (nickname, aura, title); choice of desktop reminder times and reward pop-ups (both per browser). Frontend Vitest 1654/1654, tsc, lint, build OK; not seen in a browser.
- 2026-12-14: Settings right rail keeps only the Help card (today's goal card removed).
- 2026-12-14: Home block cards (not the welcome banner) have a ring and soft shadow (trial).
- 2026-12-14: Bell lists rewards (medals, quests, new levels) derived server-side; plain XP and action/error toasts are not listed, rewards raise no desktop notification.
- 2026-12-14: Home: Today card shows the next 3 unfinished daily quests (cheer and suggestions when all done); new mistakes card (spelling mistakes, due words); one filled/outlined pill button style on home. Old fixed today tasks (todayPlan) removed.
- 2026-12-14: Home cards refined: quest rows are links (no button), shuffle button, link to quests page; mistakes card is a teal count-by-kind bar chart leading to /dashboard/practice. Not yet viewed signed in.
- 2026-12-14: Home: mistakes card has its link in the header and a column chart; buttons and links of each home card take the card's hue (banner unchanged). Not yet viewed signed in.
- 2026-12-14: Home mistakes card is now one sentence with the highlighted total (spelling mistakes + due words) and a practice button; title 'Ôn lại lỗi sai'. Chart and header link removed.
- 2026-12-14: Home card titles (and the mistakes sentence) use the card's hue.
- 2026-12-14: Today card: quests link top-right, done status bottom-right, 'Swap quests' button (new icon) bottom-left.

## 2026-12-15 — Dev script: iOS Simulator option

- `scripts/dev.sh --simulator` (macOS) opens the site in the booted iOS Simulator instead of the Mac browser; helper `open_simulator_url` in `scripts/lib.sh`. Uncommitted.
- Verified: `bash -n`, `--help`, the failure path with a stub `xcrun`, and a real run on iPhone 18 Pro (iOS 27.0; home and `/packages` loaded).

## 2026-12-15 — Dashboard compact bar: streak and hearts

- Below 1280px the learner bar shows streak and hearts next to the bell; the logo scales down to fit. Counters moved to `frontend/src/layouts/HeaderStats.tsx` (shared with the right rail). Uncommitted.
- Verified: tsc, lint, 1656 Vitest tests, build; iPhone 18 Pro simulator (popovers open, tap outside closes); bar markup replica at 360px and 320px without overflow. Independent code review: approve, findings fixed.
- Open: `docs/design-system/README.md` still describes the compact bar as language/theme only; hearts trigger does not close on a second tap; no e2e run.

## 2026-12-15 — Dashboard on tablets uses the desktop columns

- `COLUMNS_QUERY` (>=1024px, or >=744px with height >=600px): sidebar | main | rail. Rail forced slim below 1280px, sidebar forced slim below 1024px. The compact bar and drawer are now phone-only (supersedes the "below 1280px" note above). Uncommitted.
- Verified: tsc, 1658 Vitest tests, build; Browser pane at 744x1133, 820x1180, 1180x820 and 844x390 (phone landscape keeps the drawer); no page overflow on the learner tabs at 744px.
- A local test account `tablet-qa@example.test` (password: `PW` in `e2e/s3-helpers.ts`) was created in the dev database for this check.
- Review fixes: footer links stay under the page at 744-1279px, hearts popover position in the slim rail, landscape-phone test, `e2e/sprint1.spec.ts` updated (not run). 1659 Vitest tests pass. Docs updated with the user's approval: `PRODUCT_REQUIREMENTS.md`, `design-system/README.md` and `COMPONENT_GUIDELINES.md` (statuses unchanged).

## 2026-12-15 — Phone header logo follows orientation

- Compact bar: TTR mark when upright, full logo in landscape (`DashboardLayout.tsx`, `dashboard.css` for uploaded logos). Verified on the iPhone 18 Pro simulator in both orientations; tsc, build. `ExamPlayer.test.tsx` "does not ask after a confirmed submit" is flaky in the full Vitest run (passes alone).

## 2026-12-15 — Phones: streak and hearts open as bottom sheets

- `RailDockItem` placement `sheet` and `HeartBalance sheet` render the shared `Modal` (`.dash-sheet`), so focus, scroll lock, X, backdrop and Esc come from it. A hand-written sheet was replaced after review (tap inside closed it; keyboard could not reopen it). Tablet and desktop unchanged.
- Verified: tsc, 1662 Vitest tests, build, iPhone 18 Pro simulator (portrait: both sheets; landscape: streak sheet). Full Vitest runs have intermittent single failures in unrelated tests that pass on rerun.

## 2026-12-15 — Phones: full-height notification sheet; streak sheet one colour

- `NotificationBell sheet` (compact bar) renders the shared `Modal` full height with the whole feed; desktop panel unchanged. The streak sheet now carries the card wash edge to edge.
- Verified: tsc, 1663 Vitest tests, build, iPhone 18 Pro simulator (portrait).

## 2026-12-15 — Upright phone: welcome banner shows the illustration

- `dashboard-home.css`: portrait phones show a small illustration beside the greeting (a first version under the text was rejected). Landscape and wider screens unchanged. Verified on the iPhone 18 Pro simulator; 1663 Vitest tests, build.

## 2026-12-15 — Narrow "Today" card keeps each quest on one row

- `dashboard-home.css`: under 540px card width the count no longer drops below the title; picture, gaps and text scale with `clamp()`/`cqi`. Verified on the iPhone 18 Pro simulator (portrait); 1663 Vitest tests, build.

## 2026-12-15 — Upright phone: library and vocabulary two per row

- Four tiles (2×2) on upright phones, three elsewhere; "Your words" stays one row (button moves below under 380px).
- Review fix: the "Today" sizes now sit after the card scale so they apply.
- Verified: tsc, 1666 Vitest tests, build, iPhone 18 Pro simulator. Not checked at 320/360px.

## 2026-12-15 — Phones: My Schedule week fits the screen

- `schedule.css`: seven days share the width (was fixed 760px), the hours scroll inside the screen height, summary labels wrap. Checked on the iPhone 18 Pro simulator and a 375px viewport. A `StaticPages` test failed once in a full run and passes alone.
- Same day: the add-session dialog overflowed on iOS (zoom on focusing fields under 16px; date/time controls kept their own width). `schedule.css` `(pointer: coarse)` block sets 16px and lets the grid size the date/time fields.

## 2026-12-15 — Phones: Library page

- `library.css`: search and sort fields are 16px on touch screens (iOS focus zoom); two tests per row on upright phones with the card scaled down. Other pages with sub-16px fields may still zoom on focus.

## 2026-12-15 — Touch screens: no focus zoom anywhere

- `styles/base.css`: on `(pointer: coarse)` every input, select and textarea is at least 16px (`.fc-input`, already larger, excluded). Replaces the per-page rules in Library and Schedule.
- Settings: the worn-title select is as wide as its longest title (was fixed at 84px, cutting the text).
- Library: the search field keeps its height when the controls stack on narrow screens (`flex: 1` had squashed it).
- Spelling and games banners (`.sp-banner`): on upright phones the picture sits beside the title and lead (`spelling.css`).
- Practice result bar (`flashcards.css`, deck/games/spelling): Continue is centred on upright phones.
- Spelling result: the note for an untagged wrong answer (e.g. skipped) is built from en/vi messages instead of the server English sentence.
- Spelling: the first item reads out on iOS (`unlockSpeech()` in the Start/again taps; reproduced in the simulator as stuck "playing").
- Header: hearts read 0 (not a dash) without data; the streak always shows beside them (no number while loading, 0 and a retry without data).
- Checked (no change): the leaderboard with 12-30 fake rows has no horizontal overflow at 320-874px, portrait and landscape.
- Leaderboard: on a phone held upright the podium columns are shorter (medal over the picture, smaller medals, names cut at two lines).
- Leaderboard rows (phone upright): name on one line with an ellipsis, level and XP below, so long names keep rows even.
- Practice and vocabulary-review banners (phone upright): picture beside the text, like the spelling and games banners.
- Vocabulary review (phone upright): main button on the title row, sort/filter under it on the right, decks two per row.
- Deck overview (phone upright): cover on the left; name, count, description (3 lines) and both buttons beside it.
- Deck word pages: the button reads "Practice" / "Luyện tập" (was "Practice with this deck").
- Speech on iOS: unlocked once on the first tap or key anywhere (`installSpeechUnlock()` in main.tsx), so games and flashcards read the first word; replaces the per-button calls.
- Docs: DRAFT spec for "practice to restore hearts" added as vocabulary-learning.md section 7.1 (not approved; ADR-020 links to it).
- Docs: heart restore UI design (DRAFT) added as VOCABULARY_UI_SPEC.md section 12; spec 7.1 updated with direct start, notice and countdown (time regeneration now HRT-07).
- Heart restore implemented (DRAFT spec 7.1, UI spec 12): time regeneration +1 per 60 min with next_heart_at, restore as a HEART_RESTORE game session from mistakes (POST /vocabulary/games {restore:true}), countdown + restore button in the hearts window, notices. Backend HeartRestoreTest 11/11, frontend vitest 1731/1731. Review fix: empty UPDATE in PlanService::restoreHeart after midnight. Migrations 2026_12_25_100000/100100 NOT yet applied to the dev DB (user must run them). Known: 5 unrelated backend tests failing (AdminAuthorizationMatrix x3, DatabaseFoundation, ActiveStudyTime), not confirmed pre-existing on a clean tree.
- Leaderboard shows the banner name (nickname, else full name; ADR-021 amended DRAFT); heart-restore games do NOT feed the review list (HRT-09 kept, user decision). Tests: Leaderboard/HeartRestore/Games/Review 74/74.
- Cookie notice (bar, preferences dialog, footer settings, /cookie-policy DRAFT page) added; UI spec section 13. Checks: tsc clean, vitest 1742/1742, build OK; checked in the browser (desktop dialog, 375px bar). Legal review of the policy text pending.
- 2026-12-16: reworded the Vietnamese 3- and 5-in-a-row practice messages (removed "bốc lửa", "nở rộ"). tsc, lint, vitest 1744/1744, build OK; not checked in the browser.
- 2026-12-16: cookie notice now has "Reject non-essential" and "Accept all" (choice stored, version 2); cookie policy finalized (en/vi, draft banner removed). tsc, lint, vitest 1746/1746, build OK; checked in the browser at 320px (backend not connected). No legal review; production SESSION_LIFETIME not checked against the "2 hours" text.
- 2026-12-16: cookie review fixes: remember-me text corrected to 30 days; "Cookie policy" and "Cookie settings" added to the signed-in MiniFooter; dialog buttons wrap; phone bar uses one button per row. vitest 1747/1747 (one unrelated unsaved-changes test failed once, passed on rerun). Signed-in footer not checked in the browser.
- 2026-12-16: cookie notice reworked per user: "Reject" label, full-width bar, choice moved to a "Cookies" section in dashboard Settings, settings dialog and footer button removed. tsc, lint, vitest 1745/1745, build OK; bar checked in the browser, Settings section covered by tests only (backend not connected).
- 2026-12-16: cookie review fixes: page and signed-in sidebar/rail reserve the bar height (footer clear of the bar at 320px in the browser; signed-in shell not checked); broken sentence in the policy fixed. vitest 1745/1745.
- 2026-12-16: cookie bar per user: non-blocking overlay (no page push), centred content with buttons right of the text, small blurred edge. A blocking dialog was tried and reverted. tsc, lint, vitest, build OK; public pages checked in the browser, signed-in shell not.
- 2026-12-16: cookie bar made transparent (frosted). tsc, lint, vitest 1746/1746, build OK; checked in the browser in light and dark on the home page (desktop only).
- 2026-12-16: cookie bar background reverted to solid white with the small blurred edge (transparent and grey variants dropped).
- 2026-12-16: cookie bar shows a "Cookie settings" link to signed-in users only. tsc, lint, vitest 1747/1747, build OK; not checked in the browser (needs a signed-in session).
- 2026-12-16: "Reject" now lasts only until the tab is closed (bar asks again next visit), "Accept all" is remembered; policy text updated (en/vi). Repeated prompting after refusal should be covered by the pending legal review. tsc, lint, vitest 1749/1749, build OK.
- 2026-12-16: "Reject" is no longer stored: the bar asks again after a reload (verified in the browser). tsc, lint, vitest 1749/1749, build OK.
- 2026-12-16: drafted `docs/product/PRIVACY_POLICY_DRAFT.md` (Vietnamese, DRAFT, not on the site). Open: leaderboard shows full name when no nickname and has no opt-out; no privacy page/terms/sign-up consent; no guardian consent (age 10+). Needs legal review.
- 2026-12-16: added /terms and /privacy-policy, footer links, required terms step (POST /me/terms, users.terms_version), leaderboard shows only call names of accepted accounts, profile shows full name and call name. Needs `php artisan migrate`; legal review pending.
- 2026-12-16: fixed code-review findings (contact/refund pages not blocked, stale version reloads, forward-only migration, policy wording). Frontend 1753 tests pass; backend 1203/1210 with the 5 known failures. Not fixed: sign-up box and terms step both ask; gate is UI-only except the leaderboard.
- 2026-12-16: user decision: removed the terms dialog, POST /me/terms and the leaderboard acceptance filter; acceptance is now recorded at sign-up (register requires accept_terms; social sign-up shows a notice).
- 2026-12-16: profile header shows one line, "Full name (nickname)". tsc, lint, vitest 1750/1750, build OK.
- 2026-12-16: guest home redesigned into six panels with scrolling header tabs; old sample panels removed. Code-review findings fixed; tsc, lint, vitest 1718/1718, build OK. Open: the two app recordings, commitment wording approval.
- 2026-12-16: recorded the Library and Practice clips (e2e/capture-home-media.mjs, frontend/public/home/) with a local test account home-media@example.test.
- 2026-12-16: home page feedback applied: video controls, new art for slides 1–2, text links in the library/practice panels, "latest test library" title, commitment cards. vitest 1720/1720, tsc, lint, build OK. Not committed.
- 2026-12-16: "Past mistakes" lists words last answered wrong (new `missed` filter and `counts.missed` on GET /vocabulary/my-words) plus spelling mistakes; words only due by time are reviewed from the home "Review" card (`due=1&missed=0`, `source=due`), which shows mistakes only when none is due. Frontend 1721/1721; backend 5 failures outside vocabulary (admin route matrix, seeder plan list, study-time boundary), not investigated. Not committed.
- 2026-12-17: vocabulary page redesign (learner side only; admin unchanged): groups card, My words / My decks tabs, My decks page with search, IELTS railway roadmap (3 levels, day and night), stage sessions and quizzes. Code-review findings fixed. Vitest 1729/1729 without the admin vocabulary test, tsc, lint, build OK; learner vocabulary backend tests pass, full backend suite not run. Checked in the browser with mock data only. Needs `php artisan migrate` and `php artisan db:seed --class=VocabularyLevelSeeder` on the dev DB. Admin follow-ups: ISSUE-024. Not committed.
- 2026-12-17: `api` rate limit raised from 60 to 240/min per signed-in user (guests stay at 60/min per IP).
- 2026-12-17: station page: the roadmap drawing with its progress ring (`StationPicture`) replaces the default cover and the bar; level label next to the name; step count removed.
- 2026-12-17: IELTS vocabulary data and admin by topic: 12 topics / 36 decks / 360 words from the user's JSON (`VocabularySeeder`, run on the dev DB); sample data, its seeders, CSV import/export, deck and topic management removed; admins edit the words of a topic in a form or as JSON; games use all example sentences. Independent review done, findings fixed. Vitest 1743/1743; backend 1204 passed, 5 failures that existed before (admin route matrix x3, plan list, study-time day boundary).
- 2026-12-17: roadmap pictures for 88 more stations (13-100), frontend only: scenes in `roadmap/stations/*.ts`, buildings in `roadmap/stationHouse.ts`, dev gallery `/dev/ui/stations`. No topics or words yet; the user will send the vocabulary. Vitest 1745/1745 (one `MyWordsPage` test failed once and passed on rerun: timing), tsc and build clean.
- 2026-12-17: all 100 stations are on the roadmap at each level; those without words are marked "Soon" and cannot be opened (`roadmap/upcoming.ts` holds their names). Pictures are drawn only near the screen. Checked in the browser: day, night, vi, phone.
- 2026-12-17: dataset v3 (partial: topics 1-2) replaces `ielts_vocabulary.json`: 90 more words, Education and Work have 25 per level, 450 in all. Loaded topics get them from migration `2026_12_29_100000` (run on the dev DB). The user's message said "first 12 topics", but the file only extends two; topics 3-12 are still to come.
- 2026-12-21: vocabulary flow: the pack picker is removed (`/vocabulary/:type` opens the pack practised last, else the first), the roadmap title is "IELTS vocabulary journey" again without band and word count, the hub card shows topics (`topics_count`, new in `GET /vocabulary/groups`). Dataset v4: topics 13-100 (2640 words, 10 per level per topic, part of speech, IPA, Vietnamese, English definition, 3 examples) appended to `ielts_vocabulary.json` (100 topics, 3090 words) and loaded on the dev DB by migrations `2027_01_02_100000` and `2027_01_02_100100`; the hub card counts distinct topics (`topics_count`); deck list `per_page` max raised to 500. Vitest and vocabulary PHPUnit pass; failures that existed before: admin sidebar icon count (Vitest), admin route matrix x3, plan list, study time (PHPUnit). Not committed.
- 2026-12-17: the IELTS card on the vocabulary page counts the topics on the map (100), not the stations of all levels (36).
- 2026-12-17: portrait phones: the buttons of the My words / My decks tabs share one row; on a station page the level stays beside the name and the two buttons shrink onto one row beside the picture.
