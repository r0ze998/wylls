// recs-balance: two owner-decided balance rules of the walletless demo (r0ze 2026-12-05 10:03,
// inbox 2026-12-05-1003-r0ze-ri21-era-tp.md), measured before in reports/research-i21.md and reports/measure-i21-2.md.
//   Q-RI21-1 (d)  Borealis's castle waves start one turn later in EVERY game (demogoal.mjs DEMO_GOAL.waveDelay, read by
//                 liveworld.mjs goalWave): a Fjordal science player ties Borealis's castles at 91 (a tie is the
//                 player's win) instead of losing to them at 90.
// Keyless: the keyless viewer and the world's own test join (no socket, no port, nothing signed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as G from '../screens/demogoal.mjs';

/** The science test player of web-frontier-demo-science.test.mjs (3 Libraries, then the open tech with the least left). */
async function sciencePlayer(nation, goal = true) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal, science: true });
  live.seen(); real += 4_000; live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  real += 6_000; live.clock();
  let built = 0;
  for (let i = 0; i < 260; i++) {
    if (built < 3 && live.order('Build', { item: 5 }, null).ok) built++;
    const s = live.goal().science;
    const open = s.techs.filter(t => !t.known).map(t => ({ ...t, left: t.cost - t.pledged })).sort((a, b) => a.left - b.left || a.id - b.id);
    if (open.length && s.village >= Math.min(5, open[0].left)) assert.equal((await live.relay('POST', '/gw/f/sample/research', { tech: open[0].id, amount: Math.min(s.village, open[0].left) })).body.ok, true);
    real += 12_000; live.clock();
    const g = live.goal();
    if (g.result) return { live, g };
  }
  return { live, g: live.goal() };
}

test('Q-RI21-1 (d): the rule — Borealis (1) waits one turn, nobody else; frozen', () => {
  assert.deepEqual({ ...G.DEMO_GOAL.waveDelay }, { 1: 1 });
  assert.ok(Object.isFrozen(G.DEMO_GOAL.waveDelay));
  assert.equal(G.leaderOf(5), 1, 'Borealis is Fjordal\'s rival leader');
});

test('Q-RI21-1 (d): a seeded Fjordal science game — a shared win with Borealis\'s castles at 91 (was lost to them at 90)', async () => {
  const { live, g } = await sciencePlayer(5);
  assert.equal(g.result?.state, 'won', JSON.stringify(g.result));
  assert.equal(g.result.bell - g.posted, 91);
  assert.deepEqual(g.result.paths, [{ path: 'territory', nations: [1] }, { path: 'science', nations: [5] }]);
  // Borealis marched on its own schedule, one turn after the others'
  const waves = live.goalLog().filter(x => x.kind === 'wave'), bor = waves.filter(w => w.nation === 1), rest = waves.filter(w => w.nation !== 1);
  assert.ok(bor.length >= 5 && rest.length >= 5);
  assert.equal(bor[0].bell - g.posted, G.DEMO_GOAL.graceBells + 1, 'Borealis\'s first wave: turn 29');
  assert.equal(rest[0].bell - g.posted, G.DEMO_GOAL.graceBells, 'the others\' first wave: turn 28');
  for (const w of bor) assert.equal(G.waveAt(w.bell - g.posted - 1), w.wave);
  for (const w of rest) assert.equal(G.waveAt(w.bell - g.posted), w.wave);
  assert.equal(live.goal().rules.waveDelay[1], 1, 'the goal record carries the rule');
  // the same game without the delay is the old one
  const was = await sciencePlayer(5, { waveDelay: {} });
  assert.equal(was.g.result.state, 'lost');
  assert.equal(was.g.result.bell - was.g.posted, 90);
  assert.deepEqual(was.g.result.paths, [{ path: 'territory', nations: [1] }]);
});

test('Q-RI21-1 (d): the other nations\' science games keep their result', async () => {
  for (const [nation, state, turns] of [[0, 'won', 91], [1, 'won', 91], [3, 'won', 91], [4, 'lost', 73]]) {
    const { g } = await sciencePlayer(nation);
    assert.deepEqual([g.result.state, g.result.bell - g.posted], [state, turns], `nation ${nation}`);
  }
});
