// The living map's detail (permutation-server/web/frontier/living/detail/): the numbers its pictures are made from,
// what is scattered on a tile, how finely a building is drawn at a size, how the player's figure stands.
// A thing drawn on the board is the same thing every time it is drawn: nothing here may ask the clock or the machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hash32, rng, noiseTile, poisson } from '../../permutation-server/web/frontier/living/detail/noise.mjs';
import { FIGURE, FIGURE_PLACES, PLINTH, figureGround, figureShare } from '../../permutation-server/web/frontier/living/detail/figure.mjs';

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
  // the plinth's top is an ellipse about the feet, as wide as PLINTH says
  assert.ok(log.some(([k, x, y, rx, ry]) => k === 'ellipse' && x === 100 && y === 200 && Math.abs(rx - 40 * PLINTH.rx) < 1e-9 && Math.abs(ry - 40 * PLINTH.rx * PLINTH.flat) < 1e-9));
  // gold for the viewer's own, ivory for another player's
  assert.ok(log.some(([k, c]) => k === 'stroke' && c === '#e9b93f'));
  const other = [];
  const ctx2 = { ...ctx, depth: 0, stroke() { other.push(this.strokeStyle); } };
  figureGround(ctx2, 0, 0, 40, { own: false });
  assert.ok(other.includes('#f4efe0') && !other.includes('#e9b93f'));
  // a context that cannot draw an ellipse: nothing is drawn, and the caller's own shadow and ring stand
  assert.equal(figureGround({ save() {} }, 0, 0, 40), false);
  assert.equal(figureGround(null, 0, 0, 40), false);
});
