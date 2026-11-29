#!/usr/bin/env bash
# Stop the servers started by start.sh (or left over from dev.sh). Only this project's processes are
# stopped; other programs on the same ports are left alone.
#   bash scripts/stop.sh
#   bash scripts/stop.sh --api-port 8010 --web-port 5180   (only needed for servers started by an old script)
#   bash scripts/stop.sh --logs                            (print the log folder and exit)

set -u
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

API_PORT=""; WEB_PORT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --api-port) API_PORT="${2:-}"; shift 2 ;;
    --web-port) WEB_PORT="${2:-}"; shift 2 ;;
    --logs) echo "$RUN_DIR"; exit 0 ;;
    -h|--help) sed -n '2,7p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) die "Unknown option: $1 (try --help)" ;;
  esac
done
# Ports recorded by start.sh win over the defaults.
if [ -f "$RUN_DIR/ports" ]; then
  read -r rec_api rec_web < "$RUN_DIR/ports"
  API_PORT="${API_PORT:-$rec_api}"; WEB_PORT="${WEB_PORT:-$rec_web}"
fi
API_PORT="${API_PORT:-$DEFAULT_API_PORT}"; WEB_PORT="${WEB_PORT:-$DEFAULT_WEB_PORT}"

step "Stopping the dev servers of this project"
stopped=0

# 1) Processes recorded by start.sh (stop_tree also stops the child php/node processes).
for dir in "$RUN_DIR" "$LEGACY_RUN_DIR"; do
  for name in api web queue; do
    f="$dir/$name.pid"
    [ -f "$f" ] || continue
    pid="$(cat "$f" 2>/dev/null)"
    if [ -n "$pid" ] && stop_tree "$pid"; then stopped=$((stopped + 1)); ok "Stopped $name (pid $pid)"; fi
    rm -f "$f"
  done
done
rm -f "$RUN_DIR/ports"

# 2) Leftover listeners on the ports, but ONLY if they run from this project folder.
for port in "$API_PORT" "$WEB_PORT"; do
  for pid in $(port_pids "$port"); do
    if pid_in_project "$pid"; then
      stop_tree "$pid" && { stopped=$((stopped + 1)); ok "Stopped leftover process on port $port (pid $pid)"; }
    else
      warn "Port $port is used by another program ($(port_owner "$port")); left running."
    fi
  done
done

for port in "$API_PORT" "$WEB_PORT"; do
  if port_free "$port"; then ok "Port $port is free"; else warn "Port $port is still in use ($(port_owner "$port"))"; fi
done
[ "$stopped" -gt 0 ] || printf '%sNothing of this project was running.%s\n' "$C_GRAY" "$C_OFF"
exit 0
