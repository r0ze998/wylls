#!/bin/bash
# setup.sh [before-the-move] : harden.sh and install.sh (steps 6 to 8), and what a person fills in, made up. Without a word: also what the move would have brought (nobody among the residents is awake).
# before-the-move: nothing of the old machine is there, and no release is current
. "$(dirname "$0")/lib.sh"
put() { printf '%s\n' "$2" | sudo install -o root -g root -m 0400 /dev/stdin "/etc/wylls/credentials/$1"; }
run_install() { sudo bash "$B/install.sh" --commit "$C" --stage "$S" --world-host world4.trial.example --mcp-host mcp.trial.example --tunnel-id 00000000-0000-4000-8000-000000000000 --go; }
sudo bash "$B/harden.sh" --go || no "harden.sh: exit $?"
put gateway-operator.token 'made-up-not-a-token-for-the-operator'   # (a real server gets a random one. No space in it: the gateway's own settings reader refuses such a one, and the third run stood still at that)
run_install; x=$?; if [ $x = 3 ]; then ok 'install.sh, the first time: exit 3, it names what is missing'; else no "install.sh, the first time: exit $x (expected 3)"; fi
put rpc.env $'WYLLS_RPC_PRIMARY=https://rpc.trial.invalid/made-up-not-a-key\nWYLLS_RPC_FALLBACK=https://rpc2.trial.invalid/made-up-not-a-key'
put cloudflared-tunnel.json '{}'
if [ -z "${1:-}" ]; then for f in keeper.seed keeper.token relay-master.seed; do put "$f" "made up: $f"; done; fi
run_install 2>&1 | tee "$W/step-7.txt"; x=${PIPESTATUS[0]}; if [ $x = 0 ]; then ok 'install.sh, the second time: all settings are filled'; else no "install.sh, the second time: exit $x (expected 0)"; fi
# (since 502f4d17c step 7 has the settings file read by the tunnel's own program. That lies in the release alone, on no PATH, and no release is current yet. When it is content, nothing is said; when it was not asked, that is said)
if w=$(grep -E 'edge\.cloudflared' "$W/step-7.txt"); then no "step 7: cloudflared was not asked, or is not content: $w"; else ok 'step 7: cloudflared was asked and is content (no SKIP, no FAIL)'; fi
if [ "${1:-}" = before-the-move ]; then
  echo '--- step 7: is the real program really asked? With a line that only it finds wrong (the own look at the file passes it over), and without the program'
  CF=/etc/wylls/cloudflared.yml PROGRAM=/opt/wylls/releases/$C/bin/cloudflared; if [ -e /opt/wylls/current ]; then no 'a release is current already'; else ok 'no release is current yet'; fi
  sudo cp -p $CF "$W/cloudflared.yml"; echo 'made-up: [' | sudo tee -a $CF > /dev/null; LAST=4 try 'step 7 with a broken settings file' 3 'FAIL +edge\.cloudflared .*error parsing YAML' run_install; sudo cp -p "$W/cloudflared.yml" $CF
  sudo mv "$PROGRAM" "$PROGRAM.away"; LAST=4 try 'step 7 without the program' 3 'FAIL +edge\.cloudflared +cloudflared is not installed here' run_install; sudo mv "$PROGRAM.away" "$PROGRAM"
  LAST=3 try 'step 7, both as they were' 0 'all settings are filled' run_install; if grep -E 'edge\.cloudflared' "$W/said.txt"; then no 'it still complains'; fi
fi
sudo ls -l /etc/wylls /etc/wylls/credentials /etc/systemd/system | grep -v '^total'
sudo mkdir -p "$TR"; sudo install -m 0644 "$T/standin.py" "$T/said.mjs" "$T/to-chain.mjs" "$TR/"
if [ -z "${1:-}" ]; then
  sudo ln -sfn "releases/$C" /opt/wylls/current
  LAST=40 try 'the preflight' 0 'preflight +ready' as env NODE_OPTIONS= "$N" "$B/../vps-release.mjs" preflight --release "$C"
  sudo install -d -o wylls-mcp -g wylls -m 0700 /var/lib/wylls/mcp
  printf '{\n  "v": 1,\n  "keys": []\n}\n' | sudo install -o wylls-mcp -g wylls -m 0600 /dev/stdin /var/lib/wylls/mcp/keys.json   # (as world-move.mjs lays it when the old machine gave none)
  sudo install -d -o wylls-ai -g wylls -m 0700 /var/lib/wylls/ai-supervisor
  printf '' | sudo install -o wylls-ai -g wylls -m 0600 /dev/stdin /var/lib/wylls/ai-supervisor/HALT
  make "$W"
  sudo install -o root -g wylls -m 0640 "$W/residents.json" /etc/wylls/ai-residents.json; sudo install -m 0644 "$W/season.json" "$TR/season.json"
fi
exit $bad
