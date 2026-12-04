// fix-474 (verify-pr474 F-1): the demo science judge of bell b runs a turn or two late (goalJudge in turn b + 2) and
// calls demoscience.settle(SCI, b). settle priced the catch-up learn from `knownBy` AS IT WAS THEN — including nations
// that learned the tech at b + 1 — and stamped it b. Under Q-VP436-1 (b) (owner 12-04: only the nations whose 3rd tech
// came at the earliest learn turn win) that back-dated learn decided the winner in 158 of verify-pr474's 3,072 games.
// settle now prices from the learns BEFORE its bell (settleCostOf), which is what othersOf reads when settle runs on time.
// The two seeded games are verify-pr474's concrete cases (its own runner's research player, world seed 1 = the page's).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../screens/demoscience.mjs';
import { game } from '../demo/goal-playtest.mjs';

const ASTER = 0, BOREALIS = 1, EMBER = 4, TECH = 2;

test('F-1 shape: a late settle for bell b does not use a discount from a learn of b + 1', () => {
  const st = S.createScience(); st.start = 10;
  // Borealis and Ember pledge 50 of the full 60 (no nation knows the tech yet)
  for (const n of [BOREALIS, EMBER]) assert.equal(S.pledge(st, { nation: n, tech: TECH, amount: 50, science: 50, bell: 140 }).learned, false);
  // the on-time settle of 141 (turn 141's start): still 60 → nothing
  assert.deepEqual(S.settle(st, 141), []);
  // Aster pays the full 60 in turn 142
  assert.equal(S.pledge(st, { nation: ASTER, tech: TECH, amount: 60, science: 60, bell: 142 }).learned, true);
  assert.equal(S.costOf(st, TECH, BOREALIS, 143), 48, 'from 143 Aster\'s learn discounts it');
  // the judge of 141 runs in turn 143 and settles 141: Aster's 142 learn must not price it (was: learned, stamped 141)
  assert.deepEqual(S.settle(st, 141), [], 'not affordable at 141');
  assert.equal(S.settleCostOf(st, TECH, BOREALIS, 141), 60);
  assert.deepEqual(S.settle(st, 142), [], 'nor at 142: Aster learned in that turn, after its settle');
  assert.deepEqual(S.settle(st, 143), [[BOREALIS, TECH], [EMBER, TECH]], 'the catch-up settle of 143 learns it');
  assert.deepEqual([st.nations[BOREALIS].learnedAt[TECH], st.nations[EMBER].learnedAt[TECH]], [143, 143]);
});

test('settleCostOf counts other nations strictly before the bell (capped at discountMaxNations); pledges keep costOf', () => {
  const st = S.createScience(); st.start = 1;
  for (const [n, b] of [[1, 5], [2, 6], [3, 7], [4, 8]]) { S.pledge(st, { nation: n, tech: 0, amount: 60, science: 60, bell: b }); }
  // nations 1..4 learned tech 0 at 5..8 (each paid 60, the pledge price is not the point here)
  assert.equal(S.settleCostOf(st, 0, 0, 5), 60);
  assert.equal(S.settleCostOf(st, 0, 0, 6), 48);
  assert.equal(S.settleCostOf(st, 0, 0, 7), 36);
  assert.equal(S.settleCostOf(st, 0, 0, 8), 24);
  assert.equal(S.settleCostOf(st, 0, 0, 9), 24, 'at most 3 nations discount');
  assert.equal(S.settleCostOf(st, 0, 1, 9), 24, 'the nation itself never counts');
  // when settle runs on time (no learn at or after its bell yet) the two prices agree
  const fresh = S.createScience(); fresh.start = 1;
  S.pledge(fresh, { nation: 1, tech: 0, amount: 60, science: 60, bell: 5 });
  for (const b of [5, 6, 7]) assert.equal(S.settleCostOf(fresh, 0, 2, b), S.costOf(fresh, 0, 2, b), `bell ${b}`);
});

// verify-pr474 runner/run.mjs research player (v1: 3 Libraries, cheapest-left tech, every look; v2: 2 Libraries, starts
// after 0–24 looks, skips 30 % of looks, dearest-left tech) — the games below are its V set, world seed 1.
async function seeded({ nation, strategy, seed, research: v }) {
  let last = null, built = 0, k = 0, pending = Promise.resolve();
  let s = seed * 613 + nation * 29 + v;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const libs = v === 1 ? 3 : 2, lazy = v === 1 ? 0 : 0.3, from = v === 2 ? Math.floor(rnd() * 25) : 0;
  const onLook = live => {
    const g = live.goal(); last = g;
    if (g.result || k++ < from) return;
    if (built < libs && live.order('Build', { item: 5 }, null).ok) built++;
    const sc = g.science; if (!sc || sc.start === null || sc.start === undefined || rnd() < lazy) return;
    const open = sc.techs.filter(x => !x.known).map(x => ({ id: x.id, left: x.cost - x.pledged })).sort((a, b) => (v === 1 ? a.left - b.left : b.left - a.left) || a.id - b.id);
    if (open.length && sc.village >= Math.min(5, open[0].left)) pending = live.relay('POST', '/gw/f/sample/research', { tech: open[0].id, amount: Math.min(sc.village, open[0].left) });
  };
  await game({ nation, strategy, seed, turns: 400, world: 'page', science: true, economy: true, exploration: true, diplomacy: true, after: 6, onLook });
  await pending;
  return last;
}
const third = at => at.filter(Number.isInteger).sort((a, b) => a - b)[2] ?? null;

test('F-1 game V/normal/n0/s23/w1/r1: Aster\'s 142 learn no longer stamps Borealis/Ember 141 — Aster alone @142', async () => {
  const g = await seeded({ nation: ASTER, strategy: 'normal', seed: 23, research: 1 });
  const r = g.result, at = g.science.at;
  // (PR head before fix-474: Borealis+Ember @141, their 3rd tech stamped 141 on Aster's 142 discount)
  assert.deepEqual([r.bell, r.nations, r.paths.map(p => p.path)], [142, [ASTER], ['science']]);
  assert.deepEqual([third(at[ASTER]), third(at[BOREALIS]), third(at[EMBER])], [142, 143, 143]);
});

test('F-1 game V/idle/n0/s21/w1/r2: Aster is not stamped 150 on Borealis/Ember\'s 151 learns — Borealis+Ember @151', async () => {
  const g = await seeded({ nation: ASTER, strategy: 'idle', seed: 21, research: 2 });
  const r = g.result, at = g.science.at;
  // (PR head before fix-474: Aster alone @150, a tech paid 56 of a fair 60, priced by the 151 learns)
  assert.deepEqual([r.bell, [...r.nations].sort(), r.paths.map(p => p.path)], [151, [BOREALIS, EMBER], ['science']]);
  assert.deepEqual([third(at[BOREALIS]), third(at[EMBER])], [151, 151]);
  assert.ok(third(at[ASTER]) === null || third(at[ASTER]) > 151, `Aster's 3rd tech ${third(at[ASTER])} after the result`);
});
