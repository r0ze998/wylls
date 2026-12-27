#!/bin/bash
# stage.sh : the stage directory, as a person fills it (step 5 of the guide). The two Linux programs of the game are stand-ins (standin.c). It says S (the directory) and C (the commit) to the later steps
set -e
T=$(cd "$(dirname "$0")" && pwd); S="$RUNNER_TEMP/stage"; mkdir -p "$S"; echo "S=$S" >> "$GITHUB_ENV"
git clone -q "$GITHUB_WORKSPACE" "$S/repo"
node "$T/blanks.mjs" "$S/repo" "$S/ruleset-hash"
git -C "$S/repo" -c user.name=trial -c user.email=trial@example.invalid commit -q --allow-empty -am 'trial'
C=$(git -C "$S/repo" rev-parse HEAD); echo "C=$C" >> "$GITHUB_ENV"
B="$RUNNER_TEMP/build/wylls-linux-x86_64-$C"; mkdir -p "$B/bin"
gcc -O1 -Wall -Wextra -o "$B/bin/frontier-herald" "$T/standin.c"; cp "$B/bin/frontier-herald" "$B/bin/frontier-keeper"
echo "$C" > "$B/COMMIT"; (cd "$B" && sha256sum bin/frontier-herald bin/frontier-keeper > SHA256SUMS)
tar -czf "$S/wylls-linux-x86_64-$C.tar.gz" -C "$RUNNER_TEMP/build" "wylls-linux-x86_64-$C"
cd "$S"
sha256sum "wylls-linux-x86_64-$C.tar.gz" > SHA256SUMS.tarball
curl -fsSLO https://nodejs.org/dist/latest-v20.x/SHASUMS256.txt
N=$(awk '$2 ~ /^node-v20[.].*-linux-x64[.]tar[.]xz$/ {print $2}' SHASUMS256.txt)
curl -fsSLO "https://nodejs.org/dist/latest-v20.x/$N"
curl -fsSL -o cloudflared-linux-amd64 https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
# (the 64 characters that the release page shows behind the file's name, as the guide says)
curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest | sed 's/<[^>]*>/ /g' | grep -oE 'cloudflared-linux-amd64: *[0-9a-f]{64}' | awk 'NR == 1 {print $2}' > cloudflared.sha256
grep -qE '^[0-9a-f]{64}$' cloudflared.sha256 || { echo "BAD the release page does not show the sum as step 5 says"; exit 1; }
sudo chown -R root: "$S"; ls -l "$S"
