// The living map's caravans (workstream 07, living/): where a cart IS, from its records, at any moment.
//
// A caravan's road is public (caravan.rs: "a visible object"), and its walk is a function of its records: the origin,
// the packed directions of its path, the time each step takes over the land it crosses (frontier/fcaravan.mjs
// `stepSecsOf`, the port of caravan.rs `walk`), and the time it arrives. So the cart is not "somewhere between its two
// ends": it has completed step k at `depart + secs[k]`, and it is on its way to the next. This module is that
// arithmetic, pure: no page, no clock of its own.
//
// The feed also says, for each turn the cart is on the road, which Province it stands in at the turn's start (its
// `runs`: the rules' own `schedule`). A walk worked out here must give the same count of turns on the road; when it
// does not (another speed than this page assumes), the caller does not use it and the map's own estimate stands.
import { project } from '../../map.mjs';
import { DIRECTIONS, tileHex } from '../fgeo.mjs';

const isByte = b => Number.isInteger(b) && b >= 0 && b <= 255;
/**
 * The directions of a packed path (caravan.rs `pack`: 3 bits a step, little-endian over 12 bytes), or null when it is
 * not a road: twelve bytes, and at least one step and at most 32 (caravan.rs `walk`).
 */
export function unpackPath(path, steps) {
  if (!path || path.length !== 12 || !Array.from({ length: 12 }, (_, i) => path[i]).every(isByte) || !Number.isInteger(steps) || steps < 1 || steps > 32) return null;
  const out = [];
  for (let i = 0; i < steps; i++) {
    // (the three bits of a step may lie across two bytes; past the last byte there is nothing, and nothing is read of it)
    const bit = 3 * i, at = bit >> 3, word = path[at] | ((path[at + 1] ?? 0) << 8), d = (word >> (bit % 8)) & 7;
    if (d > 5) return null;
    out.push(d);
  }
  return out;
}

/** The hexes of a walk from `origin` (`{p, q, tile}`) along `dirs`: the origin first, then one a step; null for an unknown origin. */
export function routeHexes(origin, dirs) {
  let h = tileHex(origin.p, origin.q, origin.tile);
  if (!h) return null;
  const out = [{ q: h.q, r: h.r }];
  for (const d of dirs) { h = { q: h.q + DIRECTIONS[d][0], r: h.r + DIRECTIONS[d][1] }; out.push(h); }
  return out;
}

/**
 * The most turns one walk is counted through. No walk the rules take stands through more (caravan.rs: 8 turns a
 * Province at most, 32 steps a road): this only keeps a record that is none — a walk without end, a turn of no
 * length — from holding the page.
 */
const TURNS = 512;
/** The last turn there can be (travel.rs `bell_at`: a turn is a u32). */
const LAST_TURN = 0xffffffff;
/** A moment or a length a walk can have: a number, and one a double holds exactly to the second (the rules' are i64 seconds). */
const isSeconds = x => Number.isFinite(x) && Math.abs(x) <= Number.MAX_SAFE_INTEGER;
/**
 * The turn a walk's first turn on the road is counted from (travel.rs `bell_at`: the turn a second falls in, 0 before
 * the world's first), or null where the numbers are none — and where that turn is past the last there can be: no
 * turn is counted of such a walk (a turn number past 2^53 does not even grow by one).
 */
function firstTurn(depart, total, genesisTs, bellSecs) {
  if (![depart, total, genesisTs].every(isSeconds) || !Number.isFinite(bellSecs) || !(bellSecs > 0)) return null;
  const first = Math.max(0, Math.floor((depart - genesisTs) / bellSecs)) + 1;
  return first + TURNS <= LAST_TURN ? first : null;
}
/**
 * How many turns begin while a walk of `total` seconds that left at `depart` is on the road (caravan.rs `schedule`:
 * the turns that start after the departure and before the arrival). (Counted from the turn after the one the
 * departure fell in, every turn begins after the departure: the rules' loop skips one that does not, and none does.)
 */
export function turnsOnRoad(depart, total, genesisTs, bellSecs = 600) {
  const first = firstTurn(depart, total, genesisTs, bellSecs);
  let n = 0;
  if (first === null) return n;
  // (the turns are counted by a count of their own: it ends after TURNS whatever the numbers do)
  for (let i = 0, b = first; i < TURNS && genesisTs + bellSecs * b - depart < total; i++, b++) n++;
  return n;
}

/**
 * Where a cart is at chain time `now`: `{k, f, done}` — it has completed step `k` (0: still at its origin) and is `f`
 * (0..1) of the way through the next; `done` once it has arrived. `secs`: the seconds from departure at which each
 * step is completed.
 */
export function cartAt(secs, depart, now) {
  const t = now - depart, n = secs.length;
  if (!(n > 0) || t >= secs[n - 1]) return { k: n, f: 0, done: true };
  if (t <= 0) return { k: 0, f: 0, done: false };
  let k = 0;
  while (k < n && secs[k] <= t) k++;
  const from = k === 0 ? 0 : secs[k - 1];
  // (the step it is on began at `from`, at or before `t`, and ends after it: 0 ≤ f < 1; a step is counted at least a second long)
  return { k, f: (t - from) / Math.max(1, secs[k] - from), done: false };
}

/**
 * The world points of a route (`hexes`: routeHexes): the middle of each of its tiles. `ends`: `{first, last}`, a point
 * that stands in for the first or the last of them (a caravan leaves and reaches a village by its gate, not through
 * the roof of its hall: the place is still on that tile).
 */
export function routePoints(hexes, ends = {}) {
  const pts = hexes.map(h => project(h.q, h.r));
  if (ends?.first && pts.length) pts[0] = { x: ends.first.x, y: ends.first.y };
  if (ends?.last && pts.length > 1) pts[pts.length - 1] = { x: ends.last.x, y: ends.last.y };
  return pts;
}
/** The point of a cart on the points of its route (`pts`: routePoints) at `{k, f}`, with the way it faces: `{x, y, dir (±1)}`. */
export function pointOn(pts, at) {
  const n = pts.length, A = pts[Math.min(at.k, n - 1)], B = pts[Math.min(at.k + 1, n - 1)];
  // (facing: the way of the step it is on; standing at the end, the way it came)
  const P = pts[Math.max(0, Math.min(at.k, n - 1) - 1)];
  const dx = B.x !== A.x ? B.x - A.x : A.x - P.x;
  return { x: A.x + (B.x - A.x) * at.f, y: A.y + (B.y - A.y) * at.f, dir: dx >= 0 ? 1 : -1 };
}
/** The world point of a cart on its route (`hexes`: routeHexes) at `{k, f}`, with the way it faces: `{x, y, dir (±1)}`. */
export const cartPoint = (hexes, at) => pointOn(routePoints(hexes), at);

/** Where on its route a cart is at the start of each turn it is on the road: `[{bell, k, f}]` (the marks of the turns along the road). */
export function turnMarks(secs, depart, genesisTs, bellSecs = 600) {
  const out = [], total = secs.length ? secs[secs.length - 1] : 0, first = firstTurn(depart, total, genesisTs, bellSecs);
  if (first === null) return out;
  for (let i = 0, b = first; i < TURNS && genesisTs + bellSecs * b - depart < total; i++, b++) {
    const at = cartAt(secs, depart, genesisTs + bellSecs * b);
    out.push({ bell: b, k: at.k, f: at.f });
  }
  return out;
}
