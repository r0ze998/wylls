#!/bin/sh
# WebP for the client's decor (map/decor.mjs) from the renders of props3d.py (PROPS_OUT, default ../_out): one tile cell
# per picture, the settings of docs/frontier/art/paths/_src/export.sh.
#   PROPS_CPU=1 PROPS_SCALE=1.5 blender -b --factory-startup --python props3d.py -- 64 rocks,flowers,stump,stones,deadtree,ruins
#   ./export-decor.sh
set -e
cd "$(dirname "$0")"
OUT=${PROPS_OUT:-../_out}
WEB=../../../../../permutation-server/web/frontier/art/decor
NAMES="deadtree_1 flowers_1 flowers_2 flowers_3 rocks_1 rocks_2 rocks_3 ruins_1 ruins_2 stones_1 stump_1"
for s in @0.5x @1x @2x; do
  mkdir -p "$WEB/$s"
  for n in $NAMES; do
    cwebp -quiet -q 80 -alpha_q 85 -alpha_filter best -m 6 "$OUT/$s/$n.png" -o "$WEB/$s/$n.webp"
  done
done
echo "exported to $WEB"
