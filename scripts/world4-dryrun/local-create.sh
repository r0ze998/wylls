#!/usr/bin/env bash
# world4-dryrun: create world 4 on a LOOPBACK frontier-localnet with the world-4 .so, through the same
# frontier-operator steps as the devnet run (AnnounceSeason -> lead -> CreateSeason + InitBeaconLogs + InitShards;
# WideSetRules waits for keeper A's ConsumeGenesisSeed, exit 3). LOCAL ONLY: the RPC is 127.0.0.1, the keys are TEST
# keys made for the run (never printed), the profile's cluster is "localnet".
#
#   local-create.sh <repo> <so> <profile.json> <authority-keyfile> <program-id> <authority-pubkey> <port> <out-dir>
#
# <repo> must have frontier-node/target/release/{frontier-localnet,frontier-operator} built:
#   (cd frontier-node && cargo build --release --locked -p stack -p verify -p localnet \
#      --features stack/playable-lane,verify/playable-lane --bin frontier-operator --bin frontier-localnet)
# The chain runs at --scale 600 so the 86,700 s announce lead passes in about 2.5 min.
set -euo pipefail
repo="$1" so="$2" profile="$3" authkey="$4" pid="$5" auth="$6" port="$7" out="$8"
case "$port" in 4[01][0-9][0-9][0-9]) ;; *) echo "port must be 41000-41999" >&2; exit 2 ;; esac
mkdir -p "$out"
len=$(stat -f %z "$so" 2>/dev/null || stat -c %s "$so")
maxlen=$(( ( (len * 5 / 4) + 4095 ) / 4096 * 4096 ))
bin="$repo/frontier-node/target/release"
"$bin/frontier-localnet" --port "$port" --ws-port $((port + 1)) --scale 600 --lamports-per-byte 5080 \
  --program "$pid=$so:$maxlen@$auth" > "$out/localnet.log" 2>&1 &
lpid=$!
echo "$lpid $(ps -o lstart= -p $lpid)" > "$out/localnet.pid"
trap 'if ps -o command= -p '"$lpid"' | grep -q frontier-localnet; then kill '"$lpid"'; fi; rm -f "'"$out"'/localnet.pid"' EXIT
url="http://127.0.0.1:$port"
for _ in $(seq 1 60); do curl -sf -X POST -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"getVersion"}' "$url" >/dev/null && break; sleep 1; done
curl -sf -X POST -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"requestAirdrop","params":["'"$auth"'",60000000000]}' "$url" > "$out/airdrop.json"
echo "max_len $maxlen so_len $len" | tee "$out/create.txt"
set +e
for round in 1 2 3 4 5 6 7 8; do
  "$bin/frontier-operator" --profile "$profile" --rpc "$url" --authority "$authkey" --yes-send \
    --record "$out/operator-record.jsonl" > "$out/operator-$round.txt" 2>&1
  rc=$?
  echo "operator round $round exit $rc" | tee -a "$out/create.txt"
  tail -3 "$out/operator-$round.txt" | tee -a "$out/create.txt"
  [ "$rc" = 3 ] || break
  grep -q "WideSetRules needs the season Seeded" "$out/operator-$round.txt" && break
  sleep 30
done
"$bin/frontier-operator" --profile "$profile" --rpc "$url" > "$out/operator-final-plan.txt" 2>&1
echo "final dry run exit $?" | tee -a "$out/create.txt"
head -12 "$out/operator-final-plan.txt" | tee -a "$out/create.txt"
