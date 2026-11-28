# QA report: health check (Q1)

Verdict: PASS (no bugs found)

## Results
| # | Case | Result |
|---|---|---|
| 1 | `php artisan test` (backend) | PASS, 8 tests / 22 assertions |
| 2 | `npx vitest run` | PASS, 10 tests, 2 files |
| 3 | `npx tsc --noEmit -p tsconfig.app.json` | PASS, exit 0 |
| 4 | `npm run build` | PASS |
| 5 | GET /api/health | PASS, 200 `application/json`, `{"status":"ok","time":"2026-11-28T06:12:01+00:00"}` |
| 6 | OPTIONS, Origin localhost:5173 | PASS, 204, ACAO `http://localhost:5173`, methods GET, OPTIONS, headers content-type, accept, authorization |
| 7 | GET, Origin 127.0.0.1:5173 | PASS, ACAO `http://127.0.0.1:5173` |
| 8 | GET, Origin evil.example | PASS, 200 with no ACAO header |
| 9 | POST | PASS, 405 JSON, `Allow: GET, HEAD` |
| 10 | Browser: loading ("Checking...") then ok; request goes to :8000; no console or CORS errors | PASS |
| 11 | Browser: network abort gives alert + Retry; Retry against 500 gives alert again; Retry after unroute gives ok and the alert disappears | PASS |
| 12 | Responsive 375/768/1280, no horizontal overflow | PASS |

## Evidence
- Playwright: `npx playwright test` in `e2e/`, 5 passed.
- Specs and config: `e2e/health.spec.ts`, `e2e/playwright.config.ts`. `e2e/package.json` is separate, so no product code was touched.
- Screenshots: `docs/qa/health-ok-375.png`, `health-ok-768.png`, `health-ok-1280.png`, `health-error-1280.png`.
- Servers stopped. Ports 8000 and 5173 have no listeners.

## Bugs
None.

## Notes and limitations
- Playwright's Chromium download failed (`SELF_SIGNED_CERT_IN_CHAIN`, corporate proxy). I did not disable TLS verification. The specs run on the installed Microsoft Edge (`channel: 'msedge'`). Other machines need Edge, or the channel removed plus `npx playwright install chromium`.
- The error state was driven with Playwright route abort and 500 fulfil. The Laravel server was not stopped and restarted.
- Known and accepted gap: `.env.example` files lack the new env var (blocked by permissions). Not counted as a bug.
