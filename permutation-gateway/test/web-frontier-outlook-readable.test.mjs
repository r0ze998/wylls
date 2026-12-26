// p3-outlook-phone-readability (2026-12-25): the demo's outlook (hud/outlook.mjs) keeps a name and its figure on one line
// where its words wrap: 「金 155/20 ✓」, "turn 118", "200 Spearmen". The layout is measured in a browser by
// screens/outlook-readable.screen.mjs (not run in CI); this file holds the words it rests on. Keyless.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { outlookLine, outlookNext, outlookActs } from '../../permutation-server/web/frontier/hud/outlook.mjs';

after(() => setLang('ja'));
const troops = { kind: 'troops', unit: 0, n: 200, parts: [{ r: 0, have: 81, need: 120, secs: 900 }, { r: 3, have: 45, need: 40, secs: 0 }], secs: 900, turn: 125, lever: { item: 0, resource: 'Food', perHour: 120, secs: 600 }, leverTurn: 118, plots: true };
const science = secs => ({ kind: 'science', village: 1234, perTurn: 12.5, turn: 1240, next: { id: 2, name: 'X', left: 1200, secs } });
const idle = { kind: 'idle', idle: [{ r: 0, value: 816 }, { r: 2, value: 7345 }], items: [3, 5], train: { unit: 0, n: 200 }, caravan: true, plots: true };
const items = [troops, { ...troops, secs: null, turn: null, lever: null }, { ...troops, secs: 0 }, science(900), science(0), { ...science(null), turn: null }, idle];
/** The line with its no-break spaces shown as `~` and its word joiners as `_`. */
const shown = x => outlookLine(x).replaceAll('\u00a0', '~').replaceAll('\u2060', '_');

test('a name stays with its figure, a tick with what it ticks, and no line starts with the dot between two stores', () => {
  setLang('ja');
  assert.equal(shown(troops), '次の 槍_兵~200：食_料~81/120~· 鉱_石~45/40~✓ — タ_ー_ン~125 ごろにそろいます。農場をもう1つ建てると、タ_ー_ン~118 ごろに早まります（食_料~+120/時）。');
  assert.equal(shown(idle), '使われずに貯まっています：食_料~816~· 石_材~7,345。使い道：鉱山・書庫・ライバルの城の勝ちに備える 槍_兵~200・大建造物への隊商。');
  // (the particle は before a turn is not part of the name: it may end a line)
  assert.equal(shown(science(900)), '科学：村_に~1,234（1タ_ー_ン~+12.5）。次の技術（X、あ_と~1,200）はタ_ー_ン~1,240 ごろに届きます。科学はひとりでに増え、待っても損はしません。');
  setLang('en');
  assert.equal(shown(troops), 'Next~200~Spearmen: Food~81/120~· Ore~45/40~✓ — ready about turn~125. Another Farm brings it to about turn~118 (Food~+120 an hour).');
  assert.equal(shown(science(900)), 'Science: 1,234 in your village (+12.5 a turn). Next tech (X, 1,200 to go): about turn~1,240. Science grows on its own; nothing is lost by waiting.');
});

test('every line can still wrap: no unbroken run is wider than a phone or the left column', () => {
  for (const l of ['ja', 'en']) {
    setLang(l);
    for (const x of items) {
      const s = outlookLine(x);
      assert.doesNotMatch(s, /\p{L} [+\d]| [✓·]/u);
      // (a joiner stands only in a name that has a figure after it: the sentences keep their breaks)
      for (const m of s.matchAll(/(?:.\u2060)+./gu)) assert.equal(s[m.index + m[0].length], '\u00a0', m[0]);
      if (l === 'en') for (const run of s.split(' ')) assert.ok(run.length <= 24, run);
    }
  }
});

test("the phone's next thing is the short press, and no line or press speaks of a wallet, a connection or signing up", () => {
  const word = /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i;
  const next = { kind: 'guide', kicker: 'G', act: 'cg-go', data: { pop: 'build' } };
  for (const l of ['ja', 'en']) {
    setLang(l);
    const n = outlookNext(next, [idle]);
    assert.equal(n.short, l === 'ja' ? '鉱山を最良マスに建設' : 'Build: Mine (best tile)');
    assert.doesNotMatch(n.title + n.text + n.hint, /[\u00a0\u2060]/, 'what a screen reader says is plain words');
    for (const x of items) for (const s of [outlookLine(x), ...outlookActs(x).flatMap(a => [a.label, a.short ?? ''])]) assert.doesNotMatch(s.replaceAll('\u2060', ''), word);
  }
});
