#!/bin/bash
# move.sh : the move itself (world-move.mjs, the commands of the guide's steps 9 to 14) on the real root, with the real users and the real systemd. The old machine's state is made up; the judges,
# the MCP server, the residents' supervisor, the watch, nginx and the settings reader of the gateway are the real ones. What an RPC says is made up (to-chain.mjs), and so is the world (world.mjs).
. "$(dirname "$0")/lib.sh"
echo '--- the stand-ins that this part needs: the gateway (its real settings reader; it would make wallets), the tunnel; and where an RPC is asked, the made-up chain'
unit() { as mkdir -p "$R/etc/systemd/system/wylls-$1.service.d"; as tee "$R/etc/systemd/system/wylls-$1.service.d/trial.conf" > /dev/null; }
{ echo '[Service]'; echo 'ExecStart='; grep '^ExecStart=' "$R/etc/systemd/system/wylls-gateway.service" | sed -E 's# (/opt/wylls/current/src)/permutation-gateway/src/frontier/server\.mjs # \1/scripts/devnet/production/bootstrap/rehearsal/gateway-stand-in.mjs&#'; } | unit gateway
printf '[Service]\nExecStart=\nExecStart=/usr/bin/python3 /opt/wylls-trial/standin.py tunnel\n' | unit tunnel
for u in world4-judges status; do printf '[Service]\nEnvironment=NODE_OPTIONS=--import=file:///opt/wylls-trial/to-chain.mjs\n' | unit $u; done
sc daemon-reload; runs 'before anything' ''

echo '--- the history (step 9), and the herald alone (step 10)'
make "$W/history" history; make "$W/bundle1" bundle
try 'cutover history' 0 'transactions are in place' move cutover history --from "$W/history" --go
right=0; for d in '' /data /data/findex /data/findex/archive; do is "/var/lib/wylls/herald$d" 'wylls-herald:wylls 700'; done; for f in manifest.json seg-000001.log; do is "/var/lib/wylls/herald/data/findex/archive/$f" 'wylls-herald:wylls 600'; done; all_right 6
# (nohup: it stays for update.sh and back.sh)
as nohup env NODE_OPTIONS= "WYLLS_REHEARSAL_ROOT=${R:-/}" "$N" "$T/world.mjs" "$S/repo" > "$W/world.log" 2>&1 < /dev/null & sleep 4; tail -3 "$W/world.log"
echo "${TRIAL_WORLD_PORT:-8898}" | as tee "$TR/behind" > /dev/null
LAST=30 try 'cutover readers' 0 'the herald reads the chain' move cutover readers --commit "$C" --go
runs 'after step 10' 'herald'; enabled 'after step 10' 'herald'; holds herald; caught_up
try 'cutover history, asked' 0 'yes: the herald knows the world' move cutover history

echo '--- the state (step 11)'
LAST=45 try 'cutover state' 0 'files are in place' move cutover state --from "$W/bundle1" --go
right=0
for f in keeper.seed keeper.token keeper.toml relay-master.seed rpc.env gateway-operator.token; do is "/etc/wylls/credentials/$f" 'root:root 400'; done
is /var/lib/wylls/keeper 'wylls-keeper:wylls 700'; is /var/lib/wylls/keeper/keeper.journal.sqlite 'wylls-keeper:wylls 600'; is /var/lib/wylls/keeper/keeper.journal.sqlite.feed 'wylls-keeper:wylls 700'; is /var/lib/wylls/keeper/keeper.journal.sqlite.feed/manifest.json 'wylls-keeper:wylls 600'
is /var/lib/wylls/gateway 'wylls-gateway:wylls 700'; is /var/lib/wylls/gateway/invite.secret 'wylls-gateway:wylls 600'; is /var/lib/wylls/gateway/relay-state.json 'wylls-gateway:wylls 600'; is /var/lib/wylls/gateway/resident-turns/a 'wylls-gateway:wylls 700'; is /var/lib/wylls/gateway/resident-turns/a/1.json 'wylls-gateway:wylls 600'
is /var/lib/wylls/world-goals 'wylls-goals:wylls 750'; is /var/lib/wylls/world-goals/archive-w4.jsonl 'wylls-goals:wylls 640'; is /etc/wylls/ai-residents.json 'root:wylls 640'
is /var/lib/wylls/ai-supervisor 'wylls-ai:wylls 700'; is /var/lib/wylls/ai-supervisor/made-up 'wylls-ai:wylls 700'; is /var/lib/wylls/ai-supervisor/made-up/wallet.json 'wylls-ai:wylls 600'; is /var/lib/wylls/mcp 'wylls-mcp:wylls 700'; is /var/lib/wylls/mcp/keys.json 'wylls-mcp:wylls 600'
all_right 23; runs 'after step 11' 'herald'

echo '--- the writers (step 12): first with a keeper that ends at once'
echo keeper | as tee "$TR/dies" > /dev/null
LAST=4 try 'cutover writers, and the keeper ends at once' 1 'wylls-keeper\.service: (it does not run|its API answers)' move cutover writers --old-machine-stopped --go --wait-s 8
runs 'then' 'herald'; try 'where says that it waits' 0 'wylls-keeper\.service does not run: it ended and waits for its next start' move where
as rm -f "$TR/dies"
LAST=30 try 'mended, and the same step again' 0 'the world runs here' move cutover writers --old-machine-stopped --go
runs 'after step 12' "herald $WRITERS"; enabled 'after step 12' "herald $WRITERS"; again 'world4-judges gateway mcp-public ai-supervisor'; shows "the keeper was started again by systemd $(prop wylls-keeper.service NRestarts) times (it had to: the start by hand waited for its pause)"; holds keeper
right=0; is /var/lib/wylls/world-goals/answer.json 'wylls-goals:wylls 640'; if [ $right = 1 ]; then ok "the judges' answer is there, and the gateway's group may read it"; fi
was=$(pids); try 'the same step once more' 0 'the world runs here' move cutover writers --old-machine-stopped --go; if [ "$(pids)" = "$was" ]; then ok 'nothing was started anew'; else no "other processes than before: $was / $(pids)"; fi

echo '--- the door (step 14): with a backup, and the first start of wylls-status as it will be'
# (the recipient: the PUBLIC certificate of a public authority, as every Ubuntu has it. So the backup is really encrypted, no key is made, and nobody can open it. "Away" is a directory beside it)
if [ -z "$R" ]; then
  for x in ISRG_Root_X1 DigiCert_Global_Root_G2; do if [ -e "/etc/ssl/certs/$x.pem" ]; then sudo install -m 0644 "$(readlink -f "/etc/ssl/certs/$x.pem")" /etc/wylls/backup-recipient.pem; echo "      the recipient: $x"; break; fi; done
  sudo install -d -o wylls-backup -g wylls -m 0750 /var/lib/wylls/backup /var/lib/wylls/backup/sent; sudo sed -i 's#^WYLLS_BACKUP_SEND=.*#WYLLS_BACKUP_SEND=/usr/bin/cp {} /var/lib/wylls/backup/sent/#' /etc/wylls/backup.env
fi
shows "the watch's directory before: $(who "$R/var/lib/wylls/status")"
LAST=20 try 'cutover public, as the guide has it' 0 'the door is open' move cutover public --go
if grep -q 'cloudflared is not installed here' "$W/said.txt"; then   # (so it was until 502f4d17c, and it is a fault: the line above is red. The second try is there for what comes behind it)
  shows "the tool, started from the stage directory, does not look where install.sh has put the program: $(ls -l /opt/wylls/current/bin/cloudflared | cut -c1-120). Once more, with that directory in PATH:"
  export MOVE_PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/opt/wylls/current/bin
  LAST=20 try 'cutover public, with /opt/wylls/current/bin in PATH' 0 'the door is open' move cutover public --go
fi
runs 'after step 14' "$ALL"; F=$R/var/lib/wylls/status/status.jsonl; right=0; is /var/lib/wylls/status/status.jsonl 'wylls-status:wylls 600'; if [ $right = 1 ]; then ok "status.jsonl belongs to the watch, $(as grep -c . "$F") lines"; fi
as cat "$F" | python3 "$T/last.py" 'what the watch says of the made-up world' any
if [ -z "$R" ]; then
  sudo systemctl list-timers 'wylls-*' --all --no-pager | head -4
  f=$(sudo find /var/lib/wylls/backup -maxdepth 1 -name 'wylls-w4-*.tar.cms' | head -1)
  if [ -n "$f" ]; then ok "the first backup: $(basename "$f"), $(who "$f"), $(sudo stat -c %s "$f") bytes; wylls-backup.service: $(prop wylls-backup.service Result)"; else no "there is no backup: wylls-backup.service: $(prop wylls-backup.service Result)"; sudo journalctl -u wylls-backup.service -n 20 -o cat --no-pager | cut -c1-300; fi
  if sudo cmp -s "$f" "/var/lib/wylls/backup/sent/$(basename "$f")"; then ok 'it was sent, whole'; else no 'it was not sent'; fi
  if [ -z "$(sudo ls -A /var/lib/wylls/backup-open 2>/dev/null)" ]; then ok 'no open copy is left'; else no "an open copy is left: $(sudo ls -A /var/lib/wylls/backup-open)"; fi
  for x in /h/season /h/status /gw/f/goals/state; do a=$(curl -s -o /dev/null -w '%{http_code}' -m 10 -H 'host: world4.trial.example' -H 'x-forwarded-proto: https' -H 'cf-connecting-ip: 203.0.113.5' "http://127.0.0.1:41170$x"); if [ "$a" = 200 ]; then ok "through nginx, $x answers $a"; else no "through nginx, $x answers $a"; fi; done
  echo '--- the first look of the watch takes 130 s, as it can when much is down (its unit allows 240 s; other commands of the tool get 120 s)'
  printf '[Service]\nExecStartPre=/usr/bin/sleep 130\n' | sudo tee /etc/systemd/system/wylls-status.service.d/slow.conf > /dev/null; sc daemon-reload; sudo rm -f /var/lib/wylls/status/last.json; t0=$(date +%s)
  LAST=4 try 'cutover public, with a slow first look' 0 'the door is open' move cutover public --go; s=$(( $(date +%s) - t0 ))
  if [ $s -ge 130 ] && sudo test -s /var/lib/wylls/status/last.json; then ok "it waited for it, $s s, and the look is written down"; else no "after $s s the look is $(sudo test -s /var/lib/wylls/status/last.json || echo not) written down"; fi
  sudo rm /etc/systemd/system/wylls-status.service.d/slow.conf; sc daemon-reload
fi
exit $bad
