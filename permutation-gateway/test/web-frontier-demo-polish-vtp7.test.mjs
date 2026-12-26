// polish-vtp7 (owner Q-VTP7-1 (b), r0ze 2026-12-07 23:33; verify-typography-pass7): the goal card's header gives its title
// a row of its own above the buttons when the parts that never shrink (the flag, "You won — Play again", Fold / Show)
// leave it less than TITLE_MIN = 120 px and less than it needs on one line. Measured before: the judged header left the
// 14 px title 59 px of the 310 px card (PC and upright phone, EN and JA): 4 rows, header 99 px; with Linux fonts 45 px,
// one word per row, 141 px. Now two rows, 60 px. The browser check is demo/polish-vtp7-check.mjs (EN/JA × 390x844,
// 667x375, 1280x800, 1440x900, CI); this file pins the rule and the parts a later edit could silently drop.
// Keyless: the module's source as text and its pure function over stand-in boxes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../demo/src/goalhud.mjs';
import { SIDEWAYS } from '../demo/src/phonelayout.mjs';

const SRC = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
const CI = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');

/** A stand-in header: `inner` px of content width (+ 10 px padding each side), the flag 16, buttons of the given widths, a title. */
function stand({ inner = 290, buttons = [], pill = 0, title = 'Goal: win by any one path', shown = true, sideways = false, charPx = 7, canvas = true, ls = 0 } = {}) {
  const box = (tagName, width, on = true) => ({ tagName, getAttribute: () => null, getClientRects: () => (on ? [1] : []), getBoundingClientRect: () => ({ width }) });
  const doc = {
    body: { classList: { contains: c => sideways && c === 'dpl-sideways-ok' } },
    createElement: () => { if (!canvas) throw new Error('no canvas'); return { getContext: () => { let px = 0; return { set font(f) { px = Number(/stand-(\d+)/.exec(f)[1]); }, measureText: t => ({ width: [...t].length * px }) }; } }; },
  };
  const t = { ...box('SPAN', 0, shown), textContent: title, ownerDocument: doc, className: '' };
  const kids = [box('svg', 16), t, ...(pill ? [box('SPAN', pill)] : []), ...buttons.map(w => box('BUTTON', w))];
  const h = { clientWidth: inner + 20, children: kids, querySelector: () => t };
  doc.defaultView = {
    getComputedStyle: e => (e === h ? { columnGap: '6px', paddingLeft: '10px', paddingRight: '10px' } : { fontStyle: 'normal', fontWeight: '700', fontSize: '14px', fontFamily: `stand-${charPx}`, letterSpacing: ls ? `${ls}px` : 'normal' }),
    matchMedia: q => ({ matches: sideways && q === SIDEWAYS }),
  };
  return { card: { querySelector: () => h, ownerDocument: doc }, doc };
}
const wanted = o => { const s = stand(o); return H.titleRowWanted(s.card, s.doc); };

test('TITLE_MIN is the owner\'s "about 120 px"', () => {
  assert.equal(H.TITLE_MIN, 120);
});

test('the measured cases: the judged header (two buttons) gives the title its own row; before the result (Fold alone) it does not', () => {
  // 310 px card, 290 inner: flag 16, "You won — Play again" 160.6, "Fold" 42.6, three 6 px gaps → 52.8 left (measured 52–60)
  assert.equal(wanted({ buttons: [160.6, 42.6] }), true, 'EN judged');
  assert.equal(wanted({ buttons: [152, 50.7], title: '目標：どれか一つの道で勝つ', charPx: 14 }), true, 'JA judged');
  // a span of the header that is not the pill (and not a button) takes no room: only Fold counts → 225.9 left. (The pill's
  // own text before the result counts since fix-goaltitle, owner Q-LP87-1 (a): web-frontier-fix-goaltitle.test.mjs)
  assert.equal(wanted({ buttons: [42.1], pill: 150 }), false, 'EN, Fold alone');
  assert.equal(wanted({ buttons: [42.1], pill: 9_999 }), false, 'a span that is not the pill: not counted');
});

test('the threshold: under 120 px the title moves, from 120 px it stays', () => {
  // room = 290 − 22 (flag + gap) − (b + 6)
  assert.equal(wanted({ buttons: [290 - 22 - 6 - 119] }), true, '119 left');
  assert.equal(wanted({ buttons: [290 - 22 - 6 - 120] }), false, '120 left');
  assert.equal(wanted({ buttons: [290 - 22 - 6 - 200] }), false, '200 left');
});

test('a short title that fits beside the buttons stays there: the least of 120 px and its one line', () => {
  // 「目標：旗の城」 6 letters × 14 px = 84 px
  const ja = { title: '目標：旗の城', charPx: 14 };
  assert.equal(wanted({ ...ja, buttons: [290 - 22 - 6 - 90] }), false, '90 left, needs 84');
  assert.equal(wanted({ ...ja, buttons: [290 - 22 - 6 - 80] }), true, '80 left, needs 84');
  // letter-spacing counts (the Linux-font stand-in of the browser check)
  assert.equal(wanted({ ...ja, ls: 2, buttons: [290 - 22 - 6 - 90] }), true, '90 left, needs 84 + 6 × 2');
  // where the one line cannot be measured (no canvas) the title is taken to need the 120 px
  assert.equal(wanted({ title: '目標：旗の城 ', charPx: 14, canvas: false, buttons: [290 - 22 - 6 - 90] }), true);
});

test('not when the title is not shown, not in the sideways strip, not without a header', () => {
  assert.equal(wanted({ buttons: [160.6, 42.6], shown: false }), false, 'the pill-only card');
  assert.equal(wanted({ buttons: [160.6, 42.6], sideways: true }), false, 'sideways: one clipped line');
  assert.equal(H.titleRowWanted(null), false);
  assert.equal(H.titleRowWanted({ querySelector: () => null }), false);
});

test('a hidden button (display none) takes no room', () => {
  const s = stand({ buttons: [160.6, 42.6] });
  s.card.querySelector().children[2].getClientRects = () => [];
  assert.equal(H.titleRowWanted(s.card, s.doc), false);
});

test('the class is set at the top of fit(), before anything reads the header\'s height, and styled as a wrapped row', () => {
  assert.match(SRC, /sheetFold\(\);[^\n]*\n[^\n]*\n    const row = titleRowWanted\(card, doc\);\n    if \(card\.classList\.contains\('dg-title-row'\) !== row\) card\.classList\.toggle\('dg-title-row', row\);/);
  assert.match(SRC, /#demo-goal\.dg-title-row > header\{flex-wrap:wrap;row-gap:3px\}/);
  assert.match(SRC, /#demo-goal\.dg-title-row > header > span:not\(\.dg-pill\)\{flex:1 1 0;min-width:calc\(100% - 23px\)\}/);
  // the buttons still never break or shrink (Q-VTP2-2 (a)); the type is the card's (no font-size in the new rules)
  assert.match(SRC, /#demo-goal header button\{flex:none;white-space:nowrap\}/);
  assert.doesNotMatch(SRC.match(/#demo-goal\.dg-title-row[^\n]*\n[^\n]*/)[0], /font/);
});

test('the browser check runs in CI over the Pages build, muted, EN/JA at the four sizes, the page\'s fonts and a wider face', () => {
  assert.match(CI, /run: node polish-vtp7-check\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE"/);
  const demo = readFileSync(new URL('../demo/polish-vtp7-check.mjs', import.meta.url), 'utf8');
  assert.match(demo, /chromium\.launch\(muted\(\)\)/, 'muted');
  for (const s of ['{ w: 390, h: 844, touch: true }', '{ w: 667, h: 375, touch: true }', '{ w: 1280, h: 800, touch: false }', '{ w: 1440, h: 900, touch: false }', "for (const lang of ['en', 'ja'])", "default: '0,0.08'", 'const TITLE_MIN = 120;']) assert.ok(demo.includes(s), s);
});
