#!/usr/bin/env bash
# One part of the check (never merged): run.sh <plain|playable|tests|tests-playable>
set -uo pipefail
root=$(git rev-parse --show-toplevel); cd "$root/frontier-node" || exit 1
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_TERM_COLOR=never
case $1 in
  plain) cargo clippy --locked -p keeper -p fclient --all-targets -- -D warnings ;;
  playable) cargo clippy --locked -p keeper --features playable-lane --all-targets -- -D warnings ;;
  tests)
    cargo test --locked -p keeper --test key_free_send_pass --test ci_keyfree_guard; a=$?
    cargo test --locked -p keeper --lib -- fkc_ ci_keyfree; b=$?
    exit $((a + b)) ;;
  tests-playable) cargo test --locked -p keeper --features playable-lane --lib -- fkc_ ci_keyfree ;;
esac
