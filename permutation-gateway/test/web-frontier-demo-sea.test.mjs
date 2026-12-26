// demo-sea (owner r0ze 2026-12-09, Q-TW-2 (b)): the walletless demo's map gets a sea past the edge of its land and one
// river into it (web/frontier/map/tilesea.mjs, demo/src/tilesea-start.mjs), so tile-water's deep sea, reefs, shoals and
// river delta are seen. Held here: the sea lies only in the first ring that is NOT open (where the world has no province
// and no rule), in a band round the land with no lone hex on the paper; it is pure and seeded by the shared tileHash
// contract (salts 700..799); the demo's river is land the page's own world leaves free (no site, camp, flag castle or
// province centre), one line that never runs beside itself, ends on the coast and flows into a temperate sea tile (the
// delta); the survey sees the sea (fog) but never counts it (the village plate's figure, a gain); the world, the kernel
// and the world bundle do not import it; ?tilesea=off and ?tiles=off leave the paper bare; the painter's hooks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SEA_BAND, SEA_FX_SHARE, TILESEA_SALT, createTileSea, isSeaTile, landDistance, tileHash } from '../../permutation-server/web/frontier/map/tilesea.mjs';
import { DIRECTIONS, PROVINCE_TILES, TILE_OFFSETS, locate, ringOf, ringProvinces, tileHex, provinceCentre } from '../../permutation-server/web/frontier/fgeo.mjs';
import { biomeAt } from '../../permutation-server/web/frontier/map/tilelook.mjs';
import { buildSurvey, surveyGain, hexKey } from '../../permutation-server/web/frontier/map/survey.mjs';
import { tileSwitchOff, TILE_SWITCHES } from '../../permutation-server/web/frontier/map/tileswitch.mjs';
import { DEMO_RIVER, startTileSea } from '../demo/src/tilesea-start.mjs';
import { kernel } from '../screens/kernel.mjs';
import { campTile, DEMO_CAMPS } from '../../permutation-server/web/frontier/democamps.mjs';
import { castleTile } from '../screens/demogoal.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const MOD = src('../../permutation-server/web/frontier/map/tilesea.mjs');
const RINGS_OPEN = 3;   // the demo's world: rings 0..2
const ringAt = (q, r) => { const at = locate(q, r); return ringOf(at.p, at.q); };
const seaTiles = () => { const out = []; for (const { p, q } of ringProvinces(RINGS_OPEN)) for (let i = 0; i < PROVINCE_TILES; i++) { const h = tileHex(p, q, i); if (isSeaTile(h.q, h.r, RINGS_OPEN)) out.push(h); } return out; };

test('salts 700..799 of the shared tileHash contract (the contract\'s formula); pure: no random, no clock; imports only the geometry', () => {
  for (const s of Object.values(TILESEA_SALT)) assert.ok(s >= 700 && s <= 799, `salt ${s}`);
  const ref = (q, r, salt) => { let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return h >>> 0; };
  for (const [q, r] of [[0, 0], [5, -3], [-40, 17], [123, 456]]) assert.equal(tileHash(q, r, 700), ref(q, r, 700));
  assert.doesNotMatch(MOD, /Math\.random|Date\.now|performance\.now/);
  const imports = [...MOD.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]);
  assert.deepEqual(imports, ['../fgeo.mjs']);
});

test('the sea lies only in the first closed ring, within SEA_BAND of the open land; all of it within `near`, none past `far`', () => {
  const tiles = seaTiles();
  assert.ok(tiles.length > 300, `sea tiles ${tiles.length}`);
  for (const h of tiles) {
    assert.equal(ringAt(h.q, h.r), RINGS_OPEN, 'only in ring 3');
    const d = landDistance(h.q, h.r, RINGS_OPEN);
    assert.ok(d >= 1 && d <= SEA_BAND.far, `distance ${d}`);
  }
  // every tile of ring 3 within `near` of the land is sea; open land and ring 4 never are
  for (const { p, q } of ringProvinces(RINGS_OPEN)) for (let i = 0; i < PROVINCE_TILES; i++) {
    const h = tileHex(p, q, i);
    if (landDistance(h.q, h.r, RINGS_OPEN) <= SEA_BAND.near) assert.ok(isSeaTile(h.q, h.r, RINGS_OPEN), `${h.q},${h.r}`);
  }
  for (const { p, q } of [...ringProvinces(2), ...ringProvinces(4)]) for (const i of [0, 30, 60]) { const h = tileHex(p, q, i); assert.equal(isSeaTile(h.q, h.r, RINGS_OPEN), false); }
  // landDistance: 0 on the land, 1 beside it
  const rim = tileHex(...[ringProvinces(2)[0].p, ringProvinces(2)[0].q], 30);
  assert.equal(landDistance(rim.q, rim.r, RINGS_OPEN), 0);
});

test('no lone hex of water on the paper: every sea tile touches another sea tile, every outer one a tile within `near`', () => {
  const set = new Set(seaTiles().map(h => `${h.q},${h.r}`));
  for (const k of set) {
    const [q, r] = k.split(',').map(Number);
    const nb = DIRECTIONS.map(([dq, dr]) => [q + dq, r + dr]);
    assert.ok(nb.some(([a, b]) => set.has(`${a},${b}`)), `lone ${k}`);
    if (landDistance(q, r, RINGS_OPEN) > SEA_BAND.near) assert.ok(nb.some(([a, b]) => set.has(`${a},${b}`) && landDistance(a, b, RINGS_OPEN) <= SEA_BAND.near), `outer ${k}`);
  }
  // and there is open sea: tiles two or more from the land (tile-water's deep water)
  const sea = createTileSea();
  const off = [...set].filter(k => { const [q, r] = k.split(',').map(Number); return sea.offshore(q, r, RINGS_OPEN); });
  assert.ok(off.length > 150, `offshore ${off.length}`);
  for (const k of off) { const [q, r] = k.split(',').map(Number); assert.ok(landDistance(q, r, RINGS_OPEN) >= 2); }
});

test('createTileSea: the provinces that hold sea, their stand-in terrain (all water, no sites), the same answer every time', () => {
  const a = createTileSea(), b = createTileSea();
  assert.equal(a.provinces(RINGS_OPEN).length, 18, 'every province of ring 3');
  assert.deepEqual(a.provinces(RINGS_OPEN), b.provinces(RINGS_OPEN));
  for (const k of a.provinces(RINGS_OPEN)) { const [p, q] = k.split(',').map(Number); assert.equal(ringOf(p, q), 3); }
  const [p, q] = a.provinces(RINGS_OPEN)[0].split(',').map(Number);
  const e = a.entry(p, q, RINGS_OPEN);
  assert.equal(e.terrain.length, PROVINCE_TILES);
  assert.ok(e.terrain.every(t => e.names[t] === 'Water'));
  assert.deepEqual(e.sites, []);
  assert.equal(e.sea, true);
  assert.equal(a.entry(0, 0, RINGS_OPEN), null, 'no stand-in for open land');
  assert.equal(a.entry(p, q, 4), null, 'ring 3 is open land in a world of four rings');
  assert.deepEqual(a.provinces(0), []);
});

test('the demo\'s river: free land of the page\'s own world, one line, never beside itself, its mouth on a temperate sea tile', () => {
  // the world's land, read as the page's world makes it (liveworld.mjs: the kernel's generate_province under the fixture's
  // ring seeds; the camps by democamps.mjs campTile; the flag castles by demogoal.mjs castleTile; the home province's
  // camp is the fixture's CAMP_TILE) — read from the sources, not imported: the live world reaches key code, and this file
  // stays in the key-free jobs
  const seeds = [...src('./fixtures/frontier/make-fixtures.mjs').matchAll(/\{ d: (\d), seed: '([0-9a-f]{2})'\.repeat\(32\) \}/g)].map(m => ({ d: Number(m[1]), seed: m[2].repeat(32) }));
  assert.equal(seeds.length, RINGS_OPEN, 'the demo\'s world is rings 0..2');
  const world = src('../screens/world.mjs');
  const campTileHome = Number(/export const CAMP_TILE = (\d+);/.exec(world)[1]);
  const home = /export const HOME = Object\.freeze\(\{ p: (-?\d+), q: (-?\d+),/.exec(world).slice(1).map(Number);
  const K = kernel(), OFFSETS = TILE_OFFSETS;
  const busy = new Set(), terr = new Map();
  const mark = (p, q, t) => { if (t >= 0) { const h = tileHex(p, q, t); busy.add(`${h.q},${h.r}`); } };
  for (const { d, seed } of seeds) for (const { p, q } of ringProvinces(d)) {
    const g = K.call('generate_province', { ring_seed: seed, p, q }).value;
    const pv = { p, q, ring: d, sites: g.terrain.sites, siteCount: g.terrain.siteCount, passableMask: g.passableMask };
    g.terrain.sites.slice(0, g.terrain.siteCount).forEach(s => mark(p, q, s));
    g.terrain.terrain.forEach((t, i) => { const h = tileHex(p, q, i); terr.set(`${h.q},${h.r}`, t); });
    const c = provinceCentre(p, q); busy.add(`${c.q},${c.r}`);
    const camp = DEMO_CAMPS.rings.includes(d) ? campTile(pv, OFFSETS) : -1;
    mark(p, q, camp);
    if (d === 1) { mark(p, q, castleTile(pv, OFFSETS)); mark(p, q, castleTile({ ...pv, camp: { state: 1, tile: camp } }, OFFSETS)); }
  }
  mark(home[0], home[1], campTileHome);
  assert.equal(DEMO_RIVER.length, 8);
  const hexes = DEMO_RIVER.map(x => tileHex(x.p, x.q, x.tile)), set = new Set(hexes.map(h => `${h.q},${h.r}`));
  for (const h of hexes) {
    const k = `${h.q},${h.r}`;
    assert.ok([0, 1, 2, 3].includes(terr.get(k)), `land at ${k}: ${terr.get(k)}`);   // grassland, plains, forest, hills
    assert.equal(busy.has(k), false, `nothing of the world's on ${k}`);
  }
  const nbOf = h => DIRECTIONS.map(([dq, dr]) => `${h.q + dq},${h.r + dr}`);
  const ends = hexes.filter(h => nbOf(h).filter(k => set.has(k)).length === 1);
  assert.equal(ends.length, 2, 'one line: two ends');
  for (const h of hexes) assert.ok(nbOf(h).filter(k => set.has(k)).length <= 2, 'never beside itself');
  const sea = createTileSea();
  const atSea = ends.filter(h => nbOf(h).some(k => { const [q, r] = k.split(',').map(Number); return sea.isSea(q, r, RINGS_OPEN); }));
  assert.equal(atSea.length, 1, 'one end on the coast');
  const mouthOk = nbOf(atSea[0]).some(k => { const [q, r] = k.split(',').map(Number); return sea.isSea(q, r, RINGS_OPEN) && biomeAt(q, r) === 'temperate'; });
  assert.ok(mouthOk, 'flows into a temperate sea tile: the delta is drawn');
  const source = ends.find(h => h !== atSea[0]);
  assert.ok(nbOf(source).filter(k => [3, 4].includes(terr.get(k))).length >= 2, 'the source lies between hills');
  assert.ok(nbOf(source).every(k => terr.get(k) !== 5), 'no water at the source (one mouth only)');
});

test('the survey sees the sea (the fog covers it) but never counts it: the village plate\'s figure and a gain are the land\'s', () => {
  const sea = createTileSea(), seaOpen = sea.provinces(RINGS_OPEN);
  const [sp, sq] = seaOpen[0].split(',').map(Number);
  const coast = tileHex(sp, sq, 0);
  // an anchor that sees land and sea
  let anchor = null;
  for (let i = 0; i < PROVINCE_TILES && !anchor; i++) { const h = tileHex(sp, sq, i); if (isSeaTile(h.q, h.r, RINGS_OPEN) && landDistance(h.q, h.r, RINGS_OPEN) === 1) anchor = h; }
  assert.ok(anchor && coast);
  const anchors = [{ q: anchor.q, r: anchor.r, radius: 2, level: 3, kind: 'village' }];
  const without = buildSurvey({ ringsOpen: RINGS_OPEN, anchors });
  const withSea = buildSurvey({ ringsOpen: RINGS_OPEN, anchors, seaOpen });
  assert.equal(without.levelAt(anchor.q, anchor.r), 0, 'without the sea: ring 3 does not exist');
  assert.equal(withSea.levelAt(anchor.q, anchor.r), 3, 'with it: in sight');
  assert.ok(withSea.tiles.size > without.tiles.size);
  assert.equal(withSea.count(), without.count(), 'the count is the land\'s');
  assert.equal(withSea.count.sight, without.count.sight);
  assert.equal(surveyGain(without, withSea), null, 'seeing the sea is no gain');
  assert.equal(withSea.quiet(hexKey(anchor.q, anchor.r)), true);
  // the open survey (spectator) too
  const open = buildSurvey({ ringsOpen: RINGS_OPEN, showAll: true, seaOpen });
  assert.equal(open.levelAt(anchor.q, anchor.r), 3);
  assert.equal(buildSurvey({ ringsOpen: RINGS_OPEN, showAll: true }).levelAt(anchor.q, anchor.r), 0);
});

test('visual only: the world, its bundle and the kernel never import it; the switch; the demo starts it from the lazy chunk', () => {
  for (const f of ['../screens/liveworld.mjs', '../screens/world.mjs', '../demo/src/boot.mjs']) assert.doesNotMatch(src(f), /tilesea/, f);
  assert.ok(TILE_SWITCHES.includes('tilesea'));
  assert.equal(tileSwitchOff('tilesea', '?tilesea=off'), true);
  assert.equal(tileSwitchOff('tilesea', '?tiles=off'), true);
  assert.equal(tileSwitchOff('tilesea', '?tilewater=off'), false);
  let got = null;
  assert.equal(startTileSea({ search: '?tilesea=off', set: x => { got = x; } }), null);
  assert.equal(got, null);
  const s = startTileSea({ search: '', set: x => { got = x; } });
  assert.equal(got, s);
  assert.deepEqual(s.rivers.map(r => r.tile), DEMO_RIVER.map(r => r.tile));
  assert.match(src('../demo/src/pathfx-lazy.mjs'), /export \{ startTileSea \} from '\.\/tilesea-start\.mjs';/);
  const app = src('../demo/src/page-app.mjs');
  assert.match(app, /pathFxChunk\(\)\.then\(\(\{ startTileSea \}\) => startTileSea\(\{ set: setTileSea \}\)/);
  assert.doesNotMatch(app, /import .*tilesea/, 'not in the first-load script');
});

test('the painter\'s hooks: sea provinces from the frame\'s terrain lookup, past-the-edge tiles bare, the river cached, the delta clear, the open sea without a climate', () => {
  const sprites = src('../../permutation-server/web/frontier/map/sprites.mjs'), fmap = src('../../permutation-server/web/frontier/map/fmap.mjs'), app = src('../../permutation-server/web/frontier/app.mjs');
  assert.match(sprites, /export function setTileSea\(sea\) \{ SEA = sea \?\? null; for \(const a of ARTS\) a\.relook\(\); \}/);
  assert.match(sprites, /if \(!SEA\.isSea\(t\.q, t\.r, e\.seaRings\)\) \{ t\.name = 'cloud'; t\.cloud = true; t\.lv = 0; t\.fog = 'unopened'; t\.past = true; \}/);
  assert.match(sprites, /if \(sea \|\| t\.past\) return;/);
  assert.match(sprites, /if \(SEA\) for \(const r of SEA\.rivers\)/);
  assert.match(sprites, /const bare = demoRoads \|\| demoRivers \|\| rivers\.length > 0;/, 'the demo\'s river is not one of the page\'s: the ground keeps its bitmaps');
  assert.match(sprites, /t\.river \|\| t\.delta \|\| t\.relic/);
  assert.match(sprites, /biomeAt: \(q, r\) => \(SEA\?\.offshore\(q, r, ringsOpen\) \? '' : LOOK && !this\.homeLook\(t\) \? LOOK\.of\(q, r, false, false\)\.b : ''\),/, 'the open sea has no land climate, by coordinates alone (verify-pr631 F-4)');
  assert.match(sprites, /if \(e\.fog !== 'unopened' && !e\.sea\) this\.frame\(/, 'no province frame on the sea');
  assert.match(fmap, /const terrainOf = seaNow && kernelTerrain \? Object\.assign\(\(p, q\) => kernelTerrain\(p, q\) \?\? seaNow\.entry\(p, q, ringsOpen\), \{ waited: \(\) => kernelTerrain\.waited\?\.\(\) \?\? 0 \}\) : kernelTerrain;/, 'the store\'s waited() kept');
  assert.match(fmap, /const sea = tileSea\(\)\?\.entry\(pr\.p, pr\.q, ringsOpen\);/);
  assert.match(app, /if \(seaOpen\.length\) input\.seaOpen = seaOpen;/);
  assert.match(app, /deps\.push\(tileSea\(\)\);/);
});

test('the shore dress\'s faster coast test (tile-edges loopTester) answers exactly as inLoops, point for point', async () => {
  const { inLoops, loopTester } = await import('../../permutation-server/web/frontier/map/tileedges.mjs');
  let h = 12345; const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D) >>> 0) / 4294967296);
  // a long ragged coast (hundreds of corners, as a sea's), a lake inside it, a level edge, and points on row lines
  const coast = Array.from({ length: 400 }, (_, i) => { const a = (i / 400) * Math.PI * 2, r = 500 + 60 * Math.sin(i * 0.7) + 30 * rnd(); return [Math.round(r * Math.cos(a)), Math.round(r * Math.sin(a))]; });
  const lake = [[-50, -50], [50, -50], [50, 50], [-50, 50]];
  const loops = [coast, lake], test = loopTester(loops);
  for (let i = 0; i < 4000; i++) {
    const x = (rnd() - 0.5) * 1300, y = i % 10 === 0 ? 16 * Math.round((rnd() - 0.5) * 80) : (rnd() - 0.5) * 1300;
    assert.equal(test(x, y), inLoops(loops, x, y), `${x},${y}`);
  }
  assert.equal(loopTester([])(0, 0), false);
  assert.equal(loopTester(null)(0, 0), false);
  const src2 = src('../../permutation-server/web/frontier/map/tileedges.mjs');
  assert.match(src2, /const onWater = loopTester\(loops\);/);
  assert.match(src2, /if \(onWater\(x, y\)\) continue;/);
});

test('the sea\'s ground is kept as bitmaps in a cache of its OWN (verify-pr631): the land\'s cache is never pushed, no room = tile by tile', () => {
  const sprites = src('../../permutation-server/web/frontier/map/sprites.mjs');
  // a sea province is baked like a land province, after the land's (the land takes the frame's bakes first) ...
  assert.match(sprites, /if \(e\.fog === 'unopened' \|\| !e\.terrain\) continue;/);
  assert.match(sprites, /\.sort\(\(a, b\) => \(a\.sea \? 1 : 0\) - \(b\.sea \? 1 : 0\) \|\| provincePixel\(a\.p, a\.q\)\.y - provincePixel\(b\.p, b\.q\)\.y\)/);
  // ... into the sea's own cache, cut to the box of its sea tiles; one without a bitmap is drawn tile by tile (never a stand-in, never a miss)
  assert.match(sprites, /const cache = e\.sea \? this\.seaCache : this\.groundCache, ck = /);
  assert.match(sprites, /if \(!this\.seaRoom\(Math\.ceil\(\(B\.left \+ B\.right\) \* res\) \* Math\.ceil\(\(B\.top \+ B\.bottom\) \* res\), pass\)\) \{ if \(seaOld\) seaOld\.pass = pass; return seaOld; \}/, 'no room: its old bitmap stands in, or none (tile by tile)');
  assert.match(sprites, /if \(!v && e\.sea\) continue;\n {10}if \(!v\) \{/);
  // a turn of its own: the land's bakes and the frame's time do not starve the sea (the spectator's desktop view); as many as
  // the picture lacks (fix-631: one a frame left 9 of the desktop spectator's 17 sea provinces tile by tile in every picture)
  assert.match(sprites, /let seaBakes = none \? 0 : Infinity, seaAgain = none \? 0 : GROUND_BAKES;/);
  // (fix-631: made at the screen's scale, in a few steps; another step's bitmap stands in while the camera moves)
  assert.match(sprites, /seaStep = SEA_STEPS\.find\(x => x >= seaRatio\) \?\? 1;/);
  assert.match(sprites, /if \(seaOld && \(passing \|\| seaAgain <= 0\)\) \{ seaOld\.pass = pass; return seaOld; \}/);
  assert.match(sprites, /res = \(s\.r \/ RADIUS\) \* \(lo \|\| 1\) \* \(e\.sea \? seaStep : 1\);/, 'the land\'s resolution as before');
  assert.match(sprites, /if \(e\.sea \? seaBakes <= 0 : bakes <= 0 && !\(chartOnly && charts > 0\)\) return null;\n {10}if \(!e\.sea && late\(\)\) return null;/);
  assert.match(sprites, /if \(e\.sea\) \{ seaBakes--; if \(seaOld\) seaAgain--; \} else if \(chartOnly\) charts--; else bakes--;/);
  assert.equal(sprites.split('if (e.sea) { this.seaCache.set(ck, v); this.seaPixels += v.px; }').length, 3, 'both kinds of bitmap (chart, painted) go to the sea\'s cache');
  assert.equal(sprites.split('else { this.groundCache.set(key, v); this.groundPixels += v.px; this.trimGround(pass); }').length, 3, 'the land\'s as before');
  assert.match(sprites, /this\.seaCache\.clear\(\); this\.seaPixels = 0;/, 'a new look drops them too');
  assert.match(sprites, /ck = e\.sea \? `\$\{key\}\|d\$\{list\.filter\(t => t\.delta\)\.map\(t => t\.idx\)\.join\('\.'\)\}~s\$\{seaStep\}` : key;/, 'the key knows the delta (the river\'s province may come into the picture later) and the step');
  assert.match(sprites, /e\.fog !== 'unopened' && !e\.sea\); if \(fe\) bake/, 'the first bitmap of a frame is the land\'s');
  assert.match(sprites, /seaRoom\(px, pass\) \{\n[^\n]*\n    const r = SEA\?\.room\?\.\(this\.seaCache, this\.seaPixels, px, pass, SEA_PIXELS\);\n    if \(!r\) return false;\n    this\.seaPixels = r\.used;\n    return r\.ok;\n  \}/);
  const BUDGET = Number(/export const SEA_PIXELS = ([\d_]+);/.exec(sprites)[1].replaceAll('_', '')), LAND_MAX = Number(/export const GROUND_PIXELS_MAX = ([\d_]+);/.exec(sprites)[1].replaceAll('_', ''));
  assert.ok(BUDGET >= 15_000_000 && BUDGET < LAND_MAX, 'the desktop spectator\'s sea (17 bitmaps, about 14 M px measured) fits; smaller than the land\'s');
  // the cache's rule, run (map/tilesea.mjs `room`): oldest first, never one of the picture being painted or the one before; no room → not ok
  const sea = createTileSea(), cache = new Map();
  let used = 0;
  // (the rule does not depend on the budget: run at 10 M px, the figures below are of that size)
  const RULE = 10_000_000;
  const room = (px, pass) => { const r = sea.room(cache, used, px, pass, RULE); used = r.used; return r.ok; };
  const put = (k, px, pass) => { cache.set(k, { px, pass }); used += px; };
  assert.equal(room(RULE + 1, 5), false, 'larger than the whole cache');
  assert.equal(room(0, 5), false);
  assert.equal(room(1_000_000, 5), true);
  put('old', 4_000_000, 1); put('older-pass', 3_000_000, 2); put('now', 2_500_000, 5);
  assert.equal(room(400_000, 5), true, 'fits as it is');
  assert.equal(cache.size, 3);
  assert.equal(room(3_000_000, 5), true, 'the one used longest ago goes');
  assert.deepEqual([...cache.keys()], ['older-pass', 'now']);
  assert.equal(used, 5_500_000);
  assert.equal(room(RULE - 2_200_000, 5), false, 'the picture being painted keeps its bitmap: no room');
  assert.deepEqual([...cache.keys()], ['now'], '(what was not in use was dropped on the way)');
  assert.equal(room(RULE - 2_200_000, 6), false, 'nor is the picture before it dropped');
  assert.equal(room(RULE - 2_200_000, 7), true, 'two pictures later it may go');
  assert.equal(cache.size, 0);
  assert.equal(used, 0);
});

test('past the sea\'s own edge a sea province is NOT water for the painter\'s terrain lookup (verify-pr631: coasts and tile sides were left out)', () => {
  // (the painter is not imported here: this file stays in the key-free jobs. Its line, and the two answers it joins)
  const sprites = src('../../permutation-server/web/frontier/map/sprites.mjs');
  assert.match(sprites, /const t = terrainOf\?\.\(at\.p, at\.q\);\n[^\n]*\n(?: {4}\/\/[^\n]*\n)+ {4}if \(t\?\.sea && SEA && !SEA\.isSea\(q, r, t\.seaRings\)\) return null;\n {4}return t \? TERRAIN_KEY\[t\.names\?\.\[t\.terrain\[at\.idx\]\]\] \?\? null : null;/);
  const sea = createTileSea();
  let water = 0, bare = 0;
  for (const { p, q } of ringProvinces(RINGS_OPEN)) {
    const e = sea.entry(p, q, RINGS_OPEN);
    assert.equal(e.sea, true);
    assert.equal(e.seaRings, RINGS_OPEN, 'the stand-in says which world it is of');
    for (let i = 0; i < PROVINCE_TILES; i++) {
      const h = tileHex(p, q, i);
      assert.equal(e.names[e.terrain[i]], 'Water', 'the stand-in alone says water for every tile');
      if (sea.isSea(h.q, h.r, e.seaRings)) water++; else bare++;   // (what the lookup's guard asks)
    }
  }
  assert.equal(water, seaTiles().length);
  assert.ok(bare > water, 'most of ring 3 is bare paper: without the guard all of it read as water');
});

// fix-631 (verify-pr631's frame cost): the painter keeps its model while its entries' fields are the same objects — the
// stand-in entry of a sea province is ONE object (a fresh `sites: []` each frame rebuilt the whole picture's model in every
// frame with sea in it); the open sea is computed once; a quarter of it carries the moving effects
test('fix-631: one stand-in entry per sea province (same object every call); offshore and still computed once, as the rule says', () => {
  const sea = createTileSea();
  const provs = sea.provinces(RINGS_OPEN);
  assert.ok(provs.length >= 10);
  const sites = new Set();
  for (const k of provs) {
    const [p, q] = k.split(',').map(Number), e = sea.entry(p, q, RINGS_OPEN);
    assert.equal(sea.entry(p, q, RINGS_OPEN), e, `${k}: the same object`);
    assert.ok(Object.isFrozen(e) && Object.isFrozen(e.sites) && e.sites.length === 0);
    sites.add(e.sites); sites.add(e.terrain); sites.add(e.names);
  }
  assert.equal(sites.size, 3, 'terrain, sites and names are shared by every sea province');
  assert.equal(sea.entry(0, 0, RINGS_OPEN), null);
  let off = 0, still = 0, n = 0;
  for (const { p, q } of ringProvinces(RINGS_OPEN)) for (let i = 0; i < PROVINCE_TILES; i++) {
    const h = tileHex(p, q, i), isSea = sea.isSea(h.q, h.r, RINGS_OPEN);
    if (isSea) n++;
    const want = isSea && landDistance(h.q, h.r, RINGS_OPEN, 2) >= 2;
    assert.equal(sea.offshore(h.q, h.r, RINGS_OPEN), want, `offshore (${h.q},${h.r})`);
    const st = want && tileHash(h.q, h.r, TILESEA_SALT.fx) / 4294967296 >= SEA_FX_SHARE;
    assert.equal(sea.still(h.q, h.r, RINGS_OPEN), st, `still (${h.q},${h.r})`);
    if (want) off++; if (st) still++;
  }
  assert.equal(TILESEA_SALT.fx, 701);
  assert.ok(off > 150 && n > off, `offshore ${off} of ${n}`);
  assert.ok(still > off * 0.6 && still < off * 0.9, `about ${Math.round((1 - SEA_FX_SHARE) * 100)} % of the open sea lies still (${still} of ${off})`);
  const sprites = src('../../permutation-server/web/frontier/map/sprites.mjs');
  assert.match(sprites, /else if \(SEA\.offshore\(t\.q, t\.r, e\.seaRings\)\) \{ t\.offshore = true; if \(SEA\.still\?\.\(t\.q, t\.r, e\.seaRings\)\) t\.fxStill = true; \}/, 'the painter marks the still sea');
});
