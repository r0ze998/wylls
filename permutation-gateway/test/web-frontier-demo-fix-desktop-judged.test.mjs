// fix-desktop-judged (D-verify-pr463-1 / D-fix-loop55-1, the desktop variant of loop-play55 nit-1): on a desktop the goal
// card ends above the rail's top item ("While you wait", the to-do tab, the plate); with a march drafted (#mc-title) and
// under 420px of room fit() marks it `dg-tight`, and the tight trim hid .dg-me / .dg-ended / .dg-rule / .dg-rival /
// .dg-muted with no look at the result: at 1440x900 with "While you wait" standing, a march drafted at the result or
// after Keep looking showed no "The game is over…" line and no "at the end (turn N)" row, against PLAY-DEMO "After the
// result" (the card stands as judged). As #463 did for the phone's `composing`, the trim is now
// `.dg-tight:not(.dg-judged)`: once judged the card keeps those lines and scrolls inside its room (its max-height is
// the room, overflow:auto) instead of hiding them. Before the result the tight trim is unchanged. The browser check is
// demo/fix-desktop-judged-card.mjs (1440x900 EN/JA, the rail standing at two heights and absent, CI); this file pins
// the parts a later edit could silently drop. Keyless: the module's source as text and its pure functions.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const SRC = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
const CI = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const TRIMMED = ['dg-me', 'dg-ended', 'dg-rule', 'dg-rival', 'dg-muted'];

test('the tight-rail trim stops at the result: every trimmed class is hidden only on a card not marked dg-judged', () => {
  const rule = SRC.match(/#demo-goal\.dg-tight[^{]*\{display:none\}/g) ?? [];
  assert.equal(rule.length, 1, 'one tight trim rule');
  assert.deepEqual(rule[0].replace(/\{display:none\}$/, '').split(','), TRIMMED.map(c => `#demo-goal.dg-tight:not(.dg-judged) .${c}`), rule[0]);
  assert.doesNotMatch(SRC, /#demo-goal\.dg-tight \.dg-/, 'no tight selector without :not(.dg-judged)');
  // the phone's composing trim (#463) the same way, and the mark set in render() from the shown record's result
  assert.equal((SRC.match(/#demo-goal\.composing:not\(\.dg-judged\) \.dg-/g) ?? []).length, 5);
  assert.match(SRC, /card\.classList\.toggle\('dg-judged', !!m\.result\);/);
});

test('the tight card is the room-bounded scrolling card: fit() still sets dg-tight from the room and caps the card to it, overflow:auto', () => {
  assert.match(SRC, /tight = composing && room < 420; mh = `\$\{Math\.max\(40, room\)\}px`;/);
  assert.match(SRC, /card\.classList\.toggle\('dg-tight', tight\);/);
  assert.match(SRC, /#demo-goal\{position:fixed;[^}]*max-height:calc\(100vh - 260px\);overflow:auto;/);
  // the short card (room < 110: header only, "Show" opens it) is a separate rule, not this change's
  assert.match(SRC, /#demo-goal\.dg-short:not\(\.dg-forced\) \.dg-body\{display:none\}/);
});

test('the judged card HTML holds the ended line and "at the end" lines while drafted (what the tight rule may no longer hide)', () => {
  const g = {
    v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn: 120, turnSecs: 12, posted: 43, player: 3,
    castles: [{ nation: 0, p: 2, q: -2, tile: 0, holder: 3, since: 60 }, { nation: 1, p: 0, q: 2, tile: 0, holder: 3, since: 70 }, { nation: 3, p: -2, q: 0, tile: 0, holder: 3, since: 43 }],
    progress: [], leader: null, nextWave: null, waveTroops: 0, late: false,
    result: { state: 'won', bell: 110, nations: [3], paths: [{ path: 'territory', nations: [3] }] },
  };
  for (const l of ['en', 'ja']) {
    setLang(l);
    const html = H.cardHtml(H.cardModel(g), H.TEXT[l], { composing: true });
    assert.match(html, /class="dg-ended" role="status" data-dg-ended="won"/, `${l}: the ended line`);
  }
});

test('the browser check runs in CI over the Pages build, muted, 1440x900 EN/JA, with the rail standing and not', () => {
  assert.match(CI, /run: node fix-desktop-judged-card\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE"/);
  const demo = readFileSync(new URL('../demo/fix-desktop-judged-card.mjs', import.meta.url), 'utf8');
  assert.match(demo, /chromium\.launch\(muted\(\)\)/, 'muted');
  for (const s of ['w: 1440, h: 900', "for (const lang of ['en', 'ja'])", "for (const when of ['before', 'after'])", 'for (const rows of [6, 16])', 'rows: 0']) assert.ok(demo.includes(s), s);
});
