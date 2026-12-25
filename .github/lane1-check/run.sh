#!/usr/bin/env bash
# One part of the check (never merged): run.sh <plain|playable|herald>: the lints, then the key-free tests; both are tried.
set -uo pipefail
root=$(git rev-parse --show-toplevel); cd "$root/frontier-node" || exit 1
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_TERM_COLOR=never
case $1 in
  plain)
    cargo clippy --locked -p keeper -p fclient --all-targets --keep-going -- -D warnings; a=$?
    cargo test --locked -p keeper --test key_free_send_pass --test ci_keyfree_guard; b=$?
    cargo test --locked -p keeper --lib -- fkc_ ci_keyfree; c=$? ;;
  playable)
    cargo clippy --locked -p keeper --features playable-lane --all-targets --keep-going -- -D warnings; a=$?
    cargo test --locked -p keeper --features playable-lane --lib -- fkc_ ci_keyfree; b=$?; c=0 ;;
  herald)
    cargo clippy --locked -p herald -p findex --all-targets --keep-going -- -D warnings; a=$?
    cargo test --locked -p findex --lib; b=$?
    cargo test --locked -p herald --lib --test test_gaps_7; c=$? ;;
esac
echo "== lints $a, tests $b $c"
exit $((a + b + c))
