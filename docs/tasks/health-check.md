# Plan: Health check (pilot)

Contract: `docs/api-contract.md`.

## Observed state / assumptions
- `backend/` already has `vendor/` and a `backend/CLAUDE.md` containing only Laravel Boost bootstrap text, but no `routes/`, `config/` or `bootstrap/` found. It is likely an incomplete/broken scaffold. B0 must verify (`ls`, `php artisan --version`) and, if incomplete, scaffold ADDITIVELY (e.g. `composer create-project` into a new empty temp dir, then copy missing files). No deletion/overwrite of existing files without user approval.
- `frontend/package.json` exists; F0 must inspect whether it is a usable Vite React-TS app before scaffolding. Do not overwrite existing files.
- Laravel 11+ style: `routes/api.php` needs `php artisan install:api` (or `api:` in `bootstrap/app.php`) so `/api` prefix works. Sanctum not needed for this feature.
- SQLite configured via `.env` (agents must not read/edit `.env`; use `.env.example` and tell the user to copy it).
- Boost install (`composer require laravel/boost --dev`) in backend/CLAUDE.md is optional; out of scope unless user asks.
- Design: no designer step; minimal UI (heading, status text, retry button, `role="status"`/`role="alert"` for a11y).

## Tasks
| ID | Owner | Owned paths | Depends on | Acceptance criteria |
|---|---|---|---|---|
| B1 | backend-developer | `backend/` (routes/api.php, bootstrap/app.php, config/cors.php, app/Http/Controllers/HealthController.php or closure, tests/Feature/HealthTest.php, .env.example) | contract | Verify/complete scaffold. `GET /api/health` returns 200 JSON exactly per contract; `time` parses as ISO 8601. CORS per contract. Pest/PHPUnit feature tests: 200 + shape, time format, CORS header for Vite origin, preflight. `php artisan test` green. `.env.example` documents `CORS_ALLOWED_ORIGINS`, `DB_CONNECTION=sqlite`. |
| F1 | frontend-developer | `frontend/` | contract | Vite React-TS app runs (`npm run dev` on 5173), `.env.example` with `VITE_API_URL=http://localhost:8000`. `src/api/health.ts` typed fetch (`HealthResponse`), throws on non-2xx/network error/invalid shape. Page `HealthPage` states: loading ("Checking..."), ok (shows status + time), error (message + Retry button re-fetching and going back to loading). Abort in-flight request on unmount. Vitest+RTL tests for the 3 states and retry (mock fetch). `npx tsc --noEmit`, `npx vitest run`, `npm run build` pass. |
| Q1 | qa-engineer | `docs/qa/health-check.md`, `e2e/health.spec.ts`, Playwright config | B1, F1 | Real execution, see QA steps below. Report PASS/FAIL with evidence. |
| B2/F2 | owners of failing area | same as B1/F1 | Q1 bugs | Fix reported bugs only. |
| Q2 | qa-engineer | same as Q1 | B2/F2 | Re-run failed checks plus full smoke; final PASS required for done. |

## Parallel groups (execution order)
1. Group A (parallel, no path overlap): B1 (`backend/`) || F1 (`frontend/`). F1 develops against mocked fetch.
2. Group B: Q1 (needs both running).
3. Group C (only if bugs): B2 and/or F2 (parallel if different areas).
4. Group D: Q2 re-verification.

## QA steps (Q1, real execution)
1. `cd backend && php artisan serve` (port 8000); `cd frontend && npm run dev` (port 5173).
2. `curl -i http://localhost:8000/api/health -H "Accept: application/json"`: expect 200, JSON `{status:"ok", time}`, ISO 8601.
3. `curl -i -X OPTIONS http://localhost:8000/api/health -H "Origin: http://localhost:5173" -H "Access-Control-Request-Method: GET"`: expect 2xx and `Access-Control-Allow-Origin: http://localhost:5173`.
4. `curl -i http://localhost:8000/api/health -H "Origin: http://localhost:5173"`: ACAO header present. Negative: `Origin: http://evil.example` gets no ACAO header.
5. `curl -i -X POST http://localhost:8000/api/health`: 405.
6. Browser (Playwright, started from Vite origin): page shows loading then ok with time; zero CORS errors in console; network request goes to `VITE_API_URL`.
7. Error state: stop the Laravel server (or use route interception to return 500/abort); page shows error and Retry. Restart the server, click Retry: page reaches ok.
8. Run `php artisan test`, `npx vitest run`, `npx tsc --noEmit`, `npm run build`; record results.
9. Write `docs/qa/health-check.md` with commands, outputs, PASS/FAIL. Stop servers afterwards.

## Risks
- Existing partial backend/frontend contents (see assumptions): scaffold must be additive; ask user before anything destructive.
- Laravel `/api` routing missing by default in new versions (`install:api`).
- CORS config mismatch (localhost vs 127.0.0.1, port) is the likeliest integration bug.
- Windows PATH stale for php/composer: restart terminal.
- Agents cannot read `.env`; user must create it from `.env.example` and run `php artisan key:generate` if missing.

## Definition of done
- B1 and F1 acceptance met; all unit/feature tests green.
- Q1 (or Q2 after fixes) reports PASS with curl, CORS and browser evidence.
- `docs/api-contract.md` matches the implemented behavior.
