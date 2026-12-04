// The living map's caravans (permutation-server/web/frontier/living/carts.mjs): where a cart is on its own recorded
// walk at any moment, and the cast's cart actor (living/actors.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unpackPath, routeHexes, turnsOnRoad, cartAt, cartPoint, pointOn, routePoints, turnMarks } from '../../permutation-server/web/frontier/living/carts.mjs';
import { castOf } from '../../permutation-server/web/frontier/living/actors.mjs';
import { pack } from '../../permutation-server/web/frontier/fcaravan.mjs';

test('a packed path unpacks to the directions it was packed from; what is not a path is refused', () => {
  for (const dirs of [[0], [5, 4, 3, 2, 1, 0], [0, 1, 2, 3, 4, 5, 0, 0, 5, 5, 2], Array.from({ length: 32 }, (_, i) => i % 6)]) {
    assert.deepEqual(unpackPath([...pack(dirs)], dirs.length), dirs);
  }
  // a road has at least one step (caravan.rs walk refuses a path of none): twelve bytes with no step are no road
  assert.equal(unpackPath([...pack([])], 0), null);
  assert.deepEqual(unpackPath([...pack([3])], 1), [3]);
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

test('a road\'s ends may stand before a village\'s gate: only the first and the last point move, and the cart walks to them', () => {
  const hexes = routeHexes({ p: 2, q: 0, tile: 30 }, [0, 0, 0]);
  const plain = routePoints(hexes), gate = { x: plain[3].x - 7, y: plain[3].y + 21 }, yard = { x: plain[0].x + 5, y: plain[0].y + 9 };
  const pts = routePoints(hexes, { first: yard, last: gate });
  assert.deepEqual(pts[0], yard); assert.deepEqual(pts[3], gate);
  assert.deepEqual(pts.slice(1, 3), plain.slice(1, 3), 'the tiles between are their own middles');
  assert.notEqual(pts[3], gate, 'a copy: the caller\'s point is not kept');
  // on its last step the cart goes from the third tile's middle to the gate, and stands there when it has arrived
  const half = pointOn(pts, { k: 2, f: 0.5 });
  assert.ok(Math.abs(half.x - (plain[2].x + gate.x) / 2) < 1e-9 && Math.abs(half.y - (plain[2].y + gate.y) / 2) < 1e-9);
  assert.deepEqual({ x: pointOn(pts, { k: 3, f: 0 }).x, y: pointOn(pts, { k: 3, f: 0 }).y }, gate);
  // without ends it is the plain road, as cartPoint walks it
  assert.deepEqual(pointOn(routePoints(hexes), { k: 1, f: 0.25 }), cartPoint(hexes, { k: 1, f: 0.25 }));
  // a road of one tile has no last point to move
  assert.equal(routePoints(hexes.slice(0, 1), { last: gate }).length, 1);
});

test('what is not a path, the rest: no path at all, a count of steps that is no count, a direction of 6', () => {
  assert.equal(unpackPath(null, 2), null);
  assert.equal(unpackPath(undefined, 0), null);
  for (const steps of [-1, 2.5, NaN, undefined, null, '2']) assert.equal(unpackPath([...pack([0, 1])], steps), null, `steps ${steps}`);
  // three bits hold 6 and 7; a path does not
  assert.equal(unpackPath([6, ...new Array(11).fill(0)], 1), null);
  assert.deepEqual(unpackPath([5, ...new Array(11).fill(0)], 1), [5]);
  // a step whose three bits lie across two bytes is read from both (the third step: bits 6 to 8)
  assert.deepEqual(unpackPath([0b01_000_000, 0b0000000_1, ...new Array(10).fill(0)], 3), [0, 0, 5]);
  // twelve BYTES: as the feed gives them (a typed array) or as a list — and a list with something else in it is no path
  assert.deepEqual([unpackPath(pack([5, 4, 3]), 3), unpackPath(Uint8Array.from(pack([5, 4, 3])), 3), unpackPath(Array.from(pack([5, 4, 3])), 3)], [[5, 4, 3], [5, 4, 3], [5, 4, 3]]);
  for (const bad of [256, -1, 1.5, '1', null, undefined, NaN, 1n]) {
    for (const at of [0, 5, 11]) { const path = new Array(12).fill(0); path[at] = bad; assert.equal(unpackPath(path, 1), null, `${typeof bad} ${String(bad)} at ${at}`); }
  }
  const holed = new Array(12).fill(0); delete holed[3];
  assert.equal(unpackPath(holed, 1), null, 'a list with a gap in it');
  // the last step of the longest road is read from the last byte's top three bits, and nothing past it
  assert.deepEqual(unpackPath([...new Array(11).fill(0), 0b101_000_00], 32).slice(30), [0, 5]);
  // a byte is 0 to 255, the last of them too; and what lies past a road's steps is not read (the feed leaves nothing
  // there, but a road is its steps)
  assert.deepEqual([unpackPath([5, 255, 255, ...new Array(9).fill(0)], 1), unpackPath([...new Array(11).fill(255), 0], 1)], [[5], null]);
  assert.deepEqual(unpackPath([0b00_101_101, ...new Array(10).fill(0), 255], 2), [5, 5]);
});

test('the turns on the road, the rest: a departure in the middle of a turn, a second after one began, a world whose turns are short', () => {
  // genesis 400, turns of 600 s: turn 1 began at 1,000 and turn 2 begins at 1,600. It left at 1,100
  assert.deepEqual([turnsOnRoad(1100, 500, 400), turnsOnRoad(1100, 501, 400), turnsOnRoad(1100, 1101, 400)], [0, 1, 2]);
  assert.deepEqual(turnMarks([300, 600, 900, 1200], 1100, 400), [{ bell: 2, k: 1, f: 2 / 3 }, { bell: 3, k: 3, f: 2 / 3 }]);
  // it left a second before a turn began: that turn counts, and its mark is a second into the first step
  assert.equal(turnsOnRoad(1599, 600, 400), 1);
  assert.deepEqual(turnMarks([180, 360, 540, 720], 1599, 400), [{ bell: 2, k: 0, f: 1 / 180 }, { bell: 3, k: 3, f: 61 / 180 }]);
  // a turn that begins as it arrives has no mark, one that begins a second before has
  assert.deepEqual(turnMarks([600], 1600, 400), []);
  assert.deepEqual(turnMarks([601], 1600, 400), [{ bell: 3, k: 0, f: 600 / 601 }]);
  assert.deepEqual(turnMarks([], 1599.5, 400), [], 'a walk of no steps has no marks');
  // turns of 30 s: three begin while a walk of 100 s that left as turn 20 began is on the road
  assert.equal(turnsOnRoad(1000, 100, 400, 30), 3);
  assert.deepEqual(turnMarks([50, 100], 1000, 400, 30), [{ bell: 21, k: 0, f: 30 / 50 }, { bell: 22, k: 1, f: 10 / 50 }, { bell: 23, k: 1, f: 40 / 50 }]);
});

test('a record that is none does not hold the page: a walk without end, a turn of no length, a time that is no number have no turns and no marks — and no walk is counted through more than 512 turns', () => {
  // (until the first check of unit 3a each of these counted for ever: a walk whose last step is done at Infinity
  // filled the memory with marks)
  for (const total of [Infinity, -Infinity, NaN]) assert.equal(turnsOnRoad(1000, total, 400), 0, `a walk of ${total} s`);
  for (const bellSecs of [0, -600, NaN, Infinity, -Infinity]) assert.equal(turnsOnRoad(1000, 720, 400, bellSecs), 0, `turns of ${bellSecs} s`);
  for (const depart of [NaN, Infinity, -Infinity]) assert.equal(turnsOnRoad(depart, 720, 400), 0, `left at ${depart}`);
  for (const genesis of [NaN, Infinity, -Infinity]) assert.equal(turnsOnRoad(1000, 720, genesis), 0, `a world begun at ${genesis}`);
  assert.deepEqual([turnMarks([180, Infinity], 1000, 400), turnMarks([180, NaN], 1000, 400), turnMarks([180, 720], 1000, 400, 0), turnMarks([180, 720], 1000, 400, -30), turnMarks([180, 720], NaN, 400), turnMarks([180, 720], 1000, Infinity)], [[], [], [], [], [], []]);
  // a number written as a word, and nothing where a number belongs, are no numbers either — each of the four, alone
  // (the walk itself is a walk: one turn begins while it is on the road)
  assert.deepEqual([turnsOnRoad(1000, 720, 400, 600), turnMarks([180, 720], 1000, 400, 600).length], [1, 1]);
  for (const none of ['1000', null, true, [1000], {}]) {
    assert.deepEqual([turnsOnRoad(none, 720, 400, 600), turnsOnRoad(1000, none, 400, 600), turnsOnRoad(1000, 720, none, 600), turnsOnRoad(1000, 720, 400, none)], [0, 0, 0, 0], `${typeof none} ${String(none)}`);
    assert.deepEqual([turnMarks([180, 720], none, 400, 600), turnMarks([180, none], 1000, 400, 600), turnMarks([180, 720], 1000, none, 600), turnMarks([180, 720], 1000, 400, none)], [[], [], [], []], `${typeof none} ${String(none)}`);
  }
  assert.deepEqual([turnsOnRoad(undefined, 720, 400), turnsOnRoad(1000, undefined, 400), turnsOnRoad(1000, 720, undefined)], [0, 0, 0]);
  // the bound. Genesis 400, left at 1,000: turn 2 is the first on the road and turn 513 the 512th, which begins
  // 307,200 s after the departure. A walk that long is on the road through 511 turns, a second longer through 512 —
  // and so is every longer one
  assert.deepEqual([307_200, 307_201, 307_800, 307_801, 1e9, Number.MAX_SAFE_INTEGER].map(total => turnsOnRoad(1000, total, 400)), [511, 512, 512, 512, 512, 512]);
  assert.deepEqual([turnMarks([307_801], 1000, 400).length, turnMarks([1e9], 1000, 400).length], [512, 512]);
  assert.deepEqual(turnMarks([1e9], 1000, 400).at(-1).bell, 513);
  // a moment or a length past what a double holds to the second is none (the rules' are i64 seconds): such a walk
  // has no turns — and its count ends. (The second check of unit 3a: past 2^53 a turn number does not grow by one,
  // and a bound counted from it never came: these three ran for ever)
  assert.deepEqual([turnsOnRoad(9e18, 1000, 0, 600), turnMarks([600], 9e18, 0), turnMarks([600], 1.8e9, -9e18), turnsOnRoad(1000, Number.MAX_VALUE, 400), turnsOnRoad(1000, 2 ** 53, 400)], [0, [], [], 0, 0]);
  // …and a turn is a turn the rules can count (travel.rs bell_at: a u32): a walk whose turns would run past the
  // last there can be has none. The last walk that has them begins 512 turns before that last turn
  const LAST = 0xffffffff, in600 = turn => 600 * turn + 1;
  assert.deepEqual([turnsOnRoad(in600(LAST - 513), 700, 0), turnsOnRoad(in600(LAST - 512), 700, 0), turnsOnRoad(in600(LAST), 700, 0)], [1, 0, 0]);
  assert.deepEqual(turnMarks([700], in600(LAST - 513), 0).map(m => m.bell), [LAST - 512]);
  // a turn of no length is none also where the walk left before the world began (every "turn" would begin at once);
  // a turn a second long is a turn: four begin while a walk of 5 s is on the road
  assert.deepEqual([turnsOnRoad(-100, 720, 400, 0), turnMarks([180, 720], -100, 400, 0)], [0, []]);
  assert.deepEqual([turnsOnRoad(1000, 5, 400, 1), turnMarks([5], 1000, 400, 1).map(m => m.bell)], [4, [601, 602, 603, 604]]);
});

test('a caravan that left before the world\'s first turn began: the first turn that counts is turn 1 (travel.rs bell_at: the turn of a second before the world is 0)', () => {
  // genesis 400, left at −1,100: turn 1 begins 2,100 s after it left, turn 2 2,700 s, turn 3 3,300 s
  assert.deepEqual([2100, 2101, 2701, 3301].map(total => turnsOnRoad(-1100, total, 400)), [0, 1, 2, 3]);
  assert.deepEqual(turnMarks([1500, 3000], -1100, 400), [{ bell: 1, k: 1, f: 0.4 }, { bell: 2, k: 1, f: 0.8 }]);
  // it left in the world's first second: turn 1, 600 s on
  assert.deepEqual([turnsOnRoad(400, 600, 400), turnsOnRoad(400, 601, 400)], [0, 1]);
});

test('where the cart is, the rest: a walk of one step, a second into a step, a step shorter than a second', () => {
  assert.deepEqual(cartAt([180], 1000, 1090), { k: 0, f: 0.5, done: false });
  assert.deepEqual(cartAt([180], 1000, 1180), { k: 1, f: 0, done: true });
  assert.deepEqual(cartAt([180, 360], 1000, 1001), { k: 0, f: 1 / 180, done: false });
  assert.deepEqual(cartAt([180, 360], 1000, 1000), { k: 0, f: 0, done: false });
  // (a step is counted at least a second long: the share of it is never more than the time)
  assert.deepEqual(cartAt([0.5, 100], 0, 0.25), { k: 0, f: 0.25, done: false });
  // at the second it leaves it has done no step — also where its record says a step takes no time
  assert.deepEqual([cartAt([0, 5], 1000, 1000), cartAt([0, 5], 1000, 1001)], [{ k: 0, f: 0, done: false }, { k: 1, f: 1 / 5, done: false }]);
  // through a step, the share of it grows from nothing to all but all of it: never the whole (then the step is done)
  assert.deepEqual([0, 1, 90, 179].map(s => cartAt([180, 360], 1000, 1180 + s)), [0, 1, 90, 179].map(s => ({ k: 1, f: s / 180, done: false })));
});

test('a cart that stands at the end of its road faces the way it came; one that goes neither east nor west keeps facing as it did; one with nowhere to go faces east', () => {
  const east = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 5 }], west = [{ x: 0, y: 0 }, { x: -10, y: 0 }, { x: -20, y: 5 }];
  assert.deepEqual(pointOn(east, { k: 2, f: 0 }), { x: 20, y: 5, dir: 1 });
  assert.deepEqual(pointOn(west, { k: 2, f: 0 }), { x: -20, y: 5, dir: -1 });
  // past its last step — the walk is done —: at the end, as it came
  assert.deepEqual(pointOn(west, { k: 3, f: 0 }), { x: -20, y: 5, dir: -1 });
  assert.deepEqual(pointOn(east, { k: 9, f: 0.7 }), { x: 20, y: 5, dir: 1 });
  // (the way it CAME is its last step's, not the road's: east, then back west to its end)
  assert.deepEqual(pointOn([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 5 }], { k: 2, f: 0 }), { x: 5, y: 5, dir: -1 });
  // a step straight down after a step west: still facing west; a road that only goes down: east
  assert.deepEqual(pointOn([{ x: 0, y: 0 }, { x: -10, y: 0 }, { x: -10, y: 10 }], { k: 1, f: 0.5 }), { x: -10, y: 5, dir: -1 });
  assert.deepEqual(pointOn([{ x: 0, y: 0 }, { x: 0, y: 10 }], { k: 0, f: 0.5 }), { x: 0, y: 5, dir: 1 });
  assert.deepEqual(pointOn([{ x: 3, y: 4 }], { k: 0, f: 0 }), { x: 3, y: 4, dir: 1 });
  // the least step east is a step east
  assert.equal(pointOn([{ x: 0, y: 0 }, { x: 0.5, y: 10 }], { k: 0, f: 0 }).dir, 1);
  assert.equal(pointOn([{ x: 0, y: 0 }, { x: -0.5, y: 10 }], { k: 0, f: 0 }).dir, -1);
});

test('a road\'s ends, the rest: a road of one tile has only a first point; of two, both ends may stand elsewhere; of none, nothing', () => {
  const hexes = routeHexes({ p: 2, q: 0, tile: 30 }, [0]), plain = routePoints(hexes), yard = { x: 1, y: 2 }, gate = { x: 3, y: 4 };
  assert.deepEqual(routePoints(hexes.slice(0, 1), { last: gate }), [plain[0]]);
  assert.deepEqual(routePoints(hexes.slice(0, 1), { first: yard, last: gate }), [yard]);
  assert.deepEqual(routePoints(hexes, { first: yard, last: gate }), [yard, gate]);
  assert.deepEqual(routePoints(hexes, { last: gate }), [plain[0], gate]);
  assert.deepEqual(routePoints([], { first: yard, last: gate }), []);
  assert.deepEqual(routePoints(hexes, null), plain);
  // a walk's hexes are its own: one a step, each a step from the last in its direction
  assert.deepEqual(routeHexes({ p: 2, q: 0, tile: 30 }, []).length, 1);
  const round = routeHexes({ p: 2, q: 0, tile: 30 }, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual([round[6].q - round[0].q, round[6].r - round[0].r], [0, 0], 'the six directions, each once, come back');
});

test('the cast has a cart for a caravan on the road, with the record it stands for, and none once it has arrived', () => {
  const hexes = routeHexes({ p: 2, q: 0, tile: 30 }, [0, 0, 0, 0]);
  const cart = { key: '77:3', ownerTag: '77', seq: 3, own: true, faction: 0, cargo: [0, 0, 0, 200, 0, 0, 0, 0], hexes, secs: [180, 360, 540, 720], depart: 1000, arriveTs: 1720, arriveBell: 3 };
  const [a] = castOf({ now: 1270, bell: 1, genesisTs: 400, carts: [cart] });
  assert.equal(a.id, 'cart:77:3'); assert.equal(a.kind, 'cart'); assert.equal(a.k, 1); assert.equal(a.f, 0.5);
  assert.deepEqual(a.evidence, { record: 'caravans.json', ownerTag: '77', seq: 3, arriveTs: 1720 });
  assert.equal(a.to, null, 'a record that does not say where it goes: the actor does not either');
  // where it goes is what the public feed says: a village (its site: every village is named by it) or a storehouse
  const [b] = castOf({ now: 1270, bell: 1, genesisTs: 400, carts: [{ ...cart, to: { p: 2, q: 0, tile: 7, kind: 'village', site: 3 } }] });
  assert.deepEqual(b.to, { p: 2, q: 0, tile: 7, kind: 'village', site: 3 });
  const [c] = castOf({ now: 1270, bell: 1, genesisTs: 400, carts: [{ ...cart, to: { p: 2, q: 0, tile: 44, kind: 'vault' } }] });
  assert.deepEqual(c.to, { p: 2, q: 0, tile: 44, kind: 'vault', site: null });
  assert.deepEqual(a.marks, [{ bell: 2, k: 3, f: 1 / 3 }]);
  assert.deepEqual(castOf({ now: 1720, bell: 2, genesisTs: 400, carts: [cart] }), []);
  // a walk whose times are no numbers is no walk: no cart stands on it (and the cast is made all the same)
  for (const bad of [{ secs: [180, 360, 540, Infinity] }, { secs: [180, NaN, 540, 720] }, { secs: [180, '360', 540, 720] }, { secs: null }, { secs: undefined }, { depart: NaN }, { depart: Infinity }, { depart: '1000' }, { depart: 1000n }, { depart: undefined }]) {
    assert.deepEqual(castOf({ now: 1270, bell: 1, genesisTs: 400, carts: [{ ...cart, ...bad }, { ...cart, key: '78:1' }] }).map(x => x.id), ['cart:78:1'], Object.keys(bad)[0] + ' ' + String(Object.values(bad)[0]));
  }
});
