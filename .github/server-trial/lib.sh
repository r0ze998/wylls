# lib.sh : what the scripts of the trial share. On the runner they work on the real machine. (R=DIR, only on the checker's own machine: a directory in the place of the disk.)
R=${R:-}; T=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd); TR=$R/opt/wylls-trial; W=${RUNNER_TEMP:?}; bad=0; ALL='herald keeper world4-judges gateway mcp-public ai-supervisor tunnel'
if [ -n "$R" ]; then as() { "$@"; }; sc() { "$WYLLS_SYSTEMCTL" "$@"; }; else as() { sudo "$@"; }; sc() { sudo systemctl "$@"; }; fi
ok() { echo "ok  $*"; }
no() { echo "BAD $*"; bad=1; }
shows() { echo "SHOWS $*"; }
now() { date '+%Y-%m-%d %H:%M:%S'; }
# one property of a unit
prop() { sc show -p "$2" "$1" | sed -n "s/^$2=//p" | head -1; }
# owner:group mode of a file or directory
who() { as python3 -c 'import grp, os, pwd, sys
try:
    s = os.lstat(sys.argv[1]); print(pwd.getpwuid(s.st_uid).pw_name + ":" + grp.getgrgid(s.st_gid).gr_name, oct(s.st_mode & 0o7777)[2:])
except FileNotFoundError:
    print("missing")' "$1"; }
running() { local u s=; for u in $ALL; do if [ "$(sc is-active "wylls-$u.service" 2>/dev/null)" = active ]; then s="$s $u"; fi; done; echo "${s# }"; }
# why NAME… : what the journal has of services that do not run as they should. The first time 25 lines of each, later 4. (A red line without its reason costs a whole run: the third one)
told=
why() { local u n; for u in "$@"; do n=25; case " $told " in *" $u "*) n=4 ;; esac; told="$told $u"; echo "      the journal of wylls-$u ($(prop "wylls-$u.service" ActiveState), $(prop "wylls-$u.service" Result), started again by systemd $(prop "wylls-$u.service" NRestarts) times), its last $n lines:"; as journalctl -u "wylls-$u.service" -n $n -o cat --no-pager 2>&1 | tail -$n | cut -c1-300 | sed 's/^/      | /'; done; }
# runs NAME 'herald keeper …' : these services run, and no other one
runs() { local got u; got=$(running); if [ "$got" = "$2" ]; then ok "$1: these run, and no other: ${got:-none}"; else no "$1: these run: ${got:-none} (expected: ${2:-none})"; for u in $2; do case " $got " in *" $u "*) ;; *) why "$u" ;; esac; done; fi; }
# try NAME EXIT WORDS COMMAND… : runs it, shows the end of what it says (LAST lines), and looks at its exit code and its words. When that is wrong: also the journal of every service that it names in a line with STOP or FAIL
try() {
  local name=$1 want=$2 words=$3 got; shift 3
  "$@" > "$W/said.txt" 2>&1; got=$?
  tail -"${LAST:-12}" "$W/said.txt" | cut -c1-420 | sed 's/^/      /'
  if [ "$got" != "$want" ]; then no "$name: exit $got (expected $want)"; why $(grep -E '^ *(STOP|FAIL) ' "$W/said.txt" | grep -oE 'wylls-[a-z0-9-]+\.service' | sed -E 's/^wylls-(.*)\.service$/\1/' | sort -u); elif [ -n "$words" ] && ! grep -qE -- "$words" "$W/said.txt"; then no "$name: it does not say \"$words\""; else ok "$name (exit $got)"; fi
}

# --- for the parts that move a world (is: on the checker's own machine all files belong to one user, so there only the mode counts) (C = the commit, S = the stage directory; MOVE_ARGS, RELEASE_ARGS, NODE: only on the checker's own machine)
if [ -n "${C:-}" ]; then
  N=${NODE:-/opt/wylls/releases/$C/node/bin/node} B=$S/repo/scripts/devnet/production/bootstrap
  move() { as env "PATH=${MOVE_PATH:-/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin}" "NODE_OPTIONS=${NODE_OPTIONS:-} --import=file://$T/to-chain.mjs" "$N" "$B/world-move.mjs" "$@" ${MOVE_ARGS:-}; }
  make() { as env NODE_OPTIONS= "$N" "$T/made-up.mjs" "$S/repo" "$@"; }
  all_right() { if [ "$right" = "$1" ]; then ok "all $1 owners and modes are right"; else no "only $right of $1 owners and modes are right"; fi; }
  is() { local w; w=$(who "$R$1"); if [ -n "$R" ]; then w="${2% *} ${w##* }"; fi; if [ "$w" = "$2" ]; then right=$((right + 1)); else no "$1 is $w (expected $2)"; fi; }
  holds() { local h; h=$(as journalctl -u "wylls-$1.service" -o cat --no-pager | grep "^HOLDS $1:" | tail -1); if [ -n "$h" ] && ! echo "$h" | grep -q CANNOT; then ok "$h" | cut -c1-500; else no "wylls-$1 cannot use what lies there: ${h:-it said nothing}"; fi; }
  caught_up() { local i; for i in $(seq 40); do if move where 2>/dev/null | grep -qE 'herald +has caught up with the chain, and knows the world from its first transaction on'; then ok 'where: the herald has caught up'; return; fi; sleep 1; done; no 'where: the herald has not caught up'; move where | tail -4; }
  enabled() { local u s=; for u in $ALL; do if [ "$(sc is-enabled "wylls-$u.service" 2>/dev/null)" = enabled ]; then s="$s $u"; fi; done; if [ "${s# }" = "$2" ]; then ok "$1: at the next boot these start: ${s# }"; else no "$1: at the next boot these would start: ${s# } (expected: $2)"; fi; }
  pids() { local u; for u in $ALL; do prop "wylls-$u.service" MainPID; done | tr '\n' ' '; }
  again() { local u n s=; for u in $1; do n=$(prop "wylls-$u.service" NRestarts); if [ "$n" != 0 ]; then s="$s $u($n)"; fi; done; if [ -z "$s" ]; then ok 'none of them had to be started again'; else no "started again by systemd:$s"; fi; }
  WRITERS='keeper world4-judges gateway mcp-public ai-supervisor'
  release() { as env "PATH=${MOVE_PATH:-/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin}" "NODE_OPTIONS=${NODE_OPTIONS:-} --import=file://$T/to-chain.mjs" "$N" "$B/../vps-release.mjs" "$@" ${RELEASE_ARGS:-}; }
fi
