#!/bin/bash
# update.sh : (after move.sh) another release while the world runs: the read server needs 20 s to its first answer; back; and three broken ones, which must go back by themselves
. "$(dirname "$0")/lib.sh"
a=$(printf 'a%.0s' $(seq 40)) b=$(printf 'b%.0s' $(seq 40)) c=$(printf 'c%.0s' $(seq 40)) d=$(printf 'd%.0s' $(seq 40))
current() { local l; l=$(as readlink "$R/opt/wylls/current"); if [ "${l##*/}" = "$2" ]; then ok "$1: the current release is ${2:0:9}"; else no "$1: the current release is ${l##*/} (expected $2)"; fi; }
counts() { local u s=; for u in $ALL; do s="$s $u:$(prop "wylls-$u.service" NRestarts)"; done; shows "$1: systemd's own starts since then:$s"; }
run_all() { sleep 8; runs "$1" "$ALL"; counts "$1"; }
as env NODE_OPTIONS= "$N" "$T/other-release.mjs" "$S/repo" "$C" "${R:-/}" || no 'the other releases could not be made'
echo '--- another release; its read server answers after 20 s'
echo 20 | as tee "$TR/late" > /dev/null
LAST=30 try 'activate' 0 'goes through its whole history before it answers' release activate --release "$a"
current 'after it' "$a"; run_all 'after the update'
if [ "$(prop wylls-mcp-public.service NRestarts)" = 0 ]; then ok 'the MCP server, which ends without the read server, was started once: activate had waited'; else no "the MCP server was started again $(prop wylls-mcp-public.service NRestarts) times"; fi
echo '--- back'
LAST=14 try 'rollback' 0 'current → releases/' release rollback; current 'after it' "$C"; run_all 'after going back'; as rm -f "$TR/late"
echo '--- a release whose read server never starts'
LAST=24 try 'activate' 1 'back on ' release activate --release "$b" --wait-s 10; current 'after it' "$C"; run_all 'after it went back by itself'
echo '--- a release whose read server runs for five seconds, answers nobody, and ends'
t0=$(date +%s); LAST=24 try 'activate' 1 'back on ' release activate --release "$c"; shows "that took $(( $(date +%s) - t0 )) s"; current 'after it' "$C"; run_all 'after it went back by itself'
echo '--- a release whose read server takes every question and answers none ("10 s at most": each question lasts 5 s before it is given up, and that counts)'
t0=$(date +%s); LAST=24 try 'activate' 1 'back on ' release activate --release "$d" --wait-s 10; s=$(( $(date +%s) - t0 )); m=$(as journalctl -u wylls-herald.service -o cat --no-pager | sed -n 's/^MUTE for \([0-9]*\) s$/\1/p' | tail -1)
if [ -n "$m" ] && [ "$m" -ge 8 ] && [ "$m" -le 24 ]; then ok "it was given up after $m s (all of it took $s s)"; else no "it was given up after ${m:-?} s (expected: some 14; it was 42 before 502f4d17c)"; fi
current 'after it' "$C"; run_all 'after it went back by itself'
exit $bad
