// test-gaps-50: breaks of #435 (fix-race-sci: a rival's science count exact or not shown; hidden-count rivals named one at
// a time, Q-F435-1 (a)) and #457 (own science: the rest of this turn's village science) that left every existing test
// green. Each test below fails with one of the exact breaks in evidence/test-gaps-50/scripts/muts.mjs and passes on main.
// The sciRange values are the world's research rule replayed (goalhud.mjs sciReplay) on hand-made records of the demo's
// numbers (cost 60, −20 % for each other nation that knows the tech, at most 3; an AI gives once it holds 5): they are
// pinned as main e976026f8 computes them, with the reason each break changes them. Key-free: pure functions; no browser,
// no network, no key.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const none = () => [null, null, null, null];
const at = rows => [0, 1, 2, 3, 4, 5].map(n => rows[n] ?? none());
const sm = (rows, extra = {}) => ({ start: 43, cost: 60, need: 3, disc: [2000, 3], min: 5, at: at(rows), ...extra });

test('sciRange: a replay whose need-th tech is already past (the record lags it) is no count — exact only from this turn on', () => {
  // Borealis at the demo pace learns 79, 115, and its third tech at 151. At 152 the record still shows 2/3: the one bell
  // that fits is behind the turn, so no count (raw −1) — never "about 1 turn" from a bell the record does not show
  const s = sm({ 1: [79, 115, null, null] });
  assert.deepEqual(H.sciRange(s, 1, 150), { lo: 1, hi: 1, exact: true, raw: 1 });
  assert.deepEqual(H.sciRange(s, 1, 151), { lo: 1, hi: 1, exact: true, raw: 0 }, 'due this very turn: still exact');
  assert.deepEqual(H.sciRange(s, 1, 152), { lo: 1, hi: 1, exact: false, raw: -1 });
  assert.equal(H.sciLeft(s, 1, 152), null);
});

test('sciRange: the start offsets tried include a research start before the record\'s (negative offsets)', () => {
  // first tech at 77 (two turns before the 10-an-hour pace's 79): only a replay that starts with a head start fits;
  // offsets from 0 up would find none and say nothing
  assert.deepEqual(H.sciRange(sm({ 1: [77, 109, null, null] }, { player: 0 }), 1, 111), { lo: 31, hi: 31, exact: true, raw: 31 });
});

test('sciReplay: the AI gives once it holds `min` (not more than min), to the open tech with the least left (the first on a tie)', () => {
  // the same record read with min 4 / 5 / 6 gives other answers: `min` is the record's aiMinPledge (scienceModel `min`)
  const s = sm({ 1: [76, 109, null, null] });
  assert.deepEqual(H.sciRange({ ...s, min: 5 }, 1, 111), { lo: 30, hi: 31, exact: false });
  assert.deepEqual(H.sciRange({ ...s, min: 6 }, 1, 111), { lo: 34, hi: 34, exact: true, raw: 34 });
  assert.deepEqual(H.sciRange({ ...s, min: 4 }, 1, 111), { lo: 31, hi: 31, exact: true, raw: 31 });
  // scienceModel carries the record's aiMinPledge (5 only when the record has none)
  const g = r => ({ player: 0, science: { rules: { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3, ...r }, start: 43, at: at({}), known: [0, 0, 0, 0, 0, 0], techs: [] } });
  assert.equal(H.scienceModel(g({ aiMinPledge: 6 })).min, 6);
  assert.equal(H.scienceModel(g({})).min, 5);
});

test('sciRange: one look\'s answer is remembered per record AND per player and min — a second read of another player is not the first one\'s', () => {
  // Aster's tech 1 "at 110" may take effect two turns before its stamp when Aster is the player (SCI_PLAYER_EARLY), not
  // when it is an AI: the two answers differ, whichever is read first
  const rows = { 0: [null, 110, null, null], 1: [79, 109, null, null] };
  const ai = sm(rows, { player: 2 }), me = sm(rows, { player: 0 });
  assert.deepEqual(H.sciRange(ai, 1, 112), { lo: 33, hi: 33, exact: true, raw: 33 });
  assert.deepEqual(H.sciRange(me, 1, 112), { lo: 32, hi: 33, exact: false });
  const s = sm({ 1: [76, 109, null, null] });
  assert.deepEqual([H.sciRange({ ...s, min: 6 }, 1, 111).exact, H.sciRange({ ...s, min: 5 }, 1, 111).exact], [true, false]);
});

test('sciContext: a learn stamped after the turn read is not counted (a result\'s turn reads the record as it was)', () => {
  const later = sm({ 0: [null, 110, null, null], 1: [76, null, null, null] }, { player: 0 }), without = sm({ 1: [76, null, null, null] }, { player: 0 });
  assert.deepEqual(H.sciRange(later, 1, 108), H.sciRange(without, 1, 108));
  assert.deepEqual(H.sciRange(later, 1, 108), { lo: 33, hi: 34, exact: false });
});

test('sciContext / sciReplay: another nation\'s learn up to a turn after the rival\'s own of that tech is tried every way; the last two turns of the record are read one way', () => {
  // an AI's tech 0 at 77, a turn after Borealis's own at 76: its order in the turn is open (it may come before Borealis's
  // resolve), so the slowest replay is 78 turns, not 64
  assert.deepEqual(H.sciRange(sm({ 0: [77, null, null, null], 1: [76, null, null, null] }, { player: 2 }), 1, 78), { lo: 58, hi: 78, exact: false });
  // the same learn by the player, read at 108: replays that learn something at 107/108 the record does not show yet still fit
  assert.deepEqual(H.sciRange(sm({ 0: [77, null, null, null], 1: [76, null, null, null] }, { player: 0 }), 1, 108), { lo: 31, hi: 48, exact: false });
});

// a goal record of the demo's science rules at turn 120, the player `player` (Cinder by default: no science of its own)
const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3, aiMinPledge: 5 };
function record(rows, player = 2, pledged = [0, 0, 0, 0]) {
  const a = at(rows);
  return { v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn: 120, turnSecs: 12, posted: 40, player, castles: [],
    progress: [], leader: null, nextWave: null, waveTroops: 0, late: false, result: null,
    science: { rules: RULES, start: 43, at: a, known: a.map(x => x.filter(Number.isInteger).length), village: 0, perHour: 5,
      techs: [0, 1, 2, 3].map(i => ({ id: i, key: `t${i}`, cost: 60, pledged: pledged[i], known: false, first: null, knownBy: [] })) },
    paths: ['territory', 'science'], favours: ['science', 'science', 'territory', 'territory', 'science', 'territory'] };
}

test('raceModel (Q-F435-1 (a)): rivals whose science count is not shown are named one at a time — never "A + B"', () => {
  // test-gaps-33's learns a turn apart: Aster 78 / 110, Borealis and Ember 79 / 109 — all three at 2/3, none with a count
  const g = record({ 0: [78, 110, null, null], 1: [79, 109, null, null], 4: [79, 109, null, null] });
  for (const n of [0, 1, 4]) assert.equal(H.pathsOf(g, n, 120).find(p => p.path === 'science').left, null, `nation ${n}: no count`);
  const m = H.raceModel(g);
  assert.deepEqual([m.rival.nation, m.rival.path, m.rival.left, m.rival.soon], [0, 'science', null, 23], 'Aster: the soonest it may win');
  assert.equal(m.rival.with, undefined, 'no co-winners for a rival without a count');
  setLang('en');
  const line = H.raceLine(m, H.TEXT.en);
  assert.doesNotMatch(line, /\+/, line);
});

test('pathsOf: a researching player hides an exact count — the rival is ranked by `soon` only, with no `rank` of the hidden bell', () => {
  // Borealis 79 / 115 at the demo pace is exact (its third tech at 151), but Cinder has given science to tech 2, which
  // Borealis lacks: no count; `soon` = the fewest turns (31), and no unfloored `rank` from the bell it may not keep
  const s = sm({ 1: [79, 115, null, null] });
  assert.equal(H.sciRange(s, 1, 120).exact, true);
  const p = H.pathsOf(record({ 1: [79, 115, null, null] }, 2, [0, 0, 5, 0]), 1, 120).find(x => x.path === 'science');
  assert.deepEqual(p, { path: 'science', frac: 2 / 3, left: null, k: 2, need: 3, soon: 31 });
  // idle (nothing given): the count is shown
  assert.equal(H.pathsOf(record({ 1: [79, 115, null, null] }), 1, 120).find(x => x.path === 'science').left, 31);
});

test('sciRank: the unfloored judge\'s turn of an exact rival is 0 on the turn its need-th tech is due (sciLeft says 1)', () => {
  const s = sm({ 1: [79, 115, null, null] });
  assert.deepEqual([H.sciLeft(s, 1, 151), H.sciLeft(s, 1, 151, false), H.sciRank(s, 1, 151)], [1, 0, 0]);
  assert.deepEqual([H.sciLeft(s, 1, 150, false), H.sciRank(s, 1, 150)], [1, 1]);
});

test('sciRange: a look whose replays run past SCI_PATHS_MAX says hi = Infinity (not the most it happened to see) and no count', () => {
  // every nation learning its first two techs within a turn of Borealis's: the ways their learns may fall in their turns
  // multiply past the 400,000 replays — the answer is cut short: `hi` unknown (Infinity), never exact
  const rows = { 0: [78, 108, null, null], 1: [79, 109, null, null], 2: [79, 110, null, null], 3: [80, 109, null, null], 4: [78, 110, null, null], 5: [79, 108, null, null] };
  const x = H.sciRange(sm(rows, { player: 0 }), 1, 112);
  assert.equal(x.exact, false);
  assert.equal(x.hi, Infinity);
  assert.ok(Number.isFinite(x.lo) && x.lo >= 1, JSON.stringify(x));
  assert.equal(H.sciLeft(sm(rows, { player: 0 }), 1, 112), null);
});
