#!/usr/bin/env bash
# scripts/devnet/production/systemd/wylls-herald.service as it is, started by this machine's systemd, with a made-up environment
# (the RPC is a closed port on this machine).
set -uo pipefail
bad=0; P=4F7BsTMVPKFshM1MwLf6y23cid6fL3xMpazVoF9krzUw; D=/var/lib/wylls/herald; H=/opt/wylls/current
is() { if [ "$2" = "$3" ]; then echo "right  $1 ($3)"; else echo "WRONG  $1: '$3', wanted '$2'"; bad=1; fi; }
up() { for _ in $(seq 80); do [ "$(curl -s -m 2 -o /dev/null -w '%{http_code}' http://127.0.0.1:41740/h/status)" = 200 ] && { echo yes; return; }; sleep 0.25; done; echo no; }
pid() { systemctl show -p MainPID --value "$1"; }
systemd --version | head -1; echo "in @system-service: $(systemd-analyze syscall-filter @system-service | grep -wE 'flock' | tr -d ' ')"
sudo groupadd --system wylls; sudo useradd --system --gid wylls --no-create-home --shell /usr/sbin/nologin wylls-herald
sudo mkdir -p $H/bin $H/src/permutation-server/web /etc/wylls/credentials; sudo install -m 0755 "$1" $H/bin/frontier-herald
echo PAGE | sudo tee $H/src/permutation-server/web/index.html > /dev/null; sha256sum $H/bin/frontier-herald | sudo tee $H/SHA256SUMS > /dev/null
printf 'WYLLS_PROGRAM=%s\nWYLLS_SEASON=4\nHERALD_ORIGIN_ARGS=\nHERALD_PORT=41740\nGATEWAY_PUBLIC_PORT=41733\n' $P | sudo tee /etc/wylls/world.env > /dev/null
printf 'WYLLS_RPC_PRIMARY=http://127.0.0.1:9/\nWYLLS_RPC_FALLBACK=\n' | sudo tee /etc/wylls/credentials/rpc.env > /dev/null
printf 'HERALD_RPC_MIN_GAP_MS=250\nHERALD_POLL_MS=2000\nHERALD_PULL_MAX=50\nHERALD_CLOCK_MS=10000\nHERALD_PUBLIC_HOST=localhost\n' | sudo tee /etc/wylls/herald.env > /dev/null
sudo cp scripts/devnet/production/systemd/wylls-herald.service /etc/systemd/system/wylls-herald.service
sudo cp scripts/devnet/production/systemd/wylls-herald.service /etc/systemd/system/wylls-herald-twice.service
sudo systemctl daemon-reload; sudo systemctl start wylls-herald; is 'the unit serves' yes "$(up)"; one=$(pid wylls-herald)
sudo ls -l $D; ino=$(sudo stat -c %i $D/data.lock); echo "/proc/locks: $(grep ":$ino " /proc/locks)"
is 'the lock file is its own, and nobody else reads it' 'wylls-herald 600' "$(sudo stat -c '%U %a' $D/data.lock)"
said=$(sudo -u wylls-herald $H/bin/frontier-herald --data $D/data --program $P --season 4 --rpc http://127.0.0.1:9 --source rpc --cluster localnet --listen 127.0.0.1:0 2>&1); code=$?
echo "$said"; is 'one started by hand is turned away' '2 1' "$code $(echo "$said" | wc -l)"
sudo systemctl start wylls-herald-twice; sleep 8
is 'the same unit a second time only hears that' '0' "$(sudo journalctl -q -u wylls-herald-twice -o cat | grep '^frontier-herald' | grep -vc 'another herald runs on this directory')"
echo "  (it was turned away $(sudo journalctl -q -u wylls-herald-twice -o cat | grep -c 'another herald runs') times in 8 s)"; sudo systemctl stop wylls-herald-twice
is 'the running one is the same process' "$one 0" "$(pid wylls-herald) $(systemctl show -p NRestarts --value wylls-herald)"
sudo systemctl kill -s KILL wylls-herald; sleep 6; is 'after kill -9 systemd brings it back' yes "$(up)"
is '  … at its first try' 1 "$(systemctl show -p NRestarts --value wylls-herald)"; [ "$(pid wylls-herald)" != "$one" ] || { echo 'WRONG  the same process'; bad=1; }
sudo systemctl restart wylls-herald; is 'an ordinary restart' yes "$(up)"; sudo systemctl stop wylls-herald
echo '  what the unit said:'; sudo journalctl -q -u wylls-herald -o cat | grep -E '^frontier-herald' | grep -vE 'cluster guard|reads per client|header timeout' | sort | uniq -c | cut -c1-200 | head -8
exit $bad
