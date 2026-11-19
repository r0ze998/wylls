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
//   kinds of tree      spruce, pine (conifers); oak, beech, birch, poplar, willow, elm, thorn (broadleaf); a sapling
//   kinds of bush      a juniper, a thicket, gorse in flower, the grey-green scrub of the plain
//   kinds of rock      a crag (grey on the hills, sandstone on the plain), a boulder
//   on the water       reeds along a shore
//
// What was drawn first and changed after the fourth independent check of the photographs (2026-11-19): a dead tree
// that still stood (a blasted landmark: blight, fire or a battle — an event no record holds; taken out); a
// flat-crowned tree of the dry plain (a savanna's tree on a map of birch and spruce; an elm now); scrub with bare
// twigs through it (a heap of brushwood, a dead campfire); crags of squared, flat-topped blocks, each on a pad of
// green turf whatever ground it stood on (dressed stone, standing stones, a quarry's marker; pasted on); reeds on a
// dark disc (a fishing spot's marker); spruces half as tall again as the map's own firs (a town under giants); three
// trees on one tile of plain (a grove: another terrain than its treeless neighbours). And after the fifth check
// (2026-11-19): a tree toward a tile's top or an upper corner (its crown over a border's line, a tree on the point
// where three tiles meet: a boundary tree); reeds at the edge next to a village's (they stood on its field) and half
// as tall again as its houses; the trees of a wood before a village that stands in it (a bare trunk under its
// palisade); two crags of one picture in neighbouring hexes, as light as the mountains' rock.
//
//   a wood             its trees keep their places and their class (`map/relief.mjs woodOf`: a conifer stays a
//                      conifer, a crown a crown): only which conifer and which crown is said here, by the stand the
//                      wood belongs to (a slow noise across the country: spruce and fir, pine and birch, oak, beech,
//                      a birch grove), with willows where it meets water and a thicket where it meets open land
//   open land          a tree, a thicket, a crag: few — one tree at most to a tile —, and only on a tile that
//                      carries nothing else; never in the tile's middle (a host stands there) nor on the lanes from
//                      the middle to its edges (an army walks them); a tree well to the middle's side and so low on
//                      its tile that its crown ends at the tile's own upper edge (no crown over a border's line or
//                      on the point where three tiles meet); nothing at a corner next to a village or to a site's
//                      ring of stones
//   the shore          reeds strung along an edge of water toward land, in the shallows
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
export const FLORA_SIG = 'flora-4';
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
  beech: shift(LEAF, [-4, 0, -6]),
  // (a birch no lighter than the wood about it — its white trunk tells it: as light as it was first drawn, a lime
  // green, its crowns stood out of an oak wood like tennis balls, the fourth check)
  birch: shift(LEAF, [-14, -8, -12]),
  poplar: shift(LEAF, [-10, -2, 6]),
  willow: shift(LEAF, [2, 8, 10]),
  thorn: shift(LEAF, [-26, -18, -12]),
  elm: shift(LEAF, [-10, -6, -10]),
  thicket: shift(LEAF, [-12, -8, -6]),
  gorse: shift(FIR, [10, 12, -8]),
  // (the plain's scrub: a living grey-green, not the dry ochre of dead brush)
  scrub: Object.freeze({ lit: '#8f9d62', mid: '#74834c', shade: '#5a683c', deep: '#434f2d' }),
});
/** The grass that grows up a rock's foot: the meadow's and the hill's green, the plain's dry gold (living/detail/ground.mjs has the same). */
const BLADES = Object.freeze({ green: Object.freeze(['#4f7a33', '#5e8a39', '#446d2d']), dry: Object.freeze(['#9a8a47', '#a99853', '#84763a']) });
// (a shade under the mountains' own rock, and the plain's stone under the straw's light: as light as the massifs a
// crag was "the brightest thing on its ground", the fifth check)
const STONE = Object.freeze({ top: tone(ROCK.top, [-24, -24, -22]), lit: tone(ROCK.lit, [-16, -16, -14]), mid: '#7d7566', shade: ROCK.mid, deep: ROCK.shade });
const SANDSTONE = Object.freeze({ top: '#bfb088', lit: '#a99a72', mid: '#93855f', shade: '#7a6c4e', deep: '#5c513a' });

// ------------------------------------------------------------------ the forms
const poly = (g, pts, fill) => { g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.fillStyle = fill; g.fill(); };
const grade = (g, x0, y0, x1, y1, stops) => {
  const gr = g.createLinearGradient?.(x0, y0, x1, y1);
  if (!gr?.addColorStop) return stops[Math.floor(stops.length / 2)][1];
  for (const [k, c] of stops) gr.addColorStop(k, c);
  return gr;
};
/**
 * The dark where a thing meets the ground: a soft flat round about its foot. A dark of no colour of its own (a green
 * dark under a rock on the straw of a plain was a pad of turf the rock had brought with it).
 */
function foot(g, x, y, u, r = 0.2, a = 0.42) {
  if (!g.ellipse || !g.createRadialGradient) return;
  const gr = g.createRadialGradient(0, 0, 0.1, 0, 0, 1);
  gr.addColorStop(0, `rgba(26,26,16,${a * 0.86})`); gr.addColorStop(1, 'rgba(26,26,16,0)');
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
  /** A spruce: narrow, many short tiers; as tall as the map's own fir (half as tall again, a town stood under giants). */
  spruce(g, x, y, u, v) {
    foot(g, x, y, u, 0.17);
    tiers(g, x, y, u, GREEN.spruce, { h: 0.7 + (v % 2) * 0.05, w: 0.135 + (v === 2 ? 0.015 : 0), n: 5 + (v % 2), v, taper: 0.68 });
  },
  /**
   * A juniper: a bush of two or three dark flames standing close, leaf to the ground. (A column of tiers on a stem
   * was drawn first: a small spruce.)
   */
  juniper(g, x, y, u, v) {
    const R = stream(2, v), n = 2 + (v % 2), c = GREEN.juniper;
    foot(g, x, y, u, 0.14, 0.36);
    // (each flame one smooth form — rounds one over another were a stack of balls —, the tallest behind)
    const flames = Array.from({ length: n }, (_, i) => ({ fx: x + ((i + 0.5) / n - 0.5) * 0.16 * u + (R() - 0.5) * 0.02 * u, h: (0.2 + R() * 0.14) * u, w: (0.042 + R() * 0.014) * u, lean: (R() - 0.5) * 0.03 * u })).sort((a, b) => b.h - a.h);
    for (const f of flames) {
      const tip = [f.fx + f.lean, y - f.h];
      const path = () => { g.beginPath(); g.moveTo(tip[0], tip[1]); g.bezierCurveTo(f.fx - f.w * 0.5, y - f.h * 0.72, f.fx - f.w * 1.25, y - f.h * 0.3, f.fx - f.w * 0.8, y - f.h * 0.04); g.quadraticCurveTo(f.fx, y + f.h * 0.03, f.fx + f.w * 0.8, y - f.h * 0.04); g.bezierCurveTo(f.fx + f.w * 1.25, y - f.h * 0.3, f.fx + f.w * 0.5, y - f.h * 0.72, tip[0], tip[1]); g.closePath(); };
      if (!g.bezierCurveTo) continue;
      path(); g.fillStyle = grade(g, f.fx - f.w, 0, f.fx + f.w, 0, [[0, c.lit], [0.34, c.mid], [0.74, c.shade], [1, c.deep]]); g.fill();
      // its sprays: a few short dark clefts that rise with it, a light one on its lit side
      if (u >= 30 && g.stroke) {
        g.save(); g.lineCap = 'round'; g.lineWidth = Math.max(0.6, f.w * 0.1);
        for (let i = 0; i < 4; i++) { const k = 0.14 + (i / 4) * 0.62 + R() * 0.08, sx = f.fx + (R() - 0.3) * f.w * 0.9; g.strokeStyle = i === 1 ? tint(c.lit, 0.5) : tint(c.deep, 0.5); g.beginPath(); g.moveTo(sx, y - f.h * k); g.lineTo(sx + f.lean * 0.2 + (R() - 0.5) * f.w * 0.3, y - f.h * (k + 0.16)); g.stroke(); }
        g.restore();
      }
    }
  },
  /** A pine: a bare red trunk, its crown a few flat pads high up, a lesser pad on a bough lower down. */
  pine(g, x, y, u, v) {
    const R = stream(3, v), top = y - (0.44 + R() * 0.06) * u, lean = (R() - 0.5) * 0.07 * u;
    foot(g, x, y, u, 0.2);
    trunk(g, x, y, top, 0.03 * u, 0.019 * u, BARK.red, lean);
    const side = v % 2 ? 1 : -1, by = lerp(y, top, 0.62);
    // the bough and its pad
    poly(g, [[x + lean * 0.6, by], [x + lean * 0.6 + side * 0.14 * u, by - 0.05 * u], [x + lean * 0.6 + side * 0.14 * u, by - 0.064 * u], [x + lean * 0.6, by - 0.024 * u]], BARK.red.shade);
    crown(g, x + lean * 0.6 + side * 0.17 * u, by - 0.075 * u, 0.085 * u, [[0.5, 0.12, 0.7], [-0.5, 0.1, 0.72], [0, -0.2, 0.9]], GREEN.pine, { u, v, n: 3, half: 9, flat: 0.62 });
    // (a crown with some height to it: as flat as it was first drawn, a pine on a hill was the savanna's tree again)
    crown(g, x + lean, top - 0.09 * u, 0.18 * u, ringOf(R, { n: 6, ax: 1.2, ay: 1.05, s0: 0.5, s1: 0.68, core: 2 }), GREEN.pine, { u, v, n: 4, half: 0.35, flat: 0.86 });
  },
  // ---- broadleaf
  /** An oak: wider than it is tall, on a short thick trunk whose boughs show under the crown. */
  oak(g, x, y, u, v) {
    // (its crown stands clear of the ground: sitting on it, an oak was a large bush)
    const R = stream(5, v), r = (0.185 + R() * 0.02) * u, cy = y - (0.34 + R() * 0.02) * u, side = v % 2 ? 1 : -1;
    foot(g, x, y, u, 0.3);
    trunk(g, x, y, cy + r * 0.2, 0.042 * u, 0.03 * u, BARK.brown);
    // two boughs that leave the trunk low and go up into the crown
    trunk(g, x - 0.012 * u, y - 0.1 * u, cy + r * 0.1, 0.016 * u, 0.01 * u, BARK.brown, -side * 0.11 * u);
    trunk(g, x + 0.012 * u, y - 0.12 * u, cy, 0.014 * u, 0.009 * u, BARK.brown, side * 0.13 * u);
    crown(g, x, cy, r, ringOf(R, { n: 7, ax: 1.55, ay: 0.72, s0: 0.5, s1: 0.7, core: 2 }), GREEN.oak, { u, v, n: 5, half: 0.44 });
  },
  /** A beech: a tall narrow crown high on a long smooth grey trunk. */
  beech(g, x, y, u, v) {
    const R = stream(6, v), r = (0.145 + R() * 0.015) * u, cy = y - (0.43 + R() * 0.03) * u;
    foot(g, x, y, u, 0.19);
    trunk(g, x, y, cy, 0.026 * u, 0.017 * u, BARK.grey, (R() - 0.5) * 0.02 * u);
    crown(g, x, cy, r, ringOf(R, { n: 7, ax: 0.8, ay: 1.42, s0: 0.5, s1: 0.66, core: 2 }), GREEN.beech, { u, v, n: 6, half: 0.26 });
  },
  /** A birch: a thin white trunk that shows through a light, loose crown of small rounds. */
  birch(g, x, y, u, v) {
    const R = stream(7, v), r = (0.14 + R() * 0.015) * u, cy = y - (0.4 + R() * 0.03) * u, lean = (R() - 0.5) * 0.05 * u, top = cy - r * 0.7;
    foot(g, x, y, u, 0.15, 0.34);
    const lobes = ringOf(R, { n: 8, ax: 0.98, ay: 1.34, s0: 0.34, s1: 0.48, core: 1 });
    // the rounds behind the trunk, the trunk, the rounds before it
    const back = lobes.filter((l, i) => i % 2 === 0), front = lobes.filter((l, i) => i % 2 === 1);
    crown(g, x + lean * 0.7, cy, r, back, GREEN.birch, { u, v, n: 7 });
    trunk(g, x, y, top, 0.017 * u, 0.008 * u, BARK.white, lean);
    // its marks: short dark bars across the white
    g.fillStyle = 'rgba(46,40,34,.6)';
    for (let i = 0; i < 6; i++) { const k = 0.08 + i * 0.13 + R() * 0.05, bw = lerp(0.017, 0.009, k) * u; g.fillRect(x + lean * k - bw * (R() < 0.5 ? 1 : 0.2), lerp(y, top, k), bw * 0.9, Math.max(0.7, 0.008 * u)); }
    crown(g, x + lean * 0.7, cy, r, front, GREEN.birch, { u, v: v + 1, n: 8 });
  },
  /** A poplar: a column of leaf, no taller than a wood's firs. */
  poplar(g, x, y, u, v) {
    const R = stream(8, v), r = (0.092 + R() * 0.01) * u, cy = y - 0.38 * u;
    foot(g, x, y, u, 0.14, 0.38);
    trunk(g, x, y, cy + r * 1.8, 0.02 * u, 0.014 * u, BARK.grey);
    crown(g, x, cy, r, stackOf(R, { n: 8, lo: 2.3, hi: 3.1, s0: 0.56, s1: 1, sway: 0.1 }), GREEN.poplar, { u, v, n: 9, half: 0.2 });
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
  /**
   * A thorn: small, dense and dark on a short leaning stem, its crown a little heavier on the side it leans to. (A
   * flat crown swept far to one side on a long bare stem was tried: the savanna's tree again, small.)
   */
  thorn(g, x, y, u, v) {
    const R = stream(10, v), side = v % 2 ? 1 : -1, r = (0.1 + R() * 0.012) * u, lean = side * (0.03 + R() * 0.02) * u, top = y - (0.13 + R() * 0.02) * u;
    foot(g, x, y, u, 0.18);
    trunk(g, x, y, top, 0.022 * u, 0.015 * u, BARK.brown, lean);
    const lobes = [[side * 0.86, 0.3, 0.46], [-side * 0.56, 0.26, 0.5], [side * 0.5, -0.1, 0.62], [-side * 0.2, -0.2, 0.6], [side * 0.14, -0.56, 0.6]].sort((p, q) => q[1] - p[1]);
    crown(g, x + lean, top - 0.07 * u, r, lobes, GREEN.thorn, { u, v, n: 11, half: 0.26 });
  },
  /**
   * An elm: its trunk forks low into limbs that spread as they rise, and its crown is widest at the top (a vase).
   * The tree of the plain and of the meadow's edge. (A flat crown on a bare forked trunk was drawn first for the
   * plain: a savanna's tree, on a map that has birch and spruce.)
   */
  elm(g, x, y, u, v) {
    const R = stream(11, v), r = (0.165 + R() * 0.02) * u, top = y - (0.31 + R() * 0.03) * u, lean = (R() - 0.5) * 0.04 * u, c = GREEN.elm;
    foot(g, x, y, u, 0.27, 0.38);
    const fork = lerp(y, top, 0.42);
    trunk(g, x, y, fork, 0.032 * u, 0.025 * u, BARK.brown, lean * 0.4);
    trunk(g, x + lean * 0.4 - 0.008 * u, fork, top, 0.014 * u, 0.009 * u, BARK.brown, -0.085 * u);
    trunk(g, x + lean * 0.4 + 0.008 * u, fork, top, 0.014 * u, 0.009 * u, BARK.brown, 0.09 * u);
    trunk(g, x + lean * 0.4, fork, top - 0.02 * u, 0.012 * u, 0.008 * u, BARK.brown, lean * 0.3);
    // (its rounds: a wide upper row over a narrower lower one)
    const lobes = [[-0.62, 0.42, 0.46 + R() * 0.06], [0.6, 0.44, 0.44 + R() * 0.06], [-1.02, -0.06, 0.52 + R() * 0.08], [1.0, -0.02, 0.5 + R() * 0.08], [0, 0.16, 0.62], [-0.42, -0.4, 0.62 + R() * 0.08], [0.44, -0.44, 0.6 + R() * 0.08], [0.02, -0.66, 0.6 + R() * 0.06]];
    crown(g, x + lean, top - 0.085 * u, r, lobes, c, { u, v, n: 12, half: 0.42 });
  },
  /** A young tree: a thin stem most of its height, and a few leaves at its top. */
  sapling(g, x, y, u, v) {
    const R = stream(12, v), r = (0.048 + R() * 0.008) * u, cy = y - (0.24 + R() * 0.04) * u, lean = (R() - 0.5) * 0.03 * u;
    foot(g, x, y, u, 0.08, 0.28);
    trunk(g, x, y, cy, 0.008 * u, 0.005 * u, BARK.brown, lean);
    crown(g, x + lean, cy - r * 0.2, r, [[0.56, 0.5, 0.56], [-0.6, 0.3, 0.6], [0.1, -0.5, 0.86]], v % 2 ? GREEN.beech : GREEN.birch, { u, v, n: 13, half: 9 });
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
  /**
   * The scrub of the plain: a low grey-green bush, living, a few sprigs standing out of it. (Bare brown twigs through
   * an ochre bush were drawn first: a heap of brushwood, the fourth check — or a fire gone out.)
   */
  scrub(g, x, y, u, v) {
    const R = stream(16, v);
    foot(g, x, y, u, 0.2, 0.3);
    const at = [[x - 0.07 * u, y, 0.05 * u], [x + 0.062 * u, y - 0.004 * u, 0.056 * u], [x - 0.006 * u, y - 0.02 * u, 0.046 * u]].sort((p, q) => p[1] - q[1]);
    at.forEach(([bx, by, r], i) => bush(g, bx, by, r, GREEN.scrub, R, { u, v: v + i, n: 16 }));
    if (g.stroke && u >= 26) {
      g.save(); g.lineCap = 'round'; g.lineWidth = Math.max(0.6, 0.008 * u);
      for (let i = 0; i < 5; i++) { const sx = x + (R() - 0.5) * 0.2 * u, a = (R() - 0.5) * 0.7, len = (0.035 + R() * 0.03) * u, sy = y - (0.07 + R() * 0.025) * u; g.strokeStyle = i % 2 ? GREEN.scrub.lit : GREEN.scrub.mid; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.sin(a) * len, sy - Math.cos(a) * len); g.stroke(); }
      g.restore();
    }
  },
  // ---- rock
  crag(g, x, y, u, v) { rock(g, x, y, u, v, STONE, 17, BLADES.green, 0.4); },
  sandcrag(g, x, y, u, v) { rock(g, x, y, u, v, SANDSTONE, 18, BLADES.dry, 0); },
  /** A boulder, or one and a lesser one beside it, half sunk in the ground. */
  boulder(g, x, y, u, v) {
    const R = stream(19, v), side = v % 2 ? 1 : -1;
    foot(g, x, y, u, 0.2, 0.4);
    const w = (0.07 + R() * 0.035) * u;
    if (v > 1) lump(g, x + side * (w + 0.03 * u), y - 0.004 * u, w * (0.5 + R() * 0.14), w * (0.34 + R() * 0.14), STONE, R, u, 0.4);
    lump(g, x - (v > 1 ? side * 0.02 * u : 0), y, w, w * (0.6 + R() * 0.26), STONE, R, u, 0.5);
    grass(g, x, y, u, w * 1.5, R, BLADES.green, 5);
  },
  // ---- at a shore
  /**
   * Reeds: a stand of stems in the shallows, some with their dark heads; the water's line light at their feet. (On a
   * dark disc, as they were first drawn, a stand was a token set on the lake: a marker.)
   */
  reeds(g, x, y, u, v) {
    const R = stream(20, v), n = 8 + Math.floor(R() * 5);
    if (!g.stroke) return;
    g.save(); g.lineCap = 'round';
    // their reflections: short darker strokes under the water's line
    g.strokeStyle = 'rgba(26,52,50,.2)'; g.lineWidth = Math.max(0.6, 0.014 * u);
    for (let i = 0; i < 5; i++) { const rx = x + (i / 4 - 0.5) * 0.2 * u + (R() - 0.5) * 0.03 * u; g.beginPath(); g.moveTo(rx, y + 0.008 * u); g.lineTo(rx + (R() - 0.5) * 0.01 * u, y + (0.03 + R() * 0.025) * u); g.stroke(); }
    const tips = [];
    for (let i = 0; i < n; i++) {
      const bx = x + (R() - 0.5) * 0.24 * u, h = (0.2 + R() * 0.2) * u, lean = (R() - 0.5) * 0.12 * u + (bx - x) * 0.3;
      g.strokeStyle = ['#7d8f45', '#93a358', '#5e7236', '#869a4c'][Math.floor(R() * 4)]; g.lineWidth = Math.max(0.6, 0.012 * u) * (0.8 + R() * 0.6);
      g.beginPath(); g.moveTo(bx, y + R() * 0.008 * u); g.quadraticCurveTo(bx + lean * 0.25, y - h * 0.6, bx + lean, y - h); g.stroke();
      tips.push([bx + lean, y - h, h]);
    }
    // a leaf or two bent over
    for (let i = 0; i < 2; i++) { const bx = x + (R() - 0.5) * 0.2 * u, h = (0.16 + R() * 0.08) * u, d = (i ? 1 : -1) * (0.08 + R() * 0.05) * u; g.strokeStyle = '#6c8040'; g.lineWidth = Math.max(0.6, 0.011 * u); g.beginPath(); g.moveTo(bx, y); g.quadraticCurveTo(bx + d * 0.3, y - h * 1.2, bx + d, y - h * 0.62); g.stroke(); }
    // the water's line at their feet: two short lights
    g.strokeStyle = 'rgba(220,238,232,.4)'; g.lineWidth = Math.max(0.6, 0.008 * u);
    for (const k of [-0.6, 0.5]) { const lx = x + k * 0.12 * u; g.beginPath(); g.moveTo(lx - 0.035 * u, y + 0.006 * u); g.lineTo(lx + 0.035 * u, y + 0.006 * u); g.stroke(); }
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
 * One stone lying in the ground, its foot's middle at (x, y): `w` half as wide, `h` high. A lump, not a block: its
 * outline a handful of points about the upper half of a round, each its own distance out, joined by curves; lit from
 * the upper left, a darker facet down its right, a bed of the rock across it. No two alike: `R` is its own stream.
 * `moss`: how often moss grows on its top.
 */
function lump(g, x, y, w, h, pal, R, u, moss = 0) {
  const m = 6, pts = [];
  for (let i = 0; i <= m; i++) {
    const a = Math.PI + (i / m) * Math.PI, k = i === 0 || i === m ? 1 : 0.8 + R() * 0.3;
    pts.push([x + Math.cos(a) * w * (i === 0 || i === m ? 1 : 0.82 + R() * 0.22), y + Math.sin(a) * h * k]);
  }
  const path = () => {
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) { const nx = (pts[i][0] + pts[i + 1][0]) / 2, ny = (pts[i][1] + pts[i + 1][1]) / 2; g.quadraticCurveTo(pts[i][0], pts[i][1], nx, ny); }
    g.lineTo(pts[m][0], pts[m][1]); g.quadraticCurveTo(x, y + h * 0.16, pts[0][0], pts[0][1]); g.closePath();
  };
  path(); g.fillStyle = grade(g, x - w, y - h, x + w * 0.7, y, [[0, pal.top], [0.3, pal.lit], [0.68, pal.mid], [1, pal.shade]]); g.fill();
  // its shaded facet: from a point of its top down to its foot on the right
  const k = 3 + Math.floor(R() * 2), top = pts[k];
  g.beginPath(); g.moveTo(top[0], top[1]);
  for (let i = k + 1; i < pts.length - 1; i++) { const nx = (pts[i][0] + pts[i + 1][0]) / 2, ny = (pts[i][1] + pts[i + 1][1]) / 2; g.quadraticCurveTo(pts[i][0], pts[i][1], nx, ny); }
  g.lineTo(pts[m][0], pts[m][1]); g.lineTo(x + w * (0.1 + R() * 0.3), y + h * 0.06); g.closePath();
  g.fillStyle = tint(pal.deep, 0.5); g.fill();
  // the light on its top; a bed across its lit face (a slanting crack, not a level course)
  poly(g, [pts[1], pts[2], pts[3], [lerp(pts[3][0], x, 0.4), lerp(pts[3][1], y, 0.3)], [lerp(pts[1][0], x, 0.3), lerp(pts[1][1], y, 0.2)]], tint(pal.top, 0.46));
  if (g.stroke && w >= 4) { g.strokeStyle = tint(pal.deep, 0.34); g.lineWidth = Math.max(0.5, w * 0.03); g.beginPath(); g.moveTo(x - w * (0.7 + R() * 0.2), y - h * (0.2 + R() * 0.2)); g.lineTo(x + w * (0.02 + R() * 0.2), y - h * (0.34 + R() * 0.3)); g.stroke(); }
  if (g.ellipse && R() < moss) { g.fillStyle = tint(TURF.mid, 0.5); g.beginPath(); g.ellipse(lerp(pts[2][0], pts[3][0], 0.5), lerp(pts[2][1], pts[3][1], 0.5) + h * 0.08, w * 0.3, h * 0.1, -0.3, 0, Math.PI * 2); g.fill(); }
}
/** The grass that grows up a thing's foot at (x, y): `n` short blades across `span` px, in the ground's own colours. */
function grass(g, x, y, u, span, R, cols, n) {
  if (!g.stroke || u < 22) return;
  g.save(); g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const bx = x + ((i + R()) / n - 0.5) * 2 * span, hgt = (0.022 + R() * 0.03) * u, lean = (R() - 0.5) * 0.02 * u;
    g.strokeStyle = cols[i % cols.length]; g.lineWidth = Math.max(0.6, 0.007 * u);
    g.beginPath(); g.moveTo(bx, y + 0.004 * u); g.lineTo(bx + lean, y - hgt); g.stroke();
  }
  g.restore();
}
/**
 * An outcrop of rock: the ground's own rock breaking its surface — one large stone off the middle and lesser ones
 * against it, all low (wider than tall), none squared, none upright, no two alike; the grass of the ground it lies in
 * grown up its foot (`blades`: that ground's colours). (Blocks with flat tops on a pad of green turf were drawn
 * first: dressed stone, standing stones, a quarry's marker, the fourth check read — and pasted on.)
 */
function rock(g, x, y, u, v, pal, n0, blades, moss) {
  const R = stream(n0, v), n = 2 + (v % 2) + (R() < 0.4 ? 1 : 0), side = v % 2 ? 1 : -1;
  foot(g, x, y, u, 0.34, 0.4);
  const big = (0.13 + R() * 0.05) * u, stones = [{ sx: x - side * 0.07 * u, sy: y - 0.012 * u, w: big, h: big * (0.52 + R() * 0.22) }];
  for (let i = 0; i < n; i++) {
    const w = (0.05 + R() * 0.05) * u, d = i % 2 ? -1 : 1;
    stones.push({ sx: x + side * d * (0.1 + R() * 0.08 + (i > 1 ? 0.06 : 0)) * u + (d < 0 ? -side * 0.08 * u : 0), sy: y + (R() - 0.3) * 0.02 * u, w, h: w * (0.46 + R() * 0.32) });
  }
  stones.sort((a, b) => a.sy - b.sy);
  for (const s of stones) lump(g, s.sx, s.sy, s.w, s.h, pal, R, u, moss);
  grass(g, x, y + 0.006 * u, u, 0.3 * u, R, blades, 8);
}

/** The boxes the pictures need about their feet (units of u, as map/relief.mjs RELIEF.tree). */
const BOX = Object.freeze({
  tree: Object.freeze({ left: 0.3, right: 0.3, top: 0.78, bottom: 0.1 }),
  tall: Object.freeze({ left: 0.24, right: 0.24, top: 0.9, bottom: 0.1 }),
  wide: Object.freeze({ left: 0.46, right: 0.46, top: 0.72, bottom: 0.14 }),
  pine: Object.freeze({ left: 0.36, right: 0.36, top: 0.92, bottom: 0.1 }),
  low: Object.freeze({ left: 0.4, right: 0.4, top: 0.4, bottom: 0.14 }),
  rock: Object.freeze({ left: 0.46, right: 0.46, top: 0.34, bottom: 0.17 }),
  reed: Object.freeze({ left: 0.3, right: 0.3, top: 0.5, bottom: 0.1 }),
});
const BOX_OF = Object.freeze({ spruce: 'tall', pine: 'pine', oak: 'wide', beech: 'tree', birch: 'tree', poplar: 'tall', willow: 'wide', elm: 'wide', thorn: 'tree', sapling: 'tree', juniper: 'low', thicket: 'low', gorse: 'low', scrub: 'low', crag: 'rock', sandcrag: 'rock', boulder: 'low', reeds: 'reed' });
/** The kinds that are trees: one of them at most stands on a tile of open land (two were a grove: another terrain). */
export const TREES = Object.freeze(['spruce', 'pine', 'oak', 'beech', 'birch', 'poplar', 'willow', 'elm', 'thorn']);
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
// (the relief's own round crown — 'leaf' — is in no stand: three checks in a row read it as a cabbage. Its fir is.)
export const STANDS = Object.freeze([
  Object.freeze({ name: 'spruce', fir: [['spruce', 0.72], ['fir', 0.28]], leaf: [['birch', 0.7], ['thorn', 0.3]] }),
  Object.freeze({ name: 'fir', fir: [['fir', 0.68], ['spruce', 0.32]], leaf: [['beech', 0.5], ['birch', 0.5]] }),
  Object.freeze({ name: 'pine', fir: [['pine', 0.84], ['fir', 0.16]], leaf: [['birch', 0.62], ['oak', 0.38]] }),
  Object.freeze({ name: 'birch', fir: [['pine', 0.5], ['spruce', 0.5]], leaf: [['birch', 0.76], ['poplar', 0.1], ['elm', 0.14]] }),
  Object.freeze({ name: 'beech', fir: [['fir', 1]], leaf: [['beech', 0.72], ['elm', 0.12], ['oak', 0.16]] }),
  Object.freeze({ name: 'oak', fir: [['fir', 0.6], ['pine', 0.4]], leaf: [['oak', 0.66], ['elm', 0.18], ['thorn', 0.16]] }),
]);
/** How a kind's size stands to the relief's own tree of the same place. */
const SIZE = Object.freeze({ spruce: 1, pine: 1, oak: 1, beech: 1, birch: 0.94, poplar: 1, willow: 1, elm: 1, thorn: 0.9, sapling: 0.9, juniper: 0.9, thicket: 0.9, gorse: 0.86, scrub: 0.86, crag: 0.9, sandcrag: 0.86, boulder: 0.86, reeds: 0.95 });
/** How fast the stands change across the country (noise px a world px): a stand is a few hexes across. */
export const STAND_PACE = 0.085;
/** A wood's rim toward open land: how deep the band is in which it thins (hex radii from the edge), what share of that band's trees are missing, what share of the trees near it are young. */
export const WOOD_RIM = Object.freeze({ band: 0.2, gone: 0.36, young: 0.34 });
/** What share of a wood's trees are young (smaller) anywhere in it. */
export const WOOD_YOUNG = 0.13;
/** Round a village in a wood: how far before the tile's middle (hex radii, on the board before its flattening) a tree may still stand. */
export const WOOD_FRONT = 0.1;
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
  // (a village in the wood: the map draws the wood first and the village over it, so a tree before the village's
  // middle is under its picture but for its foot — a bare trunk stood out below the palisade, "a trunk with no crown",
  // the fifth check. The wood stands behind such a village and to its sides, not before it)
  // (a village, a camp, a free city: every site that is held carries a picture drawn over the wood)
  const village = ring && (t.state === 1 || t.state === 2 || t.state === 5);
  const out = [];
  trees.forEach((tr, i) => {
    const K = rng(hash32(t.q * 31 + i, t.r, 223)), a = K(), b = K(), c = K(), d = K(), e2 = K();
    const ux = tr.x, uy = tr.y / FLATTEN;
    if (village && uy > WOOD_FRONT) return;
    // (how near the wood's rim toward open land this tree stands, in hex radii: the wood thins there, and its trees
    // are younger — a wood that ends in a wall of full-grown trees along a hex's edge draws the grid)
    let rim = Infinity;
    AWAY.forEach(([ax, ay], e) => { if (open[e]) rim = Math.min(rim, APOTHEM - (ux * ax + uy * ay)); });
    if (!ring && rim < WOOD_RIM.band && c < WOOD_RIM.gone) return;
    let kind = pick(tr.kind === 'fir' ? stand.fir : stand.leaf, a);
    // (a willow where a crown stands by the water)
    if (tr.kind !== 'fir' && AWAY.some(([ax, ay], e) => near[e] === 'water' && APOTHEM - (ux * ax + uy * ay) < 0.42) && b < 0.7) kind = b < 0.5 ? 'willow' : 'poplar';
    const young = d < (rim < WOOD_RIM.band * 1.6 ? WOOD_RIM.young : WOOD_YOUNG);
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
  grassland: Object.freeze({ chance: 0.5, more: 0.42, most: 0.3, mix: Object.freeze([['oak', 0.18], ['beech', 0.11], ['birch', 0.14], ['elm', 0.08], ['thorn', 0.1], ['poplar', 0.05], ['thicket', 0.2, true], ['sapling', 0.07, true], ['boulder', 0.07, true]]) }),
  plains: Object.freeze({ chance: 0.4, more: 0.3, most: 0.2, mix: Object.freeze([['elm', 0.16], ['oak', 0.06], ['thorn', 0.14], ['scrub', 0.4, true], ['sandcrag', 0.16, true], ['juniper', 0.08, true]]) }),
  // (no tree on a hill: one stood alone on an open slope through two checks — a landmark —, whatever said how
  // wooded the country was; a hill's own are its rocks, its juniper and its gorse)
  hills: Object.freeze({ chance: 0.56, more: 0.4, most: 0.25, mix: Object.freeze([['crag', 0.3, true], ['juniper', 0.22, true], ['gorse', 0.24, true], ['boulder', 0.14, true], ['thicket', 0.1, true]]) }),
});
/**
 * Reeds: how often an edge of water toward land carries them (`chance`), how far inside the water's hex they stand
 * (`inside`: hex radii from the edge — the shallows), how far apart along the edge the stands of one fringe are
 * (`step`), and what share of a fringe's places is a gap (`gap`). A fringe is three or four small stands strung
 * along the edge (two stands a lake, each by itself, were tokens set on the water: the fourth check).
 */
// (`off`: at an edge next to a site's edge, how far past the edge's middle, away from the site, a stand must lie)
export const SHORE = Object.freeze({ chance: 0.56, inside: Object.freeze([0.1, 0.2]), step: 0.2, gap: 0.2, off: 0.03 });
/** How often a tree at a corner by the water is a willow (a meadow's). */
export const WILLOW = 0.6;
/** How far over its own tile's upper edge the top of a tree's picture may reach (hex radii, on screen). */
export const TREE_OVER = 0.12;
/** How fast the country turns from open to wooded and back (noise px a world px). */
export const PARK_PACE = 0.11;
/** From how wooded a stretch of open country is (0 … 1, as that noise says) a tree may stand on it. */
export const PARK_TREES = 0.5;
/**
 * Where on a tile a thing may stand, as the six corners of the hex (unit vectors before the flattening, and whether a
 * tall thing may stand there). The lanes from the middle to the edges' middles stay free between them.
 *
 * A tree stands toward one of the two lower corners at the tile's sides and nowhere else: well to the side of the
 * middle, and so low on its tile that its crown ends under the tile's own upper edges. Toward the top or an upper
 * corner its crown stood over those edges and over the point where three tiles meet — over a border's line where one
 * runs there (its dashes crossed the crown), and as a tree planted on a boundary: the fifth check. Low things — a
 * bush, a rock — stand toward any corner.
 */
const CORNERS = Object.freeze([-90, -30, 30, 90, 150, -150].map((deg) => { const a = (deg * Math.PI) / 180; return Object.freeze({ x: Math.cos(a), y: Math.sin(a), tall: deg === 30 || deg === 150, e: deg }); }));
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
  // (what lies beyond each edge: the viewer's own village, nothing painted — the survey's fringe counts as that: its
  // ground fades into the chart's paper —, a site (another's village, a ring of stones nobody holds: its picture
  // reaches over its tile's edge, and a ring's stones must be seen), water, land)
  const near = EDGE_DIRS.map(([dq, dr]) => { const q = t.q + dq, r = t.r + dr, nb = tileAt(q, r), name = nameAt(q, r); return nb?.hero && nb.state === 1 ? 'H' : name === null || name === undefined || name === 'cloud' || !paints(q, r) || nb?.fringe ? '-' : nb && nb.site !== undefined ? 'S' : name === 'water' ? 'w' : 'l'; }).join('');
  if (near.includes('H')) return null;
  const key = `${t.q},${t.r}|${t.name}|${near}`;
  if (stands.has(key)) return stands.get(key);
  const K = rng(hash32(t.q, t.r, 229)), out = [];
  if (t.name === 'water') {
    AWAY.forEach(([ax, ay], e) => {
      // (toward open land only: a village's picture — its fields, its ring — reaches over its tile's edge onto the
      // water's, and reeds there stood on a field)
      if (near[e] !== 'l') return;
      // (every number of the edge is drawn whether its fringe grows or not: an edge's reeds are its own)
      const k = K(), m = 3 + Math.floor(K() * 2), start = (K() - 0.5) * 0.16, picks = Array.from({ length: 4 }, () => [K(), K(), K(), K()]);
      const wooded = slowAt(t.x + ax * RADIUS, t.y + ay * RADIUS * FLATTEN, PARK_PACE, 9, 141);
      // (at an edge next to a site's: only the half of the fringe that lies away from the site — a village's fields
      // lie round it and reach onto the water's tile at that corner, and reeds stood at the end of a field. Seen in
      // the photographs, 2026-11-19. None at all there took the reeds off every lake a village stands by: the sixth
      // check — "for the shore, more items went backwards". `toward`: for each such neighbour, which way along this
      // edge it lies)
      const toward = [(e + 1) % 6, (e + 5) % 6].filter(n => near[n] === 'S').map(n => -ay * AWAY[n][0] + ax * AWAY[n][1]);
      if (toward.length === 2) return;
      if (k > SHORE.chance * (0.5 + wooded)) return;
      for (let j = 0; j < m; j++) {
        const [a1, a2, a3, a4] = picks[j];
        if (a4 < SHORE.gap) continue;
        const along = start + (j - (m - 1) / 2) * SHORE.step + (a1 - 0.5) * 0.08, d = APOTHEM - lerp(SHORE.inside[0], SHORE.inside[1], a2);
        if (toward.some(s => along * s > -SHORE.off)) continue;
        // (no taller than a house's eaves: half as tall again, reeds stood over the roofs of the town at their shore)
        out.push({ x: ax * d - ay * along, y: (ay * d + ax * along) * FLATTEN, s: 0.36 + a3 * 0.26, kind: 'reeds', variant: (Math.floor(a3 * 97) + j) % FLORA_VARIANTS });
      }
    });
  } else {
    const wooded = slowAt(t.x, t.y, PARK_PACE, 9, 141), drift = slowAt(t.x, t.y, 0.3, 201, 77);
    let n = 0;
    if (K() < table.chance * (0.2 + 1.6 * wooded)) { n = 1; if (K() < table.more * (0.4 + wooded)) { n = 2; if (K() < table.most) n = 3; } }
    // (a corner next to an edge beyond which nothing is painted stays free — a tree there stood on the chart's paper
    // — and so does a corner next to a site: a crown there stood before a village or hemmed in a ring of stones)
    const free = CORNERS.map((c, i) => i).filter(i => CORNER_EDGES[i].every(e => near[e] !== '-' && near[e] !== 'S'));
    const lows = table.mix.filter(m => m[2]), seen = new Map();
    let tree = false;
    for (let j = 0; j < n && free.length; j++) {
      // (the kinds drift as the small things do: one stretch of country has oaks, the next birches)
      let p = (drift + (K() - 0.5) * 0.5 + 1) % 1, kind = table.mix[table.mix.length - 1][0], low = false;
      for (const [name, share, isLow] of table.mix) { if (p < share) { kind = name; low = !!isLow; break; } p -= share; }
      const again = K();
      // (one tree at most to a tile: a second thing is a bush or a rock — two trees were a grove, another terrain.
      // And a tree stands in company: where the country is as wooded as on average or more — parkland, a tree on
      // tile after tile —; in open country what stands is a bush or a rock. One tree alone on a bare hill was a
      // landmark: the fifth and the sixth check)
      if (!low && (tree || wooded < PARK_TREES)) { if (!lows.length) continue; kind = lows[Math.floor(again * lows.length)][0]; low = true; }
      const can = free.filter(i => low || CORNERS[i].tall);
      if (!can.length) continue;
      const ci = can[Math.floor(K() * can.length)], c = CORNERS[ci];
      free.splice(free.indexOf(ci), 1);
      // (a meadow's tree at a corner by the water is, more often than not, a willow)
      const wet = K();
      if (!low && t.name === 'grassland' && CORNER_EDGES[ci].some(e => near[e] === 'w') && wet < WILLOW) kind = 'willow';
      if (!low) tree = true;
      // (well inside the tile: a crown at a hex's corner stood on the lines that meet there)
      const turn = (K() - 0.5) * 0.44, rad = 0.5 + K() * 0.18, cx = c.x * Math.cos(turn) - c.y * Math.sin(turn), cy = c.x * Math.sin(turn) + c.y * Math.cos(turn);
      // (no two of a kind on a tile are one picture: the second takes the next. And no two tiles side by side begin
      // with one picture: a tile's first is one of three by a number no neighbour shares — the hexes fall into three
      // sets none of which touches itself —, the fourth now and then. Two crags of one picture in neighbouring hexes
      // were "the same slab cluster twice", the fifth check)
      const size = (0.84 + K() * 0.22) * (SIZE[kind] ?? 1), drawn = K() < 0.2 ? 3 : (((t.q - t.r) % 3) + 3) % 3, was = seen.get(kind), variant = was ? (was.first + was.n) % FLORA_VARIANTS : drawn;
      seen.set(kind, was ? { first: was.first, n: was.n + 1 } : { first: drawn, n: 1 });
      let px = cx * rad, py = cy * rad;
      if (!low) {
        // (a tree's foot so far before the middle, by the tree's own height, that its crown ends at its tile's
        // upper edge — over it by `TREE_OVER` at most; and not nearer the lane to the lower edge than it stood)
        const reach = (BOX[BOX_OF[kind]]?.top ?? 0.8) * size, edge = FLATTEN * (1 - (Math.abs(px) / (Math.sqrt(3) / 2)) * 0.5), need = Math.min(0.5, (reach - edge - TREE_OVER) / FLATTEN);
        if (py < need) { py = need; if (Math.abs(px) < py * 1.04) px = (px < 0 ? -1 : 1) * py * 1.04; }
      }
      out.push({ x: px, y: py * FLATTEN, s: size, kind, variant });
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
const CAST = Object.freeze({ spruce: 0.2, pine: 0.24, oak: 0.34, beech: 0.24, birch: 0.2, poplar: 0.17, willow: 0.32, elm: 0.3, thorn: 0.2, sapling: 0.08, juniper: 0.16, thicket: 0.3, gorse: 0.22, scrub: 0.2, crag: 0.32, sandcrag: 0.3, boulder: 0.2, reeds: 0 });
/** The dark of a shadow on each kind of ground: the meadow's and the hill's green dark, the plain's brown (a green shadow on straw was a stain). */
const SHADOW = Object.freeze({ plains: '54,42,16' });
/**
 * The shadows of what stands on open land, laid on the ground of `tiles` through `g` (world px): each thing's own,
 * to its lower right, soft to its edge — as a wood's trees have theirs (map/relief.mjs paintWoodFloor). Called where
 * the land's detail is laid (a province's ground, made once). The options as `landStanding`'s; `muted(t)`: a tile out
 * of sight has a fainter one. Returns how many were laid.
 */
export function floraGround(g, tiles, { nameAt, paints, use, tileAt, muted = () => false, standing = landStanding } = {}) {
  if (!g?.ellipse || !g.createRadialGradient || !tiles?.length) return 0;
  let laid = 0;
  for (const t of tiles) {
    // (`standing`: what says what stands on a tile — `landStanding`, or the caller's own over it: the living map's
    // keeps what stands off a keep's tile)
    const list = standing(t, { nameAt, paints, use, tileAt });
    if (!list) continue;
    for (const pc of list) {
      const w = CAST[pc.kind] ?? 0;
      if (!(w > 0)) continue;
      const rx = w * pc.s * RADIUS, tx = t.x + (pc.x + 0.1 * pc.s) * RADIUS, ty = t.y + (pc.y + 0.03 * pc.s) * RADIUS, a = muted(t) ? 0.2 : 0.36, dark = SHADOW[t.name] ?? '18,38,20';
      const gr = g.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
      gr.addColorStop(0, `rgba(${dark},${a})`); gr.addColorStop(1, `rgba(${dark},0)`);
      g.save(); g.translate(tx, ty); g.rotate(0.2); g.scale(1, 0.44); g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, rx, rx, 0, 0, Math.PI * 2); g.fill(); g.restore();
      laid++;
    }
  }
  return laid;
}
