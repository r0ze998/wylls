// The living map's detail on the buildings (workstream 07, living/detail/): how finely a village's picture is drawn.
//
// The village painter (map/village.mjs) draws a house as two wall faces, a roof slope, a ridge line, a door and one
// dark window, and that reads from afar. Nearer, a house is fifty to a hundred and fifty pixels wide and those few
// faces are all there is: flat beside the miniatures that stand on the same board. Here each thing the painter has
// drawn is given what a nearer look expects, by how large it is on the bitmap it is drawn into:
//
//   from 20 px   a window in each bay of the wall that faces the viewer; the walls darker at their foot
//   from 32 px   windows with frame and glass, the roof in rows, the eave's shadow on the wall, a framed door, a capped
//                chimney, the stakes of a palisade sharpened, pebbles and cart ruts on the village's ground
//   from 54 px   shingle joints, a stone footing, glazing bars and sills, door planks and a step, timber braces, an
//                attic window, courses of blocks on towers and walls
//   from 104 px  shutters, lintels, finer joints
//
// Nothing of a village's layout is decided here: what stands where is map/village.mjs's (and behind it the record's:
// the tier, the nation, the buildings built). This only draws a thing that is already there more finely, and adds to
// a village's yard the small still things a yard is furnished with (a bench, a hitching rail, a bush, a stump). No
// goods and no tools: barrels, crates, sacks, a woodpile, baskets on the stalls, ore and charcoal by the annexes, an
// axe in the chopping block and a water trough (a box: it read as a chest) were drawn first, and the independent
// checks read them, rightly, as stores and as work — a village's stores are a record, and none says what lies in its
// yard. No people, no animals, no smoke, no lit window: those would say that something is happening.
//
// The things of the redesign's first stage that are drawn with the kit (map/structures.mjs: the watchtower, the
// palisade, the fort) get the same: planks, grain, the rows of a roof, the joints of a stone facing (`structure`).
//
// How it was chosen (the record: workstreams/07-player-experience/living-map/DETAIL.ja.md): nothing is bundled. The
// open-source projects read for this agree on a few rules, and those are followed in this painter's own code — a
// fixed table of face tones under one light; course textures clipped to a face (rows with a light upper band and a
// dark lower one, joints staggered row by row); a darker band at a wall's foot and under an eave; one opening a bay,
// bays = wall width / 1.15 storeys; detail by size on screen, nothing with a pitch under 3 px; one stream of numbers
// per building so a finer tier never changes a coarser one's picture. No code of theirs is here.
import { VILLAGE_PALETTE } from '../../map/village.mjs';
import { hash32, rng, poisson } from './noise.mjs';
import { begin, drumWash, end, gateSpan, gateTowers, hasLeanTo, hipHouse, houseOf, keepTop, leanTo, plainStack, ringWash, shape, stepGable, stepHouse, styleNow, towerTop } from './styles.mjs';

const { WOOD, STONE, BRASS } = VILLAGE_PALETTE;

/** From how many px of a building's width on its bitmap each tier of detail is drawn. */
// (at 1440 × 900 on a screen of ratio 2 a cottage of the viewer's own town is 36 px wide at the view the page opens
// at and 62 px at the closest view, its hall 76 and 129: the nearest view shows the joints and the shutters)
export const TIERS = Object.freeze({ dots: 20, openings: 32, courses: 54, fine: 104 });
export const tierOf = W => (W >= TIERS.fine ? 4 : W >= TIERS.courses ? 3 : W >= TIERS.openings ? 2 : W >= TIERS.dots ? 1 : 0);
/** A texture whose rows would be nearer than this (px) is left out. */
export const MIN_PITCH = 3;
/** A storey's share of a wall's width that one bay takes (an opening a bay). */
export const BAY = 1.15;

const poly = (g, pts, fill, stroke = null, lw = 0) => {
  g.beginPath();
  pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
};
const seg = (g, a, b, stroke, lw) => { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); };
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** A fill that fades from `c0` at `p0` to `c1` at `p1` (or `c0` where there are no gradients). */
const fade = (g, p0, p1, c0, c1) => {
  const gr = g.createLinearGradient?.(p0[0], p0[1], p1[0], p1[1]);
  if (!gr?.addColorStop) return c0;
  gr.addColorStop(0, c0); gr.addColorStop(1, c1);
  return gr;
};

/** How many bays a wall `width` wide and `storey` high has (at least one). */
export const baysOf = (width, storey) => Math.max(1, Math.round(width / (BAY * storey)));

// ------------------------------------------------------------------ a roof slope in rows
/**
 * The courses of a roof slope `[eave0, eave1, ridge1, ridge0]` (screen points): rows from the ridge down, each with a
 * light upper band and a dark lower one (a row's lower edge lies on the next row: its shadow is what a tiled roof
 * shows); from tier 3 the joints between the shingles, staggered row by row — faint, and only down the lower half of
 * a row. (Drawn as dark as the rows' shadows and from top to bottom of a row, the joints boxed every shingle in:
 * the independent check read the roofs as brickwork.)
 */
function courses(g, slope, { tier, lw, roof, R }) {
  const [e0, e1, r1, r0] = slope, run = (dist(r0, e0) + dist(r1, e1)) / 2, wide = (dist(e0, e1) + dist(r0, r1)) / 2;
  const pitch = Math.max(MIN_PITCH, run / (tier >= 3 ? 7 : 5)), n = Math.max(2, Math.min(9, Math.round(run / pitch)));
  if (run / n < MIN_PITCH) return;
  g.save();
  g.beginPath(); slope.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.clip?.();
  const at = (k, s) => mix(mix(r0, e0, k), mix(r1, e1, k), s);
  // (a small roof has its rows a little stronger: at the view the page opens at a cottage's roof is twenty px from
  // ridge to eave, and rows as faint as a large roof's were not seen there at all)
  const lightA = tier >= 3 ? 0.12 : 0.17, darkA = tier >= 3 ? 0.2 : 0.3;
  for (let i = 0; i < n; i++) {
    const k0 = i / n, k1 = (i + 1) / n, top = k0 + (k1 - k0) * 0.3, low = k0 + (k1 - k0) * 0.8;
    poly(g, [at(k0, 0), at(k0, 1), at(top, 1), at(top, 0)], `rgba(255,244,214,${lightA})`);
    poly(g, [at(low, 0), at(low, 1), at(k1, 1), at(k1, 0)], `rgba(24,12,6,${darkA})`);
    if (tier >= 3) {
      const joints = Math.max(2, Math.round(wide / (run / n * (tier >= 4 ? 1.5 : 2.1))));
      g.strokeStyle = `rgba(24,12,6,${tier >= 4 ? 0.11 : 0.085})`; g.lineWidth = Math.max(0.6, lw * 0.5);
      for (let j = 0; j < joints; j++) {
        const s = (j + (i % 2 ? 0.5 : 0) + (R() - 0.5) * 0.3) / joints;
        if (s <= 0.02 || s >= 0.98) continue;
        g.beginPath(); g.moveTo(...at(k0 + (k1 - k0) * 0.5, s)); g.lineTo(...at(k1, s)); g.stroke();
      }
    }
  }
  // (a few shingles a shade off: weathered, or newer)
  if (tier >= 3) for (let i = 0; i < n * 2; i++) {
    const row = Math.floor(R() * n), s = 0.06 + R() * 0.8, w = 0.08 + R() * 0.06, k0 = row / n, k1 = (row + 1) / n;
    poly(g, [at(k0, s), at(k0, s + w), at(k1, s + w), at(k1, s)], R() < 0.5 ? 'rgba(255,240,210,.09)' : 'rgba(20,10,4,.1)');
  }
  g.restore();
  // the eave's own thickness: a dark line along its edge
  seg(g, e0, e1, roof.deep ?? 'rgba(40,20,10,.8)', Math.max(0.8, lw * 1.15));
}

// ------------------------------------------------------------------ an opening
/** A window on a wall plane: `W(c, z)` gives the screen point at `c` along the wall and `z` up it. */
function windowOn(g, W, c, half, z0, z1, { tier, lw, lit, R }) {
  const quad = (a0, a1, b0, b1) => [W(a0, b0), W(a1, b0), W(a1, b1), W(a0, b1)];
  if (tier < 2) { poly(g, quad(c - half * 0.8, c + half * 0.8, z0, z1), lit ? 'rgba(58,44,28,.74)' : 'rgba(30,22,14,.7)'); return; }
  const f = half * 0.24, fz = (z1 - z0) * 0.11;
  // shutters (the finest tier, some houses): a plank either side, open against the wall
  if (tier >= 4 && R() < 0.6) {
    const sw = half * 0.78, c0 = lit ? '#7a5a36' : '#5a4228';
    poly(g, quad(c - half - f - sw, c - half - f, z0 - fz * 0.3, z1 + fz * 0.3), c0, 'rgba(40,26,12,.7)', lw * 0.6);
    poly(g, quad(c + half + f, c + half + f + sw, z0 - fz * 0.3, z1 + fz * 0.3), c0, 'rgba(40,26,12,.7)', lw * 0.6);
  }
  poly(g, quad(c - half - f, c + half + f, z0 - fz, z1 + fz), lit ? '#6a4c30' : '#4a3520');
  const glass = lit ? fade(g, W(c, z1), W(c, z0), '#7f98a2', '#33474f') : fade(g, W(c, z1), W(c, z0), '#4a5b62', '#1f2a2f');
  poly(g, quad(c - half, c + half, z0, z1), glass);
  // (the sky in the glass: a paler corner at its upper left)
  poly(g, [W(c - half, z1), W(c + half * 0.2, z1), W(c - half, z0 + (z1 - z0) * 0.35)], 'rgba(236,246,246,.2)');
  // the sill: a lighter ledge under it (on a small house too: a window with its sill is seen where a dark dot is not)
  poly(g, quad(c - half - f * 1.8, c + half + f * 1.8, z0 - fz * 2.2, z0 - fz), lit ? '#e9dcbd' : '#a99a7a');
  if (tier >= 3) {
    const bar = lit ? 'rgba(90,64,38,.9)' : 'rgba(60,44,26,.9)', w = Math.max(0.6, lw * 0.6);
    seg(g, W(c, z0), W(c, z1), bar, w);
    seg(g, W(c - half, (z0 + z1) / 2), W(c + half, (z0 + z1) / 2), bar, w);
  }
}

// ------------------------------------------------------------------ a house
function house(g, o) {
  const { u, lw, q, gx, gy, ha, hb, h, rh, along, roof, door, chimney, timber, near } = o;
  const tier = tierOf((ha + hb) * u);
  if (!tier || !near) return;
  const R = rng(hash32(Math.round(gx * 997), Math.round(gy * 991), Math.round(ha * 1000)));
  // (the house's own numbers, where it stands in a village drawn in a nation's way: whether it shows its timber
  // frame, whether it has a second storey — living/detail/styles.mjs. Elsewhere: one cottage in three framed)
  const own = o.wall && !timber ? houseOf(o) : null, styled = !!styleNow();
  /** The wall that faces the lower left (lit) and the one that faces the lower right (shaded). */
  const L = (a, z) => q(a, hb, z), S = (b, z) => q(ha, b, z);
  const d0 = along === 'a' ? ha * 0.3 : -ha * 0.1, dw = Math.min(0.03, ha * 0.24);
  g.save();
  g.lineJoin = 'round'; g.lineCap = 'butt';
  // ---- a stone footing under the plaster (not across the door); its joints from tier 3
  if (tier >= 2) {
    const zf = 0.16 * h, m = dw * 1.25;
    for (const [a0, a1] of door ? [[-ha, d0 - m], [d0 + m, ha]] : [[-ha, ha]]) {
      if (a1 - a0 < 0.01) continue;
      poly(g, [L(a0, 0), L(a1, 0), L(a1, zf), L(a0, zf)], STONE.mid);
      seg(g, L(a0, zf), L(a1, zf), 'rgba(70,58,36,.45)', Math.max(0.6, lw * 0.6));
      if (tier < 3) continue;
      const n = Math.max(1, Math.round(((a1 - a0) * u) / 9));
      for (let i = 1; i < n; i++) { const a = a0 + ((a1 - a0) * (i + (R() - 0.5) * 0.3)) / n; seg(g, L(a, 0), L(a, zf), 'rgba(70,58,36,.3)', Math.max(0.5, lw * 0.5)); }
    }
    poly(g, [S(-hb, 0), S(hb, 0), S(hb, zf), S(-hb, zf)], STONE.shade);
    seg(g, S(-hb, zf), S(hb, zf), 'rgba(40,32,20,.45)', Math.max(0.6, lw * 0.6));
  }
  // ---- timber: posts, a rail and braces on the wall that faces the viewer (the hall always; one cottage in three).
  // (None on a house of brick with stepped gables: its hall is of brick as its houses are)
  if (o.form !== 'step' && (tier >= 3 || (tier >= 2 && (timber || styled))) && (timber || (styled && own ? own.frame : R() < 0.34))) {
    const c = timber ? 'rgba(92,64,36,.62)' : 'rgba(104,76,46,.5)', w = Math.max(0.9, lw * 1.05), zr = 0.56 * h;
    const posts = timber ? [-0.96, 0.96] : [-0.94, 0.94];
    for (const k of posts) seg(g, L(ha * k, 0), L(ha * k, h), c, w);
    if (!timber) seg(g, L(-ha, zr), L(ha, zr), c, w);
    // braces in the upper panels, leaning in from the corner posts
    seg(g, L(-ha * 0.96, zr), L(-ha * 0.62, h), c, w * 0.9);
    seg(g, L(ha * 0.96, zr), L(ha * 0.62, h), c, w * 0.9);
    if (along === 'b' && o.form !== 'hip') {
      // the gable faces the viewer: a king post and two struts under the ridge
      seg(g, L(0, h), L(0, h + rh * 0.86), c, w);
      seg(g, L(-ha * 0.5, h), L(0, h + rh * 0.55), c, w * 0.85);
      seg(g, L(ha * 0.5, h), L(0, h + rh * 0.55), c, w * 0.85);
    }
  }
  // ---- the walls: darker at their foot, and under the eave where a wall's top is an eave
  const zb = 0.24 * h, ze = 0.36 * h, zt = h - 0.026;
  poly(g, [L(-ha, 0), L(ha, 0), L(ha, zb), L(-ha, zb)], fade(g, L(0, 0), L(0, zb), 'rgba(64,46,22,.26)', 'rgba(64,46,22,0)'));
  poly(g, [S(-hb, 0), S(hb, 0), S(hb, zb), S(-hb, zb)], fade(g, S(0, 0), S(0, zb), 'rgba(30,22,12,.3)', 'rgba(30,22,12,0)'));
  if (tier >= 2 && zt > ze) {
    if (along === 'a') poly(g, [L(-ha, zt), L(ha, zt), L(ha, zt - ze), L(-ha, zt - ze)], fade(g, L(0, zt), L(0, zt - ze), 'rgba(52,36,18,.3)', 'rgba(52,36,18,0)'));
    else poly(g, [S(-hb, zt), S(hb, zt), S(hb, zt - ze), S(-hb, zt - ze)], fade(g, S(0, zt), S(0, zt - ze), 'rgba(24,16,8,.32)', 'rgba(24,16,8,0)'));
  }
  // ---- openings: one a bay on the wall that faces the viewer; the door keeps its own bay
  // (a house of two storeys has a row of windows to each: the kit's wall is 1.4 times as tall there, and one row of
  // tall windows made it a hall, not a house with an upper floor)
  const two = !!own?.tall && styled, hs = two ? h / 1.4 : h;
  const bays = baysOf(2 * ha, hs), bw = (2 * ha) / bays, half = Math.min(bw * 0.27, 0.034), z0 = 0.4 * hs, z1 = 0.8 * hs;
  if (half * u >= 1.6) for (let i = 0; i < bays; i++) {
    const c = -ha + (i + 0.5) * bw;
    if (two) windowOn(g, L, c, half, hs * 1.03, hs * 1.3, { tier, lw, lit: true, R });
    if (door && Math.abs(c - d0) < dw + half + bw * 0.1) continue;
    windowOn(g, L, c, half, z0, z1, { tier, lw, lit: true, R });
  }
  // (the floor between the two storeys: a faint line across both walls)
  if (two && tier >= 2) { seg(g, L(-ha, hs * 0.92), L(ha, hs * 0.92), 'rgba(70,52,30,.3)', Math.max(0.6, lw * 0.7)); seg(g, S(-hb, hs * 0.92), S(hb, hs * 0.92), 'rgba(30,22,12,.3)', Math.max(0.6, lw * 0.7)); }
  // (the one window the painter drew on the shaded wall: its frame and glass)
  if (tier >= 2) windowOn(g, S, -hb * 0.075, hb * 0.24, 0.4 * h, 0.76 * h, { tier, lw, lit: false, R });
  // an attic window in the gable that shows (a hipped roof has no gable)
  if (tier >= 3 && rh * u >= 14 && o.form !== 'hip') {
    if (along === 'a') windowOn(g, S, 0, hb * 0.15, h + rh * 0.2, h + rh * 0.5, { tier: Math.min(tier, 3), lw, lit: false, R });
    else windowOn(g, L, 0, ha * 0.13, h + rh * 0.2, h + rh * 0.5, { tier: Math.min(tier, 3), lw, lit: true, R });
  }
  // ---- the door: a frame; planks, a latch and a step from tier 3
  if (door && tier >= 2) {
    const zd = 0.62 * h, frame = '#3a2714';
    poly(g, [L(d0 - dw, 0), L(d0 + dw, 0), L(d0 + dw, zd), L(d0 - dw, zd)], null, frame, Math.max(0.8, lw * 0.9));
    if (tier >= 3) {
      for (const k of [-0.34, 0.34]) seg(g, L(d0 + dw * k, 0), L(d0 + dw * k, zd), 'rgba(24,14,6,.5)', Math.max(0.5, lw * 0.5));
      const p = L(d0 + dw * 0.55, zd * 0.48);
      g.fillStyle = BRASS.mid; g.beginPath(); g.arc(p[0], p[1], Math.max(0.8, 0.006 * u), 0, Math.PI * 2); g.fill();
      // the lintel over it and the step before it
      seg(g, L(d0 - dw * 1.35, zd), L(d0 + dw * 1.35, zd), '#5d4329', Math.max(1, lw * 1.3));
      poly(g, [q(d0 - dw * 1.3, hb, 0), q(d0 + dw * 1.3, hb, 0), q(d0 + dw * 1.3, hb + 0.03, 0), q(d0 - dw * 1.3, hb + 0.03, 0)], STONE.lit, 'rgba(70,58,36,.5)', Math.max(0.5, lw * 0.5));
    }
  }
  // ---- the roof in rows (a hipped roof: its end slope too)
  if (tier >= 2) courses(g, near, { tier, lw, roof, R });
  if (tier >= 2 && o.hip) courses(g, [o.hip[0], o.hip[1], o.hip[2], o.hip[2]], { tier: Math.min(tier, 2), lw, roof, R });
  // ---- the chimney's cap
  if (chimney && tier >= 2) {
    const ck = o.form === 'hip' ? 0.3 : 0.4;
    const c = along === 'a' ? q(-ha * ck, -hb * 0.1, h + rh * 0.86) : q(-ha * 0.1, -hb * ck, h + rh * 0.86), w = 0.022 * u, hh = 0.085 * u;
    // (a narrow cap of the stack's own stone and the dark of its flue: a wide pale cap on every stack was the same
    // white box on every roof of the town)
    if (tier >= 3) for (const k of [0.36, 0.68]) seg(g, [c[0] - w, c[1] - hh * k], [c[0] + w, c[1] - hh * k], 'rgba(58,48,32,.3)', Math.max(0.5, lw * 0.5));
    poly(g, [[c[0] - w * 1.14, c[1] - hh + w * 0.14], [c[0] + w * 1.14, c[1] - hh + w * 0.14], [c[0] + w * 1.14, c[1] - hh - w * 0.3], [c[0] - w * 1.14, c[1] - hh - w * 0.3]], STONE.mid, STONE.line, Math.max(0.5, lw * 0.6));
    poly(g, [[c[0] + w * 0.1, c[1] - hh + w * 0.14], [c[0] + w * 1.14, c[1] - hh + w * 0.14], [c[0] + w * 1.14, c[1] - hh - w * 0.3], [c[0] + w * 0.1, c[1] - hh - w * 0.3]], STONE.shade);
    poly(g, [[c[0] - w * 0.6, c[1] - hh - w * 0.3], [c[0] + w * 0.6, c[1] - hh - w * 0.3], [c[0] + w * 0.6, c[1] - hh - w * 0.52], [c[0] - w * 0.6, c[1] - hh - w * 0.52]], '#2a2018');
  }
  // ---- a lean-to against the shaded wall of some houses (living/detail/styles.mjs: which, by the house's own number)
  if (tier >= 2 && o.wall && hasLeanTo(o)) { const slope = leanTo(g, o); courses(g, slope, { tier: Math.min(tier, 2), lw, roof, R }); }
  g.restore();
}

// ------------------------------------------------------------------ a round tower
// (a count taken from the ratio of two of a tower's sizes, which is the same at every size: rounded the same at every
// size. A walled town's towers of size 2 stand seven and a half courses high, a course half their radius, and had
// seven rows of stones at some sizes of the town's picture and eight at others, by the last bit of a division)
const countOf = (ratio) => Math.round(ratio + 1e-9);
function tower(g, o) {
  // (`place`: where the tower stands, in units of `u` — the same on the board at every zoom, where onDevice below
  // turns `bx`, `by` into device px, and on a village's picture at every size the map makes it at. A seed taken from
  // device px gave the board's watchtower other joints at every step of the zoom, and one from the picture's px a
  // walled town's towers others at every step of its picture: the AI check of unit 3b, its first and its second)
  const { u, lw, bx, by, rr, ry, top, er, h, cone, roof, style = null, place = [bx / u, by / u] } = o;
  const tier = tierOf(rr * 3.4);
  // (a tower in its nation's stone and under its nation's top is its silhouette and its value: drawn at every size
  // — living/detail/styles.mjs. A top that is all the style's own draws its own rows)
  drumWash(g, o);
  if (tier < 2) { towerTop(g, o, tier); return; }
  const R = rng(hash32(Math.round(place[0] * 64), Math.round(place[1] * 64), 3)), H = h * u, own = !!style && style !== 'cone' && style !== 'needle';
  g.save();
  // courses of blocks: the painter's two bands become rows, faint, and here and there the joint between two blocks.
  // (Every row drawn firmly and every joint in its place made a running bond: the strongest pattern in the town, and
  // it read as brick. A tower is of rough stone: its courses are hinted at, a joint shows on one block in two or three)
  const rows = Math.max(3, Math.min(10, countOf(H / Math.max(MIN_PITCH * 1.6, rr * 0.5))));
  g.lineWidth = Math.max(0.5, lw * 0.5);
  for (let i = 1; i < rows; i++) {
    const yy = by - (H * i) / rows;
    g.strokeStyle = 'rgba(70,58,36,.13)';
    g.beginPath(); g.ellipse?.(bx, yy, rr, ry, 0, 0.12, Math.PI - 0.12); g.stroke();
    if (tier >= 3) for (let j = 0; j < 5; j++) {
      const t = 0.3 + (j + (i % 2 ? 0.5 : 0) + (R() - 0.5) * 0.3) * 0.52, show = R() < 0.42;
      if (t > Math.PI - 0.2 || !show) continue;
      const px = bx + Math.cos(t) * rr, py = yy + Math.sin(t) * ry;
      g.strokeStyle = 'rgba(70,58,36,.15)';
      g.beginPath(); g.moveTo(px, py); g.lineTo(px, py + H / rows); g.stroke();
    }
  }
  // (a drum that carries no cone is not a tower one goes into: the stone footing of a watchtower is drawn with the
  // kit's tower too — map/structures.mjs. It has its courses and nothing else: no slit, no door, no roof's rows)
  if (!(cone > 0) && !style) { g.restore(); return; }
  // the shaded side falls off a little more; a second slit; a door at its foot
  if (tier >= 3) {
    g.fillStyle = 'rgba(40,32,20,.75)'; g.fillRect(bx + rr * 0.32, top + H * 0.56, rr * 0.16, H * 0.14);
    const dw2 = rr * 0.3, dh = Math.min(H * 0.24, rr * 1.5), fy = by + ry * 0.94;
    g.fillStyle = '#3d2a16'; g.beginPath(); g.moveTo(bx - dw2, fy); g.lineTo(bx - dw2, fy - dh * 0.7); g.quadraticCurveTo(bx, fy - dh * 1.1, bx + dw2, fy - dh * 0.7); g.lineTo(bx + dw2, fy); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(30,20,10,.8)'; g.lineWidth = Math.max(0.6, lw * 0.7); g.stroke();
  }
  // the cone's rows (the kit's own cone: a top of the style's own has drawn over it)
  if (cone > 0 && !own) {
    const C = cone * u, bands = Math.max(2, Math.min(5, countOf(C / Math.max(MIN_PITCH * 1.5, er * 0.5))));
    g.strokeStyle = 'rgba(30,14,8,.26)'; g.lineWidth = Math.max(0.6, lw * 0.6);
    for (let i = 1; i < bands; i++) { const k = i / bands; g.beginPath(); g.ellipse?.(bx, top - C * k, er * (1 - k), er * (1 - k) * (ry / rr), 0, 0.1, Math.PI - 0.1); g.stroke(); }
    if (tier >= 3) { g.strokeStyle = 'rgba(30,14,8,.16)'; for (const k of [-0.5, 0.05, 0.55]) { g.beginPath(); g.moveTo(bx + er * k, top + er * (ry / rr) * Math.sqrt(Math.max(0, 1 - k * k))); g.lineTo(bx, top - C); g.stroke(); } }
  }
  g.restore();
  towerTop(g, o, tier);
}

// ------------------------------------------------------------------ a keep
function keep(g, o) {
  const { u, lw, q, a, h } = o;
  const tier = tierOf(a * 2 * u);
  // (a keep's top in its nation's way, at every size: living/detail/styles.mjs)
  if (tier < 2) { keepTop(g, o); return; }
  const R = rng(hash32(Math.round(a * 1000), Math.round(h * 1000), 9));
  g.save();
  g.strokeStyle = 'rgba(70,58,36,.2)'; g.lineWidth = Math.max(0.5, lw * 0.55);
  // joints between the painter's five courses, on both faces
  for (let i = 0; i < 5; i++) {
    const z0 = (h * i) / 5, z1 = (h * (i + 1)) / 5, n = tier >= 3 ? 5 : 3;
    for (let j = 0; j < n; j++) {
      const k = -1 + (2 * (j + (i % 2 ? 0.5 : 0.1) + (R() - 0.5) * 0.2)) / n;
      if (k > 0.96) continue;
      g.beginPath(); g.moveTo(...q(a * k, a, z0)); g.lineTo(...q(a * k, a, z1)); g.stroke();
      g.beginPath(); g.moveTo(...q(a, -a * k, z0)); g.lineTo(...q(a, -a * k, z1)); g.stroke();
    }
  }
  // the foot of the keep in its own shade
  const zb = 0.16 * h;
  poly(g, [q(-a, a, 0), q(a, a, 0), q(a, a, zb), q(-a, a, zb)], fade(g, q(0, a, 0), q(0, a, zb), 'rgba(60,48,28,.26)', 'rgba(60,48,28,0)'));
  poly(g, [q(a, -a, 0), q(a, a, 0), q(a, a, zb), q(a, -a, zb)], fade(g, q(a, 0, 0), q(a, 0, zb), 'rgba(26,20,12,.3)', 'rgba(26,20,12,0)'));
  if (tier >= 3) for (const k of [-0.5, 0.5]) poly(g, [q(a * (k - 0.1), a, h * 0.58), q(a * (k + 0.1), a, h * 0.58), q(a * (k + 0.1), a, h * 0.72), q(a * (k - 0.1), a, h * 0.72)], 'rgba(52,40,24,.78)');
  g.restore();
  keepTop(g, o);
}

// ------------------------------------------------------------------ a ring fence
function ring(g, { u, lw, x, y, rx, ry, hh, s, e, n, back, stone, style = null }) {
  // (a wall in its nation's stone, at every size: living/detail/styles.mjs)
  if (style) ringWash(g, { x, y, rx, ry, hh, s, e, stone, style });
  if (u < 60) return;
  g.save();
  if (stone) {
    // courses, and from nearer the joints between the blocks
    g.strokeStyle = 'rgba(70,58,36,.2)'; g.lineWidth = Math.max(0.5, lw * 0.55);
    for (const k of [0.25, 0.75]) { g.beginPath(); g.ellipse?.(x, y - hh * k, rx, ry, 0, s, e); g.stroke(); }
    if (u >= 110) for (let row = 0; row < 4; row++) {
      const m = Math.max(4, Math.round(((e - s) * rx) / Math.max(9, hh * 0.9)));
      for (let i = 0; i < m; i++) {
        const t = s + ((e - s) * (i + (row % 2 ? 0.5 : 0))) / m;
        if (t >= e) continue;
        const px = x + Math.cos(t) * rx, py = y + Math.sin(t) * ry;
        g.beginPath(); g.moveTo(px, py - hh * row * 0.25); g.lineTo(px, py - hh * (row + 1) * 0.25); g.stroke();
      }
    }
  } else {
    // a palisade: every stake sharpened, a binding rail two thirds up
    const tip = hh * 0.2, c = back ? WOOD.mid : WOOD.lit;
    g.fillStyle = c; g.strokeStyle = 'rgba(46,30,14,.5)'; g.lineWidth = Math.max(0.5, lw * 0.6);
    for (let i = 0; i < n; i++) {
      const t0 = s + ((e - s) * i) / n, t1 = s + ((e - s) * (i + 1)) / n, tm = (t0 + t1) / 2;
      const p0 = [x + Math.cos(t0) * rx, y - hh + Math.sin(t0) * ry], p1 = [x + Math.cos(t1) * rx, y - hh + Math.sin(t1) * ry], pm = [x + Math.cos(tm) * rx, y - hh - tip + Math.sin(tm) * ry];
      g.beginPath(); g.moveTo(...p0); g.lineTo(...pm); g.lineTo(...p1); g.closePath(); g.fill(); g.stroke();
    }
    if (u >= 100) {
      g.strokeStyle = 'rgba(40,26,12,.4)'; g.lineWidth = Math.max(0.8, lw * 1.2); g.beginPath(); g.ellipse?.(x, y - hh * 0.62, rx, ry, 0, s, e); g.stroke();
      g.strokeStyle = 'rgba(240,214,170,.22)'; g.lineWidth = Math.max(0.5, lw * 0.5); g.beginPath(); g.ellipse?.(x, y - hh * 0.62 - Math.max(0.8, lw * 0.9), rx, ry, 0, s, e); g.stroke();
    }
  }
  g.restore();
}

// ------------------------------------------------------------------ the ground a village stands on
function ground(g, { u, x, y, r, paths, F }) {
  if (u < 70 || !g.ellipse) return;
  const R = rng(hash32(Math.round(r * 1000), paths.length, 77)), rx = r * u * 0.9, ry = rx * F;
  g.save();
  // cart ruts along each path that leaves the village: two thin lines either side of its middle
  g.lineCap = 'round';
  for (const a of paths) {
    const x1 = x + Math.cos(a) * r * u * 1.5, y1 = y + Math.sin(a) * r * F * u * 1.5, cxp = x + Math.cos(a) * r * u * 0.7 + 0.06 * u, cyp = y + Math.sin(a) * r * F * u * 0.7;
    const nx = -Math.sin(a), ny = Math.cos(a) * F;
    for (const k of [-0.018, 0.018]) {
      g.strokeStyle = 'rgba(110,84,48,.28)'; g.lineWidth = Math.max(0.7, 0.007 * u);
      g.beginPath(); g.moveTo(x + nx * k * u, y + 0.05 * u + ny * k * u); g.quadraticCurveTo(cxp + nx * k * u, cyp + ny * k * u, x1 + nx * k * u, y1 + ny * k * u); g.stroke();
    }
  }
  // pebbles, worn patches and flecks of straw on the packed earth
  const pts = poisson(R, { box: [x - rx, y - ry, x + rx, y + ry], r: Math.max(5, u * 0.05), inside: (px, py) => ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 < 1, tries: 6 });
  for (const [px, py] of pts) {
    const k = R();
    if (k < 0.5) {
      const pr = Math.max(0.8, u * (0.006 + R() * 0.006));
      g.fillStyle = 'rgba(96,74,40,.26)'; g.beginPath(); g.ellipse(px + pr * 0.4, py + pr * 0.3, pr * 1.1, pr * 0.6, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = R() < 0.5 ? 'rgba(236,226,200,.8)' : 'rgba(196,184,156,.8)'; g.beginPath(); g.ellipse(px, py, pr, pr * 0.66, 0, 0, Math.PI * 2); g.fill();
    } else if (k < 0.8) {
      const pr = u * (0.022 + R() * 0.03);
      g.fillStyle = 'rgba(120,92,52,.1)'; g.beginPath(); g.ellipse(px, py, pr, pr * F, 0, 0, Math.PI * 2); g.fill();
    } else {
      g.strokeStyle = 'rgba(232,206,128,.5)'; g.lineWidth = Math.max(0.6, u * 0.004);
      const a = R() * Math.PI, l = u * 0.014; g.beginPath(); g.moveTo(px - Math.cos(a) * l, py - Math.sin(a) * l * F); g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l * F); g.stroke();
    }
  }
  g.restore();
}

// ------------------------------------------------------------------ the small things
function field(g, { u, lw, at, w, d }) {
  if (u < 90) return;
  const R = rng(hash32(Math.round(w * 1000), Math.round(d * 1000), 61));
  g.save();
  // the crop along each furrow: the row itself, a little lighter than the soil between, broken here and there where
  // a plant is missing. Rows only. (Short strokes standing up in every row were drawn first: across the furrows'
  // own lines they made a hatch, and a field read as a woven mat)
  g.lineCap = 'round'; g.strokeStyle = 'rgba(255,248,214,.26)'; g.lineWidth = Math.max(0.8, u * 0.007);
  for (let i = 0; i < 6; i++) {
    const j = -d + (2 * d * (i + 0.5)) / 6;
    for (let k = -w + R() * 0.03; k < w;) {
      const k1 = Math.min(w, k + 0.05 + R() * 0.2);
      g.beginPath(); g.moveTo(...at(k, j)); g.lineTo(...at(k1, j)); g.stroke();
      k = k1 + 0.012 + R() * 0.04;
    }
  }
  // its near edges a little darker (the furrow's own depth)
  g.strokeStyle = 'rgba(60,44,18,.3)'; g.lineWidth = Math.max(0.8, lw * 0.9);
  g.beginPath(); g.moveTo(...at(-w, d)); g.lineTo(...at(w, d)); g.lineTo(...at(w, -d)); g.stroke();
  g.restore();
}
function stall(g, { u, lw = 1, sx, sy, w, h }) {
  if (u < 100) return;
  // how it is built: the two posts that carry its awning, the planks of its counter, the awning's own shade on the
  // counter. Its counter is bare: what a stall sells is no record's (baskets of goods were drawn first)
  const t = Math.max(0.6, lw * 0.7);
  for (const k of [-0.94, 0.94]) seg(g, [sx + w * k, sy - h * 0.5], [sx + w * k, sy - h * 0.74], WOOD.dark, Math.max(1, lw * 1.3));
  poly(g, [[sx - w, sy - h * 0.5], [sx + w, sy - h * 0.5], [sx + w, sy - h * 0.4], [sx - w, sy - h * 0.4]], 'rgba(30,20,10,.22)');
  g.strokeStyle = 'rgba(46,30,14,.4)'; g.lineWidth = Math.max(0.5, lw * 0.5);
  for (const k of [-0.5, 0, 0.5]) { g.beginPath(); g.moveTo(sx + w * k, sy - h * 0.48); g.lineTo(sx + w * k, sy - 0.5); g.stroke(); }
  // (the counter's top edge catches the light)
  seg(g, [sx - w, sy - h * 0.5], [sx + w, sy - h * 0.5], 'rgba(240,214,170,.5)', t);
}
function hay(g, { u, lw, hx, hy, r }) {
  if (u < 100) return;
  g.save(); g.strokeStyle = 'rgba(120,88,26,.42)'; g.lineWidth = Math.max(0.5, lw * 0.5);
  for (const k of [-0.5, 0, 0.5]) { g.beginPath(); g.moveTo(hx + r * k * 1.1, hy - r * 0.1); g.quadraticCurveTo(hx + r * k * 0.7, hy - r * 1.1, hx + r * k * 0.2, hy - r * 1.8); g.stroke(); }
  // (the band that ties it)
  g.strokeStyle = 'rgba(96,66,22,.6)'; g.beginPath(); g.moveTo(hx - r * 0.72, hy - r * 0.9); g.quadraticCurveTo(hx, hy - r * 0.7, hx + r * 0.72, hy - r * 0.9); g.stroke();
  g.restore();
}
function well(g, { u, lw, wx, wy, r }) {
  if (u < 150) return;
  // the rope and the bucket under its roof
  seg(g, [wx, wy - r * 2.3], [wx, wy - r * 1.05], 'rgba(60,44,24,.8)', Math.max(0.6, lw * 0.6));
  poly(g, [[wx - r * 0.24, wy - r * 1.05], [wx + r * 0.24, wy - r * 1.05], [wx + r * 0.19, wy - r * 0.68], [wx - r * 0.19, wy - r * 0.68]], WOOD.mid, 'rgba(46,30,14,.8)', Math.max(0.5, lw * 0.6));
}
function tree(g, { u, tx, ty, r }) {
  if (u < 90 || !g.ellipse) return;
  // the light caught on its crown, the dark under it
  g.fillStyle = 'rgba(214,236,150,.24)'; g.beginPath(); g.ellipse(tx - r * 0.3, ty - r * 1.72, r * 0.5, r * 0.3, -0.5, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(16,30,14,.2)'; g.beginPath(); g.ellipse(tx + r * 0.36, ty - r * 0.78, r * 0.7, r * 0.34, 0.3, 0, Math.PI * 2); g.fill();
}

// ------------------------------------------------------------------ what a yard is furnished with
const INK = 'rgba(46,30,14,.75)';
/**
 * A box standing on the ground at (gx, gy), seen on its corner as the houses are: half sizes `a` (to the lower right)
 * and `b` (to the lower left), from `z0` up to `z1`; `cols`: its lit face, its shaded face, its top.
 */
const box = (g, K, lw, gx, gy, a, b, z0, z1, [lit, shaded, top]) => {
  const q = (da, db, z) => K.Q(gx, gy, da, db, z), w = Math.max(0.5, lw * 0.6);
  poly(g, [q(a, -b, z0), q(a, b, z0), q(a, b, z1), q(a, -b, z1)], shaded, INK, w);
  poly(g, [q(-a, b, z0), q(a, b, z0), q(a, b, z1), q(-a, b, z1)], lit, INK, w);
  poly(g, [q(-a, -b, z1), q(a, -b, z1), q(a, b, z1), q(-a, b, z1)], top, INK, w);
};
/** The shadow a low thing of half sizes (a, b) and height `h` lays to the lower right. */
const cast = (g, K, gx, gy, a, b, h) => poly(g, [K.Q(gx, gy, -a, b, 0), K.Q(gx, gy, a + h, b, 0), K.Q(gx, gy, a + h, -b, 0), K.Q(gx, gy, a, -b, 0)], 'rgba(30,22,12,.2)');
/** A bench: a plank on two trestles. */
const bench = (g, K, u, lw, gx, gy) => {
  const a = 0.044, b = 0.013, h = 0.024, t = 0.007;
  cast(g, K, gx, gy, a, b, h);
  for (const k of [-0.74, 0.74]) box(g, K, lw, gx + a * k * 0.5, gy + a * k * 0.5, 0.005, b * 0.8, 0, h - t, [WOOD.shade, WOOD.dark, WOOD.dark]);
  box(g, K, lw, gx, gy, a, b, h - t, h, [WOOD.lit, WOOD.shade, WOOD.mid]);
};
/** A hitching rail: two posts and the bar across them. */
const rail = (g, K, u, lw, gx, gy) => {
  const a = 0.05, h = 0.042, p = 0.0055;
  cast(g, K, gx, gy, a, p, h * 0.7);
  for (const k of [-0.82, 0.82]) box(g, K, lw, gx + a * k * 0.5, gy + a * k * 0.5, p, p, 0, h, [WOOD.lit, WOOD.shade, WOOD.mid]);
  box(g, K, lw, gx, gy, a, 0.004, h * 0.72, h * 0.72 + 0.007, [WOOD.lit, WOOD.shade, WOOD.mid]);
};
// (no water trough: a box of planks was drawn, the water in it. Small, in a yard, the water did not read, and the
// second check took it for a chest left lying in the road: goods. Nothing box-shaped is furniture here)
/** A bush: the kit's own tree, small (its trunk hidden in its leaf). */
const bush = (g, K, u, lw, gx, gy) => K.tree?.(gx, gy, 0.4);
/** A stump: what a tree leaves (by the woodcutter's: the block wood is split on, with nothing on it). */
const stump = (g, K, u, lw, gx, gy) => {
  const [bx, by] = K.P(gx, gy), r = 0.022 * u;
  g.fillStyle = 'rgba(30,22,12,.2)'; g.beginPath(); g.ellipse?.(bx + r * 0.7, by + r * 0.14, r * 1.4, r * 0.5, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#7d5630'; g.strokeStyle = INK; g.lineWidth = Math.max(0.5, lw * 0.7);
  g.beginPath(); g.moveTo(bx - r, by - r * 0.7); g.lineTo(bx - r, by); g.ellipse?.(bx, by, r, r * 0.5, 0, Math.PI, 0, true); g.lineTo(bx + r, by - r * 0.7); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#c9a26a'; g.beginPath(); g.ellipse?.(bx, by - r * 0.7, r, r * 0.5, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(120,86,46,.6)'; g.lineWidth = Math.max(0.5, lw * 0.45); g.beginPath(); g.ellipse?.(bx, by - r * 0.7, r * 0.5, r * 0.25, 0, 0, Math.PI * 2); g.stroke();
};
/**
 * Where the furniture of a yard stands, by tier (ground units about the village's middle): clear of the houses, the
 * well, the stalls and the gate's road. Only what a yard is furnished with: nothing that is stored, sold or worked with.
 */
export const YARD = Object.freeze([
  Object.freeze([['bench', 0.2, 0.08], ['bush', -0.46, 0.22], ['bush', 0.3, 0.3]]),
  Object.freeze([['bench', 0.33, 0.13], ['bush', -0.345, 0.31], ['rail', 0.62, 0.06], ['bush', -0.66, 0.02]]),
  Object.freeze([['bench', 0.16, 0.42], ['bush', -0.4, 0.26], ['bush', 0.44, 0.44], ['rail', -0.1, 0.12]]),
  Object.freeze([['rail', 0.12, 0.3], ['rail', -0.12, 0.3], ['bench', 0.4, 0.2], ['bench', -0.4, 0.2]]),
]);
/** The kinds of furniture a yard has. */
export const FURNITURE = Object.freeze({ bench, rail, bush, stump });
function village({ g, K, u, lw, add, tier, r, roof }, { gates = true } = {}) {
  // (a walled town's gate stands between two towers, at every size: living/detail/styles.mjs)
  if (gates) gateTowers({ K, add, tier, r, roof });
  if (u < 100) return;
  for (const [kind, gx, gy] of YARD[tier] ?? []) add(gy, () => FURNITURE[kind](g, K, u, lw, gx, gy));
}
/**
 * Beside an annex (map/village.mjs annexes: 0 farm, 1 woodcutter, 2 quarry, 3 mine, 4 market, 5 school, 6 workshop):
 * a piece of furniture where one belongs, `[kind, dx, dy]` from the annex. Nothing of the trade itself — no sacks, no
 * ore, no charcoal, no tool: what an annex has made or holds is the record's to say.
 */
export const ANNEX_YARD = Object.freeze({ 0: ['rail', 0.2, -0.02], 1: ['stump', 0.16, 0.2], 4: ['bench', -0.14, 0.12] });
function annex(i, { g, K, u, lw, gx, gy, add }) {
  const it = ANNEX_YARD[i];
  if (u < 110 || !it) return;
  add(gy + it[2], () => FURNITURE[it[0]](g, K, u, lw, gx + it[1], gy + it[2]));
}

// ------------------------------------------------------------------ the things drawn with the kit (map/structures.mjs)
/** From how large (`u`, px) a structure's own detail is drawn. */
export const STRUCTURE_FROM = 80;
/**
 * A watchtower, a palisade, a fort, drawn more finely: only what the thing is made of — the planks of a platform and
 * of a gate, the light along a timber's edge, the grain of a stake, the rows of a roof, the joints of a stone facing.
 * `o`: the geometry the thing's own painter has just used (map/structures.mjs). These are painted with every frame
 * (no picture of them is kept), so each is a few strokes.
 */
function structure(kind, g, o) {
  const { u, lw } = o;
  if (!(u >= STRUCTURE_FROM) || !g?.save) return;
  // (strokes a pixel wide and a third opaque were drawn first: on the board, at the closest view, the third and the
  // fourth check of the photographs saw no difference from the thing without them. A plank's joint, a roof's row and
  // a rail are drawn to be seen: from 0.8 px, at half strength and more)
  const thin = Math.max(0.8, lw * 0.6), mid = Math.max(1, lw * 0.9), dark = 'rgba(46,30,14,.5)', light = 'rgba(255,236,196,.5)';
  g.save();
  g.lineCap = 'butt';
  if (kind === 'tower') {
    const { P, legs, top, s, r0, z0, apex } = o;
    // the light along the two legs that face it; the boards of the lookout's two walls that show, dark under its
    // eave; the planks of the platform; the rows of the roof's two faces, each a light band over a dark line
    for (const i of [0, 3]) { const [b, t] = legs[i]; seg(g, [b[0] - lw * 0.7, b[1]], [t[0] - lw * 0.7, t[1]], light, thin); }
    if (z0 > top) {
      for (let i = 1; i < 5; i++) { const k = -1 + (2 * i) / 5; seg(g, P(s * k, s, top), P(s * k, s, z0), dark, thin); seg(g, P(s, -s * k, top), P(s, -s * k, z0), 'rgba(30,20,10,.56)', thin); }
      const ze = top + (z0 - top) * 0.74;
      poly(g, [P(-s, s, ze), P(s, s, ze), P(s, s, z0), P(-s, s, z0)], 'rgba(40,26,12,.26)');
      poly(g, [P(s, -s, ze), P(s, s, ze), P(s, s, z0), P(s, -s, z0)], 'rgba(24,14,6,.3)');
    }
    for (const k of [-0.5, 0, 0.5]) seg(g, P(s * k, -s, top), P(s * k, s, top), dark, thin);
    for (const [e0, e1, c, hi] of [[P(-r0, r0, z0), P(r0, r0, z0), 'rgba(24,12,6,.42)', 'rgba(255,244,214,.3)'], [P(r0, -r0, z0), P(r0, r0, z0), 'rgba(24,12,6,.5)', 'rgba(255,244,214,.14)']]) {
      for (const k of [0.26, 0.5, 0.74]) {
        seg(g, mix(e0, apex, k), mix(e1, apex, k), c, mid);
        seg(g, mix(e0, apex, k + 0.05), mix(e1, apex, k + 0.05), hi, thin);
      }
    }
  } else if (kind === 'palisade') {
    const { stakes, gate } = o;
    // each stake: the light on its left edge, a line of its grain; the rail that binds them, two thirds up; the gate's
    // planks and the studs of its band
    const list = stakes ?? [];
    for (const [px, py, h, w] of list) {
      seg(g, [px - w + lw * 0.8, py - h * 0.08], [px - w + lw * 0.8, py - h * 0.96], light, thin);
      seg(g, [px - w * 0.2, py - h * 0.12], [px - w * 0.2, py - h * 0.86], 'rgba(46,30,14,.4)', thin);
    }
    // (the rail at one height above the ground along the whole fence — the stakes are of unlike heights, and a rail
    // at a share of each stake's own height ran zigzag: a garland)
    const hr = list.length ? (list.reduce((n, st) => n + st[2], 0) / list.length) * 0.58 : 0;
    for (let i = 1; i < list.length; i++) {
      const [x0, y0, , w0] = list[i - 1], [x1, y1] = list[i];
      // (only between stakes that stand side by side: the gate's gap is not railed across)
      if (Math.abs(x1 - x0) > w0 * 3.2) continue;
      seg(g, [x0, y0 - hr], [x1, y1 - hr], 'rgba(40,26,12,.56)', mid);
      seg(g, [x0, y0 - hr - mid], [x1, y1 - hr - mid], 'rgba(240,214,170,.34)', thin);
    }
    if (gate?.length === 5) {
      const [x0, y0, x1, y1, gh] = gate;
      for (const k of [0.25, 0.5, 0.75]) { const p = mix([x0, y0], [x1, y1], k); seg(g, p, [p[0], p[1] - gh], 'rgba(30,20,10,.4)', thin); }
      g.fillStyle = 'rgba(210,216,220,.75)';
      for (const k of [0.14, 0.38, 0.62, 0.86]) { const p = mix([x0, y0 - gh * 0.5], [x1, y1 - gh * 0.5], k); g.beginPath(); g.arc?.(p[0], p[1], Math.max(0.7, 0.007 * u), 0, Math.PI * 2); g.fill(); }
    }
  } else if (kind === 'fort') {
    const { Q, o: half, h } = o;
    // the joints of the bank's stone facing, row over row, on its two faces
    const bands = [[0, 0.035], [0.035, 0.07], [0.07, h]];
    bands.forEach(([z0, z1], row) => {
      for (let j = 0; j < 7; j++) {
        const k = -1 + (2 * (j + (row % 2 ? 0.5 : 0.1))) / 7;
        if (k > 0.96) continue;
        seg(g, Q(half * k, half, z0), Q(half * k, half, z1), 'rgba(70,58,36,.36)', thin);
        seg(g, Q(half, -half * k, z0), Q(half, -half * k, z1), 'rgba(40,32,20,.42)', thin);
      }
    });
  }
  g.restore();
}

// ------------------------------------------------------------------ painted straight onto the board
/** How many device px one unit of the context is: 1 on a bitmap of a piece's own, the board's zoom where a thing is painted straight onto the map. */
export const scaleOf = (g) => { const m = g?.getTransform?.(), k = m && Number.isFinite(m.a) ? Math.hypot(m.a, m.b) : 1; return k > 0 ? k : 1; };
/**
 * A painter of this file decides what to draw by a thing's size in px (`u`, and what is measured with it), which is
 * right on a bitmap made for the size on screen (a village's). The things of map/structures.mjs are painted straight
 * onto the board with every frame: their `u` is in world px, a third or a fifth of their size on screen, and every
 * painter here found them too small for anything (the third check of the photographs: the watchtower and the fence
 * were finer on the bench and as they had been on the board). So where the context is scaled, the painter is given
 * the same geometry in device px on a context brought back to them. `how`: which of the geometry's fields are in
 * the context's units — 'n' a length, 'p' a point (or a list of lengths), 'pp' a list of points, 'ppp' a list of
 * lists of points, 'f' a function that gives a point; every other field is a share of `u` and stays.
 */
export function onDevice(g, o, how, paint) {
  const k = scaleOf(g);
  if (Math.abs(k - 1) < 0.02 || !g?.save || !g.scale) return paint(g, o);
  const sc = p => p.map(v => v * k), out = { ...o, u: o.u * k, lw: (o.lw ?? 1) * k };
  for (const [key, kind] of Object.entries(how)) {
    const v = o[key];
    if (v === null || v === undefined) continue;
    out[key] = kind === 'n' ? v * k : kind === 'p' ? sc(v) : kind === 'pp' ? v.map(sc) : kind === 'ppp' ? v.map(row => row.map(sc)) : kind === 'f' ? (...a) => sc(v(...a)) : v;
  }
  g.save(); g.scale(1 / k, 1 / k);
  try { return paint(g, out); } finally { g.restore(); }
}
const STRUCTURE_GEOMETRY = Object.freeze({
  tower: { P: 'f', legs: 'ppp', apex: 'p' },
  palisade: { stakes: 'pp', gate: 'p' },
  fort: { Q: 'f' },
});

/** The set of painters the village painter calls (map/village.mjs `setVillageDetail`). */
// (`begin`, `end`, `shape`, `forms`, `gate`: the ways of building — living/detail/styles.mjs. A house of a form the
// kit has not is painted there and then finished here as every house is)
export const TOWN_DETAIL = Object.freeze({
  // (…and, after it, the brick stack of a plain house of a nation that builds its stacks in brick: living/detail/styles.mjs)
  house: (g, o) => onDevice(g, o, { q: 'f', near: 'pp' }, (c, oo) => { house(c, oo); plainStack(c, oo); }),
  tower: (g, o) => onDevice(g, { ...o, place: o.place ?? [o.bx / o.u, o.by / o.u] }, { bx: 'n', by: 'n', rr: 'n', ry: 'n', top: 'n', er: 'n' }, tower),
  keep: (g, o) => onDevice(g, o, { q: 'f' }, keep),
  ring, ground, field, stall, hay, well, tree, village: o => village(o), annex,
  structure: (kind, g, o) => onDevice(g, o, STRUCTURE_GEOMETRY[kind] ?? {}, (c, geometry) => structure(kind, c, geometry)),
  begin, end, shape,
  forms: Object.freeze({
    house: (g, o) => {
      if (o.form === 'hip') { const made = hipHouse(g, o); house(g, { ...o, ...made }); return true; }
      // (a house with stepped gables: its roof and walls, then what every house is finished with — but for the
      // chimney's cap, the stack is the form's own —, then what stands before the roof: the stack, the near gable)
      if (o.form === 'step') { const made = stepHouse(g, o); house(g, { ...o, ...made, chimney: false }); stepGable(g, o); return true; }
      return false;
    },
  }),
  gate: gateSpan,
});
/** The same without the nations' ways of building: every village the kit's one village, drawn finely (`?items=0`, for looking at one against the other). */
export const TOWN_DETAIL_PLAIN = Object.freeze({ ...TOWN_DETAIL, village: o => village(o, { gates: false }), begin: undefined, end: undefined, shape: undefined, forms: undefined, gate: undefined });
