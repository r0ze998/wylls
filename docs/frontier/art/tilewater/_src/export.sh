#!/bin/sh
# WebP for the web client from the renders of tilewater.py (TILES2_OUT, default ../_out) and waterprops.py
# (TILEPROPS_OUT, default ../_out_props): one tile cell per sprite, the looks' encoder settings.
set -e
cd "$(dirname "$0")"
WEB=../../../../../permutation-server/web/frontier/art/water
for OUT in "${TILES2_OUT:-../_out}" "${TILEPROPS_OUT:-../_out_props}"; do
  [ -d "$OUT/@1x" ] || continue
  for s in @0.5x @1x @2x; do
    mkdir -p "$WEB/$s"
    for p in "$OUT/$s"/*.png; do
      n=$(basename "$p" .png)
      cwebp -quiet -q 80 -alpha_q 85 -alpha_filter best -m 6 "$p" -o "$WEB/$s/$n.webp"
    done
  done
done
echo "exported to $WEB"
