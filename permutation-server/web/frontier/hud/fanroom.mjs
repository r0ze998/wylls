// (fix-lp75, owner question Q-LP75-1 ★(a)) Where the village's build fan may stand on a wide screen.
//
// loop-play75 LP75-1: at 1440 x 900 the bar's Build fan (seven building cards on an arc over the village, app.mjs
// placeHandPop) stood over the demo's goal card and the "While you wait" panel, which run down the left side of the
// map: the fan's fit test counted the top bar, the drawer and the bar, not that column. Here the free part of the map
// is measured with that column too, and before the fan opens the camera pans (zoom kept) so the village stands where
// the whole arc fits — as fix-lp74 pans for the castles' marker (`map.unproject` + `setView`). No room for the arc even
// then (a narrow window, the drawer open): the fan stays the card above the bar, as before.
//
//   fanRoom(doc)            → {left, top, right, bottom}  client px of the map nothing covers, or null
//   fanFits(at, room, fan)  → whether the arc round client point `at` stands inside `room`
//   fanSpot(room, fan)      → the client point to bring the village to, or null when the arc cannot fit
//   panToSpot(map, w, to)   → moves the camera so world point `w` is seen at client point `to`

import { hudInsets } from './insets.mjs';

const MARGIN_X = 12, MARGIN_Y = 8;

/** What runs down the map's left side on a wide screen: the demo's goal card and the rail (the wait panel, the to-do list, the plate). */
export const LEFT_COLUMN = Object.freeze(['#demo-goal', '#rail .waitp', '#rail .todo-tab', '#rail .todo-list', '#rail .plate']);
/**
 * What hangs from the top bar over the map: the turn dial (its bell under it) and the demo's tag ("Playable demo · …
 * Start over") — one row under the bar, not a column: counted as the left column, its English width (to x 337 at 1440)
 * left no room for the arc beside the drawer.
 */
export const TOP_PIECES = Object.freeze(['#topbar', '#bell-pill', '#sample-tag']);

const rectOf = el => (el?.getBoundingClientRect ? el.getBoundingClientRect() : null);
const shown = (el, view) => {
  if (!el || el.hidden) return false;
  const s = view?.getComputedStyle?.(el);
  return !s || (s.display !== 'none' && s.visibility !== 'hidden');
};

/** The map's free rectangle (client px) for the fan: under the top bar and the dial, right of the left column, clear of the drawer, above the bar. */
export function fanRoom(doc = globalThis.document, ins = hudInsets(doc)) {
  const c = rectOf(doc?.getElementById?.('frontier-map'));
  if (!c || !c.width || !c.height) return null;
  const view = doc.defaultView;
  const room = { left: c.left + ins.left, top: c.top + ins.top, right: c.right - ins.right, bottom: c.bottom - ins.bottom };
  const mid = (room.left + room.right) / 2;
  for (const sel of LEFT_COLUMN) {
    for (const el of doc.querySelectorAll?.(sel) ?? []) {
      const r = rectOf(el);
      if (r && shown(el, view) && r.width > 0 && r.height > 0 && r.left < mid && r.top < room.bottom) room.left = Math.max(room.left, r.right);
    }
  }
  for (const sel of TOP_PIECES) {
    const el = doc.querySelector?.(sel), r = rectOf(el);
    if (r && shown(el, view) && r.height > 0 && r.top < c.top + c.height / 2) room.top = Math.max(room.top, r.bottom);
  }
  return room.right > room.left && room.bottom > room.top ? room : null;
}

/** The arc's extent round its village: `fan` = app.mjs FAN, `foot` = the px under the village (its head and the full-queue line). */
const reach = (fan, foot) => ({ x: fan.rx + fan.tok.w / 2, up: fan.ry + fan.tok.h / 2, down: fan.head + foot });

/** Whether the arc round client point `at` stands inside `room`. */
export function fanFits(at, room, fan, foot = 92) {
  if (!at || !room) return false;
  const e = reach(fan, foot);
  return at.x - e.x > room.left + MARGIN_X && at.x + e.x < room.right - MARGIN_X && at.y - e.up > room.top + MARGIN_Y && at.y + e.down < room.bottom - MARGIN_Y;
}

/** The client point the village is brought to: the middle of the room across, and as far from its top as from its foot for the arc. Null: no room for it. */
export function fanSpot(room, fan, foot = 92) {
  if (!room) return null;
  const e = reach(fan, foot);
  const at = { x: Math.round((room.left + room.right) / 2), y: Math.round((room.top + e.up + room.bottom - e.down) / 2) };
  return fanFits(at, room, fan, foot) ? at : null;
}

/**
 * Pan the camera (zoom kept) so world point `w` is seen at client point `to` once it has arrived: moved by the world
 * distance between `w` and what `to` shows at the camera's destination — exact on the tilted map, as pathexplore.mjs
 * bringMarker (fix-lp74). `ms` 0: at once (reduced motion). → whether it moved.
 */
export function panToSpot(map, w, to, ms = 450) {
  if (!map?.cam?.view || typeof map.unproject !== 'function' || typeof map.setView !== 'function' || !w || !to) return false;
  const v = map.cam.view, u = map.unproject(to.x, to.y, { logical: true });
  if (!Number.isFinite(u?.x) || !Number.isFinite(u?.y)) return false;
  map.setView({ x: v.x + w.x - u.x, y: v.y + w.y - u.y, zoom: v.zoom }, { auto: true, ms, kind: 'fly' });
  return true;
}

// ------------------------------------------------------------------ the card above the bar (fix-vpr604)
// (owner question Q-VPR604-2 (a), verify-pr604 N-2: at 1366 x 768 and 1280 x 720 there is no room for the arc and the
//  Build list falls back to the card above the bar — centred 780 px wide, it stood over about 200 px of the "While you
//  wait" panel and over the village. On a wide screen that card now keeps inside the map's free strip at its own height:
//  right of whatever of the left column it would meet, left of the drawer and of the map's buttons / minimap. It keeps its usual place when that is free,
//  moves right when only that is needed, and narrows when the strip is narrower than the card.)
//
//   cardRoom(doc, band, {right}) → {left, right}  client px free across for a card spanning `band` {top, bottom}, or null
//                                 (`right` false: the map's buttons / minimap not counted — a strip too narrow beside them
//                                 still keeps the card off the wait panel and the drawer; it covers the buttons as before)
//   cardSpan(room, at, w)      → {left, width}  the card's place: its usual span `at` {left, right} kept inside `room`

/** What stands up the map's right side above the bar on a wide screen: the zoom / home / "World" buttons and the minimap. */
export const RIGHT_COLUMN = Object.freeze(['.map-tools', '.minimap']);
/** Least width the card is narrowed to (px): below it the strip is not used, and the card keeps its usual place. */
export const CARD_MIN_W = 420;

/** The map's free strip across at the height of `band` (client px): right of any piece of the left column met there, clear of the drawer and (unless `right` is false) left of any piece of the right column. */
export function cardRoom(doc = globalThis.document, band = null, { right = true } = {}, ins = hudInsets(doc)) {
  const c = rectOf(doc?.getElementById?.('frontier-map'));
  if (!c || !c.width || !band) return null;
  const view = doc.defaultView;
  const room = { left: c.left + ins.left, right: c.right - ins.right };
  const mid = (room.left + room.right) / 2;
  for (const sel of LEFT_COLUMN) {
    for (const el of doc.querySelectorAll?.(sel) ?? []) {
      const r = rectOf(el);
      if (r && shown(el, view) && r.width > 0 && r.height > 0 && r.left < mid && r.top < band.bottom && r.bottom > band.top) room.left = Math.max(room.left, r.right);
    }
  }
  for (const sel of right ? RIGHT_COLUMN : []) {
    for (const el of doc.querySelectorAll?.(sel) ?? []) {
      const r = rectOf(el);
      if (r && shown(el, view) && r.width > 0 && r.height > 0 && r.right > mid && r.top < band.bottom && r.bottom > band.top) room.right = Math.min(room.right, r.left);
    }
  }
  return room.right > room.left ? room : null;
}

/** The card's span inside `room` (margins kept): its usual span `at` when that fits, else moved, else narrowed. Null: leave it be. */
export function cardSpan(room, at, minW = CARD_MIN_W) {
  if (!room || !at || !(at.right > at.left)) return null;
  const l = room.left + MARGIN_X, r = room.right - MARGIN_X, w = Math.min(at.right - at.left, r - l);
  if (at.left >= l - 0.5 && at.right <= r + 0.5) return null;
  if (w < minW) return null;
  const left = Math.min(Math.max(at.left, l), r - w);
  return { left: Math.round(left), width: Math.floor(w) };
}
