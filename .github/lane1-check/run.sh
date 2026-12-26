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
    t keeper cluster_feed firstread_chunk firstread_pacing rpc_fallback rpc_genesis cluster_feed_store cluster_feed_v1 float_scan_keyfree shared_feed; a=$?
    t fclient blockhash_preflight caravan_path_vectors https_post readonly_https_rpc rpc_fallback rpc_fallback_state rpc_genesis \
      statuses_two_pass unsigned_message_preflight wide_log_boundary pacer_verify rpc_devnet_replay; b=$?
    t findex consistency coverage ledger no_hidden_gap open_items store_codec store_failure ws04_feed_scan ws04_join_adversarial \
      ws19_feed_pages pull_chunk reader_during_ingest pr158_archive_tables; c=$?
    t herald burst consistency cq_m1_golden fold host_guard ingest_health rest rpc_fallback ws19_map_contract conn_limits read_limit \
      gw_relay_reset pull_chunk test_gaps_7 chat_keyfree; c=$((c + $?))
    WS19_GOLDEN_WRITE=1 cargo test --locked -p herald --test ws19_map_contract
    echo "== recorded answers"; git --no-pager diff -U1 -- crates/herald/tests/golden; echo "== end of recorded answers" ;;
  spread-*) # <times>[p]: every pace test so many times, one after another in four lanes: what it measured (p: the build of World 4)
    times=${1#spread-}; f=(); [[ $times == *p ]] && f=(--features playable-lane); times=${times%p}
    export CARGO_PROFILE_RELEASE_LTO=off CARGO_PROFILE_RELEASE_DEBUG=0
    cargo test --release --locked -p keeper "${f[@]}" --lib --no-run || exit 1
    bin=$PWD/$(ls -t target/release/deps/keeper_core-* | grep -v '\.d$' | head -1); echo "the tests: $bin"
    out=$RUNNER_TEMP/said; mkdir -p "$out"; a=0; b=0; c=0
    mapfile -t tests < <("$bin" --list 2>/dev/null | sed -n 's/^\(pace::fkc_[a-z0-9_]*\): test$/\1/p'); echo "${#tests[@]} tests"
    for n in $(seq "$times"); do for t in "${tests[@]}"; do
      while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
      ( cd crates/keeper && "$bin" --exact "$t" --nocapture > "$out/${t#pace::}.$n" 2>&1 ) &
    done; done; wait
    for f in "$out"/*; do echo "##### $(basename "$f")"; grep -A1 -E "settled after|last anchor after|turns behind|marches: |armies: |turns apart|the slowest: |away for |anchors and caches of turns|^test |panicked" "$f" | grep -vE '^--$|throttled|Compiling' | cut -c1-420; done
    grep -L "^test result: ok" "$out"/* | sed 's/^/NOT OK /' ;;
  late-*) # <folders beside this script, joined by +>: the tree as it is, then with each folder's files; the pace tests about late anchors, many times each
    here=$root/.github/lane1-check; export CARGO_PROFILE_RELEASE_LTO=off CARGO_PROFILE_RELEASE_DEBUG=0
    for v in base $(echo "${1#late-}" | tr + ' '); do
      [ ! -d "$here/$v" ] || cp "$here/$v"/*.rs crates/keeper/src/ 2>/dev/null; [ ! -f "$here/$v/rpc.fclient" ] || cp "$here/$v/rpc.fclient" crates/fclient/src/rpc.rs
      cargo test --release --locked -p keeper --lib --no-run > "$RUNNER_TEMP/build" 2>&1 || { grep -A12 -E '^(error|warning)' "$RUNNER_TEMP/build" | head -60; echo "NOT OK $v does not build"; continue; }
      bin=$PWD/$(ls -t target/release/deps/keeper_core-* | grep -v '\.d$' | head -1); out=$RUNNER_TEMP/said/$v
      tests=(fkc_pace_a_late_anchor_is_seen_while_others_are_revealed:8 fkc_pace_late_landings_lose_no_march:40 fkc_pace_60_marches_a_turn_are_revealed_in_time:60 fkc_pace_67_provinces_are_settled_every_turn:20 fkc_pace_a_stop_of_100_turns_is_caught_up:12)
      [ "$v" != t ] || tests=(fkc_pace_60_marches_a_turn_are_revealed_in_time:60)
      [ ! -f "$here/tests.$v" ] || read -r -a tests < "$here/tests.$v"
      for of in "${tests[@]}"; do
        t=${of%:*}; mkdir -p "$out/$t"
        for n in $(seq "${of#*:}"); do
          while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
          ( cd crates/keeper && "$bin" --exact "pace::$t" --nocapture > "$out/$t/$n" 2>&1 ) &
        done
      done; wait
      python3 "$here/late.py" "$out" "$v"
    done; a=0; b=0; c=0 ;;
  slow-*) # <times>-<test>: one pace test so many times, traced (p109-trace.py); how slow the slowest march was in each, and the two slowest runs in full
    times=${1#slow-}; t=${times#*-}; times=${times%%-*}; export CARGO_PROFILE_RELEASE_LTO=off CARGO_PROFILE_RELEASE_DEBUG=0
    cargo test --release --locked -p keeper --lib --no-run || exit 1
    bin=$PWD/$(ls -t target/release/deps/keeper_core-* | grep -v '\.d$' | head -1); out=$RUNNER_TEMP/said; mkdir -p "$out"; a=0; b=0; c=0
    for n in $(seq "$times"); do
      while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
      ( cd crates/keeper && "$bin" --exact "pace::$t" --nocapture > "$out/$n" 2>&1 ) &
    done; wait
    grep -H "  marches: " "$out"/* | sed -E 's/.*said\///' | cut -c1-200 | sort -t: -k1n
    grep -H "  marches: " "$out"/* | sed -E 's/^([^:]*):.*most ([0-9]+) s after.*and ([0-9]+) lost/\2 \3 \1/' | sort -k2nr -k1nr | head -2 | while read -r most lost f; do
      echo "##### $f: most $most s, $lost lost"; grep -vE 'throttled|money ok|^ *(Compiling|Finished|Running)' "$f" | cut -c1-700; done ;;
  tails-*) # how long the slowest Reveal takes when so many marches have their windows opened together
    sed -i -E "s/(OPEN_MARCHES: usize = )[0-9]+/\1${1#tails-}/" crates/keeper/src/beacon.rs; grep -n "OPEN_MARCHES: usize" crates/keeper/src/beacon.rs
    cargo test --locked -p keeper --lib --no-run || exit 1
    out=$RUNNER_TEMP/said; mkdir -p "$out"; a=0; b=0; c=0
    for n in 1 2 3 4 5 6 7 8; do for t in fkc_pace_a_stop_of_100_turns_is_caught_up fkc_pace_a_catch_up_on_a_failing_node_loses_no_march \
      fkc_pace_wallets_filled_after_hours_open_no_window_in_vain; do
      while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
      cargo test --locked -p keeper --lib -- --exact "pace::$t" --nocapture > "$out/$t.$n" 2>&1 &
    done; done; wait
    for f in "$out"/*; do echo "##### $f"; grep -A2 -E "passes, p50|marches: |turns behind|the slowest|^test |panicked" "$f" | cut -c1-900; done ;;
  opens-*) # <seconds>: how long the slowest Reveal takes when a portion's other anchors go out for so long; six runs of each
    sed -i -E "s/(OPENS_FOR: std::time::Duration = std::time::Duration::from_secs\()[0-9]+/\1${1#opens-}/" crates/keeper/src/lib.rs; grep -n "^const OPENS_FOR" crates/keeper/src/lib.rs
    cargo test --locked -p keeper --lib --no-run || exit 1
    out=$RUNNER_TEMP/said; mkdir -p "$out"; a=0; b=0; c=0
    for n in 1 2 3 4 5 6; do for t in fkc_pace_a_stop_of_100_turns_is_caught_up fkc_pace_a_catch_up_on_a_failing_node_loses_no_march \
      fkc_pace_wallets_filled_after_hours_open_no_window_in_vain fkc_pace_a_stop_with_600_marches_in_the_air_loses_none \
      fkc_pace_a_catch_up_in_which_the_keeper_dies_loses_no_march fkc_pace_60_marches_a_turn_are_revealed_in_time; do
      while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
      cargo test --locked -p keeper --lib -- --exact "pace::$t" --nocapture > "$out/$t.$n" 2>&1 &
    done; done; wait
    for f in "$out"/*; do echo "##### $f"; grep -E "passes, p50|marches: |turns behind|the slowest: march|^test |panicked" "$f" | cut -c1-500; done ;;
  sends-*) # <seconds>: how fast a stop is caught up when a pass begins new parts of its last send for so long
    sed -i -E "s/(SENDS_FOR: std::time::Duration = std::time::Duration::from_secs\()[0-9]+/\1${1#sends-}/" crates/keeper/src/lib.rs; grep -n "^const SENDS_FOR" crates/keeper/src/lib.rs
    cargo test --locked -p keeper --lib --no-run || exit 1
    out=$RUNNER_TEMP/said; mkdir -p "$out"; a=0; b=0; c=0
    for n in 1 2 3; do for t in table_of_stops fkc_pace_a_stop_of_100_turns_is_caught_up fkc_pace_a_stop_with_600_marches_in_the_air_loses_none \
      fkc_pace_67_provinces_are_settled_every_turn fkc_pace_60_marches_a_turn_are_revealed_in_time fkc_pace_a_catch_up_on_a_failing_node_loses_no_march; do
      while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
      cargo test --locked -p keeper --lib -- --exact "pace::$t" --include-ignored --nocapture > "$out/$t.$n" 2>&1 &
    done; done; wait
    for f in "$out"/*; do echo "##### $f"; grep -E "passes, p50|the longest pass|transactions a turn|marches: |turns behind|turns settled|caught up|the slowest: march|^test |panicked" "$f" | cut -c1-900; done ;;
  gaps) # the measuring copy of the model (knobs.py) on a node of one's own that takes 50 calls of a method in a second: what a turn costs in calls at each gap
    cargo test --locked -p keeper --lib --no-run || exit 1
    out=$RUNNER_TEMP/said; mkdir -p "$out"; a=0; b=0; c=0
    for gap in 20 50 100 200 300 400 600 1000; do for x in fkc_pace_67_provinces_are_settled_every_turn table_of_marches; do
      while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
      SHARED=1 LIMIT=500 SENDS=50 OTHERS=0 GAP=$gap cargo test --locked -p keeper --lib -- --exact "pace::$x" --include-ignored --nocapture > "$out/$gap.$x" 2>&1 &
    done; done; wait
    for f in "$out"/*; do echo "##### $f"; grep -vE '^frontier-keeper|^fclient' "$f" | grep -E "passes, p50|calls a turn|transactions a turn|marches: |turns settled|last anchor|taken from|^test |panicked" | cut -c1-520; done ;;
  renttrace) # what a new keeper knows of old rent, pass by pass
    a=0; b=0; c=0
    RENT=1 cargo test --locked -p keeper --lib -- --exact pace::fkc_pace_the_rent_of_a_long_stop_comes_back --nocapture 2>&1 | grep -vE 'throttled|^ *(Compiling|Finished|Running)' | cut -c1-900 ;;
  away-*) # <n>: the measuring copy of the model (knobs.py) on the public node with the herald's archive, and the node is away now and then (AWAY)
    export SHARED=1 AWAY=${1#away-}; cargo test --locked -p keeper --lib --no-run || exit 1
    out=$RUNNER_TEMP/said; mkdir -p "$out"; a=0; b=0; c=0
    for x in table_of_the_repair:1049 table_of_marches:1 fkc_pace_a_stop_of_100_turns_is_caught_up:1 fkc_pace_a_stop_with_600_marches_in_the_air_loses_none:1 \
      fkc_pace_67_provinces_are_settled_every_turn:1 fkc_pace_67_provinces_are_settled_every_turn:2 fkc_pace_60_marches_a_turn_are_revealed_in_time:1 fkc_pace_60_marches_a_turn_are_revealed_in_time:2; do
      while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
      STOP=${x#*:} cargo test --locked -p keeper --lib -- --exact "pace::${x%:*}" --include-ignored --nocapture > "$out/${x/:/.}" 2>&1 &
    done; wait
    for f in "$out"/*; do echo "##### $f"; grep -vE '^frontier-keeper|^fclient' "$f" | grep -E "REPAIR|passes|the longest pass|seconds a turn|calls a turn|marches: |the slowest|turns behind|turns settled|caught up|taken from|^test |panicked" | cut -c1-900; done ;;
  knobs-*) # <shared>-<limit>-<gap>-<sends>[-<others>]: the measuring copy of the model (knobs.py): World 4's repair and the hard cases
    IFS=- read -r _ SHARED LIMIT GAP SENDS OTHERS LONG <<< "$1"; export SHARED LIMIT GAP SENDS=${SENDS:-0} OTHERS=${OTHERS:-9}; [[ $LIMIT == 10 ]] && unset LIMIT; [[ $GAP == 400 ]] && unset GAP
    cargo test --locked -p keeper --lib --no-run || exit 1
    out=$RUNNER_TEMP/said; mkdir -p "$out"; a=0; b=0; c=0
    for x in table_of_the_repair:1049 table_of_the_repair:774 table_of_the_repair:1337 table_of_marches:1 table_of_stops:1 \
      fkc_pace_a_stop_of_100_turns_is_caught_up:1 fkc_pace_a_stop_of_100_turns_is_caught_up:2 fkc_pace_a_stop_with_600_marches_in_the_air_loses_none:1 \
      fkc_pace_a_stop_with_600_marches_in_the_air_loses_none:2 fkc_pace_67_provinces_are_settled_every_turn:1 fkc_pace_60_marches_a_turn_are_revealed_in_time:1; do
      while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
      if [[ ${x#*:} == 1049 ]]; then export HOURS=${LONG:-66}; else unset HOURS; fi
      STOP=${x#*:} cargo test --locked -p keeper --lib -- --exact "pace::${x%:*}" --include-ignored --nocapture > "$out/${x/:/.}" 2>&1 &
    done; wait
    for f in "$out"/*; do echo "##### $f"; grep -vE '^frontier-keeper|^fclient' "$f" | grep -E "REPAIR|passes, p50|the longest pass|seconds a turn|calls a turn|transactions a turn|marches: |turns behind|turns settled|caught up|taken from|^test |panicked" | cut -c1-900; done ;;
  compile) # every test target of the keeper, with and without World 4's feature
    cargo test --locked -p keeper --no-run; a=$?; cargo test --locked -p keeper --features playable-lane --no-run; b=$?
    cargo test --locked -p stack --features playable-lane --no-run; c=$? ;;
  say-*) # <name>: the key-free lib tests with this in their name, and all they print
    cargo test --locked -p keeper --lib -- "${1#say-}" --nocapture; a=$?; b=0; c=0 ;;
  purse-*) # <times>: the test of a purse that is being filled so many times as it is, and a tenth as often without the cure (mutate.py purse_filled)
    t=pace::fkc_pace_a_purse_that_is_being_filled_is_not_empty; a=0; b=0; c=0
    for how in cured broken; do
      times=${1#purse-}; if [[ $how == broken ]]; then times=$((times / 10)); python3 ../.github/lane1-check/mutate.py "$root" --break purse_filled || exit 1; fi
      cargo test --locked -p keeper --lib --no-run 2>&1 | tee "$RUNNER_TEMP/built-$how" | tail -2; bin=$(grep -oE '\([^()]*keeper_core-[0-9a-f]+\)' "$RUNNER_TEMP/built-$how" | tail -1 | tr -d '()'); bin=$(realpath "$bin") || exit 1
      out=$RUNNER_TEMP/said-$how; mkdir -p "$out"
      for n in $(seq "$times"); do
        while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
        (cd crates/keeper && "$bin" --exact "$t" --nocapture > "$out/$n" 2>&1) &
      done; wait
      green=$(grep -l '^test result: ok. 1 passed' "$out"/* | wc -l); echo "##### $how: $green green of $times"
      if [[ $how == cured ]]; then [ "$green" = "$times" ] || a=1; else [ "$green" -le $((times / 5)) ] || b=1; fi
      grep -hoE "writes waited for money for [0-9]+ s; [0-9]+ lines" "$out"/* | sed -E 's/writes waited for money for ([0-9]+) s; ([0-9]+) lines/\1 \2/' | sort -n > "$out.waits"
      awk -v how="$how" '{ w[NR]=$1; if ($1 < 300) short++; if ($2 == 0) none++; if ($1 < 300 && $2 == 0) both++ } END { printf "##### %s: waited %d s at the least, %d in the middle, %d at the most; below 300 s in %d rounds; in %d rounds no line said it (%d of them below 300 s)\n", how, w[1], w[int((NR+1)/2)], w[NR], short, none, both }' "$out.waits"
      echo "the shortest waits (s, lines): $(head -12 "$out.waits" | tr '\n' ',')"
      grep -hA3 "panicked at" "$out"/* | grep -v "RUST_BACKTRACE" | sed -E "s/\([0-9]+\)/(n)/" | sort | uniq -c | sort -rn | head -12
      for n in 1 2; do echo "--- run $n"; grep -vE 'throttled' "$out/$n" | grep -E "^  .*money|waited|passes, p50|history" | cut -c1-420; done
    done; df -h "$RUNNER_TEMP" | tail -1 ;;
  rehearsecompile) cargo test --locked -p keeper --features playable-lane --lib --no-run; a=$?; b=0; c=0 ;;
  stoptrace) # a quiet world that stood still for 761 turns, step by step
    a=0; b=0; c=0; sed -i 's/for (turns, orders) in \[(300, 0), (761, 0), (300, ORDERS)\]/for (turns, orders) in [(761, 0)]/' crates/keeper/src/pace.rs
    cargo test --locked -p keeper --lib -- --exact pace::table_of_stops --include-ignored --nocapture 2>&1 | grep -vE 'throttled|money ok|^ *(Compiling|Finished|Running)' | cut -c1-900 ;;
  broken-*) # <name>-<times>: how fast the keeper is when this one fix is broken (mutate.py)
    IFS=- read -r _ name times <<< "$1"; python3 ../.github/lane1-check/mutate.py "$root" --break "$name" || exit 1
    git --no-pager diff --stat; cargo test --locked -p keeper --lib --no-run || exit 1
    out=$RUNNER_TEMP/said; mkdir -p "$out"; a=0; b=0; c=0
    for n in $(seq "$times"); do for t in fkc_pace_67_provinces_are_settled_every_turn fkc_pace_a_stop_of_100_turns_is_caught_up \
      fkc_pace_a_catch_up_on_a_failing_node_loses_no_march fkc_pace_60_marches_a_turn_are_revealed_in_time; do
      while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
      cargo test --locked -p keeper --lib -- --exact "pace::$t" --nocapture > "$out/$t.$n" 2>&1 &
    done; done; wait
    for f in "$out"/*; do echo "##### $f"; grep -A2 -E "passes, p50|marches: |turns behind|the slowest|^test |panicked" "$f" | cut -c1-900; done ;;
  dies-*) # <times>[p]: the keeper dies in the middle of a pass and another one starts (p: the build of World 4)
    times=${1#dies-}; f=(); [[ $times == *p ]] && f=(--features playable-lane); times=${times%p}
    cargo test --locked -p keeper "${f[@]}" --lib --no-run || exit 1
    out=$RUNNER_TEMP/said; mkdir -p "$out"; a=0; b=0; c=0
    for n in $(seq "$times"); do for t in fkc_pace_a_keeper_that_dies_in_a_window_reveals_its_marches \
      fkc_pace_a_catch_up_in_which_the_keeper_dies_loses_no_march; do
      while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
      ( s=$SECONDS; cargo test --locked -p keeper "${f[@]}" --lib -- --exact "pace::$t" --nocapture > "$out/$t.$n" 2>&1; echo "exit $? after $((SECONDS - s)) s" >> "$out/$t.$n" ) &
    done; done; wait
    for f in "$out"/*; do echo "##### $f"; grep -vE '^ *(Compiling|Finished|Running)|^$|^running|RUST_BACKTRACE|^march [0-9]' "$f" | cut -c1-1500; done ;;
  losttrace-*) # <times>[p]: the catch-up in which the keeper dies, traced; the first four runs that lose a march in full
    times=${1#losttrace-}; f=(); [[ $times == *p ]] && f=(--features playable-lane); times=${times%p}
    cargo test --locked -p keeper "${f[@]}" --lib --no-run || exit 1
    out=$RUNNER_TEMP/said; mkdir -p "$out"; a=0; b=0; c=0; t=fkc_pace_a_catch_up_in_which_the_keeper_dies_loses_no_march
    for n in $(seq "$times"); do
      while [ "$(jobs -rp | wc -l)" -ge 4 ]; do wait -n; done
      cargo test --locked -p keeper "${f[@]}" --lib -- --exact "pace::$t" --nocapture 2>&1 | grep -vE 'throttled|money ok|^ *(Compiling|Finished|Running)' > "$out/$n" &
    done; wait
    grep -HE "^test |  marches: |the slowest: march|turns behind" "$out"/* | cut -c1-600
    grep -lE "and [1-9][0-9]* lost" "$out"/* | head -4 | while read -r x; do echo "##### $x"; cut -c1-700 "$x"; done ;;
  trace-*) # <times>: what a keeper does after a restart, step by step
    cargo test --locked -p keeper --lib --no-run || exit 1
    a=0; b=0; c=0
    for n in $(seq "${1#trace-}"); do for t in fkc_pace_a_keeper_that_dies_in_a_window_reveals_its_marches \
      fkc_pace_a_catch_up_in_which_the_keeper_dies_loses_no_march; do
      echo "##### $t $n"; cargo test --locked -p keeper --lib -- --exact "pace::$t" --nocapture 2>&1 | grep -vE 'throttled|money ok|^ *(Compiling|Finished|Running)' | cut -c1-900
    done; done ;;
  mutations-*) # <i>-<n>: part i of n of the planted faults: break one, build, run the tests that should see it, put it back
    IFS=- read -r _ i n <<< "$1"; m=$root/.github/lane1-check/mutate.py; a=0; c=0; cp "$m" "$RUNNER_TEMP/mutate.py"
    python3 -I "$RUNNER_TEMP/mutate.py" "$root" --check && python3 -I "$RUNNER_TEMP/mutate.py" "$root" --run "$i" "$n"; b=$? ;;
  only-*) # <names joined by +>: these planted faults
    m=$root/.github/lane1-check/mutate.py; a=0; c=0; cp "$m" "$RUNNER_TEMP/mutate.py"; x=${1#only-}
    python3 -I "$RUNNER_TEMP/mutate.py" "$root" --check && python3 -I "$RUNNER_TEMP/mutate.py" "$root" --only "${x//+/,}"; b=$? ;;
  whole-*) # <names joined by +>: each of these planted faults, and every key-free test of the library: which ones fail
    cp "$root/.github/lane1-check/mutate.py" "$RUNNER_TEMP/mutate.py"; a=0; b=0; c=0; x=${1#whole-}
    for f in ${x//+/ }; do
      python3 -I "$RUNNER_TEMP/mutate.py" "$root" --break "$f" || exit 1
      echo "== $f"; cargo test --locked --no-fail-fast -p keeper --lib -- fkc_ ci_keyfree tg6_ v290_ test_gaps_6_ 2>&1 | grep -E "^test .*FAILED|^test result|^error"
      git -C "$root" checkout -q -- frontier-node
    done ;;
  commits-*) # <n>: do the last n commits of the marches branch compile, each by itself, and is its list of key-free tests right
    a=0; b=0; c=0; git fetch -q --depth 80 origin claude/lane1-keeper-marches-20261226 || exit 1
    for x in $(git rev-list --reverse --first-parent -n "${1#commits-}" FETCH_HEAD); do
      git checkout -q "$x" -- . && echo "== $(git log -1 --format='%h %s' "$x")"
      cargo check --locked -q -p findex -p fclient --tests || a=1
      cargo test --locked -q -p keeper --test key_free_send_pass --test firstread_chunk --test float_scan_keyfree 2>&1 | grep -E "^error|^test result|FAILED|panicked"
      cargo check --locked -q -p keeper --features playable-lane --tests || b=1
      echo "   so far: findex $a, keeper $b"
    done ;;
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
