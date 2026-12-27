#!/bin/bash
# away.sh NAME ok|shows : (1) the read server is away for 150 s, and in the same time something ends the gateway at every start; (2) everything starts together,
# as after a reboot (not a real one), and the read server needs 100 s until it answers. ok = all must come back by themselves; shows = it is only told
name=$1 must=$2 bad=0 T=/opt/wylls-trial ALL='herald keeper world4-judges gateway mcp-public ai-supervisor tunnel'
now() { date '+%Y-%m-%d %H:%M:%S'; }
# when each start began, counted from the first one, and whether systemd gave up
story() { sudo journalctl -u "wylls-$1.service" -o short-unix --no-pager --since "$2" | awk -v u="$1" '/: Starting wylls-/ {if (!t) t = $1; n++; s = s sprintf(" %.0f", $1 - t)} /Failed with result .exit-code/ {f++} /repeated too quickly/ {g = sprintf("; systemd GAVE UP after %.0f s", $1 - t)} END {printf "      %s: %d starts, after%s s; %d runs ended badly%s\n", u, n, s, f, g}'; }
alerts() { echo "      $1: $(sudo journalctl -t wylls-alert -o cat --no-pager --since "$2" | grep -c "unit wylls-$1.service ") lines of the alert unit"; }
# until all of them run (looked at twice, 6 s apart: one that starts and ends again runs for a moment, too), $1 seconds at most
back() {
  local most=$1 t0 n u down; t0=$(date +%s); shift
  while :; do
    down=; for u in "$@"; do systemctl is-active --quiet "wylls-$u" || down="$down $u"; done
    if [ -z "$down" ]; then sleep 6; for u in "$@"; do systemctl is-active --quiet "wylls-$u" || down="$down $u"; done; fi
    n=$(( $(date +%s) - t0 ))
    if [ -z "$down" ]; then echo "ok  $name: $* run again after $n s, by themselves"; return 0; fi
    if [ "$n" -ge "$most" ]; then break; fi
    sleep 3
  done
  if [ "$must" = ok ]; then echo "BAD $name: after $n s still down:$down"; bad=1; else echo "SHOWS $name: after $n s still down:$down"; fi
  for u in $down; do echo "      $u: $(systemctl show -p ActiveState,SubState,Result,NRestarts "wylls-$u" | tr '\n' ' ')"; sudo journalctl -u "wylls-$u" -n 15 -o cat --no-pager | cut -c1-300 | sed 's/^/      | /'; done
  return 1
}
units=$(printf 'wylls-%s.service ' $ALL)
sudo rm -f $T/dies $T/late; sudo systemctl reset-failed 'wylls-*'; sudo systemctl start $units; sleep 10
echo "--- $name (1): the read server is away for 150 s, and in the same time something ends the gateway at every start"
sudo systemctl stop wylls-herald; echo gateway | sudo tee $T/dies > /dev/null
sudo systemctl reset-failed 'wylls-*'; at=$(now); sudo systemctl restart wylls-gateway wylls-mcp-public; sleep 150   # (reset-failed: the start of a moment ago does not count)
story gateway "$at"; story mcp-public "$at"; alerts gateway "$at"; alerts mcp-public "$at"
for u in world4-judges ai-supervisor; do echo "SHOWS $u without the read server: $(systemctl is-active "wylls-$u"), started again $(systemctl show -p NRestarts --value "wylls-$u") times"; done
echo "    now both causes are over"; sudo rm -f $T/dies; sudo systemctl start wylls-herald
if ! back 90 gateway mcp-public; then sudo systemctl start wylls-mcp-public; echo "SHOWS a plain \`systemctl start\` by hand: exit $?"; fi
echo "--- $name (2): everything starts together, and the read server needs 100 s until it answers"
sudo systemctl stop 'wylls-*'; sudo systemctl reset-failed 'wylls-*'; echo 100 | sudo tee $T/late > /dev/null; sleep 1; at=$(now); sudo systemctl start multi-user.target; sleep 100
back 120 $ALL; story mcp-public "$at"; sudo rm -f $T/late
for u in $ALL; do echo "$(systemctl show -p ActiveEnterTimestampMonotonic --value "wylls-$u") $u $(systemctl is-active "wylls-$u"), started again $(systemctl show -p NRestarts --value "wylls-$u") times"; done | sort -n
n=$(systemctl show -p NRestarts --value wylls-mcp-public); sudo systemctl reset-failed 'wylls-*'; sudo systemctl restart wylls-mcp-public; sleep 5
echo "SHOWS the MCP server started by a person after reset-failed: $(systemctl is-active wylls-mcp-public); systemd's count of its own starts was $n and is $(systemctl show -p NRestarts --value wylls-mcp-public)"
exit $bad
