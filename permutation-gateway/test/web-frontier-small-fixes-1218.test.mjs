// small-fixes-1218 (r0ze 2026-12-18 01:00 「ぜんぶおすすめ」 item 1 ★, inbox 2026-12-18-0100-r0ze-all-star-kansei.md): four
// small follow-ups. Display / docs only; no rule or balance change.
//   - D-verify-pr794-2: the War card's rival line ("Rival Dunmar: 3/3 — wins in 10 turns …") read clock.mjs turn terms,
//     which app.mjs turns on after the card's first paint: that paint could say the number where the War says "cannot win
//     this way before the war ends". goalhud cardPastWar reads the card's own War record (m.war.left) as warTerms does.
//   - D-verify-pr794-3: phonelayout.mjs's CSS-template comments (SIDE_SHEET / SHORT_SHEET) still placed the card "left of
//     World"; the demo has had no World button since infinite-zoomout.
//   - D-goal-card-turns-3: after the result the goal record's war.T / war.left moved on with the world (T 85 in a 75-turn
//     war). They stand at the end turn the dial says (demowar.mjs endBell); every visible line stays as #795 decided.
//   - D-verify-pr795-2: demoEnded(FS) covers the classic demo's result too, so after a classic result the dial's card has
//     no "Next turn" part (Q-GCT-3 (a)). Not changed: pinned here and written in PLAY-DEMO.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as C from '../../permutation-server/web/frontier/clock.mjs';
import * as APP from '../../permutation-server/web/frontier/app.mjs';
import { setMatch, matchChip, chipMatch } from '../../permutation-server/web/frontier/matchturn.mjs';
import { renderDialCard } from '../../permutation-server/web/frontier/hud/dialcard.mjs';
import * as turnlist from '../../permutation-server/web/frontier/hud/turnlist.mjs';
import { demoEnded } from '../../permutation-server/web/frontier/onboarding.mjs';
import { warRecord, endBell, DEMO_WAR, worldLeft } from '../screens/demowar.mjs';
import { lateToWin } from '../demo/src/warvisuals.mjs';
import { cardModel, cardHtml, cardPastWar, warMatch, warStripModel, warStripHtml, TEXT, warLeftOf, takeLateWords } from '../demo/src/goalhud.mjs';
import { outOfReach } from '../screens/demowar.mjs';
import { lateWords } from '../demo/src/goalwords-late.mjs';

afterEach(() => { C.setTurnTerms(false); C.setWarLeft(null); setMatch(null); setLang('ja'); });
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const flat = m => [].concat(m).join('');
const text = m => flat(m).replace(/<[^>]+>/g, '');

// ------------------------------------------------------------------ D-verify-pr794-2: the rival line on the first paint
// (goal-countdown-words' fixture: Dunmar 3/3, 2 held long, reach at 130, turn 120 → wins in 10 turns)
const CASTLES = [
  { nation: 0, p: 1, q: 0, tile: 30, holder: 0, since: 0 },
  { nation: 1, p: 0, q: 1, tile: 30, holder: 0, since: 80 },
  { nation: 2, p: -1, q: 1, tile: 30, holder: 3, since: 70 },
  { nation: 3, p: -1, q: 0, tile: 30, holder: 3, since: 0 },
  { nation: 4, p: 0, q: -1, tile: 30, holder: 3, since: 60 },
];
const rec = war => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn: 120, turnSecs: 12, posted: war ? 120 - war.T : 40, player: 0, castles: CASTLES,
  progress: [
    { nation: 0, captured: 1, capturedLong: 1, reachAt: null, castles: [{ p: 0, q: 1, tile: 30, from: 80, longAt: 100 }] },
    { nation: 3, captured: 3, capturedLong: 2, reachAt: 130, castles: [{ p: -1, q: 1, tile: 30, from: 70, longAt: 90 }, { p: 0, q: -1, tile: 30, from: 60, longAt: 80 }] },
  ],
  leader: 3, nextWave: 125, waveTroops: 400, late: false, result: null, ...(war ? { war } : {}),
});
// (r0ze 2026-12-27: what stands there when the count is longer than the war — "cannot win this way" only when it is true, else that
//  it may win in the final ranking; this record has no nation that is surely further along, and before the page's late words are here
//  the line says the castles alone. The calculation is the War's, handed to the card by the War's visuals: warvisuals-hud.mjs `out`)
globalThis.__wyllsWarFx = { out: outOfReach };
const RIVAL_LATE = { en: 'Rival Dunmar: 3/3 — may win in the final ranking', ja: 'ライバル ダンマール：3/3（最後の順位で勝つかもしれません）' };
const RIVAL_BARE = { en: '>Rival Dunmar: 3/3<', ja: '>ライバル ダンマール：3/3<' };
const RIVAL_NUM = { en: 'Rival Dunmar: 3/3 — wins in 10 turns if nothing changes', ja: '10' };

test('D-verify-pr794-2: the War card\'s first paint (turn terms not on yet) says the rival line as it will once they are on', () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    const g = rec({ left: 9, T: 66, rules: { matchBells: 75 } });
    C.setTurnTerms(false);
    if (l === 'en') { for (const k of ['en', 'ja']) { setLang(k); assert.ok(cardHtml(cardModel(g), TEXT[k]).includes(RIVAL_BARE[k]), `${k}: without the late words`); } takeLateWords(lateWords); setLang(l); }
    const first = cardHtml(cardModel(g), TEXT[l]);
    assert.ok(first.includes(RIVAL_LATE[l]), `${l}: first paint: the late form (record: 9 left, the rival 10)`);
    C.setTurnTerms(true);
    assert.equal(cardHtml(cardModel(g), TEXT[l]), first, `${l}: the same card once turn terms are on`);
    // a count that fits the war stays a number (= the record's left)
    C.setTurnTerms(false);
    const fits = cardHtml(cardModel(rec({ left: 10, T: 65, rules: { matchBells: 75 } })), TEXT[l]);
    assert.ok(!fits.includes(RIVAL_LATE[l]), `${l}: 10 of 10 left: no late form`);
    if (l === 'en') assert.ok(fits.includes(RIVAL_NUM.en));
  }
});

test('D-verify-pr794-2: the classic card (no war record, turn terms off) keeps the number however long; cardPastWar is pastWarTurns there', () => {
  setLang('en');
  C.setWarLeft(() => 1);
  assert.ok(cardHtml(cardModel(rec(null)), TEXT.en).includes(RIVAL_NUM.en));
  assert.equal(cardPastWar({}, 500), false);
  assert.equal(cardPastWar({ war: { left: null } }, 500), false, 'the War before its length is read: the number');
  for (const n of [0, null, 2.5, '9']) assert.equal(cardPastWar({ war: { left: 1 } }, n), false, String(n));
  assert.equal(cardPastWar({ war: { left: 9 } }, 10), true);
  assert.equal(cardPastWar({ war: { left: 9 } }, 9), false);
  // under turn terms it is clock.mjs pastWarTurns itself (#773's rule, one place)
  C.setTurnTerms(true); C.setWarLeft(() => 20);
  for (const [m, n] of [[{ war: { left: 9 } }, 10], [{ war: { left: 9 } }, 9], [{}, 21], [{}, 20], [{ war: { left: null } }, 21]]) assert.equal(cardPastWar(m, n), C.pastWarTurns(n, m.war?.left));
  const src = read('../demo/src/goalhud.mjs');
  assert.match(src, /cardPastWar\(m, r\.left\) \? \(r\.out \? t\.rivalLate : t\.rivalRank \?\? t\.rival\)/);
  assert.doesNotMatch(src, /pastWarTurns\(r\.left/, 'the card line no longer reads the page\'s turn terms alone');
});

// ------------------------------------------------------------------ D-verify-pr794-3: phonelayout comments
test('D-verify-pr794-3: phonelayout.mjs\'s shipped CSS comments no longer place the card beside a World button', () => {
  const src = read('../demo/src/phonelayout.mjs');
  assert.doesNotMatch(src, /left of World\b/);
  assert.doesNotMatch(src, /the demo\s+tag, World\)/);
});

// ------------------------------------------------------------------ D-goal-card-turns-3: the record stands at the end turn
const POSTED = 43;
const goal = (now, end = null, extra = {}) => {
  const result = end === null ? null : { state: 'lost', bell: end, nations: [4], ...extra };
  return { turn: now, posted: POSTED, player: 2, paths: ['territory'], need: 3, progress: [], castles: [], war: warRecord(DEMO_WAR, now, POSTED, null, result), result };
};

test('D-goal-card-turns-3: after the result war.T / war.left stand at the end turn the dial says (loss T65, win T30, time-up T75)', () => {
  for (const [endT, later] of [[65, 0], [65, 7], [30, 40], [75, 10], [0, 3]]) {
    const g = goal(POSTED + endT + later, POSTED + endT);
    assert.equal(g.war.T, endT, `end T${endT} +${later}: T`);
    assert.equal(g.war.left, 75 - endT, `end T${endT} +${later}: left`);
    assert.equal(g.war.T + g.war.left, 75);
    // the dial's own number (overChip → chipMatch) is the same
    setMatch(warMatch(g, true));
    const dial = chipMatch(APP.overChip(matchChip({ bell: POSTED + endT + later, secondsLeft: 300, beforeGenesis: false, ended: false }), { state: 'lost', bell: g.result.bell }));
    assert.equal(g.war.T, dial.T);
    setMatch(null);
  }
  // a time-up judged a turn late (T76): the end turn is the match's last, as the dial
  const late = goal(POSTED + 85, POSTED + 76);
  assert.deepEqual([late.war.T, late.war.left], [75, 0]);
  // before a result: moves with the world as before
  for (const T of [0, 30, 74]) assert.deepEqual([goal(POSTED + T).war.T, goal(POSTED + T).war.left], [T, 75 - T]);
  assert.deepEqual(warRecord(DEMO_WAR, POSTED + 40, POSTED), warRecord(DEMO_WAR, POSTED + 40, POSTED, null, null));
  // a result with no bell (an old save) or before the posting: as before
  assert.equal(endBell(POSTED + 80, POSTED, { state: 'lost' }), POSTED + 80);
  assert.equal(endBell(POSTED + 80, null, { state: 'lost', bell: POSTED + 60 }), POSTED + 80);
  assert.equal(endBell(POSTED + 80, POSTED, { state: 'lost', bell: POSTED - 1 }), POSTED + 80);
});

test('D-goal-card-turns-3: the card says exactly what #795 decided whether the record moves on or stands (EN/JA, practice and online)', () => {
  const moving = (now, end, extra = {}) => ({ ...goal(now, end, extra), war: warRecord(DEMO_WAR, now, POSTED) });
  for (const [now, end, extra, en] of [
    [POSTED + 72, POSTED + 65, {}, 'Game over at turn 65/75'],
    [POSTED + 70, POSTED + 30, { state: 'won' }, 'Game over at turn 30/75'],
    [POSTED + 85, POSTED + 75, { timeout: true }, 'Game over at turn 75/75'],
  ]) {
    for (const online of [false, true]) {
      if (online) globalThis.__wyllsOnlineSeat = 1; else delete globalThis.__wyllsOnlineSeat;
      for (const l of ['en', 'ja']) {
        const a = warStripHtml(warStripModel(goal(now, end, extra)), TEXT[l], {}), b = warStripHtml(warStripModel(moving(now, end, extra)), TEXT[l], {});
        assert.equal(a, b, `${l} ${online ? 'online' : 'practice'} T${end - POSTED}`);
        if (l === 'en') assert.ok(a.includes(en));
        assert.match(a, /data-dg-war-left="0"/);
      }
    }
  }
  delete globalThis.__wyllsOnlineSeat;
  const lw = read('../screens/liveworld.mjs');
  assert.match(lw, /DW\.warRecord\(WAR, b, GOAL\.posted, WAR_ST\.guardsLeft, GOAL\.result\)/, 'the page\'s record passes its result');
});

// ------------------------------------------------------------------ D-verify-pr795-2: the classic demo after its result
test('D-verify-pr795-2 (pinned, unchanged): after a classic result the dial says "Turn N · Game Over" and its card has no "Next turn" part', () => {
  setLang('ja');
  // the classic demo: FS.sample.demo without a war; goalhud.mjs sets FS.demoEnded for any won/lost result
  const FS = end => ({ sample: { demo: { war: false } }, demoEnded: end });
  assert.equal(demoEnded(FS({ state: 'lost', bell: 152 })), 'lost');
  assert.equal(demoEnded(FS({ state: 'won', bell: 152 })), 'won');
  assert.equal(demoEnded({ demoEnded: { state: 'lost', bell: 152 } }), null, 'a real world: never');
  const NEXT = [{ icon: 'seal', text: 'あなたの軍勢が森に着きます' }];
  const at = nowBell => ({ mode: 'play', nowBell, orders: [{ id: 'o1', kind: 'garrison', turn: nowBell, n: 50, state: 'accepted' }], feed: [{ id: 'f1', kind: 'build', bell: nowBell, p: 2, q: 0, text: '州 -2,2にエンバーの軍勢が着きました' }] });
  const chip = bell => ({ bell, secondsLeft: 300, beforeGenesis: false, ended: false });
  // no match is set (classic): the dial says the world turn
  const onEnd = turnlist.renderTurnList(turnlist.turnModel(at(152), { next: NEXT, endBell: 152 }));
  const endCard = flat(renderDialCard(APP.overChip(chip(152), { state: 'lost', bell: 152 }), NEXT, onEnd));
  assert.match(text(endCard), /ターン 152ゲーム終了/);
  assert.match(endCard, /このターンに出した命令/);
  assert.doesNotMatch(endCard, /次のターンで|森に着きます/);
  const past = turnlist.renderTurnList(turnlist.turnModel(at(158), { next: NEXT, endBell: 152 }));
  const pastCard = flat(renderDialCard(APP.overChip(chip(158), { state: 'lost', bell: 152 }), NEXT, past));
  assert.match(text(pastCard), /ターン 152ゲーム終了/);
  assert.doesNotMatch(pastCard, /次のターンで|このターンに|ターン 158/);
  // before the result: the classic card as ever
  assert.match(flat(turnlist.renderTurnList(turnlist.turnModel(at(140), { next: NEXT }))), /次のターンで.*森に着きます/s);
  // the page reads demoEnded alone (no war check) for the end bell — what makes the classic demo the same
  const app = read('../../permutation-server/web/frontier/app.mjs');
  assert.match(app, /\n  const endBell = demoEnded\(FS\) && Number\.isInteger\(FS\.demoEnded\?\.bell\) \? FS\.demoEnded\.bell : null;\n/);
  const ob = read('../../permutation-server/web/frontier/onboarding.mjs');
  assert.match(ob, /const s = FS\?\.sample\?\.demo \? FS\.demoEnded\?\.state : null;/);
  for (const f of ['../../docs/frontier/PLAY-DEMO.md', '../../docs/frontier/PLAY-DEMO.ja.md']) assert.match(read(f), /\?classic=1/);
  assert.match(read('../../docs/frontier/PLAY-DEMO.md'), /does the same in the classic demo \(`\?classic=1`\) after its own result/);
});

// ------------------------------------------------------------------ verify-pr796 (D-verify-pr796-1): the other readers of war.left
// After a result the map's "in check" disc, the strip's rows and the AI's "Stop the leader" words (warvisuals.mjs lateToWin /
// stopLate) and the race alerts (goalhud.mjs warLeftOf) kept reading g.war.left, which now stands at the end turn: a check
// with 5 turns to win at world T72 after a T65 loss would have kept its number (10 left) where it said the late words (3
// left). They read the world's own turns left (demowar.mjs worldLeft), as before small-fixes-1218.
test('verify-pr796: after a result the threat marks and race alerts keep the world\'s own turns left (as before); before it unchanged', () => {
  C.setTurnTerms(true);
  const g = goal(POSTED + 72, POSTED + 65);
  assert.deepEqual([g.war.T, g.war.left], [65, 10], 'the record stands at the end turn');
  assert.equal(worldLeft(g), 3);
  assert.equal(warLeftOf(g), 3);
  assert.equal(lateToWin(g, 5), true, 'a check 5 turns from winning at world T72: the late words, as before');
  assert.equal(lateToWin(g, 3), false);
  for (const [now, end] of [[POSTED + 66, POSTED + 65], [POSTED + 80, POSTED + 65], [POSTED + 85, POSTED + 75], [POSTED + 40, POSTED + 30], [POSTED + 30, null], [POSTED + 74, null]]) {
    const x = goal(now, end), old = warRecord(DEMO_WAR, now, POSTED).left;
    assert.equal(worldLeft(x), old, `world T${now - POSTED}, end ${end === null ? '-' : end - POSTED}: the old moving left`);
    assert.equal(warLeftOf(x), old);
    for (const n of [1, 3, 5, 9, 10, 11, 20]) assert.equal(lateToWin(x, n), C.pastWarTurns(n, old));
  }
  assert.equal(worldLeft({}), null); assert.equal(warLeftOf({}), null);
  assert.equal(worldLeft({ war: { left: 7 } }), 7, 'no result: the record as it is');
});
