// Sprite art for the Frontier map (art: docs/frontier/art/tiles, rules: its LOD.md). Opt-in: the
// page passes `art` to FrontierMap when the URL has ?art=1; the vector painters in layers.mjs stay
// the default.
//
// Tile LOD: every visible province's tiles are drawn together, back to front — pass 1 ground,
// shore/beach, territory wash, then a thin vector hex grid; pass 2 props and holdings. Sprites are
// shifted so each tile's top face sits exactly on the game's hex (the art's anchor is the ground
// plane; its top face is H above it). Province boundaries follow the tile edges (not the province
// cell), and fog veils the same outline.
//
// Province / world LOD: a Civ-style strategic view — each province is a cached bitmap of flat hexes
// in muted terrain colours with small marks, under a translucent owner tint, the tile-edge
// boundary, the sigil and the clash ring. A province without terrain yet uses the vector cell.
//
// Cost (UX brief §9). The tile view is painted in three parts — 'ground' (the land and what
// lies flat on it), 'props' (what stands on it) and 'live' (hosts, people, moments, battles,
// fog, labels) — so the map can keep the first two still while the camera rests and repaint
// only the third on the animation timer (fmap.mjs paintLayered). The still ground of a
// province (ground sprites, shores, roads and the hex grid) is also kept in a bitmap of its
// own in world space (the ground part of paint), so a moving camera copies a few bitmaps
// instead of drawing every ground sprite; it holds the territory wash and borders too and is
// painted again when the province's roads or territory change.
// The tiles of a frame are built once and kept while nothing changed (model), indexed by
// hex, by province and by tile. Hosts stand in the scene: a tall thing on a tile in front of
// a host (a mountain, a wood, a town) covers it.
import { COLORS, FLATTEN, RADIUS, hexPoints, polygon, project, shade } from '../../map.mjs';
import { PROVINCE_TILES, locate, provinceCentre, ringOf, ringProvinces, tileHex, wedgeOf } from '../fgeo.mjs';
import { FACTION_COLORS } from '../fi18n.mjs';
import { NATION_DARK, NATION_ON, nationPale } from '../palette.mjs';
import { majorityOwner } from '../herald.mjs';
import { paintPeople, PEOPLE_FRAME_MS, zoomBoost } from '../people/crowds.mjs';
import { activitiesFor } from '../people/activity.mjs';
import { lifeAt } from '../people/life.mjs';
import { paintBattle, battleTiles } from '../people/battle.mjs';
import { provinceTokens, paintToken } from '../people/units.mjs';
import { hostSize, hostTop } from '../people/hoststage.mjs';
import { boardCharacters, characterPlaces } from '../people/onboard.mjs';
import { buildingsOf, canAct, staminaRing, villageWork } from './board.mjs';
import { paintSheaves, scaffoldsOf } from './villagework.mjs';
import { characterCell } from '../people/onboard.mjs';
import { onMiniLoad, MINI_ANCHOR, MINI_CELL_U } from '../people/minis.mjs';
import { onBattleSheetLoad } from '../people/battlesheet.mjs';
import { PATH_ART, pathTilesNow } from './pathtiles.mjs';
import { TILE_PROP_RINGS, ringPropClear, tilePropsNow } from './tileprops.mjs';
import { tileSwitchOff } from './tileswitch.mjs';
import { paintMoments } from '../people/moments.mjs';
// (the effects engine's ground pass comes through the map's `between` hook: fx/index.mjs startFx)
import { paintOver as fxOver } from '../fx/engine.mjs';
import { BOUNDARY_HALO, BOUNDARY_INK, FOG, UNOPENED_FILL, paintSigil, provincePixel, PROVINCE_CIRCUMRADIUS } from './layers.mjs';
import { applySurvey, fxNow, mutedSprite, paintChart, paintReveal } from './chart.mjs';
import { bannerSprite, hasBanners, inkSprite, isVariety } from './pathink.mjs';
import { standing, upright } from './tilt.mjs';
import { FOG_OF_LEVEL, L2, L3, hexKey } from './survey.mjs';
import { reducedMotion } from './camera.mjs';
import { landShape, landTiles } from './ownland.mjs';
import { HERO, paintPlates, scaffoldAt, villagePlace } from './plates.mjs';
import { villageSprite } from './village.mjs';
import { paintBuildingTile, BUILDING_KINDS, buildingArtNow, paintVillageGrowth } from './tilebuild.mjs';
/** (buildings on tiles, Q-BLD-13) Below this zoom the active village's annexes show again (its tile buildings are small there). */
const PLOT_ANNEX_ZOOM = 0.75;
import { OPEN_PASS } from './labelpass.mjs';
import { RELIEF, paintMountainShadow, paintWoodFloor, reliefSprite, settled, woodOf } from './relief.mjs';
import { paintBlend, paintSwell, paintShores, forgetShores, spriteColour, waterLoops, clipOutside } from './groundblend.mjs';
import { landUse, paintLandUse } from './landuse.mjs';
import { SEA_DRAWN, seaField } from './cloudsea.mjs';
import { cosmeticsNow, paintHostCosmetic, paintVillageCosmetic } from '../fcosmetics.mjs';
import { drawnWorkedRadius } from '../smallstart.mjs';

/** The tile view's land is painted as one country (map/groundblend.mjs: blended kinds of land, whole coasts); `?country=0` shows the hexagons as they were. */
const SHORES_DRAWN = !/[?&]country=0(?:&|$)/.test(globalThis.location?.search ?? '');
/**
 * Where kinds of land meet (map/tileedges.mjs: a ragged bleed of the stronger land's texture, undergrowth by woods,
 * foothills, reeds on the shore): its own chunk, fetched once the art starts (not in the first-load script); until it
 * is here, and with `?edges=off`, the ground is as before. Its arrival repaints (the ground bitmaps' key carries it).
 */
const EDGES_OFF = tileSwitchOff('edges') || !SHORES_DRAWN;   // (tiles-all: map/tileswitch.mjs — ?edges=off|0, ?tiles=off)
let EDGES = null, edgesAsked = null;
// (manager 2026-12-08 22:56: every tile feature is the walletless demo's alone until r0ze OKs it elsewhere) the edges
// are drawn only on a page that asks for them — the demo's entry, demo/src/page-app.mjs, calls enableTileEdges();
// local play and the devnet page never do, so their ground is exactly main's (tileedges.mjs is never fetched there)
let EDGES_WANTED = false;
/** Turn the tile edges on for this page (once): every map made so far fetches them now, every later one on making. */
export function enableTileEdges() {
  if (EDGES_WANTED) return false;
  EDGES_WANTED = true;
  for (const a of ARTS) loadTileEdges(() => a.onLoad());
  return true;
}
/** Fetch map/tileedges.mjs (once); `then` runs when it is here. Resolves to the module, or null (off, not asked for, or it failed). */
export function loadTileEdges(then = () => {}) {
  if (EDGES_OFF || !EDGES_WANTED) return Promise.resolve(null);
  edgesAsked ??= import('./tileedges.mjs').then(m => (EDGES = m)).catch(e => { globalThis.console?.warn?.('tile edges:', e); return null; });
  return edgesAsked.then(m => { if (m) then(m); return m; });
}
/** `?edgegrid=soft` (a preview for Q-TE-1, not the default): the tile grid fainter on land while the edges are drawn. */
const GRID_SOFT = /[?&]edgegrid=soft(?:&|$)/.test(globalThis.location?.search ?? '');
const GRID_INK_SOFT = 'rgba(24,34,26,0.08)';
/** null until the edges are drawn, then what they have laid (map/tileedges.mjs edgeStats; for a check). */
export const tileEdgesOn = () => (EDGES ? EDGES.edgeStats : null);
/** Frames a stand-in picture goes without the country's passes while provinces wait for their bitmaps (paint). */
const WAIT_COUNTRY = 90;
/** S1 terrain ore (permutation-rules arms.rs ORE_RADIUS, ORE_TERRAIN_MAX): pinned by web-frontier-uplift.test.mjs. */
export const ORE_RADIUS = 2;
export const ORE_TERRAIN_MAX = 30;

const BASE = new URL('../art/', import.meta.url);
/** The far bitmaps' resolutions (device px per world px) and their cache budget in pixels. (0.03 and 0.05: the opening
 * world view of a 129-ring world shows about 13,800 provinces at zoom 0.02; made at 0.1, the smallest step before, only
 * 3,029 of them fitted the budget and the rest were painted again every frame — fix-opening-view-perf.) */
export const FAR_RES = Object.freeze([0.03, 0.05, 0.1, 0.2, 0.36, 0.56, 0.8, 1]);
export const FAR_PIXELS = 24_000_000;
/** The ground bitmaps of the tile view: their cache budget in pixels, and how many may be painted in one frame. */
export const GROUND_PIXELS = 12_000_000;
/**
 * A bitmap the picture on screen uses is never dropped for another one of the same picture: the cache may grow past
 * its budget up to this many pixels to hold one whole picture (a desktop at the finer ground asks for the large art;
 * with the budget alone the provinces of one screen pushed each other out, and the land was made again every frame).
 */
export const GROUND_PIXELS_MAX = 26_000_000;
/**
 * (demo-sea, verify-pr631) The sea provinces' ground bitmaps: a cache of their own, in pixels. A sea province's still
 * ground (its tiles' sprites, the blend, the swell, the shores, the grid, the survey) was drawn tile by tile in EVERY
 * frame — 134 sea tiles in a desktop view: 34 → 96 ms a frame at a CPU four times slower. It is a bitmap now, as a land
 * province's is, cut to the box of its sea tiles (SEA_PAD round their centres: on average 0.6 of a province's box) and
 * kept apart from the land's cache, so the sea can never push the land's bitmaps out (the land of one desktop picture
 * alone holds 20 M of GROUND_PIXELS_MAX). A sea bitmap that finds no room is not made: its tiles are drawn one by one,
 * as before.
 */
export const SEA_PIXELS = 16_000_000;   // (fix-631: the desktop spectator's picture holds 17 provinces of sea, about 14 M px; 10 M left 5 drawn tile by tile)
export const GROUND_BAKES = 2;
/** How strong another nation's territory is drawn for a viewer who has a nation (its wash, its borders): quieter than the viewer's own nation's. */
export const OTHER_WASH = 0.6;
export const OTHER_BORDER = 0.82;
/** The hex grid's line (world px): it is part of the board and scales with it. */
export const GRID_WORLD = 0.9;
/** Milliseconds a frame may spend painting new far bitmaps (the rest wait for the next frame). */
export const FAR_BUDGET_MS = 8;
/** Dark inks of the six factions (borders), after the portraits' palette. */
const FACTION_DARK_INK = NATION_DARK;   // (palette.mjs: the nations' trims)

/** The war lens: per province, the hosts of each faction present (the overview's counts) as banners with a number. */
export function paintWarLens(ctx, entries, zoom) {
  const k = 1 / zoom;
  ctx.save();
  ctx.font = `700 ${12 * k}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const e of entries) {
    const hosts = e.rec?.hosts;
    if (!hosts) continue;
    const list = hosts.map((n, f) => ({ n, f })).filter(x => x.n > 0);
    if (!list.length) continue;
    const c = provincePixel(e.p, e.q);
    const w = 26 * k, h = 16 * k, gap = 3 * k, x0 = c.x - (list.length * (w + gap) - gap) / 2;
    list.forEach((x, i) => {
      const bx = x0 + i * (w + gap), by = c.y - h / 2 - 14 * k;
      ctx.fillStyle = x.f === 6 ? '#5b3b2a' : FACTION_COLORS[x.f]; ctx.strokeStyle = '#1b1a16'; ctx.lineWidth = 1.2 * k;
      ctx.beginPath(); ctx.roundRect?.(bx, by, w, h, 4 * k); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fffaf0'; ctx.fillText(`\u2694${x.n}`, bx + w / 2, by + h / 2 + 0.5 * k);
    });
  }
  ctx.restore();
}

/** The settle lens: every free site as a ring of light (where a new holding could go). */
export function paintSettleLens(ctx, entries, zoom, levelAt = null) {
  const k = 1 / zoom;
  ctx.save();
  for (const e of entries) {
    if (!e.rec || !e.sites) continue;
    e.sites.forEach((idx, j) => {
      if (e.rec.sites[j] !== 0) return;
      const h = tileHex(e.p, e.q, idx), c = project(h.q, h.r);
      if (levelAt && levelAt(h.q, h.r) < L2) return;
      ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(RADIUS * 0.45, 5 * k), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(244,239,224,.3)'; ctx.fill(); ctx.strokeStyle = '#f4efe0'; ctx.lineWidth = 2 * k; ctx.stroke();
    });
  }
  ctx.restore();
}

/** House positions of a settlement by tier (units of its size; x right, y down). */
const SETTLEMENT = [
  [[-0.32, 0.05, 0.42], [0.22, -0.12, 0.48], [0.1, 0.28, 0.38]],
  [[-0.42, 0.1, 0.4], [0.3, 0.12, 0.42], [-0.05, 0.32, 0.4], [0.02, -0.18, 0.5]],
  [[-0.46, 0.08, 0.38], [0.42, 0.08, 0.38], [-0.2, 0.34, 0.38], [0.22, 0.34, 0.38], [0, -0.18, 0.52]],
  [[-0.4, 0.12, 0.38], [0.4, 0.12, 0.38], [0, 0.32, 0.38], [0, -0.16, 0.56]],
];
/**
 * A settlement in vector for the far view: a shadow, little houses with
 * roofs in the faction's colour, a tower for a town and up, walls for a city
 * and a stronghold. `s` is its width in world px.
 */
export function paintSettlement(ctx, x, y, s, f, tier = 0) {
  const roof = FACTION_COLORS[f] ?? '#8a8f86', ink = FACTION_DARK_INK[f] ?? '#3a3a34';
  ctx.save();
  ctx.globalAlpha = 0.35; ctx.fillStyle = '#120f0c';
  ctx.beginPath(); ctx.ellipse(x, y + s * 0.18, s * 0.62, s * 0.22, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  if (tier >= 2) { // walls
    ctx.fillStyle = '#d9d2c0'; ctx.strokeStyle = '#5a5246'; ctx.lineWidth = s * 0.05;
    ctx.beginPath(); ctx.ellipse(x, y + s * 0.1, s * 0.66, s * 0.36, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  const houses = SETTLEMENT[Math.max(0, Math.min(3, tier))].slice().sort((a, b) => a[1] - b[1]);
  for (const [hx, hy, hs] of houses) {
    const w = s * hs, cx = x + hx * s, cy = y + hy * s;
    const tower = hy < 0 && tier >= 1;
    const bodyH = tower ? w * 1.1 : w * 0.55;
    ctx.fillStyle = '#efe6d2'; ctx.strokeStyle = '#3b3328'; ctx.lineWidth = s * 0.035;
    ctx.beginPath(); ctx.rect(cx - w * 0.38, cy - bodyH, w * 0.76, bodyH); ctx.fill(); ctx.stroke();
    ctx.fillStyle = roof; ctx.strokeStyle = ink;
    ctx.beginPath(); ctx.moveTo(cx - w * 0.5, cy - bodyH + w * 0.02); ctx.lineTo(cx, cy - bodyH - w * (tower ? 0.55 : 0.42)); ctx.lineTo(cx + w * 0.5, cy - bodyH + w * 0.02); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (tower && tier >= 3) { ctx.fillStyle = roof; ctx.beginPath(); ctx.moveTo(cx, cy - bodyH - w * 0.55); ctx.lineTo(cx + w * 0.3, cy - bodyH - w * 0.45); ctx.lineTo(cx, cy - bodyH - w * 0.35); ctx.closePath(); ctx.fill(); }
  }
  ctx.restore();
}

/**
 * The territory lens's province wash: each opened province under the colour
 * of the nation that holds its keep (the shared `control`), so a keep
 * changing hands recolours its province on the world map. Light, under the
 * realms' own wash and borders. `outlineOf(p, q)` → `{fill}` (SpriteArt.outline).
 */
export function paintControlWash(ctx, entries, outlineOf, lod = 'world') {
  ctx.save();
  const wash = lod === 'world' ? 0.46 : 0.24;
  ctx.lineJoin = 'round';
  for (const e of entries) {
    // who holds a keep is public, so an unexplored province is tinted too
    const f = Number.isInteger(e.control) ? e.control : e.rec?.control;
    if (!Number.isInteger(f) || f < 0 || f > 5) continue;
    const o = outlineOf(e.p, e.q);
    if (!o?.fill) continue;
    ctx.globalAlpha = wash; ctx.fillStyle = FACTION_COLORS[f]; ctx.fill(o.fill);
    // the holder's colour on the province's edge, so a province that changed hands reads at a glance
    ctx.globalAlpha = 0.85; ctx.strokeStyle = FACTION_COLORS[f]; ctx.lineWidth = lod === 'world' ? 3 : 2; ctx.stroke(o.fill);
  }
  ctx.restore();
}

/** How far (world px, between province centres) a realm can reach from a province with a holding or a held tile:
 * two rings of provinces (a site's reach, 4 tiles, and the pocket next to it, stay inside the first one). */
export const REALM_REACH = 2.05 * PROVINCE_CIRCUMRADIUS * Math.sqrt(3);
/**
 * The far entries a realm can touch: the provinces with a holding (a settled site with a nation's owner) or a held
 * territory tile, and every province within REALM_REACH of one. The rest have nothing to wash, rim or close, so
 * buildRealms leaves them out and draws the same picture; with none at all (the world view before joining: nothing
 * surveyed, 11,280 provinces) it reads no tile at all. (The world view of a big world asks for every province at
 * once; reading the 61 tiles of each whenever the view moved held the opening's view at 2 frames a second.)
 */
export function realmNeighbourhood(entries) {
  const seeds = [];
  for (const e of entries) {
    let held = false;
    if (e.rec && e.sites) for (let j = 0; j < e.sites.length && !held; j++) held = e.rec.sites?.[j] === 1 && e.rec.owners?.[j] < 6;
    if (!held && e.territoryMode && e.territory?.owners) for (const f of e.territory.owners) if (Number.isInteger(f) && f >= 0 && f < 6) { held = true; break; }
    if (held) seeds.push(provincePixel(e.p, e.q));
  }
  if (!seeds.length) return [];
  const cell = new Map(), at = (x, y) => `${Math.floor(x / REALM_REACH)},${Math.floor(y / REALM_REACH)}`;
  for (const c of seeds) { const k = at(c.x, c.y); if (!cell.has(k)) cell.set(k, []); cell.get(k).push(c); }
  const r2 = REALM_REACH * REALM_REACH;
  return entries.filter(e => {
    const c = provincePixel(e.p, e.q), gx = Math.floor(c.x / REALM_REACH), gy = Math.floor(c.y / REALM_REACH);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const s of cell.get(`${gx + dx},${gy + dy}`) ?? []) if ((s.x - c.x) ** 2 + (s.y - c.y) ** 2 <= r2) return true;
    return false;
  });
}

/** The realms of a set of far entries: per faction a fill path and a border path, and the holdings' marks. */
export function buildRealms(all, { grow = 0, levelAt = null, own = null } = {}) {
  // (only the entries a realm can touch: the picture is the same, map/sprites.mjs realmNeighbourhood)
  const entries = realmNeighbourhood(all);
  // `own`: a Set "P,Q,tile" of the viewer's own villages: they keep their mark; their land is the viewer's own, painted
  // in its true size by map/ownland.mjs (a quarter of the colour and one rim). Here it belongs to the nation's realm
  // without being washed or rimmed a second time: the realm's wash stops at it and the realm's rim does not run
  // round it (the second check: a solid hexagon inside nested outlines)
  // with a survey: only the villages the viewer has surveyed, and their land only as far as it is surveyed
  const seen = (q, r) => !levelAt || levelAt(q, r) >= L2;
  if (typeof Path2D === 'undefined') return null;
  const owner = new Map(), holdings = [], mineAt = [];
  const hexOf = new Map(), water = new Set();
  for (const e of entries) {
    if (!e.terrain) continue;
    for (let i = 0; i < PROVINCE_TILES; i++) if (e.names?.[e.terrain[i]] === 'Water') { const h = tileHex(e.p, e.q, i); water.add(keyOf(h.q, h.r)); }
  }
  for (const e of entries) {
    if (!e.rec || !e.sites) continue;
    e.sites.forEach((idx, j) => {
      if (e.rec.sites[j] !== 1 || !(e.rec.owners[j] < 6)) return;
      const f = e.rec.owners[j];
      const tier = e.prov?.siteMirror?.[j]?.state === 1 ? e.prov.siteMirror[j].tier : (e.tiers?.[j] ?? 0);
      const h = tileHex(e.p, e.q, idx);
      if (!seen(h.q, h.r)) return;
      const c = project(h.q, h.r);
      holdings.push({ x: c.x, y: c.y, f, tier });
      if (own?.has(`${e.p},${e.q},${idx}`)) { mineAt.push({ q: h.q, r: h.r, tier, f }); return; }
      const rad = drawnWorkedRadius(tier, [1, 2, 2, 3]) + grow;
      for (let dq = -rad; dq <= rad; dq++) for (let dr = Math.max(-rad, -dq - rad); dr <= Math.min(rad, -dq + rad); dr++) {
        const d = Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
        const k = keyOf(h.q + dq, h.r + dr);
        if ((d > 0 && water.has(k)) || !seen(h.q + dq, h.r + dr)) continue;
        const cur = owner.get(k);
        if (!cur || d < cur.d) { owner.set(k, { f, d }); hexOf.set(k, { q: h.q + dq, r: h.r + dr }); }
      }
    });
  }
  // the viewer's own land, whoever else reaches it (as map/ownland.mjs draws it: the tiles the village works, less water and what is not surveyed)
  for (const v of mineAt) for (const t of landTiles(v, (q, r) => !water.has(keyOf(q, r)) && seen(q, r))) { const k = keyOf(t.q, t.r); owner.set(k, { f: v.f, d: -1, mine: true }); hexOf.set(k, { q: t.q, r: t.r }); }
  const controlled = new Set();
  for (const e of entries) if (e.territoryMode) for (let i = 0; i < PROVINCE_TILES; i++) {
    const h = tileHex(e.p, e.q, i), k = keyOf(h.q, h.r);
    controlled.add(k); owner.delete(k); hexOf.set(k, h);
    const f = e.territory?.owners?.[i];
    if ((!levelAt || levelAt(h.q, h.r) === L3) && Number.isInteger(f) && f >= 0 && f < 6) owner.set(k, { f, d: 0 });
  }
  // close the small pockets a realm leaves (land with at least 4 of its 6 neighbours of one faction), twice
  const land = new Set();
  for (const e of entries) if (e.terrain) for (let i = 0; i < PROVINCE_TILES; i++) { const h = tileHex(e.p, e.q, i); const k = keyOf(h.q, h.r); if (!water.has(k)) { land.add(k); if (!hexOf.has(k)) hexOf.set(k, { q: h.q, r: h.r }); } }
  for (let pass = 0; pass < 2 && grow > 0; pass++) {
    const add = [];
    for (const k of land) {
      if (owner.has(k) || controlled.has(k)) continue;
      const h = hexOf.get(k);
      if (!seen(h.q, h.r)) continue;
      const n = Array(6).fill(0);
      for (const [dq, dr] of EDGE_DIRS) { const o = owner.get(keyOf(h.q + dq, h.r + dr)); if (o) n[o.f]++; }
      const best = n.indexOf(Math.max(...n));
      if (n[best] >= 4) add.push([k, best]);
    }
    for (const [k, f] of add) owner.set(k, { f, d: 9 });
  }
  const fill = [], edge = [];
  for (const [k, o] of owner) {
    const h = hexOf.get(k);
    const c = project(h.q, h.r);
    // (the viewer's own land: no wash of the realm's over its own quarter fill, no rim of the realm's beside its own rim)
    if (o.mine) continue;
    if (!fill[o.f]) fill[o.f] = new Path2D();
    hexPoints(c.x, c.y, 0).forEach(([x, y], i) => (i ? fill[o.f].lineTo(x, y) : fill[o.f].moveTo(x, y)));
    fill[o.f].closePath();
    for (const [dq, dr] of EDGE_DIRS) {
      const nk = keyOf(h.q + dq, h.r + dr);
      const n = owner.get(nk);
      if (n && n.f === o.f) continue;
      if (!n && water.has(nk)) continue;   // a coast is not a frontier
      const e2 = sharedEdge(c, project(h.q + dq, h.r + dr));
      if (!e2) continue;
      if (!edge[o.f]) edge[o.f] = new Path2D();
      edge[o.f].moveTo(e2[0][0], e2[0][1]); edge[o.f].lineTo(e2[1][0], e2[1][1]);
    }
  }
  return { fill, edge, holdings };
}

export const farRes = pxPerWorld => FAR_RES.find(r => r >= pxPerWorld * 0.85) ?? FAR_RES[FAR_RES.length - 1];
/** The side (device px) of a far bitmap made at `res` (sprites.mjs farBitmap: the province and a tile's reach round it). */
export const farSize = res => Math.max(8, Math.ceil(2 * (PROVINCE_CIRCUMRADIUS * 1.08 + RADIUS * 1.6) * res));
/** Steps below FAR_RES that only a view too big for FAR_PIXELS falls back to (farResFor). */
export const FAR_RES_FALLBACK = Object.freeze([0.015, 0.02]);
/**
 * The step for a far view of `count` bitmaps: farRes, or the largest smaller step at which `count` bitmaps fit
 * FAR_PIXELS. (A view whose bitmaps do not fit drops and paints them again every frame: the opening world view of a
 * 129-ring world on a screen of 2 device px per CSS px wants step 0.05 for its ~14,200 provinces, ~29M px against 24M, and stayed
 * at 0.6 frames a second — verify-pr239. Like a tile renderer that lowers its detail when its memory budget is spent,
 * e.g. CesiumJS's memory-adjusted screen space error.)
 */
export function farResFor(pxPerWorld, count = 0) {
  const steps = [...FAR_RES_FALLBACK, ...FAR_RES];
  let i = steps.indexOf(farRes(pxPerWorld));
  while (i > 0 && count * farSize(steps[i]) ** 2 > FAR_PIXELS) i--;
  return steps[i];
}
/** How much a far bitmap made for zoom `z` (CSS px per world px) softens its ground: 1 from afar, almost 0 next to the tile view. */
export const farSoftness = z => { const k = Math.max(0, Math.min(1, (0.46 - z) / 0.28)); return 0.08 + 0.92 * k * k * (3 - 2 * k); };
/** Sprite sets by tile radius (px); anchor = the tile centre on the ground plane. */
export const ART_SIZES = Object.freeze([
  { key: '@0.5x', r: 22, w: 44, h: 52, ax: 22, ay: 31 },
  { key: '@1x', r: 44, w: 88, h: 104, ax: 44, ay: 62 },
  { key: '@2x', r: 88, w: 176, h: 208, ax: 88, ay: 124 },
]);
/** World px from the art's ground-plane anchor down to its top face (H 0.24 × cos(asin 0.76) × R). */
export const TOP_LIFT = 0.24 * Math.sqrt(1 - FLATTEN * FLATTEN) * RADIUS;
const TERRAIN_KEY = { Grassland: 'grassland', Plains: 'plains', Forest: 'forest', Hills: 'hills', Mountain: 'mountain', Water: 'water' };
const SITE_LAND = new Set(['grassland', 'plains', 'forest', 'hills']);
/** Faction index 0..5 (CIV_COLORS order) -> sprite name. */
export const ART_FACTIONS = Object.freeze(['ember', 'tide', 'lumen', 'iron', 'stone', 'verdant']);
/** Neighbour across edge k (axial, r grows downward); edge 0 is the upper-left one. */
const EDGE_DIRS = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]];
const fences = new WeakMap();
/**
 * fix-lp85-fogclip (LP85-4, owner 2026-12-10 Q-LP85-3 (a)): the seen land's clip of one model (kept with its tile list):
 * `clip(g)` clips to the union of every seen tile's hexagon (a Path2D, made once a model, where the page has one).
 * One clip for the whole props pass: a clip toggled tile by tile near the edge measured slower (each clip makes a mask).
 */
export function seenFence(tiles) {
  const kept = fences.get(tiles);
  if (kept) return kept;
  const trace = (p) => { for (const t of tiles) if (!t.cloud && t.lv >= L2) hexPoints(t.x, t.y, 0).forEach(([px, py], j) => (j ? p.lineTo(px, py) : p.moveTo(px, py))); };
  let path = null;
  const fence = { clip(g) {
    if (typeof Path2D === 'function') { if (!path) { path = new Path2D(); trace(path); } g.clip(path); return; }
    g.beginPath(); trace(g); g.clip();
  } };
  fences.set(tiles, fence);
  return fence;
}
/** Strategic-view colours (muted, after Eternum's biome palette and Civ VI's strategic view). */
export const FLAT = Object.freeze({
  grassland: ['#7d9651', '#6d8546'], plains: ['#bfae6c', '#a8985c'], forest: ['#4d6a3b', '#3c5530'],
  hills: ['#8e9a5c', '#737d49'], mountain: ['#8a847a', '#6c675f'], water: ['#467f8c', '#3a6c78'],
});
// (docs/design/uplift 01: at rest the land is the subject and the grid a breath; the lattice where an order can go
// is drawn crisp by map/actions.mjs paintActionGround. It was 0.32; 0.13 made the hexes hard to count at rest, and
// distance is a rule: the design review of 2026-10-24. 0.2 keeps every hex countable and the land still one country.)
const GRID_INK = 'rgba(24,34,26,0.2)';
/** A ground bitmap's box around its province's centre (world px): the tiles and their sprites' cells. */
const GROUND_BOX = Object.freeze({ left: 352, right: 352, top: 258, bottom: 252 });
/** (demo-sea) What GROUND_BOX leaves round a province's outermost tile centres (304.84 / 200.64 world px), rounded up: a sea province's bitmap is the box of its sea tiles' centres and this much round it. */
const SEA_PAD = Object.freeze({ left: 48, right: 48, top: 58, bottom: 52 });
/**
 * (fix-631) A sea bitmap is made at the screen's scale, not the sprite set's: the smallest of these shares of the set's
 * resolution that is at least the screen's (the desktop spectator draws the @1x set at 0.72: its sea bitmaps were twice
 * the pixels it shows, and copying them was a third of its frame's sea cost). A few steps only, so a zoom does not make
 * them again at every step; while the camera moves the province's bitmap of another step stands in.
 */
const SEA_STEPS = Object.freeze([0.5, 0.75, 1]);
/** A nation's land from afar: how strong its wash is on the world chart and nearer, and its one rim (screen px). */
export const REALM_FAR = Object.freeze({ fill: 0.22, fillNear: 0.18, colour: 3.6, ink: 1.4 });
/**
 * (fix-0730-tiles, owner 2026-12-09 07:30 Q-LPT-4 (b): the world reads as nations, not as terrain) Below the tile view
 * (zoom < LOD_EDGES.tileIn 0.5: the far bitmaps) a biome's ground is laid at `far` over the temperate green — about half
 * way back toward green; at the tile view a nation's wash is laid once more at `wash` on a biome's land (snow, mist and
 * ash swallowed the one wash); the world view's village marks get a dark ring of `ring` screen px round the ivory rim
 * (all three only with a tile look set — setTileLook: the walletless demo, and not under ?tiles=off / ?tileart=off).
 */
export const BIOME_WORLD = Object.freeze({ far: 0.5, wash: 0.6, ring: 1 });
/** (Q-LPT-4 (b)) A biome's ground sprite laid at BIOME_WORLD.far over the temperate one, made once per pair: the far
 *  bitmaps draw one sprite a tile, as before. Without a canvas: null (the caller draws the two). */
const fadedOf = new WeakMap();
function fadedGround(img, green) {
  let m = fadedOf.get(img);
  if (!m) { m = new WeakMap(); fadedOf.set(img, m); }
  if (m.has(green)) return m.get(green);
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const cv = w > 0 && h > 0 ? spare(w, h) : null, g = cv?.getContext?.('2d');
  let out = null;
  if (g) { g.drawImage(green, 0, 0, w, h); g.globalAlpha = BIOME_WORLD.far; g.drawImage(img, 0, 0, w, h); g.globalAlpha = 1; out = cv; }
  m.set(green, out);
  return out;
}
/** The relief of the tile view: how much wider and taller than its sprite a mountain or a wood is drawn, about a foot `foot` hex radii below its tile's centre, and how dark its cast shadow is. */
export const RISE = Object.freeze({ mountain: Object.freeze({ w: 1.22, h: 1.42, foot: 0.3, shadow: 0.2 }), forest: Object.freeze({ w: 1.06, h: 1.2, foot: 0.34, shadow: 0 }) });
/**
 * The relief drawn by code (map/relief.mjs, UX brief §12.2, §13.5): which terrain is (hills keep their baked ground: its
 * soft mounds won the side-by-side picture, in the third wave and again in the fourth), how large a mountain and a tree are drawn (units of the hex radius per
 * unit of their own), and the plain ground laid under each (the baked
 * ground of a mountain or a wood has the mountain or the trees painted into it). `?relief=0` shows the baked art
 * (for side-by-side pictures).
 */
export const CODE_RELIEF = Object.freeze({ mountain: true, forest: true });
export const RELIEF_SCALE = Object.freeze({ mountain: 1.06, tree: 1 });
const RELIEF_GROUND = Object.freeze({ mountain: 'hills', forest: 'grassland' });
const RELIEF_OFF = /[?&]relief=0(?:&|$)/.test(globalThis.location?.search ?? '');
/**
 * tile-art: the looks of the ground (map/tilelook.mjs: six pictures of a kind of land instead of three, and the biomes'
 * grounds), VISUAL ONLY. The look is a lazy chunk's object, handed over by the page once it has loaded (the walletless
 * demo: demo/src/tilelook-start.mjs); null until then, and for good on a page that never asks: the first art, as ever.
 */
let LOOK = null;
const ARTS = new Set();
export function setTileLook(look) { LOOK = look ?? null; EDGE_INK = {}; for (const a of ARTS) a.relook(); }
export const tileLook = () => LOOK;
/**
 * tile-water: the looks of the WATER (map/tilewater.mjs: deep, reef, shoal, lake, pond, delta, the biomes' water),
 * VISUAL ONLY. A lazy chunk's object, handed over by the page (the walletless demo: demo/src/tilewater-start.mjs);
 * null until then, and for good on a page that never asks: the water as ever.
 */
let WATER = null;
export function setTileWater(water) { WATER = water ?? null; for (const a of ARTS) a.relook(); }
export const tileWater = () => WATER;
/**
 * multitile-bld: a few headline buildings of the win paths drawn as ONE sprite over 2–3 hexes (map/bigbld.mjs:
 * {version, plan, fade, selected}), VISUAL ONLY. A lazy chunk's object, handed over by the walletless demo
 * (demo/src/bigbld-hud.mjs; ?bigbld=off or ?tiles=off: not handed over); null until then and on every other page:
 * the one-hex art, as ever.
 */
let BIG = null;
export function setBigBuildings(big) {
  BIG = big ?? null;
  // (fix-649b, verify-pr649 F-3: the model is not reset — the plan is made per frame — and a map is repainted only if a
  //  big sprite was drawn on it or one of its tiles could be: a headline building's art on surveyed land, not the
  //  viewer's own village (planBig `shown`). With none, the hook changes nothing of what is painted or when — the
  //  repaint (the map's invalidate) re-reads the world, and main would not have re-read it then)
  for (const a of ARTS) if (a.bigDrawn || (BIG?.art && [...(a.lastModel?.byHex?.values() ?? [])].some(t => !t.cloud && t.lv >= L2 && !t.hero && t.path?.some(id => BIG.art[id])))) a.onLoad();
}
/**
 * demo-sea: the SEA past the open land and the demo's river tiles (map/tilesea.mjs), VISUAL ONLY — the sea lies in the
 * first ring that is not open, where the world has nothing. A lazy chunk's object, handed over by the walletless demo
 * (demo/src/tilesea-start.mjs); null until then and on every other page: the endless sea (map/surround.mjs) past the land.
 */
let SEA = null;
/**
 * (infinite-zoomout, owner r0ze 2026-12-13; im-fade #709's call sites) The sea OUT OF SIGHT thins away into the endless
 * sea from the coast outwards, wandering with the place (map/tilesea.mjs `veil`, SEA_VEIL: seeded, static; a tile in
 * sight keeps its paint). `g` world px, `tiles` the bitmap's sea tiles `[{q, r, x, y, lv}]`, `res` its device px per
 * world px. (`hair`: the cut the chart's sheet has, and 1.5 device px more — the clip's own soft edge must lie outside
 * the paint, or a hairline of the old border is left where the clip covers a pixel only in part.)
 */
const seaVeil = (g, tiles, ringsOpen, res) => SEA?.veil?.(g, tiles, { hexPoints, depth: seaField(ringsOpen).depth, step: Math.sqrt(3) * RADIUS, sight: L3, hair: Math.min(1.6, 0.6 / res) + 1.5 / res }) ?? 0;
export function setTileSea(sea) { SEA = sea ?? null; for (const a of ARTS) a.relook(); }
export const tileSea = () => SEA;
/** (tiles-all) One colour map per biome for tile-edges' code-drawn fringe and reeds (map/tilelook.mjs ink); cleared with the look. */
let EDGE_INK = {};
/** (on-tile props) A sprite's whole cell at @1x, when its roster gives no opaque box. */
const TP_CELL = Object.freeze([0, 0, 88, 104]);
/** Terrain whose props lie low (tufts, flowers, stones, what floats): at the tile view they are part of the still ground. */
const LOW_PROPS = new Set(['grassland', 'plains', 'hills', 'water']);
/** Terrain whose props stand tall enough to cover a host on the tile behind. */
const TALL = new Set(['mountain', 'forest']);
const spare = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : null);
/**
 * (verify-pr613, the spectator's draw cost) An on-tile prop's opaque box, cut out of its sprite and scaled ONCE to a
 * step at or just above its width on screen (`wantW` device px; steps as relief.mjs reliefSprite's, never smaller than
 * shown). The spectator sees every tile unfogged, so it drew hundreds of props a frame, each a scaled copy out of the
 * whole @1x/@2x sprite — the +37 % draw time against main. null: shown at about the sprite's own size (draw it as is).
 */
const TP_STEPS = Object.freeze([10, 14, 20, 28, 38, 52, 70, 94, 126, 168, 224]);
const tpCuts = new WeakMap();
export function tpCut(pic, b, f, wantW) {
  if (!pic || typeof pic !== 'object' || !(wantW > 0)) return null;
  const sw = (b[2] - b[0]) * f, sh = (b[3] - b[1]) * f;
  let w;
  for (const v of TP_STEPS) if (v >= wantW * 0.97) { w = v; break; }
  if (!(sw > 0 && sh > 0) || w === undefined || w >= sw * 0.8) return null;
  // (perf-tiles: kept per picture, per box (the roster's own array) and per width — no key string for each prop of a frame)
  let byBox = tpCuts.get(pic);
  if (!byBox) tpCuts.set(pic, (byBox = new Map()));
  let m = byBox.get(b);
  if (!m) byBox.set(b, (m = new Map()));
  const have = m.get(w);
  if (have !== undefined) return have;
  const h = Math.max(1, Math.round((w * sh) / sw)), cv = spare(w, h), c = cv?.getContext?.('2d');
  if (c) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(pic, b[0] * f, b[1] * f, sw, sh, 0, 0, w, h); }
  const out = c ? settled(cv) : null;
  m.set(w, out);
  return out;
}
/**
 * A context that takes every call and shows nothing. The opening prepares its first picture into it (map/fmap.mjs):
 * the sprites are asked for, the bitmaps of the ground, of the relief and of the sea are made and kept, and nothing
 * is shown before it is there. Whatever is set on it is dropped; what it is asked for is a function that does nothing.
 * One call does something: `drawImage` draws its source onto a canvas of one pixel. A canvas off the page keeps what
 * was drawn on it as a list of strokes until it is first used, and a sprite is decoded when it is first drawn; drawn
 * here, both are made now, in a frame nobody is waiting for, and not in the frame that first shows the land.
 */
export const INERT_CTX = (() => {
  const grad = { addColorStop() {} }, flat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  let dot;
  // (a source is drawn once a frame, however often the picture uses it: a sprite that has loaded once and for all; a
  // canvas once in every frame, as it may have been painted again since. `INERT_CTX.frame()` begins a frame)
  const seen = new WeakMap();
  let stamp = 1;
  const realise = (img) => {
    if (!img || typeof img !== 'object') return;
    const still = 'naturalWidth' in img, at = seen.get(img);
    if (at === stamp || (still && at)) return;
    seen.set(img, stamp);
    if (dot === undefined) { const cv = spare(1, 1); dot = cv?.getContext?.('2d') ?? null; }
    // (one pixel of the source onto the one pixel: nothing is scaled, and the source must still be whole to give it)
    try { dot?.drawImage(img, 0, 0, 1, 1, 0, 0, 1, 1); } catch { /* a source that cannot be drawn yet */ }
  };
  const t = { canvas: null, drawImage: realise, frame: () => { stamp++; }, createLinearGradient: () => grad, createRadialGradient: () => grad, createConicGradient: () => grad, createPattern: () => null, measureText: () => ({ width: 0 }), getTransform: () => ({ ...flat }), getImageData: () => null, createImageData: () => null, getLineDash: () => [] };
  return new Proxy(t, { get: (o, k) => (k in o ? o[k] : (o[k] = () => {})), set: () => true });
})();
/** Holding tiers by the account's TIER byte (0..3). */
export const ART_TIERS = Object.freeze(['hamlet', 'town', 'city', 'stronghold']);
/** Host sprites (1x: 32 x 34, anchor 16,22 on the ground plane) and the six slots around a hex centre (hosts.py). */
const HOST_SIZES = { '@1x': { w: 32, h: 34, ax: 16, ay: 22 }, '@2x': { w: 64, h: 68, ax: 32, ay: 44 } };
const SLOT_ANG = [270, 210, 330, 150, 30, 90].map((d) => (d * Math.PI) / 180);
const SLOT_R = 0.46;
/** Below this on-screen tile radius hosts are chips, not figures (LOD.md, tile S). */
export const HOST_FIGURE_MIN_R = 35;
/** A player's character beside its village is drawn down to this on-screen tile radius (the viewer's own is some 1.7 radii tall: 34 px there, where a host's figure would be 13; another player's, drawn in proportion to its smaller village, from the radius at which it is as tall). */
export const CHARACTER_FIGURE_MIN_R = 20;
/** Stance by its plaintext byte (0..3, rules stance.rs); fates 3 bounced, 4 retreated, 5 destroyed read as disarray. */
export const ART_STANCES = Object.freeze(['hold', 'assault', 'flank', 'brace']);
const BROKEN_FATES = new Set([3, 4, 5]);
/** Ring-open moment: 8 dissolve frames of 90 ms, the gold edge glow levels per frame (fog.py). */
const OPEN_FRAME_MS = 90;
const OPEN_GLOW = [null, 0, 1, 2, 2, 3, 3, 3, 2, 1, 0];
const now = () => (globalThis.performance?.now?.() ?? Date.now());
/** Relations (clash.rs): bit a*8+b set = a and b are not hostile (peace, NAP or alliance). */
const peaceful = (rel, a, b) => { try { return ((BigInt(rel ?? 0) >> BigInt((a % 8) * 8 + (b % 8))) & 1n) === 1n; } catch { return false; } };
const roadBit = (mask, i) => { try { return mask !== undefined && mask !== null && ((BigInt(mask) >> BigInt(i)) & 1n) === 1n; } catch { return false; } };

/** Axial hexes from a to b inclusive (cube lerp). */
function hexLine(a, b) {
  const n = Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0;
    const x = a.q + (b.q - a.q) * t + 1e-6, z = a.r + (b.r - a.r) * t + 1e-6, y = -x - z;
    let rx = Math.round(x), rz = Math.round(z), ry = Math.round(y);
    const dx = Math.abs(rx - x), dz = Math.abs(rz - z), dy = Math.abs(ry - y);
    if (dx > dz && dx > dy) rx = -rz - ry; else if (dz > dy) rz = -rx - ry;
    out.push({ q: rx, r: rz });
  }
  return out;
}

/** The edge (0..5) whose direction from (x, y) points closest to (tx, ty). */
function edgeToward(x, y, tx, ty) {
  let best = 3, dot = -Infinity;
  EDGE_DIRS.forEach(([dq, dr], k) => {
    const o = project(dq, dr);
    const d = (o.x * (tx - x) + o.y * (ty - y)) / Math.hypot(o.x, o.y);
    if (d > dot) { dot = d; best = k; }
  });
  return best;
}

export function artSize(r) {
  return ART_SIZES.find((s) => s.r >= r) ?? ART_SIZES[ART_SIZES.length - 1];
}
export const artVariant = (q, r) => 1 + ((((q * 7 + r * 13) % 3) + 3) % 3);
const keyOf = (q, r) => `${q},${r}`;

/** The two corners two neighbouring hexes share (world px), or null. */
function sharedEdge(a, b) {
  const pa = hexPoints(a.x, a.y, 0), pb = hexPoints(b.x, b.y, 0);
  const out = pa.filter(([x, y]) => pb.some(([u, v]) => Math.abs(u - x) < 0.5 && Math.abs(v - y) < 0.5));
  return out.length === 2 ? out : null;
}

/** The overview's site identity, including PSFOV2 kinds (its legacy prefix cannot encode a Free City). */
export const overviewArtKey = rec => rec ? `${rec.control ?? ''}:${rec.owners.join('')}${rec.sites.join('')}|${rec.siteKinds?.join('') ?? ''}` : '';

/**
 * ⑭ R2 (centre-free season, conquest byte 81 = 1): rings 0-1 are ordinary land, so ring 1 has no Seat camps and its
 * province centres draw their own tiles. Set by the page when it reads the Season (app.mjs); off (the Seats drawn,
 * as before) until then and in every season that keeps its centre.
 */
let CENTRE_LAND = false;
export function setCentreLand(on) { CENTRE_LAND = on === true; }
export const centreLand = () => CENTRE_LAND;

export class SpriteArt {
  /** `onLoad`: something still changed (art arrived): repaint all. `onTick`: an animation frame is due. */
  constructor({ onLoad = () => {}, onTick = onLoad, base = BASE } = {}) {
    this.onLoad = onLoad;
    this.onTick = onTick;
    onMiniLoad(onLoad);
    // (WYL-16 roster: a battle sheet arriving repaints too — the riderless horse of a battle's aftermath is drawn from it)
    onBattleSheetLoad(onLoad);
    ARTS.add(this);
    this.base = base;
    this.images = new Map();
    // (perf-tiles: the sprites that are here, by set, size and name — the draw asks for thousands a frame without a key string)
    this.ready = new Map();
    this.outlines = new Map();
    this.thumbs = new Map();
    this.misses = 0;
    /** Sprites asked for and not here yet. */
    this.loading = 0;
    this.farCache = new Map();   // "P,Q@res|state" → {cv, x, y, w, h, px}
    this.farLast = new Map();    // "P,Q" → the last bitmap painted for it (shown while a newer one waits)
    this.farPixels = 0;
    this.groundCache = new Map();   // "P,Q@set|state" → {cv, x, y, w, h, px}
    this.groundPixels = 0;
    this.seaCache = new Map();      // (demo-sea) the same for the provinces of the sea, apart from the land's (SEA_PIXELS)
    this.seaPixels = 0;
    loadTileEdges(() => this.onLoad());
  }

  /**
   * tile-art: whether tile `t` wears the temperate look whatever its climate — it is in the viewer's home province
   * (Q-VPR608-1 (b)) or within two tiles of one of the viewer's own villages (owner 2026-12-09 00:44, Q-VPR613-1 (b):
   * a village on the edge of its province had lava one tile away). A look rule only: no rule, number or yield reads it.
   */
  homeLook(t) { return this.homeProv === `${t.p},${t.pq}` || (!!LOOK && this.homeNear?.length > 0 && LOOK.near(t.q, t.r, this.homeNear)); }

  /** tile-art: the look of the ground changed (setTileLook): every kept picture of the ground is of the old look. */
  relook() {
    this.groundCache.clear(); this.groundPixels = 0;
    this.seaCache.clear(); this.seaPixels = 0;
    this.farCache.clear(); this.farLast.clear(); this.farPixels = 0;
    this.modelSig = null;
    this.onLoad();
  }
  /** What map/tileedges.mjs has laid on this page, or null while it is not here (tile-edges-check.mjs). */
  edgeStats() { return tileEdgesOn(); }

  /**
   * Ask for the sprites any land of the tile view is made of (the ground of every kind of tile, what lies low on it,
   * the shores, a free site) in the set `size`, ahead of the first picture: asked for while the page still reads the
   * viewer's record, they are here by the time the map knows where to open. Some 0.6 MB at the largest set.
   */
  warm(size) {
    if ((this.warmed ??= new Set()).has(size) || typeof Image === 'undefined') return;
    this.warmed.add(size);
    const had = this.misses;
    for (const n of ['grassland', 'plains', 'hills', 'water']) for (let v = 1; v <= 3; v++) {
      this.image('terrain', size, `${n}_${v}`); this.image('props', size, `${n}_${v}`);
      if (n !== 'water') { this.image('sites', size, `${n}_${v}`); this.image('sites_props', size, `${n}_${v}`); }
    }
    for (let e = 0; e < 6; e++) { this.image('overlays', size, `shore_${e}`); this.image('overlays', size, `beach_${e}`); }
    this.image('holdings', size, 'site');
    // (and the nations' territory: its wash and its plain border, the six of them)
    for (const f of ART_FACTIONS) { this.image('factions', size, `wash_${f}`); for (let e = 0; e < 6; e++) this.image('factions', size, `border_${f}_${e}_own`); }
    this.misses = had;
    // (decoded as they arrive, off the page's own thread: the first picture does not stop to decode sixty sprites)
    for (const rec of this.images.values()) if (!rec.ok && typeof rec.img.decode === 'function') rec.img.decode().catch(() => {});
  }

  /** Drop the ground bitmaps used longest ago until the cache is inside its budget; those of the pass `pass` (the picture being painted) and of the one before it stay while there is room at all. */
  trimGround(pass) {
    while (this.groundPixels > GROUND_PIXELS && this.groundCache.size > 1) {
      let [ok, ov] = this.groundCache.entries().next().value;
      // (used in this pass or the one before it: a province further down this pass's own list has not been reached yet)
      if (ov.pass >= pass - 1 && this.groundPixels <= GROUND_PIXELS_MAX) break;
      // (fix-631b, demo-sea: a picture larger than the cache — the desktop spectator's — drops a bitmap it still uses
      //  and makes it again at its next remake, every two seconds. The one used longest ago was dropped, and along the
      //  sea's coast that is a province whose shores cost a third more to make; with the sea on, the one that was
      //  cheapest to make (`cost`, ms: made + first drawn; the one just made has none yet, and stays) goes instead —
      //  one already drawn in this pass is made again at the next remake, one further down at its turn in this one.
      //  The same bitmaps, made again less dearly; every other page keeps the oldest-first rule)
      if (SEA && ov.pass >= pass - 1) {
        let best = null;
        // (one already drawn in this pass first: dropping one further down makes it again in this very pass, and that one drops another)
        const rank = v => (v.pass === pass ? 0 : 1);
        for (const [k, v] of this.groundCache) if (v.cost !== undefined && (!best || rank(v) < rank(best[1]) || (rank(v) === rank(best[1]) && v.cost < best[1].cost))) best = [k, v];
        if (best) [ok, ov] = best;
      }
      this.groundCache.delete(ok); this.groundPixels -= ov.px;
    }
  }
  /**
   * (demo-sea) Room for a sea bitmap of `px` pixels in the sea's cache? The ones used longest ago go first; one that the
   * picture being painted (`pass`) or the one before it uses is never dropped — then there is no room, and the caller
   * draws that province's sea tile by tile (no bitmap is made again every frame).
   */
  seaRoom(px, pass) {
    // (the rule itself is the sea's own, in its lazy chunk: map/tilesea.mjs `room`)
    const r = SEA?.room?.(this.seaCache, this.seaPixels, px, pass, SEA_PIXELS);
    if (!r) return false;
    this.seaPixels = r.used;
    return r.ok;
  }
  /** (fix-631) The newest sea bitmap this province of the sea has, of any step or state, or null. */
  seaStale(e) { let v = null; const pre = `${e.p},${e.q}@`; for (const [k, b] of this.seaCache) if (k.startsWith(pre)) v = b; return v; }
  /** The newest bitmap this province had, at any resolution or state (a stand-in while a new one waits its turn). */
  farStale(e) { return this.farLast.get(`${e.p},${e.q}`) ?? null; }
  /** A ground bitmap of the tile view for this province, of any sprite set and state (the newest), or null. */
  groundStale(e) {
    const pre = `${e.p},${e.q}@`;
    let hit = null;
    for (const [k, v] of this.groundCache) if (k.startsWith(pre)) hit = v;
    return hit;
  }

  /**
   * The far view of one province (world and province LOD): the real tile
   * art — terrain, shores, rivers, roads, forests and peaks, holdings and the
   * factions' territory with its borders — painted once into a bitmap at
   * `res` device px per world px and kept until its holdings change. A
   * bitmap painted while some art was still loading is used but not kept.
   * The cache holds at most FAR_PIXELS pixels (oldest dropped first).
   *
   * With a survey (map/survey.mjs) a province is one of three things. Nothing
   * of it surveyed: a sheet of chart,
   * cheap, painted at once. All of it in sight: the painted bitmap, as ever.
   * Else: the painted bitmap of its surveyed tiles is kept on its own (it
   * changes only when a tile becomes surveyed), and the survey is laid over a
   * copy of it — the muted land out of sight, the chart, the soft edge — so a
   * host that moves repaints no land, only that overlay.
   */
  farKey(e, res, stateKey, sv) {
    const raw = `${e.p},${e.q}@${res}|${!sv ? e.fog : sv.kind === 'mixed' ? `m${sv.sig2}` : sv.kind}|${sv?.kind === 'chart' ? '' : stateKey}`;
    return { raw, key: sv?.kind === 'mixed' ? `${raw}|${sv.sig}` : raw };
  }
  farBitmap(e, { res, dpr = 1, terrainAt, fogAt, alliedPairs = [], stateKey = '', canPaint = () => true, survey = null }) {
    const sv = survey && !survey.showAll && e.fog !== 'unopened' ? survey.province(e.p, e.q) : null;
    const { raw: rk, key: k } = this.farKey(e, res, stateKey, sv);
    const hit = this.farCache.get(k);
    if (hit) { this.farCache.delete(k); this.farCache.set(k, hit); return hit; }
    // painting is costly: within the frame's budget only (the rest next frame, an older bitmap or the flat one meanwhile)
    if (!canPaint() && sv?.kind !== 'chart') return this.farStale(e, res) ?? null;
    if (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined') return null;
    const c = provincePixel(e.p, e.q);
    const half = PROVINCE_CIRCUMRADIUS * 1.08 + RADIUS * 1.6;
    const size = farSize(res);
    const box = { x: c.x - half, y: c.y - half, w: 2 * half, h: 2 * half };
    const canvas = () => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size }));
    const world = g => g.setTransform(res, 0, 0, res, (half - c.x) * res, (half - c.y) * res);
    const keep = (key, v) => {
      v.key = key;
      this.farCache.set(key, v);
      this.farPixels += v.px;
      while (this.farPixels > FAR_PIXELS && this.farCache.size > 1) { const [ok, ov] = this.farCache.entries().next().value; this.farCache.delete(ok); this.farPixels -= ov.px; }
    };
    const sheet = (ink = true) => {
      const cv = canvas(), g = cv.getContext('2d');
      world(g);
      const names = (q, r) => { const n = terrainAt(q, r); return n === 'cloud' ? null : n; };
      // (infinite-zoomout: a province of the sea is a sheet of its SEA tiles only — the tiles past the sea's own edge are the
      //  endless sea, as in the tile view; the whole 61-tile sheet drew the first closed ring's outline round the world)
      const all = Array.from({ length: PROVINCE_TILES }, (_, i) => { const h = tileHex(e.p, e.q, i), at = project(h.q, h.r); return { q: h.q, r: h.r, x: at.x, y: at.y, name: TERRAIN_KEY[e.names?.[e.terrain?.[i]]] ?? 'plains' }; });
      paintChart(g, e.sea && SEA ? all.filter(t => SEA.isSea(t.q, t.r, e.seaRings)) : all, { res, nameAt: names, own: true, ink });
      return { cv, g };
    };
    // (infinite-zoomout: a sea province's sea tiles with the survey's level of each, for the veil)
    const farSea = () => { const out = []; for (let i = 0; i < PROVINCE_TILES; i++) { const h = tileHex(e.p, e.q, i); if (!SEA?.isSea(h.q, h.r, e.seaRings)) continue; const at = project(h.q, h.r); out.push({ q: h.q, r: h.r, x: at.x, y: at.y, lv: survey?.levelAt?.(h.q, h.r) ?? 0 }); } return out; };
    if (sv?.kind === 'chart') {
      // (counted from before the sheet: its chart reads the neighbours' terrain, and one that waits for the next
      // frame, terrainLookup's `onWait`, is a miss like a sprite on its way: the bitmap is shown, not kept)
      const had = this.misses;
      this.misses = 0;
      const { cv, g } = sheet();
      this.paint(g, [e], { zoom: res, dpr: 1, terrainAt, fogAt, alliedPairs, far: 'props', survey });
      if (e.sea) { world(g); seaVeil(g, farSea(), e.seaRings, res); }
      const v = { cv, ...box, px: size * size };
      if (this.misses === 0) keep(k, v);
      this.misses += had;
      this.farLast.set(`${e.p},${e.q}`, v);
      return v;
    }
    let rawBitmap = this.farCache.get(rk) ?? null;
    if (!rawBitmap) {
      const cv = canvas();
      const g = cv.getContext('2d');
      world(g);
      this.misses = 0;
      // the ground on its own, softened so the tiles melt into land (no hex mosaic), then the props, holdings and territory sharp on top
      const gcv = canvas();
      const gg = gcv.getContext('2d');
      world(gg);
      this.paint(gg, [e], { zoom: res, dpr: 1, terrainAt, fogAt, alliedPairs, far: 'ground', survey });
      // how soft: a land from afar; toward the near view the softening lets go, so the picture is already
      // close to the tiles when the level of detail changes (no blurred band before the diorama)
      const soft = farSoftness(res / dpr);
      const blur = Math.max(0.6, Math.min(7 * dpr, RADIUS * res * 0.32 * soft));
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(gcv, 0, 0);   // sharp underneath: the province's edge stays solid where it meets the next
      if ('filter' in g && soft > 0.05) { g.filter = `blur(${blur.toFixed(2)}px) saturate(1.08)`; g.globalAlpha = 0.9 * Math.sqrt(soft); g.drawImage(gcv, 0, 0); g.filter = 'none'; g.globalAlpha = 1; }
      g.restore();
      this.paint(g, [e], { zoom: res, dpr: 1, terrainAt, fogAt, alliedPairs, far: 'props', survey });
      rawBitmap = { cv, ...box, px: size * size, whole: this.misses === 0 };
      if (rawBitmap.whole) keep(rk, rawBitmap);
    }
    let v = rawBitmap;
    if (sv?.kind === 'mixed') {
      // the survey over a copy of the painted province
      const cv = canvas(), g = cv.getContext('2d');
      g.drawImage(rawBitmap.cv, 0, 0);
      // (the two sheets read the neighbours' terrain too: a copy made while one of them waits is not kept either)
      const before = this.misses;
      applySurvey(g, { box, res, survey, sig: sv.sig, chart: sheet().cv, plain: sheet(false).cv });
      if (e.sea) { world(g); seaVeil(g, farSea(), e.seaRings, res); }
      v = { cv, ...box, px: size * size };
      if (rawBitmap.whole !== false && this.misses === before) keep(k, v);
    }
    this.farLast.set(`${e.p},${e.q}`, v);
    return v;
  }

  /**
   * A sprite: the image once it has loaded. Until then the same sprite of another size that is already
   * here stands in (every size has the same cell, so it is drawn into the same place), and the miss is
   * counted: a picture painted with stand-ins is shown but not kept.
   */
  image(set, size, name) {
    let bySize = this.ready.get(set);
    if (!bySize) this.ready.set(set, (bySize = new Map()));
    let byName = bySize.get(size);
    if (!byName) bySize.set(size, (byName = new Map()));
    const hit = byName.get(name);
    if (hit) return hit;
    const key = `${set}/${size}/${name}`;
    const have = this.images.get(key);
    if (have?.ok) { byName.set(name, have.img); return have.img; }
    this.misses++;
    if (!have && typeof Image !== 'undefined') {
      const img = new Image();
      const rec = { img, ok: false };
      this.images.set(key, rec);
      this.loading++;
      // (`loading` is what the opening counts; a sprite that fails is not waited for)
      img.onload = () => { rec.ok = true; this.loading--; this.onLoad(); };
      img.onerror = () => { if (!rec.ok && !rec.failed) { rec.failed = true; this.loading--; } };
      img.src = new URL(`${key}.webp`, this.base).href;
    }
    for (const o of ART_SIZES) { const other = o.key === size ? null : this.images.get(`${set}/${o.key}/${name}`); if (other?.ok) return other.img; }
    return null;
  }

  /** The province's outline along its tile edges, as segments (world px); cached. */
  outline(p, q) {
    const k = keyOf(p, q);
    if (this.outlines.has(k)) return this.outlines.get(k);
    const segs = [];
    for (let i = 0; i < PROVINCE_TILES; i++) {
      const h = tileHex(p, q, i);
      const a = project(h.q, h.r);
      for (const [dq, dr] of EDGE_DIRS) {
        const n = { q: h.q + dq, r: h.r + dr };
        const at = locate(n.q, n.r);
        if (at.p === p && at.q === q) continue;
        const e = sharedEdge(a, project(n.q, n.r));
        // (for the survey: the higher level of the two tiles the segment lies between)
        // (`nr`: the ring of the province on the other side — infinite-zoomout: no chart border faces the surround)
        if (e) { e.lv = sv => Math.max(sv.levelAt(h.q, h.r), sv.levelAt(n.q, n.r)); e.nr = ringOf(at.p, at.q); segs.push(e); }
      }
    }
    const path = typeof Path2D === 'undefined' ? null : new Path2D();
    const fill = typeof Path2D === 'undefined' ? null : new Path2D();
    if (path) for (const [[x0, y0], [x1, y1]] of segs) { path.moveTo(x0, y0); path.lineTo(x1, y1); }
    if (fill) for (let i = 0; i < PROVINCE_TILES; i++) {
      const h = tileHex(p, q, i);
      const { x, y } = project(h.q, h.r);
      hexPoints(x, y, -0.3).forEach(([px, py], j) => (j ? fill.lineTo(px, py) : fill.moveTo(px, py)));
      fill.closePath();
    }
    const v = { path, fill, segs };
    this.outlines.set(k, v);
    return v;
  }

  /**
   * Boundary (halo, then ink) along the tile edges, plus the fog veil over the tiles. With a survey
   * (`sv` the province's summary) the part of the boundary that runs over the chart is a quiet sepia
   * line, as a chart draws a border; a selected province keeps the whole two-tone line.
   */
  frame(ctx, { p, q, fog, selected, zoom, sv = null, survey = null }) {
    const o = this.outline(p, q);
    if (!o.path) return;
    const a = FOG[fog] ?? 0;
    if (a > 0 && fog !== 'unopened') { ctx.fillStyle = `rgba(233,229,216,${a})`; ctx.fill(o.fill); }
    const ink = selected ? 4 : 1.25;
    let over = o.path, chart = null;
    if (sv && !selected && sv.kind !== 'sight' && typeof Path2D !== 'undefined') {
      // (infinite-zoomout, manager 10:20: the chart's sepia border is not drawn where the other side is no open
      //  province — the surround lies there, and that line was the battlefield's hex-stepped outline. Borders between
      //  two provinces, over painted land, and a selected province's are drawn as before)
      const rings = this.lastRings;
      const inner = sg => !(Number.isInteger(rings) && sg.nr >= rings);
      if (sv.kind === 'chart') {
        over = null;
        if (o.chartIn?.rings !== rings) { const pth = new Path2D(); for (const sg of o.segs) if (inner(sg)) { pth.moveTo(sg[0][0], sg[0][1]); pth.lineTo(sg[1][0], sg[1][1]); } o.chartIn = { rings, path: pth }; }
        chart = o.chartIn.path;
      } else {
        // which segments have paint on either side (kept until the province's survey changes)
        if (o.parts?.sig !== sv.sig || o.parts?.rings !== rings) {
          const on = new Path2D(), off = new Path2D();
          for (const sg of o.segs) { const lit = sg.lv(survey) >= L2; if (!lit && !inner(sg)) continue; const t = lit ? on : off; t.moveTo(sg[0][0], sg[0][1]); t.lineTo(sg[1][0], sg[1][1]); }
          o.parts = { sig: sv.sig, rings, on, off };
        }
        over = o.parts.on; chart = o.parts.off;
      }
    }
    ctx.lineCap = 'round';
    if (chart) { ctx.strokeStyle = 'rgba(96,80,48,0.5)'; ctx.lineWidth = 1.5 / zoom; ctx.stroke(chart); }
    if (over) {
      // over painted land a border is quiet ink with a breath of pale beside it (it read as a white crack across
      // the diorama); the selected province keeps the whole two-tone line
      const was = ctx.globalAlpha;
      ctx.globalAlpha = was * (selected ? 1 : 0.26); ctx.strokeStyle = BOUNDARY_HALO; ctx.lineWidth = (ink + (selected ? 2 : 1.5)) / zoom; ctx.stroke(over);
      ctx.globalAlpha = was * (selected ? 1 : 0.6); ctx.strokeStyle = BOUNDARY_INK; ctx.lineWidth = ink / zoom; ctx.stroke(over);
      ctx.globalAlpha = was;
    }
    ctx.lineCap = 'butt';
  }

  /** A cached strategic bitmap of a province: flat hexes with small terrain marks. */
  thumb(p, q, t, pxPerWorld) {
    const res = pxPerWorld > 0.3 ? 0.6 : 0.22;
    const k = `${p},${q}@${res}`;
    if (this.thumbs.has(k)) return this.thumbs.get(k);
    if (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined') return null;
    const c = provincePixel(p, q);
    const half = PROVINCE_CIRCUMRADIUS * 1.12;
    const size = Math.ceil(2 * half * res);
    const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
    const g = cv.getContext('2d');
    g.setTransform(res, 0, 0, res, (half - c.x) * res, (half - c.y) * res);
    for (let i = 0; i < PROVINCE_TILES; i++) {
      const h = tileHex(p, q, i);
      const { x, y } = project(h.q, h.r);
      const name = TERRAIN_KEY[t.names?.[t.terrain[i]]] ?? 'plains';
      const [fill, dark] = FLAT[name];
      polygon(g, hexPoints(x, y, -0.4), fill, null);
      g.fillStyle = dark; g.strokeStyle = dark; g.lineWidth = 3;
      if (name === 'forest') for (const [dx, dy] of [[-12, 4], [0, -6], [12, 4]]) { g.beginPath(); g.moveTo(x + dx, y + dy - 9); g.lineTo(x + dx + 7, y + dy + 5); g.lineTo(x + dx - 7, y + dy + 5); g.closePath(); g.fill(); }
      else if (name === 'mountain') { g.beginPath(); g.moveTo(x - 16, y + 9); g.lineTo(x - 2, y - 14); g.lineTo(x + 6, y - 2); g.lineTo(x + 10, y - 8); g.lineTo(x + 20, y + 9); g.closePath(); g.fill(); g.fillStyle = '#e9e6de'; g.beginPath(); g.moveTo(x - 6, y - 7); g.lineTo(x - 2, y - 14); g.lineTo(x + 2, y - 7); g.closePath(); g.fill(); }
      else if (name === 'hills') { g.beginPath(); g.arc(x - 7, y + 6, 9, Math.PI, 0); g.arc(x + 9, y + 7, 7, Math.PI, 0); g.stroke(); }
      else if (name === 'water') { g.beginPath(); g.moveTo(x - 12, y); g.quadraticCurveTo(x - 6, y - 5, x, y); g.quadraticCurveTo(x + 6, y + 5, x + 12, y); g.stroke(); }
      polygon(g, hexPoints(x, y, 0), null, GRID_INK, 1.2 / res);
    }
    const v = { cv, x: c.x - half, y: c.y - half, w: 2 * half, h: 2 * half };
    this.thumbs.set(k, v);
    if (this.thumbs.size > 400) this.thumbs.delete(this.thumbs.keys().next().value);
    return v;
  }

  /** Province/world LOD: a far bitmap per province (the land itself), then the labels a map has. */
  paintFar(ctx, entries, { zoom, dpr = 1, terrainAt, fogAt, alliedPairs = [], recs = new Map(), lod = 'world', lens = 'realm', passing = false, resZoom = zoom, survey = null, budget = FAR_BUDGET_MS }) {
    const limited = !!survey && !survey.showAll;
    const svOf = e => (limited && e.fog !== 'unopened' ? survey.province(e.p, e.q) : null);
    // `passing`: the camera is on its way through this zoom: a province that has any bitmap keeps it for now,
    // and what must be painted is painted for `resZoom` (the further of here and where the camera is going)
    // (the step all of them fit FAR_PIXELS at: a province surveyed in part keeps two bitmaps, its land and the copy
    // with the survey over it)
    let count = 0;
    for (const e of entries) count += svOf(e)?.kind === 'mixed' ? 2 : 1;
    const res = farResFor(resZoom * dpr, count);
    const t0 = now();
    let deferred = 0;
    let stale = false;
    const canPaint = () => !(passing && stale) && now() - t0 < budget;
    // nearest the centre of the view first, so what the eye is on is painted first
    for (const e of entries.slice().sort((a, b) => (a.dist ?? 0) - (b.dist ?? 0))) {
      const state = e.rec ? overviewArtKey(e.rec) + (e.prov ? (e.prov.siteMirror ?? []).map(m => `${m.state}${m.tier}`).join('') : (e.tiers ?? []).join('')) : '';
      stale = !!this.farStale(e);
      // (the cloud sea is pale from the first frame: while its sprites are on their way the table must not show through as a dark hole)
      if (SEA_DRAWN && e.fog === 'unopened') { const o = this.outline(e.p, e.q); if (o?.fill) { ctx.fillStyle = '#dfe4e3'; ctx.fill(o.fill); } }
      const b = this.farBitmap(e, { res, dpr, terrainAt, fogAt, alliedPairs, stateKey: `${state}|${e.territoryMode ? `${e.territory?.owners?.join(',') ?? '?'}:${survey?.province(e.p, e.q)?.sig ?? ''}` : ''}`, canPaint, survey });
      if (!b) {
        deferred++;
        // not painted yet: the tile view's ground of this province when it is at hand (coming out of the tile
        // view it is), else the flat stand-in
        const near = this.groundStale(e);
        if (near) { ctx.imageSmoothingEnabled = true; ctx.drawImage(near.cv, near.x, near.y, near.w, near.h); }
        else if (e.t ?? e.terrain) { const th = this.thumb(e.p, e.q, e.t ?? e, zoom * dpr); if (th) ctx.drawImage(th.cv, th.x, th.y, th.w, th.h); }
        continue;
      }
      if (b.key !== this.farKey(e, res, state, svOf(e)).key) deferred++;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(b.cv, b.x, b.y, b.w, b.h);
    }
    /** How many provinces of the last far view still wait for their bitmap (the map holds a dissolve for them). */
    this.farPending = deferred;
    if (deferred && !this.farTimer) this.farTimer = setTimeout(() => { this.farTimer = null; this.onLoad(); }, 16);
    // province edges only where provinces are the unit of play (faint, never a board grid)
    // (infinite-zoomout: not round a province of the demo's sea — no province of play, and its outline ran far out over
    //  the endless sea, the first closed ring's hex-stepped rosette again; the tile view draws none there either)
    if (lod === 'province') for (const e of entries) {
      if (e.fog === 'unopened' || e.sea) continue;
      const o = this.outline(e.p, e.q);
      if (!o.path) continue;
      // (on the chart a border is a sepia line)
      const onChart = svOf(e)?.kind === 'chart';
      // (infinite-zoomout: on the chart, not along a side that faces no open province — see frame)
      let line = o.path;
      if (onChart && Number.isInteger(this.lastRings) && typeof Path2D !== 'undefined') {
        if (o.chartIn?.rings !== this.lastRings) { const pth = new Path2D(); for (const sg of o.segs) if (!(sg.nr >= this.lastRings)) { pth.moveTo(sg[0][0], sg[0][1]); pth.lineTo(sg[1][0], sg[1][1]); } o.chartIn = { rings: this.lastRings, path: pth }; }
        line = o.chartIn.path;
      }
      ctx.strokeStyle = onChart ? 'rgba(96,80,48,0.34)' : 'rgba(24,30,26,0.22)'; ctx.lineWidth = 1.4 / zoom; ctx.stroke(line);
      // (the selected province: ivory over ink; gold is kept for what is the viewer's own)
      if (e.selected) { ctx.strokeStyle = 'rgba(14,22,20,.7)'; ctx.lineWidth = 5.5 / zoom; ctx.stroke(o.path); ctx.strokeStyle = '#f4efe0'; ctx.lineWidth = 2.6 / zoom; ctx.stroke(o.path); }
    }
    // realms, hosts and free sites: of the land the viewer has surveyed (hosts: of provinces in sight)
    const levelAt = limited ? survey.levelAt : null;
    const own = limited && survey.villages?.length ? new Set(survey.villages.map(v => `${v.p},${v.q},${v.tile}`)) : null;
    if (lens === 'realm') paintControlWash(ctx, entries, (p, q) => this.outline(p, q), lod);
    if (lens !== 'land') this.paintRealms(ctx, entries, { zoom, lod, lens, levelAt, rev: limited ? survey.rev : 0, own });
    if (lens === 'war') paintWarLens(ctx, limited ? entries.filter(e => svOf(e)?.max === L3) : entries, zoom);
    if (lens === 'settle') paintSettleLens(ctx, entries, zoom, levelAt);
    // a clash this bell: a small crossed-swords mark, at province detail only (the world view stays a map)
    if (lod === 'province') for (const e of entries) {
      // (the mark stands on the province's centre: it is drawn when that tile is in the viewer's sight)
      if (!e.rec?.clash || (limited && (c0 => survey.levelAt(c0.q, c0.r))(provinceCentre(e.p, e.q)) !== L3)) continue;
      const c = provincePixel(e.p, e.q), r = 7 / zoom;
      ctx.save(); ctx.translate(c.x, c.y);
      ctx.fillStyle = 'rgba(120,28,18,.85)'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffe2d8'; ctx.lineWidth = 1.6 / zoom; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.5); ctx.lineTo(r * 0.5, r * 0.5); ctx.moveTo(r * 0.5, -r * 0.5); ctx.lineTo(-r * 0.5, r * 0.5); ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * The factions' lands over the far view: every held site claims its tile
   * and a radius by tier (as the tile view's territory), computed over all
   * drawn provinces together so a realm reads as one region; a translucent
   * wash, a crisp two-tone border where it meets another realm or the wild,
   * and each holding as a mark in its faction's colour (larger for a city or
   * a stronghold). Cached until the drawn provinces' holdings change.
   */
  paintRealms(ctx, entries, { zoom, lod, lens = 'realm', levelAt = null, rev = 0, own = null }) {
    const key = entries.map(e => (e.rec ? `${e.p},${e.q}:${overviewArtKey(e.rec)}${e.prov ? (e.prov.siteMirror ?? []).map(m => m.tier).join('') : (e.tiers ?? []).join('')}` : '')).join('|');
    const territoryKey = entries.map(e => e.territoryMode ? `${e.p},${e.q}:${e.territory?.owners?.join(',') ?? '?'}` : '').join('|');
    const rk = `${lod}|${rev}|${key}|${territoryKey}`;
    if (this.realmKey !== rk) { this.realm = buildRealms(entries, { grow: 1, levelAt, own }); this.realmKey = rk; }
    const R = this.realm;
    if (!R) return;
    ctx.save();
    for (let f = 0; f < 6; f++) {
      if (!R.fill[f]) continue;
      ctx.globalAlpha = (lod === 'world' ? REALM_FAR.fill : REALM_FAR.fillNear) * (lens === 'realm' ? 1 : 0.4); ctx.fillStyle = FACTION_COLORS[f]; ctx.fill(R.fill[f]);
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let f = 0; f < 6; f++) {
      if (!R.edge[f]) continue;
      // one rim: the nation's colour, and its dark ink in it (the second review: three nested lines read as a blob's crust)
      ctx.globalAlpha = 0.9; ctx.strokeStyle = FACTION_COLORS[f]; ctx.lineWidth = REALM_FAR.colour / zoom; ctx.stroke(R.edge[f]);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = FACTION_DARK_INK[f]; ctx.lineWidth = REALM_FAR.ink / zoom; ctx.stroke(R.edge[f]);
    }
    // holdings: a mark per site, white-rimmed (a town is read from afar by its mark, Civ's city banner in miniature)
    const unit = 1 / zoom;
    // province detail: each holding as a small settlement, crisp at any size (roofs in the faction's colour;
    // a town adds a tower, a city and a stronghold their walls), so a settled land reads as settled from afar
    if (lod === 'province') {
      const list = R.holdings.slice().sort((a, b) => a.y - b.y);
      const size = Math.max(RADIUS * 0.7, 15 / zoom);
      for (const h of list) paintSettlement(ctx, h.x, h.y + RADIUS * 0.15, size * (h.tier >= 2 ? 1.25 : 1), h.f, h.tier);
    }
    for (const h of R.holdings) {
      if (lod !== 'world' || h.tier < 1) continue;   // the world view marks towns and up; nearer, the holdings' own art shows
      const r = (h.tier >= 2 ? 4.2 : h.tier === 1 ? 3.2 : 2.4) * unit * (lod === 'world' ? 1 : 1.3);
      ctx.beginPath(); ctx.arc(h.x, h.y, r + 1.2 * unit, 0, Math.PI * 2); ctx.fillStyle = '#fffaf0'; ctx.fill();
      ctx.beginPath(); ctx.arc(h.x, h.y, r, 0, Math.PI * 2); ctx.fillStyle = FACTION_COLORS[h.f]; ctx.fill();
      // (a city's mark has an ink edge; so has every mark of a nation whose colour is white, which the ivory rim alone would swallow)
      if (h.tier >= 3 || nationPale(h.f)) { ctx.lineWidth = (h.tier >= 3 ? 1.2 : 0.9) * unit; ctx.strokeStyle = FACTION_DARK_INK[h.f]; ctx.stroke(); }
      // (Q-LPT-4 (b): a dark ring round the ivory rim, so a mark holds on snow and pale mist as on green. verify-pr643 F-1:
      // only where the tile look is on — the biomes are its work; local play, the devnet page and ?tiles=off / ?tileart=off
      // have no look and draw the marks as before)
      if (!LOOK) continue;
      ctx.beginPath(); ctx.arc(h.x, h.y, r + (1.2 + BIOME_WORLD.ring / 2) * unit, 0, Math.PI * 2); ctx.lineWidth = BIOME_WORLD.ring * unit; ctx.strokeStyle = 'rgba(20,26,24,0.85)'; ctx.stroke();
    }
    ctx.restore();
  }

  /** Province/world LOD: strategic bitmap, owner tint, boundary, sigil, clash. */
  paintStrategic(ctx, entries, { zoom, dpr = 1 }) {
    for (const e of entries) {
      const th = this.thumb(e.p, e.q, e.t, zoom * dpr);
      if (!th) continue;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(th.cv, th.x, th.y, th.w, th.h);
      const o = this.outline(e.p, e.q);
      const owner = e.rec ? majorityOwner(e.rec) : null;
      if (owner !== null && o.fill) { ctx.globalAlpha = 0.3; ctx.fillStyle = FACTION_COLORS[owner]; ctx.fill(o.fill); ctx.globalAlpha = 1; }
      this.frame(ctx, { p: e.p, q: e.q, fog: e.fog, selected: e.selected, zoom });
      const c = provincePixel(e.p, e.q);
      if (owner !== null) paintSigil(ctx, { x: c.x, y: c.y, r: Math.min(8 / zoom, PROVINCE_CIRCUMRADIUS / 5), faction: owner, scale: zoom });
      if (e.rec?.clash) { ctx.beginPath(); ctx.arc(c.x, c.y, 14 / zoom, 0, Math.PI * 2); ctx.strokeStyle = '#b3402f'; ctx.lineWidth = 3 / zoom; ctx.stroke(); }
    }
  }

  /** An unopened province: parchment with its hex grid only (after Eternum's unexplored hexes). */
  paintUnopened(ctx, entries, { zoom }) {
    for (const e of entries) {
      const o = this.outline(e.p, e.q);
      if (!o.fill) continue;
      ctx.fillStyle = '#e3ddcb'; ctx.fill(o.fill);
      ctx.strokeStyle = 'rgba(90,82,60,0.18)'; ctx.lineWidth = 1 / zoom; ctx.stroke(o.fill);
      ctx.strokeStyle = 'rgba(90,82,60,0.45)'; ctx.lineWidth = 1.25 / zoom; ctx.setLineDash([4 / zoom, 3 / zoom]); ctx.stroke(o.path); ctx.setLineDash([]);
    }
  }

  /**
   * The tiles of a frame: `{tiles (back to front), byHex "q,r", byId "P,Q,idx", byProv "P,Q", owner
   * (territory: "q,r" → {f, d, s: the claiming site's tile}), war, washSig "P,Q" → text, lands}`; each
   * tile carries `wash` ({f, edges, mine} or null: its nation, its border kinds, and whether the site
   * that claims it is one of the viewer's own villages). `lands` are the viewer's own lands
   * (`[{key "P,Q,tile", village, tiles, shape, provisional}]`, map/ownland.mjs paints them). Built once
   * and kept while the same entries, options and map stamp come again (an animation frame builds nothing).
   */
  /**
   * S1: the tiles that give a village on tile `idx` of province (p, q) its terrain ore (permutation-rules arms.rs
   * `terrain_ore_per_hour`: every other tile of the same province within ORE_RADIUS 2 adds ORE_PER_HILLS 2,
   * ORE_PER_MOUNTAIN 3, ORE_PER_IRON 4 for an iron resource; the terrain part capped at ORE_TERRAIN_MAX 30), from the
   * last picture's tiles: `{tiles: [{x, y, ore}], total, capped}` (units an hour, before the tier's bonus), or null.
   */
  oreAround(p, q, idx) {
    const m = this.lastModel, home = m?.byId.get(`${p},${q},${idx}`);
    if (!home) return null;
    const out = [];
    let total = 0;
    for (const t of m.byProv.get(`${p},${q}`) ?? []) {
      if (t === home || Math.max(Math.abs(t.q - home.q), Math.abs(t.r - home.r), Math.abs(t.q + t.r - home.q - home.r)) > ORE_RADIUS) continue;
      if (t.res === null) return null;   // (the record not read yet: an amount without its iron would be too low)
      // (the resource byte: 0 none, else 1 + the rules' TileResource, Iron being 1)
      const ore = (t.name === 'hills' ? 2 : t.name === 'mountain' ? 3 : 0) + (t.res === 2 ? 4 : 0);
      if (ore) { out.push({ x: t.x, y: t.y, ore }); total += ore; }
    }
    // (hills and mountains as near but in the next province, which the rule does not count: said by the lens, so the
    // land in sight does not seem to contradict it: the design review of 2026-10-24)
    let across = 0;
    for (let dq = -ORE_RADIUS; dq <= ORE_RADIUS; dq++) for (let dr = -ORE_RADIUS; dr <= ORE_RADIUS; dr++) {
      if (Math.abs(dq + dr) > ORE_RADIUS || (!dq && !dr)) continue;
      const t = m.byHex?.get(keyOf(home.q + dq, home.r + dr));
      if (t && (t.p !== p || t.pq !== q) && (t.name === 'hills' || t.name === 'mountain')) across++;
    }
    return { tiles: out, total: Math.min(ORE_TERRAIN_MAX, total), capped: total > ORE_TERRAIN_MAX, across };
  }

  model(entries, { demoRoads = false, relics = [], waystones = [], demoSpecials = false, rivers = [], demoRivers = false, ringsOpen = null, alliedPairs = [], stamp = undefined, survey = null }) {
    const sig = [stamp, survey, survey?.board?.work?.tier ?? -1, demoRoads, demoSpecials, demoRivers, ringsOpen, alliedPairs.join('|'), relics.length ? relics : 0, waystones.length ? waystones : 0, rivers.length ? rivers : 0, pathTilesNow().version];
    sig.push(tilePropsNow().version);   // (on-tile props: the model is re-read when the picker changes)
    for (const e of entries) sig.push(e.p, e.q, e.fog, e.terrain, e.sites, e.names, e.rec, overviewArtKey(e.rec), e.prov, e.clash, e.tiers, e.territoryMode, e.territory);
    sig.push(`bld2:${buildingArtNow().version}`);   // (village-bld-wire: the bigger building art came in / changed: the still layers re-paint)
    const old = this.modelSig;
    if (old && old.length === sig.length && sig.every((x, i) => x === old[i])) return this.modelNow;
    const allied = new Set(alliedPairs.map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`));
    const calm = (rel, a, b) => peaceful(rel, a, b) || allied.has(`${Math.min(a, b)}-${Math.max(a, b)}`);
    const tiles = [];
    const byHex = new Map(), byId = new Map(), byProv = new Map();
    const ownWork = survey?.board?.work ?? null;
    for (const e of entries) {
      const siteOf = new Map();
      (e.sites ?? []).forEach((idx, j) => siteOf.set(idx, j));
      const pk = `${e.p},${e.q}`, mine = [];
      byProv.set(pk, mine);
      for (let i = 0; i < PROVINCE_TILES; i++) {
        const h = tileHex(e.p, e.q, i);
        const { x, y } = project(h.q, h.r);
        const cloud = e.fog === 'unopened';
        const name = cloud ? 'cloud' : TERRAIN_KEY[e.names?.[e.terrain[i]]] ?? 'plains';
        // the survey (map/survey.mjs): what is not surveyed is terrain and nothing else (no site, village, camp or
        // shield reaches any painter, tag or tip); what is surveyed but out of sight keeps its villages only
        const lv = cloud ? 0 : survey ? survey.levelAt(h.q, h.r) : L3;
        const j = lv >= L2 ? siteOf.get(i) : undefined;
        const m = j === undefined ? null : e.prov?.siteMirror?.[j] ?? null;
        const t = { q: h.q, r: h.r, x, y, name, cloud, lv, fog: cloud ? e.fog : survey?.showAll || !survey ? e.fog : FOG_OF_LEVEL[lv], v: artVariant(h.q, h.r), p: e.p, pq: e.q, pk, idx: i, site: j,
          state: j === undefined ? undefined : m ? (m.state === 3 || m.state === 4 ? 0 : m.state) : e.rec?.siteKinds?.[j] === 2 ? 5 : e.rec?.sites?.[j],
          owner: j === undefined ? undefined : m ? m.faction : e.rec?.owners?.[j],
          // (the viewer's own village is drawn at its Holding's tier: the program writes a promotion to the Holding
          // alone and never rewrites the site's mirror in the Province, so the mirror would keep the old picture)
          tier: ownWork && j !== undefined && ownWork.p === e.p && ownWork.q === e.q && ownWork.tile === i && Number.isInteger(ownWork.tier) ? ownWork.tier : m && m.state === 1 ? m.tier : (j !== undefined ? e.tiers?.[j] ?? 0 : 0), walls: !!(m && m.wallsCommitted > 0),
          // (the garrison is told where the village is in the viewer's sight: whole troops, as the inspector says it)
          garrison: lv === L3 && m && m.state === 1 && m.garrison !== undefined ? Math.floor(Number(m.garrison) / 1000) : null,
          camp: !!(lv === L3 && e.prov?.camp?.state === 1 && e.prov.camp.tile === i && j === undefined),
          shield: !!(lv === L3 && m && m.shieldUntilBell > 0 && m.shieldUntilBell !== 0xffffffff && m.shieldUntilBell >= (e.prov?.resolvedNext ?? 0)) };
        t.road = lv >= L2 && SITE_LAND.has(name) && roadBit(e.prov?.roadMask, i);
        // (null while the province's record is not read: its iron is not known, and oreAround then says nothing)
        t.res = e.prov?.resource ? e.prov.resource[i] ?? 0 : null;
        t.ring = ringOf(e.p, e.q);
        t.rel = e.prov?.relations ?? 0;
        const pc = provinceCentre(e.p, e.q);
        t.centre = h.q === pc.q && h.r === pc.r;
        tiles.push(t);
        mine.push(t);
        byHex.set(keyOf(h.q, h.r), t);
        byId.set(`${pk},${i}`, t);
      }
    }
    // demo-sea: a province of the sea (fmap's stand-in entry, all water): its tiles past the sea's own edge are cloud again
    if (SEA) for (const e of entries) if (e.sea) for (const t of byProv.get(`${e.p},${e.q}`) ?? []) if (!SEA.isSea(t.q, t.r, e.seaRings)) { t.name = 'cloud'; t.cloud = true; t.lv = 0; t.fog = 'unopened'; t.past = true; } else if (SEA.offshore(t.q, t.r, e.seaRings)) { t.offshore = true; if (SEA.still?.(t.q, t.r, e.seaRings)) t.fxStill = true; }
    // preview only (?roads=1): a sample road from every held site to its nearest other site, when the account has none
    if (demoRoads) for (const e of entries) {
      if (!e.prov || BigInt(e.prov.roadMask ?? 0) !== 0n) continue;
      const mine = (byProv.get(`${e.p},${e.q}`) ?? []).filter((t) => t.site !== undefined);
      for (const a of mine.filter((t) => t.state === 1)) {
        const b = mine.filter((t) => t !== a).sort((u, v) => Math.hypot(u.x - a.x, u.y - a.y) - Math.hypot(v.x - a.x, v.y - a.y))[0];
        if (b) for (const h of hexLine(a, b)) { const t = byHex.get(keyOf(h.q, h.r)); if (t && SITE_LAND.has(t.name)) t.road = true; }
      }
    }
    // Relic Sites and Waystones: from the page ({p, q, tile, holder|faction}); none in M1, so the
    // preview (?relics=1) places samples: one Relic Site per wedge on the outermost open ring, and a
    // Waystone next to every town-or-larger holding.
    const at = (p, q, idx) => byId.get(`${p},${q},${idx}`);
    for (const r of relics) { const t = at(r.p, r.q, r.tile); if (t) t.relic = { holder: r.holder ?? null }; }
    for (const w of waystones) { const t = at(w.p, w.q, w.tile); if (t) t.waystone = { faction: w.faction }; }
    // the win paths' tile art (map/pathtiles.mjs, WYL-16): ids on the tile, big first; never on a village's tile
    // (fix-0730-tiles: `pathN`, the nation a conquest look's banners wear — the castle's holder)
    const pathNow = pathTilesNow();
    for (const [k, ids] of pathNow.byTile) { const t = byId.get(k); if (t && !(t.site !== undefined && t.state)) { t.path = ids; t.pathN = pathNow.tintByTile?.get(k) ?? null; } }
    if (demoSpecials) {
      // the same province each time: per wedge, the first province of the outermost open ring
      const outer = Math.max(1, (ringsOpen ?? 2) - 1);
      const pick = new Map();
      for (const pr of ringProvinces(outer)) { const w = wedgeOf(pr.p, pr.q); if (w !== null && !pick.has(w)) pick.set(w, `${pr.p},${pr.q}`); }
      for (const e of entries) {
        const w = wedgeOf(e.p, e.q);
        if (e.fog === 'unopened' || w === null || pick.get(w) !== `${e.p},${e.q}`) continue;
        const pc = provinceCentre(e.p, e.q);
        const cand = (byProv.get(`${e.p},${e.q}`) ?? []).filter((u) => u.site === undefined && SITE_LAND.has(u.name) && !u.centre)
          .sort((a, b) => Math.hypot(a.q - pc.q - 2, a.r - pc.r + 1) - Math.hypot(b.q - pc.q - 2, b.r - pc.r + 1))[0];
        if (!cand) continue;
        cand.relic = { holder: w % 2 ? w : null };
      }
      for (const t of tiles) {
        if (t.state !== 1 || !(t.owner < 6) || (t.tier ?? 0) < 1) continue;
        for (const [dq, dr] of [EDGE_DIRS[3], EDGE_DIRS[4], EDGE_DIRS[2], EDGE_DIRS[5], EDGE_DIRS[1], EDGE_DIRS[0]]) {
          const n = byHex.get(keyOf(t.q + dq, t.r + dr));
          if (n && n.site === undefined && SITE_LAND.has(n.name) && !n.relic) { n.waystone = { faction: t.owner }; break; }
        }
      }
    }
    // Rivers: tiles from the page ({p, q, tile}; none in M1), or preview samples (?rivers=1): in each
    // province with water, from its first hills/mountain tile to the nearest water, avoiding sites.
    const river = new Set();
    for (const r of rivers) { const t = at(r.p, r.q, r.tile); if (t && SITE_LAND.has(t.name) && t.site === undefined) river.add(t); }
    // (demo-sea: the demo's river, fixed tiles — unlike the page's rivers it does not change with the holdings, so the ground keeps its bitmaps)
    if (SEA) for (const r of SEA.rivers) { const t = at(r.p, r.q, r.tile); if (t && !t.cloud && SITE_LAND.has(t.name) && t.site === undefined) river.add(t); }
    if (demoRivers) for (const e of entries) {
      if (e.fog === 'unopened') continue;
      const mine = byProv.get(`${e.p},${e.q}`) ?? [];
      const seas = mine.filter((u) => u.name === 'water');
      if (!seas.length) continue;
      const rank = { mountain: 0, hills: 1, forest: 2, grassland: 3, plains: 3 };
      const starts = mine.filter((u) => u.name !== 'water').sort((a, b) => (rank[a.name] - rank[b.name]) || (a.idx - b.idx));
      for (const src of starts.slice(0, 12)) {
        const sea = seas.slice().sort((a, b) => Math.hypot(a.x - src.x, a.y - src.y) - Math.hypot(b.x - src.x, b.y - src.y))[0];
        const path = hexLine(src, sea).map((h) => byHex.get(keyOf(h.q, h.r))).filter(Boolean);
        const land = path.filter((u) => SITE_LAND.has(u.name));
        if (land.length < 3 || path.some((u) => u.site !== undefined || u.camp || u.centre)) continue;
        for (const u of land) river.add(u);
        break;
      }
    }
    for (const t of river) {
      let mask = 0;
      EDGE_DIRS.forEach(([dq, dr], k) => { const n = byHex.get(keyOf(t.q + dq, t.r + dr)); if (n && river.has(n)) mask |= 1 << k; });
      // a river end next to water flows into it (one mouth)
      if ([0, 1, 2, 3, 4, 5].filter((k) => mask >> k & 1).length <= 1) {
        const k = EDGE_DIRS.findIndex(([dq, dr]) => byHex.get(keyOf(t.q + dq, t.r + dr))?.name === 'water');
        if (k >= 0) { mask |= 1 << k; t.mouth = k; const w = byHex.get(keyOf(t.q + EDGE_DIRS[k][0], t.r + EDGE_DIRS[k][1])); if (w) w.delta = true; }
      }
      if (mask) t.river = mask;
    }
    // (tiles-all, owner 22:11 Q-VPR608-1 (b)): the viewer's home province always wears the temperate look — the first
    // screen reads as a green home, the strange lands lie beyond (a look rule only: no rule, number or yield reads it)
    this.homeProv = survey && !survey.showAll && Number.isInteger(survey.home?.p) && Number.isInteger(survey.home?.q) ? `${survey.home.p},${survey.home.q}` : null;
    // (owner 12-09 00:44 Q-VPR613-1 (b)): and so does every tile within two tiles of one of the viewer's own villages,
    // in whatever province it lies (`homeNearSig`: per province outside the home one, which of its tiles those are —
    // the key of its ground bitmap)
    this.homeNear = survey && !survey.showAll ? (survey.villages ?? []).filter(v => Number.isInteger(v?.p) && Number.isInteger(v?.q) && Number.isInteger(v?.tile)).map(v => tileHex(v.p, v.q, v.tile)) : [];
    this.homeNearSig = new Map();
    if (LOOK && this.homeNear.length) {
      const by = new Map();
      for (const t of tiles) if (!t.cloud && this.homeProv !== t.pk && LOOK.near(t.q, t.r, this.homeNear)) (by.get(t.pk) ?? by.set(t.pk, []).get(t.pk)).push(t.idx);
      for (const [pk, list] of by) this.homeNearSig.set(pk, list.join('.'));
    }
    // on-tile props (map/tileprops.mjs, tile-props): decoration by the tile's hex and terrain alone; never where the tile
    // carries something of its own (a site, a road, a river, a relic, a waystone, a path's art, a camp, a Seat's land;
    // demo-sea: the water a river flows into — its delta stays clear)
    const { pick: tpPick, biomeAt: tpBiome } = tilePropsNow();
    if (tpPick) for (const t of tiles) {
      if (t.cloud || t.site !== undefined || t.road || t.river || t.delta || t.relic || t.waystone || t.path || t.camp) continue;
      if (!CENTRE_LAND && t.ring === 1) { const pc = provinceCentre(t.p, t.pq); if (Math.max(Math.abs(t.q - pc.q), Math.abs(t.r - pc.r), Math.abs(t.q + t.r - pc.q - pc.r)) <= 1) continue; }
      // (tiles-all: the biome is tile-art's look of the land when the page has one — LOOK.of(q, r).b, '' = temperate —
      //  unless a preview (?propsbiome=) set one; a biome's grassland already carries tile-art's large baked pieces
      //  (palms, snowy firs, lava pools, crystals, bog pools) in its own ground sprite, so no prop is laid over them)
      const lb = LOOK ? LOOK.of(t.q, t.r, false, this.homeLook(t)).b : '';
      if (lb && !tpBiome && t.name === 'grassland') { t.tp = null; continue; }
      t.tp = tpPick(t.q, t.r, t.name, (dq, dr) => byHex.get(keyOf(t.q + dq, t.r + dr))?.name ?? null, tpBiome?.(t.q, t.r) ?? (lb || 'temperate'));
    }
    tiles.sort((a, b) => a.y - b.y || a.x - b.x);
    for (const list of byProv.values()) list.sort((a, b) => a.y - b.y || a.x - b.x);   // back to front within a province too
    // the rim of the surveyed land: chart tiles next to it lie under the paint that bleeds out over the ink
    if (survey && !survey.showAll) for (const t of tiles) t.fringe = t.lv === 1 && EDGE_DIRS.some(([dq, dr]) => survey.levelAt(t.q + dq, t.r + dr) >= L2);
    // territory: a held site owns itself and its ring-1 tiles (a hamlet's worked radius); nearer site wins
    const owner = new Map();
    for (const t of tiles) {
      if (t.cloud || t.state !== 1 || !(t.owner < 6)) continue;
      const rad = drawnWorkedRadius(t.tier, [1, 2, 2, 3]);
      for (let dq = -rad; dq <= rad; dq++) for (let dr = Math.max(-rad, -dq - rad); dr <= Math.min(rad, -dq + rad); dr++) {
        const d = Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
        const key = keyOf(t.q + dq, t.r + dr);
        const nb = byHex.get(key);
        if (!nb || nb.cloud || nb.lv < L2 || (d > 0 && nb.name === 'water')) continue;
        const cur = owner.get(key);
        if (!cur || d < cur.d) owner.set(key, { f: t.owner, d, s: t, q: t.q + dq, r: t.r + dr });
      }
    }
    // the viewer's own villages: the land each of them claims (map/ownland.mjs), told from a nation-mate's by the claiming site
    const mine = new Map();
    if (survey && !survey.showAll) for (const v of survey.villages ?? []) { const t = byId.get(`${v.p},${v.q},${v.tile}`); if (t && t.state === 1) mine.set(t, { key: `${v.p},${v.q},${v.tile}`, village: v, tiles: [], provisional: v.state === 1 }); }
    if (mine.size) for (const o of owner.values()) mine.get(o.s)?.tiles.push({ q: o.q, r: o.r, d: o.d });
    // the viewer's own villages are the heroes of the picture (map/plates.mjs HERO): drawn larger, their hosts in front of them
    for (const [t, x] of mine) { t.hero = true; t.provisional = x.provisional; }
    const lands = [...mine.values()].map(x => ({ ...x, shape: landShape(x.tiles) }));
    for (const e of entries) if (e.territoryMode) for (const t of byProv.get(`${e.p},${e.q}`) ?? []) {
      const key = keyOf(t.q, t.r);
      owner.delete(key);
      const f = e.territory?.owners?.[t.idx];
      if (!t.cloud && t.lv === L3 && Number.isInteger(f) && f >= 0 && f < 6) owner.set(key, { f, d: 0, s: null, q: t.q, r: t.r });
    }
    const viewer = survey && !survey.showAll && Number.isInteger(survey.faction) ? survey.faction : null;
    const war = new Set();
    for (const e of entries) {
      const fs = new Set((e.clash?.arrivals ?? []).filter((a) => a.present && a.faction < 6).map((a) => a.faction));
      if (!fs.size) continue;
      for (const t of byProv.get(`${e.p},${e.q}`) ?? []) if (t.state === 1 && t.owner < 6) fs.add(t.owner);
      const list = [...fs];
      for (const a of list) for (const b of list) if (a < b && !calm(e.prov?.relations, a, b)) war.add(`${e.p},${e.q}:${a}-${b}`);
    }
    // territory as it is drawn: per tile the nation and the kind of border on each edge; per province a
    // signature of it (a province's ground bitmap is kept until this changes)
    const washSig = new Map();
    for (const [pk, list] of byProv) {
      let text = viewer === null ? '' : `v${viewer}`;
      for (const t of list) {
        const o = t.cloud ? undefined : owner.get(keyOf(t.q, t.r));
        const f = o?.f;
        if (f === undefined) { t.wash = null; text += '-'; continue; }
        const edges = EDGE_DIRS.map(([dq, dr]) => {
          const g2 = owner.get(keyOf(t.q + dq, t.r + dr))?.f;
          return g2 === f ? null : g2 === undefined ? 'own' : calm(t.rel, f, g2) ? 'ally' : war.has(`${t.p},${t.pq}:${Math.min(f, g2)}-${Math.max(f, g2)}`) ? 'war' : 'own';
        });
        t.wash = { f, edges, mine: mine.has(o.s), quiet: viewer !== null && f !== viewer };
        text += (t.wash.mine ? 'm' : '') + f + edges.map(e => (e ? e[0] : '=')).join('');
      }
      washSig.set(pk, text);
    }
    this.modelSig = sig;
    this.modelNow = { tiles, byHex, byId, byProv, owner, war, washSig, lands };
    return this.modelNow;
  }

  /**
   * Tile LOD: the tiles of every entry {p, q, terrain, names, sites, rec, fog, selected} together.
   * An entry with fog 'unopened' (no terrain) is drawn as cloud sea.
   * `part` paints one part of the picture: 'ground' (land, shores, roads, grid, territory), 'props'
   * (what stands on the land), 'live' (hosts, people, moments, battles, fog, frames, the selection) or
   * 'world' (those three in order); null paints the world and then its labels (labels()).
   * `between(ctx)` is called after the ground and before the props (ground-level effects).
   * `stamp` (the map's change counter) lets the tile model be kept between animation frames.
   * `sea`: the caller paints the cloud sea itself (map/cloudsea.mjs): cloud tiles carry no sprite here.
   */
  paint(ctx, entries, { zoom, dpr = 1, artZoom = zoom, passing = false, terrainAt = () => null, fogAt = () => null, selected = null, viewerFaction = null, demoRoads = false,
    ringsOpen = null, replayRing = null, replayEvery = 6000,
    relics = [], waystones = [], demoSpecials = false, rivers = [], demoRivers = false, alliedPairs = [], people = null, far = false,
    part = null, between = null, stamp = undefined, survey = null, sea = false, up = null, rush = false, budget = null, first = null, lo = null }) {
    // `budget` (ms): after the first new ground bitmap of this call no other is begun once this long has passed;
    // `first` ("P,Q"): that province's ground is made before any other (the opening: the land the camera flies to);
    // `lo` (0..1): new ground bitmaps are made at that share of the set's fineness (the opening's dive: a picture in
    // motion, made in a quarter of the time; the resting picture makes its own, and these stand in until it has)
    // the sprite set of the nearer of the picture and where the camera is going (no change of set at the end of a flight)
    const s = artSize(RADIUS * Math.max(zoom, artZoom) * dpr);
    // the ring-open moment starts when the open ring count grows (or, in the preview, on a timer)
    const t0 = now();
    if (ringsOpen !== null && this.lastRings !== undefined && ringsOpen > this.lastRings) this.opening = { ring: ringsOpen - 1, at: t0 };
    if (ringsOpen !== null) this.lastRings = ringsOpen;
    if (replayRing !== null && (!this.opening || t0 - this.opening.at > replayEvery)) this.opening = { ring: replayRing, at: t0 };
    // preload every frame of the moment for this size so none is skipped on the first play
    if (this.opening && this.opening.preloaded !== s.key) {
      for (let f = 0; f < 8; f++) this.image('fog', s.key, `cloud_1_open_${f}`);
      for (let k = 0; k < 6; k++) for (let l = 0; l < 4; l++) this.image('fog', s.key, `ringglow_${k}_${l}`);
      this.opening.preloaded = s.key;
    }
    const openFrame = this.opening ? Math.floor((t0 - this.opening.at) / OPEN_FRAME_MS) : Infinity;
    const opening = this.opening && openFrame < OPEN_GLOW.length ? this.opening.ring : null;
    const k = RADIUS / s.r;
    const { tiles, byHex, byId, byProv, washSig } = this.model(entries, { demoRoads, relics, waystones, demoSpecials, rivers, demoRivers, ringsOpen, alliedPairs, stamp, survey });
    this.lastModel = { byId, byProv, byHex };
    const nameAt = (q, r) => byHex.get(keyOf(q, r))?.name ?? terrainAt(q, r);
    // the survey of this frame: a province's kind and signature, and what of a tile is painted
    const svOf = (e) => (survey && e.fog !== 'unopened' ? survey.province(e.p, e.q) : null);
    const painted = (t) => t.lv >= L2 || t.fringe;
    const chartName = (q, r) => { const n = nameAt(q, r); return n === 'cloud' ? null : n; };
    // every sprite goes to `g`: the canvas, a province's ground bitmap, or a host's scratch when a prop covers it
    let g = ctx;
    const draw = (img, t) => g.drawImage(img, t.x - s.ax * k, t.y - s.ay * k + TOP_LIFT, s.w * k, s.h * k);
    // what stands on surveyed land out of sight is muted (the far bitmap is muted whole, afterwards: farBitmap)
    // what stands on a tile stands upright on the tilted board (map/tilt.mjs standing): about the tile's middle, through `up`
    const raise = (x, y, fn) => (up && !far ? standing(g, up(x, y), x, y, fn) : fn());
    const stand = (img, t) => raise(t.x, t.y, () => draw(t.lv === L2 && !far ? mutedSprite(img) : img, t));
    const nearCentre = (t) => { const pc = provinceCentre(t.p, t.pq); return Math.max(Math.abs(t.q - pc.q), Math.abs(t.r - pc.r), Math.abs(t.q + t.r - pc.q - pc.r)) <= 1; };
    const siteGround = (t) => t.site !== undefined && SITE_LAND.has(t.name);
    // a tile whose relief is drawn by code (not one a river or a road runs through, nor a site's clearing: their baked ground is their own)
    // (a site in a wood keeps its clearing: its ground is a site's on grass, and the wood stands round it)
    const coded = (t) => !RELIEF_OFF && CODE_RELIEF[t.name] === true && !t.river && !t.road && (!siteGround(t) || t.name === 'forest');
    const woodAt = (t) => (t.wood ??= woodOf(t.q, t.r, t.v, { ring: siteGround(t) }));
    // on-tile props (map/tileprops.mjs): shown on surveyed land of the tile view, not on a building plot or worked
    // fields; what stands is hidden under a host, a pin of the page and the selection (units and marks stay readable)
    const tpNow = tilePropsNow();
    let tpLand = null, tpHosts = null;
    const tpShown = (t) => {
      if (!t.tp || far || t.lv < L2) return false;
      if (plotTiles?.has(`${t.p},${t.pq},${t.idx}`)) return false;
      if (!tpLand) { tpLand = new Set(); for (const e of this.luBy?.values() ?? []) for (const u of e.list) tpLand.add(u.t); }
      return !tpLand.has(t);
    };
    const tpFree = (t) => {
      if (!tpHosts) {
        tpHosts = new Set();
        for (const e of entries) for (const h of e.prov?.entries ?? []) if (h.state >= 1 && h.state <= 3) tpHosts.add(`${e.p},${e.q},${h.tile}`);
        for (const a of survey?.board?.arrivals ?? []) tpHosts.add(`${a.p},${a.q},${a.tile}`);
        const sel = tpNow.selected?.();
        if (sel && Number.isInteger(sel.idx)) tpHosts.add(`${sel.p},${sel.q},${sel.idx}`);
        // (the viewer's own village is drawn larger than its tile, its standard, its character and its hosts stand
        //  on the tiles round it: map/plates.mjs HERO — nothing of the props stands on those six)
        for (const u of tiles) if (u.hero) for (const [dq, dr] of EDGE_DIRS) { const e = byHex.get(keyOf(u.q + dq, u.r + dr)); if (e) tpHosts.add(`${e.p},${e.pq},${e.idx}`); }
      }
      const k = `${t.p},${t.pq},${t.idx}`;
      return !tpHosts.has(k) && !tpNow.blocked.has(k);
    };
    // one prop: its sprite about its foot, `it.s` of the tile's cell; what stands is raised upright, what is flat lies in the plane
    // (a ring-shaped prop never beside a castle or village: Q-LPT-3 (b), map/tileprops.mjs ringPropClear)
    const holdingAt = (q, r) => { const u = byHex.get(keyOf(q, r)); return !!u && u.site !== undefined && u.state > 0; };
    const tpDraw = (it, t, flat) => {
      if (TILE_PROP_RINGS.has(it.id) && !ringPropClear(t.q, t.r, holdingAt)) return false;
      const img = this.image(tpNow.props?.[it.id]?.set ?? 'tileprops', s.key, it.id);   // (tile-water's props lie in art/water)
      if (!img) return false;
      const pic = t.lv === L2 && !far ? mutedSprite(img) : img, x = t.x + it.x * RADIUS, y = t.y + it.y * RADIUS, sc = it.s;
      // (only the sprite's opaque box is copied — a tree is a fifth of its cell —, in @1x cell pixels: `u` world px each)
      const b = tpNow.props?.[it.id]?.box ?? TP_CELL, u = (RADIUS / 44) * sc, f = (pic.naturalWidth || pic.width || s.w) / 88;
      // (verify-pr613: the box cut out and scaled once to about its size on screen — tpCut; else the sprite itself)
      const dw = (b[2] - b[0]) * u, dh = (b[3] - b[1]) * u, dx = x + (b[0] - 44) * u, dy = y + (b[1] - 62) * u + TOP_LIFT * sc;
      const cut = tpCut(pic, b, f, dw * Math.max(zoom, artZoom) * dpr);
      const put = () => { const was = g.imageSmoothingEnabled; g.imageSmoothingEnabled = true; if (cut) g.drawImage(cut, dx, dy, dw, dh); else g.drawImage(pic, b[0] * f, b[1] * f, (b[2] - b[0]) * f, (b[3] - b[1]) * f, dx, dy, dw, dh); g.imageSmoothingEnabled = was; };
      if (flat) put(); else raise(x, y, put);
      return true;
    };
    // what lies low on a tile (tufts and flowers on grass, plains and hills, what floats on water) is part of its still
    // ground at the tile view: it is in the province's ground bitmap, not drawn tile by tile on every moving frame
    // (some 600 sprites a frame, most of a moving frame's props). Not where a tile carries something of its own
    const lowProp = (t) => !far && !t.cloud && t.lv >= L2 && LOW_PROPS.has(t.name) && !t.river && !siteGround(t) && !t.relic && !t.waystone
      && !(!CENTRE_LAND && t.ring === 1 && (t.centre || nearCentre(t)));
    // tile-art: a tile's look (`{ b: biome or '', v, own }`, kept on the tile), or null without one; a tile of plain
    // ground (no river through it, no site's clearing on it) is the one a look has its own sprites for
    // (a tile of land that touches water is a coast: the look may dress it as a beach)
    // (a coast: land touching water, or — tiles-all, tile-art-3's coast_water — water touching land; home: Q-VPR608-1 (b))
    const coastOf = (t) => EDGE_DIRS.some(([dq, dr]) => { const n = chartName(t.q + dq, t.r + dr); return t.name === 'water' ? !!n && n !== 'water' : n === 'water'; });
    const lookOf = (t) => (LOOK && !t.cloud ? (t.lk ??= LOOK.of(t.q, t.r, coastOf(t), this.homeLook(t))) : null);
    const plainGround = (t) => !t.river && !siteGround(t);
    // tile-water: a water tile's own picture (`{ kind, v, sprite }`, kept on the tile; sprite null = the picture it had),
    // from its place alone: the land round it, its body of water, a river that runs into it, the look's biome
    const waterOf = (t) => (WATER && t.name === 'water' && !t.cloud && plainGround(t) ? (t.wk ??= WATER.of(t.q, t.r, {
      nameAt: chartName, busy: !!(t.tp && (t.tp.tall.length || t.tp.flat.length)),
      mouth: EDGE_DIRS.some(([dq, dr], e) => { const rt = byHex.get(keyOf(t.q + dq, t.r + dr)); return !!rt?.river && (rt.river >> ((e + 3) % 6) & 1) === 1; }),
      // (verify-pr629 F-1, Q-VPR629-1 (a): the anchor's climate from its coordinates ALONE — never from the tiles this
      //  picture happens to hold, so a lake across a province border looks the same from every camera, its hidden half's
      //  climate included; the home rule is the tile's OWN, which the bitmap's key knows)
      //  (demo-sea: the open sea has no land climate — also by its coordinates alone)
      biomeAt: (q, r) => (SEA?.offshore(q, r, ringsOpen) ? '' : LOOK && !this.homeLook(t) ? LOOK.of(q, r, false, false).b : ''),
    })) : null);
    // the still ground of one tile: its sprite, shores and beaches, roads
    // the ground sprite of one tile: the first art's, or — tile-art — its look's, when the page has one (another picture
    // of the same kind of land). ONE choice for the ground, its colour (colourAt) and whatever else reads a tile's ground
    const groundImage = (t) => {
      const gname = coded(t) ? RELIEF_GROUND[t.name] : t.name, lk = lookOf(t), wk = waterOf(t);
      // (tile-water: the water's own picture, once it is here; until then the picture the tile had stands in)
      if (wk?.sprite) { const w = WATER.ground(this, s.key, wk); if (w) return w; }
      const first = t.river ? this.image('rivers', s.key, `${t.name}_${String(t.river).padStart(2, '0')}`)
        : this.image(siteGround(t) ? 'sites' : 'terrain', s.key, `${gname}_${t.v}`);
      return lk && first ? LOOK.ground(this, s.key, lk, plainGround(t) ? gname : null, first, t.name) : first;
    };
    const groundOf = (t) => {
      const img = groundImage(t), lk = lookOf(t);
      if (!img) { polygon(g, hexPoints(t.x, t.y, 0), FLAT[t.name][0], null); return; }
      // (Q-LPT-4 (b): from afar a biome's land half way back to the temperate green under it)
      const green = far && lk?.b && plainGround(t) && t.name !== 'water' ? this.image('terrain', s.key, `${coded(t) ? RELIEF_GROUND[t.name] : t.name}_${t.v}`) : null;
      const both = green && fadedGround(img, green);
      if (both) draw(both, t);
      else if (green) { draw(green, t); g.globalAlpha = BIOME_WORLD.far; draw(img, t); g.globalAlpha = 1; }
      else draw(img, t);
      // (a look's own ground has what lies low on it painted in; on a biome's land the first art's is recoloured)
      if (lowProp(t) && !lk?.own && !waterOf(t)?.sprite) { const low = this.image('props', s.key, `${t.name}_${t.v}`); if (low) draw(low, t); }
      if (t.tp?.flat.length && tpShown(t)) for (const it of t.tp.flat) tpDraw(it, t, true);
      // (a wood's floor lies on the ground: the shade under the crowns, each tree's own shadow)
      if (t.name === 'forest' && coded(t)) paintWoodFloor(g, t.x, t.y, RADIUS, woodAt(t), { ring: siteGround(t) });
      EDGE_DIRS.forEach(([dq, dr], e) => {
        const nb = nameAt(t.q + dq, t.r + dr);
        if (!nb || nb === 'cloud') return;
        if (t.name === 'water' && nb !== 'water') {
          // (the tile view's coasts are drawn whole by map/groundblend.mjs: the edge-by-edge shore and beach followed the hexagons)
          if (!SHORES_DRAWN || far) { const o = this.image('overlays', s.key, `shore_${e}`); if (o) draw(o, t); }
          const rt = byHex.get(keyOf(t.q + dq, t.r + dr));
          if (rt?.river && (rt.river >> ((e + 3) % 6) & 1)) { const m = this.image('overlays', s.key, `mouth_${e}`); if (m) draw(m, t); }
        }
        else if (t.name !== 'water' && nb === 'water' && (!SHORES_DRAWN || far)) { const o = this.image('overlays', s.key, `beach_${e}`); if (o) draw(o, t); }
      });
      if (t.road && !t.river) {
        const pre = `${t.name}_${t.v}`;
        EDGE_DIRS.forEach(([dq, dr], e) => {
          const nb = byHex.get(keyOf(t.q + dq, t.r + dr));
          if (nb?.road) { const o = this.image('roads', s.key, `${pre}_${e}`); if (o) draw(o, t); }
        });
        const c = this.image('roads', s.key, `${pre}_c`); if (c) draw(c, t);
      }
    };
    // the land as one country (map/groundblend.mjs): the art's colour of a hex, whether it is painted land here, and the
    // two passes over a set of tiles' ground (where kinds of land meet; the coasts), at the tile view only
    if (this.shoreTiles !== tiles) { forgetShores(); this.shoreTiles = tiles; }
    const colourAt = (q, r) => {
      const t = byHex.get(keyOf(q, r)), name = t?.name ?? terrainAt(q, r);
      if (!name || name === 'cloud' || !FLAT[name]) return null;
      if (t) { const rgb = waterOf(t)?.rgb; if (rgb) return rgb; const img = t.river ? null : groundImage(t); return img ? spriteColour(img) : null; }   // (tile-water: its water's own colour, not what lies on its middle)
      // (a hex outside the picture's tiles: the same choice from its coordinates)
      const gname = CODE_RELIEF[name] && !RELIEF_OFF ? RELIEF_GROUND[name] : name;
      const first = this.image('terrain', s.key, `${gname}_${artVariant(q, r)}`);
      const img = first && LOOK ? LOOK.ground(this, s.key, LOOK.of(q, r, false, this.homeNear?.length > 0 && LOOK.near(q, r, this.homeNear)), gname, first) : first;
      return img ? spriteColour(img) : null;
    };
    const paintsAt = (q, r) => { const t = byHex.get(keyOf(q, r)); return !!t && !t.cloud && painted(t); };
    // (map/tileedges.mjs: the ground sprite of a hex as colourAt picks it, laid at another tile's place; the model's tile)
    const edgeGround = (t) => {
      // (a coast's own sprite has its beach baked in: the bleed lays the first art there too, so no beach crawls inland)
      const lk = lookOf(t);
      if (!lk?.b && !lk?.coast) return groundImage(t);
      const first = this.image(siteGround(t) ? 'sites' : 'terrain', s.key, `${coded(t) ? RELIEF_GROUND[t.name] : t.name}_${t.v}`);
      return !first ? null : lk.b ? LOOK.tint(first, lk.b, 'ground') : first;
    };
    const edgeOpts = EDGES ? {
      // (tiles-all: tile-art's ground choice, so the bleed carries its looks — but on a biome's land its own sprite has
      //  large pieces baked in (lava pools, palms, bog pools: verify-pr607), so the bleed lays the piece-free first art
      //  in the biome's colours; and the code-drawn fringe and reeds wear the biome's palette, not the temperate green)
      imageAt: (q, r) => { const t = byHex.get(keyOf(q, r)); if (!t || t.river || t.cloud || !FLAT[t.name]) return null; return edgeGround(t); },
      inkAt: (q, r) => { const t = byHex.get(keyOf(q, r)), b = t ? lookOf(t)?.b : ''; return b ? (EDGE_INK[b] ??= (rgb) => LOOK.ink(rgb, b, 'tree')) : null; },
      drawAt: (img, x, y) => draw(img, { x, y }), tileAt: (q, r) => byHex.get(keyOf(q, r)) ?? null,
    } : null;
    // the land the villages work, worked (map/landuse.mjs): lies flat on the ground, so it is baked with it, province by
    // province; made again when the tiles or the viewer's own buildings change (its signature is in the bitmap's key)
    const work0 = survey && !survey.showAll ? survey.board?.work ?? null : null;
    // (on S1 the village's ore base is its terrain's: board.mjs buildingsOf counts mines over it, or none without it)
    const built0 = work0 ? buildingsOf(work0, { oreExtra: this.oreAround(work0.p, work0.q, work0.tile)?.total ?? null }) : null;
    // (walletless demo, buildings on tiles — bld-impl-1: a village whose record has plots draws each building on its own
    //  tile — pass 2 below —, so its land use is its tier's fields alone and never on a plot's tile)
    const plots0 = Array.isArray(work0?.plots) ? work0.plots : null;
    const plotTiles = plots0 ? new Set(plots0.map(x => `${x.p},${x.q},${x.tile}`)) : null;
    const luKey = (built0 ? built0.join(',') : '') + (plots0 ? `|${[...plotTiles].join(';')}` : '');
    if (!far && SHORES_DRAWN && (this.luTiles !== tiles || this.luKey !== luKey)) {
      this.luTiles = tiles; this.luKey = luKey;
      const villages = tiles.filter(t => !t.cloud && t.site !== undefined && t.state === 1 && t.owner < 6 && painted(t))
        .map(t => ({ q: t.q, r: t.r, tier: t.tier ?? 0, own: !!t.hero, built: t.hero && work0 && work0.p === t.p && work0.q === t.pq && work0.tile === t.idx ? (plots0 ? null : built0) : null }));
      const by = new Map();
      for (const u of landUse(villages, (q, r) => { const t = byHex.get(keyOf(q, r)); return t && !t.cloud && painted(t) && !plotTiles?.has(`${t.p},${t.pq},${t.idx}`) ? t : null; })) {
        const e = by.get(u.t.pk) ?? by.set(u.t.pk, { list: [], sig: '' }).get(u.t.pk);
        e.list.push(u); e.sig += `${u.kind[0]}${u.t.idx}`;
      }
      this.luBy = by; this.luBuilt = built0;   // (luBuilt: the own village's buildings by kind, for map/bldwork-start.mjs)
    }
    const country = (list) => {
      if (far || !SHORES_DRAWN) return;
      const opts = { nameAt: chartName, colourAt, paints: paintsAt, bodySheet: WATER ? WATER.sheet ?? null : null };
      paintBlend(g, list, opts);
      if (edgeOpts) EDGES.paintEdges(g, list, { ...opts, ...edgeOpts }, 'land');
      paintSwell(g, list, opts);
      if (paintShores(g, list, opts) && edgeOpts) EDGES.paintEdges(g, list, { ...opts, ...edgeOpts, loops: waterLoops(list.filter(t => !t.cloud), chartName) }, 'shore');
      const mine = new Set(list.map(t => t.pk));
      // (tile-fields-biome: on a biome's land the fields and yards wear the biome — LOOK.landuse, map/tilefields.mjs, lazy;
      //  the biome is the painter's own look of the tile, so the viewer's home province stays temperate with it)
      const lu = LOOK?.landuse, own = lu ? (g2, u, paint) => { const b = lookOf(u.t)?.b; return !!b && lu(g2, u, b, paint, (name) => this.image('fields', s.key, name), draw); } : null;
      for (const pk of mine) { const e = this.luBy?.get(pk); if (e) paintLandUse(g, e.list.filter(u => list.includes(u.t)), { muted: t => t.lv === L2, own }); }
    };
    // territory over the ground of one tile: the nation's wash, and its border where the realm ends
    const washOf = (t) => {
      const w = t.wash;
      // the viewer's own land is painted over the ground, alive (map/ownland.mjs); a nation-mate's keeps the
      // nation's quiet wash; another nation's is quieter still (UX brief §5.1)
      if (!w || w.mine) return;
      if (w.quiet) g.globalAlpha = OTHER_WASH;
      const o = this.image('factions', s.key, `wash_${ART_FACTIONS[w.f]}`); if (o) draw(o, t);
      // (Q-LPT-4 (b): the nation's colour over a biome's ground — once more on snow, mist, ash, sand, swamp)
      if (o && !far && lookOf(t)?.b) { g.globalAlpha = (w.quiet ? OTHER_WASH : 1) * BIOME_WORLD.wash; draw(o, t); g.globalAlpha = w.quiet ? OTHER_WASH : 1; }
      if (w.quiet) g.globalAlpha = OTHER_BORDER;
      w.edges.forEach((style, e) => { if (style) { const b = this.image('factions', s.key, `border_${ART_FACTIONS[w.f]}_${e}_${style}`); if (b) draw(b, t); } });
      if (w.quiet) g.globalAlpha = 1;
    };
    const gridOf = (list) => {
      // (the grid stays off the water: a lake is one body, not hexagons; map/groundblend.mjs)
      const loops = SHORES_DRAWN && !far ? waterLoops(list.filter(t => !t.cloud), chartName) : [];
      g.save();
      clipOutside(g, loops);
      g.beginPath();
      for (const t of list) if (!t.cloud) hexPoints(t.x, t.y, 0).forEach(([px, py], j) => (j ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.strokeStyle = EDGES && GRID_SOFT ? GRID_INK_SOFT : GRID_INK; g.lineWidth = GRID_WORLD; g.stroke();
      g.restore();
    };
    const has = (name) => part === null || part === name || part === 'world';
    // the seen land as a clip (fix-lp85-fogclip): with the fog (a survey that does not show all) at the tile view, the
    // props pass clips what stands on the seen land to the seen tiles (seenFence). (the far bitmaps need none: the survey
    // is laid over them whole, map/chart.mjs applySurvey)
    const fence = !far && survey && !survey.showAll && has('props') ? seenFence(tiles) : null;
    if (has('ground') && far !== 'props') {
      // pass 1: ground and flat overlays (a far bitmap paints them on their own, then softens them: farBitmap)
      const baked = new Set();
      if (!far) {
        // tile view: a province's still ground comes from its bitmap when there is one (north first: a tile's
        // skirt is covered by the tiles in front of it); a few new bitmaps a frame, the rest drawn tile by tile
        // (`passing`: the camera is on its way. A province that has any bitmap keeps it for now and gets its own once
        // the camera rests; one that has none gets its own, one a frame. Making two of the large bitmaps on every
        // frame of a flight cost more than the rest of the frame)
        // (`rush`: the opening holds its first picture until it is whole, and nobody is watching these frames: more a frame)
        // (a camera on its way has two sheets of chart a frame: a far picture stands in for the rest until it rests)
        // (a budget below zero: nothing new is made in this call; its sprites are asked for)
        const none = budget !== null && budget < 0;
        let bakes = none ? 0 : rush ? GROUND_BAKES * 2 : passing ? 1 : GROUND_BAKES, charts = none ? 0 : passing && !rush ? 2 : 8;
        const pass = this.groundPass = (this.groundPass ?? 0) + 1;
        // (demo-sea, verify-pr631: the sea's bitmaps have a turn of their own, whatever the land's bakes and the frame's time
        //  did: making one costs about what drawing its tiles one by one costs, and that the frame pays anyway. Without it a
        //  picture whose land does not fit its cache — the spectator's desktop view — spent every frame's bakes on the land
        //  and the sea was never made)
        // (fix-631: as many as the picture lacks, not one a frame — a province of the sea without its bitmap is drawn tile
        //  by tile, shores and all, which costs what making the bitmap costs; with one a frame the desktop spectator's 17
        //  provinces of sea drew 9 tile by tile in every picture of the ground, measured 615 → 1,050 ms a frame at a CPU
        //  four times slower. `none`: nothing is made in this call)
        let seaBakes = none ? 0 : Infinity, seaAgain = none ? 0 : GROUND_BAKES;
        const seaRatio = (Math.max(zoom, artZoom) * dpr) / ((s.r / RADIUS) * (lo || 1)), seaStep = SEA_STEPS.find(x => x >= seaRatio) ?? 1;
        let made = 0;
        const late = () => budget !== null && made > 0 && now() - t0 > budget;
        /** Provinces of this picture whose ground bitmap waits its turn (another one stands in): the picture is not final. */
        this.waiting = 0;
        const bake = (e, list) => {
          const sv = svOf(e), chartOnly = sv?.kind === 'chart';
          const key = `${e.p},${e.q}@${s.key}${lo ? `~${lo}` : ''}${EDGES ? '+e' : ''}|${e.prov?.roadMask ?? ''}|${ringsOpen ?? ''}|${washSig.get(`${e.p},${e.q}`) ?? ''}|${sv?.sig ?? ''}|${this.luBy?.get(`${e.p},${e.q}`)?.sig ?? ''}|${tpNow.version}|${this.homeProv === `${e.p},${e.q}` ? 'h' : this.homeNearSig?.get(`${e.p},${e.q}`) ?? ''}`;
          // (demo-sea: a province of the sea — its bitmaps live in the sea's own cache, cut to the box of its sea tiles;
          //  `|d…`: the river's delta is on this sea only while the river's own province is in the picture too)
          const cache = e.sea ? this.seaCache : this.groundCache, ck = e.sea ? `${key}|d${list.filter(t => t.delta).map(t => t.idx).join('.')}~s${seaStep}` : key;
          const hit = cache.get(ck);
          if (hit) { hit.pass = pass; cache.delete(ck); cache.set(ck, hit); return hit; }
          // (fix-631: a sea province's bitmap of another step or state stands in while the camera moves, and while this
          //  call's turns for making one again are spent; one without any is made now — or it would be drawn tile by tile)
          const seaOld = e.sea ? this.seaStale(e) : null;
          if (seaOld && (passing || seaAgain <= 0)) { seaOld.pass = pass; return seaOld; }
          if (e.sea) list = list.filter(t => !t.cloud);
          if (e.sea && !list.length) return null;
          // (`rush`: the opening prepares its first picture. A bitmap made while a sprite of it is still on its way is
          // thrown away and made again with every frame, the survey's soft edge and all: a fifth of a second each
          // time. So the province's sprites are asked for first, into a context that paints nothing, and its bitmap
          // waits until they are all here)
          if (rush && !chartOnly) {
            const had = this.misses;
            this.misses = 0; g = INERT_CTX;
            for (const t of list) if (painted(t)) groundOf(t);
            for (const t of list) washOf(t);
            g = ctx;
            const missing = this.misses;
            this.misses = had;
            if (missing) return null;
          }
          // (a sheet of chart that has any picture, of the tile view or the far view, keeps it while the camera travels:
          // chart is chart, and making the sheets of every province a flight passes over pushed the land's own ground
          // out of the cache, so the way back had none)
          if (passing && !rush && chartOnly && (this.groundStale(e) || this.farStale(e))) return null;
          // (a sheet of chart is cheap: it does not wait for its turn as painted ground does)
          if (e.sea ? seaBakes <= 0 : bakes <= 0 && !(chartOnly && charts > 0)) return null;
          if (!e.sea && late()) return null;
          // (the opening: a province whose record is still on its way is not made twice, once without it)
          if (rush && e.wait) return null;
          if (passing && !rush && !chartOnly && this.groundStale(e)) return null;
          const c = provincePixel(e.p, e.q), res = (s.r / RADIUS) * (lo || 1) * (e.sea ? seaStep : 1);
          let B = GROUND_BOX;
          if (e.sea) {
            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
            for (const t of list) { if (t.x < x0) x0 = t.x; if (t.x > x1) x1 = t.x; if (t.y < y0) y0 = t.y; if (t.y > y1) y1 = t.y; }
            B = { left: Math.ceil(c.x - x0) + SEA_PAD.left, right: Math.ceil(x1 - c.x) + SEA_PAD.right, top: Math.ceil(c.y - y0) + SEA_PAD.top, bottom: Math.ceil(y1 - c.y) + SEA_PAD.bottom };
            if (!this.seaRoom(Math.ceil((B.left + B.right) * res) * Math.ceil((B.top + B.bottom) * res), pass)) { if (seaOld) seaOld.pass = pass; return seaOld; }
          }
          const cv = spare(Math.ceil((B.left + B.right) * res), Math.ceil((B.top + B.bottom) * res)), gg = cv?.getContext?.('2d');
          if (!gg) return null;
          if (e.sea) { seaBakes--; if (seaOld) seaAgain--; } else if (chartOnly) charts--; else bakes--;
          made++;
          gg.setTransform(res, 0, 0, res, (B.left - c.x) * res, (B.top - c.y) * res);
          const box = { x: c.x - B.left, y: c.y - B.top, w: B.left + B.right, h: B.top + B.bottom };
          if (chartOnly) {
            // nothing of this province is surveyed: its ground is the chart
            // (its chart reads the neighbours' terrain: one that waits for the next frame, terrainLookup's `onWait`,
            // is a miss; the bitmap painted across it is shown in this frame and not kept, as a sprite on its way)
            const before = this.misses;
            paintChart(gg, list, { res, nameAt: chartName, own: true });
            if (e.sea) seaVeil(gg, list, e.seaRings, res);
            const v = { cv, x: box.x, y: box.y, w: box.w, h: box.h, px: cv.width * cv.height, pass };
            if (this.misses === before) {
              if (e.sea) { this.seaCache.set(ck, v); this.seaPixels += v.px; }
              else { this.groundCache.set(key, v); this.groundPixels += v.px; this.trimGround(pass); }
            }
            return v;
          }
          const had = this.misses;
          this.misses = 0;
          g = gg;
          for (const t of list) if (painted(t)) groundOf(t);
          country(list);
          // a skirt that hangs over a tile of the next province belongs under that tile: cut it away (the
          // neighbour's own bitmap has the tile), a hair inside the hex so no seam opens between the two;
          // then the territory and the grid, which stay inside this province's own hexes
          gg.globalCompositeOperation = 'destination-out'; gg.fillStyle = '#000'; gg.beginPath();
          for (const t of list) for (const [dq, dr] of [EDGE_DIRS[2], EDGE_DIRS[3]]) {
            const nq = t.q + dq, nr = t.r + dr, nb = byHex.get(keyOf(nq, nr));
            // the tile in front: this province's own (drawn here), cloud or no land (the skirt shows), or the next province's land
            if (nb ? nb.pk === t.pk || nb.cloud : !terrainAt(nq, nr)) continue;
            const at = project(nq, nr);
            hexPoints(at.x, at.y, 0.8).forEach(([px, py], j) => (j ? gg.lineTo(px, py) : gg.moveTo(px, py)));
            gg.closePath();
          }
          gg.fill(); gg.globalCompositeOperation = 'source-over';
          for (const t of list) washOf(t);
          gridOf(list.filter(painted));
          g = ctx;
          // the survey over the paint: the muted land out of sight, the chart over what is not surveyed, the soft edge
          if (sv?.kind === 'mixed') {
            const sheet = spare(cv.width, cv.height), sg = sheet?.getContext?.('2d');
            if (sg) {
              sg.setTransform(res, 0, 0, res, (B.left - c.x) * res, (B.top - c.y) * res);
              paintChart(sg, list, { res, nameAt: chartName, own: true });
              // (the same sheet without its ink: the chart is quiet next to painted land)
              const bare = spare(cv.width, cv.height), bg = bare?.getContext?.('2d');
              if (bg) { bg.setTransform(res, 0, 0, res, (B.left - c.x) * res, (B.top - c.y) * res); paintChart(bg, list, { res, nameAt: chartName, own: true, ink: false }); }
              applySurvey(gg, { box, res, survey, sig: sv.sig, chart: sheet, plain: bg ? bare : null, coarse: !!lo });
            }
          }
          // (infinite-zoomout: the sea out of sight thins away into the endless sea — after the survey's own edge)
          if (e.sea) seaVeil(gg, list, e.seaRings, res);
          const whole = this.misses === 0;
          this.misses += had;
          const v = { cv, x: c.x - B.left, y: c.y - B.top, w: B.left + B.right, h: B.top + B.bottom, px: cv.width * cv.height, pass };
          if (whole) {
            if (e.sea) { this.seaCache.set(ck, v); this.seaPixels += v.px; }
            else { this.groundCache.set(key, v); this.groundPixels += v.px; this.trimGround(pass); }
          }
          return v;
        };
        const bare = demoRoads || demoRivers || rivers.length > 0;   // preview roads and rivers change with the holdings: no bitmap
        if (!bare && first) { const fe = entries.find(e => `${e.p},${e.q}` === first && e.terrain && e.fog !== 'unopened' && !e.sea); if (fe) bake(fe, byProv.get(first) ?? []); }
        // (demo-sea: the provinces of the sea come after the land's — the land takes the frame's bakes first, and the sea lies over the land's edge as its tiles did)
        if (!bare) for (const e of entries.slice().sort((a, b) => (a.sea ? 1 : 0) - (b.sea ? 1 : 0) || provincePixel(a.p, a.q).y - provincePixel(b.p, b.q).y)) {
          // (demo-sea: a province of the sea keeps its bitmap in a cache of its own — SEA_PIXELS —, so the land's bitmaps
          //  keep theirs; one that has no bitmap yet, or no room for one, is drawn tile by tile below: the same picture)
          if (e.fog === 'unopened' || !e.terrain) continue;
          const pk = `${e.p},${e.q}`, list = byProv.get(pk) ?? [];
          const t0 = SEA ? globalThis.performance?.now?.() ?? 0 : 0;
          let v = bake(e, list);
          if (!v && e.sea) continue;
          if (!v) {
            // its bitmap waits its turn (a flight crosses many provinces at once): the newest one this province had,
            // of any sprite set or state, stands in, so the land never shows half made (tile by tile, the chart
            // without its soft edge: the dark seam of the second review's landing frames); it is asked for again
            // with the next frame
            // (asked for again only while the cache has room for it: a picture larger than the cache can hold is
            // not made again every frame)
            if (this.groundPixels < GROUND_PIXELS_MAX - 1_500_000) { this.misses++; this.waiting++; }
            // (flying in from afar a province has no ground of the tile view yet: its far picture, which was on screen a
            // moment ago, stands in until its turn comes; drawing it tile by tile cost a flight's frame a tenth of a second)
            v = list.length ? this.groundStale(e) ?? (passing ? this.farStale(e) : null) : null;
            if (!v) continue;
          }
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(v.cv, v.x, v.y, v.w, v.h);
          // (fix-631b: what a land bitmap cost — its making and its first copy, where the canvas paints what was asked of it)
          if (SEA && !e.sea && v.cost === undefined) v.cost = (globalThis.performance?.now?.() ?? 0) - t0;
          baked.add(pk);
        }
      }
      const rest = baked.size ? tiles.filter(t => !baked.has(t.pk)) : tiles;
      for (const t of rest) if (!t.cloud && painted(t)) groundOf(t);
      // (the country's passes are a bitmap's: on tiles drawn one by one only when no province waits for its bitmap. Frames
      // with provinces waiting are stand-ins, drawn again once the bitmaps are made; running the blend, swell, shores and
      // land use over every waiting tile on each of them made a 61-province world's first second and its pans a half
      // slower, measured on a live 12-bot world. A province the cache cannot hold is not waiting, and keeps its country)
      // (a wait that does not end, a bitmap that can never be made, does not keep the land without its country: after
      // WAIT_COUNTRY frames of waiting the pass runs on the tiles as before)
      this.waitFrames = this.waiting ? (this.waitFrames ?? 0) + 1 : 0;
      if (rest.length && (!this.waiting || this.waitFrames > WAIT_COUNTRY)) country(rest.filter(t => !t.cloud));
      for (const t of rest) washOf(t);
      // the hex grid, exactly on the game's hexes, under the props (not in the far view: land, not a board)
      if (!far) gridOf(rest.filter(painted));
      // land that waits for its bitmap: what is not surveyed is chart from the first frame (its soft edge comes with the bitmap)
      if (!far && survey && !survey.showAll) { const sheet = rest.filter(t => !t.cloud && t.lv < L2); if (sheet.length) paintChart(ctx, sheet, { res: s.r / RADIUS, nameAt: chartName }); }
      if (!far) between?.(ctx);
    }
    if (far === 'ground' || part === 'ground') return tiles.length;
    // what stands on one tile: cloud sea, the Engine, a Seat, relics, the terrain's props, a camp, a holding
    const propsOf = (t) => {
      if (t.cloud) {
        // (`sea`: the map paints the cloud sea as one body over the tiles: map/cloudsea.mjs; no stamp per hex)
        // (`past`, demo-sea: past the sea's own edge — the endless sea (map/surround.mjs), in the far bitmaps too)
        if (sea || t.past) return;
        const c = this.image('fog', s.key, `cloud_${t.v}`);
        if (c) draw(c, t);
        EDGE_DIRS.forEach(([dq, dr], e) => {
          const nb = byHex.get(keyOf(t.q + dq, t.r + dr));
          const open = nb ? !nb.cloud : fogAt(t.q + dq, t.r + dr) !== 'unopened';
          if (!open) return;
          const b = this.image('fog', s.key, `bank_${e}`); if (b) draw(b, t);
        });
        return;
      }
      // (LP80-1: tile-fx reads a water tile's kind from `t.wk`; the ground bitmap that sets it is cached across model rebuilds)
      if (t.name === 'water') waterOf(t);
      // (⑭ abolished, 2026-11-18: the map has no centre. Province (0, 0) is land like any other: no Engine, no bell
      // tower, no paving or plaza; it carries what its own tiles carry. Held by web-frontier-no-centre.test.mjs)
      // (a ring that has just opened still sheds its cloud: the chart comes out from under it)
      if (t.lv < L2) {
        if (opening !== null && t.ring === opening && openFrame < 8) { const c = this.image('fog', s.key, `cloud_1_open_${openFrame}`); if (c) draw(c, t); }
        // (the win paths' art is public — the goal card's pins show it through the fog — so it stands on the chart too:
        //  a piece on the map table; map/pathtiles.mjs, WYL-16 Q-PT-6) — tile-paths' variation buildings in the chart's
        //  sepia ink there, no colour and no shadow (fix-0730-tiles, owner 2026-12-09 Q-LPT-1 (b): map/pathink.mjs)
        else if (t.path && !far) for (const id of t.path) { const img = this.image('paths', s.key, id); if (img) raise(t.x, t.y, () => draw(isVariety(id) ? inkSprite(img) : img, t)); }
        return;
      }
      // (multitile-bld: a hex under a headline building's sprite draws nothing of its own; the building is drawn after the props)
      if (bigAt?.has(t)) return;
      // a Seat's camp spreads over its province's centre and six neighbours
      if (!CENTRE_LAND && t.centre && t.ring === 1) {
        const es = ART_SIZES[Math.min(ART_SIZES.length - 1, ART_SIZES.indexOf(s) + 1)], kk = RADIUS / es.r, m = 1.8;
        const st0 = this.image('specials', es.key, `seat_${ART_FACTIONS[wedgeOf(t.p, t.pq)] ?? 'ember'}`), st = st0 && t.lv === L2 && !far ? mutedSprite(st0) : st0;
        if (st) raise(t.x, t.y, () => g.drawImage(st, t.x - es.ax * kk * m, t.y - es.ay * kk * m + TOP_LIFT * m, es.w * kk * m, es.h * kk * m));
        return;
      }
      if (!CENTRE_LAND && t.ring === 1 && nearCentre(t)) return;
      if (t.relic) {
        const f = t.relic.holder;
        const img = this.image('specials', s.key, f === null || f === undefined ? 'relic_open' : `relic_${ART_FACTIONS[f]}`);
        if (img) stand(img, t);
        return;
      }
      if (t.waystone) { const img = this.image('specials', s.key, `waystone_${ART_FACTIONS[t.waystone.faction] ?? 'ember'}`); if (img) stand(img, t); return; }
      // (a win path's big art — a great work, the marker, a library, the council — stands instead of the props, as a relic)
      // (a conquest look's banners in the castle holder's colour: fix-0730-tiles, Q-LPT-1 (b))
      const pathImg = (id) => { const img = this.image('paths', s.key, id); return img && hasBanners(id) ? bannerSprite(img, t.pathN) : img; };
      if (t.path && PATH_ART[t.path[0]].big) { for (const id of t.path) { const img = pathImg(id); if (img) stand(img, t); } return; }
      // (tile-art: a look's own ground carries what lies low on it; what stands on a biome's land wears the biome's colours)
      const lk = lookOf(t);
      const pr0 = t.river ? this.image('rivers_props', s.key, `${t.name}_${String(t.river).padStart(2, '0')}`)
        : coded(t) || lowProp(t) || (lk?.own && plainGround(t) && LOW_PROPS.has(t.name)) || waterOf(t)?.sprite ? null : this.image(siteGround(t) ? 'sites_props' : 'props', s.key, `${t.name}_${t.v}`);
      const pr = pr0 && lk?.b ? LOOK.tint(pr0, lk.b, t.river || siteGround(t) ? 'ground' : t.name === 'forest' ? 'tree' : t.name === 'mountain' ? 'mountain' : 'ground') : pr0;
      if (coded(t)) reliefOf(t);
      // (what floats on water lies in the plane)
      if (pr) {
        if (t.name === 'water') draw(t.lv === L2 && !far ? mutedSprite(pr) : pr, t);
        else if (!far && (t.name === 'mountain' || t.name === 'forest') && !t.river) risen(pr, t);
        else stand(pr, t);
      }
      if (opening !== null && t.ring === opening && openFrame < 8) { const c = this.image('fog', s.key, `cloud_1_open_${openFrame}`); if (c) draw(c, t); }
      if (t.camp) { const c = this.image('specials', s.key, 'barbarian_1'); if (c) stand(c, t); }
      if (t.tp?.tall.length && tpShown(t) && tpFree(t)) for (const it of t.tp.tall) tpDraw(it, t, false);
      if (t.path) for (const id of t.path) { const img = pathImg(id); if (img) stand(img, t); }
      if (!far && plotsBy) plotOf(t);
      if (!far && rivalBy && t.lv === L3) rivalOf(t);
      if (t.site === undefined) return;
      let img = null;
      if (t.state === 1 && t.owner < 6) {
        // a village is drawn by code at the size the screen asks for (map/village.mjs): never a stretched sprite.
        // (the far bitmaps keep the baked art: there a village is a few px; the viewer's own are drawn last, `heroes`)
        if (!far) { if (!t.hero || g !== ctx) villageOf(t); return shieldOf(t); }
        const tier = ART_TIERS[t.tier] ?? 'hamlet';
        img = this.image('holdings', s.key, `${tier}_${tier === 'stronghold' || t.walls ? 'w' : 'o'}_${ART_FACTIONS[t.owner]}`);
      } else if (t.state === 2) img = this.image('specials', s.key, 'barbarian_1');
      else if (t.state === 5) img = this.image('specials', s.key, 'freecity_town');
      else if (SITE_LAND.has(t.name)) img = this.image('holdings', s.key, 'site');
      if (img) stand(img, t);
      shieldOf(t);
    };
    // a mountain and a wood are the relief of the board: drawn larger than their tile's sprite about their foot, with
    // a shadow cast on the ground toward the lower right (the light of every prop comes from the upper left)
    const risen = (img, t) => {
      const M = RISE[t.name], fy = t.y + RADIUS * M.foot, pic = t.lv === L2 ? mutedSprite(img) : img;
      if (M.shadow && g.ellipse) {
        g.save(); g.translate(t.x, fy); g.rotate(0.3);
        g.fillStyle = `rgba(26,22,14,${M.shadow})`; g.beginPath(); g.ellipse(RADIUS * 0.58, RADIUS * 0.02, RADIUS * 0.92, RADIUS * 0.3, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = `rgba(26,22,14,${M.shadow * 0.8})`; g.beginPath(); g.ellipse(RADIUS * 0.36, 0, RADIUS * 0.6, RADIUS * 0.2, 0, 0, Math.PI * 2); g.fill();
        g.restore();
      }
      raise(t.x, fy, () => { g.save(); g.translate(t.x, fy); g.scale(M.w, M.h); g.translate(-t.x, -fy); draw(pic, t); g.restore(); });
    };
    // the relief drawn by code (map/relief.mjs): a mountain stands on its tile, a wood is its trees, each upright on
    // its own spot and as large as its row; kept as bitmaps for the size on screen, so each is one copy
    const reliefOf = (t) => {
      const px = Math.max(zoom, artZoom) * dpr, muted = t.lv === L2 && !far, biome = lookOf(t)?.b;
      const put = (kind, variant, x, y, u, fy) => {
        const sp = reliefSprite(kind, u * px, variant);
        if (!sp) return;
        // (tile-art: on a biome's land a mountain and a tree wear its colours: the same picture, recoloured once)
        // (kept on the piece itself: a wood asks for every tree on every frame)
        const cv = biome ? ((sp.tints ??= {})[biome] ??= LOOK.tint(sp.cv, biome, kind === 'mountain' ? 'mountain' : 'tree')) : sp.cv;
        const pic = muted ? mutedSprite(cv) : cv;
        raise(x, fy, () => { const was = g.imageSmoothingEnabled; g.imageSmoothingEnabled = true; g.drawImage(pic, x - sp.ox * u, y - sp.oy * u, sp.w * u, sp.h * u); g.imageSmoothingEnabled = was; });
      };
      if (t.name === 'forest') {
        // (on-tile props: some of a wood's trees are another species, a sprite in place of the code-drawn tree — which
        //  stays while the sprite is on its way; round a landmark in the wood its own trees stand back)
        const tp = tpShown(t) ? t.tp : null, mark = tp?.clear && tp.tall[0] && tpFree(t) ? tp.tall[0] : null;
        woodAt(t).forEach((tr, i) => {
          if (mark && Math.hypot(tr.x - mark.x, tr.y - mark.y) < tp.clear) return;
          const sp = tp?.wood?.(i) ?? null;
          if (sp && tpDraw({ id: sp.id, x: tr.x, y: tr.y, s: tr.s * sp.s }, t, false)) return;
          const x = t.x + tr.x * RADIUS, y = t.y + tr.y * RADIUS; put(tr.kind, tr.variant, x, y, RADIUS * tr.s * RELIEF_SCALE.tree, y);
        });
        return;
      }
      const u = RADIUS * RELIEF_SCALE.mountain;
      // (its shadow lies on the ground: laid flat, and not cut out of a host that stands behind it)
      if (g === ctx) paintMountainShadow(g, t.x, t.y, u, { alpha: RELIEF.shadow * (muted ? 0.6 : 1) });
      put('mountain', t.v - 1, t.x, t.y, u, t.y + RADIUS * RELIEF.foot);
    };
    const shieldOf = (t) => { if (t.shield) { const d = this.image('holdings', s.key, 'shield'); if (d) stand(d, t); } };
    // a village: its picture for this size on screen (the tilt draws the near rows larger: the picture is made for that)
    const villageOf = (t) => {
      const pl = villagePlace(t), U = RADIUS * pl.scale, cx = t.x + pl.x, cy = t.y + pl.y;
      // (the viewer's own active village shows what it has built: one addition a kind of building, map/village.mjs annexes)
      // (buildings on tiles, Q-BLD-13 (a): with its buildings on their own tiles the annexes stay only at far zoom)
      // (Q-BLD-I4 (c): a building on the village's own tile is drawn as the village's annex of its kind, at any zoom)
      const mineV = t.hero && workNow && workNow.p === t.p && workNow.q === t.pq && workNow.tile === t.idx;
      // (fix-lp67, Q-LP67-3 (a): another nation's village in sight now shows the buildings on its own tile the same way)
      const annex = !mineV ? (t.lv === L3 ? rivalHome?.get(`${t.p},${t.pq},${t.idx}`) ?? null : null) : !plotsBy || zoom < PLOT_ANNEX_ZOOM ? workNow.built : homeAnnex();
      const v = villageSprite(U * Math.max(zoom, artZoom) * dpr, { tier: t.tier ?? 0, faction: t.owner, walls: !!t.walls, variant: ((t.q * 7 + t.r * 13) & 1), annex });
      if (!v) return;
      // (village-bld-wire) the village tile grows with its finished buildings: an overlay round the rim, behind the village
      if (buildingArtNow().growth) {
        // (own: every finished building of the village — board.mjs buildingsOf counts the plots' copies; another nation's in
        //  sight now: its plot record's finished copies, when the page has one — fix-lp67 #537 `board.others`)
        const count = mineV ? (workNow.built ?? []).reduce((a, n) => a + (Number(n) || 0), 0)
          : t.lv === L3 ? (survey?.board?.others ?? []).filter(o => o.p === t.p && o.q === t.pq && o.tile === t.idx).reduce((a, o) => a + (o.plots ?? []).reduce((b, x) => b + (x.copies ?? []).filter(d => Number(d) <= chainNow).length, 0), 0) : 0;
        // (the outskirts reach the near edges of the tiles behind and beside: kept off a village, camp, relic or waystone there)
        const marked = (q, r) => { const n = byHex.get(keyOf(q, r)); return !!n && !n.cloud && (n.site !== undefined || !!n.camp || !!n.relic || !!n.waystone); };
        const capped = marked(t.q, t.r - 1) || marked(t.q + 1, t.r - 1), left = marked(t.q - 1, t.r), right = marked(t.q + 1, t.r);
        if (count > 0) raise(t.x, t.y, () => { g.save(); if (t.lv === L2) g.globalAlpha = 0.55; paintVillageGrowth(g, t.x, t.y, RADIUS, { count, own: !!mineV, faction: t.owner, tier: t.tier ?? 0, hq: t.q, hr: t.r, capped, left, right }); g.restore(); });
      }
      const pic = t.lv === L2 ? mutedSprite(v.cv) : v.cv;
      raise(cx, cy, () => { const was = g.imageSmoothingEnabled; g.imageSmoothingEnabled = true; g.drawImage(pic, cx - v.ox * U, cy - v.oy * U, v.w * U, v.h * U); g.imageSmoothingEnabled = was; });
      // (item 25-4) a look the viewer put on their OWN village: asked of the one gate (fcosmetics.mjs), null for every other village
      const look = cosmeticsNow().village(t);
      if (look) raise(cx, cy, () => paintVillageCosmetic(g, cx, cy, U, look));
    };
    // the viewer's active village at work (map/board.mjs through the survey; map/villagework.mjs): what it has built, its queue, its fields
    const workRec = survey && !survey.showAll ? survey.board?.work ?? null : null;
    let workNow = null;
    if (workRec) { try { workNow = { ...workRec, ...villageWork(workRec, survey.chainNow?.() ?? 0, { oreExtra: this.oreAround(workRec.p, workRec.q, workRec.tile)?.total ?? null }) }; } catch { workNow = null; } }
    // (walletless demo, buildings on tiles — bld-impl-1) each plot of the active village on its own tile: the building at
    // the level of its finished copies, or a staked plot with its scaffold and ring timer while the first is under way
    const plotsBy = Array.isArray(workRec?.plots) && workRec.plots.length ? new Map(workRec.plots.map(x => [`${x.p},${x.q},${x.tile}`, x])) : null;
    const chainNow = plotsBy ? Number(survey.chainNow?.() ?? 0) : 0;
    // (Q-BLD-I4 (c)) the building on the village's own tile, as an annex list: its kind only, once a copy is finished
    const homeAnnex = () => {
      const x = plotsBy?.get(`${workRec.p},${workRec.q},${workRec.tile}`), out = (workNow?.built ?? []).map(() => 0);
      if (x && x.copies.some(d => Number(d) <= chainNow)) out[x.item] = 1;
      return out;
    };
    const plotOf = (t) => {
      const x = plotsBy.get(`${t.p},${t.pq},${t.idx}`);
      if (!x || (t.p === workRec.p && t.pq === workRec.q && t.idx === workRec.tile)) return;
      const done = x.copies.filter(d => Number(d) <= chainNow).length, kind = BUILDING_KINDS[x.item];
      const next = x.copies.map(Number).filter(d => d > chainNow).sort((a, b) => a - b)[0] ?? null;
      const q = next !== null ? (workNow?.queue ?? []).find(e => Number(e.doneAt) === next) : null;
      const share = q?.share ?? 0;
      raise(t.x, t.y + RADIUS * 0.34, () => {
        g.save();
        if (t.lv === L2) g.globalAlpha = 0.55;
        // (village-bld-wire: `at` tells a page's bigger art where it stands — its look, and a host on the tile keeps it small)
        // (`capped`: a village, camp, relic or waystone stands on a tile just above — the art must not rise over its foot)
        const capped = [keyOf(t.q, t.r - 1), keyOf(t.q + 1, t.r - 1)].map(k => byHex.get(k)).some(n => n && !n.cloud && (n.site !== undefined || n.camp || n.relic || n.waystone));
        const at = { hq: t.q, hr: t.r, capped, hosted: (survey.board?.hosts ?? []).some(h => h.p === t.p && h.q === t.pq && Number(h.tile) === t.idx) };
        paintBuildingTile(g, t.x, t.y, RADIUS, done > 0 ? { kind, level: done, faction: survey.faction ?? 0, own: true, at } : { kind: 'plot', share, own: true, at });
        g.restore();
      });
    };
    // (fix-lp67, owner r0ze 2026-12-06 15:06 Q-LP67-3 (a)) the other nations' buildings: the same tile art as the player's,
    // in their nation's roof colour, without the gold "yours" ring and a little dimmed — whose it is reads at a glance. Only
    // on tiles in sight now (L3; Q-BLD3-5 (a): the fog rule unchanged, nothing remembered), finished copies only; the
    // building on a village's own tile is that village's annex, as the player's own is
    const rivalNow = Number(survey?.chainNow?.() ?? 0);
    const rivalRecs = survey && !survey.showAll && Array.isArray(survey.board?.others) ? survey.board.others : null;
    let rivalBy = null, rivalHome = null;
    if (rivalRecs) for (const v of rivalRecs) for (const x of v.plots ?? []) {
      const done = (x.copies ?? []).filter(d => Number(d) <= rivalNow).length;
      if (!done || !BUILDING_KINDS[x.item]) continue;
      const k = `${x.p},${x.q},${x.tile}`;
      if (x.p === v.p && x.q === v.q && x.tile === v.tile) { rivalHome ??= new Map(); const a = rivalHome.get(k) ?? [0, 0, 0, 0, 0, 0]; a[x.item] = done; rivalHome.set(k, a); }
      else { rivalBy ??= new Map(); rivalBy.set(k, { item: x.item, done, nation: v.nation }); }
    }
    const rivalOf = (t) => {
      const x = rivalBy.get(`${t.p},${t.pq},${t.idx}`);
      if (!x || t.site !== undefined) return;
      // (lane-d-catchup, verify-pr619 F2) the same layout and height cap as the player's own (village-bld-wire `at`): a rival
      // building just below a village, camp, relic or waystone keeps its art low instead of rising over that tile's foot
      const capped = [keyOf(t.q, t.r - 1), keyOf(t.q + 1, t.r - 1)].map(k => byHex.get(k)).some(n => n && !n.cloud && (n.site !== undefined || n.camp || n.relic || n.waystone));
      raise(t.x, t.y + RADIUS * 0.34, () => {
        g.save(); g.globalAlpha = 0.85;
        paintBuildingTile(g, t.x, t.y, RADIUS, { kind: BUILDING_KINDS[x.item], level: x.done, faction: x.nation ?? 0, own: false, at: { hq: t.q, hr: t.r, capped } });
        g.restore();
      });
    };
    // province borders: ink with its halo over painted land, a quiet sepia line on the chart. A line on the ground: laid
    // before what stands on it (it ran across the crowns of a wood and the face of a mountain once those stood upright),
    // and so under the hosts, the people and their labels too
    if (has('props') && !far) for (const e of entries) if (e.fog !== 'unopened' && !e.sea) this.frame(ctx, { p: e.p, q: e.q, fog: 'clear', selected: e.selected, zoom, sv: svOf(e), survey });
    // (multitile-bld, the walletless demo unless ?bigbld=off: map/bigbld.mjs plans which free hexes a headline building's sprite
    //  covers this frame — surveyed open land with nothing standing, away from the hero's ring; else the one-hex art)
    let bigAt = null;
    if (BIG && !far && has('props')) {
      const heroRing = new Set();
      for (const u of tiles) if (u.hero) for (const [dq, dr] of EDGE_DIRS) heroRing.add(keyOf(u.q + dq, u.r + dr));
      const hostAt = new Set();
      for (const e of entries) for (const h of e.prov?.entries ?? []) if (h.state >= 1 && h.state <= 3) hostAt.add(`${e.p},${e.q},${h.tile}`);
      for (const a of survey?.board?.arrivals ?? []) hostAt.add(`${a.p},${a.q},${a.tile}`);
      const sel = BIG.selected?.();
      if (sel && Number.isInteger(sel.idx)) hostAt.add(`${sel.p},${sel.q},${sel.idx}`);
      try {
        bigAt = BIG.plan(tiles, { at: (q, r) => byHex.get(keyOf(q, r)), ready: id => !!this.image('bigbld', s.key, id),
          shown: u => !u.cloud && u.lv >= L2 && !u.hero,
          free: u => !u.cloud && u.lv >= L2 && SITE_LAND.has(u.name) && u.site === undefined && !u.camp && !u.relic && !u.waystone && !u.path && !u.river && !u.hero && !heroRing.has(keyOf(u.q, u.r)) && !plotsBy?.has(`${u.p},${u.pq},${u.idx}`),
          busy: u => hostAt.has(`${u.p},${u.pq},${u.idx}`) });
      } catch { bigAt = null; }
    }
    // one headline building: its sprite about the footprint's centroid, standing upright; what stands on a tile in front
    // of it is cut out of it (as from a host's figure, below), so the depth reads right. Hosts and marks come after it.
    // (fix-649b, verify-pr649 F-1: the cut-out is composed in the sprite's own upright frame and kept — map/bigbld.mjs
    //  recordFront — and made again only when what the front tiles draw, seen from that frame, changes; the kept
    //  picture is drawn as the sprite was, sheared upright about its foot)
    const bigOf = (e) => {
      const img = this.image('bigbld', s.key, e.sprite);
      if (!img) return;
      const c = e.cell, pic = e.foot.some(u => u.lv === L2) ? mutedSprite(img) : img;
      const bx = e.x - c.ax, by = e.y - c.ay + TOP_LIFT, fade = e.fade ? BIG?.fade ?? 0.5 : 1;
      const put = (src, sw = 0, sh = 0) => { g.save(); if (fade < 1) g.globalAlpha *= fade; g.imageSmoothingEnabled = true; if (sw) g.drawImage(src, 0, 0, sw, sh, bx, by, c.w, c.h); else g.drawImage(src, bx, by, c.w, c.h); g.restore(); };
      const front = e.front.filter(u => !u.cloud && !bigAt.has(u));
      const m = front.length && BIG?.record ? ctx.getTransform?.() ?? null : null;
      if (!m || !(m.a > 0) || !(m.d > 0) || m.b || m.c) { raise(e.x, e.y, () => put(pic)); return; }
      const mb = up && !far ? up(e.x, e.y) : null;
      const sb = mb ? { a: 1, b: 0, c: mb.sh, d: mb.vs, e: -mb.sh * e.y, f: e.y * (1 - mb.vs) } : { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
      const M0 = { a: m.a, b: 0, c: 0, d: m.d, e: m.e, f: m.f }, cw = Math.max(1, Math.ceil(c.w * m.a)), ch = Math.max(1, Math.ceil(c.h * m.d));
      let rec;
      try { rec = BIG.record((rg) => { rg.drawImage(pic, bx, by, c.w, c.h); g = rg; for (const u of front) propsOf(u); }, { base: M0, frame: BIG.mul(M0, sb), x: e.x, y: e.y, z: m.a, h: c.h }); } finally { g = ctx; }
      rec.sig = `${m.a}|${m.d}|${rec.sig}`;
      const cache = (this.bigCache ??= new Map()), ck = `${e.sprite}@${e.x},${e.y}`, at = `${m.e},${m.f},${mb?.sh},${mb?.vs}`;
      let hit = cache.get(ck);
      // (the kept picture while what stands in front has drifted less than BIG_DRIFT px; exact again once the view stands still)
      const still = hit?.at === at;
      if (hit) hit.at = at;
      if (!hit || !BIG.kept(hit.rec, rec, still ? 0 : undefined)) {
        const cv = hit?.cv ?? spare(cw, ch), cg = cv?.getContext?.('2d') ?? null;
        if (!cg) { raise(e.x, e.y, () => put(pic)); return; }
        if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
        const kx = cw / c.w, ky = ch / c.h, K = { a: kx, b: 0, c: 0, d: ky, e: -bx * kx, f: -by * ky }, B = BIG.mul(K, BIG.inv(sb));
        cg.setTransform(1, 0, 0, 1, 0, 0); cg.globalCompositeOperation = 'source-over'; cg.globalAlpha = 1; cg.clearRect(0, 0, cw, ch);
        cg.setTransform(K.a, 0, 0, K.d, K.e, K.f); cg.imageSmoothingEnabled = true; cg.drawImage(pic, bx, by, c.w, c.h);
        cg.globalCompositeOperation = 'destination-out'; cg.setTransform(B.a, B.b, B.c, B.d, B.e, B.f);
        try { g = cg; for (const u of front) propsOf(u); } finally { g = ctx; cg.globalCompositeOperation = 'source-over'; cg.setTransform(1, 0, 0, 1, 0, 0); }
        if (!hit) { cache.set(ck, (hit = { cv, at })); if (cache.size > 12) cache.delete(cache.keys().next().value); }
        hit.rec = rec; this.bigMade = (this.bigMade ?? 0) + 1;
      }
      // (a picture kept with some drift: one more frame once this one is drawn — if the view stands still then, it is exact)
      else if (!BIG.kept(hit.rec, rec, 0) && !this.bigSettle) { this.bigSettle = true; queueMicrotask(() => { this.bigSettle = false; this.onTick?.(true); }); }
      this.bigKept = (this.bigKept ?? 0) + 1;
      raise(e.x, e.y, () => put(hit.cv, cw, ch));
    };
    // pass 2: props, holdings, cloud sea
    // (fix-lp85-fogclip, LP85-4, owner 2026-12-10 Q-LP85-3 (a): with the fog, what stands on the seen land — a great
    //  tree, a landmark, a win path's art, a village, a headline building, and any prop painter added to this pass — is
    //  clipped to the seen tiles, so nothing tall draws over the fog edge. The fog rules are unchanged: a prop of an edge
    //  tile still draws, cut at the seen boundary. What the chart and the cloud carry — the win paths' ink, the cloud — is
    //  drawn first, unclipped, as before.)
    const seenT = t => !t.cloud && t.lv >= L2;
    if (has('props')) for (const t of tiles) if (!fence || !seenT(t)) propsOf(t);
    if (fence) { g.save(); fence.clip(g); }
    if (has('props')) { if (fence) for (const t of tiles) if (seenT(t)) propsOf(t); for (const t of tiles) if (t.hero && !t.cloud && t.state === 1 && t.owner < 6 && t.lv >= L2 && !far) villageOf(t); }
    if (bigAt?.size) for (const e of [...bigAt.values()].filter(v => v.role === 'anchor').sort((a, b) => a.fy - b.fy || a.x - b.x)) bigOf(e);   // (multitile-bld: back to front)
    if (fence) g.restore();
    if (BIG && !far && has('props')) this.bigDrawn = !!bigAt?.size;
    // the far view's bitmap stops here: land, props, holdings, territory (map/sprites.mjs farBitmap)
    if (far || part === 'props') return tiles.length;
    fxOver(ctx, { zoom, tiles });   // idle life over the props, under the hosts: cloud shadows, chimney smoke (fx/idle.mjs)
    // pass 2b: hosts on their tiles, back to front (hidden under fog unless the viewer's own)
    const hosts = [], tokens = [], pills = [];
    this.tokens = tokens; this.tokensMoving = false;
    const ownHosts = survey?.ownHosts ?? new Set();
    const limited = !!survey && !survey.showAll;
    const lvAt = (p, q, idx) => byId.get(`${p},${q},${idx}`)?.lv ?? (limited ? 0 : L3);
    const seesTile = (e, idx) => lvAt(e.p, e.q, idx) === L3;
    // a battle scene plays where the viewer has it in sight, or when the viewer's own hosts fought in it
    const shown = (b) => !limited || (b.scene?.tiles ?? []).some(t => lvAt(b.scene.p, b.scene.q, t.idx) === L3 || [...(t.attackers ?? []), ...(t.defenders ?? [])].some(x => ownHosts.has(String(x.id))));
    // tiles seen for the first time dissolve out of the chart, under everything that moves (map/chart.mjs)
    if (survey?.reveals?.size && !reducedMotion()) {
      const byKey = new Map();
      for (const key of survey.reveals.keys()) byKey.set(key, null);
      for (const t of tiles) { const key = hexKey(t.q, t.r); if (byKey.has(key)) byKey.set(key, t); }
      if (paintReveal(ctx, { reveals: survey.reveals, byKey: key => byKey.get(key), res: s.r / RADIUS, now: fxNow(), nameAt: chartName }) > 0 && !this.revealTimer) this.revealTimer = setTimeout(() => { this.revealTimer = null; this.onTick(true); }, 33);
    }
    // (the survey is in the ground and the sprites already: muted land, the chart and their edge; nothing veils the frame)
    // a tile whose battle is playing shows the scene's figures, not the hosts' sprites (UI plan D4)
    // ground a player's character can stand on beside its village (people/onboard.mjs characterSpot): painted land
    // the viewer has surveyed, with no water, wood or mountain, and nothing built or camped on it
    const openGround = (hq, hr) => { const u = byHex.get(keyOf(hq, hr)); return !!u && !u.cloud && u.lv >= L2 && LOW_PROPS.has(u.name) && u.name !== 'water' && u.site === undefined && !u.camp && !(u.centre && u.ring === 1); };
    // a mountain straight below a hex two rows down (fix-lp85-leader, LP85-5): its peak comes up just under the feet of a
    // figure on that hex, which then reads as standing on the summit; pass 2b's cut (the tiles in front) does not reach it.
    // characterSpot takes another spot when it can (people/onboard.mjs)
    const screenedAt = (hq, hr) => { const u = byHex.get(keyOf(hq - 1, hr + 2)); return !!u && !u.cloud && u.name === 'mountain'; };
    const fightingAt = battleTiles((people?.battles ?? []).filter(shown), (globalThis.performance?.now?.() ?? Date.now()) / 1000);
    // the viewer's own records for the board (map/board.mjs, through the survey): the hosts' stamina, who can act,
    // the hosts whose seal is open and that stand on their destination, the marches the map draws itself
    const board = limited ? survey?.board ?? null : null;
    const ownRows = new Map((board?.hosts ?? []).map(h => [h.id, h]));
    // (a host whose seal is open stands on its destination: there it is a standing host afield, with the stamina it arrived with)
    for (const a of board?.arrivals ?? []) ownRows.set(String(a.id), { ...(ownRows.get(String(a.id)) ?? {}), id: String(a.id), p: a.p, q: a.q, tile: a.tile, unit: a.unit, stamina: a.stamina, state: 1, standing: true, forming: false, sealed: false, home: false, readyBell: Infinity });
    // (a host on a march this browser holds the order of is drawn by the map on its own ribbon, or on its destination
    // once the seal is open: never as the faded figure at its origin as well)
    const sealedOut = new Set((board?.marches ?? []).filter(m => m.known).map(m => m.host));
    const marchingNow = people?.marchingHosts ?? new Set();
    // where each player's character is by the records (people/onboard.mjs; UX design 14.3)
    const places = characterPlaces(boardCharacters(), { board, provinces: entries.map(e => e.prov).filter(Boolean), nowBell: board?.nowBell ?? people?.bell ?? 0, away: people?.away ?? [] });
    for (const e of entries) {
      if (!e.prov?.entries || e.fog === 'unopened') continue;
      const byTile = new Map();
      // a host is drawn where the viewer has it in sight; the viewer's own hosts always
      const hidden = (h) => !seesTile(e, h.tile) && !ownHosts.has(String(h.hostId ?? h.id));
      const push = (tile, h) => { if (!byTile.has(tile)) byTile.set(tile, []); byTile.get(tile).push(h); };
      // the last resolved clash: survivors keep the stance they fought in, broken arrivals show as disarray
      const last = new Map();
      for (const a of e.clash?.arrivals ?? []) if (a.present) last.set(String(a.hostId), a);
      const resident = new Set();
      for (const h of e.prov.entries) {
        if (h.state !== 1 && h.state !== 2) continue;
        if (hidden(h)) continue;
        const a = last.get(String(h.id));
        resident.add(String(h.id));
        push(h.tile, { faction: h.faction, stance: a ? ART_STANCES[a.stance] ?? 'hold' : 'hold', troops: Math.floor(Number(h.troops) / 1000), stamina: Number(h.staminaValue ?? 120) });
      }
      for (const a of last.values()) {
        if (resident.has(String(a.hostId)) || !BROKEN_FATES.has(a.fate) || hidden(a)) continue;
        push(a.tile, { faction: a.faction, stance: 'disarray' });
      }
      // arrivals of the latest bell that are not resolved yet: their revealed stance
      const pend = e.pending;
      if (pend && !pend.resolvedTs) for (const a of pend.arrivals ?? []) {
        if (!a.present || hidden(a) || resident.has(String(a.hostId))) continue;
        push(a.tile, { faction: a.faction, stance: ART_STANCES[a.stance] ?? 'hold', arriving: true });
      }
      // the flags' groups (province detail, when the figures are too small): one entry per host
      for (const [idx, list] of byTile) {
        if (fightingAt.has(`${e.p},${e.q},${idx}`)) continue;
        const hx = tileHex(e.p, e.q, idx), c = project(hx.q, hx.r);
        for (const h of list) hosts.push({ x: c.x, y: c.y, h, cx: c.x, cy: c.y, key: `${e.p},${e.q},${idx}` });
      }
      // the tokens (tile detail): one soldier per faction per tile (people/units.mjs, after the Eternum benchmark)
      const holdingTiles = new Set((byProv.get(`${e.p},${e.q}`) ?? []).filter(u => u.state === 1 && u.site !== undefined).map(u => u.idx));
      const all = [];
      for (const h of e.prov.entries) {
        if (h.state < 1 || h.state > 3 || hidden(h)) continue;
        if (h.state === 3 && sealedOut.has(String(h.id))) continue;
        const a = last.get(String(h.id));
        // (`stood`: a mustered host stands from its `fromBell` on — it is in that turn's roster — although the Province
        // keeps it as forming until that turn is resolved, about a minute into the turn after: it is drawn standing
        // from its turn, as the board's own records read it, map/board.mjs isStanding)
        all.push({ id: h.id, faction: h.faction, unit: h.unit, tile: h.tile, state: h.state, troops: Math.floor(Number(h.troops) / 1000), stamina: Number(h.staminaValue ?? 120), broken: !!a && BROKEN_FATES.has(a.fate),
          stood: h.state === 2 && Number.isInteger(h.fromBell) && h.fromBell > 0 && h.fromBell <= (board?.nowBell ?? people?.bell ?? 0) });
      }
      if (pend && !pend.resolvedTs) for (const a of pend.arrivals ?? []) {
        if (!a.present || hidden(a) || resident.has(String(a.hostId))) continue;
        all.push({ id: a.hostId, faction: a.faction, unit: a.unit, tile: a.tile, state: 1, troops: Math.floor(Number(a.troops) / 1000), stamina: Number(a.stamina ?? 120), arriving: true });
      }
      // a host of the viewer's whose seal is open stands on its destination (it is in no roster there yet: map/board.mjs arrivals)
      for (const a of board?.arrivals ?? []) {
        if (a.p !== e.p || a.q !== e.q || resident.has(String(a.id))) continue;
        all.push({ id: a.id, faction: viewerFaction, unit: a.unit, tile: a.tile, state: 1, troops: a.troops, stamina: a.stamina });
        if (!fightingAt.has(`${e.p},${e.q},${a.tile}`)) { const hx = tileHex(e.p, e.q, a.tile), c = hx ? project(hx.q, hx.r) : null; if (c) hosts.push({ x: c.x, y: c.y, h: { faction: viewerFaction, stance: 'hold', troops: a.troops, stamina: a.stamina }, cx: c.x, cy: c.y, key: `${e.p},${e.q},${a.tile}` }); }
      }
      const skip = new Set([...fightingAt].filter(k => k.startsWith(`${e.p},${e.q},`)).map(k => Number(k.split(',')[2])));
      // (on the viewer's own village the hosts stand in front of the houses, not on them: map/plates.mjs HERO)
      const heroTiles = new Set((byProv.get(`${e.p},${e.q}`) ?? []).filter(u => u.hero).map(u => u.idx));
      // (wyl16-units: the tiles a building stands on — buildings on tiles, the viewer's plots — : a host there stands in front of it, smaller)
      const builtTiles = plotsBy ? new Set([...plotsBy.values()].filter(x => x.p === e.p && x.q === e.q).map(x => x.tile)) : null;
      for (const tok of provinceTokens({ p: e.p, q: e.q, hosts: all, holdingTiles, builtTiles, heroTiles, heroSpots: HERO.hosts, viewerFaction, exploring: people?.exploringHosts ?? new Set(), marching: marchingNow, restBelow: people?.restBelow ?? 0, skipTiles: skip, unit: 0.66 * zoomBoost(RADIUS * zoom), open: openGround, screened: screenedAt, ownHosts, places })) {
        // the gold ring is the viewer's own hosts, never a whole nation's (gold means "yours": UX brief §5.3)
        if (limited) tok.own = (tok.hosts ?? []).some(id => ownHosts.has(String(id)));
        if (!tok.character) {
          // a host that stands away from every village: its pennon (the tile it stands on is held by it)
          const afield = !holdingTiles.has(tok.tile);
          if (afield && tok.status !== 'sealed') tok.pennon = true;
          const rows = tok.own ? (tok.hosts ?? []).map(id => ownRows.get(String(id))).filter(Boolean) : [];
          if (rows.length) {
            // the viewer's own: a ghost while it forms up; its stamina as a ring when it stands afield; a pip when it can act
            if (rows.every(r => r.forming)) { tok.ghost = true; tok.alpha = 0.5; tok.dashed = true; }
            else {
              if (afield) tok.ring = staminaRing(Math.min(...rows.filter(r => r.standing).map(r => r.stamina ?? 120)));
              // (the ring says how long the rest lasts: the pill's own rest mark is not said twice)
              if (tok.ring && tok.status === 'rest') tok.status = null;
              tok.pip = rows.some(r => canAct(r, board.nowBell));
            }
          }
        }
        tokens.push(tok);
      }
    }
    tokens.sort((a, b) => a.y - b.y || a.x - b.x);
    // (hosts are figures from HOST_FIGURE_MIN_R; a player's character is larger and still reads further out, down
    // to CHARACTER_FIGURE_MIN_R: a phone's selection framing shows it beside its village while the hosts are chips)
    const figures = RADIUS * zoom >= HOST_FIGURE_MIN_R;
    if (figures || (RADIUS * zoom >= CHARACTER_FIGURE_MIN_R && tokens.some(tok => tok.character))) {
      const t = (globalThis.performance?.now?.() ?? Date.now()) / 1000;
      const size = RADIUS * 0.66 * zoomBoost(RADIUS * zoom);
      // a host stands in the scene: a mountain, a wood or a town on a tile in front of it covers it. The figure
      // is drawn on a scratch, the things in front are cut out of it, and what is left goes onto the map
      const m = ctx.getTransform?.() ?? null, sc = m && m.a > 0 ? this.scratch ??= spare(8, 8) : null, sg = sc?.getContext?.('2d') ?? null;
      const tall = (u) => !!u && !u.cloud && (TALL.has(u.name) || u.camp || (u.site !== undefined && u.state !== undefined && u.state !== 0) || (!CENTRE_LAND && u.centre && u.ring <= 1));
      for (const tok of tokens) {
        if (!figures && !(tok.character && RADIUS * zoom * (tok.character.share ?? 1) >= CHARACTER_FIGURE_MIN_R)) continue;
        // (a player's character stands beside its village, often on the tile next door: what is in front of it is in front of THAT hex)
        const h = tok.hex ?? tileHex(tok.p, tok.q, tok.tile);
        // in front: the two tiles below (lower left, lower right); the Engine and a Seat reach further up
        const front = h ? [byHex.get(keyOf(h.q - 1, h.r + 1)), byHex.get(keyOf(h.q, h.r + 1)), byHex.get(keyOf(h.q - 1, h.r + 2))].filter((u, i) => tall(u) && (i < 2 || u.centre)) : [];
        // (a host's figure fills most of its hex, smaller beside a village or a building and where nations share the tile:
        // people/hoststage.mjs hostSize; a player's character keeps the near view's size)
        const hs = tok.character ? size : hostSize(tok.kind, { groups: tok.groups ?? 1, village: !!tok.village });
        tok.size = hs;
        if (!tok.character) tok.top = hostTop(tok.kind, hs);
        // (item 25-4) a look the viewer put on their OWN hosts: every host of the token must be the viewer's own (`ownHosts`), never a nation-mate's
        const hostLook = tok.character ? null : cosmeticsNow().host(tok.hosts, ownHosts);
        if (!front.length || !sg) { paintToken(ctx, tok, { s: hs, k: 1 / zoom, t, label: false, up }); if (hostLook) standing(ctx, up?.(tok.x, tok.y) ?? null, tok.x, tok.y, () => paintHostCosmetic(ctx, tok.x, tok.y, hs, hostLook)); if (!tok.character) pills.push({ tok, s: hs }); continue; }
        // the scratch holds the miniature's whole cell (its cast shadow too) and the lunge of a fight
        // (a figure that stands upright on the tilted board is drawn taller and leaning in the plane: room for that)
        // (a character's picture is larger than a host's: its own cell and anchor)
        const box = tok.character ? characterCell(tok.character.share ?? 1) : null, cw = box ? box.cell : hs * MINI_CELL_U, ax = box ? box.ax : MINI_ANCHOR[0], ay = box ? box.ay : MINI_ANCHOR[1], pad = hs * 0.2 + (up ? cw * 0.34 : 0);
        const x0 = Math.floor((tok.x - cw * ax - pad) * m.a + m.e), y0 = Math.floor((tok.y - cw * ay - pad) * m.d + m.f);
        const w = Math.ceil((cw + pad * 2) * m.a) + 2, hgt = Math.ceil((cw + pad * 2) * m.d) + 2;
        if (sc.width < w || sc.height < hgt) { sc.width = Math.max(sc.width, w); sc.height = Math.max(sc.height, hgt); }
        sg.setTransform(1, 0, 0, 1, 0, 0); sg.globalCompositeOperation = 'source-over'; sg.clearRect(0, 0, sc.width, sc.height);
        sg.setTransform(m.a, 0, 0, m.d, m.e - x0, m.f - y0);
        paintToken(sg, tok, { s: hs, k: 1 / zoom, t, label: false, up });
        if (hostLook) standing(sg, up?.(tok.x, tok.y) ?? null, tok.x, tok.y, () => paintHostCosmetic(sg, tok.x, tok.y, hs, hostLook));
        sg.globalCompositeOperation = 'destination-out';
        g = sg; for (const u of front) propsOf(u); g = ctx;
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(sc, 0, 0, w, hgt, x0, y0, w, hgt); ctx.restore();
        if (!tok.character) pills.push({ tok, s: hs });
      }
      if (figures ? tokens.length : tokens.some(tok => tok.character)) this.tokensMoving = true;
    }
    // pass 2c: people (people/crowds.mjs): townsfolk, carriers, departing columns at their origin, scouts
    // what every tile is doing (people/activity.mjs); kept for the page's hover tip
    const activities = people ? activitiesFor(entries, { bell: people.bell ?? 0, departures: people.departures ?? [], explores: people.explores ?? [], own: people.own ?? [] }) : null;
    // preview only (?art=1&acts=1): sample activities on the drawn holdings
    if (activities && people.demo) for (const t of tiles) {
      if (t.state !== 1 || !(t.owner < 6) || t.fog === 'unopened') continue;
      const k = ['walls', 'muster', 'rest', 'battle', 'garrison', 'depart', 'explore', null][((t.q * 7 + t.r * 3) % 8 + 8) % 8];
      if (!k) continue;
      const key = `${t.p},${t.pq},${t.idx}`;
      if (k === 'depart') { people.departures = [...(people.departures ?? []), { p: t.p, q: t.pq, tile: t.idx, faction: t.owner, troops: 2000, arriveBell: (people.bell ?? 0) + 3 }]; }
      if (k === 'explore') { people.explores = [...(people.explores ?? []), { p: t.p, q: t.pq, tiles: [t.idx], faction: t.owner }]; }
      activities.set(key, [{ kind: k, faction: t.owner, until: (people.bell ?? 0) + 2, n: 400 }, ...(activities.get(key) ?? [])]);
    }
    // what happens on a tile is told (the badge, the hover tip, the inspector) only where the viewer has it in sight
    const siteLv = (p, q, site) => (byProv.get(`${p},${q}`) ?? []).find(u => u.site === site)?.lv ?? (limited ? 0 : L3);
    if (activities && limited) for (const key of [...activities.keys()]) if ((byId.get(key)?.lv ?? 0) < L3) activities.delete(key);
    this.activities = activities;
    this.tiles = tiles;
    // (other people's scouts, works and moments are live things: in sight only; the viewer's own always)
    const explores = !limited ? people?.explores ?? [] : (people?.explores ?? []).filter(x => (x.host && ownHosts.has(String(x.host))) || (x.tiles ?? []).some(idx => lvAt(x.p, x.q, idx) === L3));
    // (a building's ring is a label: drawn upright with the plates, on the scaffold that stands here)
    // the viewer's own village: a scaffold for every item of its queue (the page's list names one a village)
    const builds = workRec ? [...(people?.constructions ?? []).filter(c => !(c.p === workRec.p && c.q === workRec.q && c.site === workRec.site)), ...scaffoldsOf(workRec, survey.chainNow?.() ?? 0, { oreExtra: this.oreAround(workRec.p, workRec.q, workRec.tile)?.total ?? null }).filter(c => !(plotsBy && c.kind === 'build' && !(plotsBy.get(`${workRec.p},${workRec.q},${workRec.tile}`)?.copies ?? []).some(d => Number(d) === Number(c.doneAt))))] : people?.constructions ?? [];
    // (buildings on tiles: a building under way has its scaffold and ring on its own tile — plotOf above —, not beside the
    //  village; one going up on the village's own tile, Q-BLD-I4 (c), keeps the village's scaffold)
    // sheaves on its fields, as much as has grown since the last settling
    this.fields = null;
    if (workNow && RADIUS * zoom >= HOST_FIGURE_MIN_R) {
      const t = byId.get(`${workNow.p},${workNow.q},${workNow.tile}`);
      if (t?.hero && t.lv >= L2) { const pl = villagePlace(t); this.fields = { key: `${workNow.p},${workNow.q},${workNow.tile}`, spots: paintSheaves(ctx, t.x + pl.x, t.y + pl.y, RADIUS * pl.scale, { tier: t.tier ?? 0, farm: workNow.built[0] > 0, share: workNow.sheaves, flip: !!((t.q * 7 + t.r * 13) & 1) }) }; }
    }
    // (the viewer's own sealed marches are drawn by the map from their records, with their marker: map/fmap.mjs boardTop)
    const moving = people ? paintPeople(ctx, { tiles, zoom, explores, marches: board ? [] : people.marches ?? [], constructions: builds, pills, ring: false, scaffoldAt, up }) : 0;
    // one-shot moments: harvest yields, a building done, a host setting out, an arrival out of the mist
    const moments = !limited ? people?.moments ?? [] : (people?.moments ?? []).filter(m => (Number.isInteger(m.tile) ? lvAt(m.p, m.q, m.tile) : siteLv(m.p, m.q, m.site)) === L3);
    if (moments.length && RADIUS * zoom >= HOST_FIGURE_MIN_R * 0.8 && paintMoments(ctx, moments, { tiles, k: 1 / zoom, now: (globalThis.performance?.now?.() ?? Date.now()) / 1000 })) this.tokensMoving = true;
    // pass 2d: battle scenes playing (people/battle.mjs)
    let fighting = 0;
    for (const b of people?.battles ?? []) if (shown(b) && paintBattle(ctx, b, { zoom, lossText: people.lossText, fateText: people.fateText, up })) fighting++;
    if (opening !== null) {
      const lvl = OPEN_GLOW[openFrame];
      if (lvl !== null && lvl !== undefined) for (const t of tiles) {
        if (t.ring !== opening || t.cloud) continue;
        EDGE_DIRS.forEach(([dq, dr], e) => {
          const at = locate(t.q + dq, t.r + dr);
          if (ringOf(at.p, at.q) >= opening) return;
          const gl = this.image('fog', s.key, `ringglow_${e}_${lvl}`); if (gl) draw(gl, t);
        });
      }
      this.onLoad();   // keep frames coming until the moment is over
    }
    // (the selected tile's ring is drawn by the map: bright, on the ground and again over what stands there: map/actions.mjs)
    void selected;
    // the next animation frame while figures move: only the animated layers repaint (onTick)
    if ((moving || fighting || this.tokensMoving) && !this.peopleTimer) this.peopleTimer = setTimeout(() => { this.peopleTimer = null; this.onTick(fighting); }, fighting ? 33 : PEOPLE_FRAME_MS);
    // what the labels need of this frame (labels()); a whole painting draws them now
    // (㉔-3: the viewer's nation and each province's `relations`, for the plates' and pills' relation marks: map/relation.mjs)
    const provRel = new Map();
    for (const t of tiles) if (!provRel.has(`${t.p},${t.pq}`)) provRel.set(`${t.p},${t.pq}`, t.rel ?? 0);
    const relViewer = Number.isInteger(viewerFaction) ? viewerFaction : survey && !survey.showAll && Number.isInteger(survey.faction) ? survey.faction : null;
    this.liveNow = { hosts, pills, tiles, constructions: builds, viewer: relViewer, relationsAt: (p, q) => provRel.get(`${p},${q}`) ?? 0 };
    if (part === null) this.labels(ctx, { zoom, people });
    return tiles.length;
  }

  /**
   * the hosts' flags (Civ's unit flags): one per faction per hex — the faction's colour, its troops and the
   * weakest host's stamina as a bar (green, amber when it cannot march yet, red when spent); above the
   * figures when they show, in their place when the map is further out
   */
  flags(ctx, hosts, zoom) {
    const groups = new Map();
    for (const o of hosts) {
      const key = `${o.cx},${o.cy},${o.h.faction}`;
      const g = groups.get(key) ?? { cx: o.cx, cy: o.cy, f: o.h.faction, n: 0, troops: 0, stamina: 120, arriving: false };
      g.n++; g.troops += o.h.troops ?? 0; g.stamina = Math.min(g.stamina, o.h.stamina ?? 120); g.arriving ||= !!o.h.arriving;
      groups.set(key, g);
    }
    const perHex = new Map();
    const figures = RADIUS * zoom >= HOST_FIGURE_MIN_R;
    if (figures) return;   // the tokens carry their own labels at tile detail
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const g of groups.values()) {
      // (a host the last clash broke and that is no longer there has no troops to tell: no flag, where it carried a bare
      // question mark; an arrival that is not resolved yet keeps its dashed flag and its question mark)
      if (!(g.troops > 0) && !g.arriving) continue;
      const hk = `${g.cx},${g.cy}`;
      const i = perHex.get(hk) ?? 0; perHex.set(hk, i + 1);
      const k = 1 / zoom, w = 44 * k, h = 15 * k;
      const x = g.cx - w / 2 + i * (w + 3 * k), y = figures ? g.cy - RADIUS * 0.95 - h : g.cy + 4 * k;
      const fill = FACTION_COLORS[g.f] ?? '#8a8f86';
      // (fix-loop32, LP32 BREAK-6: the words on the flag in the nation's own "on" colour — Ember's white flag read
      //  "⚔375" ivory on near-white, palette.mjs NATION_ON; the other five keep ivory or their dark ink)
      const on = NATION_ON[g.f] ?? '#fffaf0';
      // (a flag stands upright over its hex whatever the board's tilt: map/tilt.mjs)
      upright(ctx, g.cx, g.cy, () => {
      ctx.beginPath(); ctx.roundRect?.(x - 1.5 * k, y - 1.5 * k, w + 3 * k, h + 7 * k, 6 * k); ctx.fillStyle = '#1a1d22'; ctx.fill();
      ctx.beginPath(); ctx.roundRect?.(x, y, w, h, 5 * k); ctx.fillStyle = fill; ctx.fill();
      if (g.arriving) { ctx.setLineDash([3 * k, 2 * k]); ctx.strokeStyle = on; ctx.lineWidth = 1.2 * k; ctx.stroke(); ctx.setLineDash([]); }
      ctx.fillStyle = on; ctx.font = `700 ${12 * k}px system-ui, sans-serif`;
      const t = g.troops <= 0 ? '?' : g.troops >= 1000 ? `${(g.troops / 1000).toFixed(g.troops >= 10000 ? 0 : 1)}k` : String(g.troops);
      ctx.fillText(`\u2694${t}`, x + w / 2 - (g.n > 1 ? 5 * k : 0), y + h / 2 + 0.5 * k);
      // more than one host: their number in a small dot at the flag's corner (never read as part of the troops)
      if (g.n > 1) { ctx.fillStyle = '#1a1d22'; ctx.beginPath(); ctx.arc(x + w - 1 * k, y + 1 * k, 8 * k, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fffaf0'; ctx.font = `700 ${12 * k}px system-ui, sans-serif`; ctx.fillText(String(g.n), x + w - 1 * k, y + 1.5 * k); }
      const st = Math.max(0, Math.min(1, g.stamina / 120));
      ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(x, y + h + 1.5 * k, w, 3 * k);
      ctx.fillStyle = g.stamina < 40 ? '#e0533d' : g.stamina < 74 ? '#e0a83d' : '#5fbf6a'; ctx.fillRect(x, y + h + 1.5 * k, w * st, 3 * k);
      });
    }
    ctx.restore();
  }

  /**
   * The labels of the last tile view painted (paint's 'live' part): the hosts' flags when the figures are too
   * small, one nameplate per village (its name, tier, garrison and hosts: map/plates.mjs), a ring on a building
   * going up, the pills of the hosts in the field. Text: it goes over the depth dressing, so the haze never takes
   * its contrast (the map calls this after the dressing; a whole `paint` calls it itself). `pass`: the frame's
   * label pass (map/labelpass.mjs): the labels keep clear of the HUD and of each other.
   */
  labels(ctx, { zoom, people = null, pass = OPEN_PASS }) {
    if (!this.liveNow) return;
    const { hosts, pills, tiles, constructions, viewer = null, relationsAt = () => 0 } = this.liveNow;
    // the hosts that stand on a village of their own nation are told by that village's plate (one badge), not by a flag or a pill of their own
    const owner = new Map(), garrisoned = new Map();
    for (const u of tiles) if (u.state === 1 && u.owner < 6 && u.site !== undefined && !u.cloud) owner.set(`${u.p},${u.pq},${u.idx}`, u.owner);
    const afield = [];
    for (const o of hosts) {
      if (o.key && owner.get(o.key) === o.h.faction && !o.h.arriving && o.h.stance !== 'disarray') garrisoned.set(o.key, (garrisoned.get(o.key) ?? 0) + (o.h.troops ?? 0));
      else afield.push(o);
    }
    this.flags(ctx, afield, zoom);
    const figures = RADIUS * zoom >= HOST_FIGURE_MIN_R;
    paintPlates(ctx, { tiles, pills: figures ? pills : [], constructions, hostsOn: garrisoned, zoom, centre: people?.centre ?? null, pass, t: (globalThis.performance?.now?.() ?? Date.now()) / 1000, viewer, relationsAt });
  }
}

/**
 * A `terrainAt(q, r)` for tiles outside the drawn entries, from the page's terrainOf(p, q).
 * `onWait()` is called when a tile has no answer only because the map's frame had made its share of new terrain
 * (map/terrain.mjs `waited`): the land is there, and a picture painted without it must not be kept as the final one.
 */
export function terrainLookup(terrainOf, onWait = null) {
  return (q, r) => {
    const at = locate(q, r);
    const before = onWait ? terrainOf?.waited?.() ?? 0 : 0;
    const t = terrainOf?.(at.p, at.q);
    if (!t && onWait && (terrainOf?.waited?.() ?? 0) !== before) onWait();
    // (demo-sea, verify-pr631: a province of the sea is a stand-in of 61 water tiles, and only its sea tiles are water —
    //  past the sea's own edge there is nothing. A picture that asked about such a tile of a sea province it does not hold
    //  itself — every far bitmap, a ground bitmap made while the next sea province is off screen — read it as water and
    //  left out the coast and the tile's side there)
    if (t?.sea && SEA && !SEA.isSea(q, r, t.seaRings)) return null;
    return t ? TERRAIN_KEY[t.names?.[t.terrain[at.idx]]] ?? null : null;
  };
}

export { UNOPENED_FILL, COLORS, shade };
