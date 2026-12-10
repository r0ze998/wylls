// demo-sea (owner r0ze 2026-12-09 Q-TW-2 (b)): the walletless demo's map gets a SEA round its land and one RIVER that
// runs into it, so tile-water's deep sea, reefs, shoals and a river's delta are seen (map/tilewater.mjs drew them, but
// the demo's land has only ponds and lakes of 1..3 tiles: the rules kernel's generator carves every gate and site of a
// province to its centre, so no water tile of rings 0..2 is ever out of sight of land — 0 in 9,000 ring seeds tried).
//
// VISUAL ONLY. The sea lies in the first ring that is NOT open (the demo's world is rings 0..2; the sea is in ring 3),
// where the world has no province, no record and no rule: nothing can march, claim, build or be seen there. The rules,
// the world record, the kernel and every number are the same with the sea on or off. The land keeps its own terrain:
// only the sheet past its edge, bare paper before, is now water.
//
//   sea          a tile of the first closed ring within SEA_BAND.near tiles of the open land is water; within
//                SEA_BAND.far, water on a share (a ragged edge of the sea itself, then paper; every such tile touches
//                the sea within `near`, so no lone hex of water floats on the paper).
//   offshore     a sea tile 2 or more tiles from the land is the open sea: tile-water draws it as deep water whatever the
//                climate of the coast (the biomes are the land's: a snowy shore keeps its floes, a sandy one its lagoon).
//   still        a tile of the open sea outside SEA_FX_SHARE: no moving effect on it (the painter marks it `fxStill`).
//   entry        the painter's stand-in terrain for a province of that ring: all water (the tiles that are not sea are
//                made cloud again by the painter, map/sprites.mjs), no sites.
//   provinces    the provinces of that ring that hold sea: the survey (map/survey.mjs `extraOpen`) treats them as land
//                that can be seen, so the fog of war covers the sea as it covers the land.
//   rivers       `{p, q, tile}` of land tiles the painter draws a river on (its existing river art; a river end beside
//                water flows into it: a mouth, and tile-water's delta on that water).
//
// A lazy chunk: imports only the map's geometry. Pure (a cache per ringsOpen).
import { DIRECTIONS, PROVINCE_TILES, locate, ringOf, ringProvinces, tileHex } from '../fgeo.mjs';

/** How far the sea reaches past the open land (tiles): all of it within `near`, a thinning share out to `far`. */
export const SEA_BAND = Object.freeze({ near: 2, far: 3, share: Object.freeze([1, 1, 1, 0.6]) });
/**
 * (fix-631, verify-pr631's frame cost) The share of the OPEN sea's tiles (offshore) that carry the water's moving
 * effects — tile-fx's ripples, tile-water's fish and shimmer, idle life's glints. The sea triples the water in sight
 * (the spectator's desktop view: 57 → 166 water tiles) and every effect is drawn every frame; the open sea is far from
 * where the eye rests, so a quarter of it moves and the rest lies still (its look, its swell and its shores are its
 * bitmap's and stay). The sea along the coast keeps every effect.
 */
export const SEA_FX_SHARE = 0.25;
/** The kernel's terrain names (wasm.mjs TERRAIN order): water is index 5. */
const NAMES = Object.freeze(['Grassland', 'Plains', 'Forest', 'Hills', 'Mountain', 'Water']);
const WATER = 5;
/** A province of the sea has no sites (one array for all of them: see `entry`). */
const NO_SITES = Object.freeze([]);

/** The shared tileHash contract's salts this file takes (inbox 2026-12-08-1850: tile-art 1..7, tile-props 100..199, tile-edges 200..219, path tiles 300..399, tile-fx 400..499, tile-water 600..699; demo-sea 700..799). */
export const TILESEA_SALT = Object.freeze({ edge: 700, fx: 701, fade: 702 });
/** The shared per-tile hash (the contract's formula, a copy of its own: this file imports no tile module). */
export function tileHash(q, r, salt = 0) {
  let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}

/**
 * im-fade (owner r0ze 2026-12-11 02:02, Q-IM-2 ★): the sea OUT OF SIGHT (the chart's paper hexes with their wave
 * strokes, and the muted sea seen before) ends against the endless sea (map/surround.mjs) without a line — its
 * outermost ring of tiles thins away into the water, one hex wide.
 *
 * Every hex just past the sea's own edge (`past`: not sea, not open land, beside a sea tile) wears the paint away round
 * itself: all of it within `inner` hex steps of its centre (its own hex and the corners: the old hard edge), none from
 * `reach` steps on — the far side of the sea tile beside it —, a smooth step between (`stops`, the canvas gradient's own:
 * straight lines between them). `reach` is `outer[0]..outer[1]` by the hex's own hash (seeded, the same for ever). Where
 * two of them overlap the wear multiplies. It is a function of the place alone: STATIC — no clock, no motion, no cloud —
 * and the same in every bitmap that holds the place, so no seam between two provinces' bitmaps. What shows through is
 * the endless sea, which knows nothing (the world position's colour): nothing the fog hides is revealed, and no tile's
 * survey level is read for anything but "in sight or not" (a sea tile in sight keeps its whole hex) nor ever written.
 */
export const SEA_FADE = Object.freeze({
  inner: 0.58, outer: Object.freeze([1.38, 1.5]),
  stops: Object.freeze([[0, 1], [0.125, 0.957], [0.25, 0.8438], [0.375, 0.6836], [0.5, 0.5], [0.625, 0.3164], [0.75, 0.1563], [0.875, 0.043], [1, 0]].map(Object.freeze)),
});
/** How far (hex steps) the past hex (q, r) wears the paint away: seeded by the hex alone. */
export const fadeReach = (q, r) => SEA_FADE.outer[0] + (SEA_FADE.outer[1] - SEA_FADE.outer[0]) * (tileHash(q, r, TILESEA_SALT.fade) / 4294967296);
/** The share of the paint a past hex wears away `d` hex steps from its centre (1 = all of it), as the canvas gradient of `stops` does. */
export function fadeErase(d, reach) {
  if (!(d > SEA_FADE.inner)) return 1;
  if (!(d < reach)) return 0;
  const t = (d - SEA_FADE.inner) / (reach - SEA_FADE.inner), S = SEA_FADE.stops;
  let i = 1;
  while (i < S.length - 1 && S[i][0] < t) i++;
  const [t0, a0] = S[i - 1], [t1, a1] = S[i];
  return a0 + (a1 - a0) * ((t - t0) / (t1 - t0));
}
/**
 * What is left of an out-of-sight sea tile's paint at world px (x, y): 1 whole … 0 gone. `pasts` `[{q, r, reach}]` (the
 * tile's own: `fadeOf`), `geo` `{ project(q, r) → {x, y}, step (world px between two neighbours' centres), flatten }`.
 */
export function fadeLeft(x, y, pasts, { project, step, flatten }) {
  let left = 1;
  for (const p of pasts) { const c = project(p.q, p.r); left *= 1 - fadeErase(Math.hypot(x - c.x, (y - c.y) / flatten) / step, p.reach); }
  return left;
}

/** Tiles from world tile (q, r) to the nearest tile of an open ring (rings 0 .. ringsOpen − 1): 0 on open land, up to `cap` + 1. */
export function landDistance(q, r, ringsOpen, cap = SEA_BAND.far) {
  const open = (a, b) => { const at = locate(a, b); return ringOf(at.p, at.q) < ringsOpen; };
  if (open(q, r)) return 0;
  for (let k = 1; k <= cap; k++) {
    // the ring of hexes at distance k: start k steps out along direction 4, walk k steps along each direction
    let a = q + DIRECTIONS[4][0] * k, b = r + DIRECTIONS[4][1] * k;
    for (let side = 0; side < 6; side++) for (let s = 0; s < k; s++) {
      if (open(a, b)) return k;
      a += DIRECTIONS[side][0]; b += DIRECTIONS[side][1];
    }
  }
  return cap + 1;
}

/** Is world tile (q, r) sea (the first closed ring, near the open land)? */
export function isSeaTile(q, r, ringsOpen, band = SEA_BAND) {
  const at = locate(q, r);
  if (ringOf(at.p, at.q) !== ringsOpen) return false;
  const d = landDistance(q, r, ringsOpen, band.far);
  if (d < 1 || d > band.far) return false;
  const share = band.share[d] ?? 0;
  return share >= 1 || tileHash(q, r, TILESEA_SALT.edge) / 4294967296 < share;
}

/**
 * The sea of a world whose rings 0 .. ringsOpen − 1 are open, and the river tiles the demo hands in.
 * → `{ rivers, isSea(q, r, ringsOpen), provinces(ringsOpen) → ["p,q"], entry(p, q, ringsOpen) → terrain | null }`.
 */
export function createTileSea({ rivers = [], band = SEA_BAND } = {}) {
  const cache = new Map();
  const terrain = Object.freeze(new Array(PROVINCE_TILES).fill(WATER));
  const of = (ringsOpen) => {
    let c = cache.get(ringsOpen);
    if (c) return c;
    const tiles = new Set(), deep = new Set(), still = new Set(), provinces = [];
    if (Number.isInteger(ringsOpen) && ringsOpen >= 1) for (const { p, q } of ringProvinces(ringsOpen)) {
      let any = false;
      for (let i = 0; i < PROVINCE_TILES; i++) {
        const h = tileHex(p, q, i);
        if (!isSeaTile(h.q, h.r, ringsOpen, band)) continue;
        tiles.add(`${h.q},${h.r}`); any = true;
        // (fix-631: the open sea is known once here — the painter asks it for every sea tile of every model it builds)
        if (landDistance(h.q, h.r, ringsOpen, 2) >= 2) { deep.add(`${h.q},${h.r}`); if (tileHash(h.q, h.r, TILESEA_SALT.fx) / 4294967296 >= SEA_FX_SHARE) still.add(`${h.q},${h.r}`); }
      }
      if (any) provinces.push(`${p},${q}`);
    }
    // (fix-631: one stand-in entry per province, the same object every time it is asked for — the painter's model is
    //  kept while its entries' fields are the same objects; a fresh `sites: []` each frame made it build the model of
    //  the whole picture again in every frame that had a province of the sea in it)
    const entries = new Map(provinces.map(k => [k, Object.freeze({ terrain, sites: NO_SITES, names: NAMES, passable: 0n, sea: true, seaRings: ringsOpen })]));
    // (im-fade: the hexes just past the sea's edge, and for every sea tile the ones within 2 steps of it — the only ones
    //  whose wear can reach a point of the tile: reach ≤ 1.5 steps + the tile's own 0.58 to a corner.
    //  `whole`: the same for ALL the tiles of the sea's provinces — the far view's bitmaps draw an unseen province of
    //  the sea as one sheet of chart, its tiles past the sea's edge too, so their border is the provinces' own edge)
    const rim = (set) => {
      const past = new Map(), fade = new Map();
      for (const k of set) {
        const [q, r] = k.split(',').map(Number);
        for (const [dq, dr] of DIRECTIONS) {
          const a = q + dq, b = r + dr, pk = `${a},${b}`;
          if (set.has(pk) || past.has(pk)) continue;
          const at = locate(a, b);
          if (ringOf(at.p, at.q) >= ringsOpen) past.set(pk, Object.freeze({ q: a, r: b, reach: fadeReach(a, b) }));
        }
      }
      for (const k of set) {
        const [q, r] = k.split(',').map(Number), near = [];
        for (let dq = -2; dq <= 2; dq++) for (let dr = Math.max(-2, -2 - dq); dr <= Math.min(2, 2 - dq); dr++) { const p = past.get(`${q + dq},${r + dr}`); if (p) near.push(p); }
        if (near.length) fade.set(k, Object.freeze(near));
      }
      return { past, fade };
    };
    const all = new Set();
    for (const k of provinces) { const [p, q] = k.split(',').map(Number); for (let i = 0; i < PROVINCE_TILES; i++) { const h = tileHex(p, q, i); all.add(`${h.q},${h.r}`); } }
    const { past, fade } = rim(tiles), whole = rim(all);
    c = { tiles, deep, still, provinces: Object.freeze(provinces.sort()), keys: new Set(provinces), entries, past, fade, whole };
    cache.set(ringsOpen, c);
    return c;
  };
  return {
    rivers: Object.freeze(rivers.map(x => Object.freeze({ p: x.p, q: x.q, tile: x.tile }))),
    isSea: (q, r, ringsOpen) => of(ringsOpen).tiles.has(`${q},${r}`),
    /** A sea tile out of touch with the land (2 or more tiles from it): the open sea. */
    offshore: (q, r, ringsOpen) => of(ringsOpen).deep.has(`${q},${r}`),
    /** (fix-631) A tile of the open sea that carries no moving effect (all but SEA_FX_SHARE of them). */
    still: (q, r, ringsOpen) => of(ringsOpen).still.has(`${q},${r}`),
    provinces: (ringsOpen) => of(ringsOpen).provinces,
    /** (im-fade) The past hexes `[{q, r, reach}]` whose wear reaches sea tile (q, r): empty for a tile 3 or more steps inside the sea's edge. */
    fadeOf: (q, r, ringsOpen, whole = false) => (whole ? of(ringsOpen).whole.fade : of(ringsOpen).fade).get(`${q},${r}`) ?? NO_SITES,
    /**
     * (im-fade) Wear the outer border of the sea out of sight away in a bitmap: `g` a context whose user space is world
     * px and that holds `tiles` (`[{q, r, x, y, lv}]`, sea tiles) already painted — chart, muted sea, the survey's edge.
     * Only tiles with `lv` below `sight` (map/survey.mjs L3) are touched, each cut to its own hex (`hexPoints(x, y,
     * inset)`, `hair` world px wider, as the chart's sheet is cut); a tile in sight keeps its whole hex. `whole`: the
     * tiles are ALL the tiles of a sea province (the far view's sheet) and the border is the provinces' own. Reads the tiles,
     * writes none. → how many past hexes wore at this bitmap (0: nothing was drawn, the context is as it was).
     */
    fade: (g, tiles, ringsOpen, { project, hexPoints, step, flatten, sight = 3, hair = 0, whole = false } = {}) => {
      if (!g?.createRadialGradient || !tiles?.length) return 0;
      const by = whole ? of(ringsOpen).whole.fade : of(ringsOpen).fade, worn = [], pasts = new Map();
      for (const t of tiles) {
        if (!(t.lv < sight)) continue;
        const near = by.get(`${t.q},${t.r}`);
        if (!near) continue;
        worn.push(t);
        for (const p of near) pasts.set(`${p.q},${p.r}`, p);
      }
      if (!worn.length) return 0;
      g.save();
      g.beginPath();
      for (const t of worn) { hexPoints(t.x, t.y, -hair).forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
      g.clip();
      g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out';
      for (const p of pasts.values()) {
        const c = project(p.q, p.r);
        g.save();
        // (user space in hex steps round the past hex, the board's flattening taken out: the wear is round on the land)
        g.translate(c.x, c.y); g.scale(step, step * flatten);
        const grad = g.createRadialGradient(0, 0, SEA_FADE.inner, 0, 0, p.reach);
        for (const [at, a] of SEA_FADE.stops) grad.addColorStop(at, `rgba(0,0,0,${a})`);
        g.fillStyle = grad; g.beginPath(); g.arc(0, 0, p.reach, 0, Math.PI * 2); g.fill();
        g.restore();
      }
      g.restore();
      return pasts.size;
    },
    /**
     * (verify-pr631) Room for a bitmap of `px` pixels in the painter's cache of sea bitmaps (`cache`: key → { px, pass },
     * oldest first; `used` pixels in it; `budget` pixels at most)? The ones used longest ago are dropped until it fits;
     * one that the picture being painted (`pass`) or the one before it uses is never dropped — then there is no room and
     * the painter draws that province's sea tile by tile (no bitmap is made again with every frame).
     * → `{ ok, used }` (`used` after what was dropped; the new bitmap is not counted yet).
     */
    room: (cache, used, px, pass, budget) => {
      if (!(px > 0) || px > budget) return { ok: false, used };
      while (used + px > budget && cache.size) {
        const [k, v] = cache.entries().next().value;
        if (v.pass >= pass - 1) return { ok: false, used };
        cache.delete(k); used -= v.px;
      }
      return { ok: used + px <= budget, used };
    },
    entry: (p, q, ringsOpen) => of(ringsOpen).entries.get(`${p},${q}`) ?? null,
  };
}
