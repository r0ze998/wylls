#!/bin/sh
# WebP for the web client from the renders of bigbld3d.py (BIGBLD_OUT, default ../_out): one multi-hex cell per sprite.
set -e
cd "$(dirname "$0")"
OUT=${BIGBLD_OUT:-../_out}
WEB=../../../../../permutation-server/web/frontier/art/bigbld
for s in @0.5x @1x @2x; do
  mkdir -p "$WEB/$s"
  for p in "$OUT/$s"/*.png; do
    n=$(basename "$p" .png)
    cwebp -quiet -q 80 -alpha_q 85 -alpha_filter best -m 6 "$p" -o "$WEB/$s/$n.webp"
  done
done
echo "exported to $WEB"
