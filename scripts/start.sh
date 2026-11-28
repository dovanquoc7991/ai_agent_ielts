#!/usr/bin/env bash
# Start the API (Laravel) and the web app (Vite) in the background and open the browser.
#   bash scripts/start.sh
#   bash scripts/start.sh --api-port 8010 --web-port 5180
#   bash scripts/start.sh --queue        (run a real queue worker instead of sending mail immediately)
#   bash scripts/start.sh --no-browser
# Logs: $TMPDIR/ielts-dev/api.log and web.log.  Stop everything with: bash scripts/stop.sh

set -u
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

API_PORT=8000; WEB_PORT=5173; HOST=127.0.0.1; QUEUE=0; OPEN=1
while [ $# -gt 0 ]; do
  case "$1" in
    --api-port) API_PORT="${2:-}"; shift 2 ;;
    --web-port) WEB_PORT="${2:-}"; shift 2 ;;
    --host) HOST="${2:-}"; shift 2 ;;
    --queue) QUEUE=1; shift ;;
    --no-browser) OPEN=0; shift ;;
    -h|--help) sed -n '2,8p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) die "Unknown option: $1 (try --help)" ;;
  esac
done

step "Checking the project"
for t in php node npm curl lsof; do have_cmd "$t" || die "$t not found. Run: bash scripts/setup.sh (and install the missing tool)."; done
[ -f "$BACKEND/vendor/autoload.php" ] || die "backend/vendor is missing. Run: bash scripts/setup.sh"
[ -f "$BACKEND/.env" ] || die "backend/.env is missing. Run: bash scripts/setup.sh"
[ -d "$FRONTEND/node_modules" ] || die "frontend/node_modules is missing. Run: bash scripts/setup.sh"
ok "Dependencies and .env found"

for port in "$API_PORT" "$WEB_PORT"; do
  if ! port_free "$port"; then
    die "Port $port is already in use by $(port_owner "$port"). Stop it (bash scripts/stop.sh if it is this project) or choose other ports with --api-port / --web-port."
  fi
done
ok "Ports $API_PORT and $WEB_PORT are free"

API_URL="http://$HOST:$API_PORT"
WEB_URL="http://$HOST:$WEB_PORT"
ORIGINS="$WEB_URL,http://localhost:$WEB_PORT"
STATEFUL="$HOST:$WEB_PORT,localhost:$WEB_PORT"

mkdir -p "$RUN_DIR"
: > "$RUN_DIR/api.log"; : > "$RUN_DIR/web.log"; rm -f "$RUN_DIR/queue.pid" "$RUN_DIR/queue.log"

step "Starting servers"
# Process-level overrides only: backend/.env and frontend/.env are never modified.
# --no-reload is required, otherwise `php artisan serve` drops these variables.
(
  cd "$BACKEND" || exit 1
  export FRONTEND_URL="$WEB_URL" APP_URL="$API_URL" CORS_ALLOWED_ORIGINS="$ORIGINS" SANCTUM_STATEFUL_DOMAINS="$STATEFUL"
  [ "$QUEUE" -eq 0 ] && export QUEUE_CONNECTION=sync
  nohup php artisan serve --host="$HOST" --port="$API_PORT" --no-reload >"$RUN_DIR/api.log" 2>&1 &
  echo $! > "$RUN_DIR/api.pid"
)
(
  cd "$FRONTEND" || exit 1
  export VITE_API_URL="$API_URL" VITE_SITE_URL="$WEB_URL"
  nohup npm run dev -- --host "$HOST" --port "$WEB_PORT" --strictPort --bypass-lock >"$RUN_DIR/web.log" 2>&1 &
  echo $! > "$RUN_DIR/web.pid"
)
if [ "$QUEUE" -eq 1 ]; then
  (
    cd "$BACKEND" || exit 1
    export FRONTEND_URL="$WEB_URL"
    nohup php artisan queue:work >"$RUN_DIR/queue.log" 2>&1 &
    echo $! > "$RUN_DIR/queue.pid"
  )
fi

step "Waiting for the servers (up to 90 seconds)"
api_ready=0; web_ready=0; i=0
while [ "$i" -lt 45 ] && { [ "$api_ready" -eq 0 ] || [ "$web_ready" -eq 0 ]; }; do
  sleep 2; i=$((i + 1))
  if [ "$api_ready" -eq 0 ] && curl -fsS -o /dev/null --max-time 3 "$API_URL/api/health" 2>/dev/null; then api_ready=1; ok "API is up: $API_URL"; fi
  if [ "$web_ready" -eq 0 ] && curl -fsS -o /dev/null --max-time 3 "$WEB_URL" 2>/dev/null; then web_ready=1; ok "Web app is up: $WEB_URL"; fi
done
[ "$api_ready" -eq 1 ] || { warn "The API did not answer at $API_URL/api/health. See: tail -n 30 $RUN_DIR/api.log"; }
[ "$web_ready" -eq 1 ] || { warn "The web app did not answer at $WEB_URL. See: tail -n 30 $RUN_DIR/web.log"; }

echo
printf '  Website : %s%s%s\n' "$C_GREEN" "$WEB_URL" "$C_OFF"
printf '  API     : %s%s%s\n' "$C_GREEN" "$API_URL" "$C_OFF"
printf '  %sOpen the site on %s (not "localhost"), otherwise login cookies will not work.%s\n' "$C_YELLOW" "$HOST" "$C_OFF"
printf '  %sEmails are written to backend/storage/logs/laravel.log. Show the latest link: bash scripts/last-mail.sh%s\n' "$C_GRAY" "$C_OFF"
printf '  %sStop everything: bash scripts/stop.sh%s\n' "$C_GRAY" "$C_OFF"

[ "$web_ready" -eq 1 ] && [ "$OPEN" -eq 1 ] && open_url "$WEB_URL"
[ "$api_ready" -eq 1 ] && [ "$web_ready" -eq 1 ]
