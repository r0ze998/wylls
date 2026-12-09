# On-tile props (tile-props)

Owner r0ze, 2026-12-08: 「タイルのバリエーションもっと多い方がいいわ」 (16:08), 「タイルに乗っかるのもバリエーションあってもいいね」
(16:13), and on a first contact sheet 「小さいしあんまかわりばえしないね」 (18:30: props must read at the normal map zoom —
half to two thirds of a hex, a strong silhouette, a bold colour per kind, not many small grey-brown clusters).

This is the **decoration** half of that: what stands on a tile. It changes no rule, number, terrain type, reward or
site, and nothing of it can be clicked. New terrain looks and biomes are the sibling work (tile-art); anything that
would touch a rule is a Q-TV question of the tile-variety proposal.

## What a player sees

| Kind | Sprites | Where |
|---|---|---|
| Great trees and groves | `tree_oak`, `tree_maple`, `tree_ginkgo`, `tree_blossom`, `tree_birch`, `tree_poplar`, `tree_pine`, `tree_dead` | one great tree or a grove of three on grassland, plains, hills |
| Species in a wood | the same eight | every forest: about a third of its trees are another species, the same one or two over a region of about four tiles; the rest stay the code-drawn firs and crowns |
| Crystals | `crystal_blue`, `crystal_violet`, `crystal_amber` | hills mostly; a few on grassland, plains, in woods |
| Ruins and stones | `ruin_arch`, `ruin_tower`, `ruin_temple`, `monolith` (lit runes), `stones` (a ring of standing stones) | grassland, plains, hills, woods |
| Camps (nobody's) | `camp` (a striped pavilion, two tents, a fire, a green-and-cream banner: no nation flies green), `campfire`, `beastden` | grassland, plains, hills, woods |
| Water and fire | `fountain`, `vent` (only beside a mountain) | grassland; hills |
| Rocks | `boulders`, `crag` | grassland, plains, hills |
| Growth | `mushrooms`, `berries` | grassland, plains, woods |
| Meadows (flat) | `meadow_red`, `meadow_blue`, `meadow_gold`, `meadow_violet` | grassland, plains, hills |
| Water | `lilies` (flat; inland water), `reef` (off a shore) | water beside land |
| The biomes' own | sand: `cactus`, `palms` (an oasis) · snow: `snowpines` (and the blue crystal as ice) · ash: `obsidian`, `vent` anywhere · mist: `glowshrooms` (and violet crystal) | where tile-art's `biomeAt(q, r)` says so (see below) |

70 sprites × 3 sizes (`art/tileprops/@{0.5x,1x,2x}`, 585 KiB on disk; 36 of the first set, 17 of the expansion below, and 17 big props of tile-art-3 (#621) that tiles-all wired into `TILE_PROPS`, `map/tileprops-scatter.mjs`). A mountain carries none (its own art fills
the tile); open water carries none.

**Expansion 20:10** (owner 19:59 「タイル、上のデザイン、演出。増やしていこう」): 17 more, each big and of its own colour —
`statue` (a green-bronze colossus), `windmill`, `obelisk`, `aqueduct`, `totem`, `dragonbones`, `geode`, `waterfall`,
`hotspring`, `bazaar` (market stalls under a green-and-gold banner), `shroomring` (a ring of pale-blue mushrooms — violet until fix-0730-tiles),
`sunflowers`, `pumpkins`, `bamboo`, and for the biomes and the coast `icespires` (snow), `lavaarch` (ash), `shipwreck`
(water off a shore). Sand also takes the obelisk, the dragon bones, the bazaar and the statue; snow the hot spring and
the totem; ash the dragon bones and the hot spring; mist the mushroom ring, the geode, the bamboo and the statue.
Density and every readability rule are unchanged: the new kinds share the same landmark tiles.

**Off the nation hues (fix-0730-tiles, owner 2026-12-09 07:30 Q-LPT-3 (b)).** The fairy ring is pale blue (it was Dunmar's
purple), the big mushrooms brown and cream (they were Aster's red), the maple accent olive-gold and the ash land's leaves
(tilelook `PALETTE.ash.leaf`) charred umber to ash-khaki (they were Fjordal's orange): each colour dE76 ≥ 20 from all six
nation colours. A ring-shaped prop (`shroomring`, `henge`, `stones`: the shape of a flag castle's ring of flags) is not
drawn within 1 tile of a castle or village (map/tileprops.mjs `ringPropClear`, at least 2 tiles away).

**Size (the owner's bar, 18:30).** Every standing prop is modelled to fill half to two thirds of its hex (the test
holds each sprite's opaque box at 55 px of the cell's 88 wide or 50 of its 104 high, or more), each kind with a
silhouette and a saturated colour of its own: nothing is a small grey-brown cluster.

**Biomes.** `tilePropsFor(q, r, terrain, nb, biome)` takes tile-art's look of the land (`'temperate' | 'sand' | 'snow' |
'ash' | 'mist'`); `setTilePropsBiome(fn)` gives the painter tile-art's `biomeAt`. Until tile-art's work is merged
nobody calls it and every tile is 'temperate'. `?propsbiome=sand|snow|ash|mist` shows one biome's set everywhere (a
preview for pictures: the ground is not recoloured by it).

## Colour rule

Owner r0ze, 2026-12-09 10:06 (Q-VPR643-1 (a)):

> Map props (decoration on tiles) must be at least ΔE76 20 from each of the six nation colours under normal vision; colour-blind (protan/deutan) separation is NOT required for props. Ground looks, mist and fields keep ΔE ≥ 15 from all nation colours including protan/deutan simulation.

ΔE76 is the CIELAB distance (sRGB, D65). The six nation colours are `palette.mjs` `NATION_FILL` (`#cc303b` Aster,
`#31bedb` Borealis, `#eac21b` Cinder, `#a34cd8` Dunmar, `#edeee7` Ember, `#f19232` Fjordal); "all nation colours" for
the ground is `NATION_FILL`, `NATION_DARK` and `NATION_LAND`. Colour-blind simulation is Machado 2009 (protanopia,
deuteranopia, severity 1). Why two rules: land a nation holds is shown by washing the ground in its colour, so the
ground must stay apart for every eye; a prop is a small picture on the tile and shows nobody's ownership, so it only
has to not look like a nation's mark to normal vision.

| Rule | What is held to it | Test (`permutation-gateway/test/`) |
|---|---|---|
| Props: ΔE76 ≥ 20, normal vision, six nation colours | The two numbers themselves (a prop at ΔE 19 fails, at 20 passes; a colour that is only apart for normal vision passes as a prop and fails as ground). The colours the rule has been applied to: the fairy ring's caps, the big mushrooms, the maple accent's crown (`tileprops3d.py`) and the ash land's leaves (`tilelook.mjs` `PALETTE.ash.leaf`) | `web-frontier-prop-colour-rule.test.mjs` |
| The same, for the new colours of fix-0730-tiles | The six new source colours and the ash leaves are ≥ 20; the old purple, red and orange are gone | `web-frontier-fix-0730-tiles.test.mjs` (arrives with #643) |
| Ground: ΔE76 ≥ 15, all nation colours, normal + protanopia + deuteranopia | The mist ground: `PALETTE.mist.ground` and the mist sprites' purples as `gradePixel` regrades them | `web-frontier-tiles-all.test.mjs` (Q-VPR608-2 (b)) |
| Ground (stricter, its own number): ΔE76 ≥ 18.4, the same colours and visions | The mist lake's water colours | `web-frontier-tile-water.test.mjs` |
| Fields: ΔE76 ≥ 15, the same colours and visions | Every colour a mist or ash field sprite can hold | `web-frontier-tile-fields-biome.test.mjs` (arrives with #625) |

What is **not** held yet (2026-12-09, measured on main; open with the owner as Q-DPR-1 and Q-DPR-2):

- The prop rule is checked for the four colour sets above, not for every colour of every prop. Of the 194 colours in
  `tileprops3d.py`, 63 are under ΔE 20 from a nation colour in the source: the whites and creams (snow, bone, sails,
  pale stone, flower heads: Ember's `#edeee7` is near white), the flames and lamps (Fjordal's orange, Cinder's yellow),
  yellow flowers and gold, some cyan glows and waters (Borealis), the violet crystal and red meadow. Until #643 lands,
  main's fairy ring, big mushrooms, maple accent and ash leaves are still the old purple, red and orange (the test
  names those six values and lets nothing else in).
- A source colour is not the drawn pixel (Cycles shades it, and `tilelook.mjs tint` recolours trees and rocks on a
  biome's land); no test measures a prop's rendered pixels.
- The ground rule is checked for mist only (and, with #625, mist and ash fields). The other biomes' ground ramps are
  not checked; snow's ground (`#e2eaf0`, `#f8fbfc`) is near Ember's fill.

## Where a prop is not drawn (readability)

- Never on a tile that carries something of its own: a village or any site, a road, a river, a relic, a waystone,
  a win path's art, a bandit camp, a Seat's land.
- Only on surveyed land of the tile view: none on the chart (terrain not known), none in the far bitmaps.
- Not on a building plot or on worked fields.
- What stands is hidden under a host (and an arriving one), under the page's markers (flag castles, great-work sites,
  the unexplored marker, camps, travelers), on the selected tile, and on the six tiles round the viewer's own village
  (its picture, standard, character and hosts spill onto them). Flat meadows stay: they lie under everything.
- Land out of sight (surveyed, muted) shows its props muted like every other sprite.
- No animation: the Effects and reduced-motion settings have nothing to stop.
- `?tileprops=off` shows the map without them (and fetches none of the art).

## How a tile is chosen: approaches compared

The picture must be the same for every player and cost nothing to store, so every option is a pure function of the
tile's position.

| Approach | Used by | How it works | For us |
|---|---|---|---|
| A. Rule matching with a location hash | Battle for Wesnoth `[terrain_graphics]` ([wiki](https://wiki.wesnoth.org/TerrainGraphicsWML), [terrain-graphics.cfg](https://github.com/wesnoth/wesnoth/blob/master/data/core/terrain-graphics.cfg), [builder.cpp](https://raw.githubusercontent.com/wesnoth/wesnoth/master/src/terrain/builder.cpp); GPL-2.0) | Rules match a pattern of tiles; `probability` is tested against `get_noise(loc, rule hash) % 100`, the variant is picked from the same noise; `set_flag` / `no_flag` let one rule block another on the same hex; depth by `layer` and `base`. | The most expressive, and the only one with an exclusion mechanism, but a rule language is far more than 29 props need. Taken: hash of location, exclusion between big pieces, depth by the foot's y. |
| B. Numbered variants by tile index | Freeciv tilesets ([README.graphics](https://raw.githubusercontent.com/freeciv/freeciv/main/doc/README.graphics), [tilespec.c](https://raw.githubusercontent.com/freeciv/freeciv/main/client/tilespec.c); GPL-2.0) and Unciv ([tileset docs](https://yairm210.github.io/Unciv/Modders/Creating-a-custom-tileset/), [TileLayerTerrain.kt](https://raw.githubusercontent.com/yairm210/Unciv/master/core/src/com/unciv/ui/components/tilegroups/layers/TileLayerTerrain.kt); MPL-2.0) | `t.<terrain>1`, `2`, … — Freeciv picks `fc_randomly(tile_index % 32000, count)` ("pseudo-random reproducible"); Unciv seeds `Random(position.hashCode() + name.hashCode())`. One whole-tile picture per variant. | This is what the map already had (`artVariant(q, r)`: three baked variants a terrain). Cheap, but a tile is one of N pictures: samey after a screen. Kept for the base; not enough for props. |
| C. Poisson-disc scatter of points | Bridson 2007 ([paper](https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph07-poissondisk.pdf)), [kchapelier/poisson-disk-sampling](https://github.com/kchapelier/poisson-disk-sampling) (MIT), Red Blob Games [point sets](https://www.redblobgames.com/x/1830-jittered-grid/) | Points no nearer than r to each other, in free space; no clumps. | Right spacing, but it places points in a continuous plane with global state: a tile's content would depend on its whole neighbourhood's generation order, and a big prop must sit on ONE tile (hidden as a whole under a unit). |
| **D. Random priorities on the lattice (chosen)** | the random-priority rule for independent sets ([Maximal independent set](https://en.wikipedia.org/wiki/Maximal_independent_set)) | A tile is a landmark candidate when its hash is larger than its six neighbours'. One round: no two candidates adjacent, about 1/7 of the tiles, each tile decided from seven hashes. | Poisson-disc spacing with A/B's statelessness. Landmarks never touch; density is tuned per terrain by keeping a share of the candidates. |

On size and boldness: the Civilization VI art direction note (["Making Civilization VI both playable and
beautiful"](https://www.gamedeveloper.com/art/making-i-civilization-vi-i-both-playable-and-beautiful)) — players pull
the camera far out, so bold forms and distinct silhouettes carry the map, not fine detail — is the owner's own point
at 18:30, and the Realms Frontier video the owner shared gets its variety from big props on flat hexes.

### The scatter (`map/tileprops-scatter.mjs`)

- `tileHash(q, r, salt)`: **the tile workers' shared hash** (tile-art's contract, inbox 2026-12-08-1850: each worker
  keeps its own copy of the same formula; the test holds this copy to it). Salts: tile-art 1–5, **tile-props 100–199**
  (`TILE_PROP_SALT`, 100–112 used), tile-edges 200–219. Base variants keep `artVariant(q, r)`.
- landmark: `landmarkSpot(q, r)` (rule D) and the terrain's share (`TILE_PROP_MIX[terrain].landmark`); the kind by
  weight; a fire vent only beside a mountain; lilies on inland water, sea stacks off a shore.
- else a tree (one great tree, or a grove of three), else a meadow, each by its own hash and the terrain's chance.
- a wood: `woodSpecies(q, r, i)` — the region's (4 × 4 tiles) first and second species take 30 % and 12 % of the
  trees, 3 % are a cherry or a dead tree.
- Measured over 6,400 tiles a terrain (the test): a standing prop on 18–34 % of open tiles, half or more of every
  open terrain's tiles carry nothing new, 12 or more kinds a terrain.

## The art pipeline

`docs/frontier/art/tileprops/_src/tileprops3d.py` — the tiles' own Blender pipeline (style A): it imports the tile
helpers (`docs/frontier/art/units/_src/common.py`, `render_a.py`: the map camera, the sun, the world light, the
materials, the grade) and the win-path kit (`docs/frontier/art/paths/_src/paths3d.py`), and adds two materials (a
crystal that carries its own light, a soft glow). One sprite a tile cell (88 × 104 px at @1x, anchor (44, 62)), a
shadow catcher for the contact shadow.

```sh
cd docs/frontier/art/tileprops/_src
TILEPROPS_CPU=1 TILEPROPS_MASTER=2 blender -b --factory-startup --python tileprops3d.py -- 48          # all (≈ 2 min)
TILEPROPS_CPU=1 TILEPROPS_MASTER=2 blender -b --factory-startup --python tileprops3d.py -- 48 vent,tree  # some
./export.sh        # WebP (cwebp -q 80) into permutation-server/web/frontier/art/tileprops; prints every sprite's opaque box
```

A new prop: a builder function and a line in `jobs()` (and its size in `SCALE`), its id and box in `TILE_PROPS`
(the box is printed by `export.sh`), a terrain's or a biome's roster (`TILE_PROP_MIX`, `TILE_PROP_BIOME`), and the
count in `test/web-frontier-tile-props.test.mjs`. The painter copies only a sprite's opaque box: a wood's trees are
many and are drawn on every moving frame (whole cells cost a phone 9 fps of 47; boxes cost about 1).

## The code

- `web/frontier/map/tileprops.mjs` — the painter's hook (no import; a few hundred bytes of the first-load script).
  `setTileProps(pick, {selected, props})`, `setTilePropsBiome(fn)`, `setTilePropsBlocked(keys)`, `tilePropsNow()`.
- `web/frontier/map/tileprops-scatter.mjs` — the roster and the scatter (no import: it cannot read a rule or the world).
- `web/frontier/map/sprites.mjs` — the model gives each free tile its props; flat ones are drawn with the tile's still
  ground (in the province's ground bitmap, whose key carries the picker's version), standing ones in the props pass,
  a wood's species in place of the code-drawn tree (which stays while the sprite is on its way).
- `permutation-gateway/demo/src/tileprops-hud.mjs` — the demo's start, in the lazy chunk (`pathfx-lazy.mjs`); feeds the
  page's marker tiles as blocked. **Only the walletless demo starts the props**; every other page draws as before.

## Checks

- `permutation-gateway/test/web-frontier-tile-props.test.mjs` (10 tests).
- `permutation-gateway/demo/tile-props-check.mjs` — the built demo with the props on and with `?tileprops=off`:
  pictures, frame rates, every sprite loads, no error, the world's summary the same both ways.

## Readability against the references

- Realms Frontier (the season-1 video the owner shared, inbox 2026-12-08-1612): flat hexes whose variety is big 3D
  props — trees, glowing crystals, rocks, camp fires — and POI tiles (ruin arenas, beast camps, fountains). The same
  families are here, as decoration.
- Civilization VI (art direction note linked above): bold forms and distinct silhouettes because the camera is far
  out. Here each kind has one silhouette and one dominant colour (cyan / violet / amber crystal, red-and-cream
  pavilion, pink cherry, gold ginkgo, black-and-orange vent), and no two landmarks touch.
- The Battle of Polytopia: one big, saturated object a tile (a forest, a mountain, a ruin, a fruit bush) on a calm
  ground, so a unit on the tile still reads. Here: one landmark a tile at most, half of the open tiles left calm, and a
  tile's prop gives way to a unit, a building, a marker or the selection.

## Related work and what is open

- Draft PR #603 (tile-variety "decor": 11 small sprites on the still ground, `?decor=0`) covers the same ask with
  subtle pieces (stumps, flowers, rocks, small ruins). The owner's 18:30 note asked for the opposite; this work is the
  bold version and covers #603's kinds (flowers → meadows, rocks → boulders / crag, ruins, the dead tree).
  Recommendation: close #603 in favour of this one (both drawn together would crowd the tile).
- Q-TP-1 (owner): the camp, the camp fire and the beast's den are decoration, but a player may read them as a place
  to visit (tile-variety's Q-TV-2 / Q-TV-6 raise the same). Built: ON, with the real bandit camp told apart by its
  marker and shield, no nation's colour on the banner, and the guide's §5b saying so. Alternative: leave those three
  out of the rosters (one line each in `TILE_PROP_MIX`).
- Q-TP-2 (owner): only the walletless demo starts the props. The live page (devnet) draws as before until asked.
- When tile-art's biomes are merged: one line in `demo/src/tileprops-hud.mjs` — `setTilePropsBiome(biomeAt)` with its
  `biomeAt` from `map/tilelook.mjs`.
