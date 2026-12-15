# Dev scripts

Run every command from the repository root. On macOS/Linux use the `.sh` files with `bash`; on Windows double-click the `.cmd` files (or run them in a terminal).

## Requirements (install once)

| Tool | macOS (Homebrew) | Windows |
|---|---|---|
| PHP 8.3+ with `pdo_mysql` | `brew install php` | `winget install PHP.PHP.8.3` |
| Composer 2 | `brew install composer` | `Composer-Setup.exe` from getcomposer.org |
| Node.js LTS | `brew install node` | `winget install OpenJS.NodeJS.LTS` |
| MySQL 8.4 | `brew install mysql@8.4` | `winget install Oracle.MySQL` |

## Daily use

| What | macOS / Linux | Windows |
|---|---|---|
| **First time** (or after a fresh clone) | `bash scripts/setup.sh --admin-email you@example.test` | `scripts\setup.cmd -AdminEmail you@example.test` |
| **Start developing** (API + web) | `bash scripts/dev.sh` | `scripts\dev.cmd` |
| Run in the background instead | `bash scripts/start.sh` | — (`dev.cmd` already opens separate windows) |
| Stop | Ctrl+C in the `dev.sh` terminal, or `bash scripts/stop.sh` | close the windows, or `scripts\stop.cmd` |
| Latest verification / reset email link | `bash scripts/last-mail.sh` (`--open` opens it) | `scripts\last-mail.cmd` |

The app opens at **http://127.0.0.1:5173** with the API at **http://127.0.0.1:8000**. Use `127.0.0.1`, not `localhost`, or login cookies will not work.

## What `dev` / `start` do automatically

1. Check that MySQL is running. On macOS a stopped Homebrew MySQL service is started for you, and the database named in `backend/.env` is created if it is missing.
2. Run `composer install` / `npm install`, but only when the dependencies are missing or `composer.lock` / `package-lock.json` changed (for example after `git pull`).
3. Clear stale Laravel config and route caches, then run new migrations. Migrations only move forward; data is never wiped.
4. Start Laravel (`php artisan serve`) and Vite. `dev.sh` shows both outputs in one terminal with `[api]` / `[web]` prefixes.
5. Wait until both answer, print the URLs and open the browser. If a server fails to start, its error is shown and everything is stopped again.

## Options

| Option (sh) | Option (Windows) | Effect |
|---|---|---|
| `--api-port 8010 --web-port 5180` | `-ApiPort 8010 -WebPort 5180` | Use other ports (for example to run a second clone) |
| `--queue` | `-Queue` | Run a real queue worker instead of sending mail immediately |
| `--no-browser` | `-NoBrowser` | Do not open the browser |
| `--no-sync` | `-NoSync` | Skip the dependency and migration step (faster restart) |
| `--simulator` (`dev.sh` only, macOS) | — | Open the site in the booted iOS Simulator instead of the Mac browser |
| `--db-user u --db-password p --db-name n` (setup only) | `-DbUser u -DbPassword p -DbName n` | MySQL account and database written to `backend/.env` |

Every script prints its options with `--help` (sh).

## Notes

- `setup` is safe to re-run. It keeps your `backend/.env` and data, and switches an old SQLite `.env` to MySQL.
- The scripts never edit `frontend/.env`. They only edit `backend/.env` during `setup`: the `ADMIN_*` and `DB_*` values. The dev URLs and CORS settings are passed to the servers as process environment variables.
- `stop` only stops processes that run from this project folder. Other programs on the same ports are left alone.
- PID files and background logs live in a temporary folder per checkout: `bash scripts/stop.sh --logs` prints it.
- Tests are separate: `cd backend && php artisan test` (uses the `ielts_testing` MySQL database), `cd frontend && npm test`.
