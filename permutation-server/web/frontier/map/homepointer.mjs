// Where am I (UX brief §5.3, §11.8): when the viewer's village is off the
// screen, a gold tab sits flush with the edge of the map, where the line to
// the village leaves the picture. It carries the home glyph, the village's
// name when it appears, then how far the village is, as a distance (「5 マス先」).
// Pressing it flies home. A real button (focusable, 44 px high, named for a
// screen reader), on phones too. It keeps out of the HUD's columns by sliding
// along its edge; with no place clear of them, where it would stand under
// one, it is put away (owner Q-THP-2 (a)), and it is put away while a set
// piece plays.
//
// The geometry is pure (`edgePointer`, `tabBox`, `slideClear`); the button is
// placed with custom properties (the page's CSP allows no inline style).
import { inverseHex } from '../../map.mjs';
import { L, fmtNum, onLangChange } from '../../lang.mjs';
import { hexDistance } from '../fgeo.mjs';
import { freeBox } from './camera.mjs';
import { GLYPHS } from './glyphs.mjs';

/** The tab: its height (the press target), its least length, how long it says the village's name when it appears (ms), and the room it keeps from the HUD's things (px). */
export const POINTER_SIZE = 44;
export const POINTER_MIN = 56;
export const POINTER_NAME_MS = 3600;
export const POINTER_GAP = 8;
/** How far from a corner of the picture the tab's middle keeps (px): a tab is never cut by the corner. */
export const POINTER_MARGIN = 40;

/**
 * Where the pointer goes for a home at world point `home` `{x, y}`: null
 * while home is in the part of the canvas nothing covers, else `{x, y (CSS
 * px on the canvas: where the line from the middle of that part to home
 * leaves it), edge ('left' | 'right' | 'top' | 'bottom'), angle (radians, 0 =
 * pointing right), tiles, from, box: {x0, y0, x1, y1} (that part)}`, with the
 * distance in tiles from the tile in the middle. `view` {x, y, zoom}; `size`
 * {width, height}; `inset` what the page's sheets cover.
 */
export function edgePointer(view, size, home, { inset = null, margin = POINTER_MARGIN, geo = null } = {}) {
  // `geo` (map/tilt.mjs tiltGeo): the board's tilt; home is where it is seen, and the middle tile the one seen in the middle
  if (!home || !(size?.width > 0) || !(size?.height > 0) || !(view?.zoom > 0)) return null;
  const f = freeBox(size, inset);
  const cx = size.width / 2 + f.x, cy = size.height / 2 + f.y;
  const flat = { x: (home.x - view.x) * view.zoom + size.width / 2, y: (home.y - view.y) * view.zoom + size.height / 2 };
  const { x: hx, y: hy } = geo ? geo.toBox(flat.x, flat.y) : flat;
  const halfW = f.width / 2, halfH = f.height / 2;
  // on screen (with a little room to spare): no pointer
  if (Math.abs(hx - cx) <= halfW - 6 && Math.abs(hy - cy) <= halfH - 6) return null;
  const dx = hx - cx, dy = hy - cy;
  const sx = Math.abs(dx) > 1e-6 ? halfW / Math.abs(dx) : Infinity, sy = Math.abs(dy) > 1e-6 ? halfH / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  const edge = sx <= sy ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'bottom' : 'top');
  // (along its edge the tab's middle keeps `margin` from the corners)
  const mx = Math.min(margin, halfW), my = Math.min(margin, halfH);
  const x = edge === 'left' || edge === 'right' ? cx + dx * s : Math.max(cx - halfW + mx, Math.min(cx + halfW - mx, cx + dx * s));
  const y = edge === 'top' || edge === 'bottom' ? cy + dy * s : Math.max(cy - halfH + my, Math.min(cy + halfH - my, cy + dy * s));
  // the tile in the middle of the picture, and home's
  const ms = geo ? geo.toStage(cx, cy) : { x: cx, y: cy };
  const mid = { x: view.x + (ms.x - size.width / 2) / view.zoom, y: view.y + (ms.y - size.height / 2) / view.zoom };
  const [mq, mr] = inverseHex(mid.x, mid.y).split(',').map(Number), [hq, hr] = inverseHex(home.x, home.y).split(',').map(Number);
  return { x, y, edge, angle: Math.atan2(dy, dx), tiles: hexDistance(mq, mr, hq, hr), from: { x: cx, y: cy }, box: { x0: cx - halfW, y0: cy - halfH, x1: cx + halfW, y1: cy + halfH } };
}

/** The tab's box for a place on an edge: `{x, y, w, h}` (CSS px on the canvas), flush with that edge and inside the picture along it. */
export function tabBox(place, { w = POINTER_MIN, h = POINTER_SIZE } = {}) {
  const b = place.box, cl = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));
  if (place.edge === 'left') return { x: b.x0, y: cl(place.y - h / 2, b.y0, b.y1 - h), w, h };
  if (place.edge === 'right') return { x: b.x1 - w, y: cl(place.y - h / 2, b.y0, b.y1 - h), w, h };
  if (place.edge === 'top') return { x: cl(place.x - w / 2, b.x0, b.x1 - w), y: b.y0, w, h };
  return { x: cl(place.x - w / 2, b.x0, b.x1 - w), y: b.y1 - h, w, h };
}

/**
 * Slide a tab along its edge until its box is clear of every box in `avoid`
 * (`[{x, y, w, h}]`, CSS px on the canvas: the HUD's things), the shortest
 * way. Where no place on the edge is clear (a phone's top edge: the dial in
 * the middle, a column of buttons at either side) the tab steps in from the
 * edge, as little as it takes, and slides there. Gives the box where it was
 * when it is clear already, or when nothing nearer than POINTER_INSET is.
 */
export const POINTER_INSET = 96;
export function slideClear(place, box, avoid = [], { gap = POINTER_GAP, step = 6 } = {}) {
  const hits = b => avoid.some(a => b.x + b.w + gap > a.x && b.x - gap < a.x + a.w && b.y + b.h + gap > a.y && b.y - gap < a.y + a.h);
  if (!avoid.length || !hits(box)) return box;
  const along = place.edge === 'left' || place.edge === 'right' ? 'y' : 'x', across = along === 'y' ? 'x' : 'y';
  const lo = along === 'y' ? place.box.y0 : place.box.x0, hi = (along === 'y' ? place.box.y1 - box.h : place.box.x1 - box.w);
  const inward = place.edge === 'left' || place.edge === 'top' ? 1 : -1;
  for (let n = 0; n <= POINTER_INSET; n += step) {
    const from = { ...box, [across]: box[across] + inward * n };
    if (n && !hits(from)) return from;
    for (let d = step; d <= hi - lo; d += step) for (const s of [d, -d]) {
      const v = box[along] + s;
      if (v < lo || v > hi) continue;
      const b = { ...from, [along]: v };
      if (!hits(b)) return b;
    }
  }
  return box;
}

/**
 * The tab clear of the HUD's things AND off the viewer's own land (`land`: the boxes of its tiles on the canvas, CSS
 * px): the box where it may stand, or null when no place on its edge (nor a step in from it) is off the land — then
 * the tab is put away: the land in the picture is the village's own, and the plate's home button flies there. The
 * pill lay on land that had just been won.
 */
export function clearOfLand(place, box, avoid = [], land = [], opts = {}) {
  if (!land.length) return slideClear(place, box, avoid, opts);
  const b = slideClear(place, box, [...avoid, ...land], opts), air = 2;
  return land.some(a => b.x + b.w + air > a.x && b.x - air < a.x + a.w && b.y + b.h + air > a.y && b.y - air < a.y + a.h) ? null : b;
}

/**
 * (triage-hit-postjoin, owner Q-THP-2 (a), r0ze 2026-12-10 23:27) Whether `box` lies ON one of the HUD's boxes `avoid` (a
 * real overlap, not the room the tab likes to keep): slideClear found no clear place and gave the box where it was. Pure.
 */
export const onHud = (box, avoid = []) => !!box && avoid.some(a => box.x + box.w > a.x && box.x < a.x + a.w && box.y + box.h > a.y && box.y < a.y + a.h);
/**
 * (Q-THP-2 (a)) The points of a tab the browser is asked about, across its middle line (client px for a box at client
 * `{x, y, w, h}`): the left end, the middle, the right end — a tab is to be pressed along its whole length. Pure.
 */
export const pressPoints = b => [0.1, 0.5, 0.9].map(f => ({ x: b.x + b.w * f, y: b.y + b.h / 2 }));
/**
 * (Q-THP-2 (a)) Whether a tab is under the HUD, from what the browser answered at pressPoints (`other`: true where the
 * point is not the tab's own): its middle is, or two of the three are. One end alone under something — an unseen box
 * round the map's buttons lay on the right end of a tab that answered everywhere else (768x1024) — leaves it up. Pure.
 */
export const underHud = other => !!other[1] || other.filter(Boolean).length >= 2;
/** (Q-THP-2 (a)) How long an answer of the browser about a tab's place is kept (ms): the HUD is read a few times a second. */
export const POINTER_UNDER_MS = 250;

/** The pointer's name for a screen reader, and its hover title; and what the tab itself says once the name has been read. */
export const pointerLabel = tiles => L`自分の村へ移動（${fmtNum(tiles)} マス先）`;
// (fix-loop15, LP15-6: 「13 マス」 / "13 tiles" beside a house read like a count of one's land in a world where land is
//  claimed tile by tile; the tab says the distance as a distance — 「13 マス先」 / "13 tiles away", the order card's words)
export const distanceText = tiles => L`${fmtNum(tiles)} マス先`;

const SVG_NS = 'http://www.w3.org/2000/svg';
const svgOf = (doc, cls, children) => {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '20', height: '20', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false', class: cls })) svg.setAttribute(k, v);
  for (const [d, tone] of children) { const p = doc.createElementNS(SVG_NS, 'path'); p.setAttribute('d', d); if (tone) { p.setAttribute('fill', 'currentColor'); p.setAttribute('fill-opacity', String(tone)); } svg.append(p); }
  return svg;
};

/**
 * Mount the button after `canvas` (a DOM page only): `{update(place, {name, avoid}),
 * remove()}`, or null without a document. `update(null)` puts it away;
 * `update(place)` (edgePointer's) shows it on its edge. `name`: the village's
 * name, said when the tab appears; `avoid`: the HUD's boxes over the map.
 * `onPress()` flies home.
 */
export function mountHomePointer(canvas, { onPress = () => {}, clock = () => globalThis.performance?.now?.() ?? Date.now() } = {}) {
  const doc = canvas?.ownerDocument;
  if (!doc?.createElement || !canvas.parentElement) return null;
  const b = doc.createElement('button');
  b.type = 'button';
  b.className = 'home-pointer';
  b.dataset.map = 'home-pointer';
  b.hidden = true;
  if (doc.createElementNS) {
    // a small head that turns toward home, and the home glyph (the HUD sprite's own picture: map/glyphs.mjs)
    b.append(svgOf(doc, 'hp-chev', [['M9 5.5l7 6.5-7 6.5', 0]]), svgOf(doc, 'hp-home', GLYPHS.home.paths));
  }
  const text = doc.createElement('span');
  text.className = 'hp-text';
  b.append(text);
  b.addEventListener('click', () => onPress());
  let shown = null, since = 0, timer = null, name = '';
  const say = () => {
    if (!shown) return;
    const named = !!name && clock() - since < POINTER_NAME_MS;
    const t = named ? name : distanceText(shown.tiles);
    if (text.textContent !== t) { text.textContent = t; shown.w = null; }
    b.dataset.says = named ? 'name' : 'distance';
    const label = pointerLabel(shown.tiles);
    b.setAttribute('aria-label', label); b.title = label;
  };
  const off = onLangChange(say);
  (canvas.parentElement.querySelector?.('.map-tools') ?? canvas).after(b);
  return {
    el: b,
    /** Its box on the canvas while it shows (CSS px), else null: the map's labels keep clear of it. */
    box: () => (shown?.box && !b.hidden ? shown.box : null),
    /** Whether it is put away: every place on its edge lies on the viewer's own land, or it would stand under the HUD (Q-THP-2 (a)). */
    away: () => !!shown && !shown.box,
    update(at, { name: n = '', avoid = [], land = [] } = {}) {
      if (!at) { if (!b.hidden) { b.hidden = true; shown = null; if (timer) { clearTimeout(timer); timer = null; } } return; }
      const fresh = !shown;
      if (fresh) {
        // it appears: the village's name first, then the distance (a timer turns the page: nothing else redraws the map)
        shown = { tiles: at.tiles, w: null }; since = clock(); name = n;
        b.hidden = false;
        if (timer) clearTimeout(timer);
        timer = globalThis.setTimeout?.(() => { timer = null; say(); place(); }, POINTER_NAME_MS + 30) ?? null;
      }
      if (fresh || shown.tiles !== at.tiles || name !== n) { shown.tiles = at.tiles; name = n; say(); }
      shown.at = at; shown.avoid = avoid; shown.land = land;
      place();
    },
    remove() { off?.(); if (timer) clearTimeout(timer); b.remove(); },
  };
  /**
   * (Q-THP-2 (a)) Whether the tab standing at `box` (canvas px) would be under something: the browser's own hit test at
   * its left end, middle and right end (pressPoints) answers an element that is not the tab, at its middle or at two of
   * the three (underHud). Asked with the tab shown at
   * that place (no frame is drawn in between: the class and the place are put back or kept by place() at once), and
   * kept POINTER_UNDER_MS for the same place. False where the page cannot be asked (no elementFromPoint: a test's page).
   */
  function under(box) {
    if (typeof doc.elementFromPoint !== 'function' || !canvas.getBoundingClientRect) return false;
    const x = Math.round(box.x + (canvas.offsetLeft ?? 0)), y = Math.round(box.y + (canvas.offsetTop ?? 0)), key = `${x},${y},${box.w}`, now = clock();
    if (shown.under?.key === key && now - shown.under.at < POINTER_UNDER_MS) return shown.under.is;
    b.classList?.remove('hp-away');
    b.style.setProperty('--x', `${x}px`);
    b.style.setProperty('--y', `${y}px`);
    shown.key = null;
    const r = canvas.getBoundingClientRect();
    const other = pressPoints({ x: r.left + box.x, y: r.top + box.y, w: box.w, h: box.h }).map(p => { const top = doc.elementFromPoint(p.x, p.y); return !!top && top !== b && !b.contains?.(top); });
    const is = underHud(other);
    shown.under = { key, at: now, is };
    return is;
  }
  function place() {
    if (!shown?.at) return;
    const at = shown.at;
    if (b.dataset.edge !== at.edge) { b.dataset.edge = at.edge; shown.w = null; }
    // (its length follows its words: read once per change of words or edge)
    shown.w ??= Math.max(POINTER_MIN, b.offsetWidth || POINTER_MIN);
    let box = clearOfLand(at, tabBox(at, { w: shown.w, h: POINTER_SIZE }), shown.avoid ?? [], shown.land ?? []);
    // (owner Q-THP-2 (a), r0ze 2026-12-10 23:27) no place clear of the HUD, and the tab would stand UNDER one of its things
    //  (the walletless demo's open goal card at 768x1024 beside an open drawer: 131 of its 181 px, not to be pressed there):
    //  it is put away as on the viewer's own land, and comes back when a place is clear. A box on the HUD's list is only
    //  where to look — the list's boxes are wider than what is seen (the tabs' row) —: the browser says whether the tab's
    //  own points would answer something else (under: its middle, or two of left end / middle / right end)
    if (box && onHud(box, shown.avoid ?? []) && under(box)) box = null;
    shown.box = box;
    // (no place off the viewer's own land: it is not shown; it comes back when the camera moves)
    b.classList?.toggle('hp-away', !box);
    if (!box) { shown.key = null; return; }
    // (the canvas's own place inside the element the button is laid out in)
    const x = Math.round(box.x + (canvas.offsetLeft ?? 0)), y = Math.round(box.y + (canvas.offsetTop ?? 0)), deg = Math.round(at.angle * 180 / Math.PI);
    const key = `${x},${y},${deg}`;
    if (shown.key === key) return;
    shown.key = key;
    b.style.setProperty('--x', `${x}px`);
    b.style.setProperty('--y', `${y}px`);
    b.style.setProperty('--a', `${deg}deg`);
  }
}
