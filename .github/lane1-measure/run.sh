#!/usr/bin/env bash
# One part of the measurement (never merged): run.sh <figures|repeat|stops|mutations|before>
set -uo pipefail
root=$(git rev-parse --show-toplevel); here=$root/.github/lane1-measure; cd "$root/frontier-node" || exit 1
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0
four=(fkc_pace_67_provinces_are_settled_every_turn fkc_pace_a_stop_of_100_turns_is_caught_up
  fkc_pace_wallets_filled_after_hours_open_no_window_in_vain fkc_pace_a_catch_up_on_a_failing_node_loses_no_march)

each() { # <times> <test...>: every test of pace.rs by itself, four at a time; then what each said
  local times=$1 out=$RUNNER_TEMP/said n t; shift; mkdir -p "$out"
  cargo test --locked -p keeper --lib --no-run || exit 1
  for ((n = 1; n <= times; n++)); do for t in "$@"; do
    while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
    (
      s=$SECONDS
      cargo test --locked -p keeper --lib -- --exact "pace::$t" --include-ignored --nocapture > "$out/$t.$n" 2>&1
      echo "  exit $? after $((SECONDS - s)) s" >> "$out/$t.$n"
    ) &
  done; done
  wait
  for t in "$@"; do for ((n = 1; n <= times; n++)); do
    echo "##### $t, run $n"; grep -vE '^ *(Compiling|Finished|Running)|^$|^running|RUST_BACKTRACE' "$out/$t.$n" | cut -c1-1200
  done; done
}

broken() { # <names for mutate.py> <where> <test...>: every test must fail without its fix
  local names=$1 where=$2 log=$RUNNER_TEMP/broken.log got ok; shift 2
  python3 -I "$here/mutate.py" "$root" $names || exit 1
  cargo test --locked -p keeper $where -- "$@" > "$log" 2>&1
  git checkout -q -- .
  got=$(grep -cE '^test .* \.\.\. FAILED' "$log"); ok=$(grep -cE '^test .* \.\.\. ok' "$log")
  if [ "$got" -eq $# ] && [ "$ok" -eq 0 ]; then echo "== all $# fail without: $names"; else echo "== $got of $# failed, $ok passed without: $names"; bad=1; fi
  grep -E '^error|^test .* \.\.\. ' "$log" | cut -c1-160; grep -E 'panicked at' -A1 "$log" | cut -c1-230
}

case $1 in
  figures) each 1 "${four[@]}" fkc_pace_the_keeper_finds_its_share_of_the_node table_of_a_quiet_world table_of_world_sizes table_of_orders ;;
  repeat) each 8 "${four[@]}" ;;
  stops) each 1 table_of_stops ;;
  before) each 1 "${four[@]}" table_of_a_quiet_world ;;
  mutations)
    bad=0
    broken "mode claim retain dear waited in_turns deadline odd front rent sweeps transfer oldest share taken borrow" --lib fkc_health_another_user_can_read_the_file fkc_pace_the_oldest_turn_of_each_duty_goes_first fkc_pace_the_keeper_finds_its_share_of_the_node fkc_loud_the_claim_key_pays_for_more_than_one_claim fkc_loud_a_write_left_out_is_not_unpaid_once_a_wallet_can_pay fkc_pace_a_dear_write_that_never_lands_is_planned_again a_seed_behind_the_window_is_posted_once_it_is_asked_for fkc_pace_a_region_refused_for_good_takes_its_share_only fkc_pace_a_march_past_its_reckoned_deadline_is_sent_again a_reveals_deadline_follows_the_slots_the_cluster_makes fkc_reserve_only_the_first_archive_of_a_half_day_needs_a_full_wallet fkc_reserve_a_march_is_revealed_while_any_wallet_can_pay fkc_reserve_a_keeper_that_only_reveals_reads_the_rent fkc_reserve_money_taken_out_is_not_money_spent fkc_reserve_the_sweeps_of_a_restart_do_not_wait_for_the_feed fkc_reserve_money_on_its_way_is_not_missing
    broken minute --lib fkc_pace_wallets_filled_after_hours_open_no_window_in_vain
    broken final_send --lib fkc_pace_67_provinces_are_settled_every_turn
    broken tries --lib fkc_pace_a_catch_up_on_a_failing_node_loses_no_march
    broken probe --lib fkc_pace_a_region_refused_for_good_takes_its_share_only
    broken "mend aside" "--test cluster_feed_store" s8_a_batch_stored_by_a_write_that_failed_is_not_stored_twice s9_a_healthy_store_that_cannot_be_opened_now_is_kept
    exit $bad ;;
esac
