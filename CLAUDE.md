# Project: Laravel API + React TypeScript SPA

## Architecture
```
backend/    Laravel (PHP 8.3) API-only, SQLite (dev), Sanctum auth, PHPUnit/Pest
frontend/   React + TypeScript + Vite, Vitest + React Testing Library, Playwright E2E
docs/       api-contract.md, tasks/ (plans), design/ (UI specs), qa/ (reports)
e2e/        Playwright tests (owned by qa-engineer)
.claude/    agents/ (subagents) and settings.json (permissions)
```
Frontend talks to backend only through the contract in `docs/api-contract.md`. Base URL via `VITE_API_URL`.

## Multi-agent team (.claude/agents/)
| Agent | Role | Writes only in |
|---|---|---|
| project-manager | Analyze requirements, split tasks, write plan + API contract | `docs/` |
| ui-ux-designer | Review UI, design layouts/states/responsive, keep consistency | `docs/design/` |
| frontend-developer | React/TS components, API integration, frontend tests | `frontend/` |
| backend-developer | DB/migrations, Laravel API, business logic, security/perf | `backend/`, `docs/api-contract.md` |
| qa-engineer | Test planning, run tests and the real app, report/verify bugs | test dirs, `e2e/`, `docs/qa/` |

## Rules for the Main Agent
- Proactively delegate. For any non-trivial feature (more than one file or layer), start with `project-manager`, then follow its plan. Do trivial edits (typos, one-line fixes) directly.
- Typical flow: project-manager -> ui-ux-designer (if UI) -> backend-developer and frontend-developer IN PARALLEL -> qa-engineer -> fix bugs -> qa-engineer re-verifies.
- Run subagents in parallel (multiple Agent calls in one message) only when their owned paths do not overlap. Otherwise run sequentially.
- Subagents cannot spawn subagents; the main agent orchestrates and passes outputs (contract, spec paths) between them.
- A feature is NOT done until qa-engineer reports PASS based on real execution (servers running, curl/Playwright evidence), not code reading.
- Brief each subagent with: goal, files it owns, inputs (doc paths), acceptance criteria.

## Safety rules (all agents)
- No destructive operations: no `rm -rf`/recursive deletes, `git reset --hard`, `git clean`, force push, `php artisan migrate:fresh|reset|rollback`, `db:wipe`. Enforced by `.claude/settings.json` deny list.
- Never read or edit `.env*` files; document variables in `.env.example`.
- Migrations are additive only. Ask the user before anything irreversible.

## Common commands
- Backend: `cd backend && php artisan serve`, `php artisan test`, `php artisan migrate`
- Frontend: `cd frontend && npm run dev`, `npx vitest run`, `npx tsc --noEmit`, `npm run build`
- E2E: `npx playwright test`

## Environment notes
- Windows. PHP and Composer installed via winget; restart the terminal if PATH is stale.
