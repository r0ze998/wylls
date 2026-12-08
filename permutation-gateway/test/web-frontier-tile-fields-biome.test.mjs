// tile-fields-biome (2026-12-08, owner Q-VPR608-3 (b)): village fields and yards wear their biome (map/tilefields.mjs).
// Pins: the sprites exist for every biome and size; the picker is a pure function of the picture's seed; temperate
// land (the viewer's home province: the painter's look) is left to landuse.mjs; a missing sprite falls back; the
// module is lazy; the switch; and landUse (WHICH tiles are worked) does not know any of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { FIELD_BIOMES, FIELD_LAYOUTS, fieldSprite, yardPixel, createTileFields } from '../../permutation-server/web/frontier/map/tilefields.mjs';
import { BIOMES, PALETTE, createTileLook } from '../../permutation-server/web/frontier/map/tilelook.mjs';
import { landUse, paintLandUse } from '../../permutation-server/web/frontier/map/landuse.mjs';
import { TILE_SWITCHES, tileSwitchOff } from '../../permutation-server/web/frontier/map/tileswitch.mjs';
import { startTileLook } from '../demo/src/tilelook-start.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const WEB = '../../permutation-server/web/frontier/';
const ART = new URL(`${WEB}art/fields/`, import.meta.url);

test('art/fields: two layouts for every tile-art biome in the three sizes, nothing else, under 160 KiB', () => {
  assert.deepEqual([...FIELD_BIOMES].sort(), [...BIOMES].sort(), 'a field look for every biome tile-art has');
  let bytes = 0;
  for (const size of ['@0.5x', '@1x', '@2x']) {
    const want = FIELD_BIOMES.flatMap(b => Array.from({ length: FIELD_LAYOUTS }, (_, i) => `field_${b}_${i + 1}.webp`)).sort();
    assert.deepEqual(readdirSync(new URL(`${size}/`, ART)).sort(), want, `${size}: the sprites the picker can name, no temperate set`);
    for (const f of want) bytes += statSync(new URL(`${size}/${f}`, ART)).size;
  }
  assert.ok(bytes < 160 * 1024, `art/fields is ${bytes} bytes`);
});

test('fieldSprite: by biome and seed alone, both layouts used, none for temperate or an unknown biome', () => {
  for (const b of FIELD_BIOMES) {
    const seen = new Set();
    for (let seed = 0; seed < 50; seed++) { const n = fieldSprite(b, seed); assert.equal(n, fieldSprite(b, seed)); assert.match(n, new RegExp(`^field_${b}_[12]$`)); seen.add(n); }
    assert.equal(seen.size, FIELD_LAYOUTS);
  }
  assert.equal(fieldSprite('', 3), null);
  assert.equal(fieldSprite('temperate', 3), null);
  assert.equal(fieldSprite('lava', 3), null);
});

test('landuse hook: a field draws its sprite on the tile; no sprite yet → false (landuse.mjs draws); temperate → false', () => {
  const lu = createTileFields(), calls = [];
  const g = { drawImage: (...a) => calls.push(['g', ...a]) }, t = { x: 100, y: 200, q: 1, r: 2 };
  const draw = (img, tt) => calls.push(['draw', img, tt]);
  const u = { t, kind: 'field', seed: 7 };
  assert.equal(lu(g, u, 'snow', () => {}, (name) => ({ name }), draw), true);
  assert.deepEqual(calls, [['draw', { name: 'field_snow_2' }, t]]);
  calls.length = 0;
  assert.equal(lu(g, u, 'snow', () => {}, () => null, draw), false, 'sprite on its way');
  assert.equal(lu(g, u, '', () => {}, (name) => ({ name }), draw), false, 'temperate');
  assert.equal(lu(g, u, 'temperate', () => {}, (name) => ({ name }), draw), false);
  assert.equal(lu({}, u, 'snow', () => {}, (name) => ({ name }), draw), false, 'a context that cannot draw');
  // a yard without a canvas to make it on (this test): left to landuse.mjs, nothing thrown
  assert.equal(lu(g, { t, kind: 'quarry', seed: 1 }, 'ash', () => { throw new Error('painter'); }, () => null, draw), false);
  assert.equal(calls.length, 0);
});

test('yardPixel: stone takes the biome\'s rock, the trodden ground leans to its earth, wood and ink stay', () => {
  for (const b of BIOMES) {
    const face = yardPixel(0xe4, 0xdc, 0xc4, 255, b), rock = PALETTE[b].rock;
    const near = (c, p) => Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]);
    assert.ok(Math.min(near(face, rock[1]), near(face, rock[2])) < near([0xe4, 0xdc, 0xc4], rock[1]) || near(face, rock[2]) < 60, `${b}: a quarry's face moves to the biome's rock`);
    assert.deepEqual(yardPixel(0x8a, 0x5f, 0x34, 255, b), [0x8a, 0x5f, 0x34], `${b}: a log stays wood`);
    assert.deepEqual(yardPixel(0x1c, 0x17, 0x12, 255, b), [0x1c, 0x17, 0x12], `${b}: the adit stays dark`);
    const earth = yardPixel(160, 128, 82, 120, b), G = PALETTE[b].ground[1];
    assert.deepEqual(earth.map(Math.round), [0, 1, 2].map(k => Math.round((([160, 128, 82])[k] + G[k]) / 2)), `${b}: the yard's ground half way to the biome's earth`);
  }
  assert.deepEqual(yardPixel(0xe4, 0xdc, 0xc4, 255, ''), [0xe4, 0xdc, 0xc4], 'temperate: untouched');
  const ash = yardPixel(0xe4, 0xdc, 0xc4, 255, 'ash'), snow = yardPixel(0xe4, 0xdc, 0xc4, 255, 'snow');
  assert.ok(ash[0] + ash[1] + ash[2] < snow[0] + snow[1] + snow[2] - 150, 'basalt is darker than a snow land\'s stone');
});

test('paintLandUse: `own` paints instead of the code-drawn picture, with the muted alpha; without it nothing changed', () => {
  const log = [];
  const g = { save() { log.push('save'); }, restore() { log.push('restore'); }, set globalAlpha(v) { log.push(`alpha ${v}`); } };
  const list = [{ t: { x: 1, y: 2, far: true }, kind: 'nothing', seed: 1 }, { t: { x: 3, y: 4 }, kind: 'nothing', seed: 2 }];
  const seen = [];
  paintLandUse(g, list, { muted: t => !!t.far, own: (g2, u, paint) => { seen.push([g2 === g, u, paint]); return true; } });
  assert.deepEqual(log, ['save', 'alpha 0.55', 'restore', 'save', 'restore']);
  assert.deepEqual(seen, [[true, list[0], undefined], [true, list[1], undefined]]);
  assert.doesNotThrow(() => paintLandUse(g, list));
  const s = src(`${WEB}map/landuse.mjs`);
  assert.match(s, /if \(!own\?\.\(g, u, PAINT\[u\.kind\]\)\) PAINT\[u\.kind\]\?\.\(g, u\.t\.x, u\.t\.y, u\.seed\);/);
});

test('which tiles are worked does not depend on the look: landUse reads no biome, no switch, no look', () => {
  const s = src(`${WEB}map/landuse.mjs`);
  assert.doesNotMatch(s, /^import[^\n]*(?:tilelook|tilefields|tileswitch)\.mjs|biomeAt|LOOK\b/m);
  assert.match(s, /^import \{ FLATTEN, RADIUS, hexPoints \} from '\.\.\/\.\.\/map\.mjs';\nimport \{ WORKED_RADIUS \} from '\.\/survey\.mjs';$/m, 'its imports are what they were');
  const tiles = new Map();
  for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) tiles.set(`${q},${r}`, { q, r, x: q, y: r, name: (q + r) % 2 ? 'plains' : 'grassland' });
  const a = landUse([{ q: 0, r: 0, tier: 2, own: false, built: null }], (q, r) => tiles.get(`${q},${r}`) ?? null);
  const b = landUse([{ q: 0, r: 0, tier: 2, own: false, built: null }], (q, r) => tiles.get(`${q},${r}`) ?? null);
  assert.deepEqual(a, b);
  assert.equal(a.length, 3);
});

test('the painter: the biome is its own look of the tile (home province stays temperate with it), sprites from art/fields, misses counted', () => {
  const s = src(`${WEB}map/sprites.mjs`);
  assert.match(s, /const lu = LOOK\?\.landuse, own = lu \? \(g2, u, paint\) => \{ const b = lookOf\(u\.t\)\?\.b; return !!b && lu\(g2, u, b, paint, \(name\) => this\.image\('fields', s\.key, name\), draw\); \} : null;/);
  assert.match(s, /paintLandUse\(g, e\.list\.filter\(u => list\.includes\(u\.t\)\), \{ muted: t => t\.lv === L2, own \}\);/);
  assert.doesNotMatch(s, /^import[^\n]*tilefields\.mjs/m, 'map/sprites.mjs (first load) does not import the lazy module');
});

test('lazy: only the demo\'s lazy starter imports map/tilefields.mjs; it imports only map/tilelook.mjs', () => {
  const s = src(`${WEB}map/tilefields.mjs`);
  assert.deepEqual(s.match(/^import .*$/gm), ["import { PALETTE } from './tilelook.mjs';"]);
  assert.doesNotMatch(s, /Math\.random|Date\.now|localStorage|fetch\(/, 'no state, no clock, no network of its own');
  for (const f of ['../demo/src/page-app.mjs', '../demo/src/boot.mjs', `${WEB}app.mjs`, `${WEB}map/landuse.mjs`, `${WEB}map/tilebuild.mjs`, `${WEB}map/tilelook.mjs`])
    assert.doesNotMatch(src(f), /^import[^\n]*tilefields\.mjs/m, `${f} does not import it`);
  assert.match(src('../demo/src/tilelook-start.mjs'), /^import \{ createTileFields \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/map\/tilefields\.mjs';$/m);
  assert.match(src('../demo/src/pathfx-lazy.mjs'), /^export \{ startTileLook \} from '\.\/tilelook-start\.mjs';$/m);
  // buildings on tiles (#505 / #619) keep their pictures: tilebuild.mjs still takes landuse.mjs's own painters
  assert.match(src(`${WEB}map/tilebuild.mjs`), /^import \{ paintFields, paintTimber, paintQuarry, paintMine \} from '\.\/landuse\.mjs';$/m);
});

test('the switch: ?tilefields=off (or 0, or ?tiles=off, or ?tileart=off) leaves the look without `landuse`', () => {
  assert.ok(TILE_SWITCHES.includes('tilefields'));
  const start = (search) => { let got; const look = startTileLook({ search, set: l => { got = l; } }); assert.equal(got ?? null, look); return look; };
  assert.equal(typeof start('').landuse, 'function');
  assert.equal(typeof start('?lang=en&tileprops=off').landuse, 'function');
  assert.equal(start('?tilefields=off').landuse, undefined);
  assert.equal(start('?tilefields=0').landuse, undefined);
  assert.equal(start('?tiles=off'), null);
  assert.equal(start('?tileart=off'), null, 'no biomes, so no biome fields');
  assert.equal(tileSwitchOff('tileart', '?tilefields=off'), false, 'the fields switch turns nothing else off');
  assert.equal(createTileLook().landuse, undefined, 'tile-art\'s own object does not carry it');
});
