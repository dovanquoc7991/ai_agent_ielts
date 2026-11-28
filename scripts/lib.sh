#!/usr/bin/env bash
# Shared helpers for setup.sh / start.sh / stop.sh / last-mail.sh (sourced, not run directly).
# Written to work with the default bash 3.2 on macOS (no bash 4 features).

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
RUN_DIR="${TMPDIR:-/tmp}"
RUN_DIR="${RUN_DIR%/}/ielts-dev"

if [ -t 1 ]; then
  C_CYAN=$'\033[36m'; C_GREEN=$'\033[32m'; C_YELLOW=$'\033[33m'; C_RED=$'\033[31m'; C_GRAY=$'\033[90m'; C_OFF=$'\033[0m'
else
  C_CYAN=''; C_GREEN=''; C_YELLOW=''; C_RED=''; C_GRAY=''; C_OFF=''
fi

step() { printf '\n%s==> %s%s\n' "$C_CYAN" "$1" "$C_OFF"; }
ok()   { printf '    %sOK%s  %s\n' "$C_GREEN" "$C_OFF" "$1"; }
warn() { printf '    %s!!%s  %s\n' "$C_YELLOW" "$C_OFF" "$1"; }
fail() { printf '    %sXX%s  %s\n' "$C_RED" "$C_OFF" "$1"; }
die()  { printf '\n%s%s%s\n' "$C_RED" "$1" "$C_OFF" >&2; exit 1; }

have_cmd() { command -v "$1" >/dev/null 2>&1; }

# PIDs listening on a TCP port (one per line).
port_pids() { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | sort -u; }
port_free() { [ -z "$(port_pids "$1")" ]; }
port_owner() {
  local pid
  pid="$(port_pids "$1" | head -1)"
  [ -n "$pid" ] && echo "pid $pid ($(ps -p "$pid" -o comm= 2>/dev/null))"
}

# get_env_value FILE KEY  -> prints the value (empty if missing)
get_env_value() {
  [ -f "$1" ] || return 0
  grep -E "^$2=" "$1" 2>/dev/null | head -1 | cut -d= -f2- | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//'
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

# Kill a process and all of its children (artisan serve starts a child php process).
kill_tree() {
  local pid="$1" child
  for child in $(pgrep -P "$pid" 2>/dev/null); do kill_tree "$child"; done
  kill "$pid" 2>/dev/null
}

open_url() {
  if have_cmd open; then open "$1" >/dev/null 2>&1
  elif have_cmd xdg-open; then xdg-open "$1" >/dev/null 2>&1
  else echo "Open this address in your browser: $1"; fi
}
