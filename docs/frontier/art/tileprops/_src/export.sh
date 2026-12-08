#!/bin/sh
# WebP for the web client from the renders of tileprops3d.py (TILEPROPS_OUT, default ../_out): one tile cell per sprite.
set -e
cd "$(dirname "$0")"
OUT=${TILEPROPS_OUT:-../_out}
WEB=../../../../../permutation-server/web/frontier/art/tileprops
for s in @0.5x @1x @2x; do
  mkdir -p "$WEB/$s"
  for p in "$OUT/$s"/*.png; do
    n=$(basename "$p" .png)
    cwebp -quiet -q 80 -alpha_q 85 -alpha_filter best -m 6 "$p" -o "$WEB/$s/$n.webp"
  done
done
echo "exported to $WEB"
# the sprites' opaque boxes (boxes.json, written by tileprops3d.py): copy them into TILE_PROPS of map/tileprops-scatter.mjs
[ -f "$OUT/boxes.json" ] && tr -d '\n' < "$OUT/boxes.json" && echo
