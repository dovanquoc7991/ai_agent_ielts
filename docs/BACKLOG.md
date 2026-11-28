# Backlog: deferred verification and bugs (user priority: basic features first, bugs later)

Decision (user, 2026-11-28): skip long QA loops during Sprints 4-5; keep fast developer-level tests (PHPUnit and Vitest) green; run the full real-execution QA in Sprint 6 and fix everything found then.

## Sprint 3: fixes applied but NOT re-verified on real servers
QA run 1 (docs/qa/sprint-3.md): verdict FAIL, 0 Critical/High, 3 Medium, 4 Low. Code fixes were delivered (backend 112 tests, frontend 425 tests pass) but the QA re-verification was stopped by the user's request.

| ID | Sev | Issue | Fix delivered | To verify in S6 |
|---|---|---|---|---|
| S3-01 | Medium | 429 on bootstrap logs a valid user out | startup uses GET /auth/session, keeps state on 429/5xx, retry UI | stub 429/500 on /auth/session, open /dashboard |
| S3-02 | Medium | account menu not keyboard operable | shared Menu fixed | keyboard run in a real browser |
| S3-03 | Medium | axe label-content-name-mismatch on account menu trigger | name '{First}, account menu', no aria-label | axe on dashboard pages, both themes, <1024 and 1280 |
| S3-04 | Low | no message after 429 lock when returning to /login | restored lock alert | six wrong logins, navigate away and back |
| S3-05 | Low | logout from /dashboard lands on /login?next= | lands on / | logout from dashboard |
| S3-06 | Low | console 401 on /me for guests | /auth/session always 200 | console clean for guests |
| S3-07 | Low | successful logins count toward 5/min | only failures count | curl 6+ successful logins, 5 failures then 6th 429 |

Other S3 items: update e2e selectors (/Account menu for/ -> /account menu/i), 3 obsolete sprint1 'dashboard shell' tests must log in first, raise timeouts for the cold-Vite packages test. docs/design/auth-account.md section 8 still says aria-label 'Account menu for {name}' (superseded by S3-03 fix).

## Known open items
- backend/.env.example needs (user adds manually, agents cannot read it): FRONTEND_URL, MAIL_SUPPORT_ADDRESS, MAIL_MAILER=log, SESSION_DRIVER=database, QUEUE_CONNECTION, DEMO_CUSTOMER_EMAIL, DEMO_CUSTOMER_PASSWORD, ADMIN_EMAIL, ADMIN_PASSWORD, plus any new vars from Sprint 4-5.
- Mail is queued: run `php artisan queue:work`, or set QUEUE_CONNECTION=sync for dev.
- Orders/Payments list filters are client-side only (contract has only page/per_page).
- Vite template leftovers: frontend/src/App.css, frontend/src/assets/*, pages/legal/LegalStub.tsx.
- Favicon is still the Vite logo; brand name/logo pending; legal pages are drafts (LEGAL_REVIEWED=false).
- Lint warnings (react-hook-form watch, only-export-components, set-state-in-effect).
- Register with an existing email returns 422 (reveals account existence; mitigated by throttling).
- Laravel Boost instructions in backend/CLAUDE.md are not followed (not approved).
- Only Microsoft Edge was used for e2e (Chromium download blocked by proxy).
