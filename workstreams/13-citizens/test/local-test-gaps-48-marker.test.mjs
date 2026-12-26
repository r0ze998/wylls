// test-gaps-48 (#478 recs1-marker, Q-RECS-1 (3)): the ⑬ resident's prompt line for a LIVE exploration path — breaks of
// model.mjs pathLine that local-recs1-marker.test.mjs did not catch (evidence/test-gaps-48): its own founding ("mine:
// founded"), its own hold with the turns to the founding, and why the marker is not posted yet. Watch and warn only:
// nothing here adds an order. KEY-FREE: no key, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt } from '../resident/local/model.mjs';
import { winPathsDigest } from '../../../permutation-gateway/src/frontier/local-play-win-paths.mjs';

const answer = marker => ({ ok: true, v: 1, kind: 'world-goals', bell: 10, goals: [{ id: 'flag-keeps', kind: 'hegemony', live: true }, { id: 'unexplored-mark', kind: 'exploration', live: true }],
  flagKeeps: { round: 1, postedBell: 1, need: 2, holdBells: 144, flags: [], progress: [] }, achievements: [], marker });
const posted = { ruleset: 'unexplored-marker-local-v1', postedBell: 2, holdBells: 144, minTroops: 100, p: -2, q: 1, tile: 29, hex: { q: -14, r: 13 }, ring: 2, spread: 0, distances: { 1: 8, 3: 8 }, rank: 'cd' };
const mk = o => ({ rules: { holdBells: 144, minTroops: 100 }, ruleset: 'unexplored-marker-local-v1', posted, judgedBell: 140, holder: null, since: null, held: 0, left: null, founded: null, nations: [], recent: [], ...o });
const obs = { bell: 140, joined: true, faction: 3 };
const lineOf = marker => buildPrompt({ candidates: [], obs: { ...obs, winPaths: winPathsDigest({ answer: answer(marker), faction: 3, bell: 140 }) } }).user.split('\n').find(l => l.startsWith('- exploration ('));

test('TG48-C1 my own hold: "holding N turns, founded in K"; my own founding: "founded" (also while I still stand there)', () => {
  assert.match(lineOf(mk({ holder: 3, since: 40, held: 100, left: 44 })), / · leader: nation 3 \(holds it 100 turns\) · mine: holding 100 turns, founded in 44 · marker at province -2,1 tile 29 \(ring 2\)$/);
  assert.match(lineOf(mk({ holder: 3, since: 0, held: 144, left: null, founded: { bell: 139, nations: [3] } })), / · mine: founded · marker at province -2,1 tile 29 \(ring 2\) · founded by nation 3 at turn 139$/);
  assert.match(lineOf(mk({ holder: 1, held: 5, left: 139 })), / · mine: not holding it · /);
});

test('TG48-C2 not posted yet: the line says why', () => {
  const l = lineOf({ rules: { holdBells: 144, minTroops: 100 }, posted: null, why: 'no village yet, or no rim province with no village and no flag keep' });
  assert.match(l, /^- exploration \(exploration\): LIVE — hold a host of at least 100 troops alone on the unexplored marker for 144 turns · no leader yet · marker not posted yet \(no village yet, or no rim province with no village and no flag keep\)$/);
});
