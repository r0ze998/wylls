// fix-phone-goal-card-cut-1222 (verify-pr858, wylls-phone-goal-card.png 390x844): the open goal card on an upright phone ended
// in the middle of its rules' paragraph — "…the flag castles, science, the great" hard against its lower edge. The card is a
// scroll box (its rules run to ~2,800 px; placeNotices caps it at 346 px there), so the cut fell wherever the cap did.
//   - snapCap / snapLimit / wholeFoot: the cap ends under a WHOLE line, with a 16-px strip of the card's colour under it;
//   - the strip (`dpl-snap`, a sticky ::after) carries a "more below" mark, gone at the card's end (`dpl-end`);
//   - `dpl-snap` / `dpl-end` and the snapped `--dpl-cap` are the upright phone's alone. A phone held sideways and the desktop
//     end under a whole line too, with the same strip, since fix-goal-card-wide-cut-1223 (#878) — by snapWide, under classes
//     of their own (`dpl-fit`, `dpl-more` / `dpl-fin`): web-frontier-fix-goal-card-wide-cut.test.mjs holds that rule.
// The real page is measured by the run's evidence script (reports/fix-phone-goal-card-cut-1222.md); this file holds the rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../demo/src/phonelayout.mjs';

const SRC = readFileSync(new URL('../demo/src/phonelayout.mjs', import.meta.url), 'utf8');

// the card of the report at 390x844 EN, px from its top edge (166): the first rule's four lines (line boxes 21 px, inline
// boxes 17 px), under the rulers' row that ends at 296.5
const LINES = [0, 1, 2, 3].map(i => ({ t: 305.5 + 21 * i, b: 322.5 + 21 * i }));

test('wholeFoot: the foot of the last whole line above the limit; a cut line and its neighbours on that line are not whole', () => {
  const { wholeFoot } = P;
  assert.equal(wholeFoot(LINES, 328), 322.5, 'line 1 is whole, line 2 (326.5–343.5) is cut');
  assert.equal(wholeFoot(LINES, 343.5), 343.5, 'a line that ends on the limit is whole');
  assert.equal(wholeFoot(LINES, 344), 343.5);
  assert.equal(wholeFoot(LINES, 300), 0, 'no whole line: 0');
  assert.equal(wholeFoot([], 300), 0);
  // a word (300–317) beside a taller mark the limit cuts (296–322): the word is not whole either; the line above is
  assert.equal(wholeFoot([{ t: 279, b: 296 }, { t: 300, b: 317 }, { t: 296, b: 322 }], 318), 296);
  // an empty box is no line
  assert.equal(wholeFoot([{ t: 310, b: 310 }], 327), 0);
});

test('snapCap: the cap ends strip + 1 px under the whole line (+ the border), within the old cap and the floor', () => {
  const { snapCap, snapLimit, MORE_STRIP } = P;
  assert.equal(MORE_STRIP, 16);
  assert.equal(snapLimit(346), 328, 'the lines end above the strip, 1 px clear, the border');
  // 390x844: cap 346 cut line 2 at its foot; snapped under line 1 (322.5): 323 + 1 + 16 + 1
  assert.equal(snapCap(346, 90, P.wholeFoot(LINES, snapLimit(346))), 341);
  assert.equal(snapCap(346, 90, 0), 346, 'no whole line found: the cap as it was');
  assert.equal(snapCap(346, 340, 300), 340, 'never under the floor (the race line stays whole)');
  for (let cap = 100; cap <= 700; cap += 7) for (let whole = 1; whole <= snapLimit(cap); whole += 13.5) {
    const s = snapCap(cap, 90, whole);
    assert.ok(s <= cap, `never more room than the cap (${cap}, ${whole}: ${s})`);
    assert.ok(s - 1 - MORE_STRIP >= whole + 1 || s === 90, `the whole line ends above the strip (${cap}, ${whole}: ${s})`);
  }
});

test('the strip: a sticky foot of the card\'s colour on a snapped, capped, open card only; taps pass; no mark at the end', () => {
  const rule = SRC.match(/^#demo-goal\.dpl-cap\.dpl-snap:not\(\.folded\)::after\{(.*)\}$/m)?.[1];
  assert.ok(rule, 'the strip rule');
  for (const d of ['position:sticky', 'bottom:0', 'display:block', 'height:${MORE_STRIP}px', 'pointer-events:none', 'rgb(18,38,34) 1px', 'box-shadow:0 2px 0 rgb(18,38,34)'])
    assert.ok(rule.includes(d), `strip: ${d}`);
  assert.match(SRC, /^#demo-goal\.dpl-cap\.dpl-snap\.dpl-end:not\(\.folded\)::after\{content:"";background:none;box-shadow:none\}$/m, 'at the end: plain room');
  assert.match(SRC, /^#demo-goal\.dpl-cap\.dpl-snap:not\(\.folded\)\{scroll-padding-bottom:\$\{MORE_STRIP \+ 4\}px\}$/m, 'a row scrolled into view stands above the strip');
  // every dpl-snap rule needs dpl-cap too, on an open card: nothing by this class for a folded card, a card that fits or the
  // desktop (never dpl-cap). (The desktop's and a sideways phone's strip is the same rule under a selector of its own, `dpl-more`
  // — #878; that line names no dpl-snap, and the wide-cut test reads it.)
  for (const line of SRC.split('\n').filter(l => l.startsWith('#demo-goal') && l.includes('dpl-snap'))) assert.match(line, /^#demo-goal\.dpl-cap\.dpl-snap(\.dpl-end)?:not\(\.folded\)/, line.slice(0, 80));
  // (bundled, a `const` below the stylesheet reads as undefined in it: the strip lost its height — "height:undefinedpx")
  assert.ok(SRC.indexOf('export const MORE_STRIP') < SRC.indexOf('const CSS = `'), 'MORE_STRIP is defined above the stylesheet that names it');
});

test('placeNotices snaps --dpl-cap (dpl-snap) upright only: sideways keeps sideCardCap there and drops dpl-snap (its strip is snapWide\'s)', () => {
  assert.match(SRC, /const snapped = upright \? snapCard\(card, cap, floor\) : 0;/, 'placeNotices: upright → snapCard');
  assert.match(SRC, /const w = snapped \? `\$\{snapped\}px` : v;/, 'a card that is not snapped keeps the cap it had');
  // (the snap is read BEFORE the cap is set: a cap set twice a pass would clamp the scroll of a card scrolled to its end)
  assert.ok(SRC.indexOf('const snapped = upright') < SRC.indexOf("card.style.setProperty('--dpl-cap', w)"), 'snapCard before the cap is set');
  assert.equal((SRC.match(/setProperty\('--dpl-cap'/g) ?? []).length, 1, 'the cap is set once');
  assert.match(SRC, /if \(!upright\) card\.classList\.remove\('dpl-snap', 'dpl-end'\);/);
  assert.equal(P.sideCardCap(90, 0, 70), 68, 'sideCardCap as it was (LP85-11)');
  // a card too short for a line above a strip (320x568: 90 px, a two-line header) ends under its last whole box, no strip
  assert.match(SRC, /const bare = over \? wholeFootIn\(card, cap - 3\) : 0;/);
  assert.match(SRC, /return bare > 0 \? Math\.max\(floor > 90 \? floor : 0, Math\.min\(cap, Math\.ceil\(bare\) \+ 3\)\) : cap;/);
});

test('wholeFootIn / the snapped cap over a card: blocks are walked, text is read by lines, a row is whole or not at all', () => {
  // a small stand-in for the DOM: boxes in px from the page top; the card at 166, scrolled by `scrollTop`
  const view = { getComputedStyle: e => ({ position: e.pos ?? 'static', display: e.display ?? 'block' }) };
  const el = (t, b, o = {}) => ({ t, b, children: o.children ?? [], childNodes: o.text ? [{ nodeType: 3, nodeValue: 'x' }] : [], lines: o.lines, pos: o.pos, display: o.display, none: o.none });
  const build = (scrollTop, kids) => {
    const doc = { defaultView: view, createRange: () => { let of = null; return { selectNodeContents(e) { of = e; }, getClientRects: () => (of.lines ?? []).map(l => ({ top: l.t - scrollTop, bottom: l.b - scrollTop })) }; } };
    const wrap = e => ({ ...e, children: e.children.map(wrap), getClientRects: () => (e.none ? [] : [1]), getBoundingClientRect: () => ({ top: e.t - scrollTop, bottom: e.b - scrollTop }) });
    return { scrollTop, ownerDocument: doc, children: kids.map(wrap), getBoundingClientRect: () => ({ top: 166 }) };
  };
  const page = l => ({ t: l.t + 166, b: l.b + 166 });
  const para = el(469.5, 553.5, { text: true, lines: LINES.map(page) });
  const kids = () => [
    el(167, 207, { pos: 'sticky' }),                       // the header: passed over
    el(207, 229), el(233, 268), el(270, 382.5), el(386.5, 413.5),
    el(413.5, 462.5, { display: 'flex' }),                 // the rulers' row
    el(462.5, 2736, { children: [para, el(559.5, 643.5, { text: true, lines: [] })] }),   // the body: a block of blocks
  ];
  for (const scrollTop of [0, 40, 900]) {
    const card = build(scrollTop, kids());
    assert.equal(P.wholeFootIn(card, P.snapLimit(346)), 322.5, `line 1 of the first rule (scrolled ${scrollTop}: the same line)`);
    assert.equal(P.snapCap(346, 90, P.wholeFootIn(card, P.snapLimit(346))), 341);
  }
  // a cap that falls inside the rulers' row (a flex row: not opened): the row above it is the last whole box
  assert.equal(P.wholeFootIn(build(0, kids()), 280), 247.5, 'the guards line\'s foot (413.5 − 166)');
  // a cap inside the header only: nothing whole → the cap stays
  assert.equal(P.wholeFootIn(build(0, kids()), 30), 0);
  // a hidden block is no box
  assert.equal(P.wholeFootIn(build(0, [el(170, 200, { none: true })]), 300), 0);
});
