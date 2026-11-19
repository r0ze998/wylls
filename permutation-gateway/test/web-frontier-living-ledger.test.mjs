// The living map's turn ledger (permutation-server/web/frontier/living/ledger.mjs): what a village made in a turn is
// what the page saw its stores grow by in that turn — growth only, never across an order that rewrote the record, and
// not told at all for a turn the page did not watch from its start.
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

test('bad samples are ignored', () => {
  const L = createLedger();
  L.sample(null, 0, 'h', [1]);
  L.sample(3, 0, 'h', null);
  assert.equal(L.turn(3), null);
  L.sample(3, 0, 'h', [1000, 2000]);
  L.sample(3, 9, 'h', [1500]);            // (another shape: not compared)
  assert.deepEqual(L.turn(3).gains, [0, 0]);
});
