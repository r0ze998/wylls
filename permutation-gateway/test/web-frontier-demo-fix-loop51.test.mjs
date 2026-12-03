// fix-loop51 (reports/loop-play51.md §BREAK-1 = LP49 BREAK-3 after #436, walletless demo, the race line). Key-free: the keyless
// viewer. Right after the player's own science win the line said "Race: Ember (holds 3/3 flag castles) — its win is being
// confirmed" (4/4: games g, s, t, x). The record had the player's 3rd tech at 135 while the judge posted 134; Ember's castles
// reached 135; raceModel hid a rival's castles only when `reachAt > ownReachTurn` — 135 > 135 is false. The judge's 134
// came only with the result. The player's own science is now read as the judge will stamp it: the record's `judgeNext`
// (the bell the next judgement stamps) and never later than the learn bell − 1. Who wins is not touched (Q-VP436-1).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as WP from '../screens/demowin.mjs';
import * as G from '../screens/demogoal.mjs';
import { TEXT, raceModel, raceLine, ownWinReached, ownReachTurn, reachTurnOf, OWN_SCI_JUDGE_LAG } from '../demo/src/goalhud.mjs';

// loop-play51 game x (EN 390×844, Cinder = 2), its `brk.js` looks at t135–136 (evidence/loop-play51/logs/final-x.json .brk):
// the 3rd tech's learn bell 135, `science.reach` null until the result (judged 134); Ember's (4) castles reachAt 135.
const AT = [[null, null, null, null], [78, 108, null, null], [79, 109, 135, null], [null, null, null, null], [78, 108, null, null], [null, null, null, null]];
const gameX = (over = {}) => ({ posted: 43, player: 2, turn: 135, need: 3, rules: G.DEMO_GOAL, castles: [], result: null, paths: ['territory', 'science'], favours: WP.NATION_PATHS.map(x => x.path),
  progress: [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, held: 0, own: 1, captured: n === 4 ? 3 : 0, capturedLong: n === 4 ? 3 : 0, reachAt: n === 4 ? 135 : null, castles: n === 4 ? [{ from: 75, longAt: 95 }, { from: 100, longAt: 120 }, { from: 115, longAt: 135 }] : [] })),
  science: { rules: { need: 3, cost: 60 }, start: 43, known: [0, 2, 3, 0, 2, 0], at: AT, techs: [], reach: null },
  ...over });
const withEmber = (g, reachAt) => ({ ...g, progress: g.progress.map(x => (x.nation === 4 ? { ...x, reachAt } : x)) });

test('BREAK-1 (game x as the live page read it, no judgeNext): 3rd tech at 135, Ember\'s castles at 135 — Ember is not "being confirmed"', () => {
  assert.equal(OWN_SCI_JUDGE_LAG, 1);
  for (const turn of [135, 136]) {
    const g = gameX({ turn });
    assert.equal(ownWinReached(g), true);
    assert.equal(reachTurnOf(g, 2, 'science'), 135, 'the record\'s learn bell');
    assert.equal(ownReachTurn(g), 134, 'the turn the judge stamps (it posted 134)');
    const r = raceModel(g);
    assert.equal(r.rival, null, `t${turn}: Ember reached after the player's judged turn — it cannot win`);
    assert.equal(raceLine(r, TEXT.en), 'You: science 3/3, being confirmed');
    assert.doesNotMatch(raceLine(r, TEXT.ja), /エンバー|·/);
  }
  // the look before the 3rd tech (2/3, "about 1 turn"): Ember HAS reached and would win if the player did nothing — named
  const before = gameX({ science: { ...gameX().science, known: [0, 2, 2, 0, 2, 0], at: AT.map((x, n) => (n === 2 ? [79, 109, null, null] : x)) } });
  assert.equal(ownWinReached(before), false);
  assert.equal(raceModel(before).rival?.nation, 4);
  // a rival's castles on the judged turn tie (the judge names both) and one before it wins: both still named
  assert.equal(raceModel(withEmber(gameX(), 134)).rival?.nation, 4);
  assert.equal(raceModel(withEmber(gameX(), 133)).rival?.nation, 4);
});

test('BREAK-1 (judgeNext): the record\'s next judgement bell gives the stamp exactly — a pledge early in its turn is judged two before', () => {
  // the judge of bell b runs 64 s into turn b + 2: a 3rd tech pledged in the first 64 s of turn 136 is judged 134
  const early = gameX({ turn: 136, judgeNext: 134, science: { ...gameX().science, at: AT.map((x, n) => (n === 2 ? [79, 109, 136, null] : x)) } });
  assert.equal(ownReachTurn(early), 134, 'judgeNext, not 136 − 1');
  assert.equal(raceModel(early).rival, null, 'Ember\'s castles at 135: after the stamp');
  assert.equal(raceModel(withEmber(early, 134)).rival?.nation, 4, 'castles at 134 tie: named');
  // judgeNext later than learn − 1 (a stale or odd record) never moves the stamp later than learn − 1
  assert.equal(ownReachTurn(gameX({ judgeNext: 140 })), 134);
  // once the judge has posted the player's science reach, that bell is used as it is
  assert.equal(ownReachTurn(gameX({ judgeNext: 136, science: { ...gameX().science, reach: { bell: 134, nations: [2] } } })), 134);
});

// The same case in the seeded page world (fix-loop51 grader `cu` harness, cheap researcher, Cinder, world seed 2 —
// evidence/fix-loop51/scripts/grade.mjs): a look right after each pledge, as the page re-reads the record. On main the
// line named Ember "being confirmed" after the player's 3rd tech in this game; the result is Cinder's science alone at 134.
test('BREAK-1 (seeded game): after the player\'s own reach no non-winner is "being confirmed"; judgeNext is the judged bell', async () => {
  const seed = 1, nation = 2, TS = 15;
  let s = seed * 104729 + nation * 7907 + 'cheap'.length * 131 + 'custom'.length; const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  let real = 2_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, camps: true, travelers: true, goal: true, science: true, economy: true, exploration: true, diplomacy: true, turn: TS, delay: 3, landMs: 400, wall: () => real, seed: 1 + (seed % 11) });
  live.seen(); const step = ms => { real += ms; live.clock(); };
  step(3_000 + Math.floor(rnd() * TS * 1000));
  assert.equal(live.testPlay.join(nation)?.ok, true);
  const looks = []; let builds = 0;
  for (let i = 0; i < 300; i++) {
    const f = rnd(); step(Math.floor(TS * 1000 * f));
    const g = live.goal(); looks.push(structuredClone(g));
    if (g.result && g.turn - g.result.bell >= 2) break;
    const sc = g.science;
    if (!g.result && sc && sc.start !== null && sc.start !== undefined) {
      if (builds < 3 && live.order('Build', { item: 5 }, null).ok) builds++;
      const open = sc.techs.filter(x => !x.known).map(x => ({ ...x, left: x.cost - x.pledged })).sort((a, b) => a.left - b.left || a.id - b.id);
      if (open.length && sc.village >= 1) { await live.relay('POST', '/gw/f/sample/research', { tech: open[0].id, amount: Math.min(sc.village, open[0].left) }); looks.push(structuredClone(live.goal())); }
    }
    step(Math.ceil(TS * 1000 * (1 - f)));
  }
  const fin = looks.findLast(g => g.result)?.result;
  assert.deepEqual([fin?.bell, fin?.nations, (fin?.paths ?? []).map(p => p.path)], [134, [2], ['science']], 'the game still ends in Cinder\'s science alone at 134 (if the world changed, re-pick the seed)');
  const after = looks.filter(g => g.posted !== null && g.posted !== undefined && !g.result && ownWinReached(g));
  assert.ok(after.length >= 1, 'the window between the player\'s 3rd tech and the result was looked at');
  assert.ok(after.some(g => reachTurnOf(g, 4, 'territory') === 135 && reachTurnOf(g, 2, 'science') === 135), 'with Ember\'s castles on the learn bell (the BREAK case)');
  for (const g of after) {
    assert.equal(g.judgeNext, fin.bell, `turn ${g.turn}: judgeNext is the bell the judge then stamped`);
    assert.equal(ownReachTurn(g), fin.bell);
    const r = raceModel(g);
    assert.ok(!(r?.rival?.left === 0 && !fin.nations.includes(r.rival.nation)), `turn ${g.turn}: "${raceLine(r, TEXT.en)}" names a non-winner being confirmed`);
  }
});
