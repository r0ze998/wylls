// fix-host-bar-desktop-overlap-1223 (reports/fix-sideways-bar-chips-1223.md D-…-2, reports/fix-notice-band-lag-1222.md
// D-…-5): two wide-screen layout faults of the live page.
//   1. A host in hand (pressed from a chip of the village bar) under 1400 px: the column on the left is not hidden as it
//      is under a village's bar, and two rules each stood one piece above the other — the column above the bar's rows
//      (`--hand-h`), the bar above the column's height (`--corner-rail`). The bar stood at the top of the column (1024 ×
//      768: y 112–227, its strip of marks at 77–114), over the search button's corner and the head of "While you wait".
//      With a sheet open the lifted bar lay over the panel's body (310–425 over 135–424).
//   2. The notices' column was capped wherever the room ended: at 1024 × 768 with the bar up the third notice showed 75
//      of its 103 px, its last line a 3 px strip.
// No browser, no port, no network: the stylesheet's rules, where they stand and what they outrank; the arithmetic of the
// corner at the three reported sizes; `wholeCap`; and a fake page through `fitLive`. The browser before/after is in
// reports/fix-host-bar-desktop-overlap-1223.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as LH from '../../permutation-server/web/frontier/hud/livehud.mjs';
import * as LINES from '../../permutation-server/web/frontier/hud/phonelines.mjs';

const flat = t => t.replace(/\/\*[\s\S]*?\*\//g, '');
const css = flat(readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8'));
const lh = readFileSync(new URL('../../permutation-server/web/frontier/hud/livehud.mjs', import.meta.url), 'utf8');

const BAR = 'body:not(.dpl-sideways-ok)[data-hand="host"] .hand { bottom: var(--edge); }';
const COLUMN = 'body:not(.dpl-sideways-ok)[data-hand="host"] .rail { bottom: calc(var(--hand-h, 118px) + 2 * var(--edge) + 34px); }';
const SHEET = 'body:not(.dpl-sideways-ok)[data-hand="host"][data-drawer="open"]:not([data-doc="wide"]):not([data-doc="stage"]) .rail { visibility: hidden; }';
const CORNER_BAR = 'body:not(.dpl-sideways-ok) .hand {';
const LIFTED_BAR = 'body:not(.dpl-sideways-ok)[data-drawer="open"]:not([data-doc="wide"]):not([data-doc="stage"]) .hand {';
const CORNERS_UP = 'body[data-hand="village"] :is(.rail, .minimap, .map-tools), body[data-hand="host"] :is(.rail, .minimap, .map-tools) { bottom: calc(var(--hand-h, 118px) + 2 * var(--edge)); }';

/** The `@media` conditions around the one place `rule` stands in the stylesheet (outermost first; [] at the top level). */
function mediaOf(rule) {
  const at = css.indexOf(rule);
  assert.ok(at > 0 && css.indexOf(rule, at + 1) < 0, `once in the stylesheet: ${rule.slice(0, 70)}`);
  const open = [];
  let head = 0;
  for (let i = 0; i < at; i++) {
    if (css[i] === '{') { open.push(css.slice(head, i).trim()); head = i + 1; } else if (css[i] === '}') { open.pop(); head = i + 1; } else if (css[i] === ';') head = i + 1;
  }
  return open.filter(h => h.startsWith('@media')).map(h => h.replace(/^@media\s*/, ''));
}
/** A selector's weight as [ids, classes + attributes + pseudo-classes, types]; `:not()`, `:is()` and `:has()` count what is inside them. */
function weight(sel) {
  const s = sel.replace(/:(not|has|is)\(/g, ' ').replace(/\)/g, ' ');
  const ids = (s.match(/#[\w-]+/g) ?? []).length, mid = (s.match(/\.[\w-]+|\[[^\]]*\]/g) ?? []).length;
  const types = (s.replace(/#[\w-]+|\.[\w-]+|\[[^\]]*\]/g, ' ').match(/\b[a-z][\w-]*\b/g) ?? []).length;
  return [ids, mid, types];
}
const outranks = (a, b) => { const x = weight(a), y = weight(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const selOf = rule => rule.slice(0, rule.indexOf('{')).trim();

test('a host in hand: the bar keeps the corner, the column stands above it (every width from 760 px since Q-FHBD-1 (a))', () => {
  const NARROW = ['(min-width: 760px) and (max-width: 1399px)'];
  // (fix-host-bar-desktop-1400-1223: the two rules stood in the 760–1399 px block; the owner's Q-FHBD-1 (a) made them
  //  the rule at every width of the corner HUD — test/web-frontier-fix-host-bar-desktop-1400-1223.test.mjs)
  assert.deepEqual(mediaOf(BAR), ['(min-width: 760px)']);
  assert.deepEqual(mediaOf(COLUMN), ['(min-width: 760px)']);
  // under 1400 px the corners (the column, the minimap, the map's keys) also stand above the bar's rows
  assert.deepEqual(mediaOf(CORNERS_UP), NARROW);
  // the corner HUD's own rule — the bar `--corner-rail` above the foot — is the weaker one for a host…
  assert.match(css, /body:not\(\.dpl-sideways-ok\) \.hand \{\s*left: var\(--edge\); translate: none;\s*bottom: calc\(var\(--edge\) \+ var\(--corner-rail, 0px\) \+ 8px\);/);
  assert.deepEqual(mediaOf(CORNER_BAR), ['(min-width: 760px)']);
  assert.ok(outranks(selOf(BAR), selOf(CORNER_BAR)), 'the host\'s rule outranks the corner HUD\'s, wherever each stands');
  // …and an open sheet still lifts the bar above itself
  assert.ok(outranks(selOf(LIFTED_BAR), selOf(BAR)), 'the lifted bar (a sheet open in the corner) outranks the host\'s rule');
  // the column's foot clears the strip of marks on the bar's corner too (34 px, as from 1100 px before)
  // (`:is()` weighs as its heaviest branch: one class)
  assert.ok(css.includes(CORNERS_UP));
  assert.ok(outranks(selOf(COLUMN), 'body[data-hand="host"] .rail'));
  assert.ok(css.includes('body:is([data-hand="village"], [data-hand="host"]) .rail { bottom: calc(var(--hand-h, 118px) + 2 * var(--edge) + 34px); }'), 'the same length as the rule for 1100–1399 px');
  // a phone held sideways keeps its own layout (the rules name the corner HUD's body), and a village's bar is as it was
  for (const r of [BAR, COLUMN, SHEET]) { assert.ok(r.startsWith('body:not(.dpl-sideways-ok)[data-hand="host"]')); assert.ok(!r.includes('village')); }
});

test('the corner at the reported sizes: the bar and its strip stand under the column, the column under the search button', () => {
  const edge = Number(/:root \{[^}]*--edge: (\d+)px;/.exec(css)[1]);
  assert.equal(edge, 12);
  // measured on main (reports/fix-host-bar-desktop-overlap-1223.md): the host's bar is 115 px high, its strip of marks
  // stands 35 px above the bar's top, the search button's foot is at y 100, the column is 521 px of content at 1024 × 768
  const HAND = 115, STRIP = 35, UNDER = 100;
  for (const [w, h, railH, before] of [[1024, 768, 521, [112, 227]], [1280, 800, 519, [146, 261]], [1366, 768, 487, [146, 261]]]) {
    // before: bottom = edge + --corner-rail + 8 (the column's height as livehud measured it)
    const top0 = h - (edge + railH + 8) - HAND;
    assert.deepEqual([top0, top0 + HAND], before, `${w} × ${h}: the bar stood at y ${before.join('–')}`);
    // after: the bar at the foot; the column's foot 34 px above the bar's top, clear of the strip
    const barTop = h - edge - HAND, stripTop = barTop - STRIP, railFoot = h - (HAND + 2 * edge + 34);
    assert.ok(railFoot <= stripTop, `${w} × ${h}: the column's foot (${railFoot}) is above the strip (${stripTop})`);
    // the column starts under the search button (hud/livehud.mjs railCap: it scrolls inside when its content is taller)
    const cap = LH.railCap(railH + 34, railFoot, UNDER);
    assert.ok(railFoot - (cap || railH + 34) >= UNDER + LH.GAP, `${w} × ${h}: the column's top is under the search button`);
  }
});

test('a host in hand and a sheet open in the corner: the column steps back, at every width from 760 px', () => {
  assert.deepEqual(mediaOf(SHEET), ['(min-width: 760px)']);
  // the same conditions as the rule that lifts the bar above the sheet, and as the village's ("While you wait" alone:
  // the rest of the column is already hidden under a village's bar)
  assert.equal(selOf(SHEET), selOf(LIFTED_BAR).replace('[data-drawer="open"]', '[data-hand="host"][data-drawer="open"]').replace(/ \.hand$/, ' .rail'));
  assert.ok(css.includes('body:not(.dpl-sideways-ok)[data-hand="village"][data-drawer="open"]:not([data-doc="wide"]):not([data-doc="stage"]) .rail .waitp { visibility: hidden; }'));
  // nothing in the column is made visible again under a host (the village's "stays" rule names the village)
  assert.ok(!/\[data-hand="host"\][^{}]*\.rail[^{}]*\{[^}]*visibility: visible/.test(css));
});

test('wholeCap: the notices\' cap is brought up to the foot of the last notice that stands whole', () => {
  // 1024 × 768, the village bar up (EN): notices of 82 / 102 / 103 px, 8 px apart, a room of 275 px
  assert.equal(LH.wholeCap(275, [82, 192, 303]), 192, 'the third (75 of 103 px shown) waits under the cap');
  // 1440 × 900, the corner (EN): a room of 220 px
  assert.equal(LH.wholeCap(220, [82, 192, 303]), 192);
  // all whole: the cap is the room's, as before (the column is no shorter than it has to be either way)
  assert.equal(LH.wholeCap(337, [82, 192, 303]), 337);
  assert.equal(LH.wholeCap(303, [82, 192, 303]), 303);
  // not even the first whole: one notice, cut, that scrolls inside — as before (a phone held sideways: 107 of 123 px)
  assert.equal(LH.wholeCap(107, [123]), 107);
  assert.equal(LH.wholeCap(72, [102, 212]), 72);
  // no notice: as given; a foot at half a pixel never cuts into the notice
  assert.equal(LH.wholeCap(220, []), 220);
  assert.equal(LH.wholeCap(200, [81.5, 191.5, 300]), 192);
  // every cap livehud writes goes through it
  assert.match(lh, /const setCap = \(feed, cap0\) => \{\n  if \(!feed\) return;\n  const cap = cap0 === null \? null : wholeCap\(cap0, noticeEnds\(feed\)\);/);
  assert.equal((lh.match(/feed\.style\.maxHeight = /g) ?? []).length, 2, 'the cap is written in setCap alone (set and cleared)');
});

test('a fake page: three notices in a room that ends inside the third', () => {
  const style = () => { const m = new Map(); return { getPropertyValue: k => m.get(k) ?? '', setProperty: (k, v) => m.set(k, v), removeProperty: k => m.delete(k), maxHeight: '', overflowY: '' }; };
  const el = (r, extra = {}) => ({ hidden: false, style: style(), dataset: {}, scrollHeight: r.height, getClientRects: () => [r], getBoundingClientRect: () => r, ...extra });
  const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
  // 1024 × 768 as measured with the village bar up: the bar 12–532 × 571–748, its strip, "While you wait" above it; the
  // map's keys start at y 399 in the right column; the notices' column at 664–1012 from y 64
  const sb = el(box(12, 64, 36, 36));
  const rail = el(box(12, 108, 288, 459));
  const waitp = el(box(12, 108, 288, 316));
  const hand = el(box(12, 571, 520, 177));
  const tabs = el(box(24, 536, 190, 37));
  const keys = el(box(683, 399, 329, 168));
  const notice = (top, h) => ({ ...el(box(664, 64 + top, 348, h)), offsetTop: top, offsetHeight: h });
  const feed = el(box(664, 64, 348, 303), { scrollHeight: 303, children: [notice(0, 82), notice(90, 102), notice(200, 103)] });
  rail.children = [waitp]; rail.querySelector = () => waitp;
  const root = { style: style() };
  const doc = {
    defaultView: { innerWidth: 1024, innerHeight: 768, matchMedia: q => ({ matches: false, media: q }) },
    body: { classList: { toggle() {}, contains: () => false }, dataset: { hand: 'village', drawer: 'closed' } },
    documentElement: root,
    getElementById: id => ({ rail, 'search-btn': sb, feed, panel: { dataset: { drawer: 'closed' } } })[id] ?? null,
    querySelectorAll: sel => (sel.startsWith('#rail') ? [rail, waitp, hand, tabs] : sel.startsWith('.lenses') ? [keys] : []),
  };
  assert.equal(LINES.SIDEWAYS.length > 0, true);
  const gcs = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1', getPropertyValue: () => '' });
  try {
    LH.fitLive(doc);
    // no room for one notice above the corner stack: the right column, from under the top bar down to the map's keys
    assert.equal(feed.dataset.liveSpot, 'top');
    assert.equal(feed.style.top, '64px');
    // the room is 399 − 8 − 64 = 327 px here; the third notice ends at 303: all whole, the room's cap
    assert.equal(feed.style.maxHeight, '327px');
    // the keys 52 px higher (the village bar's two rows): the room ends inside the third notice — the cap is the second's foot
    keys.getBoundingClientRect = () => box(683, 347, 329, 168); keys.getClientRects = () => [box(683, 347, 329, 168)];
    LH.fitLive(doc);
    assert.equal(feed.style.maxHeight, '192px', 'not 275 px, which showed 75 of the third notice\'s 103 px');
    assert.equal(feed.style.overflowY, 'auto', 'the third is reached by scrolling the column');
    // the second notice leaves: the two left stand whole in the same room
    feed.children = [notice(0, 82), notice(90, 103)]; feed.scrollHeight = 193;
    LH.fitLive(doc);
    assert.equal(feed.style.maxHeight, '275px');
  } finally { globalThis.getComputedStyle = gcs; }
});
