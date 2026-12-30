#!/bin/bash
# look.sh : wylls-status on a machine where it never ran; who owns its file; the shipped logrotate file, by Ubuntu's own service; and a server without AI residents
. "$(dirname "$0")/lib.sh"
L=$R/var/lib/wylls/status F=$L/status.jsonl U=wylls-status.service
lines() { as sh -c "[ -e '$1' ] && grep -c . '$1' || true" | grep . || echo 0; }
# the unit's end in systemd's own words. 209 = STDOUT: systemd could not open the file (the old form, at a first start)
end() { echo "      systemd: Result=$(prop $U Result), the program ended with $(prop $U ExecMainStatus) (0 all well, 1 warnings, 2 something is wrong in this made-up world; 209 = systemd could not open its file)"; }
look() { sc reset-failed $U 2>/dev/null || true; sc start $U || true; end; case "$(prop $U ExecMainStatus)" in 0|1|2) ;; *) no "$1: the unit did not come to its program's end"; as journalctl -u $U -n 15 -o cat --no-pager | cut -c1-300 | sed 's/^/      /' ;; esac; }
count() { local n; n=$(lines "$2"); if [ "$n" = "$3" ]; then ok "$1: $n lines"; else no "$1: $n lines (expected $3)"; fi; }
mine() { local w; w=$(who "$2"); if [ "$w" = 'wylls-status:wylls 600' ]; then ok "$1: $w"; else no "$1: $w (expected wylls-status:wylls 600)"; fi; }

echo '--- the very first start'
shows "before it: $(who "$L") for the directory, $(who "$F") for the file"
sc stop wylls-status.timer 2>/dev/null || true; as rm -rf "$L"   # (wylls-alert@ shares the directory: when a service failed before, it is there. Here it must not be)
at=$(now); look 'the first start'; count 'after the first start' "$F" 1; mine 'its file' "$F"; shows "its directory: $(who "$L")"
shows 'what the journal has of that start besides its alerts:'; as journalctl -u $U -o cat --no-pager --since "$at" | grep -vE '^(Starting|Finished|Started)' | tail -8 | cut -c1-240 | sed 's/^/      /'
look 'the second'; count 'after the second start' "$F" 2
if as python3 -c 'import json, sys; assert all(json.loads(x)["schema"] == "wylls-ops-status-v1" for x in open(sys.argv[1]))' "$F"; then ok 'every line is a whole record'; else no 'a line is no record'; fi

echo '--- a machine where systemd had made the file, as root'
as chown root:root "$F"
if [ -z "$R" ]; then sudo logrotate --force --state "$W/try.state" /etc/logrotate.d/wylls > "$W/rotate.txt" 2>&1; shows "logrotate on root's file: exit $?: $(grep -iE 'error|denied' "$W/rotate.txt" | head -2 | tr '\n' ' ' | cut -c1-240)"; fi
look 'the next start'; mine "the file is the service's again" "$F"; count 'and it writes on' "$F" 3

echo '--- logrotate, by its own service and its own clock (its note of the last time is put back to New Year)'
if [ -z "$R" ]; then
  if ! dpkg -s logrotate > /dev/null 2>&1; then shows 'logrotate is NOT installed on this image: nothing would rotate until it is'; sudo apt-get install -y -q logrotate > /dev/null; fi
  shows "what wants logrotate here: $(apt-cache rdepends --installed logrotate | tail -n +3 | tr -d ' |' | sort -u | tr '\n' ' ')| its timer is $(systemctl is-enabled logrotate.timer) and $(systemctl is-active logrotate.timer)"
fi
S=${ROTATE_STATE:-/var/lib/logrotate/status}
rotate() { as sed -i -E 's#^("/var/lib/wylls/status/status\.jsonl") .*#\1 2026-1-1-0:0:0#' "$S"; sc start logrotate.service || true; echo "      logrotate.service: $(prop logrotate.service Result)"; }
sc start logrotate.service || true   # (it notes a file that it sees for the first time, and leaves it alone)
if as grep -q '"/var/lib/wylls/status/status.jsonl"' "$S"; then ok "logrotate knows the file: $(as grep 'wylls' "$S")"; else no 'logrotate does not know the file: is /etc/logrotate.d/wylls read?'; fi
count 'on the day itself nothing is rotated' "$F" 3
rotate; count 'a week later: the old lines are in status.jsonl.1' "$F.1" 3; count 'and the file is empty' "$F" 0; mine 'the file' "$F"; mine 'the old one' "$F.1"
look 'after it'; count 'the service writes on' "$F" 1; count 'and the old lines stay' "$F.1" 3
rotate; count 'another week later' "$F.1" 1; n=$(as sh -c "gzip -dc '$F.2.gz' | grep -c ." 2>/dev/null || echo none); if [ "$n" = 3 ]; then ok 'the older ones are packed: 3 lines'; else no "the older ones are not in status.jsonl.2.gz: $n"; fi
look 'after that'; count 'the service writes on' "$F" 1

echo '--- a server without AI residents'
says() { look "$1"; as cat "$F" | python3 "$T/last.py" "$@" || bad=1; }
E=$R/etc/wylls/status.env; as cp -p "$E" "$W/status.env"
sc enable --now wylls-ai-supervisor.service || true; sleep "${PAUSE:-15}"
says 'the residents are here' OK
sc disable --now wylls-ai-supervisor.service; as rm -f "$R/var/lib/wylls/ai-supervisor/supervisor-health.json"
says 'their supervisor is gone, and nobody told the watch' any
as sed -i '/^WATCH_EXTRA_ARGS=/s/$/ --without residents/' "$E"; as sed -i '/^STATUS_EXTRA_ARGS=/s# *--supervisor [^ ]*##' "$E"
says 'both lines changed, as the guide says' none no-resident no-supervisor
as sed -i 's/^STATUS_EXTRA_ARGS=.*/STATUS_EXTRA_ARGS=/' "$E"; look 'only what systemd says of the units'
if [ "$(prop $U Result)" = success ]; then ok 'with nothing to complain of, the unit ends well'; else no "with nothing to complain of, the unit ends with $(prop $U Result)"; as tail -1 "$F" | cut -c1-600; fi
as cp -p "$W/status.env" "$E"; sc enable --now wylls-ai-supervisor.service || true
exit $bad
