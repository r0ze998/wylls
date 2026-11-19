// The living map's ways of building (workstream 07, living/detail/): a town is not a row of one house, and a town of
// one nation is not a town of another with its roofs repainted.
//
// The owner's words (2026-11-19): "アイテムも、増やして欲しい。城や森とか街とかなど civ7 参考にして増やして". This
// file is the towns and the castles.
//
// What the map had: every house the same gabled box in two sizes; every tower the same drum under the same cone; six
// nations told apart by the colour of their roofs alone. What a picture of a village says is two facts of the record —
// its tier and its nation — and that does not change: nothing here adds a building that would claim a third (no
// smithy, no chapel, no granary: a village's buildings are recorded, and those the record holds are the annexes the
// map already draws). What changes is HOW the recorded thing is drawn:
//
//   a house       its own measures (from where it stands in its village and the village's own number): the pitch of
//                 its roof, a second storey here and there, a chimney or none, the tone of its roof and of its wall;
//                 one in so many under a hipped roof; a lean-to against a few
//   a nation      ONE civilization, six ways of building it (the game's own words: one civilization, six factions):
//                 the same kit and one family of buildings — walls of plaster, stone or boards under pitched roofs,
//                 round towers, a square keep — and of each nation how steep it roofs, what its walls are of, how
//                 thick and tall it builds a tower and how it tops one. Told apart by silhouette and by light and
//                 dark before colour (what reads at twenty to sixty px, in that order: the outline of a roof and of a
//                 tower's head, the roof's value, the wall's value, proportion):
//                   Aster     plaster and timber under steep gables; a tower's cone on a ring of corbels
//                   Borealis  the steepest roofs, tall narrow houses; slim tall towers under needle roofs
//                   Cinder    sand-coloured stone under low hipped roofs; broad squat towers with battlements, a keep
//                             with turrets at its corners
//                   Dunmar    grey stone; towers and keep with a timber gallery under a low roof
//                   Ember     walls of dark stone, tall houses; roofs set back within battlements — a tower's cone
//                             rises from behind its merlons, the keep's great gabled roof likewise
//                   Fjordal   boarded long houses whose roofs come low; towers boarded above their stone foot, under
//                             a steep roof that flares at the eave
//   a gate        a walled town's gate is a gatehouse wall with its arch between two towers
//
// What was drawn first and taken out after the fourth independent check of the photographs (2026-11-19): a dome on
// Ember's towers and keep (read, rightly, as a grain silo and as a temple: a store and a shrine are buildings no
// record holds — and as another culture's building among five of one family: the nations are one civilization); a
// second eave half way up Fjordal's caps (a pagoda: the same two faults); a pennon on every one of Cinder's towers (a
// flag says who holds a thing: the banner on the hall is the village's one); a pole on Borealis's spires (an aerial);
// a beam with a little roof across a palisade's gate (wider than any house of the village). And after the fifth
// check: Ember's walls of white lime under its white roofs (an unpainted model: white on white), and the small
// gabled house its towers carried (a dovecote, a birdhouse on a post). And after the sixth: Ember's walls of brick (a
// white nation read salmon, its wall the colour of its palisade — a dark stone of no hue now), and the bare stone on
// the heads of Cinder's roofless towers (the nation's yellow was gone from its skyline: the walk within a parapet is
// roofed flat in the nation's colour now).
//
// A province's keep (map/village.mjs paintFortress) is ONE building that changes hands: the nation that holds it is
// told by the colour of its roofs and by the standard the board flies over it, as it always was. It is not rebuilt in
// its holder's way of building when it is taken (six nations' tops on it were "one body wearing six hats", the fourth
// check). What a keep has of its own is where it stands: by a number of its own (`look`, from its province) it is
// one of three builds — the kit's, one with corbelled towers and turrets at the great tower's corners, one with
// timber galleries — each under roofs in its holder's colours, each with the flat head the board plants the standard on.
// The approach (the record: workstreams/07-player-experience/living-map/ITEMS.ja.md): a table of styles looked up by
// the facts (tier, nation), shared forms re-shaped and re-toned rather than a set of buildings per nation, variants by
// a hash of the place — after the open-source projects read for this (freeciv's city styles by size, Wesnoth's
// village and castle families, 0 A.D.'s wall sets, FreeCol's settlement keys). No code or art of theirs is here.
import { VILLAGE_PALETTE } from '../../map/village.mjs';
import { hash32, rng } from './noise.mjs';

const { WOOD, STONE, F } = VILLAGE_PALETTE;

/** Walls of other stuff than the kit's plaster (the kit's WALL: `{lit, mid, shade, dark, timber, line}`). */
const WALLS = Object.freeze({
  sand: Object.freeze({ lit: '#ecd9a6', mid: '#d6c28c', shade: '#b39c66', dark: '#8a774a', timber: '#6a4c30', line: 'rgba(66,50,24,.62)' }),
  rubble: Object.freeze({ lit: '#cfc9bb', mid: '#b4ae9f', shade: '#8a8578', dark: '#66625a', timber: '#55504a', line: 'rgba(46,42,36,.64)' }),
  // (a dark stone without a hue of its own: the nation's roofs are what is coloured — brick, tried first, made a
  // white nation salmon, between one neighbour's red and another's orange: the sixth check)
  flint: Object.freeze({ lit: '#aca597', mid: '#948d80', shade: '#736d62', dark: '#544f47', timber: '#4a4138', line: 'rgba(40,34,28,.66)' }),
  board: Object.freeze({ lit: '#b98f5e', mid: '#9a7446', shade: '#74552f', dark: '#523a1f', timber: '#4a321a', line: 'rgba(40,26,12,.7)' }),
});
/** Stone of another colour than the kit's (the kit's STONE: `{top, lit, mid, shade, dark, line}`), for a keep. */
const STONES = Object.freeze({
  sand: Object.freeze({ top: '#f1e3b6', lit: '#e8d6a0', mid: '#d2bd84', shade: '#aa945e', dark: '#847045', line: 'rgba(66,50,24,.6)' }),
  rubble: Object.freeze({ top: '#dcdbd2', lit: '#cfcec4', mid: '#b2b1a6', shade: '#89887d', dark: '#65645b', line: 'rgba(44,42,38,.62)' }),
  flint: Object.freeze({ top: '#bcb5a7', lit: '#a8a092', mid: '#8e877a', shade: '#6d675d', dark: '#4f4a43', line: 'rgba(40,34,28,.64)' }),
});
/** The same stone laid as a wash over what the kit has drawn in its own (a tower's drum, a wall's ring). */
const WASH = Object.freeze({ sand: 'rgba(206,166,80,.3)', rubble: 'rgba(108,114,122,.36)', flint: 'rgba(66,60,52,.5)' });
/** The stones so much darker than the kit's that the kit's own light on a keep's face (it fades from near white) is laid over. */
const DARK_STONE = new Set(['flint']);
const BOARD = WALLS.board;
/**
 * The six ways of building, by the nation's number. `house`: how steep a roof is against the kit's own (`pitch`), how
 * tall a wall (`wall`), how long a house (`long`), what share of the houses have a second storey (`tall`), are under
 * a hipped roof (`hip`), show their timber frame (`frame`). `of`: what its houses' walls are of (null: the kit's
 * plaster). `stone`: the colour of its stone (null: the kit's). `tower`: how it tops a tower (`style`), and the cone,
 * the girth and the height against the kit's (a cone of 0: the top is all the style's own). `keep`: how it tops a
 * keep (`style`), and the cap, the width and the height against the kit's.
 */
const S = (o) => Object.freeze({ ...o, house: Object.freeze(o.house), tower: Object.freeze(o.tower), keep: Object.freeze(o.keep) });
export const STYLES = Object.freeze([
  S({ name: 'timber-and-cone', house: { pitch: 1.08, wall: 1, long: 1, tall: 0.22, hip: 0.06, frame: 0.8 }, of: null, stone: null,
    tower: { style: 'collar', cone: 1.08, r: 1, h: 1 }, keep: { style: 'cap', cap: 1, a: 1, h: 1 } }),
  S({ name: 'needle', house: { pitch: 1.42, wall: 0.92, long: 0.92, tall: 0.42, hip: 0, frame: 0.12 }, of: null, stone: null,
    tower: { style: 'needle', cone: 1.7, r: 0.84, h: 1.14 }, keep: { style: 'cap', cap: 1.55, a: 0.9, h: 1.1 } }),
  S({ name: 'block', house: { pitch: 0.72, wall: 1.06, long: 1.06, tall: 0.1, hip: 0.8, frame: 0 }, of: 'sand', stone: 'sand',
    tower: { style: 'flat', cone: 0, r: 1.16, h: 0.9 }, keep: { style: 'turrets', cap: 0, a: 1.06, h: 0.94 } }),
  S({ name: 'gallery', house: { pitch: 0.9, wall: 1.04, long: 1, tall: 0.16, hip: 0.2, frame: 0 }, of: 'rubble', stone: 'rubble',
    tower: { style: 'hoard', cone: 0, r: 1.06, h: 1 }, keep: { style: 'hoard', cap: 0.6, a: 1, h: 1 } }),
  S({ name: 'flint', house: { pitch: 1.02, wall: 1.04, long: 0.96, tall: 0.4, hip: 0, frame: 0 }, of: 'flint', stone: 'flint',
    tower: { style: 'crown', cone: 0, r: 1, h: 1.04 }, keep: { style: 'saddle', cap: 0.92, a: 1, h: 1 } }),
  S({ name: 'board', house: { pitch: 1.22, wall: 0.84, long: 1.1, tall: 0.08, hip: 0, frame: 0 }, of: 'board', stone: null,
    tower: { style: 'timber', cone: 1.16, r: 1.02, h: 0.96 }, keep: { style: 'timber', cap: 1.2, a: 1, h: 1 } }),
]);
/**
 * The builds of a province's keep, by the keep's own number (0: the kit's one fortress): how its towers are topped
 * (`tower`: a style, and the cone against the kit's — every build keeps a roof, for the roofs' colour says who holds
 * the keep) and its great tower (`keep`: a style; its flat head stays, the board plants the holder's standard on it).
 */
export const FORTS = Object.freeze([
  null,
  Object.freeze({ name: 'corbelled', tower: Object.freeze({ style: 'collar', cone: 1.04 }), keep: 'turrets' }),
  Object.freeze({ name: 'galleried', tower: Object.freeze({ style: 'hoard', cone: 0 }), keep: 'hoard' }),
]);
/** A house of a village without a nation's way (none is known for it): the kit's own measures, a storey more here and there. */
const PLAIN = Object.freeze({ pitch: 1, wall: 1, long: 1, tall: 0.22, hip: 0, frame: 0.34 });
/**
 * A house's own measures: what share carry a chimney, how far a roof's pitch may stand off its nation's, how far the
 * tone of a roof and of a wall may stand off the nation's (lighter or darker: weathered, or new), what share of the
 * houses that may have one (`shedFrom`: those toward the village's east side, clear of its market) have a lean-to,
 * how much of its nation's pitch the hall takes.
 */
export const HOUSES = Object.freeze({ chimney: 0.46, pitch: Object.freeze([0.9, 1.14]), tone: 0.1, shed: 0.5, shedFrom: 0.28, hall: Object.freeze([0.86, 1.18]) });

// ------------------------------------------------------------------ whose village is being drawn
let now = null;
/** `map/village.mjs` calls these round a village and round a fortress: what is drawn between them is that one's. */
export function begin(what) { now = what && typeof what === 'object' ? what : null; }
export function end() { now = null; }
/** The style of what is being drawn, or null (a thing drawn outside a village; a province's keep, which is no nation's building). */
export const styleNow = () => (now && !now.fortress && Number.isInteger(now.faction) ? STYLES[now.faction] ?? null : null);
/** A stream of numbers for the house at ground point (gx, gy) of the village being drawn. */
const houseStream = (gx, gy, layer) => rng(hash32(Math.round(gx * 997) + (now?.look ?? 0) * 7919, Math.round(gy * 991) + (now?.tier ?? 0) * 31, layer));
/**
 * The own numbers of the house at ground point (gx, gy) of the village being drawn: `{pitch (against the kit's),
 * tall, chimney, hip, frame, tone (−1 … 1)}`. The same for whoever asks (the kit's `shape`, the detail's painter).
 */
export function houseOf(o) {
  const H = styleNow()?.house ?? PLAIN, K = houseStream(o?.gx ?? 0, o?.gy ?? 0, 307), a = K(), b = K(), c = K(), d = K(), e = K(), f = K();
  return { pitch: H.pitch * (HOUSES.pitch[0] + a * (HOUSES.pitch[1] - HOUSES.pitch[0])), tall: b < H.tall, chimney: c < HOUSES.chimney, hip: d < H.hip, tone: e * 2 - 1, frame: f < H.frame };
}

// ------------------------------------------------------------------ tones
const rgbOf = (c) => {
  const s = String(c);
  if (s[0] === '#' && s.length === 7) { const n = parseInt(s.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(s);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
/** A colour a share `k` lighter (toward a warm white) or, `k` below 0, darker (toward a dark brown); what is no plain colour is left. */
export function toned(c, k) {
  const v = rgbOf(c);
  if (!v || !k) return c;
  const to = k > 0 ? [255, 246, 224] : [40, 22, 12], t = Math.min(1, Math.abs(k));
  return `rgb(${v.map((x, i) => Math.round(x + (to[i] - x) * t)).join(',')})`;
}
const kept = new WeakMap();
/** A palette (a roof's, a wall's) a step of tone off, kept by the palette and the step: `step` −2 … 2. */
function palette(of, step, each) {
  if (!of || !step) return of;
  let by = kept.get(of);
  if (!by) kept.set(of, (by = new Map()));
  if (!by.has(step)) by.set(step, Object.freeze(Object.fromEntries(Object.entries(of).map(([key, c]) => [key, toned(c, each * step * (key === 'line' || key === 'deep' || key === 'dark' ? 0.4 : 1))]))));
  return by.get(step);
}
const stepOf = (tone) => Math.max(-2, Math.min(2, Math.round(tone * 2)));

/**
 * What the kit is given back before it draws a house, a tower, a keep or a ring (map/village.mjs `shape`): the
 * options as asked, re-shaped by the nation's way of building and — a house — by the house's own numbers. Outside a
 * village (`begin` … `end`) nothing is changed: a storehouse, a watchtower's footing and a fort are what they were.
 * A province's keep is re-shaped by its own number alone (`FORTS`), whoever holds it.
 */
export function shape(kind, o) {
  if (!now || !o) return o;
  if (now.fortress) {
    // (a province's keep: its build by its own number, never by its holder; its measures the kit's own)
    const B = FORTS[now.look] ?? null;
    if (!B) return o;
    if (kind === 'tower' && (o.cone ?? 0.2) > 0) return { ...o, cone: (o.cone ?? 0.2) * B.tower.cone, style: B.tower.style };
    if (kind === 'keep') return { ...o, style: B.keep };
    return o;
  }
  const St = styleNow();
  if (kind === 'house') {
    const N = houseOf(o), H = St?.house ?? PLAIN, wall = o.wall ?? (St?.of ? WALLS[St.of] : undefined);
    // (the hall keeps its measures but for a little of its nation's pitch: the banner on its ridge and the smoke of
    // its chimney are placed by the kit's own numbers. Its roof is the nation's colour as it is)
    if (o.timber) return { ...o, rh: (o.rh ?? 0.1) * Math.max(HOUSES.hall[0], Math.min(HOUSES.hall[1], H.pitch)), wall, form: null };
    const step = stepOf(N.tone);
    return {
      ...o,
      rh: (o.rh ?? 0.1) * N.pitch,
      h: (o.h ?? 0.11) * H.wall * (N.tall ? 1.4 : 1),
      ha: (o.ha ?? 0.13) * H.long,
      chimney: N.chimney,
      roof: palette(o.roof, step, HOUSES.tone / 2),
      wall: wall ? palette(wall, -step, HOUSES.tone / 4) : wall,
      form: N.hip ? 'hip' : null,
    };
  }
  if (!St) return o;
  if (kind === 'tower') {
    // (a drum that carries no roof is a footing, not a tower: left as it is)
    if (!((o.cone ?? 0.2) > 0)) return o;
    return { ...o, cone: (o.cone ?? 0.2) * St.tower.cone, r: (o.r ?? 0.075) * St.tower.r, h: (o.h ?? 0.3) * St.tower.h, style: St.tower.style };
  }
  if (kind === 'keep') return { ...o, cap: (o.cap ?? 0.22) * St.keep.cap, a: (o.a ?? 0.2) * St.keep.a, h: (o.h ?? 0.42) * St.keep.h, stone: St.stone ? STONES[St.stone] : o.stone, style: St.keep.style };
  if (kind === 'ring') return o.stone && St.stone ? { ...o, style: St.stone } : o;
  return o;
}

// ------------------------------------------------------------------ a house under a hipped roof
const poly = (g, pts, fill, stroke = null, lw = 0) => {
  g.beginPath();
  pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
};
const line = (g, pts, stroke, lw) => { g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); };
const grade = (g, p0, p1, c0, c1) => { const gr = g.createLinearGradient?.(p0[0], p0[1], p1[0], p1[1]); if (!gr?.addColorStop) return c0; gr.addColorStop(0, c0); gr.addColorStop(1, c1); return gr; };
/** A fill across a round thing from its lit left to its shaded right. */
const across = (g, x0, x1, c0, c1, c2) => { const gr = g.createLinearGradient?.(x0, 0, x1, 0); if (!gr?.addColorStop) return c1; gr.addColorStop(0, c0); gr.addColorStop(0.5, c1); gr.addColorStop(1, c2); return gr; };

/**
 * A house under a hipped roof, drawn as the kit draws its gabled one (map/village.mjs `house`: the same walls, door
 * and window, the same tones of the roof) — its ridge shorter than the house, a slope at each end. `o`: the geometry
 * the kit hands a form's painter. Returns what the detail's own house painter needs of it: the slope that faces the
 * viewer most (`near`: `[eave0, eave1, ridge1, ridge0]`) and the end slope that shows (`hip`: three points).
 */
export function hipHouse(g, o) {
  const { u, lw, q, ha, hb, h, rh, along, roof, wall, door, chimney, eave: e = 0.028, ez = 0.012 } = o;
  poly(g, [q(ha, -hb, 0), q(ha, hb, 0), q(ha, hb, h), q(ha, -hb, h)], wall.shade, wall.line, lw);
  poly(g, [q(-ha, hb, 0), q(ha, hb, 0), q(ha, hb, h), q(-ha, hb, h)], wall.lit, wall.line, lw);
  if (door) {
    const d0 = along === 'a' ? ha * 0.3 : -ha * 0.1, dw = Math.min(0.03, ha * 0.24);
    poly(g, [q(d0 - dw, hb, 0), q(d0 + dw, hb, 0), q(d0 + dw, hb, h * 0.62), q(d0 - dw, hb, h * 0.62)], '#553c22', wall.line, lw * 0.8);
  }
  poly(g, [q(ha, -hb * 0.35, h * 0.38), q(ha, hb * 0.2, h * 0.38), q(ha, hb * 0.2, h * 0.74), q(ha, -hb * 0.35, h * 0.74)], 'rgba(40,30,18,.7)');
  const A = ha + e, B = hb + e, z0 = h - ez, z1 = h + rh;
  let near, hip, r0, r1;
  if (along === 'a') {
    const k = Math.min(B, A * 0.7);
    r0 = q(-(A - k), 0, z1); r1 = q(A - k, 0, z1);
    poly(g, [q(-A, -B, z0), q(A, -B, z0), r1, r0], roof.deep, roof.line, lw);
    poly(g, [q(-A, -B, z0), q(-A, B, z0), r0], roof.deep, roof.line, lw);
    near = [q(-A, B, z0), q(A, B, z0), r1, r0]; hip = [q(A, -B, z0), q(A, B, z0), r1];
    poly(g, hip, roof.shade, roof.line, lw);
    poly(g, near, grade(g, near[3], near[0], roof.lit, roof.mid), roof.line, lw);
  } else {
    const k = Math.min(A, B * 0.7);
    r0 = q(0, -(B - k), z1); r1 = q(0, B - k, z1);
    poly(g, [q(-A, -B, z0), q(-A, B, z0), r1, r0], roof.deep, roof.line, lw);
    poly(g, [q(-A, -B, z0), q(A, -B, z0), r0], roof.deep, roof.line, lw);
    near = [q(A, -B, z0), q(A, B, z0), r1, r0]; hip = [q(-A, B, z0), q(A, B, z0), r1];
    poly(g, near, grade(g, near[3], near[0], roof.mid, roof.shade), roof.line, lw);
    poly(g, hip, roof.lit, roof.line, lw);
  }
  line(g, [r0, r1], roof.ridge, lw * 1.5);
  line(g, [r1, q(A, B, z0)], roof.ridge, lw * 0.9);
  if (chimney) {
    const c = along === 'a' ? q(-ha * 0.3, -hb * 0.1, h + rh * 0.86) : q(-ha * 0.1, -hb * 0.3, h + rh * 0.86), w = 0.022 * u, hh = 0.085 * u;
    poly(g, [[c[0] - w, c[1]], [c[0] + w, c[1]], [c[0] + w, c[1] - hh], [c[0] - w, c[1] - hh]], STONE.mid, STONE.line, lw * 0.8);
    poly(g, [[c[0], c[1]], [c[0] + w, c[1]], [c[0] + w, c[1] - hh], [c[0], c[1] - hh]], STONE.shade);
  }
  return { near, hip };
}

/**
 * A lean-to against a house's shaded wall: the house's own roof carried on down over a low room (an outshot, not a
 * shed standing by itself). `o`: a house's geometry (as the detail's house painter has it); drawn after the house,
 * at its lower right.
 */
export function leanTo(g, o) {
  const { lw, q, ha, hb, h, roof, wall } = o;
  const w = Math.min(0.055, ha * 0.46), bs = hb * 0.62, hs = h * 0.46, hi = h * 0.9, e = 0.012;
  // its shadow, its end wall (shaded), its front wall (in the light), its roof
  poly(g, [q(ha, -bs, 0), q(ha + w + hs, -bs, 0), q(ha + w + hs, bs, 0), q(ha, bs, 0)], 'rgba(34,26,14,.2)');
  poly(g, [q(ha + w, -bs, 0), q(ha + w, bs, 0), q(ha + w, bs, hs), q(ha + w, -bs, hs)], wall.shade, wall.line, lw);
  poly(g, [q(ha, bs, 0), q(ha + w, bs, 0), q(ha + w, bs, hs), q(ha, bs, hi)], wall.lit, wall.line, lw);
  const slope = [q(ha + w + e, -bs - e, hs - 0.006), q(ha + w + e, bs + e, hs - 0.006), q(ha, bs + e, hi), q(ha, -bs - e, hi)];
  poly(g, slope, grade(g, slope[3], slope[0], roof.mid, roof.shade), roof.line, lw);
  return slope;
}
/**
 * Whether the house at (gx, gy) of the village being drawn has a lean-to: never the hall, never outside a village,
 * and only a house toward the village's east side — a lean-to stands out to the lower right of its house, and on a
 * house in the middle of a town it stood across the market's stalls (the fourth check of the photographs).
 */
export const hasLeanTo = (o) => !!now && !now.fortress && !o.timber && (o.ha ?? 0) <= 0.16 && (o.gx ?? 0) >= HOUSES.shedFrom && houseStream(o.gx ?? 0, o.gy ?? 0, 313)() < HOUSES.shed;

// ------------------------------------------------------------------ round things
/** The side of a drum of radius `r` between `y0` (its top) and `y1` (its foot), as a path: its top edge the near arc of its rim. */
function side(g, bx, y0, y1, r, f) {
  g.beginPath(); g.moveTo(bx - r, y0); g.lineTo(bx - r, y1); g.ellipse(bx, y1, r, r * f, 0, Math.PI, 0, true); g.lineTo(bx + r, y0); g.ellipse(bx, y0, r, r * f, 0, 0, Math.PI); g.closePath();
}
/** A cone roof: its eave a ring of radius `r` at `y`, its point `C` above; `rows` > 0 draws its courses. */
function coneRoof(g, bx, y, r, f, C, roof, lw, rows = 0) {
  g.beginPath(); g.moveTo(bx - r, y); g.ellipse(bx, y, r, r * f, 0, Math.PI, 0, true); g.lineTo(bx, y - C); g.closePath();
  g.fillStyle = across(g, bx - r, bx + r, roof.lit, roof.mid, roof.deep); g.fill(); g.strokeStyle = roof.line; g.lineWidth = lw; g.stroke();
  if (rows > 1) {
    g.strokeStyle = 'rgba(30,14,8,.26)'; g.lineWidth = Math.max(0.6, lw * 0.6);
    for (let i = 1; i < rows; i++) { const k = i / rows; g.beginPath(); g.ellipse(bx, y - C * k, r * (1 - k), r * (1 - k) * f, 0, 0.1, Math.PI - 0.1); g.stroke(); }
  }
  line(g, [[bx - r * 0.3, y - C * 0.3], [bx, y - C]], roof.ridge, lw * 1.3);
}
/** How many courses a cone `C` px tall with an eave `r` px wide shows at detail tier `tier` (0: none). */
const rowsOf = (C, r, tier) => (tier >= 2 ? Math.max(2, Math.min(6, Math.round(C / Math.max(4.5, r * 0.5)))) : 0);

/**
 * A tower's drum washed in its nation's stone (the kit draws every drum in its own): before the drum's courses are
 * drawn over it. `o`: the geometry the kit hands the detail's tower painter, with `style`.
 */
export function drumWash(g, o) {
  const St = styleNow(), wash = St?.stone ? WASH[St.stone] : null;
  if (!wash || !o.style || !g?.ellipse) return;
  const { bx, by, rr, ry, top } = o;
  g.beginPath(); g.moveTo(bx - rr, top); g.lineTo(bx - rr, by); g.ellipse(bx, by, rr, ry, 0, Math.PI, 0, true); g.lineTo(bx + rr, top); g.closePath();
  g.fillStyle = wash; g.fill();
}

// ------------------------------------------------------------------ how a tower is topped
/**
 * A tower's top in its nation's way (`style`), over what the kit has drawn (a drum; its cone where the style keeps
 * one). `o`: the geometry the kit hands the detail's tower painter (map/village.mjs `tower`); `tier`: how finely
 * (living/detail/town.mjs `tierOf`). Every top is a tower's: a roof or a parapet over a place to stand watch.
 */
export function towerTop(g, o, tier = 0) {
  const { u, lw, bx, top, rr, ry, er, h, cone, roof, style } = o;
  if (!style || style === 'cone' || !g?.ellipse) return;
  const f = ry / rr, C = cone * u, St = styleNow(), P = St?.stone ? STONES[St.stone] : STONE, ink = 'rgba(46,30,14,.8)';
  g.save();
  g.lineJoin = 'round';
  if (style === 'collar') {
    // Aster: the cone stands on a ring of corbels — a band of stone a little wider than the drum under the eave
    const cr = rr * 1.13, y0 = top + rr * 0.04, y1 = top + rr * 0.52;
    g.fillStyle = 'rgba(40,30,14,.26)'; g.beginPath(); g.ellipse(bx, y1 + rr * 0.1, cr * 0.96, cr * 0.96 * f, 0, 0, Math.PI); g.fill();
    side(g, bx, y0, y1, cr, f);
    g.fillStyle = across(g, bx - cr, bx + cr, P.lit, P.mid, P.dark); g.fill(); g.strokeStyle = P.line; g.lineWidth = lw * 0.9; g.stroke();
    if (rr >= 7) {
      g.fillStyle = 'rgba(40,30,14,.42)';
      for (let i = 0; i < 6; i++) { const t = Math.PI * (0.12 + (0.76 * i) / 5), px = bx + Math.cos(t) * cr, py = y1 + Math.sin(t) * cr * f; g.fillRect(px - rr * 0.07, py - rr * 0.02, rr * 0.14, rr * 0.2); }
    }
    coneRoof(g, bx, top, er * 1.03, f, C, roof, lw, rowsOf(C, er, tier));
  } else if (style === 'needle') {
    // Borealis: a needle of a roof and nothing more (the kit has drawn it; its courses are the painter's)
  } else if (style === 'flat') {
    // Cinder: a parapet that stands out over the drum, the stone of its walk, merlons round it
    const pr = rr * 1.3, ph = Math.max(2, rr * 0.62), mh = Math.max(1.5, rr * 0.36), y0 = top - ph, y1 = top + rr * 0.06;
    g.fillStyle = 'rgba(40,30,14,.3)'; g.beginPath(); g.ellipse(bx, y1 + rr * 0.12, pr * 0.95, pr * 0.95 * f, 0, 0, Math.PI); g.fill();
    // (the far merlons stand behind the walk)
    if (rr >= 5) for (let i = 0; i < 5; i++) {
      const t0 = Math.PI + (Math.PI * (i + 0.22)) / 5, t1 = Math.PI + (Math.PI * (i + 0.72)) / 5, p = t => [bx + Math.cos(t) * pr, y0 + Math.sin(t) * pr * f];
      const a = p(t0), b = p(t1);
      poly(g, [a, b, [b[0], b[1] - mh], [a[0], a[1] - mh]], P.mid, P.line, lw * 0.7);
    }
    side(g, bx, y0, y1, pr, f);
    g.fillStyle = across(g, bx - pr, bx + pr, P.lit, P.mid, P.dark); g.fill(); g.strokeStyle = P.line; g.lineWidth = lw; g.stroke();
    g.fillStyle = P.top; g.beginPath(); g.ellipse(bx, y0, pr, pr * f, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    // (the walk within the parapet is roofed flat, in the nation's colour: bare stone there took the nation's colour
    // off its towers altogether — who holds a village was harder to read from afar than with the kit's cones)
    g.fillStyle = roof.mid; g.beginPath(); g.ellipse(bx, y0, pr * 0.74, pr * 0.74 * f, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = roof.line; g.lineWidth = lw * 0.7; g.stroke();
    g.fillStyle = roof.lit; g.beginPath(); g.ellipse(bx - pr * 0.14, y0 - pr * f * 0.12, pr * 0.46, pr * 0.46 * f, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = P.line; g.lineWidth = lw;
    if (rr >= 7) {
      g.fillStyle = 'rgba(40,30,14,.4)';
      for (let i = 0; i < 6; i++) { const t = Math.PI * (0.12 + (0.76 * i) / 5), px = bx + Math.cos(t) * pr, py = y1 + Math.sin(t) * pr * f; g.fillRect(px - rr * 0.07, py - rr * 0.04, rr * 0.14, rr * 0.2); }
    }
    for (let i = 0; i < 7; i++) {
      const t0 = (Math.PI * (i + 0.2)) / 7, t1 = (Math.PI * (i + 0.72)) / 7, p = t => [bx + Math.cos(t) * pr, y0 + Math.sin(t) * pr * f];
      const a = p(t0), b = p(t1);
      poly(g, [a, b, [b[0], b[1] - mh], [a[0], a[1] - mh]], i < 3 ? P.shade : P.top, P.line, lw * 0.8);
    }
  } else if (style === 'hoard') {
    // Dunmar: a timber gallery that stands out round the tower's head — boards, a row of openings — under a low roof
    const hr = rr * 1.36, gh = Math.max(3, rr * 0.92), y1 = top + rr * 0.12, y0 = y1 - gh;
    g.fillStyle = 'rgba(30,20,10,.34)'; g.beginPath(); g.ellipse(bx, y1 + rr * 0.14, hr * 0.95, hr * 0.95 * f, 0, 0, Math.PI); g.fill();
    side(g, bx, y0, y1, hr, f);
    g.fillStyle = across(g, bx - hr, bx + hr, WOOD.lit, WOOD.mid, WOOD.dark); g.fill(); g.strokeStyle = ink; g.lineWidth = lw; g.stroke();
    // the openings under the roof: a dark band the posts break up
    side(g, bx, y0 + gh * 0.16, y0 + gh * 0.5, hr * 0.995, f);
    g.fillStyle = 'rgba(26,16,8,.6)'; g.fill();
    const posts = rr >= 8 ? 9 : 5;
    g.strokeStyle = WOOD.lit; g.lineWidth = Math.max(0.8, rr * 0.09);
    for (let i = 0; i <= posts; i++) { const t = Math.PI * (0.04 + (0.92 * i) / posts), px = bx + Math.cos(t) * hr, py = y0 + Math.sin(t) * hr * f; g.beginPath(); g.moveTo(px, py + gh * 0.14); g.lineTo(px, py + gh * 0.52); g.stroke(); }
    if (rr >= 8) {
      g.strokeStyle = 'rgba(46,30,14,.4)'; g.lineWidth = Math.max(0.5, lw * 0.6);
      for (let i = 1; i < 12; i++) { const t = (Math.PI * i) / 12, px = bx + Math.cos(t) * hr, py = y0 + Math.sin(t) * hr * f; g.beginPath(); g.moveTo(px, py + gh * 0.54); g.lineTo(px, py + gh); g.stroke(); }
    }
    const R0 = hr * 1.1, C0 = rr * 1.2;
    coneRoof(g, bx, y0, R0, f, C0, roof, lw, rowsOf(C0, R0, tier));
  } else if (style === 'crown') {
    // Ember: battlements that stand out a little over the drum, and the roof set back within them — a cone that
    // rises from behind the merlons (the keep's gabled roof sits within its battlements the same way)
    const pr = rr * 1.2, ph = Math.max(2, rr * 0.5), mh = Math.max(1.5, rr * 0.34), y0 = top - ph, y1 = top + rr * 0.06;
    g.fillStyle = 'rgba(40,30,14,.3)'; g.beginPath(); g.ellipse(bx, y1 + rr * 0.12, pr * 0.95, pr * 0.95 * f, 0, 0, Math.PI); g.fill();
    // (the far merlons stand behind the roof)
    if (rr >= 5) for (let i = 0; i < 5; i++) {
      const t0 = Math.PI + (Math.PI * (i + 0.22)) / 5, t1 = Math.PI + (Math.PI * (i + 0.72)) / 5, p = t => [bx + Math.cos(t) * pr, y0 + Math.sin(t) * pr * f];
      const a = p(t0), b = p(t1);
      poly(g, [a, b, [b[0], b[1] - mh], [a[0], a[1] - mh]], P.mid, P.line, lw * 0.7);
    }
    side(g, bx, y0, y1, pr, f);
    g.fillStyle = across(g, bx - pr, bx + pr, P.lit, P.mid, P.dark); g.fill(); g.strokeStyle = P.line; g.lineWidth = lw; g.stroke();
    g.fillStyle = P.top; g.beginPath(); g.ellipse(bx, y0, pr, pr * f, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    if (rr >= 7) {
      g.fillStyle = 'rgba(40,30,14,.4)';
      for (let i = 0; i < 6; i++) { const t = Math.PI * (0.12 + (0.76 * i) / 5), px = bx + Math.cos(t) * pr, py = y1 + Math.sin(t) * pr * f; g.fillRect(px - rr * 0.07, py - rr * 0.04, rr * 0.14, rr * 0.2); }
    }
    // (a roof as wide as the walk allows and twice the drum's radius high: a small tip on a thick shaft was a
    // pencil's, the sixth check)
    const R0 = pr * 0.88, C0 = rr * 2.1;
    coneRoof(g, bx, y0, R0, f, C0, roof, lw, rowsOf(C0, R0, tier));
    // (the near merlons stand before the roof's foot)
    for (let i = 0; i < 7; i++) {
      const t0 = (Math.PI * (i + 0.2)) / 7, t1 = (Math.PI * (i + 0.72)) / 7, p = t => [bx + Math.cos(t) * pr, y0 + Math.sin(t) * pr * f];
      const a = p(t0), b = p(t1);
      poly(g, [a, b, [b[0], b[1] - mh], [a[0], a[1] - mh]], i < 3 ? P.shade : P.top, P.line, lw * 0.8);
    }
  } else if (style === 'timber') {
    // Fjordal: the tower is boarded above its stone foot, and its steep roof flares at the eave
    const H = h * u, cr = rr * 1.09, y0 = top - rr * 0.02, y1 = top + H * 0.46;
    g.fillStyle = 'rgba(30,20,10,.3)'; g.beginPath(); g.ellipse(bx, y1 + rr * 0.1, cr * 0.97, cr * 0.97 * f, 0, 0, Math.PI); g.fill();
    side(g, bx, y0, y1, cr, f);
    g.fillStyle = across(g, bx - cr, bx + cr, BOARD.lit, BOARD.mid, BOARD.dark); g.fill(); g.strokeStyle = ink; g.lineWidth = lw; g.stroke();
    if (rr >= 6) {
      g.strokeStyle = 'rgba(40,26,12,.38)'; g.lineWidth = Math.max(0.5, lw * 0.6);
      const n = rr >= 10 ? 11 : 7;
      for (let i = 1; i < n; i++) { const t = (Math.PI * i) / n, px = bx + Math.cos(t) * cr, py = Math.sin(t) * cr * f; g.beginPath(); g.moveTo(px, y0 + py); g.lineTo(px, y1 + py); g.stroke(); }
      // a narrow opening under the eave, and one lower down
      g.fillStyle = 'rgba(24,14,6,.74)';
      g.fillRect(bx - cr * 0.52, y0 + cr * f * 0.84 + rr * 0.5, rr * 0.2, rr * 0.5);
      g.fillRect(bx + cr * 0.2, y0 + cr * f * 0.96 + (y1 - y0) * 0.5, rr * 0.18, rr * 0.46);
    }
    coneRoof(g, bx, top, er, f, C, roof, lw, rowsOf(C, er, tier));
    // the flare: a skirt wider than the cone at its foot
    const k = 0.3, r0 = er * 1.3, r1 = er * (1 - k) * 0.98, ys = top + rr * 0.1, yk = top - C * k;
    g.beginPath(); g.moveTo(bx - r0, ys); g.ellipse(bx, ys, r0, r0 * f, 0, Math.PI, 0, true); g.lineTo(bx + r1, yk); g.ellipse(bx, yk, r1, r1 * f, 0, 0, Math.PI); g.closePath();
    g.fillStyle = across(g, bx - r0, bx + r0, roof.lit, roof.mid, roof.deep); g.fill(); g.strokeStyle = roof.line; g.lineWidth = lw * 0.9; g.stroke();
  }
  g.restore();
}

// ------------------------------------------------------------------ how a keep is topped
/**
 * A keep's lit face in its nation's dark stone. The kit lays its own light on that face — a fade from near white to
 * the stone —, which on a dark stone is a second, white material beside dark towers ("two materials on one
 * building", the sixth check): the face is laid over in the stone's own light, with the courses and the door the kit
 * has drawn there. Nothing for a stone as light as the kit's. `o`: the geometry the kit hands the detail's keep painter.
 */
export function keepWash(g, o) {
  const St = styleNow(), P = St?.stone && DARK_STONE.has(St.stone) ? STONES[St.stone] : null;
  if (!P || !o?.q) return;
  const { q, a, h, lw } = o;
  const left = [q(-a, a, 0), q(a, a, 0), q(a, a, h), q(-a, a, h)];
  poly(g, left, grade(g, left[3], left[1], P.top, P.lit), P.line, lw);
  for (let i = 1; i < 5; i++) line(g, [q(-a, a, (h * i) / 5), q(a, a, (h * i) / 5)], 'rgba(40,34,28,.22)', lw * 0.8);
  poly(g, [q(-a * 0.2, a, 0), q(a * 0.2, a, 0), q(a * 0.2, a, h * 0.26), q(0, a, h * 0.34), q(-a * 0.2, a, h * 0.26)], '#3a2a18', P.line, lw * 0.8);
}
/** A keep's top in its nation's way, over what the kit has drawn. `o`: the geometry the kit hands the detail's keep painter. */
export function keepTop(g, o) {
  const { u, lw, q, a, h, cap, roof, stone = STONE, hb = 0.05, style } = o;
  if (!style || style === 'cap') return;
  const ink = 'rgba(46,30,14,.8)';
  g.save();
  g.lineJoin = 'round';
  if (style === 'saddle') {
    // Ember: a great gabled roof inside the battlements (its ridge through the middle, where the kit plants the banner)
    const r0 = a * 0.86, z0 = h + hb, zr = z0 + cap;
    poly(g, [q(-r0, -r0, z0), q(r0, -r0, z0), q(r0, 0, zr), q(-r0, 0, zr)], roof.deep, roof.line, lw);
    poly(g, [q(r0, -r0, z0), q(r0, r0, z0), q(r0, 0, zr)], stone.shade, stone.line, lw);
    const near = [q(-r0, r0, z0), q(r0, r0, z0), q(r0, 0, zr), q(-r0, 0, zr)];
    poly(g, near, grade(g, near[3], near[0], roof.lit, roof.mid), roof.line, lw);
    g.strokeStyle = 'rgba(30,14,8,.22)'; g.lineWidth = Math.max(0.6, lw * 0.7);
    for (const k of [0.3, 0.56, 0.8]) { const m = (p0, p1) => [p0[0] + (p1[0] - p0[0]) * k, p0[1] + (p1[1] - p0[1]) * k]; g.beginPath(); g.moveTo(...m(near[3], near[0])); g.lineTo(...m(near[2], near[1])); g.stroke(); }
    line(g, [near[3], near[2]], roof.ridge, lw * 1.5);
    // a narrow window in the gable that shows
    poly(g, [q(r0, -r0 * 0.1, z0 + cap * 0.3), q(r0, r0 * 0.1, z0 + cap * 0.3), q(r0, r0 * 0.1, z0 + cap * 0.56), q(r0, -r0 * 0.1, z0 + cap * 0.56)], 'rgba(30,22,14,.8)');
  } else if (style === 'hoard') {
    // Dunmar: a timber gallery round the keep under its battlements, on the two faces that show — boards, a row of openings
    const o2 = a * 1.2, z0 = h - 0.085, z1 = h + 0.004;
    poly(g, [q(-o2, o2, z0 - 0.014), q(o2, o2, z0 - 0.014), q(o2, -o2, z0 - 0.014), q(o2, -o2, z0), q(o2, o2, z0), q(-o2, o2, z0)], 'rgba(30,20,10,.34)');
    poly(g, [q(o2, -o2, z0), q(o2, o2, z0), q(o2, o2, z1), q(o2, -o2, z1)], WOOD.shade, ink, lw);
    poly(g, [q(-o2, o2, z0), q(o2, o2, z0), q(o2, o2, z1), q(-o2, o2, z1)], WOOD.lit, ink, lw);
    const zo0 = z0 + (z1 - z0) * 0.5, zo1 = z0 + (z1 - z0) * 0.84;
    poly(g, [q(-o2 * 0.94, o2, zo0), q(o2 * 0.94, o2, zo0), q(o2 * 0.94, o2, zo1), q(-o2 * 0.94, o2, zo1)], 'rgba(26,16,8,.58)');
    poly(g, [q(o2, -o2 * 0.94, zo0), q(o2, o2 * 0.94, zo0), q(o2, o2 * 0.94, zo1), q(o2, -o2 * 0.94, zo1)], 'rgba(20,12,6,.6)');
    for (let i = 0; i <= 6; i++) { const k = -0.94 + (1.88 * i) / 6; line(g, [q(o2 * k, o2, zo0), q(o2 * k, o2, zo1)], WOOD.lit, Math.max(0.8, lw)); line(g, [q(o2, -o2 * k, zo0), q(o2, -o2 * k, zo1)], WOOD.mid, Math.max(0.8, lw)); }
  } else if (style === 'turrets') {
    // Cinder: a small round turret corbelled out from each corner that shows, flat-topped as the nation's towers are
    // (short and stout: tall thin ones at a keep's corners were chimneys)
    const o2 = a * 1.12, tr = a * 0.31 * u, f = F, zt = h + hb * 2.3, zb = h * 0.8, own = !!styleNow();
    // (a village's keep: its head within the battlements is roofed flat in the nation's colour, as its towers are.
    // A province's keep keeps its head of bare stone: the board plants the holder's standard on it)
    if (own) {
      const r0 = a * 0.78, z = h + hb * 1.04;
      poly(g, [q(-r0, -r0, z), q(r0, -r0, z), q(r0, r0, z), q(-r0, r0, z)], roof.mid, roof.line, lw * 0.8);
      poly(g, [q(-r0, -r0, z), q(r0 * 0.1, -r0, z), q(r0 * 0.1, r0 * 0.1, z), q(-r0, r0 * 0.1, z)], roof.lit);
    }
    for (const [da, db] of [[-o2, o2], [o2, -o2], [o2, o2]]) {
      const [cx, yt] = q(da, db, zt), yb = q(da, db, zb)[1];
      // its corbel: the turret narrows to the wall under it
      g.beginPath(); g.moveTo(cx - tr, yb); g.lineTo(cx, yb + tr * 1.5); g.lineTo(cx + tr, yb); g.closePath(); g.fillStyle = stone.dark; g.fill();
      if (g.ellipse) {
        side(g, cx, yt, yb, tr, f);
        g.fillStyle = across(g, cx - tr, cx + tr, stone.lit, stone.mid, stone.dark); g.fill(); g.strokeStyle = stone.line; g.lineWidth = lw * 0.9; g.stroke();
        g.fillStyle = stone.top; g.beginPath(); g.ellipse(cx, yt, tr, tr * f, 0, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillStyle = own ? roof.mid : stone.shade; g.beginPath(); g.ellipse(cx, yt, tr * 0.6, tr * 0.6 * f, 0, 0, Math.PI * 2); g.fill();
        if (tr >= 4) { g.fillStyle = 'rgba(30,22,14,.72)'; g.fillRect(cx - tr * 0.12, yt + tr * f + (yb - yt) * 0.24, tr * 0.24, (yb - yt) * 0.3); }
      }
    }
  } else if (style === 'timber') {
    // Fjordal: the keep's head is a boarded storey that stands out a little, under a broad roof that swallows the
    // battlements (its point where the kit's own cap has it: the banner stands on it)
    const o2 = a * 1.16, z0 = h * 0.66, z1 = h + hb * 1.3;
    poly(g, [q(-o2, o2, z0 - 0.014), q(o2, o2, z0 - 0.014), q(o2, -o2, z0 - 0.014), q(o2, -o2, z0), q(o2, o2, z0), q(-o2, o2, z0)], 'rgba(30,20,10,.34)');
    poly(g, [q(o2, -o2, z0), q(o2, o2, z0), q(o2, o2, z1), q(o2, -o2, z1)], BOARD.shade, ink, lw);
    poly(g, [q(-o2, o2, z0), q(o2, o2, z0), q(o2, o2, z1), q(-o2, o2, z1)], BOARD.lit, ink, lw);
    for (let i = 1; i < 8; i++) { const k = -1 + (2 * i) / 8; line(g, [q(o2 * k, o2, z0), q(o2 * k, o2, z1)], 'rgba(40,26,12,.36)', Math.max(0.5, lw * 0.6)); line(g, [q(o2, -o2 * k, z0), q(o2, -o2 * k, z1)], 'rgba(24,14,6,.4)', Math.max(0.5, lw * 0.6)); }
    for (const k of [-0.5, 0.5]) { poly(g, [q(o2 * (k - 0.09), o2, z0 + (z1 - z0) * 0.44), q(o2 * (k + 0.09), o2, z0 + (z1 - z0) * 0.44), q(o2 * (k + 0.09), o2, z0 + (z1 - z0) * 0.78), q(o2 * (k - 0.09), o2, z0 + (z1 - z0) * 0.78)], 'rgba(24,14,6,.78)'); }
    const r0 = a * 1.3, zr0 = h + hb * 1.2, apex = q(0, 0, h + hb + cap);
    poly(g, [q(-r0, r0, zr0), q(r0, r0, zr0), apex], roof.lit, roof.line, lw);
    poly(g, [q(r0, -r0, zr0), q(r0, r0, zr0), apex], roof.shade, roof.line, lw);
    g.strokeStyle = 'rgba(30,14,8,.2)'; g.lineWidth = Math.max(0.6, lw * 0.7);
    for (const k of [0.34, 0.64]) { const m = (p0) => [p0[0] + (apex[0] - p0[0]) * k, p0[1] + (apex[1] - p0[1]) * k]; g.beginPath(); g.moveTo(...m(q(-r0, r0, zr0))); g.lineTo(...m(q(r0, r0, zr0))); g.lineTo(...m(q(r0, -r0, zr0))); g.stroke(); }
    line(g, [q(r0, r0, zr0), apex], roof.ridge, lw * 1.4);
  }
  g.restore();
}

// ------------------------------------------------------------------ a wall's ring, a gate
/**
 * A stone ring washed in its nation's stone (map/village.mjs `ring`, each arc: the kit has drawn it in its own).
 * `o`: `{x, y, rx, ry, hh, s, e, stone, style}`.
 */
export function ringWash(g, o) {
  const { x, y, rx, ry, hh, s, e, stone, style } = o, wash = stone ? WASH[style] : null;
  if (!wash || !g?.ellipse) return;
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, s, e); g.ellipse(x, y - hh * 1.3, rx, ry, 0, e, s, true); g.closePath();
  g.fillStyle = wash; g.fill();
}
/**
 * What stands in a wall's gate (map/village.mjs `gate`: the kit has drawn the two posts): a stone wall's is a
 * gatehouse wall between the posts with its arch and its merlons. A palisade's gate is its two posts and nothing
 * more. `o`: `{u, lw, x, y, rx, ry, hh, gate, stone, style}`.
 */
export function gateSpan(g, o) {
  const { u, lw, x, y, rx, ry, hh, gate, stone, style } = o;
  if (!stone || !(u >= 44)) return;
  const P = STONES[style] ?? STONE;
  const at = sgn => { const t = Math.PI / 2 + sgn * gate; return [x + Math.cos(t) * rx, y + Math.sin(t) * ry]; };
  const [lx, ly] = at(1), [px, py] = at(-1), z = hh * 1.55, w = 0.05 * u;
  g.save();
  g.lineJoin = 'round';
  // (the posts in the nation's stone)
  if (STONES[style]) for (const [qx, qy] of [[lx, ly], [px, py]]) {
    poly(g, [[qx - w, qy + w * 0.3], [qx + w, qy + w * 0.3], [qx + w, qy - z], [qx - w, qy - z]], P.lit, P.line, lw);
    poly(g, [[qx, qy + w * 0.3], [qx + w, qy + w * 0.3], [qx + w, qy - z], [qx, qy - z]], P.shade);
  }
  // the wall over the gateway, from the arch's spring to the wall's top; the gateway itself in its own dark
  const x0 = lx + w, x1 = px - w, span = x1 - x0, mx = (x0 + x1) / 2, yb = Math.max(ly, py) + w * 0.2, zs = z * 0.46;
  if (span > 2) {
    poly(g, [[x0, yb - z], [x1, yb - z], [x1, yb], [x0, yb]], P.mid, P.line, lw);
    g.beginPath(); g.moveTo(x0 + span * 0.14, yb); g.lineTo(x0 + span * 0.14, yb - zs); g.quadraticCurveTo?.(mx, yb - zs - span * 0.42, x1 - span * 0.14, yb - zs); g.lineTo(x1 - span * 0.14, yb); g.closePath();
    g.fillStyle = 'rgba(34,24,14,.86)'; g.fill(); g.strokeStyle = P.line; g.lineWidth = lw; g.stroke();
    poly(g, [[x0, yb - z * 0.94], [x1, yb - z * 0.94], [x1, yb - z * 0.82], [x0, yb - z * 0.82]], 'rgba(40,32,20,.14)');
    const n = 4, mw = span / (n * 2 - 1), mh = hh * 0.3;
    for (let i = 0; i < n; i++) { const xa = x0 + mw * 2 * i; poly(g, [[xa, yb - z], [xa + mw, yb - z], [xa + mw, yb - z - mh], [xa, yb - z - mh]], P.top, P.line, lw * 0.8); }
  }
  g.restore();
}
/**
 * The two towers a walled town's gate stands between (tier 2 and 3), for `map/village.mjs`'s `village` hook: each is
 * added to the village's things at its depth and drawn with the kit's own tower (so in its nation's way).
 */
export function gateTowers({ K, add, tier, r, roof }) {
  if (!(tier >= 2) || typeof K?.tower !== 'function') return 0;
  const gate = 0.2 + 0.085;
  for (const sgn of [-1, 1]) {
    const t = Math.PI / 2 + sgn * gate, gx = Math.cos(t) * r, gy = Math.sin(t) * r;
    add(gy + 0.02, () => K.tower({ gx, gy, r: tier === 3 ? 0.07 : 0.064, h: tier === 3 ? 0.36 : 0.3, cone: 0.17, roof }));
  }
  return 2;
}
