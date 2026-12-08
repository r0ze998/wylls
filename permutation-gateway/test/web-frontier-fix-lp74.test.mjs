// fix-lp74 — loop-play74's path-effect breaks (owner r0ze 2026-12-07 23:41 path-effects mandate, Q-LP74-1..6 ★), visual only.
// Key-free, no browser (the browser half: demo/fix-lp74-check.mjs). Each part fails on main 9b1429613.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NO_GO, noGoRects } from '../../permutation-server/web/frontier/hud/insets.mjs';
import { EFFECTS, labelOff, labelBlocked } from '../../permutation-server/web/frontier/fx/effects.mjs';
import { siteInSight, stageBanner, createEconomyFx, STAGE_SUB, STAGE_BANNER_SECS, WORDS } from '../demo/src/economyfx.mjs';
import { councilHold, councilResult, COUNCIL_WAIT_MS, markerFold } from '../demo/src/goalhud.mjs';
import { bringMarker, playPlan, freeRoom } from '../demo/src/pathexplore.mjs';
import { mapShows } from '../demo/src/loadcover.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { project } from '../../permutation-server/web/map.mjs';

const src = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const fakeEl = () => {
  const vars = {};
  return { vars, hidden: false, dataset: {}, className: '', textContent: '', offsetWidth: 40, offsetHeight: 20, style: { setProperty: (k, v) => { vars[k] = v; }, removeProperty: k => { delete vars[k]; } }, append() {}, replaceChildren() {} };
};
const fakeDoc = { createElement: () => fakeEl() };
const rect = (x, y, w, h) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y });

test('Q-LP74-1: the goal card and the council banner are pieces of the HUD the effects keep their words off', () => {
  assert.ok(NO_GO.some(([id, sel]) => id === 'demo-goal' && sel === '#demo-goal'));
  assert.ok(NO_GO.some(([id, sel]) => id === 'demo-council' && sel === '#demo-council'));
  // noGoRects lists the card where it stands (390 x 844, folded under the top bar)
  const els = { '#demo-goal': { hidden: false, getBoundingClientRect: () => rect(8, 150, 310, 40), dataset: {} } };
  const doc = { querySelector: sel => els[sel] ?? null, querySelectorAll: () => [], defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible', position: 'absolute' }) } };
  assert.deepEqual(noGoRects(doc).find(r => r.id === 'demo-goal'), { id: 'demo-goal', x: 8, y: 150, width: 310, height: 40 });
});

test('Q-LP74-1: a word whose tile is off the map on screen (or under a band) is not shown — never stuck at the edge', () => {
  const stage = { left: 0, top: 0, width: 390, height: 844 };
  const free = { bounds: rect(0, 60, 390, 500), covered: false, place: (x, y) => ({ x: Math.max(0, x), y }) };
  assert.equal(labelOff({ stage, free }, { x: 200, y: 300 }), false);
  assert.equal(labelOff({ stage, free }, { x: -400, y: 300 }), true, 'off the screen to the left');
  assert.equal(labelOff({ stage, free }, { x: 200, y: 700 }), true, 'under the sheet');
  assert.equal(labelOff({ stage, free: { ...free, covered: true } }, { x: 200, y: 300 }), true, 'a sheet at full height');
  // no free place near it (moved off the card it meets a kept place and comes back): not shown either
  const card = rect(12, 112, 310, 286), tagR = rect(55, 64, 285, 34);
  const stuck = { ...free, bounds: rect(0, 52, 1440, 700), boxes: [card], kept: [tagR], place: (x, y) => ({ x, y: 120 }) };
  assert.equal(labelBlocked({ free: stuck }, { x: 132, y: 260 }, 0, { w: 60, h: 34 }), true);
  assert.equal(labelBlocked({ free: { ...stuck, place: (x, y) => ({ x: 600, y }) } }, { x: 132, y: 260 }, 0, { w: 60, h: 34 }), false, 'moved to a free place');
  // the effect itself: hidden, opacity 0, and not placed at x 0
  const fx = EFFECTS.label({ x: 0, y: 0, text: '+9%' }, { mode: 'full' });
  const el = fx.dom.make(fakeDoc);
  const s = { t: 0.3, stage, free, anchor: () => ({ x: -400, y: 300 }) };
  fx.dom.update(el, s);
  assert.equal(el.hidden, true);
  assert.equal(el.vars['--fx-o'], '0.000');
  assert.equal(el.vars['--fx-x'], undefined, 'never moved onto the edge');
  // in sight: shown and placed
  fx.dom.update(el, { ...s, anchor: () => ({ x: 200, y: 300 }) });
  assert.equal(el.hidden, false);
  assert.ok(el.vars['--fx-x']);
});

test('Q-LP74-2: the player\'s stage becomes a short banner when its site is not in sight', () => {
  const at = { p: 1, q: 0, tile: 5 };
  const h = tileHex(at.p, at.q, at.tile), w = project(h.q, h.r);
  const mapAt = (x, y) => ({ project: (wx, wy) => (wx === w.x && wy === w.y ? { x, y } : { x: -1, y: -1 }) });
  const canvas = { id: 'frontier-map', closest: () => null };
  const card = { id: 'demo-goal', closest: sel => (sel.includes('#demo-castles') ? null : null) };
  const docOf = top => ({ elementFromPoint: () => top });
  const view = { innerWidth: 390, innerHeight: 844 };
  assert.equal(siteInSight(docOf(canvas), mapAt(200, 400), at, view), true);
  assert.equal(siteInSight(docOf(card), mapAt(200, 400), at, view), false, 'under the goal card');
  assert.equal(siteInSight(docOf(canvas), mapAt(-50, 400), at, view), false, 'off the screen');
  assert.equal(siteInSight(null, mapAt(-50, 400), at, view), true, 'no page: the caption, as before');
  // the banner: the stage words, the share, path-marked, after the turn's banner
  const played = [];
  const fx = { play: (n, a) => played.push([n, a]) };
  stageBanner(fx, { nation: 2, to: 'scaffold' }, { economy: { sites: [{ nation: 2, share: 0.34 }] } }, WORDS.en);
  assert.equal(played.length, 1);
  assert.equal(played[0][0], 'banner');
  assert.equal(played[0][1].title, 'Scaffolding up');
  assert.equal(played[0][1].path, true);
  assert.equal(played[0][1].dur, STAGE_BANNER_SECS);
  assert.equal(STAGE_SUB.en(34), 'Your great work · 34%');
  assert.equal(STAGE_SUB.ja(34), '自国の大建造物 34%');
  // through the controller: a site off the map → the banner; the tag is still asked for (it stands when it can)
  const g0 = { turn: 10, player: 2, economy: { sites: [{ nation: 2, p: 1, q: 0, tile: 5, share: 0.2 }], caravans: [] } };
  const g1 = { turn: 11, player: 2, economy: { sites: [{ nation: 2, p: 1, q: 0, tile: 5, share: 0.34 }], caravans: [], log: [] } };
  // (the page's viewport: the controller reads the window's size)
  globalThis.innerWidth = 390; globalThis.innerHeight = 844;
  for (const [x, want] of [[-50, 1], [200, 0]]) {
    const asked = [];
    const eco = createEconomyFx({ fx: { play: (n, a) => asked.push([n, a]), map: mapAt(x, 400) }, motion: () => 'full', doc: { ...docOf(canvas), getElementById: () => ({}) }, onBus: null, timer: () => {} });
    eco.step(g0); eco.step(g1);
    assert.equal(asked.filter(([n, a]) => n === 'banner' && (a.title === WORDS.en.stage.scaffold || a.title === WORDS.ja.stage.scaffold) && a.path === true).length, want, `site at x ${x}`);
  }
  delete globalThis.innerWidth; delete globalThis.innerHeight;
});

test('Q-LP74-3: the result waits for the council banner (≤ 7.5 s), only for a council result seen happen', () => {
  const since = 1000;
  const live = { since, live: true };
  assert.equal(councilHold(live, null, since + 100), true, 'no banner yet: wait');
  assert.equal(councilHold(live, null, since + COUNCIL_WAIT_MS), false, 'never longer than 7.5 s');
  assert.ok(COUNCIL_WAIT_MS <= 7500);
  assert.equal(councilHold(live, { at: since + 2000, until: since + 4900 }, since + 3000), true, 'while the banner stands');
  assert.equal(councilHold(live, { at: since + 2000, until: since + 4900 }, since + 5000), false, 'after it');
  assert.equal(councilHold(live, { at: since - 1500, until: since + 1400 }, since + 1500), false, 'a banner just before the result counts');
  assert.equal(councilHold({ since, live: false }, null, since + 100), false, 'after a reload, or not the council: at once');
  assert.equal(councilResult({ paths: [{ path: 'diplomacy', nations: [0] }] }), true);
  assert.equal(councilResult({ paths: [{ path: 'science', nations: [0] }] }), false);
  assert.equal(councilResult({ nations: [0] }), false);
  // the wiring: the page asks before it shows the result; diplomacyfx tells the bus when it asks for the banner
  const gh = src('../demo/src/goalhud.mjs'), dip = src('../demo/src/diplomacyfx.mjs');
  assert.match(gh, /const dipWait = councilHolding\(m\);\n\s+if \(m\.result && dismissed !== m\.result\.bell && !doc\.getElementById\('demo-result'\) && !eco\.holding\(\) && !dipWait\) \{/);
  assert.match(gh, /busOn\('council-banner'/);
  assert.match(dip, /fx\.play\?\.\('banner', args\); busEmit\('council-banner', \{ ms:/);
});

test('Q-LP74-4: path banners are marked and run the full width in one line on a short landscape screen', () => {
  const b = EFFECTS.banner({ title: 'World council', sub: 'your nation chosen (2/2)', path: true }, { mode: 'full' });
  assert.equal(b.dom.make(fakeDoc).dataset.path, 'true');
  assert.equal(EFFECTS.banner({ title: 'Turn 43' }, { mode: 'full' }).dom.make(fakeDoc).dataset.path, undefined);
  const css = src('../../permutation-server/web/frontier/fx/fx.css');
  const m = css.match(/@media \(max-height: 500px\) and \(orientation: landscape\) \{([\s\S]*?)\n\}/);
  assert.ok(m, 'the short-landscape block');
  assert.match(m[1], /\.fx-banner\[data-path="true"\] \{ left: 8px; width: calc\(100vw - 16px\);/);
  assert.match(m[1], /white-space: nowrap/);
  // every path marks its banners
  assert.match(src('../demo/src/pathexplore.mjs'), /x\.play === 'banner' \? \{ \.\.\.x\.args, path: true \}/);
  assert.match(src('../demo/src/pathfx-science.mjs'), /name === 'banner' \? \{ \.\.\.args, path: true \}/);
  assert.match(src('../demo/src/economyfx.mjs'), /fx\.play\('banner', \{ \.\.\.b\.args, delay, path: true \}\)/);
  const played = [];
  playPlan({ play: (n, a) => { played.push([n, a]); return [1]; } }, [{ play: 'banner', args: { title: 'x' } }, { play: 'tag', args: { text: 'y' } }]);
  assert.equal(played[0][1].path, true); assert.equal(played[1][1].path, undefined);
});

test('Q-LP74-5: the card folds after a sealed marker march (phone); the marker is brought into view at "planted"', () => {
  const before = { host: '1', at: 5 };
  assert.equal(markerFold({ was: before }, { host: '2', at: 9 }, true), true, 'a new departure');
  assert.equal(markerFold({ was: before }, before, true), false, 'put away unsealed');
  assert.equal(markerFold({ was: null }, { host: '2', at: 9 }, false), false, 'not on a wide screen');
  // in sight: what the page shows at the standard's middle is the map (through the load cover)
  const canvas = { id: 'frontier-map', closest: () => null }, sheet = { id: 'panel', closest: () => null }, cover = { id: 'demo-cover', closest: () => null };
  assert.equal(mapShows({ elementFromPoint: () => canvas }, 10, 10), true);
  assert.equal(mapShows({ elementFromPoint: () => sheet }, 10, 10), false);
  assert.equal(mapShows({ elementFromPoint: () => cover, elementsFromPoint: () => [cover, canvas] }, 10, 10), true, 'through the load cover');
  assert.match(src('../demo/src/pathexplore.mjs'), /if \(m\.kind === 'planted' && m\.own\) bringMarker\(marker\);/);
  // the free part: under the card and the notices, above the hand bar / sheet / dock; none left → null
  const els = { '#topbar': rect(0, 0, 390, 52), '#demo-goal': rect(8, 150, 310, 94), '#feed > *': rect(8, 251, 374, 62), 'nav.tabs': rect(0, 785, 390, 59), '#hand': rect(0, 623, 390, 163) };
  const pageDoc = (boxes, top = sheet, composing = false) => ({ body: {}, getElementById: id => (id === 'mc-title' && composing ? {} : null), querySelector: sel => (sel.includes('demo-marker') ? { getBoundingClientRect: () => rect(180, 380, 40, 55) } : null),
    querySelectorAll: sel => sel.split(', ').flatMap(k => (boxes[k] ? [{ getBoundingClientRect: () => boxes[k] }] : [])), elementFromPoint: () => top });
  const phoneView = { innerWidth: 390, innerHeight: 844, getComputedStyle: () => ({ position: 'static' }) };
  assert.deepEqual(freeRoom(pageDoc(els), phoneView), { x: 195, y: (313 + 623) / 2 + 20 });
  assert.equal(freeRoom(pageDoc({ ...els, '#hand': rect(0, 330, 390, 456) }), phoneView), null, 'no free part left');
  // the pan: the marker lands on the free middle, zoom kept (a map whose screen is the world shifted by the view)
  const at = { p: 3, q: 1, tile: 9 }, h = tileHex(3, 1, 9), w = project(h.q, h.r), moves = [];
  const map = { cam: { view: { x: w.x + 1000, y: w.y + 300, zoom: 1.2 } }, unproject(x, y) { const v = this.cam.view; return { x: v.x + x - 195, y: v.y + y - 422 }; }, setView: (v, o) => moves.push([v, o]) };
  assert.equal(bringMarker(at, pageDoc(els), phoneView, map), true);
  assert.equal(moves.length, 1);
  assert.equal(moves[0][1].ms, 700); assert.equal(moves[0][0].zoom, 1.2, 'the zoom stays');
  const room = freeRoom(pageDoc(els), phoneView), landed = { x: w.x - moves[0][0].x + 195, y: w.y - moves[0][0].y + 422 };
  assert.ok(Math.abs(landed.x - room.x) < 1e-6 && Math.abs(landed.y - room.y) < 1e-6, 'the marker stands on the free middle');
  assert.equal(bringMarker(at, pageDoc(els, canvas), phoneView, map), false, 'in sight: the camera stays');
  assert.equal(bringMarker(at, pageDoc(els, sheet, true), phoneView, map), false, 'never while a march is composed');
  assert.equal(bringMarker(at, pageDoc({ ...els, '#hand': rect(0, 330, 390, 456) }), phoneView, map), false, 'nowhere to bring it');
  assert.equal(moves.length, 1);
});

test('Q-LP74-6: the notices step aside (see-through, no taps) while the More sheet is open on a phone or sideways', () => {
  const css = src('../../permutation-server/web/frontier/frontier.css');
  const m = css.match(/@media \(max-width: 759px\), \(max-height: 500px\) \{\n  body\[data-drawer="open"\]\[data-kind="more"\] #feed > \* \{ opacity: 0; pointer-events: none; \}\n  body\[data-drawer="open"\]\[data-kind="more"\] #feed > \* \* \{ pointer-events: none; \}\n\}/);
  assert.ok(m, 'the rule');
  // the page marks the body with the drawer's state and kind (app.mjs applyDrawer)
  assert.match(src('../../permutation-server/web/frontier/app.mjs'), /for \(const el of \[panel, body\]\) \{\n\s+if \(!el\?\.dataset\) continue;\n\s+if \(el\.dataset\.drawer !== state\) el\.dataset\.drawer = state;\n\s+if \(\(el\.dataset\.kind \?\? ''\) !== kind\) el\.dataset\.kind = kind;/);
});
