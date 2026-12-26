// fix-631b (verify-631-delta F-1): with the demo's sea the desktop spectator's remake frame cost +27 % against #629 —
// its land does not fit the ground cache (pre-existing), so a land bitmap is dropped and made again at every remake,
// and along the sea's coast that bitmap's shores and reeds are dearer. Held here, both with the same pixels:
//  · the reed walk (map/tileedges.mjs paintShoreDress) steps over the stretches of coast no hex of its picture can
//    receive a reed from — its box covers every spot that can, and a stretch stepped over keeps the walked carry;
//  · with the sea on, a ground cache that must drop a bitmap the picture still uses drops the one that was cheapest
//    to make (made + first drawn), not the oldest; every other page keeps the oldest-first rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { project, hexPoints, RADIUS } from '../../permutation-server/web/map.mjs';
import { dressBox, SHORE_DRESS } from '../../permutation-server/web/frontier/map/tileedges.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const TE = '../../permutation-server/web/frontier/map/tileedges.mjs', SPRITES = '../../permutation-server/web/frontier/map/sprites.mjs';
// (the painter as web-frontier-tiles-demo-only loads it)
const SPRITES_REL = 'permutation-server/web/frontier/map/sprites.mjs';
const { SpriteArt, setTileSea, tileSea, GROUND_PIXELS, GROUND_PIXELS_MAX } = await import(`../../${SPRITES_REL}`);

test('paintShoreDress: the box covers every spot whose hex is one of the tiles; a stretch outside it keeps the walked carry', () => {
  const tiles = [[0, 0], [1, 0], [0, 1], [5, -3]].map(([q, r]) => ({ q, r, ...project(q, r) }));
  const b = dressBox(tiles);
  for (const t of tiles) for (const [px, py] of hexPoints(t.x, t.y, 0)) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, -0.7]]) {
    const x = px + dx * SHORE_DRESS.inland, y = py + dy * SHORE_DRESS.inland;
    assert.ok(x > b[0] && x < b[2] && y > b[1] && y < b[3], 'a coast point an inland step from a corner is inside the box');
  }
  assert.ok(b[2] - b[0] > 2 * RADIUS);
  assert.deepEqual(dressBox([]), [Infinity, Infinity, -Infinity, -Infinity], 'no tile: an empty box');
  // (a tile may carry x/y moved — lifted, drawn elsewhere —; inverseHex reads the flat hex: the box is the hex's own)
  assert.deepEqual(dressBox([{ q: 3, r: -1, x: 9999, y: -9999 }]), dressBox([{ q: 3, r: -1, ...project(3, -1) }]), 'the box follows the hex, not t.x/t.y');
  const s = src(TE), carry = 'carry = (carry + Math.ceil((len - carry) / SHORE_DRESS.step) * SHORE_DRESS.step) - len;';
  assert.equal(s.split(carry).length - 1, 2, 'the stepped-over stretch and the walked one advance the carry by the same formula');
  assert.match(s, /const box = dressBox\(here\.values\(\)\);/, 'the box of the hexes that receive');
  assert.match(s, /if \(Math\.max\(ax, bx\) < box\[0\] \|\| Math\.min\(ax, bx\) > box\[2\] \|\| Math\.max\(ay, by\) < box\[1\] \|\| Math\.min\(ay, by\) > box\[3\]\) \{\n\s*carry = /, 'a segment wholly outside the box is stepped over');
});

/** A ground cache of `rows` = [key, pass, cost, px] (oldest first), run through SpriteArt.trimGround at `pass`. */
function trim(rows, pass, { sea }) {
  const was = tileSea();
  setTileSea(sea ? { room: () => ({ ok: true, used: 0 }) } : null);
  try {
    const me = { groundCache: new Map(rows.map(([k, p, cost, px]) => [k, { pass: p, cost, px }])), groundPixels: rows.reduce((s, r) => s + r[3], 0) };
    SpriteArt.prototype.trimGround.call(me, pass);
    return [...me.groundCache.keys()];
  } finally { setTileSea(was); }
}
const PX = Math.floor(GROUND_PIXELS_MAX / 18);   // 19 of these are past the ceiling, 18 are not

test('ground cache past its ceiling, every bitmap in use: the oldest goes without the sea, the cheapest to make with it', () => {
  // 19 bitmaps of the picture being painted (pass 10) and the one before (9); the last one just made (no cost yet)
  const rows = Array.from({ length: 19 }, (_, i) => [`p${i}`, i < 9 ? 9 : 10, 100 + (i * 37) % 300, PX]);
  rows[18][2] = undefined;
  rows[5][2] = 40;   // the cheapest (made + first drawn), neither the oldest nor the newest
  rows[12][2] = 60;  // the cheapest of those already drawn in this pass
  assert.ok(19 * PX > GROUND_PIXELS_MAX && 18 * PX <= GROUND_PIXELS_MAX);
  assert.deepEqual(trim(rows, 10, { sea: false }), rows.slice(1).map(r => r[0]), 'no sea: the oldest (p0) goes, as before');
  const kept = trim(rows, 10, { sea: true });
  assert.equal(kept.length, 18);
  assert.ok(!kept.includes('p12') && kept.includes('p5') && kept.includes('p0') && kept.includes('p18'), `the sea on: the cheapest already drawn in this pass (p12) goes — one further down (p5) would be made again in this very pass; the oldest and the one just made stay (${kept.join(' ')})`);
  // none drawn in this pass yet but the new one: the cheapest of the rest
  for (const r of rows.slice(0, 18)) r[1] = 9;
  const k2 = trim(rows, 10, { sea: true });
  assert.ok(!k2.includes('p5') && k2.includes('p18'), `then the cheapest of all (p5) (${k2.join(' ')})`);
});

test('ground cache rules the sea leaves alone: inside the ceiling nothing in use goes; one not in use goes oldest first; none costed: the oldest', () => {
  const inUse = Array.from({ length: 18 }, (_, i) => [`p${i}`, 10, 100 - i, PX]);
  assert.ok(18 * PX > GROUND_PIXELS && 18 * PX <= GROUND_PIXELS_MAX);
  assert.equal(trim(inUse, 10, { sea: true }).length, 18, 'over the budget but inside the ceiling: a bitmap of the picture stays');
  const old = [['gone', 7, 500, PX], ...Array.from({ length: 18 }, (_, i) => [`p${i}`, 10, 10 + i, PX])];
  assert.deepEqual(trim(old, 10, { sea: true }), old.slice(1).map(r => r[0]), 'a bitmap of an older picture goes first, whatever it cost');
  const unknown = Array.from({ length: 19 }, (_, i) => [`p${i}`, 10, undefined, PX]);
  assert.deepEqual(trim(unknown, 10, { sea: true }), unknown.slice(1).map(r => r[0]), 'no cost known: the oldest, as before');
});

test('the cost is measured on the land\'s bitmaps only, with the sea on: from before bake() to after the first copy', () => {
  const s = src(SPRITES);
  assert.match(s, /const t0 = SEA \? globalThis\.performance\?\.now\?\.\(\) \?\? 0 : 0;\n\s*let v = bake\(e, list\);/);
  assert.match(s, /ctx\.drawImage\(v\.cv, v\.x, v\.y, v\.w, v\.h\);\n[^\n]*\n\s*if \(SEA && !e\.sea && v\.cost === undefined\) v\.cost = \(globalThis\.performance\?\.now\?\.\(\) \?\? 0\) - t0;/);
  assert.match(s, /if \(SEA && ov\.pass >= pass - 1\) \{/, 'the cheapest-first rule only with the sea, and only for a bitmap in use');
  assert.match(s, /const rank = v => \(v\.pass === pass \? 0 : 1\);/, 'one already drawn in this pass first');
});
