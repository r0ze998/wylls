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
// a village's yard the small still things a yard has (barrels, crates, a woodpile). No people, no animals, no smoke,
// no lit window: those would say that something is happening.
//
// How it was chosen (the record: workstreams/07-player-experience/living-map/DETAIL.ja.md): nothing is bundled. The
// open-source projects read for this agree on a few rules, and those are followed in this painter's own code — a
// fixed table of face tones under one light; course textures clipped to a face (rows with a light upper band and a
// dark lower one, joints staggered row by row); a darker band at a wall's foot and under an eave; one opening a bay,
// bays = wall width / 1.15 storeys; detail by size on screen, nothing with a pitch under 3 px; one stream of numbers
// per building so a finer tier never changes a coarser one's picture. No code of theirs is here.
import { VILLAGE_PALETTE } from '../../map/village.mjs';
import { hash32, rng, poisson } from './noise.mjs';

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
 * light upper band and a dark lower one; from tier 3 the joints between the shingles, staggered row by row.
 */
function courses(g, slope, { tier, lw, roof, R }) {
  const [e0, e1, r1, r0] = slope, run = (dist(r0, e0) + dist(r1, e1)) / 2, wide = (dist(e0, e1) + dist(r0, r1)) / 2;
  const pitch = Math.max(MIN_PITCH, run / (tier >= 3 ? 7 : 5)), n = Math.max(2, Math.min(9, Math.round(run / pitch)));
  if (run / n < MIN_PITCH) return;
  g.save();
  g.beginPath(); slope.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.clip?.();
  const at = (k, s) => mix(mix(r0, e0, k), mix(r1, e1, k), s);
  for (let i = 0; i < n; i++) {
    const k0 = i / n, k1 = (i + 1) / n, top = k0 + (k1 - k0) * 0.3, low = k0 + (k1 - k0) * 0.8;
    poly(g, [at(k0, 0), at(k0, 1), at(top, 1), at(top, 0)], 'rgba(255,244,214,.13)');
    poly(g, [at(low, 0), at(low, 1), at(k1, 1), at(k1, 0)], 'rgba(24,12,6,.24)');
    if (tier >= 3) {
      const joints = Math.max(2, Math.round(wide / (run / n * (tier >= 4 ? 1.5 : 2.1))));
      g.strokeStyle = 'rgba(24,12,6,.2)'; g.lineWidth = Math.max(0.6, lw * 0.55);
      for (let j = 0; j < joints; j++) {
        const s = (j + (i % 2 ? 0.5 : 0) + (R() - 0.5) * 0.16) / joints;
        if (s <= 0.02 || s >= 0.98) continue;
        g.beginPath(); g.moveTo(...at(k0 + (k1 - k0) * 0.12, s)); g.lineTo(...at(k1, s)); g.stroke();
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
  if (tier >= 3) {
    const bar = lit ? 'rgba(90,64,38,.9)' : 'rgba(60,44,26,.9)', w = Math.max(0.6, lw * 0.6);
    seg(g, W(c, z0), W(c, z1), bar, w);
    seg(g, W(c - half, (z0 + z1) / 2), W(c + half, (z0 + z1) / 2), bar, w);
    // the sill: a lighter ledge under it
    poly(g, quad(c - half - f * 1.8, c + half + f * 1.8, z0 - fz * 2.2, z0 - fz), lit ? '#e9dcbd' : '#a99a7a');
  }
}

// ------------------------------------------------------------------ a house
function house(g, o) {
  const { u, lw, q, gx, gy, ha, hb, h, rh, along, roof, door, chimney, timber, near } = o;
  const tier = tierOf((ha + hb) * u);
  if (!tier || !near) return;
  const R = rng(hash32(Math.round(gx * 997), Math.round(gy * 991), Math.round(ha * 1000)));
  /** The wall that faces the lower left (lit) and the one that faces the lower right (shaded). */
  const L = (a, z) => q(a, hb, z), S = (b, z) => q(ha, b, z);
  const d0 = along === 'a' ? ha * 0.3 : -ha * 0.1, dw = Math.min(0.03, ha * 0.24);
  g.save();
  g.lineJoin = 'round'; g.lineCap = 'butt';
  // ---- a stone footing under the plaster (not across the door)
  if (tier >= 3) {
    const zf = 0.16 * h, m = dw * 1.25;
    for (const [a0, a1] of door ? [[-ha, d0 - m], [d0 + m, ha]] : [[-ha, ha]]) {
      if (a1 - a0 < 0.01) continue;
      poly(g, [L(a0, 0), L(a1, 0), L(a1, zf), L(a0, zf)], STONE.mid);
      seg(g, L(a0, zf), L(a1, zf), 'rgba(70,58,36,.45)', Math.max(0.6, lw * 0.6));
      const n = Math.max(1, Math.round(((a1 - a0) * u) / 9));
      for (let i = 1; i < n; i++) { const a = a0 + ((a1 - a0) * (i + (R() - 0.5) * 0.3)) / n; seg(g, L(a, 0), L(a, zf), 'rgba(70,58,36,.3)', Math.max(0.5, lw * 0.5)); }
    }
    poly(g, [S(-hb, 0), S(hb, 0), S(hb, zf), S(-hb, zf)], STONE.shade);
    seg(g, S(-hb, zf), S(hb, zf), 'rgba(40,32,20,.45)', Math.max(0.6, lw * 0.6));
  }
  // ---- timber: posts, a rail and braces on the wall that faces the viewer (the hall always; one cottage in three)
  if (tier >= 3 && (timber || R() < 0.34)) {
    const c = timber ? 'rgba(92,64,36,.62)' : 'rgba(104,76,46,.5)', w = Math.max(0.9, lw * 1.05), zr = 0.56 * h;
    const posts = timber ? [-0.96, 0.96] : [-0.94, 0.94];
    for (const k of posts) seg(g, L(ha * k, 0), L(ha * k, h), c, w);
    if (!timber) seg(g, L(-ha, zr), L(ha, zr), c, w);
    // braces in the upper panels, leaning in from the corner posts
    seg(g, L(-ha * 0.96, zr), L(-ha * 0.62, h), c, w * 0.9);
    seg(g, L(ha * 0.96, zr), L(ha * 0.62, h), c, w * 0.9);
    if (along === 'b') {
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
  const bays = baysOf(2 * ha, h), bw = (2 * ha) / bays, half = Math.min(bw * 0.27, 0.034), z0 = 0.4 * h, z1 = 0.8 * h;
  if (half * u >= 1.6) for (let i = 0; i < bays; i++) {
    const c = -ha + (i + 0.5) * bw;
    if (door && Math.abs(c - d0) < dw + half + bw * 0.1) continue;
    windowOn(g, L, c, half, z0, z1, { tier, lw, lit: true, R });
  }
  // (the one window the painter drew on the shaded wall: its frame and glass)
  if (tier >= 2) windowOn(g, S, -hb * 0.075, hb * 0.24, 0.4 * h, 0.76 * h, { tier, lw, lit: false, R });
  // an attic window in the gable that shows
  if (tier >= 3 && rh * u >= 14) {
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
  // ---- the roof in rows
  if (tier >= 2) courses(g, near, { tier, lw, roof, R });
  // ---- the chimney's cap
  if (chimney && tier >= 2) {
    const c = along === 'a' ? q(-ha * 0.4, -hb * 0.1, h + rh * 0.86) : q(-ha * 0.1, -hb * 0.4, h + rh * 0.86), w = 0.022 * u, hh = 0.085 * u;
    if (tier >= 3) for (const k of [0.36, 0.68]) seg(g, [c[0] - w, c[1] - hh * k], [c[0] + w, c[1] - hh * k], 'rgba(58,48,32,.35)', Math.max(0.5, lw * 0.5));
    poly(g, [[c[0] - w * 1.32, c[1] - hh + w * 0.2], [c[0] + w * 1.32, c[1] - hh + w * 0.2], [c[0] + w * 1.32, c[1] - hh - w * 0.5], [c[0] - w * 1.32, c[1] - hh - w * 0.5]], STONE.lit, STONE.line, Math.max(0.6, lw * 0.7));
    poly(g, [[c[0] - w * 0.7, c[1] - hh - w * 0.5], [c[0] + w * 0.7, c[1] - hh - w * 0.5], [c[0] + w * 0.7, c[1] - hh - w * 0.86], [c[0] - w * 0.7, c[1] - hh - w * 0.86]], '#2a2018');
  }
  g.restore();
}

// ------------------------------------------------------------------ a round tower
function tower(g, { u, lw, bx, by, rr, ry, top, er, h, cone, roof }) {
  const tier = tierOf(rr * 3.4);
  if (tier < 2) return;
  const R = rng(hash32(Math.round(bx), Math.round(by), 3)), H = h * u;
  g.save();
  // courses of blocks: the painter's two bands become rows, each with its joints
  const rows = Math.max(3, Math.min(10, Math.round(H / Math.max(MIN_PITCH * 1.6, rr * 0.5))));
  g.strokeStyle = 'rgba(70,58,36,.24)'; g.lineWidth = Math.max(0.5, lw * 0.55);
  for (let i = 1; i < rows; i++) {
    const yy = by - (H * i) / rows;
    g.beginPath(); g.ellipse?.(bx, yy, rr, ry, 0, 0.12, Math.PI - 0.12); g.stroke();
    if (tier >= 3) for (let j = 0; j < 5; j++) {
      const t = 0.3 + (j + (i % 2 ? 0.5 : 0) + (R() - 0.5) * 0.2) * 0.52;
      if (t > Math.PI - 0.2) continue;
      const px = bx + Math.cos(t) * rr, py = yy + Math.sin(t) * ry;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px, py + H / rows); g.stroke();
    }
  }
  // the shaded side falls off a little more; a second slit; a door at its foot
  if (tier >= 3) {
    g.fillStyle = 'rgba(40,32,20,.75)'; g.fillRect(bx + rr * 0.32, top + H * 0.56, rr * 0.16, H * 0.14);
    const dw2 = rr * 0.3, dh = Math.min(H * 0.24, rr * 1.5), fy = by + ry * 0.94;
    g.fillStyle = '#3d2a16'; g.beginPath(); g.moveTo(bx - dw2, fy); g.lineTo(bx - dw2, fy - dh * 0.7); g.quadraticCurveTo(bx, fy - dh * 1.1, bx + dw2, fy - dh * 0.7); g.lineTo(bx + dw2, fy); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(30,20,10,.8)'; g.lineWidth = Math.max(0.6, lw * 0.7); g.stroke();
  }
  // the cone's rows
  const C = cone * u, bands = Math.max(2, Math.min(5, Math.round(C / Math.max(MIN_PITCH * 1.5, er * 0.5))));
  g.strokeStyle = 'rgba(30,14,8,.26)'; g.lineWidth = Math.max(0.6, lw * 0.6);
  for (let i = 1; i < bands; i++) { const k = i / bands; g.beginPath(); g.ellipse?.(bx, top - C * k, er * (1 - k), er * (1 - k) * (ry / rr), 0, 0.1, Math.PI - 0.1); g.stroke(); }
  if (tier >= 3) { g.strokeStyle = 'rgba(30,14,8,.16)'; for (const k of [-0.5, 0.05, 0.55]) { g.beginPath(); g.moveTo(bx + er * k, top + er * (ry / rr) * Math.sqrt(Math.max(0, 1 - k * k))); g.lineTo(bx, top - C); g.stroke(); } }
  g.restore();
}

// ------------------------------------------------------------------ a keep
function keep(g, { u, lw, q, a, h }) {
  const tier = tierOf(a * 2 * u);
  if (tier < 2) return;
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
}

// ------------------------------------------------------------------ a ring fence
function ring(g, { u, lw, x, y, rx, ry, hh, s, e, n, back, stone }) {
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
function field(g, { u, lw, at, w, d, colours }) {
  if (u < 90) return;
  g.save();
  // the crop along each furrow: short strokes standing in the row, a little lighter than the soil between
  g.lineCap = 'round'; g.strokeStyle = 'rgba(255,248,214,.34)'; g.lineWidth = Math.max(0.7, u * 0.006);
  const step = Math.max(0.03, 5 / u);
  for (let i = 0; i < 6; i++) {
    const j = -d + (2 * d * (i + 0.5)) / 6;
    for (let k = -w + step * 0.5; k < w; k += step) { const p = at(k, j); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0], p[1] - Math.max(1.2, u * 0.012)); g.stroke(); }
  }
  // its near edges a little darker (the furrow's own depth), its far edges lighter
  g.strokeStyle = 'rgba(60,44,18,.34)'; g.lineWidth = Math.max(0.8, lw * 0.9);
  g.beginPath(); g.moveTo(...at(-w, d)); g.lineTo(...at(w, d)); g.lineTo(...at(w, -d)); g.stroke();
  void colours;
  g.restore();
}
function stall(g, { u, sx, sy, w, h }) {
  if (u < 100) return;
  // what is laid out on its counter: a row of baskets
  const cols = ['#c8573c', '#e0b24a', '#7fa24a', '#b9763c'];
  for (let i = 0; i < 4; i++) { const px = sx + w * (-0.72 + i * 0.48), py = sy - h * 0.5; g.fillStyle = 'rgba(40,26,12,.5)'; g.beginPath(); g.ellipse?.(px, py + w * 0.02, w * 0.2, w * 0.1, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = cols[i]; g.beginPath(); g.ellipse?.(px, py - w * 0.04, w * 0.17, w * 0.11, 0, Math.PI, 0); g.fill(); }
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

// ------------------------------------------------------------------ what stands in a yard
const barrel = (g, K, u, lw, gx, gy, s = 1) => {
  const [bx, by] = K.P(gx, gy), w = 0.026 * u * s, hh = 0.05 * u * s;
  g.fillStyle = 'rgba(30,22,12,.24)'; g.beginPath(); g.ellipse?.(bx + w * 0.7, by + w * 0.15, w * 1.5, w * 0.5, 0, 0, Math.PI * 2); g.fill();
  const body = fade(g, [bx - w, by], [bx + w, by], WOOD.lit, WOOD.dark);
  g.beginPath(); g.moveTo(bx - w, by - hh); g.quadraticCurveTo(bx - w * 1.22, by - hh / 2, bx - w, by); g.ellipse?.(bx, by, w, w * 0.42, 0, Math.PI, 0, true); g.quadraticCurveTo(bx + w * 1.22, by - hh / 2, bx + w, by - hh); g.closePath();
  g.fillStyle = body; g.fill(); g.strokeStyle = 'rgba(46,30,14,.75)'; g.lineWidth = Math.max(0.5, lw * 0.7); g.stroke();
  g.fillStyle = WOOD.mid; g.beginPath(); g.ellipse?.(bx, by - hh, w, w * 0.42, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(60,60,60,.7)'; g.lineWidth = Math.max(0.6, lw * 0.6);
  for (const k of [0.28, 0.74]) { g.beginPath(); g.ellipse?.(bx, by - hh * k, w * 1.1, w * 0.44, 0, 0.1, Math.PI - 0.1); g.stroke(); }
};
const crate = (g, K, u, lw, gx, gy, s = 1) => {
  const a = 0.028 * s, h = 0.036 * s, q = (da, db, z) => K.Q(gx, gy, da, db, z);
  poly(g, [q(-a, a, 0), q(a + h, a, 0), q(a + h, -a, 0), q(a, -a, 0)], 'rgba(30,22,12,.22)');
  poly(g, [q(a, -a, 0), q(a, a, 0), q(a, a, h), q(a, -a, h)], WOOD.shade, 'rgba(46,30,14,.75)', Math.max(0.5, lw * 0.6));
  poly(g, [q(-a, a, 0), q(a, a, 0), q(a, a, h), q(-a, a, h)], WOOD.lit, 'rgba(46,30,14,.75)', Math.max(0.5, lw * 0.6));
  poly(g, [q(-a, -a, h), q(a, -a, h), q(a, a, h), q(-a, a, h)], WOOD.mid, 'rgba(46,30,14,.75)', Math.max(0.5, lw * 0.6));
  seg(g, q(-a, a, 0), q(a, a, h), 'rgba(46,30,14,.4)', Math.max(0.5, lw * 0.5));
};
const woodpile = (g, K, u, lw, gx, gy) => {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4 - i; j++) {
    const [lx, ly] = K.P(gx + (j + i * 0.5) * 0.03, gy, 0.014 + i * 0.024), r = 0.014 * u;
    g.fillStyle = '#7d5630'; g.strokeStyle = 'rgba(46,30,14,.8)'; g.lineWidth = Math.max(0.5, lw * 0.6); g.beginPath(); g.arc(lx, ly, r, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#d2ac74'; g.beginPath(); g.arc(lx, ly, r * 0.52, 0, Math.PI * 2); g.fill();
  }
};
const sacks = (g, K, u, lw, gx, gy) => {
  for (const [dx, dy, s] of [[0, 0, 1], [0.03, 0.012, 0.9], [0.014, -0.012, 0.86]]) {
    const [sx, sy] = K.P(gx + dx, gy + dy), w = 0.02 * u * s;
    g.fillStyle = 'rgba(30,22,12,.2)'; g.beginPath(); g.ellipse?.(sx + w * 0.5, sy + w * 0.1, w * 1.2, w * 0.4, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#cdb98a'; g.strokeStyle = 'rgba(86,66,32,.75)'; g.lineWidth = Math.max(0.5, lw * 0.6);
    g.beginPath(); g.moveTo(sx - w, sy); g.quadraticCurveTo(sx - w * 1.1, sy - w * 1.5, sx - w * 0.2, sy - w * 1.7); g.quadraticCurveTo(sx + w * 0.2, sy - w * 2.0, sx + w * 0.4, sy - w * 1.6); g.quadraticCurveTo(sx + w * 1.1, sy - w * 1.2, sx + w, sy); g.closePath(); g.fill(); g.stroke();
  }
};
/** Where the still things of a yard stand, by tier (ground units about the village's middle): clear of the houses, the well, the stalls and the gate's road. */
export const YARD = Object.freeze([
  Object.freeze([['barrel', 0.2, 0.08], ['woodpile', -0.46, 0.22], ['crate', 0.3, 0.3]]),
  Object.freeze([['barrel', 0.31, 0.12], ['barrel', 0.355, 0.15], ['crate', -0.36, 0.3], ['crate', -0.31, 0.335], ['woodpile', 0.62, 0.06], ['sacks', -0.09, 0.3], ['barrel', -0.66, 0.02]]),
  Object.freeze([['barrel', 0.16, 0.42], ['crate', -0.4, 0.26], ['sacks', 0.44, 0.44], ['barrel', -0.1, 0.12]]),
  Object.freeze([['crate', 0.12, 0.3], ['crate', -0.12, 0.3], ['barrel', 0.4, 0.2], ['barrel', -0.4, 0.2]]),
]);
const PROPS = { barrel, crate, woodpile, sacks };
function village({ g, K, u, lw, add, tier }) {
  if (u < 100) return;
  for (const [kind, gx, gy] of YARD[tier] ?? []) add(gy, () => PROPS[kind](g, K, u, lw, gx, gy));
}
/** Beside each annex (map/village.mjs annexes: 0 farm, 1 woodcutter, 2 quarry, 3 mine, 4 market, 5 school, 6 workshop): the things of that trade. */
function annex(i, { g, K, u, lw, gx, gy, add }) {
  if (u < 110) return;
  if (i === 0) add(gy + 0.02, () => { sacks(g, K, u, lw, gx + 0.2, gy - 0.02); barrel(g, K, u, lw, gx - 0.1, gy - 0.02, 0.9); });
  else if (i === 1) add(gy + 0.14, () => {
    // a chopping block with the axe in it
    const [bx, by] = K.P(gx + 0.16, gy + 0.2), r = 0.022 * u;
    g.fillStyle = '#7d5630'; g.strokeStyle = 'rgba(46,30,14,.8)'; g.lineWidth = Math.max(0.5, lw * 0.7);
    g.beginPath(); g.ellipse?.(bx, by, r, r * 0.5, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#c9a26a'; g.beginPath(); g.ellipse?.(bx, by - r * 0.7, r, r * 0.5, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    seg(g, [bx + r * 0.1, by - r * 0.8], [bx + r * 1.3, by - r * 2.6], WOOD.dark, Math.max(1, lw * 1.2));
    poly(g, [[bx - r * 0.3, by - r * 1.0], [bx + r * 0.36, by - r * 0.62], [bx + r * 0.2, by - r * 1.35]], '#9aa3a8', 'rgba(30,34,36,.8)', Math.max(0.5, lw * 0.6));
  });
  else if (i === 2) add(gy + 0.04, () => { crate(g, K, u, lw, gx - 0.2, gy + 0.06, 0.9); });
  else if (i === 3) add(gy + 0.1, () => {
    // a heap of ore by the rail
    const [ox, oy] = K.P(gx - 0.16, gy + 0.12), r = 0.016 * u;
    for (const [dx, dy, k] of [[-1.3, 0, 1], [0, 0.2, 1.1], [1.2, 0.05, 0.9], [-0.5, -0.8, 0.9], [0.6, -0.75, 0.85]]) { g.fillStyle = k > 0.95 ? '#6f7a82' : '#56616a'; g.strokeStyle = 'rgba(26,30,34,.8)'; g.lineWidth = Math.max(0.5, lw * 0.6); g.beginPath(); g.ellipse?.(ox + dx * r, oy + dy * r, r * k, r * k * 0.74, 0, 0, Math.PI * 2); g.fill(); g.stroke(); }
    g.fillStyle = 'rgba(214,226,232,.6)'; g.beginPath(); g.arc(ox - r * 0.5, oy - r * 1.0, Math.max(0.7, r * 0.18), 0, Math.PI * 2); g.fill();
  });
  else if (i === 4) add(gy + 0.1, () => { crate(g, K, u, lw, gx - 0.16, gy + 0.1); barrel(g, K, u, lw, gx - 0.1, gy + 0.14, 0.9); sacks(g, K, u, lw, gx + 0.06, gy + 0.16); });
  else if (i === 6) add(gy + 0.18, () => {
    // by the forge: the quenching trough and a heap of charcoal
    barrel(g, K, u, lw, gx - 0.14, gy + 0.2, 0.95);
    const [cx, cy] = K.P(gx + 0.1, gy + 0.24), r = 0.014 * u;
    for (const [dx, dy] of [[-1, 0], [0.2, 0.2], [1.1, 0], [0, -0.7]]) { g.fillStyle = '#26221e'; g.beginPath(); g.ellipse?.(cx + dx * r, cy + dy * r, r, r * 0.7, 0, 0, Math.PI * 2); g.fill(); }
  });
}

/** The set of painters the village painter calls (map/village.mjs `setVillageDetail`). */
export const TOWN_DETAIL = Object.freeze({ house, tower, keep, ring, ground, field, stall, hay, well, tree, village, annex });
