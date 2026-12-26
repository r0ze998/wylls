#!/usr/bin/env bash
# The two faults that only a model test saw, and such a test can be red by chance: does another test see them? And how often is that one red?
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd); log=$RUNNER_TEMP/two.log
export CARGO_PROFILE_DEV_OPT_LEVEL=2 CARGO_PROFILE_TEST_OPT_LEVEL=2
part() { timeout 1500 cargo test --locked --no-fail-fast "$@" >> "$log" 2>&1; }
lib="tg6_ fkc_ v290_ test_gaps_6_ ci_keyfree:: --skip pace::"
one=pace::fkc_pace_67_provinces_are_settled_every_turn
for f in none o03-turn-done-with-one-region-missing f03-stored-history-is-not-checked; do
  git checkout -q -- .
  [ $f = none ] || python3 -I "$here/plant.py" . "$f" || { echo "FAULT $f: not planted"; continue; }
  : > "$log"
  part -p keeper --features playable-lane --lib -- $lib
  part -p keeper --lib -- $lib
  part -p keeper --features playable-lane --test key_free_send_pass --test wide_feed_guard --test shared_feed --test expedition_feed_guard --test verify_pr121_guard_mutations --test verify_pr124_conquest_mutations --test test_gaps_6
  part -p keeper --test ci_keyfree_guard --test float_scan_keyfree --test cluster_feed_v1 --test cluster_feed_store
  names=$(grep -E '^test .* FAILED' "$log" | sed 's/^test \(.*\) \.\.\. FAILED.*/\1/' | sort -u | tr '\n' ' ')
  echo "FAULT $f without the model tests: ${names:-green}, $(grep -c '^test result' "$log") runs, $(grep '^test result' "$log" | sed 's/.*\. \([0-9]*\) passed.*/\1/' | paste -sd+ | bc) passed, $(grep -c '^error' "$log") errors"
  red=0
  for i in $(seq 1 20); do
    : > "$log"; part -p keeper --lib -- --exact $one
    grep -q "^test $one .* FAILED\|^test $one ... FAILED" "$log" && { red=$((red+1)); grep -A1 'panicked at' "$log" | cut -c1-260; }
  done
  echo "FAULT $f: $one is red in $red of 20 runs"
done
git checkout -q -- .
