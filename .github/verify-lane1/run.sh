#!/usr/bin/env bash
# One part of the check (never merged). Key-free tests only, by name.
set -uo pipefail
root=$(git rev-parse --show-toplevel); cd "$root/frontier-node" || exit 1
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_TERM_COLOR=never
r=0
case $1 in
  base-plain) # exactly what ci.yml runs for the keeper, then the figures the model prints
    cargo test --locked -p keeper --lib -- tg6_ fkc_ v290_ test_gaps_6_ || r=1
    cargo test --locked -p keeper --lib -- ci_keyfree:: || r=1
    cargo test --locked -p keeper --test key_free_send_pass --test ci_keyfree_guard --test float_scan_keyfree --test cluster_feed_v1 --test cluster_feed_store || r=1
    echo "##### figures"; cargo test --locked -p keeper --lib -- pace::fkc_ --nocapture --test-threads 4 2>&1 | cut -c1-1200 || r=1 ;;
  base-playable)
    cargo test --locked -p keeper --features playable-lane --lib -- tg6_ fkc_ v290_ test_gaps_6_ || r=1
    cargo test --locked -p keeper --features playable-lane --lib -- ci_keyfree:: || r=1
    cargo test --locked -p keeper --features playable-lane --test key_free_send_pass || r=1 ;;
  base-herald)
    cargo test --locked -p findex --lib || r=1
    cargo test --locked -p findex --test pull_chunk --test shared_archive --test reader_during_ingest --test pr158_archive_tables || r=1
    cargo test --locked -p herald --lib || r=1
    cargo test --locked -p herald --test test_gaps_7 --test pull_chunk || r=1
    cargo test --locked -p fclient --lib || r=1 ;;
esac
echo "== $1: $r"
exit $r
