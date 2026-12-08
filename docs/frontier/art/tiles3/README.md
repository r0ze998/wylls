# Tile art, pack 3 (tile-art-3, 2026-12-08) — art only, not wired

65 sprites × 3 sizes (195 WebP files, 439 KiB), a manifest and their generators. **No page code reads them yet**: the
integration branch (`tiles-all`: PR #608 looks, #609 props, #607 edges, #610 paths) wires what it adopts. Everything is
visual only — no rule, number or terrain type is involved.

The list, the props' boxes, the palettes and what each file is for:
`permutation-server/web/frontier/art/tile-art-3.manifest.json`.

| What | Folder under `permutation-server/web/frontier/art` | Sprites |
|---|---|---:|
| Mist in pale jade with silver crystals — the same file names as PR #608's violet mist (a drop-in) | `looks3-mist/` | 16 |
| Coast: hills, shallows, the ground under a wood / a mountain at the sea, one beach per biome | `looks3/` | 20 |
| Large props: coast 3, snow 2, ash 2, swamp 3, temperate 4, sand 1, mist 2 | `tileprops3/` | 17 |
| A village's fields in each biome's colours (temperate, ash, sand, snow, swamp, mist × 2 layouts) | `fields/` | 12 |

Every sprite is one tile cell, as `art/terrain`: 88 × 104 px at `@1x`, the hex's centre on the ground plane at (44, 62).

## Why the mist is jade (verify-pr608 Q-VPR608-2)

PR #608's mist ground is violet: Dunmar's colour family, and under deuteranopia it turns the blue of the blue nations'
marks. `_src/cbcheck.py` measures the CIELAB distance (dE76) of a ground colour to the nearest of the six nations' fill,
dark and land colours (`web/frontier/palette.mjs`) and to the other biomes' grounds, under normal vision and simulated
protanopia / deuteranopia / tritanopia (Machado et al. 2009):

| Mist ground | normal | protanopia | deuteranopia | nearest |
|---|---:|---:|---:|---|
| violet (PR #608) | 20.7 | 11.8 | **4.8** | Dunmar dark; Borealis dark when colour-blind |
| grey-teal (the verifier's first idea) | **9.5** | 8.3 | 7.8 | Ember's land colour `#58727e` |
| pale cyan-silver | 11.3 | 9.9 | 10.4 | the snow biome's ground |
| **pale jade (this pack)** | 19.5 | 15.7 | 16.6 | Ember's white fill; snow |

A grid search over hue, saturation and value found nothing above about 20: six nation colours and six grounds leave
little room. The crystals are silver (deep-teal foot, pale tip), the growth deep teal, the slabs' seams teal.
`map/tilelook.mjs PALETTE.mist` (the recolour of trees, mountains, rivers and sites on mist land) needs the matching
values: they are in the manifest (`recommended_tilelook_PALETTE_mist`).

## Rebuild

`tiles3.py` and `props3.py` add palettes and builders to the generators of PR #608 (`../tiles2/_src/tiles2.py`) and
PR #609 (`../tileprops/_src/tileprops3d.py`): the same camera, sun, world light, materials and grade. Until those PRs
are on the branch, point `TILES2_SRC` / `TILEPROPS_SRC` at a folder that holds the two files.

```bash
cd docs/frontier/art/tiles3/_src
TILES2_CPU=1 TILES2_MASTER=2 blender -b --factory-startup --python tiles3.py -- 128        # 36 grounds, about 1 s each (CPU)
TILEPROPS_CPU=1 TILEPROPS_MASTER=2 blender -b --factory-startup --python props3.py -- 48   # 17 props + 12 fields
./export.sh            # WebP into the four folders
python3 manifest.py    # the manifest (boxes from ../_out_props/boxes.json)
python3 cbcheck.py     # the colour table above
```

`tiles3.py -- 128 mist` (or `coast`, `bcoast`, or tile names) and `props3.py -- 48 field,henge` render a part.
Blender 5.2, Cycles on the CPU, `@2x` rendered directly (`*_MASTER=2`), `@1x` and `@0.5x` box-downsampled — what the
looks and the props were exported with.
