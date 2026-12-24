// test-gaps-50: a break of #504 (recs-balance, owner Q-RI21-1 (d) Borealis's waves +1 turn and Q-RB-1 (b) the card counts
// the rival LEADER's own wave) that left every existing test green: the card's late-phase flag. liveworld goalRecord says
// `late` from the leader's own next wave number (cardWaveNo), like its turn and troops; read from the undelayed schedule
// (nextWaveNo) a Fjordal player is told "a wave every 5 turns from now" a turn before Borealis's own wave of the late phase.
// The existing Q-RB-1 tests stop at 40–70 turns, before the late phase (turn 120). Key-free: the sample world in memory
// (createLive keyless), its goal rules shortened (lateFromBells 40); no browser, no network, no key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as G from '../screens/demogoal.mjs';
import { cardModel } from '../demo/src/goalhud.mjs';

async function idleTo(nation, goal, upto) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal });
  live.seen(); real += 4_000; live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  const seen = [];
  for (let i = 0; i < upto * 4; i++) {
    real += 3_000; live.clock();
    const g = live.goal();
    if (g.result || g.turn - g.posted > upto) break;
    seen.push({ t: g.turn - g.posted, wave: g.wave, next: g.nextWave === null ? null : g.nextWave - g.posted, troops: g.waveTroops, late: g.late, card: cardModel(g) });
  }
  return seen;
}

test('Q-RB-1 (b) + late phase: a Fjordal player is told the late phase only once Borealis\'s own late wave is next', async () => {
  const goal = { lateFromBells: 40 };
  assert.equal(G.lateWave({ ...G.DEMO_GOAL, ...goal }), 2, 'the late phase begins with wave 2 (turn 48; Borealis 49)');
  const fj = await idleTo(5, goal, 60);
  // turn 48, after the undelayed wave 2: Borealis's wave 2 is still to come (49, 125 troops) — not the late phase yet
  const t48 = fj.filter(x => x.t === 48 && x.wave === 2);
  assert.ok(t48.length > 0, 'read at turn 48 after the undelayed step');
  for (const x of t48) assert.deepEqual([x.next, x.troops, x.late, x.card.late], [49, 125, false, null], JSON.stringify(x));
  // after Borealis's wave 2: its wave 3 at 54 (5 turns, the late rhythm) — the late phase
  const t49 = fj.filter(x => x.t === 49 && x.next === 54);
  assert.ok(t49.length > 0 && t49.every(x => x.late === true && x.card.late === 5 && x.troops === G.waveTroops(3, { ...G.DEMO_GOAL, ...goal })), JSON.stringify(t49[0]));
  // before turn 48 never late
  assert.ok(fj.filter(x => x.t < 48).every(x => x.late === false));
  // an Aster player (leader Cinder, no delay): at 48 after the step the next wave is 3 at 53 — late at once
  const as = await idleTo(0, goal, 50);
  const a48 = as.filter(x => x.t === 48 && x.wave === 2);
  assert.ok(a48.length > 0 && a48.every(x => x.next === 53 && x.late === true), JSON.stringify(a48[0]));
});
