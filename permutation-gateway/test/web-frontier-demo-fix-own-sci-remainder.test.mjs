// fix-own-sci-remainder (verify-pr455 §2, D-verify-pr455-1): the player's own science "about N turns" (goalhud
// ownSciJudged, #455) was exact in only 37–39 % of looks and otherwise 1 turn long: the forward play gave the turn being
// looked at only what the village had banked by now, and a full turn's growth only from the next turn. The science the
// village still makes in the REST of the current turn was not counted.
// Now the goal record carries `science.villageEnd` (liveworld.mjs goalRecord: the same accrual as `village`, read at the
// bell's last second be(b) − 1, to the milli), and ownSciJudged starts the turn being looked at from it. Display only:
// who wins is not touched, and a rival's lines are the same (the field is the player's own village). The count assumes
// the village goes to research by each turn's end: a player who contributes at random moments reads it 1 turn early in
// ~16 % of steady looks (#455: 1.7 %) — Q-FOSR-1 for r0ze (reports/fix-own-sci-remainder.md).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';

afterEach(() => setLang('ja'));
const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3 };
const none = () => [null, null, null, null];
/** A goal record with no science nation (so the count is by hand): Aster knows techs 0 and 1, has 17 on tech 2, 8 an hour. */
const rec = ({ turn = 100, village = 0, villageEnd, perHour = 8, pledged = 17 } = {}) => {
  const at = [[60, 80, null, null], none(), none(), none(), none(), none()];
  return {
    v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 43, player: 0,
    castles: [], progress: [], leader: null, nextWave: null, waveTroops: 0, late: false, result: null,
    science: { rules: RULES, start: 43, at, known: [2, 0, 0, 0, 0, 0], village, ...(villageEnd === undefined ? {} : { villageEnd }), perHour,
      techs: [0, 1, 2, 3].map(i => ({ id: i, key: `t${i}`, cost: 60, pledged: i === 2 ? pledged : 0, known: i < 2, first: null, knownBy: i < 2 ? [0] : [] })) },
    paths: ['territory', 'science'], favours: ['territory', 'territory', 'diplomacy', 'territory', 'economy', 'territory'],
  };
};
const leftOf = g => H.pathsOf(g, 0, g.turn).find(x => x.path === 'science').left;

test('the turn being looked at counts what the village makes in the rest of it (record villageEnd), to the milli', () => {
  // 43 left at 8 an hour (4/3 a turn). Banked 0, nothing more this turn counted (#455): 43 ÷ 4/3 = 32.25 → learned t133,
  // judged t133 — 33 turns. (merge-queue-42: #474, owner Q-VP436-1 (b), OWN_SCI_JUDGE_LAG 0 — the judged turn is the
  //  learn's stamp itself; this PR was written under lag 1, every turn below one later than it read then)
  assert.equal(H.ownSciJudged(rec()), 133);
  assert.equal(leftOf(rec()), 33);
  // the village will hold 1.7 at this turn's end: (43 − 1.7) ÷ 4/3 = 30.975 → learned t131, judged t131 — 31 turns.
  // (#455 read 33 here; floored to 1 it would read 32.)
  assert.equal(H.ownSciJudged(rec({ village: 0, villageEnd: 1.7 })), 131);
  assert.equal(leftOf(rec({ village: 0, villageEnd: 1.7 })), 31);
  assert.equal(leftOf(rec({ village: 1, villageEnd: 1 })), 32);
  // enough by this turn's end: learned this turn, judged this turn — still "about 1" (never "confirming" short of it)
  assert.equal(H.ownSciJudged(rec({ village: 42, villageEnd: 43.004 })), 100);
  assert.equal(leftOf(rec({ village: 42, villageEnd: 43.004 })), 1);
});

test('without the field, at another turn, or below the bank: the bank alone (what #455 counted)', () => {
  // a record with no villageEnd (an older world, another gateway): 38 left ÷ 4/3 = 28.5 → learned t129, judged t129 (lag 0)
  assert.equal(H.ownSciJudged(rec({ village: 5 })), 129);
  // a count at a turn other than the record's (the field is this turn's end): the bank alone
  assert.equal(H.ownSciJudged(rec({ village: 5, villageEnd: 9 }), 99), H.ownSciJudged(rec({ village: 5 }), 99));
  // never less than the bank (a field behind the bank is ignored); not a number: ignored
  assert.equal(H.ownSciJudged(rec({ village: 5, villageEnd: 2 })), 129);
  assert.equal(H.ownSciJudged(rec({ village: 5, villageEnd: null })), 129);
  assert.equal(H.ownSciJudged(rec({ village: 5, villageEnd: '9' })), 129);
});

/** A page world (keyless), Aster joining `phase` seconds into a turn of `ts` s; `step(ms)` moves the wall clock. */
async function world(ts = 12, phase = 4) {
  let real = 3_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    camps: true, travelers: true, goal: true, science: true, economy: true, exploration: true, diplomacy: true, turn: ts, delay: 3, landMs: 400, wall: () => real, seed: 4 });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(1_000 + phase * 1000);
  assert.ok(live.testPlay.join(0)?.ok);
  return { live, step, now: () => real };
}

test('the page world: villageEnd is the village at the bell\'s last second (the same accrual), to the milli', async () => {
  const ts = 12, { live, step } = await world(ts);
  // to a bell boundary (to 4 ms of 12 s: a game second is 20 ms) once research has started
  let n = 0;
  while (live.goal().science?.start == null && n++ < 400) step(1_000);
  const t0 = live.goal().turn; n = 0; while (live.goal().turn === t0 && n++ < 200) step(100);
  step(ts * 1000 - 300); const t1 = live.goal().turn; n = 0; while (live.goal().turn === t1 && n++ < 200) step(4);
  let checked = 0, ahead = 0;
  for (let k = 0; k < 6; k++) {
    step(Math.floor(ts * 1000 * (0.15 + 0.12 * k)));   // somewhere in the bell
    const g = live.goal(), s = g.science;
    assert.ok(Number.isFinite(s.villageEnd) && s.villageEnd >= s.village, `t${g.turn}: villageEnd ${s.villageEnd} ≥ village ${s.village}`);
    assert.equal(Math.round(s.villageEnd * 1000), s.villageEnd * 1000, 'to the milli');
    if (s.villageEnd - s.village >= 0.5) ahead++;
    const ms = ts * 1000 - Math.floor(ts * 1000 * (0.15 + 0.12 * k)) - 10;   // 10 ms before the bell's end: its last game second
    step(ms);
    const e = live.goal();
    assert.equal(e.turn, g.turn, 'still the same bell');
    assert.equal(e.science.village, Math.floor(s.villageEnd), `t${g.turn}: the last second banks floor(villageEnd)`);
    assert.ok(Math.abs(e.science.villageEnd - s.villageEnd) < 1e-9, 'the same end figure all bell long');
    step(10);
    checked++;
  }
  assert.equal(checked, 6);
  assert.ok(ahead >= 3, `early in a bell the end figure is ahead of the bank (${ahead}/6)`);
});

/**
 * A seeded game of the page world: Aster builds 2 Libraries, then at 4 looks a turn (seeded random moments) AND in each
 * bell's last game second pledges its whole village to its open tech with the least left — the player the count
 * assumes (all of the village to research by each turn's end). → every look's record.
 */
async function researchGame(ts, phase, seed) {
  const { live, step, now } = await world(ts, phase);
  let s = seed;
  const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  // a bell boundary to 4 ms (bells are exactly `ts` s of wall time; a game second is ts/0.6 ms)
  const P = ts * 1000;
  let n = 0; const t0 = live.goal().turn; while (live.goal().turn === t0 && n++ < 200) step(100);
  step(P - 300); n = 0; const t1 = live.goal().turn; while (live.goal().turn === t1 && n++ < 200) step(4);
  const bnd = now();
  const looks = []; let builds = 0;
  for (let turn = 0; turn < 300; turn++) {
    const last = ((((bnd - 8 - now()) % P) + P) % P + 0.5) / P;
    const cuts = [rnd(), rnd(), rnd(), rnd(), last].sort((a, b) => a - b);
    let done = 0, stop = false;
    for (const c of cuts) {
      const at = Math.floor(P * c); step(Math.max(1, at - done)); done = Math.max(done, at);
      const g = structuredClone(live.goal()); looks.push(g);
      if (g.result) { stop = true; break; }
      if (builds < 2 && live.order('Build', { item: 5 }, null)?.ok) builds++;
      const sc = g.science; if (!sc || sc.start == null || !(sc.village >= 1)) continue;
      const open = sc.techs.filter(x => !x.known).map(x => ({ ...x, left: x.cost - x.pledged })).sort((a, b) => a.left - b.left || a.id - b.id);
      if (open.length) await live.relay('POST', '/gw/f/sample/research', { tech: open[0].id, amount: Math.min(sc.village, open[0].left) });
    }
    if (stop) break;
    step(Math.max(1, P - done));
  }
  return looks;
}

test('seeded games, a player who pledges by each turn\'s end: at a steady rate the own count is the judged turn (#455: ~1 in 2 long), never early', async () => {
  const tally = { exact: 0, long: 0, early: 0 };
  for (const [ts, phase, seed] of [[12, 4, 7], [10, 7, 11]]) {
    const looks = await researchGame(ts, phase, seed), fin = looks.at(-1).result;
    assert.ok(fin?.paths?.some(p => p.path === 'science' && p.nations.includes(0)), `T${ts}: Aster wins by science: ${JSON.stringify(fin)}`);
    const pre = looks.filter(g => g.posted != null && !g.result && g.science?.start != null && !g.science.reach), rate = pre.at(-1).science.perHour;
    for (const g of pre.filter(x => x.science.perHour === rate)) {
      const p = H.pathsOf(g, 0, g.turn).find(x => x.path === 'science');
      if (!p || p.k >= p.need || p.left === null) continue;
      const d = g.turn + p.left - fin.bell;
      tally[d === 0 ? 'exact' : d > 0 ? 'long' : 'early']++;
    }
  }
  const all = tally.exact + tally.long + tally.early;
  assert.ok(all > 400, `enough looks (${all})`);
  assert.equal(tally.early, 0, `never before the judged turn: ${JSON.stringify(tally)}`);
  assert.ok(tally.exact >= 0.9 * all, `exact in ≥ 90 % of the steady looks: ${JSON.stringify(tally)}`);
});
