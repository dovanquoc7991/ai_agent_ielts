#!/usr/bin/env bash
# Daily development: prepare everything, then run the API (Laravel) and the web app (Vite) in THIS terminal.
# Output of both servers is shown with [api] / [web] prefixes. Press Ctrl+C to stop everything.
#   bash scripts/dev.sh
#   bash scripts/dev.sh --api-port 8010 --web-port 5180
#   bash scripts/dev.sh --queue         (run a real queue worker instead of sending mail immediately)
#   bash scripts/dev.sh --no-browser    (do not open the browser)
#   bash scripts/dev.sh --simulator     (macOS: open in the booted iOS Simulator instead of the Mac browser)
#   bash scripts/dev.sh --no-sync       (skip composer/npm install checks and migrations)
# Before starting it: checks MySQL (starts the Homebrew service if needed), installs dependencies when
# composer.lock / package-lock.json changed, clears stale Laravel caches and runs new migrations.

set -u
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

API_PORT=$DEFAULT_API_PORT; WEB_PORT=$DEFAULT_WEB_PORT; HOST=$DEFAULT_HOST; QUEUE=0; OPEN=1; SYNC=1; SIMULATOR=0
while [ $# -gt 0 ]; do
  case "$1" in
    --api-port) API_PORT="${2:-}"; shift 2 ;;
    --web-port) WEB_PORT="${2:-}"; shift 2 ;;
    --host) HOST="${2:-}"; shift 2 ;;
    --queue) QUEUE=1; shift ;;
    --no-browser) OPEN=0; shift ;;
    --no-sync) SYNC=0; shift ;;
    --simulator) SIMULATOR=1; shift ;;
    -h|--help) sed -n '2,11p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) die "Unknown option: $1 (try --help)" ;;
  esac
done
is_port "$API_PORT" || die "Invalid --api-port: $API_PORT"
is_port "$WEB_PORT" || die "Invalid --web-port: $WEB_PORT"
[ "$API_PORT" != "$WEB_PORT" ] || die "--api-port and --web-port must differ"

step "Preparing the project"
require_tools php composer node npm curl lsof mysql mysqladmin
ensure_mysql
if [ "$SYNC" -eq 1 ]; then sync_dependencies; prepare_backend; else warn "Skipped dependency and migration checks (--no-sync)"; fi
require_free_port "$API_PORT"
require_free_port "$WEB_PORT"
ok "Ports $API_PORT and $WEB_PORT are free"
export_dev_env

# Prefix every output line with a coloured tag; fflush keeps the output live.
prefix() { awk -v p="$1" '{ print p $0; fflush() }'; }

PIDS=""
cleanup() {
  trap - INT TERM EXIT
  echo
  step "Stopping the dev servers"
  local pid
  for pid in $PIDS; do stop_tree "$pid"; done
  sleep 0.3   # let the [api]/[web] prefix readers flush their last lines
  ok "Stopped. Ports $API_PORT and $WEB_PORT are free again."
}
trap cleanup EXIT
trap 'exit 130' INT TERM

step "Starting the servers (Ctrl+C stops all of them)"
# Jobs are disowned so bash does not print "Terminated" notices; they are still tracked and stopped by PID.
# --no-reload is required, otherwise `php artisan serve` drops the environment variables set above.
(cd "$BACKEND" && exec php artisan serve --host="$HOST" --port="$API_PORT" --no-reload) \
  > >(prefix "${C_MAGENTA}[api]${C_OFF} ") 2>&1 &
API_PID=$!; PIDS="$PIDS $API_PID"; disown "$API_PID"
(cd "$FRONTEND" && exec npm run dev -- --host "$HOST" --port "$WEB_PORT" --strictPort --bypass-lock) \
  > >(prefix "${C_BLUE}[web]${C_OFF} ") 2>&1 &
WEB_PID=$!; PIDS="$PIDS $WEB_PID"; disown "$WEB_PID"
QUEUE_PID=""
if [ "$QUEUE" -eq 1 ]; then
  (cd "$BACKEND" && exec php artisan queue:work) > >(prefix "${C_YELLOW}[queue]${C_OFF} ") 2>&1 &
  QUEUE_PID=$!; PIDS="$PIDS $QUEUE_PID"; disown "$QUEUE_PID"
fi

wait_for_url "$API_URL/api/health" "$API_PID" 60; api=$?
wait_for_url "$WEB_URL" "$WEB_PID" 60; web=$?
[ "$api" -eq 0 ] || die "The API did not start (see the [api] lines above)."
[ "$web" -eq 0 ] || die "The web app did not start (see the [web] lines above)."
ok "API is up: $API_URL"
ok "Web app is up: $WEB_URL"
print_urls
printf '  %sPress Ctrl+C to stop.%s\n\n' "$C_GRAY" "$C_OFF"
if [ "$SIMULATOR" -eq 1 ]; then open_simulator_url "$WEB_URL"
elif [ "$OPEN" -eq 1 ]; then open_url "$WEB_URL"
fi

# Keep running until Ctrl+C, or stop everything if one of the servers exits on its own.
while kill -0 "$API_PID" 2>/dev/null && kill -0 "$WEB_PID" 2>/dev/null \
  && { [ -z "$QUEUE_PID" ] || kill -0 "$QUEUE_PID" 2>/dev/null; }; do
  sleep 1
done
kill -0 "$API_PID" 2>/dev/null || warn "The API server exited."
kill -0 "$WEB_PID" 2>/dev/null || warn "The web server exited."
[ -n "$QUEUE_PID" ] && ! kill -0 "$QUEUE_PID" 2>/dev/null && warn "The queue worker exited."
exit 1
