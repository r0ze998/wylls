// The walletless demo on a wide screen: a notice is never drawn behind the top bar (lane 6, 2026-12-26).
//
// The notices stand just above the goal card, in the bottom-left corner (corner HUD, owner r0ze 2026-12-18). With the
// village bar and a sheet open that card begins right under the top bar — measured on the built page: y 80 at 1280x800,
// 1366x768 and 1440x900, y 102 at 1920x1080 —, so the notices went on upwards behind the bar and past the screen's top:
// 20-40 % of one could be seen, nothing of a second. The live page has a rule for it (hud/livehud.mjs feedSpot); the demo
// does not load that file, so phonelayout.mjs now says the same: `wideNotices`, used by `placeNotices`.
//
// Keyless: phonelayout.mjs on a stub page (the shape of test-gaps-46-landscape-notice), no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../demo/src/phonelayout.mjs';
import { placeOf } from '../demo/src/nextbtn.mjs';
import { feedSpot, GAP, ONE_NOTICE } from '../../permutation-server/web/frontier/hud/livehud.mjs';

const BAR = 52, W = 348;
const rect = b => ({ left: b.l, top: b.t, right: b.r, bottom: b.b, width: b.r - b.l, height: b.b - b.t });
const classes = (...on) => { const s = new Set(on); return { contains: c => s.has(c), add: c => s.add(c), remove: c => s.delete(c), toggle: (c, f) => (f ? s.add(c) : s.delete(c)) }; };
const box = (b, extra = {}) => ({ getBoundingClientRect: () => rect(b), getClientRects: () => [1], classList: classes(), dataset: {}, hidden: false, ...extra });
/** A wide page: the goal card's top, the notices' heights (newest first), what else stands on it by selector. */
function page({ vw, vh, cardTop, notices, more = {} }) {
  const whole = notices.reduce((a, h) => a + h, 0) + 8 * Math.max(0, notices.length - 1);
  const feed = { children: notices.map(h => box({ l: 12, t: 0, r: 12 + W, b: h })), childElementCount: notices.length, firstElementChild: null, scrollHeight: whole, dataset: {}, style: { top: '', right: '', left: '', bottom: '', marginTop: '', maxHeight: '', overflowY: '', zIndex: '' },
    getClientRects: () => [1], getBoundingClientRect: () => rect({ l: 12, t: cardTop - 8 - whole, r: 12 + W, b: cardTop - 8 }), hasAttribute: () => false, setAttribute() {}, removeAttribute() {} };
  feed.firstElementChild = feed.children[0] ?? null;
  const card = box({ l: 12, t: cardTop, r: 322, b: cardTop + 200 }, { scrollTop: 0, querySelector: () => null, style: { getPropertyValue: () => '', setProperty() {}, removeProperty() {} } });
  const on = { '.topbar': [{ l: 0, t: 0, r: vw, b: BAR }], '.lenses': [{ l: vw - 270, t: vh - 422, r: vw - 12, b: vh - 386 }], '.minimap': [{ l: vw - 188, t: vh - 378, r: vw - 4, b: vh - 194 }], ...more };
  const doc = { defaultView: { innerWidth: vw, innerHeight: vh }, body: { classList: classes(), dataset: {} }, getElementById: id => (id === 'feed' ? feed : null), querySelector: () => null,
    querySelectorAll: sel => sel.split(',').map(s => s.trim()).flatMap(s => (on[s] ?? []).map(b => box(b))) };
  feed.ownerDocument = doc;
  return { doc, feed, card, whole, vw, vh };
}
let started = false;
function place(pg) {
  if (!started) {
    const node = () => ({ id: '', style: {}, setAttribute() {}, addEventListener() {}, appendChild() {}, set innerHTML(_) {}, lang: '' });
    const doc = { head: { appendChild() {} }, body: { appendChild() {}, classList: classes() }, documentElement: {}, createElement: node, addEventListener() {}, getElementById: () => null, querySelectorAll: () => [] };
    const MO = globalThis.MutationObserver; globalThis.MutationObserver = class { observe() {} disconnect() {} };
    try { P.startPhoneLayout(doc); } finally { if (MO) globalThis.MutationObserver = MO; else delete globalThis.MutationObserver; }
    started = true;
  }
  const had = { mm: globalThis.matchMedia, cs: globalThis.getComputedStyle, ih: globalThis.innerHeight };
  globalThis.matchMedia = () => ({ matches: false }); globalThis.getComputedStyle = () => ({ visibility: 'visible', display: 'block', zIndex: '21', position: 'static' }); globalThis.innerHeight = pg.vh;
  try { P.placeNotices(pg.card, pg.doc); } finally { globalThis.matchMedia = had.mm; globalThis.getComputedStyle = had.cs; globalThis.innerHeight = had.ih; }
  // the column's box as the browser would lay it out from what was written
  const s = pg.feed.style, h = Math.min(pg.whole, parseFloat(s.maxHeight) || Infinity);
  const t = s.top !== 'auto' && s.top !== '' ? parseFloat(s.top) : pg.vh - parseFloat(s.bottom) - h;
  const l = s.left !== 'auto' && s.left !== '' ? parseFloat(s.left) : pg.vw - parseFloat(s.right) - W;
  return { l, t, r: l + W, b: t + h, scrolls: s.overflowY === 'auto', first: { t, b: t + pg.feed.children[0].getBoundingClientRect().height } };
}

// (the goal card's top as the built page had it: the village bar and the first village's sheet open)
const FULL = [[1280, 800, 80], [1366, 768, 80], [1440, 900, 80], [1920, 1080, 102]];
test('the village bar and a sheet open: the notice stands whole under the top bar, not behind it', () => {
  for (const [vw, vh, cardTop] of FULL) for (const notices of [[94], [62, 94], [62, 14, 94]]) {
    const at = place(page({ vw, vh, cardTop, notices })), say = `${vw}x${vh}, ${notices.length} notices: ${JSON.stringify(at)}`;
    assert.ok(at.t >= BAR, `under the top bar — ${say}`);
    assert.ok(at.first.b <= at.b, `the first one whole — ${say}`);
    assert.ok(at.b <= vh - 422 - 8, `above the map's keys — ${say}`);
    assert.ok(at.l >= 540, `clear of the bar's corner — ${say}`);
    assert.equal(at.r, vw - 12, `at the right edge — ${say}`);
  }
});

test('room above the card: the notices keep the owner\'s corner, 8 px over the goal card', () => {
  // nothing in hand; a sheet alone; the bar alone (measured: card at y 461, 374, 240 at 1440x900)
  for (const cardTop of [461, 374, 240]) {
    const at = place(page({ vw: 1440, vh: 900, cardTop, notices: [62, 94] }));
    assert.equal(at.l, 12); assert.equal(at.b, cardTop - 8); assert.equal(at.scrolls, false); assert.ok(at.t >= BAR);
  }
});

test('a column taller than the corner scrolls inside there: its top is never behind the bar', () => {
  const at = place(page({ vw: 1440, vh: 900, cardTop: 240, notices: [94, 94, 94] }));
  assert.equal(at.l, 12); assert.equal(at.b, 232); assert.equal(at.scrolls, true);
  assert.ok(at.t >= BAR + 8 && at.first.b <= at.b, JSON.stringify(at));
});

test('the right column begins under what stands across it, and ends above what stands under it', () => {
  const say = { vw: 1440, vh: 900, cardTop: 80, notices: [94, 94, 94] };
  assert.equal(place(page(say)).t, BAR + 12);
  assert.equal(place(page({ ...say, more: { '#mile-banner': [{ l: 300, t: 70, r: 1200, b: 130 }] } })).t, 138, 'under a milestone\'s line that reaches the column');
  assert.equal(place(page({ ...say, more: { '#error-line': [{ l: 300, t: 70, r: 900, b: 130 }] } })).t, BAR + 12, 'a line that ends left of it does not count');
  const room = place(page({ ...say, more: { '#wylls-online.play': [{ l: 1128, t: 170, r: 1428, b: 420 }] } }));
  assert.ok(room.b <= 162 && room.scrolls && room.first.b <= room.b, `an online room's card at the right: one notice above it, the rest by scrolling — ${JSON.stringify(room)}`);
});

test('an empty stack and a hidden card change nothing; no window, no rule', () => {
  const none = page({ vw: 1440, vh: 900, cardTop: 80, notices: [] });
  place({ ...none, feed: { ...none.feed, children: [box({ l: 0, t: 0, r: 1, b: 1 })] } });
  assert.equal(none.feed.style.left, '12px'); assert.equal(none.feed.style.maxHeight, '');
});

test('the live page and the demo decide it alike (feedSpot)', () => {
  for (const cardTop of [80, 102, 140, 141, 148, 160, 240, 374]) for (const need of [62, 72, 94, 180]) {
    const mine = P.wideNotices({ cardTop, under: BAR, first: need, whole: need, keys: 700 }).spot;
    assert.equal(mine, feedSpot(cardTop, 900, BAR, need), `card at ${cardTop}, a notice of ${need}`);
  }
  assert.equal(P.WIDE_NOTICE, ONE_NOTICE); assert.equal(GAP, 8);
  // (only the demo's: with less room at the right than in the corner — a very low window — they stay in the corner)
  assert.equal(P.wideNotices({ cardTop: 110, under: BAR, first: 94, whole: 94, keys: 100 }).spot, 'corner');
});

test('the next-step button stands clear of the map\'s own keys, also when the house key makes the zoom column one key taller', () => {
  // (measured on the built page at 1366x768 after the map was moved: the button at y 508-549 lay on "Nations", y 497-531)
  const R = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
  const keys = R(1098, 497, 1354, 531), size = { w: 179, h: 42 }, at = (tools, avoid) => { const p = placeOf({ tools, hand: null, tabs: R(560, 694, 998, 754) }, 1366, 768, { avoid, size, top: 56 }); return { ...p, top: 768 - p.bottom - size.h, foot: 768 - p.bottom }; };
  const moved = R(1134, 558, 1170, 682), home = R(1134, 600, 1170, 682);
  assert.ok(at(moved, []).top < keys.bottom, 'without the rule it lies on them');
  assert.deepEqual([at(moved, [keys]).foot, at(moved, [keys]).hidden], [keys.top - 8, false], 'with it: 8 px above the row');
  assert.deepEqual(at(home, [keys]), at(home, []), 'at home nothing moves');
  assert.match(readFileSync(new URL('../demo/src/nextbtn.mjs', import.meta.url), 'utf8'), /const AVOID = \[[^\]]*'\.lenses'\];/, 'the page hands the row over');
});

// (the checker's 13 windows of 2026-12-26: where the goal card begins with the village's card up, and with nothing in hand; the row's foot is y 100)
const ROW = { '#hud-tl .search-row > *': [{ l: 12, t: 64, r: 48, b: 100 }, { l: 54, t: 64, r: 230, b: 100 }] };
const TOPS = { '768x1024': [108, 486], '820x1180': [202, 642], '1024x768': [108, 230], '1280x720': [108, 182], '1280x800': [108, 262], '1366x768': [108, 230], '1440x789': [108, 129], '1440x900': [108, 240], '1536x864': [108, 204], '1680x1050': [108, 390],
  '1920x970': [108, 310], '1920x1080': [108, 420], '2560x1440': [462, 780] };
test('no notice stands on "Search the map" and "Start over", and the newest one is whole on the screen: 13 windows', () => {
  for (const [size, tops] of Object.entries(TOPS)) for (const cardTop of tops) for (const notices of [[62], [94], [94, 62], [94, 94, 94]]) {
    const [vw, vh] = size.split('x').map(Number), at = place(page({ vw, vh, cardTop, notices, more: ROW })), say = `${size}, the card at ${cardTop}, notices ${notices}: ${JSON.stringify(at)}`;
    assert.ok(at.t >= (at.l < 230 ? 100 : BAR), `clear of the row and the bar — ${say}`);
    assert.ok(at.first.b <= at.b && at.b <= vh, `the newest whole — ${say}`);
  }
});

test('the goal card away for want of room: the notices do not go to the screen\'s edge with it', () => {
  // (1280x800, "While you wait" up to y 54: goalhud.mjs keeps the corner's gap on the card while it is away)
  const pg = page({ vw: 1280, vh: 800, cardTop: 0, notices: [94, 62], more: ROW });
  pg.card.getClientRects = () => []; pg.card.getBoundingClientRect = () => rect({ l: 0, t: 0, r: 0, b: 0 }); pg.card.classList = classes('dg-off'); pg.card.style.getPropertyValue = k => (k === '--dg-corner-bottom' ? '754px' : '');
  const at = place(pg);
  assert.equal(at.r, 1280 - 12, JSON.stringify(at)); assert.ok(at.t >= BAR && at.first.b <= at.b);
  // … and with room above what stands below, they stand there, in the corner
  const low = page({ vw: 1280, vh: 800, cardTop: 0, notices: [94], more: ROW });
  low.card.getClientRects = () => []; low.card.classList = classes('dg-off'); low.card.style.getPropertyValue = k => (k === '--dg-corner-bottom' ? '500px' : '');
  const b = place(low); assert.deepEqual([b.l, b.b], [12, 300]);
});
