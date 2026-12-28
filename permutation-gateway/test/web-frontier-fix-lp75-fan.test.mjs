// fix-lp75 — loop-play75 LP75-1, owner question Q-LP75-1 ★(a) (awaiting r0ze's answer; draft PR):
//   desktop 1440x900: the bar's Build fan (seven building cards round the village) stood over the demo's goal card and the
//   "While you wait" panel down the map's left side — its fit test (app.mjs placeHandPop) did not count that column.
//   Now hud/fanroom.mjs measures the free map with the column, and before the fan opens the camera pans (zoom kept) so
//   the village stands where the whole arc fits (as fix-lp74 pans for the marker: map.unproject + setView).
// The browser check is evidence/fix-lp75 (1440x900 EN/JA).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const room = () => import('../../permutation-server/web/frontier/hud/fanroom.mjs');
// app.mjs's FAN (the arc's size), copied: the test reads it from the source to stay in step
const FAN = (() => {
  const m = src('../../permutation-server/web/frontier/app.mjs').match(/export const FAN = Object\.freeze\(\{ from: (-?\d+), to: (-?\d+), rx: (\d+), ry: (\d+), tok: \{ w: (\d+), h: (\d+) \}, head: (\d+) \}\);/);
  assert.ok(m, 'app.mjs FAN');
  const [, from, to, rx, ry, w, h, head] = m.map(Number);
  return { from, to, rx, ry, tok: { w, h }, head };
})();

// ------------------------------------------------------------------ a fake 1440x900 page as loop-play75 shot 143
const box = (top, bottom, left, right) => ({ top, bottom, left, right, width: right - left, height: bottom - top });
function page({ goal = box(112, 381, 12, 322), wait = box(392, 758, 12, 300), drawer = true, w = 1440, h = 900, sampleTag = box(66, 98, 54, 337) } = {}) {
  const el = (r, extra = {}) => ({ hidden: false, dataset: {}, getBoundingClientRect: () => r, ...extra });
  const ids = {
    'frontier-map': el(box(0, h, 0, w)), topbar: el(box(0, 58, 0, w)),
    panel: el(box(66, h - 12, 1044, w - 12), { dataset: { drawer: drawer ? 'open' : 'closed' } }),
    hand: el(box(775, 890, 318, 976)), 'hand-pop': el(box(0, h, 0, w), { dataset: { mode: 'fan', pop: 'build' } }),
    'demo-goal': goal && el(goal),
  };
  const pill = el(box(3, 100, 678, 762)), dock = el(box(0, 0, 0, 0), { hidden: true }), tag = el(sampleTag);
  const all = { '#demo-goal': goal ? [ids['demo-goal']] : [], '#rail .waitp': wait ? [el(wait)] : [], '#sample-tag': [tag] };
  return {
    defaultView: { innerWidth: w, innerHeight: h, getComputedStyle: () => ({ display: 'block', visibility: 'visible', position: 'fixed' }) },
    getElementById: id => ids[id] ?? null,
    querySelector: s => (s === 'nav.tabs' ? dock : s === '#bell-pill' ? pill : s === '#topbar' ? ids.topbar : s === '#sample-tag' ? tag : null),
    querySelectorAll: s => all[s] ?? [],
  };
}

test('LP75-1: the free map for the fan counts the goal card and the wait panel down the left side, the dial, the drawer and the bar', async () => {
  const { fanRoom } = await room();
  assert.deepEqual(fanRoom(page()), { left: 322, top: 100, right: 1044, bottom: 775 });
  // the goal card folded away and no wait panel: only the map's edge
  assert.deepEqual(fanRoom(page({ goal: null, wait: null })), { left: 0, top: 100, right: 1044, bottom: 775 });
  // the drawer closed: the map's right edge
  assert.equal(fanRoom(page({ drawer: false })).right, 1440);
  // a piece on the right half (a goal card moved over) is not a left column
  assert.equal(fanRoom(page({ goal: box(112, 381, 800, 1000), wait: null })).left, 0);
  // the demo's tag is a row under the top bar, not a column: its English width (to x 337) does not narrow the room
  // (the browser check at 1440x900 EN: counted as a column, it left 707 px beside the drawer, under the arc's 716)
  assert.equal(fanRoom(page({ sampleTag: box(66, 98, 54, 337) })).left, 322);
  assert.equal(fanRoom(page({ sampleTag: box(66, 120, 54, 337) })).top, 120, 'a taller tag lowers the top');
});

test('a drawer in the left corner (the corner HUD, 2026-12-18) counts for the fan and for the card above the bar: both keep right of it', async () => {
  const { fanRoom, cardRoom } = await room(), ins = { top: 58, right: 0, bottom: 232, left: 532 };   // hud/insets.mjs at 1440x900: "More" open, the village in hand
  assert.deepEqual(fanRoom(page({ wait: null }), ins), { left: 532, top: 100, right: 1440, bottom: 668 });
  assert.deepEqual(cardRoom(page({ wait: null }), { top: 427, bottom: 668 }, {}, ins), { left: 532, right: 1440 });
});

test('LP75-1: the village where loop-play75 had it (x 500) does not fit any more; the spot does, and the pan keeps the zoom', async () => {
  const { fanRoom, fanFits, fanSpot, panToSpot } = await room();
  const r = fanRoom(page());
  const at = { x: 500, y: 400 };
  // the old test (12 px from the window's left edge, no column) said it fits: the arc's left cards on the goal card
  assert.ok(at.x - FAN.rx - FAN.tok.w / 2 > 12, 'the old fit test passed here');
  assert.equal(fanFits(at, r, FAN), false, 'the column is counted');
  const spot = fanSpot(r, FAN);
  assert.deepEqual(spot, { x: 683, y: 496 });
  assert.equal(fanFits(spot, r, FAN), true);
  assert.equal(fanFits(spot, r, FAN, 108), true, 'with the full-queue line under the village too');
  // too narrow for the arc (a 1280 window with the drawer): no spot, the fan stays the card above the bar
  assert.equal(fanSpot({ left: 322, top: 100, right: 900, bottom: 775 }, FAN), null);
  // the pan: by the world distance between the village and what the spot shows at the camera's destination
  const calls = [];
  const map = { cam: { view: { x: 1000, y: 2000, zoom: 1.5 } }, unproject: (cx, cy, o) => (calls.push(['unproject', o]), { x: 1000 + (cx - 720) / 1.5, y: 2000 + (cy - 450) / 1.5 }), setView: (v, o) => calls.push(['setView', v, o]) };
  const village = { x: 1000 + (500 - 720) / 1.5, y: 2000 + (400 - 450) / 1.5 };
  assert.equal(panToSpot(map, village, spot, 450), true);
  assert.deepEqual(calls[0], ['unproject', { logical: true }]);
  const [, v, o] = calls[1];
  assert.equal(v.zoom, 1.5, 'zoom kept');
  assert.ok(Math.abs((v.x - 1000) * 1.5 - (500 - 683)) < 1e-9 && Math.abs((v.y - 2000) * 1.5 - (400 - 496)) < 1e-9, 'the village lands on the spot');
  assert.deepEqual(o, { auto: true, ms: 450, kind: 'fly' });
  assert.equal(panToSpot({}, village, spot), false, 'no map: nothing');
});

test('LP75-1: app.mjs pans once per opening, decides on where the camera is going, and still falls back to the card', () => {
  const app = src('../../permutation-server/web/frontier/app.mjs');
  // (fix-vpr604 imports cardRoom / cardSpan from the same file: the Build card beside the wait panel, Q-VPR604-2 (a))
  assert.match(app, /import \{ fanRoom, fanFits, fanSpot, panToSpot, cardRoom, cardSpan \} from '\.\/hud\/fanroom\.mjs';/);
  assert.match(app, /let fits = fanFits\(mapRef\.project\(c\.x, c\.y, \{ logical: true \}\), room, FAN, foot\);/);
  assert.match(app, /if \(!fits && fanPanned !== key\) \{\n      const spot = fanSpot\(room, FAN, foot\);\n      if \(spot && panToSpot\(mapRef, c, spot, calm\(\) \? 0 : 450\)\) \{ fanPanned = key;/);
  // the old window-edge test is gone (it let the arc over the left column)
  assert.doesNotMatch(app, /const fits = at\.x - FAN\.rx - FAN\.tok\.w \/ 2 > 12/);
  // phones and the zoomed-out map keep the card; the map's draw re-places a standing fan while the camera moves
  assert.match(app, /if \(model\.pop === 'build' && !FS\.buildPick && !phone\(\) && mapRef && FS\.view\.lod === 'tile'\) \{/);
  assert.match(app, /if \(handPopEl && !handPopEl\.hidden && handPopEl\.dataset\.mode === 'fan'\) placeHandPop\(\);/);
});

// (verify-pr604) Effects off, the More drawer open, a fan card → the tile pick (the drawer closes) → Esc: the pan was made
// for the map without the drawer, the drawer came back over the arc and the fan fell to the card above the bar with the
// village 170 px aside (main: the fan was back). The free map is now part of "already panned for".
test('LP75-1 (verify-pr604): a changed free map (a drawer back, a resized window) is panned for again; the same free map is not (a drag stays)', () => {
  const app = src('../../permutation-server/web/frontier/app.mjs');
  assert.match(app, /const room = fanRoom\(\), foot = handPopEl\.querySelector\('\.fan-full'\) \? 108 : 92, key = `\$\{model\.key\}\|\$\{h\.p\},\$\{h\.q\},\$\{h\.tile\}\|\$\{room \? \[room\.left, room\.top, room\.right, room\.bottom\]\.map\(Math\.round\)\.join\(','\) : ''\}`;/);
  // the same rule, replayed: the key of an opening with the drawer closed differs from the one with it open
  const key = r => `v|1,2,3|${r ? [r.left, r.top, r.right, r.bottom].map(Math.round).join(',') : ''}`;
  assert.notEqual(key({ left: 322, top: 100, right: 1440, bottom: 711 }), key({ left: 322, top: 100, right: 1044, bottom: 711 }));
  assert.equal(key({ left: 322, top: 100, right: 1044.2, bottom: 711 }), key({ left: 322.1, top: 100, right: 1044, bottom: 711 }), 'sub-pixel layout noise is not a new free map');
});
