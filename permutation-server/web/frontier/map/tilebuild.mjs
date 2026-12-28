// Buildings on tiles: the picture of each building on its own tile (walletless demo, bld-impl-1; owner r0ze 2026-12-05
// 12:37, Q-BLD-14 (a): code-drawn, in the villages' own style). Made production from the bld-design mock (PR #505,
// docs/frontier/buildings-on-tiles/mock/tileart.mjs). Drawn with the game's OWN village kit and land-use painters, so
// palette, ink line, light (upper left), shadow (lower right) and the flattened ground are the map's:
//   map/village.mjs    villageKit, VILLAGE_PALETTE (WALL, WOOD, STONE, BRASS, roofOf)
//   map/landuse.mjs    paintFields / paintTimber / paintQuarry / paintMine
//   map/structures.mjs paintYoursRing (the gold "yours" ring: never colour alone)
// No asset files. Pure drawing; context-tolerant (a test's stub context draws nothing and throws nothing).
//
// paintBuildingTile(g, x, y, u, { kind, level, faction, own, share })
//   (x, y)  the tile's centre on screen; u  the hex's corner radius on screen (px)
//   kind    'farm' | 'lumber' | 'quarry' | 'mine' | 'mint' | 'library' | 'plot' (a staked plot under construction)
//   level   1..3 (copies of the same kind stacked on the tile, Q-BLD-3)
//   share   0..1 for 'plot': how far the build has come (the ring timer)
import { villageKit, VILLAGE_PALETTE } from './village.mjs';
import { paintFields, paintTimber, paintQuarry, paintMine } from './landuse.mjs';
import { paintYoursRing } from './structures.mjs';

const { WALL, WOOD, STONE, BRASS, F, roofOf } = VILLAGE_PALETTE;
const RADIUS = 44;   // ../map.mjs RADIUS: the land-use painters draw in world units of this hex
const INK = 'rgba(46,30,14,.85)';
const STRAW = { lit: '#ecd58c', mid: '#d9b860', shade: '#b08f3e', deep: '#8a6e2c', ridge: '#f6e6ad', line: 'rgba(96,70,22,.8)' };
const SLATE = { lit: '#9aa7ad', mid: '#77868d', shade: '#56646b', deep: '#3d484e', ridge: '#c3cdd1', line: 'rgba(30,38,42,.8)' };
const PLANK = { lit: WOOD.lit, mid: WOOD.mid, shade: WOOD.shade, deep: WOOD.dark, ridge: '#d8b888', line: 'rgba(46,30,14,.8)' };
const IRON = { lit: '#8e959a', mid: '#5f666b', dark: '#2f3437' };

const poly = (g, pts, fill, stroke = null, lw = 0) => {
  g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
};
const line = (g, pts, stroke, lw) => { g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); };
const lwOf = u => Math.max(0.011 * u, 0.5);
/** A land-use ground picture (world units of RADIUS) scaled onto a tile of corner radius u. */
// (painters get the building scale ku = 1.2 u: the ground goes back to the tile's own size)
const ground = (g, fn, x, y, u, seed) => { const k = u / 1.2 / RADIUS; g.save(); g.translate(x, y); g.scale(k, k); fn(g, 0, 0, seed); g.restore(); };
/** Trodden earth under a building: a soft ellipse, the villages' yard colour. */
function yard(g, x, y, ku, r = 0.5, colour = '160,128,82', alpha = 0.6) {
  if (!g.createRadialGradient) return;
  const u = ku / 1.2;
  g.save(); g.translate(x, y); g.scale(1, F);
  const gr = g.createRadialGradient(0, 0, 2, 0, 0, r * u);
  gr.addColorStop(0, `rgba(${colour},${alpha})`); gr.addColorStop(1, `rgba(${colour},0)`);
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r * u, 0, Math.PI * 2); g.fill(); g.restore();
}
/** Things sorted far to near (gy), as paintVillage does. */
function stage(things) { things.sort((a, b) => a.gy - b.gy).forEach(t => t.fn()); }

// ------------------------------------------------------------------ the six buildings
/** Farm: the tile is fields (more strips per level), a straw-roofed barn, stooks; level 3 adds a windmill. */
function farm(g, x, y, u, { level, roof, K, lw, live }) {
  ground(g, paintFields, x, y, u, 7100 + level);
  const T = [];
  T.push({ gy: -0.12, fn: () => K.house({ gx: -0.22, gy: -0.12, ha: 0.15, hb: 0.1, h: 0.1, rh: 0.12, along: 'a', roof: STRAW, wall: { ...WALL, lit: WOOD.lit, shade: WOOD.shade }, door: true }) });
  T.push({ gy: 0.18, fn: () => { K.hay(0.12, 0.18); K.hay(0.24, 0.24); if (level >= 2) { K.hay(-0.02, 0.28); K.hay(0.34, 0.12); } } });
  if (level >= 2) T.push({ gy: -0.02, fn: () => line(g, [K.P(-0.5, 0.05), K.P(-0.1, 0.32), K.P(0.42, 0.34)], WOOD.mid, lw * 1.6) });
  if (level >= 3) T.push({ gy: -0.2, fn: () => windmill(g, K, 0.3, -0.2, u, lw, live) });
  T.push({ gy: -0.3, fn: () => K.banner(K.P(-0.34, -0.24, 0.12), roof, 0.6) });
  stage(T);
}
function windmill(g, K, gx, gy, u, lw, live) {
  K.tower({ gx, gy, r: 0.07, h: 0.26, roof: { ...STRAW, line: STRAW.line }, cone: 0.12 });
  const [hx, hy] = K.P(gx - 0.02, gy + 0.06, 0.25);
  if (!live) sails(g, hx, hy, u, lw, Math.PI / 4);
}
/** A windmill's four sails round its hub (hx, hy), the first at angle `a0`; `u` the building scale (1.2 × the hex). */
function sails(g, hx, hy, u, lw, a0) {
  for (let i = 0; i < 4; i++) {
    const a = a0 + (i * Math.PI) / 2, ex = hx + Math.cos(a) * 0.22 * u, ey = hy + Math.sin(a) * 0.22 * u;
    line(g, [[hx, hy], [ex, ey]], WOOD.dark, lw * 1.6);
    const nx = -Math.sin(a) * 0.04 * u, ny = Math.cos(a) * 0.04 * u, mx = hx + Math.cos(a) * 0.07 * u, my = hy + Math.sin(a) * 0.07 * u;
    poly(g, [[mx, my], [ex, ey], [ex + nx, ey + ny], [mx + nx, my + ny]], '#f4ead2', 'rgba(46,30,14,.7)', lw * 0.8);
  }
  g.fillStyle = BRASS.mid; g.beginPath(); g.arc(hx, hy, 0.02 * u, 0, Math.PI * 2); g.fill();
}
// (bldwork-live-anim) While map/bldwork.mjs runs over the code art it draws an OWN tier-3 Farm's sails (turning) and an
// OWN Mint's chimney smoke (rising) itself, so the still picture leaves them out: setLiveCues(true). Off (the default,
// every page without it, Effects off, the far view): the still sails and smoke below, as before. VISUAL ONLY.
let liveCues = false;
export function setLiveCues(on) { if (liveCues !== !!on) { liveCues = !!on; artVersion++; } return liveCues; }
/** The tier-3 Farm's sails alone, for the tile at (x, y) of hex radius u, the first sail at angle `a` (the still: π/4). */
export function paintFarmSails(g, x, y, u, a = Math.PI / 4) {
  const ku = u * 1.2;
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
  sails(g, x + 0.28 * ku, y + (-0.14 * F - 0.25) * ku, ku, lwOf(ku), a);
  g.restore();
}
/** Lumber camp: trees round a cleared yard, an open saw shed (plank roof), log stacks, stumps; level 3 a second shed and a cart. */
function lumber(g, x, y, u, { level, roof, K, lw }) {
  ground(g, paintTimber, x + 0.18 * u, y + 0.12 * u, u * 0.9, 8200 + level);
  const T = [];
  const trees = [[-0.5, -0.22, 1.1], [-0.36, -0.36, 1.0], [0.42, -0.34, 1.05], [0.52, -0.12, 0.95], [-0.56, 0.06, 0.9], [0.0, -0.44, 0.9]];
  for (const [gx, gy, s] of trees.slice(0, 6 - level)) T.push({ gy, fn: () => K.tree(gx, gy, s) });
  T.push({ gy: -0.06, fn: () => K.house({ gx: -0.08, gy: -0.06, ha: 0.14, hb: 0.09, h: 0.08, rh: 0.08, along: 'b', roof: PLANK, wall: { ...WALL, lit: WOOD.mid, mid: WOOD.mid, shade: WOOD.dark }, door: false }) });
  const logs = (gx, gy, n) => T.push({ gy, fn: () => { for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) { const [lx, ly] = K.P(gx + (j + i * 0.5) * 0.05, gy, 0.022 + i * 0.04), r = 0.024 * u; g.fillStyle = '#8a5f34'; g.strokeStyle = 'rgba(46,30,14,.8)'; g.lineWidth = lw * 0.8; g.beginPath(); g.arc(lx, ly, r, 0, Math.PI * 2); g.fill(); g.stroke(); g.fillStyle = '#d9b47a'; g.beginPath(); g.arc(lx, ly, r * 0.55, 0, Math.PI * 2); g.fill(); } } });
  logs(0.12, 0.2, 3); if (level >= 2) logs(-0.3, 0.26, 3);
  if (level >= 3) T.push({ gy: 0.08, fn: () => K.house({ gx: 0.3, gy: 0.04, ha: 0.1, hb: 0.07, h: 0.07, rh: 0.07, along: 'a', roof: PLANK, wall: { ...WALL, lit: WOOD.mid, shade: WOOD.dark }, door: false }) });
  T.push({ gy: -0.2, fn: () => K.banner(K.P(-0.2, -0.14, 0.1), roof, 0.6) });
  stage(T);
}
/** Quarry: pale terraces cut into the ground, squared blocks, a tripod hoist; levels deepen the cut and add a crane. */
function quarry(g, x, y, u, { level, roof, K, lw }) {
  yard(g, x, y, u, 0.62, '206,196,168', 0.7);
  ground(g, paintQuarry, x - 0.06 * u, y - 0.02 * u, u * (1 + 0.12 * (level - 1)), 9300 + level);
  const T = [];
  const block = (gx, gy) => T.push({ gy, fn: () => { const P = (a, b, z) => K.Q(gx, gy, a, b, z), s = 0.045; poly(g, [P(-s, s, 0), P(s, s, 0), P(s, s, s * 1.2), P(-s, s, s * 1.2)], STONE.lit, STONE.line, lw * 0.8); poly(g, [P(s, -s, 0), P(s, s, 0), P(s, s, s * 1.2), P(s, -s, s * 1.2)], STONE.shade, STONE.line, lw * 0.8); poly(g, [P(-s, -s, s * 1.2), P(s, -s, s * 1.2), P(s, s, s * 1.2), P(-s, s, s * 1.2)], STONE.top, STONE.line, lw * 0.8); } });
  block(0.3, 0.22); block(0.4, 0.14); if (level >= 2) { block(0.22, 0.32); block(-0.34, 0.26); }
  // the hoist: a tripod of three poles with a rope
  T.push({ gy: -0.1, fn: () => { const top = K.P(-0.24, -0.08, 0.42); for (const [gx, gy] of [[-0.36, -0.02], [-0.14, -0.04], [-0.24, -0.2]]) line(g, [K.P(gx, gy), top], WOOD.dark, lw * 1.8); line(g, [top, K.P(-0.24, -0.08, 0.12)], 'rgba(40,30,18,.85)', lw); } });
  if (level >= 3) T.push({ gy: 0.05, fn: () => K.house({ gx: 0.28, gy: -0.12, ha: 0.1, hb: 0.08, h: 0.09, rh: 0.08, along: 'a', roof: SLATE, wall: { lit: STONE.lit, mid: STONE.mid, shade: STONE.shade, dark: STONE.dark, line: STONE.line }, door: true }) });
  T.push({ gy: -0.3, fn: () => K.banner(K.P(0.12, -0.26, 0.04), roof, 0.6) });
  stage(T);
}
/** Mine: a mound with a timber-framed adit, spoil heap, rail and ore cart (land-use mine, scaled up); level 3 a headframe. */
function mine(g, x, y, u, { level, roof, K, lw }) {
  // the mound
  const T = [];
  T.push({ gy: -0.2, fn: () => {
    const [mx, my] = K.P(-0.06, -0.08);
    g.fillStyle = 'rgba(34,26,14,.22)'; g.beginPath(); g.ellipse?.(mx + 0.1 * u, my + 0.04 * u, 0.5 * u, 0.2 * u, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(mx - 0.44 * u, my + 0.06 * u); g.quadraticCurveTo(mx - 0.2 * u, my - 0.36 * u, mx + 0.08 * u, my - 0.3 * u); g.quadraticCurveTo(mx + 0.36 * u, my - 0.22 * u, mx + 0.42 * u, my + 0.06 * u); g.closePath();
    if (g.createLinearGradient) { const gr = g.createLinearGradient(mx - 0.44 * u, 0, mx + 0.42 * u, 0); gr.addColorStop(0, '#a99a78'); gr.addColorStop(0.5, '#8a7b5c'); gr.addColorStop(1, '#5f5440'); g.fillStyle = gr; } else g.fillStyle = '#8a7b5c';
    g.fill(); g.strokeStyle = 'rgba(58,44,28,.62)'; g.lineWidth = lw; g.stroke();
  } });
  T.push({ gy: 0.02, fn: () => ground(g, paintMine, x - 0.02 * u, y + 0.04 * u, u * 1.25, 0) });
  if (level >= 2) T.push({ gy: 0.22, fn: () => { const [sx, sy] = K.P(0.3, 0.24); g.fillStyle = '#6f6656'; g.strokeStyle = 'rgba(40,34,22,.7)'; g.lineWidth = lw; g.beginPath(); g.ellipse?.(sx, sy, 0.12 * u, 0.06 * u, 0, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); for (const [dx, c] of [[-0.04, '#9fb0b8'], [0.03, '#c9a46a']]) { g.fillStyle = c; g.beginPath(); g.arc(sx + dx * u, sy - 0.03 * u, 0.012 * u, 0, Math.PI * 2); g.fill(); } } });
  if (level >= 3) T.push({ gy: -0.26, fn: () => { const b = [[-0.36, -0.2], [-0.2, -0.3]], top = K.P(-0.28, -0.25, 0.5); for (const [gx, gy] of b) line(g, [K.P(gx, gy, 0.12), top], WOOD.dark, lw * 2); g.strokeStyle = WOOD.lit; g.lineWidth = lw * 1.2; g.beginPath(); g.arc(top[0], top[1], 0.05 * u, 0, Math.PI * 2); g.stroke(); line(g, [top, K.P(-0.28, -0.25, 0.16)], 'rgba(40,30,18,.85)', lw); } });
  T.push({ gy: -0.32, fn: () => K.banner(K.P(0.2, -0.22, 0.1), roof, 0.6) });
  stage(T);
}
/** Mint: a stone counting-house with a slate roof, a furnace chimney with smoke, a brass coin sign; levels add a strongroom and stalls. */
function mint(g, x, y, u, { level, roof, K, lw, live }) {
  yard(g, x, y, u, 0.56, '196,184,150', 0.65);
  const T = [];
  T.push({ gy: -0.06, fn: () => K.house({ gx: -0.04, gy: -0.06, ha: 0.2, hb: 0.14, h: 0.16, rh: 0.13, along: 'a', roof: SLATE, wall: { lit: STONE.lit, mid: STONE.mid, shade: STONE.shade, dark: STONE.dark, line: STONE.line }, door: true, chimney: true }) });
  // the coin sign: a brass disc on a bracket by the door
  T.push({ gy: 0.1, fn: () => { const [bx, by] = K.Q(-0.04, -0.06, -0.12, 0.14, 0.2); line(g, [[bx, by], [bx - 0.07 * u, by]], WOOD.dark, lw * 1.4); g.fillStyle = BRASS.mid; g.strokeStyle = BRASS.dark; g.lineWidth = lw; g.beginPath(); g.arc(bx - 0.07 * u, by + 0.045 * u, 0.04 * u, 0, Math.PI * 2); g.fill(); g.stroke(); g.fillStyle = BRASS.lit; g.beginPath(); g.arc(bx - 0.078 * u, by + 0.037 * u, 0.018 * u, 0, Math.PI * 2); g.fill(); } });
  // furnace smoke from the chimney
  if (!live) T.push({ gy: -0.2, fn: () => { const [cx, cy] = K.P(0.1, -0.2, 0.42); for (let i = 0; i < 3; i++) { g.fillStyle = `rgba(236,230,214,${0.5 - i * 0.13})`; g.beginPath(); g.arc(cx + i * 0.05 * u, cy - i * 0.07 * u, (0.035 + i * 0.015) * u, 0, Math.PI * 2); g.fill(); } } });
  if (level >= 2) T.push({ gy: 0.2, fn: () => { K.stall(0.28, 0.2, roof.mid); } });
  if (level >= 3) T.push({ gy: 0.0, fn: () => K.tower({ gx: 0.34, gy: -0.04, r: 0.07, h: 0.24, roof: SLATE, cone: 0.12 }) });
  T.push({ gy: 0.16, fn: () => { const P = (a, b, z) => K.Q(-0.32, 0.18, a, b, z), s = 0.05; poly(g, [P(-s, s, 0), P(s, s, 0), P(s, s, s), P(-s, s, s)], WOOD.lit, INK, lw * 0.8); poly(g, [P(s, -s, 0), P(s, s, 0), P(s, s, s), P(s, -s, s)], WOOD.shade, INK, lw * 0.8); poly(g, [P(-s, -s, s), P(s, -s, s), P(s, s, s), P(-s, s, s)], '#d2b47e', INK, lw * 0.8); line(g, [P(-s, s, s * 0.5), P(s, s, s * 0.5)], IRON.mid, lw * 1.4); } });
  T.push({ gy: -0.34, fn: () => K.banner(K.P(-0.3, -0.2, 0.18), roof, 0.6) });
  stage(T);
}
/** Library: a tall hall with a steep roof in the nation's colour, a round reading tower, lit windows, a lectern yard; levels add a wing and a second tower. */
function library(g, x, y, u, { level, roof, K, lw }) {
  yard(g, x, y, u, 0.56, '206,192,160', 0.6);
  const T = [];
  if (level >= 2) T.push({ gy: -0.18, fn: () => K.house({ gx: 0.22, gy: -0.2, ha: 0.12, hb: 0.1, h: 0.12, rh: 0.1, along: 'b', roof, wall: { ...WALL }, door: false }) });
  T.push({ gy: -0.04, fn: () => K.house({ gx: -0.06, gy: -0.04, ha: 0.22, hb: 0.12, h: 0.2, rh: 0.2, along: 'a', roof, wall: { lit: STONE.lit, mid: STONE.mid, shade: STONE.shade, dark: STONE.dark, line: STONE.line }, door: true }) });
  // lit tall windows on the lit wall (the scholars work late)
  T.push({ gy: 0.0, fn: () => { for (const a of [-0.13, -0.03, 0.07]) { const q = (da, z) => K.Q(-0.06, -0.04, a + da, 0.12, z); poly(g, [q(0, 0.05), q(0.04, 0.05), q(0.04, 0.15), q(0.02, 0.17), q(0, 0.15)], '#ffd98a', 'rgba(70,48,12,.7)', lw * 0.7); } } });
  T.push({ gy: -0.12, fn: () => K.tower({ gx: -0.34, gy: -0.12, r: 0.08, h: 0.38, roof, cone: 0.2 }) });
  if (level >= 3) T.push({ gy: 0.06, fn: () => K.tower({ gx: 0.36, gy: 0.04, r: 0.06, h: 0.26, roof, cone: 0.16 }) });
  // an open book on a lectern by the door
  T.push({ gy: 0.24, fn: () => { const [lx, ly] = K.P(0.16, 0.24); line(g, [[lx, ly], [lx, ly - 0.08 * u]], WOOD.dark, lw * 1.6); poly(g, [[lx - 0.06 * u, ly - 0.08 * u], [lx, ly - 0.06 * u], [lx + 0.06 * u, ly - 0.08 * u], [lx + 0.06 * u, ly - 0.11 * u], [lx, ly - 0.09 * u], [lx - 0.06 * u, ly - 0.11 * u]], '#f8f0dc', 'rgba(46,30,14,.8)', lw * 0.8); } });
  stage(T);
}
/** A staked plot with a scaffold and a ring timer: a building under way on this tile (the scaffold of map/villagework.mjs, moved onto the tile). */
function plot(g, x, y, u, { share = 0, roof, K, lw }) {
  yard(g, x, y, u, 0.5, '170,136,88', 0.55);
  // the stakes and string that mark the plot
  const c = [[-0.3, -0.18], [0.3, -0.18], [0.3, 0.2], [-0.3, 0.2]].map(([a, b]) => K.P(a, b));
  line(g, [...c, c[0]], 'rgba(240,226,190,.9)', lw * 0.9);
  for (const [px, py] of c) line(g, [[px, py], [px, py - 0.08 * u]], WOOD.dark, lw * 1.8);
  // the scaffold: poles and two ledgers, and a half-built frame
  for (const [a, b] of [[-0.18, -0.08], [0.16, -0.08], [-0.18, 0.1], [0.16, 0.1]]) line(g, [K.P(a, b), K.P(a, b, 0.3)], WOOD.mid, lw * 1.6);
  for (const z of [0.14, 0.28]) line(g, [K.P(-0.18, 0.1, z), K.P(0.16, 0.1, z), K.P(0.16, -0.08, z)], WOOD.lit, lw * 1.4);
  line(g, [K.P(-0.18, 0.1, 0.02), K.P(0.16, 0.1, 0.28)], 'rgba(72,50,26,.7)', lw);
  // the ring timer above it: an empty ring that fills (the scaffold ring of the village's queue)
  const [rx, ry] = K.P(0, 0, 0.5), r = 0.11 * u;
  g.lineWidth = Math.max(2, 0.035 * u); g.strokeStyle = 'rgba(20,32,30,.75)'; g.beginPath(); g.arc(rx, ry, r, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = BRASS.lit; g.beginPath(); g.arc(rx, ry, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, share))); g.stroke();
  g.fillStyle = 'rgba(20,32,30,.82)'; g.beginPath(); g.arc(rx, ry, r * 0.78, 0, Math.PI * 2); g.fill();
  void roof;
}
const PAINT = { farm, lumber, quarry, mine, mint, library, plot };
export const BUILDING_KINDS = Object.freeze(['farm', 'lumber', 'quarry', 'mine', 'mint', 'library']);

// (village-bld-wire, owner r0ze 2026-12-08 20:15 「ガンガン進めて」: bigger village buildings) a page may hand the map a
// second, bigger art for the buildings and a village-growth overlay (the walletless demo's lazy chunk, map/buildings2.mjs,
// installs them; ?bld2=off never does). VISUAL ONLY: nothing of a rule, number or record reads this. With none set (every
// other page, and the demo before its chunk is in) the map draws exactly as before.
//   setBuildingArt({paint, growth})  paint(g, x, y, u, opts) → true when it drew the building (else the code art below draws);
//                                    growth(g, x, y, u, info) draws the village tile's growth overlay (behind the village)
//   buildingArtNow()                 → {version, paint, growth} (version grows whenever the art changes: the map's still layers re-paint)
let artPaint = null, artGrowth = null, artVersion = 0;
export function setBuildingArt({ paint = null, growth = null } = {}) {
  artPaint = typeof paint === 'function' ? paint : null; artGrowth = typeof growth === 'function' ? growth : null; artVersion++;
  return artVersion;
}
export function buildingArtNow() { return { version: artVersion, paint: artPaint, growth: artGrowth }; }
/** The village tile's growth overlay (nothing without a page's art). `info`: {count, own, faction, tier, hq, hr}. */
export function paintVillageGrowth(g, x, y, u, info) {
  if (!artGrowth || !g?.save) return false;
  try { return artGrowth(g, x, y, u, info) === true; } catch { return false; }
}

/** Paint one building's tile picture. `own`: the gold "yours" ring at its foot (palette.mjs YOURS_MARK, never colour alone). */
export function paintBuildingTile(g, x, y, u, opts = {}) {
  if (artPaint && g?.save) { try { if (artPaint(g, x, y, u, opts) === true) return; } catch { /* the code art below */ } }
  paintBuildingCode(g, x, y, u, opts);
}
/** The code-drawn art alone (what paintBuildingTile draws without a page's art; map/buildings2.mjs builds on it). */
export function paintBuildingCode(g, x, y, u, opts = {}) {
  const { kind, level = 1, faction = 0, own = false, share = 0 } = opts;
  const fn = PAINT[kind]; if (!fn || !g?.save) return;
  // the building's things are drawn 1.2× the hex (the ground pictures stay the tile's size): they must read at the map's
  // usual zoom beside a village (map/village.mjs ring 0.6–0.96 u)
  const ku = u * 1.2, lw = lwOf(ku), K = villageKit(g, x, y, ku), roof = roofOf(faction);
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
  if (own && kind !== 'plot') paintYoursRing(g, x, y + 0.34 * u * F, 0.2 * u);
  fn(g, x, y, ku, { level: Math.max(1, Math.min(3, level | 0)), roof, K, lw, share, live: liveCues && own });
  g.restore();
}
