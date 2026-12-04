// The living map makes room (permutation-server/web/frontier/living/room.mjs): the cast's tags near a tile whose
// label pile the map has put away make way with it, and the numbers of a turn stand in a block, never on each other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK_ROW, HUSH_REACH, blockRoom, blockSlots, chipWidth, reserveSaid, seatOf, tagsClearOf } from '../../permutation-server/web/frontier/living/room.mjs';

const R = 44, REACH = R * HUSH_REACH;

test('with nothing put away every tag stands', () => {
  const tags = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 500, y: 0 }];
  assert.deepEqual(tagsClearOf(tags, [], REACH), tags);
  assert.deepEqual(tagsClearOf(tags, null, REACH), tags);
  assert.deepEqual(tagsClearOf(null, [{ x: 0, y: 0 }], REACH), []);
});

test('a tag that names something on the tile, or on the ring of tiles round it, makes way; one farther off stands', () => {
  const village = { x: 1000, y: 400 };
  const tags = [
    { id: 'build', x: 960, y: 380, anchor: { x: 1000, y: 400 } },          // hung beside the village, anchored on it
    { id: 'reserve', x: 950, y: 460, anchor: { x: 950, y: 458 } },          // a figure before the gate
    { id: 'cart-at-gate', x: 1010, y: 430, anchor: { x: 1010, y: 462 } },   // a cart that has all but arrived
    { id: 'cart-next-tile', x: 1076, y: 380, anchor: { x: 1076, y: 400 } }, // on the tile beside it (√3 radii off)
    { id: 'cart-two-off', x: 1152, y: 380, anchor: { x: 1152, y: 400 } },   // two tiles off
    { id: 'seal-far', x: 1400, y: 100 },                                   // no anchor: its own point is its place
  ];
  assert.deepEqual(tagsClearOf(tags, [village], REACH).map(t => t.id), ['cart-two-off', 'seal-far']);
  // (the tag's own point may lie within reach while what it names does not: it is the place of what it names that counts)
  assert.deepEqual(tagsClearOf([{ id: 'x', x: 1020, y: 400, anchor: { x: 1300, y: 400 } }], [village], REACH).map(t => t.id), ['x']);
});

test('a tag that is marked to stay stands whatever plays: a threat at the gates is not put away for a moment\'s caption', () => {
  const village = { x: 1000, y: 400 };
  const tags = [{ id: 'threat', x: 1000, y: 470, anchor: { x: 1000, y: 400 }, stay: true }, { id: 'build', x: 960, y: 380, anchor: { x: 1000, y: 400 } }];
  assert.deepEqual(tagsClearOf(tags, [village], REACH).map(t => t.id), ['threat']);
});

test('two tiles put away: a tag near either makes way', () => {
  const tags = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 400, y: 0 }, { id: 'c', x: 800, y: 0 }];
  assert.deepEqual(tagsClearOf(tags, [{ x: 10, y: 0 }, { x: 790, y: 0 }], REACH).map(t => t.id), ['b']);
});

test('the numbers of a turn stand in a block: up to three in a row, four in two rows of two, each row about the middle', () => {
  assert.deepEqual(blockSlots(0), []);
  assert.deepEqual(blockSlots(1), [{ col: 0, row: 0, rows: 1 }]);
  assert.deepEqual(blockSlots(2).map(s => s.col), [-0.5, 0.5]);
  assert.deepEqual(blockSlots(3).map(s => [s.col, s.row]), [[-1, 0], [0, 0], [1, 0]]);
  assert.deepEqual(blockSlots(4).map(s => [s.col, s.row]), [[-0.5, 0], [0.5, 0], [-0.5, 1], [0.5, 1]]);
  assert.deepEqual(blockSlots(5).map(s => [s.col, s.row]), [[-1, 0], [0, 0], [1, 0], [-0.5, 1], [0.5, 1]]);
  assert.deepEqual(blockSlots(6).map(s => [s.col, s.row]), [[-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]);
  for (let n = 1; n <= 8; n++) {
    const slots = blockSlots(n);
    assert.equal(slots.length, n);
    // no two in one place, no row longer than three, every row about the middle
    assert.equal(new Set(slots.map(s => `${s.col},${s.row}`)).size, n);
    for (let r = 0; r < slots[0].rows; r++) {
      const row = slots.filter(s => s.row === r);
      assert.ok(row.length >= 1 && row.length <= BLOCK_ROW, `row ${r} of ${n}`);
      assert.ok(Math.abs(row.reduce((a, s) => a + s.col, 0)) < 1e-9, 'about the middle');
    }
  }
});

test('the room the block takes: as wide as its longest row, from its lowest plate\'s foot to its highest plate\'s top with the climb', () => {
  assert.equal(blockRoom(0, { pitch: 80, row: 31, base: 60 }), null);
  assert.equal(blockRoom(3, { pitch: 0, row: 31, base: 60 }), null, 'no pitch: no room is claimed');
  // one number: one plate, 27 px high, its middle 60 px above the village's point
  assert.deepEqual(blockRoom(1, { pitch: 80, row: 31, base: 60 }), { x: -40, y: -73.5, w: 80, h: 27 });
  // four numbers: two rows of two; the upper row's middle is 31 px above the lower's, and the block climbs 10 px
  const four = blockRoom(4, { pitch: 80, row: 31, base: 60, rise: 10 });
  assert.deepEqual(four, { x: -80, y: -(60 + 31 + 10 + 13.5), w: 160, h: 31 + 10 + 27 });
  // with a heading over it, the room is that much taller at its top and no different at its foot
  const headed = blockRoom(4, { pitch: 80, row: 31, base: 60, rise: 10, head: 31 });
  assert.deepEqual(headed, { x: -80, y: four.y - 31, w: 160, h: four.h + 31 });
  // three in a row are wider than four in two rows; five take the width of three
  assert.equal(blockRoom(3, { pitch: 80, row: 31, base: 60 }).w, 240);
  assert.equal(blockRoom(5, { pitch: 80, row: 31, base: 60 }).w, 240);
  // every place of the block lies inside its room
  for (let n = 1; n <= 6; n++) {
    const room = blockRoom(n, { pitch: 80, row: 31, base: 60, rise: 10 });
    for (const s of blockSlots(n)) {
      const cx = s.col * 80, cy = -(60 + (s.rows - 1 - s.row) * 31);
      assert.ok(cx - 40 >= room.x - 1e-9 && cx + 40 <= room.x + room.w + 1e-9, `${n}: across`);
      assert.ok(cy - 13.5 - 10 >= room.y - 1e-9 && cy + 13.5 <= room.y + room.h + 1e-9, `${n}: up and down`);
    }
  }
});

test('a reserve\'s yard has one line: its whole count from the opening view, each kind that stands there from close', () => {
  assert.equal(reserveSaid([], {}), null);
  assert.equal(reserveSaid(null, { close: true }), null);
  assert.equal(reserveSaid([{ unit: 0, n: 0 }], { close: true }), null, 'no troops: no line');
  // one kind: it is named from any distance
  assert.deepEqual(reserveSaid([{ unit: 0, n: 400 }]), { kinds: [{ unit: 0, n: 400 }], rest: 0, total: 400 });
  assert.deepEqual(reserveSaid([{ unit: 0, n: 400 }, { unit: 2, n: 0 }], { close: true }), { kinds: [{ unit: 0, n: 400 }], rest: 0, total: 400 });
  // several kinds, from the opening view: the whole count and no kind
  assert.deepEqual(reserveSaid([{ unit: 6, n: 100 }, { unit: 0, n: 400 }]), { kinds: [], rest: 0, total: 500 });
  // from close: the largest first (a tie: the lower unit first), as the figures stand
  assert.deepEqual(reserveSaid([{ unit: 6, n: 100 }, { unit: 0, n: 400 }], { close: true }), { kinds: [{ unit: 0, n: 400 }, { unit: 6, n: 100 }], rest: 0, total: 500 });
  assert.deepEqual(reserveSaid([{ unit: 3, n: 200 }, { unit: 1, n: 200 }], { close: true }).kinds.map(k => k.unit), [1, 3]);
  // more kinds than figures: the ones that stand there are named, the others are a count — nothing is dropped from the sum
  const many = reserveSaid([{ unit: 0, n: 400 }, { unit: 1, n: 300 }, { unit: 2, n: 200 }, { unit: 6, n: 100 }, { unit: 4, n: 50 }], { close: true, figures: 3 });
  assert.deepEqual(many.kinds.map(k => k.unit), [0, 1, 2]);
  assert.equal(many.rest, 150);
  assert.equal(many.kinds.reduce((n, k) => n + k.n, 0) + many.rest, many.total);
  // (what it is given is not put in another order)
  const given = [{ unit: 6, n: 100 }, { unit: 0, n: 400 }];
  reserveSaid(given, { close: true });
  assert.deepEqual(given.map(k => k.unit), [6, 0]);
});

test('the places a tag may take: above or below its point, or beside it with its edge on the point', () => {
  const plate = { tw: 100, th: 20 };
  // above: the plate's foot is `gap` screen px over the point (k: world px to a screen px)
  assert.deepEqual(seatOf({ x: 500, y: 300 }, plate, { place: 'above', gap: 8, k: 0.5 }), { x: 500, y: 300, place: 'above', gap: 8, from: { x: 500, y: 300 }, box: { x: 450, y: 276, w: 100, h: 20 } });
  // below, by the tag's own word or the place's
  assert.deepEqual(seatOf({ x: 500, y: 300 }, plate, { place: 'below', gap: 2, k: 1 }).box, { x: 450, y: 302, w: 100, h: 20 });
  assert.deepEqual(seatOf({ x: 500, y: 300, place: 'below', gap: 4 }, plate, { place: 'above', gap: 8, k: 1 }).box, { x: 450, y: 304, w: 100, h: 20 });
  // beside, to the right: the plate's left edge on the point, its middle at the point's height
  const right = seatOf({ x: 500, y: 300, side: 1 }, plate, { k: 1 });
  assert.deepEqual(right.box, { x: 500, y: 290, w: 100, h: 20 });
  assert.deepEqual(right.from, { x: 500, y: 300 });
  // (what the map's tag painter is asked — a plate centred on x whose foot is `gap` over y — gives that same rectangle)
  assert.deepEqual({ x: right.x - plate.tw / 2, y: right.y - right.gap - plate.th }, { x: right.box.x, y: right.box.y });
  // to the left: its right edge on the point
  const left = seatOf({ x: 500, y: 300, side: -1 }, plate, { k: 1 });
  assert.deepEqual(left.box, { x: 400, y: 290, w: 100, h: 20 });
  assert.deepEqual({ x: left.x - plate.tw / 2, y: left.y - left.gap - plate.th }, { x: left.box.x, y: left.box.y });
});

test('a chip is as wide as its words ask before it is laid out', () => {
  assert.ok(chipWidth('+3.5') > chipWidth('+13'));
  assert.ok(chipWidth('+1,234') - chipWidth('+12') > 20);
  assert.ok(chipWidth('') > 40, 'its picture and its edges alone');
});

test('the numbers of making room, each: how far a moment hushes, how wide a chip is, what is taken where nothing is said', () => {
  assert.equal(HUSH_REACH, 2.5);
  // a tag exactly at the reach stands; a hair nearer it makes way; no reach — none, less than none, no number — and nothing makes way
  const at = x => [{ id: 't', x, y: 0 }], here = [{ x: 0, y: 0 }];
  assert.equal(tagsClearOf(at(110), here, 110).length, 1);
  assert.equal(tagsClearOf(at(109.9), here, 110).length, 0);
  for (const reach of [0, -5, NaN, undefined, null]) assert.equal(tagsClearOf(at(0), here, reach).length, 1, `reach ${reach}`);
  // …and the list is handed back as it came, whatever it holds — nothing in it is read (the second check of unit 3a:
  // a rewrite that read the tags at a reach of 0 changed nothing these lines held)
  const odd = [null, { id: 't', x: 0, y: 0 }];
  for (const reach of [0, -5, NaN]) assert.equal(tagsClearOf(odd, here, reach), odd, `reach ${reach}`);
  assert.equal(tagsClearOf(at(0), here, 0.5).length, 0, 'a reach of less than a pixel is a reach');
  // a chip: 46 px of picture and edges, 8.6 px a character — a character, whatever it takes to write it
  assert.deepEqual([chipWidth('+12'), chipWidth(''), chipWidth(null), chipWidth(undefined), chipWidth(12), chipWidth('＋１２'), chipWidth('🂡')], [46 + 8.6 * 3, 46, 46, 46, 46 + 8.6 * 2, 46 + 8.6 * 3, 46 + 8.6]);
  // a reserve: three kinds stand as figures where it is not said how many; one figure names one kind, and never none; a kind of one is a kind
  const four = [{ unit: 0, n: 400 }, { unit: 1, n: 300 }, { unit: 2, n: 200 }, { unit: 6, n: 100 }];
  assert.deepEqual(reserveSaid(four, { close: true }), { kinds: [{ unit: 0, n: 400 }, { unit: 1, n: 300 }, { unit: 2, n: 200 }], rest: 100, total: 1000 });
  assert.deepEqual(reserveSaid(four, { close: true, figures: 1 }), { kinds: [{ unit: 0, n: 400 }], rest: 600, total: 1000 });
  assert.deepEqual(reserveSaid(four, { close: true, figures: 0 }).kinds, [{ unit: 0, n: 400 }]);
  assert.deepEqual(reserveSaid(four), { kinds: [], rest: 0, total: 1000 });
  assert.deepEqual(reserveSaid([{ unit: 2, n: 1 }, null, { unit: 3, n: -4 }]), { kinds: [{ unit: 2, n: 1 }], rest: 0, total: 1 });
  // a tag's seat where nothing is said: above, 8 screen px over its point, a world px a screen px
  const plate = { tw: 100, th: 20 };
  assert.deepEqual(seatOf({ x: 500, y: 300 }, plate), { x: 500, y: 300, place: 'above', gap: 8, from: { x: 500, y: 300 }, box: { x: 450, y: 272, w: 100, h: 20 } });
  // (the gap is screen px: at half a screen px to the world px, 6 of them are 3 world px — below as above)
  assert.deepEqual(seatOf({ x: 500, y: 300 }, plate, { place: 'below', gap: 6, k: 0.5 }).box, { x: 450, y: 303, w: 100, h: 20 });
  assert.deepEqual(seatOf({ x: 500, y: 300 }, plate, { gap: 6, k: 0.5 }).box, { x: 450, y: 277, w: 100, h: 20 });
  // beside: all that the tag painter is asked — a plate hung "above" with no gap, whose rectangle is beside the point
  assert.deepEqual(seatOf({ x: 500, y: 300, side: 1, place: 'below', gap: 30 }, plate, { place: 'below', gap: 9, k: 3 }), { x: 550, y: 310, place: 'above', gap: 0, from: { x: 500, y: 300 }, box: { x: 500, y: 290, w: 100, h: 20 } });
  assert.deepEqual(seatOf({ x: 500, y: 300, side: -2 }, plate), { x: 450, y: 310, place: 'above', gap: 0, from: { x: 500, y: 300 }, box: { x: 400, y: 290, w: 100, h: 20 } });
  // the block: a count that is no whole number is the whole numbers in it; no count, no places
  assert.deepEqual([blockSlots(2.9).length, blockSlots(-1), blockSlots(NaN), blockSlots('3').length], [2, [], [], 3]);
  assert.equal(BLOCK_ROW, 3);
  assert.deepEqual(blockSlots(7).map(s => [s.col, s.row, s.rows]), [[-1, 0, 3], [0, 0, 3], [1, 0, 3], [-1, 1, 3], [0, 1, 3], [1, 1, 3], [0, 2, 3]]);
  // the block's room where nothing is said of its measures: plates 27 px high, standing on the village's point, no climb, no heading
  assert.equal(blockRoom(3), null, 'no pitch said: no room');
  assert.deepEqual(blockRoom(1, { pitch: 80 }), { x: -40, y: -13.5, w: 80, h: 27 });
  assert.deepEqual(blockRoom(4, { pitch: 80, base: 60 }), { x: -80, y: -73.5, w: 160, h: 27 });
  assert.deepEqual(blockRoom(1, { pitch: 0.5 }), { x: -0.25, y: -13.5, w: 0.5, h: 27 });
  assert.deepEqual(blockRoom(1, { pitch: 80, chip: 40 }), { x: -40, y: -20, w: 80, h: 40 });
  assert.deepEqual(blockRoom(1, { pitch: 80, head: -9 }), blockRoom(1, { pitch: 80 }), 'a heading takes room or none: never less than none');
});
