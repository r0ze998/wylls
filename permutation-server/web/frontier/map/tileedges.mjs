// Where two kinds of land meet (tile-edges, owner 12-08 「タイル系注力して」): the third hand over the baked ground of
// the tile view, after map/groundblend.mjs's colour blend, laid into a province's ground bitmap once (map/sprites.mjs
// `country`), so a moving frame costs nothing more. Fetched as its own chunk after the first picture (sprites.mjs
// `loadTileEdges`): until it is here, and with `?edges=off`, the ground is exactly as before.
//
//   bleed     the stronger kind of land reaches into the weaker over a ragged edge, in its own texture (the neighbour's
//             baked sprite, laid under a seeded wavy mask in two feathered steps and a few loose islands): hills run
//             into the plains as foothills, plains into the grass as dry patches, instead of meeting at the hexagon's
//             straight side. Wesnoth's terrain-graphics transitions in spirit, but drawn from the art we have, not
//             from per-pair transition sprites.
//   fringe    what stands on one side spills a little onto the other, along the shared edge only: undergrowth and
//             saplings on the grass beside a wood, low turf mounds and stones at the foot of hills and mountains.
//   shore     reeds and pebbles along the coast that groundblend draws whole (on the land's side of it), and reeds on
//             a river's banks.
//
// Nothing here is a rule: what a tile is, where water is, are the record's. Only edges are painted. Kept off a site's
// tile (a village's clearing), off a road's and a river's own ground across the edge they cross, and out of a tile's
// middle (where a unit, a building, a marker stands): the fringe lies in the outer band of a tile only.
// Everything is seeded by world tile coordinates (tileHash, the contract shared with tile-art / tile-props: salts
// 200..219 are this file's), so a province's picture is the same every time and two provinces' pictures agree.
// Pure drawing; context-tolerant (a recorder in a test, no clip or gradients: nothing is drawn and nothing throws).
import { hexPoints, inverseHex, project, RADIUS } from '../../map.mjs';

/** Neighbour across edge k (axial; edge 0 the upper-left one), as map/groundblend.mjs and map/sprites.mjs. */
const EDGE_DIRS = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]];
/** The two hex corners (hexPoints indices) edge k runs between. */
const ends = k => [(10 - k) % 6, (11 - k) % 6];
const keyOf = (q, r) => `${q},${r}`;

/**
 * Which kind of land reaches into which: the higher rank bleeds into the lower (Wesnoth's layer order idea). Two
 * neighbours of one rank but different ground (two variants, two biomes) bleed by seed, lighter.
 */
export const RANK = Object.freeze({ grassland: 1, plains: 2, forest: 3, hills: 4, mountain: 5 });
/** The bleed: how deep (share of the tile's middle-to-edge distance), its two feathered steps, its islands. */
export const BLEED = Object.freeze({ depth: 0.62, outer: 0.62, inner: 0.92, innerDepth: 0.55, same: 0.6, islands: 4, island: 0.085, wave: 0.45 });
/** The fringe: how many pieces along one edge, how far into the tile (share of middle-to-edge), how large (of RADIUS). */
export const FRINGE = Object.freeze({ wood: 5, foot: 3, band: [0.56, 0.92], bush: 0.17, mound: 0.24, stone: 0.055, litter: 0.4 });
/** The shore's dressing: spacing along the coast (world px), how far onto the land, how large. */
export const SHORE_DRESS = Object.freeze({ step: 9, inland: 6.5, reed: 14, pebble: 2.8, keep: 0.72, span: 8 });
/** This file's salts in the shared tileHash. */
// (wood + 7 + k, k 0..5, takes 209..214 for the litter; 208 is groundblend.mjs FOAM.salt, the foam's dash phase — kept
//  here so no salt of this file takes it)
export const SALT = Object.freeze({ bleed: 200, island: 201, wood: 202, foot: 203, shore: 204, river: 205, same: 206, phase: 207, foam: 208 });

/**
 * The shared per-tile seed (tile-art's proposal, inbox 2026-12-08-1850-tile-art-shared-seed.md; each worker keeps
 * its own copy, the formula is the contract): a 32-bit hash of world tile coordinates and a salt.
 */
export function tileHash(q, r, salt) {
  let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}
/** A small seeded stream from a hash (mulberry32): `() => 0..1`. */
export function stream(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** One edge's seed, the same from either side (the lower tile of the two first). */
const edgeSeed = (q, r, nq, nr, salt) => (q < nq || (q === nq && r < nr) ? tileHash(q * 3 + nq, r * 5 + nr, salt) : tileHash(nq * 3 + q, nr * 5 + r, salt));

const LAND = new Set(Object.keys(RANK));
const canPaint = g => !!g?.save && !!g.clip && !!g.drawImage;
const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${a})`;

/**
 * Whether tile `t` (a tile of the model: {q, r, x, y, name, site, road, river}) may receive anything here: land, not a
 * site's clearing, not a cloud.
 */
const receives = t => !!t && LAND.has(t.name) && !t.cloud && t.site === undefined && !t.relic && !t.waystone;
/** Whether something on tile `t` runs out across edge k (its road or river meets the neighbour there). */
const crosses = (t, k, nb) => !!((t.river && (t.river >> k) & 1) || (t.road && nb?.road));

/**
 * The ragged band along edge k of tile (x, y): a closed path from corner a along the edge to corner b and back by a
 * seeded wave `depth` deep at most (share of the middle-to-edge distance), tapering to nothing at the corners.
 */
function bandPath(g, x, y, a, b, depth, rnd, waveAmp) {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nx = x - mx, ny = y - my;
  const p1 = rnd() * 6.283, p2 = rnd() * 6.283, f1 = 2 + Math.floor(rnd() * 2), f2 = 4 + Math.floor(rnd() * 3);
  g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]);
  const N = 14;
  for (let i = N; i >= 0; i--) {
    const s = i / N, taper = Math.pow(Math.sin(Math.PI * s), 0.7);
    const w = 1 - waveAmp + waveAmp * (0.5 + 0.32 * Math.sin(s * f1 * Math.PI + p1) + 0.18 * Math.sin(s * f2 * Math.PI + p2));
    const d = depth * taper * w;
    g.lineTo(a[0] + (b[0] - a[0]) * s + nx * d, a[1] + (b[1] - a[1]) * s + ny * d);
  }
  g.closePath();
}
const ellipse = (g, x, y, rx, ry) => { if (g.ellipse) { g.moveTo(x + rx, y); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); } else { g.moveTo(x + rx, y); g.arc?.(x, y, rx, 0, Math.PI * 2); } };

// ------------------------------------------------------------------ bleed
/**
 * The stronger land's texture over the weaker's edge. `imageAt(q, r)` the ground sprite of a hex (null where none),
 * `drawAt(img, x, y)` lays a ground sprite as a tile at (x, y) is laid, `nameAt`, `paints` as map/groundblend.mjs.
 */
export function paintBleed(g, tiles, { nameAt, imageAt, drawAt, paints = () => true, tileAt = () => null } = {}) {
  if (!canPaint(g) || !imageAt || !drawAt) return 0;
  let n = 0;
  for (const t of tiles) {
    if (!receives(t) || !paints(t.q, t.r)) continue;
    const mine = imageAt(t.q, t.r);
    if (!mine) continue;
    const pts = hexPoints(t.x, t.y, 0);
    for (let k = 0; k < 6; k++) {
      const [dq, dr] = EDGE_DIRS[k], nq = t.q + dq, nr = t.r + dr, nb = nameAt(nq, nr), nt = tileAt(nq, nr);
      if (!LAND.has(nb) || !paints(nq, nr) || nt?.site !== undefined || crosses(t, k, nt)) continue;
      const img = imageAt(nq, nr);
      if (!img || img === mine) continue;
      const rk = RANK[nb] - RANK[t.name];
      // the same rank, other ground (a variant, a biome): one side by seed, lighter
      let alpha = 1;
      if (rk < 0) continue;
      if (rk === 0) { if (edgeSeed(t.q, t.r, nq, nr, SALT.same) % 2 !== (t.q < nq || (t.q === nq && t.r < nr) ? 0 : 1)) continue; alpha = BLEED.same; }
      const [ia, ib] = ends(k), a = pts[ia], b = pts[ib];
      const seed = edgeSeed(t.q, t.r, nq, nr, SALT.bleed);
      for (const [depth, al, islands] of [[BLEED.depth, BLEED.outer, true], [BLEED.depth * BLEED.innerDepth, BLEED.inner, false]]) {
        const rnd = stream(seed);
        g.save();
        g.beginPath();
        bandPath(g, t.x, t.y, a, b, depth, rnd, BLEED.wave);
        if (islands) {
          // loose islands of the neighbour's ground just past the band (dither, so the edge is not one line)
          const ri = stream(edgeSeed(t.q, t.r, nq, nr, SALT.island)), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
          for (let i = 0; i < BLEED.islands; i++) {
            const s = 0.2 + ri() * 0.6, d = depth * (0.9 + ri() * 0.5), ex = a[0] + (b[0] - a[0]) * s, ey = a[1] + (b[1] - a[1]) * s;
            const r0 = RADIUS * BLEED.island * (0.6 + ri() * 0.8);
            ellipse(g, ex + (t.x - mx) * d, ey + (t.y - my) * d, r0, r0 * 0.7);
          }
        }
        g.clip();
        g.globalAlpha = al * alpha;
        // (the neighbour's sprite laid with its middle on the shared edge's middle: the band then shows the sprite's own
        // inner texture, not its rim, which the art shades and vignettes toward the hexagon's sides)
        drawAt(img, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        g.restore();
      }
      n++;
    }
  }
  return n;
}

// ------------------------------------------------------------------ fringe
/** The art's palettes the fringe is painted in (map/relief.mjs GROUND_PALETTE: leaf, fir, turf, rock). */
export const FRINGE_INK = Object.freeze({
  leaf: [[134, 165, 72], [101, 138, 61], [75, 112, 50], [51, 81, 38]],
  fir: [[86, 126, 63], [51, 90, 51], [31, 61, 37]],
  turf: [[124, 154, 72], [103, 135, 62], [79, 109, 48], [59, 85, 39]],
  rock: [[190, 179, 157], [157, 146, 126], [112, 104, 90], [85, 78, 68]],
});
/** Points along edge k of a tile, in the outer band (`FRINGE.band` of middle-to-edge), seeded: `[{x, y, s, rnd}]`. */
function alongEdge(t, k, count, salt) {
  const pts = hexPoints(t.x, t.y, 0), [ia, ib] = ends(k), a = pts[ia], b = pts[ib];
  const rnd = stream(tileHash(t.q, t.r, salt + k * 31));
  const out = [];
  // a jittered row (blue-noise enough along one edge: one point per slot, never two in a slot)
  for (let i = 0; i < count; i++) {
    const s = (i + 0.2 + rnd() * 0.6) / count * 0.8 + 0.1, band = FRINGE.band[0] + rnd() * (FRINGE.band[1] - FRINGE.band[0]);
    const ex = a[0] + (b[0] - a[0]) * s, ey = a[1] + (b[1] - a[1]) * s;
    out.push({ x: t.x + (ex - t.x) * band, y: t.y + (ey - t.y) * band, s, rnd });
  }
  return out;
}
function bush(g, x, y, u, rnd, ink) {
  const r0 = u * (0.75 + rnd() * 0.5);
  // contact shade, then two or three lobes dark to light (lit from the upper left, as everything on the board)
  g.fillStyle = 'rgba(20,34,22,0.28)'; g.beginPath(); ellipse(g, x + r0 * 0.25, y + r0 * 0.35, r0 * 1.15, r0 * 0.55); g.fill();
  const lobes = 2 + Math.floor(rnd() * 2);
  for (let i = 0; i < lobes; i++) {
    const ox = (rnd() - 0.5) * r0 * 1.1, oy = (rnd() - 0.6) * r0 * 0.6, rr = r0 * (0.55 + rnd() * 0.3);
    g.fillStyle = rgba(ink[Math.min(ink.length - 1, 2 + (i === 0 ? 0 : 1) - 1)], 1); g.beginPath(); ellipse(g, x + ox, y + oy, rr, rr * 0.82); g.fill();
    g.fillStyle = rgba(ink[0], 0.9); g.beginPath(); ellipse(g, x + ox - rr * 0.25, y + oy - rr * 0.25, rr * 0.5, rr * 0.4); g.fill();
  }
}
function sapling(g, x, y, u, rnd, ink) {
  const h = u * (1.6 + rnd() * 0.6), w = u * 0.75;
  g.fillStyle = 'rgba(20,34,22,0.26)'; g.beginPath(); ellipse(g, x + w * 0.35, y + u * 0.15, w * 0.9, u * 0.35); g.fill();
  for (let i = 0; i < 2; i++) {
    const yy = y - h * (0.25 + i * 0.32), ww = w * (1 - i * 0.3);
    g.fillStyle = rgba(ink[2 - i], 1);
    g.beginPath(); g.moveTo(x - ww, yy + h * 0.18); g.lineTo(x, yy - h * 0.32); g.lineTo(x + ww, yy + h * 0.18); g.closePath(); g.fill();
  }
}
function mound(g, x, y, u, rnd, T = FRINGE_INK.turf) {
  const w = u * (0.9 + rnd() * 0.5), h = w * (0.42 + rnd() * 0.12);
  // a low soft mound: shade on the right foot, light on the upper left (the hills art's own turf)
  const gr = g.createRadialGradient?.(x - w * 0.3, y - h * 0.5, 0, x, y, w * 1.1);
  if (gr?.addColorStop) {
    gr.addColorStop(0, rgba(T[0], 0.85)); gr.addColorStop(0.55, rgba(T[1], 0.7)); gr.addColorStop(1, rgba(T[3], 0));
    g.fillStyle = gr;
  } else g.fillStyle = rgba(T[1], 0.6);
  g.beginPath(); ellipse(g, x, y - h * 0.2, w, h); g.fill();
  g.fillStyle = rgba(T[3], 0.32); g.beginPath(); ellipse(g, x + w * 0.35, y + h * 0.3, w * 0.7, h * 0.35); g.fill();
}
function stone(g, x, y, u, rnd) {
  const R = FRINGE_INK.rock, r0 = u * (0.7 + rnd() * 0.7);
  g.fillStyle = 'rgba(30,28,24,0.3)'; g.beginPath(); ellipse(g, x + r0 * 0.3, y + r0 * 0.35, r0 * 1.1, r0 * 0.5); g.fill();
  g.fillStyle = rgba(R[2], 1); g.beginPath(); ellipse(g, x, y, r0, r0 * 0.72); g.fill();
  g.fillStyle = rgba(R[0], 0.95); g.beginPath(); ellipse(g, x - r0 * 0.3, y - r0 * 0.25, r0 * 0.5, r0 * 0.35); g.fill();
}
/** Undergrowth beside woods, foothill mounds and stones beside hills and mountains, on the receiving tile's outer band. */
// (tiles-all: `inkAt(q, r)` → a colour map `[r, g, b] → [r, g, b]` for the tile's land (tile-art's biome palette), or null:
//  the fringe and the reeds are drawn by code in the temperate greens, so on a biome's land they are recoloured)
const inked = (pal, ink) => (ink ? pal.map(ink) : pal);
export function paintFringe(g, tiles, { nameAt, paints = () => true, tileAt = () => null, inkAt = null } = {}) {
  if (!canPaint(g)) return 0;
  let n = 0;
  g.save();
  for (const t of tiles) {
    if (!receives(t) || !paints(t.q, t.r) || t.road) continue;
    for (let k = 0; k < 6; k++) {
      const [dq, dr] = EDGE_DIRS[k], nq = t.q + dq, nr = t.r + dr, nb = nameAt(nq, nr);
      if (!LAND.has(nb) || nb === t.name || !paints(nq, nr) || crosses(t, k, tileAt(nq, nr))) continue;
      const ink = inkAt?.(t.q, t.r) ?? null;
      if (nb === 'forest' && t.name !== 'forest') {
        const fir = tileHash(nq, nr, SALT.wood) % 2 === 0;
        // the wood's floor spills over: a ragged band of shade and leaf litter (the wood's ground is the grass's own)
        { const pts = hexPoints(t.x, t.y, 0), [ia, ib] = ends(k); g.save(); g.beginPath(); bandPath(g, t.x, t.y, pts[ia], pts[ib], FRINGE.litter, stream(tileHash(t.q, t.r, SALT.wood + 7 + k)), 0.6); g.fillStyle = rgba(ink ? ink([30, 52, 26]) : [30, 52, 26], 0.32); g.fill(); g.restore(); }
        for (const p of alongEdge(t, k, FRINGE.wood, SALT.wood)) {
          const u = RADIUS * FRINGE.bush;
          if (fir && p.rnd() < 0.5) sapling(g, p.x, p.y, u, p.rnd, inked(FRINGE_INK.fir, ink)); else bush(g, p.x, p.y, u, p.rnd, inked(FRINGE_INK.leaf, ink));
          n++;
        }
      } else if ((nb === 'hills' || nb === 'mountain') && (t.name === 'grassland' || t.name === 'plains' || (nb === 'mountain' && t.name === 'hills'))) {
        for (const p of alongEdge(t, k, FRINGE.foot, SALT.foot)) {
          if (nb === 'hills' || p.rnd() < 0.4) mound(g, p.x, p.y, RADIUS * FRINGE.mound, p.rnd, inked(FRINGE_INK.turf, ink));
          const stones = nb === 'mountain' ? 2 : p.rnd() < 0.5 ? 1 : 0;
          for (let i = 0; i < stones; i++) stone(g, p.x + (p.rnd() - 0.5) * RADIUS * 0.14, p.y + (p.rnd() - 0.3) * RADIUS * 0.08, RADIUS * FRINGE.stone, p.rnd);
          n++;
        }
      }
    }
  }
  g.restore();
  return n;
}

// ------------------------------------------------------------------ shore and banks
/** Whether (x, y) is inside the loops, even-odd (inside a coast = on the water). */
export function inLoops(loops, x, y) {
  let inside = false;
  for (const l of loops ?? []) for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
    const [xi, yi] = l[i], [xj, yj] = l[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/**
 * inLoops for many points over the same loops (demo-sea: a sea's coast is one loop of hundreds of corners, and the shore
 * dress asks for every sample on it): the loops' edges are bucketed by y once (rows of `row` px), so a point reads only the
 * edges whose y-span meets its row. The same even-odd answer as inLoops, point for point.
 */
export function loopTester(loops, row = 16) {
  const rows = new Map();
  for (const l of loops ?? []) for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
    const [xi, yi] = l[i], [xj, yj] = l[j];
    if (yi === yj) continue;   // (a level edge never meets the ray: inLoops' test is false for it)
    const lo = Math.floor(Math.min(yi, yj) / row), hi = Math.floor(Math.max(yi, yj) / row), e = [xi, yi, xj, yj];
    for (let k = lo; k <= hi; k++) { let b = rows.get(k); if (!b) rows.set(k, (b = [])); b.push(e); }
  }
  return (x, y) => {
    let inside = false;
    for (const [xi, yi, xj, yj] of rows.get(Math.floor(y / row)) ?? []) if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    return inside;
  };
}
function reed(g, x, y, u, rnd, ink = null) {
  const blades = 3 + Math.floor(rnd() * 3), c = (rgb) => (ink ? ink(rgb) : rgb), base = c([96, 118, 58]), tip = c([176, 166, 102]), base2 = c([74, 96, 48]), tip2 = c([128, 96, 58]);
  g.lineCap = 'round';
  for (let i = 0; i < blades; i++) {
    const lean = (rnd() - 0.45) * u * 0.7, h = u * (0.7 + rnd() * 0.5), bx = x + (rnd() - 0.5) * u * 0.5;
    g.strokeStyle = rgba(i % 2 ? base : base2, 0.95); g.lineWidth = Math.max(0.5, u * 0.09);
    g.beginPath(); g.moveTo(bx, y); g.quadraticCurveTo?.(bx + lean * 0.3, y - h * 0.6, bx + lean, y - h); g.stroke();
    if (rnd() < 0.45) { g.fillStyle = rgba(i % 2 ? tip : tip2, 1); g.beginPath(); ellipse(g, bx + lean, y - h, u * 0.07, u * 0.16); g.fill(); }
  }
}
/**
 * Reeds and pebbles on the land's side of the coasts `loops` (map/groundblend.mjs waterLoops: world px), only where the
 * hex under them is one of `tiles` and receives; and reeds along the banks of the rivers on `tiles`.
 */
/** The box (world px) a coast's point must be in for its inland spot to fall on one of `tiles`' hexes: [x0, y0, x1, y1]. */
export function dressBox(tiles) {
  const b = [Infinity, Infinity, -Infinity, -Infinity], pad = RADIUS + SHORE_DRESS.inland + 2;
  // (the hex's own flat middle, as inverseHex reads a spot — not t.x/t.y, which a tile may carry moved)
  for (const t of tiles) { const c = project(t.q, t.r); b[0] = Math.min(b[0], c.x - pad); b[1] = Math.min(b[1], c.y - pad); b[2] = Math.max(b[2], c.x + pad); b[3] = Math.max(b[3], c.y + pad); }
  return b;
}
export function paintShoreDress(g, tiles, loops, { paints = () => true, inkAt = null } = {}) {
  if (!canPaint(g)) return 0;
  const here = new Map();
  // (a water hex's corners outside its coast are land to the eye (groundblend gives them to the land): reeds may stand there)
  for (const t of tiles) if ((receives(t) || (t.name === 'water' && !t.cloud)) && paints(t.q, t.r)) here.set(keyOf(t.q, t.r), t);
  if (!here.size) return 0;
  let n = 0;
  const onWater = loopTester(loops);
  // (fix-631b: a stretch of coast farther than a hex and the inland step from every hex of `here` lays nothing — each
  //  spot it tries lands on a hex `here` does not hold — so it is stepped over with only its carry kept; the demo's
  //  sea has a coast hundreds of hexes long and a province touches a few of them)
  const box = dressBox(here.values());
  g.save();
  // (fix-reeds: where a reed stands is the coast's own, not the walk's. The walk used to carry its step round the whole
  //  loop from the loop's first point, and that point is whichever hex first asked groundblend for the body of water —
  //  the order the provinces' grounds were baked in —, so two loads of one world put the reeds in different places.
  //  Now the step starts anew at every hex side of the coast (`span` points of the smoothed loop: groundblend's coast
  //  has 2^SHORE.rounds = 8 points to a hex corner, the same ones wherever the loop begins), from a phase seeded by
  //  that point; a spot is laid once however many loops pass it; and the pieces are laid from the top of the picture
  //  down, not in the walk's order.)
  const spots = new Map();
  for (const loop of loops ?? []) {
    let carry = 0;
    for (let j = 0; j < loop.length; j++) {
      const [ax, ay] = loop[j], [bx, by] = loop[(j + 1) % loop.length], len = Math.hypot(bx - ax, by - ay);
      if (j % SHORE_DRESS.span === 0) carry = (tileHash(Math.round(ax * 4), Math.round(ay * 4), SALT.phase) / 4294967296) * SHORE_DRESS.step;
      if (!len) continue;
      if (Math.max(ax, bx) < box[0] || Math.min(ax, bx) > box[2] || Math.max(ay, by) < box[1] || Math.min(ay, by) > box[3]) {
        carry = (carry + Math.ceil((len - carry) / SHORE_DRESS.step) * SHORE_DRESS.step) - len;
        continue;
      }
      // both normals: the land is the side whose hex receives (the loop's winding is not known here)
      const nx = -(by - ay) / len, ny = (bx - ax) / len;
      for (let s = carry; s < len; s += SHORE_DRESS.step) {
        const px = ax + (bx - ax) * (s / len), py = ay + (by - ay) * (s / len);
        for (const sg of [1, -1]) {
          const x = px + nx * sg * SHORE_DRESS.inland, y = py + ny * sg * SHORE_DRESS.inland;
          // (the land's side: outside every coast, even-odd as groundblend clips; then a land tile of this picture under it)
          if (onWater(x, y)) continue;
          const t = here.get(inverseHex(x, y));
          if (!t || t.road) break;
          const h = tileHash(Math.round(x), Math.round(y), SALT.shore), rnd = stream(h);
          if (rnd() > SHORE_DRESS.keep) break;
          // (nothing near the tile's middle: a unit or a building stands there)
          if (Math.hypot(x - t.x, (y - t.y) / 0.6) < RADIUS * 0.5) break;
          const at = `${x},${y}`;
          if (!spots.has(at)) spots.set(at, { x, y, t, rnd });
          break;
        }
      }
      carry = (carry + Math.ceil((len - carry) / SHORE_DRESS.step) * SHORE_DRESS.step) - len;
    }
  }
  for (const { x, y, t, rnd } of [...spots.values()].sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (rnd() < 0.68) { const ink = inkAt?.(t.q, t.r) ?? null; reed(g, x, y, SHORE_DRESS.reed, rnd, ink); if (rnd() < 0.6) reed(g, x + (rnd() - 0.5) * 7, y + 1.5, SHORE_DRESS.reed * 0.75, rnd, ink); }
    else for (let i = 0; i < 2; i++) stone(g, x + (rnd() - 0.5) * 4, y + (rnd() - 0.5) * 2, SHORE_DRESS.pebble, rnd);
    n++;
  }
  // river banks: reeds beside each arm of the river (middle to the edge it crosses), on both sides
  for (const t of here.values()) {
    if (!t.river) continue;
    const pts = hexPoints(t.x, t.y, 0), rnd = stream(tileHash(t.q, t.r, SALT.river)), ink = inkAt?.(t.q, t.r) ?? null;
    for (let k = 0; k < 6; k++) {
      if (!((t.river >> k) & 1)) continue;
      const [ia, ib] = ends(k), mx = (pts[ia][0] + pts[ib][0]) / 2, my = (pts[ia][1] + pts[ib][1]) / 2;
      const dx = mx - t.x, dy = my - t.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
      for (const s of [0.55, 0.85]) for (const sg of [1, -1]) {
        if (rnd() < 0.35) continue;
        reed(g, t.x + dx * s + nx * sg * RADIUS * 0.2, t.y + dy * s + ny * sg * RADIUS * 0.12, SHORE_DRESS.reed * 0.9, rnd, ink);
        n++;
      }
    }
  }
  g.restore();
  return n;
}

/**
 * The hand on one province's (or a frame's) tiles: `part` 'land' = bleed then fringe (laid before groundblend's light
 * and coasts), 'shore' = the shore's dressing (after the coasts). `opts` as map/groundblend.mjs's plus `imageAt`,
 * `drawAt`, `tileAt` and, for 'shore', `loops` (the coasts of these tiles). Returns how many pieces of each were laid.
 */
/** What has been laid since the page opened (for a check): pieces of each kind, and how many province pictures. */
export const edgeStats = { bleed: 0, fringe: 0, shore: 0, pictures: 0, ms: 0 };
export function paintEdges(g, tiles, opts = {}, part = 'land') {
  const none = { bleed: 0, fringe: 0, shore: 0 };
  if (!canPaint(g)) return none;
  const t0 = globalThis.performance?.now?.() ?? 0;
  // (inside this picture's own hexes only, so two provinces' pictures meet without a seam)
  g.save();
  g.beginPath(); for (const t of tiles) hexPoints(t.x, t.y, -0.3).forEach(([px, py], j) => (j ? g.lineTo(px, py) : g.moveTo(px, py))); g.clip();
  // 'land' before the light and the coasts (map/groundblend.mjs paintSwell, paintShores); 'shore' after the coasts
  const out = part === 'shore' ? { ...none, shore: paintShoreDress(g, tiles, opts.loops ?? [], opts) } : { ...none, bleed: paintBleed(g, tiles, opts), fringe: paintFringe(g, tiles, opts) };
  g.restore();
  edgeStats.bleed += out.bleed; edgeStats.fringe += out.fringe; edgeStats.shore += out.shore; if (part === 'land') edgeStats.pictures++;
  edgeStats.ms = Math.round((edgeStats.ms + (globalThis.performance?.now?.() ?? 0) - t0) * 10) / 10;
  return out;
}
