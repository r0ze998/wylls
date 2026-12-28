// lazy-pathfx (Q-MQ66-6 (b), inbox 2026-12-08-0755): the WYL-16 path effects as ONE chunk, loaded by a dynamic import
// right after the page's first-load script (page-app.mjs starts them, goalhud.mjs takes the economy presentation and the
// marker standard from it). VISUAL ONLY, like the modules it gathers: the walletless demo's first-load budget
// (demo/check.mjs, 4,608 KiB) counts the page bundle's static part, and none of this is needed before the first record.
// (one entry, not one per module: every dynamic entry makes esbuild split the modules they share with the page into
//  chunks of their own — 13 more first-load files and ~3 KiB of import lines with four entries)
export { startPathTiles } from './pathtiles-hud.mjs';
// (village-bld-wire: the bigger village buildings and the village tile's growth — buildings2-hud.mjs; ?bld2=off: none)
export { startBuildings2 } from './buildings2-hud.mjs';
export { startSciencePathFx } from './pathfx-science.mjs';
export { startExploreFx, markerStandardSvg } from './pathexplore.mjs';
export { startDiplomacyFx } from './diplomacyfx.mjs';
export { createEconomyFx } from './economyfx.mjs';
// (and the science and economy paths' chronicle lines, goalhud.mjs warn — read only after the card waited for this chunk)
export { pathEvents } from './pathchron.mjs';
// (tile-art: the looks of the ground ride in the same chunk — one dynamic entry, see above; VISUAL ONLY as the rest)
export { startTileLook } from './tilelook-start.mjs';
// (tile-props: the on-tile props' picker and its start — the same chunk, so no new first-load file)
export { startTileProps } from './tileprops-hud.mjs';
// (tile-water: the water's looks, props and effects' anchors — the same chunk)
export { startTileWater } from './tilewater-start.mjs';
export { startTileSea } from './tilesea-start.mjs';
// tile-fx: the ambient tile effects (lava, mist, glints, foam, birds, smoke, lit path buildings), started by page-app.mjs
export { installTileFx } from '../../../permutation-server/web/frontier/map/tilefx.mjs';
// tile-weather: weather over the land (snow, ash, rain showers, sand gusts, mist banks), started by page-app.mjs
export { installTileWeather } from '../../../permutation-server/web/frontier/map/tileweather.mjs';
// village-life-fx: villagers, carts between own villages, hearth lights, market bustle — started by page-app.mjs only
// with ?villagelife=on (off by default until the owner has looked, Q-VLF-1)
export { installVillageLife } from '../../../permutation-server/web/frontier/map/villagelife.mjs';
// (multitile-bld: the headline buildings over 2–3 hexes — bigbld-hud.mjs; on by default, ?bigbld=off / ?tiles=off: the one-hex art)
export { startBigBuildings } from './bigbld-hud.mjs';
// (buildings-on-tiles: the own buildings at work on their tiles — crops in the wind, woodcutter, mason, mine cart, smith,
// scholars, a builder on a plot; on by default, ?bldwork=off / ?tiles=off: none. Visual only)
export { installBuildingWork } from '../../../permutation-server/web/frontier/map/bldwork.mjs';
// char-motion (owner r0ze 2026-12-11, Phase 1; on by default 2026-12-18): the characters' procedural motion — the leaders'
// and hosts' idle, the march's stride and dust, the victory hop, the village's building / training / farming — started by
// page-app.mjs when charMotionWanted() (?charmotion=off leaves it out); the shared painters read people/charmotion-hook.mjs,
// null without it
export { installCharMotion } from '../../../permutation-server/web/frontier/people/charmotion.mjs';
// (lane 6: what the seat can order now, and in how many turns the rest — demoadvice.mjs, read by the goal card and by the next-step button; not a path
//  effect, but not needed before the first record either, and this chunk is asked for once more after a failed fetch)
export { adviceOf } from './demoadvice.mjs';
// (lane 6: and the goal card's words that are only needed later in a match)
export { lateWords } from './goalwords-late.mjs';
