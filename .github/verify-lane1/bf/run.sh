#!/usr/bin/env bash
# run.sh <folder with old/ and new/> : the version World 4 runs now writes, the checked one goes on, then back, and forth again.
set -euo pipefail
all=$1; here=$(cd "$(dirname "$0")/.." && pwd); export BF_DIR=$all/files CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_TERM_COLOR=never
mkdir -p "$BF_DIR"
for v in old new; do
  t=$all/$v/frontier-node/crates/keeper/tests; mkdir -p "$t/support"
  cp "$here/back_and_forth.rs" "$t/back_and_forth.rs"; cp "$here/bf/$v.rs" "$t/support/back_and_forth_new.rs"
done
step=0
for v in old new old new; do
  step=$((step + 1)); cd "$all/$v/frontier-node"
  echo "BF $step: $v ($(git log -1 --format=%h))"
  BF_STEP=$step cargo test --locked -p keeper --test back_and_forth -- --nocapture
done
echo "BF: the files"; find "$BF_DIR" -type f | sort | xargs ls -l | awk '{print $5, $9}' | sed "s#$BF_DIR/##"
