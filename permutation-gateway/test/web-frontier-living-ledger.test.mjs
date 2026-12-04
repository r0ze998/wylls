// The living map's turn ledger (permutation-server/web/frontier/living/ledger.mjs): what a village made in a turn is
// what the page saw its stores grow by in that turn — growth only, never across an order that rewrote the record, and
// not told at all for a turn the page did not watch whole: from its start, and without a gap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLedger, ledgerLines, MAX_GAP, WATCHED_FROM } from '../../permutation-server/web/frontier/living/ledger.mjs';

const ORDER = ['Food', 'Wood', 'Stone', 'Ore', 'Horses', 'Gold', 'Science', 'Influence'];
const stores = (food, wood, ore, arms) => [food, wood, 0, ore, arms, 0, 0, 0];

test('a turn\'s making is the sum of what each store grew by while the turn ran', () => {
  const L = createLedger();
  // food 12 a turn, wood 9, ore falling (the workshop eats it), arms 0.7
  for (let s = 0; s <= 600; s += 60) L.sample(41, s, 'h:100', stores(50_000 + s * 20, 30_000 + s * 15, 8_000 - s * 3, 2_000 + Math.floor(s * 1.1111)));
  const t = L.turn(41);
  assert.equal(t.whole, true);
  assert.deepEqual(t.gains, [12_000, 9_000, 0, 0, 666, 0, 0, 0], 'the ore that fell is no making');
  assert.deepEqual(ledgerLines(t.gains, ORDER), [
    { store: 0, resource: 'Food', n: 12 },
    { store: 1, resource: 'Wood', n: 9 },
    { store: 4, resource: 'Horses', n: 0.6 },
  ]);
});

test('an order that rewrote the record is not a making: the stores of two records are never compared', () => {
  const L = createLedger();
  L.sample(41, 0, 'h:100', stores(50_000, 30_000, 0, 0));
  L.sample(41, 60, 'h:100', stores(51_200, 30_900, 0, 0));
  // an order landed: food was spent, and a crate of wood came by caravan — neither is production
  L.sample(41, 61, 'h:161', stores(21_220, 230_915, 0, 0));
  L.sample(41, 121, 'h:161', stores(22_420, 231_815, 0, 0));
  assert.deepEqual(L.turn(41).gains.slice(0, 2), [2_400, 1_800]);
});

test('the sample across a change of turn is counted in the new turn; a turn not watched from its start is not whole', () => {
  const L = createLedger();
  // (food grows by 20 a second; a look a minute)
  for (const s of [300, 360, 420, 480, 540, 599]) L.sample(41, s, 'h:100', stores(10_000 + (s - 300) * 20, 0, 0, 0));
  L.sample(42, 1, 'h:100', stores(16_020, 0, 0, 0));
  for (const s of [61, 121, 181, 241, 301, 361, 421, 481, 541, 600]) L.sample(42, s, 'h:100', stores(16_000 + s * 20, 0, 0, 0));
  assert.equal(L.turn(41).whole, false, `first seen ${300 - WATCHED_FROM} s too late`);
  assert.equal(L.turn(41).gains[0], 5_980);
  assert.equal(L.turn(42).whole, true);
  assert.equal(L.turn(42).gains[0], 40 + 11_980);
  assert.equal(L.turn(40), null);
});

test('a gap of more than a turn is not bridged', () => {
  const L = createLedger();
  L.sample(41, 0, 'h:100', stores(10_000, 0, 0, 0));
  L.sample(44, 5, 'h:100', stores(46_000, 0, 0, 0));   // (the page was away for three turns)
  assert.equal(L.turn(44).gains[0], 0);
  L.sample(44, 65, 'h:100', stores(47_200, 0, 0, 0));
  assert.equal(L.turn(44).gains[0], 1_200);
});

test('a clock that runs fast: a look a second is twenty chain seconds apart, and a turn seen from the look before it began is whole', () => {
  const L = createLedger();
  // (the sample world: twenty chain seconds between two looks; the first look of turn 42 is 14 s into it)
  for (let s = 414; s < 600; s += 20) L.sample(41, s, 'h:1', stores(1_000 + s * 20, 0, 0, 0));
  for (let s = 14; s < 600; s += 20) L.sample(42, s, 'h:1', stores(13_000 + s * 20, 0, 0, 0));
  L.sample(43, 14, 'h:1', stores(13_000 + 614 * 20, 0, 0, 0));
  assert.equal(L.turn(41).whole, false, 'first seen 414 s into it');
  assert.equal(L.turn(42).whole, true, `the look before it began was ${MAX_GAP} s or less ago`);
  // (what the stores grew by from the last look of turn 41 to the last look of turn 42: 600 s of 20 a second)
  assert.equal(L.turn(42).gains[0], 600 * 20 + (13_000 - 1_000 - 600 * 20));
  assert.equal(L.turn(43).whole, true);
});

test('two looks far apart are not compared: what grew while the page was hidden is not told, and the turn is not whole', () => {
  const L = createLedger();
  L.sample(41, 100, 'h:1', stores(10_000, 0, 0, 0));
  L.sample(41, 110, 'h:1', stores(10_200, 0, 0, 0));
  L.sample(41, 500, 'h:1', stores(18_000, 0, 0, 0));   // (hidden for 390 s)
  L.sample(41, 510, 'h:1', stores(18_200, 0, 0, 0));
  assert.equal(L.turn(41).gains[0], 400);
  // the page comes back in the next turn after a long absence: that turn was not seen from its start
  L.sample(42, 300, 'h:1', stores(30_000, 0, 0, 0));
  assert.equal(L.turn(42).whole, false);
  assert.equal(L.turn(42).gains[0], 0);
});

test('a turn the page was away from for a while is not whole — a gap within it, or over its end —: what it saw grow is kept, and is not told as all the turn made', () => {
  // (the first check of unit 3a: seen from its first second, hidden from 10 s to 500 s into it, the turn was "whole"
  // with a sixth of what it made)
  const L = createLedger();
  for (const s of [0, 10, 500, 510, 599]) L.sample(41, s, 'h', stores(10_000 + s * 20, 0, 0, 0));
  L.sample(42, 1, 'h', stores(10_000 + 601 * 20, 0, 0, 0));
  assert.deepEqual([L.turn(41).whole, L.turn(41).gains[0]], [false, 200 + 200 + 1_780]);
  assert.deepEqual([L.turn(42).whole, L.turn(42).gains[0]], [true, 40], 'the turn after it, seen from the look before it began, is whole');
  // over its end: watched from its start to its middle, and the next look is early in the turn after
  const end = createLedger();
  for (const s of [0, 60, 120]) end.sample(41, s, 'h', stores(10_000 + s * 20, 0, 0, 0));
  assert.equal(end.turn(41).whole, true, 'so far nothing was missed');
  end.sample(42, 5, 'h', stores(22_100, 0, 0, 0));
  assert.deepEqual([end.turn(41).whole, end.turn(41).gains[0], end.turn(42).whole], [false, 2_400, true]);
  // by its number: two looks 90 s apart leave the turn whole, 91 s apart do not — within a turn, and over its end
  const within = gap => { const l = createLedger(); l.sample(41, 0, 'h', stores(0, 0, 0, 0)); l.sample(41, gap, 'h', stores(0, 0, 0, 0)); return l.turn(41).whole; };
  const over = into => { const l = createLedger(); l.sample(41, 0, 'h', stores(0, 0, 0, 0)); for (let s = 60; s <= 540; s += 60) l.sample(41, s, 'h', stores(0, 0, 0, 0)); l.sample(42, into, 'h', stores(0, 0, 0, 0)); return l.turn(41).whole; };
  assert.deepEqual([within(90), within(91), over(30), over(31)], [true, false, true, false]);
  // a clock set back a moment is no gap — that look is compared with nothing, and the turn stays whole —; set back
  // farther than two looks may be apart, it is one
  const back = createLedger();
  for (const s of [0, 60, 59, 119]) back.sample(41, s, 'h', stores(10_000 + s * 20, 0, 0, 0));
  assert.deepEqual([back.turn(41).whole, back.turn(41).gains[0]], [true, 1_200 + 1_200]);
  const far = createLedger();
  for (const s of [0, 60, 120, 180, 89]) far.sample(41, s, 'h', stores(10_000 + s * 20, 0, 0, 0));
  assert.equal(far.turn(41).whole, false);
  const near = createLedger();
  for (const s of [0, 60, 120, 180, 90]) near.sample(41, s, 'h', stores(10_000 + s * 20, 0, 0, 0));
  assert.equal(near.turn(41).whole, true);
});

test('within one record, a store that rose and then fell made what it rose by: a fall takes nothing back', () => {
  const L = createLedger();
  // food: 500 more, then 300 less (an upkeep ate it), then 400 more — it made 900, not the 600 it ends above its start
  for (const [s, food] of [[0, 10_000], [30, 10_500], [60, 10_200], [90, 10_600]]) L.sample(41, s, 'h', stores(food, 0, 0, 0));
  assert.equal(L.turn(41).gains[0], 900);
});

test('only a few turns are kept', () => {
  const L = createLedger();
  for (let b = 10; b <= 20; b++) L.sample(b, 0, 'h', stores(b * 1000, 0, 0, 0));
  assert.equal(L.turn(10), null);
  assert.notEqual(L.turn(20), null);
  assert.notEqual(L.turn(16), null);
});

test('what is told: at least a tenth of a unit, the largest first, a few at most; whole units from one, a decimal below one', () => {
  assert.deepEqual(ledgerLines([12_900, 99, 100, 0, 9_990, 250_000, 0, 0], ORDER, { most: 3 }), [
    { store: 5, resource: 'Gold', n: 250 },
    { store: 0, resource: 'Food', n: 12 },
    { store: 4, resource: 'Horses', n: 9 },
  ]);
  assert.deepEqual(ledgerLines([7_400, 0, 0, 0, 700], ORDER), [{ store: 0, resource: 'Food', n: 7 }, { store: 4, resource: 'Horses', n: 0.7 }]);
  assert.deepEqual(ledgerLines([0, 0, 0, 0, 0, 0, 0, 0], ORDER), []);
  assert.deepEqual(ledgerLines(null, ORDER), []);
  assert.deepEqual(ledgerLines([5_000], []), [], 'a store without a name is not told');
});

test('the bounds, by their numbers: a turn is watched from its start within its first 12 seconds; two looks are compared up to 90 seconds apart, across a turn\'s change too; four turns back are kept', () => {
  assert.deepEqual([WATCHED_FROM, MAX_GAP], [12, 90]);
  const firstSeen = into => { const L = createLedger(); L.sample(41, into, 'h', stores(0, 0, 0, 0)); return L.turn(41).whole; };
  assert.deepEqual([0, 12, 13, undefined].map(firstSeen), [true, true, false, false]);
  // 90 s apart: compared; 91: not (the first look is at the turn's very first second)
  const grown = (gap, by = 500) => { const L = createLedger(); L.sample(41, 0, 'h', stores(1_000, 0, 0, 0)); L.sample(41, gap, 'h', stores(1_000 + by, 0, 0, 0)); return L.turn(41).gains[0]; };
  assert.deepEqual([1, 90, 91].map(gap => grown(gap)), [500, 500, 0]);
  // two looks in one second are compared; a look from before the last one is not (the clock stepped back)
  assert.equal(grown(0), 500);
  const back = createLedger();
  back.sample(41, 100, 'h', stores(1_000, 0, 0, 0)); back.sample(41, 99, 'h', stores(1_500, 0, 0, 0));
  assert.equal(back.turn(41).gains[0], 0);
  // the least a store can grow by is counted
  assert.equal(grown(60, 1), 1);
  // across a turn's change, a turn being 600 s: from 550 s into one to 40 s into the next is 90 s — compared, and the
  // new turn was watched from its start; a second more is neither
  const across = into => { const L = createLedger(); L.sample(41, 550, 'h', stores(1_000, 0, 0, 0)); L.sample(42, into, 'h', stores(1_500, 0, 0, 0)); return [L.turn(42).gains[0], L.turn(42).whole]; };
  assert.deepEqual([across(40), across(41)], [[500, true], [0, false]]);
  // a world whose turns are 30 s says so: from 20 s into one to 5 s into the next is 15 s
  const short = createLedger({ bellSecs: 30 });
  short.sample(7, 20, 'h', stores(1_000, 0, 0, 0)); short.sample(8, 5, 'h', stores(1_500, 0, 0, 0));
  assert.deepEqual([short.turn(8).gains[0], short.turn(8).whole], [500, true]);
  // the turn before the last look's turn is "the turn before" only when it is the one before
  const skipped = createLedger({ bellSecs: 30 });
  skipped.sample(7, 20, 'h', stores(1_000, 0, 0, 0)); skipped.sample(9, 20, 'h', stores(1_500, 0, 0, 0));
  assert.deepEqual([skipped.turn(9).gains[0], skipped.turn(9).whole], [500, false], '60 s apart: compared, but a turn lies between');
  // four turns back are kept, the fifth is gone
  const L = createLedger();
  for (let b = 10; b <= 20; b++) L.sample(b, 0, 'h', stores(b * 1000, 0, 0, 0));
  assert.deepEqual([15, 16, 20].map(b => L.turn(b) !== null), [false, true, true]);
  // what a turn is told as is the reader's own: writing on it changes nothing kept
  const kept = createLedger();
  kept.sample(41, 0, 'h', stores(1_000, 0, 0, 0)); kept.sample(41, 60, 'h', stores(1_500, 0, 0, 0));
  kept.turn(41).gains[0] = 9;
  assert.equal(kept.turn(41).gains[0], 500);
});

test('what is told, at its bounds: a tenth of a unit is told and less is not; whole units from one unit on; equal makings in the stores\' own order; four at most where it is not said', () => {
  assert.deepEqual(ledgerLines([100, 99], ORDER), [{ store: 0, resource: 'Food', n: 0.1 }]);
  assert.deepEqual(ledgerLines([999, 1_000, 1_900, 2_000], ORDER).map(l => [l.store, l.n]), [[3, 2], [1, 1], [2, 1], [0, 0.9]]);
  assert.deepEqual(ledgerLines([5_000, 4_000, 3_000, 2_000, 1_000], ORDER).map(l => l.store), [0, 1, 2, 3]);
  assert.deepEqual(ledgerLines([5_000, 4_000, 3_000, 2_000, 1_000], ORDER, { most: 5 }).map(l => l.store), [0, 1, 2, 3, 4]);
  assert.deepEqual(ledgerLines([5_000, 'x', NaN, -3_000], ORDER), [{ store: 0, resource: 'Food', n: 5 }], 'what is no making is not told');
  assert.deepEqual(ledgerLines([5_000], null), []);
});

test('bad samples are ignored', () => {
  const L = createLedger();
  L.sample(null, 0, 'h', [1]);
  L.sample(3, 0, 'h', null);
  assert.equal(L.turn(3), null);
  L.sample(3, 0, 'h', [1000, 2000]);
  L.sample(3, 9, 'h', [1500]);            // (another shape: not compared)
  assert.deepEqual(L.turn(3).gains, [0, 0]);
});
