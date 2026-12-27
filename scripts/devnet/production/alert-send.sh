#!/bin/sh
# alert-send UNIT: the last resort of the alerts (wylls-alert@.service runs it when a unit fails). It speaks only when the watch
# itself is dead (alert.mjs has not run for 15 minutes) and at most every 6 hours for one unit. System binaries only (sh, find,
# sed, tr, curl): it must work when the release under /opt/wylls does not.
# vps-release.mjs install copies it to /usr/local/lib/wylls/alert-send (root:root 0755).
#
# Environment: WYLLS_ALERT_FORMAT, WYLLS_ALERT_URL, WYLLS_ALERT_TOKEN (see scripts/devnet/alert.mjs; from alert.env, root only) and
# STATE_DIRECTORY (systemd sets it). The URL goes to curl through its standard input: never on a command line, never printed.
set -u
unit=${1:-unknown}
case $unit in *[!A-Za-z0-9@._-]*) unit=unknown ;; esac
# read as alert.mjs reads them (channelOf): no blanks around them, the format in any case
plain() { printf '%s' "$1" | tr -d '[:space:]'; }
url=$(plain "${WYLLS_ALERT_URL:-}")
token=$(plain "${WYLLS_ALERT_TOKEN:-}")
format=$(plain "${WYLLS_ALERT_FORMAT:-}" | tr '[:upper:]' '[:lower:]')
[ -n "$url" ] || exit 0
dir=${STATE_DIRECTORY:?}

younger() { [ -n "$(find "$1" -mmin "-$2" 2>/dev/null)" ]; }
if younger "$dir/alert-state.json" 15; then echo "alert-send: the watch runs, it tells about $unit"; exit 0; fi
stamp="$dir/alert-send.$unit"
if younger "$stamp" 360; then echo "alert-send: told about $unit less than 6 hours ago"; exit 0; fi

title='WYLLS watch: FAIL'
text="$unit が止まり、見張り自体も動いていません。サーバーで見てください: journalctl -u $unit -n 200 / $unit failed and the watch itself is not running"
type=application/json
case $format in
  discord) body="{\"content\":\"**$title** $text\"}" ;;
  slack)   body="{\"text\":\"*$title* $text\"}" ;;
  ntfy)    body=$text; type='text/plain; charset=utf-8' ;;
  json)    body="{\"schema\":\"wylls-alert-v1\",\"title\":\"$title\",\"text\":\"$text\",\"urgent\":true,\"items\":[]}" ;;
  *) echo "alert-send: WYLLS_ALERT_FORMAT must be discord, slack, ntfy or json; nobody was told about $unit" >&2; exit 2 ;;
esac
{
  printf 'url = "%s"\nheader = "Content-Type: %s"\n' "$url" "$type"
  [ -z "$token" ] || printf 'header = "Authorization: Bearer %s"\n' "$token"
  [ "$format" != ntfy ] || printf 'header = "Title: %s"\nheader = "Priority: urgent"\n' "$title"
  printf 'data-raw = "%s"\n' "$(printf '%s' "$body" | sed 's/[\\"]/\\&/g')"
} | curl --silent --fail --max-time 15 --output /dev/null --config - || { echo "alert-send: NOT delivered (curl exit $?): nobody was told about $unit" >&2; exit 1; }
: > "$stamp"
echo "alert-send: told about $unit"
