// test-gaps-46: deliberate breaks of #446 (fix-landscape-notice, Q-FLN-1 (a), merged 12-04) that no PR-CI test caught
// (reports/test-gaps-46.md). A phone held sideways: with the sheet layout (667x375) a notice stays under the goal card and
// lies over the resting sheet's top, one z above the sheet; with the wide layout (844x390 …) the notice column begins under
// the card and is cut above the screen's foot (or the tabs), scrolling inside. Each assertion names the break [Ln] it catches.
// Not pinned on purpose:
//   - which option Q-FLN-1 picks: every case here is (a) as merged; (b)/(c)/(d) would rewrite this file with the code;
//   - what open PR #484 (fix-loop59) changes on the sheet layout: a column too tall for the room down to the tabs (lifted
//     back over the card on main, cut and scrolled there), the z of a notice that meets both the card and the sheet, and
//     reading the column's height from scrollHeight. Every sheet-layout column here fits under the card, so each case
//     gives the same answer on main and on #484's head;
//   - an upright phone's notice placement (fix-lp59-upright): the only upright case is a column that fits, no cap.
// Keyless: a stub page for phonelayout.mjs (the shape of web-frontier-test-gaps-36-race-side). No world, no network, no
// process, no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../demo/src/phonelayout.mjs';

// ---- a screen: the media queries phonelayout.mjs writes ----------------------------------------------------------------
function matches(q, v) {
  return q.split(' and ').every(part => {
    const [k, x] = part.replace(/[()]/g, '').split(':').map(t => t.trim());
    if (k === 'orientation') return (v.w > v.h ? 'landscape' : 'portrait') === x;
    if (k === 'pointer') return (v.coarse ? 'coarse' : 'fine') === x;
    const n = parseFloat(x);
    return { 'max-height': v.h <= n, 'max-width': v.w <= n, 'min-width': v.w >= n }[k] ?? assert.fail(`unknown ${k}`);
  });
}
const PHONE = (w, h) => ({ w, h, coarse: true });
const SHEET = PHONE(667, 375), WIDE = PHONE(844, 390), UPRIGHT = PHONE(375, 667);
/** Run `fn` on screen `v`: matchMedia, innerHeight, and getComputedStyle reading each stub element's `cs` {zIndex, visibility}. */
function withScreen(v, fn) {
  const had = { mm: globalThis.matchMedia, cs: globalThis.getComputedStyle, ih: globalThis.innerHeight };
  globalThis.matchMedia = q => ({ matches: matches(q, v) });
  globalThis.getComputedStyle = e => ({ visibility: 'visible', zIndex: 'auto', top: '98px', ...(e?.cs ?? {}) });
  globalThis.innerHeight = v.h;
  try { return fn(); } finally { globalThis.matchMedia = had.mm; globalThis.getComputedStyle = had.cs; globalThis.innerHeight = had.ih; }
}

// ---- stub elements and a page --------------------------------------------------------------------------------------------
const rect = b => (b ? { left: b.l, top: b.t, right: b.r, bottom: b.b, width: b.r - b.l, height: b.b - b.t } : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 });
const classes = (...on) => { const s = new Set(on); return { contains: c => s.has(c), add: c => s.add(c), remove: c => s.delete(c), toggle: (c, f) => (f ? s.add(c) : s.delete(c)) }; };
const el = (b, extra = {}) => ({ getBoundingClientRect: () => rect(b), getClientRects: () => (b ? [1] : []), dataset: {}, classList: classes(), cs: {}, ...extra, style: { ...(extra.style ?? {}) } });
const cssStyle = () => { const p = {}; return { getPropertyValue: k => p[k] ?? '', setProperty: (k, v) => { p[k] = v; } }; };
/**
 * A page: `card` box (null: none), `cardClasses`; `feed` box, `n` notices, `scroll` its scrollHeight, `feedStyle`;
 * `panel` box (the resting sheet / drawer, z 22) and `drawer` 'open' | 'closed'; `heads` the drawer's head row / × boxes
 * ({b, hidden, x: the × button, else the .panel-head row}); `tabs` {box, hidden}; `sideways` "Continue sideways anyway" pressed.
 */
function page({ card = null, cardClasses = [], feed, n = 1, scroll, feedStyle = {}, panel = null, drawer = 'closed', heads = [], tabs = null, sideways = true }) {
  const cardEl = el(card, { hidden: false, classList: classes(...cardClasses), cs: { zIndex: '21' }, style: cssStyle() });
  const feedEl = el(feed, { childElementCount: n, firstElementChild: n ? {} : null, scrollHeight: scroll ?? feed.b - feed.t, hasAttribute: () => false, removeAttribute() {}, setAttribute() {}, style: { marginTop: '', zIndex: '', maxHeight: '', overflowY: '', ...feedStyle } });
  const panelEl = panel && el(panel, { dataset: { drawer }, cs: { zIndex: '22' } });
  const headEls = heads.map(h => Object.assign(el({ l: 300, t: h.b - 30, r: 340, b: h.b }, { cs: { visibility: h.hidden ? 'hidden' : 'visible' } }), { sel: h.x ? '#panel [data-act="drawer-close"]' : '#panel .panel-head' }));
  const tabsEl = tabs && el(tabs.box, { cs: { visibility: tabs.hidden ? 'hidden' : 'visible' } });
  const pick = s => {
    const parts = s.split(',').map(x => x.trim()), out = [];
    if (parts.includes('#panel') && panelEl) out.push(panelEl);
    if (parts.includes('#tabs') && tabsEl) out.push(tabsEl);
    out.push(...headEls.filter(h => parts.includes(h.sel)));
    return out;
  };
  const doc = { body: { classList: classes(...(sideways ? ['dpl-sideways-ok'] : [])) }, getElementById: id => ({ feed: feedEl, panel: panelEl })[id] ?? null, querySelectorAll: pick };
  feedEl.ownerDocument = doc;
  return { cardEl, feedEl, doc };
}
// placeNotices needs the phone layout started once (module state; the shipped options, notices 'c').
let startedOnce = false;
function start() {
  if (startedOnce) return;
  const node = () => ({ id: '', style: {}, setAttribute() {}, addEventListener() {}, appendChild() {}, set innerHTML(_) {}, lang: '' });
  const doc = { head: { appendChild() {} }, body: { appendChild() {}, classList: classes() }, documentElement: {}, createElement: node, addEventListener() {}, getElementById: () => null, querySelectorAll: () => [] };
  const MO = globalThis.MutationObserver;
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  try { P.startPhoneLayout(doc); } finally { if (MO) globalThis.MutationObserver = MO; else delete globalThis.MutationObserver; }
  startedOnce = true;
}
const place = (v, pg) => { start(); withScreen(v, () => P.placeNotices(pg.cardEl, pg.doc)); return pg.feedEl.style; };

// 667x375, the sheet layout (fix-landscape-notice's own boxes): the card 98–145 (race line foot 145), the resting sheet
// from 170, the tabs at 316 — inside the sheet, they still count as the foot.
const CARD = { l: 58, t: 98, r: 572, b: 145 }, SHEET_REST = { l: 0, t: 170, r: 667, b: 375 }, TABS_667 = { box: { l: 0, t: 316, r: 667, b: 375 } };
const FEED_667 = { l: 300, t: 108, r: 660, b: 170 }; // one notice, 62 px, at the top right under the top row

test('[L1 L2 L3] sheet layout: the resting sheet is not the foot — the notice stays under the card, z one above the sheet', () => {
  const s = place(SHEET, page({ card: CARD, feed: FEED_667, panel: SHEET_REST, tabs: TABS_667 }));
  // 145 + 6 − 108 = 43: under the race line. With #panel counted as the foot (170) it was lifted back to 0 (over the card)
  assert.equal(s.marginTop, '43px', '[L1] footTop(doc, false) leaves the resting sheet out');
  // 151–213 meets the sheet (170): the sheet's z 22 + 1 — not 22, where DOM order would sink it under the sheet
  assert.equal(s.zIndex, '23', '[L2] one above the sheet');
  // a short notice that ends above the sheet (151–166) needs no z
  const short = place(SHEET, page({ card: CARD, feed: { ...FEED_667, b: 123 }, panel: SHEET_REST, tabs: TABS_667 }));
  assert.equal(short.marginTop, '43px');
  assert.equal(short.zIndex, '', '[L3] z only where it reaches the sheet');
});

test('[L4] sheet layout: a sheet with no box (height 0) is not "met"', () => {
  const s = place(SHEET, page({ card: CARD, feed: FEED_667, panel: { l: 0, t: 170, r: 667, b: 170 }, tabs: TABS_667 }));
  assert.equal(s.marginTop, '43px');
  assert.equal(s.zIndex, '', '[L4] pr.height > 0');
});

test('[L5] sheet layout, no card up: a notice that passes the sheet\'s top stays where it is, over the sheet (not lifted to it)', () => {
  // the card off (dg-off): 108–188 passes 170 — lifted to end at 170 by the old rule; over the sheet now, z 23
  const s = place(SHEET, page({ card: CARD, cardClasses: ['dg-off'], feed: { ...FEED_667, b: 188 }, panel: SHEET_REST, tabs: TABS_667 }));
  assert.equal(s.marginTop, '', '[L5] the sheet rule with the drawer closed even when no card is met');
  assert.equal(s.zIndex, '23', '[L5]');
});

test('[L6 L7 L8 L9] sheet layout, drawer open: under the drawer\'s head row (shown boxes only, .panel-head or ×) where the notice meets the card; else the old rule', () => {
  // the card folded to its header (98–129), the drawer open from 150 with its head row (title, ×) down to 191
  const card = { l: 58, t: 98, r: 572, b: 129 }, drawerBox = { l: 0, t: 150, r: 667, b: 375 };
  const at = (feed, heads) => place(SHEET, page({ card, cardClasses: ['folded'], feed, panel: drawerBox, drawer: 'open', heads, tabs: TABS_667 }));
  // 103–145: under the card it would pass the drawer's top (150), lifted back it meets the card — so it goes under the
  // head row instead: 191 + 6 − 103 = 94, over the drawer's content, z one above the drawer
  const s1 = at({ l: 300, t: 103, r: 660, b: 145 }, [{ b: 191 }, { b: 160, x: true }]);
  assert.equal(s1.marginTop, '94px', '[L6] .panel-head counts, not only ×');
  assert.equal(s1.zIndex, '23', '[L6]');
  // a hidden box of that selector is not the head row
  assert.equal(at({ l: 300, t: 103, r: 660, b: 145 }, [{ b: 191 }, { b: 300, x: true, hidden: true }]).marginTop, '94px', '[L7] shown only');
  // a 10 px notice fits under the card above the drawer (135–145): the drawer-open rule is not taken, no z
  const s = at({ l: 300, t: 103, r: 660, b: 113 }, [{ b: 191 }]);
  assert.equal(s.marginTop, '32px', '[L8] the sheet rule only where the notice meets the card');
  assert.equal(s.zIndex, '', '[L8]');
  // drawer closed: a shown head row does not move the notice (headB only with the drawer open)
  const closed = place(SHEET, page({ card: CARD, feed: FEED_667, panel: SHEET_REST, heads: [{ b: 191 }], tabs: TABS_667 }));
  assert.equal(closed.marginTop, '43px', '[L9] headB is 0 with the drawer closed');
});

test('[L10 L11] sideSheet: only 667x375-class screens, only after "Continue sideways anyway"', () => {
  const d = on => page({ feed: FEED_667, sideways: on }).doc;
  assert.equal(withScreen(SHEET, () => P.sideSheet(d(true))), true);
  assert.equal(withScreen(SHEET, () => P.sideSheet(d(false))), false, '[L10] the upright notice still up');
  assert.equal(withScreen(WIDE, () => P.sideSheet(d(true))), false, '[L11] the wide layout is sideWide\'s');
  assert.equal(withScreen(UPRIGHT, () => P.sideSheet(d(true))), false, '[L11]');
  assert.equal(withScreen({ w: 1440, h: 900, coarse: false }, () => P.sideSheet(d(true))), false, '[L11]');
  // and placeNotices: without "Continue sideways anyway" the sheet rule is not taken (no 43 px, no sheet z)
  const s = place(SHEET, page({ card: CARD, feed: FEED_667, panel: SHEET_REST, tabs: TABS_667, sideways: false }));
  assert.notEqual(s.marginTop, '43px', '[L10]');
  assert.notEqual(s.zIndex, '23', '[L10]');
});

test('[L12] phone branch: a column left cut by the wide layout (rotated) is uncut when it fits', () => {
  for (const [v, pg] of [
    [SHEET, page({ card: CARD, feed: FEED_667, panel: SHEET_REST, tabs: TABS_667, feedStyle: { maxHeight: '151px', overflowY: 'auto' } })],
    [UPRIGHT, page({ feed: { l: 8, t: 300, r: 367, b: 340 }, panel: { l: 0, t: 560, r: 375, b: 667 }, feedStyle: { maxHeight: '151px', overflowY: 'auto' } })],
  ]) {
    const s = place(v, pg);
    assert.equal(s.maxHeight, '', `[L12] ${v.w}x${v.h}`);
    assert.equal(s.overflowY, '', `[L12] ${v.w}x${v.h}`);
  }
});

// 844x390, the wide layout: the card in the map's strip 258–832 × 100–153; the feed at the top right from 64.
const WCARD = { l: 258, t: 100, r: 832, b: 153 };
test('[L13 L14 L15] wide layout: a column too tall is cut at the foot and scrolls inside — also when drawn again already cut', () => {
  // three notices, 300 px: under the card (95 px) and cut at 390 − 8 − 64 − 95 = 223
  const s = place(WIDE, page({ card: WCARD, feed: { l: 484, t: 64, r: 832, b: 364 }, n: 3 }));
  assert.equal(s.marginTop, '95px');
  assert.equal(s.maxHeight, '223px', '[L13] capFeed writes the cut');
  assert.equal(s.overflowY, 'auto', '[L14] and the column scrolls');
  // drawn again: the column's box is now the cut (159–382) but its content still 300 px high (scrollHeight) — stays cut
  const again = place(WIDE, page({ card: WCARD, feed: { l: 484, t: 159, r: 832, b: 382 }, n: 3, scroll: 300, feedStyle: { marginTop: '95px', maxHeight: '223px', overflowY: 'auto' } }));
  assert.equal(again.maxHeight, '223px', '[L15] the whole height from scrollHeight, not the cut box');
  assert.equal(again.overflowY, 'auto', '[L15]');
  // the notices gone down to one that fits: uncut
  const fits = place(WIDE, page({ card: WCARD, feed: { l: 484, t: 64, r: 832, b: 144 }, feedStyle: { maxHeight: '223px', overflowY: 'auto' } }));
  assert.equal(fits.maxHeight, '');
  assert.equal(fits.overflowY, '');
});

test('[L16 L17 L18] wide layout: the cut ends above the tabs only where they are shown and share the feed\'s columns', () => {
  const feed = { l: 484, t: 64, r: 832, b: 364 };
  // the tabs at 316, under the feed: 316 + 2 − 8 − 64 − 95 = 151
  assert.equal(place(WIDE, page({ card: WCARD, feed, n: 3, tabs: { box: { l: 258, t: 316, r: 832, b: 380 } } })).maxHeight, '151px', '[L16] the tabs count');
  // the tabs left of the feed (0–400 vs 484–832): the screen's foot
  assert.equal(place(WIDE, page({ card: WCARD, feed, n: 3, tabs: { box: { l: 0, t: 316, r: 400, b: 380 } } })).maxHeight, '223px', '[L17] other columns');
  // hidden tabs: the screen's foot
  assert.equal(place(WIDE, page({ card: WCARD, feed, n: 3, tabs: { box: { l: 258, t: 316, r: 832, b: 380 }, hidden: true } })).maxHeight, '223px', '[L18] shown only');
});

test('[L19] wide layout: a z left from the sheet layout is cleared', () => {
  assert.equal(place(WIDE, page({ card: WCARD, feed: { l: 484, t: 64, r: 832, b: 144 }, feedStyle: { zIndex: '23' } })).zIndex, '');
});

test('[L20 L21] pure: wideNoticeCap\'s 8 px above the foot; sheetMeets\' 6 px under the card and an empty column', () => {
  // 64 + 95 + 227 = 386: past 390 − 8, cut at 223 (a column 4 px from the screen's edge is cut too)
  assert.equal(P.wideNoticeCap({ t: 64, h: 227 }, 95, 390), 223, '[L20]');
  assert.equal(P.wideNoticeCap({ t: 64, h: 223 }, 95, 390), 0);
  // a column starting 3 px under the card's foot (less than 6) meets it
  assert.equal(P.sheetMeets(148, 20, 98, 145), true, '[L21] b + 6');
  assert.equal(P.sheetMeets(151, 20, 98, 145), false);
  assert.equal(P.sheetMeets(108, 0, 98, 145), false, '[L21] h 0: no column');
});
