#!/usr/bin/env bash
# One part of the check (never merged). Key-free tests only, by name.
set -uo pipefail
root=$(git rev-parse --show-toplevel); here=$root/.github/verify-lane1; cd "$root/frontier-node" || exit 1
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_TERM_COLOR=never
r=0
fast() { export CARGO_PROFILE_DEV_OPT_LEVEL=2 CARGO_PROFILE_TEST_OPT_LEVEL=2; }
own() { # my own scenarios whose name begins with own_<argument>; the keeper's own lines are left out
  python3 -I "$here/hooks.py" . "$here/own.rs" || return 1
  fast
  cargo test --locked -p keeper --lib --no-run || return 1
  cargo test --locked -p keeper --lib -- "${@/#/pace::own::own_}" --nocapture --test-threads 4 2>&1 | grep -v '^fclient rpc:\|^frontier-keeper:' | cut -c1-1800
}
case $1 in
  own-more) own says refused drand || r=1 ;;
  own-*) own "${1#own-}" || r=1 ;;
  repeat) # how often does a model test turn red by chance?
    fast
    cargo test --locked -p keeper --lib --no-run || exit 1
    for i in $(seq 1 40); do
      cargo test --locked -p keeper --lib -- pace::fkc_ --test-threads 4 > "$RUNNER_TEMP/run.log" 2>&1
      echo "REPEAT $i: $(grep '^test result' "$RUNNER_TEMP/run.log") $(grep -E '^test .* FAILED' "$RUNNER_TEMP/run.log" | tr '\n' ' ')"
      grep -A1 'panicked at' "$RUNNER_TEMP/run.log" | cut -c1-400
    done ;;
  faults-two) bash "$here/two.sh" ;;
  faults-*) bash "$here/faults.sh" "${1#faults-}" ;;
esac
echo "== $1: $r"
exit $r
