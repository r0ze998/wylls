#!/usr/bin/env bash
# Throwaway. run.sh before|after: p4, p5 and p6 of operator_playable with a half-done fold of keeper A put in by hand.
set -uo pipefail
form=$1; here=$(cd "$(dirname "$0")" && pwd); cd "$here/../../frontier-node" || exit 3
export CARGO_TERM_COLOR=never FRONTIER_KEEPER_TICK_LOG=1
cp "$here/rim.$form-forced.rs" crates/stack/tests/operator_playable/rim.rs
cargo build --locked -p keeper --features playable-lane --bin frontier-keeper || exit 3
cargo build --locked -p drand-replay --bin drand-replay || exit 3
cargo build --locked -p herald --bin frontier-herald || exit 3
cargo test --locked -p stack --features playable-lane --test operator_playable --no-run || exit 3
out=$RUNNER_TEMP/out.txt
cargo test --locked -p stack --features playable-lane --test operator_playable -- p4_ p5_ p6_ --show-output --test-threads 3 > "$out" 2>&1
echo "=== results"; grep -E "^test |panicked at" "$out"
echo "=== what came when, per test"; grep -E "^---- |MEASURE" "$out"
echo "=== the verdict"; bash "$here/judge.sh" "$form" "$out"
