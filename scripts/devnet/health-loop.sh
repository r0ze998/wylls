#!/bin/zsh
# health-loop: run health.mjs every INTERVAL seconds (until UNTIL, if given), appending to LOG.
# Read-only like health.mjs (no process of the stack is touched). Start it detached:
#   nohup zsh scripts/devnet/health-loop.sh >/dev/null 2>&1 &
# Stop it: `touch $STOP` (it exits before its next run), or `kill $(cat $PIDFILE)`.
# Env (defaults in brackets): UNTIL [none: run until the stop file, the world is continuous; a unix time in the
#   past is refused, exit 2], INTERVAL [600],
#   FAST_FROM/FAST_TO/FAST_INTERVAL [no fast window / 120 s]: unix times of a window with runs every FAST_INTERVAL s
#   (e.g. a CreateSeason → joinable window); both or neither,
#   STATE_DIR [~/Projects/wylls-grok-state], NODE [/opt/homebrew/opt/node@20/bin/node],
#   HEALTH_ARGS [empty]: extra health.mjs options, split on spaces (e.g. HEALTH_ARGS=--no-world-yet, or
#   HEALTH_ARGS="--profile /path/to/devnet-new-world-profile.json" when this file is installed away from
#   scripts/devnet: health.mjs reads the world — season, program, ports — from that profile, default beside itself).
# World creation postponed (no world yet): `touch $S/logs/devnet-create-postponed` (or <run-dir>/world-postponed, or
# HEALTH_ARGS=--no-world-yet) — health.mjs then expects no driver / gateway / keeper A; no restart of this loop is needed
# for a marker. The FAST_* window then only means more frequent runs.
set -u
HERE=${0:A:h}
S=${STATE_DIR:-$HOME/Projects/wylls-grok-state}
LOG=$S/logs/devnet-health.log
PIDFILE=$S/logs/devnet-health-loop.pid
STOP=$S/logs/devnet-health.stop
STATE=$S/evidence/devnet-health/state.json
REPORT=$S/reports/devnet-health.md
NODE=${NODE:-/opt/homebrew/opt/node@20/bin/node}
UNTIL=${UNTIL:-}
INTERVAL=${INTERVAL:-600}
FAST_FROM=${FAST_FROM:-}
FAST_TO=${FAST_TO:-}
FAST_INTERVAL=${FAST_INTERVAL:-120}
mkdir -p ${STATE:h} ${LOG:h}
num() { [[ ${1:-} == <-> ]] }
if [[ -n $UNTIL ]]; then
  if ! num "$UNTIL"; then print -r -- "health-loop: UNTIL=$UNTIL is not a unix time" >&2; exit 2; fi
  if (( UNTIL <= $(date +%s) )); then
    print -r -- "health-loop: UNTIL=$UNTIL ($(date -r $UNTIL '+%F %T %Z')) is in the past: nothing to run (unset UNTIL to run until the stop file)" | tee -a $LOG >&2
    exit 2
  fi
fi
if [[ -n $FAST_FROM$FAST_TO ]] && ! { num "$FAST_FROM" && num "$FAST_TO"; }; then
  print -r -- "health-loop: FAST_FROM and FAST_TO must both be unix times (or both unset)" >&2; exit 2
fi
if ! { num "$INTERVAL" && num "$FAST_INTERVAL" && (( INTERVAL > 0 && FAST_INTERVAL > 0 )); }; then
  print -r -- "health-loop: INTERVAL / FAST_INTERVAL must be seconds > 0" >&2; exit 2
fi
print -r -- $$ > $PIDFILE
rm -f $STOP
if [[ -n $UNTIL ]]; then until_txt=$(date -r $UNTIL '+%F %T %Z'); else until_txt='the stop file (no end)'; fi
fast_txt=''
[[ -n $FAST_FROM ]] && fast_txt="; fast $FAST_INTERVAL s $(date -r $FAST_FROM '+%F %T') → $(date -r $FAST_TO '+%F %T %Z')"
print -r -- "=== $(date '+%F %T %Z') health-loop pid $$ start; until $until_txt$fast_txt; stop: touch $STOP" >> $LOG
while [[ -z $UNTIL ]] || (( $(date +%s) < UNTIL )); do
  [[ -e $STOP ]] && { print -r -- "=== $(date '+%F %T %Z') stop file seen; exiting" >> $LOG; break; }
  $NODE $HERE/health.mjs --state $STATE --report $REPORT ${=HEALTH_ARGS:-} >> $LOG 2>&1
  print -r -- "--- exit $?" >> $LOG
  now=$(date +%s)
  if [[ -n $FAST_FROM ]] && (( now >= FAST_FROM && now < FAST_TO )); then step=$FAST_INTERVAL; else step=$INTERVAL; fi
  # sleep in 30 s slices so the stop file is honoured quickly
  end=$(( now + step ))
  while (( $(date +%s) < end )) && [[ ! -e $STOP ]]; do sleep 30; done
done
{
  print -r -- "=== $(date '+%F %T %Z') health-loop pid $$ end; timeline:"
  $NODE $HERE/health.mjs --timeline --state $STATE ${=HEALTH_ARGS:-}
} >> $LOG 2>&1
if [[ -f $REPORT ]]; then
  {
    print -r -- ""
    print -r -- "## Timeline at loop end ($(date '+%F %T %Z'), written by health-loop.sh)"
    print -r -- ""
    print -r -- '```'
    $NODE $HERE/health.mjs --timeline --state $STATE ${=HEALTH_ARGS:-}
    print -r -- '```'
  } >> $REPORT 2>&1
fi
rm -f $PIDFILE
