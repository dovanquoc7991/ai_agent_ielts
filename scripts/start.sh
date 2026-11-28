#!/usr/bin/env bash
# Start the API (Laravel) and the web app (Vite) in the BACKGROUND, so you can close this terminal.
# Prefer `bash scripts/dev.sh` for daily work (one terminal, Ctrl+C stops everything).
#   bash scripts/start.sh
#   bash scripts/start.sh --api-port 8010 --web-port 5180
#   bash scripts/start.sh --queue        (run a real queue worker instead of sending mail immediately)
#   bash scripts/start.sh --no-browser
#   bash scripts/start.sh --no-sync      (skip composer/npm install checks and migrations)
# Logs: shown at the end (bash scripts/stop.sh --logs prints the folder).  Stop with: bash scripts/stop.sh

set -u
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

API_PORT=$DEFAULT_API_PORT; WEB_PORT=$DEFAULT_WEB_PORT; HOST=$DEFAULT_HOST; QUEUE=0; OPEN=1; SYNC=1
while [ $# -gt 0 ]; do
  case "$1" in
    --api-port) API_PORT="${2:-}"; shift 2 ;;
    --web-port) WEB_PORT="${2:-}"; shift 2 ;;
    --host) HOST="${2:-}"; shift 2 ;;
    --queue) QUEUE=1; shift ;;
    --no-browser) OPEN=0; shift ;;
    --no-sync) SYNC=0; shift ;;
    -h|--help) sed -n '2,9p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) die "Unknown option: $1 (try --help)" ;;
  esac
done
is_port "$API_PORT" || die "Invalid --api-port: $API_PORT"
is_port "$WEB_PORT" || die "Invalid --web-port: $WEB_PORT"
[ "$API_PORT" != "$WEB_PORT" ] || die "--api-port and --web-port must differ"

for name in api web queue; do
  pid="$(running_pid "$name")" && die "The dev servers are already running ($name, pid $pid). Stop them first: bash scripts/stop.sh"
done

step "Preparing the project"
require_tools php composer node npm curl lsof mysql mysqladmin
ensure_mysql
if [ "$SYNC" -eq 1 ]; then sync_dependencies; prepare_backend; else warn "Skipped dependency and migration checks (--no-sync)"; fi
require_free_port "$API_PORT"
require_free_port "$WEB_PORT"
ok "Ports $API_PORT and $WEB_PORT are free"
export_dev_env

mkdir -p "$RUN_DIR"
rm -f "$RUN_DIR"/*.pid
: > "$RUN_DIR/api.log"; : > "$RUN_DIR/web.log"; rm -f "$RUN_DIR/queue.log"
printf '%s %s\n' "$API_PORT" "$WEB_PORT" > "$RUN_DIR/ports"

step "Starting the servers in the background"
# --no-reload is required, otherwise `php artisan serve` drops the environment variables set above.
(cd "$BACKEND" && exec nohup php artisan serve --host="$HOST" --port="$API_PORT" --no-reload) >"$RUN_DIR/api.log" 2>&1 &
echo $! > "$RUN_DIR/api.pid"
(cd "$FRONTEND" && exec nohup npm run dev -- --host "$HOST" --port "$WEB_PORT" --strictPort --bypass-lock) >"$RUN_DIR/web.log" 2>&1 &
echo $! > "$RUN_DIR/web.pid"
if [ "$QUEUE" -eq 1 ]; then
  (cd "$BACKEND" && exec nohup php artisan queue:work) >"$RUN_DIR/queue.log" 2>&1 &
  echo $! > "$RUN_DIR/queue.pid"
fi

report() { # name url pidfile log
  wait_for_url "$2" "$(cat "$3")" 60
  case $? in
    0) ok "$1 is up: $2"; return 0 ;;
    1) fail "$1 did not answer within 60 seconds. Last log lines ($4):" ;;
    2) fail "$1 exited during start-up. Last log lines ($4):" ;;
  esac
  tail -n 20 "$4" | sed 's/^/      /'
  return 1
}
step "Waiting for the servers"
status=0
report "API" "$API_URL/api/health" "$RUN_DIR/api.pid" "$RUN_DIR/api.log" || status=1
report "Web app" "$WEB_URL" "$RUN_DIR/web.pid" "$RUN_DIR/web.log" || status=1
if [ "$status" -ne 0 ]; then
  bash "$ROOT/scripts/stop.sh" >/dev/null 2>&1
  die "Start-up failed; everything was stopped again. Fix the error above and retry."
fi

print_urls
printf '  %sLogs    : tail -f "%s/api.log" "%s/web.log"%s\n' "$C_GRAY" "$RUN_DIR" "$RUN_DIR" "$C_OFF"
printf '  %sStop    : bash scripts/stop.sh%s\n' "$C_GRAY" "$C_OFF"
[ "$OPEN" -eq 1 ] && open_url "$WEB_URL"
exit 0
