// goal-countdown-words (owner r0ze 2026-12-16 12:40 Q-V773-1 (a), inbox 2026-12-16-1240-r0ze-osusume-jld-of-vf-v773-v762.md;
// question 2026-12-16-1150-verify-pr773-questions.md): the War goal card's AI-rival win countdowns — "Warning: Borealis has
// held the unexplored marker long: it wins in 9 turns." with 5 turns left, "Held 20 turns, it wins." with 9…0 left, the
// flag-castle "wins in N turns unless you take one back" / "if nothing changes", the card's "Rival X: 3/3 — wins in N turns
// if nothing changes" — say, when the countdown is longer than the turns the war has left, that the rival "cannot win this
// way" / 「この道では勝てません」, without the push to take it back (and without the "what you can do now" tail). (r0ze 2026-12-27:
// said only when it is true — `out`, demowar.mjs outOfReach: the ranking at the war's end cannot make it the winner by that way
// either. Else the notice says that, with the push. Both are said with the page's late words, goalwords-late.mjs.) A countdown that
// fits stays a number and keeps its push. The rule is #773's own (clock.mjs pastWar, through pastWarTurns): = turns left → the
// number, +1 → words; outside the War nothing changes.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as C from '../../permutation-server/web/frontier/clock.mjs';
import { cardModel, cardHtml, goalAlerts, alertNotice, alertsNotice, lateWin, cannotWin, tellable, takeLateWords, TEXT } from '../demo/src/goalhud.mjs';
import { lateWords } from '../demo/src/goalwords-late.mjs';
import { outOfReach } from '../screens/demowar.mjs';

const off = () => { C.setTurnTerms(false); C.setWarLeft(null); setLang('ja'); };
afterEach(off);
const war = left => { C.setTurnTerms(true); C.setWarLeft(() => left); };
const SRC = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');

const EN_LATE = 'cannot win this way';
const JA_LATE = 'この道では勝てません';
const PUSH_EN = /take one back|Take it from them|You have no host|form a host|Your own race|march again/;
const PUSH_JA = /取り返さないと|奪いに行きましょう|軍勢はありません|軍勢を作|あなたの道は続いています|また進軍/;

// a player with no host and a reserve: the "what you can do now" tail would be added to a race warning
const CAN = { hosts: 0, ready: false, restTurn: null, reserve: 300, troops: { n: 200, now: false, turn: 137 }, own: { sci: { k: 2, need: 3 }, eco: null } };
// (`out`: it cannot be first in the ranking at the war's end by this way either)
const FULL = (left, out = true) => ({ key: `full:3:119:${left}`, kind: 'full', nation: 3, k: 3, need: 3, hold: 20, left, bell: 119, castle: null, ...(out ? { out } : {}) });
const HALF = (left, out = true) => ({ key: `expH:1:50:${left}`, kind: 'expHalf', nation: 1, left, bell: 60, castle: null, ...(out ? { out } : {}) });
// (asked before the late words are there, as in the page's first seconds)
war(5);
const EARLY = [FULL(5), FULL(9), FULL(9, false), HALF(9, false)].map(a => [lateWin(a), tellable(a)]);
off();
takeLateWords(lateWords);
// (whether a rival can still win by a way is the War's arithmetic; in the page the War's visuals hand it to the card: warvisuals-hud.mjs `out`)
globalThis.__wyllsWarFx = { out: outOfReach };

test('pastWarTurns is pastWar for whole turns: = turns left → false, +1 → true; never without turn terms or a known war', () => {
  for (const left of [75, 40, 9, 5, 1]) {
    war(left);
    assert.equal(C.pastWarTurns(left), false, `${left} of ${left}`);
    assert.equal(C.pastWarTurns(left + 1), true, `${left + 1} of ${left}`);
    assert.equal(C.pastWarTurns(left + 1), C.pastWar((left + 1) * C.BELL_SECS), 'the same rule as pastWar');
  }
  war(0);
  assert.equal(C.pastWarTurns(1), true, 'the war is over: any count is past it');
  war(5);
  for (const n of [0, null, undefined, NaN, 2.5, '9']) assert.equal(C.pastWarTurns(n), false, String(n));
  C.setWarLeft(null);
  assert.equal(C.pastWarTurns(500), false, 'war length not known: numbers');
  C.setTurnTerms(false); C.setWarLeft(() => 5);
  assert.equal(C.pastWarTurns(500), false, 'turn terms off (outside the War): numbers');
});

test('flag castles at the need: "wins in N turns unless you take one back" fits → number + push; longer → words, no push (EN + JA, both forms)', () => {
  for (const left of [18, 5, 1]) {
    war(left);
    // = turns left: the number, the push, and the tail
    const fit = alertNotice(FULL(left), CAN);
    assert.equal(lateWin(FULL(left)), false);
    assert.match(fit.words.en, new RegExp(`^Warning: Dunmar holds 3 of 3 flag castles and wins in ${left} turns? unless you take one back\\. You have 300 troops in reserve`));
    assert.ok(fit.words.ja.startsWith(`警告：ダンマールが旗の城を3つすべて持っています。取り返さないと${left}ターン後にダンマールの勝ちです。`), fit.words.ja);
    // +1: words, no push, no tail
    const late = alertNotice(FULL(left + 1), CAN);
    assert.equal(lateWin(FULL(left + 1)), true);
    assert.equal(late.words.en, `Warning: Dunmar holds 3 of 3 flag castles, but it ${EN_LATE}.`);
    assert.equal(late.words.ja, `警告：ダンマールが旗の城を3つすべて持っています。ただ、${JA_LATE}。`);
    assert.doesNotMatch(late.words.en, PUSH_EN); assert.doesNotMatch(late.words.ja, PUSH_JA);
    // the no-ask form (a player with nothing to answer with, Q-LP44-3) says the same once it is longer than the war
    const none = { ...CAN, reserve: 0 };
    assert.match(alertNotice(FULL(left), none).words.en, new RegExp(`wins in ${left} turns? if nothing changes\\. You have no host now`));
    assert.deepEqual(alertNotice(FULL(left + 1), none).words, late.words);
  }
});

test('the marker: "has held … long: it wins in N turns" → words past the war; the bug report\'s T70 case (9 with 5 left) (EN + JA)', () => {
  war(5);
  const n = alertNotice(HALF(9), CAN);
  assert.equal(n.words.en, `Warning: Borealis has held the unexplored marker long, but it ${EN_LATE}.`);
  assert.equal(n.words.ja, `警告：ボレアリスが未踏の印を長く守っています。ただ、${JA_LATE}。`);
  assert.doesNotMatch(n.words.en + n.words.ja, /9/);
  const six = alertNotice(HALF(6), CAN);
  assert.ok(six.words.en.includes(EN_LATE), '+1 (6 with 5 left): words');
  const fit = alertNotice(HALF(5), CAN);
  assert.match(fit.words.en, /^Warning: Borealis has held the unexplored marker long: it wins in 5 turns\. You have 300 troops in reserve/);
  assert.ok(fit.words.ja.startsWith('警告：ボレアリスが未踏の印を長く守っています。あと5ターンでボレアリスの勝ちです。'), fit.words.ja);
});

// the exploration record of the goal record before / after a look
const XRULES = { holdBells: 20, minTroops: 100 };
const xrec = (holder, held, since, turn) => ({ v: 1, kind: 'demo-goal', posted: 10, player: 2, turn, need: 3, rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, castles: [], progress: [],
  exploration: { rules: XRULES, holder, held, since, recent: [] } });

test('a rival plants on the marker: "Held 20 turns, it wins. Take it from them." → words, no push, when the hold is longer than the war (EN + JA)', () => {
  const told = (held, turn) => goalAlerts(xrec(null, 0, null, turn - 1), xrec(1, held, turn - held, turn));
  const [a] = told(0, 66);
  assert.equal(a.kind, 'expRival');
  assert.equal(a.left, 20, 'the turns it still needs');
  // the bug report's T66: 9 left, hold 20
  war(9);
  a.out = true;
  let n = alertNotice(a, CAN);
  assert.equal(n.words.en, `Warning: Borealis planted a claim on the unexplored marker, but it ${EN_LATE}.`);
  assert.equal(n.words.ja, `警告：ボレアリスが未踏の印に旗を立てました。ただ、${JA_LATE}。`);
  assert.doesNotMatch(n.words.en, PUSH_EN); assert.doesNotMatch(n.words.ja, PUSH_JA);
  assert.deepEqual(alertNotice(a, { ...CAN, reserve: 0 }).words, n.words, 'the no-ask form too');
  // = turns left: the number and the push
  war(20);
  n = alertNotice(a, CAN);
  assert.match(n.words.en, /^Warning: Borealis planted a claim on the unexplored marker\. Held 20 turns, it wins\. Take it from them\. You have 300 troops in reserve/);
  assert.ok(n.words.ja.startsWith('警告：ボレアリスが未踏の印に旗を立てました。20ターン守ると'), n.words.ja);
  assert.ok(n.words.ja.includes('奪いに行きましょう。'));
  war(19);
  assert.ok(alertNotice(a, CAN).words.en.includes(EN_LATE), '+1: words');
  // the page saw the plant 2 turns late (the judge runs behind): it needs 18 more — 18 left is a number
  const [b] = told(2, 68);
  assert.equal(b.left, 18);
  b.out = true;
  war(18);
  assert.match(alertNotice(b, CAN).words.en, /Held 20 turns, it wins\. Take it from them\./);
  war(17);
  assert.ok(alertNotice(b, CAN).words.en.includes(EN_LATE));
});

test('one notice for several warnings: the tail is said only when a race warning still fits the war', () => {
  const near = { key: 'near:4:119', kind: 'near', nation: 4, k: 2, need: 3, left: null, bell: 119, castle: null };
  war(5);
  const late = alertsNotice([FULL(9), HALF(8)], CAN);
  assert.ok(late.words.en.includes(EN_LATE));
  assert.doesNotMatch(late.words.en, PUSH_EN); assert.doesNotMatch(late.words.ja, PUSH_JA);
  // a warning that still asks (2 of 3 castles) keeps the tail once
  const mixed = alertsNotice([FULL(9), near], CAN);
  assert.equal((mixed.words.en.match(/You have 300 troops in reserve/g) ?? []).length, 1, mixed.words.en);
  // …and stands after the warning it answers, before the one that cannot come true (the browser run's T60 notice); the
  // late warning comes last whatever its urgency
  assert.equal(mixed.words.en, 'Warning: Ember now holds 2 of the 3 flag castles it needs. Take one back or it will soon race to win. You have 300 troops in reserve: form a host to answer. Your own race goes on: science 2/3 techs. ' + `Warning: Dunmar holds 3 of 3 flag castles, but it ${EN_LATE}.`);
  assert.equal(mixed.words.ja, '警告：エンバーが、勝利に必要な旗の城3つのうち2つを持っています。取り返さないと、まもなく勝利へ向かいます。控えに兵300がいます。軍勢にすれば応えられます。あなたの道は続いています：科学 技術2/3。' + `警告：ダンマールが旗の城を3つすべて持っています。ただ、${JA_LATE}。`);
  assert.equal(mixed.id, 'dg:near:4:119+full:3:119:9');
  // nothing late: the order and the tail as before (URGENT: 'full' before 'near', the tail last)
  war(9);
  const before = alertsNotice([near, FULL(9)], CAN);
  assert.equal(before.id, 'dg:full:3:119:9+near:4:119');
  assert.ok(before.words.en.endsWith('You have 300 troops in reserve: form a host to answer. Your own race goes on: science 2/3 techs.'), before.words.en);
});

// the card's rival line (the endgame-notices fixture: Dunmar 3/3, 2 held long, reach at 130, turn 120 → 10 turns)
const CASTLES = [
  { nation: 0, p: 1, q: 0, tile: 30, holder: 0, since: 0 },
  { nation: 1, p: 0, q: 1, tile: 30, holder: 0, since: 80 },
  { nation: 2, p: -1, q: 1, tile: 30, holder: 3, since: 70 },
  { nation: 3, p: -1, q: 0, tile: 30, holder: 3, since: 0 },
  { nation: 4, p: 0, q: -1, tile: 30, holder: 3, since: 60 },
];
const rec = () => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn: 120, turnSecs: 12, posted: 40, player: 0, castles: CASTLES,
  progress: [
    { nation: 0, captured: 1, capturedLong: 1, reachAt: null, castles: [{ p: 0, q: 1, tile: 30, from: 80, longAt: 100 }] },
    { nation: 3, captured: 3, capturedLong: 2, reachAt: 130, castles: [{ p: -1, q: 1, tile: 30, from: 70, longAt: 90 }, { p: 0, q: -1, tile: 30, from: 60, longAt: 80 }] },
  ],
  leader: 3, nextWave: 125, waveTroops: 400, late: false, result: null,
});

// (r0ze 2026-12-27) the same record in a war of `T` turns so far that has `left` more, where nation 5 has surely `share` of its great work
const inWar = (left, share) => { const g = rec(); return { ...g, war: { left, T: g.turn - g.posted, rules: { matchBells: g.turn - g.posted + left } }, paths: ['territory', 'economy'], economy: { sites: [{ nation: 5, share }] } }; };

test('the notice of a rival that cannot complete the way but may still be first at the war\'s end: it waits for the page\'s late words, then says that, with the push and what the player can do (EN + JA)', () => {
  war(5);
  const plant = { ...goalAlerts(xrec(null, 0, null, 65), xrec(1, 0, 66, 66))[0] };
  const three = [FULL(9, false), HALF(9, false), plant];
  assert.deepEqual(EARLY, [[false, true], [true, false], [true, false], [true, false]], 'not told without its words; one that fits is');
  for (const a of three) assert.deepEqual([lateWin(a), cannotWin(a), cannotWin({ ...a, out: true })], [true, false, true]);
  const en = ['Warning: Dunmar holds 3 of 3 flag castles. The war ends before 20 turns are up; if nobody wins first, the nation furthest along then wins. Take a castle back.',
    'Warning: Borealis has held the unexplored marker long. The war ends before the hold is complete; if nobody wins first, the nation furthest along then wins. Take it from them.',
    'Warning: Borealis planted a claim on the unexplored marker. The war ends before 20 turns are up; if nobody wins first, the nation furthest along then wins. Take it from them.'];
  const ja = ['警告：ダンマールが旗の城を3つすべて持っています。20ターン守る前に戦争が終わります。だれも先に勝たなければ、そのときいちばん進んだ国が勝ちます。城を1つ取り返しましょう。',
    '警告：ボレアリスが未踏の印を長く守っています。守り切る前に戦争が終わります。だれも先に勝たなければ、そのときいちばん進んだ国が勝ちます。奪いに行きましょう。',
    '警告：ボレアリスが未踏の印に旗を立てました。20ターン守る前に戦争が終わります。だれも先に勝たなければ、そのときいちばん進んだ国が勝ちます。奪いに行きましょう。'];
  three.forEach((a, i) => {
    assert.equal(tellable(a), true);
    const n = alertNotice(a, CAN);
    assert.ok(n.words.en.startsWith(en[i]) && n.words.en.includes('You have 300 troops in reserve'), n.words.en);
    assert.ok(n.words.ja.startsWith(ja[i]), n.words.ja);
    assert.doesNotMatch(n.words.en + n.words.ja, new RegExp(`${EN_LATE}|勝てません|wins in|\\b9\\b`));
    // (Q-LP44-3 (a): a player with nothing to answer with is told the fact, and asked for nothing)
    const bare = alertNotice(a, { ...CAN, reserve: 0 });
    assert.ok(bare.words.en.startsWith(en[i].replace(/ Take .*$/, '')) && !/Take /.test(bare.words.en), bare.words.en);
    assert.doesNotMatch(bare.words.ja, /取り返しましょう|奪いに行きましょう/);
  });
  // such a warning still asks: it stands with the others, before one that cannot come true, with what the player can do after it
  const two = alertsNotice([{ ...HALF(8), key: 'x' }, FULL(9, false)], CAN);
  assert.equal(two.id, 'dg:full:3:119:9+x');
  assert.match(two.words.en, /^Warning: Dunmar holds 3 of 3 .* Take a castle back\. You have 300 troops in reserve.* Warning: Borealis has held the unexplored marker long, but it cannot win this way\.$/);
  assert.match(two.words.ja, /^警告：ダンマールが.*城を1つ取り返しましょう。.*300.*警告：ボレアリスが未踏の印を長く守っています。ただ、この道では勝てません。$/);
});

test('the card\'s rival line: "wins in 10 turns if nothing changes" with 10 left, words with 9 left (EN + JA); outside the War as before', () => {
  setLang('en');
  assert.ok(cardHtml(cardModel(rec()), TEXT.en).includes('Rival Dunmar: 3/3 — wins in 10 turns if nothing changes'), 'outside the War');
  war(10);
  assert.ok(cardHtml(cardModel(rec()), TEXT.en).includes('Rival Dunmar: 3/3 — wins in 10 turns if nothing changes'), '= turns left');
  war(9);
  let html = cardHtml(cardModel(inWar(9, 0.95)), TEXT.en);
  assert.ok(html.includes(`Rival Dunmar: 3/3 — ${EN_LATE}`), html);
  // (two of the three are held long by the end: 2.5 of 3 — more than 0.8 of a great work, less than 0.95)
  assert.ok(cardHtml(cardModel(inWar(9, 0.8)), TEXT.en).includes('Rival Dunmar: 3/3 — may win in the final ranking'));
  assert.doesNotMatch(html, /wins in 10 turns/);
  setLang('ja');
  war(10);
  assert.ok(cardHtml(cardModel(rec()), TEXT.ja).includes('ライバル ダンマール：3/3（このままだと10ターン後に勝利）'));
  war(9);
  html = cardHtml(cardModel(inWar(9, 0.95)), TEXT.ja);
  assert.ok(html.includes(`ライバル ダンマール：3/3（${JA_LATE}）`), html);
  assert.ok(cardHtml(cardModel(inWar(9, 0.8)), TEXT.ja).includes('ライバル ダンマール：3/3（最後の順位で勝つかもしれません）'));
  // a rival being judged (all held long) stays "the result comes …", whatever the war has left
  war(0);
  const judged = { ...rec(), progress: [rec().progress[0], { ...rec().progress[1], capturedLong: 3, reachAt: 118 }] };
  assert.match(cardHtml(cardModel(judged), TEXT.ja), /data-dg-rival-confirming="1"/);
});

test('the war\'s left is read from the same goal record as the countdown (the page clock may lag while turns pass fast)', () => {
  // the browser run's T60 case: a plant told with 15 left in the record while the page's own clock still said 20
  war(20);
  const [a] = goalAlerts(xrec(null, 0, null, 59), { ...xrec(1, 0, 60, 60), war: { left: 15 } });
  assert.equal(a.warLeft, 15);
  assert.equal(lateWin(a), true, 'the record says 15 left: 20 is longer');
  assert.ok(alertNotice({ ...a, out: true }, CAN).words.en.includes(EN_LATE));
  // = the record's left: the number
  const [b] = goalAlerts(xrec(null, 0, null, 54), { ...xrec(1, 0, 55, 55), war: { left: 20 } });
  war(15);
  assert.match(alertNotice(b, CAN).words.en, /Held 20 turns, it wins\. Take it from them\./);
  // the flag-castle and half-hold alerts carry it too; a record without a war (classic): null, the page's own
  for (const x of [FULL(9), HALF(9)]) assert.equal(lateWin({ ...x, warLeft: 8 }), true);
  for (const x of [FULL(9), HALF(9)]) assert.equal(lateWin({ ...x, warLeft: 9 }), false);
  assert.equal(goalAlerts(xrec(null, 0, null, 59), xrec(1, 0, 60, 60))[0].warLeft, null);
  // the card: its own strip's left (the record's), not the page's
  war(30);
  setLang('en');
  const g = inWar(9, 0.95);
  const m = cardModel(g);
  assert.equal(m.war.left, 9);
  assert.ok(cardHtml(m, TEXT.en).includes(`Rival Dunmar: 3/3 — ${EN_LATE}`), 'the record says 9 left: 10 is longer');
  assert.ok(cardHtml(cardModel({ ...g, war: { ...g.war, left: 10 } }), TEXT.en).includes('Rival Dunmar: 3/3 — wins in 10 turns if nothing changes'), '= the record\'s left: the number');
  // outside turn terms a record's left changes nothing
  C.setTurnTerms(false);
  assert.equal(lateWin({ ...FULL(9), warLeft: 1 }), false);
  assert.equal(C.pastWarTurns(9, 1), false);
});

test('outside the War (turn terms off) every countdown stays a number, however long', () => {
  C.setWarLeft(() => 1);
  for (const a of [FULL(500), HALF(500)]) {
    assert.equal(lateWin(a), false);
    assert.doesNotMatch(alertNotice(a, CAN).words.en, new RegExp(EN_LATE));
  }
});

test('the rule is #773\'s helper, not a copy: goalhud reads clock.mjs pastWarTurns; no wallet / connect / sign-up words in the new lines', () => {
  // (war-per-turn-rates: the same import also brings turnTermsOn and perTurnRate — the War's per-turn rates)
  assert.match(SRC, /import \{ pastWarTurns(?:, \w+)* \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/clock\.mjs';/);
  assert.doesNotMatch(SRC, /warTurnsLeft\(|setWarLeft/, 'goalhud does not read the war length itself');
  const clock = readFileSync(new URL('../../permutation-server/web/frontier/clock.mjs', import.meta.url), 'utf8');
  assert.match(clock, /export const pastWarTurns = \(n, left = null\) => turnTermsOn\(\) && Number\.isInteger\(n\) && n > 0\n  && pastWar\(n \* BELL_SECS, Number\.isInteger\(left\) && left >= 0 \? left : warTurnsLeft\(\)\);/);
  assert.match(clock, /export function pastWar\(secs, left = warTurnsLeft\(\)\) \{\n  return left !== null && turnsFor\(secs\) > left;\n\}/, '#773\'s rule, one place');
  for (const l of ['en', 'ja']) {
    const t = TEXT[l];
    const lines = [t.warnFullLate('X', 3), t.warnExpHalfLate('X'), t.warnExpPlantedLate('X'), t.rivalLate('X', 3, 3)].join(' ');
    assert.doesNotMatch(lines, /wallet|connect|sign.?up|ウォレット|接続|登録/i, l);
  }
});
