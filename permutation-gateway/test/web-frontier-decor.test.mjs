// tile-variety V-1 (reports/tile-variety.md): decor on the tile view's still ground (web/frontier/map/decor.mjs).
// Decoration only and deterministic: the same hex gives the same decor on every load; nothing of the game reads it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { DECOR, DECOR_NAMES, DECOR_ON, DECOR_RING, decorFor, decorHash, decorTile } from '../../permutation-server/web/frontier/map/decor.mjs';
import { RADIUS, FLATTEN } from '../../permutation-server/web/map.mjs';

const WEB = new URL('../../permutation-server/web/frontier/', import.meta.url);
const ART = new URL('art/decor/', WEB);
const SIZES = ['@0.5x', '@1x', '@2x'];

test('decor: the same hex gives the same decor; at most two, on different spots, out of the middle', () => {
  assert.equal(DECOR_ON, true, 'on by default (no ?decor=0 outside a page)');
  for (let q = -40; q <= 40; q++) for (let r = -40; r <= 40; r++) for (const name of Object.keys(DECOR)) {
    const a = decorFor(q, r, name), b = decorFor(q, r, name);
    assert.deepEqual(a, b);
    assert.ok(a.length <= 2);
    if (a.length === 2) assert.notDeepEqual([a[0].dx, a[0].dy], [a[1].dx, a[1].dy]);
    for (const d of a) {
      assert.ok(DECOR[name].some(([n]) => n === d.name), `${d.name} is in ${name}'s table`);
      const dist = Math.hypot(d.dx, d.dy / FLATTEN) / RADIUS;
      assert.ok(dist >= DECOR_RING.near - 1e-9 && dist <= DECOR_RING.far + 1e-9, `distance ${dist}`);
    }
  }
  assert.equal(decorHash(3, -7, 11), decorHash(3, -7, 11));
  assert.notEqual(decorHash(3, -7, 11), decorHash(3, -7, 12));
});

test('decor: kept sparse (about 0.3 a tile), none on mountains or water', () => {
  let tiles = 0, n = 0;
  for (let q = -150; q < 150; q++) for (let r = -150; r < 150; r++) for (const name of Object.keys(DECOR)) { tiles++; n += decorFor(q, r, name).length; }
  const per = n / tiles;
  assert.ok(per > 0.2 && per < 0.4, `decor per tile ${per.toFixed(3)}`);
  assert.deepEqual(decorFor(1, 2, 'mountain'), []);
  assert.deepEqual(decorFor(1, 2, 'water'), []);
  for (const list of Object.values(DECOR)) assert.ok(list.reduce((s, [, per]) => s + per, 0) <= 350, 'one roll in three at most');
});

test('decor: never on a tile that carries something of its own, nor out of sight', () => {
  const land = { name: 'grassland', lv: 3, site: undefined };
  assert.equal(decorTile(land), true);
  for (const extra of [{ site: 0 }, { camp: true }, { road: true }, { river: 5 }, { relic: {} }, { waystone: {} }, { path: ['x'] }, { centre: true }, { cloud: true }, { lv: 1 }, { name: 'mountain' }, { name: 'water' }])
    assert.equal(decorTile({ ...land, ...extra }), false, JSON.stringify(extra));
});

test('decor: every picture is there at the three sizes (one tile cell each), and nothing else is', () => {
  let bytes = 0;
  for (const s of SIZES) {
    const files = readdirSync(new URL(`${s}/`, ART)).filter(f => f.endsWith('.webp')).sort();
    assert.deepEqual(files, DECOR_NAMES.map(n => `${n}.webp`), s);
    for (const f of files) bytes += statSync(new URL(`${s}/${f}`, ART)).size;
  }
  // (reports/tile-variety.md states this number; re-rendering the decor changes it)
  assert.equal(bytes, 66_626);
  // WebP canvas size (VP8X chunk: 24-bit width-1 and height-1 at bytes 24 and 27): 88 x 104 at @1x
  const head = readFileSync(new URL('@1x/rocks_1.webp', ART));
  assert.equal(head.toString('latin1', 12, 16), 'VP8X');
  assert.equal(head.readUIntLE(24, 3) + 1, 88);
  assert.equal(head.readUIntLE(27, 3) + 1, 104);
});

test('decor: drawn on the still ground after the country passes, and read by nothing but the painter', () => {
  const src = readFileSync(new URL('map/sprites.mjs', WEB), 'utf8');
  assert.match(src, /import \{ DECOR_ON, decorFor, decorTile \} from '\.\/decor\.mjs';/);
  assert.match(src, /country\(list\);\n\s+decorOn\(list\);/);
  assert.match(src, /country\(rest\.filter\(t => !t\.cloud\)\);\n\s+decorOn\(rest\);/);
  assert.match(src, /const decorOn = \(list\) => \{\n\s+if \(far \|\| !DECOR_ON\) return;/);
  assert.match(readFileSync(new URL('map/decor.mjs', WEB), 'utf8'), /\[\?&\]decor=0\(\?:&\|\$\)/);
  // no other module of the page imports it (it is not game state)
  const users = [];
  const walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const u = new URL(e.name + (e.isDirectory() ? '/' : ''), dir); if (e.isDirectory()) { if (e.name !== 'art' && e.name !== 'wasm') walk(u); } else if (e.name.endsWith('.mjs') && readFileSync(u, 'utf8').includes('decor.mjs')) users.push(u.pathname.split('/web/frontier/')[1]); } };
  walk(WEB);
  assert.deepEqual(users.filter(f => f !== 'map/decor.mjs').sort(), ['map/sprites.mjs']);
  assert.ok(existsSync(new URL('../../docs/frontier/art/tile-variety/_src/props3d.py', import.meta.url)), 'the pictures\' recipe is in the repository');
});
