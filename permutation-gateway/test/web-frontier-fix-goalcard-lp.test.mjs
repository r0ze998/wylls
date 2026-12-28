// fix-goalcard-lp (manager-1800, 12-10): goal-card / dial bugs from loop-play85 / loop-play86 that waited for lane D.
//   LP85-7  the Japanese goal header broke inside words: 「目標：ど / れか一つ / の道で勝 / つ」 (390 and 1440 JA). The title now
//           breaks only between its phrases (one nowrap span each): 「目標： / どれか / 一つの / 道で勝つ」. A <wbr>
//           was tried first: Chromium breaks at it even under white-space: nowrap (the sideways strip's one line wrapped). The text,
//           its width rule and the pill beside it are unchanged (the title's width is owner question Q-PVTP7-1 / Q-FGC-1).
//   LP85-9  at each turn's toll a pale square stood round the turn dial: the toll's `chip` burst took the dial's TEXT
//           (#bell-chip, a square span, border-radius 0) as its outline. It now takes the round dial face (#bell-pill).
//   LP85-11 a phone held sideways (667x375, sheet layout): the opened goal card was capped at a 90 px floor, 20 px past the
//           resting sheet's top, so its body rows ran out under the sheet. It now ends above the sheet (fix-loop48's rule:
//           nothing of the card under the resting sheet), its race line always whole.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../demo/src/goalhud.mjs';
import * as P from '../demo/src/phonelayout.mjs';

const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('LP85-7: the Japanese goal title breaks only between its phrases (both titles), the English one as it was', () => {
  const { TEXT, TITLE_PHRASES, titleMarkup } = H;
  assert.equal(typeof titleMarkup, 'function', 'goalhud.mjs titleMarkup');
  // the phrases are the title itself, nothing added or lost (a reworded title falls back to plain text: no stale breaks)
  for (const k of ['titleAny', 'title']) assert.equal(TITLE_PHRASES[TEXT.ja[k]]?.join(''), TEXT.ja[k], `JA ${k} has phrases`);
  // (verify-pr686: one phrase per bunsetsu, the widest 3 characters — a 5-character 「一つの道で」 widened the title column at
  //  320x568 JA, squeezed the pill to 6 lines and the header 120 -> 141 px, the race line's foot under the resting sheet)
  assert.deepEqual(TITLE_PHRASES[TEXT.ja.titleAny], ['目標：', 'どれか', '一つの', '道で', '勝つ']);
  for (const w of Object.values(TITLE_PHRASES).flat()) assert.ok([...w].length <= 3, `phrase ${w} at most 3 characters (the title column's width at 320x568)`);
  const ph = (...w) => w.map(x => `<span class="dg-ph">${x}</span>`).join('');
  assert.equal(titleMarkup(TEXT.ja.titleAny), ph('目標：', 'どれか', '一つの', '道で', '勝つ'));
  assert.equal(titleMarkup(TEXT.ja.title), ph('目標：', '旗の城'));
  assert.equal(titleMarkup(TEXT.ja.titleAny).replace(/<[^>]+>/g, ''), TEXT.ja.titleAny, 'the text itself unchanged');
  assert.equal(titleMarkup(TEXT.en.titleAny), 'Goal: win by any one path');
  assert.equal(titleMarkup('a <b> & c'), 'a &lt;b&gt; &amp; c', 'escaped');
  // the header prints it; each phrase is one run, and between phrases the title's own white-space decides (the sideways
  // strip's nowrap keeps one line: no <wbr>, which Chromium breaks at even under nowrap)
  const g = src('../demo/src/goalhud.mjs');
  assert.match(g, /<span>\$\{titleMarkup\(sm \|\| em \|\| xm \|\| dm \? t\.titleAny : t\.title\)\}<\/span>/);
  assert.match(g, /\n#demo-goal header \.dg-ph\{white-space:nowrap\}\n/);
  assert.doesNotMatch(g, /<wbr>'|join\('<wbr>'\)/);
  assert.match(P.CSS ?? src('../demo/src/phonelayout.mjs'), /body\.dpl-sideways-ok #demo-goal header>span:not\(\.dg-pill\)\{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\}/);
  // the card's accessible name still reads the plain title (no marks in text)
  assert.match(g, /const name = m\.science \|\| m\.economy \|\| m\.exploration \|\| m\.diplomacy \? t\.titleAny : t\.title;/);
});

test('LP85-9: the toll\'s burst on the dial takes the round face (#bell-pill), not its square text span', () => {
  const stage = src('../../permutation-server/web/frontier/fx/stage.mjs');
  assert.match(stage, /fx\.play\('chip', \{ el: '#bell-pill', delay: 0\.2, seed \}\);/);
  assert.match(stage, /fx\.play\('chip', \{ el: '#bell-pill', color: TONE\.ember, fill: 0\.4, seed: `urgent\|\$\{turn\}` \}\);/);
  assert.doesNotMatch(stage, /fx\.play\('chip', \{ el: '#bell-chip'/);
  // the chip reads its outline's radius from the element (fx/effects.mjs): the dial face is a circle, its text span is not
  const css = src('../../permutation-server/web/frontier/frontier.css');
  assert.match(css, /\n\.dial \{ position: absolute;[^\n]*border-radius: 50%;/);
  assert.doesNotMatch(css.match(/\n\.dial-text \{[^\n]*\}/)[0], /border-radius/);
  assert.match(src('../../permutation-server/web/frontier/fx/effects.mjs'), /const rad = target \? doc\.defaultView\?\.getComputedStyle\?\.\(target\)\?\.borderTopLeftRadius : null;/);
});

test('LP85-11: on a phone held sideways the opened goal card ends above the resting sheet, its race line whole', () => {
  const { sideCardCap } = P;
  assert.equal(typeof sideCardCap, 'function', 'phonelayout.mjs sideCardCap');
  // loop-play85 / this run's probe, 667x375 JA: card top 98, race line foot 144 (46 + 2 in the card), sheet top 168 (70 in
  // the card). The 90-px floor took the card to 188, 20 px under the sheet
  assert.equal(sideCardCap(90, 48, 70), 68, 'ends 2 px above the sheet');
  assert.equal(sideCardCap(90, 48, 300), 90, 'room enough: as before');
  assert.equal(sideCardCap(140, 48, 300), 140, 'a larger cap stays');
  assert.equal(sideCardCap(90, 80, 70), 80, 'the race line is never cut (fix-loop48 lifts the card for it)');
  assert.equal(sideCardCap(90, 0, 70), 68, 'no race line');
  const pl = src('../demo/src/phonelayout.mjs');
  // applied on the sideways sheet layout only; the pinned lines unchanged. (Upright, `cap` still has the 90-px floor of
  //  fix-vfl59, but since #864 — fix-phone-goal-card-cut-1222 — it is no longer always what is set: snapCard may end the
  //  card under a whole line, and a card too short for a "more below" strip may end UNDER 90 px to finish on a whole box
  //  — 320x568: 83 px — though never cutting its race line. That is tested in web-frontier-fix-phone-goal-card-cut.test.mjs.
  //  Sideways, since fix-goal-card-wide-cut-1223, this cap is still what placeNotices sets (--dpl-cap), but the card may end
  //  under a whole line above it: placeNotices snaps it right after (snapWide: --dpl-fit, never taller than this cap —
  //  667x375: 90 → 70 px). That is tested in web-frontier-fix-goal-card-wide-cut.test.mjs.)
  assert.match(pl, /const cap = Math\.max\(floor, Math\.floor\(foot - ct - 6 - reserve - 6\)\);/);
  // (optional calls: test-gaps-46's stand-in card has no querySelector)
  assert.match(pl, /const sr = side \? card\.querySelector\?\.\('\.dg-race'\) \?\? card\.querySelector\?\.\('\.dg-reopen'\) : null;/);
  assert.match(pl, /const v = `\$\{side \? sideCardCap\(cap, sr\?\.getClientRects\?\.\(\)\.length \? Math\.ceil\(sr\.getBoundingClientRect\(\)\.bottom - ct \+ 2\) : 0, foot - ct\) : cap\}px`;/);
});

// fix-goal-card-wide-cut-1223: the "more below" strip (#864) now also stands at the foot of the sideways and desktop card
// (web-frontier-fix-goal-card-wide-cut.test.mjs). A control that takes the keyboard focus was shown 8 px clear of the card's
// edge — under the 16-px strip; it is shown clear of the strip's top. (Here, not in that file: this one already reads goalhud.mjs.)
test('fix-goal-card-wide-cut: a control that takes the keyboard focus is shown above the strip, not under it (revealInGoal)', () => {
  const classes = (...init) => { const set = new Set(init); return { contains: c => set.has(c) }; };
  assert.equal(H.GOAL_STRIP, P.MORE_STRIP, 'goalhud.mjs names the strip\'s height as phonelayout.mjs has it');
  // the 1280x800 card: top 113, 341 px (inner 114–453), header + race line 62 px stuck at its top; a button at 440–462
  const box = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom, height: bottom - top }) });
  const mk = (...cls) => {
    const header = box(114, 154), race = box(154, 176), btn = { ...box(440, 462), closest: () => null };
    const card = { classList: classes(...cls), clientTop: 1, clientHeight: 339, scrollTop: 0, contains: e => e === btn, getBoundingClientRect: () => ({ top: 113, bottom: 454 }),
      querySelector: sel => (sel.includes('header') ? header : sel.includes('.dg-race') ? race : null) };
    return { card, btn };
  };
  const plain = mk();
  assert.equal(H.revealInGoal(plain.card, plain.btn), 462 + 8 - 453, 'no strip: 8 px clear of the card\'s edge, as before');
  for (const k of ['dpl-more', 'dpl-snap']) {
    const { card, btn } = mk(k);
    assert.equal(H.revealInGoal(card, btn), 462 + 8 - (453 - 16), `${k}: 8 px clear of the strip's top`);
  }
  // revealInCard itself: the result card and every other caller are as they were (foot 0)
  assert.equal(H.revealInCard(plain.card, plain.btn), 17);
  assert.equal(H.revealInCard(plain.card, plain.btn, 8, 0, 16), 33);
});
