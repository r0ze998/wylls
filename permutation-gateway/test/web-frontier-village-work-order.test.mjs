// The order of a village's work (map/board.mjs villageWork): the order of its items' TIMES, not of the record's slots.
// A holding's queue is serial — an item begins when the one before it ends —, but its record keeps the items by slot,
// and a new item is put in the first FREE slot: a slot that a finished building left holds the NEWEST item. Read by
// slot, the map's first scaffold and its ring were the item that only waits (seen on the sample world, 2026-11-18).
// What reads this function, and what does not:
//   - the scaffolds on the map of the viewer's ACTIVE village (map/villagework.mjs scaffoldsOf, asked by the tile
//     painter): the first is the one being built, the others wait. This is all a player sees of the change.
//   - the tile painter also takes the fields' sheaves and what the village has built from it (not its `queue`).
//   - NOT the queue in the village's panel (hud/rulebook.mjs queueNow, which told the items by their times
//     already), nor the "done in" of the next building on the rail (hud/hud.mjs holdingCountdowns: the soonest of
//     the queue fland.mjs holdingFacts gives, sorted there).
//   - NOT the scaffolds of the viewer's OTHER villages (app.mjs constructionsNow): one a village, the first slot
//     that is under way — where a slot was used again, that is still the item that waits. Not changed by this unit.
// (The main line's own test of the village at work, web-frontier-board.test.mjs, is on the list the key-free CI job
// leaves out; this file is run there by its line in scripts/ci/node-key-reviewed.txt.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { villageWork } from '../../permutation-server/web/frontier/map/board.mjs';
import { scaffoldsOf } from '../../permutation-server/web/frontier/map/villagework.mjs';

const NOW = 100_000;
const FREE = { doneAt: '0', kind: 0, arg: 0 };
/** A building of kind `item` in the queue, done `doneIn` seconds from now. */
const build = (item, doneIn, now = NOW) => ({ doneAt: String(now + doneIn), kind: 1, arg: item });
/** A town with nothing built yet (so a first farm takes 3,600 + 1,800 s), and this queue. */
const holding = queue => ({ p: 2, q: 0, site: 3, tile: 7, tier: 1, production: [], queue });
const order = w => w.queue.map(q => [q.slot, q.item]);
/** What is told of the work, without where it lies in the record. */
const told = w => w.queue.map(q => [q.item, q.kind, q.doneAt, q.startAt, q.share]);

test('a village\'s work is told in the order of its items\' times, not of the record\'s slots: the item that ends first is the one being built, wherever it lies', () => {
  // the slots in the order of their times: told as they lie
  const inOrder = villageWork(holding([build(0, 1800), build(3, 9000), FREE, FREE]), NOW);
  assert.deepEqual(order(inOrder), [[0, 0], [1, 3]]);
  // a slot a finished building left holds the newest item: the farm that ends first is the one being built, though
  // it lies in the second slot
  const reused = villageWork(holding([build(3, 9000), build(0, 1800), FREE, FREE]), NOW);
  assert.deepEqual(order(reused), [[1, 0], [0, 3]]);
  // …and it is the same work either way: what is built, how far along it is, when the next begins
  assert.deepEqual(told(reused), told(inOrder));
  assert.equal(reused.queue[0].startAt, NOW + 1800 - 5400, 'a first farm takes 3,600 + 1,800 s: it began that long before its end');
  assert.ok(Math.abs(reused.queue[0].share - 3600 / 5400) < 1e-9, 'two thirds done');
  assert.equal(reused.queue[1].startAt, NOW + 1800, 'the mine waits for it');
  assert.equal(reused.queue[1].share, 0);
  // three items, the newest in the first slot and the one being built in the last
  const three = villageWork(holding([build(2, 20000), build(3, 9000), FREE, build(0, 1800)]), NOW);
  assert.deepEqual(order(three), [[3, 0], [1, 3], [0, 2]]);
  assert.deepEqual(three.queue.map(q => q.startAt), [NOW - 3600, NOW + 1800, NOW + 9000], 'each begins when the one before it ends');
  // (a finished item and a free slot are no work, wherever they lie — and an item that ends this very second is finished)
  assert.deepEqual(order(villageWork(holding([build(3, -5), FREE, build(0, 1800), FREE]), NOW)), [[2, 0]]);
  assert.deepEqual(order(villageWork(holding([build(3, 0), build(0, 1800), FREE, FREE]), NOW)), [[1, 0]]);
  // (two items that end in the same second — the record of a serial queue has none —: by slot)
  assert.deepEqual(order(villageWork(holding([FREE, build(3, 1800), build(0, 1800), FREE]), NOW)), [[1, 3], [2, 0]]);
  // (the times are numbers, though the record writes them as text: an item that ends at 1,000,500 comes after one
  // that ends at 999,500 — read as text it would come before)
  const late = 999_000;
  assert.deepEqual(order(villageWork(holding([build(3, 1500, late), build(0, 500, late), FREE, FREE]), late)), [[1, 0], [0, 3]]);
  // the scaffolds on the map are made from this order: the first is the one being built, the others wait
  const scaffolds = scaffoldsOf(holding([build(3, 9000), build(0, 1800), FREE, FREE]), NOW);
  assert.deepEqual(scaffolds.map(c => [c.item, c.queued]), [[0, false], [3, true]]);
  assert.ok(Math.abs(scaffolds[0].share - 3600 / 5400) < 1e-9);
  assert.equal(scaffolds[1].share, 0);
});
