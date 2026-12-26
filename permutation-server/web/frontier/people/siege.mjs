// The attackers' ram (WYL-16 roster, owner r0ze 2026-12-07 Q-W16R-4 a): a PROP, never a unit — the rules have no siege
// unit. A battle scene shows it only when the record is an assault on walls: a walled village's garrison or a keep's own
// defenders against a nation's host (people/battle.mjs siegeOf). It stands beside the attackers' line, is drawn back and
// driven in at each contact, lists and is left when the assault is destroyed, and is drawn off with a host that leaves.
// Nothing of the numbers changes.
//
//   art/units/<size>/ram.webp — rows = the six peoples (the roof in the people's cloth),
//                               columns = (face +1, face −1) × (rest, strike)
//
// Rendered by docs/frontier/art/units/_src/units3d.py `ram` with the figures' camera, sun, cell and feet anchor.
// LAZY: asked for only when a scene with an assault on walls is staged (people/battle.mjs preloadBattle); until it is
// here nothing is drawn in its place. Only the demo's own art (style A) has it (people/battlesheet.mjs battleFramesOn).
import { MINI_SIZES, MINI_CELL_U, MINI_ANCHOR } from './minis.mjs';
import { battleFramesOn } from './battlesheet.mjs';

/** How far the ram reaches along the ground, in figure heights (the scene keeps it beside the line, people/battle.mjs ramFigure). */
export const RAM_SPAN = 1.25;
const BASE = new URL('../art/units/', import.meta.url);
const sheets = new Map();

function sheetAt(size) {
  const s = MINI_SIZES.find(x => x.key === size) ?? MINI_SIZES[0];
  const have = sheets.get(s.key);
  if (have) return have.ok ? have.img : null;
  if (typeof Image === 'undefined' || !battleFramesOn()) return null;
  const img = new Image();
  const rec = { img, ok: false };
  sheets.set(s.key, rec);
  img.onload = () => { rec.ok = !img.width || (img.width === s.cell * 4 && img.height === s.cell * 6); };
  img.onerror = () => { rec.failed = true; };
  img.src = new URL(`${s.key}/ram.webp`, BASE).href;
  return null;
}
/** Ask for the ram's sheet (the small size; the large one when it is drawn that big). */
export function preloadRam() { sheetAt(MINI_SIZES[0].key); }
/** The cell of a ram: row by people, column by facing and beat. */
export const ramCell = (faction, face = 1, strike = false) => ({ row: Math.max(0, Math.min(5, faction | 0)), col: (face < 0 ? 2 : 0) + (strike ? 1 : 0) });

/**
 * Draw the ram, its wheels' foot at (x, y), `s` a figure's height (world px). `{faction, face, alpha, tilt, strike}`:
 * `tilt` lists it (a broken assault), `strike` the frame with the log driven forward. False until its sheet is here.
 */
export function paintRam(ctx, x, y, s, { faction = 0, face = 1, alpha = 1, tilt = 0, strike = false } = {}) {
  if (!ctx?.drawImage || alpha <= 0.02 || !(faction >= 0 && faction < 6)) return false;
  const w = s * MINI_CELL_U;
  const m = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
  const scale = m && Number.isFinite(m.a) ? Math.hypot(m.a, m.b) : 1;
  const want = w * scale > 150 ? MINI_SIZES[1].key : MINI_SIZES[0].key;
  const img = sheetAt(want) ?? (sheets.get(want === MINI_SIZES[1].key ? MINI_SIZES[0].key : MINI_SIZES[1].key)?.ok ? sheets.get(want === MINI_SIZES[1].key ? MINI_SIZES[0].key : MINI_SIZES[1].key).img : null);
  if (!img) return false;
  const cell = img.width / 4, { row, col } = ramCell(faction, face, strike);
  const a0 = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
  ctx.save();
  ctx.globalAlpha = a0 * alpha;
  if (tilt) { ctx.translate(x, y); ctx.rotate(-face * tilt); ctx.translate(-x, -y); }
  ctx.drawImage(img, col * cell, row * cell, cell, cell, x - w * MINI_ANCHOR[0], y - w * MINI_ANCHOR[1], w, w);
  ctx.restore();
  return true;
}
