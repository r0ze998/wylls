// The living map's detail on the land (workstream 07, living/detail/): what lies on the ground of a tile besides its
// baked sprite. The map calls `landDetail` where it bakes a province's ground (map/sprites.mjs `landDetail`), so what
// is drawn there is part of the still ground and costs a moving frame nothing; and `landOver` where it paints a
// picture of the ground that is kept (the still layer of a resting camera, the apron of a travelling one).
//
// Why: the land's sprite is 176 px across at its largest, and a province's ground is kept at two pixels a world px.
// At the view the page opens at that bitmap is shown a little larger than it is made; at the closest view more than
// twice as large, and a meadow is one soft green with a few blurred dots. The sprite stays (it is the land's colour
// and its light); over it are laid
//
//   mottle    slow changes of tone across the whole country (a smooth noise that does not repeat within three tiles,
//             anchored to the world so it runs across tile and province edges): the land is not one flat tint a tile
//   grain     a fine tooth, one texel a pixel of the bitmap: an enlarged sprite has no pixel-sized detail of its own
//   scatter   small things that grow or lie on that kind of land — tufts, flowers, stones, bushes, dry grass, ferns,
//             mushrooms, scree, ripples — placed by Poisson-disc sampling inside each hex from a hash of the hex (so
//             a tile is the same every time it is drawn) and drawn from the back of the picture to the front
//   crops     on a tile that carries fields (map/landuse.mjs): the plants standing in their rows, the hedges in leaf
//
// in the hand of the ground art: no ink line, soft fills, light from the upper left, the colours of the ground art
// (map/relief.mjs GROUND_PALETTE). Nothing here stands for a record: these are the land's own, like the sprite's
// tufts, and say nothing about what anyone does. The scatter is left off the tiles that carry a picture of something
// that IS a record (a village, a field, a yard, a road, a river, a camp, a relic), and the crops only draw more
// finely the fields the map has already drawn there (no sheaf, no stook: those are the living map's sign for a
// village's stores, and are drawn from its record alone — living/paint.mjs).
//
// Twice, and the same both times. In the bitmap of a province (`landDetail`) the things are drawn once at the bitmap's
// own fineness: that is what a frame that keeps no picture shows, and what every view shows where the bitmap is as
// fine as the screen. Where the bitmap is shown larger than it was made (`landOver`), the same things are laid over
// it once more for the screen's own pixels, each exactly on its softer self: stamped from a sheet of their pictures
// made for that fineness, one copy a thing, into a picture that is kept (so it costs a resting frame nothing, and a
// travelling one only when its apron is made again). A thing's picture is one of VARIANTS of its kind, chosen by the
// thing's own number, so the two passes draw the same picture.
//
// The approach (the record: workstreams/07-player-experience/living-map/DETAIL.ja.md): the sprite as the colour base,
// noise blended over it and seeded scatter in depth order, as the open-source projects read for this do it
// (redblobgames/mapgen2 `noisyFill`: noise with soft-light; Azgaar/Fantasy-Map-Generator relief icons: Poisson points
// sorted by their foot, each an instance of one of a few drawn symbols; wesnoth terrain builder: a hash of the
// location chooses the variant). No code of theirs is here.
import { FLATTEN, RADIUS, hexPoints } from '../../../map.mjs';
import { L2 } from '../../map/survey.mjs';
import { GROUND_PALETTE } from '../../map/relief.mjs';
import { fieldPlan, paintMine, paintQuarry, paintTimber } from '../../map/landuse.mjs';
import { hash32, rng, noiseTile, poisson } from './noise.mjs';

/** In the key of every ground bitmap that carries this detail: change it when what is drawn changes. */
export const LAND_DETAIL_SIG = 'land-2';
/** The mottle: its tile (px, one a world px), how far its greys stand from the middle grey, how strongly it is laid. */
export const MOTTLE = Object.freeze({ size: 256, cells: 4, octaves: 3, swing: 52, alpha: 0.2 });
/** The grain: its tile (px, one a bitmap px), how far its greys stand from the middle grey, how strongly it is laid. */
export const GRAIN = Object.freeze({ size: 128, swing: 16, alpha: 0.85 });
/** Per kind of land: how far apart the scattered things are (world px), what share of the places is used, and how often each thing is chosen. */
export const SCATTER = Object.freeze({
  grassland: Object.freeze({ r: 6.4, keep: 0.72, mix: Object.freeze([['tuft', 0.56], ['flowers', 0.16], ['bush', 0.1], ['stone', 0.08], ['earth', 0.1]]) }),
  plains: Object.freeze({ r: 7.0, keep: 0.66, mix: Object.freeze([['dry', 0.58], ['stone', 0.14], ['shrub', 0.1], ['earth', 0.18]]) }),
  hills: Object.freeze({ r: 7.6, keep: 0.6, mix: Object.freeze([['tuft', 0.5], ['stone', 0.28], ['bush', 0.12], ['flowers', 0.1]]) }),
  forest: Object.freeze({ r: 7.4, keep: 0.5, mix: Object.freeze([['fern', 0.56], ['stone', 0.14], ['log', 0.08], ['mushroom', 0.08], ['tuft', 0.14]]) }),
  mountain: Object.freeze({ r: 8.4, keep: 0.42, mix: Object.freeze([['stone', 0.7], ['tuft', 0.3]]) }),
  water: Object.freeze({ r: 10.5, keep: 0.5, mix: Object.freeze([['ripple', 0.86], ['pad', 0.14]]) }),
});
/** How many pictures each kind of thing has: a thing's own number chooses one. */
export const VARIANTS = 16;
/** The kinds of thing, in the order of their rows on a sheet of pictures. */
export const KINDS = Object.freeze(['tuft', 'dry', 'fern', 'flowers', 'stone', 'bush', 'shrub', 'earth', 'log', 'mushroom', 'ripple', 'pad']);
/**
 * How far a kind's pictures reach from their foot (world px): `[left, up, right, down]`. No picture of the kind draws
 * outside it, and it is no wider than they need (a kind has VARIANTS pictures and no others: the test measures them).
 */
export const CELL = Object.freeze({
  tuft: Object.freeze([3.2, 5.2, 3.1, 1.4]),
  dry: Object.freeze([4.0, 6.7, 3.0, 1.5]),
  fern: Object.freeze([3.8, 5.9, 3.5, 1.6]),
  flowers: Object.freeze([4.6, 3.9, 4.2, 2.0]),
  stone: Object.freeze([3.9, 3.0, 5.0, 2.5]),
  bush: Object.freeze([5.0, 5.0, 6.0, 2.5]),
  shrub: Object.freeze([3.5, 3.9, 4.7, 2.0]),
  earth: Object.freeze([5.4, 2.9, 5.4, 2.9]),
  log: Object.freeze([5.1, 1.9, 6.4, 2.7]),
  mushroom: Object.freeze([4.3, 3.1, 4.3, 1.4]),
  ripple: Object.freeze([6.3, 2.1, 6.3, 2.7]),
  pad: Object.freeze([4.0, 2.3, 5.0, 2.9]),
});
/** The layers' own numbers (each layer its own stream: a later layer never moves an earlier one). */
const LAYER = Object.freeze({ place: 11, thing: 23, picture: 41, crop: 53 });
/** A hex keeps its scatter this far inside its edge (world px): the grid and a border's line stay clear. */
export const INSET = RADIUS * 0.13;
/**
 * The second pass (`landOver`): from how much larger than it was made a province's bitmap is shown (`from`; below it
 * the bitmap is as fine as the screen); while the camera travels a new sheet of pictures is made only from `travel`
 * (a zoom passes through finenesses it does not stay at); how many sheets of pictures are kept; how many tiles'
 * lists; how many tiles' crops.
 */
export const CRISP = Object.freeze({ from: 1.08, travel: 1.3, sheets: 3, tiles: 3000, crops: 24 });

const { rock: ROCK } = GROUND_PALETTE;
const COLOURS = Object.freeze({
  tuft: Object.freeze(['#547f35', '#6b9a40', '#84ad4b', '#466f2e']),
  dry: Object.freeze(['#b39f55', '#c7b366', '#9c8844', '#a9a85a']),
  fern: Object.freeze(['#2f5a2e', '#3d6e36', '#254a27', '#4c7f3e']),
  flowers: Object.freeze(['#f6f2e2', '#f3d560', '#eaa6b6', '#a9bfee', '#f1b25a']),
  /** A bush in leaf: lighter than the turf it stands on where the light falls, no darker than a wood's shade where it does not. */
  bush: Object.freeze([Object.freeze({ lit: '#8fae54', mid: '#6d9140', shade: '#527634', deep: '#40622b' }), Object.freeze({ lit: '#86a44e', mid: '#66883b', shade: '#4c6f31', deep: '#3b5c28' })]),
  shrub: Object.freeze({ lit: '#b6b36a', mid: '#8f9650', shade: '#6b783c', deep: '#566430' }),
  cap: Object.freeze(['#b5533a', '#c9a26a', '#a8643c', '#d8c9a6']),
});
const EDGE_DIRS = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]];
/** The map's own painters of the land's use besides fields (map/landuse.mjs). */
const USE_PAINT = Object.freeze({ timber: paintTimber, quarry: paintQuarry, mine: paintMine });

const spare = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : null);
/** A square of greys from `values` (0..1): `mid ± swing`, opaque. Null where no canvas can be made or read. */
function greys(size, values, swing) {
  const cv = spare(size, size), g = cv?.getContext?.('2d');
  if (!g?.createImageData) return null;
  const im = g.createImageData(size, size);
  for (let i = 0; i < values.length; i++) {
    const v = Math.max(0, Math.min(255, Math.round(128 + (values[i] - 0.5) * 2 * swing)));
    im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return cv;
}
let mottleCv, grainCv;
const mottleTile = () => (mottleCv !== undefined ? mottleCv : (mottleCv = (() => {
  // (stretched to its whole range: a few octaves of value noise keep to the middle)
  const v = noiseTile(MOTTLE.size, { cells: MOTTLE.cells, octaves: MOTTLE.octaves, from: 7001 });
  let lo = 1, hi = 0; for (const x of v) { if (x < lo) lo = x; if (x > hi) hi = x; }
  for (let i = 0; i < v.length; i++) v[i] = (v[i] - lo) / Math.max(1e-6, hi - lo);
  return greys(MOTTLE.size, v, MOTTLE.swing);
})()));
const grainTile = () => (grainCv !== undefined ? grainCv : (grainCv = (() => {
  const R = rng(9001), v = new Float32Array(GRAIN.size * GRAIN.size);
  for (let i = 0; i < v.length; i++) v[i] = (R() + R()) / 2;   // (two throws: fewer extremes than one)
  return greys(GRAIN.size, v, GRAIN.swing);
})()));

/** Whether (px, py) lies inside the convex polygon `pts` (given clockwise, as hexPoints gives a hex). */
export function inside(pts, px, py) {
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    if ((bx - ax) * (py - ay) - (by - ay) * (px - ax) < 0) return false;
  }
  return true;
}

/**
 * Whether a tile's ground takes the scatter: land or open water the viewer has painted, with nothing of its own on it.
 * `used`: the tiles that carry a picture of the land's use (fields, a yard, a quarry, a mine).
 */
export function takesScatter(t, used = null) {
  if (!t || t.cloud || !(t.lv >= L2 || t.fringe) || !SCATTER[t.name]) return false;
  if (t.site !== undefined || t.river || t.road || t.camp || t.relic || t.waystone || (t.centre && t.ring === 1)) return false;
  return !used?.has(t);
}

/**
 * What is scattered on tile `t`: `[{x, y, kind, v}]` in world px, back to front; `v` (0..VARIANTS−1) which picture of
 * its kind each is. The same list every time. `open(dq, dr)`: whether the neighbour that way is water too (a water
 * tile keeps its ripples off its coast).
 */
export function scatterOf(t, { open = () => true } = {}) {
  const S = SCATTER[t.name];
  if (!S) return [];
  const coast = t.name === 'water' && EDGE_DIRS.some(([dq, dr]) => !open(dq, dr));
  const pts = hexPoints(t.x, t.y, coast ? RADIUS * 0.46 : INSET), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const R = rng(hash32(t.q, t.r, LAYER.place));
  const found = poisson(R, { box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], r: S.r, inside: (x, y) => inside(pts, x, y), tries: 8 });
  const out = [];
  found.forEach(([x, y], i) => {
    const K = rng(hash32(t.q * 4099 + i, t.r * 6151 + i, LAYER.thing));
    if (K() > S.keep) return;
    let pick = K(), kind = S.mix[S.mix.length - 1][0];
    for (const [name, share] of S.mix) { if (pick < share) { kind = name; break; } pick -= share; }
    out.push({ x, y, kind, v: hash32(t.q + i * 31, t.r - i * 17, 5) % VARIANTS });
  });
  out.sort((a, b) => a.y - b.y || a.x - b.x);
  return out;
}

// ------------------------------------------------------------------ the things
/** A few blades standing from one foot; returns the tips of the two tallest (for what a kind sets on them). */
const blades = (g, x, y, R, cols, s, lean = 0) => {
  const n = 3 + Math.floor(R() * 3), h = (2.5 + R() * 1.7) * s, tips = [];
  g.fillStyle = 'rgba(26,44,18,.2)'; g.beginPath(); g.ellipse(x + 0.35 * s, y + 0.2 * s, 1.7 * s, 0.62 * s, 0, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < n; i++) {
    const k = n > 1 ? i / (n - 1) - 0.5 : 0, a = k * 1.5 + (R() - 0.5) * 0.3 + lean, len = h * (1 - Math.abs(k) * 0.7) * (0.8 + R() * 0.4);
    const tx = x + Math.sin(a) * len, ty = y - Math.cos(a) * len * 0.92;
    g.strokeStyle = cols[Math.floor(R() * cols.length)]; g.lineWidth = (0.5 + R() * 0.3) * s;
    g.beginPath(); g.moveTo(x + k * 1.3 * s, y); g.quadraticCurveTo(x + Math.sin(a) * len * 0.3, y - len * 0.62, tx, ty); g.stroke();
    tips.push([tx, ty, len]);
  }
  return tips.sort((a, b) => b[2] - a[2]).slice(0, 2);
};
/**
 * A rounded form lit from the upper left: light where the light falls, turning to shade toward the lower right, and
 * no dark rim on its lit side (a rim all round reads as a hole in the meadow, not as a thing standing on it).
 */
const form = (g, x, y, rx, ry, pal) => {
  const gr = g.createRadialGradient?.(x - rx * 0.36, y - ry * 0.46, rx * 0.08, x - rx * 0.3, y - ry * 0.4, rx * 1.75);
  if (gr?.addColorStop) { gr.addColorStop(0, pal.lit); gr.addColorStop(0.36, pal.mid); gr.addColorStop(0.76, pal.shade); gr.addColorStop(1, pal.deep); g.fillStyle = gr; } else g.fillStyle = pal.mid;
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
};
const shade = (g, x, y, rx, ry, a) => { g.fillStyle = `rgba(22,26,14,${a})`; g.beginPath(); g.ellipse(x, y, rx, ry, 0.2, 0, Math.PI * 2); g.fill(); };
const dab = (g, x, y, rx, ry, rot, fill) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill(); };
const STONE = Object.freeze({ lit: ROCK.top, mid: ROCK.lit, shade: ROCK.mid, deep: ROCK.shade });
const PEBBLE = Object.freeze({ lit: '#d6ccb6', mid: ROCK.top, shade: ROCK.lit, deep: ROCK.mid });

/** A clump of leaf: lobes in a low dome, the light on their crowns, leaves picked out where it falls and where it does not. */
const clump = (g, x, y, r, R, pal, lobes) => {
  shade(g, x + r * 0.45, y + r * 0.14, r * 1.25, r * 0.4, 0.17);
  for (const [dx, dy, k] of lobes) form(g, x + dx * r, y + dy * r, r * k, r * k * 0.84, pal);
  // (leaves: small lights on the side the light falls on, small darks under the crown)
  for (let i = 0; i < 5; i++) { const a = Math.PI * (0.95 + R() * 0.85), d = R() * 0.72; dab(g, x + Math.cos(a) * d * r * 0.95, y - r * 0.62 + Math.sin(a) * d * r * 0.62, r * (0.13 + R() * 0.07), r * (0.07 + R() * 0.04), -0.5, 'rgba(206,230,144,.3)'); }
  for (let i = 0; i < 4; i++) dab(g, x + (0.1 + R() * 0.75) * r, y - (0.05 + R() * 0.5) * r, r * (0.12 + R() * 0.06), r * (0.07 + R() * 0.03), 0.4, 'rgba(36,62,28,.3)');
};

const THINGS = {
  tuft: (g, x, y, R, s) => { blades(g, x, y, R, COLOURS.tuft, s); },
  dry: (g, x, y, R, s) => {
    // dry grass: its two tallest stalks carry a head, a little paler than the stalk
    for (const [tx, ty] of blades(g, x, y, R, COLOURS.dry, s * 1.05, (R() - 0.5) * 0.5)) dab(g, tx, ty, 0.34 * s, 0.6 * s, (R() - 0.5) * 0.8, '#d8c67c');
  },
  fern: (g, x, y, R, s) => { blades(g, x, y, R, COLOURS.fern, s * 1.15, (R() - 0.5) * 0.3); },
  flowers: (g, x, y, R, s) => {
    // a few blades, then the heads: three to six of one colour, a darker fleck under each, a speck in the middle of the larger ones
    blades(g, x, y, R, COLOURS.tuft, s * 0.7);
    const c = COLOURS.flowers[Math.floor(R() * COLOURS.flowers.length)], n = 3 + Math.floor(R() * 4);
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, d = (0.6 + R() * 2.2) * s, fx = x + Math.cos(a) * d, fy = y - 1.2 * s + Math.sin(a) * d * 0.6, r = (0.5 + R() * 0.32) * s;
      g.fillStyle = 'rgba(30,44,20,.3)'; g.beginPath(); g.arc(fx + 0.25 * s, fy + 0.3 * s, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = c; g.beginPath(); g.arc(fx, fy, r, 0, Math.PI * 2); g.fill();
      if (r > 0.66 * s) { g.fillStyle = 'rgba(150,104,30,.55)'; g.beginPath(); g.arc(fx, fy, r * 0.32, 0, Math.PI * 2); g.fill(); }
    }
  },
  stone: (g, x, y, R, s) => {
    const rx = (1.25 + R() * 1.25) * s, ry = rx * (0.6 + R() * 0.16);
    shade(g, x + rx * 0.45, y + ry * 0.4, rx * 1.15, ry * 0.7, 0.22);
    form(g, x, y - ry * 0.35, rx, ry, STONE);
    // (its top catches the light; its foot sits in its own dark; moss on one in three)
    dab(g, x - rx * 0.26, y - ry * 0.72, rx * 0.46, ry * 0.3, -0.3, 'rgba(236,228,208,.34)');
    g.strokeStyle = 'rgba(40,34,26,.3)'; g.lineWidth = 0.34 * s; g.beginPath(); g.ellipse(x, y - ry * 0.35, rx * 0.97, ry * 0.97, 0, 0.2, Math.PI * 0.86); g.stroke();
    if (R() < 0.34) dab(g, x + rx * 0.2, y - ry * 0.86, rx * 0.4, ry * 0.26, 0.2, 'rgba(98,136,62,.6)');
    if (R() < 0.5) { const r2 = rx * 0.55; shade(g, x - rx * 0.9 + r2 * 0.4, y + 0.5 * s, r2 * 1.1, r2 * 0.45, 0.18); form(g, x - rx * 0.9, y + 0.1 * s, r2, r2 * 0.62, PEBBLE); }
  },
  bush: (g, x, y, R, s) => {
    const r = (2.1 + R() * 1.3) * s, pal = COLOURS.bush[R() < 0.5 ? 0 : 1];
    clump(g, x, y, r, R, pal, [[-0.66, -0.36, 0.7], [0.62, -0.32, 0.68], [-0.28, -0.7, 0.74], [0.3, -0.76, 0.7], [0, -0.34, 0.8]]);
    // (one in four is in blossom)
    if (R() < 0.26) { const c = R() < 0.5 ? '#f7f1e2' : '#f0b7c4'; for (let i = 0; i < 6; i++) { const a = R() * Math.PI * 2, d = R() * 0.8; g.fillStyle = c; g.beginPath(); g.arc(x + Math.cos(a) * d * r * 0.9, y - r * 0.6 + Math.sin(a) * d * r * 0.55, 0.3 * s, 0, Math.PI * 2); g.fill(); } }
  },
  shrub: (g, x, y, R, s) => {
    // a low dry shrub of the plains: twigs, then two or three lobes of dusty leaf
    const r = (1.7 + R() * 0.9) * s;
    g.strokeStyle = 'rgba(96,78,44,.6)'; g.lineWidth = 0.3 * s;
    for (const k of [-0.7, 0.1, 0.8]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + k * r, y - r * (0.9 + R() * 0.3)); g.stroke(); }
    clump(g, x, y, r * 0.92, R, COLOURS.shrub, [[-0.55, -0.5, 0.66], [0.52, -0.56, 0.7], [0, -0.86, 0.6]]);
  },
  earth: (g, x, y, R, s) => {
    // a worn patch: the soil under the grass, soft at its rim, a few pebbles on it
    const rx = (2.2 + R() * 2.4) * s, ry = rx * 0.5, gr = g.createRadialGradient?.(x, y, rx * 0.1, x, y, rx);
    if (gr?.addColorStop) {
      gr.addColorStop(0, 'rgba(134,106,64,.3)'); gr.addColorStop(1, 'rgba(134,106,64,0)');
      g.save(); g.translate(x, y); g.scale(1, ry / rx); g.translate(-x, -y); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rx, 0, Math.PI * 2); g.fill(); g.restore();
    }
    for (let i = 0; i < 3; i++) { const px = x + (R() - 0.5) * rx * 1.1, py = y + (R() - 0.5) * ry * 0.9, pr = (0.26 + R() * 0.2) * s; dab(g, px + pr * 0.4, py + pr * 0.4, pr, pr * 0.6, 0, 'rgba(70,52,28,.26)'); dab(g, px, py, pr, pr * 0.66, 0, 'rgba(206,190,156,.8)'); }
  },
  log: (g, x, y, R, s) => {
    const len = (3.4 + R() * 2.2) * s, a = (R() - 0.5) * 0.9, dx = Math.cos(a) * len, dy = Math.sin(a) * len * 0.5;
    shade(g, x + 0.6 * s, y + 0.7 * s, len * 0.9, 0.9 * s, 0.22);
    g.strokeStyle = '#4a3622'; g.lineWidth = 1.7 * s; g.beginPath(); g.moveTo(x - dx / 2, y - dy / 2); g.lineTo(x + dx / 2, y + dy / 2); g.stroke();
    g.strokeStyle = '#7a5c3a'; g.lineWidth = 0.7 * s; g.beginPath(); g.moveTo(x - dx / 2, y - dy / 2 - 0.4 * s); g.lineTo(x + dx / 2, y + dy / 2 - 0.4 * s); g.stroke();
    g.fillStyle = '#c7a473'; g.beginPath(); g.ellipse(x + dx / 2, y + dy / 2, 0.55 * s, 0.82 * s, a, 0, Math.PI * 2); g.fill();
    // (the cut end's rings; moss on its back)
    g.strokeStyle = 'rgba(110,80,44,.6)'; g.lineWidth = 0.2 * s; g.beginPath(); g.ellipse(x + dx / 2, y + dy / 2, 0.28 * s, 0.44 * s, a, 0, Math.PI * 2); g.stroke();
    dab(g, x - dx * 0.16, y - dy * 0.16 - 0.62 * s, len * 0.16, 0.34 * s, a * 0.5, 'rgba(104,140,62,.55)');
  },
  mushroom: (g, x, y, R, s) => {
    // two to four on the wood's floor: a pale stem, a cap darker at its edge, a light on it
    const c = COLOURS.cap[Math.floor(R() * COLOURS.cap.length)], n = 2 + Math.floor(R() * 3);
    for (let i = 0; i < n; i++) {
      const mx = x + (i - (n - 1) / 2) * 1.5 * s + (R() - 0.5) * 0.6 * s, my = y + (R() - 0.5) * 0.9 * s, h = (0.9 + R() * 0.7) * s, r = (0.62 + R() * 0.4) * s;
      dab(g, mx + 0.3 * s, my + 0.1 * s, r * 0.9, r * 0.34, 0, 'rgba(18,30,14,.26)');
      g.strokeStyle = '#e9dfc6'; g.lineWidth = 0.42 * s; g.beginPath(); g.moveTo(mx, my); g.lineTo(mx, my - h); g.stroke();
      g.fillStyle = c; g.beginPath(); g.ellipse(mx, my - h, r, r * 0.62, 0, Math.PI, 0); g.fill();
      g.fillStyle = 'rgba(40,20,10,.26)'; g.beginPath(); g.ellipse(mx, my - h, r, r * 0.18, 0, 0, Math.PI * 2); g.fill();
      dab(g, mx - r * 0.34, my - h - r * 0.34, r * 0.24, r * 0.14, -0.4, 'rgba(255,244,220,.6)');
    }
  },
  ripple: (g, x, y, R, s) => {
    // two short arcs of light on the water, one under the other
    const w = (2.6 + R() * 2.6) * s;
    g.strokeStyle = 'rgba(226,244,244,.34)'; g.lineWidth = 0.55 * s;
    g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x, y - 1.1 * s, x + w, y); g.stroke();
    g.strokeStyle = 'rgba(226,244,244,.2)';
    g.beginPath(); g.moveTo(x - w * 0.55 + 1.2 * s, y + 1.6 * s); g.quadraticCurveTo(x + 1.2 * s, y + 0.8 * s, x + w * 0.55 + 1.2 * s, y + 1.6 * s); g.stroke();
  },
  pad: (g, x, y, R, s) => {
    const n = 2 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) {
      const px = x + (R() - 0.5) * 5 * s, py = y + (R() - 0.5) * 2.4 * s, r = (0.9 + R() * 0.6) * s;
      g.fillStyle = 'rgba(20,50,50,.25)'; g.beginPath(); g.ellipse(px + 0.3 * s, py + 0.3 * s, r, r * 0.55, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = i % 2 ? '#5f9a4c' : '#74ad55'; g.beginPath(); g.ellipse(px, py, r, r * 0.55, 0, 0.5, Math.PI * 2); g.fill();
      dab(g, px - r * 0.3, py - r * 0.14, r * 0.34, r * 0.14, -0.2, 'rgba(206,234,160,.4)');
      if (!i && R() < 0.4) { g.fillStyle = '#f6f0e4'; g.beginPath(); g.arc(px + r * 0.2, py - r * 0.1, 0.34 * s, 0, Math.PI * 2); g.fill(); }
    }
  },
};
/** The things too fine for a bitmap coarser than this many px a world px: left off there (the same places are kept for the rest). */
const FINE = new Set(['tuft', 'dry', 'fern', 'flowers', 'mushroom', 'ripple', 'pad', 'earth']);

/**
 * Draw picture `v` of `kind` with its foot at (x, y), through `g` whose units are world px. The same picture for the
 * same kind and number, whatever draws it: a province's bitmap, a sheet of pictures.
 */
export function paintThing(g, kind, v, x, y) {
  const paint = THINGS[kind];
  if (!paint || !g?.ellipse) return false;
  const R = rng(hash32(KINDS.indexOf(kind), v, LAYER.picture)), s = 0.9 + R() * 0.3;
  paint(g, x, y, R, s);
  return true;
}

// ------------------------------------------------------------------ a tile's list, kept
const lists = new Map();
/** A tile's scatter, kept by the hex, its kind of land and (water) which neighbours are water: `{n, xy, kind, v}`. */
function listOf(t, nameAt) {
  let mask = 0;
  if (t.name === 'water') EDGE_DIRS.forEach(([dq, dr], e) => { if (nameAt(t.q + dq, t.r + dr) === 'water') mask |= 1 << e; });
  const key = `${t.q},${t.r}|${t.name}|${mask}`;
  let hit = lists.get(key);
  if (hit) { lists.delete(key); lists.set(key, hit); return hit; }
  const list = scatterOf(t, { open: (dq, dr) => (mask >> EDGE_DIRS.findIndex(d => d[0] === dq && d[1] === dr)) & 1 });
  hit = { n: list.length, xy: new Float32Array(list.length * 2), kind: new Uint8Array(list.length), v: new Uint8Array(list.length) };
  list.forEach((it, i) => { hit.xy[i * 2] = it.x; hit.xy[i * 2 + 1] = it.y; hit.kind[i] = KINDS.indexOf(it.kind); hit.v[i] = it.v; });
  lists.set(key, hit);
  while (lists.size > CRISP.tiles) lists.delete(lists.keys().next().value);
  return hit;
}
const usedOf = use => { const used = new Set(); for (const e of use?.values?.() ?? []) for (const u of e.list ?? []) used.add(u.t); return used; };

// ------------------------------------------------------------------ fields, drawn more finely
/** How each crop of map/landuse.mjs CROPS stands in its rows: `[light, dark, dash, width]` (world px). */
const CROP_ROWS = Object.freeze([
  ['rgba(255,246,196,.55)', 'rgba(122,92,24,.42)', [0.5, 0.95], 0.85],   // ripe corn: ears, close together
  ['rgba(216,242,150,.6)', 'rgba(38,72,22,.45)', [0.02, 1.75], 1.05],    // greens: round heads
  ['rgba(226,186,134,.42)', 'rgba(66,42,20,.4)', [1.5, 1.1], 0.55],      // ploughed: the ridge of each furrow
  ['rgba(255,250,214,.5)', 'rgba(130,108,52,.4)', [0.5, 1.2], 0.8],      // straw
  ['rgba(250,232,150,.5)', 'rgba(118,90,22,.42)', [0.6, 0.8], 0.85],     // barley
  ['rgba(196,232,132,.55)', 'rgba(34,66,20,.45)', [0.02, 1.5], 0.95],    // young greens
]);
/** How much of a field's detail shows at this distance from its tile's middle (in hex radii, the ground's own flattening undone): the field melts into the grass round it. */
export const fieldFade = d => Math.max(0, Math.min(1, (0.8 - d) / 0.36));
/**
 * The plants of a tile of fields (centre x, y; the tile's `seed` of map/landuse.mjs), through `g` in world px: in each
 * parcel five rows between its furrows, light where the plant stands and dark beside it; the hedges in leaf.
 */
export function paintCrops(g, x, y, seed, alpha = 1) {
  if (!g?.setLineDash || !g.createLinearGradient) return 0;
  const { at, parcels, W, cols, rows, D } = fieldPlan(x, y, seed), R = rng(hash32(seed, 0, LAYER.crop));
  const far = (px, py) => Math.hypot(px - x, (py - y) / FLATTEN) / RADIUS;
  /** A stroke from a to b whose colour fades with the field. */
  const run = (a, b, rgb, peak, dx = 0, dy = 0) => {
    const gr = g.createLinearGradient(a[0], a[1], b[0], b[1]);
    let any = false;
    for (let i = 0; i <= 4; i++) { const k = i / 4, f = fieldFade(far(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)); if (f > 0) any = true; gr.addColorStop(k, rgb.replace(/[\d.]+\)$/, `${(peak * f * alpha).toFixed(3)})`)); }
    if (!any) return 0;
    g.strokeStyle = gr; g.beginPath(); g.moveTo(a[0] + dx, a[1] + dy); g.lineTo(b[0] + dx, b[1] + dy); g.stroke();
    return 1;
  };
  const peakOf = rgb => Number(/([\d.]+)\)$/.exec(rgb)?.[1] ?? 1);
  let drawn = 0;
  g.save();
  g.lineCap = 'round';
  for (const p of parcels) {
    const [light, dark, dash, lw] = CROP_ROWS[p.crop] ?? CROP_ROWS[0];
    g.setLineDash(dash); g.lineWidth = lw;
    for (let k = 0; k < 5; k++) {
      const fx = p.x0 + (W * (k + 0.5)) / 5, a = at(fx, p.y0 + 0.6), b = at(fx, p.y1 - 0.6);
      g.lineDashOffset = R() * (dash[0] + dash[1]);
      drawn += run(a, b, dark, peakOf(dark), 0.3, 0.34);
      drawn += run(a, b, light, peakOf(light));
    }
  }
  // the hedges between the parcels: a row of small crowns, lit from the upper left
  g.setLineDash([0.02, 2.05]); g.lineWidth = 1.15; g.lineDashOffset = 0;
  const hedge = (a, b) => { drawn += run(a, b, 'rgba(34,58,26,.5)', 0.5, 0.3, 0.3); drawn += run(a, b, 'rgba(166,200,96,.62)', 0.62, -0.26, -0.36); };
  for (let a = -cols / 2; a <= cols / 2; a += 2) hedge(at(a * W, -rows * D), at(a * W, rows * D));
  hedge(at((-cols / 2) * W, 0), at((cols / 2) * W, 0));
  g.setLineDash([]);
  g.restore();
  return drawn;
}

// ------------------------------------------------------------------ the first pass: in a province's bitmap
/**
 * Lay the detail on the ground of `tiles` (the map's tile objects: `{q, r, x, y, name, lv, fringe, …}`), through `g`
 * whose units are world px. `use`: the land use of the picture (Map of province → `{list: [{t, kind, seed}]}`),
 * `muted(t)`: the tile is surveyed but out of sight (its detail is quieter), `nameAt(q, r)`: the kind of land of a hex.
 * Context-tolerant: with no gradients, no image data or no transform to read, less or nothing is drawn; nothing throws.
 */
export function landDetail(g, tiles, { use = null, muted = () => false, nameAt = () => null } = {}) {
  if (!g?.save || !tiles?.length) return 0;
  const m = g.getTransform?.(), res = m && Number.isFinite(m.a) ? Math.hypot(m.a, m.b) : 0;
  if (!(res > 0)) return 0;
  const land = tiles.filter(t => t && !t.cloud && (t.lv >= L2 || t.fringe) && SCATTER[t.name] && t.name !== 'water');
  // ---- mottle and grain: over the land's own hexes only (a blend lays its colour on bare pixels too)
  if (land.length && g.createPattern && g.clip) {
    g.save();
    g.beginPath();
    for (const t of land) { hexPoints(t.x, t.y, 0).forEach(([px, py], j) => (j ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); }
    g.clip();
    const xs = land.map(t => t.x), ys = land.map(t => t.y), x0 = Math.min(...xs) - RADIUS, y0 = Math.min(...ys) - RADIUS, w = Math.max(...xs) - x0 + RADIUS, h = Math.max(...ys) - y0 + RADIUS;
    try {
      const mt = mottleTile(), mp = mt ? g.createPattern(mt, 'repeat') : null;
      if (mp) { g.globalCompositeOperation = 'overlay'; g.globalAlpha = MOTTLE.alpha; g.fillStyle = mp; g.fillRect(x0, y0, w, h); }
      // (the grain is a pixel's own: finer than a pixel of the bitmap it would be lost, and it is left off a coarse one)
      const gt = res >= 1.5 ? grainTile() : null, gp = gt ? g.createPattern(gt, 'repeat') : null;
      if (gp?.setTransform && typeof DOMMatrix !== 'undefined') {
        gp.setTransform(new DOMMatrix().scale(1 / res));
        g.globalCompositeOperation = 'soft-light'; g.globalAlpha = GRAIN.alpha; g.fillStyle = gp; g.fillRect(x0, y0, w, h);
      }
    } catch { /* a context without patterns or blends: the land as it was */ }
    g.restore();
  }
  if (res < 0.9 || !g.ellipse) return 0;
  // ---- the fields' plants, and what lies on a yard, a quarry and a mine, where the bitmap is fine enough for them
  const own = new Set(tiles);
  if (res >= 1.5) for (const e of use?.values?.() ?? []) for (const u of e.list ?? []) {
    if (!own.has(u.t)) continue;
    if (u.kind === 'field') paintCrops(g, u.t.x, u.t.y, u.seed, muted(u.t) ? 0.5 : 1);
    else if (WORKS[u.kind]) { g.save(); g.lineCap = 'round'; if (muted(u.t)) g.globalAlpha = 0.55; WORKS[u.kind](g, u.t.x, u.t.y); g.restore(); }
  }
  // ---- scatter: every tile's own things, the whole picture from back to front
  const used = usedOf(use), all = [];
  for (const t of tiles) {
    if (!takesScatter(t, used)) continue;
    const L = listOf(t, nameAt), quiet = muted(t);
    for (let i = 0; i < L.n; i++) {
      const kind = KINDS[L.kind[i]];
      if (res < 1.5 && FINE.has(kind)) continue;
      all.push({ x: L.xy[i * 2], y: L.xy[i * 2 + 1], kind, v: L.v[i], quiet });
    }
  }
  all.sort((a, b) => a.y - b.y || a.x - b.x);
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const it of all) {
    g.globalAlpha = it.quiet ? 0.45 : 1;
    paintThing(g, it.kind, it.v, it.x, it.y);
  }
  g.restore();
  return all.length;
}

// ------------------------------------------------------------------ the second pass: for the screen's own pixels
const sheets = new Map();
/**
 * The sheet of pictures for `res` px a world px: every kind a row, every variant a cell, each drawn once at that
 * fineness: `{cv, rows: [{y, w, h, fx, fy}]}` (`fx`, `fy`: where a thing's foot lies in its cell), or null where no
 * spare canvas can be made. The last few are kept.
 */
export function sheetFor(res) {
  const key = Math.round(res * 64);
  const had = sheets.get(key);
  if (had !== undefined) { sheets.delete(key); sheets.set(key, had); return had; }
  const rows = [];
  let y = 0, wide = 0;
  for (const kind of KINDS) {
    const [l, u, r, d] = CELL[kind], w = Math.ceil((l + r) * res) + 2, h = Math.ceil((u + d) * res) + 2;
    rows.push({ y, w, h, fx: 1 + l * res, fy: 1 + u * res });
    y += h; wide = Math.max(wide, w * VARIANTS);
  }
  const cv = wide > 0 && y > 0 && wide * y < 6_000_000 ? spare(wide, y) : null, g = cv?.getContext?.('2d');
  let sheet = null;
  if (g?.ellipse && g.clip) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    KINDS.forEach((kind, k) => {
      const row = rows[k];
      for (let v = 0; v < VARIANTS; v++) {
        g.save();
        g.beginPath(); g.rect(v * row.w, row.y, row.w, row.h); g.clip();
        g.setTransform(res, 0, 0, res, v * row.w + row.fx, row.y + row.fy);
        paintThing(g, kind, v, 0, 0);
        g.restore();
      }
    });
    sheet = { cv, rows, res };
  }
  sheets.set(key, sheet);
  while (sheets.size > CRISP.sheets) sheets.delete(sheets.keys().next().value);
  return sheet;
}

/**
 * Lay the scatter and the crops once more for the screen's own pixels, over a picture of the ground that is kept:
 * `ctx` carries the picture's world transform (device px a world px, no turn), `made` is how many px a world px the
 * provinces' bitmaps under it were made at. Where those are as fine as the picture, nothing is drawn: they are the
 * picture. `passing`: the camera is on its way. The other options as `landDetail`'s. Returns how many things were laid.
 *
 * Only on land in the viewer's sight. In a province's bitmap the survey lies over the detail (land out of sight is
 * muted, the survey's rim fades into the chart); what is laid here lies over the survey, so it is left off that land,
 * which keeps its softer, quieter self.
 */
export function landOver(ctx, tiles, { made = 2, use = null, nameAt = () => null, passing = false } = {}) {
  if (!ctx?.drawImage || !ctx.getTransform || !tiles?.length) return 0;
  const m = ctx.getTransform(), res = m.a;
  if (!(res > 0) || Math.abs(m.b) > 1e-9 || Math.abs(m.c) > 1e-9 || Math.abs(m.d - res) > 1e-6) return 0;
  if (!(res > made * CRISP.from)) return 0;
  // (a camera on its way: a pan keeps its fineness, and the sheet made for the resting picture serves it; a zoom passes
  // through finenesses it does not stay at, and a sheet is made for one of those only where the bitmap shows much softer)
  if (passing && res <= made * CRISP.travel && !sheets.get(Math.round(res * 64))) return 0;
  const W = ctx.canvas?.width ?? 0, H = ctx.canvas?.height ?? 0;
  if (!(W > 0 && H > 0)) return 0;
  // (the part of the world this picture shows, a tile's reach wider)
  const x0 = -m.e / res - RADIUS, y0 = -m.f / res - RADIUS, x1 = (W - m.e) / res + RADIUS, y1 = (H - m.f) / res + RADIUS;
  const seen = tiles.filter(t => t && !t.cloud && t.lv > L2 && t.x > x0 && t.x < x1 && t.y > y0 && t.y < y1);
  if (!seen.length) return 0;
  let laid = 0;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // ---- the land's use: a tile's own picture of it, made once for this fineness (the fields' plants; a yard, a
  // quarry and a mine as the map paints them, and what a nearer look expects of each)
  const own = new Set(seen);
  for (const e of use?.values?.() ?? []) for (const u of e.list ?? []) {
    if (!own.has(u.t)) continue;
    const c = useTile(u.t, u.kind, u.seed, res);
    if (c) { ctx.drawImage(c.cv, Math.round((u.t.x + c.x) * res + m.e) - 1, Math.round((u.t.y + c.y) * res + m.f) - 1); laid++; }
  }
  // ---- the scatter: one copy a thing from the sheet, pixel for pixel, the rows of tiles from the back to the front
  const sheet = sheetFor(res);
  if (sheet) {
    const used = usedOf(use);
    seen.sort((a, b) => a.y - b.y || a.x - b.x);
    for (const t of seen) {
      if (!takesScatter(t, used)) continue;
      const L = listOf(t, nameAt);
      for (let i = 0; i < L.n; i++) {
        const row = sheet.rows[L.kind[i]];
        ctx.drawImage(sheet.cv, L.v[i] * row.w, row.y, row.w, row.h, Math.round(L.xy[i * 2] * res + m.e - row.fx), Math.round(L.xy[i * 2 + 1] * res + m.f - row.fy), row.w, row.h);
      }
      laid += L.n;
    }
  }
  ctx.restore();
  return laid;
}

const useTiles = new Map();
/** A hex's box about its middle (world px): `[left, top, right, bottom]`. */
const HEX_BOX = (() => { const p = hexPoints(0, 0, 0), xs = p.map(q => q[0]), ys = p.map(q => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; })();
/**
 * What a nearer look expects of a yard, a quarry and a mine (map/landuse.mjs paints each about the tile's middle at
 * fixed world sizes; these lie on those pictures): small still things, no people and no light.
 */
const WORKS = {
  timber: (g, x, y) => {
    // sawdust under the sawhorse, bark on the stacked logs, the saw's cut in the log on the horse
    for (let i = 0; i < 9; i++) { const R = rng(hash32(i, 3, LAYER.crop)); dab(g, x + 9 + R() * 10, y + 3 + R() * 3, 0.5, 0.3, 0, 'rgba(236,214,160,.7)'); }
    g.strokeStyle = 'rgba(46,30,14,.5)'; g.lineWidth = 0.3;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i; j++) { const lx = x - 8 + j * 6 + i * 3, ly = y + 2 - i * 4.2; g.beginPath(); g.ellipse(lx, ly, 0.9, 0.6, 0, 0, Math.PI * 2); g.stroke(); }
    g.strokeStyle = '#8a6a44'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(x + 9, y - 4.6); g.lineTo(x + 19, y - 4.6); g.stroke();
    g.strokeStyle = 'rgba(236,214,160,.8)'; g.lineWidth = 0.3; g.beginPath(); g.moveTo(x + 14, y - 5.2); g.lineTo(x + 14, y - 4); g.stroke();
  },
  quarry: (g, x, y) => {
    // the joints of the cut faces, a light on each step's edge, chips at the foot
    g.strokeStyle = 'rgba(96,84,60,.42)'; g.lineWidth = 0.3;
    for (const [dx, dy, w, h] of [[-16, -6, 30, 7], [-13, 1, 26, 6], [-9, 7, 20, 5]]) {
      for (let k = 1; k < Math.round(w / 5); k++) { const px = x + dx + k * 5 + (k % 2 ? 0.8 : -0.6); g.beginPath(); g.moveTo(px, y + dy - 2 * ((px - x - dx) / w) + 0.6); g.lineTo(px, y + dy + h - 2 * ((px - x - dx) / w) - 1.8); g.stroke(); }
      g.strokeStyle = 'rgba(255,250,234,.7)'; g.beginPath(); g.moveTo(x + dx + 0.4, y + dy + 0.5); g.lineTo(x + dx + w - 0.4, y + dy - 1.5); g.stroke();
      g.strokeStyle = 'rgba(96,84,60,.42)';
    }
    for (let i = 0; i < 7; i++) { const R = rng(hash32(i, 5, LAYER.crop)); dab(g, x - 12 + R() * 22, y + 13 + R() * 2.4, 0.6 + R() * 0.5, 0.4, R(), 'rgba(232,224,204,.85)'); }
  },
  mine: (g, x, y) => {
    // the sleepers of the rail, the planks of the frame, ore in the cart and beside it, a pick against the frame
    g.strokeStyle = 'rgba(52,40,24,.7)'; g.lineWidth = 0.5;
    for (let k = 0; k < 6; k++) { const t = k / 5.4, px = x - 4 + t * 20, py = y + 4.4 + t * 5; g.beginPath(); g.moveTo(px - 0.5, py - 0.4); g.lineTo(px + 0.5, py + 2.4); g.stroke(); }
    g.strokeStyle = 'rgba(92,64,34,.6)'; g.lineWidth = 0.3;
    for (const px of [-10.6, -9.4, -0.6, 0.6]) { g.beginPath(); g.moveTo(x + px, y + 3); g.lineTo(x + px, y - 5.6); g.stroke(); }
    for (const [dx, dy] of [[7.4, 2.2], [9, 1.6], [10.6, 2.3], [13.6, 7.6], [15, 8.4]]) { dab(g, x + dx, y + dy, 0.9, 0.6, 0.3, '#7e8c94'); dab(g, x + dx - 0.25, y + dy - 0.2, 0.3, 0.2, 0, 'rgba(226,236,240,.8)'); }
    g.strokeStyle = '#6a4c2c'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(x - 12.4, y + 3.4); g.lineTo(x - 13.4, y - 3.4); g.stroke();
    g.strokeStyle = '#8f9aa0'; g.lineWidth = 0.55; g.beginPath(); g.moveTo(x - 15, y - 2.6); g.quadraticCurveTo(x - 13.4, y - 4.6, x - 11.8, y - 2.8); g.stroke();
  },
};
/**
 * One tile's land use as a bitmap for `res` px a world px: `{cv, x, y}` (its corner from the tile's middle, world px;
 * the bitmap has a pixel of margin), or null for a kind that has none. Fields: their plants (the fields themselves
 * stay the bitmap's under it: their rim melts into the grass, and painted twice it would melt twice). A yard, a
 * quarry, a mine: the map's own picture once more, pixel for pixel on its softer self, and what lies on it. The last
 * few are kept.
 */
function useTile(t, kind, seed, res) {
  const key = `${t.q},${t.r}|${kind}|${seed}|${Math.round(res * 64)}`;
  const had = useTiles.get(key);
  if (had !== undefined) { useTiles.delete(key); useTiles.set(key, had); return had; }
  const paint = kind === 'field' ? null : USE_PAINT[kind];
  let out = null;
  if (kind === 'field' || paint) {
    const [l, u, r, d] = HEX_BOX, cv = spare(Math.ceil((r - l) * res) + 2, Math.ceil((d - u) * res) + 2), g = cv?.getContext?.('2d');
    if (g?.setLineDash && g.ellipse) {
      g.setTransform(res, 0, 0, res, 1 - (t.x + l) * res, 1 - (t.y + u) * res);
      g.lineCap = 'round';
      if (paint) { paint(g, t.x, t.y, seed); WORKS[kind]?.(g, t.x, t.y); } else paintCrops(g, t.x, t.y, seed);
      out = { cv, x: l, y: u };
    }
  }
  useTiles.set(key, out);
  while (useTiles.size > CRISP.crops) useTiles.delete(useTiles.keys().next().value);
  return out;
}
