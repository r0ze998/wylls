// item13-residents-local (2026-12-01): the win paths an AI resident is told about must match what is built. After
// #376, the walletless demo got the great work (#382) and the unexplored marker (#386); local worlds have neither. The
// resident's block said "not built yet in this game" and gave the marker a rule ("first village on an unexplored mark")
// that is not the demo's (a host of at least N troops held alone on the marker for H turns). No process, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { winPathsDigest } from '../src/frontier/local-play-win-paths.mjs';

const answer = { ok: true, v: 1, kind: 'world-goals', bell: 100, goals: [{ id: 'flag-keeps', kind: 'hegemony', live: true }],
  flagKeeps: { round: 1, postedBell: 10, need: 2, holdBells: 144, flags: [], progress: [] }, achievements: [] };

test('WR1 economy and exploration: said to be demo-only (not in this local world), with the demo\'s own rule', () => {
  const w = winPathsDigest({ answer, faction: 3, hasVillage: false, seenKeeps: null, bell: 100 });
  const by = Object.fromEntries(w.paths.map(p => [p.id, p]));
  for (const id of ['economy', 'exploration']) {
    assert.equal(by[id].live, false);
    assert.doesNotMatch(by[id].why, /not built yet in this game/);
    assert.match(by[id].why, /not in local worlds/);
    assert.match(by[id].why, /walletless demo/);
  }
  assert.match(by.economy.why, /great work/);
  assert.match(by.economy.why, /caravan/);
  assert.doesNotMatch(by.exploration.why, /first village/);
  assert.match(by.exploration.why, /host/);
  assert.match(by.exploration.why, /held alone/);
});
