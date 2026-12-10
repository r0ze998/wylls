# Terrain looks (tile-art, 2026-12-08)

More pictures of the same six kinds of land. **Visual only**: no rule, number or terrain type changes; the rules module still generates grassland, plains, forest, hills, mountain and water, and the page chooses which picture of its kind a tile wears from the tile's world coordinates alone (`permutation-server/web/frontier/map/tilelook.mjs`).

| What | Sprites (`permutation-server/web/frontier/art/looks/@0.5x`, `@1x`, `@2x`) | Count |
|---|---|---:|
| Temperate variants 4–6 (the first art has 1–3) | `<grassland\|plains\|hills\|water>_<4..6>.webp` | 12 |
| Sand, snow, ash, mist and swamp biomes, variants 1–3 | `<sand\|snow\|ash\|mist\|swamp>_<grassland\|plains\|hills\|water>_<1..3>.webp` | 60 |

Each sprite is one tile cell, the same as `art/terrain` (88 × 104 px at `@1x`, hex centre at (44, 62)), rendered with what lies low on the tile painted in (one pass, like `art/terrain`). 216 files, about 0.93 MB in all; a page fetches only the ones it draws.

What each kind keeps in every look, so the six kinds stay readable. On grassland every biome carries two or three LARGE pieces off the tile's middle (owner 2026-12-08 18:30: the variety must read at the map's ordinary zoom):

| Kind | Temperate 4 / 5 / 6 | Sand | Snow | Ash | Mist | Swamp |
|---|---|---|---|---|---|---|
| grassland | flower meadow / stony turf / a pond | sand with palms and cacti | snow with large snowy firs | ash with lava pools and dead trees | violet moss with large crystal clusters | bog pools, tall reeds, dead trees |
| plains | tall straw / dry ground / poppies | dunes (variant 2: a dry cracked pan) | a snowfield with straw | basalt plates over fire | old slabs with a cold light in the seams | a mire: mud flats and standing water |
| hills | one broad down / a ridge / knolls | sandstone mounds | snowy mounds with grey stone | dark mounds with fissures | violet mounds with crystals | mossy mounds |
| water | lily pads / a swell / a shoal | turquoise | pale blue with floes | dark slate | deep violet-blue with crystals | murky green with pads and reeds |
| forest, mountain | (drawn by code, `map/relief.mjs`, on grassland's and the hills' ground) | recoloured by `tilelook.mjs tint`: olive trees, sandstone | frosted trees, white stone | ember trees, a crater's fire on the cap | teal trees, a cold light on the cap | dark mossy trees, mossy stone |

River tiles, a site's clearing and the old baked mountain and forest art (`?relief=0`) have no baked look: on a biome's land `tint` recolours the first art once per sprite.

## Expansion (2026-12-08 20:10)

32 more sprites a size (104 in all, 312 files, about 1.4 MB):

| What | Sprites |
|---|---|
| Temperate variants 7–8 of the three commonest kinds | `grassland_7` (a great tree), `grassland_8` (heather), `plains_7` (sunflowers), `plains_8` (a lone tree), `hills_7` (a crag), `hills_8` (hills in flower) |
| The coast: temperate grassland and plains that touch water wear a beach (sand, the kind's green in islands, a boat drawn up, palms, driftwood and shells) | `coast_<grassland\|plains>_<1..3>` |
| Variants 4–5 of every biome's grassland and plains | `<biome>_<grassland\|plains>_<4..5>`: an oasis / red rock stacks; a frozen pond / snowed boulders; a lake of fire / a stand of dead trees; one giant spire / a ring of glowing caps; a wide pool with pads / drowned trees with lights |

How many pictures a kind has is `PICTURES` in `map/tilelook.mjs` (the test checks the folder against it). River crossings have no look. `map/sprites.mjs model()` marks rivers from `rivers` (empty in M1), the `?rivers=1` preview, and since #631 the demo's one fixed river (`DEMO_RIVER` in `permutation-gateway/demo/src/tilesea-start.mjs`, 8 land tiles chosen clear of every site, camp and castle); there is no ford or bridge art for any of them. On a biome's land the preview's river tiles are recoloured.

## Colour rule

The mist ground and the fields keep ΔE76 ≥ 15 from all nation colours (`palette.mjs` FILL / DARK / LAND) under normal vision, protanopia and deuteranopia; the other biomes' grounds (snow and the rest) are not held to it (owner, 2026-12-09 10:36). Props on a tile follow their own rule (main colour ≥ 20, normal vision only). The rule, the tests that hold it and what is not checked yet: [TILE-PROPS.md, Colour rule](../../TILE-PROPS.md#colour-rule). New art: pick the colours against that rule before rendering.

## Rebuild

```bash
cd docs/frontier/art/tiles2/_src
TILES2_CPU=1 TILES2_MASTER=2 blender -b --factory-startup --python tiles2.py -- 128     # PNG into ../_out (TILES2_OUT)
./export.sh                                                                              # WebP into art/looks
```

Blender 5.2, Cycles, the tiles' own camera, sun, world light and grade (`../../units/_src/common.py`, `render_a.py`: the tile pipeline's helpers). The shipped set was rendered on the CPU with `TILES2_MASTER=2` (the `@2x` size rendered directly, `@1x` and `@0.5x` box-downsampled: what the path tiles of `../paths` were exported with), 128 samples, about 5 s a tile; the default `TILES2_MASTER=4` is the first tiles' 4× master. `tiles2.py -- 128 sand` renders one look's variants 1–3 (`sand2`: its 4–5; `temperate`, `temperate2`, `coast`: those sets), `-- 128 ash_plains_1,hills_5` single tiles.

## Where it shows

The walletless demo (`permutation-gateway/demo/src/tilelook-start.mjs`, part of the lazy chunk `pathfx-lazy.mjs`; not in the first-load script). `?tileart=off` shows the first art alone. Other pages draw the first art until they hand a look to `map/sprites.mjs setTileLook` themselves.
