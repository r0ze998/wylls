#!/bin/sh
# WebP + manifest.json for the web client from the renders of buildings3d.py (BLD_OUT, default ../_out).
set -e
cd "$(dirname "$0")"
OUT=${BLD_OUT:-../_out}
WEB=../../../../../permutation-server/web/frontier/art/buildings2
for s in @0.5x @1x @2x; do
  mkdir -p "$WEB/$s"
  for p in "$OUT/$s"/*.png; do
    n=$(basename "$p" .png)
    [ "$n" = calib ] && continue
    cwebp -quiet -q 80 -alpha_q 85 -alpha_filter best -m 6 "$p" -o "$WEB/$s/$n.webp"
  done
done
python3 manifest.py "$OUT/meta.json" "$WEB"
echo "exported to $WEB"
