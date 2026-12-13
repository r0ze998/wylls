// The surround (owner r0ze 2026-12-10 10:51, infinite-map Option A): the world has no outer edge. There used to be a
// parchment sheet with a deckled edge, a double ruled neatline and a compass rose, lying on a dark wooden table
// (map/table.mjs before); past the sheet's edge the world simply stopped. Now an endless SEA lies round the playable
// land, as far as the camera can go, painted from the world position alone.
//
//   the sea      uncharted sea (infinite-zoomout 2026-12-13: the chart's own unseen water, not deep blue — SURROUND)
//                whose tone wanders slowly with the place (three octaves of value noise over the world),
//                lighter shallows along the open land's coast (by hex steps from the nearest OPEN tile:
//                map/cloudsea.mjs seaField — the rings that are open are public, the chart shows them), and the chart's
//                paper under the open land itself (what shows through any seam of the land, as the sheet did)
//   the swell    small engraved wave marks in the chart's ink, a few to a patch of open water, seeded by place, only where they are a
//                few pixels long or more
//
// VISUAL ONLY: nothing here reads a province, a record, the survey or the fog. The same world position gives the same
// colour on every screen and after every reload (no clock, nothing random), so what lies beyond the playable rings can
// say nothing about unseen land. No clouds (owner r0ze 2026-11-25: cloudsea.mjs SEA_DRAWN = false).
//
// Painted once into square pieces of the world (cloudsea.mjs PIECE device px a side, at one of its finenesses) and
// kept under the same pixel budget as the cloud sea's pieces (SEA_PIXELS, up to SEA_PIXELS_MAX for one whole
// picture); a picture copies the pieces it needs. Without a canvas (tests) the painter returns quietly; the colour
// field is pure.
import { PIECE, SEA_PIXELS, SEA_PIXELS_MAX, seaField, seaResFar } from './cloudsea.mjs';
import { CHART } from './chart.mjs';
import { FLATTEN, RADIUS } from '../../map.mjs';

/**
 * The sea's colours: the open sea, the sea along a coast, the paper under the land, and the swell's two strokes.
 * (infinite-zoomout, owner r0ze 2026-12-13 08:04 + Grok 09:05: "the unseen chart / sea must continue as the same world
 * out to the edges of the viewport, not end as a pale blob") The endless sea is UNCHARTED sea: it is drawn the way the
 * chart draws water nobody has seen (map/chart.mjs CHART.paper itself (manager 10:20 / r0ze 10:38: the
 * unseen core land and the surround are ONE material — the same paper tone; what tells the sea is its ink: the chart's
 * waves in sepia), with the chart's hex LATTICE carried on), so the open land's unseen paper and the sea past it are one chart to the
 * edges of the screen. (Was deep blue water, #675: the unseen land and its sea band then read as a pale island.) Sea
 * that is SEEN is still painted water (map/tilewater.mjs); this is only the sea nobody has seen, which is all of it here.
 */
export const SURROUND = Object.freeze({ deep: Object.freeze([219, 207, 176]), shallow: Object.freeze([222, 210, 178]), paper: CHART.paperRgb, swell: 'rgba(248,240,218,0.34)', trough: 'rgba(92,76,46,0.24)' });
/**
 * Hex steps from the open land: paper below `paper`, shallows to `deep`, deep water past it. Between `paper` and `coast`
 * the paper thins into the water; (infinite-zoomout, owner r0ze 2026-12-13) that thinning is `coast` − `paper` wide and
 * WANDERS with the place (`wander` hex steps either way, the swell's own tone): the paper's edge round the land is soft
 * and irregular, not the open land's hex-stepped outline in a line. (Was 0.42 → 0.62, a line on the land's last hexes.)
 */
export const SURROUND_STEPS = Object.freeze({ paper: 0.42, coast: 1.35, wander: 0.35, deep: 3.4 });
/**
 * (infinite-zoomout) The chart's hex lattice goes on over the uncharted sea, fainter than on the open land
 * (map/chart.mjs CHART.line), so the board itself has no edge: `alpha` of the chart's line, drawn once the hexes are
 * `minPx` device px across. It is the world's grid (every tile's hex is where the world puts it) and says nothing else.
 */
export const LATTICE = Object.freeze({ ink: '110,94,60', alpha: 0.26, minPx: 7 });
/** A piece's colour is worked out on a grid of GRID cells a side and smoothed up to the piece. */
const GRID = 32;
/** The swell's marks: one cell of the world this many world px a side holds at most one; the share that do. */
export const SWELL = Object.freeze({ cell: 74, share: 0.42, minPx: 3 });
/** Pieces newly painted in one call at most (the rest are the flat stand-in until the next frame). */
export const SURROUND_BAKES = 6;
/** The pieces are made this much coarser than the screen (the sea is soft; a quarter of the pixels). */
export const SURROUND_SOFT = 0.5;

const hash = (a, b = 0, c = 0) => { let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const smooth = t => t * t * (3 - 2 * t);
const step = (a, b, x) => (x <= a ? 0 : x >= b ? 1 : smooth((x - a) / (b - a)));
function noise(x, y, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0);
  const a = hash(x0, y0, seed), b = hash(x0 + 1, y0, seed), c = hash(x0, y0 + 1, seed), d = hash(x0 + 1, y0 + 1, seed);
  return (a + (b - a) * fx + (c - a + (d - c - b + a) * fx) * fy) * 2 - 1;
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** The slow wander of the water's tone at a world point, about −1..1 (world position alone). */
export function swellTone(x, y) {
  return noise(x / 2300, y / 1700, 71) * 0.55 + noise(x / 760, y / 590, 72) * 0.3 + noise(x / 210, y / 170, 73) * 0.15;
}

/**
 * The surround's colour `[r, g, b]` (0..255, not rounded) at world point (x, y) of a world whose sea name is `rings`
 * (cloudsea.mjs seaExtent: the open rings' count, or a sparse world's name). `field` may be given (seaField(rings)).
 */
export function surroundAt(x, y, rings, field = seaField(rings)) {
  const s = field.depth(x, y), n = swellTone(x, y);
  if (s <= SURROUND_STEPS.paper) return [...SURROUND.paper];
  const water = mix(SURROUND.shallow, SURROUND.deep, step(SURROUND_STEPS.coast, SURROUND_STEPS.deep, s + n * 0.7));
  const k = 1 + n * 0.05;
  const c = [water[0] * k, water[1] * k, water[2] * k];
  // (the paper thins out over a wandering width: never under the open land itself, `paper` steps and in)
  const e = s + (n * 1.4 + noise(x / 330, y / 260, 74) * 0.6) * SURROUND_STEPS.wander * Math.min(1, (s - SURROUND_STEPS.paper) * 4);
  return e < SURROUND_STEPS.coast ? mix(SURROUND.paper, c, step(SURROUND_STEPS.paper, SURROUND_STEPS.coast, e)) : c;
}

const spare = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : null);

/**
 * The swell marks of the world square [x0, x0 + side) × [y0, y0 + side), from the place alone: `[{x, y, w, turn}]`
 * (world px; `w` a mark's half width). Only on open water (`steps` hex steps or more from the land).
 */
export function swellMarks(x0, y0, side, rings, field = seaField(rings), steps = 1.6) {
  const C = SWELL.cell, out = [];
  for (let j = Math.floor(y0 / C); j * C < y0 + side; j++) for (let i = Math.floor(x0 / C); i * C < x0 + side; i++) {
    if (hash(i, j, 81) >= SWELL.share) continue;
    const x = (i + 0.15 + hash(i, j, 82) * 0.7) * C, y = (j + 0.15 + hash(i, j, 83) * 0.7) * C;
    if (field.depth(x, y) < steps) continue;
    out.push({ x, y, w: 7 + hash(i, j, 84) * 9, turn: (hash(i, j, 85) - 0.5) * 0.3 });
  }
  return out;
}

/**
 * The kept pieces of the surround. `paint(g, {view, size, ratio, rings})` lays the surround over the whole of `g`
 * (`view` its flat view, `size` its box in CSS px, `ratio` device px per CSS px; leaves the transform at device px).
 * Returns `{pending}`: pieces not made yet in this call (shown as their flat stand-in; the caller paints again).
 */
export class Surround {
  constructor() { this.pieces = new Map(); this.pixels = 0; this.pass = 0; }

  /** The square piece (i, j) at fineness `res` of a world named `rings`, made now when `make`. */
  piece(i, j, res, rings, make) {
    const key = `${rings}|${res}|${i}|${j}`;
    const have = this.pieces.get(key);
    if (have) { this.pieces.delete(key); this.pieces.set(key, have); have.pass = this.pass; return have; }
    if (!make) return null;
    const side = PIECE / res, x0 = i * side, y0 = j * side;
    const cv = spare(PIECE, PIECE), g = cv?.getContext?.('2d', { alpha: false });
    const small = spare(GRID + 1, GRID + 1), sg = small?.getContext?.('2d');
    if (!g?.drawImage || !sg?.createImageData) return null;
    const field = seaField(rings), img = sg.createImageData(GRID + 1, GRID + 1), d = img?.data;
    const cell = PIECE / GRID;
    if (d) {
      for (let b = 0, k = 0; b <= GRID; b++) for (let a = 0; a <= GRID; a++, k += 4) {
        const c = surroundAt(x0 + (a * side) / GRID, y0 + (b * side) / GRID, rings, field);
        d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
      }
      sg.putImageData(img, 0, 0);
      // (grid vertex a at the piece's px a · PIECE / GRID: the next piece samples the same vertex on its own edge, so
      // two pieces meet without a seam)
      g.imageSmoothingEnabled = true;
      g.drawImage(small, 0, 0, GRID + 1, GRID + 1, -cell / 2, -cell / 2, PIECE + cell, PIECE + cell);
    } else {
      // (a context with no pixel access: the piece is its middle's colour)
      g.fillStyle = `rgb(${surroundAt(x0 + side / 2, y0 + side / 2, rings, field).map(Math.round).join(',')})`;
      g.fillRect(0, 0, PIECE, PIECE);
    }
    // the lattice: three edges of every hex (its neighbours draw the other three), one path for the piece
    const hexPx = Math.sqrt(3) * RADIUS * res;
    if (hexPx >= LATTICE.minPx) {
      const R = RADIUS, F = FLATTEN, W = Math.sqrt(3) * R, rowH = 1.5 * R * F;
      const r0 = Math.floor(y0 / rowH) - 1, r1 = Math.ceil((y0 + side) / rowH) + 1;
      g.beginPath();
      for (let r = r0; r <= r1; r++) {
        const cy = r * rowH, off = (r * W) / 2, q0 = Math.floor((x0 - off) / W) - 1, q1 = Math.ceil((x0 + side - off) / W) + 1;
        for (let q = q0; q <= q1; q++) {
          const cx = q * W + off, px = (cx - x0) * res, py = (cy - y0) * res, hw = (W / 2) * res, hh = R * F * res;
          // top, upper right, lower right corners → bottom: the edges top→upper-right→lower-right→bottom
          g.moveTo(px, py - hh); g.lineTo(px + hw, py - hh / 2); g.lineTo(px + hw, py + hh / 2); g.lineTo(px, py + hh);
        }
      }
      g.lineWidth = 0.8; g.strokeStyle = `rgba(${LATTICE.ink},${LATTICE.alpha})`; g.lineJoin = 'round';
      g.stroke();
    }
    // the swell: a mark is the chart's own wave (map/chart.mjs water glyph: a rise and a fall) in its sepia ink, over a
    // faint paper-light crest; marks of the neighbouring cells reach in
    if (16 * res >= SWELL.minPx) {
      const pad = 24, lw = Math.max(0.8, 1.1 * res * 2);
      g.lineCap = 'round';
      for (const m of swellMarks(x0 - pad, y0 - pad, side + pad * 2, rings, field)) {
        if (m.w * res < SWELL.minPx) continue;
        const px = (m.x - x0) * res, py = (m.y - y0) * res, w = m.w * res, h = w * 0.36;
        const wave = (dy) => { g.beginPath(); g.moveTo(-w, dy); g.quadraticCurveTo(-w / 2, -h + dy, 0, dy); g.quadraticCurveTo(w / 2, h * 0.85 + dy, w, dy); g.stroke(); };
        g.save(); g.translate(px, py); g.rotate(m.turn);
        g.lineWidth = lw; g.strokeStyle = SURROUND.swell; wave(-lw * 0.8);
        g.strokeStyle = SURROUND.trough; wave(0);
        g.restore();
      }
    }
    const v = { cv, x0, y0, side, px: PIECE * PIECE, pass: this.pass };
    this.pieces.set(key, v); this.pixels += v.px;
    // the budget: the pieces used longest ago go first; none of this picture's or the last one's while under the cap
    for (const [k, o] of this.pieces) {
      if (this.pixels <= SEA_PIXELS || this.pieces.size <= 1) break;
      if (o.pass >= this.pass - 1 && this.pixels <= SEA_PIXELS_MAX) break;
      if (k === key) continue;
      this.pieces.delete(k); this.pixels -= o.px;
    }
    return v;
  }

  paint(g, { view, size, ratio = 1, rings = 1, bakes = SURROUND_BAKES } = {}) {
    if (!g?.fillRect) return { pending: 0 };
    this.pass++;
    const z = view.zoom * ratio, W = size.width * ratio, H = size.height * ratio;
    g.setTransform(1, 0, 0, 1, 0, 0);
    // (the flat stand-in under everything: the deep water's tone)
    g.fillStyle = `rgb(${SURROUND.deep.join(',')})`;
    g.fillRect(0, 0, W, H);
    // (no canvas to make a piece on at all — a test, a worker without one —: the stand-in is the whole surround)
    if (!g.drawImage || !(z > 0) || (typeof OffscreenCanvas === 'undefined' && typeof document === 'undefined')) return { pending: 0 };
    const res = seaResFar(z * SURROUND_SOFT), side = PIECE / res;
    const wx0 = view.x - size.width / 2 / view.zoom, wy0 = view.y - size.height / 2 / view.zoom;
    const wx1 = view.x + size.width / 2 / view.zoom, wy1 = view.y + size.height / 2 / view.zoom;
    const i0 = Math.floor(wx0 / side), i1 = Math.floor(wx1 / side), j0 = Math.floor(wy0 / side), j1 = Math.floor(wy1 / side);
    // (a picture that would need far more pieces than the budget holds keeps the flat stand-in: never a storm of them)
    if ((i1 - i0 + 1) * (j1 - j0 + 1) * PIECE * PIECE > SEA_PIXELS_MAX) return { pending: 0 };
    let pending = 0;
    g.imageSmoothingEnabled = true;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const had = this.pieces.has(`${rings}|${res}|${i}|${j}`), p = this.piece(i, j, res, rings, bakes > 0);
      if (!p) { pending++; continue; }
      if (!had) bakes--;
      const dx = (p.x0 - view.x) * z + W / 2, dy = (p.y0 - view.y) * z + H / 2, s = p.side * z;
      // (whole device px at both ends: two pieces meet without a hairline)
      const ax = Math.floor(dx), ay = Math.floor(dy);
      g.drawImage(p.cv, ax, ay, Math.ceil(dx + s) - ax, Math.ceil(dy + s) - ay);
    }
    return { pending };
  }
}

/** The one surround of the page (its pieces are kept across pictures). */
export const surround = new Surround();

/** Lay the surround over all of `g` (see Surround.paint). */
export function paintSurround(g, opts) { return surround.paint(g, opts); }
