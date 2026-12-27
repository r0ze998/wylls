#!/usr/bin/env bash
# HEAD: this check. HEAD~1: the lock. HEAD~2: main without it.
set -uo pipefail
C=$PWD/.github/lane1-check; O=$RUNNER_TEMP/out; mkdir -p "$O"; bad=0
say() { echo; echo "=== $*"; }
want() { if [ "$2" = "$3" ]; then echo "right  $1 ($3)"; else echo "WRONG  $1: $3, wanted $2"; bad=1; fi; }
uname -srm; . /etc/os-release; echo "$PRETTY_NAME"; df -T /tmp | tail -1; node --version; git log --oneline -3
cd frontier-node
say "the test file with the lock"
cargo test --locked -p herald --test test_gaps_7 > "$O/after.log" 2>&1; want 'exit code' 0 $?
grep -E '^test |^test result|panicked|^error' "$O/after.log"; cp target/debug/frontier-herald "$O/herald-after"
say "the new test on main's two sources (it has to be red)"
for f in main runner; do git show "HEAD~2:frontier-node/crates/herald/src/$f.rs" > "crates/herald/src/$f.rs"; done
cargo test --locked -p herald --test test_gaps_7 a_second_herald > "$O/before.log" 2>&1; want 'exit code' 101 $?
grep -E '^test |^test result|^false|^true|panicked|^frontier-herald|^error' "$O/before.log"; cp target/debug/frontier-herald "$O/herald-before"
git checkout -q -- crates/herald/src; cd ..
say "20 rounds with the lock"; node "$C/two.mjs" "$O/herald-after" 20 4 41701; want '20 rounds' 0 $?
say "the rarer cases with the lock"; node "$C/two.mjs" "$O/herald-after" scenes; want 'scenes' 0 $?
say "5 rounds without the lock (they have to fail)"; node "$C/two.mjs" "$O/herald-before" 5 4 41701 > "$O/rounds-before.txt"; want '5 rounds' 1 $?
grep -E 'A ended|A archives no more|the archive:|after kill' "$O/rounds-before.txt" | sort | uniq -c | sort -rn | head -12; tail -4 "$O/rounds-before.txt" | cut -c1-200
say "the server's own unit"; bash "$C/unit.sh" "$O/herald-after"; want 'the unit' 0 $?
say "all: $([ $bad = 0 ] && echo as it has to be || echo WRONG)"; exit $bad
