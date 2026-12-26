#!/usr/bin/env bash
# The rehearsal of World 4's repair (never merged): rehearse.sh, from the repository's root. SHARED=0|1.
set -uo pipefail
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=1 CARGO_TERM_COLOR=never RUST_BACKTRACE=1
export WORLD4_COPY="$PWD/copy" $KNOBS
[ "$SHARED" = 0 ] && unset SHARED
head -1 copy/world.txt; wc -l copy/world.txt copy/transactions.jsonl; cat copy/state
cd frontier-node || exit 1
cargo test --locked -p keeper --features playable-lane --lib --no-run || exit 1
cargo test --locked -p keeper --features playable-lane --lib -- --exact pace::real::it_reads_world_4s_settings --nocapture 2>&1 | grep -E 'SETTINGS|^test |panicked|as it|as the|with an'
said=$RUNNER_TEMP/said.txt; began=$(date +%s)
cargo test --locked -p keeper --features playable-lane --lib -- --exact pace::real::the_repair_of_world_4 --include-ignored --nocapture > "$said" 2>&1; code=$?
echo "== $(( $(date +%s) - began )) s, $(wc -l < "$said") lines, exit $code"
grep -E '^ *(REPAIR|COPY|OTHER|MOST|taken|the earlier)|passes, p50|the longest pass|seconds a turn|calls a turn|transactions a turn|^test |panicked' "$said" | cut -c1-1800
echo "== the rim"; grep -E '^RIM ' "$said" | cut -c1-240
f=$(ls -1 "$WORLD4_COPY"/rim-*.txt 2>/dev/null | head -1)
if [ -n "$f" ]; then echo "== the rim's file, gzip and base64 ($(wc -l < "$f") lines)"; gzip -9c "$f" | base64 -w 3000 | sed 's/^/RIMFILE /'; echo "== end of the rim's file"; fi
echo "== what the keeper said, by its first words"
grep -vE '^ *(REPAIR|COPY|OTHER|MOST)' "$said" | sed -E 's/[0-9]+/N/g' | cut -c1-110 | sort | uniq -c | sort -rn | head -70
echo "== the last lines"; tail -40 "$said" | cut -c1-1200
if [ -s "$WORLD4_COPY/after.txt" ]; then
  head -1 "$WORLD4_COPY/after.txt"; echo "== the world after the repair, gzip and base64 ($(wc -l < "$WORLD4_COPY/after.txt") lines)"
  gzip -9c "$WORLD4_COPY/after.txt" | base64 -w 3000 | sed 's/^/AFTER /'; echo "== end of the world after the repair"
fi
exit $code
