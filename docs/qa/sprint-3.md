# QA report: Sprint 3 (auth and customer area)

Date: 2026-11-28. Tester: QA. Method: real execution only (own Laravel server on :8000 and Vite dev on :5173 against an isolated temp SQLite DB; Edge via Playwright; curl with cookie jars).

## Verdict: FAIL (3 Medium, 4 Low bugs open; no Critical or High; all security and acceptance criteria hold)

Sprint 3 acceptance criteria (register, verify, login, logout, reset end to end; hashed passwords; revocable sessions; rate limits; guards redirect guests; customer gets 403 on admin API; profile and password persist with field-mapped errors; no enumeration on forgot password) all pass. The verdict is FAIL because the explicit QA bar "axe serious/critical = 0" is violated (S3-03) and two Medium UX/a11y defects (S3-01, S3-02) need fixing. Re-verification needed after S3-5.

## Environment isolation (verified)
- Temp DB `C:/Users/<user>/AppData/Local/Temp/qa_s3/qa.sqlite` (created by me, deleted at the end). Process-level env overrides only, sourced from `e2e/qa-env.sh` (no .env file read or written). Forward-only `php artisan migrate` + `db:seed` against the temp file.
- Proof the dev DB was never touched: md5 of `backend/database/database.sqlite` identical before and after (`20ab3bc3d81672b70b6f052de5b2dd02`). Server data (users, audit_logs, sessions) appeared in the temp DB.
- Logs: `LOG_CHANNEL=stderr` redirected to a temp `server.log`, so verification and reset links came from the log mailer output of this run and `backend/storage/logs` was not written by the server.
- Seeding of orders/payments/entitlements for the demo customer: `e2e/qa-seed.php` (factories, refuses to run unless the DB path contains `qa_s3`).
- Test hygiene helper: clears the temp DB `cache` table between tests to reset throttle counters.

## Commands actually run
| Command | Result |
|---|---|
| `php artisan test` (backend) | 98 passed, 613 assertions |
| `npm run lint` (frontend, oxlint) | 0 errors, warnings only (react-refresh only-export-components) |
| `npx tsc --noEmit -p tsconfig.app.json` | clean |
| `npx vitest run` | 24 files, 392 tests passed |
| `npm run build` | OK |
| `npx playwright test health sprint1 sprint2 sprint2-fixes prod` (regression) | 223 passed, 6 failed (see Regression) |
| `npx playwright test sprint3-auth / sprint3-account / sprint3-visual` | 21 passed, 4 failed (every failure maps to a bug below) |
| ~60 curl API cases with cookie jars (table below) | all as specified except notes |

Files: `e2e/sprint3-auth.spec.ts`, `e2e/sprint3-account.spec.ts`, `e2e/sprint3-visual.spec.ts`, `e2e/s3-helpers.ts`, `e2e/qa-env.sh`, `e2e/qa-api-lib.sh`, `e2e/qa-seed.php`. Screenshots (light/dark, 375/1280, all auth and dashboard routes, plus bug evidence): `docs/qa/sprint-3/`.

## Regression of existing e2e
| Spec | Result | Reason |
|---|---|---|
| health: loading -> ok, no console errors | FAIL | S3-06: guest `GET /api/v1/me` 401 is logged as a console error |
| health: screenshot 375 | pass on rerun | first-run flake (stale throttle / cold start) |
| sprint1: packages page, console clean | FAIL | environment: cold Vite load made first render take ~5.3 s (> 5 s expect timeout); would also hit S3-06 |
| sprint1: dashboard shell @375/768/1280 (3) | FAIL | test obsolete: it opens `/dashboard` as a guest and expects the shell; Sprint 3 guard now redirects to `/login?next=`. Not a product bug; test needs updating by S3-5 |
| sprint2: home, console errors == [] | FAIL | S3-06 |
| sprint2 (rest), sprint2-fixes, prod, health (rest) | pass | |

## API test cases (curl, real server)
| # | Case | Result |
|---|---|---|
| A1 | POST register without CSRF token | 419 `csrf_token_mismatch` PASS |
| A2 | csrf-cookie sets XSRF-TOKEN (not HttpOnly) and `laravel-session` (HttpOnly, SameSite=Lax) | PASS |
| A3 | register with `role:ADMIN`, `status:SUSPENDED`, `email_verified_at` | 201, role CUSTOMER, unverified, status ACTIVE (DB checked) PASS |
| A4 | register logs user in; /me 200; logout 204; /me 401; logout again 204 (idempotent) | PASS |
| A5 | email stored lowercase; duplicate (case-insensitive) | 422 `errors.email` PASS |
| A6 | password policy (short, no upper, no digit, confirmation mismatch, equals email) | 422 per field PASS |
| A7 | `<script>` in name | tags stripped (leaves text `alert(1)`), role stays CUSTOMER PASS |
| A8 | Wrong password vs unknown email | both 422 `errors.email: Invalid credentials.`; headers (excluding date, request id, cookies, rate counters) and bodies identical PASS |
| A9 | Login throttle: 5 failures then 429 with `Retry-After`; correct password during lock also 429; other email not locked; case variant of email shares the bucket; `auth.login_locked_out` audited | PASS |
| A10 | Register throttle (5/min): 5th ok, next 429 | PASS |
| A11 | Forgot password: existing vs unknown email | identical 202 body and headers PASS; malformed email 422; 4th call within a minute 429 PASS |
| A12 | Reset: bad token, wrong email with valid token, weak password, equals email | 422 (`token` error identical for bad token and wrong email) PASS |
| A13 | Reset success -> 200, existing sessions revoked (/me 401), old password dead, new works | PASS |
| A14 | Reset token reuse -> 422 token error; token aged 61 min (DB) -> same 422 shape | PASS |
| A15 | Verification link valid (200, idempotent on repeat), tampered signature, altered `expires`, other user id, wrong hash, no query | 200 / 403 `forbidden` PASS |
| A16 | Verification link for the old email after an email change | 403 PASS |
| A17 | Expired verification link (signed with a past expiry) | 403 PASS |
| A18 | Resend: 3 ok then 429 with Retry-After; guest 401; verified user 202 and no mail sent | PASS |
| A19 | PATCH /me: `role`, `status`, `email_verified` ignored; email change without or with wrong `current_password` 422; with it: email changes and verified resets to false, new mail sent; phone/name validation 422 | PASS |
| A20 | Password change: missing/wrong current 422; same as current 422; mismatch 422; success 200; other sessions revoked (two jars), current stays | PASS |
| A21 | Sessions list: only own, ids are 64-hex opaque, no raw ids; revoke one 204 then 404; current id 422; revoke others `{revoked:n}` then 0; other jar 401 | PASS |
| A22 | Sessions IDOR: another user's session id 404; random 64-hex 404; raw DB session id (40 chars) and `zzz` 404 | PASS |
| A23 | Suspended user (set in temp DB): existing session first request 403 then session invalidated (401 afterwards); login with right password 403; wrong password 422 identical to unknown; forgot password still 202 | PASS (note: first request 403 vs later 401, acceptable) |
| A24 | Dashboard endpoints for a new user: overview zeros/null, lists empty with pagination meta | PASS |
| A25 | Dashboard with data (seeded): shapes per contract, money as `{amount,currency}`, no provider fields | PASS |
| A26 | `per_page=51`, `page=-1`, `status=bogus` | 422 PASS |
| A27 | CORS preflight from `http://localhost:5173` and `http://127.0.0.1:5173`: 204, ACAO = origin, credentials true; foreign origin: no ACAO header | PASS |
| A28 | Login from foreign origin / Referer (valid CSRF) | 403 "Requests must originate from the application." PASS |
| A29 | Login from `127.0.0.1:5173` origin | 200 PASS |
| A30 | Passwords/tokens in logs and audit data: grep of server log (all test passwords) = 0; audit_logs JSON search for passwords, emails, session ids = 0; audit actions present: registered, login, login_failed, login_locked_out, login_blocked_suspended, password_changed, password_change_failed, password_reset, email_changed, email_change_failed, session_revoked, sessions_revoked_others, authz.denied | PASS |

## Authorization matrix (real responses)
| Endpoint | Guest | Customer A | Customer B / other | Admin |
|---|---|---|---|---|
| GET /api/v1/admin/ping | 401 | 403 (audited `authz.denied`) | - | 200 `{status:ok}` |
| GET /api/v1/me, /me/sessions | 401 | 200 own | - | 200 own |
| GET /api/v1/account/overview, packages, orders, payments | 401 | 200 own data only | A sees empty while B has 3 orders | 200 own (empty) |
| GET /api/v1/account/orders/{B's ULID} | 401 | 404 | 200 (owner) | 404 |
| GET /api/v1/account/orders/{unknown ULID} or `123` | - | 404 | - | - |
| DELETE /me/sessions/{B's session id} | 401 | 404 | - | - |
| Suspended user, any account endpoint | - | 403 then 401 | - | - |
Note: the roadmap says `/api/admin/*`; the implemented prefix is `/api/v1/admin/*` as in the contract.

## Playwright UI cases
| Case | Result |
|---|---|
| Register -> pending verify page -> link from log -> "Email verified"; repeat link idempotent; tampered link shows invalid page | PASS |
| Register validation maps to fields; duplicate email mapped to Email field; weak password | PASS |
| Login: wrong password and unknown email show the same single message, no field has aria-invalid, password kept | PASS |
| Login/logout from the public header, toast, guest state restored | PASS (logout from inside /dashboard: see S3-05) |
| 429 lock: message, ticking clock is `aria-hidden` (not announced per tick), submit `aria-disabled`, forced submit stays locked | PASS; return after navigation: S3-04 |
| Forgot (existing vs unknown identical UI) -> reset link from log -> weak password field error -> success -> login notice -> old password rejected -> link reuse fails; `/reset-password` without params shows invalid page | PASS |
| Guard: guest `/dashboard/orders?x=1` -> `/login?next=...`, lands on intended page after login; logged-in visit to /login bounces | PASS |
| `?next=` `//evil.com`, `/\evil.com`, `javascript:alert(1)`, `https://evil.com`, `/%5Cevil.com`, `/login`, `http://localhost:5173.evil.com/` ignored (land on /dashboard, same origin) | PASS |
| Customer on `/admin` sees 404 page, no Admin link, API 403 | PASS |
| Session-expired alertdialog when session is deleted server-side, then Log in | PASS |
| Suspended user: existing session logged out on next request; login shows the suspended message | PASS |
| Header guest vs signed-in, user menu, logout, desktop and mobile menu | PASS except Escape (S3-02) |
| Dashboard empty states (Overview, My packages, Orders, Payments) for a new user | PASS |
| Dashboard with seeded data equals API (names, order count, amounts); Expired tab; tables become cards at 375 (0 visible tables) | PASS |
| Profile: validation maps to fields, update persists after reload, header name updates; unsaved-changes guard (Keep editing / Discard) | PASS |
| Change password flow (wrong current, policy, success, old password dead) | PASS |
| Sessions card with two browser contexts: list, revoke one -> other context shows session-expired dialog; revoke others; password change signs out other devices and keeps current | PASS |
| Unverified banner only when `email_verification_required_for_checkout` is true; dismissible | PASS |
| Cookies: session cookie HttpOnly, SameSite=Lax, `Secure=false` (http dev); localStorage and sessionStorage empty after login (no tokens) | PASS |
| No horizontal overflow at 320/375/768/1024/1280/1920 on all auth routes (guest) and all dashboard routes (populated and empty user) | PASS |
| Light/dark screenshots 375 and 1280, all routes | PASS (files in docs/qa/sprint-3/) |
| axe serious/critical = 0 on auth pages, light and dark | PASS |
| axe serious/critical = 0 on dashboard pages, light and dark | FAIL S3-03 |
| axe on login validation state | PASS |
| Keyboard-only login, profile save, register | PASS |
| Reduced motion: no animation/transition longer than ~0 | PASS |
| No console errors (excluding browser-logged expected 4xx) on the new flows | PASS (4xx logging itself: S3-06) |

## Bugs
| ID | Severity | Title |
|---|---|---|
| S3-01 | Medium | A 429 on the bootstrap `GET /me` logs a valid user out of the UI |
| S3-02 | Medium | User menu is not keyboard-operable: focus is not moved into the menu and Escape/arrows do nothing |
| S3-03 | Medium | axe `label-content-name-mismatch` (serious) on the account menu trigger on every signed-in page, both themes |
| S3-04 | Low | After a 429 lock, returning to /login shows a disabled Log in button with no message |
| S3-05 | Low | Logging out from inside /dashboard ends on `/login?next=%2Fdashboard` ("Log in to continue.") instead of home |
| S3-06 | Low | Every guest page load logs a console error (`/me` 401) |
| S3-07 | Low | Successful logins count toward the 5/min login limit |

### S3-01 (Medium) 429 on bootstrap /me is treated as "not logged in"
Steps: log in as demo customer; send 62 parallel requests to `/api/v1/me` (exhausts the 60/min per-user limiter); open `/dashboard/orders` in the browser.
Expected: the valid session is kept; the app shows a retry or rate-limit message (or recovers after Retry-After).
Actual: redirected to `/login?next=%2Fdashboard%2Forders` with the info notice "Log in to continue." while the session is still valid on the server. After clearing the limiter the same URL loads normally.
Evidence: scratch run output `EXHAUST 4 non-200, last=429` then `AFTER 429 on bootstrap url= http://localhost:5173/login?next=%2Fdashboard%2Forders`; screenshot `docs/qa/sprint-3/bootstrap-429-1280.png`. It also corrupted my first screenshot run (dashboard 1280 shots showed the login page) after about 60 requests in a minute of ordinary navigation (5 routes x 2 widths), so it is reachable in normal use.
Suggestion: only 401 means guest; on 429/5xx/network show an error state with retry and keep the previous auth state.

### S3-02 (Medium) User menu not keyboard operable
Steps: signed in at 1280, click (or press Enter on) the "Account menu for ..." button, then press Escape or ArrowDown.
Expected: focus moves to the first item; Escape closes the menu and returns focus; arrows move between items (design 9.2, Menu component contract).
Actual: `document.activeElement` stays the trigger; `aria-expanded` stays true after Escape; arrows do nothing (keydown handler is on the panel, which never receives focus). Likely cause: the panel is rendered with `visibility:hidden` when `focus()` runs in the layout effect, so the focus call is ignored. Tab still reaches items in DOM order, so keyboard use is degraded, not impossible.
Evidence: `e2e/sprint3-account.spec.ts` "header: guest vs signed-in..." soft assertion `BUG-S3-02` fails; probe log: `open1 4 expanded=true`, `esc+800 4 expanded=true`, key log `["Escape:false:null","ArrowDown:false:null"]` (activeElement role null = trigger).

### S3-03 (Medium) axe serious: label-content-name-mismatch
Steps: sign in, open any of /dashboard, /dashboard/packages, /orders, /payments, /profile (light and dark), run axe (wcag2a/aa, wcag21, best-practice).
Expected: 0 serious/critical.
Actual: `label-content-name-mismatch (serious)` on `#_r_1_-trigger` (account menu button): visible text is the avatar initials plus first name ("DC Demo"), accessible name is "Account menu for Demo Customer" (WCAG 2.5.3 Label in Name). 10 hits (5 pages x 2 themes). Auth pages: 0 violations.
Evidence: `e2e/sprint3-visual.spec.ts` axe tests (light and dark) output listed above.
Suggestion: make the accessible name start with the visible text (for example "Demo, account menu") or hide the visible text from the name consistently.

### S3-04 (Low) Lock not explained after navigating back
Steps: 6 wrong logins -> lock alert; click "Forgot password?"; go back.
Expected: the lock message (or at least a notice with the wait) is shown because the lock persists.
Actual: the Log in button is `aria-disabled="true"` but there is no alert or text explaining why; the failure state is component-local while the deadline is module-level.
Evidence: `e2e/sprint3-auth.spec.ts` soft assertion `BUG-S3-04` fails; screenshot `docs/qa/sprint-3/login-lock-after-back-1280.png`.

### S3-05 (Low) Logout from the dashboard does not go home
Steps: signed in on /dashboard, account menu -> Log out.
Expected (design 9.2): navigate to `/` (replace) with toast "You have been logged out."
Actual: the toast shows, but the URL becomes `/login?next=%2Fdashboard` with "Log in to continue." (the route guard redirect wins; `navigate('/')` runs from an unmounted component). From the public header logout works as designed.
Evidence: probe output `URL after logout http://localhost:5173/login?next=%2Fdashboard`.

### S3-06 (Low) Console error on every guest page load
Steps: open `/` as a guest with DevTools open.
Expected: "no console errors" (the earlier sprints' specs assert this).
Actual: `Failed to load resource: the server responded with a status of 401 (Unauthorized)` from the bootstrap `GET /api/v1/me`. It makes `health.spec.ts`, `sprint2.spec.ts` (home) and `sprint1.spec.ts` (packages) fail their console checks. This follows from the contract (401 for guests); either accept it and relax those specs, or avoid the probe for guests (for example a non-HttpOnly "logged in" hint cookie).

### S3-07 (Low) Successful logins consume the throttle
Steps: log in successfully 6 times within a minute with the same account/IP (curl loop).
Expected: only failures count (typical), or documented.
Actual: attempts 1-5 return 200, the 6th and 7th return 429. Contract says "5/min per IP + email" without distinguishing; flagged for a product decision (shared NAT, repeated test logins).

### Minor observations (no ID)
- Verification link errors use two messages: "Invalid signature." (tampered/expired signature) and "This verification link is invalid or has expired." (old email); both 403 `forbidden`, no leak.
- The reset flow marks the email as verified (reasonable, since the link proves ownership); noting because the contract does not state it.
- Profile sessions list shows up to 50 sessions and has no pagination (by contract); it looked long for a user with many logins.

## Accepted gaps / not tested
- Hourly limits (register 10/h, forgot 10/h) not exercised; per-minute limits were.
- Forgot-password response-time equality (user enumeration by timing) not measured reliably: my environment used `QUEUE_CONNECTION=sync`, and the contract says mail is queued after the response in the real setup.
- Session cookie `Secure` flag is false on http dev; needs a check in a production-like HTTPS config (S-later).
- Profile email is read-only in the UI (design open question 4); email change tested through the API only.
- Production build served at :4173 only for `prod.spec.ts` (dev routes 404); the auth flows were run against the Vite dev server, since CORS allows only the :5173/127.0.0.1:5173 origins.
- Admin UI absent until Sprint 5; admin was tested through the API (`/admin/ping`, login).
- The `/api/v1/me` 403 then 401 sequence for a suspended user with a live session is accepted.

## Re-verification status
No bug has been fixed yet. Statuses: S3-01 Open, S3-02 Open, S3-03 Open, S3-04 Open, S3-05 Open, S3-06 Open, S3-07 Open (needs decision). After fixes, re-run: `npx playwright test sprint3-auth sprint3-account sprint3-visual` (the soft assertions `BUG-S3-02` and `BUG-S3-04` and the axe tests flip to green when fixed), the bootstrap 429 probe for S3-01, and the regression specs.

## Cleanup
Servers I started (:8000 php, :5173 Vite, :4173 Vite preview) were stopped; ports 8000, 5173, 4173 confirmed free (no LISTENING sockets). Temp SQLite file deleted. Nothing of the developer's was deleted or modified; dev DB hash unchanged. `e2e/test-results/` contains Playwright failure artifacts from my runs.
