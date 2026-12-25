#!/usr/bin/env bash
# One part of the check (never merged): run.sh <plain|playable|herald|rest|restwide>: the lints, then the key-free tests; both are tried.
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
  rest) # the key-free test files of these crates that no pull request runs, and those it does
    t() { local c=$1; shift; echo "== $c"; cargo test --locked --no-fail-fast -p "$c" $(printf -- '--test %s ' "$@"); }
    t keeper cluster_feed firstread_chunk firstread_pacing rpc_fallback rpc_genesis cluster_feed_store cluster_feed_v1; a=$?
    t fclient blockhash_preflight caravan_path_vectors https_post readonly_https_rpc rpc_fallback rpc_fallback_state rpc_genesis \
      statuses_two_pass unsigned_message_preflight wide_log_boundary pacer_verify rpc_devnet_replay; b=$?
    t findex consistency coverage ledger no_hidden_gap open_items store_codec store_failure ws04_feed_scan ws04_join_adversarial \
      ws19_feed_pages pull_chunk reader_during_ingest pr158_archive_tables; c=$?
    t herald burst consistency cq_m1_golden fold host_guard ingest_health rest rpc_fallback ws19_map_contract conn_limits read_limit \
      gw_relay_reset pull_chunk test_gaps_7 chat_keyfree; c=$((c + $?))
    WS19_GOLDEN_WRITE=1 cargo test --locked -p herald --test ws19_map_contract
    echo "== recorded answers"; git --no-pager diff -U1 -- crates/herald/tests/golden; echo "== end of recorded answers" ;;
  restwide)
    cargo test --locked --no-fail-fast -p keeper --features wide-world-experimental $(printf -- '--test %s ' wide_camp_observer wide_claim \
      wide_claim_preview wide_conquest_index wide_discovery wide_duties wide_economy_index wide_expedition wide_expedition_observer \
      wide_expedition_preview wide_garrison_index wide_snapshot_rpc wide_stranded_index); a=$?
    cargo test --locked --no-fail-fast -p keeper --features playable-lane $(printf -- '--test %s ' wide_feed_guard expedition_feed_guard \
      test_gaps_6 verify_pr121_guard_mutations verify_pr124_conquest_mutations wide_duties wide_claim wide_expedition); b=$?
    cargo test --locked --no-fail-fast -p herald --features wide-index-read-experimental,land-preview --test wide --test wide_capture \
      --test grown_rings --test wide_index_read --test land_capture; c=$? ;;
esac
echo "== lints $a, tests $b $c"
exit $((a + b + c))
