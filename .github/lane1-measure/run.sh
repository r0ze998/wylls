#!/usr/bin/env bash
# One sweep over the test node's settings (never merged): sweep.sh <fit|steady|stops>
set -uo pipefail
root=$(git rev-parse --show-toplevel); cd "$root/frontier-node" || exit 1
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0
cargo test --locked -p keeper --lib --no-run || exit 1
one() { # NAME and the settings as words
  export NAME="$*"; env "$@" cargo test --locked -q -p keeper --lib -- --exact pace::sweep_line --include-ignored --nocapture 2>&1 | grep -E '^SWEEP|panicked|^error' | cut -c1-2400
}
export -f one
lines() {
  case $1 in
    fit) for burst in 100000 60 90 120 180 300; do for gt in 1 2 3; do for gma in 1 2 3; do for st in 1 2 3; do
      echo "BURST=$burst getTransaction=$gt getMultipleAccounts=$gma sendTransaction=$st P=37 O=0 H=5 ARCHIVE=172800 WALLETS=1.0"; done; done; done; done ;;
    steady) for burst in 100000 60 90 120 180 300; do for gt in 1 2 3; do for gma in 1 2 3; do
      echo "BURST=$burst getTransaction=$gt getMultipleAccounts=$gma P=67 O=30 H=3"; done; done; done ;;
    stops) for burst in 100000 60 90 120 180 300; do for gt in 1 2 3; do for seed in 0 1; do
      echo "BURST=$burst getTransaction=$gt SEED=$seed P=67 O=30 H=8 STOP=100"; done; done; done ;;
    where) for shared in 0 1; do for w in "P=67 O=30 H=3" "P=67 O=0 H=3" "P=67 O=60 H=3" "P=67 O=120 H=3" "P=67 O=240 H=3" "P=134 O=30 H=3" "P=200 O=30 H=3" "P=67 O=30 H=8 STOP=100" "BURST=60 P=67 O=30 H=3"; do
      echo "SHARED=$shared $w"; done; done ;;
  esac
}
lines "$1" | xargs -P 4 -I{} bash -c 'one {}'
