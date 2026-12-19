#!/bin/sh
# WebP for the web client from the renders of tiles2.py (TILES2_OUT, default ../_out): one tile cell per sprite,
# with art/terrain's own encoder settings family (lossy colour, alpha kept sharp at the hexagon's edge).
set -e
cd "$(dirname "$0")"
OUT=${TILES2_OUT:-../_out}
WEB=../../../../../permutation-server/web/frontier/art/looks
for s in @0.5x @1x @2x; do
  mkdir -p "$WEB/$s"
  for p in "$OUT/$s"/*.png; do
    n=$(basename "$p" .png)
    cwebp -quiet -q 80 -alpha_q 85 -alpha_filter best -m 6 "$p" -o "$WEB/$s/$n.webp"
  done
done
echo "exported to $WEB"
