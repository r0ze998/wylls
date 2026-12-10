# tile-variety-6 art (2026-12-10)

VISUAL ONLY, walletless demo only (the props and looks start only there; `?tiles=off`, `?tileprops=off`, `?tileart=off` drop them).

| File | What | Into |
|---|---|---|
| `_src/coast6.py` | Blender (tiles2.py pipeline + tile-art-3's beach builder): `<sand|snow|ash|swamp>_coast_<grassland|plains>_<2|3>`, `<biome>_coast_hills_<1|2>` — 24 grounds | `art/looks` (`map/tilelook.mjs PICTURES.biomeCoast`) |
| `_src/props6.py` | Blender (tileprops3d.py pipeline): `cairn`, `menhir`, `stakes` (and a from-scratch `outcrop` builder, not used) | `art/tileprops` (`TILE_PROPS`, rosters) |
| `_src/outcrops6.py` | numpy: the landmark crystal sprites recoloured and composited small — `outcrop_emerald`, `outcrop_rose`, `outcrop_smoke` (flat) | `art/tileprops` (`CRYSTAL_FIELD`) |
| `_src/export.sh` | cwebp with the looks' / props' settings; prints the props' boxes | |

```sh
cd docs/frontier/art/tilevariety6/_src
TILES2_CPU=1 TILES2_MASTER=2 TILES2_OUT=/tmp/tv6/looks blender -b --factory-startup --python coast6.py -- 128
TILEPROPS_CPU=1 TILEPROPS_MASTER=2 TILEPROPS_OUT=/tmp/tv6/props blender -b --factory-startup --python props6.py -- 96 cairn,menhir,stakes
# outcrops: the @2x crystal sprites as PAM (dwebp -pam art/tileprops/@2x/crystal_<blue|violet|amber>.webp -o <dir>/<name>.pam)
python3 outcrops6.py <pam dir> /tmp/tv6/outcrops     # then cwebp each .pam as export.sh does
TILES2_OUT=/tmp/tv6/looks TILEPROPS_OUT=/tmp/tv6/props ./export.sh
node tools/prop-main-colours.mjs --write             # the main-colour table (colour rule) — from the repo root
```

Colour rule (docs/frontier/TILE-PROPS.md): main colours outcrop_emerald #2ada61 (74.1), outcrop_rose #e772ab (45.7),
outcrop_smoke #b1b04a (31.2), cairn #80848a (37.6), menhir #6c7179 (40.8), stakes #785a3a (52.8) — dE76 from the
nearest of the six nation colours, normal vision (all >= 20). The coast grounds are not under the ground rule (owner
Q-DPR-2: mist and fields only).
