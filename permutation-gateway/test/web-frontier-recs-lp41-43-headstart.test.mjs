// recs-lp41-43: owner r0ze 2026-12-02 12:04 「おまかせでがっつり」 → Q-LP43-1 (a) (inbox 2026-12-01-1231-loop-play43-questions.md):
// the rival great works get no head start from the player's reading time. At the player's first village, econStart gave
// each economy AI (Cinder, Fjordal) its WHOLE stock as its work budget, so 11 turns on the nations sheet brought Fjordal's
// great work 101 → 88 turns after the village (loop-play43, paths-balance-2 §E). Now the budget is at most the stock the
// AI had when the page's load turn ended — as science is cut to 0 at the first village.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';

const FJORDAL = 5;
/** An idle Aster player who reads the picker for `prejoin` turns (the harness of paths-balance-2), then waits `after` turns. */
async function idle(prejoin, after) {
  let real = 1_000_000;
  const live = createLive({ seed: 1, viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal: true, camps: true, travelers: true, science: true, economy: true, exploration: true });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  for (let k = 0; k < prejoin; k++) step(12_000);
  assert.equal(live.testPlay.join(0).ok, true);
  const t0 = live.summary().turn;
  let done = null, share = null;
  for (let k = 0; k < after; k++) {
    step(12_000);
    const g = live.goal(), b = live.summary().turn;
    const s = g.economy.sites.find(x => x.nation === FJORDAL).share;
    if (b - t0 === 80) share = s;
    if (done === null && s >= 1) done = b - t0;
    if (g.result) break;
  }
  return { done, share };
}

test('Q-LP43-1 (a): 11 turns on the nations sheet give Fjordal\'s great work no head start', async () => {
  const now = await idle(0, 95), read = await idle(11, 95);
  assert.ok(now.share !== null && read.share !== null, 'both games ran 80 turns past the village');
  assert.equal(read.done, null, `Fjordal's work is not complete within 95 turns of a late village (origin/main d198fd6e7: 91) — got ${read.done}`);
  assert.ok(read.share <= now.share + 0.02, `Fjordal's work 80 turns after the village: read 11 turns ${read.share} vs joined at once ${now.share}`);
});
