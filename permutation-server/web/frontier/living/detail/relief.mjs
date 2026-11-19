// The living map's detail on the relief (workstream 07, living/detail/): how finely a mountain and a tree are drawn.
//
// The relief painter (map/relief.mjs) lays every form as a wash inside its own silhouette: a peak is a lit face and a
// shaded face that turn into one another, a fir three or four smooth skirts, a crown a few smooth rounds. That is the
// hand of the ground art, and from the view the page opens at it reads as land. Nearer, a peak is four hundred pixels
// high and has nothing in it but two soft tones; a crown is a few balloons. Here each piece is given what a nearer
// look expects, by how large it is on the bitmap it is drawn into (px for one hex radius of the piece's own scale):
//
//   a peak    from 60 px   ledges across each face (a dark line under a light one), facets that catch the light or
//                          hold the shade, the crest picked out along the ridge, the snow's edge drawn sharp
//             from 110 px  more ledges and facets, snow lying in patches below the snow line
//   a massif  from 60 px   tufts and stones on its apron and among its foothills (the land's own pictures:
//                          living/detail/ground.mjs paintThing)
//   a fir     from 44 px   boughs in each tier, light on the side the light falls on and dark on the other
//             from 70 px   needles hanging from every tier's hem, so no tier ends in a smooth line
//   a crown   from 44 px   leaves: small lights where the light falls, small darks under each round
//             from 70 px   rounds of leaf on the crown's rim, so its outline is not a few circles
//
// Still no ink line and no hard black: fills and thin strokes in the piece's own colours, light from the upper left.
// Nothing here stands for a record; a mountain and a wood are the land's.
//
// Each painter draws from a stream of numbers of its own (never the piece's: a finer picture does not move the coarser
// one), started from a number the piece gives it, so a picture is the same every time it is made.
// The approach (the record: workstreams/07-player-experience/living-map/DETAIL.ja.md): as for the buildings — detail
// by size on screen, one stream a piece, tone before line — after the open-source projects read for this
// (Azgaar/Fantasy-Map-Generator and redblobgames/mapgen4 draw relief as lit and shaded faces of one form; Widelands'
// and Wesnoth's terrain art breaks a tree's outline with leaf, not with a line). No code or art of theirs is here.
import { RADIUS } from '../../../map.mjs';
import { hash32, rng } from './noise.mjs';
import { paintThing } from './ground.mjs';

/** From how many px of a piece's `u` on its bitmap each step of detail is drawn. */
export const RELIEF_FINE = Object.freeze({ facets: 60, strata: 110, boughs: 44, needles: 70 });
/** How many px of a massif's `u` one world px is (a mountain is drawn 1.06 hex radii to its `u`: map/sprites.mjs RELIEF_SCALE). */
const WORLD = RADIUS * 1.06;

const lerp = (a, b, k) => a + (b - a) * k;
const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
/** The point `k` (0..1) of the way along a polyline. */
function along(pts, k) {
  const n = pts.length - 1, f = Math.max(0, Math.min(1, k)) * n, i = Math.min(n - 1, Math.floor(f)), t = f - i;
  return mix(pts[i], pts[i + 1], t);
}
/** A colour of the relief's palettes ('#rrggbb' or 'rgb(r,g,b)') at alpha `a`. */
export function tint(colour, a) {
  const m = /^#([0-9a-f]{6})$/i.exec(colour), n = m ? parseInt(m[1], 16) : null;
  const c = n !== null ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : (/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(colour) ?? []).slice(1).map(Number);
  return c.length === 3 ? `rgba(${c.join(',')},${a})` : `rgba(90,110,70,${a})`;
}
const poly = (g, pts, fill) => { g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.fillStyle = fill; g.fill(); };
const line = (g, pts, stroke, lw) => { g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); };

// ------------------------------------------------------------------ a peak
function peak(g, { u, w, h, sx, L, Rr, ridge, snow, n }) {
  if (!(u >= RELIEF_FINE.facets) || !g?.ellipse) return;
  const R = rng(hash32(n, 0, 71)), fine = u >= RELIEF_FINE.strata, lw = Math.max(0.5, 0.0055 * u);
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  // ---- spurs: lesser ridges that leave the main one and run down a face, as a mountain's do. On the lit face each
  // has the light along it and throws its shade toward the main ridge; on the shaded face each is a dark line with a
  // little light caught on the side that looks up the mountain. They follow the form, so the face reads as rock that
  // stands out and falls back. (Lines across the face at even heights were tried first: over the rock's own lines
  // down the face they read as courses of masonry.)
  const spur = (lit, k0) => {
    const A = lit ? L : Rr, side = lit ? -1 : 1, k = k0 + (R() - 0.5) * 0.08, k2 = Math.min(0.97, k + 0.3 + R() * 0.24);
    const a = along(ridge, k), b = mix(along(A, k2), along(ridge, k2), 0.2 + R() * 0.3), m = mix(a, b, 0.42 + R() * 0.16);
    m[0] += side * (0.02 + R() * 0.035) * w;
    const off = (0.05 + R() * 0.05) * w;
    // (the wedge on the side toward the main ridge: shade on the lit face, caught light on the shaded one)
    poly(g, [a, m, b, [b[0] - side * off * 0.7, b[1] + off * 0.12], [m[0] - side * off, m[1] + off * 0.28]], lit ? 'rgba(46,36,28,.24)' : 'rgba(214,222,236,.12)');
    line(g, [a, m, b], lit ? 'rgba(255,246,226,.22)' : 'rgba(16,14,12,.24)', lw * 1.25);
  };
  // (a tall peak has more of them than a low spur of the massif: tone before line, and no face full of lines)
  const tall = h >= 0.7 * u;
  for (const k of fine && tall ? [0.2, 0.42, 0.63] : [0.3, 0.57]) spur(true, k);
  for (const k of fine && tall ? [0.26, 0.5] : [0.4]) spur(false, k);
  // ---- facets: planes of the rock running down the slope; on the lit face most catch the light, on the shaded most
  // hold the shade
  for (let i = 0, m = fine ? 12 : 6; i < m; i++) {
    const lit = i % 2 === 0, A = lit ? L : ridge, B = lit ? ridge : Rr;
    const k = 0.14 + R() * 0.7, p = mix(along(A, k), along(B, k), 0.12 + R() * 0.76);
    const len = (0.07 + R() * 0.1) * h, wide = (0.03 + R() * 0.05) * w * (R() < 0.5 ? -1 : 1), lean = ((p[0] - sx) / Math.max(1e-6, h)) * 0.5;
    const light = R() < (lit ? 0.62 : 0.3);
    poly(g, [p, [p[0] + wide, p[1] + len * 0.45], [p[0] + lean * len, p[1] + len]], light ? (lit ? 'rgba(255,246,226,.15)' : 'rgba(214,222,236,.1)') : (lit ? 'rgba(52,42,32,.12)' : 'rgba(22,18,16,.16)'));
  }
  // ---- scree: where the rock has come down, paler fans at the foot of the lit face
  if (fine) for (let i = 0; i < 2; i++) {
    const k = 0.74 + R() * 0.12, p = mix(along(L, k), along(ridge, k), 0.25 + R() * 0.5), s = (0.07 + R() * 0.05) * w;
    poly(g, [p, [p[0] - s, p[1] + s * 1.7], [p[0] + s * 0.9, p[1] + s * 1.8]], 'rgba(222,210,188,.16)');
  }
  // ---- the crest: the ridge's own edge, lit on the one side and dark on the other, fading down the mountain
  const crest = []; for (let i = 0; i <= 8; i++) crest.push(along(ridge, 0.01 + (i / 8) * 0.7));
  const off = Math.max(0.6, 0.006 * u);
  for (let i = 0; i < crest.length - 1; i++) {
    const a = crest[i], b = crest[i + 1], f = 1 - i / (crest.length - 1);
    line(g, [[a[0] - off, a[1]], [b[0] - off, b[1]]], `rgba(255,248,232,${(0.42 * f).toFixed(3)})`, lw * 1.3);
    line(g, [[a[0] + off, a[1] + off * 0.3], [b[0] + off, b[1] + off * 0.3]], `rgba(26,22,18,${(0.26 * f).toFixed(3)})`, lw * 1.2);
  }
  // ---- the snow: its edge drawn sharp over the wash's soft one (its two fields, as the wash laid them)
  if (snow) {
    poly(g, snow.shaded, 'rgba(198,208,220,.42)');
    poly(g, snow.lit, 'rgba(252,253,253,.56)');
  }
  g.restore();
}

// ------------------------------------------------------------------ a massif
function mountain(g, { x, y, u, v }) {
  if (!(u >= RELIEF_FINE.facets) || !g?.ellipse) return;
  const R = rng(hash32(v, 5, 73)), k = u / WORLD, things = [];
  // tufts, stones and a few flowers on its apron and among its foothills, as on the land round it
  for (let i = 0; i < 18; i++) {
    const fx = -0.92 + R() * 1.84, fy = 0.25 + R() * 0.25 - Math.abs(fx) * 0.07, pick = R();
    things.push([x + fx * u, y + fy * u, pick < 0.56 ? 'tuft' : pick < 0.86 ? 'stone' : 'flowers', Math.floor(R() * 16)]);
  }
  things.sort((a, b) => a[1] - b[1]);
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const [px, py, kind, pic] of things) { g.save(); g.translate(px, py); g.scale(k, k); paintThing(g, kind, pic, 0, 0); g.restore(); }
  g.restore();
}

// ------------------------------------------------------------------ a fir's tier
function fir(g, { u, x, ty, yb, ww, c, i, tiers, v }) {
  if (!(u >= RELIEF_FINE.boughs)) return;
  const R = rng(hash32(v, i, 79)), H = yb - ty, lw = Math.max(0.6, 0.012 * u);
  g.save();
  g.lineCap = 'round';
  // boughs: from the stem down and outward, one under the other; the lower tiers are wider and have more
  const n = 3 + (tiers - 1 - i);
  for (let j = 0; j < n; j++) for (const side of [-1, 1]) {
    const f = (j + 0.6 + (R() - 0.5) * 0.4) / (n + 0.4);
    const x1 = x + side * ww * f * 0.9, y1 = yb - 0.012 * u + (1 - f) * 0.02 * u, x0 = x + side * ww * f * 0.22, y0 = ty + H * (0.2 + f * 0.42);
    g.strokeStyle = side < 0 ? tint(c.lit, 0.36) : tint(c.deep, 0.36); g.lineWidth = lw * (0.8 + R() * 0.5);
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + side * ww * 0.04, (y0 + y1) / 2 - H * 0.04, x1, y1); g.stroke();
  }
  // the hem: needles hanging from it
  if (u >= RELIEF_FINE.needles) {
    const m = Math.max(5, Math.round((ww * 2) / Math.max(3.2, 0.045 * u)));
    for (let j = 0; j < m; j++) {
      const f = -0.92 + (1.84 * (j + 0.5 + (R() - 0.5) * 0.5)) / m, hx = x + f * ww, hy = yb + (1 - f * f) * 0.026 * u;
      const tw = Math.max(1.2, 0.02 * u) * (0.7 + R() * 0.6), th = Math.max(1.6, 0.034 * u) * (0.7 + R() * 0.6);
      g.fillStyle = f < -0.15 ? c.mid : f < 0.35 ? c.shade : c.deep;
      g.beginPath(); g.moveTo(hx - tw, hy - th * 0.3); g.lineTo(hx + tw, hy - th * 0.3); g.lineTo(hx + (R() - 0.5) * tw, hy + th); g.closePath(); g.fill();
    }
  }
  g.restore();
}

// ------------------------------------------------------------------ a crown
function leaf(g, { u, x, cy, r, lobes, c, v }) {
  if (!(u >= RELIEF_FINE.boughs) || !g?.ellipse) return;
  const R = rng(hash32(v, 7, 83)), fine = u >= RELIEF_FINE.needles, lw = Math.max(0.7, 0.011 * u);
  g.save();
  g.lineCap = 'round';
  // clumps of leaf: small soft rounds laid over each lobe and out to its rim, each lit from the upper left as the lobe
  // is and soft at its own edge, so a crown is a mass of leaf and its outline is not a few circles. (Flat discs on
  // the rim were tried first: beside the lobes' turning light they sat on the crown like warts.)
  if (fine && g.createRadialGradient) for (const [dx, dy, s] of lobes) {
    const lx = x + dx * r, ly = cy + dy * r, lr = s * r;
    for (let j = 0; j < 7; j++) {
      const a = (j / 7) * Math.PI * 2 + R() * 0.8, d = (0.34 + R() * 0.56) * lr, bx = lx + Math.cos(a) * d, by = ly + Math.sin(a) * d, br = lr * (0.26 + R() * 0.12);
      if (Math.abs(bx - x) + br > 0.292 * u) continue;   // (inside the piece's bitmap)
      const gr = g.createRadialGradient(bx - br * 0.38, by - br * 0.42, br * 0.06, bx, by, br);
      gr.addColorStop(0, tint(c.lit, 0.9)); gr.addColorStop(0.5, tint(c.mid, 0.8)); gr.addColorStop(0.86, tint(c.shade, 0.5)); gr.addColorStop(1, tint(c.shade, 0));
      g.fillStyle = gr; g.beginPath(); g.arc(bx, by, br, 0, Math.PI * 2); g.fill();
    }
  }
  // leaves: scallops of light along the upper left of each clump, of dark along its lower right
  for (const [dx, dy, s] of lobes) {
    const lx = x + dx * r, ly = cy + dy * r, lr = s * r, n = fine ? 4 : 2;
    g.lineWidth = lw;
    for (let j = 0; j < n; j++) {
      const a = Math.PI * (0.95 + R() * 0.8), d = (0.1 + R() * 0.6) * lr, rr = lr * (0.2 + R() * 0.12), a0 = Math.PI * (1.02 + R() * 0.16);
      g.strokeStyle = 'rgba(206,232,146,.34)'; g.beginPath(); g.arc(lx + Math.cos(a) * d, ly + Math.sin(a) * d, rr, a0, a0 + Math.PI * 0.62); g.stroke();
    }
    for (let j = 0; j < n - 1; j++) {
      const a = Math.PI * (-0.05 + R() * 0.6), d = (0.25 + R() * 0.5) * lr, rr = lr * (0.2 + R() * 0.12), a0 = Math.PI * (0.06 + R() * 0.16);
      g.strokeStyle = 'rgba(22,44,22,.3)'; g.beginPath(); g.arc(lx + Math.cos(a) * d, ly + Math.sin(a) * d, rr, a0, a0 + Math.PI * 0.6); g.stroke();
    }
  }
  g.restore();
}

/** The set of painters the relief painter calls (map/relief.mjs `setReliefDetail`). */
export const RELIEF_DETAIL = Object.freeze({ peak, mountain, fir, leaf });
