// test-gaps-48 (#480 fix-lp51r, owner Q-LP51-1 (a) / Q-LP51-1R (a)): the race line names a rival one capture from a castle
// countdown ("Race: Dunmar (captured 2/3 flag castles) — one more, then 20 turns") only while no rival has a timed path
// within the hold. Deliberate breaks of goalhud.mjs raceModel / TEXT.raceOneMore that the existing suites did not catch
// (evidence/test-gaps-48): which 2/3 rival (furthest along, then the lowest nation), only the castles path, the hold number
// read from the record (not a fixed 20, none without it), the player's own reached win, and a council rival timed exactly
// at the hold. No science estimate and no marker rival here: open PRs #435 / #496 change those counts.
// KEY-FREE: hand-made goal records, pure functions. No world, no network, no browser.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const castle = (p, from, longAt) => ({ p, q: 0, tile: 30, since: from, from, longAt });
/** `long` of `captured` castles held long at turn 120 (hold 20): long ones taken at 80…, short ones at 110… */
const two = (nation, long = 0, captured = 2) => ({ nation, captured, capturedLong: long, reachAt: null,
  castles: Array.from({ length: captured }, (_, i) => (i < long ? castle(i + 1, 80 + i, 100 + i) : castle(i + 1, 110 + i, 130 + i))) });
const RULES = { needStreak: 2, needVotes: 3, firstSession: 50, sessionEvery: 30 };
const rec = ({ turn = 120, progress = [], rules = { holdBells: 20, perNation: 1, lateEvery: 5 }, diplomacy = null, paths = ['territory', 'diplomacy'] } = {}) => ({
  v: 1, kind: 'demo-goal', rules, need: 3, turn, turnSecs: 12, posted: 40, player: 0, castles: [], progress, leader: null, nextWave: 125,
  waveTroops: 400, late: false, result: null, economy: null, paths, favours: ['territory', 'territory', 'territory', 'territory', 'territory', 'territory'],
  ...(diplomacy ? { diplomacy } : {}) });
const line = (g, l) => { setLang(l); return H.raceLine(H.raceModel(g), H.TEXT[l]); };

test('TG48-1 two rivals at 2/3 captured: the one further along (castles held long) is named; equal → the lower nation', () => {
  // Ember (4): 2 captured, 0 held long (frac 1/3); Dunmar (3): 2 captured, 1 held long (frac 1/2) — Dunmar, though later
  const g = rec({ progress: [two(4, 0), two(3, 1)] });
  assert.deepEqual(H.pathsOf(g, 3).find(p => p.path === 'territory').frac > H.pathsOf(g, 4).find(p => p.path === 'territory').frac, true, 'fixture');
  const r = H.raceModel(g);
  assert.deepEqual([r.rival.nation, r.rival.path, r.rival.left, r.rival.oneMore], [3, 'territory', null, 20]);
  assert.equal(line(g, 'en'), 'Race: Dunmar (captured 2/3 flag castles) — one more, then 20 turns · You: nothing started yet');
  // (the order of the record does not matter)
  assert.equal(H.raceModel(rec({ progress: [two(3, 1), two(4, 0)] })).rival.nation, 3);
  // equal frac: Cinder (2) before Ember (4), whichever comes first in the record
  assert.equal(H.raceModel(rec({ progress: [two(4, 1), two(2, 1)] })).rival.nation, 2);
  assert.equal(H.raceModel(rec({ progress: [two(2, 1), two(4, 1)] })).rival.nation, 2);
});

test('TG48-2 only the castles path: a council rival chosen 1 of 2 (no turns) is never called "captured 1/2 flag castles"', () => {
  // Borealis (1) chosen once, 1 vote (3 needed): `left` null, no `due` — k = need − 1 like a 2/3 castles rival
  const diplomacy = { rules: RULES, start: 0, nextSession: 140, streak: { nation: 1, count: 1 }, leaning: { 2: 1 }, sessions: [{ bell: 110, chosen: 1 }] };
  const g = rec({ diplomacy });
  const r = H.raceModel(g);
  assert.deepEqual([r.rival.nation, r.rival.path, r.rival.left, r.rival.due], [1, 'diplomacy', null, null], 'fixture: an untimed council rival');
  assert.equal(r.rival.oneMore, undefined);
  for (const l of ['en', 'ja']) assert.doesNotMatch(line(g, l), /flag castles|旗の城/, l);
  // with a 2/3 castles rival beside it, the castles rival is the one named
  assert.deepEqual([H.raceModel(rec({ diplomacy, progress: [two(5, 0)] })).rival.nation, H.raceModel(rec({ diplomacy, progress: [two(5, 0)] })).rival.oneMore], [5, 20]);
});

test('TG48-3 the hold is the record\'s own: 30 turns → "then 30 turns", 1 → "then 1 turn"; a record without a hold names no one-more rival', () => {
  const g30 = rec({ progress: [two(3, 0)], rules: { holdBells: 30, perNation: 1, lateEvery: 5 } });
  assert.equal(H.raceModel(g30).rival.oneMore, 30);
  assert.equal(line(g30, 'en'), 'Race: Dunmar (captured 2/3 flag castles) — one more, then 30 turns · You: nothing started yet');
  assert.match(line(g30, 'ja'), /^競争：ダンマール（旗の城 2\/3 を取った）あと1つで、そこから30ターン · /);
  const g1 = rec({ progress: [{ nation: 3, captured: 2, capturedLong: 2, reachAt: null, castles: [castle(1, 80, 81), castle(2, 90, 91)] }], rules: { holdBells: 1, perNation: 1, lateEvery: 5 } });
  assert.match(line(g1, 'en'), /^Race: Dunmar \(captured 2\/3 flag castles\) — one more, then 1 turn · /);
  // no hold in the record: no floor to state, the furthest-along rival in the old words
  const none = rec({ progress: [two(3, 0)], rules: { perNation: 1, lateEvery: 5 } });
  const r = H.raceModel(none);
  assert.equal(r.rival.nation, 3);
  assert.equal(r.rival.oneMore, undefined);
  assert.doesNotMatch(line(none, 'en'), /one more/);
});

test('TG48-4 the player\'s own win reached: no one-more rival (a rival still a capture short cannot win first)', () => {
  // Aster (0, the player) held 3 castles long, its reach at 118 ≤ turn 120; Dunmar 2/3
  const mine = { nation: 0, captured: 3, capturedLong: 3, reachAt: 118, castles: [castle(1, 60, 80), castle(2, 70, 90), castle(3, 98, 118)] };
  const g = rec({ progress: [mine, two(3, 0)] });
  assert.equal(H.ownWinReached(g), true, 'fixture');
  const r = H.raceModel(g);
  assert.equal(r.rival, null);
  assert.doesNotMatch(line(g, 'en'), /one more/);
});

test('TG48-5 a council rival timed exactly at the hold (20 turns) stays named; at 21 the 2/3 castles rival is named', () => {
  // Borealis (1) chosen once with 3 votes: due at the next council (k = need − 1, votes ≥ needed)
  const dip = next => ({ rules: RULES, start: 0, nextSession: next, streak: { nation: 1, count: 1 }, leaning: { 2: 1, 3: 1, 4: 1 }, sessions: [{ bell: next - RULES.sessionEvery, chosen: 1 }] });
  const at20 = H.raceModel(rec({ progress: [two(5, 0)], diplomacy: dip(140) }));
  assert.deepEqual([at20.rival.nation, at20.rival.path, at20.rival.due, at20.rival.oneMore], [1, 'diplomacy', 20, undefined]);
  const at21 = H.raceModel(rec({ progress: [two(5, 0)], diplomacy: dip(141) }));
  assert.deepEqual([at21.rival.nation, at21.rival.path, at21.rival.oneMore], [5, 'territory', 20]);
});
