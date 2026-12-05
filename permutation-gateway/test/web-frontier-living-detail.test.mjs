// The living map's detail (permutation-server/web/frontier/living/detail/): the numbers its pictures are made from,
// what is scattered on a tile, how finely a building is drawn at a size, how the player's figure stands.
// A thing drawn on the board is the same thing every time it is drawn: nothing here may ask the clock or the machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hash32, rng, noiseTile, poisson } from '../../permutation-server/web/frontier/living/detail/noise.mjs';
import { EDGE, FIGURE, FIGURE_PLACES, PLINTH, SHEAF, figureEdge, figureGround, figurePlaces, figureShare } from '../../permutation-server/web/frontier/living/detail/figure.mjs';
import { given, lent } from './living-context-fixtures.mjs';

test('a hash is the same for the same three numbers and differs for near ones', () => {
  assert.equal(hash32(3, -7, 11), hash32(3, -7, 11));
  const seen = new Set();
  for (let q = -6; q <= 6; q++) for (let r = -6; r <= 6; r++) for (const layer of [11, 23]) seen.add(hash32(q, r, layer));
  assert.equal(seen.size, 13 * 13 * 2, 'no two hexes or layers of a small board share a number');
  assert.ok(Number.isInteger(hash32(1, 2, 3)) && hash32(1, 2, 3) >= 0 && hash32(1, 2, 3) <= 0xffffffff);
});

test('a stream of numbers is the same stream for the same start, inside [0, 1), and spread out', () => {
  const a = rng(42), b = rng(42), c = rng(43);
  const xs = Array.from({ length: 200 }, () => a()), ys = Array.from({ length: 200 }, () => b()), zs = Array.from({ length: 200 }, () => c());
  assert.deepEqual(xs, ys);
  assert.notDeepEqual(xs, zs);
  assert.ok(xs.every(x => x >= 0 && x < 1));
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  assert.ok(mean > 0.4 && mean < 0.6, `mean ${mean}`);
  // (a start of 0 is a start too: it does not stick)
  const z = rng(0); assert.notEqual(z(), z());
});

test('the noise is smooth, inside [0, 1], the same every time, and repeats without a seam', () => {
  const n = 64, a = noiseTile(n, { cells: 4, octaves: 3, from: 9 }), b = noiseTile(n, { cells: 4, octaves: 3, from: 9 });
  assert.deepEqual(Array.from(a), Array.from(b));
  assert.ok(a.every(v => v >= 0 && v <= 1));
  let lo = 1, hi = 0; for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  assert.ok(hi - lo > 0.4, 'it is not flat');
  // a step across the tile's edge is no larger than the largest step inside it
  let inner = 0, seam = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n - 1; x++) inner = Math.max(inner, Math.abs(a[y * n + x + 1] - a[y * n + x]));
    seam = Math.max(seam, Math.abs(a[y * n] - a[y * n + n - 1]));
  }
  for (let x = 0; x < n; x++) seam = Math.max(seam, Math.abs(a[x] - a[(n - 1) * n + x]));
  assert.ok(seam <= inner * 1.5 + 1e-6, `seam ${seam} inner ${inner}`);
});

test('scattered points keep their distance, keep inside, fill the room, and are the same every time', () => {
  const box = [0, 0, 120, 90], r = 9, inside = (x, y) => (x - 60) ** 2 / 3600 + (y - 45) ** 2 / 2025 < 1;
  const pts = poisson(rng(7), { box, r, inside }), again = poisson(rng(7), { box, r, inside });
  assert.deepEqual(pts, again);
  assert.ok(pts.length > 40, `${pts.length} points in an ellipse of 120 by 90 at a spacing of 9`);
  for (const [x, y] of pts) assert.ok(inside(x, y));
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) assert.ok(Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) >= r - 1e-9);
  // (nowhere inside is far from a point: no hole a point could still stand in)
  for (let x = 6; x < 120; x += 6) for (let y = 6; y < 90; y += 6) {
    if (!inside(x, y) || (x - 60) ** 2 / 2700 + (y - 45) ** 2 / 1400 >= 1) continue;
    assert.ok(pts.some(([px, py]) => Math.hypot(px - x, py - y) < r * 2.2), `a hole at ${x},${y}`);
  }
  assert.deepEqual(poisson(rng(1), { box: [0, 0, 10, 10], r: 4, inside: () => false }), [], 'nowhere to stand: no points');
  // in a box away from the origin (as a village's ground lays its places: living/detail/town.mjs), the same points
  // moved with the box
  const off = poisson(rng(7), { box: [500, 300, 620, 390], r, inside: (x, y) => inside(x - 500, y - 300) });
  assert.equal(off.length, pts.length);
  off.forEach(([x, y], i) => assert.ok(Math.abs(x - 500 - pts[i][0]) < 1e-9 && Math.abs(y - 300 - pts[i][1]) < 1e-9, `point ${i}`));
});

test('the figure\'s size: the living map\'s own share unless the address asks for another, kept between its bounds', () => {
  assert.equal(figureShare(''), FIGURE.share);
  assert.equal(figureShare('?living=1'), FIGURE.share);
  assert.equal(figureShare('?figure=1'), 1, 'the size of 2026-10-10, for comparing');
  assert.equal(figureShare('?figure=0.9&living=1'), 0.9);
  assert.equal(figureShare('?figure=9'), FIGURE.max);
  assert.equal(figureShare('?figure=0.01'), FIGURE.min);
  assert.equal(figureShare('?figure=large'), FIGURE.share);
  assert.equal(figureShare('?figure='), FIGURE.share);
  // between the soldiers' size and the size of 2026-10-10: still the tallest figure on the board
  assert.ok(FIGURE.share > 0.5 && FIGURE.share < 1);
});

test('at home the figure stands before the town first, and the gate road\'s foot is never asked for by number', () => {
  assert.deepEqual([...FIGURE_PLACES], [2, 3, 0, 1]);
  assert.ok(!FIGURE_PLACES.includes(4));
});

test('before the town the figure stands below the sheaves of a field of the town\'s own: its head never reaches them', () => {
  const spots = [[1.2, 0.1], [-1.2, 0.1], [1.5, 1.0], [-1.5, 1.0], [0, 1.4]], body = { up: 0.8, half: 0.2 }, scale = 1.65;
  // no fields: the usual places before the town, as they are
  assert.deepEqual(figurePlaces(spots, [], body, scale), [[1.5, 1.0], [-1.5, 1.0]]);
  // a field in the right-hand figure's column, behind it: the figure stands as far down as it takes for its head to
  // be clear of the sheaves; the other side has no field and is as it was
  const fields = [[1.6, 0.6, 0.4]];
  const [right, left] = figurePlaces(spots, fields, body, scale);
  assert.equal(right[0], 1.5);
  assert.ok(Math.abs(right[1] - (0.6 + SHEAF.below * scale + SHEAF.room + body.up)) < 1e-9);
  assert.ok(right[1] - body.up > 0.6 + SHEAF.below * scale, 'its head is below the sheaves');
  assert.deepEqual(left, [-1.5, 1.0]);
  // a field far to the side or before the figure moves nothing, and a place is never moved up the board
  for (const f of [[3.2, 0.6, 0.4], [1.6, 1.6, 0.4], [1.6, -2, 0.4]]) assert.deepEqual(figurePlaces(spots, [f], body, scale)[0], [1.5, 1.0], JSON.stringify(f));
  // what is not given gives nothing; a field that is no field is left out
  assert.deepEqual(figurePlaces(null), []);
  assert.deepEqual(figurePlaces([[0, 0]], fields, body, 1), []);
  assert.deepEqual(figurePlaces(spots, [[NaN, 0, 1], 'x', [1.6]], body, scale), [[1.5, 1.0], [-1.5, 1.0]]);
  assert.ok(SHEAF.below > 0 && SHEAF.room > 0);
  // (SHEAF.below is the foot of the lowest stook map/villagework.mjs paintSheaves sets on a field: its second row,
  // (1 − 0.3) × 0.09 below the field's middle, and a stook's tilt along the furrow, 0.03 — copied, not read: reading
  // that painter would draw the board's reader into this test)
  assert.ok(Math.abs(SHEAF.below - ((1 - 0.3) * 0.09 + 0.03)) < 1e-12);
});

test('a field moves the figure only where its sheaves stand in the figure\'s column — its own width, the figure\'s and a little room — and level with it or behind', () => {
  // (the right-hand place stands at x = 0: how far a field lies to its side is the field's own x)
  const spots = [[1.2, 0.1], [-1.2, 0.1], [0, 1.0], [-1.5, 1.0]], body = { up: 0.8, half: 0.2 }, scale = 1.65, w = 0.4;
  const moved = f => figurePlaces(spots, [f], body, scale)[0][1] !== 1.0;
  assert.ok(moved([w + body.half * 0.5, 0.6, w]), 'a field whose edge reaches into the figure\'s half width');
  assert.ok(moved([-(w + body.half), 0.6, w]), 'a field whose edge just meets the figure\'s side, on either side');
  assert.ok(!moved([w + body.half + 0.3, 0.6, w]), 'a field a third of a hex radius beyond the figure\'s side');
  assert.ok(moved([0.1, 1.0, w]), 'a field level with the figure: its sheaves rise behind its head');
  assert.ok(!moved([0.1, 1.6, w]), 'a field well before the figure');
  // without the figure's body and the town's scale: a figure of no size, at scale 1
  assert.deepEqual(figurePlaces(spots), [[0, 1.0], [-1.5, 1.0]]);
  const [bare] = figurePlaces(spots, [[0.1, 0.95, w]]);
  assert.ok(Math.abs(bare[1] - (0.95 + SHEAF.below + SHEAF.room)) < 1e-9, `${bare[1]}`);
  assert.deepEqual(figurePlaces(spots, [[w + 0.1, 0.95, w]])[0], [0, 1.0], 'a figure of no width: a field beside it moves nothing');
  // a place that is no place is left out, and the other still stands
  assert.deepEqual(figurePlaces([[0, 0], [0, 0], [NaN, 1.0], [-1.5, 1.0]], [], body, scale), [[-1.5, 1.0]]);
  // a field that is no field moves nothing: no array, or a number in it that is not finite
  for (const f of [{ 0: 0.1, 1: 0.95, 2: w, length: 3 }, [0.1, 0.95, Infinity]]) assert.deepEqual(figurePlaces(spots, [f], body, scale)[0], [0, 1.0], String(Array.from(f)));
  assert.ok(moved([0.1, 0.95, w]), 'the same field, a field: it moves the figure');
});

test('a dark edge about the figure: its own silhouette laid eight times about its place, the edge\'s width off it', () => {
  const had = globalThis.OffscreenCanvas, made = [];
  globalThis.OffscreenCanvas = class {
    constructor(w, h) { this.width = w; this.height = h; this.calls = []; this.dead = false; made.push(this); }
    getContext(kind) {
      const cv = this;
      if (kind !== '2d' || cv.dead) return null;
      return {
        set globalCompositeOperation(v) { cv.calls.push(['op', v]); }, set fillStyle(v) { cv.calls.push(['colour', v]); },
        set imageSmoothingEnabled(v) { cv.calls.push(['smooth', v]); }, set imageSmoothingQuality(v) { cv.calls.push(['quality', v]); },
        clearRect: (...a) => cv.calls.push(['clear', ...a]), drawImage: (...a) => cv.calls.push(['draw', ...a]), fillRect: (...a) => cv.calls.push(['rect', ...a]),
      };
    }
  };
  try {
    const drawn = [], ctx = { drawImage: (...a) => drawn.push(a) }, image = {};
    // the silhouette, made afresh each time: cleared, the frame that is about to be drawn laid on it smoothed (at the
    // figure's size on the device), then the edge's colour kept only where the frame is
    const silhouette = (sx, n) => [['op', 'source-over'], ['clear', 0, 0, n, n], ['smooth', true], ['quality', 'high'], ['draw', image, sx, 0, 256, 256, 0, 0, n, n], ['op', 'source-in'], ['colour', EDGE.colour], ['rect', 0, 0, n, n]];
    assert.equal(figureEdge(ctx, image, 512, 256, -40, -90, 100, 200), true);
    assert.equal(made.length, 1);
    assert.deepEqual(made[0].calls, silhouette(512, 200));
    assert.equal(drawn.length, 8);
    const d = Math.max(EDGE.min, Math.min(EDGE.max, 200 * EDGE.share)) * (100 / 200);
    for (const [cv, x, y, w, h] of drawn) {
      assert.equal(cv, made[0]); assert.equal(w, 100); assert.equal(h, 100);
      assert.ok(Math.abs(Math.hypot(x + 40, y + 90) - d) < d * 0.02 + 1e-9, 'the edge\'s width off the figure\'s place');
    }
    // laid evenly all round: no two of the eight the same, and together they lean no way
    const offs = drawn.map(([, x, y]) => [x + 40, y + 90]);
    assert.equal(new Set(offs.map(([x, y]) => `${x.toFixed(6)},${y.toFixed(6)}`)).size, 8);
    assert.ok(Math.abs(offs.reduce((s, [x]) => s + x, 0)) < 1e-9 && Math.abs(offs.reduce((s, [, y]) => s + y, 0)) < 1e-9, 'as heavy on every side');
    // one spare canvas, kept, made again at every call as large as the figure is on the device (within its bounds);
    // on the device the edge is never thinner than EDGE.min nor wider than EDGE.max, whatever the figure's size
    for (const [px, n] of [[40, 40], [900, 900], [2000, 1024], [8.5, 9], [200.5, 201], [200, 200]]) {
      drawn.length = 0; made[0].calls.length = 0;
      assert.equal(figureEdge(ctx, image, 0, 256, 0, 0, px, px), true, `${px} px`);
      assert.equal(made.length, 1, 'one spare canvas');
      assert.ok(made[0].width === n && made[0].height === n, `${px} px: a silhouette of ${made[0].width} by ${made[0].height}`);
      assert.deepEqual(made[0].calls, silhouette(0, n), `${px} px`);
      const reach = Math.max(...drawn.map(([, x, y]) => Math.hypot(x, y)));
      assert.ok(reach >= EDGE.min - 1e-9 && reach <= EDGE.max + 1e-9, `${px} px: an edge of ${reach}`);
    }
    // nothing where it cannot be laid: no image, a figure of 8 px or less on the device or of no width, a context
    // that cannot draw, a spare canvas that gives no context
    drawn.length = 0;
    assert.equal(figureEdge(ctx, null, 0, 256, 0, 0, 100, 200), false);
    assert.equal(figureEdge(ctx, image, 0, 256, 0, 0, 100, 6), false);
    assert.equal(figureEdge(ctx, image, 0, 256, 0, 0, 100, 8), false);
    assert.equal(figureEdge(ctx, image, 0, 256, 0, 0, 0, 200), false);
    assert.equal(figureEdge({}, image, 0, 256, 0, 0, 100, 200), false);
    made[0].dead = true;
    assert.equal(figureEdge(ctx, image, 0, 256, 0, 0, 100, 200), false);
    made[0].dead = false;
    assert.equal(drawn.length, 0);
    assert.equal(figureEdge(ctx, image, 0, 256, 0, 0, 100, 9), true, 'a figure of 9 px has its edge');
    assert.match(EDGE.colour, /^rgba\(\d+,\d+,\d+,(0?\.\d+|1)\)$/);
    assert.ok(!/^rgba\(0,\s*0,\s*0/.test(EDGE.colour), 'a dark of the board\'s shadows, not black');
  } finally {
    if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had;
  }
});

test('under the figure: a shadow, a plinth with the rim of whose it is, the dark at the feet — and nothing else is touched', () => {
  const log = [];
  const grad = { addColorStop() {} };
  const ctx = {
    globalAlpha: 1, fillStyle: null, strokeStyle: null, lineWidth: 0, depth: 0,
    save() { this.depth++; }, restore() { this.depth--; },
    translate() {}, scale() {}, beginPath() {}, closePath() {}, lineTo() {}, arc() {},
    ellipse(x, y, rx, ry) { log.push(['ellipse', x, y, rx, ry]); },
    fill() { log.push(['fill', this.fillStyle]); }, stroke() { log.push(['stroke', this.strokeStyle, this.lineWidth]); },
    createRadialGradient: () => grad, createLinearGradient: () => grad,
  };
  assert.equal(figureGround(ctx, 100, 200, 40, { own: true, alpha: 1 }), true);
  assert.equal(ctx.depth, 0, 'every save has its restore');
  assert.equal(ctx.globalAlpha, 1);
  // the plinth's top is an ellipse about the feet, as wide as PLINTH says; its side reaches as far down as it is thick
  assert.ok(log.some(([k, x, y, rx, ry]) => k === 'ellipse' && x === 100 && y === 200 && Math.abs(rx - 40 * PLINTH.rx) < 1e-9 && Math.abs(ry - 40 * PLINTH.rx * PLINTH.flat) < 1e-9));
  assert.ok(log.some(([k, x, y, rx]) => k === 'ellipse' && x === 100 && Math.abs(y - (200 + 40 * PLINTH.thick)) < 1e-9 && Math.abs(rx - 40 * PLINTH.rx) < 1e-9), 'the side\'s lower rim');
  // all of it fades with the figure, and the caller's alpha stands after
  const alphas = [];
  const ctx3 = { ...ctx, depth: 0, globalAlpha: 0.8, kept: [], save() { this.kept.push(this.globalAlpha); }, restore() { this.globalAlpha = this.kept.pop(); }, fill() { alphas.push(this.globalAlpha); }, stroke() { alphas.push(this.globalAlpha); } };
  figureGround(ctx3, 0, 0, 40, { alpha: 0.5 });
  assert.ok(alphas.length >= 5 && alphas.every(a => Math.abs(a - 0.4) < 1e-12), `${alphas}`);
  assert.equal(ctx3.globalAlpha, 0.8);
  // gold for the viewer's own, ivory for another player's
  assert.ok(log.some(([k, c]) => k === 'stroke' && c === '#e9b93f'));
  const other = [];
  const ctx2 = { ...ctx, depth: 0, stroke() { other.push(this.strokeStyle); } };
  figureGround(ctx2, 0, 0, 40, { own: false });
  assert.ok(other.includes('#f4efe0') && !other.includes('#e9b93f'));
  // a context that cannot draw an ellipse: nothing is drawn, and the caller's own shadow and ring stand
  assert.equal(figureGround({ save() {} }, 0, 0, 40), false);
  assert.equal(figureGround(null, 0, 0, 40), false);
  // through a context that keeps all a canvas keeps: it is given back as it was lent; everything is drawn at the
  // figure's alpha within the caller's; the shadow it casts lies off the feet as PLINTH says, as wide as it says and
  // as flat as the plinth or flatter; the dark at the feet lies under them, as wide as PLINTH says
  const drawn = given(lent([2, 0, 0, 2, 3, 4]), g => figureGround(g, 100, 200, 40, { own: true, alpha: 0.6 }), 'the ground under a figure');
  assert.ok(drawn.every(d => Math.abs(d.alpha - 0.9 * 0.6) < 1e-12));
  const world = d => [(d.box[0] - 3) / 2, (d.box[1] - 4) / 2, (d.box[2] - 3) / 2, (d.box[3] - 4) / 2];
  const [cast, feet] = [world(drawn[0]), world(drawn.at(-1))], C = PLINTH.cast;
  assert.ok(Math.abs((cast[0] + cast[2]) / 2 - (100 + 40 * C.dx)) < 1e-6 && Math.abs((cast[1] + cast[3]) / 2 - (200 + 40 * C.dy)) < 1e-6, 'the cast shadow off the feet');
  assert.ok(Math.abs(cast[2] - cast[0] - 2 * 40 * C.rx) < 1e-6 && cast[3] - cast[1] <= (cast[2] - cast[0]) * PLINTH.flat + 1e-6, 'the cast shadow\'s size');
  assert.ok(Math.hypot((feet[0] + feet[2]) / 2 - 100, (feet[1] + feet[3]) / 2 - 200) < 40 * 0.05, 'the dark under the feet');
  assert.ok(Math.abs(feet[2] - feet[0] - 2 * 40 * PLINTH.feet.rx) < 1e-6 && Math.abs(feet[3] - feet[1] - 2 * 40 * PLINTH.feet.rx * PLINTH.flat) < 1e-6, 'the dark at the feet\'s size');
});
