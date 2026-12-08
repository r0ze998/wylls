#!/bin/sh
# WebP for the web client from the renders of tiles3.py (TILES2_OUT, default ../_out) and props3.py (TILEPROPS_OUT,
# default ../_out_props), with the looks' and the props' own encoder settings. Four new folders under
# permutation-server/web/frontier/art (nothing existing is overwritten):
#   looks3/        coast_<hills|water|forest|mountain>_<v>, <look>_coast_<grassland|plains>_1
#   looks3-mist/   mist_<terrain>_<v>: the jade-and-silver mist, under #608's own names (a drop-in for art/looks)
#   tileprops3/    the 17 props
#   fields/        field_<biome>_<v>
# then ./manifest.py writes art/tile-art-3.manifest.json (names, sizes, the props' opaque boxes, the palette).
set -e
cd "$(dirname "$0")"
OUT=${TILES2_OUT:-../_out}
OUTP=${TILEPROPS_OUT:-../_out_props}
WEB=../../../../../permutation-server/web/frontier/art
enc() { cwebp -quiet -q 80 -alpha_q 85 -alpha_filter best -m 6 "$1" -o "$2"; }
for s in @0.5x @1x @2x; do
  mkdir -p "$WEB/looks3/$s" "$WEB/looks3-mist/$s" "$WEB/tileprops3/$s" "$WEB/fields/$s"
  for p in "$OUT/$s"/*.png; do
    n=$(basename "$p" .png)
    case "$n" in
      mist_coast_*|*_coast_*|coast_*) enc "$p" "$WEB/looks3/$s/$n.webp" ;;
      mist_*) enc "$p" "$WEB/looks3-mist/$s/$n.webp" ;;
    esac
  done
  for p in "$OUTP/$s"/*.png; do
    n=$(basename "$p" .png)
    case "$n" in
      field_*) enc "$p" "$WEB/fields/$s/$n.webp" ;;
      *) enc "$p" "$WEB/tileprops3/$s/$n.webp" ;;
    esac
  done
done
echo "exported to $WEB/{looks3,looks3-mist,tileprops3,fields}"
