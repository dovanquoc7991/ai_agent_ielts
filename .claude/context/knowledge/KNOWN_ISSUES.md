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
- **Description:** The session cookie is not `Secure` unless `SESSION_SECURE_COOKIE` is set, and the stateful and CORS defaults trust localhost origins.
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
  - Unused code: `RequireVerified` and `FEATURES.accountArea`.
  - Admin has a second UI kit (`features/admin/ui.tsx`).
  - Breakpoint outliers (768/1023px).
  - `robots.txt` does not disallow `/admin`, `/cart` or `/checkout`.
  - Lint warnings.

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
  - **Guest cart:** `cart.v1` is not cleared on logout, so on a shared device the next person to log in gets the previous guest's items merged in. This is a product decision.
  - **"Discard these items"** deletes the guest cart with no confirmation step. Needs product/UX confirmation.
  - **FAQ reorder** is limited by the backend to 200 ids per scope.
  - **`robots.txt`** does not list `/reset-password` or `/verify-email`.
  - **`npm audit`** is not run in CI.
- **References:** `docs/qa/security-review.md`

## Resolved Issues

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
