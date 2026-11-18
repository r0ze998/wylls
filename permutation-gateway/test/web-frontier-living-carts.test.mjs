// The living map's caravans (permutation-server/web/frontier/living/carts.mjs): where a cart is on its own recorded
// walk at any moment, and the cast's cart actor (living/actors.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unpackPath, routeHexes, turnsOnRoad, cartAt, cartPoint, turnMarks } from '../../permutation-server/web/frontier/living/carts.mjs';
import { castOf } from '../../permutation-server/web/frontier/living/actors.mjs';
import { pack } from '../../permutation-server/web/frontier/fcaravan.mjs';

test('a packed path unpacks to the directions it was packed from; what is not a path is refused', () => {
  for (const dirs of [[0], [5, 4, 3, 2, 1, 0], [0, 1, 2, 3, 4, 5, 0, 0, 5, 5, 2], Array.from({ length: 32 }, (_, i) => i % 6)]) {
    assert.deepEqual(unpackPath([...pack(dirs)], dirs.length), dirs);
  }
  assert.deepEqual(unpackPath([...pack([])], 0), []);
  assert.equal(unpackPath([1, 2, 3], 2), null, 'not 12 bytes');
  assert.equal(unpackPath(new Array(12).fill(0xff), 3), null, 'a direction above 5');
  assert.equal(unpackPath([...pack([0])], 33), null, 'more steps than a path has');
});

test('a walk\'s hexes: the origin, then one a step', () => {
  const h = routeHexes({ p: 2, q: 0, tile: 30 }, [0, 0, 5]);
  assert.equal(h.length, 4);
  assert.deepEqual([h[1].q - h[0].q, h[1].r - h[0].r], [1, 0]);
  assert.deepEqual([h[3].q - h[2].q, h[3].r - h[2].r], [0, 1]);
  assert.equal(routeHexes({ p: 2, q: 0, tile: 99 }, [0]), null);
});

test('where the cart is: at its origin until it leaves, between two steps on the way, gone when it has arrived', () => {
  const secs = [180, 360, 540, 720], depart = 1000;
  assert.deepEqual(cartAt(secs, depart, 900), { k: 0, f: 0, done: false });
  assert.deepEqual(cartAt(secs, depart, 1090), { k: 0, f: 0.5, done: false }, 'half way through its first step');
  assert.deepEqual(cartAt(secs, depart, 1180), { k: 1, f: 0, done: false }, 'the first step is complete at its second');
  assert.equal(cartAt(secs, depart, 1719).k, 3);
  assert.deepEqual(cartAt(secs, depart, 1720), { k: 4, f: 0, done: true });
  assert.deepEqual(cartAt([], depart, 1000), { k: 0, f: 0, done: true });
});

test('the turns on the road are the rules\' schedule: a turn counts when it starts after the departure and before the arrival', () => {
  // genesis 400, turns of 600 s: turn 2 starts at 1600. A walk of 720 s that left at 1000 is on the road then
  assert.equal(turnsOnRoad(1000, 720, 400), 1);
  assert.deepEqual(turnMarks([180, 360, 540, 720], 1000, 400), [{ bell: 2, k: 3, f: 1 / 3 }]);
  // it left exactly as a turn began: that turn does not count (bell_start − depart must be above 0)
  assert.equal(turnsOnRoad(1600, 600, 400), 0, 'arrives as the next turn begins');
  assert.equal(turnsOnRoad(1600, 601, 400), 1);
  assert.equal(turnsOnRoad(1000, 2000, 400), 3);
});

test('the cart\'s place is on the line of the step it is on, and it faces the way it goes', () => {
  const hexes = routeHexes({ p: 2, q: 0, tile: 30 }, [0, 3]);
  const start = cartPoint(hexes, { k: 0, f: 0 }), mid = cartPoint(hexes, { k: 0, f: 0.5 }), next = cartPoint(hexes, { k: 1, f: 0 });
  assert.ok(Math.abs(mid.x - (start.x + next.x) / 2) < 1e-9 && Math.abs(mid.y - (start.y + next.y) / 2) < 1e-9);
  assert.equal(cartPoint(hexes, { k: 0, f: 0.2 }).dir, 1, 'east');
  assert.equal(cartPoint(hexes, { k: 1, f: 0.2 }).dir, -1, 'back west');
});

test('the cast has a cart for a caravan on the road, with the record it stands for, and none once it has arrived', () => {
  const hexes = routeHexes({ p: 2, q: 0, tile: 30 }, [0, 0, 0, 0]);
  const cart = { key: '77:3', ownerTag: '77', seq: 3, own: true, faction: 0, cargo: [0, 0, 0, 200, 0, 0, 0, 0], hexes, secs: [180, 360, 540, 720], depart: 1000, arriveTs: 1720, arriveBell: 3 };
  const [a] = castOf({ now: 1270, bell: 1, genesisTs: 400, carts: [cart] });
  assert.equal(a.id, 'cart:77:3'); assert.equal(a.kind, 'cart'); assert.equal(a.k, 1); assert.equal(a.f, 0.5);
  assert.deepEqual(a.evidence, { record: 'caravans.json', ownerTag: '77', seq: 3, arriveTs: 1720 });
  assert.deepEqual(a.marks, [{ bell: 2, k: 3, f: 1 / 3 }]);
  assert.deepEqual(castOf({ now: 1720, bell: 2, genesisTs: 400, carts: [cart] }), []);
});
