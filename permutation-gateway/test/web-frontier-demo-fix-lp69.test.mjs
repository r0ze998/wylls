// fix-lp69, owner Q-LP69-1 (a) (r0ze 2026-12-06 22:05; inbox 2026-12-06-2205-r0ze-lp69-vpr541.md; loop-play69 BREAK-1):
// on a phone held sideways (the sheet layout's two-line clamp, phonelayout.mjs SIDE_SHEET) the council race line — the
// player's council half with #513's counter-vote clause, the rival's half before it — needed three lines and its turns
// left were cut 「（あ…」. Sideways only, JA says the council in short words that keep the turns left; upright and the goal
// card's council part keep the long words. EN was cut too with CI's Linux fonts (19 of 162 cases), so it says the same
// short form. The browser
// check (2 lines whole, turns left visible, every castle rival, with and without the clause) is demo/fix-lp69-check.mjs.
// KEY-FREE: hand-made race models only. No world, no network, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';

const BANNED = /season|シーズン|\bAI\b/i;
const you = (next = 123, against = { by: 5, k: 2 }) => ({ path: 'diplomacy', nation: 3, k: 1, need: 2, votes: 2, needVotes: 3, next, now: 113, left: null, ...(against ? { against } : {}) });
const oneMore = { nation: 5, path: 'territory', oneMore: 20, k: 2, need: 3, left: null, long: 0 };

test('Q-LP69-1 (a): the sideways JA council line — short words, the turns left kept; the long words elsewhere', () => {
  setLang('ja');
  const t = H.TEXT.ja;
  assert.equal(H.raceLine({ you: you() }, t, true), 'あなた：会議 1/2・票2/3（フィヨルダル反対2）・次 t123（あと10）', 'the owner\'s example');
  assert.equal(H.raceLine({ you: you(), rival: oneMore }, t, true), '競争：フィヨルダル（旗の城 2/3 を取った）あと1つで、そこから20ターン · あなた：会議 1/2・票2/3（フィヨルダル反対2）・次 t123（あと10）');
  assert.equal(H.raceLine({ you: you(123, null) }, t, true), 'あなた：会議 1/2・票2/3・次 t123（あと10）', 'no counter-vote clause');
  assert.equal(H.raceLine({ you: you(113) }, t, true), 'あなた：会議 1/2・票2/3（フィヨルダル反対2）・次 t113（このターン）', 'this turn');
  assert.equal(H.raceLine({ you: you(112) }, t, true), 'あなた：会議 1/2・票2/3（フィヨルダル反対2）・t112 集計中', 'being counted');
  // a rival's council half (no countdown — as the long words)
  assert.equal(H.raceLine({ rival: { nation: 0, path: 'diplomacy', k: 0, need: 2, votes: 3, needVotes: 3, next: 123, now: 113, left: null }, you: you() }, t, true), 'いちばん近いライバル：アステル（会議 0/2・票3/3・次 t123） · あなた：会議 1/2・票2/3（フィヨルダル反対2）・次 t123（あと10）');
  // every castle rival as the counter-voter: its name, the turns left at the end
  const JA = ['アステル', 'ボレアリス', 'シンダー', 'ダンマール', 'エンバー', 'フィヨルダル'];
  for (const by of [0, 1, 2, 4, 5]) assert.ok(H.raceLine({ you: you(123, { by, k: 2 }), rival: oneMore }, t, true).endsWith(`（${JA[by]}反対2）・次 t123（あと10）`), `nation ${by}`);
  // upright / the card: the long words, unchanged
  assert.equal(H.raceLine({ you: you() }, t), 'あなた：世界会議 1/2・票 2（3票で選ばれる・フィヨルダルが反対票を2つ入れられます）・次の会議 ターン 123（あと10ターン）');
  assert.doesNotMatch(H.raceLine({ you: you(), rival: oneMore }, t, true), BANNED);
});

test('Q-LP69-1 (a): EN short form sideways (cut with CI\'s Linux fonts); non-council lines one text', () => {
  setLang('en');
  const t = H.TEXT.en;
  assert.equal(H.raceLine({ you: you() }, t, true), 'You: council 1/2 · votes 2/3 (Fjordal −2) · next turn 123 (in 10)');
  assert.equal(H.raceLine({ you: you(), rival: oneMore }, t, true), 'Race: Fjordal (captured 2/3 flag castles) — one more, then 20 turns · You: council 1/2 · votes 2/3 (Fjordal −2) · next turn 123 (in 10)');
  assert.equal(H.raceLine({ you: you(113, null) }, t, true), 'You: council 1/2 · votes 2/3 · next turn 113 (this turn)');
  assert.equal(H.raceLine({ you: you(112) }, t, true), 'You: council 1/2 · votes 2/3 (Fjordal −2) · turn 112 counting');
  assert.equal(H.raceLine({ you: you() }, t), 'You: council 1/2, 2 votes (3 needed; Fjordal can vote 2 against), next council turn 123 (in 10 turns)', 'upright: unchanged');
  assert.doesNotMatch(H.raceLine({ you: you(), rival: oneMore }, t, true), BANNED);
  setLang('ja');
  const castles = { you: { path: 'territory', nation: 3, k: 3, need: 3, long: 0, left: 12 }, rival: oneMore };
  assert.equal(H.raceHtml(castles, H.TEXT.ja), H.raceLine(castles, H.TEXT.ja), 'no council: one text, no spans');
  assert.equal(H.raceHtml({ you: you() }, H.TEXT.ja), '<span class="dg-race-full">あなた：世界会議 1/2・票 2（3票で選ばれる・フィヨルダルが反対票を2つ入れられます）・次の会議 ターン 123（あと10ターン）</span><span class="dg-race-side">あなた：会議 1/2・票2/3（フィヨルダル反対2）・次 t123（あと10）</span>');
});

test('Q-LP69-1 (a): the card writes raceHtml; the CSS shows the short words only sideways in the sheet layout (source)', () => {
  const src = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
  assert.match(src, /data-dg-race-path="\$\{esc\(m\.race\.rival\?\.path \?\? ''\)\}">\$\{raceHtml\(m\.race, t\)\}<\/p>/);
  assert.match(src, /\n#demo-goal \.dg-race>\.dg-race-side\{display:none\}\n/, 'hidden by default (upright, desktop, wide sideways)');
  const css = readFileSync(new URL('../demo/src/phonelayout.mjs', import.meta.url), 'utf8');
  const sheet = css.slice(css.indexOf('@media ${SIDE_SHEET}{\nbody.dpl-sideways-ok #demo-goal .dg-race{display:-webkit-box'));
  assert.match(sheet.slice(0, sheet.indexOf('\n}\n')), /body\.dpl-sideways-ok #demo-goal \.dg-race>\.dg-race-full\{display:none\}body\.dpl-sideways-ok #demo-goal \.dg-race>\.dg-race-side\{display:inline\}/);
});
