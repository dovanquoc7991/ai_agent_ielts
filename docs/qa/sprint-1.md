# QA Report - Sprint 1

Verdict: PASS (BUG-1 Verified fixed; accepted gaps below)

## Counts
- Backend `php artisan test`: 33/33 passed (172 assertions)
- Frontend vitest: 172/172 passed (8 files); `npm run lint` clean; `tsc --noEmit -p tsconfig.app.json` clean; `npm run build` OK
- API curl matrix: 35 package-list queries + detail/settings/CORS/rate limit run (script /tmp/q/api.mjs); 1 deviation (BUG-1)
- Playwright (e2e/sprint1.spec.ts, e2e/prod.spec.ts, channel msedge): 109 run, 109 passed (2 initial failures were test-authoring errors: premature Tab before load, and my mock lacking Allow-Credentials / retry logic; fixed in the spec and re-run green)

## Cases
| Area | Case | Result |
|---|---|---|
| Build | No gallery chunk in dist (no `gallery` in any dist file name/content); routes are split per page | Pass |
| Build | Production preview: /dev/ui and /dev/ui/shell/customer render 404 page | Pass |
| API | /api/health 200 + X-Request-Id | Pass |
| API | /packages default: 7 active only (seeder has 9; draft and inactive excluded) | Pass |
| API | filters type, validity_unit(+value), unlimited 1/0, featured, q, tests_min, tests_min+max | Pass |
| API | q=draft / q=inactive return 0; detail of sample-draft and sample-inactive -> 404 | Pass |
| API | sorts price_asc, price_desc, popularity, newest ordered correctly; sort=bad 422 | Pass |
| API | pagination per_page 1..50, page>=1, page=999 -> empty data; per_page 0/51, page 0/x -> 422 | Pass |
| API | 422 envelope {message, code=validation_failed, errors, request_id}; 404 not_found; 405 method_not_allowed; X-Request-Id on all | Pass |
| API | validity_value 0 / 70000, q>100 chars, bad bool, tests_max<tests_min -> 422 | Pass |
| API | detail by slug 200, unknown slug 404, uppercase slug 404 | Pass |
| API | /settings/public 200 | Pass |
| API | Prices are integer minor units (1900, 5900 + currency USD) | Pass |
| API | CORS preflight from localhost:5173: 204, allow-origin echo, allow-credentials true, headers; Expose X-Request-Id, Retry-After. Foreign origin: no ACAO | Pass |
| API | Rate limit: 60/min, 429 with code rate_limited, Retry-After, request_id, CORS headers on 429 | Pass |
| API | `tests_max` alone (no `tests_min`) | Pass after fix (BUG-1 verified) |
| UI | Theme follows emulated light/dark on first visit, persists after reload, data-theme set before DOMContentLoaded/first rAF (no flash), toggle works | Pass |
| UI | prefers-reduced-motion: no transitions/animations >0.01s, no smooth scroll | Pass |
| UI | No horizontal overflow: 10 routes (/, /packages, detail, /about, /contact, /login, /register, /dashboard, /status, 404) x 320/375/768/1024/1280/1920 = 60 | Pass |
| UI | Mobile menu: opens by keyboard, Tab stays trapped within header/menu, Esc closes and refocuses burger | Pass |
| UI | Skip link first Tab stop, visible, moves focus to #main; focus on #main after client navigation | Pass |
| UI | /packages renders real API data (names/prices from API), no draft/inactive, detail page works, console clean | Pass |
| UI | /packages loading state, 500 error state with request id and Try again (retry recovers); network failure -> offline state | Pass |
| UI | Unknown package slug -> not-found; unknown route -> 404 page | Pass |
| UI | Route error boundary (malformed detail payload) -> "Something went wrong" with Try again / home, header kept | Pass |
| UI | Dashboard shell: 375 fixed bottom tab bar (375x56 at y=744), 768 icon rail (72px), 1280 sidebar (248px) | Pass |
| UI | axe-core wcag2a/aa/21aa, light and dark, on 9 main pages: 0 serious/critical | Pass (18/18) |
| Source | grep: no hard-coded package names/prices outside tests and dev gallery | Pass |

## Bugs
### BUG-1 (Low) tests_max without tests_min returns 422
- Repro: `curl "http://localhost:8000/api/v1/packages?tests_max=10"`
- Expected: 200, packages with tests_total <= 10 (contract lists tests_min/tests_max as independent optional params)
- Actual: 422 `{"errors":{"tests_max":["The tests max field must be greater than or equal to tests min."]}}` (validation rule `gte:tests_min` applies when tests_min is absent)
- Evidence: output of /tmp/q/api.mjs run, line `422 tests_max=10`.

## Accepted gaps / notes
- Dev DB has no admin user and auth is not enforced (/dashboard is pass-through until Sprint 3), so dashboard checks were against the unauthenticated shell.
- Popularity sort cannot be meaningfully verified: no paid orders in dev data (falls back to display order).
- /settings/public values are empty in dev data (only site_name/currency populated).
- Playwright uses msedge (Chromium download blocked); Firefox/WebKit not covered. API responses in the overflow/screenshot/axe specs are served from a one-time real fetch (to avoid the 60/min rate limit); packages, error-state and theme-flow tests hit the live API.
- Contrast and layout were checked via axe and DOM measurement, not visual diffing; screenshots are in docs/qa/sprint-1/ (light/dark at 375 and 1280 for home, packages, detail, dashboard; packages-error-375, 404-1280, dashboard-375/768/1280).

## Commands run
`php artisan test`; `npm run lint`; `npx tsc --noEmit -p tsconfig.app.json`; `npx vitest run`; `npm run build`; `php artisan serve --port=8000`; `npm run dev`; `npx vite preview --port 4173`; curl/node fetch matrix; `npx playwright test sprint1.spec.ts prod.spec.ts` (axe via @axe-core/playwright installed in e2e/ only).

## Re-verification
BUG-1: VERIFIED fixed (re-run Q2). Evidence: tests_max=10 -> 200 [sample-5-tests(5), sample-hybrid-10-1m(10)]; tests_min=10 -> 200 [20, 10]; tests_min=10&tests_max=5 -> 422 {message, code:validation_failed, errors.tests_max, request_id}; tests_min=5&tests_max=20 -> 200 [5,20,10].

Regression run after fix: php artisan test 35/35 (184 assertions); vitest 172/172; Playwright sprint1.spec.ts all passed (no failures reported). Legacy e2e/health.spec.ts (Sprint 0) was updated (Q3) to target /status with locators scoped to .health; its 5 tests pass.

FULL Playwright suite (health + sprint1 + prod, both servers + preview up): 114/114 passed.

Final counts: backend 35/35, vitest 172/172, Playwright Sprint 1 109/109 (+prod spec), 0 open bugs.
