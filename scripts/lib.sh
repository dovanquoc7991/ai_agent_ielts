#!/usr/bin/env bash
# Shared helpers for setup.sh / dev.sh / start.sh / stop.sh / last-mail.sh (sourced, not run directly).
# Written to work with the default bash 3.2 on macOS (no bash 4 features).

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
ENV_FILE="$BACKEND/.env"

# One run directory per checkout, so two clones of the repo never share PID files or logs.
_tmp="${TMPDIR:-/tmp}"; _tmp="${_tmp%/}"
RUN_DIR="$_tmp/ielts-dev-$(printf '%s' "$ROOT" | cksum | cut -d' ' -f1)"
LEGACY_RUN_DIR="$_tmp/ielts-dev"   # used by older versions of these scripts; stop.sh still cleans it

DEFAULT_API_PORT=8000
DEFAULT_WEB_PORT=5173
DEFAULT_HOST=127.0.0.1

if [ -t 1 ]; then
  C_CYAN=$'\033[36m'; C_GREEN=$'\033[32m'; C_YELLOW=$'\033[33m'; C_RED=$'\033[31m'; C_GRAY=$'\033[90m'
  C_MAGENTA=$'\033[35m'; C_BLUE=$'\033[34m'; C_OFF=$'\033[0m'
else
  C_CYAN=''; C_GREEN=''; C_YELLOW=''; C_RED=''; C_GRAY=''; C_MAGENTA=''; C_BLUE=''; C_OFF=''
fi

step() { printf '\n%s==> %s%s\n' "$C_CYAN" "$1" "$C_OFF"; }
ok()   { printf '    %sOK%s  %s\n' "$C_GREEN" "$C_OFF" "$1"; }
warn() { printf '    %s!!%s  %s\n' "$C_YELLOW" "$C_OFF" "$1"; }
fail() { printf '    %sXX%s  %s\n' "$C_RED" "$C_OFF" "$1"; }
die()  { printf '\n%s%s%s\n' "$C_RED" "$1" "$C_OFF" >&2; exit 1; }

have_cmd() { command -v "$1" >/dev/null 2>&1; }

is_port() { case "$1" in ''|*[!0-9]*) return 1 ;; esac; [ "$1" -ge 1 ] && [ "$1" -le 65535 ]; }

# ---------------------------------------------------------------- .env helpers

# get_env_value FILE KEY  -> prints the value (empty if missing)
get_env_value() {
  [ -f "$1" ] || return 0
  grep -E "^$2=" "$1" 2>/dev/null | head -1 | cut -d= -f2- | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//'
}

# Same as get_env_value for backend/.env, without surrounding quotes, with a default.
env_value() {
  local v
  v="$(get_env_value "$ENV_FILE" "$1" | sed -e "s/^'\(.*\)'$/\1/" -e 's/^"\(.*\)"$/\1/')"
  printf '%s' "${v:-${2:-}}"
}

# set_env_value FILE KEY VALUE  -> replaces KEY=... or appends it (portable: uses perl, not sed -i)
set_env_value() {
  local file="$1" key="$2" value="$3"
  if [ -f "$file" ] && grep -qE "^${key}=" "$file"; then
    perl -i -pe 'BEGIN { $k = shift @ARGV; $v = shift @ARGV } s/^\Q$k\E=.*$/$k=$v/' "$key" "$value" "$file"
  else
    if [ -s "$file" ] && [ "$(tail -c1 "$file" | wc -l | tr -d ' ')" = "0" ]; then printf '\n' >> "$file"; fi
    printf '%s=%s\n' "$key" "$value" >> "$file"
  fi
}

# ---------------------------------------------------------------- processes and ports

# PIDs listening on a TCP port (one per line).
port_pids() { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | sort -u; }
port_free() { [ -z "$(port_pids "$1")" ]; }
port_owner() {
  local pid
  pid="$(port_pids "$1" | head -1)"
  [ -n "$pid" ] && echo "pid $pid ($(ps -p "$pid" -o comm= 2>/dev/null))"
}

# True if the process runs from this project folder (working directory or command line inside $ROOT).
pid_in_project() {
  local cwd cmd
  cwd="$(lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1)"
  case "$cwd/" in "$ROOT"/*) return 0 ;; esac
  cmd="$(ps -p "$1" -o command= 2>/dev/null)"
  case "$cmd" in *"$ROOT"*) return 0 ;; esac
  return 1
}

# Kill a process and all of its children (artisan serve and npm both start child processes).
kill_tree() {
  local pid="$1" sig="${2:-TERM}" child
  for child in $(pgrep -P "$pid" 2>/dev/null); do kill_tree "$child" "$sig"; done
  kill "-$sig" "$pid" 2>/dev/null
}

# Stop a process tree politely, then force it after a short grace period.
stop_tree() {
  local pid="$1" i=0
  kill -0 "$pid" 2>/dev/null || return 1
  kill_tree "$pid" TERM
  while [ "$i" -lt 10 ] && kill -0 "$pid" 2>/dev/null; do sleep 0.3; i=$((i + 1)); done
  kill -0 "$pid" 2>/dev/null && kill_tree "$pid" KILL
  return 0
}

# PID recorded by start.sh for a service, if that process is still alive.
running_pid() {
  local f="$RUN_DIR/$1.pid" pid
  [ -f "$f" ] || return 1
  pid="$(cat "$f" 2>/dev/null)"
  [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null && echo "$pid"
}

# Fail early with a clear message when a port is taken.
require_free_port() {
  local port="$1" pid
  port_free "$port" && return 0
  pid="$(port_pids "$port" | head -1)"
  if pid_in_project "$pid"; then
    die "Port $port is already used by this project (pid $pid). It is probably already running: stop it with 'bash scripts/stop.sh', or use other ports (--api-port / --web-port)."
  fi
  die "Port $port is used by another program: $(port_owner "$port"). Close it, or choose other ports with --api-port / --web-port."
}

# wait_for_url URL PID SECONDS  -> 0 ready, 1 timeout, 2 the process exited
wait_for_url() {
  local url="$1" pid="$2" max="$3" i=0
  while [ "$i" -lt "$max" ]; do
    kill -0 "$pid" 2>/dev/null || return 2
    curl -fsS -o /dev/null --max-time 2 "$url" 2>/dev/null && return 0
    sleep 1; i=$((i + 1))
  done
  return 1
}

open_url() {
  if have_cmd open; then open "$1" >/dev/null 2>&1
  elif have_cmd xdg-open; then xdg-open "$1" >/dev/null 2>&1
  else echo "Open this address in your browser: $1"; fi
}

# Open a page in the already booted iOS Simulator (macOS only). Never fatal: the servers keep running.
open_simulator_url() {
  if have_cmd xcrun && xcrun simctl openurl booted "$1" >/dev/null 2>&1; then
    open -a Simulator >/dev/null 2>&1
    ok "Opened $1 in the iOS Simulator"
  else
    warn "Could not open the iOS Simulator. Boot a device, then run: xcrun simctl openurl booted $1"
  fi
}

# ---------------------------------------------------------------- dev environment preparation

require_tools() {
  local t missing=""
  for t in "$@"; do have_cmd "$t" || missing="$missing $t"; done
  [ -z "$missing" ] || die "Missing tools:$missing. Install them (see scripts/README.md), then run: bash scripts/setup.sh"
}

mysql_ping() {
  MYSQL_PWD="$DB_PASS" mysqladmin --host="$DB_HOST" --port="$DB_PORT" --user="$DB_USER" \
    --connect-timeout=2 ping >/dev/null 2>&1
}

# Make sure MySQL answers (start the Homebrew service if it is local and stopped) and the database exists.
ensure_mysql() {
  [ -f "$ENV_FILE" ] || die "backend/.env is missing. Run: bash scripts/setup.sh"
  [ "$(env_value DB_CONNECTION)" = "mysql" ] || die "backend/.env does not use MySQL (DB_CONNECTION). Run: bash scripts/setup.sh"
  DB_HOST="$(env_value DB_HOST 127.0.0.1)"; DB_PORT="$(env_value DB_PORT 3306)"
  DB_USER="$(env_value DB_USERNAME root)"; DB_PASS="$(env_value DB_PASSWORD)"; DB_NAME="$(env_value DB_DATABASE ielts)"
  have_cmd mysqladmin || die "mysqladmin not found. Install MySQL 8.4 (macOS: brew install mysql@8.4)."

  if ! mysql_ping; then
    case "$DB_HOST" in
      127.0.0.1|localhost|::1) ;;
      *) die "Cannot reach MySQL at $DB_HOST:$DB_PORT as $DB_USER. Check the DB_* values in backend/.env." ;;
    esac
    local formula="" i=0
    have_cmd brew && formula="$(brew list --formula 2>/dev/null | grep -E '^mysql(@[0-9.]+)?$' | head -1)"
    [ -n "$formula" ] || die "MySQL is not running at $DB_HOST:$DB_PORT. Start it (Linux: sudo systemctl start mysql) and try again."
    warn "MySQL is not running; starting it with: brew services start $formula"
    brew services start "$formula" >/dev/null 2>&1 || true
    while [ "$i" -lt 30 ] && ! mysql_ping; do sleep 1; i=$((i + 1)); done
    mysql_ping || die "MySQL did not start within 30 seconds. Check: brew services info $formula"
  fi
  ok "MySQL is running ($DB_USER@$DB_HOST:$DB_PORT)"

  case "$DB_NAME" in *[!A-Za-z0-9_]*|"") die "Invalid DB_DATABASE in backend/.env: $DB_NAME" ;; esac
  MYSQL_PWD="$DB_PASS" mysql --host="$DB_HOST" --port="$DB_PORT" --user="$DB_USER" \
    -e "CREATE DATABASE IF NOT EXISTS \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci" \
    || die "Could not open or create database $DB_NAME (check the DB_* values in backend/.env)."
  ok "Database $DB_NAME ready"
}

# Install PHP / npm dependencies only when they are missing or the lockfile changed (for example after git pull).
sync_dependencies() {
  local marker="$BACKEND/vendor/composer/installed.json"
  if [ ! -f "$BACKEND/vendor/autoload.php" ] || [ "$BACKEND/composer.lock" -nt "$marker" ]; then
    step "composer install (dependencies missing or composer.lock changed)"
    (cd "$BACKEND" && composer install --no-interaction --prefer-dist) || die "composer install failed"
    touch "$marker"
  fi
  ok "PHP dependencies up to date"

  marker="$FRONTEND/node_modules/.package-lock.json"
  if [ ! -d "$FRONTEND/node_modules" ] || [ "$FRONTEND/package-lock.json" -nt "$marker" ]; then
    step "npm install (dependencies missing or package-lock.json changed)"
    (cd "$FRONTEND" && npm install --no-audit --no-fund) || die "npm install failed"
    touch "$marker"
  fi
  ok "Frontend dependencies up to date"
}

# Clear stale config/route caches (they silently hide .env and route edits) and apply new migrations.
prepare_backend() {
  local out
  (cd "$BACKEND" && php artisan config:clear -q && php artisan route:clear -q) || die "Could not clear the Laravel caches"
  out="$(cd "$BACKEND" && php artisan migrate --no-interaction 2>&1)" || { printf '%s\n' "$out" >&2; die "Database migration failed (see above)."; }
  case "$out" in
    *"Nothing to migrate"*) ok "Database schema up to date" ;;
    *) printf '%s\n' "$out" | grep -E 'DONE|FAIL' | sed 's/^/      /'; ok "New migrations applied" ;;
  esac
}

# Environment for the dev servers. Process-level only: backend/.env and frontend/.env are never modified.
export_dev_env() {
  API_URL="http://$HOST:$API_PORT"
  WEB_URL="http://$HOST:$WEB_PORT"
  export FRONTEND_URL="$WEB_URL" APP_URL="$API_URL"
  export CORS_ALLOWED_ORIGINS="$WEB_URL,http://localhost:$WEB_PORT"
  export SANCTUM_STATEFUL_DOMAINS="$HOST:$WEB_PORT,localhost:$WEB_PORT"
  export VITE_API_URL="$API_URL" VITE_SITE_URL="$WEB_URL"
  if [ "${QUEUE:-0}" -eq 0 ]; then export QUEUE_CONNECTION=sync; fi
}

print_urls() {
  echo
  printf '  Website : %s%s%s\n' "$C_GREEN" "$WEB_URL" "$C_OFF"
  printf '  API     : %s%s%s\n' "$C_GREEN" "$API_URL" "$C_OFF"
  printf '  %sOpen the site on %s (not "localhost"), otherwise login cookies will not work.%s\n' "$C_YELLOW" "$HOST" "$C_OFF"
  printf '  %sEmails go to backend/storage/logs/laravel.log. Latest link: bash scripts/last-mail.sh%s\n' "$C_GRAY" "$C_OFF"
}
