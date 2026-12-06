// The living map's wax seal (workstream 07, living/): another nation's seal, in that nation's own wax.
//
// The page's own seal (fx/draw.mjs waxSeal) is one red wax, and it is the viewer's: it comes down on a march the
// viewer seals and breaks on that march's arrival. Until 2026-11-22 the seal of another nation's host lay on the
// board in the same red wax, with a thin rim of its nation's colour round it: every nation's seal looked the same
// red, it could not be told from the viewer's own (nor from red Aster's), and the rim read as a measure of something
// (the independent review of 2026-11-21, its first point). Here the wax itself is the nation's colour, and the
// device pressed in it is the nation's sigil — a nation is never told by colour alone (palette.mjs): a circle, a
// triangle, a square, a diamond, a cross, a hexagon, as on its banners. The seal that waits, the seal that breaks
// and the seal that lies opened are this one seal.
//
// No page state is read here: a painter and its colours, for the board's painters (living/paint.mjs), its moments
// (living/moments.mjs) and its far marks (living/afar.mjs).
import { NATION_DARK, NATION_FILL, NATION_INK, NATION_ON } from '../palette.mjs';

const TAU = Math.PI * 2;
/** How far above the middle of the tile it lies over a seal lies, hex radii (where the page breaks its own seal open: fx/pieces.mjs unseal). */
export const SEAL_LIFT = 0.55;
/** The nations' sigils, by nation: the shapes the board draws for them (map/layers.mjs SIGILS, people/avatar.mjs sigilPath). */
export const SEAL_SIGILS = Object.freeze(['circle', 'triangle', 'square', 'diamond', 'cross', 'hexagon']);
/** From this many screen px of its radius a seal carries its sigil: smaller, the shape is a smudge and the wax alone says whose it is. */
export const SIGIL_FROM = 7;
/** The dark keyline round a seal's wax: its colour, how wide it is — of the seal's radius, and at the least in screen px (where the painter is told a screen px). */
export const SEAL_KEY = Object.freeze({ colour: 'rgba(23,16,6,.92)', share: 0.13, px: 1.5 });

const rgbOf = hex => { const n = parseInt(String(hex).slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const two = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
/** `#rrggbb` mixed toward white (`k` > 0) or toward black (`k` < 0), `k` in −1..1. */
export const tone = (hex, k) => `#${rgbOf(hex).map(v => two(k >= 0 ? v + (255 - v) * k : v * (1 + k))).join('')}`;
const rgba = (hex, a) => { const [r, g, b] = rgbOf(hex); return `rgba(${r},${g},${b},${a})`; };

/**
 * Whether `f` is one of the six nations (a whole number, 0..5). A record that names no nation gives null, and
 * `null >= 0` is true: a painter that asked only that named such a host by the name of nation "null" (the
 * independent review of 2026-11-22). The seal's wax, its line and the caption of its opening all ask this.
 */
export const isNation = f => Number.isInteger(f) && f >= 0 && f < 6;
/** The wax of a host whose nation is not known (the board tells none such now: living/actors.mjs dueSeals; kept for a record that names none). */
const PLAIN = Object.freeze({ fill: '#8a8a80', dark: '#55554e', ink: '#3a3a34', on: '#f4efe0' });

/**
 * The wax of nation `f`'s seal: `{nation, mid, hi, lo, edge, mark, shine, sigil}` — `mid` the nation's own colour
 * (palette.mjs FILL: the cloth of its banners), `hi` and `lo` the light and the shade of the same wax, `edge` its
 * outline against the land, `mark` the colour of the sigil pressed in it (palette.mjs ON: at least 4.5:1 on the
 * fill), `shine` its wet highlight, `sigil` the shape. For anything that is not a nation: grey wax with a ring.
 */
export function sealWax(f) {
  const ok = isNation(f);
  const c = ok ? { fill: NATION_FILL[f], dark: NATION_DARK[f], ink: NATION_INK[f], on: NATION_ON[f] } : PLAIN;
  return { nation: ok ? f : null, mid: c.fill, hi: tone(c.fill, 0.36), lo: c.dark, edge: c.ink, mark: c.on, shine: tone(c.fill, 0.72), sigil: ok ? SEAL_SIGILS[f] : 'ring' };
}
/** The colours of the wax that flies when nation `f`'s seal breaks: its shade, its own colour, its light. */
export const sealShards = f => { const w = sealWax(f); return [w.lo, w.mid, w.hi]; };

/**
 * The path of a sigil about (0, 0), `r` its reach: the same shapes, by the same measures, as the board's own
 * (map/layers.mjs paintSigil). Returns false for the ring of no nation, which is stroked, not filled.
 */
export function sigilPath(ctx, shape, r) {
  const pts = n => Array.from({ length: n }, (_, k) => { const a = -Math.PI / 2 + (k * TAU) / n; return [Math.cos(a) * r, Math.sin(a) * r]; });
  ctx.beginPath();
  if (shape === 'circle' || shape === 'ring') { ctx.arc(0, 0, r * 0.9, 0, TAU); return shape !== 'ring'; }
  let corners;
  if (shape === 'cross') { const w = r * 0.38; corners = [[-w, -r], [w, -r], [w, -w], [r, -w], [r, w], [w, w], [w, r], [-w, r], [-w, w], [-r, w], [-r, -w], [-w, -w]]; }
  else if (shape === 'triangle') corners = pts(3);
  else if (shape === 'square') corners = pts(4).map(([x, y]) => [(x - y) * 0.62, (y + x) * 0.62]);
  else if (shape === 'diamond') corners = pts(4);
  else corners = pts(6);
  corners.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  return true;
}

/**
 * A wax seal of nation `faction` centred on (x, y), `r` its radius in the context's units: the scalloped disc of the
 * page's own seal (fx/draw.mjs waxSeal: the same body, the same pressed ring, the same shadow on the paper), in that
 * nation's wax, with its sigil pressed in it and a dark keyline round it (`SEAL_KEY`: it reaches that much beyond
 * `r`). `sx`, `sy`: a squash; `alpha`; `split` 0..1: how far its two halves
 * have fallen apart (an opened seal); `rot`: how askew it was pressed; `crest: false` leaves the sigil out (a mark
 * too small for it), `px`: one screen px in the context's units — with it the sigil is left out by itself below
 * `SIGIL_FROM` screen px of radius.
 */
export function paintSeal(ctx, x, y, r, { faction = null, sx = 1, sy = 1, alpha = 1, split = 0, rot = -0.14, crest = true, px = 0 } = {}) {
  if (alpha <= 0.01 || !(r > 0)) return false;
  const w = sealWax(faction), device = crest && !(px > 0 && r / px < SIGIL_FROM);
  // (its dark keyline, outside the wax: a seal lies over the village its host left, and that village's roofs are the
  // very colour of its wax — yellow wax on yellow roofs was one more roof. Seen on the sample world, 2026-11-22,
  // and tried there side by side: this line, a pale halo, both, a sheet of paper under the seal)
  const key = Math.max(r * SEAL_KEY.share, px > 0 ? SEAL_KEY.px * px : 0);
  const body = () => {
    ctx.beginPath();
    const N = 14;
    for (let i = 0; i <= N * 4; i++) {
      const a = (i / (N * 4)) * TAU, rr = r * (0.93 + 0.07 * Math.cos(a * N));
      if (i) ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.strokeStyle = SEAL_KEY.colour; ctx.lineWidth = key * 2; ctx.lineJoin = 'round'; ctx.stroke();
    const g = ctx.createRadialGradient?.(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.05);
    if (g?.addColorStop) { g.addColorStop(0, w.hi); g.addColorStop(0.5, w.mid); g.addColorStop(1, w.lo); ctx.fillStyle = g; } else ctx.fillStyle = w.mid;
    ctx.fill();
    ctx.strokeStyle = rgba(w.edge, 0.9); ctx.lineWidth = r * 0.08; ctx.lineJoin = 'round'; ctx.stroke();
    // the pressed ring: dark below, light above
    ctx.lineWidth = r * 0.06;
    ctx.strokeStyle = rgba(w.edge, 0.6); ctx.beginPath(); ctx.arc(0, r * 0.02, r * 0.68, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(w.shine, 0.6); ctx.beginPath(); ctx.arc(0, -r * 0.02, r * 0.68, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    // the nation's sigil, pressed in the wax: its shade a hair below it, then the mark itself
    if (device) {
      const rs = r * 0.36;
      ctx.save();
      ctx.translate(0, r * 0.04);
      if (sigilPath(ctx, w.sigil, rs)) { ctx.fillStyle = rgba(w.edge, 0.5); ctx.fill(); } else { ctx.strokeStyle = rgba(w.edge, 0.5); ctx.lineWidth = rs * 0.36; ctx.stroke(); }
      ctx.restore();
      if (sigilPath(ctx, w.sigil, rs)) { ctx.fillStyle = w.mark; ctx.fill(); } else { ctx.strokeStyle = w.mark; ctx.lineWidth = rs * 0.36; ctx.stroke(); }
    }
    // a wet highlight
    ctx.strokeStyle = rgba(w.shine, 0.55); ctx.lineWidth = r * 0.05; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.82, Math.PI * 1.12, Math.PI * 1.42); ctx.stroke();
  };
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha *= alpha;
  // its shadow on the ground
  ctx.fillStyle = 'rgba(12,22,20,.35)'; ctx.beginPath(); ctx.ellipse?.(r * 0.06, r * 0.12, r * 1.02 * sx, r * 0.98 * sy, 0, 0, TAU); ctx.fill();
  ctx.scale(sx, sy); ctx.rotate(rot);
  if (split <= 0.001) body();
  else for (const d of [-1, 1]) {
    ctx.save();
    ctx.translate(d * r * 0.5 * split, r * 0.3 * split * split); ctx.rotate(d * 0.5 * split);
    ctx.beginPath(); ctx.rect?.(d < 0 ? -r * 1.4 : 0, -r * 1.4, r * 1.4, r * 2.8); ctx.clip?.();
    body();
    ctx.restore();
  }
  ctx.restore();
  return true;
}
