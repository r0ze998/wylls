// The nations' borders by their stances — the rules (permutation-server/web/frontier/living/borders.mjs): which
// borders the two public records give, which lines stand for which stance, and where a land's outline runs.
//
// What these tests hold:
//   - a border is made of the Provinces' holders and the nations' table, and of nothing else: the cast makes its
//     `border` actors without asking the viewer's survey once;
//   - a table that is not read, or says nothing of a nation, gives no border of it (never "war" by default);
//   - a stance has a direction: `theirs` and `ours` are read from the two halves of the table, and swapping the
//     table swaps the lines and nothing else;
//   - the outline of a land: its edges are tile edges between a tile of the land and a tile that is not (asked of the
//     board's own geometry — fgeo.mjs —, not of the part), in closed loops, the land on the right hand;
//   - the lines lie inside the land they speak of, the outer nearer its rim than the inner.
// What they do not hold: how a line is PAINTED and that the page reads these records (web-frontier-living-afar
// .test.mjs and web-frontier-living-opening-board.test.mjs, outside the key-free CI job), and how the lines look to
// a person.
// This file loads living/borders.mjs, living/actors.mjs and the board's geometry (fgeo.mjs, map.mjs) — none loads
// the page —: it is one of the tests the key-free CI job runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLATTEN, RADIUS, SQRT3 } from '../../permutation-server/web/map.mjs';
import { cellOf } from '../../permutation-server/web/frontier/fgeo.mjs';
import { BORDER_FIELDS, castOf } from '../../permutation-server/web/frontier/living/actors.mjs';
import { BORDER, LINE_OF, STANCE, bordersOf, depthOf, dotGapAt, insetLoop, landLoops, linesOf, onBoard, provinceRim, stanceIn, teethAt, teethOf, twoFit } from '../../permutation-server/web/frontier/living/borders.mjs';

const fix = v => +Number(v).toFixed(6);
/** The Province a point of the plane lies in, by the board's own geometry: the tile whose middle is nearest, and that tile's Province ("p,q"). */
const provinceAt = pt => { const r = pt.y / (RADIUS * 1.5), q = pt.x / (SQRT3 * RADIUS) - r / 2; let best = null; for (let dq = -1; dq <= 1; dq++) for (let dr = -1; dr <= 1; dr++) { const cq = Math.round(q) + dq, cr = Math.round(r) + dr, d = Math.hypot(SQRT3 * RADIUS * (cq + cr / 2) - pt.x, RADIUS * 1.5 * cr - pt.y); if (!best || d < best.d) best = { d, cq, cr }; } const c = cellOf(best.cq, best.cr); return `${c.p},${c.q}`; };
/** The area a closed loop goes round, signed: positive when — the plane's y growing downward — the inside is on the walker's right hand. */
const area = loop => loop.reduce((s, p, i) => { const n = loop[(i + 1) % loop.length]; return s + (p.x * n.y - n.x * p.y) / 2; }, 0);
const HEX = 1.5 * SQRT3 * RADIUS * RADIUS, PROVINCE = 61 * HEX;
const sides = loop => loop.map((p, i) => { const n = loop[(i + 1) % loop.length]; return Math.hypot(n.x - p.x, n.y - p.y); });
/** A point a little to the right hand, and a little to the left, of the middle of the side from `a` to `b`. */
const beside = (a, b, by) => { const len = Math.hypot(b.x - a.x, b.y - a.y), dx = (b.x - a.x) / len, dy = (b.y - a.y) / len, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; return { right: { x: mx - dy * by, y: my + dx * by }, left: { x: mx + dy * by, y: my - dx * by } }; };
const RING = ['1,0', '0,1', '-1,1', '-1,0', '0,-1', '1,-1'];

test('the outline of a Province is 54 tile edges, nine towards each of its six neighbours — each a tile\'s edge long, the Province on its right hand and the neighbour it names on its left', () => {
  for (const [p, q] of [[0, 0], [2, 0], [-3, 5], [7, -2]]) {
    const rim = provinceRim(p, q), to = {};
    assert.equal(rim.length, 54);
    for (const e of rim) to[e.to] = (to[e.to] ?? 0) + 1;
    assert.deepEqual(Object.keys(to).sort(), [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]].map(([dp, dq]) => `${p + dp},${q + dq}`).sort(), 'its six neighbours on the lattice');
    assert.deepEqual(Object.values(to), Array(6).fill(9));
    for (const e of rim) {
      assert.equal(fix(Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y)), RADIUS, 'a tile\'s edge is as long as the tile\'s radius');
      // (asked of the board's own geometry: the tile a third of a radius to each hand of the edge's middle)
      const hand = beside(e.a, e.b, RADIUS / 3);
      assert.deepEqual([provinceAt(hand.right), provinceAt(hand.left)], [`${p},${q}`, e.to]);
    }
  }
  assert.equal(provinceRim(2, 0), provinceRim(2, 0), 'kept: the outline of a Province does not change');
});

test('the outline of a land is closed loops of tile edges, the land on the right hand: one loop for a land in one piece, one more round each hole, and never an edge between two Provinces of the land', () => {
  // (how many loops, first: an outline that does not close gives none, and that is said as such)
  const one = landLoops(['2,0']);
  assert.equal(one.length, 1, 'one Province: one loop');
  assert.deepEqual([one[0].length, fix(area(one[0]))], [54, fix(PROVINCE)]);
  for (const s of sides(one[0])) assert.equal(fix(s), RADIUS);
  // two Provinces side by side: the nine edges between them (on each side) are no outline
  const two = landLoops(['2,0', '3,0']);
  assert.equal(two.length, 1, 'two Provinces side by side: one loop');
  assert.deepEqual([two[0].length, fix(area(two[0]))], [54 + 54 - 18, fix(2 * PROVINCE)]);
  // two that do not touch: two loops
  assert.deepEqual(landLoops(['2,0', '5,5']).map(l => [l.length, fix(area(l))]), [[54, fix(PROVINCE)], [54, fix(PROVINCE)]]);
  // a ring of six round one that is not of the land: the outer loop, and a loop round the hole — walked the other
  // way, the land still on the right
  const ring = landLoops(RING);
  assert.deepEqual(ring.map(l => [l.length, fix(area(l))]).sort((a, b) => b[0] - a[0]), [[162, fix(7 * PROVINCE)], [54, fix(-PROVINCE)]]);
  assert.deepEqual(landLoops([...RING, '0,0']).map(l => [l.length, fix(area(l))]), [[162, fix(7 * PROVINCE)]], 'the hole filled: one loop');
  // every side of every loop has the land on its right hand and not on its left — asked of the board's geometry
  for (const land of [['2,0'], ['2,0', '3,0'], RING, ['0,0', '1,0', '1,1', '-4,2']]) {
    const inside = new Set(land);
    for (const loop of landLoops(land)) loop.forEach((a, i) => { const hand = beside(a, loop[(i + 1) % loop.length], RADIUS / 3); assert.deepEqual([inside.has(provinceAt(hand.right)), inside.has(provinceAt(hand.left))], [true, false], `land ${land}: side ${i}`); });
  }
  // the same land said in another order, or twice: the same outline; no land, or what is no Province: none, and no error
  assert.deepEqual(landLoops(['3,0', '2,0', '2,0']), two);
  assert.equal(landLoops(['2,0', '3,0']), two, 'kept');
  assert.deepEqual([landLoops([]), landLoops(null), landLoops(undefined), landLoops(['x', '1', '', '2;0'])], [[], [], [], []]);
  assert.deepEqual(landLoops(['x', '2,0']).map(l => l.length), [54]);
});

test('a line runs inside the land, a set distance from its rim all the way round; its teeth stand on it and point out of the land or into it', () => {
  assert.deepEqual([['2,0'], ['2,0', '3,0'], RING].map(land => landLoops(land).length), [1, 1, 2], 'the lands of this test have their outlines');
  for (const land of [['2,0'], ['2,0', '3,0'], RING]) {
    const inside = new Set(land);
    for (const loop of landLoops(land)) {
      for (const d of [2.6, 6.6, 15]) {
        const line = insetLoop(loop, d), n = loop.length;
        assert.equal(line.length, n);
        // every corner of the line is `d` from the two sides of the rim that meet at its own corner, and inside the land
        line.forEach((pt, i) => {
          for (const [a, b] of [[loop[(i + n - 1) % n], loop[i]], [loop[i], loop[(i + 1) % n]]]) {
            const len = Math.hypot(b.x - a.x, b.y - a.y), off = ((pt.x - a.x) * (b.y - a.y) - (pt.y - a.y) * (b.x - a.x)) / len;
            assert.equal(fix(off), fix(-d), `land ${land}, corner ${i}: ${d} to the right hand of the rim`);
          }
          assert.ok(inside.has(provinceAt(pt)), `land ${land}, corner ${i}, ${d} in: inside the land`);
        });
        // (a line further in goes round less: the land's own loop round more than its line, a hole's loop round less)
        assert.ok(area(line) < area(loop), `land ${land}: ${d} in`);
      }
      assert.deepEqual(insetLoop(loop, 0).map(p => [fix(p.x), fix(p.y)]), loop.map(p => [fix(p.x), fix(p.y)]), 'no distance: the rim itself');
    }
  }
  // teeth, on a square whose inside is on the right hand of the walk: one tooth a side, two high
  const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  assert.ok(area(square) > 0);
  assert.deepEqual(teethOf(square, { per: 1, h: 2, out: true }), [[{ x: 0, y: 0 }, { x: 5, y: -2 }, { x: 10, y: 0 }], [{ x: 10, y: 0 }, { x: 12, y: 5 }, { x: 10, y: 10 }], [{ x: 10, y: 10 }, { x: 5, y: 12 }, { x: 0, y: 10 }], [{ x: 0, y: 10 }, { x: -2, y: 5 }, { x: 0, y: 0 }]], 'out of the square');
  assert.deepEqual(teethOf(square, { per: 1, h: 2, out: false }).map(t => t[1]), [{ x: 5, y: 2 }, { x: 8, y: 5 }, { x: 5, y: 8 }, { x: 2, y: 5 }], 'into it');
  // two teeth a side: their feet share the side between them, each point over the middle of its own half
  assert.deepEqual(teethOf(square, { per: 2, h: 1, out: true }).slice(0, 2), [[{ x: 0, y: 0 }, { x: 2.5, y: -1 }, { x: 5, y: 0 }], [{ x: 5, y: 0 }, { x: 7.5, y: -1 }, { x: 10, y: 0 }]]);
  assert.equal(teethOf(landLoops(['2,0'])[0] ?? [], { per: 2, h: 3 }).length, 108);
  // the board shows the plane flattened: a point's place across is its own, its place down the board's share of it
  assert.deepEqual(onBoard({ x: 7, y: 10 }), { x: 7, y: 10 * FLATTEN });
});

test('what a nation has declared of another is read from the nations\' table — a table of rows, or one flat list —, and a table that is none says nothing', () => {
  const rows = Array.from({ length: 6 }, (_, n) => Array.from({ length: 6 }, (_, f) => (n * 7 + f) % 3)), flat = rows.flat();
  for (let n = 0; n < 6; n++) for (let f = 0; f < 6; f++) assert.deepEqual([stanceIn(rows, n, f), stanceIn(flat, n, f)], [(n * 7 + f) % 3, (n * 7 + f) % 3], `nation ${n} of nation ${f}`);
  assert.deepEqual([STANCE.war, STANCE.pass, STANCE.ally], [0, 1, 2]);
  assert.deepEqual([...LINE_OF], ['teeth', 'dots', 'plain'], 'war a line with teeth, passage a dotted line, alliance a plain line');
  // (row 2, column 1 is what nation 2 has declared of nation 1 — not the other way round)
  const lopsided = Array.from({ length: 6 }, () => Array(6).fill(1)); lopsided[2][1] = 0; lopsided[1][2] = 2;
  assert.deepEqual([stanceIn(lopsided, 2, 1), stanceIn(lopsided, 1, 2)], [0, 2]);
  for (const none of [null, undefined, [], {}, 'war', 0]) assert.equal(stanceIn(none, 1, 2), null, `${JSON.stringify(none)} is no table`);
  for (const [n, f] of [[-1, 0], [6, 0], [0, 6], [0, -1], [1.5, 0], [null, 0], ['1', 0]]) assert.equal(stanceIn(rows, n, f), null);
  const holed = rows.map(r => [...r]); holed[3][0] = 3; holed[4][0] = null; holed[5] = undefined;
  assert.deepEqual([stanceIn(holed, 3, 0), stanceIn(holed, 4, 0), stanceIn(holed, 5, 0), stanceIn(holed, 2, 0)], [null, null, null, 2], 'a value that is no stance, a row that is missing: nothing is said there');
});

test('the borders the records give: one for every other nation that holds a Province, with what it has declared of the viewer\'s nation and the viewer\'s of it — and none without a table, a viewer of a nation, or a stance both ways', () => {
  const TABLE = Array.from({ length: 6 }, () => Array(6).fill(1));
  TABLE[2][0] = 0; TABLE[0][2] = 0;               // Cinder and the viewer's nation (0): war, both ways
  TABLE[3][0] = 2; TABLE[0][3] = 1;               // nation 3 has declared an alliance; the viewer's nation, passage
  const provinces = [
    { p: 1, q: 0, control: 0 }, { p: 1, q: 1, control: 0 },                              // the viewer's own nation's land: no border of its own
    { p: -1, q: 1, control: 2 }, { p: -2, q: 1, control: 2 }, { p: -2, q: 2, control: 2 },
    { p: 0, q: -1, control: 3 }, { p: 0, q: 0, control: 6 }, { p: 5, q: 5, control: 7 }, { p: 4, q: 4 }, { p: 3, q: 3, control: '2' }, { p: 2.5, q: 0, control: 4 }, null,
    { p: -2, q: 1, control: 2 },                                                         // (a Province two rings' overviews both list)
  ];
  const got = bordersOf(provinces, TABLE, 0);
  assert.deepEqual(got, [{ nation: 2, theirs: 0, ours: 0, land: ['-1,1', '-2,1', '-2,2'] }, { nation: 3, theirs: 2, ours: 1, land: ['0,-1'] }]);
  // a flat table says the same
  assert.deepEqual(bordersOf(provinces, TABLE.flat(), 0), got);
  // the table the other way round swaps what each has declared of the other, and nothing else
  const turned = TABLE[0].map((_, f) => TABLE.map(row => row[f]));
  assert.deepEqual(bordersOf(provinces, turned, 0), [{ nation: 2, theirs: 0, ours: 0, land: ['-1,1', '-2,1', '-2,2'] }, { nation: 3, theirs: 1, ours: 2, land: ['0,-1'] }]);
  // another viewer: its own nation's land is no border, the first viewer's is
  assert.deepEqual(bordersOf(provinces, TABLE, 2).map(b => [b.nation, b.theirs, b.ours, b.land.length]), [[0, 0, 0, 2], [3, 1, 1, 1]]);
  // no table read: NO border — never "war" for want of a table
  for (const none of [null, undefined, [], {}]) assert.deepEqual(bordersOf(provinces, none, 0), [], `table ${JSON.stringify(none)}`);
  // a table that says nothing of one nation, one way or the other: no border of that nation, the others as they are
  const half = TABLE.map(r => [...r]); half[2][0] = undefined;
  assert.deepEqual(bordersOf(provinces, half, 0).map(b => b.nation), [3]);
  const other = TABLE.map(r => [...r]); other[0][3] = 9;
  assert.deepEqual(bordersOf(provinces, other, 0).map(b => b.nation), [2]);
  // a viewer of no nation: none (a border is drawn of a nation and the VIEWER's)
  for (const nobody of [null, undefined, -1, 6, 1.5, '0']) assert.deepEqual(bordersOf(provinces, TABLE, nobody), [], `viewer ${nobody}`);
  assert.deepEqual([bordersOf([], TABLE, 0), bordersOf(null, TABLE, 0)], [[], []]);
});

test('the lines of a border: the outer in the colour of the nation whose land it is — what that nation has declared —, the inner in the viewer\'s nation\'s — what the viewer\'s has —; where each lets the other pass, one dotted line; the other ways to draw it; and one line where two could not be told apart', () => {
  assert.ok(BORDER.theirs > 0 && BORDER.ours > BORDER.theirs + BORDER.width, 'the inner line lies further inside the land than the outer, and clear of it');
  for (const theirs of [0, 1, 2]) for (const ours of [0, 1, 2]) {
    const say = `theirs ${theirs}, ours ${ours}`, two = [
      { of: 'theirs', stance: theirs, kind: LINE_OF[theirs], inset: BORDER.theirs, out: true, by: 2 },
      { of: 'ours', stance: ours, kind: LINE_OF[ours], inset: BORDER.ours, out: false, by: 0 },
    ];
    // (one line: the harsher of the two AS ITSELF — that nation's colour and teeth out of the land where its stance is
    // the harsher or the two are the same; the viewer's nation's colour and teeth into the land where the viewer's is)
    const harsher = [ours < theirs ? { of: 'one', stance: ours, kind: LINE_OF[ours], inset: BORDER.one, out: false, by: 0 } : { of: 'one', stance: theirs, kind: LINE_OF[theirs], inset: BORDER.one, out: true, by: 2 }];
    // where each lets the other pass — and there alone —, ONE dotted line says both, in the colour of the nation whose land it is
    const quiet = theirs === 1 && ours === 1;
    assert.deepEqual(linesOf({ nation: 2, theirs, ours }, 0), quiet ? [{ of: 'both', stance: 1, kind: 'dots', inset: BORDER.one, out: true, by: 2 }] : two, say);
    // the other ways to draw it: both lines always; a single line of the harsher of the two (war before passage before alliance)
    assert.deepEqual(linesOf({ nation: 2, theirs, ours }, 0, { how: 'two' }), two, `${say}, both lines always`);
    assert.deepEqual(linesOf({ nation: 2, theirs, ours }, 0, { how: 'one' }), harsher, `${say}, one line`);
    // a way to draw it that is no way: as none was said
    assert.deepEqual(linesOf({ nation: 2, theirs, ours }, 0, { how: 'three' }), linesOf({ nation: 2, theirs, ours }, 0));
    // two lines that cannot be told apart at this zoom: that single line, however it is asked to be drawn
    for (const how of ['', 'two', 'one']) assert.deepEqual(linesOf({ nation: 2, theirs, ours }, 0, { how, fit: false }), harsher, `${say}, '${how}', no room for two`);
  }
  assert.deepEqual(linesOf({ nation: 4, theirs: 2, ours: 0 }, 5).map(l => [l.of, l.kind, l.by]), [['theirs', 'plain', 4], ['ours', 'teeth', 5]]);
  // the single line, said out for the pairs whose two ways differ: whose stance it is, in whose colour, its teeth which way
  const single = (theirs, ours) => linesOf({ nation: 4, theirs, ours }, 5, { fit: false }).map(l => [l.kind, l.by, l.out]);
  assert.deepEqual([single(0, 1), single(1, 0), single(0, 2), single(2, 0), single(1, 2), single(2, 1)],
    [[['teeth', 4, true]], [['teeth', 5, false]], [['teeth', 4, true]], [['teeth', 5, false]], [['dots', 4, true]], [['dots', 5, false]]]);
});

test('a line is whole at any zoom: never so deep in the land that the outline\'s corners fold over, two lines too near to tell apart are one, dots keep their gap, no tooth is a sliver — and a tooth is never higher than its line is deep', () => {
  assert.deepEqual({ ...BORDER, teeth: { ...BORDER.teeth }, dots: { ...BORDER.dots } }, { theirs: 3.6, ours: 7.6, one: 3.6, width: 1.5, halo: 3.4, tooth: 3.4, teeth: { mid: 2, world: 1 }, dots: { mid: 3, world: 2 }, dot: 2.3, deep: 0.8, apart: 2.5, gap: 4, foot: 5 });
  // a tooth that points out of the land ends inside its rim: no higher than the outer line, or the single one, is deep
  assert.ok(BORDER.tooth < BORDER.theirs && BORDER.tooth < BORDER.one);
  // (beyond 0.866 of a tile's radius the corners of a Province's outline fold over: `deep` is well short of it)
  assert.ok(BORDER.deep < Math.sqrt(3) / 2 - 0.05);
  // how deep: its screen px, until a tile's radius is too small for them
  assert.deepEqual([depthOf(3.6, 0.42), depthOf(7.6, 0.42), depthOf(7.6, 0.22), depthOf(7.6, 0.21), depthOf(3.6, 0.11), depthOf(3.6, 0.1)].map(fix), [3.6 / 0.42, 7.6 / 0.42, 7.6 / 0.22, RADIUS * 0.8, 3.6 / 0.11, RADIUS * 0.8].map(fix));
  // two lines: told apart on the sample worlds' whole range (zoom 0.19 and up) and a little below; then one
  assert.deepEqual([0.6, 0.45, 0.3, 0.27, 0.19, 0.174].map(twoFit), Array(6).fill(true));
  assert.deepEqual([0.173, 0.15, 0.1, 0.05, 0.01].map(twoFit), Array(5).fill(false));
  // teeth: two to a tile's edge at the middle distance, one on the world chart — as long as a tooth's foot is not
  // under BORDER.foot on screen: then one to an edge, then one to every second edge, every third…
  assert.deepEqual([teethAt(0.42, true), teethAt(0.3, true), teethAt(0.228, true), teethAt(0.227, true), teethAt(0.14, true), teethAt(0.27, false), teethAt(0.19, false), teethAt(0.114, false), teethAt(0.113, false), teethAt(0.05, false), teethAt(0.02, true)],
    [{ per: 2, every: 1 }, { per: 2, every: 1 }, { per: 2, every: 1 }, { per: 1, every: 1 }, { per: 1, every: 1 }, { per: 1, every: 1 }, { per: 1, every: 1 }, { per: 1, every: 1 }, { per: 1, every: 2 }, { per: 1, every: 3 }, { per: 1, every: 6 }]);
  // dots: a share of a tile's edge apart — three to an edge at the middle distance, two on the world chart —, and never nearer than BORDER.gap on screen
  assert.deepEqual([dotGapAt(0.42, true), dotGapAt(0.3, true), dotGapAt(0.27, true), dotGapAt(0.27, false), dotGapAt(0.19, false), dotGapAt(0.18, false), dotGapAt(0.05, false)].map(fix), [RADIUS / 3, RADIUS / 3, 4 / 0.27, RADIUS / 2, RADIUS / 2, 4 / 0.18, 4 / 0.05].map(fix));
  for (const zoom of [0.6, 0.45, 0.3, 0.27, 0.19, 0.15, 0.1, 0.05, 0.02]) for (const mid of [true, false]) assert.ok(dotGapAt(zoom, mid) * zoom >= BORDER.gap - 1e-9, `zoom ${zoom}`);
  // at every zoom, every line of every land: each side of the line runs the way the side of the rim it is made of
  // runs (a line too deep folds over there: the side runs backwards), every corner of it lies inside the land, and
  // a tooth as high as the painter makes it has its point inside the land or on its rim
  // (how many loops, first: an outline that does not close gives none, and that is said as such)
  assert.deepEqual([['2,0'], ['2,0', '3,0'], RING, ['0,0', '1,0', '1,1', '-4,2']].map(land => landLoops(land).length), [1, 1, 2, 2], 'the lands of this test have their outlines');
  for (const land of [['2,0'], ['2,0', '3,0'], RING, ['0,0', '1,0', '1,1', '-4,2']]) {
    const inside = new Set(land);
    for (const zoom of [0.6, 0.42, 0.3, 0.27, 0.216, 0.19, 0.173, 0.14, 0.1, 0.05, 0.02]) {
      for (const loop of landLoops(land)) {
        const n = loop.length;
        for (const px of [BORDER.theirs, BORDER.ours, BORDER.one]) {
          const deep = depthOf(px, zoom), line = insetLoop(loop, deep), say = `land ${land}, zoom ${zoom}, ${px} px`;
          line.forEach((pt, i) => {
            const a = loop[i], b = loop[(i + 1) % n], to = line[(i + 1) % n];
            assert.ok((to.x - pt.x) * (b.x - a.x) + (to.y - pt.y) * (b.y - a.y) > 0, `${say}: side ${i} runs its own way`);
            assert.ok(inside.has(provinceAt(pt)), `${say}: corner ${i} inside the land`);
          });
          const t = teethAt(zoom, true), h = Math.min(BORDER.tooth / zoom, deep);
          for (const [f0, tip, f1] of teethOf(line, { ...t, h, out: true })) { const back = { x: tip.x + ((f0.x + f1.x) / 2 - tip.x) * 0.001, y: tip.y + ((f0.y + f1.y) / 2 - tip.y) * 0.001 }; assert.ok(inside.has(provinceAt(back)), `${say}: a tooth's point inside the land`); }
          // the teeth as the painter asks for them — none on a side shorter than half a tile's edge, one where two
          // would each be narrower than BORDER.foot on screen —: no tooth is a sliver. A tooth's foot is as wide as
          // BORDER.foot, or it is the one tooth of its side and as wide as that side — at least half a tile's edge
          const teeth = teethOf(line, { ...t, h, out: false, short: RADIUS / 2, foot: BORDER.foot / zoom });
          const sideOf = f => line.findIndex((a, i) => { const b = line[(i + 1) % n], len = Math.hypot(b.x - a.x, b.y - a.y), along = ((f.x - a.x) * (b.x - a.x) + (f.y - a.y) * (b.y - a.y)) / len; return Math.abs((f.x - a.x) * (b.y - a.y) - (f.y - a.y) * (b.x - a.x)) / len < 1e-6 && along > -1e-6 && along < len + 1e-6; });
          for (const [f0, , f1] of teeth) {
            const foot = Math.hypot(f1.x - f0.x, f1.y - f0.y), mid = { x: (f0.x + f1.x) / 2, y: (f0.y + f1.y) / 2 }, i = sideOf(mid), side = Math.hypot(line[(i + 1) % n].x - line[i].x, line[(i + 1) % n].y - line[i].y);
            assert.ok(i >= 0, `${say}: a tooth stands on a side of its line`);
            assert.ok(side >= RADIUS / 2 - 1e-9, `${say}: no tooth on a side ${side} long`);
            assert.ok(foot * zoom >= BORDER.foot - 1e-9 || Math.abs(foot - side) < 1e-6, `${say}: a tooth ${foot * zoom} px wide on a side ${side * zoom} px long`);
          }
        }
      }
    }
  }
  // a tooth to every n-th side of a line only
  const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  assert.deepEqual(teethOf(square, { per: 1, h: 2, out: true, every: 2 }).map(t => t[1]), [{ x: 5, y: -2 }, { x: 5, y: 12 }]);
  assert.deepEqual(teethOf(square, { per: 2, h: 2, out: true, every: 3 }).map(t => t[1]), [{ x: 2.5, y: -2 }, { x: 7.5, y: -2 }, { x: -2, y: 7.5 }, { x: -2, y: 2.5 }]);
  assert.equal(teethOf(landLoops(['2,0'])[0], { per: 1, h: 3, every: 4 }).length, 14);
  // a side too short for a tooth has none; a side whose two teeth would be narrow has one, as wide as the side
  const strip = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 4 }, { x: 0, y: 4 }];   // sides 10, 4, 10, 4
  assert.deepEqual(teethOf(strip, { per: 1, h: 1, out: true, short: 5 }).map(t => t[1]), [{ x: 5, y: -1 }, { x: 5, y: 5 }], 'the two short sides have none');
  assert.deepEqual(teethOf(strip, { per: 1, h: 1, out: true, short: 4 }).length, 4, 'a side as long as the least has its tooth');
  assert.deepEqual(teethOf(strip, { per: 2, h: 1, out: true, foot: 3 }).map(t => [t[0].x, t[0].y, t[2].x, t[2].y]), [[0, 0, 5, 0], [5, 0, 10, 0], [10, 0, 10, 4], [10, 4, 5, 4], [5, 4, 0, 4], [0, 4, 0, 0]], 'the long sides two teeth each, the short ones one');
  assert.equal(teethOf(strip, { per: 2, h: 1, out: true, foot: 5 }).length, 6, 'two teeth of exactly the least foot are two');
  assert.equal(teethOf(strip, { per: 2, h: 1, out: true, foot: 5.01 }).length, 4);
  // one Province's inner line on the sample's world chart: the six sides at its corners are too short for a tooth
  // (they carried slivers under a px wide), the other 48 have one each; its outer line at the middle distance's
  // far end has two to a side but for those six, which have one
  const one = landLoops(['2,0'])[0];
  const count = (px, zoom, mid) => teethOf(insetLoop(one, depthOf(px, zoom)), { ...teethAt(zoom, mid), h: 1, short: RADIUS / 2, foot: BORDER.foot / zoom }).length;
  assert.deepEqual([count(BORDER.ours, 0.19, false), count(BORDER.ours, 0.27, false), count(BORDER.theirs, 0.3, true), count(BORDER.theirs, 0.42, true), count(BORDER.ours, 0.42, true)], [48, 48, 48 * 2 + 6, 54 * 2, 48 * 2 + 6]);
});

test('the cast makes one actor of each border — these fields and no other —, and asks the viewer\'s survey nothing for it', () => {
  const base = { now: 25350, bell: 42, turnShare: 0.25, genesisTs: 0, viewerFaction: 0 };
  const borders = [{ nation: 2, theirs: 0, ours: 1, land: ['-1,1', '-2,1'] }, { nation: 3, theirs: 2, ours: 2, land: ['0,-1'] }];
  let asked = 0;
  const cast = castOf({ ...base, borders, sight: () => { asked++; return 0; } });
  assert.equal(asked, 0, 'the survey is not asked: a border is made of public records');
  assert.deepEqual(cast, [
    { id: 'border:2', kind: 'border', own: false, faction: 2, theirs: 0, ours: 1, land: ['-1,1', '-2,1'], evidence: { record: 'control+nations.json', provinces: 2 } },
    { id: 'border:3', kind: 'border', own: false, faction: 3, theirs: 2, ours: 2, land: ['0,-1'], evidence: { record: 'control+nations.json', provinces: 1 } },
  ]);
  for (const a of cast) assert.deepEqual(Object.keys(a).sort(), [...BORDER_FIELDS].sort());
  assert.notEqual(cast[0].land, borders[0].land, 'the actor has its own list');
  // the same at every level of sight, and with no survey at all
  for (const level of [0, 1, 2, 3]) assert.deepEqual(castOf({ ...base, borders, sight: () => level }), cast, `level ${level}`);
  assert.deepEqual(castOf({ ...base, borders }), cast);
  // what is no border makes no actor: a stance that is none, no land, no nation
  const junk = [{ nation: 2, theirs: 3, ours: 0, land: ['1,1'] }, { nation: 2, theirs: 0, ours: null, land: ['1,1'] }, { nation: 2, theirs: 0, ours: 0, land: [] }, { nation: 2, theirs: 0, ours: 0 }, { nation: '2', theirs: 0, ours: 0, land: ['1,1'] }, null];
  assert.deepEqual(castOf({ ...base, borders: junk }), []);
  // from the records to the cast: more Provinces of other nations out of the viewer's sight change the cast as the
  // records say — a border is not cut by sight (and says nothing of who stands on that land)
  const TABLE = Array.from({ length: 6 }, () => Array(6).fill(0));
  const seen = castOf({ ...base, sight: () => 0, borders: bordersOf([{ p: 3, q: 3, control: 4 }], TABLE, 0) });
  assert.deepEqual(seen.map(a => [a.id, a.land]), [['border:4', ['3,3']]]);
});
