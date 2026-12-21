#!/usr/bin/env bash
# Layer 1 (frontier-sim) + Layer 2 (promptfoo offline / schema checks).
#   scripts/run-evals.sh              # both layers, offline evals
#   scripts/run-evals.sh --skip-sim   # Layer 2 only
#   scripts/run-evals.sh --live       # also run live promptfoo when OPENAI_API_KEY is set
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

skip_sim=0
live=0
for a in "$@"; do
  case "$a" in
    --skip-sim) skip_sim=1 ;;
    --live) live=1 ;;
    -h|--help)
      echo "usage: scripts/run-evals.sh [--skip-sim] [--live]"
      exit 0
      ;;
    *) echo "unknown argument $a" >&2; exit 2 ;;
  esac
done

fail=0
layer1=SKIP
layer2=FAIL

if [ "$skip_sim" -eq 0 ]; then
  echo "== Layer 1: frontier-sim =="
  if (
    cd frontier-sim
    cargo fmt -- --check
    cargo clippy --locked --release --all-targets -- -D warnings
    cargo test --locked --release
    cargo run --locked --release -- doctrine-gate --controls
    cargo run --locked --release -- criterion --best-response --seeds 3 --first-seed 30001 --gate
  ); then
    layer1=PASS
  else
    layer1=FAIL
    fail=1
  fi
else
  echo "== Layer 1: skipped (--skip-sim) =="
fi

echo "== Layer 2: promptfoo offline + schema checks =="
if (
  cd evals/promptfoo
  if [ ! -d node_modules/promptfoo ]; then npm ci --ignore-scripts; fi
  if [ ! -f node_modules/better-sqlite3/build/Release/better_sqlite3.node ]; then npm rebuild better-sqlite3; fi
  node check-suite.mjs
  npx promptfoo validate config -c promptfooconfig.offline.yaml
  PROMPTFOO_DISABLE_TELEMETRY=1 npx promptfoo eval -c promptfooconfig.offline.yaml --no-cache --output /tmp/wylls-promptfoo-offline.json
  node --test "$root/evals/test/langfuse.test.mjs"
); then
  layer2=PASS
else
  layer2=FAIL
  fail=1
fi

if [ "$live" -eq 1 ]; then
  echo "== Layer 2 live model =="
  if [ -z "${OPENAI_API_KEY:-}" ]; then
    echo "OPENAI_API_KEY is unset: live eval skipped"
  else
    ( cd evals/promptfoo && npx promptfoo eval -c promptfooconfig.live.yaml --no-cache ) || fail=1
  fi
fi

echo "----"
echo "Layer 1 frontier-sim: $layer1"
echo "Layer 2 promptfoo:    $layer2"
if [ "$fail" -eq 0 ]; then
  echo "run-evals: PASS"
  exit 0
fi
echo "run-evals: FAIL"
exit 1
