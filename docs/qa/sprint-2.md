# Sprint 2 QA Report

Date: 2026-11-28. Initial verdict: FAIL (BUG-1 serious a11y, BUG-2 minor layout). **Final verdict after re-verification: PASS** (see "Re-verification"); the sections below describe the initial run.

## Suites
| Suite | Result |
|---|---|
| `php artisan test` | 44/44 passed (245 assertions) |
| `npm run lint` (oxlint) | 0 errors, 1 warning (react-hook-form `watch` incompatible-library, ContactForm.tsx:107) |
| `npx tsc --noEmit -p tsconfig.app.json` | clean |
| `npx vitest run` | 271/271 passed (17 files) |
| `npm run build` | OK |
| Playwright `sprint2.spec.ts` (new): 108 tests | 103 pass, 5 fail (4 BUG-1 axe, 1 BUG-2 overflow) after fixing 6 defects in my own tests |
| Playwright Sprint 1 regression (health, sprint1, prod) | 109 passed, 5 failed (same BUG-1 x4 and BUG-2 x1) |

Initial sprint2 full run: 97 passed / 11 failed. 6 of those were defects in my test (wrong label regexes, clicking an aria-disabled button without force, wrongly assuming About has no JSON-LD, honeypot "visible" check); after fixing and re-running they pass. The remaining 5 are product bugs (BUG-1, BUG-2).

## API (curl, real server, dev DB through the API only)
| Case | Result |
|---|---|
| POST /contact valid (HTML in name/subject/message) | 201, identical message body. Stored (log: contact_message_id 1) |
| POST /contact `{}` | 422 `validation_failed`, per-field errors name/email/message |
| POST /contact short name, bad email, 201-char subject, short message | 422, one error per field |
| POST /contact with `website` filled (honeypot) | 201 same body; no row (next real submit got id 2) |
| 6 posts same IP+email | 1-5 = 201, 6th = 429 `rate_limited`, `Retry-After: 3596` |
| Whitespace/HTML stripping | Covered by backend PHPUnit (SprintTwoPublicTest); not observable through the API alone |
| GET /faqs?scope=home, packages | 200, only matching scope, ordered |
| GET /faqs?scope=bad | 422 envelope with `errors.scope` |
| GET /sitemap-data | 200; 7 active slugs; no sample-draft / sample-inactive |
| GET /sitemap.xml | 200 `application/xml; charset=UTF-8`, absolute `http://localhost:5173/...` URLs, same 7 slugs + 4 static routes |
| GET /settings/public | 200; keys present incl. optional `support_hours`, `social_linkedin`, `social_tiktok`; empty values empty strings/null |

## UI (Playwright, msedge, real API with GET caching to respect 60/min limiter)
| Area | Result |
|---|---|
| Home: featured packages from API, FAQ accordion via Enter/Space, `aria-expanded`, hero SVG art, no testimonial/stat/guarantee text, no console errors | PASS |
| All 7 packages: detail page shows API name, price and discount % | PASS (proves data-driven) |
| grep frontend/src for hard-coded names/prices/stats | None (only `sample-a` in dev UiGallery, dev-only) |
| Packages: type filter, URL sync, reload keeps state, invalid params (`bogus`, `page=abc`, `sort=zzz`, `per_page`) sanitized from URL, out-of-range page cleared, search + `q` in URL, back/forward | PASS |
| Sort price_asc / price_desc order matches API; popularity, newest render | PASS |
| Empty state (impossible query), error state (API aborted), mobile filter sheet (open, Escape closes) | PASS (screenshots in sprint-2/) |
| Detail: Add to cart `aria-disabled=true` + note, click causes no navigation/toast, related packages shown | PASS |
| Detail 404 for unknown, `sample-draft`, `sample-inactive`: in-page not-found + `noindex` | PASS |
| About: has "What we do not offer", no teaching claims | PASS |
| Terms/Privacy/Refund: "Draft for review" + noindex | PASS |
| Contact: client validation (>=3 messages), success state, double-click submits once, honeypot is empty, off-screen, aria-hidden, tabindex -1, not sent; server 422 mapped to field; 429 message shown | PASS |
| SEO: unique title per route, description + canonical on indexable pages, noindex on login/register/legal/404/dashboard, JSON-LD parses on all routes; Home = Organization+WebSite+FAQPage; Packages = ItemList+BreadcrumbList+FAQPage; Detail Product price `59.00` USD equals API 5900 cents; no stale canonical/JSON-LD/robots after client navigation | PASS |
| `dist/robots.txt` | Allow /, Disallow /dashboard /dev /login /register /status, Sitemap line present (points at `http://localhost:8000/sitemap.xml`, env-driven) |
| Reduced motion emulated: 0 running animations, no element left at opacity 0 | PASS |
| No horizontal overflow, 11 public routes x 6 widths (320..1920) = 66 | 65 PASS, 1 FAIL (BUG-2) |
| Axe serious/critical, 11 routes x light/dark = 22 | 18 PASS, 4 FAIL (BUG-1: `/` and `/packages`, both themes) |
| Console errors on all routes/themes | none |
| Screenshots 375 and 1280, both themes (home, packages, detail, contact) | `docs/qa/sprint-2/*.png` |

## Lighthouse (msedge via `--port` attach; direct chrome-launcher launch failed with "waiting for dynamic debugging port", worked after starting Edge manually)
| Page (preview 4173, prod build) | Perf | A11y | Best practices | SEO |
|---|---|---|---|---|
| Home | 99 | 100 | 96 | 100 |
| Packages | 77 | 100 | 96 | 100 |
| Package detail | 82 | 100 | 96 | 63 |

Caveat: preview origin 4173 is not in the CORS allow-list (5173 only), so packages and detail loaded in their error/404 state (noindex explains SEO 63). Those two rows are not representative. Rerun against dev (5173, unminified, perf not meaningful): packages A11y 97 (flags `aria-prohibited-attr`, same as BUG-1), best-practices 100, SEO 100; detail A11y 100, BP 100, SEO 100. Lighthouse's own a11y score hides BUG-1 on the 4173 run, but axe-core 4.x and Lighthouse on dev both flag it.

## Bugs
### BUG-1 (Serious, a11y): `aria-label` on a non-semantic span (ScoreChip "Unlimited")
- Repro: open `/` or `/packages` in light or dark; run axe-core (`npx playwright test sprint2.spec.ts -g "axe"` or sprint1.spec.ts axe). Also reproduced by Lighthouse on dev.
- Expected: 0 serious/critical violations.
- Actual: `aria-prohibited-attr` on `article > .pkg__meta > .score-chip[aria-label="Unlimited tests"]` (several cards).
- Cause: `frontend/src/components/ui/Badge.tsx` ScoreChip renders `<span aria-label="Unlimited tests">` with an `aria-hidden` child (span has no role, so aria-label is prohibited).
- Evidence: axe output in this run; sprint1 axe tests (previously passing before PackageCard unlimited chips existed) now fail the same way.
- Suggested fix: drop aria-label and use visually-hidden text "Unlimited tests" (or `role="img"`).

### BUG-2 (Minor, layout): horizontal overflow on `/packages` at 768px
- Repro: viewport 768x900, open `/packages`. `document.documentElement.scrollWidth` 774 vs clientWidth 768.
- Culprit elements: `LABEL.switch__label` / `SPAN.switch__state` ("Recommended only" switch) right edge at 774.
- Expected: no horizontal scroll. Actual: 6px overflow. Also fails Sprint 1 spec `no h-overflow /packages @768`.

### Observations (not blocking)
- OBS-1: `GET /sitemap.xml` sets `XSRF-TOKEN` and `laravel-session` cookies (session middleware on a public XML route). It hurts cacheability. Suggest excluding it from the web session group.
- OBS-2: Lint warning in ContactForm.tsx (react-hook-form `watch`) with React Compiler.
- OBS-3: Detail page meta description for sample data is the seed text "Sample package for local development." (data, not code).
- OBS-4: Package detail pages also emit the packages FAQ as FAQPage JSON-LD; fine if the FAQ is visible on the page.

## Accepted gaps
- Whitespace/HTML stripping and the "row stored" check are verified through PHPUnit and the API log only, because the dev DB must not be queried directly.
- Real draft/inactive DB-edit proof not done (no destructive/DB changes allowed); data-driven proof is by comparing every package's displayed values with API JSON.
- Lighthouse on production build for packages/detail blocked by CORS allow-list (not a defect; 4173 intentionally not allowed).
- Pagination UI with multiple pages not exercised (only 7 active packages, page size larger).
- Page transition/reveal/counter visual correctness checked only through reduced-motion state and screenshots, not frame-by-frame.

## Commands run
`php artisan test`; `npm run lint`; `npx tsc --noEmit -p tsconfig.app.json`; `npx vitest run`; `npm run build`; `php artisan serve --port=8000`; `npm run dev`; `vite preview --port 4173`; curl against /api/v1/contact, /faqs, /sitemap-data, /settings/public, /sitemap.xml; `npx playwright test sprint2.spec.ts`; `npx playwright test health.spec.ts sprint1.spec.ts prod.spec.ts`; `npx lighthouse ... --port=9333`. New test file: `e2e/sprint2.spec.ts`.

## Re-verification (Q2, after fixes) - FINAL VERDICT: PASS
Suites: `php artisan test` 44/44 (249 assertions); vitest 275/275 (18 files); lint 0 errors (same 1 warning); tsc clean; build OK.
Full Playwright (health, sprint1, sprint2, sprint2-fixes, prod): **229 passed, 0 failed**.

| Item | Status | Evidence |
|---|---|---|
| BUG-1 aria-prohibited-attr | **Verified** | axe on `/` and `/packages`, light and dark: no `aria-prohibited-attr`, 0 serious/critical. Unlimited chip has `aria-label=null`; markup is icon (aria-hidden) + `<span aria-hidden>Unlimited</span>` + `<span class="visually-hidden">Unlimited tests</span>`; AT-readable text is exactly "Unlimited tests", once (aria snapshot: `text: Unlimited tests`). Sprint 1 axe tests pass again. |
| BUG-2 overflow /packages @768 | **Verified** | scrollWidth == innerWidth at 320/375/768/1024/1280/1920 in light and dark (e.g. 768: 768/768). "Recommended only" switch row is inside its container (not clipped) at every width; row hit area (`.switch`, full-row label) heights: 44 (320, 375, sheet), 82 (768, wrapped), 56 (1024+). Track button itself is 44x24, label is the 44px-high clickable area. Sprint 1 `/packages @768` passes. |
| OBS-1 sitemap cookies | **Verified** | `curl -i /sitemap.xml`: 200, `application/xml; charset=UTF-8`, `Cache-Control: max-age=3600, public`, no Set-Cookie (no XSRF-TOKEN/laravel-session); still 4 static routes + 7 active slugs, absolute URLs, no draft/inactive. |

Final counts: PHPUnit 44, vitest 275, Playwright 229, all passing. Open bugs: none. Remaining observations: lint warning OBS-2 (non-blocking).

Added spec: `e2e/sprint2-fixes.spec.ts` (overflow/switch measurements, axe, chip name).

## Cleanup
Ports 8000, 5173, 4173 confirmed free after stopping servers.
