// SMALL START (owner r0ze 2026-12-10 11:15, inbox 2026-12-10-1115-r0ze-small-start-plus1-tile.md; Phase 1: the walletless
// demo). The rule of the ultra-compact start and of the action-driven +1 tile, PURE: no world, no clock, no DOM. The demo
// world (permutation-gateway/screens/liveworld.mjs, option `smallStart`) keeps the state and calls these; the page reads
// the same numbers from the world record (`sample.smallStart`) for its sight and its land drawing.
//
//   start       a village owns one tile (its own); its buildable land is that tile and its owned tiles (no free
//               worked disc: `landRadius` 0); it sees `sight[tier]` tiles round it (a Hamlet 1 = 7 tiles)
//   build next  (fix-smallstart-adjacent-build, owner r0ze 2026-12-12 19:00) a building may also stand on a free tile
//               next to that land (at turn 0 the 6 round the village; fplots.mjs plotLand `edge`), and the tile becomes
//               the village's when the Build is placed — not one of the turn's `autoPerTurn` free tiles and at any distance
//               from the village (owner r0ze 2026-12-12 19:35, Q-FSAB-1 (c), Q-FSAB-4 (b))
//   +1 tile     every COMPLETED building (each copy: Farm and the other five kinds) and every ARRIVED march (one that
//               stays at its destination) gives the village one free tile next to its land — at most `autoPerTurn` (3)
//               a turn, buildings and marches together; the manual claim (10 ore, 1 a turn) is apart from it
//   the tile    a free tile (nobody owns it; not a village site, a camp's tile, a flag castle; within the claim reach)
//               next to a tile the village owns (its own tile included):
//                 building  the nearest to the village; the village's FIRST building: the best ground for a Farm
//                           (grassland 3, plains 2, wheat +3) among them, then the nearest
//                 march     the destination when it is such a tile; else the route tile nearest the arrival that is one;
//                           else as a building (★ Q-SS-3)
//               ties: hex distance to the village, then the tile's hex r, then its hex q (fplots.mjs plotLand's order)
// Where the owner's text does not say, the choice made is marked ★ and asked in inbox 2026-12-10-*-small-start-questions.md.
import { DIRECTIONS, hexDistance, locate, tileHex } from './fgeo.mjs';
import { plotBonus } from './fplots.mjs';

export const SMALL_START = Object.freeze({
  v: 1,
  /** The buildable land round the village beyond its own tile (the old free worked disc: 1/2/2/3 by tier). */
  landRadius: 0,
  /** How far the viewer's village sees, by tier (★ Q-SS-6: tier 0 is the owner's 1; above it the worked radii). */
  sight: Object.freeze([1, 2, 2, 3]),
  /** How far each owned tile sees (★ Q-SS-6: the land a player owns is in sight). */
  ownTileSight: 1,
  /** Free tiles a village gets a turn, buildings and marches together. */
  autoPerTurn: 3,
});
const FARM = 0;
const int = Number.isInteger;
const keyOf = (p, q, tile) => `${p},${q},${tile}`;

/** The hex of a tile `{p, q, tile}` with it: `{p, q, tile, hq, hr}` or null. */
function withHex(t) {
  const h = t && int(t.p) && int(t.q) && int(t.tile) ? tileHex(t.p, t.q, t.tile) : null;
  return h ? { p: t.p, q: t.q, tile: t.tile, hq: h.q, hr: h.r } : null;
}

/**
 * The tiles a village may get next: every tile next to an owned one (`owned` `[{p, q, tile}]`, the village's own tile
 * among them) for which `free(p, q, tile)` says yes. `[{p, q, tile, hq, hr}]`, each once, in no particular order.
 */
export function autoCandidates({ owned = [], free }) {
  const mine = new Set(), out = new Map();
  const hexes = owned.map(withHex).filter(Boolean);
  for (const h of hexes) mine.add(`${h.hq},${h.hr}`);
  for (const h of hexes) for (const [dq, dr] of DIRECTIONS) {
    const q = h.hq + dq, r = h.hr + dr, hk = `${q},${r}`;
    if (mine.has(hk) || out.has(hk)) continue;
    const l = locate(q, r);
    if (typeof free === 'function' && free(l.p, l.q, l.idx)) out.set(hk, { p: l.p, q: l.q, tile: l.idx, hq: q, hr: r });
  }
  return [...out.values()];
}

/** Nearest the village first; ties by the hex r, then q. */
const byNear = v => (a, b) => hexDistance(v.hq, v.hr, a.hq, a.hr) - hexDistance(v.hq, v.hr, b.hq, b.hr) || a.hr - b.hr || a.hq - b.hq;

/**
 * The tile a completed building gives (`village` `{p, q, tile}`, `owned`, `free` as autoCandidates; `first`: the
 * village's first one; `info(p, q, tile)` → `{terrain, resource}` | null). `{p, q, tile, hq, hr, why}` or null.
 */
export function pickBuildingTile({ village, owned = [], free, first = false, info = null }) {
  const v = withHex(village);
  if (!v) return null;
  const c = autoCandidates({ owned, free }).sort(byNear(v));
  if (!c.length) return null;
  if (first && typeof info === 'function') {
    const score = t => { const i = info(t.p, t.q, t.tile); return i ? plotBonus(FARM, i.terrain, i.resource ?? 0) : 0; };
    let best = c[0], bs = score(c[0]);
    for (const t of c.slice(1)) { const s = score(t); if (s > bs) { best = t; bs = s; } }
    return { ...best, why: bs > 0 ? 'first-ground' : 'nearest' };
  }
  return { ...c[0], why: 'nearest' };
}

/**
 * The tile an arrived march gives: `dest` `{p, q, tile}` when it is a candidate; else the first of `route` (the tiles
 * the column walked before its last, NEAREST THE ARRIVAL FIRST — liveworld routeTiles) that is one; else
 * pickBuildingTile's nearest (★ Q-SS-3). `{p, q, tile, hq, hr, why: 'destination' | 'route' | 'nearest'}` or null.
 */
export function pickMarchTile({ village, owned = [], free, dest = null, route = [] }) {
  const c = autoCandidates({ owned, free });
  if (!c.length) return null;
  const at = new Map(c.map(t => [keyOf(t.p, t.q, t.tile), t]));
  const d = dest && at.get(keyOf(dest.p, dest.q, dest.tile));
  if (d) return { ...d, why: 'destination' };
  for (const r of route ?? []) { const x = r && at.get(keyOf(r.p, r.q, r.tile)); if (x) return { ...x, why: 'route' }; }
  const b = pickBuildingTile({ village, owned, free });
  return b ? { ...b, why: 'nearest' } : null;
}

/**
 * The turn's count of free tiles (`count` `{bell, n}` | null) after one more at `bell`: `{ok, count}` — ok false when
 * `autoPerTurn` were given that turn already (the event gives nothing; nothing is carried over: ★ Q-SS-4).
 */
export function autoAllowed(count, bell, rules = SMALL_START) {
  const n = count && count.bell === bell ? count.n : 0;
  if (n >= rules.autoPerTurn) return { ok: false, count: { bell, n } };
  return { ok: true, count: { bell, n: n + 1 } };
}

/** The sight of a village of `tier` under small start (a Hamlet 1). */
export const smallSight = (tier, rules = SMALL_START) => rules.sight[Math.max(0, Math.min(rules.sight.length - 1, Number(tier) || 0))];

/** The small-start rule of a page's world record (`sample.smallStart`), or null. */
export function smallStartOf(FS) {
  const s = FS?.sample?.smallStart;
  return s && s.v === 1 ? s : null;
}

// ------------------------------------------------------------------ the page's drawing of worked land
// The map draws a village's worked land (its own-land band, the fields round it, the nation's wash) as the disc of its
// tier's worked radius (map/survey.mjs WORKED_RADIUS). Under small start there is no such disc: the land is the village's
// own tile and the tiles it owns (drawn as territory, as claimed tiles always were). One page shows one world, so the
// page sets this once per survey (app.mjs surveyNow) and the painters ask it.
let LAND_OFF = false;
/** The page's world plays small start (true) or not: the painters' worked disc is then the village tile alone. */
export const setSmallStartLand = on => { LAND_OFF = !!on; };
/** The worked radius a painter draws for `tier` (`radii`: the tier table it used before). */
export const drawnWorkedRadius = (tier, radii) => (LAND_OFF ? 0 : radii[Math.max(0, Math.min(radii.length - 1, Number(tier) || 0))] ?? radii[0]);
