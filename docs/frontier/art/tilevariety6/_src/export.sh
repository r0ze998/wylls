#!/bin/sh
# WebP for the web client: coast6.py's grounds (TILES2_OUT, default ../_out) into art/looks, props6.py's props
# (TILEPROPS_OUT, default ../_out_props) into art/tileprops — the looks' and the props' own encoder settings.
set -e
cd "$(dirname "$0")"
OUT=${TILES2_OUT:-../_out}
OUTP=${TILEPROPS_OUT:-../_out_props}
WEB=../../../../../permutation-server/web/frontier/art
enc() { cwebp -quiet -q 80 -alpha_q 85 -alpha_filter best -m 6 "$1" -o "$2"; }
for s in @0.5x @1x @2x; do
  [ -d "$OUT/$s" ] && for p in "$OUT/$s"/*.png; do enc "$p" "$WEB/looks/$s/$(basename "$p" .png).webp"; done
  [ -d "$OUTP/$s" ] && for p in "$OUTP/$s"/*.png; do enc "$p" "$WEB/tileprops/$s/$(basename "$p" .png).webp"; done
done
echo "exported to $WEB/{looks,tileprops}"
[ -f "$OUTP/boxes.json" ] && tr -d '\n' < "$OUTP/boxes.json" && echo
