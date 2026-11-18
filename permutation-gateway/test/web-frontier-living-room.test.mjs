// The living map makes room (permutation-server/web/frontier/living/room.mjs): the cast's tags near a tile whose
// label pile the map has put away make way with it, and the numbers of a turn stand in a block, never on each other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK_ROW, HUSH_REACH, blockRoom, blockSlots, chipWidth, tagsClearOf } from '../../permutation-server/web/frontier/living/room.mjs';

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

test('a chip is as wide as its words ask before it is laid out', () => {
  assert.ok(chipWidth('+3.5') > chipWidth('+13'));
  assert.ok(chipWidth('+1,234') - chipWidth('+12') > 20);
  assert.ok(chipWidth('') > 40, 'its picture and its edges alone');
});
