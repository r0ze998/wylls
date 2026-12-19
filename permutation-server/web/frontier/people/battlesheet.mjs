// The battle frames of the miniatures (WYL-16 roster, owner r0ze 2026-12-07: Q-W16R-7 a "extra frames for the demo's
// style A through the repository's Blender script", Q-W16R-6 a "a riderless-horse sprite from the same model").
//
//   art/units/<size>/battle_<faction>.webp
//   rows    = MINI_KINDS, then the riderless horse (BATTLE_HORSE_ROW)
//   columns = (face +1, face −1) × (strike, hit, fall); the horse row's columns are (stand, step A, step B)
//
// Rendered by docs/frontier/art/units/_src/units3d.py `battle`: the same models, cells, camera, sun and feet anchor as
// the map sheets (people/minis.mjs), so a battle frame stands exactly where the standing frame stood. A mounted kind's
// fall is its horse with the rider gone. The horse row stands without a base (it is left on the field after a battle:
// fx/aftermath.mjs).
//
// LAZY: nothing here is fetched with the page. A sheet is asked for only when a battle scene is staged
// (people/battle.mjs preloadBattle) or a riderless horse is drawn (fx/aftermath.mjs), so the first load is unchanged.
// Until a sheet is here every caller draws what it drew before (the standing frame, the canvas horse): the frames only
// add, they never hold a scene up. Only the demo's own art (style A) has them: where the owner's handover pack is shown
// (art/pack.mjs artPackOn) the pack's figures have no battle frames yet and nothing changes.
import { MINI_KINDS, MINI_SIZES, MINI_CELL_U, MINI_ANCHOR } from './minis.mjs';
import { artPackOn } from '../art/pack.mjs';

export const BATTLE_BEATS = Object.freeze(['strike', 'hit', 'fall']);
export const BATTLE_HORSE_ROW = MINI_KINDS.length;
export const BATTLE_ROWS = MINI_KINDS.length + 1;

const BASE = new URL('../art/units/', import.meta.url);
const sheets = new Map();
let redraw = () => {};
/** The scene's painter asks to be told when a sheet arrives (the effects layer redraws every frame anyway). */
export function onBattleSheetLoad(fn) { redraw = typeof fn === 'function' ? fn : () => {}; }

/** Whether battle frames are drawn at all on this page: the demo's style A only (not the handover pack). */
export const battleFramesOn = () => !artPackOn();

function sheetAt(key, cell) {
  const have = sheets.get(key);
  if (have) return have.ok ? have.img : null;
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  const rec = { img, ok: false };
  sheets.set(key, rec);
  // (checked against the layout: a file of another shape would be cut into wrong cells, so it is never drawn)
  img.onload = () => { rec.ok = !img.width || (img.width === cell * 6 && img.height === cell * BATTLE_ROWS); rec.failed = !rec.ok; redraw(); };
  img.onerror = () => { rec.failed = true; };
  img.src = new URL(`${key}.webp`, BASE).href;
  return null;
}

/** A nation's battle sheet at a size (`@1x` | `@2x`): the image once here, else null (and the load starts). */
export function battleSheet(faction, size) {
  if (!(faction >= 0 && faction < 6) || !battleFramesOn()) return null;
  const s = MINI_SIZES.find(x => x.key === size) ?? MINI_SIZES[0];
  return sheetAt(`${s.key}/battle_${faction}`, s.cell);
}
/** A sheet already here (never starts a load). */
function battleHere(faction, size) { const r = sheets.get(`${size}/battle_${faction}`); return r?.ok ? r.img : null; }

/** Ask for the battle sheets of these nations (a scene about to be staged). The small size only: the large one is asked for when a frame is drawn that big. */
export function preloadBattleSheets(factions) {
  for (const f of new Set(factions)) if (f >= 0 && f < 6) battleSheet(f, MINI_SIZES[0].key);
}

/** The cell of a battle frame: `{row, col}`; `beat` one of BATTLE_BEATS; null for an unknown kind or beat. */
export function battleCell(kind, beat, face = 1) {
  const row = MINI_KINDS.indexOf(kind), b = BATTLE_BEATS.indexOf(beat);
  if (row < 0 || b < 0) return null;
  return { row, col: (face < 0 ? 3 : 0) + b };
}
/** The riderless horse's cell: standing, or a step of its walk. */
export function horseCell(face = 1, step = null) {
  const frame = step === null ? 0 : (step % 1 < 0.5 ? 1 : 2);
  return { row: BATTLE_HORSE_ROW, col: (face < 0 ? 3 : 0) + frame };
}

/** Pick the size a frame of `w` world px is drawn at on this context (the minis' rule: @2x from 150 device px a cell). */
function pick(ctx, faction, w) {
  const m = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
  const scale = m && Number.isFinite(m.a) ? Math.hypot(m.a, m.b) : 1;
  const size = w * scale > 150 ? MINI_SIZES[1] : MINI_SIZES[0], other = size === MINI_SIZES[1] ? MINI_SIZES[0] : MINI_SIZES[1];
  return battleSheet(faction, size.key) ?? battleHere(faction, other.key);
}

const softs = new Map();
/** The frame with its baked cast shadow let through by `shade` (people/minis.mjs does the same for the map sheets). */
function soft(img, cell, row, col, shade) {
  const key = `${img.src}|${row}|${col}|${shade}`;
  if (softs.has(key)) return softs.get(key);
  let cv = null;
  try {
    cv = typeof globalThis.OffscreenCanvas === 'function' ? new globalThis.OffscreenCanvas(cell, cell) : globalThis.document?.createElement?.('canvas') ?? null;
    if (cv) {
      cv.width = cell; cv.height = cell;
      const g = cv.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, col * cell, row * cell, cell, cell, 0, 0, cell, cell);
      const im = g.getImageData(0, 0, cell, cell), d = im.data;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && d[i + 3] < 250 && d[i] < 8 && d[i + 1] < 8 && d[i + 2] < 8) d[i + 3] = Math.round(d[i + 3] * shade);
      g.putImageData(im, 0, 0);
    }
  } catch { cv = null; }
  softs.set(key, cv);
  return cv;
}

function draw(ctx, img, row, col, x, y, s, alpha, shade) {
  const w = s * MINI_CELL_U, cell = img.width / 6;
  const a0 = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
  ctx.save();
  ctx.globalAlpha = a0 * alpha;
  const dx = x - w * MINI_ANCHOR[0], dy = y - w * MINI_ANCHOR[1];
  const sc = shade < 1 ? soft(img, Math.round(cell), row, col, shade) : null;
  if (sc) ctx.drawImage(sc, dx, dy, w, w);
  else ctx.drawImage(img, col * cell, row * cell, cell, cell, dx, dy, w, w);
  ctx.restore();
}

/**
 * Draw a host's battle frame, feet at (x, y), `s` the token's height (world px), as people/minis.mjs paintMini draws
 * the standing one. `{faction, face, beat, alpha, shade}`. False when there is no such frame here yet (the caller
 * draws the standing frame as before). A camp's fighters have none (they are drawn from a nation's sheet, greyed).
 */
export function paintBattleMini(ctx, x, y, s, kind, { faction = 0, face = 1, beat = 'strike', alpha = 1, shade = 1 } = {}) {
  if (!ctx?.drawImage || !(faction >= 0 && faction < 6)) return false;
  const c = battleCell(kind, beat, face);
  if (!c) return false;
  const img = pick(ctx, faction, s * MINI_CELL_U);
  if (!img) return false;
  draw(ctx, img, c.row, c.col, x, y, s, alpha, shade);
  return true;
}

/**
 * The riderless horse of a nation (its saddle cloth in the nation's colour), feet at (x, y), `s` the token's height:
 * the same horse the nation's horseman rides, without its rider and without a base. False until the sheet is here.
 */
export function paintRiderlessHorse(ctx, x, y, s, { faction = 0, face = 1, step = null, alpha = 1, shade = 1 } = {}) {
  if (!ctx?.drawImage || !(faction >= 0 && faction < 6)) return false;
  const img = pick(ctx, faction, s * MINI_CELL_U);
  if (!img) return false;
  const c = horseCell(face, step);
  draw(ctx, img, c.row, c.col, x, y, s, alpha, shade);
  return true;
}
