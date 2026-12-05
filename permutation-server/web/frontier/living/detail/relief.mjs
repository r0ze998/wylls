// The living map's detail on the relief (workstream 07, living/detail/): how finely a mountain and a tree are drawn.
//
// The relief painter (map/relief.mjs) lays every form as a wash inside its own silhouette: a peak is a lit face and a
// shaded face that turn into one another, a fir three or four smooth skirts, a crown a few smooth rounds. That is the
// hand of the ground art, and from the view the page opens at it reads as land. Nearer, a peak is four hundred pixels
// high and has nothing in it but two soft tones; a crown is a few balloons. Here each piece is given what a nearer
// look expects, by how large it is on the bitmap it is drawn into (px for one hex radius of the piece's own scale):
//
//   a peak    from 60 px   buttresses: lesser ridges that leave the main one and run down a face, each two planes that
//                          meet (the one in the light, the other in its shade); the crest's own two planes along the
//                          ridge; the snow's edge drawn sharp
//             from 110 px  more buttresses, broad patches of tone on each face, scree at the foot of the lit one
//   a massif  from 60 px   tufts and stones on its apron and among its foothills (the land's own pictures:
//                          living/detail/ground.mjs paintThing)
//   a fir     from 44 px   needles: short strokes that follow the boughs, light on the side the light falls on and dark
//                          on the other
//             from 70 px   needles hanging from every tier's hem, so no tier ends in a smooth line
//   a crown   from 44 px   leaf in the light on each round's upper left, leaf in the shade on its lower right
//             from 70 px   rounds of leaf on the crown's rim, so its outline is not a few circles; flecks of leaf
//
// Tone, not line. Everything on a peak, a massif and a crown is a plane or a soft patch that fades at its own edge, in
// the piece's own colours, lit from the upper left: a plane that ends where it meets another gives the eye an edge
// without a stroke. A fir's needles are the one stroke here, each a short dab of tone along its bough. (Strokes
// were drawn first — lines down the spurs, arcs round the leaves, boughs from stem to hem — and the independent check
// read them as scratches on the rock, as a crown that had lost its roundness, as firs folded flat.)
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
/** A fill that is `rgb` at alpha `a` at `p0` and nothing at `p1` (a plane that fades away from an edge). */
const fade = (g, p0, p1, rgb, a) => {
  const gr = g.createLinearGradient?.(p0[0], p0[1], p1[0], p1[1]);
  if (!gr?.addColorStop) return `rgba(${rgb},${(a * 0.5).toFixed(3)})`;
  gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
  return gr;
};
/** A soft round patch of `rgb`, alpha `a` at its middle and nothing at its rim (an ellipse `rx` by `ry`). */
const patch = (g, x, y, rx, ry, rgb, a) => {
  const gr = g.createRadialGradient?.(0, 0, 0, 0, 0, 1);
  if (!gr?.addColorStop) return;
  gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.save(); g.translate(x, y); g.scale(rx, ry); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
};
/** The tones of the rock's planes (rgb): light caught on the lit face and on the shaded one, shade on each. */
const PLANE = Object.freeze({ light: '255,246,226', cool: '214,222,236', shade: '46,36,28', dark: '14,12,10', scree: '222,210,188' });

// ------------------------------------------------------------------ a peak
function peak(g, { u, w, h, sx, L, Rr, ridge, snow, n }) {
  if (!(u >= RELIEF_FINE.facets) || !g?.ellipse) return;
  const R = rng(hash32(n, 0, 71)), fine = u >= RELIEF_FINE.strata;
  g.save();
  // ---- broad patches of tone on each face: the rock is not one wash from summit to foot
  if (fine) for (let i = 0; i < 5; i++) {
    const lit = i % 2 === 0, A = lit ? L : ridge, B = lit ? ridge : Rr, k = 0.24 + R() * 0.56, p = mix(along(A, k), along(B, k), 0.25 + R() * 0.5);
    const light = R() < (lit ? 0.6 : 0.35);
    patch(g, p[0], p[1], (0.1 + R() * 0.08) * w, (0.1 + R() * 0.1) * h, light ? (lit ? PLANE.light : PLANE.cool) : (lit ? PLANE.shade : PLANE.dark), light ? 0.13 : 0.15);
  }
  // ---- buttresses: lesser ridges that leave the main one and run down a face, as a mountain's do. Each is two
  // planes that meet along it: on the lit face the one that looks away from the main ridge holds the light and the one
  // that looks toward it lies in the buttress's own shade; on the shaded face the other way about, and fainter. A
  // plane is strongest along the buttress and fades away from it, so the only edge is where the two meet.
  // (Lines across the face at even heights were tried first: over the rock's own lines down the face they read as
  // courses of masonry. Then a thin wedge and a line down each spur: scratches.)
  const buttress = (lit, k0) => {
    const A = lit ? L : Rr, side = lit ? -1 : 1, k = k0 + (R() - 0.5) * 0.08, k2 = Math.min(0.97, k + 0.3 + R() * 0.24);
    const a = along(ridge, k), b = mix(along(A, k2), along(ridge, k2), 0.2 + R() * 0.3), m = mix(a, b, 0.42 + R() * 0.16);
    m[0] += side * (0.02 + R() * 0.035) * w;
    // (toward the main ridge: `−side`. A plane is widest at the buttress's bend and runs out to nothing at both its
    // ends: where it stopped at its full width its end was an edge of its own, a slab laid on the rock)
    const inn = (0.12 + R() * 0.07) * w, out = (0.08 + R() * 0.05) * w;
    const far = (p, d, s) => [p[0] + d * s, p[1] + Math.abs(s) * 0.22];
    // (no stronger than the hills' own soft shading beside the mountain: an edge harder than anything round it is a
    // thing of another kind)
    poly(g, [a, m, b, far(mix(m, b, 0.35), -side, inn)], fade(g, m, far(m, -side, inn), lit ? PLANE.shade : PLANE.cool, lit ? 0.26 : 0.12));
    poly(g, [a, m, b, far(mix(m, b, 0.3), side, out)], fade(g, m, far(m, side, out), lit ? PLANE.light : PLANE.dark, lit ? 0.18 : 0.18));
  };
  // (a tall peak has more of them than a low spur of the massif, and no face is full of them)
  const tall = h >= 0.7 * u;
  for (const k of fine && tall ? [0.2, 0.42, 0.63] : [0.3, 0.57]) buttress(true, k);
  for (const k of fine && tall ? [0.26, 0.5] : [0.4]) buttress(false, k);
  // ---- scree: where the rock has come down, paler fans at the foot of the lit face, gone at their top
  if (fine) for (let i = 0; i < 2; i++) {
    const k = 0.74 + R() * 0.12, p = mix(along(L, k), along(ridge, k), 0.25 + R() * 0.5), s = (0.07 + R() * 0.05) * w;
    poly(g, [p, [p[0] - s, p[1] + s * 1.7], [p[0] + s * 0.9, p[1] + s * 1.8]], fade(g, [p[0], p[1] + s * 1.8], p, PLANE.scree, 0.24));
  }
  // ---- the crest: the main ridge's own two planes, the one in the light and the one that falls away from it, each
  // strongest at the ridge and gone a little way off it, fading down the mountain
  const crest = []; for (let i = 0; i <= 8; i++) crest.push(along(ridge, 0.01 + (i / 8) * 0.72));
  const reach = Math.max(2, 0.05 * w);
  for (let i = 0; i < crest.length - 1; i++) {
    const a = crest[i], b = crest[i + 1], f = 1 - i / (crest.length - 1), mid = mix(a, b, 0.5);
    poly(g, [a, b, [b[0] - reach, b[1] + reach * 0.2], [a[0] - reach, a[1] + reach * 0.2]], fade(g, mid, [mid[0] - reach, mid[1] + reach * 0.2], PLANE.light, 0.28 * f));
    poly(g, [a, b, [b[0] + reach * 1.3, b[1] + reach * 0.3], [a[0] + reach * 1.3, a[1] + reach * 0.3]], fade(g, mid, [mid[0] + reach * 1.3, mid[1] + reach * 0.3], PLANE.dark, 0.22 * f));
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
    const pic = Math.floor(R() * 16);
    things.push([x + fx * u, y + fy * u, pick < 0.6 ? 'tuft' : pick < 0.9 ? 'stone' : pic % 2 ? 'buttercup' : 'daisy', pic]);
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
  const R = rng(hash32(v, i, 79)), H = yb - ty, lw = Math.max(0.6, 0.011 * u);
  g.save();
  g.lineCap = 'round';
  // needles: short strokes that follow the boughs (from the stem down and outward), scattered over the tier — light
  // where the light falls, dark on the side turned from it, few where the tier turns. The tier keeps its roundness:
  // its own wash turns from light to shade under them. (Boughs drawn whole, from stem to hem on both sides, were
  // tried first: ribs of an umbrella, and the tier lay flat.)
  const n = Math.round((7 + (tiers - 1 - i) * 3) * (u >= RELIEF_FINE.needles ? 1.3 : 1));
  for (let j = 0; j < n; j++) {
    const f = -0.86 + R() * 1.72, t = 0.3 + R() * 0.52, hw = ww * Math.pow(t, 1.6);
    const px = x + f * hw, py = ty + H * t, dx = px - x, dy = py - ty, d = Math.hypot(dx, dy) || 1, len = (0.1 + R() * 0.1) * H;
    // (the further round to the right, the deeper the shade; the middle band is left almost bare)
    g.strokeStyle = f < -0.2 ? tint(c.lit, 0.24 + R() * 0.2) : f < 0.25 ? tint(c.shade, 0.2) : tint(c.deep, 0.26 + R() * 0.2);
    g.lineWidth = lw * (0.8 + R() * 0.6);
    g.beginPath(); g.moveTo(px, py); g.lineTo(px + (dx / d) * len, py + (dy / d) * len + len * 0.12); g.stroke();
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
// (`half`: how far from x the crown's picture may reach, in units of u — the relief's own tree is kept in a bitmap
// 0.3 to either side; a crown of another kind says its own: living/detail/flora.mjs)
function leaf(g, { u, x, cy, r, lobes, c, v, half = 0.292 }) {
  if (!(u >= RELIEF_FINE.boughs) || !g?.ellipse) return;
  const R = rng(hash32(v, 7, 83)), fine = u >= RELIEF_FINE.needles;
  if (!g.createRadialGradient) return;
  g.save();
  /** A soft round of one colour, strongest at its middle (a little toward the light) and gone at its rim. */
  const soft = (bx, by, br, colour, a) => {
    const gr = g.createRadialGradient(bx - br * 0.2, by - br * 0.24, br * 0.05, bx, by, br);
    gr.addColorStop(0, tint(colour, a)); gr.addColorStop(0.55, tint(colour, a * 0.62)); gr.addColorStop(1, tint(colour, 0));
    g.fillStyle = gr; g.beginPath(); g.arc(bx, by, br, 0, Math.PI * 2); g.fill();
  };
  // where the whole crown's light and shade lie: its rounds lie about (x, cy)
  const reach = Math.max(...lobes.map(([dx, dy, s]) => Math.hypot(dx, dy) + s)) * r;
  // ---- the rim: rounds of leaf on the outside of each round, so the crown's outline is not a few circles. Each is of
  // the tone the crown has there — light toward the upper left, shade toward the lower right — and soft at its own
  // edge: it is the crown going on, not a thing set on it. (Flat discs were tried first: warts. Then many small lit
  // rounds all over each lobe, each with its own arc of light: every one caught the light as if it were alone, and
  // the crown lost its roundness.)
  if (fine) for (const [dx, dy, s] of lobes) {
    const lx = x + dx * r, ly = cy + dy * r, lr = s * r, away = Math.atan2(dy, dx || 1e-6);
    for (let j = 0; j < 3; j++) {
      const a = away + (j - 1) * 0.9 + (R() - 0.5) * 0.5, d = lr * (0.86 + R() * 0.12), bx = lx + Math.cos(a) * d, by = ly + Math.sin(a) * d, br = lr * (0.2 + R() * 0.08);
      if (Math.abs(bx - x) + br > half * u) continue;   // (inside the piece's bitmap)
      // (only on the crown's own outline: a round of leaf on a round's rim inside the crown was a scallop across
      // it, and rows of them made the crown a head of lettuce)
      if (lobes.some(([ox, oy, os]) => (ox !== dx || oy !== dy) && Math.hypot(bx - (x + ox * r), by - (cy + oy * r)) < os * r * 0.94)) continue;
      // (how far round from the light this round lies: −1 full in it, 1 turned from it)
      const turn = ((bx - x) * 0.7 + (by - cy) * 0.7) / Math.max(1e-6, reach);
      soft(bx, by, br, turn < -0.25 ? c.lit : turn < 0.3 ? c.mid : c.shade, 0.9);
    }
  }
  // ---- leaf in the light, leaf in the shade: a few soft patches on each round, light on its upper left and dark on
  // its lower right, so a round is a mass of leaf and still one round
  for (const [dx, dy, s] of lobes) {
    const lx = x + dx * r, ly = cy + dy * r, lr = s * r;
    // (few and large: one mass of leaf in the light and one in the shade to a round; many small ones were scales)
    for (let j = 0, m = fine ? 2 : 1; j < m; j++) {
      const a = Math.PI * (1.05 + R() * 0.55), d = (0.2 + R() * 0.4) * lr;
      soft(lx + Math.cos(a) * d, ly + Math.sin(a) * d, lr * (0.3 + R() * 0.14), c.lit, 0.26 + R() * 0.12);
    }
    { const a = Math.PI * (0.1 + R() * 0.4), d = (0.3 + R() * 0.36) * lr; soft(lx + Math.cos(a) * d, ly + Math.sin(a) * d, lr * (0.3 + R() * 0.14), c.deep, 0.2 + R() * 0.1); }
  }
  // ---- flecks: single leaves that catch the light on the side it falls on, and a few lost in the shade on the other
  // (each on a round of the crown, on the side of it the fleck's own light or shade lies: laid about the crown's
  // middle by the crown's whole reach, the flecks of a crown that is a column stood in the air beside it)
  if (fine && g.ellipse) for (let j = 0; j < 12; j++) {
    const lit = j < 8, a = lit ? Math.PI * (0.95 + R() * 0.7) : Math.PI * (-0.05 + R() * 0.5), [dx, dy, s] = lobes[Math.floor(R() * lobes.length)], d = (0.15 + R() * 0.62) * s * r;
    const fx = x + dx * r + Math.cos(a) * d, fy = cy + dy * r + Math.sin(a) * d * 0.9, fr = Math.max(0.8, 0.012 * u) * (0.8 + R() * 0.6);
    g.fillStyle = lit ? 'rgba(214,236,156,.3)' : 'rgba(18,40,20,.26)';
    g.beginPath(); g.ellipse(fx, fy, fr * 1.5, fr * 0.8, -0.5 + R() * 0.4, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

/**
 * The set of painters the relief painter calls (map/relief.mjs `setReliefDetail`). `grain(u)`: whether the relief
 * painter draws its own thin lines down the faces of a peak of that size — not where this detail lays the rock's
 * planes (lines across planes are scratches); a peak too small for the planes keeps them.
 */
export const RELIEF_DETAIL = Object.freeze({ peak, mountain, fir, leaf, grain: u => !(u >= RELIEF_FINE.facets) });
