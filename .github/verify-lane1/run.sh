#!/usr/bin/env bash
# One part of the check (never merged). Key-free tests only, by name.
set -uo pipefail
root=$(git rev-parse --show-toplevel); here=$root/.github/verify-lane1; cd "$root/frontier-node" || exit 1
bash "$here/one-word.sh" . || exit 1
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_TERM_COLOR=never
r=0; what=${1%.2} # (own-storm.2: the same once more; the model is not deterministic)
t() { cargo test --locked "$@" || r=1; }
fast() { export CARGO_PROFILE_DEV_OPT_LEVEL=2 CARGO_PROFILE_TEST_OPT_LEVEL=2; }
own() { # my own scenarios whose name begins with own_<argument>; the keeper's own lines are left out
  python3 -I "$here/hooks.py" . "$here/own.rs" || return 1
  if [ "$1" = first ]; then # when is each line of the log said?
    sed -i 's/eprintln!("frontier-keeper: {line}");/println!("AT {:?} said: {line}", mono());/' crates/keeper/src/health.rs
  fi
  fast
  cargo test --locked -p keeper --lib --no-run || return 1
  cargo test --locked -p keeper --lib -- "${@/#/pace::own::own_}" --nocapture --test-threads 4 2>&1 | grep -v '^fclient rpc:\|^frontier-keeper:' | cut -c1-1800
}
case $what in
  base-keeper) # the keeper's key-free tests, as ci.yml runs them and the others
    t -p keeper --lib -- tg6_ fkc_ v290_ test_gaps_6_
    t -p keeper --lib -- ci_keyfree::
    t -p keeper --test key_free_send_pass --test ci_keyfree_guard --test float_scan_keyfree --test cluster_feed_v1 --test cluster_feed_store
    t -p keeper --features playable-lane --lib -- tg6_ fkc_ v290_ test_gaps_6_
    t -p keeper --features playable-lane --lib -- ci_keyfree::
    t -p keeper --features playable-lane --lib -- widelane:: widetickets:: wideresolve:: config:: rings:: territory:: research:: landindex::
    t -p keeper --features playable-lane --test key_free_send_pass --test wide_feed_guard --test shared_feed --test expedition_feed_guard --test verify_pr121_guard_mutations --test verify_pr124_conquest_mutations --test test_gaps_6 ;;
  base-herald)
    t -p findex --lib
    t -p findex --test pull_chunk --test shared_archive --test reader_during_ingest --test pr158_archive_tables
    t -p herald --lib
    t -p herald --test test_gaps_7 --test pull_chunk --test rpc_fallback --test gw_relay_reset --test read_limit --test conn_limits --test creation --test chat_keyfree
    t -p fclient --lib
    t -p fclient --test rpc_devnet_replay --test pacer_verify ;;
  stack-p1) # what lane 1's last commit touches, as ci.yml runs it (key-free: p1_ p2_ pkf_)
    t -p stack --features playable-lane --test operator_playable -- p1_ p2_ pkf_ ;;
  own-start) own start one theft || r=1 ;;
  own-more) own refused drand || r=1 ;;
  own-*) own "${what#own-}" || r=1 ;;
  purse) # the newest model test, once more and once more
    fast
    cargo test --locked -p keeper --lib --no-run || exit 1
    for i in $(seq 1 40); do
      cargo test --locked -p keeper --lib -- --exact pace::fkc_pace_a_purse_that_is_being_filled_is_not_empty --nocapture > "$RUNNER_TEMP/run.log" 2>&1
      echo "PURSE $i: $(grep '^test result' "$RUNNER_TEMP/run.log") $(grep 'writes waited' "$RUNNER_TEMP/run.log")"
      grep -A2 'panicked at' "$RUNNER_TEMP/run.log" | cut -c1-400
    done ;;
  repeat) # how often does a model test turn red by chance?
    fast
    cargo test --locked -p keeper --lib --no-run || exit 1
    for i in $(seq 1 40); do
      cargo test --locked -p keeper --lib -- pace::fkc_ --test-threads 4 > "$RUNNER_TEMP/run.log" 2>&1
      echo "REPEAT $i: $(grep '^test result' "$RUNNER_TEMP/run.log") $(grep -E '^test .* FAILED' "$RUNNER_TEMP/run.log" | tr '\n' ' ')"
      grep -A1 'panicked at' "$RUNNER_TEMP/run.log" | cut -c1-400
    done ;;
  rest-*) # those that only the test which was always red had met, with every part this time; and the newest line
    ONLY="^(f02|f03|r04|r05|r07|r08|x01|x02|x04|y0)" bash "$here/faults.sh" "${what#rest-}" ;;
  faults-*) bash "$here/faults.sh" "${what#faults-}" ;;
esac
echo "== $1: $r"
exit $r
