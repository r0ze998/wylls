// Q-RECS-1 (3) (owner r0ze 2026-12-04 09:02, as recommended): ⑬ external residents only WATCH and WARN about the local
// unexplored marker — the exploration win path turns live when the judge's answer carries `marker` (launcher TEST flag
// --unexplored-marker), with three code-computed warnings; without the flag every word is main's.
// No process, no port, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { winPathsDigest, pathsLine, MARKER_SOON_TURNS } from '../src/frontier/local-play-win-paths.mjs';
import { markerAnswerOf, markerStep, LOCAL_MARKER_DEFAULTS } from '../src/frontier/local-play-marker.mjs';

const MAIN_WHY = 'not judged in this world yet, not in local worlds: the unexplored marker (a host of enough troops held alone on it for a number of turns) is in the walletless demo only (#386)';
const base = (extra = {}) => ({ ok: true, v: 1, kind: 'world-goals', bell: 100, goals: [{ id: 'flag-keeps', kind: 'hegemony', live: true }, { id: 'unexplored-mark', kind: 'exploration', live: !!extra.marker }],
  flagKeeps: { round: 1, postedBell: 10, need: 2, holdBells: 144, flags: [], progress: [] }, achievements: [], ...extra });
const posted = { ruleset: 'unexplored-marker-local-v1', postedBell: 10, holdBells: 144, minTroops: 100, p: 2, q: 0, tile: 25, hex: { q: 18, r: -8 }, ring: 2, spread: 1, distances: { 0: 9, 1: 10 }, rank: 'ab' };
const marker = (o = {}) => ({ rules: { holdBells: 144, minTroops: 100 }, ruleset: 'unexplored-marker-local-v1', posted, judgedBell: 100, holder: null, since: null, held: 0, left: null, founded: null, nations: [], recent: [], ...o });

test('RWM1 OFF (no marker in the answer): the exploration path is not live, in main\'s exact words, and warns nothing', () => {
  const w = winPathsDigest({ answer: base(), faction: 3, bell: 100 });
  const ex = w.paths.find(p => p.id === 'exploration');
  assert.deepEqual({ ...ex }, { id: 'exploration', kind: 'exploration', live: false, why: MAIN_WHY });
  assert.deepEqual(pathsLine(w).paths, ['territory:live', 'science:off', 'economy:off', 'exploration:off', 'diplomacy:off']);
  assert.equal(w.warnings.filter(x => x.path === 'exploration').length, 0);
});

test('RWM2 ON, nobody holds it: live, the goal in numbers, the marker\'s place (public), no warning', () => {
  const w = winPathsDigest({ answer: base({ marker: marker() }), faction: 3, bell: 100 });
  const ex = w.paths.find(p => p.id === 'exploration');
  assert.equal(ex.live, true);
  assert.equal(ex.summary.goal, 'hold a host of at least 100 troops alone on the unexplored marker for 144 turns');
  assert.deepEqual(ex.summary.marker, { p: 2, q: 0, tile: 25, ring: 2 });
  assert.deepEqual({ ...ex.own }, { holding: false, held: 0, turnsLeft: null, founded: false });
  assert.equal(ex.summary.leader, null);
  assert.deepEqual(w.warnings, []);
  // (not posted yet: live, says why, no place)
  const n = winPathsDigest({ answer: base({ marker: { rules: { holdBells: 144, minTroops: 100 }, posted: null, why: 'no village yet' } }), faction: 3, bell: 100 }).paths.find(p => p.id === 'exploration');
  assert.equal(n.live, true); assert.equal(n.summary.marker, null); assert.equal(n.summary.why, 'no village yet');
});

test('RWM3 warnings: a rival holds it (turns left), founds soon (≤ 12 turns), founded it; my own hold warns nothing', () => {
  const rival = winPathsDigest({ answer: base({ marker: marker({ holder: 1, since: 40, held: 60, left: 84 }) }), faction: 3, bell: 100 });
  assert.deepEqual(rival.warnings.map(x => ({ ...x })), [{ path: 'exploration', kind: 'marker-rival-holds', by: 1, held: 60, turnsLeft: 84, at: { p: 2, q: 0, tile: 25 } }]);
  assert.deepEqual(rival.paths.find(p => p.id === 'exploration').summary.leader, { nation: 1, held: 60 });
  const soon = winPathsDigest({ answer: base({ marker: marker({ holder: 1, since: 0, held: 144 - MARKER_SOON_TURNS, left: MARKER_SOON_TURNS }) }), faction: 3, bell: 100 });
  assert.deepEqual(soon.warnings.map(x => x.kind), ['marker-rival-holds', 'marker-founds-soon']);
  const done = winPathsDigest({ answer: base({ marker: marker({ holder: 1, founded: { bell: 99, nations: [1] } }) }), faction: 3, bell: 100 });
  assert.deepEqual(done.warnings.map(x => ({ ...x })), [{ path: 'exploration', kind: 'marker-founded-rival', by: [1], bell: 99, at: { p: 2, q: 0, tile: 25 } }]);
  const mine = winPathsDigest({ answer: base({ marker: marker({ holder: 3, since: 50, held: 50, left: 94 }) }), faction: 3, bell: 100 });
  assert.deepEqual(mine.warnings, []);
  assert.deepEqual({ ...mine.paths.find(p => p.id === 'exploration').own }, { holding: true, held: 50, turnsLeft: 94, founded: false });
  const mineDone = winPathsDigest({ answer: base({ marker: marker({ holder: 3, founded: { bell: 99, nations: [3] } }) }), faction: 3, bell: 100 });
  assert.deepEqual(mineDone.warnings, []); assert.equal(mineDone.paths.find(p => p.id === 'exploration').own.founded, true);
  // (a resident before it joined a nation: told the marker, warned nothing — a warning is about ITS nation)
  assert.deepEqual(winPathsDigest({ answer: base({ marker: marker({ holder: 1, held: 60, left: 84 }) }), faction: null, bell: 100 }).warnings, []);
});

test('RWM4 the judge\'s own answer (markerAnswerOf over markerStep) reads straight into the path', () => {
  const st = { posted: { ...posted }, ex: { rules: { ...LOCAL_MARKER_DEFAULTS }, start: 10, marker: { p: 2, q: 0, tile: 25, hex: { q: 18, r: -8 } }, holder: 4, since: 20, reach: null, nations: Array.from({ length: 6 }, () => ({ planted: 0, lost: 0, best: 0 })), log: [] }, history: [], judgedBell: 60 };
  void markerStep;
  const w = winPathsDigest({ answer: base({ marker: { rules: { holdBells: 144, minTroops: 100 }, ...markerAnswerOf(st) } }), faction: 0, bell: 60 });
  assert.deepEqual(w.warnings.map(x => [x.kind, x.by, x.held, x.turnsLeft]), [['marker-rival-holds', 4, 40, 104]]);
});
