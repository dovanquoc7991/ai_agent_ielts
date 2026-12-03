# IELTS Mock Test and Practice Platform

An e-commerce web application that SELLS access to IELTS mock tests and practice. Customers compare packages, buy them, and manage orders, payments and access. Admins manage the catalogue, orders, payments, coupons and site settings.

Phase 1 (implemented) is not a teaching product: there are no courses, classes, teachers, videos or booking. The exam interface (Listening, Reading, Writing, Speaking, timers, scoring) is Phase 2 and is not built; Phase 1 only provides the entitlement checks Phase 2 will call. A wider learning-platform scope for Phase 2+ (practice tests, mock exams, AI feedback, vocabulary, video courses, analytics, English and Vietnamese UI) is proposed in `docs/product/` as a DRAFT and is not approved yet.

Status: Phase 1 feature complete, in Sprint 6 (QA and release). Open items are in `.claude/context/knowledge/KNOWN_ISSUES.md`.

## References

- Reference website: https://ieltsx.uz/
- ChatGPT prompt used for the project brief: https://chatgpt.com/share/6b0ab995-a8c0-83ec-aa6a-3d5a48397536

## Architecture

- Backend: Laravel 13 (PHP 8.3+), Sanctum SPA cookie authentication, JSON API under `/api/v1` (health probe at `/api/health`). MySQL 8.4 in every environment (ADR-007).
- Frontend: React 19 + TypeScript + Vite single-page app, react-router, TanStack Query, react-hook-form + zod, plain CSS with CSS variables (light and dark themes).
- The SPA talks to the API only as described in `docs/api/API_CONTRACT.md`. Prices, totals and access rules are always computed on the server.
- Payments: no real gateway in Phase 1. A `manual` provider (bank transfer, an admin confirms) and a clearly labelled `test` provider (never available in production).
- Hosting model: SPA and API must be on the same site (same registrable domain) because auth uses cookies.

```
backend/    Laravel API (app/, routes/, database/, tests/, config/)
frontend/   React + Vite SPA (src/, public/)
e2e/        Playwright end-to-end tests (own package.json)
docs/       Product, features, architecture, decisions (ADRs), API contract, schema, design system, operations, QA reports
.claude/    AI development setup: agents, rules, skills, context
```

Key documents: `docs/README.md` (index), `docs/product/PRODUCT_REQUIREMENTS.md`, `docs/decisions/`, `docs/architecture/SYSTEM_ARCHITECTURE.md`, `docs/database/SCHEMA.md`, `docs/api/API_CONTRACT.md`, `docs/operations/RUNBOOK.md` (includes the user guide), `docs/qa/security-review.md`.

## Requirements

- PHP 8.3 or newer with the extensions Laravel needs: ctype, curl, dom, fileinfo, mbstring, openssl, pdo, `pdo_mysql`, tokenizer, xml. Add `gd` (logo re-encoding, optional).
- MySQL 8.4 server and client (`mysql`, `mysqladmin`), running locally for development and for the backend tests.
- Composer 2
- Node.js and npm (the versions required by Vite 8 and TypeScript 7; use a current LTS) for `frontend/` and `e2e/`
- Optional for e2e: Microsoft Edge (the Playwright config uses `channel: 'msedge'`)

## Run the website with the scripts (recommended)

Short version: see [`scripts/README.md`](scripts/README.md). Daily development is `bash scripts/dev.sh` (macOS/Linux) or `scripts\dev.cmd` (Windows).

The `scripts/` folder installs and starts everything for you. Four steps, the same on every system. The commands differ only by operating system.

**Step 1. Install the tools once**: PHP 8.3+, Composer 2, Node.js LTS, MySQL 8.4.

| System | How |
|---|---|
| Windows | PHP: `winget install PHP.PHP.8.3`. Node.js: `winget install OpenJS.NodeJS.LTS`. Composer is not in winget: download and run `Composer-Setup.exe` from https://getcomposer.org/download/ (it finds your PHP). MySQL: `winget install Oracle.MySQL` (then make sure the MySQL service is running and `mysql` is on PATH). Then open a NEW terminal. If PHP has no `php.ini`, copy `php.ini-development` to `php.ini` and enable `pdo_mysql`, `fileinfo`, `zip`, `mbstring`, `openssl`, `curl`. |
| macOS | `brew install php composer node mysql@8.4 && brew services start mysql@8.4` (needs [Homebrew](https://brew.sh)) |

**Step 2. First-time setup (once).** Run from the repository root.

| System | Command |
|---|---|
| Windows | double-click `scripts\setup.cmd`, or `scripts\setup.cmd -AdminEmail admin@example.test` |
| macOS / Linux | `bash scripts/setup.sh --admin-email admin@example.test` |

It checks the tools, installs dependencies, creates `backend/.env`, creates the MySQL databases `ielts` and `ielts_testing` and writes the `DB_*` settings to `backend/.env` (default user `root` with no password; pass `--db-user`/`--db-password`, or `-DbUser`/`-DbPassword` on Windows, to use another account), loads demo data (7 sample packages, FAQs, settings, coupon `SAMPLE10`) and installs the frontend. The admin email is optional but needed to open `/admin`; the script asks for the password (min 10 characters). Safe to run again.

**Step 3. Start the website.**

| System | Command |
|---|---|
| Windows | double-click `scripts\dev.cmd` (same as `start.cmd`) |
| macOS / Linux | `bash scripts/dev.sh` (both servers in this terminal, Ctrl+C stops them), or `bash scripts/start.sh` to run them in the background |

Wait until it prints `Web app is up` and `API is up`; the browser opens at **http://127.0.0.1:5173** (API on http://127.0.0.1:8000). On Windows the servers run in two windows named "IELTS API" and "IELTS Web"; on macOS `dev.sh` shows both outputs in the terminal (`start.sh` runs them in the background). Before starting, the scripts check MySQL, install changed dependencies and run new migrations. Open the site on `127.0.0.1`, not `localhost`.

**Step 4. Stop the website when you are done.**

| System | Command |
|---|---|
| Windows | `scripts\stop.cmd` (or close the two server windows) |
| macOS / Linux | `bash scripts/stop.sh` |

Useful extras:

| Need | Windows | macOS / Linux |
|---|---|---|
| Get the email link after registering (verification or password reset; development does not send real email) | `scripts\last-mail.cmd` (`-Open` opens it) | `bash scripts/last-mail.sh` (`--open` opens it) |
| Use other ports because 8000 or 5173 is busy | `scripts\start.cmd -ApiPort 8010 -WebPort 5180` | `bash scripts/start.sh --api-port 8010 --web-port 5180` |
| Stop servers that use other ports | `scripts\stop.cmd -ApiPort 8010 -WebPort 5180` | `bash scripts/stop.sh --api-port 8010 --web-port 5180` |
| Run a real queue worker | `scripts\start.cmd -Queue` | `bash scripts/start.sh --queue` |
| Show all options | `powershell Get-Help .\scripts\start.ps1 -Detailed` | `bash scripts/start.sh --help` |

What to do first in the site: register an account, run `last-mail` and open the verification link, add a package to the cart and check out with bank transfer. The order stays Pending until an admin confirms the payment in `/admin` (Payments); log in with the admin email from step 2.

Script problems and fixes:

| Message or symptom | Fix |
|---|---|
| `... not found` for php, composer, node or npm | Install it (step 1), then open a NEW terminal |
| `Missing PHP extensions: ...` | Enable them in `php.ini` (Windows) or check `which php` and `php -v` (macOS) |
| `backend\vendor is missing` / `frontend\node_modules is missing` / `backend\.env is missing` | Run the setup script first (step 2) |
| `Port 8000 is already in use by ...` | Run the stop script, or start with other ports (table above). It names the program that holds the port |
| Windows says scripts are disabled | Use the `.cmd` files; they bypass the policy for that run only |
| Login or CSRF errors | You opened `localhost` instead of `127.0.0.1`, or you changed ports without the start script |
| `bad interpreter ... ^M` (macOS) | Windows line endings in the `.sh` files: `perl -pi -e 's/\r$//' scripts/*.sh` |
| `last-mail` finds no link | Register on the server started by the start script, then run it again |
| Uploaded logo shows 404 (Windows) | `storage:link` needs Developer Mode or an Administrator terminal; run `php artisan storage:link` in `backend\` |

The scripts never edit `backend/.env` or `frontend/.env` after setup. The start script sets CORS, cookie and queue options only for the processes it launches. The sections below explain every step by hand if you prefer not to use the scripts.

## Quick start (new machine, step by step)

Use this when you receive the source from someone else. Details and explanations are in the sections below.

### Sharing the source

Prefer `git clone`. To send a zip instead, commit your changes and run this at the repository root. It only includes committed files, so it never contains `.env`, `vendor`, `node_modules` or your database:

```
git archive --format=zip -o ielts-source.zip HEAD
```

Never send `backend/.env` (it holds your private `APP_KEY` and any credentials). The recipient creates their own from `.env.example`. The zip also contains `e2e/node_modules` while that folder is still tracked by git; it is harmless and can be deleted.

### Fastest way on Windows: the scripts

After installing the tools (step 1 below), the scripts in `scripts/` do steps 2 to 4 for you. Double-click the `.cmd` files, or run them from PowerShell at the repository root.

| Script | What it does |
|---|---|
| `scripts\setup.cmd` | First-time setup: checks PHP, Composer and Node, runs `composer install`, creates `backend/.env` and `APP_KEY`, creates the MySQL databases and sets `DB_*` in `.env`, runs `migrate` and `db:seed`, links storage, runs `npm install`. Safe to re-run: it keeps your existing `.env` and data. |
| `scripts\start.cmd` | Starts the API and the web app in two windows, waits until both answer, then opens the browser at http://127.0.0.1:5173. |
| `scripts\stop.cmd` | Stops the servers started by `start.cmd`. It only touches this project's processes and leaves other programs alone. |
| `scripts\last-mail.cmd` | Shows the latest verification or password-reset link. In development the app does not deliver real email (`MAIL_MAILER=log`): it writes the message to `backend\storage\logs\laravel.log`. This script reads the end of that file and decodes the link (`-Open` opens it in the browser). |

```powershell
scripts\setup.cmd -AdminEmail admin@example.test     # also creates the admin account (asks for a password)
scripts\start.cmd                                    # default ports: API 8000, web 5173
scripts\start.cmd -ApiPort 8010 -WebPort 5180        # use other ports if the defaults are busy
scripts\start.cmd -Queue                             # run a real queue worker instead of sending mail immediately
scripts\stop.cmd                                     # use the same -ApiPort / -WebPort you started with
```

Notes: `start` never edits `backend/.env` or `frontend/.env`; it sets CORS, cookie and queue settings only for the processes it starts, and sends mail immediately (log mailer) unless you pass `-Queue`. Open the site on `127.0.0.1`, not `localhost`.

### macOS / Linux: the shell scripts

Same three scripts plus the mail helper, written for the default macOS bash (3.2) and zsh. Run them with `bash`, so no `chmod` is needed.

1. Install the tools once with [Homebrew](https://brew.sh) (it installs PHP with `pdo_mysql`, mbstring, zip and the other extensions Laravel needs):
   ```bash
   brew install php composer node mysql@8.4
   brew services start mysql@8.4
   php -v && composer -V && node -v     # PHP must be 8.3 or newer
   ```
2. From the repository root:
   ```bash
   bash scripts/setup.sh --admin-email admin@example.test   # first time only; asks for the admin password
   bash scripts/dev.sh                                      # API (8000) + web (5173) in this terminal; Ctrl+C stops both
   bash scripts/start.sh                                    # same, but in the background
   bash scripts/last-mail.sh                                # shows the latest verification / reset link
   bash scripts/stop.sh                                     # stops everything started by start.sh
   ```
   Options: `start.sh --api-port 8010 --web-port 5180`, `start.sh --queue`, `start.sh --no-browser`, `last-mail.sh --open`, `stop.sh --api-port 8010 --web-port 5180` (use the same ports you started with). Every script accepts `--help`.

| Script | Same as Windows |
|---|---|
| `scripts/setup.sh` | `setup.cmd` |
| `scripts/dev.sh` (foreground, Ctrl+C stops) | `dev.cmd` |
| `scripts/start.sh` (background; `stop.sh --logs` prints the log folder) | `start.cmd` |
| `scripts/stop.sh` | `stop.cmd` |
| `scripts/last-mail.sh` | `last-mail.cmd` |

Troubleshooting on macOS:

- `bad interpreter: /usr/bin/env bash^M`: the file got Windows line endings (for example from a zip made on Windows). Fix with `perl -pi -e 's/\r$//' scripts/*.sh`. The repository's `.gitattributes` already forces LF for `*.sh` when you use `git clone`.
- `php: command not found` right after installing: open a new terminal, or run `eval "$(/opt/homebrew/bin/brew shellenv)"` (Apple Silicon) or `eval "$(/usr/local/bin/brew shellenv)"` (Intel).
- Port already in use: `lsof -nP -iTCP:5173 -sTCP:LISTEN` shows the program holding it; stop it or pass other ports.
- Mail: the app does not send real email in development; use `bash scripts/last-mail.sh` to get the link.

These macOS scripts were syntax-checked and their helpers (the `.env` editing and the mail-link decoder) were tested on another system, but the full `setup`/`start`/`stop` run was not executed on a Mac. Report any problem and it will be fixed.

### 1. Install the tools

- PHP 8.3 or newer with these extensions enabled: `mbstring`, `openssl`, `fileinfo`, `curl`, `zip`, `pdo_mysql`. On Windows, if PHP has no `php.ini`, copy `php.ini-development` to `php.ini` and remove the leading `;` from the matching `extension=` lines.
- Composer 2
- Node.js (current LTS) and npm
- MySQL 8.4, running (macOS: `brew services start mysql@8.4`)

Check with `php -v`, `composer -V` and `node -v`.

### 2. Install and prepare (once)

```powershell
# Backend
cd backend
composer install
copy .env.example .env                              # Unix: cp .env.example .env
php artisan key:generate
mysql -uroot -e "CREATE DATABASE IF NOT EXISTS ielts CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE DATABASE IF NOT EXISTS ielts_testing CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
# then set DB_CONNECTION=mysql, DB_HOST, DB_PORT, DB_DATABASE=ielts, DB_USERNAME, DB_PASSWORD in .env
php artisan migrate
php artisan db:seed
php artisan storage:link

# Frontend
cd ..\frontend
npm install
```

### 3. Edit `backend/.env` for development

Make sure these lines exist (add any that are missing, because `.env.example` may not list every variable):

```
MAIL_MAILER=log
QUEUE_CONNECTION=sync
SESSION_DRIVER=database
FRONTEND_URL=http://localhost:5173
ADMIN_EMAIL=admin@example.test
ADMIN_PASSWORD=<a strong password, at least 10 characters>
```

`QUEUE_CONNECTION=sync` sends mail immediately without a queue worker. After setting `ADMIN_EMAIL` and `ADMIN_PASSWORD`, run `php artisan db:seed` again in `backend/` to create the admin user (used for `/admin`).

### 4. Start the website (two terminals)

```powershell
# Terminal 1: API
cd backend
php artisan serve --port=8000

# Terminal 2: SPA
cd frontend
npm run dev
```

Open http://localhost:5173.

### 5. Things to know

- **One host everywhere.** If you open the SPA on `localhost`, the API must also be `localhost`. Do not mix `localhost` and `127.0.0.1`, or login and CSRF will fail.
- **Keep the default ports** 5173 (SPA) and 8000 (API); CORS and the cookie domain are configured for them. If you change a port, update `CORS_ALLOWED_ORIGINS` and `SANCTUM_STATEFUL_DOMAINS` in `backend/.env`.
- **Emails** (verification, password reset) are not sent anywhere with `MAIL_MAILER=log`. Open `backend/storage/logs/laravel.log` and copy the link.
- **Payments** are manual bank transfer only. An order stays Pending until an admin confirms the payment in `/admin` (Payments); only then does the customer get access.

### 6. Common problems

| Problem | Fix |
|---|---|
| `could not find driver` | The `pdo_mysql` extension is not enabled in `php.ini` |
| `SQLSTATE[HY000] [2002] Connection refused` | MySQL is not running (macOS: `brew services start mysql@8.4`) or `DB_HOST`/`DB_PORT` are wrong |
| Port 5173 or 8000 already in use | Stop the other process that uses it |
| Login fails or returns 419 | Mixed `localhost` and `127.0.0.1`, or a non-default port |
| Uploaded logo returns 404 | Run `php artisan storage:link` |
| No email received | Check `backend/storage/logs/laravel.log` |
| Another Vite process is running for this project | Stop it, or start with `npm run dev -- --bypass-lock` and a different `--port` |

## First-time setup

Backend (from `backend/`). Windows PowerShell and Unix are the same except the copy command.

```
cd backend
composer install
copy .env.example .env        # Unix: cp .env.example .env
php artisan key:generate
```

Edit `backend/.env` before migrating (see `docs/operations/RUNBOOK.md` for every variable). For local development set at least:

```
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=ielts
DB_USERNAME=root
DB_PASSWORD=
MAIL_MAILER=log
SESSION_DRIVER=database
QUEUE_CONNECTION=database     # or sync, to skip running a worker
FRONTEND_URL=http://localhost:5173
ADMIN_EMAIL=admin@example.test
ADMIN_PASSWORD=<choose a strong password, at least 10 chars>
```

Note: `.claude/context/knowledge/KNOWN_ISSUES.md` records that some of these variables may be missing from `.env.example`; add any that are absent. Use the SAME host everywhere (`localhost` or `127.0.0.1`, not a mix).

Then:

```
mysql -uroot -e "CREATE DATABASE IF NOT EXISTS ielts CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE DATABASE IF NOT EXISTS ielts_testing CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
php artisan migrate
php artisan db:seed
php artisan storage:link
```

`db:seed` always loads website settings and FAQs. In `local`/`testing` environments it also creates the admin user (from `ADMIN_EMAIL`/`ADMIN_PASSWORD`), an optional demo customer (`DEMO_CUSTOMER_EMAIL`/`DEMO_CUSTOMER_PASSWORD`), sample packages of every type and a sample coupon `SAMPLE10`. It is idempotent and never overwrites an existing account.

Frontend (from `frontend/`):

```
cd frontend
npm install
```

Optional `frontend/.env` (all `VITE_*` values are public, never put secrets there):

```
VITE_API_URL=http://localhost:8000
VITE_SITE_URL=http://localhost:5173
```

Both have defaults for local development.

## Running in development

Run each command in its own terminal.

| What | Command (directory) |
|---|---|
| API | `php artisan serve --host=127.0.0.1 --port=8000` (`backend/`) |
| SPA | `npm run dev -- --host 127.0.0.1 --port 5173` (`frontend/`) |
| Queue worker (mail) | `php artisan queue:work` (`backend/`); not needed with `QUEUE_CONNECTION=sync` |
| Scheduler | `php artisan schedule:work` (`backend/`); runs `entitlements:expire` every 5 minutes |

Then open http://127.0.0.1:5173.

Quick start on Windows PowerShell (two terminals):

```powershell
# Terminal 1: API
$env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")   # only if `php` is not found
cd backend
php artisan serve --host=127.0.0.1 --port=8000

# Terminal 2: SPA
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173
```

Things that commonly go wrong:

- **Use one host everywhere.** Open the SPA on `127.0.0.1` if the API runs on `127.0.0.1`. Mixing `localhost` and `127.0.0.1` breaks the session cookie and CSRF. Both origins are allowed by CORS, but the browser treats them as different sites.
- **Port already in use.** Another Vite or PHP server may hold 5173 or 8000 (another project, or a test run). Stop it or change the port. If you change the SPA port, add the new origin to `CORS_ALLOWED_ORIGINS` and `SANCTUM_STATEFUL_DOMAINS` in `backend/.env`.
- **Emails never arrive.** Mail is queued. Run the queue worker, or set `QUEUE_CONNECTION=sync`.
- **Logo shows a 404.** Run `php artisan storage:link` once.

`composer dev` (in `backend/`) runs `php artisan dev`, a framework command that starts the dev processes together; check its output on your machine, it was not verified for this project.

Mail uses the `log` mailer in development: verification and reset emails are written to `backend/storage/logs/laravel.log`. Open that file to copy the link.

## Building for production

### Frontend

```
cd frontend
npm run build       # runs `tsc -b` (type check) then `vite build`; output goes to frontend/dist
npm run preview -- --host 127.0.0.1 --port 4173    # optional: serve the built output locally
```

- Set `VITE_API_URL` (public API address) and `VITE_SITE_URL` (public web address) BEFORE building. They are baked into the bundle and used to generate `dist/robots.txt` and canonical URLs. Never put secrets in `VITE_*` variables.
- To preview the build against a local API, add the preview origin (for example `http://127.0.0.1:4173`) to `CORS_ALLOWED_ORIGINS` in `backend/.env`, otherwise API calls are blocked by CORS.
- `dist/` is static. Serve it from any static host or web server, with a fallback to `index.html` for client-side routes.

### Backend

There is no build step. Install without dev packages and cache the configuration:

```
cd backend
composer install --no-dev --optimize-autoloader
php artisan migrate --force
php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan storage:link
```

Before going live, also set `APP_ENV=production`, `APP_DEBUG=false`, a real `APP_KEY`, HTTPS-only cookies (`SESSION_SECURE_COOKIE=true`), the production origins, and keep `PAYMENTS_TEST_PROVIDER_ENABLED=false`. Run a queue worker under a process supervisor and a scheduler (`php artisan schedule:run` every minute) so mail and `entitlements:expire` work. The full checklist and every environment variable are in `docs/operations/RUNBOOK.md`; the findings that affect deployment are in `docs/qa/security-review.md`.

## Tests

| Suite | Command |
|---|---|
| Backend (PHPUnit) | `php artisan test` in `backend/` |
| Backend style | `vendor/bin/pint --test` in `backend/` |
| Frontend unit and component | `npm test` (or `npx vitest run`) in `frontend/` |
| Frontend types | `npx tsc --noEmit -p tsconfig.app.json` in `frontend/` |
| Frontend lint | `npm run lint` in `frontend/` |
| Frontend production build | `npm run build` in `frontend/` |
| End to end (Playwright) | see below |

Never point tests at a database you care about. The backend tests use their own MySQL database `ielts_testing` (`phpunit.xml`, created by the setup script); MySQL must be running. Credentials come from `backend/.env`.

### End-to-end tests

The specs in `e2e/` expect the API on http://localhost:8000 and the SPA on http://localhost:5173, already running, with an admin and demo data seeded as above.

```
cd e2e
npm install
npx playwright test                       # all specs
npx playwright test sprint3-auth.spec.ts  # one spec
```

The config runs one worker with Microsoft Edge (`channel: 'msedge'`). The Sprint 6 specs (`s6-*.spec.ts`) use `e2e/s3-helpers.ts` and `e2e/s6-lib.ts`; the helpers read `QA_DIR` and `DB_DATABASE` from the environment (an isolated QA copy of the database, guarded to paths containing `qa_s6`); read them before running. The QA environment scripts (`qa-env*.sh`) currently assume Windows paths. The specs cover the health check, Sprints 1 to 3, and Sprint 6 commerce, admin, authorization matrix, production guard and visual checks. Because the API throttles to 60 requests per minute per IP, long runs can see 429 responses.

## Demo data and the admin account

- Admin (local testing):
  1. Open `backend/.env` and set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (use a password of at least 10 characters).
  2. From the `backend` directory, run:

     ```powershell
     php artisan db:seed
     ```

  3. Open `http://localhost:5173/login` and sign in with those credentials. The account is created with role `ADMIN`, so it can open `/admin`, create/publish exams and test every exam without consuming customer entitlements.

  The seeder skips admin creation if either variable is empty and never changes an existing user. To seed only the admin in another environment, run `php artisan db:seed --class=AdminUserSeeder` (add `--force` in production). There is no `app:create-admin` command.
- Remove `ADMIN_PASSWORD` from the environment after seeding in any shared or production environment, and change the password from the profile page.

## The agent team and workflow

The Claude Code Main Session coordinates the work (see `CLAUDE.md`); there is no separate orchestrator agent. Specialist agents are defined in `.claude/agents/`:

| Agent | Responsibility |
|---|---|
| product-analyst | Product requirements and feature specs (`docs/product/`, `docs/features/`) |
| architect | Architecture and ADRs (`docs/architecture/`, `docs/decisions/`) |
| ui-ux-designer | UX and design system (`docs/design-system/`) |
| frontend-engineer | React implementation (`frontend/`) |
| backend-engineer | Laravel API (`backend/`, `docs/api/API_CONTRACT.md`) |
| database-engineer | Schema and migrations (`docs/database/SCHEMA.md`) |
| qa-engineer | Tests and QA reports (`backend/tests`, frontend tests, `e2e/`, `docs/qa/`) |
| code-reviewer, security-reviewer, architecture-reviewer | Read-only independent reviews |

Shared rules live in `.claude/rules/`, reusable workflows in `.claude/skills/`, and the session context in `.claude/context/`. Migrations are forward-only (no `migrate:fresh`, rollback or wipe). Agents never read `.env` files.


