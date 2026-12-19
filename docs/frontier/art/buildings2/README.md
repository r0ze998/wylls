# buildings2: the big building sprites (village-bld-art, 2026-12-08)

Owner r0ze 2026-12-08 20:15: redo every building's on-tile art BIG and BOLD at the normal zoom, in the style family of
the tile props and the win-path art; tier 1 → 2 → 3 visibly different; the village visibly grows as it builds; other
nations' buildings the same art; effects only with Effects on and not under reduced motion. **Visual only: no rule.**

This folder is the ART half: the Blender scripts and the sprites with their manifest. The page code that draws them is
the wiring worker's (village-bld-wire); until it lands, nothing reads `art/buildings2`.

![contact sheet](contact-sheet.webp)

Rows: farm, lumber camp, quarry, mine, mint, library. Columns: tier 1, 2, 3 of layout a, then of layout b. Shown at the
size of a phone or desktop screen with two device pixels a pixel (the @2x files, one to one) on the game's own tiles.

![outskirts](contact-sheet-growth.webp)

The village's outskirts at 1–2, 3–4, 5–6 and 7 or more buildings (layouts a and b). The village itself stands in the
empty middle: the outskirts are drawn under it.

## What is in the set

| What | ids | Count |
|---|---|---:|
| Tile buildings (fland.mjs `BUILD_ITEMS` 0–5), 3 tiers × 2 layouts | `<farm\|lumber\|quarry\|mine\|mint\|library>_<1..3>_<a\|b>` | 36 |
| The farms with a windmill, without their sails (for the turning effect) | `farm_<2\|3>_<a\|b>_base` | 4 |
| Sail frames, a quarter turn in 6 steps, two sizes | `sails_<s\|l>_<0..5>` | 12 |
| A building under way (staked plot, scaffold) | `plot_<a\|b>` | 2 |
| The village's outskirts, 4 stages × 2 layouts (2 × 2 cell) | `grow_<1..4>_<a\|b>` | 8 |
| Extra: the workshop (S1's item 8; not a tile building in the rules) | `workshop_1_<a\|b>` | 2 |

64 files a size; @0.5x 49 KiB, @1x 105 KiB, @2x 235 KiB. Files: `permutation-server/web/frontier/art/buildings2/@{0.5x,1x,2x}/<id>.webp`
and `manifest.json` beside them.

One colour family and one silhouette a kind, so a kind reads before its details do:

| Kind | Family | Tier 1 | Tier 2 adds | Tier 3 adds |
|---|---|---|---|---|
| Farm | wheat gold, barn red | a barn, one wheat field, a stook | a second field, a silo, a small windmill, a scarecrow | fields over the whole tile, a tall windmill, a second barn, a cart |
| Lumber camp | forest green roofs, cut-log orange | an open saw shed, a log pile, three trees | a boarded mill house, a saw blade, planks, more piles and trees | a long hall with a smoking stack, a log hoist, a cart, a lamp |
| Quarry | white cut stone, slate blue | two terraces, a tripod hoist, blocks | a third terrace, a mast crane, the masons' lodge | a fourth terrace, a treadwheel crane, column drums, a cart |
| Mine | dark rock, blue ore | a mound with a timbered adit, rails, an ore cart | a headframe with its wheel, a second cart, a spoil heap | a tall headframe, a smelter with a stack, ore heaps, lamps |
| Mint | gold, deep red | a counting-house with a great coin, a chest, ingots | a strongroom tower under a gold cone, an awning stall | a gold dome, a porch of columns, a second tower, braziers |
| Library | royal blue, marble, cyan light | a hall with a reading tower | a wing, a taller tower, hedges | an observatory dome with a telescope, a second tower, an armillary sphere |

Tier 1 is one building alone, so it is drawn at a larger scale (`SCALES` in the script) to fill half of its hex too.

## The manifest (what the page reads)

All pixels are @1x cell pixels (× 0.5 or × 2 for the other sizes).

- `cell {w: 88, h: 104, anchor: [44, 62]}`: the same cell as `art/terrain` and `art/paths` — put the cell where a
  terrain cell goes. `ground [44, 55.1]` is the hex's centre on the ground plane.
- `buildings[]`: `id, kind, item, tier, variant, file`, `box` (the pixels' box: copy only that part), `solid` (without
  the soft shadow), `footprint` (half-width in hex radii), `top` (px above the anchor), `scale`, `bytes`, `fx[]`.
- `fx[]` points: `flag` (the top of a bare pole: the page hangs the owner nation's pennant there — no nation colour is
  in the art), `smoke` (a chimney's mouth), `light` (a lamp or a row of lit windows; `r` px; `tint: "cyan"` on the
  library), `sails` (a windmill's hub; `set` s or l). The sprites are still; the page animates at these points.
- Windmill: with effects, draw `base.file` and `sails[set].frames[k]` moved by `fx.at − sails[set].hub` (the camera is
  orthographic, so one set of frames fits a mill anywhere); 6 frames are a quarter turn, then it repeats. Without
  effects, draw `file` (the mill with its sails). Checked: base + frame 0 gives the still picture back (mean
  difference under 0.004; what differs is the sails' shadow on the tower).
- `plots[]`: `timer` is where the build ring goes.
- `growth`: a 2 × 2 cell (176 × 208, anchor [88, 124]); `stages[].minBuildings` 1, 3, 5, 7. Draw it UNDER the village
  picture, anchor on the village tile's cell anchor. Everything stands behind and beside the village's ring (ring
  ≤ 0.96 hex radii, map/village.mjs) and nothing in front, so the village, its standard and the hosts before it are
  never covered. It reaches onto the near edges of the tiles behind and beside: the page must not draw it over a real
  marker there (village, army, camp, flag).
- `tileHash`: tile-art's `tileHash(q, r, salt)` contract; this set's salts are 500–599: 500 layout a/b, 501 effect
  phase, 502 outskirts layout, 503 sails phase.

## Pipeline

`_src/buildings3d.py` (Blender 5.2, Cycles): the tile art's own camera (orthographic, elevation asin 0.76), sun, world
light, vertex-colour materials and grade, through `../units/_src/common.py`, `render_a.py` and `../paths/_src/paths3d.py`.
The ground is a shadow catcher; the faint alpha the render leaves over the cell is cut off, so a sprite is its building
and its shadow alone.

```sh
cd docs/frontier/art/buildings2/_src
BLD_CPU=1 BLD_MASTER=2 BLD_OUT=/tmp/bld blender -b --factory-startup --python buildings3d.py -- 48          # all, about 2 min
BLD_CPU=1 BLD_MASTER=2 BLD_OUT=/tmp/bld blender -b --factory-startup --python buildings3d.py -- 48 farm,mint_3_a   # some
BLD_OUT=/tmp/bld ./export.sh                 # cwebp + manifest.py -> art/buildings2 (needs cwebp, python3)
BLD_TIGHT=1 BLD_OUT=/tmp/bld blender -b --factory-startup --python sheet.py -- sheet.png 6 farm_1_a farm_2_a:plains   # a contact sheet on real tiles
node --test permutation-gateway/test/web-frontier-buildings2-art.test.mjs
```

`meta.json` in `BLD_OUT` is merged over runs: render some names again and export, the others keep their entries. A
new kind: a builder `(K, rng, tier, part, ang)`, an entry in `jobs()`, its place in `manifest.py`.

## Approaches looked at

| Approach | Where | Why not / why |
|---|---|---|
| Code-drawn canvas pictures | this repo, `map/tilebuild.mjs` (#508) | what ships today: small and plain beside the rendered props; kept as the fallback |
| One sprite a building level, placed on the tile | Unciv improvements (github.com/yairm210/Unciv), Freeciv tilesets (github.com/freeciv/freeciv) | chosen: a still sprite a (kind, tier, layout), one cell, the terrain's own cell |
| Rule-driven overlays that spill onto neighbours | Wesnoth terrain graphics (wiki.wesnoth.org/TerrainGraphicsWML) | used for the outskirts only (a 2 × 2 cell under the village) |
| Animated sprite sheets a building | 0 A.D. (github.com/0ad/0ad), many city builders | too heavy for the first-load budget; effects are points for the page plus 12 small sail frames |

(The links are the projects' homes; they were not fetched again in this run.)
