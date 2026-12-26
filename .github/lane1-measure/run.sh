#!/usr/bin/env bash
# One part of the measurement (never merged): run.sh <figures|marches|repeat|stops|before|where|mutations-<i>-<n>>
set -uo pipefail
root=$(git rev-parse --show-toplevel); here=$root/.github/lane1-measure; cd "$root/frontier-node" || exit 1
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0
four=(fkc_pace_67_provinces_are_settled_every_turn fkc_pace_a_stop_of_100_turns_is_caught_up
  fkc_pace_wallets_filled_after_hours_open_no_window_in_vain fkc_pace_a_catch_up_on_a_failing_node_loses_no_march)
many=(fkc_pace_60_marches_a_turn_are_revealed_in_time fkc_pace_a_stop_with_600_marches_in_the_air_loses_none)
hard=(fkc_pace_a_keeper_that_dies_in_a_window_reveals_its_marches fkc_pace_a_catch_up_in_which_the_keeper_dies_loses_no_march
  fkc_pace_late_landings_lose_no_march)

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
    echo "##### $t, run $n"; grep -vE '^ *(Compiling|Finished|Running)|^$|^running|RUST_BACKTRACE|^march [0-9]' "$out/$t.$n" | cut -c1-1200
  done; done
}

one() { # NAME and the settings as words
  export NAME="$*"; env "$@" cargo test --locked -q -p keeper --lib -- --exact pace::sweep_line --include-ignored --nocapture 2>&1 | grep -E '^SWEEP|panicked|^error' | cut -c1-2400
}
export -f one

case $1 in
  figures) each 1 "${four[@]}" "${many[@]}" fkc_pace_the_keeper_finds_its_share_of_the_node table_of_a_quiet_world table_of_world_sizes table_of_orders ;;
  marches) each 1 table_of_marches ;;
  repeat) each 8 "${four[@]}" "${many[@]}" ;;
  hard) each 8 "${hard[@]}" ;;
  stops) each 1 table_of_stops ;;
  before) each 1 "${four[@]}" "${many[@]}" table_of_a_quiet_world ;;
  where)
    cargo test --locked -p keeper --lib --no-run || exit 1
    for shared in 0 1; do for w in "P=67 O=30 H=3" "P=67 O=0 H=3" "P=67 O=60 H=3" "P=67 O=120 H=3" "P=67 O=240 H=3" "P=134 O=30 H=3" "P=200 O=30 H=3" "P=67 O=30 H=8 STOP=100" "BURST=60 P=67 O=30 H=3"; do
      echo "SHARED=$shared $w"; done; done | xargs -P 4 -I{} bash -c 'one {}' ;;
  mutations-*) IFS=- read -r _ i n <<< "$1"; python3 -I "$here/mutate.py" "$root" --check && python3 -I "$here/mutate.py" "$root" --run "$i" "$n" ;;
esac
