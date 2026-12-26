// fix-goal-card-wide-cut-1223 (follow-up to #864, reports/fix-phone-goal-card-cut-1222.md §6): the open goal card ended in
// the middle of a row or a line on a phone held sideways and on a desktop too — 844x390: the "Great Work 0%" row;
// 667x375: "Castles 0/3"; 1280x800 / 1024x768 / 1366x768: the first rule's paragraph. #864 snapped the upright phone's cap
// only (snapCard in placeNotices, `dpl-snap`). The same ending now stands wherever the card is capped:
//   - snapWide (phonelayout.mjs), called by placeNotices: under a wide screen's max-height (goalhud.mjs fit()'s: the
//     desktop's; a sideways phone with the wide layout) and under the sideways sheet layout's `--dpl-cap`, the card ends
//     under a WHOLE line — `--dpl-fit`, which stands over both caps and never exceeds them;
//   - the strip is #864's, under a class of its own (`dpl-more`; `dpl-fin` at the card's end) — `dpl-snap` stays the
//     upright phone's, as web-frontier-fix-phone-goal-card-cut.test.mjs pins it;
//   - never taller than the cap it was given, never under the header and the race line.
// The real page is measured by the run's evidence script (reports/fix-goal-card-wide-cut-1223.md); this file holds the rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../demo/src/phonelayout.mjs';
import { stripSheetNotes } from '../demo/src/buildtrim.mjs';

const SRC = readFileSync(new URL('../demo/src/phonelayout.mjs', import.meta.url), 'utf8');
const GOAL = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');

// ---- a stand-in card: boxes in px from the card's top edge (the card at `top` on screen) ----
function classes(...init) {
  const s = new Set(init);
  return { contains: c => s.has(c), add: (...c) => c.forEach(x => s.add(x)), remove: (...c) => c.forEach(x => s.delete(x)),
    toggle(c, on = !s.has(c)) { if (on) s.add(c); else s.delete(c); return on; }, list: () => [...s].sort().join(' ') };
}
function style() {
  const m = new Map();
  return { maxHeight: '', getPropertyValue: k => m.get(k) ?? '', setProperty: (k, v) => { m.set(k, v); }, removeProperty: k => { m.delete(k); } };
}
/** `rows`: [{t, b, lines?, pos?, display?, cls?}] — a block with `lines` is a paragraph (text), one without is a row (whole or not at all). */
function makeCard(rows, { top = 100, cls = [] } = {}) {
  const view = { getComputedStyle: e => ({ position: e.pos ?? 'static', display: e.display ?? 'block' }), innerHeight: 800 };
  const doc = { defaultView: view, body: { classList: classes() },
    createRange: () => { let of = null; return { selectNodeContents(e) { of = e; }, getClientRects: () => (of.lines ?? []).map(l => ({ top: l.t + top - card.scrollTop, bottom: l.b + top - card.scrollTop })) }; } };
  const kids = rows.map(r => ({ ...r, children: [], childNodes: r.lines ? [{ nodeType: 3, nodeValue: 'x' }] : [],
    getClientRects: () => [1], getBoundingClientRect: () => ({ top: r.t + top - (r.pos === 'sticky' ? 0 : card.scrollTop), bottom: r.b + top - (r.pos === 'sticky' ? 0 : card.scrollTop) }) }));
  const listeners = [];
  const content = Math.max(...rows.map(r => r.b)) + 2;
  const card = { classList: classes(...cls), style: style(), ownerDocument: doc, children: kids, scrollTop: 0, listeners,
    cap: () => parseFloat(card.style.getPropertyValue('--dpl-fit') || card.style.getPropertyValue('--dpl-cap') || card.style.maxHeight) || 1e6,
    get clientHeight() { return Math.min(card.cap(), card.scrollHeight) - 2; },
    // (the strip is part of the content while it stands)
    get scrollHeight() { return Math.max(content + (card.classList.contains('dpl-more') || card.classList.contains('dpl-snap') ? P.MORE_STRIP : 0), 0); },
    querySelector: sel => kids.find(k => sel === (k.cls ?? '')) ?? null,
    getBoundingClientRect: () => ({ top }), addEventListener: (ev, fn) => listeners.push([ev, fn]) };
  return { card, doc };
}
// the card of the 1280x800 report: a sticky header (0–40) and race line (40–62), four one-line rows, then the first
// rule's paragraph (lines of 21 px, inline boxes 17 px), and a long tail
const ROWS = () => [
  { t: 0, b: 40, pos: 'sticky', cls: 'header' }, { t: 40, b: 62, pos: 'sticky', cls: '.dg-race' },
  { t: 66, b: 101 }, { t: 103, b: 215.5 }, { t: 219.5, b: 246.5 }, { t: 246.5, b: 295.5, display: 'flex' },
  { t: 302.5, b: 386.5, lines: [0, 1, 2, 3].map(i => ({ t: 305.5 + 21 * i, b: 322.5 + 21 * i })) },
  { t: 392.5, b: 2600 },
];
/** The media of a screen: `q` → whether it matches. */
const screen = (kind, f) => {
  const on = { desktop: [], sideWide: [P.SIDEWAYS, P.SIDE_WIDE], sideSheet: [P.SIDEWAYS, P.SIDE_SHEET, '(max-width: 759px)'], upright: ['(max-width: 759px)'] }[kind];
  const was = globalThis.matchMedia;
  globalThis.matchMedia = q => ({ matches: on.includes(q) });
  try { return f(); } finally { if (was) globalThis.matchMedia = was; else delete globalThis.matchMedia; }
};
/** The lowest line or row that ends above `limit` in ROWS, and whether `limit` cuts one. */
const cutAt = (rows, y) => rows.filter(r => !r.pos).flatMap(r => r.lines ?? [r]).some(r => r.t < y - 0.5 && r.b > y + 0.5);

/** One pass: goalhud.mjs fit() sets its max-height (`mh`, '' : none), then placeNotices → snapWide. → the height that stands. */
const pass = (card, doc, mh) => { if (mh !== undefined) card.style.maxHeight = mh; P.snapWide(card, doc); return card.style.getPropertyValue('--dpl-fit'); };

test('a desktop: the open card ends under a whole line of its max-height, with the strip; the same at every pass', () => screen('desktop', () => {
  const { card, doc } = makeCard(ROWS());
  // main: 360 px — its inner edge (359) inside the paragraph's line 3 (347.5–364.5)
  assert.ok(cutAt(ROWS(), 359), 'the report\'s cut: 360 px ends inside a line');
  assert.equal(pass(card, doc, '360px'), '341px', 'under line 1 (322.5): 323 + 1 + the 16-px strip + 1');
  assert.equal(card.classList.list(), 'dpl-fit dpl-more', 'the strip\'s class — not dpl-snap, the upright phone\'s; not dpl-fin at the top');
  assert.ok(!cutAt(ROWS(), P.snapLimit(341)), 'nothing is cut at the strip\'s top');
  assert.equal(card.style.maxHeight, '360px', 'fit()\'s max-height is read, not written');
  // the next passes answer the same — the strip is not counted as content, the cap is still fit()'s
  for (let i = 0; i < 3; i++) assert.equal(pass(card, doc, '360px'), '341px', `pass ${i + 2}`);
  assert.equal(card.listeners.filter(l => l[0] === 'scroll').length, 1, 'one scroll listener, however many passes');
  // the room changes (the rail grew): the new cap is snapped in the same pass
  assert.equal(pass(card, doc, '300px'), '265px', '300 px would cut the rulers\' row (246.5–295.5): under the row above it (246.5), 247 + 18');
  assert.equal(pass(card, doc, '330px'), '314px', 'under the rulers\' row (295.5): 296 + 18');
  // every cap: never taller than it, never under the race line, a whole line above the strip
  for (let cap = 70; cap <= 700; cap += 3) {
    const c = makeCard(ROWS());
    const v = parseFloat(pass(c.card, c.doc, `${cap}px`)) || cap;
    assert.ok(v <= cap, `never taller than the cap (${cap}: ${v})`);
    assert.ok(v >= Math.min(cap, 64), `never under the header and the race line (${cap}: ${v})`);
    assert.equal(c.card.classList.contains('dpl-fit'), v < cap, `cap ${cap}: dpl-fit with --dpl-fit only`);
    if (c.card.classList.contains('dpl-more')) assert.ok(!cutAt(ROWS(), P.snapLimit(v)), `cap ${cap}: no line cut at the strip's top (${v})`);
    else assert.ok(!cutAt(ROWS(), v - 1) || v === cap, `cap ${cap}: no strip — the card ends under a whole box (${v})`);
  }
}));

test('a card that fits, a folded card, no cap: as they were — no strip, nothing set', () => screen('desktop', () => {
  const short = makeCard([{ t: 0, b: 40, pos: 'sticky', cls: 'header' }, { t: 44, b: 120 }]);
  assert.equal(pass(short.card, short.doc, '360px'), '');
  assert.equal(short.card.classList.list(), '');
  const folded = makeCard(ROWS(), { cls: ['folded', 'dpl-more', 'dpl-fin', 'dpl-fit'] });
  folded.card.style.setProperty('--dpl-fit', '341px');
  assert.equal(pass(folded.card, folded.doc, '360px'), '');
  assert.equal(folded.card.classList.list(), 'folded', 'a folded card loses the strip\'s classes');
  // (a desktop card opened by hand from its squeezed state has no max-height of fit()'s: the stylesheet's — left alone)
  const none = makeCard(ROWS(), { cls: ['dpl-more', 'dpl-fit'] });
  none.card.style.setProperty('--dpl-fit', '341px');
  assert.equal(pass(none.card, none.doc, ''), '');
  assert.equal(none.card.classList.list(), '');
  // a stand-in without a style or a class list (the page's tests have such cards): untouched, no throw
  P.snapWide({}); P.snapWide(null); P.snapWide({ classList: classes(), style: {} });
}));

test('a phone held sideways, wide layout (844x390): the stylesheet\'s cap (100vh − 260) is snapped while fit() gives none', () => screen('sideWide', () => {
  // the short card's rows there: header 0–24, race 24–40, then rows of 22 px
  const rows = () => [{ t: 0, b: 24, pos: 'sticky', cls: 'header' }, { t: 24, b: 40, pos: 'sticky', cls: '.dg-race' }, ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => ({ t: 44 + 25 * i, b: 66 + 25 * i }))];
  const { card, doc } = makeCard(rows());
  doc.body.classList.add('dpl-sideways-ok'); doc.defaultView.innerHeight = 390;
  assert.equal(P.WIDE_CAP_LESS, 260);
  assert.ok(cutAt(rows(), 129), 'main: 130 px cuts a row');
  assert.equal(pass(card, doc, ''), '109px', 'under the second row (91): 91 + 1 + the 16-px strip + 1 — within 130');
  assert.ok(card.classList.contains('dpl-more'));
  assert.equal(pass(card, doc, ''), '109px', 'the next pass: the same');
  // opened by hand: fit() gives sideWideRoom
  assert.equal(pass(card, doc, '200px'), '184px', 'rows to 166: 166 + 18');
  // not continued sideways (the upright notice stands; the desktop rule is not this one): no stylesheet cap is assumed
  doc.body.classList.remove('dpl-sideways-ok');
  assert.equal(pass(card, doc, ''), '');
  // the number is the stylesheet's
  assert.match(GOAL, /\n#demo-goal\{position:fixed;left:12px;top:112px;z-index:21;width:310px;max-height:calc\(100vh - 260px\);overflow:auto;/, 'goalhud.mjs: the cap WIDE_CAP_LESS names');
}));

test('a phone held sideways, sheet layout (667x375): placeNotices\' --dpl-cap stays, the snapped cap is --dpl-fit; upright it is gone', () => {
  const rows = () => [{ t: 0, b: 24, pos: 'sticky', cls: 'header' }, { t: 24, b: 46, pos: 'sticky', cls: '.dg-race' }, ...[0, 1, 2, 3, 4, 5].map(i => ({ t: 48 + 22 * i, b: 68 + 22 * i }))];
  const { card, doc } = makeCard(rows(), { top: 98, cls: ['dpl-cap'] });
  doc.body.classList.add('dpl-sideways-ok');
  card.style.setProperty('--dpl-cap', '90px');
  assert.ok(cutAt(rows(), 89), 'main: 90 px cuts the second row');
  screen('sideSheet', () => {
    assert.equal(pass(card, doc), '86px', 'under the first row (68): 68 + 1 + the 16-px strip + 1 — above the race line\'s floor (48)');
    assert.equal(card.style.getPropertyValue('--dpl-cap'), '90px', 'placeNotices\' cap is not written here');
    assert.equal(card.style.maxHeight, '', 'nor a max-height');
    assert.equal(card.classList.list(), 'dpl-cap dpl-fit dpl-more');
    assert.equal(pass(card, doc), '86px', 'the same at the next pass');
  });
  // the phone is turned upright: placeNotices' own snap (dpl-snap) is the rule there — nothing of this one is left
  card.classList.add('dpl-snap');
  screen('upright', () => {
    assert.equal(pass(card, doc), '', '--dpl-fit removed: the cap is --dpl-cap again');
    assert.equal(card.classList.list(), 'dpl-cap dpl-snap', 'dpl-more / dpl-fit are gone, the upright phone\'s dpl-snap is not touched');
  });
  // sideways without placeNotices' cap (the drawer open: fit() sizes the card): no --dpl-fit, no strip
  const bare = makeCard(rows(), { top: 98, cls: ['dpl-more', 'dpl-fit'] });
  bare.doc.body.classList.add('dpl-sideways-ok');
  screen('sideSheet', () => { assert.equal(pass(bare.card, bare.doc, '60px'), ''); assert.equal(bare.card.classList.list(), ''); });
});

test('the end of the card: the mark goes (dpl-fin) by the same scroll listener, the upright phone\'s class is its own', () => screen('desktop', () => {
  const { card, doc } = makeCard(ROWS());
  pass(card, doc, '360px');
  const scroll = card.listeners.find(l => l[0] === 'scroll')[1];
  card.scrollTop = 500; scroll();
  assert.equal(card.classList.list(), 'dpl-fit dpl-more', 'in the middle: the mark stands');
  card.scrollTop = card.scrollHeight - card.clientHeight; scroll();
  assert.equal(card.classList.list(), 'dpl-fin dpl-fit dpl-more', 'at the end: dpl-fin, not dpl-end');
  assert.equal(pass(card, doc, '360px'), '341px');
  assert.equal(card.classList.list(), 'dpl-fin dpl-fit dpl-more', 'a pass at the end keeps it (and the height: the scroll is not clamped)');
  card.scrollTop = 0; scroll();
  assert.equal(card.classList.list(), 'dpl-fit dpl-more', 'back up: the mark is back');
  assert.match(SRC, /card\.classList\.toggle\(card\.classList\.contains\('dpl-more'\) \? 'dpl-fin' : 'dpl-end', atEnd\(card\)\)/);
}));

test('the rules: #864\'s strip under a second selector; --dpl-fit over both caps; where it is called; no shipped notes', () => {
  // one rule, two selectors: the declarations are #864's (web-frontier-fix-phone-goal-card-cut.test.mjs reads them)
  const strip = SRC.match(/^#demo-goal\.dpl-more:not\(\.folded\)::after,\n#demo-goal\.dpl-cap\.dpl-snap:not\(\.folded\)::after\{(.*)\}$/m)?.[1];
  assert.ok(strip, 'the strip rule has both selectors');
  for (const d of ['position:sticky', 'bottom:0', 'height:${MORE_STRIP}px', 'pointer-events:none', 'rgb(18,38,34) 1px']) assert.ok(strip.includes(d), `strip: ${d}`);
  assert.match(SRC, /#demo-goal\.dpl-more\.dpl-fin:not\(\.folded\)::after\{content:"";background:none;box-shadow:none\}/, 'at the end: plain room');
  assert.match(SRC, /#demo-goal\.dpl-more:not\(\.folded\)\{scroll-padding-bottom:\$\{MORE_STRIP \+ 4\}px\}/, 'a row scrolled into view stands above the strip');
  // every dpl-more / dpl-fit rule is for an open card
  for (const sel of SRC.match(/#demo-goal\.dpl-(?:more|fit)[^{,\n]*/g)) assert.match(sel, /:not\(\.folded\)/, sel);
  // --dpl-fit: after the cap's rule (the same weight, so the later one stands), over fit()'s inline max-height (!important)
  const capRule = '#demo-goal.dpl-cap:not(.folded){max-height:var(--dpl-cap)!important}', fitRule = '#demo-goal.dpl-fit:not(.folded){max-height:var(--dpl-fit)!important}';
  assert.ok(SRC.includes(capRule) && SRC.includes(fitRule) && SRC.indexOf(capRule) < SRC.indexOf(fitRule));
  // placeNotices: on a wide screen before the notices read the card's top; on a phone once its cap is decided
  assert.match(SRC, /\n  if \(!narrow\(\)\) \{\n    snapWide\(card, doc\);/);
  assert.match(SRC, /\n  \} else card\.classList\.remove\('dpl-cap'\);\n  snapWide\(card, doc\);/);
  // goalhud.mjs fit(): the max-height is set BEFORE placeNotices (clearFeed) reads it
  assert.match(GOAL, /\n {6}if \(card\.style\.maxHeight !== mh\) card\.style\.maxHeight = mh;\n {6}clearFeed\(\);[^\n]*\n {6}card\.classList\.toggle\('dg-off', met\); pickLine\(\); return;\n/);
  // (first-load budget: the notes inside the stylesheet string are plain CSS notes between two rules, which the build takes
  // out — demo/src/buildtrim.mjs stripSheetNotes, #870; web-frontier-demo-bundle-headroom.test.mjs holds that rule)
  const built = stripSheetNotes(SRC);
  assert.equal(built.kept, 0, 'no CSS comment is shipped in the stylesheet');
  assert.ok(built.sheets >= 1 && built.dropped >= 16, `${built.dropped} notes taken out of ${built.sheets} sheet(s)`);
  assert.equal(SRC.includes("${''/*"), false, 'no note is wrapped in a script part (the build could not take it out)');
});
