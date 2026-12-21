# Known Issues

## Purpose

Record confirmed technical issues and recurring implementation
blockers that are useful across tasks.

This file is not the product backlog or a replacement for bug tracking.

## Active Issues

Seeded on 2026-11-29 from the Phase 1 security review (`docs/qa/security-review.md`), the former backlog and release notes (git history, `53f32c0`), and a read-only repository audit.

### ISSUE-001 - Unsafe production cookie and origin defaults (SEC-01)

- **Status:** Open
- **Severity:** High (deployment)
- **Discovered:** 2026-11-28
- **Affected Area:** `backend/config/session.php`, `sanctum.php`, `cors.php`
- **Description:** The session cookie (and, since 2026-12-01, the 30-day "remember me" cookie) is not `Secure` unless `SESSION_SECURE_COOKIE` is set, and the stateful and CORS defaults trust localhost origins.
- **Impact:** Sessions can be exposed, or login fails in production if the environment is incomplete.
- **Root Cause:** Development-oriented defaults.
- **Resolution:** Production environment settings are listed in `docs/qa/security-review.md` SEC-01 and `docs/operations/RUNBOOK.md`.
- **References:** SEC-01

### ISSUE-002 - Deployment hardening gaps (SEC-02..05)

- **Status:** Open
- **Severity:** Medium
- **Discovered:** 2026-11-28
- **Affected Area:** Backend configuration and middleware
- **Description:**
  - SEC-02: the test payment provider is blocked only when `APP_ENV=production`, so a staging environment with the flag lets customers self-pay.
  - SEC-03: no trusted proxies or trusted hosts are configured.
  - SEC-04: no security headers (CSP, HSTS, nosniff, Referrer-Policy, frame-ancestors).
  - SEC-05: session revocation works only with `SESSION_DRIVER=database`.
- **Impact:** Must be closed before go-live.
- **References:** `docs/qa/security-review.md`

### ISSUE-003 - Low and informational security findings (SEC-06..16)

- **Status:** Open
- **Severity:** Low / Info
- **Description:**
  - Registration reveals that an email exists.
  - The contact limiter can be bypassed by rotating emails.
  - `composer audit` has never run.
  - ~~`e2e/node_modules` is tracked in git~~ (untracked and ignored on 2026-11-29).
  - Logo handling falls back without GD.
  - Reset and verify tokens appear in URLs.
  - Request-derived host in the logo URL and sitemap.
  - The webhook uses a single static secret.
  - QA credentials are in the e2e scripts.
  - Sessions are not encrypted, and `LOG_LEVEL` defaults to debug.
- **References:** `docs/qa/security-review.md`

### ISSUE-004 - Sprint 6 QA not signed off; Sprint 3 fixes unverified

- **Status:** Open
- **Severity:** Medium
- **Discovered:** 2026-11-28
- **Affected Area:** Release readiness
- **Description:** Fixes S3-01..S3-07 (login and session probe, menu keyboard access, axe, logout redirect, throttle counting) were delivered but never re-verified on real servers.
  - The `e2e/sprint3-fixes.spec.ts` and `s6-*.spec.ts` specs exist, but no results have been committed.
  - No Sprint 6 regression or release report exists.
- **Impact:** Phase 1 is a release candidate, not released.
- **References:** `docs/qa/sprint-3.md`, `e2e/`

### ISSUE-005 - No CI pipeline

- **Status:** Open
- **Severity:** Medium
- **Affected Area:** Repository
- **Description:** There is no `.github/` or other CI. All tests (PHPUnit, Vitest, Playwright) are run manually. Playwright runs on Microsoft Edge only and requires servers that are already running.

### ISSUE-006 - Tests never run on MySQL

- **Status:** Resolved 2026-11-29
- **Severity:** Medium
- **Affected Area:** Backend tests and database portability
- **Description:** Tests used in-memory SQLite, and development used SQLite. As a result, LIKE escaping in the package search behaved differently from MySQL.
- **Resolution:** SQLite was removed and MySQL 8.4 is used everywhere (ADR-007). With MySQL, `addcslashes` escaping is correct, since backslash is the default escape character.
- **Verification:** `php artisan test` on `ielts_testing`: 268 passed.
- **References:** ADR-007

### ISSUE-007 - No localization layer

- **Status:** Open
- **Severity:** Medium (relative to the proposed en/vi requirement)
- **Affected Area:** `frontend/src/**`
- **Description:** All UI strings are hardcoded English; no i18n library is installed; `users.locale` is never read; money and date formatting is duplicated in three places.
- **References:** `docs/product/LOCALIZATION.md`

### ISSUE-008 - Misleading Laravel Boost agent stubs

- **Status:** Resolved 2026-11-29 (replaced with a pointer to project instructions)
- **Severity:** Low
- **Affected Area:** `backend/CLAUDE.md`, `backend/AGENTS.md`
- **Description:** Both files contained stock text telling agents to install Laravel Boost, which is not approved (ADR-009).

### ISSUE-009 - Source code references deleted documentation

- **Status:** Open
- **Severity:** Low
- **Affected Area:** About 13 frontend code comments and `frontend/src/styles/tokens.contrast.test.ts`
- **Description:** Comments cite `docs/design/*.md` and `docs/DECISIONS*.md`, which moved to `docs/design-system/` and `docs/decisions/`. Fixing them requires a source code change (separate approval).

### ISSUE-010 - Frontend hygiene

- **Status:** Open
- **Severity:** Low
- **Description:**
  - TypeScript `strict` is not enabled in `frontend/tsconfig.app.json`.
  - Dead files: `src/App.css`, `src/index.css`, unused assets.
  - Unused code: `RequireVerified` (`FEATURES.accountArea` was removed from `features/constants.ts`).
  - Admin has a second UI kit (`features/admin/ui.tsx`).
  - Breakpoint outliers (768/1023px).
  - `robots.txt` does not disallow `/admin`, `/cart` or `/checkout`.
  - Lint warnings.
  - Dashboard home sends about 16 API requests per load; in dev, React StrictMode mounts twice and TanStack Query aborts and re-sends every request that takes a `signal`, so about 30. The `api` limiter was raised from 60 to 240/min per signed-in user on 2026-12-17 (the user's decision) because a few page loads within a minute gave 429. Reducing the number of requests is still open.

### ISSUE-011 - Backend hygiene

- **Status:** Open
- **Severity:** Low
- **Description:**
  - `User` uses `HasApiTokens` without a `personal_access_tokens` table.
  - The legacy `faq` website setting is still seeded.
  - `faqs.scope` is unchecked free text.
  - `bootstrap/cache/routes-v7.php` can go stale and hide route edits (run `php artisan route:clear` when routes look wrong).
  - `backend/.env.example` lacks variables added in Sprints 2–5 (see RUNBOOK).
  - The sitemap lists `/faq`, but the SPA has no such route.

### ISSUE-012 - Windows-only QA environment scripts

- **Status:** Open
- **Severity:** Low
- **Affected Area:** `e2e/qa-env.sh`, `e2e/qa-env-s6.sh`, `e2e/s3-helpers.ts`
- **Description:** They hard-code Windows paths (WinGet PHP, `cygpath`, `C:/Users/...`). The Playwright config uses `localhost`, while `scripts/` recommends `127.0.0.1`.

### ISSUE-013 - Backend code review 2026-11-29: deferred items

- **Status:** Open
- **Severity:** Low
- **Discovered:** 2026-11-29 (code review of the backend)
- **Description:**
  - `EntitlementService::consume()`: under concurrency the same idempotency key can charge two different entitlements, because the unique index is `(user_entitlement_id, idempotency_key)`. Nothing calls `consume()` yet; fix it before the exam module uses it (unique `(user_id, feature_key, idempotency_key)` plus catching the violation).
  - `PaymentConfirmationService` records events with `insertOrIgnore`, which hides non-duplicate MySQL errors.
  - The rejection audit is rolled back when `transition()` runs inside an outer transaction.
  - Admin endpoints that type-hint a plain `Request` (`PaymentConfirmationController`, `SettingsController::index/show`) rely on `role:ADMIN` only, without the second `admin-access` gate check. Not exploitable today.
  - Login throttling has no per-account cap that is independent of the IP.
  - Changing the account email does not notify the old address.
- **Security status (re-check of `docs/qa/security-review.md`):**
  - SEC-05 is effectively fixed: Sanctum `AuthenticateSession` ends other sessions after a password change, whatever the session driver.
  - SEC-09, SEC-10 and SEC-12 are partly fixed.
  - SEC-01..04, 06..08, 11, 13..16 are still open, mostly production configuration.
- **References:** `docs/qa/security-review.md`, ISSUE-001..003

### ISSUE-014 - Frontend code review 2026-11-29: deferred items

- **Status:** Open
- **Severity:** Low
- **Discovered:** 2026-11-29 (frontend code review)
- **Description:**
  - **Deployment headers** are not set on whatever serves `frontend/dist/` (same as SEC-04 and SEC-11): CSP, `frame-ancestors`, Referrer-Policy, HSTS, nosniff. A CSP needs the hash of the inline theme script in `index.html`.
  - **Reset and verify tokens** stay in the URL and in browser history. Remove them from the URL after reading.
  - The guest-cart items (logout, discard confirmation, merge) are moot: the guest cart was removed on 2026-11-29 (DEC-009).
  - **FAQ reorder** is limited by the backend to 200 ids per scope.
  - **`robots.txt`** does not list `/reset-password` or `/verify-email`.
  - **`npm audit`** is not run in CI.
  - **Cart merge (Low, from the final re-review):**
    - When the cart is empty, `runMerge` lifts the gate but keeps stale in-memory guest items.
    - Logout then login while a merge is still in flight can skip the merge with no message.
    - Focus is lost when the merge alert unmounts on "Try again".
- **References:** `docs/qa/security-review.md`

### ISSUE-015 - Overview redesign (UI-001) review: deferred items

- **Status:** Open
- **Severity:** Low
- **Discovered:** 2026-11-30 (code review of UI-001)
- **Affected Area:** Guest Overview page, public header.
- **Description:**
  - **Recordings:** `frontend/public/home/` clips show local sample data (one published listening test) in the light theme and English only; record again with `e2e/capture-home-media.mjs` when the content or UI changes.
  - **Commitment copy:** the panel is titled "commitment to quality"; its six cards are proposed wording (reviewed content, estimated band progress, support) that the product owner has to confirm against real practice.
  - **CTA fade-in:** hero CTAs are at opacity 0 for up to ~1.8s after a slide change while still focusable, so a Tab in that window lands on an invisible button and focus ring.
  - **Header fit:** 1024px Vietnamese header fits by estimate (~940 of ~960px); no e2e overflow check at 1024px (guest and signed in) or 320px; a wide admin logo or long account name relies on logo shrinking.
  - **Intro fallback copy:** without `hero_title` / `site_name` settings the intro overline equals the fallback title.
  - **Logo contrast:** a dark admin-uploaded logo would be hard to see on the navy header.
  - **Pre-existing:** the hero backdrop drift (`hslider-drift`) still loops indefinitely (reduced-motion users excluded).
- **References:** `docs/design-system/README.md`, `.claude/context/execution/PROGRESS.md` (2026-11-30)

### ISSUE-020 - Plans and quotas (ADR-018): open items

- **Slots held by untimed attempts:** an uncounted IN_PROGRESS attempt without a deadline (Practice) holds a quota slot until the 7-day idle abandon. There is no abandon endpoint. Needs a product decision (shorter idle for uncounted attempts, or `POST /attempts/{id}/abandon`).
- **Credit-pack holders** fall to FREE; packages need tiers set (seeded sample packages were tagged in the dev DB only).
- **Refund guard** (`PaymentConfirmationService`, `EntitlementService::hasConsumption`) still reads `tests_used`, which exams no longer increment.
- **Band seed values** (`BandConversionSeeder`) are indicative and unverified; no OVERALL band for full mocks; no admin UI for `band_conversions`.
- **Full mock timing:** the server enforces one attempt-wide deadline, no per-section timers.
- `entitlement.cost` remains in exam config defaults and validation but has no effect.
- Progress `range=all` loads every attempt into memory (fine at current volume).
- Vietnamese strings for plans, Library and Progress need native review.

### ISSUE-022 - Daily vocabulary hearts (ADR-020): open items

- **Reviews are charged only on `AGAIN`:** the rating is client-chosen, so a FREE learner who never picks AGAIN is not limited by hearts. Needs a product decision (charge per review event, or a server-derived signal).
- **Same-day downgrade:** unlimited tiers still count wrong answers (up to 255), so a PLUS learner who lapses to FREE the same Vietnam day may start with hearts already spent. Skipping the increment for unlimited tiers would fix it (tests expecting 255 would change).
- A FREE `daily_limit` above 255 in `config/vocabulary.php` would never be reached (column is unsigned tiny integer).
- "Practice to restore hearts" is a placeholder (future feature). Paid pricing buttons have no event until a payment provider exists; 7-day trial, recurring charge, cancellation and failed-charge behavior are not implemented.
- Dangling i18n keys `nav.heartsFull`, `pricing.features.premiumVocabularyUpgrade`; `BASIC_VOCABULARY_DAILY` in `plans.ts` duplicates the config value (display only).
- Not checked: pricing page in a real browser (dark mode, 320px, sticky header under a fixed site header), Vietnamese review, Playwright.
- Unrelated backend failures seen in the full run on 2026-12-13: `AdminAuthorizationMatrixTest` x3 (404), `DatabaseFoundationTest` seeder plan codes (VND plans), `ActiveStudyTimeTest` day boundary.

### ISSUE-021 - Schedule and notifications (ADR-019): limitations

- Items spanning several days are drawn only on their start day in the calendar.
- Desktop notifications can repeat across several open tabs of the same browser profile (raised keys live in localStorage per browser).
- Popups depend on a 60-second poll: background tabs may be throttled, nothing is delivered after the browser or tab closes (needs Web Push, a separate decision under ADR-009).
- All-day events are anchored to the admin's local midnight sent as UTC instants, so learners in another time zone may see the day shifted.
- A scheduled exam of a skill not yet served appears on the calendar but not in the Library catalog.
- `notification_reads` rows are never purged; events are hard-deleted so orphan read rows can remain.
- Course enrollment has no plan or entitlement check (courses are a placeholder).

### ISSUE-023 - Leaderboard (ADR-021): open items

- **Status:** Open
- **Severity:** Medium
- **Description:**
  - Ranked XP has no daily cap (PO decision 2026-12-14): review, game and spelling-lab XP can be farmed by a script and win the week.
  - No admin way to hide one learner or remove an abusive nickname or picture short of suspending the account.
  - Learners cannot hide themselves (PO decision 2026-12-14): nickname and picture of every active learner with XP, minors included, are visible to other learners. A migration run before this change leaves an unused `show_on_leaderboard` column, and (leagues removed 2026-12-14) unused `league_tier` column and `league_groups` / `league_members` tables (sample rows removed 2026-12-14).
  - Board requests rank every learner for two periods; no caching.
  - Not checked in a browser.
  - The dev database needs `php artisan migrate`; the scheduler must run for the weekly close. If the backfill ran before the cap was removed, older days stay capped.
  - Reported 2026-12-14: "Page not found" sometimes appears when switching tabs. Not reproduced; every internal link has a route. Possible cause (unverified): the dev router keeps its old route table after hot reload.

## Resolved Issues

- 2026-12-14: Guests (and users without finished onboarding) sent `POST /api/v1/progress/heartbeat` and got 401/403 on every page. `useSiteStudyHeartbeat` now sends nothing for them, including no closing beat on sign-out.

- 2026-12-14: about 130 Vitest cases failing. Mostly the site study heartbeat running in every app test (now mocked in `test/setup.ts`), plus stale assertions, a locale leak between tests, a time-of-day dependent schedule test and a dismiss race in the social error test. 1638/1638 pass.

- 2026-12-09: Dashboard home crashed with "Something went wrong" (`RangeError: Invalid Date` in `TodayGoalRail`, which parsed the full `progress/summary.to` timestamp as a date). Fixed; covered by `dashboard.home.test.tsx`.
- ISSUE-006, ISSUE-008 (see above).
- 2026-11-29 frontend review fixes:
  - The uploaded logo now shows on the site (`logo_url`).
  - Checkout waits for the guest-cart merge, with Try again and Discard.
  - A different user logging in no longer sees cached data from the previous account.
  - Undo restores the right cart item.
  - Coupon codes can be 64 characters.
  - Admin errors are no longer silent, and the unsaved-changes guard re-arms after saving.
  - Admin forms check the server limits (validity, coupon dates and usage limits).
  - The password limit counts UTF-8 bytes and accepts accented letters.
  - The `mailto` link is encoded.
  - Contact draft and checkout key are cleared on logout and on session expiry.
  - Smaller fixes: aria-controls, mobile menu, reduced motion.
- 2026-11-29 code review fixes (tests in `tests/Feature/Commerce/SubscriptionQueueTest.php`, `ConcurrentConfirmationTest.php`, `tests/Feature/Admin/AdminInputHardeningTest.php`, `tests/Feature/Auth/AuthHardeningTest.php`):
  - Concurrent confirmations no longer overlap subscriptions (locking reads under InnoDB REPEATABLE READ).
  - Only subscriptions queue.
  - A refund moves queued subscriptions up.
  - Same-key checkout race replays the order.
  - Validity, coupon date and limit caps (2038 TIMESTAMP and UNSIGNED INT).
  - Public settings cache is cleared after commit.
  - A Bearer header gives 401 instead of 500.
  - Logo re-encoding is mandatory when GD is available.
  - Disabled test provider cannot be admin-confirmed.
  - Smaller input fixes: FAQ `ids` list, id length, audit wildcard, request-id length, password bytes, expired sessions hidden.

## Issue Record Format

### ISSUE-XXX - Short issue title

- **Status:** Open / Investigating / Resolved / Won't Fix
- **Severity:** Critical / High / Medium / Low
- **Discovered:** YYYY-MM-DD
- **Affected Area:** Relevant feature or technical area.
- **Description:** What is actually wrong.
- **Reproduction:** Steps or conditions, when available.
- **Impact:** User or system impact.
- **Root Cause:** Confirmed cause, or Unknown.
- **Resolution:** Actual fix, if resolved.
- **Verification:** How the resolution was verified.
- **References:** Relevant files, tasks, or documents.

## Recording Rules

- Record confirmed issues or meaningful technical blockers.
- Mark unknown root causes explicitly.
- Do not report assumptions as confirmed defects.
- Do not duplicate ordinary feature requests.
- Do not store credentials, secrets, or sensitive personal data.
- Update issue status when its state changes.
- Remove or archive stale information only when its disposition
  is clear.

### ISSUE-016 - Turnstile keys and site phone not configured yet

- **Status:** Open
- **Severity:** Medium (before production)
- **Discovered:** 2026-11-30
- **Description:** The contact forms use Cloudflare Turnstile (ADR-011). Until `TURNSTILE_SECRET_KEY` (backend) and `VITE_TURNSTILE_SITE_KEY` (frontend build) are set, the widget is hidden and the server does not require a token, so only the honeypot and rate limit protect the form. Production must set both (see `docs/operations/RUNBOOK.md`). The Zalo button stays hidden until a site phone is set in Admin → Settings. The privacy policy draft should mention Cloudflare Turnstile. The site phone is no longer displayed on pages (user decision 2026-11-30), but it is still readable in the Zalo button link (`zalo.me/<phone>`) and in the public settings API; the user accepted this. The Facebook/TikTok/YouTube icons (footer, overview contact card, contact page) are styled as round icons but are not links yet; wire them to the `social_*` settings (add a TikTok setting) when the URLs exist.

### ISSUE-017 - Google/Facebook OAuth not configured yet

- **Status:** Open
- **Severity:** Medium (before production)
- **Discovered:** 2026-12-01
- **Description:** Social sign-in (ADR-012) needs OAuth apps in Google Cloud and Meta for Developers with the callback URLs registered and `GOOGLE_CLIENT_ID/SECRET`, `FACEBOOK_CLIENT_ID/SECRET` set in `backend/.env` (see `docs/operations/RUNBOOK.md`). Until then the buttons are shown but answer "This provider is not available right now", and the real round trip is untested. The privacy policy draft must mention Google and Facebook sign-in. Vietnamese social-sign-in copy needs native review.

### ISSUE-018 - "Remember me" shares one token per user

- **Status:** Open (accepted trade-off, pending product confirmation)
- **Severity:** Low (UX)
- **Discovered:** 2026-12-01
- **Description:** Laravel keeps one `remember_token` per user. Logout, password change/reset, suspension and revoking sessions rotate it, which ends "remember me" on every device, including the device that revoked other sessions (it stays signed in only until its session expires). Email change does not rotate it.
- **Impact:** Remembered users may be asked to sign in again sooner than 30 days after signing out elsewhere.
- **Resolution:** Accept, or later move to per-device remember tokens if product needs it.

### ISSUE-019 - Signed-in shell (UI-002): open items

- **Status:** Open
- **Severity:** Low-Medium
- **Discovered:** 2026-12-01
- **Description:**
  - **Orders entry point:** removing the old customer tabs left `/dashboard/orders` without an in-shell link (Payments only via the overview's recent transactions). Product decision: add Orders/Payments/My packages to the user panel menu or to a future Settings page.
  - **Right rail body:** empty slot; per-tab content to be designed.
  - **Not covered:** e2e specs updated but not run; hover timing and popover positioning only checked manually; when the active tab is hidden in "More" the More button shows no active state.
  - **Cleanup:** `nav.customer.*` and `nav.dashboardNav` i18n keys are now unused; `.ov-*`/`.stat*` rules in `features/account/account.css` unused since UI-003.
  - **Banner illustration:** `frontend/src/assets/dashboard/hero-student*.webp` was provided by the product owner; confirm ownership/licence before release.
  - **UI-003 (2026-12-01):** the Dashboard no longer shows recent transactions, so `/dashboard/payments` also has no in-shell link. Dashboard blocks other than the package card show static sample data until Phase 2 APIs exist. `firstName()` greets "Nguyễn Văn An" as "Chào Nguyễn" (first word); product decision needed for Vietnamese names. Chart palette uses interim tokens (no `--chart-*` tokens; `--warning` reads brownish). Third-party notices cover Fluent Emoji and Recharts + its bundled deps only; pre-existing runtime deps (React, react-router, TanStack Query, zod, lucide, fontsource) are not listed yet.
- **References:** `docs/design-system/README.md`, `.claude/context/execution/PROGRESS.md` (2026-12-01 UI-002)

### ISSUE-024 - Vocabulary: conversational group and content checks

- **Status:** Open
- **Severity:** Low
- **Discovered:** 2026-12-17
- **Description:** (1) Conversational vocabulary has no content or group field: every published system deck counts as IELTS and the group shows "coming soon". (2) `animal` and `commuter` have only examples with the plural, so the gap-fill game skips them until an admin adds a sentence with the singular. (3) The licence of the dataset is not stated and is stored as "Not specified"; confirm it before production. Admin editing by topic and the JSON data were delivered on 2026-12-17. Cloning a system deck is no longer offered in the learner interface (the API stays).
  (4) 2026-12-21: topics 13-100 (2640 words, dataset v4) were written by the AI assistant, checked automatically (unique word + part of speech, IPA format, three examples with the headword) and by a sampled review, but not by a native speaker or IELTS teacher; Vietnamese meanings, IPA and level placement should be reviewed before production.
- **References:** `docs/features/vocabulary-learning.md` section 2.3a
