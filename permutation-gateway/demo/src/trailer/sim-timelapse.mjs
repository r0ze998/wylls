// A real six-nation game of the walletless demo, sampled once a turn.
// The guest joins and then does nothing. The other five nations are the demo's own AI
// (claims, castle waves, the rules kernel). What comes back is their land and their castles,
// not a scripted story.
import * as W from '../../../screens/world.mjs';
import { createLive } from '../../../screens/liveworld.mjs';

const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];

/**
 * Run one idle game and return a snapshot per turn:
 * `{ turn, result, castles: [{p,q,nation,holder}], territory: [{p,q,owners}] }`.
 * `owners[tile]` is 0–5 or 255 (unclaimed).
 */
export async function simulate({ turns = 180, nation = 0 } = {}) {
  let real = 1_000_000;
  const live = createLive({
    viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true,
    territory: true, nations: true, landUpkeep: true, landClaim: true, camps: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal: true,
  });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  const joined = live.testPlay.join(nation);
  if (!joined?.ok) throw new Error(`join: ${JSON.stringify(joined)}`);
  const snaps = [];
  let result = null;
  for (let k = 0; k < turns; k++) {
    step(6_000);
    const s = live.summary();
    const g = s.goal;
    snaps.push({
      turn: s.turn,
      castles: (g?.castles ?? []).map(c => ({ p: c.p, q: c.q, nation: c.nation, holder: c.holder ?? c.nation })),
      territory: (s.territory ?? []).map(pv => ({ p: pv.p, q: pv.q, owners: pv.owners })),
    });
    if (g?.result) { result = { state: g.result.state, by: g.result.nations, at: g.result.bell }; break; }
    step(6_000);
  }
  const last = snaps.at(-1);
  const flips = [];
  for (let i = 1; i < snaps.length; i++) {
    snaps[i].castles.forEach((c, k) => {
      const prev = snaps[i - 1].castles[k];
      if (prev && c.holder !== prev.holder) flips.push({ turn: c && snaps[i].turn, castle: NAMES[c.nation], from: NAMES[prev.holder] ?? String(prev.holder), to: NAMES[c.holder] ?? String(c.holder) });
    });
  }
  return { nation: NAMES[nation], names: NAMES, turns: snaps.length, result, flips, snaps };
}
