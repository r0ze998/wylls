# WYL-16 paths: presentation per win path — tile design (path-tiles)

Owner request r0ze 2026-12-07 23:41 (inbox `2026-12-07-2342-r0ze-path-effects-and-tiles.md`, `…-2345-…-priority-by-morning.md`):
more presentation for each win path — science, economy (the great work), exploration (the unexplored marker), diplomacy
(the world council) — **including tile design**, on the walletless demo. Visual only: no rule, balance or number changes.

This file is the tile-design part (branch `grok/path-tiles`), shared by the four path workers. Each path worker's own
effects (moment banners, particles, sounds) are in its own PR and report; the manager compiles `reports/path-effects.md`.

## 1. What is built

| piece | where | what |
|---|---|---|
| tile art, 69 sprites × 3 sizes | `permutation-server/web/frontier/art/paths/@{0.5x,1x,2x}/<id>.webp` | one tile cell each (88 × 104 px at @1x, anchor (44, 62)), the same cell as `specials/` (relics, waystones) |
| the Blender source | `docs/frontier/art/paths/_src/paths3d.py`, `export.sh` (exported with `PATHS_CPU=1 PATHS_MASTER=2`, 48 samples: the Mac's load average was ~135, the Metal kernel compile did not finish in 11 min) | style A: Cycles, the tiles' world light 0.42, sun 2.7 / 2.5° / warm / (0.55, 0.5, −1), the map camera (ortho, asin 0.76), vertex-colour materials with AO, the tiles' grade; reuses `docs/frontier/art/units/_src/common.py` + `render_a.py` (the tile pipeline's helpers) |
| the API | `permutation-server/web/frontier/map/pathtiles.mjs` (the painter's part) and `map/pathtiles-goal.mjs` (the goal record's reader, split out by lazy-pathfx so the demo loads it with its path effects' chunk) | `PATH_ART`, `setPathLayer`, `pathTileState`, `pathTilesNow`, `onPathTiles`, `workStage`; `pathTilesFromGoal`, `pathTileChanges`, `pathMemory` (pathtiles-goal.mjs) |
| the painter | `map/sprites.mjs` (+15 lines) | big art stands instead of the tile's props (as a Relic Site), small marks beside them; never on a village tile; also on charted land (public art, a piece on the map table); not in the far view or under unopened cloud |
| the demo feed | `permutation-gateway/demo/src/pathtiles-hud.mjs`, `page-app.mjs` (+3 lines; since lazy-pathfx a dynamic import of `pathfx-lazy.mjs`, the path effects' one chunk, outside the first-load budget) | reads `__wyllsDemo.world().goal()` every 1 s, puts the default art in the `goal` layer, asks the map to redraw only on a change |
| tests | `permutation-gateway/test/web-frontier-path-tiles.test.mjs` | ids ↔ files, record → art, trails, store, moments, real demo world: the record and the world unchanged |

### The art (ids)

`f` = nation 0–5 (palette.mjs `NATION_FILL` order: Aster red, Borealis cyan, Cinder yellow, Dunmar purple, Ember white, Fjordal orange).

| path | id | picture | where the default feed puts it |
|---|---|---|---|
| science | `library_f` | a small domed rotunda (pale stone colonnade, copper dome, lit lantern, lit door), book crates, the nation's pennant | beside the nation's flag castle once it has learned its first tech |
| economy | `work_0_f` | the site staked out: corner stakes, the nation's cord, a first course, a pile of blocks | the nation's great-work site, share 0 |
| economy | `work_1_f`…`work_3_f` | the stepped monument rising (1, 2, 3 of 4 tiers) under timber scaffolding; a crane from stage 2 | share > 0, ≥ 33 %, ≥ 66 % (`workStage`) |
| economy | `work_4_f` | the finished monument: four tiers, gilded cap, three banners, a warm glow at its door | completed (`done`) |
| economy | `route_f` | a waymark post with the nation's ribbon, two sacks, cart-track stones | every tile a caravan of that nation has walked on its current trip (trail memory, ≤ 24 tiles), gone on arrival |
| exploration | `marker_open` | a cairn with a grey tattered pennant in a ring of old stones | the unexplored marker, nobody holding it |
| exploration | `marker_f` | the cairn with the holder's banner, an explorer's tent and a fire | the marker, held by `f` |
| exploration | `survey_f` | a surveyor's stake with a small flag in a ring of pebbles | the player's own legs to the marker (the stops the card lists) |
| diplomacy | `council_open` / `council_f` | six standing stones each with one nation's banner round a stone table; the chosen nation's tall banner over the table | beside the castle of the nation the last council chose |
| diplomacy | `aid_f` | a small cart of grain sacks under a white flag edged in the sender's colour | the tiles an aid caravan has walked on its trip |
| diplomacy | `peace` | two white banners over a laurel-wreathed stone | midway between the two castles of every truce in force |

Size on disk: see the test (`< 1.5 MB` for the whole family; a sprite is fetched only when drawn, like every map sprite).

### The API for the path workers

```js
import { setPathLayer, pathTileState, PATH_ART } from '…/frontier/map/pathtiles.mjs';
import { pathTileChanges } from '…/frontier/map/pathtiles-goal.mjs';
setPathLayer('science', [{ p, q, tile, id: 'library_2' }]);   // your own layer; [] clears it; the same list is a no-op
pathTileState(p, q, tile);                                    // → ['work_3_2', 'route_2'] (big art first)
pathTileChanges(before, after);                               // → [{p, q, tile, from, to}] — play your moment here
```

The default `goal` layer already covers every path from the record; a worker adds a layer only for art the record does
not give (e.g. a moment-only overlay) — or keeps the default and plays effects on `pathTileChanges`.

## 2. Choices made (★ = default chosen without waiting, per r0ze 23:41 「朝までにほしい」)

1. ★ **Sprites in the map's own painter, not DOM markers.** The existing path markers (`goalhud.mjs` `siteSvg`, `markerSvg`,
   the caravan squares) stay as the readable labels (share %, hold count) and stay visible through fog; the new art is
   the land itself. Reason: same light, scale, depth order and zoom as the terrain (Unciv's tile layers —
   BaseTerrain / features / resource / improvement drawn into one tile group — and Freeciv's tileset sprites work this way).
2. ★ **Style A via the repo's Blender pipeline** (no generic AI art), the same camera / sun / grade as `tiles` and `units`.
3. ★ **Great work in 5 stages** (staked, 3 rising, complete), not a smooth %: a stage change is a visible event worth an
   effect (Civ VI wonders show construction states on the tile; Freeciv's `wonders.spec` has build sprites; Manor Lords
   shows scaffolding as construction progresses). Thresholds 0 / >0 / 33 % / 66 % / done — display only.
4. ★ **The library stands beside the flag castle** (a Civ VI campus-district idea: learning gets its own tile) from the first
   tech; the demo record has no village buildings for other nations, so the castle is the stable anchor.
5. ★ **The council site moves to the land of the nation the last council chose.** No fixed centre site: ⑭ abolished the
   central tower (infinite map, no centre), so a fixed "world centre" council would bring it back.
6. ★ **Peace banner midway between the two castles of a truce** (no border lines: the demo has no drawn national border).
7. ★ **Caravan trails** are client memory of where caravans walked (the record gives only the caravan's tile now): visual
   only, gone when the caravan arrives or is taken, rebuilt from the next sighting after a reload.
8. ★ **Static art, no animation:** the Effects-off and reduced-motion settings have nothing to stop; the motion belongs to
   the path workers' effects, which must respect those settings.
9. ★ **On the chart too:** every piece of path art is public in the demo (the goal card's pins already show sites, the marker
   and caravans through the fog), so it stands on charted (not surveyed) land as a piece on the map table; never under
   unopened cloud, never in the far view. (A first version hid it there — then almost nothing showed, since most path
   tiles lie outside the player's sight.)
10. ★ **Never on a village tile** (the village painter owns it) **and never on a castle tile.**

## 3. Research notes

- Hicks, Dickinson, Holopainen, Gerling, *Good Game Feel: An Empirically Grounded Framework for Juicy Design*, DiGRA 2018
  (https://dl.digra.org/index.php/dl/article/view/936) and Hicks et al., *Juicy Game Design: Understanding the Impact of
  Visual Embellishments on Player Experience*, CHI PLAY 2019 (doi 10.1145/3311350.3347171): embellishments that
  *support information already there* raise visual appeal reliably; they change felt competence only when they make the
  state easier to read. → the tile art restates the record's state (stage, holder, chosen nation) in the land, it adds no
  information and no rule.
- Vlambeer, *The Art of Screenshake* (Jan Willem Nijman, 2013): permanence — leave traces (shells, craters) so the world
  remembers what happened. → caravan trails, staked-out sites, survey stakes are the "permanence" of each path.
- Unciv tilesets (https://yairm210.github.io/Unciv/Modders/Creating-a-custom-tileset, Map rendering doc): tile parts are
  layered (BaseTerrain, TerrainFeatures, Resource, Improvement) into one map group. Code MPL-2.0; community tiles CC BY 4.0
  — nothing copied, the layering idea only.
- Freeciv / freeciv-web (GPL-2.0): wonders have their own sprite spec (`data/misc/wonders.spec`) separate from buildings; the
  player reads a rival wonder's progress from its construction site (CivFanatics threads) — the reason stages are visible
  to everyone here too (the demo's sites are "a building in plain sight", demoeconomy.mjs). Nothing copied.
- Civ VI / VII (district and wonder construction on the tile), Old World (wonders on the tile), Humankind (districts),
  Manor Lords (scaffolding): the common pattern is "progress shown as a building rising on its own tile".

## 4. Perf

- Sprites go through the existing image cache (`SpriteArt.image`), drawn by the same `stand()` as relics; no per-frame
  allocation added. The model is re-read only when the art version changes (the sprite model's signature), at most once a
  second (the feed's poll) and only on a real change (`setPathLayer` compares the list).
- Desktop 1440 × 900, headless Chromium, median of 3 six-second panning runs over the home work site
  (`demo/path-tiles-check.mjs`): art on 18.5 fps, `?pathtiles=off` 17.3 fps — no measurable cost (absolute values low:
  the machine's load average was ~135 during the run).
- The goal card's DOM pins (`goalhud.mjs` `siteSvg` / `markerSvg`) stand over the tile's centre and partly cover the art at
  chart zoom: a path worker owning those pins may lift them (not changed here: goalhud.mjs is shared).

## 5. Open questions for r0ze (★ = what is built)

- Q-PT-1 図書館の位置: ★(a) 旗城の隣に1つ（最初の技術から） / (b) プレイヤーの村に図書館を建てたらその村の隣 / (c) 技術数ごとに増える
- Q-PT-2 大事業の段階: ★(a) 5段階（着工・3段階・完成） / (b) 3段階 / (c) 10% 刻み
- Q-PT-3 評議会の場所: ★(a) 直近に選ばれた国の旗城の隣（中心を作らない、⑭） / (b) 固定の会議場を1か所 / (c) 地図に出さずバナーのみ
- Q-PT-4 キャラバンの道しるべ: ★(a) 今の旅で通ったタイル（最大24）に、到着で消える / (b) 道全体を常に表示（記録に道を足す必要あり） / (c) なし
- Q-PT-5 停戦の印: ★(a) 両国の旗城の中間に白旗1本 / (b) 国境沿いに複数 / (c) なし
- Q-PT-6 未調査（チャート）地: ★(b) 公開情報なので羊皮紙の上にも駒のように描く / (a) 調査済みの土地だけ

## 6. Path-linked tile variations (tile-paths, r0ze 2026-12-08 18:30; expansion 20:15)

r0ze 18:30: 「経済とか外交などのそれぞれの勝利条件に紐づくようなものもほしい」「バリエーション」, with the 18:30 bar (big,
distinct, readable at the map's normal zoom); 19:59: 「てかタイル、上のデザイン、演出。増やしていこう」 (≥ 6 kinds per path;
all ★ of Q-TVP-1..6 taken). VISUAL ONLY: everything comes from the goal record above; no rule, number or world state is
read beyond it or changed. No animation here (tile-fx owns effects).

- Art: 39 sprites `art/paths/<size>/v_*.webp` (33 looks + the partner-nation flags in six colours),
  `docs/frontier/art/paths/_src/variety3d.py` (same light, camera, grade and shadow catcher as `paths3d.py`; one colour
  family per path; each fills ~1/2–2/3 of the hex).
- Placement: `map/pathtiles-variety.mjs` `pathVarietyFromGoal(g, {taken, buildable, coast})`, fed by
  `demo/src/pathtiles-hud.mjs` into its own `'variety'` layer (the lazy path chunk). `?pathvariety=off` leaves it out.

| path | anchor | stage from the record | looks (unlock order) |
|---|---|---|---|
| science | the nation's flag castle | `science.known[n]` (1–3) | observatory, academy, lab, great telescope, crystal site, orrery |
| economy | its great-work site | `workStage(share, done)` (1–4) | farmland + windmill, market, guild hall, mine, bank, harbour (coast tiles only), caravanserai |
| exploration | the unexplored marker | held; ⅓ / ⅔ / all of `holdBells` held (1–4) | outpost, explorer camp, ruins, map stone, lighthouse, beacon tower, stone-head landmark |
| diplomacy | the nation's flag castle | favour earned or aid sent · chosen by the council · streak ≥ needStreak or a truce it mediated (1–3) | embassy, treaty stone, council grounds, festival grounds, peace monument |
| diplomacy (truce) | both castles / the midpoint | a truce on | the partner nation's embassy flags at each castle; a friendship gate at the midpoint |
| conquest | a captured castle | just taken / held long / a revealed arrival | siege camp + war banners + scorch / scorch + ruined walls + fort / siege camp |
| conquest | the captor's castle | castles captured (1–4) | watchtower, war banners, fort, victory monument |

- Stage s of M stages with L looks: ⌈s·L/M⌉ looks unlocked, ⌈s·6/M⌉ tiles (≤ 6; conquest anchors ≤ 4, an arrival 1).
  Every tile shows a different unlocked look, newest first; tiles beyond them pick by tile-art's shared
  `tileHash(q, r, salt)` (inbox 2026-12-08-1850; salts 300..399 here). Tiles: ring 1 then ring 2, each in hash order;
  never a castle, a work site, the marker, a tile with big path art, water / mountain, or a live barbarian camp's tile.
- For tile-fx: `VARIETY_FX` (id → glow / smoke / fire / water / flags / sparkle / null) and `varietyFxAnchors(list)`
  (`pathTilesNow()` holds the live list). Static sprites: Effects off / reduced motion have nothing to stop here.
- Tests: `permutation-gateway/test/web-frontier-tile-paths.test.mjs`; real-map check and stills: `demo/tile-paths-check.mjs`.
- Questions Q-TVP-1..6 (inbox `2026-12-08-1950-tile-paths-questions.md`): all ★ (r0ze 19:59, inbox 1959).
