// fix-loop48 (reports/loop-play48.md §BREAK): the walletless demo's race line under the goal card's header.
//   BREAK-2  the turn the PLAYER learns its 3rd tech, the line said a RIVAL at 2/3 techs was "confirming its win" (4 of 4
//            science wins): sciLeft clamped an estimate that fell below 0 — the player's tech made the rival's missing one
//            20 % cheaper — to 0, and 0 reads "its win is being confirmed". Now a nation short of a tech is ≥ 1 turn away,
//            and once the player's own win is reached a rival is named only if its own win is reached too.
//   BREAK-1  a phone held sideways (667x375): the card stood at 150 px, the resting sheet at 170 px — the race line was
//            always under the sheet. The card stands in the map's strip (phonelayout.mjs SIDE_TOP) and fit() lifts it when
//            a long line would reach the sheet (sideTop / sideLift). The browser half: demo/race-side-check.mjs.
// Keyless: pure functions over hand-made goal records, and the sources.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';
import * as P from '../demo/src/phonelayout.mjs';

// (namespace imports: on main each behaviour's test fails on its own — a missing export is undefined)
const { TEXT, raceModel, raceLine, sciLeft, scienceModel, cardModel, cardHtml } = H;
afterEach(() => setLang('ja'));
const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');

// research as the demo runs it (screens/demoscience.mjs: cost 60, −20 % for each nation that knew the tech before, ≤ 3)
const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3 };
const techs = known => [0, 1, 2, 3].map(i => ({ id: i, key: `t${i}`, cost: 60, pledged: 0, known: known.includes(i), first: null, knownBy: [] }));
const none = () => [null, null, null, null];
/**
 * The player (Aster, 0) on the science path; Borealis (1) learned two techs at 70 and 100 and has none since. `mine` the
 * player's learn bells, `rival` Borealis's.
 */
const rec = ({ turn, mine, rival = [70, 100, null, null], result = null, progress = [] }) => {
  const at = [mine, rival, none(), none(), none(), none()];
  const k = a => a.filter(Number.isInteger).length;
  return { v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 40, player: 0,
    castles: [], progress, leader: null, nextWave: null, waveTroops: 0, late: false, result,
    science: { rules: RULES, start: 40, at, known: at.map(k), village: 0, perHour: 12, techs: techs(mine.map((b, i) => (Number.isInteger(b) ? i : -1)).filter(i => i >= 0)) },
    paths: ['territory', 'science'], favours: ['science', 'science', 'territory', 'territory', 'territory', 'territory'] };
};
const CONFIRMING = { en: /its win is being confirmed/, ja: /勝ちを確かめています/ };

// (fix-race-sci: the rival's count is now a replay of the world's own research (goalhud sciRange); a record a steady AI
//  cannot make — Borealis at 70 and 100 and nothing by 132, or a player who learned its techs first — gives no count. The
//  BREAK-2 cases below use the demo's own pace: research from 43, Borealis 10 science an hour = a tech every 36 turns,
//  the player learning its first two techs 11 turns after it — a learn a turn after the rival's could have been the one that made the rival's tech cheaper, at a slower rate, and gives no count)
const steady = ({ turn, mine, rival = [79, 115, null, null] }) => {
  const g = rec({ turn, mine, rival });
  g.science.start = 43;
  return g;
};
test('fix-loop48 BREAK-2: the turn the player learns its 3rd tech, no rival at 2/3 is "confirming its win" (EN + JA)', () => {
  // the turn before: the player at 2/3, Borealis 2/3 — its third tech at 151 (115 + 36) if nobody learns again; the player
  // researches and lacks the techs Borealis lacks (its own third makes Borealis's cheaper), so no count: Borealis is named
  // by the soonest it may win (fix-race-sci)
  const before = steady({ turn: 139, mine: [90, 126, null, null] });
  assert.deepEqual([raceModel(before).rival.nation, raceModel(before).rival.path, raceModel(before).rival.left, raceModel(before).rival.soon], [1, 'science', null, 12]);
  assert.equal(H.sciRange(scienceModel(before), 1, 139).exact, true);
  // the same turn the player learns its third tech (turn 140): Borealis still knows 2 techs
  const won = steady({ turn: 140, mine: [90, 126, 140, null] });
  assert.equal(H.ownWinReached(won), true);
  const r = raceModel(won);
  assert.equal(r.you.path, 'science'); assert.equal(r.you.left, 0);
  assert.equal(r.rival, null, 'a rival still on its way is not named once the player\'s own win is reached');
  for (const l of ['en', 'ja']) {
    setLang(l);
    const line = raceLine(r, TEXT[l]);
    assert.doesNotMatch(line, CONFIRMING[l], `${l}: ${line}`);
    assert.equal(line, l === 'en' ? 'You: science 3/3, being confirmed' : 'あなた：科学 3/3（確かめています）');
    // the card's own markup: the race line says it, and names no rival nation
    const html = cardHtml(cardModel(won), TEXT[l], { folded: true });
    assert.match(html, /<p class="dg-race" data-dg-race="" data-dg-race-path="">/);
    assert.doesNotMatch(html.slice(html.indexOf('dg-race'), html.indexOf('<div class="dg-body">')), CONFIRMING[l]);
  }
  // the whole stretch from the win to the result screen (≤ 3 turns): never the rival "confirming"
  for (let t = 140; t <= 144; t++) { setLang('en'); assert.doesNotMatch(raceLine(raceModel({ ...won, turn: t }), TEXT.en), CONFIRMING.en, `turn ${t}`); }
});

test('fix-loop48 BREAK-2: sciLeft is 0 only for a nation that knows the need — one short of a tech is ≥ 1 turn away', () => {
  // the player's tech made Borealis's missing one cheaper (48: 41 of it pledged by 140): ≥ 1 turn, never 0
  const won = steady({ turn: 140, mine: [90, 126, 140, null] });
  assert.ok(sciLeft(scienceModel(won), 1, 140) >= 1, String(sciLeft(scienceModel(won), 1, 140)));
  // a rival "behind its own pace" (70 and 100, nothing by 139: no steady AI does that): no count at all, and never
  // "confirmed" (turn 139: was 0 before fix-loop48, "about 1 turn" after it)
  const late = rec({ turn: 139, mine: [60, 80, null, null] });
  assert.equal(sciLeft(scienceModel(late), 1, 139), null);
  const r = raceModel(late);
  assert.deepEqual([r.rival.nation, r.rival.left], [1, null]);
  setLang('en');
  assert.match(raceLine(r, TEXT.en), /^Race: Borealis leads \(science 2\/3\) · /);
  setLang('ja');
  assert.doesNotMatch(raceLine(r, TEXT.ja), CONFIRMING.ja);
  // a nation that knows the need: 0, its win is being confirmed (unchanged)
  const three = rec({ turn: 139, mine: [60, 80, null, null], rival: [70, 100, 130, null] });
  assert.equal(sciLeft(scienceModel(three), 1, 139), 0);
  setLang('en');
  assert.match(raceLine(raceModel(three), TEXT.en), /^Race: Borealis \(science 3\/3\) — its win is being confirmed · /);
});

test('fix-loop48 BREAK-2: a rival whose own win is reached is still named next to the player\'s — both are judged', () => {
  // the same turn both nations reach 3 techs
  const both = rec({ turn: 133, mine: [60, 80, 133, null], rival: [70, 100, 133, null] });
  const r = raceModel(both);
  assert.deepEqual([r.rival.nation, r.rival.left, r.you.left], [1, 0, 0]);
  setLang('en');
  assert.equal(raceLine(r, TEXT.en), 'Race: Borealis (science 3/3) — its win is being confirmed · You: science 3/3, being confirmed');
  // a rival holding all its castles long (reachAt passed) while the player's science is reached: named, confirming
  const castles = rec({ turn: 133, mine: [60, 80, 133, null], progress: [{ nation: 3, captured: 3, capturedLong: 3, reachAt: 132, castles: [1, 2, 4].map(p => ({ p, q: 0, tile: 30, since: 90, from: 90, longAt: 110 })) }] });
  assert.deepEqual([raceModel(castles).rival.nation, raceModel(castles).rival.path, raceModel(castles).rival.left], [3, 'territory', 0]);
});

test('fix-loop48 BREAK-1: sideways the card stands in the map\'s strip above the resting sheet; a long race line is lifted', () => {
  const { SIDE_TOP, SIDE_TOP_MIN } = P, sideTop = (...a) => P.sideTop(...a);
  assert.equal(SIDE_TOP, 98); assert.equal(SIDE_TOP_MIN, 56);
  // 667x375 measured: the sheet's top at 170 (168 in JA); a one-line race line ends at 150, two lines at ~166
  assert.equal(sideTop(98, 150, 170), 98);
  assert.equal(sideTop(98, 166, 170), 98);
  // three lines end at 180: lifted by what reaches the sheet (foot − 2), back down when the line is short again
  assert.equal(sideTop(98, 180, 170), 86);
  assert.equal(sideTop(86, 150, 170), 98);
  // never above the top bar's foot
  assert.equal(sideTop(98, 300, 170), 56);
  // no sheet measured: its CSS place
  assert.equal(sideTop(98, 180, 0), 98);
  // the rules: only sideways (the media query and "Continue sideways anyway"); goalhud.mjs fit() calls it
  const pl = src('../demo/src/phonelayout.mjs'), hud = src('../demo/src/goalhud.mjs');
  assert.match(pl, /body\.dpl-sideways-ok #demo-goal\{top:\$\{SIDE_TOP\}px;left:58px;/);
  const side = pl.indexOf('@media ${SIDEWAYS}{\nbody.dpl-sideways-ok .panel'), close = pl.indexOf('\n}\n', side);
  assert.ok(side > 0 && pl.indexOf('body.dpl-sideways-ok #demo-goal{') > side && pl.indexOf('body.dpl-sideways-ok #demo-goal{') < close, 'inside the sideways media block');
  assert.match(pl, /const side = !!globalThis\.matchMedia\?\.\(SIDEWAYS\)\.matches && !!doc\.body\?\.classList\.contains\('dpl-sideways-ok'\);/);
  assert.match(hud, /sideLift\(card, doc\);/);
});
