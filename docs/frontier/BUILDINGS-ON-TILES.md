# Buildings on tiles: design draft (walletless demo)

> Status: implementation slices 1–3 are built in the walletless demo (#508, #511, #533 "make it understandable"; #531
> before it). They are not cut the same way as §7's S1–S5. Slice 3's plan, docs/frontier/BLD-SLICE3.md, is only in
> draft PR #527 (not on main). The "nothing built" lines below are the draft's own record.
> 状況：体験版で実装スライス 1〜3 を作りました（#508、#511、#533「分かりやすく」。その前に #531）。§7 の S1〜S5 とは
> 区切りが違います。スライス 3 の計画 docs/frontier/BLD-SLICE3.md は draft PR #527 にだけあります（main にはありません）。
> 下の「まだ何も作っていません」は下書きの時点の記録です。

Status: **DESIGN DRAFT, nothing built.** Requested by r0ze on 2026-12-05 11:33/11:34 JST. The early village "barely
moves". A building (a Farm and so on) should stand **on a map tile**, with art of its own for each kind. **The player
picks the tile** (Q-BLD-1, answered: a gameplay change, not visual only). The map should also visibly change every turn
without clutter. This draft covers the walletless demo only (<https://r0ze998.github.io/wylls/>). Devnet and the
on-chain program need a separate OK from r0ze. Every rule or balance choice below that is not already decided is a
**question for r0ze** (§9, Q-BLD-2…Q-BLD-14). **r0ze answered all of them on 2026-12-05 12:37 JST: every
recommended option** (`wylls-grok-state/inbox/2026-12-05-1237-r0ze-bld-vtp.md`); §9 marks each one. Still nothing built
by this PR.

Japanese: [BUILDINGS-ON-TILES.ja.md](BUILDINGS-ON-TILES.ja.md). Mock art and the mock renderer:
[buildings-on-tiles/](buildings-on-tiles/).

| Today (main b83fe00c4): a Farm and a Lumber camp built | Mock: the same village, buildings on tiles the player picked |
|---|---|
| ![today](buildings-on-tiles/today-village.jpg) | ![mock](buildings-on-tiles/mock-village-buildings.jpg) |

## 1. What the demo has today (inventory, main b83fe00c4)

### 1.1 Building kinds

| item | building (EN / JA) | makes | per hour | first copy costs | where defined |
|---:|---|---|---:|---|---|
| 0 | Farm / 農場 | Food | 12 | 80 wood, 40 stone | `permutation-server/web/frontier/fland.mjs:62-70` (`BUILD_ITEMS`), names `fi18n.mjs:591-596` (`BUILDINGS`) |
| 1 | Lumber camp / 伐採場 | Wood | 10 | 40 food, 40 stone | same |
| 2 | Quarry / 石切り場 | Stone | 8 | 40 food, 80 wood | same |
| 3 | Mine / 鉱山 | Ore | 6 | 40 food, 80 wood, 20 stone | same |
| 4 | Mint / 造幣所 | Gold | 6 | 40 food, 60 wood, 40 stone | same |
| 5 | Library / 書庫 | Science | 3 | 60 wood, 60 stone, 20 gold | same |
| 6 | Walls / 城壁 | defence +100 | — | 300 stone (by doctrine) | `permutation-gateway/screens/rules.mjs:210-214` |
| 7 | Promotion (tier-up) | tier | — | `TIER_UP` | `rules.mjs:204-209` |

(The S1 Workshop, item 8, is not in the demo.) Rules that matter for placement (`permutation-gateway/screens/rules.mjs`,
the demo's transcription of `permutation-rules` `holding.rs`/`catalog.rs`):

- **The n-th copy** costs base × (1 + 0.5 (n − 1)²) (`duplicateCost`, `rules.mjs:84-85`): ×1, ×1.5, ×3, ×5.5. Each
  copy takes `3,600 + 1,800 n` game seconds (`buildSecs`, `rules.mjs:51`). One demo turn is 10 game minutes (12 s of
  real time), so the 1st copy takes 9 turns, the 2nd 12 and the 3rd 15. The very first build of a new village takes 60 s
  (`liveworld.mjs:1351`).
- **The queue** is serial, with 2/3/4/4 slots by tier (`QUEUE_SLOTS`, `rules.mjs:74`; `enqueue`, `rules.mjs:175-197`).
- **Worked radius** 1/2/2/3 by tier (`WORKED_RADIUS`, `rules.mjs:73`; kernel `permutation-rules/src/frontier/holding.rs:110`).
  The kernel's land rule makes this disc "village land" (`permutation-rules/src/frontier/land.rs:17-20, 351`). A hamlet
  works its 6 neighbours, and a town 18 tiles.

### 1.2 Where a build goes: UI → order → world

1. **UI.** Each building is one row of the village's build card, with a **Build** button `data-act="build" data-item=N`
   (`permutation-server/web/frontier/screens/holding.mjs:487-495` `buildRow`). The same order can also come from the
   hand bar's build fan (`app.mjs:1936-1950` `placeHandPop`) and from the one-tap **"Build: Mine" / "Build: Library"**
   buttons of the "Looking ahead" outlook (`hud/outlook.mjs:177-179` `outlookActs`). The goal card's "How to start" lines
   (`app.mjs:4331-4337` `village-build`) and the guide row (`app.mjs:2782`) do **not** send Build: they only open the
   village's build card.
2. **Order.** `ACTIONS.build` (`controller.mjs:5201-5215`) sends `Build { item }`. It names **an item, not a place**.
   The instruction's accounts are in `fplay.mjs:120-121`.
3. **World (demo).** `ORDER.Build` (`permutation-gateway/screens/liveworld.mjs:1340-1373`) prices the item, pays,
   enqueues it and emits record kind 21 `{p, q, site, item, cost_digest, done_at}`.
4. **Record.** A village (Holding) keeps `tier, stores, production[8], upkeep, queue[4] {doneAt, kind, arg, delta},
   walls` (`liveworld.mjs:1498` `pickKernel`). It keeps **no list of buildings and no tile**. The page counts buildings
   back from production above the tier's base (`map/board.mjs:322-345` `buildingsOf`; `rules.mjs:193-197` `copyNumber`).
5. **The other nations** do not send Build orders. Their extra Libraries and Quarries are added straight to production
   when their path starts (`liveworld.mjs:640-650` `scienceStart`, `735-742` `econStart`).

### 1.3 How the map draws villages, land and buildings today

- **Terrain.** Each province is a hex of radius 4 with **61 tiles** (`permutation-rules/src/frontier/geometry.rs:57-59`).
  Each tile has one of 6 terrains, Grassland/Plains/Forest/Hills/Mountain/Water (`wasm.mjs:30`; yields
  `permutation-rules/src/map.rs:40-45`), and a resource Wheat/Iron/Horses, about 1 tile in 16 each
  (`permutation-rules/src/frontier/terrain.rs:146-152`). The demo world keeps them per province as `terrain[61]` and
  `resource[61]` (`liveworld.mjs:392-397`).
- **Tile art.** Painted hex sprites (176×208 @2x, pointy top, earth side visible): `art/terrain`, `art/sites`,
  `art/props`, plus code-drawn relief for hills and mountains (`map/sprites.mjs:498, 1171, 1203`).
- **Villages** are drawn by code, not sprites (`map/village.mjs:1-37`). The kit has light from the upper left, a shadow
  to the lower right, a thin ink line `rgba(58,44,28,.62)` and roofs in the nation's colour. Palettes are
  `WALL/WOOD/STONE/BRASS` (`village.mjs:39-42`) and `roofOf(faction)` (`village.mjs:46-50`). The ground is flattened
  by `FLATTEN × 0.8` (FLATTEN 0.76, RADIUS 44: `permutation-server/web/map.mjs:9-10`). The drawing kit `villageKit` (house, tower, keep,
  banner, ring, tree, field, well, stall, hay) is exported (`village.mjs:264, 272`).
- **Buildings today** appear in two places, and **neither is on a tile of its own**:
  - **Annexes.** For each kind of building the village has, one small addition joins the village picture
    (`village.mjs:276-330` `annexes`, `ANNEX_AT`). A Farm adds a barn and stooks, a Lumber camp a shed and logs, and so
    on.
  - **Land use.** Fields, a woodcutter's yard, a quarry and a mine are laid on tiles of the village's land
    (`map/landuse.mjs:1-60`). **The picture picks the tile**: the nearest fitting terrain, the same every time. The file
    says so itself (`landuse.mjs:12-13`, `map/villagework.mjs:19-20`): *"Buildings have no tile in the rules (Build
    names an item, not a place)"*. The Mint and the Library have no land-use picture.
- **Construction** is drawn as scaffolds with a ring timer, beside the village (`villagework.mjs:1-45` `SCAFFOLD_SLOTS`).
  A promotion floods the village's land one ring further (`villagework.mjs:15-17`). Sheaves on the fields grow with
  stored food (`villagework.mjs:72`). The `build_complete` effect clip exists (`art/README.md`, `vfx/first-v1`).
- **A tile-picking mode already exists**: `FrontierMap.pickTile({kind, tiles, label})` (`map/fmap.mjs:1574-1596`;
  model `map/picktile.mjs`). It lights the allowed set as one shape in the kind's colour and shows a label tag. It
  steps from tile to tile with the keyboard and lets go on Escape. Muster and explore use it today. **The placement UI
  below reuses it** (the mock lens is drawn by this real code, but with the existing kind `muster`, so the mock shows
  muster's colour, not the wheat-gold contour proposed for the new kind `build` in §5).
- **Territory claims**: one tile a turn, paid in ore, reach 3 (`TERRITORY_V1`, `flocalplay-territory.mjs:45-53`). Own
  tiles are drawn on the map (`map/territorytiles.mjs`).

### 1.4 The land round each home village (measured)

Terrain of the known tiles within 1 and 2 of each guest home, read from the demo world (`live.province()`). The script
and its output are in the evidence folder (`terrain-survey*.json`; re-measured independently in
`evidence/verify-pr505/terrain-remeasure.json`, same counts). A disc of radius 2 has 18 tiles. "Off the demo world"
counts tiles in ring-3 provinces, which the demo does not generate (it makes rings 0–2 only, `liveworld.mjs:390`), so
they can never hold a building in the demo:

| guest's nation | centre | radius 1 | radius 2 (incl. 1) | off the demo world (≤ 2) | resources ≤ 2 |
|---|---|---|---|---|---|
| Aster | grassland | grass 3, hills 1, mountain 1, water 1 | grass 9, hills 5, mountain 2, forest 1, water 1 | 0 | wheat |
| Borealis | forest | grass 3, forest 2, plains 1 | grass 9, forest 5, plains 2 | 2 (both at radius 2) | — |
| Cinder | plains | plains 4, grass 2 | plains 11, grass 7 | 0 | wheat ×2, horses |
| Dunmar | grassland | grass 3, hills 2, water 1 | grass 9, hills 5, forest 2, water 2 | 0 | iron |
| Ember | grassland | grass 2, plains 2 | plains 5, grass 6 | 7 (2 at radius 1) | — |
| Fjordal | plains | plains 3, hills 1, mountain 1, grass 1 | plains 7, grass 4, hills 4, mountain 2, forest 1 | 0 | — |

**The measurement argues against hard terrain gates.** Cinder and Ember have **no forest and no hills** within 2 of
their home in the demo. Borealis has **no hills**. A hard rule such as "a Quarry or Mine only on hills, a Lumber camp
only on forest" would lock those nations out of whole buildings, and with them the great-work path, which needs wood
and stone. Terrain should only be a soft bonus (§3). Two limits of this measurement: Ember's claim holds for the demo
only (on devnet/chain ring 3 exists, and 7 of Ember's 18 tiles are there, unmeasured); and it covers radius 2, while
W2 (§3.1) reaches radius 3, which was not measured.

## 2. How comparable games do it (r0ze 11-30 rule: compare first)

Full notes with sources: `wylls-grok-state/evidence/bld-design/research-notes.md`.

| Game | Where a building may go | What the choice changes | How the choice is shown |
|---|---|---|---|
| **Civilization VI** districts ([District](https://civilization.fandom.com/wiki/District_(Civ6)), [Adjacency](https://civilization.fandom.com/wiki/Adjacency_bonus_(Civ6))) | own territory within 3 of the city, one per hex, clean land, some kinds tied to terrain (Harbor on coast) | **adjacency** from the 6 neighbours: Campus +1 per Mountain, Industrial Zone +1 per Mine (+0.5 in Gathering Storm), minor bonuses +0.5 | automatic placement lens: valid tiles green (District page); the bonus arrows, "+N" and red "!" are from the research notes, not these two pages |
| **Polytopia** ([Buildings](https://polytopia.fandom.com/wiki/Buildings)) | one per tile. Farm on crop, Mine on a mountain with metal, Lumber hut on forest (hard gates); Windmill/Sawmill/Forge next to their producers | adjacency buildings give +1 per adjacent producer (Forge +2 per Mine); level sprites exist (file names such as `Sawmill_level_1`) | instant, one tap; the city's population bar fills and levels up |
| **Unciv** (OSS) | `TileImprovements.json` terrain lists ([Farm L3-14](https://github.com/yairm210/Unciv/blob/26e324305685ef7eb742e82354d2bb214c7f151d/android/assets/jsons/Civ%20V%20-%20Gods%20%26%20Kings/TileImprovements.json#L3-L14)); legality is one ordered chain ([TileImprovementFunctions.kt L140-238](https://github.com/yairm210/Unciv/blob/26e324305685ef7eb742e82354d2bb214c7f151d/core/src/com/unciv/logic/map/tile/TileImprovementFunctions.kt#L140-L238); MustBeNextTo L213-215) | tile yield (+1 food etc.); adjacency uniques (Moai, Terrace farm: [TileImprovements.json L246-262](https://github.com/yairm210/Unciv/blob/26e324305685ef7eb742e82354d2bb214c7f151d/android/assets/jsons/Civ%20V%20-%20Gods%20%26%20Kings/TileImprovements.json#L246-L262)) | picker shows "Farm – 7⏳" and the yield change before committing ([ImprovementPickerScreen.kt L146-161](https://github.com/yairm210/Unciv/blob/26e324305685ef7eb742e82354d2bb214c7f151d/core/src/com/unciv/ui/screens/pickerscreens/ImprovementPickerScreen.kt#L146-L161)); candidate tiles green/yellow/orange/red ([CityScreen.kt L265-275](https://github.com/yairm210/Unciv/blob/26e324305685ef7eb742e82354d2bb214c7f151d/core/src/com/unciv/ui/screens/cityscreen/CityScreen.kt#L265-L275)); map yields only when toggled |
| **Freeciv** (OSS) | per-terrain build time, 0 = not allowed ([terrain.ruleset L581-629](https://github.com/freeciv/freeciv/blob/3c4b947c3037dce39a2414e17144b6fcad1674a6/data/civ2civ3/terrain.ruleset#L581-L629)); irrigation needs an edge-adjacent water source ([actions.ruleset L1179-1205](https://github.com/freeciv/freeciv/blob/3c4b947c3037dce39a2414e17144b6fcad1674a6/data/civ2civ3/actions.ruleset#L1179-L1205)); `conflicts` = one per tile | +food/+shields by effect ([effects.ruleset L3895-3920](https://github.com/freeciv/freeciv/blob/3c4b947c3037dce39a2414e17144b6fcad1674a6/data/civ2civ3/effects.ruleset#L3895-L3920)) | three separate layers: what may exist / who may build where / what it yields |
| **Old World** ([Adjacency](https://oldworld.fandom.com/wiki/Adjacency)) | rural improvements on fitting land; urban ones must touch 2 urban tiles (other pages, see research notes) | +10 % per identical neighbour for both | specialists on improvements |
| **Northgard** ([Tile](https://northgard.fandom.com/wiki/Tile)) | zones with 2–4 slots, some with Fertile Land; Fields need Fertile Land (gate) and Forest +10 % wood (soft) are from the Fertile Land/Forest pages (research notes) | **slot scarcity** is the decision more than exact position | claiming a zone costs food that rises with the zones held (Colonization page, research notes) |

**What the sources agree on** (synthesis §7 of the notes):
1. Busywork comes from placements whose result is **forced** (one valid tile) or **invisible** (no visible
   difference). Placement itself is not busywork.
2. **One building per tile**, plus a little **scarcity**, makes a tile worth thinking about.
3. Terrain works as a hint, a **soft** bonus, where the map is uneven (Northgard Forest +10 %, Old World "best on").
   Hard gates only work where every player is sure to have the terrain (§1.4: we are not).
4. A **forecast lens** shown only while placing (Civ VI, Unciv) keeps the choice informed and the map clean.
5. **State goes into the sprite** (Polytopia levels), not into numbers on the map.

## 3. Placement rule candidates

All candidates keep the demo's present economy: the same costs, times, queue and per-hour rates, unless a question says
otherwise.

### 3.1 Where a building may stand

| | rule | pro | con |
|---|---|---|---|
| **W1** | the village's own land: the worked-radius disc (6 tiles for a hamlet, 18 for a town), passable, no other village or camp | matches the rules' own "village land"; promotion visibly opens room | a hamlet has only 4–6 open tiles |
| **W2** | W1 **plus** the player's own claimed territory tiles within 3 of the village | claims gain a purpose; the land and the buildings grow together | a claim costs ore and food upkeep, which is a new reason to claim (balance) |
| **W3** | anywhere in own territory | most freedom | buildings spread thin, the map gets cluttered, and tiles are not scarce |

Recommendation **W2** (Q-BLD-2).

**As built (code wins, `fplots.mjs` plotLand):** W2 was chosen (r0ze 2026-12-05), and the village's **own tile** is
building land too — one kind, stacking to level 3 (Q-BLD-I4 (c), 14:04); the table above does not say so.
**Small start (owner r0ze 2026-12-10 11:15, the walletless demo, `smallstart.mjs`):** the W1 disc is gone. A village's
building land is its own tile plus the tiles it owns within 3 (W2's own tiles). It starts with one owned tile, its own,
so the first building goes on the village tile. Every completed building copy and every arrived march gives one free
tile next to the land, at most 3 a turn. "Claim a tile" (10 ore, 1 a turn) still picks a tile.

### 3.2 How many per tile

| | rule | effect on balance |
|---|---|---|
| **C1** | one building per tile, full stop | a hamlet fills at about 4–6 buildings (its open tiles); then it **cannot build** until it promotes or claims. This changes pacing and win rates. |
| **C2** | one **kind** per tile; a 2nd/3rd copy of the same kind may go on that kind's tile as **level 2/3** (Polytopia's sprite levels) or on a new tile | copies never need a new tile, but each **new kind** does. A hamlet with fewer open tiles than the kinds it wants is refused its next kind: measured open radius-1 tiles are Aster 4 (mountain + water), Ember 4 known, Dunmar 5, Fjordal 5, so under W1 Aster cannot place its 5th and 6th kind until it promotes or claims. **That is a capacity refusal and a pacing change.** Under W2 a claimed tile within 3 lifts it, at the claim's ore cost and food upkeep. Stacking concentrates the bonus (§3.3), and spreading uses more tiles. |

Recommendation **C2** (Q-BLD-3). Level 3 is the cap for drawing. Copies beyond the 3rd go to another tile, or are drawn
as level 3 (Q-BLD-4).

### 3.3 What the choice changes

| | rule | numbers (draft) | risk |
|---|---|---|---|
| **Y0** | nothing but where it is drawn | — | the choice is invisible: busywork by the research's own measure |
| **Y1** | **soft terrain bonus** for the four producers, applied to every copy on that tile | Farm on grassland +3 food/h (12→15), on plains +2, on Wheat +3 more; Lumber camp on forest +3 (10→13); Quarry on hills +2 (8→10); Mine on hills +2 (6→8), on Iron +2 more, Mine on mountain allowed (+2) | Borealis/Cinder/Ember lack hills or forest at home (§1.4), so the bonus favours some nations. Unless W2 lets them claim such land, it is a balance change. |
| **Y2** | Y1 plus **one adjacency building** each: **Mint** +1 gold per adjacent Mine or Quarry tile (max +2); **Library** +1 science per adjacent *other* building tile (max +2) | Library 3→5/h is up to +66 % science | the science path ("about 90 turns") would get faster. A win-rate change: the headless timing runs must be re-measured and r0ze must agree. |
| **Y3** | Y1 for producers; the Mint and the Library fixed (no bonus) | — | the Mint and the Library still have a placement with no effect (busywork for 2 of 6) |

Recommendation **Y1 now, Y2 after the headless timing runs** (Q-BLD-5, Q-BLD-6). Every bonus is shown in the lens
before the player commits (§5) and in the village card after.

Buildings never change hands or burn in this draft: they belong to the village, as production does today. A captured
village carries them to the captor (Q-BLD-7). That case exists on the chain (the kernel's village capture in
`land.rs`); the demo's `liveworld.mjs` captures flag castles but not villages, so in the demo it has no case yet. Walls and the promotion stay on the village itself and are not tile
buildings.

### 3.4 The other nations

They place by the same rule: the best tile by the lens's own forecast, ties broken by a fixed order. Their extra
Libraries and Quarries (granted as production, §1.2) are drawn on their land by that rule. Under Y1/Y2 the opponents'
production must use the same tile bonus, or the race would be unfair (Q-BLD-8).

## 4. What visibly changes on the map each turn (readable, not cluttered)

r0ze 11:34: "ターンごとにマップ増えていったり、何かある方がいい". The candidates, each tied to something the record
really changed (the map never animates for show). At most **one new thing per village per turn**.

| # | change | when | exists? |
|---|---|---|---|
| T1 | **a staked plot** appears on the chosen tile; the **scaffold rises in 3 steps** (stakes → frame → roof without colour) with the ring timer filling | every turn while building (9–15 turns a copy) | scaffold + ring exist beside the village (`villagework.mjs`); move them onto the tile |
| T2 | **completion**: the building appears with the `build_complete` effect, once | the turn it is done | the effect exists |
| T3 | **level up** on a stacked copy: the tile's picture gains its next detail (Farm: a fence and more stooks, then a windmill) | done | new art (mock) |
| T4 | **fields ripen**: sheaves on Farm tiles grow with stored food, and are bare again after a Harvest | every turn | exists (`paintSheaves`) |
| T5 | **land grows**: a claimed tile floods in the nation's colour, and a promotion floods one ring | the turn of the claim | exists |
| T6 | **a turn pulse** (new, optional): at the turn's toll each own building tile shows its yield chip ("+15 🌾") for about 1.2 s, then fades. Only own tiles, only at tile zoom, never with reduced motion. More than 6 chips fold into one at the village. | every turn | new (Q-BLD-9) |
| T7 | **the other nations' plots and buildings** appear on their land while in sight | as they build | new (with §3.4) |

Readability rules (from §2): one building per tile; badges and forecasts only in the placement lens; no permanent
numbers on tiles; animate only what changed; at far zoom the building pictures are simpler (no banner, no small props:
the "far zoom" column of the sheet); fog rules unchanged.

## 5. UI flow

Mock of the lens (the map's real `pickTile` highlight + forecast badges):

![lens](buildings-on-tiles/mock-placement-lens.jpg)

1. **Pick the building**: from the build card or the hand bar's fan (unchanged), or from a one-tap quick button (step 4).
   Today the goal card and the guide row only open the build card.
2. **The map enters the placement lens.** It uses `pickTile` with a new kind, `build`: a wheat-gold contour round the
   allowed tiles, everything else a little darker. The tag reads "Build a Farm: choose a tile". Each allowed tile shows
   one badge with its forecast ("+15 food"). The best tile is marked **Best** with the gold edge and holds the cursor
   first.
3. **Tap a tile** to select it. A short card says "Farm on grassland, north-east of Moby: +15 food/h, 9 turns, 80 wood
   40 stone" with **Build here** and **Back**. A second tap on the same tile also builds. The tile is permanent
   (Q-BLD-10), hence two steps. Escape returns to the build card and nothing is sent.
4. **Fast path**: the card also has **Build on the best tile** (one tap). The quick buttons build on the best tile
   without the lens (Q-BLD-11): the outlook's "Build: X" (one-tap today, now on the best tile) and, **new**, the goal
   card's and guide's build lines, which today only open the build card.
5. **Keyboard**: the arrows step through the allowed tiles in `pickTile`'s order, starting on the best. Enter selects,
   Enter again builds, Escape goes back. **Screen reader**: a polite live region reads "Tile 2 of 7: grassland, north-east
   of the village. Farm here: plus 15 food an hour. Best tile." The badges are never the only carrier of the number.
6. **Phones** (390 × 844): hex taps are small, so the lens opens with a bottom sheet listing the allowed tiles, best
   first ("NE · grassland · +15 food"). Tapping a row moves the map's cursor there, and **Build here** sends. The map
   tap still works.
7. **Order**: `Build { item, tile }`, where `tile = {p, q, tile}` (demo only; §6).

## 6. How it fits the current rules and code (demo only)

- **Record.** Each village gets `plots: [{p, q, tile, item, level}]` beside its Holding in the demo world
  (`liveworld.mjs`). A queued build carries its tile, and `summary()` exposes `plots`. Old saves have no tiles: on load
  their buildings are placed once by the same deterministic best-tile rule, so nothing jumps.
- **Order.** The demo's Build gains `tile`, checked by the world against §3.1/§3.2 with refusals in plain words
  ("That tile is not your village's land", "A Farm already stands there: build on it as level 2 or choose an empty
  tile"). The chain's Build stays item-only; devnet and local play keep drawing today's land-use pictures until r0ze
  OKs an on-chain change (Q-BLD-12).
- **Yields (Y1/Y2).** Production goes up by the tile bonus at completion, as `delta` does today (`rules.mjs` `enqueue`).
  `buildingsOf` must then count by `plots`, not by dividing production (§1.2). This is the main code risk.
- **Drawing.** The land-use pictures become the tile buildings. A tile with a building is never re-picked by
  `landUse`. The village's annexes stay as the "has one" hint at far zoom, or go (Q-BLD-13).
- **Balance.** Y0/Y1 under C2 leave every cost and time as it is. Any yield bonus changes production, so the demo's
  headless timing runs ("in test games… about 56 turns; science about 90") must be re-run before and after, and r0ze
  agrees the result (no surprise win-rate change).

## 7. Staged plan (visual first)

| slice | what | rule change? | needs |
|---|---|---|---|
| **S1** | art: the six tile pictures + the plot/scaffold on the tile + level variants, drawn by code in the village kit (this PR's mock, made production quality); far-zoom simplification | none | — |
| **S2** | the placement lens + order with `tile` + `plots` record; Y0 (no yield effect) under C2/W1; the other nations auto-place; save migration | placement only | Q-BLD-2/3/4/10/11 |
| **S3** | per-turn changes T1–T3, T7 on the tile; optional T6 | none | Q-BLD-9 |
| **S4** | yields Y1 (+ W2 claims as plots), lens forecasts; headless timing before/after | **balance** | Q-BLD-2/5/8 |
| **S5** | Y2 adjacency for the Mint/Library | **balance** | Q-BLD-6 + timing |
| later | devnet / on-chain | chain | separate OK (Q-BLD-12) |

Each slice gets an independent Playwright play-through before merge (muted).

## 8. The mock art: how it was made

Tile sheet (every building, levels 1–3, far zoom, another nation, without the "yours" ring, under way, the six nation
roofs, mismatched land):

![sheet](buildings-on-tiles/mock-tile-sheet.jpg)

- **No generated images and no new asset files.** Every picture is drawn on a canvas by
  [`buildings-on-tiles/mock/tileart.mjs`](buildings-on-tiles/mock/tileart.mjs). It uses the game's own village kit
  (`villageKit`: houses, towers, banners, trees, stooks, stalls) and palettes (`VILLAGE_PALETTE`: WALL/WOOD/STONE/BRASS,
  `roofOf(nation)`). The ground pictures are the game's land-use painters (`paintFields/paintTimber/paintQuarry/
  paintMine`), and the gold "yours" ring is `paintYoursRing`. The light, shadow, ink line, flattening and nation roofs
  are therefore exactly the villages'. The sheet's ground tiles are the game's own terrain sprites (`art/terrain/@2x`).
  On the sheet the hills sprite reads as grass, because the game draws hills as code relief.
- Per building: **Farm**: fields that fill the tile, a straw-roofed barn, stooks; a fence (L2), a windmill (L3).
  **Lumber camp**: a cleared yard in the trees, a plank-roofed saw shed, log stacks, stumps; trees thin out by level, a
  second shed (L3). **Quarry**: pale terraces, squared blocks, a tripod hoist; a deeper cut, a stone hut (L3). **Mine**:
  a mound with a timber adit, rail and ore cart; a spoil heap (L2), a headframe (L3). **Mint**: a stone counting-house
  with a slate roof, a furnace chimney with smoke, a brass coin sign, a strongbox; a market stall (L2), a strong tower
  (L3). **Library**: a tall stone hall with a steep roof in the nation's colour, a round reading tower, lit windows, a
  lectern; a wing (L2), a second tower (L3). **Under way**: stakes and string, a scaffold, the ring timer.
- Building things are drawn at 1.2× the hex, so they read beside a village (a village ring is 0.6–0.96 of the hex). The
  ground pictures stay the tile's size.
- **The village mocks are the real demo**, rendered headless and muted ([`mock/render.mjs`](buildings-on-tiles/mock/render.mjs)):
  it builds nothing in the game. It hooks the map's `draw` to paint the mock buildings on the guest's real neighbouring
  tiles. The lens is the map's own `pickTile` over the free tiles of radius ≤ 2, plus forecast badges using the Y1
  numbers, drawn with `pickTile`'s existing kind `muster` (so the contour is muster's colour, not the proposed `build`
  colour). Run it from `permutation-gateway/demo` after `node build.mjs`:
  `node ../../docs/frontier/buildings-on-tiles/mock/render.mjs --port 41752 --out <dir>`.
- The mock places a "Quarry" on a forest tile, because this Borealis home has no hills (§1.4). That is the soft rule
  shown honestly.

## 9. Questions for r0ze (decided 2026-12-05)

These are also in `wylls-grok-state/inbox/2026-12-05-1205-bld-design-questions.md`, each with options, a recommendation
and its basis. **r0ze answered on 2026-12-05 12:37 JST: every recommended option**
(`wylls-grok-state/inbox/2026-12-05-1237-r0ze-bld-vtp.md`). The options stay below for the record; the bold one is the
decision. Q-BLD-3's and Q-BLD-11's bases were corrected after review (§3.2, §5); the decisions stand.

- **Q-BLD-2** where: W1 village land / **W2 + own claimed tiles within 3** / W3 any own tile — *decided 2026-12-05: W2 (rec)*
- **Q-BLD-3** how many per tile: C1 strictly one / **C2 one kind per tile, copies stack as levels** — *decided 2026-12-05: C2 (rec)*
- **Q-BLD-4** copies beyond level 3: **must go to another tile** / allowed, drawn as level 3 — *decided 2026-12-05: another tile (rec)*
- **Q-BLD-5** yield effect of the tile: Y0 none / **Y1 soft terrain bonus (numbers in §3.3)** / other numbers — *decided 2026-12-05: Y1, any terrain allowed, no hard gate (rec)*
- **Q-BLD-6** the Mint and Library adjacency (Y2): **yes after timing runs** / no (Y3) / other rule — *decided 2026-12-05: Y2 after the timing runs (rec)*
- **Q-BLD-7** buildings when a village is captured: **go with the village** / destroyed / no capture effect at all — *decided 2026-12-05: go with the village (rec)*
- **Q-BLD-8** the other nations use the same bonuses: **yes** / no (visual only for them) — *decided 2026-12-05: yes, AI auto-places on the best tile (rec)*
- **Q-BLD-9** the turn pulse T6: **yes, own tiles only, at tile zoom** / no — *decided 2026-12-05: yes, off under reduced motion (rec)*
- **Q-BLD-10** a placed building is permanent: **yes** / may be moved (cost?) / may be demolished — *decided 2026-12-05: permanent (rec)*
- **Q-BLD-11** the quick buttons (outlook "Build: X", and newly the goal card and guide): **build on the best tile without the lens** / always open the lens — *decided 2026-12-05: best tile at once, new behaviour (rec)*
- **Q-BLD-12** devnet/on-chain later: keep today's auto pictures there until a separate OK (**recommended**) / plan the chain change now — *decided 2026-12-05: keep until a separate OK (rec)*
- **Q-BLD-13** the village's annexes once buildings stand on tiles: keep at far zoom only (**recommended**) / remove / keep — *decided 2026-12-05: far zoom only (rec)*
- **Q-BLD-14** art direction: is the code-drawn village style (this mock) right, or should the tile buildings use the
  handover pack's "building boards" (not brought in, `art/README.md`)? — *decided 2026-12-05: code-drawn, like the villages (rec)*
  — *follow-up 2026-12-08 20:15 (r0ze 「ガンガン進めて」): in the walletless demo the tiles now use big Blender sprites
  (village-bld-art, `art/buildings2/`, lazy-loaded by `map/buildings2.mjs`); the code art stays as the fallback and with
  `?bld2=off` (PLAY-DEMO §5a)*
