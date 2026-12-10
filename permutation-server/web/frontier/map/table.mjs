// The world's frame: how much room the map keeps round the opened land.
//
// infinite-map (owner r0ze 2026-12-10 10:51, Option A): the world no longer ends. This file used to paint "an
// unfinished map lying on a dark table" — a parchment sheet with a deckled edge, wear along it, a double ruled
// neatline, a compass rose in a corner and a cast shadow, on stained wooden boards under a pool of lamp light. All of
// that is gone: what lies round the playable land now is the endless sea of map/surround.mjs, painted from the world
// position alone, so no edge, wall or void shows however far the camera goes.
//
// What stays is the geometry: `sheetOf(rings)` is a box about the land that the waiting picture frames
// (map/fmap.mjs waitView) and that the (unused, owner r0ze 2026-11-25: no clouds) cloud sea fades out within
// (map/cloudsea.mjs). It is a measure, not something drawn. Pure; no canvas.
import { FLATTEN, RADIUS } from '../../map.mjs';
import { landBox } from './camera.mjs';

const SQRT3 = Math.sqrt(3);
/** A hex's width (world px): the unit the frame's margins are counted in. */
export const HEX_W = SQRT3 * RADIUS;
/**
 * The frame round the opened land, in hexes: `sea` and `fade` the (unused) cloud bank's depth and thinning, `margin`
 * the room past it; `grow` the share of the land's own half width it is at least.
 */
export const SHEET = Object.freeze({ sea: 3.3, fade: 1.3, margin: 1.15, grow: 0.15 });

const sheets = new Map();
/**
 * The frame for `ringsOpen` open rings: `{x, y}` half its width and height (world px), `pad` the room beyond the
 * land's own box, `land` that box. The same object every time.
 */
export function sheetOf(ringsOpen) {
  const d = Math.max(1, ringsOpen ?? 1);
  if (sheets.has(d)) return sheets.get(d);
  const land = landBox(d);
  const pad = Math.max((SHEET.sea + SHEET.fade + SHEET.margin) * HEX_W, land.x * SHEET.grow);
  const v = Object.freeze({ x: land.x + pad, y: land.y + pad * FLATTEN * 1.08, pad, land });
  if (sheets.size > 12) sheets.clear();
  sheets.set(d, v);
  return v;
}
