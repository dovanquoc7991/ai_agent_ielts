#!/usr/bin/env bash
# Print the most recent verification / password-reset link that the app "sent" in development.
# With MAIL_MAILER=log the app does not deliver email: it writes the message (quoted-printable
# encoded, or already decoded by newer Laravel versions) to backend/storage/logs/laravel.log. This reads
# only the end of that file. Only soft line breaks and "=3D" are decoded: a full quoted-printable decode
# would corrupt links that are already plain (hash=c0d0... would become a stray byte).
#   bash scripts/last-mail.sh
#   bash scripts/last-mail.sh --open            (open the newest link in the browser)
#   bash scripts/last-mail.sh --count 5 --tail-mb 8 --log-file path/to/laravel.log

set -u
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

COUNT=3; TAIL_MB=4; LOG_FILE="$BACKEND/storage/logs/laravel.log"; OPEN=0
while [ $# -gt 0 ]; do
  case "$1" in
    --count) COUNT="${2:-3}"; shift 2 ;;
    --tail-mb) TAIL_MB="${2:-4}"; shift 2 ;;
    --log-file) LOG_FILE="${2:-}"; shift 2 ;;
    --open) OPEN=1; shift ;;
    -h|--help) sed -n '2,8p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) die "Unknown option: $1 (try --help)" ;;
  esac
done

have_cmd perl || die "perl is required (it ships with macOS)."
[ -f "$LOG_FILE" ] || die "Log file not found: $LOG_FILE. Nothing has been logged yet (register an account first, on the server started by scripts/dev.sh or start.sh)."

URL_RX='https?://[^[:space:]"'"'"'<>)]+/(verify-email\?|reset-password)[^[:space:]"'"'"'<>)]*'

links="$(
  tail -c "$((TAIL_MB * 1024 * 1024))" "$LOG_FILE" \
    | perl -0777 -pe 's/=\r?\n//g; s/=3D/=/g' \
    | grep -Eo "$URL_RX" \
    | sed 's/&amp;/\&/g' \
    | tail -n "$COUNT"
)"

if [ -z "$links" ]; then
  printf '%sNo verification or reset link found in the last part of the log.%s\n' "$C_YELLOW" "$C_OFF"
  echo "  - Is MAIL_MAILER=log?  (cd backend && php artisan config:show mail.default)"
  echo "  - Did you register on the server started by scripts/dev.sh or start.sh? Other servers write elsewhere."
  echo "  - With QUEUE_CONNECTION=database the mail waits for a worker: use scripts/dev.sh (sync) or --queue."
  exit 2
fi

printf '\n%sMost recent links (the LAST line is the newest):%s\n\n' "$C_CYAN" "$C_OFF"
echo "$links"
printf '\n%sOpen the link in the SAME host you use for the site (127.0.0.1 vs localhost). Links expire.%s\n' "$C_YELLOW" "$C_OFF"
[ "$OPEN" -eq 1 ] && open_url "$(echo "$links" | tail -n 1)"
exit 0
