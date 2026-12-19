// fix-goaltitle (owner r0ze 2026-12-10 18:50, Q-CLAR-1 (x) = Q-LP87-1 (a); loop-play87 LP87-2 / LP87-8): the goal card's
// title gets its own row whenever the rest of the header leaves it less than ~120 px (TITLE_MIN) — BEFORE the result too,
// where the room is taken by the pill's text ("Held long 0/3 · Techs 0/3 · …"), not by buttons. #588 (Q-VTP7-1 (b)) counted
// only the buttons, so before the result the title broke into 3–4 rows ("Goal: / win by / any one / path";
// 「目標：ど / れか一つ / の道で勝 / つ」, now phrase runs since #686). The pill counts at its one-line width (as the title's
// need: canvas measureText, no node added), so the rule reads the same with the class on or off. JA keeps whole phrases
// (#686's TITLE_PHRASES). LP87-8: the header flag was squeezed to ~6 px by the flex row; it never shrinks now.
// Keyless: the module's source as text and its pure function over stand-in boxes (as web-frontier-demo-polish-vtp7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../demo/src/goalhud.mjs';
import { SIDEWAYS } from '../demo/src/phonelayout.mjs';

const SRC = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');

/** A stand-in header: `inner` px of content width (+ 10 px padding each side), the flag 16, a title, a pill of text, buttons. */
function stand({ inner = 290, buttons = [42.1], pill = '', pillShown = true, title = 'Goal: win by any one path', charPx = 7, pillPx = 7, canvas = true, sideways = false } = {}) {
  const box = (tagName, width, on = true) => ({ tagName, getAttribute: () => null, getClientRects: () => (on ? [1] : []), getBoundingClientRect: () => ({ width }), classList: { contains: () => false } });
  const doc = {
    body: { classList: { contains: c => sideways && c === 'dpl-sideways-ok' } },
    createElement: () => { if (!canvas) throw new Error('no canvas'); return { getContext: () => { let px = 0; return { set font(f) { px = Number(/stand-(\d+)/.exec(f)[1]); }, measureText: t => ({ width: [...t].length * px }) }; } }; },
  };
  const t = { ...box('SPAN', 0), textContent: title, ownerDocument: doc };
  // the pill before the result: a span of text that wraps (its box width is whatever the row gave it: here 0)
  const p = { ...box('SPAN', 0, pillShown), textContent: pill, ownerDocument: doc, classList: { contains: c => c === 'dg-pill' }, pill: true };
  const kids = [box('svg', 16), t, p, ...buttons.map(w => box('BUTTON', w))];
  const h = { clientWidth: inner + 20, children: kids, querySelector: () => t };
  doc.defaultView = {
    getComputedStyle: e => (e === h ? { columnGap: '6px', paddingLeft: '10px', paddingRight: '10px' } : { fontStyle: 'normal', fontWeight: e.pill ? '600' : '700', fontSize: '14px', fontFamily: `stand-${e.pill ? pillPx : charPx}`, letterSpacing: 'normal' }),
    matchMedia: q => ({ matches: sideways && q === SIDEWAYS }),
  };
  return { card: { querySelector: () => h, ownerDocument: doc }, doc };
}
const wanted = o => { const s = stand(o); return H.titleRowWanted(s.card, s.doc); };

test('LP87-2: before the result the pill\'s text counts — the measured squeezed headers give the title its own row', () => {
  // loop-play87 1440/390 EN: "Held long 0/3 · Techs 0/3 · Work 0% · Marker 0/65 · Council 0/2" beside the title → 70 px, 4 rows
  assert.equal(wanted({ pill: 'Held long 0/3 · Techs 0/3 · Work 0% · Marker 0/65 · Council 0/2' }), true, 'EN, the long pill');
  assert.equal(wanted({ pill: '守り切った 0/3 · 技術 0/3 · 建造 0% · 印 0/65 · 会議 0/2', title: '目標：どれか一つの道で勝つ', charPx: 14, pillPx: 14 }), true, 'JA, the long pill');
  // a short pill that leaves the title its 120 px (or its one line) keeps the one row: 290 − 22 − 48.1 − (pill + 6)
  assert.equal(wanted({ pill: '0/3', title: 'Goal: hold 3 flag castles' }), false, 'a short pill');
});

test('the threshold counts the pill at its one-line width, the same 120 px as the buttons', () => {
  // room = 290 − 22 (flag + gap) − 48.1 (Fold + gap) − (pill + 6) = 213.9 − pill; 7 px a letter
  const p = n => 'x'.repeat(n);
  assert.equal(wanted({ pill: p(14) }), true, 'pill 98 → 115.9 left (the title needs 175): under 120 → own row');
  assert.equal(wanted({ pill: p(13) }), false, 'pill 91 → 122.9 left: stays');
  assert.equal(wanted({ pill: p(15) }), true, 'pill 105 → 108.9 left: own row');
  // a short title that fits beside the pill stays: 「目標：旗の城」 84 px
  assert.equal(wanted({ title: '目標：旗の城', charPx: 14, pill: p(18) }), false, 'pill 126 → 87.9 left, needs 84');
  assert.equal(wanted({ title: '目標：旗の城', charPx: 14, pill: p(19) }), true, 'pill 133 → 80.9 left, needs 84');
});

test('an empty or hidden pill takes no room', () => {
  assert.equal(wanted({ pill: '' }), false, 'before the first post: the pill is empty');
  assert.equal(wanted({ pill: 'x'.repeat(40), pillShown: false }), false, 'a pill not drawn');
});

test('still not in the sideways strip (one clipped line) nor when the title is not shown', () => {
  assert.equal(wanted({ pill: 'x'.repeat(40), sideways: true }), false);
  const s = stand({ pill: 'x'.repeat(40) });
  s.card.querySelector().children[1].getClientRects = () => [];
  assert.equal(H.titleRowWanted(s.card, s.doc), false);
});

test('LP87-8: the header flag never shrinks (it was squeezed to 5.66 px beside a wrapped title); JA keeps its phrases', () => {
  assert.match(SRC, /\n#demo-goal > header > svg\{flex:none\}\n/);
  assert.match(SRC, /\n#demo-goal header \.dg-ph\{white-space:nowrap\}\n/);
  assert.deepEqual(H.TITLE_PHRASES[H.TEXT.ja.titleAny], ['目標：', 'どれか', '一つの', '道で', '勝つ']);
  // the title row's CSS is #588's (the flag beside the title on row one, the pill and the buttons on row two)
  assert.match(SRC, /#demo-goal\.dg-title-row > header > span:not\(\.dg-pill\)\{flex:1 1 0;min-width:calc\(100% - 23px\)\}/);
  // … and the pill's text shares row two with Fold, wrapping there (not a row of its own with Fold on a third)
  assert.match(SRC, /\n#demo-goal\.dg-title-row > header > span\.dg-pill\{flex:1 1 0;min-width:0\}\n/);
  // the browser check counts the pill too and fails on a title squeezed to more than 2 rows; it adds the 320x568 phone
  const chk = readFileSync(new URL('../demo/polish-vtp7-check.mjs', import.meta.url), 'utf8');
  for (const s of ["e.classList.contains('dg-pill') && e.textContent", 'check(squeezed.length === 0,', '{ w: 320, h: 568, touch: true }', 'the header flag is not squeezed']) assert.ok(chk.includes(s), s);
});
