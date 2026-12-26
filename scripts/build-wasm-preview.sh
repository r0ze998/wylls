#!/usr/bin/env bash
# ⑪(b) slice 4 (docs/design/extensions/item11b-plan.md §6.4): build the PAGE PREVIEW module, frontier-wasm with
# its `ext-preview` feature (ext_describe, ext_dry_run; src/preview.rs), into a scratch directory.
#
#   scripts/build-wasm-preview.sh --out <dir>    writes <dir>/frontier-preview.wasm (+ .sha256)
#
# Nothing here is committed or shipped: <dir> may not be inside permutation-server/ or permutation-gateway/, and
# the three committed modules (scripts/build-wasm.sh) are built without the feature and stay byte-identical
# (scripts/ci/flag-off.py guards both). Same toolchain, target and release profile as scripts/build-wasm.sh.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CRATE="$ROOT/frontier-wasm"
TOOLCHAIN=1.95.0
TARGET=wasm32-unknown-unknown
OUT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --out) OUT="${2:-}"; shift 2 ;;
    *) echo "usage: $0 --out <dir>" >&2; exit 2 ;;
  esac
done
[ -n "$OUT" ] || { echo "usage: $0 --out <dir>" >&2; exit 2; }
case "$OUT" in /*) ;; *) OUT="$PWD/$OUT" ;; esac
REAL_ROOT="$(cd "$ROOT" && pwd -P)"
case "$OUT/" in
  "$ROOT/permutation-server/"*|"$ROOT/permutation-gateway/"*|"$REAL_ROOT/permutation-server/"*|"$REAL_ROOT/permutation-gateway/"*)
    echo "build-wasm-preview: $OUT is inside a shipped tree; the preview module is never committed or shipped" >&2
    exit 2 ;;
esac
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd -P)"
case "$OUT/" in
  "$REAL_ROOT/permutation-server/"*|"$REAL_ROOT/permutation-gateway/"*)
    echo "build-wasm-preview: $OUT is inside a shipped tree" >&2; exit 2 ;;
esac

if ! rustup target list --installed --toolchain "$TOOLCHAIN" 2>/dev/null | grep -qx "$TARGET"; then
  echo "build-wasm-preview: the $TARGET target is not installed for $TOOLCHAIN" >&2
  exit 3
fi

TARGET_DIR="$(mktemp -d "${TMPDIR:-/tmp}/frontier-wasm-preview.XXXXXX")"
trap 'rm -rf "$TARGET_DIR"' EXIT
SEP=$'\x1f'
export CARGO_ENCODED_RUSTFLAGS="--remap-path-prefix=$ROOT=/psf${SEP}--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo${SEP}--remap-path-prefix=$HOME/.rustup=/rustup"
(cd "$CRATE" && cargo "+$TOOLCHAIN" build --locked --release --target "$TARGET" --target-dir "$TARGET_DIR" \
  --lib --features ext-preview)
BUILT="$TARGET_DIR/$TARGET/release/frontier_wasm.wasm"
[ -f "$BUILT" ] || { echo "build-wasm-preview: no $BUILT" >&2; exit 1; }

# The shipped exports and the preview's must all be there.
node --input-type=module -e "
  import { readFileSync } from 'node:fs';
  const m = new WebAssembly.Module(readFileSync(process.argv[1]));
  const have = new Set(WebAssembly.Module.exports(m).map(e => e.name));
  const src = readFileSync(process.argv[2], 'utf8');
  const list = src.slice(src.indexOf('exports!('), src.indexOf(');', src.indexOf('exports!('))).match(/^\s+([a-z_]+),$/gm).map(s => s.trim().slice(0, -1));
  const prev = ['ext_preview_version', 'ext_describe', 'ext_dry_run'];
  const missing = ['memory', 'alloc', 'free', ...list, ...prev].filter(n => !have.has(n));
  if (missing.length) { console.error('build-wasm-preview: missing exports: ' + missing.join(', ')); process.exit(1); }
  console.log('exports: ' + list.length + ' shipped + ' + prev.length + ' preview + alloc, free, memory');
" "$BUILT" "$CRATE/src/lib.rs"

cp "$BUILT" "$OUT/frontier-preview.wasm"
SHA=$(shasum -a 256 "$OUT/frontier-preview.wasm" | cut -d' ' -f1)
echo "$SHA  frontier-preview.wasm" > "$OUT/frontier-preview.wasm.sha256"
echo "frontier-preview.wasm: $(wc -c < "$OUT/frontier-preview.wasm" | tr -d ' ') B raw, $(gzip -9 -c "$OUT/frontier-preview.wasm" | wc -c | tr -d ' ') B gzip, sha256 $SHA"
echo "wrote $OUT/frontier-preview.wasm (scratch; not committed, not shipped)"
