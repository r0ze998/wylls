// fix-sideways-bar-dial-overlap-1223 (reports/fix-sideways-bar-chips-1223.md D-…-1, Q-FSBC-1 (c); reports/
// fix-host-bar-desktop-1400-1223.md D-…-5): a phone held sideways, a village or a host in hand.
//  1. With a sheet open (More) at 812 × 375 in English the bar's buttons took three rows (the bar 271 px of 375) and the
//     strip of five marks that rides 35 px above the bar stood at y 57–94, under the turn dial. The bar was measured
//     against --drawer-w (384 px) while the sheet there is 340 px (uplift.css): 44 px of free map between the two, and
//     the third button of a row 2.5 px short of room. The bar takes the room the sheet really leaves; its buttons are
//     48 px high there; and whatever it holds it is never taller than the room under the dial's bell.
//  2. With no sheet open the strip lay over the last 23 px of "While you wait": the column ends above the strip.
//  3. With a host in hand the one notice under the dial kept 72 px whatever stood under it and lay 7 px over the strip
//     at 812 × 375 (22 px at 800 × 360): hud/livehud.mjs sideCap.
// No browser, no port, no network: the stylesheets' rules, where they stand, and the arithmetic. The browser
// before/after (14 sizes × EN/JA, 196 readings each) is in reports/fix-sideways-bar-dial-overlap-1223.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as LH from '../../permutation-server/web/frontier/hud/livehud.mjs';

const flat = t => t.replace(/\/\*[\s\S]*?\*\//g, '');
const css = flat(readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8'));
const uplift = flat(readFileSync(new URL('../../permutation-server/web/frontier/uplift.css', import.meta.url), 'utf8'));
const livehud = readFileSync(new URL('../../permutation-server/web/frontier/hud/livehud.mjs', import.meta.url), 'utf8');

const OPEN = 'body.dpl-sideways-ok[data-drawer="open"][data-doc=""]';
const SHEET_W = 'min(var(--drawer-w), calc(50vw - var(--dial) / 2 - 2 * var(--edge)))';
const ROOM = `${OPEN} :is(.hand, .hand-pop[data-mode="card"]) { --sheet-w: ${SHEET_W}; left: calc((100% - var(--sheet-w) - var(--edge)) / 2); max-width: calc(100vw - var(--sheet-w) - 3 * var(--edge)); }`;
const SLIM = `${OPEN} .hand .hand-btn { min-height: 48px; }`;
const CAP = `${OPEN} .hand { display: flex; flex-direction: column; max-height: calc(100dvh - var(--strip) - var(--dial) - var(--edge) - 11px); }`;
const FIXED = `${OPEN} .hand > :not(.hand-acts) { flex: none; }`;
const SCROLL = `${OPEN} .hand .hand-acts { flex: 0 1 auto; min-height: 58px; margin: -5px; padding: 5px; overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; }`;
const WAIT = 'body[data-live-wait][data-hand="village"] .rail { bottom: calc(var(--hand-h, 118px) + 2 * var(--edge) + 27px); }';

/** The `@media` conditions around the one place `rule` stands in the stylesheet (outermost first; [] at the top level). */
function mediaOf(rule, sheet = css) {
  const at = sheet.indexOf(rule);
  assert.ok(at > 0 && sheet.indexOf(rule, at + 1) < 0, `once in the stylesheet: ${rule.slice(0, 80)}`);
  const open = [];
  let head = 0;
  for (let i = 0; i < at; i++) {
    if (sheet[i] === '{') { open.push(sheet.slice(head, i).trim()); head = i + 1; } else if (sheet[i] === '}') { open.pop(); head = i + 1; } else if (sheet[i] === ';') head = i + 1;
  }
  return open.filter(h => h.startsWith('@media')).map(h => h.replace(/^@media\s*/, ''));
}
const rootPx = k => Number(css.match(new RegExp(`${k}: (\\d+)px`))[1]);
const STRIP = rootPx('--strip'), DIAL = rootPx('--dial'), EDGE = rootPx('--edge'), DRAWER = rootPx('--drawer-w');
// (the sheet's width on a short screen, and the bar's widest box beside it)
const sheetW = vw => Math.min(DRAWER, vw / 2 - DIAL / 2 - 2 * EDGE);
const barMax = vw => vw - sheetW(vw) - 3 * EDGE;

test('the bar beside an open sheet is measured against the sheet as it is, on a short screen under 900 px', () => {
  assert.deepEqual(mediaOf(ROOM), ['(min-width: 760px) and (max-width: 899px) and (max-height: 480px)']);
  // the same width, word for word, as the sheet's own rule — and that rule's condition holds wherever this one does
  const panel = `.panel { top: calc(var(--strip) + var(--edge)); width: ${SHEET_W}; max-height: calc(100dvh - var(--strip) - 2 * var(--edge)); }`;
  assert.deepEqual(mediaOf(panel, uplift), ['(min-width: 760px) and (max-height: 480px)']);
  // from 900 px the sheet is --drawer-w wide (50vw − 66 ≥ 384) and the older rule is already right
  assert.equal(sheetW(900), DRAWER);
  assert.ok(sheetW(899) < DRAWER);
  // it follows the tablet-width rule it corrects (760–1099 px; the same words stand again for 1100–1399 px, which
  // never meets this one) and is the stronger of the two: the sideways mark's class on top of the same selector
  const older = 'body[data-drawer="open"][data-doc=""] .hand, body[data-drawer="open"][data-doc=""] .hand-pop[data-mode="card"] { left: calc((100% - var(--drawer-w) - var(--edge)) / 2); max-width: calc(100vw - var(--drawer-w) - 3 * var(--edge)); }';
  const first = css.indexOf(older);
  assert.ok(first > 0 && css.indexOf(ROOM) > first, 'after the 760–1099 px rule');
  assert.ok(css.slice(0, first).lastIndexOf('@media (min-width: 760px) and (max-width: 1099px) {') > css.slice(0, first).lastIndexOf('\n}\n'), 'that rule stands in the 760–1099 px block');
});

test('812 × 375: the bar gains the 44 px that stood free, and three English buttons share its second row', () => {
  assert.equal(sheetW(812), 340);
  assert.equal(barMax(812), 436);
  assert.equal(812 - DRAWER - 3 * EDGE, 392, 'before: measured against --drawer-w');
  // the bar's box less its border (1 + 1) and padding (8 + 8); the buttons' own widths as read in the browser there
  // (Form a host 139.4, Harvest 110.3, Promote 114.8; gaps 6 + 6)
  const need = 139.4 + 110.3 + 114.8 + 12;
  assert.ok(need > 392 - 18, 'before: 2.5 px short, the third button went to a third row');
  assert.ok(need <= barMax(812) - 18);
  // the narrowest such screen, 760 px, holds them too; the bar's right edge stays an --edge clear of the sheet
  assert.ok(need <= barMax(760) - 18);
  for (const vw of [760, 780, 800, 812, 844, 896]) assert.equal(EDGE + barMax(vw) + EDGE, vw - EDGE - sheetW(vw), `${vw}: bar | edge | sheet`);
});

test('the bar is never taller than the room under the dial\'s bell less the strip; its buttons scroll inside', () => {
  for (const r of [SLIM, CAP, FIXED, SCROLL]) assert.deepEqual(mediaOf(r), ['(min-width: 760px) and (max-height: 500px)']);
  // only on a phone held sideways (hud/livehud.mjs marks it): a short desktop window keeps its corner sheet, whose bar
  // is lifted above the sheet and is not what this height describes
  assert.match(livehud, /body\.classList\.toggle\('dpl-sideways-ok', side\)/);
  // the strip's top is the bar's top − 35 (the wide-screen rule); the dial's bell ends at --strip + --dial − 25 = 111
  assert.match(css, /body\[data-hand="village"\] \.tabs, body\[data-hand="host"\] \.tabs \{ left: calc\(var\(--hand-l, 50%\) \+ 12px\); bottom: auto; top: calc\(var\(--hand-t, 100%\) - 35px\);/);
  const bell = STRIP + DIAL - 25;
  const capOf = vh => vh - STRIP - DIAL - EDGE - 11;
  for (const vh of [360, 375, 390, 414, 430]) {
    const stripTop = vh - EDGE - capOf(vh) - 35;
    assert.equal(stripTop, bell + 1, `${vh}: the tallest bar leaves the strip under the bell`);
  }
  // two rows of 48 px buttons under a two-row head fit a 360-px screen without scrolling; two rows of 56 px did not
  // (91 px: the bar's border and padding, its two-row head and the gap under it, as read in the browser)
  const bar = rows => btn => 91 + rows * btn + (rows - 1) * 6;
  assert.equal(bar(2)(48), 193);
  assert.ok(bar(2)(48) <= capOf(360));
  assert.ok(bar(2)(56) > capOf(360));
  // at 812 × 375 on main: three rows of 56 → 271 px, the strip at y 57 (the report's reading)
  assert.equal(bar(3)(56), 271);
  assert.equal(375 - EDGE - bar(3)(56) - 35, 57);
  assert.equal(375 - EDGE - bar(2)(48) - 35, 135);
  // the buttons' box keeps what it gives up to scroll: 5 px each way (a pressed button's shadow, the focus ring 3 + 2)
  assert.match(css, /\.hand :focus-visible, \.hand-pop :focus-visible \{ outline: 3px solid var\(--brass-hi\); outline-offset: 2px; \}/);
  // a finger's height stays: 48 ≥ 44, and the least the box shows is one such row (48 + 5 + 5)
  assert.equal(rootPx('--target'), 44);
});

test('"While you wait" ends above the strip of marks beside a village\'s bar on a phone held sideways', () => {
  assert.deepEqual(mediaOf(WAIT), ['(min-width: 760px)']);
  // after the general rule it adds to (the corners stand above the bar's rows)…
  const general = 'body[data-hand="village"] :is(.rail, .minimap, .map-tools), body[data-hand="host"] :is(.rail, .minimap, .map-tools) { bottom: calc(var(--hand-h, 118px) + 2 * var(--edge)); }';
  assert.ok(css.indexOf(general) > 0);
  // …and stronger than it wherever it stands: (0,3,1) against (0,2,1)
  assert.ok(WAIT.startsWith('body[data-live-wait][data-hand="village"] .rail {'));
  // the mark is the live page's sideways one alone (hud/livehud.mjs waitMark: null off such a phone)
  assert.equal(LH.waitMark({ side: false, narrow: false, hand: 'village', fits: true }), null);
  assert.equal(LH.waitMark({ side: true, narrow: true, hand: 'village', fits: true }), null);
  assert.equal(LH.waitMark({ side: true, narrow: false, hand: 'village', fits: true }), 'fit');
  // 812 × 375: the bar is 115 px, the strip's top at 375 − 12 − 115 − 35 = 213; the column's foot now at 209 (236 before)
  assert.equal(375 - EDGE - 115 - 35, 213);
  assert.equal(375 - (115 + 2 * EDGE + 27), 209);
  assert.equal(375 - (115 + 2 * EDGE), 236);
  // …and it still fits there and at 360 px high (60 px or more under the search button's foot + 8: railCap / waitHidden)
  for (const vh of [360, 375]) assert.equal(LH.waitHidden({ side: true, narrow: false, railShown: false, bottom: vh - (115 + 2 * EDGE + 27), under: 100, drawerOpen: false }), false);
});

test('sideCap: the one notice under the dial gives way to what stands under it', () => {
  // room for one notice and the gap, or more: the room less the gap, as before
  assert.equal(LH.sideCap(200), 192);
  assert.equal(LH.sideCap(LH.ONE_NOTICE + LH.GAP), LH.ONE_NOTICE);
  // 844 × 390, a host in hand: the strip's top at 228, the notice's at 148 — it keeps its 72 px (it did)
  assert.equal(LH.sideCap(228 - 148), 72);
  // 812 × 375: 213 − 148 = 65 — it ends on the strip's top (it kept 72 and lay 7 px over the strip)
  assert.equal(LH.sideCap(213 - 148), 65);
  // 800 × 360: 198 − 148 = 50 (22 px over the strip before)
  assert.equal(LH.sideCap(198 - 148), 50);
  // never under a finger's height, never over one notice in a short room, whole pixels
  assert.equal(LH.sideCap(20), LH.SIDE_NOTICE_MIN);
  assert.equal(LH.SIDE_NOTICE_MIN, 44);
  assert.equal(LH.sideCap(79.6), 72);
  assert.equal(LH.sideCap(65.7), 65);
  for (let r = 0; r <= 300; r++) { const c = LH.sideCap(r); assert.ok(c >= LH.SIDE_NOTICE_MIN && (c <= r || r < LH.SIDE_NOTICE_MIN), `room ${r}: cap ${c}`); if (r < LH.ONE_NOTICE + LH.GAP) assert.ok(c <= LH.ONE_NOTICE); }
  // the page's pass uses it for the sideways notice, with the top of the bar, the strip or the dock under it
  assert.match(livehud, /setCap\(feed, sideCap\(Math\.min\(vh - GAP, \.\.\.below\.map\(r => r\.top\)\) - f\.top\)\);/);
  assert.doesNotMatch(livehud, /setCap\(feed, Math\.max\(ONE_NOTICE,/);
});

test('upright phones and wide screens are not in these rules', () => {
  // every new rule stands behind min-width: 760px; the four about an open sheet also behind the sideways mark and a short screen
  for (const r of [ROOM, SLIM, CAP, FIXED, SCROLL, WAIT]) assert.ok(mediaOf(r).every(m => m.includes('(min-width: 760px)')) && mediaOf(r).length === 1);
  for (const r of [ROOM, SLIM, CAP, FIXED, SCROLL]) assert.ok(r.startsWith(OPEN) && /max-height: (480|500)px/.test(mediaOf(r)[0]));
  // the bar's base rules are as they were
  assert.match(css, /^\.hand-acts \{ display: flex; gap: 6px; \}$/m);
  assert.match(css, /^\.hand-btn \{ position: relative; flex: 1 0 auto; display: grid; grid-template-columns: 26px auto; grid-template-rows: auto auto; align-content: center; justify-content: start; column-gap: 8px; row-gap: 1px; min-width: 104px; max-width: 230px; min-height: 56px; padding: 4px 12px 4px 10px;$/m);
});
