// Buildings on tiles (walletless demo, bld-impl-1; owner r0ze 2026-12-05 12:37, design docs/frontier/BUILDINGS-ON-TILES.md):
// the rule of where a building may stand, how copies stack, and what the tile adds. Pure: no page, no world. The demo
// world (permutation-gateway/screens/liveworld.mjs, option `plots`) judges every Build by it, and serves the page the
// options it computes, so the page and the world never disagree.
//
// The owner's answers (inbox 2026-12-05-1237-r0ze-bld-vtp.md), all the recommended options:
//   Q-BLD-2  a building stands on the village's land (the worked-radius disc of its tier: 1/2/2/3) or on one of the
//            player's own claimed tiles within 3 of the village
//   Q-BLD-3  one building KIND per tile; a 2nd/3rd copy of the same kind may stack on that tile (level 2/3)
//   Q-BLD-4  beyond level 3 the next copy goes on another tile
//   Q-BLD-5  a soft terrain bonus for the four producers, per copy on the tile (units an hour); any terrain allowed:
//              Farm   grassland +3, plains +2; Wheat +3 more
//              Lumber camp  forest +3
//              Quarry hills +2
//              Mine   hills +2, mountain +2 (a Mine may stand on a mountain); Iron +2 more
//            ("any terrain": every passable tile — the design's W1 "passable" —, and the mountain for a Mine as Q-BLD-5
//            says; water never. See the report's open question Q-BLD-I2.)
//   Q-BLD-10 a placed building never moves (nothing here moves a plot)
//   Q-BLD-11 the quick buttons build on the BEST tile: `bestPlot`
// Slice 2 (bld-impl-2; r0ze 12:37 Q-BLD-6/8/9, 14:04 BLD-I5 (a) "slice 2 follows"):
//   Q-BLD-6  adjacency, "Y2" of the design §3.3: a Mint makes +1 gold for each neighbouring tile (hex distance 1) on
//            which a Mine or a Quarry stands, a Library +1 science for each neighbouring tile on which any other
//            building stands; at most +2, for every copy on the tile (as the terrain bonus is). Live: a neighbour built
//            later lifts the Mint/Library from the turn that neighbour is done (`plotAdjacencyTotals`).
//   Q-BLD-8  the other nations place their buildings by the same rule (`bestPlot`) and earn the same bonuses.
//   Q-BLD-9  the turn floater over each own building tile: `plotYield` is the number it shows.
import { DIRECTIONS, hexDistance, locate, tileHex } from './fgeo.mjs';

/** Terrain in kernel order (wasm.mjs TERRAIN) and the tile resources as the demo world keeps them (0 none, then +1). */
export const T = Object.freeze({ GRASSLAND: 0, PLAINS: 1, FOREST: 2, HILLS: 3, MOUNTAIN: 4, WATER: 5 });
export const RESOURCE = Object.freeze({ NONE: 0, WHEAT: 1, IRON: 2, HORSES: 3 });
export const TERRAIN_KEYS = Object.freeze(['grassland', 'plains', 'forest', 'hills', 'mountain', 'water']);
export const RESOURCE_KEYS = Object.freeze([null, 'wheat', 'iron', 'horses']);
/** Building items that stand on a tile (fland.mjs BUILD_ITEMS 0–5: Farm, Lumber camp, Quarry, Mine, Mint, Library). */
export const PLOT_ITEMS = Object.freeze([0, 1, 2, 3, 4, 5]);
export const isPlotItem = item => Number.isInteger(item) && item >= 0 && item <= 5;
export const MINE = 3;
/** Copies of one kind on one tile at most (Q-BLD-3/4). */
export const PLOT_MAX_LEVEL = 3;
/** How far from the village an own claimed tile may carry a building (Q-BLD-2). */
export const PLOT_CLAIM_REACH = 3;
/** The worked radius by tier (permutation-rules holding.rs:110, map/survey.mjs WORKED_RADIUS). */
export const PLOT_LAND_RADIUS = Object.freeze([1, 2, 2, 3]);

// ------------------------------------------------------------------ water rules (water-rules, owner Q-TW-1 (b), r0ze 2026-12-09 00:44)
// A demo-only layer, OFF unless the world says so (liveworld option `water`; the walletless demo's boot turns it on).
// Numbers and sources: reports/water-rules.md. With it off nothing below runs and every answer is what it was.
//   W1 fresh water   a Farm on a tile next to a lake: +2 food an hour a copy (Civ V/VI farms by fresh water)
//   W2 fishing       each lake tile within 2 of a village: +1 food an hour, at most +3 (lake tiles' own food, worked)
//   W3 lake market   a Mint on a tile next to a lake: +1 gold an hour a copy (a lake tile's gold in Civ V)
export const WATER_RULES = Object.freeze({ farm: 2, mint: 1, fish: 1, fishMax: 3, fishReach: 2 });
export const FARM = 0;
/** Lake tiles next to hex `{hq, hr}` (`info(p, q, tile)` → {terrain} | null, as plotJudge's ctx has it); unread tiles count as land. */
export function lakeSides(h, info) {
  if (!h || typeof info !== 'function') return 0;
  let n = 0;
  for (const [dq, dr] of DIRECTIONS) { const l = locate(h.hq + dq, h.hr + dr); if (info(l.p, l.q, l.idx)?.terrain === T.WATER) n++; }
  return n;
}
/** W1/W3: the water bonus of one copy of `item` on a tile with `sides` lake tiles next to it, under rules `w` (null: off). */
export const plotWaterBonus = (item, sides, w) => (!w || !(sides > 0) ? 0 : item === FARM ? Number(w.farm) || 0 : item === MINT ? Number(w.mint) || 0 : 0);
/**
 * W2: a village's fish, food an hour — every lake tile within `fishReach` of the village's tile `{p, q, tile}`, `fish` each,
 * at most `fishMax`. `terrainAt(p, q, tile)` → terrain index or null (an unread tile is no lake). `{lakes, food}`.
 */
export function villageFish(village, terrainAt, w = WATER_RULES) {
  const at = village && tileHex(village.p, village.q, village.tile);
  if (!at || !w) return { lakes: 0, food: 0 };
  const R = Number(w.fishReach) || 0;
  let lakes = 0;
  for (let dq = -R; dq <= R; dq++) for (let dr = Math.max(-R, -dq - R); dr <= Math.min(R, -dq + R); dr++) {
    if (!dq && !dr) continue;
    const l = locate(at.q + dq, at.r + dr);
    if (terrainAt(l.p, l.q, l.idx) === T.WATER) lakes++;
  }
  return { lakes, food: Math.min(Number(w.fishMax) || 0, lakes * (Number(w.fish) || 0)) };
}

/** Whether `item` may stand on `terrain` at all (Q-BLD-5: any passable terrain; a Mine also on a mountain; never water). */
export function plotTerrainOk(item, terrain) {
  if (terrain === T.WATER) return false;
  if (terrain === T.MOUNTAIN) return item === MINE;
  return Number.isInteger(terrain) && terrain >= 0 && terrain < T.WATER;
}

/**
 * The tile's bonus to one copy of `item`, units an hour (Q-BLD-5). The parts: `{terrain, resource}` so a card can say
 * where the number comes from.
 */
export function plotBonusParts(item, terrain, resource = 0, adjacency = 0) {
  let t = 0, r = 0;
  if (item === 0) { t = terrain === T.GRASSLAND ? 3 : terrain === T.PLAINS ? 2 : 0; r = resource === RESOURCE.WHEAT ? 3 : 0; }
  else if (item === 1) t = terrain === T.FOREST ? 3 : 0;
  else if (item === 2) t = terrain === T.HILLS ? 2 : 0;
  else if (item === MINE) { t = terrain === T.HILLS || terrain === T.MOUNTAIN ? 2 : 0; r = resource === RESOURCE.IRON ? 2 : 0; }
  return { terrain: t, resource: r, adjacency: Number(adjacency) || 0 };
}
export const plotBonus = (item, terrain, resource = 0, adjacency = 0) => { const b = plotBonusParts(item, terrain, resource, adjacency); return b.terrain + b.resource + b.adjacency; };

// ------------------------------------------------------------------ adjacency (Q-BLD-6, slice 2)
export const MINT = 4, LIBRARY = 5;
/** The most a Mint or a Library takes from its neighbours, a copy (Q-BLD-6). */
export const PLOT_ADJ_MAX = 2;
/** Whether a building of kind `other` standing next to a building of kind `item` lifts it (Q-BLD-6). */
export const plotFeeds = (item, other) => (item === MINT ? other === 2 || other === MINE : item === LIBRARY ? isPlotItem(other) : false);
const hexOf = x => (Number.isInteger(x?.hq) ? { q: x.hq, r: x.hr } : tileHex(x.p, x.q, x.tile));
/** Whether a plot stands (at least one copy done) at time `t`; `t` null: every plot counts, done or under way. */
const standsAt = (x, t) => t === null || t === undefined || (Array.isArray(x.copies) ? x.copies.some(d => d <= t) : plotLevel(x) > 0);
/** Copies of a plot done at time `t` (`t` null: all of them). */
export const plotDoneAt = (x, t = null) => (t === null || t === undefined || !Array.isArray(x?.copies) ? plotLevel(x) : x.copies.filter(d => d <= t).length);
/**
 * The adjacency bonus of ONE copy of `item` on tile `at` ({p, q, tile} or {hq, hr}), units an hour (Q-BLD-6): the
 * neighbouring tiles' plots that feed it, at most +2. `t`: only neighbours standing then (null: built or under way).
 */
export function plotAdjacency(item, at, plots, t = null) {
  if (item !== MINT && item !== LIBRARY) return 0;
  const h = at && hexOf(at);
  if (!h) return 0;
  let n = 0;
  for (const x of plots ?? []) {
    if (x.p === at.p && x.q === at.q && x.tile === at.tile) continue;
    if (!plotFeeds(item, x.item) || !standsAt(x, t)) continue;
    const g = hexOf(x);
    if (g && hexDistance(h.q, h.r, g.q, g.r) === 1) n++;
  }
  return Math.min(PLOT_ADJ_MAX, n);
}
/** The adjacency all plots earn together by kind, units an hour: `{4: gold, 5: science}` (copies done at `t`; null: all). */
export function plotAdjacencyTotals(plots, t = null) {
  const out = { [MINT]: 0, [LIBRARY]: 0 };
  for (const x of plots ?? []) if (x.item === MINT || x.item === LIBRARY) out[x.item] += plotDoneAt(x, t) * plotAdjacency(x.item, x, plots, t);
  return out;
}
/**
 * What one more copy of `item` on tile `j` (a `plotJudge` answer) adds to the adjacency of the village, by kind:
 * `{4: gold, 5: science}` units an hour — its own (when it is a Mint or a Library) and the lift it gives the Mints and
 * Libraries already standing (or under way) next to it. The world adds it when the copy is done (the queue is serial:
 * every plot before it is done by then).
 */
export function plotAdjacencyLift(plots, item, j) {
  const before = plotAdjacencyTotals(plots), next = structuredClone(plots ?? []);
  plotAdd(next, item, j, 0);
  const after = plotAdjacencyTotals(next);
  return { [MINT]: after[MINT] - before[MINT], [LIBRARY]: after[LIBRARY] - before[LIBRARY] };
}
/**
 * What a plot yields an hour now (Q-BLD-9, the turn floater): every copy done at `t` makes the building's own rate
 * (`perHour`, fland/rules BUILD_ITEMS) plus the tile's bonus plus its adjacency. 0 while nothing on it is done.
 */
export function plotYield(x, plots, perHour, t = null) {
  const n = plotDoneAt(x, t);
  return n > 0 ? n * ((Number(perHour) || 0) + (Number(x.bonus) || 0) + plotAdjacency(x.item, x, plots, t)) : 0;
}

const tkey = (p, q, tile) => `${p},${q},${tile}`;
/** The plot standing on a tile, or null. */
export const plotAt = (plots, p, q, tile) => (plots ?? []).find(x => x.p === p && x.q === q && x.tile === tile) ?? null;
/** Copies of a plot (built or under way): a plot keeps `copies` as a list of done-at times (the world) or a number. */
export const plotLevel = x => (!x ? 0 : Array.isArray(x.copies) ? x.copies.length : Number(x.copies ?? x.level ?? 0));

/**
 * The land a village may build on (Q-BLD-2): `[{p, q, tile, hq, hr, d, land: 'home' | 'village' | 'claim'}]`, nearest first.
 *   village  `{p, q, tile, tier}` (tile: the village's tile index in its province)
 *   own      the player's own claimed tiles `[{p, q, tile}]` (or "p,q,tile" strings)
 * (r0ze 2026-12-05 14:04, Q-BLD-I4 (c)) The village's own tile is land too (`home`, d 0): it holds one building kind,
 * as any tile (the same kind stacks to level 3); a village's site is no bar there, its own village stands on it.
 *   edge     (fix-smallstart-adjacent-build) `(p, q, tile) → bool`: a free tile next to the land above may be taken by
 *            building on it (`land: 'edge'`). Absent: no such land (as before).
 *   village.frontier  (owner r0ze 2026-12-12 19:35, Q-FSAB-4 (b): small start) true: no reach from the village for owned
 *            tiles and new land — the land grows outward turn by turn; absent: owned tiles within PLOT_CLAIM_REACH (3).
 *   foreign  (fix-bh7, owner Q-BH7-8 (a), r0ze 2026-12-07 18:55) `(p, q, tile) → bool`: another nation's territory owns
 *            the tile — it is not the village's land (bug-hunt-1207 R6: a Farm went up on a tile nation 2 owned). Absent:
 *            no tile is foreign (as before).
 */
export function plotLand(village, own = [], foreign = null, edge = null) {
  const at = village && tileHex(village.p, village.q, village.tile);
  if (!at) return [];
  const out = [{ p: village.p, q: village.q, tile: village.tile, hq: at.q, hr: at.r, d: 0, land: 'home' }], seen = new Set([`${at.q},${at.r}`]);
  const reach = village.frontier === true ? Infinity : PLOT_CLAIM_REACH;
  // (small-start, owner r0ze 2026-12-10 11:15: `village.landRadius` 0 — the land is the village's own tile and its owned tiles)
  const rad = Number.isInteger(village.landRadius) ? village.landRadius : PLOT_LAND_RADIUS[village.tier ?? 0] ?? PLOT_LAND_RADIUS[0];
  for (let dq = -rad; dq <= rad; dq++) for (let dr = Math.max(-rad, -dq - rad); dr <= Math.min(rad, -dq + rad); dr++) {
    const hq = at.q + dq, hr = at.r + dr, k = `${hq},${hr}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const l = locate(hq, hr);
    if (foreign && foreign(l.p, l.q, l.idx)) continue;
    out.push({ p: l.p, q: l.q, tile: l.idx, hq, hr, d: hexDistance(at.q, at.r, hq, hr), land: 'village' });
  }
  for (const raw of own ?? []) {
    const o = typeof raw === 'string' ? (([p, q, tile]) => ({ p, q, tile }))(raw.split(',').map(Number)) : raw;
    const h = o && tileHex(o.p, o.q, o.tile);
    if (!h || seen.has(`${h.q},${h.r}`)) continue;
    const d = hexDistance(at.q, at.r, h.q, h.r);
    if (d > reach) continue;
    seen.add(`${h.q},${h.r}`);
    out.push({ p: o.p, q: o.q, tile: o.tile, hq: h.q, hr: h.r, d, land: 'claim' });
  }
  // (fix-smallstart-adjacent-build, owner r0ze 2026-12-12 19:00: under small start a building may also stand on a FREE tile
  //  next to the village's land — its own tile and its owned tiles —, and standing there makes the tile the village's.
  //  `edge(p, q, tile)` says a tile may be taken so now (the world: nobody's, not a site/camp/castle, the turn's free tiles
  //  not used up); absent, there is no such land (every world but small start). Within the reach, as owned tiles: none
  //  under small start (Q-FSAB-4 (b)).)
  if (typeof edge === 'function') {
    for (const x of [...out]) for (const [dq, dr] of DIRECTIONS) {
      const hq = x.hq + dq, hr = x.hr + dr, k = `${hq},${hr}`;
      if (seen.has(k)) continue;
      const d = hexDistance(at.q, at.r, hq, hr);
      if (d > reach) continue;
      const l = locate(hq, hr);
      if ((foreign && foreign(l.p, l.q, l.idx)) || !edge(l.p, l.q, l.idx)) continue;
      seen.add(k);
      out.push({ p: l.p, q: l.q, tile: l.idx, hq, hr, d, land: 'edge' });
    }
  }
  return out.sort((a, b) => a.d - b.d || a.hr - b.hr || a.hq - b.hq);
}

/**
 * Whether one copy of `item` may go on tile `at` (`{p, q, tile}`): `{ok: true, bonus, parts, level (the level it
 * makes), stack (a copy of the same kind stands there), terrain, resource, land, d}` or `{ok: false, code}`.
 *   ctx  `{village, own, plots, info(p, q, tile) → {terrain, resource, blocked} | null, foreign?, edge?}`; `blocked`: a village's
 *        site, a camp, a flag castle — no building there.
 * Codes: NotPlotItem, NotYourLand (not the village's land nor an own tile within 3), PlotUnread (the tile is not read),
 * PlotBlocked, PlotTerrain (water; a mountain for anything but a Mine), PlotTaken (another kind stands there), PlotFull (3).
 */
export function plotJudge(item, at, ctx) {
  if (!isPlotItem(item)) return { ok: false, code: 'NotPlotItem' };
  const p = Number(at?.p), q = Number(at?.q), tile = Number(at?.tile);
  // (`ctx.landIndex`: plotOptions' one plotLand for all its judges — the land grows without bound under small start)
  const land = ctx.landIndex ? ctx.landIndex.get(tkey(p, q, tile)) : plotLand(ctx.village, ctx.own, ctx.foreign, ctx.edge).find(x => x.p === p && x.q === q && x.tile === tile);
  if (!land) return { ok: false, code: 'NotYourLand' };
  const inf = ctx.info(p, q, tile);
  if (!inf) return { ok: false, code: 'PlotUnread' };
  if (inf.blocked && land.land !== 'home') return { ok: false, code: 'PlotBlocked' };
  if (!plotTerrainOk(item, inf.terrain)) return { ok: false, code: 'PlotTerrain', terrain: inf.terrain };
  const here = plotAt(ctx.plots, p, q, tile);
  if (here && here.item !== item) return { ok: false, code: 'PlotTaken', item: here.item };
  const level = plotLevel(here);
  if (level >= PLOT_MAX_LEVEL) return { ok: false, code: 'PlotFull' };
  const parts = plotBonusParts(item, inf.terrain, inf.resource ?? 0, plotAdjacency(item, { p, q, tile, hq: land.hq, hr: land.hr }, ctx.plots));
  // (water-rules W1/W3: only when the world plays the water rules — ctx.water — and the bonus is there; else no `water` key)
  const wb = ctx.water ? plotWaterBonus(item, lakeSides(land, ctx.info), ctx.water) : 0;
  if (wb) parts.water = wb;
  return { ok: true, p, q, tile, hq: land.hq, hr: land.hr, d: land.d, land: land.land, terrain: inf.terrain, resource: inf.resource ?? 0,
    bonus: parts.terrain + parts.resource + parts.adjacency + wb, parts, level: level + 1, stack: level > 0,
    contested: level === 0 && plotContested(item, inf.terrain, inf.resource ?? 0) };
}

/**
 * (fix-lp66b, owner Q-LP66-3 (a), r0ze 2026-12-06 07:00) Whether ANOTHER building kind would get a tile bonus (terrain or
 * resource, Q-BLD-5) on a tile of this terrain/resource: such a tile is kept for that kind when the bonus of `item` ties
 * (loop-play66 k1: the Quarry's "best" was the village's only Forest, the Lumber camp's only +3 tile).
 */
export function plotContested(item, terrain, resource = 0) {
  return PLOT_ITEMS.some(k => k !== item && plotTerrainOk(k, terrain) && (({ terrain: t, resource: r }) => t + r)(plotBonusParts(k, terrain, resource)) > 0);
}

/**
 * Every tile `item` may go on now, best first (the order `bestPlot` takes): the highest bonus; then a tile where the
 * same kind already stands (a stack keeps fresh land for other kinds); then (owner Q-FLP66B-1 (a), r0ze 2026-12-06 09:59,
 * refining Q-LP66-3 (a)) the tile whose loss costs the other buildings least (`cost`, plotLossCost); then the nearest;
 * then a fixed order.
 */
export function plotOptions(item, ctx) {
  if (!isPlotItem(item)) return [];
  const land = plotLand(ctx.village, ctx.own, ctx.foreign, ctx.edge), out = [];
  ctx = { ...ctx, landIndex: new Map(land.map(x => [tkey(x.p, x.q, x.tile), x])) };
  for (const t of land) { const j = plotJudge(item, t, ctx); if (j.ok) out.push(j); }
  const best = plotOtherBest(item, land, ctx);
  for (const j of out) j.cost = j.stack ? 0 : plotLossCost(item, j, best);
  // (fix-smallstart-adjacent-build: on a tie the village's own land comes before a free tile next to it — the quick
  //  buttons keep the turn's free tiles; no `edge` land, no change)
  return out.sort((a, b) => b.bonus - a.bonus || Number(b.stack) - Number(a.stack) || a.cost - b.cost || Number(a.land === 'edge') - Number(b.land === 'edge') || a.d - b.d || a.hr - b.hr || a.hq - b.hq);
}
/** A kind's own tile bonus on a tile (terrain + resource, Q-BLD-5; adjacency is not a property of the ground). */
const groundBonus = (k, terrain, resource) => { const b = plotBonusParts(k, terrain, resource); return b.terrain + b.resource; };
/**
 * (Q-FLP66B-1 (a)) For every OTHER kind: its two best ground bonuses over the tiles it may go on now, with the tile key of
 * the first — so "its best bonus on any other free tile" is the second one when the first is the tile asked about.
 */
function plotOtherBest(item, land, ctx) {
  const out = new Map();
  for (const k of PLOT_ITEMS) {
    if (k === item) continue;
    let b1 = 0, k1 = null, b2 = 0;
    for (const t of land) {
      const j = plotJudge(k, t, ctx);
      if (!j.ok) continue;
      const b = groundBonus(k, j.terrain, j.resource);
      if (b > b1) { b2 = b1; b1 = b; k1 = tkey(j.p, j.q, j.tile); } else if (b > b2) b2 = b;
    }
    out.set(k, { b1, k1, b2 });
  }
  return out;
}
/**
 * (owner Q-FLP66B-1 (a)) What taking fresh tile `j` for `item` costs the other buildings: for each other kind with a
 * ground bonus there, its bonus there minus its best bonus on any other tile it may go on (never below 0), summed.
 * loop-play66 k1: the only Forest costs the Lumber camp 3, a spare Grassland costs the Farm 0 → the Quarry takes the
 * grassland. Pure.
 */
export function plotLossCost(item, j, best) {
  let cost = 0;
  for (const [k, { b1, k1, b2 }] of best) {
    if (k === item || !plotTerrainOk(k, j.terrain)) continue;
    const here = groundBonus(k, j.terrain, j.resource);
    if (here <= 0) continue;
    const elsewhere = k1 === tkey(j.p, j.q, j.tile) ? b2 : b1;
    cost += Math.max(0, here - elsewhere);
  }
  return cost;
}
/**
 * (Q-LP66-3 (a)) Why the first of `opts` (plotOptions, best first) is the best when the next one yields the same:
 * 'nearest' — it won on distance alone (same bonus, both a stack or neither, the same loss cost to other kinds); null —
 * it yields more, or it won by stacking or by costing the other kinds less (the row says "level N" for a stack). Pure.
 */
export function plotBestWhy(opts) {
  const [a, b] = opts ?? [];
  if (!a || !b || Number(a.bonus) !== Number(b.bonus)) return null;
  return !!a.stack === !!b.stack && Number(a.cost ?? 0) === Number(b.cost ?? 0) ? 'nearest' : null;
}
/** The best tile for `item` (Q-BLD-11: the quick buttons), or null when none is free. */
export const bestPlot = (item, ctx) => plotOptions(item, ctx)[0] ?? null;

/** Copies of `item` on all plots (built and under way). */
export const plotCopiesOf = (plots, item) => (plots ?? []).filter(x => x.item === item).reduce((n, x) => n + plotLevel(x), 0);
/** The tile bonus (terrain + resource, not adjacency) all copies of `item` carry together, units an hour (built and under way). */
export const plotBonusOf = (plots, item) => (plots ?? []).filter(x => x.item === item).reduce((n, x) => n + plotLevel(x) * (Number(x.bonus) || 0), 0);
/**
 * Record a copy of `item` on tile `j` (a `plotJudge` answer) in `plots` (in place), done at `doneAt`. Returns the plot.
 * A plot keeps the tile's own bonus (terrain + resource: it never changes); the adjacency is counted live (slice 2).
 */
export function plotAdd(plots, item, j, doneAt) {
  let x = plotAt(plots, j.p, j.q, j.tile);
  // (water-rules: a lake beside the tile is ground too — `parts.water`, never changes — so it stays with the plot)
  const own = j.parts ? (Number(j.parts.terrain) || 0) + (Number(j.parts.resource) || 0) + (Number(j.parts.water) || 0) : Number(j.bonus) || 0;
  if (!x) { x = { p: j.p, q: j.q, tile: j.tile, item, bonus: own, terrain: j.terrain, resource: j.resource, copies: [] }; plots.push(x); }
  x.copies.push(doneAt);
  return x;
}
export { tkey as plotKey };
