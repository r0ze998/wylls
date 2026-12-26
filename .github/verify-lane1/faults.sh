#!/usr/bin/env bash
# faults.sh <n>of<m>: plants every m-th fault, one after the other, and runs the tests that run in every pull request.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd); n=${1%of*}; m=${1#*of}; log=$RUNNER_TEMP/fault.log
part() { timeout 1500 cargo test --locked --no-fail-fast "$@" >> "$log" 2>&1; }
lib="tg6_ fkc_ v290_ test_gaps_6_ ci_keyfree::"
i=0
for f in $(python3 -I "$here/plant.py" . list | grep -E "${ONLY:-.}"); do
  i=$((i+1)); [ $(( i % m )) -eq "$n" ] || continue
  git checkout -q -- . ; bash "$here/one-word.sh" . > /dev/null; python3 -I "$here/plant.py" . "$f" || { echo "FAULT $f: not planted"; continue; }
  : > "$log"; t0=$SECONDS
  case $f in
    s04*|s05*|s06*) part -p herald --lib; part -p herald --test test_gaps_7 --test pull_chunk ;;
    f01*|h01*) part -p findex --lib --test pull_chunk --test shared_archive --test reader_during_ingest --test pr158_archive_tables ;;
    p01*|p02*) part -p fclient --lib --test pacer_verify ;;
  esac
  red() { grep -qE '^test .* FAILED|^error' "$log"; }
  red || part -p keeper --features playable-lane --lib -- $lib
  red || part -p keeper --lib -- $lib
  red || part -p keeper --features playable-lane --test key_free_send_pass --test wide_feed_guard --test shared_feed --test expedition_feed_guard --test verify_pr121_guard_mutations --test verify_pr124_conquest_mutations --test test_gaps_6
  red || part -p keeper --test ci_keyfree_guard --test float_scan_keyfree --test cluster_feed_v1 --test cluster_feed_store
  red || part -p keeper --features playable-lane --lib -- widelane:: widetickets:: wideresolve:: config:: rings:: territory:: research:: landindex::
  red || case $f in s01*|s02*|s03*) part -p herald --lib ;; esac
  names=$(grep -E '^test .* FAILED' "$log" | sed 's/^test \(.*\) \.\.\. FAILED.*/\1/' | sort -u)
  if [ -n "$names" ]; then
    echo "FAULT $f: RED ($((SECONDS-t0)) s): $(echo "$names" | tr '\n' ' ')"
    grep -A2 'panicked at' "$log" | cut -c1-260 | head -12
    if [ "$(echo "$names" | wc -l)" -eq 1 ]; then # by chance? (some model tests are close to their limits)
      for again in 1 2 3; do
        : > "$log"; part -p keeper --features playable-lane --lib -- --exact "$names"
        echo "   again $again: $(grep -E "^test $names" "$log" | sed 's/.*\.\.\. //' | head -1)"
      done
    fi
  elif grep -q '^error' "$log"; then echo "FAULT $f: DOES NOT COMPILE"; grep -A6 '^error' "$log" | head -30
  else echo "FAULT $f: GREEN ($((SECONDS-t0)) s, $(grep -c '^test result: ok' "$log") runs, $(grep '^test result: ok' "$log" | sed 's/.*ok\. \([0-9]*\) passed.*/\1/' | paste -sd+ | bc) tests)"; fi
done
git checkout -q -- .
