// (room-guest-drop) One browser's world of an online room, in a worker thread of its own (web-frontier-room-guest-drop.test.mjs):
// the room's war as the page builds it (demo/src/boot.mjs createLive for ?war=1, the match opened by matchsync beginMatch),
// seen from `view`, its clock moved one second at a time to `turns` match turns. Posts one line a second: the room's own
// digest (matchsync worldDigest — what the clock's readings carry) and the world's logs with the viewer's own words
// ("player", the viewer's rank / won-lost at the end) blanked. Every browser of one room must post the same lines.
// A worker of its own because two worlds made in one module graph do not show it (they share module state: main's split
// looked like none when both views were made in one process).
import { parentPort, workerData } from 'node:worker_threads';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import { attachMapChanges } from '../screens/demomapchanges-world.mjs';
import { beginMatch, worldDigest, applyOrder } from '../demo/src/matchsync.mjs';

const { seed, view, people, turns, marchAt = null } = workerData;
let real = 0;
const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, water: true, territory: true, nations: true,
  landUpkeep: true, landClaim: true, travelers: true, camps: true, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true,
  turn: 12, delay: 3, smallStart: true, mapChanges: { attach: attachMapChanges }, war: true, pacts: attachPacts, seed, landMs: 400, wall: () => real });
live.seen();
real = 4_000; live.clock();
const opened = await beginMatch(live, { view, humans: people });
const big = (k, v) => (typeof v === 'bigint' ? `${v}n` : v instanceof Map ? [...v] : v instanceof Set ? [...v] : v instanceof Uint8Array ? [...v] : v);
const lines = [];
let T = 0;
while (opened.ok && T < turns) {
  real += 1_000; live.clock();
  const g = live.goal();
  const was = T;
  T = g.war?.T ?? 0;
  // (verify-pr782) `marchAt`: at those match turns every person marches 300 troops to the exploration marker — the same
  // order at the same clock reading on every browser, as the room's list does. A person on the marker plants it, the map
  // changes' finds appear, and the AI find parties start (demomapchanges-world.mjs findParties).
  if (marchAt?.includes(T) && T !== was) {
    const m = live.explorationLog()?.[0]?.marker;
    for (const n of people) if (m) await applyOrder(live, { op: 'for', nation: n, do: 'march', p: m.p, q: m.q, tile: m.tile, troops: 300 });
  }
  const logs = JSON.stringify({ pact: live.pactLog(), goal: live.goalLog(), science: live.scienceLog(), economy: live.economyLog(), exploration: live.explorationLog(),
    diplomacy: live.diplomacyLog(), mapChanges: live.mapChangesLog(), land: live.testPlay.land(), seats: live.testPlay.seats() }, big)
    .replace(/"player":\d/g, '"player":"you"').replace(/\],"rank":\d+\}/g, '],"rank":"yours"}').replace(/"state":"(won|lost)"/g, '"state":"yours"');
  lines.push({ w: real, T, digest: worldDigest(g, live.testPlay.seats()), logs });
  if (g.result) break;
}
parentPort.postMessage({ opened, marker: live.explorationLog()?.[0]?.marker ?? null, planted: live.explorationLog().filter(x => x.kind === 'planted').length, lines });
