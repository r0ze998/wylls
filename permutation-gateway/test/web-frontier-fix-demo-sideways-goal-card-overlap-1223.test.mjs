// fix-demo-sideways-goal-card-overlap-1223: the demo's goal card keeps clear of the strip of marks, the village/host bar
// and an open sheet on a phone held sideways with the wide layout (812x375, 844x390, 896x414), and on a desktop it stands
// at its place (y 80) where the room above "While you wait" holds its header (1366x768 EN with the village bar up).
//   [W] phonelayout.mjs wideClear — pure, with the boxes measured in the built demo on origin/main 81247e351
//   [F] phonelayout.mjs sideWideFit — on a stub page
//   [G] goalhud.mjs fit() — the calls, and the desktop card's least height (the line pinned, its words worked on numbers)
// Keyless: pure functions, a stub page, the sources. No world, no network, no process, no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../demo/src/phonelayout.mjs';

const GOAL = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
const PHONE_SRC = readFileSync(new URL('../demo/src/phonelayout.mjs', import.meta.url), 'utf8');

// 812x375 EN, the card at its own width; the boxes as the browser measured them
const CARD = { l: 258, t: 104, r: 664 };
const REST = [{ l: 54, t: 213, r: 280, b: 250 }, { l: 42, t: 248, r: 770, b: 363 }];                                  // strip, village bar
const MORE = [{ l: 208, t: 57, r: 506, b: 94 }, { l: 12, t: 92, r: 404, b: 363 }, { l: 460, t: 66, r: 800, b: 363 }];   // strip, bar, the More sheet

test('[W1] at rest the card ends 8 px above the strip of marks (it stood 6 px into it)', () => {
  assert.deepEqual(P.wideClear(CARD, REST, 375), { off: false, w: 0, room: 101 });
  assert.ok(CARD.t + 101 < REST[0].t, 'the foot is above the strip');
  assert.ok(101 < 375 - P.WIDE_CAP_LESS, 'under the stylesheet\'s 115 px, which reached y 219');
});

test('[W2] the bar beside an open sheet covers the card\'s place: the card is away', () => {
  assert.deepEqual(P.wideClear(CARD, MORE, 375), { off: true, w: 0, room: 0 });
});

test('[W3] a sheet alone ends the card 6 px left of it; under WIDE_MIN_W the card is away', () => {
  const sheet = { l: 460, t: 66, r: 800, b: 363 }, strip = { l: 52, t: 301, r: 364, b: 363 };
  assert.deepEqual(P.wideClear(CARD, [sheet, strip], 375), { off: false, w: 196, room: 189 });
  assert.equal(P.wideClear(CARD, [{ ...sheet, l: 443 }, strip], 375).off, true, '179 px left');
  assert.equal(P.wideClear(CARD, [{ ...sheet, l: 444 }, strip], 375).off, false, '180 px left');
  assert.equal(P.WIDE_MIN_W, 180);
});

test('[W4] 896x414 with the bar and More: narrowed beside the sheet, above the strip, the bar under it', () => {
  const boxes = [{ l: 250, t: 190, r: 548, b: 227 }, { l: 12, t: 225, r: 488, b: 402 }, { l: 502, t: 66, r: 884, b: 402 }];
  assert.deepEqual(P.wideClear({ l: 258, t: 104, r: 664 }, boxes, 414), { off: false, w: 238, room: 78 });
});

test('[W5] too little room for the header: away; boxes above the card or beside its columns do not count', () => {
  assert.equal(P.wideClear(CARD, [{ l: 54, t: 150, r: 280, b: 187 }], 375).off, true, '38 px of room');
  assert.equal(P.wideClear(CARD, [{ l: 54, t: 152, r: 280, b: 189 }], 375).off, false, '40 px of room');
  assert.equal(P.WIDE_MIN_H, 40);
  const clear = { off: false, w: 0, room: 263 };
  assert.deepEqual(P.wideClear(CARD, [], 375), clear, 'nothing: the screen\'s foot');
  assert.deepEqual(P.wideClear(CARD, [{ l: 208, t: 57, r: 506, b: 104 }], 375), clear, 'ends at the card\'s top');
  assert.deepEqual(P.wideClear(CARD, [{ l: 680, t: 166, r: 800, b: 300 }, { l: 12, t: 150, r: 258, b: 300 }], 375), clear, 'right and left of it');
});

test('[W6] a narrowed card is measured in its new columns: what stands under the part it gave up does not count', () => {
  const sheet = { l: 460, t: 66, r: 800, b: 363 }, underRight = { l: 470, t: 200, r: 660, b: 240 };
  assert.deepEqual(P.wideClear(CARD, [sheet, underRight], 375), { off: false, w: 196, room: 263 });
});

// ---- sideWideFit on a stub page -------------------------------------------------------------------------------------
const rect = b => ({ left: b.l, top: b.t, right: b.r, bottom: b.b, width: b.r - b.l, height: b.b - b.t });
const classes = (...on) => { const s = new Set(on); return { contains: c => s.has(c), add: c => s.add(c), remove: c => s.delete(c), toggle: (c, f) => (f ? s.add(c) : s.delete(c)), has: c => s.has(c) }; };
const el = (b, extra = {}) => ({ getBoundingClientRect: () => rect(b), getClientRects: () => [1], dataset: {}, style: {}, classList: classes(), ...extra });
function page({ boxes = [], sheet = null, cls = [], maxWidth = '', race = null } = {}) {
  const asked = [];
  const card = el({ ...CARD, b: 219 }, { style: { maxWidth, top: '' }, classList: classes(...cls), children: [], scrollTop: 0, querySelector: q => (race && q === '.dg-race' ? el(race) : null) });
  const panel = sheet ? el(sheet, { dataset: { drawer: 'open' } }) : el({ l: 0, t: 0, r: 0, b: 0 }, { dataset: { drawer: 'closed' } });
  const doc = { body: { classList: classes('dpl-sideways-ok') }, getElementById: id => (id === 'panel' ? panel : null), querySelectorAll: s => { asked.push(s); return s === P.WIDE_CLEAR ? boxes.map(b => el(b)) : []; } };
  return { card, doc, asked };
}
function at812(fn) {
  const had = { mm: globalThis.matchMedia, cs: globalThis.getComputedStyle, ih: globalThis.innerHeight };
  globalThis.matchMedia = q => ({ matches: /min-width: 760px/.test(q) });
  globalThis.getComputedStyle = () => ({ visibility: 'visible', top: '104px' });
  globalThis.innerHeight = 375;
  try { return fn(); } finally { globalThis.matchMedia = had.mm; globalThis.getComputedStyle = had.cs; globalThis.innerHeight = had.ih; }
}

test('[F1] at rest: the room as the max-height, no narrowing; with room to spare the stylesheet\'s cap stays', () => {
  const pg = page({ boxes: REST });
  assert.deepEqual(at812(() => P.sideWideFit(pg.card, pg.doc, '')), { off: false, mh: '101px' });
  assert.equal(pg.card.style.maxWidth, '');
  assert.ok(pg.asked.includes(P.WIDE_CLEAR));
  const free = page({ boxes: [{ l: 149, t: 301, r: 663, b: 363 }] });
  assert.deepEqual(at812(() => P.sideWideFit(free.card, free.doc, '')), { off: false, mh: '' }, '189 px of room, the cap is 115');
});

test('[F2] a card opened by hand keeps sideWideRoom\'s height unless the room is less', () => {
  const pg = page({ boxes: REST });
  assert.deepEqual(at812(() => P.sideWideFit(pg.card, pg.doc, '65px')), { off: false, mh: '65px' });
  assert.deepEqual(at812(() => P.sideWideFit(pg.card, pg.doc, '222px')), { off: false, mh: '101px' });
});

test('[F3] an open sheet counts, a closed one does not; the narrowing is inline and taken off again', () => {
  const sheet = { l: 460, t: 66, r: 800, b: 363 };
  const open = page({ sheet });
  assert.deepEqual(at812(() => P.sideWideFit(open.card, open.doc, '')), { off: false, mh: '115px' }, 'the stylesheet\'s cap in px (the stub card has no rows; in the page: under a whole row of the re-wrapped card)');
  assert.equal(open.card.style.maxWidth, '196px');
  const byHand = page({ sheet });
  assert.deepEqual(at812(() => P.sideWideFit(byHand.card, byHand.doc, '65px')), { off: false, mh: '65px' }, 'opened by hand: its own height');
  const back = page({ maxWidth: '196px' });
  at812(() => P.sideWideFit(back.card, back.doc, ''));
  assert.equal(back.card.style.maxWidth, '', 'the sheet is closed: the card\'s own width');
});

test('[F5] the resting card ends under a whole row: 2 px under the last row that fits the room', () => {
  // rows of the folded card (px from its top edge 104): header 0–30, prize 30–55, the war line 55–78, castles 78–101, science 101–124
  const rows = [[0, 30], [30, 55], [55, 78], [78, 101], [101, 124]].map(([t, b]) => ({ getClientRects: () => [1], getBoundingClientRect: () => rect({ l: 258, r: 664, t: 104 + t, b: 104 + b }), children: [], childNodes: [] }));
  const pg = page({ boxes: REST });
  pg.card.children = rows;
  pg.card.ownerDocument = { defaultView: { getComputedStyle: () => ({ position: 'static', display: 'flex' }) } };
  assert.deepEqual(at812(() => P.sideWideFit(pg.card, pg.doc, '')), { off: false, mh: '80px' }, 'room 101: the castles row would end at 101 > 99, so the card ends under the war line (78 + 2)');
});

test('[F6] the race line is never cut (Q-LP46-1 (a)): the card keeps it whole, or is away when the room cannot hold it', () => {
  const two = page({ boxes: REST, race: { l: 259, t: 134, r: 663, b: 160 } });
  assert.deepEqual(at812(() => P.sideWideFit(two.card, two.doc, '')), { off: false, mh: '101px' }, 'header + a two-line race line = 58 px: fits the 101 px');
  // the host bar with More open: 65 px of room beside the sheet, a race line that ends 80 px down
  const host = [{ l: 208, t: 180, r: 506, b: 217 }, { l: 12, t: 215, r: 404, b: 363 }];
  const tall = page({ boxes: host, sheet: MORE[2], race: { l: 259, t: 134, r: 453, b: 184 } });
  const r = at812(() => P.sideWideFit(tall.card, tall.doc, ''));
  assert.equal(r.off, true, 'need 82 > room 68');
  assert.equal(tall.card.style.maxWidth, '', 'the narrowing is taken off again');
  const fits = page({ boxes: host, sheet: MORE[2], race: { l: 259, t: 134, r: 453, b: 160 } });
  assert.deepEqual(at812(() => P.sideWideFit(fits.card, fits.doc, '')), { off: false, mh: '68px' });
});

test('[F4] no room: away, and a card that was away is measured at its place first', () => {
  const pg = page({ boxes: MORE.slice(0, 2), sheet: MORE[2], cls: ['dg-off'] });
  const r = at812(() => P.sideWideFit(pg.card, pg.doc, ''));
  assert.equal(r.off, true);
  assert.equal(pg.card.classList.has('dg-off'), false, 'fit() puts dg-off back from `off`');
  assert.equal(pg.card.style.maxWidth, '');
});

// ---- goalhud.mjs fit() ----------------------------------------------------------------------------------------------
test('[G1] fit() asks sideWideFit on the sideways wide layout, after the opened card\'s room; `off` sends the card away', () => {
  assert.match(GOAL, /import \{ SIDEWAYS, ROOM_NOTICE, sideWideFit \} from '\.\/phonelayout\.mjs';/);
  assert.match(GOAL, /if \(wideSide\) \{ short = true; mh = [^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*if \(wideSide\) \{ const w = sideWideFit\(card, doc, mh\); mh = w\.mh; met = met \|\| w\.off; \}\n\s*else if \(!narrow\(\) && card\.style\.maxWidth\) card\.style\.maxWidth = '';/);
  assert.match(GOAL, /let met = !!pr && pr\.height > 0/);
  assert.match(GOAL, /card\.classList\.toggle\('dg-off', met\); pickLine\(\); return;/);
});

test('[G2] the obstacles are the strip, the bar and its cards; the map\'s controls stay with the opened card', () => {
  assert.equal(P.WIDE_CLEAR, '#tabs, .hand, .hand-pop');
  assert.match(PHONE_SRC, /\.\.\.\(panel\?\.dataset\?\.drawer === 'open' \? \[panel\] : \[\]\)/);
  assert.match(PHONE_SRC, /querySelectorAll\('\.map-tools > \*, #minimap, \.minimap, #tabs'\)/, 'sideWideRoom as it was');
});

test('[G3] the desktop corner card\'s least height is its header and race line when that is under 72 px', () => {
  const m = GOAL.match(/\n\s*const least = cornerLeast, span = (Math\.max\([^\n]*\));\n/);
  // (the expression is pinned as text and worked here by the same words: no source text is run)
  // (lane6-corner, 2026-12-26: `over` is the card's place, 80 without the row of buttons at the head of the column, 108 under it)
  assert.equal(m?.[1], 'Math.max(least >= 34 ? Math.min(72, least) : 72, Math.floor(floor - 8 - over))');
  const over = 80, span = (least, floor) => Math.max(least >= 34 ? Math.min(72, least) : 72, Math.floor(floor - 8 - over));
  assert.equal(span(44, 149), 61, '1366x768 EN, village bar up: 61 px of room — the card is 80–141, it was 69–141');
  assert.equal(149 - 8 - span(44, 149), 80, 'its top at its place');
  assert.equal(span(44, 168), 80, '1366x768 JA: as before');
  assert.equal(span(44, 300), 212, 'room to spare: as before');
  assert.equal(span(0, 149), 72, 'no header measured (the card away): 72 as before');
  assert.equal(span(20, 149), 72, 'a header under 34 px is not a measure');
  assert.equal(span(90, 149), 72, 'a header and race line over 72 px: 72 as before (the cap then grows to them)');
  assert.equal(span(44, 120), 44, 'less room than the header: the header whole — the card is away then (web-frontier-demo-lane6-next.test.mjs)');
  assert.match(GOAL, /const capPx = Math\.min\(360, span\);/);
});

test('[G4] no player text is added: the stylesheets are untouched by this fix', () => {
  assert.doesNotMatch(PHONE_SRC.slice(PHONE_SRC.indexOf('export const WIDE_MIN_W'), PHONE_SRC.indexOf('export const wideTop')), /wallet|connect|sign-up/i);
  assert.match(PHONE_SRC, /^export function uprightFence\(/m);
});
