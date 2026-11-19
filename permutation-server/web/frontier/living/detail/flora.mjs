// The living map's flora (workstream 07, living/detail/): more kinds of what grows and stands on the land.
//
// The owner's words (2026-11-19): "アイテムも、増やして欲しい。城や森とか街とかなど civ7 参考にして増やして" — more
// kinds of thing on the map: castles, woods, towns. This file is the woods and the open country.
//
// What the map had: a wood of two kinds of tree (a fir and a round crown, three pictures of each), a mountain, and on
// open land nothing that stands. So every wood was the same wood, and a meadow, a plain and a hill were ground with
// small marks on it (the third check of the photographs: "open ground is emptier than before").
// What is here:
//
//   kinds of tree      spruce, pine, juniper (conifers); oak, beech, birch, poplar, willow, thorn, a flat-crowned
//                      tree of the dry plain (broadleaf); a sapling; a dead trunk
//   kinds of bush      a thicket, gorse in flower, the dry scrub of the plain
//   kinds of rock      a crag (grey on the hills, sandstone on the plain), a boulder
//   on the water       reeds at a shore
//
//   a wood             its trees keep their places and their class (`map/relief.mjs woodOf`: a conifer stays a
//                      conifer, a crown a crown): only which conifer and which crown is said here, by the stand the
//                      wood belongs to (a slow noise across the country: spruce and fir, pine and birch, oak, beech,
//                      a birch grove), with willows where it meets water and a thicket where it meets open land
//   open land          a tree or two, a thicket, a crag: few, and only on a tile that carries nothing else; never
//                      in the tile's middle (a host stands there) nor on the lanes from the middle to its edges
//                      (an army walks them), tall things behind the middle or well to its side
//
// Nothing here stands for a record. A tree, a bush, a rock and reeds are the land's own; none is a thing somebody
// made, cut, stored or left (no stump, no stack, no standing stone, no ruin: those would claim work, a store or a
// site the records do not hold). The terrain a tile is stays readable: a wood is a tile full of trees under its own
// shade, open land has two or three at most.
//
// Every picture is drawn as the relief's own are (map/relief.mjs: no outline, forms that turn from light on the upper
// left to shade on the lower right) and finished by the relief's detail (living/detail/relief.mjs: leaf masses and
// needles by the size on screen). Each is the same every time: its numbers come from its kind and its variant.
// The approach (the record: workstreams/07-player-experience/living-map/ITEMS.ja.md): species as parameters of two
// forms (a crown of rounds, a conifer of tiers), a table of stands by a slow noise, kinds chosen by a hash of the
// place — after the open-source projects read for this. No code or art of theirs is here.
import { FLATTEN, RADIUS } from '../../../map.mjs';
import { L2 } from '../../map/survey.mjs';
import { GROUND_PALETTE } from '../../map/relief.mjs';
import { hash32, rng } from './noise.mjs';
import { RELIEF_DETAIL, tint } from './relief.mjs';
import { slowAt, takesScatter } from './ground.mjs';

/** In the far bitmaps' keys and (through the land's own signature) the ground's: change it when what stands changes. */
export const FLORA_SIG = 'flora-1';
/** How many pictures each kind has. */
export const FLORA_VARIANTS = 4;

const { fir: FIR, leaf: LEAF, rock: ROCK, turf: TURF } = GROUND_PALETTE;
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const tone = (hex, d) => `rgb(${rgb(hex).map((v, i) => Math.max(0, Math.min(255, Math.round(v + d[i])))).join(',')})`;
const shift = (pal, d) => Object.freeze(Object.fromEntries(Object.entries(pal).map(([k, v]) => [k, tone(v, d)])));
const lerp = (a, b, k) => a + (b - a) * k;

/** The barks. */
const BARK = Object.freeze({
  brown: Object.freeze({ lit: '#6f5a3c', shade: '#3f3020' }),
  red: Object.freeze({ lit: '#99694a', shade: '#583726' }),
  white: Object.freeze({ lit: '#ece8dc', shade: '#aaa598' }),
  grey: Object.freeze({ lit: '#8b8375', shade: '#4f483f' }),
});
/** The greens: the relief's two (the ground art's own), each kind a step off them. */
const GREEN = Object.freeze({
  spruce: shift(FIR, [-9, -3, 9]),
  juniper: shift(FIR, [-4, 2, 4]),
  pine: shift(FIR, [12, 10, -6]),
  oak: shift(LEAF, [-18, -12, -8]),
  beech: shift(LEAF, [2, 4, -4]),
  birch: shift(LEAF, [24, 20, -10]),
  poplar: shift(LEAF, [-10, -2, 6]),
  willow: shift(LEAF, [6, 12, 16]),
  thorn: shift(LEAF, [-26, -18, -12]),
  umbrella: shift(LEAF, [4, -6, -22]),
  thicket: shift(LEAF, [-12, -8, -6]),
  gorse: shift(FIR, [10, 12, -8]),
  scrub: Object.freeze({ lit: '#a39a66', mid: '#878053', shade: '#6c6642', deep: '#565134' }),
});
const STONE = Object.freeze({ top: ROCK.top, lit: ROCK.lit, mid: '#857c6b', shade: ROCK.mid, deep: ROCK.shade });
const SANDSTONE = Object.freeze({ top: '#cdbf96', lit: '#b4a57c', mid: '#9b8c66', shade: '#7e7051', deep: '#5e533c' });

// ------------------------------------------------------------------ the forms
const poly = (g, pts, fill) => { g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.fillStyle = fill; g.fill(); };
const grade = (g, x0, y0, x1, y1, stops) => {
  const gr = g.createLinearGradient?.(x0, y0, x1, y1);
  if (!gr?.addColorStop) return stops[Math.floor(stops.length / 2)][1];
  for (const [k, c] of stops) gr.addColorStop(k, c);
  return gr;
};
/** The dark where a thing meets the ground: a soft flat round about its foot. */
function foot(g, x, y, u, r = 0.2, a = 0.42) {
  if (!g.ellipse || !g.createRadialGradient) return;
  const gr = g.createRadialGradient(0, 0, 0.1, 0, 0, 1);
  gr.addColorStop(0, `rgba(14,26,14,${a})`); gr.addColorStop(1, 'rgba(14,26,14,0)');
  g.save(); g.translate(x + 0.02 * u, y); g.scale(r * u, r * u * 0.42); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
}
/** A trunk from the foot (x, y) to `top`, `w0` wide at the foot and `w1` at the top (half widths), leaning `lean` to the right at its top. */
function trunk(g, x, y, top, w0, w1, bark, lean = 0) {
  poly(g, [[x - w0, y], [x + w0, y], [x + lean + w1, top], [x + lean - w1, top]], grade(g, x - w0, 0, x + w0, 0, [[0, bark.lit], [0.45, bark.lit], [1, bark.shade]]));
}
/**
 * A crown of rounds about (x, cy), `r` the measure its rounds are given in (`lobes`: `[dx, dy, s]` each): dark under
 * it, every round lit from the upper left and soft at its rim, then the relief's own leaf (masses, rim, flecks).
 * `half`: how far from x the crown may reach (units of u); `flat`: how much flatter than round it is drawn.
 */
function crown(g, x, cy, r, lobes, c, { u, v, n = 0, half = 0.292, flat = 1 }) {
  g.save();
  if (flat !== 1) { g.translate(x, cy); g.scale(1, flat); g.translate(-x, -cy); }
  g.fillStyle = c.deep; g.beginPath();
  for (const [dx, dy, s] of lobes) { g.moveTo(x + dx * r + s * r * 1.03, cy + dy * r + 0.03 * u); g.arc(x + dx * r, cy + dy * r + 0.03 * u, s * r * 1.03, 0, Math.PI * 2); }
  g.fill();
  for (const [dx, dy, s] of lobes) {
    const lx = x + dx * r, ly = cy + dy * r, lr = s * r;
    const gr = g.createRadialGradient?.(lx - lr * 0.38, ly - lr * 0.42, lr * 0.06, lx, ly, lr);
    if (gr?.addColorStop) { gr.addColorStop(0, c.lit); gr.addColorStop(0.5, c.mid); gr.addColorStop(0.86, c.shade); gr.addColorStop(1, tint(c.shade, 0)); }
    g.fillStyle = gr?.addColorStop ? gr : c.mid;
    g.beginPath(); g.arc(lx, ly, lr, 0, Math.PI * 2); g.fill();
  }
  RELIEF_DETAIL.leaf(g, { u, x, y: cy, cy, r, lobes, c, v: v + n * 17, half });
  g.restore();
}
/** Rounds about an ellipse (`ax` by `ay`, units of the crown's r) and `core` large ones in its middle: the lower ones first. */
function ringOf(R, { n, ax, ay, s0, s1, core = 1 }) {
  const out = [], a0 = R() * Math.PI * 2;
  for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI * 2 + (R() - 0.5) * 0.5; out.push([Math.cos(a) * ax * (0.52 + R() * 0.16), Math.sin(a) * ay * (0.5 + R() * 0.16), s0 + R() * (s1 - s0)]); }
  for (let i = 0; i < core; i++) out.push([(R() - 0.5) * 0.24 * ax, (R() - 0.5) * 0.2 * ay - 0.06, 0.9 + R() * 0.14]);
  return out.sort((p, q) => q[1] - p[1]);
}
/** Rounds one over another (a column): from `lo` below the middle to `hi` above it, widest a third of the way up. */
function stackOf(R, { n, lo, hi, s0, s1, sway = 0.16 }) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1), dy = lerp(lo, -hi, k), wide = 1 - Math.abs(k - 0.36) * 1.15;
    out.push([(i % 2 ? 1 : -1) * sway * (0.5 + R() * 0.8) * Math.max(0.2, wide), dy, lerp(s0, s1, Math.max(0, wide)) * (0.92 + R() * 0.16)]);
  }
  return out;
}
/**
 * A conifer of tiers, its foot at (x, y): `h` high and `w` half as wide at its lowest tier (units of u), `n` tiers,
 * each `keep` as wide as the one below would make it at the top. As the relief's own fir is laid, and finished by
 * the relief's needles.
 */
function tiers(g, x, y, u, c, { h, w, n, v, taper = 0.6, stem = 0.09 }) {
  const H = h * u, W = w * u;
  g.fillStyle = BARK.brown.shade; g.fillRect(x - 0.02 * u, y - stem * u, 0.04 * u, stem * u);
  for (let i = 0; i < n; i++) {
    const k0 = i / n, k1 = (i + 1.55) / n, base = 0.06 * u;
    const yb = y - base - (H - base) * k0 * 0.86, yt = y - Math.min(H, base + (H - base) * Math.min(1, k1 * 0.92)), ww = W * (1 - k0 * taper);
    const ty = i === n - 1 ? y - H : yt;
    const skirt = () => { g.beginPath(); g.moveTo(x, ty); g.quadraticCurveTo(x - ww * 0.42, lerp(ty, yb, 0.62), x - ww, yb); g.quadraticCurveTo(x - ww * 0.5, yb + 0.05 * u, x, yb + 0.022 * u); g.quadraticCurveTo(x + ww * 0.5, yb + 0.05 * u, x + ww, yb); g.quadraticCurveTo(x + ww * 0.42, lerp(ty, yb, 0.62), x, ty); g.closePath(); };
    skirt(); g.fillStyle = grade(g, x - ww, 0, x + ww, 0, [[0, c.lit], [0.3, c.lit], [0.52, c.mid], [0.8, c.shade], [1, c.deep]]); g.fill();
    skirt(); g.fillStyle = grade(g, 0, ty, 0, yb + 0.05 * u, [[0, 'rgba(8,22,12,.34)'], [0.34, 'rgba(8,22,12,0)'], [0.8, 'rgba(8,22,12,0)'], [1, 'rgba(8,22,12,.3)']]); g.fill();
    RELIEF_DETAIL.fir(g, { u, x, ty, yb, ww, c, i, tiers: n, v });
  }
}
/** A low bush: a few rounds sitting on the ground about (x, y), `r` their measure (px). */
function bush(g, x, y, r, c, R, { u, v, n = 0 }) {
  const lobes = [[-0.62 + (R() - 0.5) * 0.2, 0.1, 0.7 + R() * 0.14], [0.6 + (R() - 0.5) * 0.2, 0.14, 0.64 + R() * 0.14], [(R() - 0.5) * 0.3, -0.34, 0.84 + R() * 0.14]].sort((p, q) => q[1] - p[1]);
  crown(g, x, y - r * 0.62, r, lobes, c, { u, v, n, half: 9 });
}

// ------------------------------------------------------------------ the kinds
const stream = (kind, v) => rng(hash32(v, kind, 211));
const PAINT = {
  // ---- conifers
  /** A spruce: tall and narrow, many short tiers. */
  spruce(g, x, y, u, v) {
    foot(g, x, y, u, 0.17);
    tiers(g, x, y, u, GREEN.spruce, { h: 0.9 + (v % 2) * 0.05, w: 0.15 + (v === 2 ? 0.015 : 0), n: 5 + (v % 2), v, taper: 0.68 });
  },
  /** A juniper: a dark column no taller than a bush is wide. */
  juniper(g, x, y, u, v) {
    foot(g, x, y, u, 0.11, 0.36);
    tiers(g, x, y, u, GREEN.juniper, { h: 0.36 + (v % 3) * 0.04, w: 0.085 + (v % 2) * 0.012, n: 3, v, taper: 0.5, stem: 0.03 });
  },
  /** A pine: a bare red trunk, its crown a few flat pads high up, a lesser pad on a bough lower down. */
  pine(g, x, y, u, v) {
    const R = stream(3, v), top = y - (0.52 + R() * 0.07) * u, lean = (R() - 0.5) * 0.07 * u;
    foot(g, x, y, u, 0.2);
    trunk(g, x, y, top, 0.03 * u, 0.019 * u, BARK.red, lean);
    const side = v % 2 ? 1 : -1, by = lerp(y, top, 0.62);
    // the bough and its pad
    poly(g, [[x + lean * 0.6, by], [x + lean * 0.6 + side * 0.14 * u, by - 0.05 * u], [x + lean * 0.6 + side * 0.14 * u, by - 0.064 * u], [x + lean * 0.6, by - 0.024 * u]], BARK.red.shade);
    crown(g, x + lean * 0.6 + side * 0.17 * u, by - 0.075 * u, 0.085 * u, [[0.5, 0.12, 0.7], [-0.5, 0.1, 0.72], [0, -0.2, 0.9]], GREEN.pine, { u, v, n: 3, half: 9, flat: 0.62 });
    crown(g, x + lean, top - 0.07 * u, 0.2 * u, ringOf(R, { n: 6, ax: 1.3, ay: 0.95, s0: 0.5, s1: 0.68, core: 2 }), GREEN.pine, { u, v, n: 4, half: 0.35, flat: 0.66 });
  },
  // ---- broadleaf
  /** An oak: broad and low on a thick trunk. */
  oak(g, x, y, u, v) {
    const R = stream(5, v), r = (0.2 + R() * 0.02) * u, cy = y - (0.29 + R() * 0.03) * u;
    foot(g, x, y, u, 0.26);
    trunk(g, x, y, cy, 0.036 * u, 0.026 * u, BARK.brown);
    crown(g, x, cy, r, ringOf(R, { n: 6, ax: 1.3, ay: 0.82, s0: 0.58, s1: 0.78, core: 2 }), GREEN.oak, { u, v, n: 5, half: 0.4 });
  },
  /** A beech: a tall oval crown on a grey trunk. */
  beech(g, x, y, u, v) {
    const R = stream(6, v), r = (0.18 + R() * 0.02) * u, cy = y - (0.36 + R() * 0.03) * u;
    foot(g, x, y, u, 0.2);
    trunk(g, x, y, cy, 0.028 * u, 0.02 * u, BARK.grey);
    crown(g, x, cy, r, ringOf(R, { n: 6, ax: 0.86, ay: 1.2, s0: 0.54, s1: 0.72, core: 2 }), GREEN.beech, { u, v, n: 6 });
  },
  /** A birch: a thin white trunk that shows through a light, loose crown. */
  birch(g, x, y, u, v) {
    const R = stream(7, v), r = (0.145 + R() * 0.015) * u, cy = y - (0.4 + R() * 0.03) * u, lean = (R() - 0.5) * 0.05 * u, top = cy - r * 0.7;
    foot(g, x, y, u, 0.15, 0.34);
    const lobes = ringOf(R, { n: 6, ax: 0.92, ay: 1.28, s0: 0.42, s1: 0.56, core: 1 });
    // the rounds behind the trunk, the trunk, the rounds before it
    const back = lobes.filter((l, i) => i % 2 === 0), front = lobes.filter((l, i) => i % 2 === 1);
    crown(g, x + lean * 0.7, cy, r, back, GREEN.birch, { u, v, n: 7 });
    trunk(g, x, y, top, 0.017 * u, 0.008 * u, BARK.white, lean);
    // its marks: short dark bars across the white
    g.fillStyle = 'rgba(46,40,34,.6)';
    for (let i = 0; i < 6; i++) { const k = 0.08 + i * 0.13 + R() * 0.05, bw = lerp(0.017, 0.009, k) * u; g.fillRect(x + lean * k - bw * (R() < 0.5 ? 1 : 0.2), lerp(y, top, k), bw * 0.9, Math.max(0.7, 0.008 * u)); }
    crown(g, x + lean * 0.7, cy, r, front, GREEN.birch, { u, v: v + 1, n: 8 });
  },
  /** A poplar: a column of leaf, the tallest thing in a wood. */
  poplar(g, x, y, u, v) {
    const R = stream(8, v), r = (0.105 + R() * 0.012) * u, cy = y - 0.44 * u;
    foot(g, x, y, u, 0.14, 0.38);
    trunk(g, x, y, cy + r * 1.8, 0.02 * u, 0.014 * u, BARK.grey);
    crown(g, x, cy, r, stackOf(R, { n: 9, lo: 2.3, hi: 3.3, s0: 0.56, s1: 1, sway: 0.1 }), GREEN.poplar, { u, v, n: 9, half: 0.2 });
  },
  /** A willow: a round crown whose leaf hangs in strands. */
  willow(g, x, y, u, v) {
    const R = stream(9, v), r = (0.19 + R() * 0.02) * u, cy = y - (0.31 + R() * 0.02) * u, c = GREEN.willow;
    foot(g, x, y, u, 0.25);
    trunk(g, x, y, cy, 0.034 * u, 0.024 * u, BARK.brown, (R() - 0.5) * 0.05 * u);
    const lobes = ringOf(R, { n: 6, ax: 1.16, ay: 0.8, s0: 0.56, s1: 0.74, core: 2 });
    // the strands behind the crown's foot: they hang from its lower rim
    const strands = (from, to, shade) => {
      for (let i = from; i < to; i++) {
        const k = (i + 0.5 + (R() - 0.5) * 0.6) / 9, sx = x + (k * 2 - 1) * r * 1.3, sy = cy + r * (0.2 + (1 - Math.abs(k * 2 - 1)) * 0.3), len = (0.11 + R() * 0.08) * u, w = Math.max(0.8, 0.02 * u);
        poly(g, [[sx - w, sy], [sx + w, sy], [sx + w * 0.5 + (k - 0.5) * 0.03 * u, sy + len], [sx - w * 0.2 + (k - 0.5) * 0.03 * u, sy + len * 0.94]], shade ? c.shade : k < 0.45 ? c.mid : c.shade);
      }
    };
    strands(0, 9, true);
    crown(g, x, cy, r, lobes, c, { u, v, n: 10, half: 0.36 });
    strands(1, 8, false);
  },
  /** A thorn: small, dense and dark, on a short stem. */
  thorn(g, x, y, u, v) {
    const R = stream(10, v), r = (0.12 + R() * 0.015) * u, cy = y - (0.19 + R() * 0.02) * u;
    foot(g, x, y, u, 0.17);
    trunk(g, x, y, cy, 0.02 * u, 0.015 * u, BARK.brown, (R() - 0.5) * 0.04 * u);
    crown(g, x, cy, r, ringOf(R, { n: 5, ax: 1.1, ay: 0.82, s0: 0.58, s1: 0.76, core: 1 }), GREEN.thorn, { u, v, n: 11, half: 0.26 });
  },
  /** The tree of the dry plain: a forked, leaning trunk and a flat crown wider than the tree is tall. */
  umbrella(g, x, y, u, v) {
    const R = stream(11, v), top = y - (0.36 + R() * 0.05) * u, lean = (v % 2 ? 1 : -1) * (0.04 + R() * 0.04) * u, c = GREEN.umbrella;
    foot(g, x, y, u, 0.3, 0.34);
    const fork = lerp(y, top, 0.5);
    trunk(g, x, y, fork, 0.026 * u, 0.02 * u, BARK.brown, lean * 0.5);
    trunk(g, x + lean * 0.5 - 0.008 * u, fork, top, 0.014 * u, 0.01 * u, BARK.brown, -0.1 * u);
    trunk(g, x + lean * 0.5 + 0.008 * u, fork, top, 0.014 * u, 0.01 * u, BARK.brown, 0.11 * u);
    crown(g, x + lean * 0.5, top - 0.02 * u, 0.17 * u, ringOf(R, { n: 7, ax: 1.75, ay: 0.8, s0: 0.5, s1: 0.66, core: 2 }), c, { u, v, n: 12, half: 0.44, flat: 0.5 });
  },
  /** A young tree: a thin stem and three rounds. */
  sapling(g, x, y, u, v) {
    const R = stream(12, v), r = (0.07 + R() * 0.012) * u, cy = y - (0.2 + R() * 0.04) * u;
    foot(g, x, y, u, 0.1, 0.3);
    trunk(g, x, y, cy, 0.01 * u, 0.007 * u, BARK.brown, (R() - 0.5) * 0.03 * u);
    crown(g, x, cy, r, [[0.5, 0.3, 0.7], [-0.5, 0.26, 0.72], [0, -0.3, 0.92]], v % 2 ? GREEN.beech : GREEN.birch, { u, v, n: 13, half: 9 });
  },
  /**
   * A dead tree that still stands: a crooked trunk that forks, bare boughs that fork again. (A straight trunk with
   * two twigs was drawn first: a post somebody had set up.)
   */
  snag(g, x, y, u, v) {
    const R = stream(13, v), h = (0.34 + R() * 0.08) * u, side = v % 2 ? 1 : -1, bark = BARK.grey;
    foot(g, x, y, u, 0.16, 0.32);
    /** A bough from (bx, by): `len` long at angle `a` (from upright, to the right), `w` wide at its root; it forks `deep` times more. */
    const bough = (bx, by, a, len, w, deep) => {
      const ex = bx + Math.sin(a) * len, ey = by - Math.cos(a) * len, nx = Math.cos(a), ny = Math.sin(a);
      poly(g, [[bx - nx * w, by - ny * w], [bx + nx * w, by + ny * w], [ex + nx * w * 0.45, ey + ny * w * 0.45], [ex - nx * w * 0.45, ey - ny * w * 0.45]], grade(g, bx - w, 0, bx + w, 0, [[0, bark.lit], [1, bark.shade]]));
      if (deep > 0) { bough(ex, ey, a - 0.5 - R() * 0.3, len * (0.5 + R() * 0.2), w * 0.5, deep - 1); bough(ex, ey, a + 0.42 + R() * 0.3, len * (0.44 + R() * 0.2), w * 0.5, deep - 1); }
    };
    // the trunk: wide at its foot, bent once
    const bend = side * (0.03 + R() * 0.03) * u, mx = x + bend, my = y - h * 0.5, w0 = 0.036 * u, w1 = 0.022 * u;
    poly(g, [[x - w0 * 1.3, y], [x + w0 * 1.3, y], [mx + w1, my], [mx - w1, my]], grade(g, x - w0, 0, x + w0, 0, [[0, bark.lit], [0.5, bark.lit], [1, bark.shade]]));
    bough(mx, my, -side * 0.12, h * 0.5, w1, 0);
    const tx = mx + Math.sin(-side * 0.12) * h * 0.5, ty = my - Math.cos(-side * 0.12) * h * 0.5;
    bough(tx, ty, -0.55 - R() * 0.2, h * (0.42 + R() * 0.12), w1 * 0.62, 1);
    bough(tx, ty, 0.5 + R() * 0.25, h * (0.4 + R() * 0.14), w1 * 0.62, 1);
    bough(mx, my, side * (0.95 + R() * 0.2), h * (0.34 + R() * 0.1), w1 * 0.5, v > 1 ? 1 : 0);
  },
  // ---- bushes
  /** A thicket: bushes grown into one another. */
  thicket(g, x, y, u, v) {
    const R = stream(14, v), n = 3 + (v % 2);
    foot(g, x, y, u, 0.3, 0.36);
    const at = Array.from({ length: n }, (_, i) => [x + ((i + 0.5) / n - 0.5) * 0.48 * u + (R() - 0.5) * 0.04 * u, y - (i % 2 ? 0.035 : 0) * u - R() * 0.01 * u, (0.068 + R() * 0.026) * u]).sort((p, q) => p[1] - q[1]);
    at.forEach(([bx, by, r], i) => bush(g, bx, by, r, i % 2 ? GREEN.thicket : GREEN.thorn, R, { u, v: v + i, n: 14 }));
  },
  /** Gorse: a low dark bush in yellow flower. */
  gorse(g, x, y, u, v) {
    const R = stream(15, v);
    foot(g, x, y, u, 0.22, 0.36);
    const at = [[x - 0.08 * u, y - 0.01 * u, 0.062 * u], [x + 0.07 * u, y, 0.07 * u], [x, y - 0.03 * u, 0.055 * u]].sort((p, q) => p[1] - q[1]);
    at.forEach(([bx, by, r], i) => bush(g, bx, by, r, GREEN.gorse, R, { u, v: v + i, n: 15 }));
    if (u >= 30 && g.ellipse) for (let i = 0; i < 16; i++) {
      const a = Math.PI * (0.9 + R() * 1.2), d = R() * 0.12 * u, fx = x + Math.cos(a) * d * 1.3, fy = y - 0.05 * u + Math.sin(a) * d * 0.5 - 0.02 * u, fr = Math.max(0.7, 0.008 * u);
      g.fillStyle = i % 3 ? '#e6c64a' : '#f2dc7a'; g.beginPath(); g.ellipse(fx, fy, fr * 1.2, fr, 0, 0, Math.PI * 2); g.fill();
    }
  },
  /** The scrub of the dry plain: a grey-green bush with bare twigs through it. */
  scrub(g, x, y, u, v) {
    const R = stream(16, v);
    foot(g, x, y, u, 0.2, 0.3);
    if (g.stroke) {
      g.save(); g.lineCap = 'round'; g.strokeStyle = 'rgba(84,62,38,.8)'; g.lineWidth = Math.max(0.6, 0.008 * u);
      for (let i = 0; i < 6; i++) { const a = -Math.PI * (0.18 + R() * 0.64), len = (0.1 + R() * 0.07) * u; g.beginPath(); g.moveTo(x + (R() - 0.5) * 0.06 * u, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke(); }
      g.restore();
    }
    const at = [[x - 0.06 * u, y, 0.056 * u], [x + 0.065 * u, y - 0.005 * u, 0.05 * u]];
    at.forEach(([bx, by, r], i) => bush(g, bx, by, r, GREEN.scrub, R, { u, v: v + i, n: 16 }));
  },
  // ---- rock
  crag(g, x, y, u, v) { rock(g, x, y, u, v, STONE, 17); },
  sandcrag(g, x, y, u, v) { rock(g, x, y, u, v, SANDSTONE, 18); },
  /** A boulder or two, half sunk in the turf. */
  boulder(g, x, y, u, v) {
    const R = stream(19, v), n = 1 + (v % 2);
    foot(g, x, y, u, 0.2, 0.4);
    for (let i = 0; i < n; i++) {
      const bx = x + (n > 1 ? (i ? 0.07 : -0.05) * u : 0), by = y - (i ? 0.004 : 0) * u, rx = (0.075 + R() * 0.035) * u * (i ? 0.7 : 1), ry = rx * (0.62 + R() * 0.12);
      if (!g.ellipse) continue;
      g.fillStyle = grade(g, bx - rx, by - ry * 2, bx + rx, by, [[0, STONE.top], [0.34, STONE.lit], [0.66, STONE.mid], [1, STONE.deep]]);
      g.beginPath(); g.ellipse(bx, by - ry * 0.86, rx, ry, (R() - 0.5) * 0.3, 0, Math.PI * 2); g.fill();
      // moss on its top, toward the light
      g.fillStyle = tint(TURF.mid, 0.5); g.beginPath(); g.ellipse(bx - rx * 0.24, by - ry * 1.5, rx * 0.46, ry * 0.26, -0.3, 0, Math.PI * 2); g.fill();
      // the turf it sits in
      g.fillStyle = tint(TURF.shade, 0.7); g.beginPath(); g.ellipse(bx, by - ry * 0.04, rx * 1.04, ry * 0.2, 0, 0, Math.PI); g.fill();
    }
  },
  // ---- at a shore
  /** Reeds: a stand of stems in the shallows, some with their dark heads. */
  reeds(g, x, y, u, v) {
    const R = stream(20, v), n = 9 + Math.floor(R() * 5);
    if (!g.stroke) return;
    if (g.ellipse) { g.fillStyle = 'rgba(24,52,56,.22)'; g.beginPath(); g.ellipse(x + 0.02 * u, y + 0.006 * u, 0.2 * u, 0.045 * u, 0, 0, Math.PI * 2); g.fill(); }
    g.save(); g.lineCap = 'round';
    const tips = [];
    for (let i = 0; i < n; i++) {
      const bx = x + (R() - 0.5) * 0.3 * u, h = (0.2 + R() * 0.2) * u, lean = (R() - 0.5) * 0.12 * u + (bx - x) * 0.3;
      g.strokeStyle = ['#7d8f45', '#93a358', '#5e7236', '#869a4c'][Math.floor(R() * 4)]; g.lineWidth = Math.max(0.6, 0.012 * u) * (0.8 + R() * 0.6);
      g.beginPath(); g.moveTo(bx, y + R() * 0.008 * u); g.quadraticCurveTo(bx + lean * 0.25, y - h * 0.6, bx + lean, y - h); g.stroke();
      tips.push([bx + lean, y - h, h]);
    }
    // a leaf or two bent over
    for (let i = 0; i < 2; i++) { const bx = x + (R() - 0.5) * 0.2 * u, h = (0.16 + R() * 0.08) * u, d = (i ? 1 : -1) * (0.08 + R() * 0.05) * u; g.strokeStyle = '#6c8040'; g.lineWidth = Math.max(0.6, 0.011 * u); g.beginPath(); g.moveTo(bx, y); g.quadraticCurveTo(bx + d * 0.3, y - h * 1.2, bx + d, y - h * 0.62); g.stroke(); }
    g.restore();
    // the heads: on the taller stems
    if (g.ellipse) tips.sort((a, b) => b[2] - a[2]).slice(0, 3 + (v % 2)).forEach(([tx, ty]) => {
      const rx = Math.max(0.8, 0.012 * u), ry = Math.max(1.6, 0.034 * u);
      g.fillStyle = '#4f361f'; g.beginPath(); g.ellipse(tx, ty + ry * 0.9, rx, ry, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(150,110,66,.7)'; g.beginPath(); g.ellipse(tx - rx * 0.35, ty + ry * 0.8, rx * 0.4, ry * 0.7, 0, 0, Math.PI * 2); g.fill();
    });
  },
};
/**
 * An outcrop of rock: two to four blocks that lean one way, each a lit face and a shaded face that meet in an edge
 * (planes, as the mountains' are laid: no line), turf at its foot and moss on its tops. Nothing upright and alone,
 * nothing squared: it is the hill's own rock showing, not a stone somebody set up.
 */
function rock(g, x, y, u, v, pal, n0) {
  const R = stream(n0, v), n = 2 + (v % 2) + (R() < 0.35 ? 1 : 0), lean = (v % 2 ? 1 : -1) * (0.02 + R() * 0.03) * u;
  foot(g, x, y, u, 0.36, 0.42);
  const blocks = Array.from({ length: n }, (_, i) => {
    const k = n === 1 ? 0 : i / (n - 1) - 0.5;
    return { cx: x + k * 0.36 * u + (R() - 0.5) * 0.05 * u, y0: y - (R() * 0.03 + (i % 2 ? 0.02 : 0)) * u, w: (0.1 + R() * 0.07) * u, h: (0.13 + R() * 0.15) * u * (1 - Math.abs(k) * 0.4) };
  }).sort((a, b) => a.y0 - b.y0);
  for (const b of blocks) {
    // (a block's top is a slope between two shoulders, not a point: a row of points was a row of tents)
    const bl = [b.cx - b.w, b.y0], br = [b.cx + b.w, b.y0], tl = [b.cx - b.w * 0.8 + lean, b.y0 - b.h * (0.8 + R() * 0.1)], tm = [b.cx - b.w * 0.1 + lean * 1.3, b.y0 - b.h], tk = [b.cx + b.w * 0.34 + lean * 1.2, b.y0 - b.h * (0.9 + R() * 0.06)], tr = [b.cx + b.w * 0.82 + lean, b.y0 - b.h * (0.56 + R() * 0.16)], mb = [b.cx + b.w * 0.2, b.y0];
    poly(g, [bl, tl, tm, tk, mb], grade(g, 0, tm[1], 0, b.y0, [[0, pal.top], [0.3, pal.lit], [1, pal.mid]]));
    poly(g, [mb, tk, tr, br], grade(g, 0, tk[1], 0, b.y0, [[0, pal.shade], [1, pal.deep]]));
    // the top's own plane, catching the light; a bed of the rock across the lit face
    poly(g, [tl, tm, tk, [tk[0] - b.w * 0.3, tk[1] + b.h * 0.2], [tl[0] + b.w * 0.2, tl[1] + b.h * 0.14]], tint(pal.top, 0.62));
    poly(g, [[bl[0] + b.w * 0.06, b.y0 - b.h * 0.34], [mb[0] - b.w * 0.02, b.y0 - b.h * 0.4], [mb[0] - b.w * 0.02, b.y0 - b.h * 0.3], [bl[0] + b.w * 0.04, b.y0 - b.h * 0.26]], tint(pal.shade, 0.3));
    if (g.ellipse) { g.fillStyle = tint(TURF.mid, 0.42); g.beginPath(); g.ellipse(lerp(tl[0], tm[0], 0.5), lerp(tl[1], tm[1], 0.5) + b.h * 0.05, b.w * 0.34, b.h * 0.07, -0.4, 0, Math.PI * 2); g.fill(); }
  }
  // the turf it stands in: the ground comes up its foot
  if (g.ellipse) for (const b of blocks) { g.fillStyle = tint(TURF.shade, 0.75); g.beginPath(); g.ellipse(b.cx, b.y0 + 0.004 * u, b.w * 1.1, Math.max(1, 0.022 * u), 0, 0, Math.PI * 2); g.fill(); g.fillStyle = tint(TURF.lit, 0.5); g.beginPath(); g.ellipse(b.cx - b.w * 0.5, b.y0 - 0.002 * u, b.w * 0.5, Math.max(0.8, 0.014 * u), 0, 0, Math.PI * 2); g.fill(); }
}

/** The boxes the pictures need about their feet (units of u, as map/relief.mjs RELIEF.tree). */
const BOX = Object.freeze({
  tree: Object.freeze({ left: 0.3, right: 0.3, top: 0.78, bottom: 0.1 }),
  tall: Object.freeze({ left: 0.24, right: 0.24, top: 1.04, bottom: 0.1 }),
  wide: Object.freeze({ left: 0.46, right: 0.46, top: 0.72, bottom: 0.14 }),
  pine: Object.freeze({ left: 0.36, right: 0.36, top: 0.92, bottom: 0.1 }),
  low: Object.freeze({ left: 0.4, right: 0.4, top: 0.34, bottom: 0.14 }),
  rock: Object.freeze({ left: 0.46, right: 0.46, top: 0.5, bottom: 0.17 }),
  reed: Object.freeze({ left: 0.3, right: 0.3, top: 0.5, bottom: 0.08 }),
});
const BOX_OF = Object.freeze({ spruce: 'tall', juniper: 'tree', pine: 'pine', oak: 'wide', beech: 'tree', birch: 'tree', poplar: 'tall', willow: 'wide', thorn: 'tree', umbrella: 'wide', sapling: 'tree', snag: 'tree', thicket: 'low', gorse: 'low', scrub: 'low', crag: 'rock', sandcrag: 'rock', boulder: 'low', reeds: 'reed' });
/** The kinds, in the order of a bench's rows. */
export const FLORA = Object.freeze(Object.keys(BOX_OF));
/**
 * Paint one of the kinds with its foot at (x, y): `u` the hex radius of its own scale (a tree of a wood is drawn at
 * about 0.86 of the board's), `variant` 0 … FLORA_VARIANTS − 1.
 */
export function paintFlora(g, x, y, u, { kind = 'oak', variant = 0 } = {}) {
  const paint = PAINT[kind];
  if (!paint || !g?.save || !(u > 0)) return false;
  const v = ((variant % FLORA_VARIANTS) + FLORA_VARIANTS) % FLORA_VARIANTS;
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
  paint(g, x, y, u, v);
  g.restore();
  return true;
}
/** What `map/relief.mjs setReliefKinds` is given: every kind's painter, box and number of variants. */
export const FLORA_KINDS = Object.freeze(Object.fromEntries(FLORA.map(kind => [kind, Object.freeze({ paint: (g, x, y, u, o) => paintFlora(g, x, y, u, { kind, variant: o?.variant ?? 0 }), box: BOX[BOX_OF[kind]], variants: FLORA_VARIANTS })])));

// ------------------------------------------------------------------ where they stand: a wood
const EDGE_DIRS = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]];
/** The six ways out of a hex as unit vectors on the board before its flattening (the order of EDGE_DIRS), and how far its edge lies from its middle (hex radii). */
const AWAY = Object.freeze(EDGE_DIRS.map(([dq, dr]) => { const x = Math.sqrt(3) * (dq + dr / 2), y = 1.5 * dr, d = Math.hypot(x, y); return Object.freeze([x / d, y / d]); }));
const APOTHEM = Math.sqrt(3) / 2;
/**
 * The stands: which conifers and which crowns a wood of each has, `[kind, share]` (a share of the wood's conifers,
 * of its crowns). 'fir' and 'leaf' are the relief's own two. The order is the order of the stands across the country.
 */
export const STANDS = Object.freeze([
  Object.freeze({ name: 'spruce', fir: [['spruce', 0.72], ['fir', 0.28]], leaf: [['birch', 0.7], ['thorn', 0.3]] }),
  Object.freeze({ name: 'fir', fir: [['fir', 0.68], ['spruce', 0.32]], leaf: [['leaf', 0.5], ['birch', 0.5]] }),
  Object.freeze({ name: 'pine', fir: [['pine', 0.78], ['juniper', 0.1], ['fir', 0.12]], leaf: [['birch', 0.62], ['oak', 0.38]] }),
  Object.freeze({ name: 'birch', fir: [['pine', 0.5], ['spruce', 0.5]], leaf: [['birch', 0.74], ['poplar', 0.1], ['leaf', 0.16]] }),
  Object.freeze({ name: 'beech', fir: [['fir', 1]], leaf: [['beech', 0.64], ['leaf', 0.2], ['oak', 0.16]] }),
  Object.freeze({ name: 'oak', fir: [['fir', 0.6], ['pine', 0.4]], leaf: [['oak', 0.6], ['leaf', 0.24], ['thorn', 0.16]] }),
]);
/** How a kind's size stands to the relief's own tree of the same place. */
const SIZE = Object.freeze({ spruce: 1.06, juniper: 0.9, pine: 1.08, oak: 1.04, beech: 1.02, birch: 0.94, poplar: 1.08, willow: 1, thorn: 0.86, umbrella: 1, sapling: 0.9, snag: 0.9, thicket: 0.9, gorse: 0.86, scrub: 0.86, crag: 1, sandcrag: 0.95, boulder: 0.9, reeds: 0.95 });
/** How fast the stands change across the country (noise px a world px): a stand is a few hexes across. */
export const STAND_PACE = 0.085;
/** A wood's rim toward open land: how deep the band is in which it thins (hex radii from the edge), what share of that band's trees are missing, what share of the trees near it are young. */
export const WOOD_RIM = Object.freeze({ band: 0.2, gone: 0.36, young: 0.34 });
/** What share of a wood's trees are young (smaller) anywhere in it. */
export const WOOD_YOUNG = 0.13;
const pick = (table, k) => { let acc = 0; for (const [name, share] of table) { acc += share; if (k < acc) return name; } return table[table.length - 1][0]; };
/** The stand of the wood at world point (x, y). */
export const standAt = (x, y) => STANDS[Math.min(STANDS.length - 1, Math.floor(slowAt(x, y, STAND_PACE, 61, 17) * STANDS.length))];

/**
 * A wood's trees by their kinds (map/sprites.mjs `woodKinds`): `trees` as `map/relief.mjs woodOf` gives them (each
 * keeps its place and its size, and stays a conifer or a crown), `t` the tile, `nameAt(q, r)` the kind of land of a
 * hex. Where the wood meets water its nearest crowns are willows; where it meets open land a thicket or a sapling
 * stands at its rim. The same wood every time.
 */
export function woodKinds(t, trees, { nameAt = () => null, ring = false } = {}) {
  if (!t || !Array.isArray(trees)) return trees;
  const near = EDGE_DIRS.map(([dq, dr]) => nameAt(t.q + dq, t.r + dr));
  // (the stand is the country's, and the ground's beside it: under a mountain a wood is of conifers, by the dry
  // plain of pine or oak)
  let si = Math.min(STANDS.length - 1, Math.floor(slowAt(t.x, t.y, STAND_PACE, 61, 17) * STANDS.length));
  if (near.includes('mountain')) si %= 3; else if (near.filter(n => n === 'plains').length >= 2) si = si % 2 ? 2 : 5;
  const stand = STANDS[si], open = near.map(nb => !!nb && nb !== 'forest' && nb !== 'water' && nb !== 'mountain' && nb !== 'cloud');
  const out = [];
  trees.forEach((tr, i) => {
    const K = rng(hash32(t.q * 31 + i, t.r, 223)), a = K(), b = K(), c = K(), d = K(), e2 = K();
    const ux = tr.x, uy = tr.y / FLATTEN;
    // (how near the wood's rim toward open land this tree stands, in hex radii: the wood thins there, and its trees
    // are younger — a wood that ends in a wall of full-grown trees along a hex's edge draws the grid)
    let rim = Infinity;
    AWAY.forEach(([ax, ay], e) => { if (open[e]) rim = Math.min(rim, APOTHEM - (ux * ax + uy * ay)); });
    if (!ring && rim < WOOD_RIM.band && c < WOOD_RIM.gone) return;
    let kind = pick(tr.kind === 'fir' ? stand.fir : stand.leaf, a);
    // (a dead tree now and then among the conifers; a willow where a crown stands by the water)
    if (tr.kind === 'fir' && b < 0.03) kind = 'snag';
    if (tr.kind !== 'fir' && AWAY.some(([ax, ay], e) => near[e] === 'water' && APOTHEM - (ux * ax + uy * ay) < 0.42) && b < 0.7) kind = b < 0.5 ? 'willow' : 'poplar';
    const young = kind !== 'snag' && d < (rim < WOOD_RIM.band * 1.6 ? WOOD_RIM.young : WOOD_YOUNG);
    out.push({ ...tr, kind, s: tr.s * (SIZE[kind] ?? 1) * (young ? 0.6 + e2 * 0.16 : 1), variant: Math.floor(K() * FLORA_VARIANTS) });
  });
  // the rim toward open land: a thicket, a sapling, a thorn
  if (!ring) AWAY.forEach(([ax, ay], e) => {
    const nb = near[e];
    if (!nb || nb === 'forest' || nb === 'water' || nb === 'mountain' || nb === 'cloud') return;
    const K = rng(hash32(t.q * 7 + e, t.r * 13 + e, 227));
    for (let j = 0; j < 2; j++) {
      if (K() > 0.62) continue;
      const along = (K() - 0.5) * 0.74, d = APOTHEM - 0.07 - K() * 0.08, x = ax * d - ay * along, y = (ay * d + ax * along) * FLATTEN;
      out.push({ x, y, s: 0.8 + K() * 0.2, kind: pick([['thicket', 0.5], ['sapling', 0.22], ['thorn', 0.28]], K()), variant: Math.floor(K() * FLORA_VARIANTS) });
    }
  });
  out.sort((a, b) => a.y - b.y || a.x - b.x);
  return out;
}

// ------------------------------------------------------------------ where they stand: open land and the shore
/**
 * What stands on open land, by its kind: how often a tile has something at all where the country is as wooded as on
 * average (`chance`), how often a second and a third thing with it (`more`, `most`), and what: `[kind, share, low]`
 * (`low`: it may stand before the tile's middle too — a tall thing stands behind it or well to its side).
 */
export const OPEN = Object.freeze({
  grassland: Object.freeze({ chance: 0.5, more: 0.42, most: 0.3, mix: Object.freeze([['oak', 0.2], ['beech', 0.13], ['birch', 0.15], ['thorn', 0.12], ['thicket', 0.2, true], ['sapling', 0.08, true], ['poplar', 0.05], ['boulder', 0.07, true]]) }),
  plains: Object.freeze({ chance: 0.4, more: 0.3, most: 0.2, mix: Object.freeze([['umbrella', 0.26], ['scrub', 0.36, true], ['sandcrag', 0.18, true], ['thorn', 0.12], ['snag', 0.08]]) }),
  hills: Object.freeze({ chance: 0.56, more: 0.4, most: 0.25, mix: Object.freeze([['crag', 0.34, true], ['juniper', 0.18, true], ['pine', 0.14], ['gorse', 0.2, true], ['boulder', 0.08, true], ['birch', 0.06]]) }),
});
/** Reeds: how often an edge of water toward land carries a stand of them, and how far inside the water's hex it stands (hex radii from the edge). */
export const SHORE = Object.freeze({ chance: 0.5, inside: Object.freeze([0.2, 0.32]) });
/** How fast the country turns from open to wooded and back (noise px a world px). */
export const PARK_PACE = 0.11;
/**
 * Where on a tile a thing may stand, as the six corners of the hex (unit vectors before the flattening, and whether a
 * tall thing may stand there): the top and the two upper corners lie behind the middle, the two lower corners well to
 * its side, the bottom before it. The lanes from the middle to the edges' middles stay free between them.
 */
const CORNERS = Object.freeze([-90, -30, 30, 90, 150, -150].map((deg) => { const a = (deg * Math.PI) / 180; return Object.freeze({ x: Math.cos(a), y: Math.sin(a), tall: deg !== 90, e: deg }); }));
/** Which two edges (indices of EDGE_DIRS) a corner lies between. */
const CORNER_EDGES = Object.freeze(CORNERS.map(c => AWAY.map(([ax, ay], e) => [ax * c.x + ay * c.y, e]).sort((p, q) => q[0] - p[0]).slice(0, 2).map(p => p[1])));

const usedSets = new WeakMap();
const usedOf = (use) => {
  if (!use || typeof use !== 'object') return null;
  let hit = usedSets.get(use);
  // (the map makes the land's use anew when it changes: one set a Map, made again when its size has changed)
  if (!hit || hit.size !== (use.size ?? 0)) { const set = new Set(); for (const e of use.values?.() ?? []) for (const u of e.list ?? []) set.add(u.t); hit = { size: use.size ?? 0, set }; usedSets.set(use, hit); }
  return hit.set;
};
const stands = new Map();
/**
 * What stands on tile `t` besides (map/sprites.mjs `landStanding`): `[{x, y, s, kind, variant}]`, x and y from the
 * tile's middle in hex radii (y flattened as the ground is), back to front — or null. On a tile of meadow, plain or
 * hill the viewer has surveyed that carries nothing else (no site, road, river, camp, field or yard) and is not next
 * to the viewer's own village (whose picture and whose character stand on its neighbours); on water, reeds at an
 * edge toward land. `nameAt(q, r)`: the kind of land of a hex; `paints(q, r)`: whether the picture paints it;
 * `use`: the land's use; `tileAt(q, r)`: a hex's tile. The same list every time.
 */
export function landStanding(t, { nameAt = () => null, paints = () => true, use = null, tileAt = () => null } = {}) {
  if (!t || t.cloud || !(t.lv >= L2) || t.site !== undefined) return null;
  const used = usedOf(use);
  if (!takesScatter(t, used)) return null;
  const table = OPEN[t.name];
  if (!table && t.name !== 'water') return null;
  const near = EDGE_DIRS.map(([dq, dr]) => { const q = t.q + dq, r = t.r + dr, nb = tileAt(q, r), name = nameAt(q, r); return nb?.hero && nb.state === 1 ? 'H' : name === null || name === undefined || name === 'cloud' || !paints(q, r) ? '-' : name === 'water' ? 'w' : 'l'; }).join('');
  if (near.includes('H')) return null;
  const key = `${t.q},${t.r}|${t.name}|${near}`;
  if (stands.has(key)) return stands.get(key);
  const K = rng(hash32(t.q, t.r, 229)), out = [];
  if (t.name === 'water') {
    AWAY.forEach(([ax, ay], e) => {
      if (near[e] !== 'l') return;
      const k = K(), along0 = (K() - 0.5) * 0.5, d0 = K(), v0 = K(), two = K(), wooded = slowAt(t.x + ax * RADIUS, t.y + ay * RADIUS * FLATTEN, PARK_PACE, 9, 141);
      if (k > SHORE.chance * (0.5 + wooded)) return;
      const d = APOTHEM - lerp(SHORE.inside[0], SHORE.inside[1], d0);
      out.push({ x: ax * d - ay * along0, y: (ay * d + ax * along0) * FLATTEN, s: 0.86 + v0 * 0.2, kind: 'reeds', variant: Math.floor(v0 * 97) % FLORA_VARIANTS });
      if (two < 0.4) { const along1 = along0 + (along0 < 0 ? 0.24 : -0.24); out.push({ x: ax * (d + 0.03) - ay * along1, y: (ay * (d + 0.03) + ax * along1) * FLATTEN, s: 0.74 + two * 0.3, kind: 'reeds', variant: (Math.floor(v0 * 97) + 1) % FLORA_VARIANTS }); }
    });
  } else {
    const wooded = slowAt(t.x, t.y, PARK_PACE, 9, 141), drift = slowAt(t.x, t.y, 0.3, 201, 77);
    let n = 0;
    if (K() < table.chance * (0.2 + 1.6 * wooded)) { n = 1; if (K() < table.more * (0.4 + wooded)) { n = 2; if (K() < table.most) n = 3; } }
    // (a corner next to an edge beyond which nothing is painted stays free: a tree there stood on the chart's paper)
    const free = CORNERS.map((c, i) => i).filter(i => CORNER_EDGES[i].every(e => near[e] !== '-'));
    for (let j = 0; j < n && free.length; j++) {
      // (the kinds drift as the small things do: one stretch of country has oaks, the next birches)
      let p = (drift + (K() - 0.5) * 0.5 + 1) % 1, kind = table.mix[table.mix.length - 1][0], low = false;
      for (const [name, share, isLow] of table.mix) { if (p < share) { kind = name; low = !!isLow; break; } p -= share; }
      const can = free.filter(i => low || CORNERS[i].tall);
      if (!can.length) continue;
      const ci = can[Math.floor(K() * can.length)], c = CORNERS[ci];
      free.splice(free.indexOf(ci), 1);
      // (well inside the tile: a crown at a hex's corner stood on the lines that meet there)
      const turn = (K() - 0.5) * 0.44, rad = 0.5 + K() * 0.18, cx = c.x * Math.cos(turn) - c.y * Math.sin(turn), cy = c.x * Math.sin(turn) + c.y * Math.cos(turn);
      out.push({ x: cx * rad, y: cy * rad * FLATTEN, s: (0.84 + K() * 0.22) * (SIZE[kind] ?? 1), kind, variant: Math.floor(K() * FLORA_VARIANTS) });
    }
  }
  out.sort((a, b) => a.y - b.y || a.x - b.x);
  const list = out.length ? Object.freeze(out) : null;
  stands.set(key, list);
  if (stands.size > 6000) stands.delete(stands.keys().next().value);
  return list;
}

// ------------------------------------------------------------------ their shadows, on the ground
/** How wide a kind's shadow on the ground is (hex radii of its own scale): nothing for what stands in water. */
const CAST = Object.freeze({ spruce: 0.2, juniper: 0.13, pine: 0.24, oak: 0.34, beech: 0.27, birch: 0.2, poplar: 0.17, willow: 0.32, thorn: 0.2, umbrella: 0.34, sapling: 0.1, snag: 0.1, thicket: 0.3, gorse: 0.22, scrub: 0.2, crag: 0.34, sandcrag: 0.32, boulder: 0.2, reeds: 0 });
/**
 * The shadows of what stands on open land, laid on the ground of `tiles` through `g` (world px): each thing's own,
 * to its lower right, soft to its edge — as a wood's trees have theirs (map/relief.mjs paintWoodFloor). Called where
 * the land's detail is laid (a province's ground, made once). The options as `landStanding`'s; `muted(t)`: a tile out
 * of sight has a fainter one. Returns how many were laid.
 */
export function floraGround(g, tiles, { nameAt, paints, use, tileAt, muted = () => false } = {}) {
  if (!g?.ellipse || !g.createRadialGradient || !tiles?.length) return 0;
  let laid = 0;
  for (const t of tiles) {
    const list = landStanding(t, { nameAt, paints, use, tileAt });
    if (!list) continue;
    for (const pc of list) {
      const w = CAST[pc.kind] ?? 0;
      if (!(w > 0)) continue;
      const rx = w * pc.s * RADIUS, tx = t.x + (pc.x + 0.1 * pc.s) * RADIUS, ty = t.y + (pc.y + 0.03 * pc.s) * RADIUS, a = muted(t) ? 0.2 : 0.36;
      const gr = g.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
      gr.addColorStop(0, `rgba(18,38,20,${a})`); gr.addColorStop(1, 'rgba(18,38,20,0)');
      g.save(); g.translate(tx, ty); g.rotate(0.2); g.scale(1, 0.44); g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, rx, rx, 0, 0, Math.PI * 2); g.fill(); g.restore();
      laid++;
    }
  }
  return laid;
}
