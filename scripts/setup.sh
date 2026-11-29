#!/usr/bin/env bash
# First-time setup for macOS / Linux.
#   bash scripts/setup.sh
#   bash scripts/setup.sh --admin-email admin@example.test      (asks for the password)
#   bash scripts/setup.sh --admin-email a@b.test --admin-password 'StrongPass123'
#   bash scripts/setup.sh --skip-frontend
#   bash scripts/setup.sh --db-user ielts_user --db-password 'secret' --db-name ielts
# Needs a running MySQL 8.4 server (macOS: brew install mysql@8.4 && brew services start mysql@8.4).
# Safe to re-run: keeps an existing backend/.env and your data (migrations only move forward).

set -u
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

ADMIN_EMAIL=""; ADMIN_PASSWORD=""; SKIP_FRONTEND=0
DB_HOST_ARG=""; DB_PORT_ARG=""; DB_NAME_ARG=""; DB_USER_ARG=""; DB_PASS_ARG=""; DB_PASS_SET=0
while [ $# -gt 0 ]; do
  case "$1" in
    --admin-email) ADMIN_EMAIL="${2:-}"; shift 2 ;;
    --admin-password) ADMIN_PASSWORD="${2:-}"; shift 2 ;;
    --skip-frontend) SKIP_FRONTEND=1; shift ;;
    --db-host) DB_HOST_ARG="${2:-}"; shift 2 ;;
    --db-port) DB_PORT_ARG="${2:-}"; shift 2 ;;
    --db-name) DB_NAME_ARG="${2:-}"; shift 2 ;;
    --db-user) DB_USER_ARG="${2:-}"; shift 2 ;;
    --db-password) DB_PASS_ARG="${2:-}"; DB_PASS_SET=1; shift 2 ;;
    -h|--help) sed -n '2,10p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) die "Unknown option: $1 (try --help)" ;;
  esac
done

step "Checking required tools"
missing=""
for t in php composer node npm mysql; do
  if have_cmd "$t"; then ok "$t"; else fail "$t not found"; missing="$missing $t"; fi
done
if [ -n "$missing" ]; then
  echo "Install the missing tools first:$missing" >&2
  echo "On macOS with Homebrew:  brew install php composer node mysql@8.4" >&2
  echo "(No Homebrew? Install it from https://brew.sh first.)" >&2
  exit 1
fi

if ! php -r 'exit(version_compare(PHP_VERSION, "8.3.0", ">=") ? 0 : 1);'; then
  die "PHP $(php -r 'echo PHP_VERSION;') is too old. PHP 8.3 or newer is required (brew upgrade php)."
fi
ok "PHP $(php -r 'echo PHP_VERSION;')"

modules="$(php -m | tr 'A-Z' 'a-z')"
absent=""
for m in mbstring openssl fileinfo curl zip pdo_mysql tokenizer xml ctype; do
  echo "$modules" | grep -qx "$m" || absent="$absent $m"
done
if [ -n "$absent" ]; then
  fail "Missing PHP extensions:$absent"
  echo "Homebrew's PHP normally includes all of these. Check which php is used: 'which php' and 'php -v'." >&2
  echo "If it is the system or another PHP, run: brew install php && brew link php" >&2
  exit 1
fi
ok "PHP extensions"

step "Backend: composer install"
cd "$BACKEND" || die "backend/ folder not found"
composer install --no-interaction --prefer-dist || die "composer install failed"

ENV_FILE="$BACKEND/.env"
if [ ! -f "$ENV_FILE" ]; then
  cp "$BACKEND/.env.example" "$ENV_FILE" && ok "Created backend/.env from .env.example"
else
  ok "backend/.env already exists (kept)"
fi

if [ -z "$(get_env_value "$ENV_FILE" APP_KEY)" ]; then
  step "Backend: generating APP_KEY"
  php artisan key:generate --no-interaction || die "key:generate failed"
else
  ok "APP_KEY already set"
fi

if [ -n "$ADMIN_EMAIL" ]; then
  if [ -z "$ADMIN_PASSWORD" ]; then
    printf 'Password for %s (min 10 characters): ' "$ADMIN_EMAIL"
    read -r -s ADMIN_PASSWORD; echo
  fi
  [ "${#ADMIN_PASSWORD}" -ge 10 ] || die "Admin password must be at least 10 characters."
  case "$ADMIN_PASSWORD" in *"'"*) die "Admin password must not contain a single quote (')." ;; esac
  set_env_value "$ENV_FILE" ADMIN_EMAIL "$ADMIN_EMAIL"
  set_env_value "$ENV_FILE" ADMIN_PASSWORD "'$ADMIN_PASSWORD'"
  ok "Admin credentials written to backend/.env ($ADMIN_EMAIL)"
fi

step "Backend: MySQL database"
# Existing installs that still point at SQLite are switched to MySQL; flags override the stored values.
if [ "$(get_env_value "$ENV_FILE" DB_CONNECTION)" != "mysql" ] || [ -n "$DB_HOST_ARG$DB_PORT_ARG$DB_NAME_ARG$DB_USER_ARG" ] || [ "$DB_PASS_SET" -eq 1 ]; then
  cur() { v="$(get_env_value "$ENV_FILE" "$1")"; [ "$(get_env_value "$ENV_FILE" DB_CONNECTION)" = "mysql" ] && [ -n "$v" ] && echo "$v" || echo "$2"; }
  db_host="${DB_HOST_ARG:-$(cur DB_HOST 127.0.0.1)}"
  db_port="${DB_PORT_ARG:-$(cur DB_PORT 3306)}"
  db_name="${DB_NAME_ARG:-$(cur DB_DATABASE ielts)}"
  db_user="${DB_USER_ARG:-$(cur DB_USERNAME root)}"
  if [ "$DB_PASS_SET" -eq 1 ]; then db_pass="$DB_PASS_ARG"; else db_pass="$(get_env_value "$ENV_FILE" DB_PASSWORD | sed -e "s/^'//" -e "s/'$//")"; fi
  case "$db_pass" in *"'"*) die "Database password must not contain a single quote (')." ;; esac
  set_env_value "$ENV_FILE" DB_CONNECTION mysql
  set_env_value "$ENV_FILE" DB_HOST "$db_host"
  set_env_value "$ENV_FILE" DB_PORT "$db_port"
  set_env_value "$ENV_FILE" DB_DATABASE "$db_name"
  set_env_value "$ENV_FILE" DB_USERNAME "$db_user"
  set_env_value "$ENV_FILE" DB_PASSWORD "'$db_pass'"
  ok "backend/.env now uses MySQL ($db_user@$db_host:$db_port/$db_name)"
fi
db_host="$(get_env_value "$ENV_FILE" DB_HOST)"; db_host="${db_host:-127.0.0.1}"
db_port="$(get_env_value "$ENV_FILE" DB_PORT)"; db_port="${db_port:-3306}"
db_name="$(get_env_value "$ENV_FILE" DB_DATABASE)"; db_name="${db_name:-ielts}"
db_user="$(get_env_value "$ENV_FILE" DB_USERNAME)"; db_user="${db_user:-root}"
db_pass="$(get_env_value "$ENV_FILE" DB_PASSWORD | sed -e "s/^'//" -e "s/'$//")"
# MYSQL_PWD keeps the password out of the process list.
if ! MYSQL_PWD="$db_pass" mysqladmin --host="$db_host" --port="$db_port" --user="$db_user" ping >/dev/null 2>&1; then
  die "Cannot reach MySQL at $db_host:$db_port as $db_user. Start it (macOS: brew services start mysql@8.4) or pass --db-user/--db-password."
fi
for d in "$db_name" ielts_testing; do
  case "$d" in *[!A-Za-z0-9_]*|"") die "Invalid database name: $d" ;; esac
  MYSQL_PWD="$db_pass" mysql --host="$db_host" --port="$db_port" --user="$db_user" \
    -e "CREATE DATABASE IF NOT EXISTS \`$d\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci" \
    || die "Could not create database $d (does $db_user have CREATE privileges?)"
  ok "Database $d ready"
done

step "Backend: migrate and seed (forward only, existing data is kept)"
php artisan migrate --no-interaction || die "migrate failed"
php artisan db:seed --no-interaction || die "db:seed failed"

step "Backend: storage link"
if [ -e "$BACKEND/public/storage" ]; then ok "public/storage already linked"
else php artisan storage:link --no-interaction || warn "storage:link failed; uploaded logos will not display"; fi

if [ "$SKIP_FRONTEND" -eq 0 ]; then
  step "Frontend: npm install"
  cd "$FRONTEND" || die "frontend/ folder not found"
  npm install --no-audit --no-fund || die "npm install failed"
fi

printf '\n%sSetup finished.%s\n' "$C_GREEN" "$C_OFF"
echo "Next: bash scripts/dev.sh   (or start.sh to run in the background)"
if [ -z "$(get_env_value "$ENV_FILE" ADMIN_EMAIL)" ]; then
  printf '%sNo admin account yet. Re-run with --admin-email you@example.com to create one (needed for /admin).%s\n' "$C_YELLOW" "$C_OFF"
fi
