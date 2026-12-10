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
| Crystal country (flat) | `outcrop_emerald`, `outcrop_rose`, `outcrop_smoke` — low crystals breaking through bedrock, lying with the ground | open land inside a rare patch of crystal country (`crystalFieldAt`, see below) |
| Exploration marks (nobody's) | `cairn` (piled stones, a pale rag), `menhir` (one grey standing stone, lichen, a cut spiral — no glow), `stakes` (plain wooden survey stakes, a cord, a surveyor's tripod: no nation colour — a nation's own stakes are the win-path art `survey_<n>`) | grassland, plains, hills; cairn on snow, menhir in the mist and the swamp, stakes on sand |
| The biomes' own | sand: `cactus`, `palms` (an oasis) · snow: `snowpines` (and the blue crystal as ice) · ash: `obsidian`, `vent` anywhere · mist: `glowshrooms` (and violet crystal) | where tile-art's `biomeAt(q, r)` says so (see below) |

76 sprites × 3 sizes (`art/tileprops/@{0.5x,1x,2x}`; 36 of the first set, 17 of the expansion below, 17 big props of tile-art-3 (#621) that tiles-all wired into `TILE_PROPS`, `map/tileprops-scatter.mjs`, and 6 of tile-variety-6: three flat crystal outcrops and three exploration marks). A mountain carries none (its own art fills
the tile); open water carries none.

**Expansion 20:10** (owner 19:59 「タイル、上のデザイン、演出。増やしていこう」): 17 more, each big and of its own colour —
`statue` (a green-bronze colossus), `windmill`, `obelisk`, `aqueduct`, `totem`, `dragonbones`, `geode`, `waterfall`,
`hotspring`, `bazaar` (market stalls under a green-and-gold banner), `shroomring` (a ring of pale-blue mushrooms — violet until fix-0730-tiles),
`sunflowers`, `pumpkins`, `bamboo`, and for the biomes and the coast `icespires` (snow), `lavaarch` (ash), `shipwreck`
(water off a shore). Sand also takes the obelisk, the dragon bones, the bazaar and the statue; snow the hot spring and
the totem; ash the dragon bones and the hot spring; mist the mushroom ring, the geode, the bamboo and the statue.
Density and every readability rule are unchanged: the new kinds share the same landmark tiles.

**tile-variety-6 (2026-12-10, owner 19:59 「増やしていこう」; reports/tile-variety.md rows still open).** Six more props
and 24 coast grounds:
- **Crystal country** (Q-TV-11 ★: visual only, the card keeps the land's own name): `crystalFieldAt(q, r)` — a jittered
  grid of 5-tile cells (each cell's seed point moved by its own hash; a tile belongs to the nearest seed, so a patch has
  organic edges; salts 132–134 chosen so the demo's fixed map shows five outcrops in two colours on the land a
  new player has surveyed), 14 % of the cells are crystal country of one colour (emerald, rose or smoky quartz). Inside, 55 % of the open
  tiles (grassland, plains, hills) that carry no landmark lie under an outcrop instead of a tree or a meadow. About 13 %
  of the map is crystal country; an outcrop is on about 6 % of open tiles. Outcrops are **flat** props: drawn into the
  province's still ground bitmap (no per-frame cost), under units, marks, camps and the selection; not on land below
  survey level L2 (as every prop).
  The three outcrops (`outcrop_emerald`, `outcrop_rose`, `outcrop_smoke`) are made by
  `docs/frontier/art/tilevariety6/_src/outcrops6.py`: the landmark crystals' Blender sprites recoloured and composited
  small, so they keep the props' light and grade (`props6.py` also has a from-scratch `outcrop` builder, not used).
- **Exploration marks** (`props6.py`, Blender, built on `tileprops3d.py` unchanged): `cairn`, `menhir`, `stakes` share
  the landmark tiles (density unchanged).
- **Biome beaches** (`coast6.py`, built on `tiles2.py` and tile-art-3's beach builder): `<biome>_coast_<grassland|plains>_<2|3>`
  and the biome's own coast hills `<biome>_coast_hills_<1|2>` for sand, snow, ash and swamp in `art/looks`
  (`map/tilelook.mjs PICTURES.biomeCoast` = 3 / 3 / 2). The mist keeps its own shore, as before.
- The **explorer's lighthouse** of the exploration win path (`v_exp_lighthouse`, map/pathtiles-variety.mjs) now stands
  only on a tile with water beside it, as the harbour does; inland the path shows its other looks.

**Off the nation hues (fix-0730-tiles, owner 2026-12-09 07:30 Q-LPT-3 (b)).** The fairy ring is pale blue (it was Dunmar's
purple), the big mushrooms brown and cream (they were Aster's red), the maple accent olive-gold and the ash land's leaves
(tilelook `PALETTE.ash.leaf`) charred umber to ash-khaki (they were Fjordal's orange): each colour dE76 ≥ 20 from all six
nation colours. A ring-shaped prop (`shroomring`, `henge`, `stones`: the shape of a flag castle's ring of flags) is not
drawn within 1 tile of a castle or village (map/tileprops.mjs `ringPropClear`, at least 2 tiles away).

**Size (the owner's bar, 18:30).** Every standing prop is modelled to fill half to two thirds of its hex (the test
holds each sprite's opaque box at 55 px of the cell's 88 wide or 50 of its 104 high, or more), each kind with a
silhouette and a saturated colour of its own: nothing is a small grey-brown cluster.

**Biomes.** `tilePropsFor(q, r, terrain, nb, biome)` takes tile-art's look of the land (`'temperate' | 'sand' | 'snow' |
'ash' | 'mist'`); `setTilePropsBiome(fn)` gives the painter tile-art's `biomeAt`. The walletless demo's painter passes
tile-art's look of the land (sprites.mjs `LOOK.of(q, r).b`); without a look every tile is 'temperate'. `?propsbiome=sand|snow|ash|mist` shows one biome's set everywhere (a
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
| Props: ΔE76 ≥ 20, normal vision, six nation colours, the prop's main colour | Every prop's main colour in the table below (a main colour at ΔE 19 fails, at 20 passes; a prop on main without a row fails; a colour that is only apart for normal vision passes as a prop and fails as ground). Also the source colours the rule was first applied to: the fairy ring's caps, the big mushrooms, the maple accent's crown (`tileprops3d.py`) and the ash land's leaves (`tilelook.mjs` `PALETTE.ash.leaf`) | `web-frontier-prop-colour-rule.test.mjs` |
| The same, for the new colours of fix-0730-tiles | The six new source colours and the ash leaves are ≥ 20; the old purple, red and orange are gone | `web-frontier-fix-0730-tiles.test.mjs` (#643, on main since train 9) |
| Ground: ΔE76 ≥ 15, all nation colours, normal + protanopia + deuteranopia | The mist ground: `PALETTE.mist.ground` and the mist sprites' purples as `gradePixel` regrades them | `web-frontier-tiles-all.test.mjs` (Q-VPR608-2 (b)) |
| Ground (stricter, its own number): ΔE76 ≥ 18.4, the same colours and visions | The mist lake's water colours | `web-frontier-tile-water.test.mjs` |
| Fields: ΔE76 ≥ 15, the same colours and visions | Every colour a mist or ash field sprite can hold | `web-frontier-tile-fields-biome.test.mjs` (#625, on main since train 9) |

### What each rule applies to (owner r0ze, 2026-12-09 10:36)

- **Props: the main colour only** (Q-DPR-1 (b)). The prop rule (normal-vision ΔE76 ≥ 20 from the six nation colours)
  is held for each prop's MAIN colour. Whites (snow, foam, bone, sails, sunlit pale stone), flames (fire, lava, embers)
  and accents (every smaller colour on the prop: a flower head, a stripe, a pool, a glow) are exempt.
- **Ground: mist ground and fields only** (Q-DPR-2). The ground rule (ΔE76 ≥ 15 including protanopia and deuteranopia)
  is held for the mist ground (and the mist lake) and for the fields. The other biomes' grounds are not held to it:
  snow's ground (`#e2eaf0`, `#f8fbfc`) is near Ember's fill and stays as it is.

### Each prop's main colour

Named from the real sprites (`art/tileprops/@2x`, `art/water/@2x/p_*`) by `tools/prop-main-colours.mjs` and then looked
at one by one on its contact sheet (`--sheet`). Of a sprite's solid pixels the tool leaves out the whites (CIELAB
L* ≥ 80, chroma ≤ 14) and, on the eight props that carry a fire, lava or embers (`FLAME` in the tool), the flame
colours; it groups the rest by hue (greys and darks are one group); the largest group is the main colour (the median
of its pixels), every other group is an accent. Three props are white to the eye and exempt as a whole (`dragonbones`,
`icespires`, `p_swans`): their row names what is left after the white threshold. `mushrooms`, `shroomring` and
`tree_maple` are measured from fix-0730-tiles' recoloured sprites (#643, on main since train 9, 7a15e15dc; before it
they were red, purple and orange: main colours `#d03931` ΔE 8.3 Aster, `#a362e1` ΔE 10.3 Dunmar, `#c56621` ΔE 18.9
Fjordal).

Six main colours are **under 20 today** and wait for a recolour or the owner's word (Q-F647-1); the test names exactly
these six and lets no other in: `pumpkins` (2.1, Fjordal), `meadow_red` (9.9, Aster), `sunflowers` (10.2, Cinder),
`meadow_gold` (16.1, Cinder), `meadow_violet` (16.4, Dunmar), `icecave` (19.6, Borealis).

<!-- main-colours:begin (tools/prop-main-colours.mjs --write) -->
| Prop | Main colour | Nearest nation colour | ΔE76 |
|---|---|---|---|
| `aqueduct` | `#c6bda1` | Ember | 21.0 |
| `bamboo` | `#508e31` | Cinder | 58.1 |
| `basalt` | `#323135` | Borealis | 62.2 |
| `bazaar` | `#7e5932` | Fjordal | 47.9 |
| `beastden` | `#524c44` | Borealis | 56.5 |
| `berries` | `#29592a` | Borealis | 60.4 |
| `boulders` | `#6a854d` | Ember | 51.4 |
| `cactus` | `#377d48` | Borealis | 53.8 |
| `cairn` | `#80848a` | Borealis | 37.6 |
| `camp` | `#986340` | Fjordal | 42.1 |
| `campfire` | `#8a5f3c` | Fjordal | 46.1 |
| `crag` | `#c2723d` | Fjordal | 24.3 |
| `crystal_amber` | `#fffd95` | Cinder | 35.8 |
| `crystal_blue` | `#aefdfe` | Ember | 24.9 |
| `crystal_silver` | `#aae2e2` | Ember | 20.1 |
| `crystal_violet` | `#f8bafb` | Ember | 44.9 |
| `dolmen` | `#9fa5aa` | Ember | 27.2 |
| `dragonbones` | `#d9d0b3` (a white prop: exempt) | Ember | 16.0 |
| `embertree` | `#2c2625` | Borealis | 68.2 |
| `fountain` | `#45ffff` | Borealis | 29.4 |
| `geode` | `#827d76` | Ember | 41.3 |
| `giantlily` | `#4b8b41` | Ember | 61.6 |
| `glowshrooms` | `#66fdfa` | Borealis | 28.5 |
| `greatoak` | `#6b972b` | Cinder | 48.2 |
| `henge` | `#878f9b` | Borealis | 33.9 |
| `hotspring` | `#daa56a` | Fjordal | 29.5 |
| `icecave` | `#91bed5` | Borealis | 19.6 |
| `icespires` | `#c0fafc` (a white prop: exempt) | Ember | 19.1 |
| `lavaarch` | `#3d3531` | Borealis | 63.6 |
| `lighthouse_ruin` | `#757676` | Borealis | 42.2 |
| `lilies` | `#41c24e` | Cinder | 66.6 |
| `mammoth` | `#a19f98` | Ember | 28.4 |
| `mangrove` | `#3b7830` | Borealis | 64.2 |
| `meadow_blue` | `#456fd7` | Dunmar | 39.4 |
| `meadow_gold` | `#d8ab32` | Cinder | 16.1 |
| `meadow_red` | `#cf3a2e` | Aster | 9.9 |
| `meadow_violet` | `#9864d7` | Dunmar | 16.4 |
| `menhir` | `#6c7179` | Borealis | 40.8 |
| `mesa` | `#ba5838` | Aster | 23.8 |
| `millruin` | `#a99d80` | Ember | 31.8 |
| `monolith` | `#5e636f` | Borealis | 43.9 |
| `moonpool` | `#95e2d0` | Ember | 27.7 |
| `mushrooms` | `#aa8d6c` | Ember | 38.9 |
| `obelisk` | `#c7ae73` | Ember | 37.5 |
| `obsidian` | `#262124` | Borealis | 69.3 |
| `outcrop_emerald` | `#2ada61` | Cinder | 74.1 |
| `outcrop_rose` | `#e772ab` | Aster | 45.7 |
| `outcrop_smoke` | `#b1b04a` | Cinder | 31.2 |
| `p_boat` | `#6d4b2c` | Aster | 51.6 |
| `p_buoy` | `#e9b470` | Fjordal | 28.1 |
| `p_cattails` | `#4c662c` | Ember | 62.8 |
| `p_driftwood` | `#bbaa8c` | Ember | 27.8 |
| `p_lotus` | `#46cd53` | Cinder | 67.3 |
| `p_rocks` | `#4d5861` | Borealis | 46.2 |
| `p_swans` | `#b8babc` (a white prop: exempt) | Ember | 19.0 |
| `palms` | `#387a2f` | Borealis | 65.2 |
| `pumpkins` | `#ee8d2c` | Fjordal | 2.1 |
| `reef` | `#3f4951` | Borealis | 51.3 |
| `ruin_arch` | `#c9bc9a` | Ember | 23.4 |
| `ruin_temple` | `#cfc19d` | Ember | 22.8 |
| `ruin_tower` | `#a49b7d` | Ember | 32.8 |
| `seaarch` | `#9a8f74` | Ember | 36.4 |
| `shipwreck` | `#68472b` | Aster | 52.3 |
| `shroomring` | `#98b1cd` | Borealis | 25.7 |
| `snowpines` | `#1d4f3e` | Borealis | 51.4 |
| `stakes` | `#785a3a` | Fjordal | 52.8 |
| `statue` | `#2a8570` | Borealis | 36.0 |
| `stones` | `#717985` | Borealis | 37.8 |
| `sunflowers` | `#e3b125` | Cinder | 10.2 |
| `sunkenshrine` | `#486149` | Borealis | 49.9 |
| `tidepools` | `#44424c` | Borealis | 55.6 |
| `totem` | `#4d4b46` | Borealis | 55.2 |
| `tree_birch` | `#93a342` | Cinder | 39.5 |
| `tree_blossom` | `#d4a2b3` | Ember | 32.1 |
| `tree_dead` | `#777065` | Ember | 46.5 |
| `tree_ginkgo` | `#bd9e2b` | Cinder | 22.2 |
| `tree_maple` | `#837c34` | Fjordal | 46.4 |
| `tree_oak` | `#50882c` | Cinder | 57.6 |
| `tree_pine` | `#358262` | Borealis | 42.1 |
| `tree_poplar` | `#2b5d3f` | Borealis | 51.7 |
| `vent` | `#362d2a` | Borealis | 66.5 |
| `waterfall` | `#646d77` | Borealis | 40.6 |
| `windmill` | `#aaa69a` | Ember | 26.0 |
<!-- main-colours:end -->

The same table as data: [`art/tileprops/main-colours.json`](art/tileprops/main-colours.json) (with each sprite's
sha256). After any change to a prop's sprite, or a new prop: `node tools/prop-main-colours.mjs --write` (needs `dwebp`),
look at the sheet, commit both. The test fails when a prop on main has no row, when a row's sprite is not the one on
main, and when a main colour is under 20.

Not measured: a prop as `tilelook.mjs tint` recolours it on a biome's land (trees and rocks; the ash land's leaf colour
is held separately, from `PALETTE.ash.leaf`), and the accents (by the owner's rule they are exempt; some sit near a
nation colour: the pools of `palms`, `tidepools` and `waterfall` near Borealis, `embertree`'s ember leaves near Aster).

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
  (`TILE_PROP_SALT`, 100–118 used), tile-edges 200–219. Base variants keep `artVariant(q, r)`.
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
