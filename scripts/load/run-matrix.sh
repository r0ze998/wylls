#!/usr/bin/env bash
# v1-load-test: the whole matrix of scripts/load/README.md, twice (herald read limit off = main's behaviour, then the
# default 600/60), into OUT. LOCAL ONLY: ports 41826-41829; every process is started by stack.mjs and stopped by it.
#   scripts/load/run-matrix.sh HERALD_BIN OUT_DIR [SECS]
set -euo pipefail
HERALD="$1"; OUT="$2"; SECS="${3:-30}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
L="$ROOT/scripts/load"
mkdir -p "$OUT"
for mode in off 600/60; do
  tag="${mode//\//-}"
  # (the run dir holds throwaway dev files: the relay's seed, the MCP keys, the fold; kept out of OUT, deleted below)
  RUN="$(mktemp -d "${TMPDIR:-/tmp}/wylls-load-$tag.XXXXXX")"
  node "$L/stack.mjs" start --run "$RUN" --herald "$HERALD" --read-limit "$mode" --mcp-keys 10 > "$OUT/stack-$tag.json"
  trap 'node "$L/stack.mjs" stop --run "$RUN"' EXIT
  node "$L/loadgen.mjs" --run "$RUN" --scenario spectators --ips many --secs "$SECS" --out "$OUT/$tag-spectators-many.json" > "$OUT/$tag-spectators-many.log"
  node "$L/loadgen.mjs" --run "$RUN" --scenario spectators --ips one --secs "$SECS" --out "$OUT/$tag-spectators-one.json" > "$OUT/$tag-spectators-one.log"
  node "$L/loadgen.mjs" --run "$RUN" --scenario flood --ips many --secs 15 --out "$OUT/$tag-flood-many.json" > "$OUT/$tag-flood-many.log"
  node "$L/loadgen.mjs" --run "$RUN" --scenario flood --ips one --secs 15 --out "$OUT/$tag-flood-one.json" > "$OUT/$tag-flood-one.log"
  if [ "$mode" = off ]; then
    node "$L/loadgen.mjs" --run "$RUN" --scenario gateway --ips many --secs "$SECS" --out "$OUT/$tag-gateway-many-x1.json" > "$OUT/$tag-gateway-many-x1.log"
    node "$L/loadgen.mjs" --run "$RUN" --scenario gateway --ips many --secs 60 --steps 10 --rate-x 2 --out "$OUT/$tag-gateway-many-x2.json" > "$OUT/$tag-gateway-many-x2.log"
    node "$L/loadgen.mjs" --run "$RUN" --scenario gateway --ips one --secs "$SECS" --out "$OUT/$tag-gateway-one-x1.json" > "$OUT/$tag-gateway-one-x1.log"
    node "$L/loadgen.mjs" --run "$RUN" --scenario mcp --ips many --secs 15 --out "$OUT/$tag-mcp-many.json" > "$OUT/$tag-mcp-many.log"
  fi
  node "$L/caps.mjs" --run "$RUN" --out "$OUT/$tag-caps.json" > "$OUT/$tag-caps.log"
  node "$L/stack.mjs" stop --run "$RUN"
  trap - EXIT
  mkdir -p "$OUT/logs-$tag"; cp "$RUN"/*.log "$RUN/pids.json" "$OUT/logs-$tag/"
  [ "$(cat "$RUN/pids.json")" = "[]" ] && rm -rf "$RUN"
done
echo "done: $OUT"
