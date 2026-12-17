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
export const TILESEA_SALT = Object.freeze({ edge: 700, fx: 701, veil: 703, veil2: 704 });
/** The shared per-tile hash (the contract's formula, a copy of its own: this file imports no tile module). */
export function tileHash(q, r, salt = 0) {
  let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}

/**
 * infinite-zoomout (owner r0ze 2026-12-13 08:04: "the zoomed-out whole map is not an infinite map yet, it has a weird
 * shape"): the sea OUT OF SIGHT (the chart's paper with its wave strokes, and the muted sea seen before) does not end in
 * a line. From the coast outwards its paint thins away into the endless sea (map/surround.mjs) over the band's width —
 * already part gone on the coast itself (manager 10:20: no darker rim along the core's outline; the chart draws the
 * coast's ink on the sea's side), none from `to` hex steps on —, and where it thins wanders with the place (two octaves
 * of seeded value noise, `wander` hex steps either way, features ~5 and ~1.6 tiles across), so its outer edge is no
 * offset copy of the land's outline and no scallop per hex. `cut`: whatever the wander, nothing is left past `cut[1]`
 * (the band's ragged last tiles: SEA_BAND.far).
 *
 * A function of the world position alone (the hex steps to the open land — public: the chart shows the open rings —
 * and the seed): STATIC, the same in every bitmap that holds the place (no seam between two provinces' bitmaps), and
 * the same after every reload. What shows through is the surround, which knows nothing: nothing the fog hides is
 * revealed. A tile's survey level is read only for "in sight or not" (a sea tile in sight keeps its whole paint).
 * (Supersedes im-fade #709's one-hex radial wear; its four call sites in map/sprites.mjs are kept.)
 */
export const SEA_VEIL = Object.freeze({ from: -0.6, to: 1.3, wander: 0.7, cut: Object.freeze([1.4, 2.4]), cell: 0.34 });
const vhash = (a, b, c) => tileHash(a, b, c) / 4294967296;
const vsmooth = t => t * t * (3 - 2 * t);
const vstep = (a, b, x) => (x <= a ? 0 : x >= b ? 1 : vsmooth((x - a) / (b - a)));
function vnoise(x, y, salt) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = vsmooth(x - x0), fy = vsmooth(y - y0);
  const a = vhash(x0, y0, salt), b = vhash(x0 + 1, y0, salt), c = vhash(x0, y0 + 1, salt), d = vhash(x0 + 1, y0 + 1, salt);
  return (a + (b - a) * fx + (c - a + (d - c - b + a) * fx) * fy) * 2 - 1;
}
/** The veil's wander at world px (x, y), about −1..1 (`step` world px between two neighbouring tiles' centres). */
export function veilWander(x, y, step) {
  const u = x / step, v = y / step;
  return vnoise(u / 5.1, v / 4.3, TILESEA_SALT.veil) * 0.68 + vnoise(u / 1.6, v / 1.4, TILESEA_SALT.veil2) * 0.32;
}
/** How much of the out-of-sight sea's paint is kept at world px (x, y), 1 … 0: `d` the hex steps from the open land there (cloudsea.mjs seaField depth). */
export function veilKeep(x, y, d, step) {
  const t = d + veilWander(x, y, step) * SEA_VEIL.wander;
  return (1 - vstep(SEA_VEIL.from, SEA_VEIL.to, t)) * (1 - vstep(SEA_VEIL.cut[0], SEA_VEIL.cut[1], d));
}
/**
 * The veil's mask over the world box [x0, x1] × [y0, y1] (world px): a grid of cells `SEA_VEIL.cell` hex steps a side,
 * ALIGNED TO THE WORLD (vertex (i, j) at (i·cell, j·cell)), so two bitmaps sample the same values where they meet.
 * → `{ i0, j0, w, h, cell, erase: Float32Array (w·h, 1 − keep) , any }`.
 */
export function veilGrid(x0, y0, x1, y1, depth, step) {
  const cell = SEA_VEIL.cell * step;
  const i0 = Math.floor(x0 / cell) - 1, j0 = Math.floor(y0 / cell) - 1, w = Math.ceil(x1 / cell) + 2 - i0, h = Math.ceil(y1 / cell) + 2 - j0;
  const erase = new Float32Array(w * h);
  let any = false;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = (i0 + i) * cell, y = (j0 + j) * cell, e = 1 - veilKeep(x, y, depth(x, y), step);
    erase[j * w + i] = e; if (e > 0.002) any = true;
  }
  return { i0, j0, w, h, cell, erase, any };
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
    c = { tiles, deep, still, provinces: Object.freeze(provinces.sort()), keys: new Set(provinces), entries };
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
    /**
     * (infinite-zoomout) Thin the sea out of sight away into the endless sea in a bitmap (SEA_VEIL): `g` a context whose
     * user space is world px and that holds `tiles` (`[{q, r, x, y, lv}]`, sea tiles) already painted — chart, muted sea,
     * the survey's edge. Only tiles with `lv` below `sight` (map/survey.mjs L3) are touched, each cut to its own hex
     * (`hexPoints(x, y, inset)`, `hair` world px wider, as the chart's sheet is cut); a tile in sight keeps its paint.
     * `depth(x, y)` the hex steps from the open land (cloudsea.mjs seaField), `step` world px between two tiles' centres.
     * Reads the tiles, writes none. → how many tiles were thinned (0: nothing was drawn, the context is as it was).
     */
    veil: (g, tiles, { hexPoints, depth, step, sight = 3, hair = 0 } = {}) => {
      if (!g?.drawImage || !tiles?.length || typeof depth !== 'function') return 0;
      const worn = tiles.filter(t => t.lv < sight);
      if (!worn.length) return 0;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const t of worn) { if (t.x < x0) x0 = t.x; if (t.x > x1) x1 = t.x; if (t.y < y0) y0 = t.y; if (t.y > y1) y1 = t.y; }
      const m = veilGrid(x0 - step, y0 - step, x1 + step, y1 + step, depth, step);
      if (!m.any) return 0;
      const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(m.w, m.h) : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: m.w, height: m.h }) : null;
      const sg = cv?.getContext?.('2d');
      if (!sg?.createImageData) return 0;
      const img = sg.createImageData(m.w, m.h);
      for (let k = 0; k < m.erase.length; k++) img.data[k * 4 + 3] = Math.round(m.erase[k] * 255);
      sg.putImageData(img, 0, 0);
      g.save();
      g.beginPath();
      for (const t of worn) { hexPoints(t.x, t.y, -hair).forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
      g.clip();
      g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out'; g.imageSmoothingEnabled = true;
      // (pixel k's middle on grid vertex i0 + k: the bilinear smoothing between vertices is the same in every bitmap)
      g.drawImage(cv, 0, 0, m.w, m.h, (m.i0 - 0.5) * m.cell, (m.j0 - 0.5) * m.cell, m.w * m.cell, m.h * m.cell);
      g.restore();
      return worn.length;
    },
    entry: (p, q, ringsOpen) => of(ringsOpen).entries.get(`${p},${q}`) ?? null,
  };
}
