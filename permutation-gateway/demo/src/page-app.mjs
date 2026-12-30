// The game page's entry in the walletless demo bundle (build.mjs bundles this file with esbuild as
// frontier/app.bundle.mjs and every game page loads it in place of app.mjs). It runs the real app.mjs unchanged.
// A bundle has its own copy of every module, so a test that imports "fstate.mjs" by URL would get a second, idle
// copy: the bundle's own instances are listed on __wyllsDemo.modules for the smoke (and any verifier) instead.
// (first: the regional camera is set before app.mjs makes the map — camera-start.mjs)
import './camera-start.mjs';
import * as fstate from '../../../permutation-server/web/frontier/fstate.mjs';
import * as fmap from '../../../permutation-server/web/frontier/map/fmap.mjs';
import * as fgeo from '../../../permutation-server/web/frontier/fgeo.mjs';
import * as map from '../../../permutation-server/web/map.mjs';
import * as fxbus from '../../../permutation-server/web/frontier/fx/bus.mjs';
// the demo's bandit camps: a tent and its defenders over every standing camp (camphud.mjs, demo-npc-camps; before the
// app's import line, apart from the goal card's lines after it, so the two PRs merge without a conflict here)
import './freshstart.mjs';
import { startCampHud } from './camphud.mjs';
if (globalThis.document) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => startCampHud(), { once: true });
  else startCampHud();
}
// (path-map-changes: each win path's lasting map tiles — maphud.mjs, its own chunk; pmc-enable, owner r0ze 2026-12-08
//  10:07: the map changes are ON by default, so it is loaded on every page but ?mapchanges=0, as boot.mjs's world side)
if (globalThis.document && new URL(globalThis.location.href).searchParams.get('mapchanges') !== '0') {
  import('./maphud.mjs').then(m => { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => m.startMapHud(), { once: true }); else m.startMapHud(); }).catch(() => {});
}
import '../../../permutation-server/web/frontier/app.mjs';
// WYL-16 path-tiles: the win paths' tile art on the map (pathtiles-hud.mjs; its own lines, apart from the HUDs' start line)
// (lazy-pathfx, Q-MQ66-6 (b): the path effects are a chunk of their own, loaded by a dynamic import right after the page's
//  first-load script — not part of the first-load budget, demo/check.mjs; ?pathtiles=off starts no path-tiles feed; the one chunk is fetched all the same)
// (one chunk for all of them, pathfx-lazy.mjs; goalhud.mjs asks for the same one)
// (fix-lp76, Q-LP76-2 (a): the import and its one retry after a failed fetch are pathfx-load.mjs's — the effects below start
//  when the chunk is in, late after a retry; "no chunk" is only after both failed)
import { pathFxChunk } from './pathfx-load.mjs';
const pathTilesOff = (() => { try { return new URLSearchParams(globalThis.location?.search ?? '').get('pathtiles') === 'off'; } catch { return false; } })();
if (globalThis.document && !pathTilesOff) pathFxChunk().then(({ startPathTiles }) => startPathTiles({ FS: fstate.FS, invalidate: fstate.invalidate }), () => { /* no chunk: the map without the path art */ });
// tile-art: the looks of the ground (more pictures of each kind of land, the biomes), from the same chunk; ?tileart=off
// (the painter's setter is the page's own, handed in: the chunk's starter imports the looks alone, nothing of the page)
import { setTileLook } from '../../../permutation-server/web/frontier/map/sprites.mjs';
if (globalThis.document) pathFxChunk().then(({ startTileLook }) => startTileLook({ set: setTileLook }), () => { /* no chunk: the first art alone */ });
// tile-edges: where kinds of land meet — the shared painter draws them only when a page asks (demo only, manager 22:56;
// local play and the devnet page never call this); ?edges=off / ?tiles=off still win
import { enableTileEdges } from '../../../permutation-server/web/frontier/map/sprites.mjs';
if (globalThis.document) enableTileEdges();
// tile-props: on-tile props (decoration only; tileprops-hud.mjs), from the same lazy chunk; ?tileprops=off fetches nothing for them
// (tiles-all: every tile switch is read through map/tileswitch.mjs — ?tiles=off turns them all off)
import { tileSwitchOff } from '../../../permutation-server/web/frontier/map/tileswitch.mjs';
const tilePropsOff = tileSwitchOff('tileprops');
import { setTileWater, setTileSea } from '../../../permutation-server/web/frontier/map/sprites.mjs';
const tileWaterOff = tileSwitchOff('tilewater');   // tile-water: the water's looks, props and effects (visual only; ?tilewater=off)
if (globalThis.document && !tileWaterOff) pathFxChunk().then(({ startTileWater }) => startTileWater({ set: setTileWater }), () => { /* no chunk: the water as before */ });
// demo-sea: the sea past the land and one river into it (visual only; ?tilesea=off)
if (globalThis.document && !tileSwitchOff('tilesea')) pathFxChunk().then(({ startTileSea }) => startTileSea({ set: setTileSea }), () => { /* no chunk: bare paper past the land */ });
if (globalThis.document && !tilePropsOff) pathFxChunk().then(({ startTileProps }) => startTileProps({ FS: fstate.FS, invalidate: fstate.invalidate }), () => { /* no chunk: the map without the props */ });
import { startGoalHud, flagSvg, rowSigil, castleGuard } from './goalhud.mjs';
import { startTravelHud } from './travelhud.mjs';
import { startClashKeep } from './clashkeep.mjs';
import { startPhoneLayout } from './phonelayout.mjs';
import { startLoadCover, startLiftHoverGuard } from './loadcover.mjs';
import { startMusic } from './bgmhud.mjs';
import * as fxaudio from '../../../permutation-server/web/frontier/fx/audio.mjs';

// the demo's bell (item ㉓, r0ze 2026-11-30): a heavy bronze bell struck by a wooden beam, not the live page's tower
// bell (fx/audio.mjs `setBellVoice`; why, and the sources: BELL.md). The UI sound's mute and the speaker are unchanged.
fxaudio.setBellVoice('temple');
// …and it is OFF until the player turns it on (r0ze 2026-12-07 18:55 "muted by default"): Settings "Turn chime",
// remembered on this device (`wylls-bell:v1`). Every other sound, and the music, are as they were.
fxaudio.setBellChoice(true);
if (globalThis.__wyllsDemo?.modules) globalThis.__wyllsDemo.modules['fx/audio.mjs'] = fxaudio;

if (globalThis.__wyllsDemo?.modules) Object.assign(globalThis.__wyllsDemo.modules, { 'fstate.mjs': fstate, 'map/fmap.mjs': fmap, 'fgeo.mjs': fgeo, '../map.mjs': map });
// (fix-maplabels: the effects' bus too — demo/fix-maplabels-check.mjs plays each caption of the map through it, as the page does)
if (globalThis.__wyllsDemo?.modules) Object.assign(globalThis.__wyllsDemo.modules, { 'fx/bus.mjs': fxbus });
// path-science (WYL-16 path effects): the science path's Library tile state, Contribute flight, tech / world-first /
// path-complete moments and the card's cap badges — visual only, from the goal record (pathfx-science.mjs)
import { fx as pageFx } from '../../../permutation-server/web/frontier/fx/engine.mjs';
if (globalThis.document) pathFxChunk().then(({ startSciencePathFx }) => startSciencePathFx({ fx: pageFx, FrontierMap: fmap.FrontierMap }), () => { /* no chunk: no science effects */ });
// tile-fx: ambient effects on the tiles at the near view (map/tilefx.mjs, same chunk): lava glow and embers, mist, glints,
// shore foam, birds, camp smoke, the path buildings lit — visual only; Effects off = none, reduced motion = still glows.
// ?tilefx=off: the map without them (the perf "before"). __wyllsTileFx: the probe reads its per-frame figures.
const tileFxOff = tileSwitchOff('tilefx');   // (tiles-all: the one switch list, map/tileswitch.mjs — ?tilefx=off|0, ?tiles=off)
if (globalThis.document && !tileFxOff) pathFxChunk().then(({ installTileFx }) => { globalThis.__wyllsTileFx = installTileFx(pageFx); }, () => { /* no chunk: no tile effects */ });
// tile-weather: weather over the land at the near view (map/tileweather.mjs, same chunk): snow on the snow land, ash and
// embers over the volcanic land, showers that come and go over the temperate land, gusts of sand, banks of mist — visual
// only, demo only (local play and the devnet page never start it); Effects off = none, reduced motion = still mist only.
// It reads the turn's NUMBER (where the fronts are now) and the selected tile (kept clear). ?tileweather=off / ?tiles=off.
const tileWeatherOff = tileSwitchOff('tileweather');
// (owner Q-VPR634-1 (b): no weather on the tiles the village's buildings stand on — the board record's plots, the same
//  list map/sprites.mjs draws the buildings from: none on a view that shows every nation's land)
const tileWeatherPlots = () => { const sv = fstate.FS?.survey; return sv && !sv.showAll ? sv.board?.work?.plots ?? null : null; };
if (globalThis.document && !tileWeatherOff) pathFxChunk().then(({ installTileWeather }) => { globalThis.__wyllsTileWeather = installTileWeather(pageFx, { turn: () => fstate.FS.nowBell ?? 0, selected: () => (Number.isInteger(fstate.FS?.selected?.idx) && fstate.FS.selected.kind !== 'province' ? fstate.FS.selected : null), plots: tileWeatherPlots }); }, () => { /* no chunk: no weather */ });
// village-life-fx (r0ze 2026-12-08 「タイル、上のデザイン、演出。増やしていこう」): ambient village life at the near view
// (map/villagelife.mjs, same chunk) — villagers between the houses and out to the own village's buildings, carts between
// own villages, hearth lights and thin smoke by village size, buyers on a market's tile. Visual only, demo only, OFF BY
// DEFAULT: only ?villagelife=on starts it (owner Q-VLF-1); Effects off = none, reduced motion = a still picture. It keeps
// clear of the hosts (where the map drew them: __wyllsMap.art.tokens) and the selected tile. __wyllsVillageLife: the probe
// (and the effects engine in the demo's module list, for village-life-check.mjs --stage's stand-in painter).
// buildings-on-tiles (r0ze 2026-12-14 19:28 「農場とか作ってもタイルに表示されないので、表示されるようにして動いている様子が
// 欲しい。」): each own building at work on its tile (map/bldwork.mjs, same chunk) — the Farm's crops ripple and its hands
// hoe, a woodcutter chops, a mason strikes, a mine cart rolls, a smith hammers, scholars walk; a builder on a plot under
// way. Visual only, demo only; on by default; Effects off = none, reduced motion = a still picture; ?bldwork=off /
// ?tiles=off: none. It reads the board record's own plots (the list map/sprites.mjs draws the buildings from), its
// village tile and the chain clock. __wyllsBldWork: the probe reads its per-frame figures.
if (globalThis.document && !tileSwitchOff('bldwork')) pathFxChunk().then(({ installBuildingWork }) => { const rec = () => { const sv = fstate.FS?.survey; return sv && !sv.showAll ? sv.board?.work ?? null : null; }; globalThis.__wyllsBldWork = installBuildingWork(pageFx, { plots: tileWeatherPlots, village: rec, now: () => Number(fstate.FS?.survey?.chainNow?.() ?? 0), selected: () => (Number.isInteger(fstate.FS?.selected?.idx) && fstate.FS.selected.kind !== 'province' ? fstate.FS.selected : null), tokens: () => globalThis.__wyllsMap?.art?.tokens ?? null }); }, () => { /* no chunk: the buildings stand still */ });
import { tileSwitchOn } from '../../../permutation-server/web/frontier/map/tileswitch.mjs';
const villageLifeOn = tileSwitchOn('villagelife');
if (globalThis.document && villageLifeOn) pathFxChunk().then(({ installVillageLife }) => { if (globalThis.__wyllsDemo?.modules) globalThis.__wyllsDemo.modules['fx/engine.mjs'] ??= { fx: pageFx }; globalThis.__wyllsVillageLife = installVillageLife(pageFx, { plots: tileWeatherPlots, selected: () => (Number.isInteger(fstate.FS?.selected?.idx) && fstate.FS.selected.kind !== 'province' ? fstate.FS.selected : null), tokens: () => globalThis.__wyllsMap?.art?.tokens ?? null }); }, () => { /* no chunk: no village life */ });

// char-motion (owner r0ze 2026-12-11 00:16, Phase 1; inbox 2026-12-11-0016-r0ze-char-motion.md): the characters' procedural
// motion — leaders and hosts standing (weight shift, look-around) and marching (stride, dust), a victory hop, the village's
// building / training / farming — from the same lazy chunk. ONE switch (people/charmotion-hook.mjs): ?charmotion=on|off,
// else CHAR_MOTION_DEMO_DEFAULT (on: owner 2026-12-18, Q-CM-8 a). Without it nothing is installed and the shared painters
// draw as before; local play and the devnet page never install it. Effects off / reduced motion: the still figures.
// __wyllsCharMotion: the probe.
import { charMotionWanted } from '../../../permutation-server/web/frontier/people/charmotion-hook.mjs';
if (globalThis.document && charMotionWanted()) pathFxChunk().then(({ installCharMotion }) => {
  // (the survey the map draws from: the page's own, or the demo switch's sample records laid over it — fx/demo.mjs board)
  const survey = () => { try { return globalThis.__wyllsMap?.source?.()?.survey ?? fstate.FS?.survey ?? null; } catch { return fstate.FS?.survey ?? null; } };
  const hexOf = (p, q, tile) => { try { const h = fgeo.tileHex(p, q, tile); return h ? map.project(h.q, h.r) : null; } catch { return null; } };
  globalThis.__wyllsCharMotion = installCharMotion(pageFx, { bus: fxbus, work: () => survey()?.board?.work ?? null, chainNow: () => survey()?.chainNow?.() ?? fstate.FS?.chain?.now?.() ?? 0, fields: () => globalThis.__wyllsMap?.art?.fields?.spots ?? null, viewer: () => fstate.FS?.citizen?.faction ?? null, joined: () => !!fstate.FS?.citizen, hexOf });
}, () => { /* no chunk: the figures as before */ });

// the demo's single-player goal (its card, the castle flags on the map and the result screen: goalhud.mjs) and its
// travelers (their markers on the map, the list and the talk / trade panel: travelhud.mjs) and its background music
// (bgmhud.mjs: a bed per game state from frontier/bgm/, after the first gesture, its own on / off in the settings)
if (globalThis.document) {
  const start = () => { startLoadCover({ FS: fstate.FS }); startPhoneLayout(); startGoalHud(document, { FS: fstate.FS, invalidate: fstate.invalidate }); startTravelHud(); startClashKeep({ FS: fstate.FS, invalidate: fstate.invalidate }); startMusic({ FS: fstate.FS, invalidate: fstate.invalidate }); startLiftHoverGuard(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}

// ㉔-3 関係: the Relations button and card (relhud.mjs) — who is with you, who is against you, what is neutral
import { startRelationsHud } from './relhud.mjs';
// recs-a11y (owner Q-LP54-1 (b)): skip links to the goal card and the village tabs, first in the Tab order (skiplinks.mjs)
import { startSkipLinks } from './skiplinks.mjs';
if (globalThis.document) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => startSkipLinks(document), { once: true });
  else startSkipLinks(document);
}
if (globalThis.document) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => startRelationsHud(document, { FS: fstate.FS }), { once: true });
  else startRelationsHud(document, { FS: fstate.FS });
}
// first-load-trim: the old server pages' English the game page never asks for is a chunk of its own (langsplit.mjs),
// fetched once the page is idle — nothing on the first screen waits for it (lang-rest.mjs)
import { startEnglishRest } from './lang-rest.mjs';
if (globalThis.document) startEnglishRest();
// path-effects / exploration (owner r0ze 2026-12-07 23:41): the fog lifting, newly explored tiles, the marker's moments
// and its holding counter on the map — effects only (pathexplore.mjs)
// (lazy-pathfx: a dynamic import, as the path-tiles above; it starts once the chunk is in and the page is parsed)
const whenParsed = f => { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', f, { once: true }); else f(); };
if (globalThis.document) pathFxChunk().then(({ startExploreFx }) => whenParsed(() => startExploreFx()), () => { /* no chunk: no exploration effects */ });
// path-diplomacy: the world council's, aid's and peace's effects and tiles on the map (diplomacyfx.mjs, visual only)
import { fx as pathFx } from '../../../permutation-server/web/frontier/fx/engine.mjs';
if (globalThis.document) pathFxChunk().then(({ startDiplomacyFx }) => whenParsed(() => startDiplomacyFx(document, { fx: pathFx })), () => { /* no chunk: no diplomacy effects */ });
// village-bld-wire: the bigger village buildings on their tiles and the village's growth (buildings2-hud.mjs, visual only;
// ?bld2=off keeps the code art). In the same lazy chunk: the first-load budget is unchanged
if (globalThis.document) pathFxChunk().then(({ startBuildings2 }) => whenParsed(() => startBuildings2({ fx: pathFx, invalidate: fstate.invalidate })), () => { /* no chunk: the code art */ });
// multitile-bld: the headline buildings (the complete great work, the council's hall, the observatory) as one sprite over
// 2–3 free hexes (bigbld-hud.mjs, visual only). ON BY DEFAULT here (owner r0ze 2026-12-09 11:01, Q-MTB-5 (b)); ?bigbld=off
// or ?tiles=off: nothing is handed to the painter — the one-hex art (bigbld-hud.mjs reads the switch). The same lazy chunk
import { setBigBuildings } from '../../../permutation-server/web/frontier/map/sprites.mjs';
if (globalThis.document) pathFxChunk().then(({ startBigBuildings }) => startBigBuildings({ set: setBigBuildings, FS: fstate.FS }), () => { /* no chunk: the one-hex art */ });
// solo-war-p5 (wylls-solo-mvp-handoff.md PR 5): the war's one-click guess pins and its result screen (reveal, timeline,
// timelapse) — a chunk of its own, fetched only in the war (warresult-hud.mjs; the imports below are hoisted)
// (solo-war-p6: "the war" is the world's own answer — __wyllsDemo.war, boot.mjs: the build's default mode (the war, PR 6),
//  ?war=1, ?classic=1, ?seed=N; warmode.mjs — not this page's reading of its address)
const WAR_PAGE = globalThis.__wyllsDemo?.war === true;
if (globalThis.document && WAR_PAGE) import('./warresult-hud.mjs').then(m => whenParsed(() => m.startWarResult(document, { lang: pageLang, factionName, fill: NATION_FILL, flag: flagSvg, invalidate: fstate.invalidate, resultFirstFocus, motion: warMotion, geo: { tileHex: warTileHex, locate: warLocate, ringOf: warRingOf }, standingsModel, standWords, track: TRACK }))).catch(() => {});
import { resultFirstFocus, standingsModel, standWords } from './goalhud.mjs';
// solo-war-p6 (PR 6 計測): the minimal measurement — track.mjs; NO request of any kind (the destination is r0ze's decision,
// Q-SW6-1): ?debug=track writes each event to the console. `visit` once per tab session; the war's events come from
// warresult-hud.mjs (deps.track). __wyllsTrack: the same tracker, for checks.
import { createTracker, refOf } from './track.mjs';
const TRACK = globalThis.document ? (() => { try { return createTracker({ session: (() => { try { return globalThis.sessionStorage; } catch { return null; } })(), search: globalThis.location?.search ?? '' }); } catch { return null; } })() : null;
if (TRACK) {
  globalThis.__wyllsTrack = TRACK;
  TRACK.visit({ ref: refOf(document.referrer, globalThis.location?.href), lang: pageLang(), phone: !!globalThis.matchMedia?.('(max-width: 600px), (pointer: coarse)').matches });
}
import { motion as warMotion } from '../../../permutation-server/web/frontier/fx/motion.mjs';
import { tileHex as warTileHex, locate as warLocate, ringOf as warRingOf } from '../../../permutation-server/web/frontier/fgeo.mjs';
// solo-war-p2 (wylls-solo-mvp-handoff.md PR 2): the war's pact buttons — ally / truce / joint attack / gift / betray, two
// clicks from a rival village, the war strip's nations row or the Relations card — and the war's cheaper departure for
// the march buttons (fmarch.mjs setDepartStamina, from the goal record). A chunk of its own, fetched only in the war
import { setDepartStamina } from '../../../permutation-server/web/frontier/fmarch.mjs';
import { factionName, failureText } from '../../../permutation-server/web/frontier/fi18n.mjs';
import { NATION_FILL } from '../../../permutation-server/web/frontier/palette.mjs';
import { lang as pageLang } from '../../../permutation-server/web/lang.mjs';
if (globalThis.document && WAR_PAGE) import('./warpact-hud.mjs').then(m => whenParsed(() => m.startWarPacts(document, { lang: pageLang, factionName, fill: NATION_FILL, sigil: rowSigil, flag: flagSvg, setDepartStamina, invalidate: fstate.invalidate, fx: pathFx, FS: fstate.FS }))).catch(() => {});
// war-next-button (owner r0ze 2026-12-13 08:01, §4.2): the war's bottom-right "next step" button — a chunk of its own, war only (nextbtn.mjs)
if (globalThis.document && WAR_PAGE) import('./nextbtn.mjs').then(m => whenParsed(() => m.startNextButton(document, { lang: pageLang, factionName, FS: fstate.FS, items: warNextItems, guideTarget: warGuideTarget, motion: warMotion, hosts: warHosts, guard: castleGuard, arrive: warArrivals(fstate.FS) }))).catch(() => {});
// (seat-carve, from #745) "Open a seat" for a ruler someone brought (seatbridge.mjs, its own chunk, war only). Nothing is sent until it is pressed.
if (globalThis.document && WAR_PAGE) import('./seatbridge.mjs').then(m => whenParsed(() => m.startSeatBridge(document, { lang: pageLang }))).catch(() => {});
// (online-match) "Play online" (onlinebtn.mjs, its own small chunk, war only): it opens nothing and sends nothing until pressed;
// the online stack itself is another chunk the button loads at that press.
// (room-inflight, D-verify-pr776-2) `toast`: a queued order of this person's that the turn step refused, said as one of the
// page's notices (the map's stack and the list), in every language (words.mjs said)
const roomNotice = (id, words) => { fstate.FS.feed = pushFeed(fstate.FS.feed ?? [], [{ id, kind: 'order', ...saidWords(words) }]); fstate.invalidate('panel'); };
if (globalThis.document && WAR_PAGE) import('./onlinebtn.mjs').then(m => whenParsed(() => m.startOnlineButton(document, { lang: pageLang, name: factionName, failText: failureText, toast: roomNotice }))).catch(() => {});
// (launch-lane6, 2026-12-30) the two nations that are hard for a first game say so in the nation picker (hardnations.mjs: a style sheet alone, its own small chunk, war only)
if (globalThis.document && WAR_PAGE) import('./hardnations.mjs').then(m => m.startHardNations(document)).catch(() => {});
// (lane6, verify 2026-12-28) the game in this tab is not kept any more, or was fetched from another tab (savewords.mjs): said once, as a notice that stays on a phone too
if (globalThis.document) {
  const say = (id, words) => { fstate.FS.feed = pushFeed(fstate.FS.feed ?? [], [{ id, kind: 'order', lead: true, ...saidWords(words) }]); fstate.invalidate('panel'); };
  let fetched = false;
  const tell = () => {
    const save = globalThis.__wyllsDemo?.save?.(), lost = lostSaveWords(save);
    if (save?.tab && !fetched && !document.getElementById('demo-cover')) { fetched = true; say('demo-other-tab', otherTabWords); }   // (under the cover nobody reads it)
    if (lost) { globalThis.removeEventListener('wylls:unsaved', tell); say('demo-unsaved', lost); }
  };
  globalThis.addEventListener('wylls:unsaved', tell);
}
import { lostSaveWords, otherTabWords } from './savewords.mjs';
import { pushFeed } from '../../../permutation-server/web/frontier/hud/feed.mjs';
import { said as saidWords } from '../../../permutation-server/web/frontier/hud/words.mjs';
import { attentionItems as warNextItems } from '../../../permutation-server/web/frontier/hud/hud.mjs';
import { guideTarget as warGuideTarget } from '../../../permutation-server/web/frontier/hud/guide.mjs';
import { ownHosts as warHosts } from '../../../permutation-server/web/frontier/hud/subject.mjs';
import { arrivalsOf as warArrivals } from './marchtime.mjs';

// Trailer / director (src/trailer/director.mjs). The import runs only when the address asks for it, so a
// normal demo load does not fetch the mode and does not touch the camera, the HUD or the world.
{
  const q = new URLSearchParams(globalThis.location?.search ?? '');
  if ((q.has('trailer') || q.has('director')) && globalThis.document) {
    import('./trailer/director.mjs').then(m => m.startDirector({ FS: fstate.FS })).catch(e => globalThis.console?.warn?.('trailer:', e));
  }
}
