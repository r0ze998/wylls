// fix-loop55 (reports/loop-play55.md nit-1, D-loop-play55-1): on a phone, a march drafted when the result came — or
// Hosts → March opened after "Keep looking" — hid the frozen card's ended line ("The game is over…") and every "at the
// end (turn N)" row: `#demo-goal.composing` (set on a narrow page whenever the order sheet's #mc-title stands) trims the
// card to its castles by hiding .dg-me / .dg-ended / .dg-rule / .dg-rival / .dg-muted, with no look at the result.
// PLAY-DEMO "After the result" says the whole card stands as the game was judged. Now render() marks the card
// `dg-judged` once the record has a result, and the trim is `.composing:not(.dg-judged)`; the layout of `composing`
// (its z-index, no auto-fold over the drawer) is kept. The castle rows' "March here" while a march is drafted after the
// result stays as merged (test-gaps-32 pins it; Q-TG32-1 is r0ze's). The browser check is demo/fix-loop55-card.mjs
// (390x844 / 667x375, EN/JA, a draft before the result and after Keep looking, CI); this file pins the parts a later
// edit could silently drop. Keyless: hand-made goal records, the module's pure functions and its source as text.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const SRC = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
const CI = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const TRIMMED = ['dg-me', 'dg-ended', 'dg-rule', 'dg-rival', 'dg-muted'];

/** A goal record with three castles, the player holding two long, and (optionally) a result at `bell`. */
const rec = ({ result = null, turn = 120 } = {}) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 43, player: 3,
  castles: [
    { nation: 0, p: 2, q: -2, tile: 0, holder: 3, since: 60 },
    { nation: 1, p: 0, q: 2, tile: 0, holder: 3, since: 70 },
    { nation: 3, p: -2, q: 0, tile: 0, holder: 3, since: 43 },
  ],
  progress: [], leader: null, nextWave: null, waveTroops: 0, late: false, result,
});

test('nit-1: the composing trim stops at the result — the CSS rule skips a card marked dg-judged, and render marks it by m.result', () => {
  // every trimmed class: hidden while composing, unless the card is judged
  const rule = SRC.match(/#demo-goal\.composing[^{]*\{display:none\}/g) ?? [];
  assert.equal(rule.length, 1, 'one trim rule');
  const sels = rule[0].replace(/\{display:none\}$/, '').split(',');
  assert.deepEqual(sels, TRIMMED.map(c => `#demo-goal.composing:not(.dg-judged) .${c}`), `the trim rule: ${rule[0]}`);
  assert.doesNotMatch(SRC, /#demo-goal\.composing \.dg-/, 'no trim selector without :not(.dg-judged)');
  // the mark follows the shown record's result (the frozen record too), toggled on every render
  assert.match(SRC, /card\.classList\.toggle\('dg-judged', !!m\.result\);/);
  const r = SRC.slice(SRC.indexOf('  function render(force = false) {'), SRC.indexOf('  function render(force = false) {') + 2500);
  const at = r.indexOf("toggle('dg-judged'");
  assert.ok(at > 0 && at < r.indexOf('card.innerHTML = next'), 'marked in render(), with the record it draws');
  // the layout of composing is left as it was: the class itself still follows #mc-title on a narrow page
  assert.match(SRC, /card\.classList\.toggle\('composing', composing && narrow\(\)\);/);
  assert.match(SRC, /#demo-goal\.composing\{z-index:37\}/);
  // the desktop trim (dg-tight, a short rail while composing) stops at the result too since fix-desktop-judged
  //  (D-verify-pr463-1; pinned by web-frontier-demo-fix-desktop-judged.test.mjs)
  assert.match(SRC, /#demo-goal\.dg-tight:not\(\.dg-judged\) \.dg-me,#demo-goal\.dg-tight:not\(\.dg-judged\) \.dg-ended/);
});

test('nit-1: with a march drafted after the result the card HTML holds the "at the end (turn N)" line and no ended line (game-over-trim); "March here" per castle as merged (Q-TG32-1)', () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = H.TEXT[l];
    const g = rec({ result: { state: 'won', bell: 110, nations: [3], paths: [{ path: 'territory', nations: [3] }] } });
    const m = H.cardModel(g);
    const draft = H.cardHtml(m, t, { composing: true }), plain = H.cardHtml(m, t, { composing: false });
    // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: no "The game is over: …" line on a won or lost card)
    assert.doesNotMatch(draft + plain, /data-dg-ended=/, `${l}: no ended line in the card`);
    // (merged behaviour, test-gaps-32: one "March here" a castle row while drafted; none without a draft)
    assert.equal((draft.match(/<li[^>]*data-castle="\d"[^]*?<\/li>/g) ?? []).filter(li => /data-act="dest-quick"/.test(li)).length, 3, `${l}: "March here" on each castle row while drafted`);
    assert.doesNotMatch(plain, /data-act="dest-quick"/, `${l}: no "March here" without a draft`);
    // the draft adds the castle buttons and nothing else: what the trim hid is the same text either way
    assert.equal(draft.replace(/<button[^>]*data-act="dest-quick"[^>]*>[^<]*<\/button>/g, ''), plain, `${l}: the drafted card is the plain card plus the castle buttons`);
  }
});

test('nit-1: the browser check runs in CI over the Pages build', () => {
  assert.match(CI, /run: node fix-loop55-card\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE"/);
  const demo = readFileSync(new URL('../demo/fix-loop55-card.mjs', import.meta.url), 'utf8');
  assert.match(demo, /chromium\.launch\(muted\(\)\)/, 'muted');
  for (const s of ['w: 390, h: 844', 'w: 667, h: 375', "for (const lang of ['en', 'ja'])", "for (const when of ['before', 'after'])"]) assert.ok(demo.includes(s), s);
});
