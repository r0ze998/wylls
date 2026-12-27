#!/bin/bash
# back.sh : (after move.sh) the move is given up on the server; a second try with a new last copy; a third one without AI residents, and what the guide says to change then
. "$(dirname "$0")/lib.sh"
J=$R/var/lib/wylls/keeper/keeper.journal.sqlite; marches() { as sqlite3 "file:$1?immutable=1" "select note from march where note like 'made up%';" | tr '\n' ' '; }
echo '--- back'
LAST=14 try 'back' 0 'nothing here writes any more, and nothing starts at a reboot' move back --go; runs 'after it' 'herald'; enabled 'after it' 'herald'
if [ "$(sc is-active wylls-status.timer)" = active ]; then no 'the timer of the watch still runs'; else ok 'the timer of the watch is off'; fi
if [ -z "$R" ]; then   # (the way back when the world has run here: its state is packed on this server. The recipient as in move.sh)
  LAST=8 try 'the state of this server is packed for the old machine' 0 'OK +packed' as env PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin "$N" "$B/../state-backup.mjs" pack --last --server --recipient /etc/wylls/backup-recipient.pem --out "$W/way-back"
  shows "what is left of its open copy in /run: $(sudo sh -c 'ls -d /run/wylls-state-* 2>/dev/null' || echo nothing)"
fi
sleep 1; make "$W/bundle2" bundle; new=$(marches "$W/bundle2/keeper/keeper.journal.sqlite"); shows "the march of the new last copy: $new| on the server now: $(marches "$J")"
echo '--- the second try'
LAST=3 try 'the new copy is not laid over what is there' 1 'is there already and is not the bundle' move cutover state --from "$W/bundle2" --go
LAST=6 try 'with --put-aside' 0 'files are in place' move cutover state --from "$W/bundle2" --put-aside --go; if [ -n "$new" ] && [ "$(marches "$J")" = "$new" ]; then ok 'its march is on the server, and no older one'; else no "on the server are the marches: $(marches "$J")"; fi
shows "put aside: $(as sh -c "ls -ld '$R'/var/lib/wylls/put-aside-*" | awk '{print $1, $3, $4}')"
LAST=8 try 'cutover writers' 0 'the world runs here' move cutover writers --old-machine-stopped --go; runs 'after it' "herald $WRITERS"; holds keeper
echo '--- a server without AI residents'
LAST=3 try 'back once more' 0 'nothing here writes any more' move back --go; sleep 1; make "$W/bundle3" bundle none
LAST=8 try 'cutover state --without-residents' 0 'files are in place' move cutover state --from "$W/bundle3" --put-aside --without-residents --go
LAST=8 try 'cutover writers' 0 'this server runs no AI residents' move cutover writers --old-machine-stopped --go; runs 'after it' 'herald keeper world4-judges gateway mcp-public'
E=$R/etc/wylls/status.env F=$R/var/lib/wylls/status/status.jsonl; as sed -i '/^WATCH_EXTRA_ARGS=/s/$/ --without residents/' "$E"; as sed -i '/^STATUS_EXTRA_ARGS=/s# *--supervisor [^ ]*##' "$E"
export MOVE_PATH="${MOVE_PATH:-/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin}:/opt/wylls/current/bin"   # (move.sh says why)
LAST=10 try 'cutover public' 0 'the door is open' move cutover public --go; as cat "$F" | python3 "$T/last.py" 'the watch on a server without residents' none no-resident no-supervisor || bad=1
exit $bad
