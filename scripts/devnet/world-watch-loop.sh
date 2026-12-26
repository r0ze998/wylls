#!/bin/zsh
# world-watch-loop: every INTERVAL seconds, look at ONE world (world-watch.mjs) and tell a person what is wrong (alert.mjs).
# Read-only: it starts and stops nothing of the world. For a Mac; on a server wylls-status.timer does the same.
#
#   WORLD=4 zsh scripts/devnet/world-watch-loop.sh            runs until its stop file appears
#   WORLD=4 ONCE=1 zsh scripts/devnet/world-watch-loop.sh     one look, then the exit code of world-watch (0, 1, 2); launchd uses it.
#                                                             No look, and 0, while a loop of the other kind watches this world
#
# Settings (environment):
#   WORLD       REQUIRED: 4 or 3. There is no default: a watch on the wrong world is worse than none
#   WATCH_DIR   [~/.wylls-watch/world-$WORLD] state, last report, log, pid and stop file. Not a repository, not a synced folder
#   WATCH_ARGS  [empty] world-watch.mjs options, split on spaces: --public-host-file …, --wallets …, --supervisor …, --log NAME=FILE …
#   ALERT_ENV   [$WATCH_DIR/alert.env] who is told (production/mac/README.md says what goes in), mode 0600. Missing = nobody, and this says so
#   INTERVAL    [300]   NODE [/opt/homebrew/opt/node@20/bin/node]
# The door is closed on purpose (a repair)? echo "why" > $WATCH_DIR/door-closed: it is no trouble then that nobody can open the game.
# Stop it: touch $WATCH_DIR/stop (it ends after its next look), or at once: kill "$(cat $WATCH_DIR/loop.pid)".
set -u
HERE=${0:A:h}
WORLD=${WORLD:-}
[[ $WORLD == <-> ]] || { print -u2 "world-watch-loop: set WORLD to the number of the world to watch (WORLD=4)"; exit 2; }
[[ -f $HERE/worlds/world-$WORLD.json ]] || { print -u2 "world-watch-loop: there is no worlds/world-$WORLD.json"; exit 2; }
INTERVAL=${INTERVAL:-300}
[[ $INTERVAL == <30-3600> ]] || { print -u2 "world-watch-loop: INTERVAL must be 30 to 3600 seconds"; exit 2; }
NODE=${NODE:-/opt/homebrew/opt/node@20/bin/node}
[[ -x $NODE ]] || { print -u2 "world-watch-loop: no Node.js at $NODE (set NODE)"; exit 2; }
DIR=${WATCH_DIR:-$HOME/.wylls-watch/world-$WORLD}
ALERT_ENV=${ALERT_ENV:-$DIR/alert.env}
umask 077
mkdir -p $DIR || exit 2

look() {
  local code envfile=()
  # `ps` goes through a pipe, never into a file: other programs' command lines are nobody's business
  ps -axo pid=,etime=,command= | $NODE $HERE/world-watch.mjs --world $WORLD --state $DIR/state.json --alert-state $DIR/alert-state.json --door-closed $DIR/door-closed --ps - --json ${=WATCH_ARGS:-} > $DIR/report.json.new 2>> $DIR/watch.log
  code=$?
  # (no report = the watch itself failed: the old one stays, grows old, and alert.mjs says that nobody is watching)
  [[ -s $DIR/report.json.new ]] && { mv $DIR/report.json.new $DIR/report.json; tail -n 1 $DIR/report.json >> $DIR/watch.log; }
  [[ -f $ALERT_ENV ]] && envfile=(--env-file $ALERT_ENV)
  $NODE $HERE/alert.mjs --from $DIR/report.json --state $DIR/alert-state.json $envfile >> $DIR/watch.log 2>&1
  # one line per look, a few KB each: keep the newest 20 MB
  (( $(wc -c < $DIR/watch.log) > 20000000 )) && mv $DIR/watch.log $DIR/watch.log.1
  return $code
}

# a loop that watches this world already? (After a reboot the old number may belong to another program: the command line decides, not the number.)
# One look more, a second after its own, would count as "seen twice", and one hiccup would be an alarm: launchd's job leaves it to the loop
if [[ -s $DIR/loop.pid && $(ps -o command= -p $(<$DIR/loop.pid) 2>/dev/null) == *world-watch-loop* ]]; then print -u2 "world-watch-loop: already running for world $WORLD (pid $(<$DIR/loop.pid))"; [[ -n ${ONCE:-} ]] && exit 0; exit 2; fi

[[ -f $ALERT_ENV ]] || print "world-watch-loop: NOBODY IS TOLD what this finds: there is no $ALERT_ENV (production/mac/README.md says what goes in)"
[[ -n ${ONCE:-} ]] && { look; exit $?; }

print $$ > $DIR/loop.pid
sleeper=
trap 'rm -f $DIR/loop.pid; [[ -n $sleeper ]] && kill $sleeper 2> /dev/null' EXIT
trap 'exit 0' TERM INT
rm -f $DIR/stop
while look; [[ ! -e $DIR/stop ]]; do
  sleep $INTERVAL & sleeper=$!
  wait $sleeper; sleeper=
done
