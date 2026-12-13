// The third wave of the map (UX brief §12.1 to §12.3; permutation-server/web/frontier/map): the everyday frame is a
// view from a seat (the camera further back, the board at 26 degrees, the far rows paling into a horizon, the
// village a little below the middle), and mountains and woods are upright art drawn by code. What these tests hold:
// the numbers of that frame, that the haze lies on the sheet and nowhere else, that the relief is the same picture
// every time, and that a tile's wood stands inside its tile.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as tilt from '../../permutation-server/web/frontier/map/tilt.mjs';
import * as fmap from '../../permutation-server/web/frontier/map/fmap.mjs';
import * as relief from '../../permutation-server/web/frontier/map/relief.mjs';
import { CODE_RELIEF, INERT_CTX, RELIEF_SCALE } from '../../permutation-server/web/frontier/map/sprites.mjs';
import * as opening from '../../permutation-server/web/frontier/map/opening.mjs';
const { heroZoom } = opening;
import { sheetOf } from '../../permutation-server/web/frontier/map/table.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { FLATTEN, RADIUS, project } from '../../permutation-server/web/map.mjs';

const desk = { width: 1440, height: 900 }, phone = { width: 390, height: 844 };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');

/** A canvas inside a page that has the tilted stage; the dressing's element takes children and custom properties. */
function staged(size) {
  const style = () => { const vars = {}; return { vars, setProperty: (k, v) => { vars[k] = v; } }; };
  const kids = [];
  const stage = { dataset: {}, style: style() }, ground = { style: style(), getContext: () => null, width: 0, height: 0 };
  const dress = { style: style(), kids, querySelector: sel => kids.find(k => `.${k.className}` === sel) ?? null, append: k => kids.push(k) };
  const canvas = { clientWidth: size.width, clientHeight: size.height, dataset: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: size.width, height: size.height }),
    ownerDocument: { createElement: tag => ({ tag, className: '' }), getElementById: id => ({ 'map-stage': stage, 'map-ground': ground, 'map-dress': dress })[id] ?? null } };
  return { canvas, stage, ground, dress };
}
const HOME = { p: 2, q: 0, tile: 7 };
const homePoint = (() => { const h = tileHex(HOME.p, HOME.q, HOME.tile); return project(h.q, h.r); })();
function mapOn(size, extra = {}) {
  const page = staged(size);
  const m = new fmap.FrontierMap(page.canvas, { source: () => ({ overviews: new Map(), ringsOpen: 3, own: [{ ...HOME }], open: { ready: true, active: 0 } }), ...extra });
  m.cam.reduced = () => true;
  m.rings = 3;
  return { m, ...page };
}
/** A context that takes every call (and counts them). */
function rec() {
  const calls = [], grad = { addColorStop() {} };
  return new Proxy({}, { get: (_, k) => (k === 'calls' ? calls : k === 'canvas' ? null : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => grad : typeof k === 'string' ? (...a) => { calls.push([k, ...a]); } : undefined), set: () => true });
}

// ------------------------------------------------------------------ the seat's frame
test('the seat: 26 degrees, a hex some 107 px wide (zoom 1.4, owner Q-RMT-1), the far row three quarters of the middle one', () => {
  assert.equal(tilt.TILT.deg, 26);
  assert.equal(tilt.TILT.max, 26, 'and no trial goes past it');
  assert.equal(tilt.tiltFromQuery('?tilt=40'), 26);
  assert.equal(tilt.tiltFromQuery('?tilt=0'), 0, 'the flat map stays one word away');
  for (const size of [desk, phone]) {
    const g = tilt.tiltGeo(size, tilt.TILT.deg);
    assert.ok(g.scaleAt(0) < 0.9 && g.scaleAt(0) > 0.7, `${size.width}: the row at the box's top edge is ${g.scaleAt(0).toFixed(3)} of the middle one`);
    // the picture's own top edge shows a row further still
    const top = g.toStage(size.width / 2, 0);
    assert.ok(g.scaleAt(top.y) < 0.8 && g.scaleAt(top.y) > 0.7, `${size.width}: at the picture's top ${g.scaleAt(top.y).toFixed(3)}`);
  }
  // (fix-opening, owner Q-LP86-2 (a): by the map's CSS width — a desktop 1.4, a phone 1.34 — not by the screen's density)
  assert.ok(near(Math.sqrt(3) * RADIUS * heroZoom(desk.width), 106.6, 0.1) && near(Math.sqrt(3) * RADIUS * heroZoom(phone.width), 102.1, 0.1));
});

test('the opening on a village is the seat\'s frame: the village a little below the middle of the free part, on both sizes', () => {
  for (const size of [desk, phone]) {
    const inset = size === desk ? { top: 64, right: 0, bottom: 84, left: 0 } : { top: 56, right: 0, bottom: 230, left: 0 };
    const { m } = mapOn(size, { insets: () => inset });
    assert.equal(m.open(m.source(), size), true);
    const free = size.height - inset.top - inset.bottom, c = m.project(homePoint.x, homePoint.y, { box: true, logical: true });
    assert.ok(near(c.x, size.width / 2, 1e-6) && near(c.y, inset.top + free / 2 + fmap.SEAT_DROP * free, 1e-6), `${size.width}: the village is seen at ${c.x.toFixed(1)}, ${c.y.toFixed(1)}`);
    assert.equal(m.view.zoom, heroZoom(size.width));
    // H from there changes nothing: it is the same frame
    const was = { ...m.view };
    m.home();
    assert.ok(near(m.view.x, was.x, 1e-6) && near(m.view.y, was.y, 1e-6) && m.view.zoom === was.zoom, 'home is the opening view');
    // and any other place a list sends the camera to is seen in the middle (the seat's frame is the village's own)
    m.flyTo({ x: 300, y: 200, zoom: 1.15 });
    const d = m.project(300, 200, { box: true, logical: true });
    assert.ok(near(d.y, inset.top + free / 2, 1e-6));
  }
});

// ------------------------------------------------------------------ the horizon
// infinite-map (owner r0ze 2026-12-10): there is no sheet whose edge the haze stopped at: the far haze of a tilted
// board lies over the whole board, sea and land alike, wherever the camera is.
test('the haze is never cut along a line: no sheet edge in any picture (infinite-map)', () => {
  const { m } = mapOn(desk);
  const G = m.groundLayout(desk), sheet = sheetOf(3);
  const clipAt = v => m.sheetClip(v, desk, m.geo(v.zoom, desk), G);
  for (const v of [{ x: 0, y: 0, zoom: 1.15 }, { x: 0, y: -sheet.y + 200, zoom: 1.15 }, { x: 0, y: -sheet.y - 4000, zoom: 1.15 }, { x: 1e6, y: -1e6, zoom: 0.2 }]) assert.equal(clipAt(v), 'none', JSON.stringify(v));
  const flat = mapOn(desk, { tilt: 0 });
  assert.equal(flat.m.sheetClip({ x: 0, y: 0, zoom: 1 }, desk, flat.m.geo(1, desk), flat.m.groundLayout(desk)), 'none');
});

test('the depth dressing: a haze clipped to the sheet, the dark of the room above it, both gone with the tilt', () => {
  const { m, dress } = mapOn(desk);
  assert.equal(dress.kids.length, 1, 'the map makes the one element the pages do not carry');
  assert.equal(dress.kids[0].className, 'map-dusk');
  m.dressPage(26, { near: 1, shown: 1, haze: 1, sheet: 'polygon(1px 2px, 3px 4px, 5px 6px)' });
  assert.equal(dress.style.vars['--map-haze'], '1.000');
  assert.equal(dress.style.vars['--map-dusk'], '1.000');
  assert.equal(dress.style.vars['--map-sheet'], 'polygon(1px 2px, 3px 4px, 5px 6px)');
  m.dressPage(0, { near: 0, shown: 1, haze: 1 });
  assert.equal(dress.style.vars['--map-haze'], '0.000', 'the chart lies flat: no far rows');
  assert.equal(dress.style.vars['--map-dusk'], '0.000');
  assert.equal(dress.style.vars['--map-sheet'], 'none');
  // (while the waiting picture shows, the dark above the horizon is there although the board's own haze is not)
  m.dressPage(0, { near: 1, shown: 1, haze: 0, dusk: 1 });
  assert.deepEqual([dress.style.vars['--map-haze'], dress.style.vars['--map-dusk']], ['0.000', '1.000']);
  const flat = mapOn(desk, { tilt: 0 });
  flat.m.dressPage(0, { near: 1, shown: 1, haze: 0, dusk: 1 });
  assert.equal(flat.dress.style.vars['--map-dusk'], '0.000', 'a flat board has no horizon');
  // the style sheet: the haze is clipped by that property, the dusk fades with the same strength, neither takes a press
  const haze = /\.map-dress::before \{([^}]+)\}/.exec(css)?.[1] ?? '', dusk = /\.map-dusk \{([^}]+)\}/.exec(css)?.[1] ?? '';
  assert.match(haze, /clip-path: var\(--map-sheet, none\)/);
  assert.match(haze, /opacity: var\(--map-haze, 0\)/);
  assert.match(dusk, /opacity: var\(--map-dusk, 0\)/);
  assert.match(dusk, /pointer-events: none/);
  // the band: the haze is thickest in the top 10 to 14% of the map and never opaque (the land is still seen through it)
  const stops = [...haze.matchAll(/rgba\(\d+,\d+,\d+,([\d.]+)\)(?: (\d+)%)?/g)].map(x => [Number(x[1]), x[2] === undefined ? null : Number(x[2])]);
  const high = Number(/height: (\d+)%/.exec(haze)[1]) / 100;
  assert.ok(stops.length >= 6 && Math.max(...stops.map(s => s[0])) <= 0.92);
  const thick = stops.filter(s => s[0] >= 0.85 && s[1] !== null).map(s => s[1] * high);
  assert.ok(Math.max(...thick) >= 10 && Math.max(...thick) <= 14, `the band ends ${Math.max(...thick).toFixed(1)}% down the map`);
  // and warm: more red than blue in every stop
  for (const x of haze.matchAll(/rgba\((\d+),(\d+),(\d+),/g)) assert.ok(Number(x[1]) > Number(x[3]) + 20);
});

test('a tall sheet over the foot of a phone: the haze\'s band keeps to the far rows of what is left, so the village framed there is not in it', () => {
  const { m, dress } = mapOn(phone);
  const band = inset => { m.dressPage(26, { near: 1, shown: 1, haze: 1, inset }); return dress.style.vars['--map-haze-h']; };
  // the style sheet's own share of the picture, and the property that shortens it
  const haze = /\.map-dress::before \{([^}]+)\}/.exec(css)?.[1] ?? '';
  assert.equal(Number(/height: (\d+)%/.exec(haze)[1]) / 100, fmap.HAZE_SHARE);
  assert.match(haze, /max-height: var\(--map-haze-h, none\)/);
  // nothing over the foot, a desktop's dock, a phone's sheet at its peek: the band as the seat's frame was tuned
  for (const bottom of [0, 74, 147]) assert.equal(band({ top: 52, right: 0, bottom, left: 0 }), 'none', `bottom ${bottom}`);
  assert.equal(band(null), 'none');
  // a sheet at half height: the band shrinks with what is left of the picture
  const half = band({ top: 52, right: 0, bottom: 422, left: 0 });
  const left = 1 - 422 / phone.height;
  assert.equal(half, `${Math.round(phone.height * fmap.HAZE_SHARE * left / fmap.HAZE_FREE)}px`);
  assert.ok(parseInt(half, 10) < phone.height * fmap.HAZE_SHARE * 0.8);
  // a full sheet: never under half of itself (the horizon stays a horizon)
  assert.equal(band({ top: 52, right: 0, bottom: 800, left: 0 }), `${Math.round(phone.height * fmap.HAZE_SHARE * fmap.HAZE_BAND_MIN)}px`);
  // and back when the sheet goes down
  assert.equal(band({ top: 52, right: 0, bottom: 147, left: 0 }), 'none');
});

// ------------------------------------------------------------------ the relief
test('mountains and woods are drawn by code; hills keep their baked ground', () => {
  assert.equal(CODE_RELIEF.mountain, true);
  assert.equal(CODE_RELIEF.forest, true);
  assert.equal(CODE_RELIEF.hills, undefined);
  assert.ok(RELIEF_SCALE.mountain >= 0.9 && RELIEF_SCALE.mountain <= 1.2 && RELIEF_SCALE.tree > 0.8);
  // a mountain: every variant is a picture (faces, snow, foothills), the same calls every time, and it stays inside its box
  for (let v = 0; v < 3; v++) {
    const a = rec(), b = rec();
    relief.paintMountain(a, 0, 0, 100, { variant: v });
    relief.paintMountain(b, 0, 0, 100, { variant: v });
    assert.ok(a.calls.length > 300, `variant ${v}: ${a.calls.length} calls`);
    assert.deepEqual(a.calls.map(c => c[0]), b.calls.map(c => c[0]), 'seeded: the same mountain');
    const B = relief.RELIEF.mountain;
    for (const [k, x, y] of a.calls) if ((k === 'moveTo' || k === 'lineTo') && Number.isFinite(x)) assert.ok(x >= -B.left * 100 && x <= B.right * 100 && y >= -B.top * 100 && y <= B.bottom * 100, `variant ${v}: ${k} ${x.toFixed(1)}, ${y.toFixed(1)} is in the box`);
    // it stands: its summit is more than a hex radius above the middle of its footprint
    assert.ok(Math.min(...a.calls.filter(c => c[0] === 'lineTo' || c[0] === 'moveTo').map(c => c[2])) < -120);
  }
  assert.notDeepEqual((g => { relief.paintMountain(g, 0, 0, 100, { variant: 0 }); return g.calls.length; })(rec()), (g => { relief.paintMountain(g, 0, 0, 100, { variant: 2 }); return g.calls.length; })(rec()), 'the variants differ');
  // trees: two kinds, three variants each
  for (const kind of ['fir', 'leaf']) for (let v = 0; v < 3; v++) { const g = rec(); relief.paintTree(g, 0, 0, 60, { kind, variant: v }); assert.ok(g.calls.length > 20); }
  // without a canvas to keep it on, no bitmap (the caller paints it straight or leaves it)
  assert.equal(relief.reliefSprite('mountain', 60, 0), null);
});

test('a wood is its trees: seeded by the tile, inside the tile, back to front; round a site it leaves the clearing free', () => {
  const hexR = (x, y) => Math.max(Math.abs(y / FLATTEN), Math.abs(y / FLATTEN) / 2 + Math.abs(x) * Math.sqrt(3) / 2);
  let firs = [0, 0, 0], all = [0, 0, 0];
  for (let q = -6; q <= 6; q++) for (let r = -6; r <= 6; r++) for (let v = 1; v <= 3; v++) {
    const w = relief.woodOf(q, r, v);
    assert.deepEqual(w, relief.woodOf(q, r, v), 'the same wood every time');
    assert.ok(w.length >= 18 && w.length <= relief.WOOD.trees, `${q},${r}: ${w.length} trees`);
    for (let i = 1; i < w.length; i++) assert.ok(w[i].y >= w[i - 1].y, 'back to front');
    for (const t of w) {
      assert.ok(hexR(t.x, t.y) <= 1.02, `${q},${r}: a tree at ${t.x.toFixed(2)}, ${t.y.toFixed(2)} stands on its own tile`);
      assert.ok((t.kind === 'fir' || t.kind === 'leaf') && [0, 1, 2].includes(t.variant) && t.s > 0.6 && t.s < 1.2);
    }
    firs[v - 1] += w.filter(t => t.kind === 'fir').length; all[v - 1] += w.length;
    const ring = relief.woodOf(q, r, v, { ring: true });
    assert.ok(ring.length >= 6 && ring.length < w.length);
    for (const t of ring) assert.ok(Math.hypot(t.x, t.y / FLATTEN) >= relief.WOOD.clearing);
  }
  // the three variants are three mixes: a fir wood, a leaf wood, and one between
  const share = firs.map((n, i) => n / all[i]);
  assert.ok(share[0] > 0.7 && share[1] < 0.42 && share[2] > share[1] && share[2] < share[0], share.map(x => x.toFixed(2)).join(' '));
  assert.notDeepEqual(relief.woodOf(1, 2, 1), relief.woodOf(2, 1, 1), 'two tiles, two woods');
  // its floor is laid on the ground: one fill for the shade, one for the trees' shadows
  const g = rec();
  relief.paintWoodFloor(g, 0, 0, RADIUS, relief.woodOf(0, 0, 1));
  assert.ok(g.calls.filter(c => c[0] === 'ellipse').length >= 20);
});

// ------------------------------------------------------------------ no false state at load (UX brief §12.3)
/** A page with the stage whose elements can be made, laid out and painted: every context takes every call. */
function livePage(size) {
  const ctxOf = () => { const calls = {}; const grad = { addColorStop() {} }; const t = { calls, createLinearGradient: () => grad, createRadialGradient: () => grad, measureText: () => ({ width: 10 }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) }; return new Proxy(t, { get: (o, k) => (k in o ? o[k] : (...a) => { calls[k] = (calls[k] ?? 0) + 1; return a; }), set: () => true }); };
  const style = () => { const vars = {}; return { vars, setProperty: (k, v) => { vars[k] = v; } }; };
  const el = (tag) => { const ctx = ctxOf(); return { tag, className: '', dataset: {}, style: style(), kids: [], width: 0, height: 0, ctx, getContext: tag === 'canvas' ? () => ctx : undefined, append(k) { this.kids.push(k); } }; };
  const order = [];
  const stage = el('div'), ground = el('canvas'), dress = el('div');
  dress.querySelector = sel => dress.kids.find(k => `.${k.className}` === sel) ?? null;
  dress.before = k => order.push(k);
  const listeners = {};
  const canvas = { ...el('canvas'), clientWidth: size.width, clientHeight: size.height, getBoundingClientRect: () => ({ left: 0, top: 0, width: size.width, height: size.height }), addEventListener: (n, f) => { listeners[n] = f; },
    ownerDocument: { createElement: el, getElementById: id => ({ 'map-stage': stage, 'map-ground': ground, 'map-dress': dress })[id] ?? null } };
  return { canvas, stage, ground, dress, order, listeners };
}

// (rewritten in wave 4, UX brief §13.4: it pinned a stage of its own for the waiting picture, out of which the land
// was dissolved; for a fifth of a second two pictures of two views lay over one another. The waiting picture is on the
// ground canvas itself now, the stage at the seat's angle, and the opening is one picture from the first frame on.)
test('until the viewer is known the map shows the bare land in its endless surround, on the ground canvas itself at the seat\'s angle; no input reaches it', () => {
  const page = livePage(desk);
  let src = { overviews: new Map(), ringsOpen: 3, own: [], open: { mode: 'play', ready: false, stage: 'none' } };
  const m = new fmap.FrontierMap(page.canvas, { source: () => src });
  assert.equal(page.order.length, 0, 'no second stage is made: one picture, one layer');
  m.draw(0);
  assert.equal(m.opened, undefined, 'nothing is framed: nobody knows who is looking');
  // the picture: the table and the sheet, painted on the ground canvas, shown at the seat's angle under the page's own haze
  assert.ok(page.ground.width > desk.width && page.ground.height > desk.height);
  assert.ok(page.ground.ctx.calls.fillRect >= 1, 'the surround (map/surround.mjs: at least its deep-water stand-in)');
  assert.equal(page.stage.style.vars['--map-tilt'], '26.00deg');
  assert.equal(page.dress.style.vars['--map-haze'], '1.000', 'the far rows of the sheet pale as the board\'s do');
  assert.equal(page.dress.style.vars['--map-dusk'], '1.000', 'the dark of the room above the horizon is there');
  assert.equal(page.dress.style.vars['--map-sheet'], 'none', 'and the haze is cut along no sheet edge: there is none (infinite-map)');
  // painted once: a second frame of the same wait paints nothing more
  const n = page.ground.ctx.calls.fillRect;
  m.draw(16);
  assert.equal(page.ground.ctx.calls.fillRect, n);
  // the sheet is framed whole in the part nothing covers, whatever the world's size
  for (const rings of [1, 3, 6]) {
    m.rings = rings;
    const v = m.waitView(desk, { top: 0, right: 0, bottom: 0, left: 0 }), sh = sheetOf(rings), g = tilt.tiltGeo(desk, 26);
    for (const [x, y] of [[-sh.x, -sh.y], [sh.x, -sh.y], [sh.x, sh.y], [-sh.x, sh.y]]) { const p = g.toBox((x - v.x) * v.zoom + 720, (y - v.y) * v.zoom + 450); assert.ok(p.x > 0 && p.x < 1440 && p.y > 0 && p.y < 900, `${rings} rings: a corner of the sheet at ${p.x.toFixed(0)}, ${p.y.toFixed(0)}`); }
  }
  m.rings = 3;
  // a wheel, a press and a key before the map has opened: nothing moves, and the opening is not called off
  const before = { ...m.view };
  page.listeners.wheel({ preventDefault() {}, deltaY: -300, clientX: 700, clientY: 400 });
  page.listeners.pointerdown({ pointerId: 1, clientX: 700, clientY: 400, timeStamp: 0 });
  page.listeners.keydown({ key: 'ArrowLeft', preventDefault() {} });
  assert.deepEqual(m.view, before);
  assert.equal(m.cam.userMoved, false);
  assert.ok(opening.OPEN_WAIT_MS >= 10000, 'and the world is not shown instead after a few seconds of a slow connection');
  m.destroy();
});

// (rewritten in wave 4, UX brief §13.4: it pinned an opening that held the waiting picture, the camera standing still,
// until the whole first picture was made, and then dissolved one picture into another: two and a half seconds of bare
// sheet for a player with a village, and two layers at once for a fifth of a second.)
test('the opening is a dive: the camera sets off at once over the bare sheet, the picture it flies to is made out of sight, and the land comes out of the paper once it is made and the camera is near', () => {
  const page = livePage(desk);
  let src = { overviews: new Map(), ringsOpen: 3, own: [], open: { mode: 'play', ready: false, stage: 'none' } };
  const m = new fmap.FrontierMap(page.canvas, { source: () => src });
  m.draw(0);
  const waiting = { ...m.waitAt };
  // the record answers: a village. Three pieces of the picture it flies to are still to be made
  src = { overviews: new Map(), ringsOpen: 3, own: [{ ...HOME }], open: { mode: 'play', ready: true, stage: 'final', active: 0 } };
  let pending = 3, shown = 0, made = 0;
  const scene = m.paintScene.bind(m);
  m.paintScene = (ctx, ...a) => { if (ctx === INERT_CTX) made++; else shown++; return { ...scene(ctx, ...a), pending }; };
  m.draw(100);
  assert.ok(m.opened && m.dive && m.openHold, 'the dive is on, its land not yet');
  assert.deepEqual(m.cam.drawn, waiting, 'it begins as the very picture that was waiting: nothing is laid over anything');
  assert.equal(m.cam.moving, true);
  assert.equal(page.stage.style.vars['--map-tilt'], '26.00deg', 'at the seat\'s angle, far above the zoom that angle belongs to');
  assert.deepEqual([made, shown], [1, 0], 'the picture it flies to is being made, into a context that shows nothing');
  m.frame(116); m.frame(132);
  assert.notDeepEqual(m.cam.drawn, waiting, 'and the camera has set off at once');
  assert.equal(shown, 0, 'only the bare sheet is on screen');
  assert.equal(page.dress.style.vars['--map-dusk'], '1.000', 'the dark above the horizon does not blink');
  // the picture is made while the camera is still far above: the land waits until the camera is near
  // (from further up the picture is several times as wide: more ground than the map keeps, none of it prepared)
  pending = 0;
  m.frame(148);
  assert.ok(m.openHold && m.cam.drawn.zoom < m.view.zoom * fmap.DIVE.near);
  let t = 148;
  while (m.openHold && t < 2000) { t += 16; m.frame(t); }
  assert.ok(m.cam.drawn.zoom >= m.view.zoom * fmap.DIVE.near, `near enough: ${m.cam.drawn.zoom.toFixed(3)}`);
  assert.ok(t - 100 < fmap.DIVE.ms * 0.5, `in the first half of the flight (${t - 100} ms)`);
  assert.equal(m.cam.moving, true, 'the camera is still coming down as the land comes');
  assert.equal(shown, 1);
  assert.ok(m.landShown > 0 && m.landShown < 0.5, `the frame that shows the land first shows a little of it: ${m.landShown}`);
  const first = m.landShown;
  // (that frame is the longest of the opening: its length is not taken out of the dissolve. Here it took 300 ms)
  m.frame(t + 300);
  assert.ok(m.landShown > first && m.landShown < 0.5, `the dissolve goes on from the frame after it: ${m.landShown}`);
  m.frame(t + 300 + fmap.DIVE.land * 0.4);
  assert.ok(m.landShown > 0.5 && m.landShown < 1, `half way: ${m.landShown}`);
  m.frame(t + 300 + fmap.DIVE.land);
  assert.equal(m.landShown, 1);
  assert.equal(m.reveal, null);
  for (let u = t + 300 + fmap.DIVE.land + 16; u < 100 + fmap.DIVE.ms + 200; u += 16) m.frame(u);
  assert.equal(m.dive, null, 'the dive is over when the camera has come down');
  assert.equal(page.stage.style.vars['--map-tilt'], '26.00deg');
  assert.equal(page.order.length, 0, 'no second stage at any time');
  m.destroy();
  // a picture that never becomes whole is shown after OPEN_HOLD_MS all the same
  const p2 = livePage(desk);
  const m2 = new fmap.FrontierMap(p2.canvas, { source: () => src });
  const scene2 = m2.paintScene.bind(m2);
  m2.paintScene = (...a) => ({ ...scene2(...a), pending: 1 });
  m2.draw(0);
  assert.ok(m2.openHold);
  for (let u = 16; u < fmap.OPEN_HOLD_MS - 10; u += 16) m2.frame(u);
  assert.ok(m2.openHold, 'the camera has long arrived over bare paper, and waits');
  m2.frame(fmap.OPEN_HOLD_MS + 10);
  assert.equal(m2.openHold, null);
  assert.ok(fmap.OPEN_HOLD_MS <= 2000);
  m2.destroy();
});

test('a square of the cloud sea that is not made yet shows the bank\'s soft body, from the first frame: never bare paper up to a straight edge', async () => {
  const sea = await import('../../permutation-server/web/frontier/map/cloudsea.mjs');
  const { landBox } = await import('../../permutation-server/web/frontier/map/camera.mjs');
  const s = new sea.CloudSea({});
  // what the kept pieces of one other fineness hold of a square
  s.pieces.set('a', { rings: 3, cv: {}, x: 0, y: 0, size: 1024 });
  s.pieces.set('b', { rings: 3, cv: {}, x: 1024, y: 0, size: 256 });
  assert.equal(s.covered(3, 0, 0, 512), true);
  assert.equal(s.covered(3, 512, 512, 512), true);
  assert.equal(s.covered(3, 1024, 0, 512), false, 'a quarter of it: not covered');
  assert.equal(s.covered(4, 0, 0, 512), false, 'another world\'s pieces do not count');
  assert.equal(s.covered(3, 4096, 0, 512), false);
  // the stand-in body: a coarse grid of the field, kept, drawn inside its square only
  let made = 0;
  const was = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { const cv = this; return { createImageData: (w, h) => { made++; return { data: new Uint8ClampedArray(w * h * 4) }; }, putImageData(img) { cv.img = img; } }; } };
  try {
    const sheet = sheetOf(3), land = landBox(3), calls = [];
    const ctx = { save() {}, restore() {}, beginPath() {}, rect(...a) { calls.push(['rect', ...a]); }, clip() { calls.push(['clip']); }, drawImage(cv, ...a) { calls.push(['draw', cv, ...a]); } };
    const size = 512, x = Math.floor((land.x + 120) / size) * size, y = 0;
    assert.equal(s.rough(ctx, 3, x, y, size, sheet), true, 'out at sea: cloud');
    const draw = calls.find(c => c[0] === 'draw'), cv = draw[1], n = sea.ROUGH + 3;
    assert.deepEqual([cv.width, cv.height], [n, n]);
    assert.deepEqual(calls.find(c => c[0] === 'rect'), ['rect', x, y, size, size], 'clipped to its own square');
    assert.ok(draw[2] < x && draw[4] > size, 'the grid reaches past the square: its edge samples are whole');
    const alphas = [...cv.img.data].filter((_, i) => i % 4 === 3);
    assert.ok(Math.max(...alphas) > 150 && alphas.some(a => a > 0 && a < 240), 'a body with depth, not a flat fill');
    assert.equal(made, 1);
    assert.equal(s.rough(ctx, 3, x, y, size, sheet), true);
    assert.equal(made, 1, 'kept: worked out once');
    // deep in the land there is no cloud, and nothing is drawn
    calls.length = 0;
    assert.equal(s.rough(ctx, 3, -256, -256, size, sheet), false);
    assert.equal(calls.length, 0);
    assert.ok(n * n < 400, 'a few hundred samples');
    // a picture's paint says how many squares were shown that way
    assert.equal(new sea.CloudSea({}).paint(null, { box: { x0: 0, y0: 0, x1: 1, y1: 1 } }).rough, 0);
  } finally { globalThis.OffscreenCanvas = was; }
});

// ------------------------------------------------------------------ what a travelling picture costs (UX brief §12.7)
/** A canvas off the page for the kept pictures, while a test runs: every context takes every call and remembers its copies. */
function withCanvases(fn) {
  const was = globalThis.OffscreenCanvas, made = [];
  globalThis.OffscreenCanvas = class {
    constructor(w, h) { this.width = w; this.height = h; this.draws = []; made.push(this); }
    getContext() { const cv = this, grad = { addColorStop() {} }; return this.ctx ??= new Proxy({ canvas: cv, createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => null, measureText: () => ({ width: 10 }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'drawImage') cv.draws.push(a); return a; }), set: () => true }); }
  };
  try { return fn(made); } finally { globalThis.OffscreenCanvas = was; }
}

test('the apron: the still ground of a travelling picture is kept a little larger than the canvas and copied, not painted again', () => {
  withCanvases(() => {
    const m = new fmap.FrontierMap({ clientWidth: 1000, clientHeight: 600 }, { source: () => ({ overviews: new Map(), ringsOpen: 3 }) });
    const W = 1000, H = 600, dpr = 1, size = { width: W, height: H }, A = fmap.APRON;
    const copies = [], ctx = { canvas: { width: W, height: H }, save() {}, restore() {}, setTransform() {}, set imageSmoothingEnabled(v) { this.smooth = v; }, drawImage(...a) { copies.push(a); } };
    let paints = 0, whole = true, last = null;
    const frame = (view, now = 0) => {
      const z = view.zoom, seen = { x0: view.x - W / 2 / z, y0: view.y - H / 2 / z, x1: view.x + W / 2 / z, y1: view.y + H / 2 / z };
      copies.length = 0;
      return m.groundApron(ctx, { view, size, dpr, seen, ringsOpen: 3, now, paint: (g, a) => { paints++; last = a; return { whole }; } });
    };
    // the first travelling frame makes it: the canvas and a margin on every side, about the view
    assert.deepEqual(frame({ x: 0, y: 0, zoom: 1 }), { whole: true });
    assert.equal(paints, 1);
    assert.deepEqual([m.apron.cv.width, m.apron.cv.height], [W + 2 * A.margin, H + 2 * A.margin]);
    assert.deepEqual(last.box, { x0: -500 - A.margin, y0: -300 - A.margin, x1: 500 + A.margin, y1: 300 + A.margin });
    assert.deepEqual(copies[0].slice(1), [A.margin, A.margin, W, H, 0, 0, W, H], 'the canvas\'s own part of it, pixel for pixel');
    // the camera pans: the same picture, moved; nothing is painted
    for (let i = 1; i <= 20; i++) frame({ x: i * 10.3, y: -i * 4.1, zoom: 1 });
    assert.equal(paints, 1, 'twenty frames of a pan: no paint');
    assert.deepEqual(copies[0].slice(1, 3), [A.margin + 206, A.margin - 82], 'on whole pixels (a copy, not a stretch)');
    // out of its margin: made again, laid ahead of the way the camera goes
    frame({ x: 300, y: -120, zoom: 1 });
    assert.equal(paints, 2);
    assert.ok(last.view.x > 300 && last.view.y < -120, `ahead of the camera: ${last.view.x.toFixed(0)}, ${last.view.y.toFixed(0)}`);
    assert.ok(near(last.view.x - 300, A.lead * A.margin) && near(-120 - last.view.y, A.lead * A.margin));
    // the zoom travels a little: the kept picture is stretched; too far: made again
    frame({ x: 300, y: -120, zoom: 1.3 });
    assert.equal(paints, 2);
    assert.ok(near(copies[0][3], W / 1.3) && near(copies[0][4], H / 1.3) && ctx.smooth === true, 'a smaller part of it, stretched over the canvas');
    frame({ x: 300, y: -120, zoom: 1.3 * A.in * 1.01 / 1.3 });
    assert.equal(paints, 3);
    // the camera flies out: one made for a wider view serves the way
    m.apron = null; paints = 0;
    const out = z => { const view = { x: 0, y: 0, zoom: z }, seen = { x0: -W / 2 / z, y0: -H / 2 / z, x1: W / 2 / z, y1: H / 2 / z }; return m.groundApron(ctx, { view, size, dpr, seen, ringsOpen: 3, now: 0, away: true, paint: (g, a) => { paints++; last = a; return { whole: true }; } }); };
    out(1);
    assert.ok(near(last.view.zoom, A.away), 'made at a wider zoom');
    for (const z of [0.95, 0.85, 0.75, 0.65]) out(z);
    assert.equal(paints, 1, 'from 1 down to 0.65: one picture');
    // the data changed: made again
    m.invalidate();
    out(0.65);
    assert.equal(paints, 2);
    // one that could not be whole (a part was still being made) is made again after a while, never on every frame
    m.apron = null; paints = 0; whole = false;
    assert.deepEqual(frame({ x: 0, y: 0, zoom: 1 }, 1000), { whole: false });
    frame({ x: 1, y: 0, zoom: 1 }, 1100);
    assert.equal(paints, 1);
    frame({ x: 2, y: 0, zoom: 1 }, 1000 + A.retry + 1);
    assert.equal(paints, 2);
    // a canvas too large to keep one for: the caller paints the frame whole
    const big = { canvas: { width: 6000, height: 3200 }, save() {}, restore() {}, setTransform() {}, drawImage() {} };
    assert.equal(m.groundApron(big, { view: { x: 0, y: 0, zoom: 1 }, size: { width: 6000, height: 3200 }, dpr: 1, seen: { x0: -3000, y0: -1600, x1: 3000, y1: 1600 }, ringsOpen: 3, now: 0, paint: () => ({ whole: true }) }), null);
    assert.ok((2696 + 2 * A.margin) * (1586 + 2 * A.margin) < A.pixels, 'a desktop\'s ground canvas has one');
    m.destroy();
  });
});

// infinite-map (owner r0ze 2026-12-10): no table, no sheet. The surround (map/surround.mjs) is the same colour at the
// same world position on every screen, kept in square pieces under the cloud sea's pixel budget, and covers the
// whole of any picture, however far out.
test('the surround: its colour is the world position\'s alone; sea past the land, paper under it; it covers every picture', async () => {
  const sur = await import('../../permutation-server/web/frontier/map/surround.mjs');
  const cs = await import('../../permutation-server/web/frontier/map/cloudsea.mjs');
  const land = sheetOf(3).land;
  // deterministic: the same point, the same colour, every time and from a fresh field
  for (const [x, y] of [[0, 0], [land.x + 900, 40], [-123456.5, 98765.25], [3e6, -2e6]]) assert.deepEqual(sur.surroundAt(x, y, 3), sur.surroundAt(x, y, 3), `${x},${y}`);
  assert.deepEqual(sur.surroundAt(0, 0, 3), [...sur.SURROUND.paper], 'the paper under the open land');
  const far = sur.surroundAt(3e6, -2e6, 3);
  // (infinite-zoomout 2026-12-13: uncharted sea — the chart's unseen water, SURROUND.deep wandering a few per cent — not blue)
  const sea = c => c.every((v, i) => Math.abs(v - sur.SURROUND.deep[i]) <= sur.SURROUND.deep[i] * 0.08) && Math.hypot(...c.map((v, i) => v - sur.SURROUND.paper[i])) > 12;
  assert.ok(sea(far), `far out: uncharted sea (${far.map(Math.round)})`);
  // it wanders with the place, but stays water: no two far points need be the same, none is paper
  const tones = new Set();
  for (let i = 0; i < 40; i++) { const c = sur.surroundAt(5e5 + i * 997, -3e5 + i * 613, 3); tones.add(c.map(Math.round).join(',')); assert.ok(sea(c)); }
  assert.ok(tones.size > 10, `${tones.size} tones over 40 points`);
  // the swell's marks are the place's: the same for any square cut of the world, never on the land
  const a = sur.swellMarks(10000, 10000, 2000, 3), b = sur.swellMarks(10000, 10000, 2000, 3);
  assert.deepEqual(a, b);
  assert.ok(a.length > 100);
  assert.equal(sur.swellMarks(-500, -400, 1000, 3).length, 0, 'none on the land');
  // the painter covers the whole picture, even with no pieces made yet (the deep-water stand-in first)
  const calls = [];
  const g = new Proxy({}, { get: (o, k) => (...args) => { calls.push([k, ...args]); return undefined; }, set: () => true });
  const r = new sur.Surround().paint(g, { view: { x: 9e6, y: -9e6, zoom: 0.02 }, size: { width: 1000, height: 600 }, ratio: 2 });
  assert.deepEqual(calls.find(c => c[0] === 'fillRect'), ['fillRect', 0, 0, 2000, 1200]);
  assert.equal(r.pending, 0);
  // pieces kept within the cloud sea's budget
  assert.equal(cs.PIECE, 512);
  assert.ok(cs.SEA_PIXELS_MAX >= cs.SEA_PIXELS);
});

test('the surround is copied from its kept pieces: a pan reuses them, at most SURROUND_BAKES are made a call, the kept pixels stay within SEA_PIXELS_MAX', () => {
  const was = globalThis.OffscreenCanvas;
  let made = 0;
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; made++; } getContext() { return new Proxy({ canvas: this }, { get: (o, k) => (k in o ? o[k] : () => undefined), set: () => true }); } };
  return Promise.all([import('../../permutation-server/web/frontier/map/surround.mjs'), import('../../permutation-server/web/frontier/map/cloudsea.mjs')]).then(([sur, cs]) => {
    try {
      const s = new sur.Surround(), size = { width: 1440, height: 900 }, g = new OffscreenCanvas(2880, 1800).getContext('2d');
      const view = { x: 40000, y: 0, zoom: 0.6 };
      let r = s.paint(g, { view, size, ratio: 2 }), n = 0;
      while (r.pending > 0 && n++ < 20) r = s.paint(g, { view, size, ratio: 2 });
      assert.equal(r.pending, 0, 'all made within a few frames');
      assert.ok(n >= 1, 'not all in one call: SURROUND_BAKES at a time');
      const kept = s.pieces.size, before = made;
      s.paint(g, { view: { ...view, x: view.x + 3 }, size, ratio: 2 });
      assert.equal(made, before, 'a small pan makes no piece');
      assert.equal(s.pieces.size, kept);
      // a long trip out: the kept pixels never grow past the cap
      for (let i = 0; i < 60; i++) { s.paint(g, { view: { x: 40000 + i * 5000, y: i * 3000, zoom: 0.6 }, size, ratio: 2, bakes: 99 }); assert.ok(s.pixels <= cs.SEA_PIXELS_MAX + 512 * 512, `${s.pixels} px kept`); }
    } finally { globalThis.OffscreenCanvas = was; }
  });
});

test('under the world the backdrop is the surround: kept for the view, served while it fits, straight onto the apron (no sheet, no table)', () => {
  withCanvases((made) => {
    const m = new fmap.FrontierMap({ clientWidth: 1000, clientHeight: 600 }, { source: () => ({ overviews: new Map(), ringsOpen: 3 }) });
    const sheet = sheetOf(3), size = { width: 1000, height: 600 };
    const g = new OffscreenCanvas(1000, 600).getContext('2d');
    const at = (x, zoom = 1) => { const view = { x, y: 0, zoom }, seen = { x0: x - 500 / zoom, y0: -300 / zoom, x1: x + 500 / zoom, y1: 300 / zoom }; return { view, size, ratio: 1, seen, ringsOpen: 3 }; };
    const edge = sheet.land.x + 200;   // (the land's edge: not deep in the land, where the paper is one flat fill)
    m.backdrop(g, at(edge));
    let n = 0;
    while (m.under.pending && n++ < 20) m.backdrop(g, at(edge));
    const kept = m.under;
    assert.ok(kept && !kept.pending && kept.cv.width * kept.cv.height <= fmap.BACKDROP_PIXELS * 1.01, 'one picture for the view, inside its budget');
    m.backdrop(g, at(edge + 40));
    assert.equal(m.under, kept, 'a pan inside it: served');
    // the apron keeps its own picture: the surround goes straight onto it, nothing is kept for it here
    const apron = new OffscreenCanvas(1512, 1112).getContext('2d');
    m.backdrop(apron, { ...at(edge + 3000, 0.5), direct: true });
    assert.equal(m.under, kept);
    assert.ok(apron.canvas.draws.length > 0, 'pieces laid onto the apron');
    // far, far out: still a picture of the surround, never a void
    m.backdrop(g, at(5e6, 0.3));
    assert.notEqual(m.under, kept);
    assert.equal(fmap.SHEET_PIXELS, undefined, 'no kept picture of a sheet any more');
    void made;
    m.destroy();
  });
});

test('what lies low on a tile is part of its still ground; a mountain and a wood get plain ground under the code\'s own relief', async () => {
  const { SpriteArt } = await import('../../permutation-server/web/frontier/map/sprites.mjs');
  const { PROVINCE_TILES } = await import('../../permutation-server/web/frontier/fgeo.mjs');
  // a province in ring 2: grass everywhere, but one tile each of wood, mountain, hills, plains and water; a site on tile 7
  const terrain = Array(PROVINCE_TILES).fill(0);
  [[30, 1], [31, 2], [32, 3], [33, 4], [34, 5]].forEach(([i, t]) => { terrain[i] = t; });
  const entry = { p: 2, q: 0, terrain, sites: [7], names: ['Grassland', 'Forest', 'Mountain', 'Hills', 'Plains', 'Water'], rec: null, fog: 'clear', prov: null };
  const art = new SpriteArt();
  art.image = (set, size, name) => ({ set, name });
  const paint = (part) => {
    const draws = [], grad = { addColorStop() {} };
    const g = new Proxy({ createLinearGradient: () => grad, createRadialGradient: () => grad, getTransform: () => null, measureText: () => ({ width: 10 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'drawImage' && a[0]?.set) draws.push(`${a[0].set}/${a[0].name}`); }), set: () => true });
    art.paint(g, [entry], { zoom: 1, part, sea: true });
    return draws;
  };
  const ground = paint('ground'), props = paint('props');
  const v = name => [1, 2, 3].map(n => `${name}_${n}`);
  // the ground: a wood stands on grass, a mountain on hills; neither baked picture with the wood or the mountain painted into it is drawn
  assert.ok(!ground.some(d => d.startsWith('terrain/forest_') || d.startsWith('terrain/mountain_')));
  assert.ok(ground.filter(d => d.startsWith('terrain/hills_')).length === 2, 'the hills tile and the mountain tile');
  // the low props are laid with the ground, one a tile: grass, plains, hills, water (not the site's tile, not the wood, not the mountain)
  const low = ground.filter(d => d.startsWith('props/'));
  assert.equal(low.length, PROVINCE_TILES - 3);
  for (const n of ['grassland', 'plains', 'hills', 'water']) assert.ok(low.some(d => v(n).includes(d.slice(6))), n);
  assert.ok(!low.some(d => d.startsWith('props/forest_') || d.startsWith('props/mountain_')));
  // and what stands is all that the props part still draws: nothing lying low, no baked wood, no baked mountain
  assert.deepEqual(props.filter(d => d.startsWith('props/')), []);
  assert.ok(props.some(d => d.startsWith('holdings/') || d.startsWith('sites_props/')), 'the site keeps its own');
  // from afar the far bitmaps keep their own order (the ground is softened there, what stands is laid sharp over it)
  const far = [], gf = new Proxy({ getTransform: () => null }, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'drawImage' && a[0]?.set) far.push(`${a[0].set}/${a[0].name}`); }), set: () => true });
  art.paint(gf, [entry], { zoom: 0.3, far: 'ground' });
  assert.equal(far.filter(d => d.startsWith('props/')).length, 0);
});

// (rewritten with ⑭'s abolition, owner decision 2026-11-18: it pinned a thinner haze, BELL_HAZE, so the bell's tower
// stood up into the far rows' band before joining. There is no tower: the view before joining keeps the board's haze)
test('before joining the far haze is the board\'s own: no tower stands up into it (⑭ abolished the centre)', () => {
  const page = livePage(desk);
  const src = { overviews: new Map(), ringsOpen: 3, own: [], open: { mode: 'play', ready: true, stage: 'none', frame: {} } };
  const m = new fmap.FrontierMap(page.canvas, { source: () => src });
  m.draw(0);
  assert.equal(page.dress.style.vars['--map-haze'], '1.000');
  for (let t = 16; t < fmap.OPEN_HOLD_MS + fmap.DIVE.ms + 400; t += 16) m.frame(t);
  assert.equal(m.dive, null);
  assert.equal(m.opened.kind, 'frame');
  // the same picture after a person has moved the camera there has the same haze: nothing is thinned for a tower
  const before = [page.dress.style.vars['--map-haze'], page.dress.style.vars['--map-dusk']];
  m.setView({ ...m.opened.view });
  m.draw(5000);
  assert.deepEqual([page.dress.style.vars['--map-haze'], page.dress.style.vars['--map-dusk']], before);
  assert.ok(!('BELL_HAZE' in fmap), 'no bell haze any more');
  m.destroy();
});
