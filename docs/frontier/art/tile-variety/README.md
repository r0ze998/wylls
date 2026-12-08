# Tile variety: decor and biome reskins (2026-12-08)

Proposal and evidence: the Grok report `reports/tile-variety.md` (Japanese; kept outside the repository with the stills).
This folder holds the recipes, in the map art's own pipeline (style A, 2.5D diorama: the tiles' Cycles light, sun,
orthographic map camera, vertex-colour materials and grade; one tile cell 88 x 104 px at @1x, anchor (44, 62)).

| File | What |
|---|---|
| [`_src/props3d.py`](_src/props3d.py) | Small on-tile props (decor), reusing the helpers of [`../paths/_src/paths3d.py`](../paths/_src/paths3d.py): rocks, flowers, crystals, campfire, ruins, beast camp, fountain, stump, standing stones, dead tree, and biome props (cactus, snowy pine, lava vent, mist stone). |
| [`_src/export-decor.sh`](_src/export-decor.sh) | WebP for the client's decor (`permutation-server/web/frontier/art/decor/`), the settings of the paths export. |
| [`_src/biome_a.py`](_src/biome_a.py) | Biome RESKINS (desert, snow, volcanic, mist): swaps `common.PAL` and runs the unchanged tile renderer [`../units/_src/render_a.py`](../units/_src/render_a.py). Visual only: a tile's rule kind is unchanged. Not wired into the client. |

## What the client draws

Only the decor: `permutation-server/web/frontier/map/decor.mjs` (table, per-tile hash, skip rules) drawn by
`map/sprites.mjs` (`decorOn`) on the still ground of the tile view. 11 pictures (rocks 1-3, flowers 1-3, stump,
standing stones, dead tree, ruins 1-2) x 3 sizes, 66,626 bytes, fetched when a tile first asks for one. `?decor=0`
turns it off. The crystal, campfire, fountain and beast-camp props are rendered but NOT drawn: they could be read as
ore, an encampment or a reward (owner questions Q-TV-2, Q-TV-6).

## Recipe

```sh
cd docs/frontier/art/tile-variety/_src
# decor (Metal hung headless on the 2026-12-08 Mac: use the CPU device; about 1 minute)
PROPS_CPU=1 PROPS_SCALE=1.5 PROPS_OUT=../_out blender -b --factory-startup --python props3d.py -- 64 rocks,flowers,stump,stones,deadtree,ruins
PROPS_OUT=../_out ./export-decor.sh
# every prop for a look (contact sheet), at the default scale
PROPS_CPU=1 PROPS_OUT=../_out/all blender -b --factory-startup --python props3d.py -- 32
# a biome (about 6 minutes on the CPU at 40 samples)
BIOME=desert BIOME_OUT=../_out/desert blender -b --factory-startup --python biome_a.py -- tiles all 3 40
```

`render_a.py` writes master_4x / @2x / @1x PNG only; the shipped terrain also has @0.5x WebP, made by an export step that is
not in the repository. `biome_a.py` does not swap the colours `common.build` hard-codes (water, the hills' grass clumps,
bark, the tile's earth wall), nor the client's code-drawn relief (`map/relief.mjs GROUND_PALETTE`) and fields
(`map/landuse.mjs`).
