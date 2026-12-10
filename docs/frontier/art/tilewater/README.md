# Water looks (tile-water, 2026-12-08)

More pictures of the ONE kind of land the rules call water, what floats on it, and three small effects. **Visual only**: no rule, number or terrain type changes (water is as passable, as workable and as fishable as before — not at all differently). Walletless demo only (`permutation-gateway/demo/src/tilewater-start.mjs` starts it from the lazy chunk); local play and the devnet page keep their water. `?tilewater=off` (or `?tiles=off`) shows the water as before.

Owner request: inbox `2026-12-08-2332-r0ze-more-water-tiles.md` 「水のタイルのバリエーションがもうちょい欲しい」.

## What a water tile wears (`permutation-server/web/frontier/map/tilewater.mjs`)

Chosen from the tile's world coordinates and the kinds of land round it — the shared `tileHash(q, r, salt)` contract, salts 600..699; no state, no clock.

| Where | Look | Sprites (`web/frontier/art/water/@0.5x`, `@1x`, `@2x`) |
|---|---|---|
| open water, 2 or more tiles from land | deep: navy, a long swell; whitecaps | `deep_1..2` |
| the shore of a sea (a body of 4 tiles or more) | a reef (coral flats in turquoise) or a shoal (sand bars) | `reef_1..2`, `shoal_1..2` |
| a lake (a body of 2..3 tiles) | clear blue: calm / reeds along a shore / an islet; a quarter of the tiles a shoal | `lake_1..3`, `shoal_1..2` |
| a pond (one tile) | green-teal: lilies / reeds and stepping stones | `pond_1..2` |
| a river's mouth; and 35 % of lake tiles with hills or mountain on two sides (a brook's fan) | a delta: bars of silt fanning out, a pale plume | `delta_1..2` |
| snow biome | pack ice / a berg on its floe / a sheet with leads | `snow_ice_1..3` |
| ash biome | rafts of ash and pumice / black rocks and fire seen under dark water (dim: the owner's lava − 30 %) | `ash_water_1..2` |
| swamp biome | a skin of duckweed / drowned trunks, pads, weed | `swamp_pool_1..2` |
| mist biome | a pale grey-teal lake: bands of mist / pale stones and sedge | `mist_lake_1..2` |
| sand biome | a turquoise lagoon: a ring of sand / a sand spit with a palm | `sand_lagoon_1..2` |

- A share of the water keeps the pictures it had on tiles-all (`water_4..6`, `coast_water_1..3`, `<biome>_water_1..3`): 25 % of ponds and biome water, 20 % of lakes and sea shores. So the new looks add to the old ones.
- A lake is ONE water: its biome and whether it keeps its old pictures are its anchor tile's (the least by q, then r), so no seam runs through a lake where two climates meet. A sea's tiles each have their own. The anchor's climate is read from its coordinates alone (`map/sprites.mjs` `waterOf` asks the look by place, never the tiles the picture happens to hold — verify-pr629 F-1), so a lake across a province border looks the same from every camera, and its seen half wears the climate of an anchor still under cloud (Q-VPR629-1 (a), open with the owner). The viewer's home rule (home province / within two tiles of an own village: temperate) is each tile's own.
- The viewer's home province is temperate (tile-art's rule, Q-VPR608-1 (b)); the water follows the look's biome.
- The coast's painter (`map/groundblend.mjs`) lays each body under a thin sheet (alpha 0.16) of its OWN tiles' mean water colour (`WATER_COLOUR`), instead of tiles-all's 0.5 sheet of one colour a picture — floes, sand bars and pads show through, and an ice lake beside a lagoon each keep their water. With `?tilewater=off` the coast is painted exactly as before.
- On the demo's fixed map every water tile inside the open provinces touches land and no body has more than 3 tiles (60 water tiles in 30 bodies, 19 provinces), so `deep` and `reef` are not seen there. Since #631 (demo-sea, `permutation-gateway/demo/src/tilesea-start.mjs`) the demo also draws a sea in the first ring that is not open and one river of 8 tiles in province (0, 2) (`DEMO_RIVER`) that ends in a `delta`; the sea's shore is where `deep`, `reef` and `shoal` are seen. `?tilesea=off` takes the sea and the river away again.

## Mist lake colours

The owner's grey-teal (2026-12-08 22:11). Every colour laid on a mist lake is inside the band `#7ba39e .. #9fbcb8`: CIELAB dE76 ≥ 18.4 from every nation colour (`palette.mjs` FILL / DARK / LAND) under normal vision, protanopia and deuteranopia (Machado 2009). Lighter runs into Ember's near-white fill (`#c8d4d4` is 10.3 away, `#eef8f6` 4.5), darker into Ember's dark and land colours (`#5f948c` 13.1, `#3a6862` 2.2) — so no white mist bank and no dark-footed crystal. `permutation-gateway/test/web-frontier-tile-water.test.mjs` recomputes the palette; the rendered pixels (shading, cast shadows) were measured once: `mist_lake_1` 98.9 % of the top face ≥ 18.4 (min 14.3), `mist_lake_2` 93.7 % (the stones' and sedge's cast shadows).

The mist lake is ground under the owner colour rule (ground ΔE76 ≥ 15 for every eye; this lake keeps the stricter 18.4). The on-water props below are props: ΔE76 ≥ 20 from the six nation colours under normal vision, colour-blind separation not required, and held for each prop's main colour only (whites, flames and accents are exempt). The seven on-water props' main colours are in the table of [TILE-PROPS.md, Colour rule](../../TILE-PROPS.md#colour-rule), which the test checks.

## On-water props (`art/water/p_*`)

`p_boat` (a small fishing boat: cream sail, moss stripe), `p_buoy` (amber and cream, a lamp), `p_cattails`, `p_rocks` (wet rocks, foam, two gulls), `p_driftwood`, `p_lotus`, `p_swans`. No nation's colour on cloth or paint. 34 % of the water tiles that carry no prop of tile-props' own get one: ponds lotus / cattails / swans; lakes cattails / swans / boat / driftwood / rocks; shores boat / rocks / buoy / driftwood; open water buoy / boat; swamp cattails / lotus / driftwood; sand boat / cattails / rocks; mist swans / rocks; ash rocks; snow none (the floes are in the picture). They are props: drawn by tile-props' picker, roster and rules (`map/sprites.mjs` `tpShown` / `tpFree`) — never under a host, an arrival, a pin of the page (castles, work sites, camps, travelers), the selection, or on a tile with a site, road, river, relic, waystone, path art or camp; `?tileprops=off` hides them too. A tile under a prop wears a quiet picture (`lake_1`, or its old one).

## Effects (`map/tilefx.mjs`, kinds `fish`, `shimmer`, `blink`)

Fish (two dark shapes circling under the surface, a ring when one rises) on 30 % of fish-bearing water without a prop; glints (short bright dashes) on half of deep / lake / reef / lagoon tiles; a buoy's lamp. Tile-fx's rules hold: only with Effects on, only tiles in view and in sight (not cloud, not unopened or distant fog, surveyed to the full), not on a hidden page or at the far view, inside its frame budget. Reduced motion: no fish, no glints, the lamp a steady low light. `?tilefx=off`: none.

## Rendering

Blender 5.2, the repo pipeline: `_src/tilewater.py` imports the looks' generator (`../tiles2/_src/tiles2.py`) and `_src/waterprops.py` the props' (`../tileprops/_src/tileprops3d.py`) unchanged — the same camera, sun, world light, materials, grade and cell (88 × 104 px at `@1x`, anchor (44, 62)).

```sh
cd docs/frontier/art/tilewater/_src
TILES2_CPU=1 TILES2_MASTER=2 blender -b --factory-startup --python tilewater.py -- 128        # 24 grounds, about 10 s
TILEPROPS_CPU=1 TILEPROPS_MASTER=2 blender -b --factory-startup --python waterprops.py -- 48  # 7 props; prints their boxes
./export.sh                                                                                   # WebP into web/frontier/art/water
```

`[only]` after the samples renders some: a name (`lake_2`) or a kind (`mist_lake`). The props' opaque boxes (`_out_props/boxes.json`) go into `WATER_PROPS` of `map/tilewater.mjs`. Remove the `__pycache__` folders Blender leaves in the `_src` folders. 31 sprites a size, 93 files, 154 KiB.

## Comparables

Depth classes and features on water: Civilization VI (Coast and Lake / Ocean, Reef and Ice as features: https://www.civilopedia.net/gathering-storm/features/terrain_coast , https://www.civilopedia.net/gathering-storm/features/feature_reef), Old World (Coast / Ocean / Lake heights: https://alcaras.github.io/owreference/terrain), Freeciv (lake / coast / deep floor in the tilespec: https://raw.githubusercontent.com/freeciv/freeciv/main/data/amplio2.tilespec). Overlays and animation: Battle for Wesnoth (deep `Wo`, shallow `Ww`, reef `Wwr`, ford `Wwf`, swamp, ice; gray and tropical tint overlays; ocean 21 and shallow 17 animation frames at 125 ms: https://wiki.wesnoth.org/TerrainCodeTableWML , https://raw.githubusercontent.com/wesnoth/wesnoth/master/data/core/terrain-graphics.cfg). Layered tiles and edge sprites: Unciv (https://yairm210.github.io/Unciv/Modders/Creating-a-custom-tileset/). Chosen here: variant sprites by place (depth, body size, biome) + hash-placed decals through the existing props + stateless code effects gated by the Effects setting; no flipbook (17–21 frames a base would be megabytes of sprites and a redraw of the ground bitmap every frame).
