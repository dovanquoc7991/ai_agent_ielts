#!/usr/bin/env bash
# Stop the servers started by start.sh. Only touches this project's processes; other programs on the
# same ports are left alone.
#   bash scripts/stop.sh
#   bash scripts/stop.sh --api-port 8010 --web-port 5180     (use the same ports you started with)

set -u
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

API_PORT=8000; WEB_PORT=5173
while [ $# -gt 0 ]; do
  case "$1" in
    --api-port) API_PORT="${2:-}"; shift 2 ;;
    --web-port) WEB_PORT="${2:-}"; shift 2 ;;
    -h|--help) sed -n '2,6p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) die "Unknown option: $1 (try --help)" ;;
  esac
done

step "Stopping the dev servers of this project"
stopped=0

# 1) Processes started by start.sh (kill_tree also stops the child php/node processes).
for name in api web queue; do
  f="$RUN_DIR/$name.pid"
  if [ -f "$f" ]; then
    pid="$(cat "$f" 2>/dev/null)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then kill_tree "$pid"; stopped=$((stopped + 1)); ok "Stopped $name (pid $pid)"; fi
    rm -f "$f"
  fi
done

# 2) Leftover listeners on the ports, but ONLY if their command line points into this project folder.
for port in "$API_PORT" "$WEB_PORT"; do
  for pid in $(port_pids "$port"); do
    cmd="$(ps -p "$pid" -o command= 2>/dev/null)"
    case "$cmd" in
      *"$ROOT"*) kill_tree "$pid"; stopped=$((stopped + 1)); ok "Stopped process on port $port (pid $pid)" ;;
      *) warn "Port $port is used by another program (pid $pid); left running." ;;
    esac
  done
done

sleep 1
for port in "$API_PORT" "$WEB_PORT"; do
  if port_free "$port"; then ok "Port $port is free"; else warn "Port $port is still in use ($(port_owner "$port"))"; fi
done
[ "$stopped" -gt 0 ] || printf '%sNothing of this project was running.%s\n' "$C_GRAY" "$C_OFF"
