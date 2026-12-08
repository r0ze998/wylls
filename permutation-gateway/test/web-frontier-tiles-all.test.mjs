// tiles-all (2026-12-08): the tile drafts combined — #608 tile-art, #609 tile-props, #607 tile-edges, #610 tile-paths.
// Pins what the integration itself decides (each part keeps its own test file):
//   1. ONE switch list (map/tileswitch.mjs): ?tileart / ?tileprops (?props) / ?edges / ?pathvariety / ?tilefx, ?tiles=off = all;
//   2. the props follow tile-art's biome, and stay off a biome's grassland (tile-art bakes its large pieces there);
//   3. tile-edges' bleed reads tile-art's ground choice: edgeOpts.imageAt calls groundImage(t).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TILE_SWITCHES, tileSwitchOff } from '../../permutation-server/web/frontier/map/tileswitch.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const SPRITES = '../../permutation-server/web/frontier/map/sprites.mjs';

test('one switch list: each name, its alias, `0` as off, and ?tiles=off for all', () => {
  assert.deepEqual([...TILE_SWITCHES], ['tileart', 'tileprops', 'edges', 'pathvariety', 'tilefx']);
  for (const n of TILE_SWITCHES) {
    assert.equal(tileSwitchOff(n, ''), false, `${n} on by default`);
    assert.equal(tileSwitchOff(n, `?${n}=off`), true, `?${n}=off`);
    assert.equal(tileSwitchOff(n, `?lang=en&${n}=0`), true, `?${n}=0`);
    assert.equal(tileSwitchOff(n, `?${n}=on`), false);
    assert.equal(tileSwitchOff(n, '?tiles=off'), true, `?tiles=off turns ${n} off`);
  }
  assert.equal(tileSwitchOff('tileprops', '?props=off'), true, '?props=off is the props switch too');
  assert.equal(tileSwitchOff('tileart', '?props=off'), false, 'an alias turns only its own switch off');
  assert.equal(tileSwitchOff('edges', '?tileart=off'), false, 'one switch does not turn another off');
  assert.doesNotMatch(src('../../permutation-server/web/frontier/map/tileswitch.mjs'), /^\s*import\s/m, 'the list imports nothing');
});

test('every tile part reads its switch through the list (no second parser)', () => {
  assert.match(src('../demo/src/tilelook-start.mjs'), /tileSwitchOff\('tileart', search\)/);
  assert.match(src('../demo/src/tileprops-hud.mjs'), /if \(tileSwitchOff\('tileprops'\)\) return \(\) => \{\};/);
  assert.match(src('../demo/src/page-app.mjs'), /^const tilePropsOff = tileSwitchOff\('tileprops'\);$/m);
  assert.match(src('../demo/src/page-app.mjs'), /^const tileFxOff = tileSwitchOff\('tilefx'\);/m, 'tile-fx reads ?tilefx through the list');
  for (const f of ['../demo/src/tilelook-start.mjs', '../demo/src/tileprops-hud.mjs', '../demo/src/page-app.mjs'])
    assert.doesNotMatch(src(f), /get\('(?:tileart|tileprops|pathvariety|tilefx)'\)/, `${f}: no own reading of a tile switch`);
});

test('props on biome land: the biome is tile-art\'s, and a biome\'s grassland carries no prop over the baked pieces', () => {
  const s = src(SPRITES);
  assert.match(s, /const lb = LOOK \? LOOK\.of\(t\.q, t\.r\)\.b : '';/);
  assert.match(s, /if \(lb && !tpBiome && t\.name === 'grassland'\) \{ t\.tp = null; continue; \}/);
  assert.match(s, /tpBiome\?\.\(t\.q, t\.r\) \?\? \(lb \|\| 'temperate'\)\);/);
  // the look's own ground (with its low props painted in) still keeps the first art's tufts away, the flat props stay
  assert.match(s, /if \(lowProp\(t\) && !lk\?\.own\) \{[^\n]*\n\s*if \(t\.tp\?\.flat\.length && tpShown\(t\)\) for \(const it of t\.tp\.flat\) tpDraw\(it, t, true\);/);
});

test('tile-edges: the bleed lays tile-art\'s ground (piece-free on a biome), its switch is in the list, its key next to the props\'', () => {
  const s = src(SPRITES);
  assert.match(s, /imageAt: \(q, r\) => \{ const t = byHex\.get\(keyOf\(q, r\)\); if \(!t \|\| t\.river \|\| t\.cloud \|\| !FLAT\[t\.name\]\) return null; return edgeGround\(t\); \}/);
  // verify-pr607: a biome's own sprite carries baked pieces (lava pools, palms): the bleed lays the first art in its colours
  assert.match(s, /const edgeGround = \(t\) => \{\n[^\n]*\n\s*const lk = lookOf\(t\);\n\s*if \(!lk\?\.b && !lk\?\.coast\) return groundImage\(t\);\n[^\n]*\n\s*return !first \? null : lk\.b \? LOOK\.tint\(first, lk\.b, 'ground'\) : first;/);
  assert.match(s, /inkAt: \(q, r\) => \{ const t = byHex\.get\(keyOf\(q, r\)\), b = t \? lookOf\(t\)\?\.b : ''; return b \? \(EDGE_INK\[b\] \?\?= \(rgb\) => LOOK\.ink\(rgb, b, 'tree'\)\) : null; \}/);
  assert.ok(s.indexOf('const groundImage = (t) =>') < s.indexOf('const edgeGround = (t) =>') && s.indexOf('const edgeGround = (t) =>') < s.indexOf('const edgeOpts = EDGES ?'), 'defined before edgeOpts reads them');
  assert.match(s, /^const EDGES_OFF = tileSwitchOff\('edges'\) \|\| !SHORES_DRAWN;/m);
  assert.match(s, /^import \{ tileSwitchOff \} from '\.\/tileswitch\.mjs';$/m);
  // the ground bitmap's key: edges (+e) and the props' version both make a province's bitmap again
  assert.match(s, /\$\{EDGES \? '\+e' : ''\}\|[^\n]*\|\$\{tpNow\.version\}`;/);
});

test('tile-edges on biome land: the fringe and the reeds wear the colour map inkAt gives (verify-pr607 (c)), none of the fixed greens', async () => {
  const { paintFringe, paintShoreDress, FRINGE_INK } = await import('../../permutation-server/web/frontier/map/tileedges.mjs');
  const { project } = await import('../../permutation-server/web/map.mjs');
  const { createTileLook } = await import('../../permutation-server/web/frontier/map/tilelook.mjs');
  const rec = () => { const fills = []; const grad = { addColorStop() {} }; return { fills, g: new Proxy({ globalAlpha: 1 }, { get(o, k) { if (k in o) return o[k]; if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => grad; return () => {}; }, set(o, k, v) { if (k === 'fillStyle' || k === 'strokeStyle') fills.push(String(v)); o[k] = v; return true; } }) }; };
  const tile = (q, r, name) => { const c = project(q, r); return { q, r, name, x: c.x, y: c.y }; };
  const grass = tile(0, 0, 'grassland'), wood = tile(1, 0, 'forest'), list = [grass, wood], by = new Map(list.map(t => [`${t.q},${t.r}`, t]));
  const opts = { nameAt: (q, r) => by.get(`${q},${r}`)?.name ?? null, tileAt: (q, r) => by.get(`${q},${r}`) ?? null };
  const plain = rec(); assert.ok(paintFringe(plain.g, list, opts) > 0);
  const leaf = FRINGE_INK.leaf.map(c => `rgba(${c.join(',')},`);
  assert.ok(plain.fills.some(f => leaf.some(l => f.startsWith(l))), 'temperate: the fixed leaf greens');
  const tinted = rec(); paintFringe(tinted.g, list, { ...opts, inkAt: () => () => [200, 90, 40] });
  assert.ok(!tinted.fills.some(f => leaf.some(l => f.startsWith(l))), 'biome: no fixed leaf green left');
  assert.ok(tinted.fills.some(f => f.startsWith('rgba(200,90,40,')), 'biome: the colour map\'s colour');
  const lake = tile(0, 0, 'water'), lc = project(0, 0);
  const loop = Array.from({ length: 48 }, (_, i) => { const a = i / 48 * Math.PI * 2; return [lc.x + Math.cos(a) * 30, lc.y + Math.sin(a) * 18]; });
  const ring = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]].map(([q, r]) => tile(q, r, 'grassland'));
  const shore = rec(); paintShoreDress(shore.g, [lake, ...ring], [loop], { inkAt: () => () => [10, 20, 30] });
  assert.ok(shore.fills.some(f => f.startsWith('rgba(10,20,30,')) && !shore.fills.some(f => f.startsWith('rgba(96,118,58,')), 'reeds take the colour map');
  // tile-art's ink: an ash biome turns a leaf green away from green; temperate land gets no map (inkAt null)
  const ash = createTileLook().ink([101, 138, 61], 'ash', 'tree');
  assert.ok(!(ash[1] > ash[0] + 12 && ash[1] > ash[2] + 12), `ash ink is not green (${ash})`);
});

test('tile-paths: the variations\' switch is in the list; a path building\'s tile carries no prop (they never overlap)', () => {
  const hud = src('../demo/src/pathtiles-hud.mjs');
  assert.match(hud, /const varietyOff = tileSwitchOff\('pathvariety'\);/);
  assert.doesNotMatch(hud, /get\('pathvariety'\)/);
  // the variations are path art (t.path, set in the model from the 'variety' layer); the props' pass skips any t.path
  const s = src(SPRITES);
  assert.match(s, /if \(t\.cloud \|\| t\.site !== undefined \|\| t\.road \|\| t\.river \|\| t\.relic \|\| t\.waystone \|\| t\.path \|\| t\.camp\) continue;/);
  assert.ok(s.indexOf('pathTilesNow().version') < s.indexOf('tilePropsNow().version'), 'the model is re-read when the path layers change, so the props move off a new path tile');
});

test('verify-pr609 / verify-pr608 must-fix items applied in the integration', () => {
  const s = src(SPRITES);
  // D-verify-pr609-4: nothing of the props stands on the six tiles round the viewer's own village (plates.mjs HERO)
  assert.match(s, /for \(const u of tiles\) if \(u\.hero\) for \(const \[dq, dr\] of EDGE_DIRS\) \{ const e = byHex\.get\(keyOf\(u\.q \+ dq, u\.r \+ dr\)\); if \(e\) tpHosts\.add\(`\$\{e\.p\},\$\{e\.pq\},\$\{e\.idx\}`\); \}/);
  assert.match(s, /if \(t\.tp\?\.tall\.length && tpShown\(t\) && tpFree\(t\)\) for \(const it of t\.tp\.tall\) tpDraw\(it, t, false\);/, 'standing props pass the host / ring / pin gate');
  assert.match(s, /mark = tp\?\.clear && tp\.tall\[0\] && tpFree\(t\) \? tp\.tall\[0\] : null/, 'a wood\'s landmark too');
  // D-verify-pr609-1: a tapped tile (no kind) hides its props
  assert.match(src('../demo/src/tileprops-hud.mjs'), /selected: \(\) => \(Number\.isInteger\(FS\?\.selected\?\.idx\) && FS\.selected\.kind !== 'province' \? FS\.selected : null\)/);
  // verify-pr608: a tree's / mountain's recolour is kept at half size a side (spectator draw time), drawn into the same box
  const look = src('../../permutation-server/web/frontier/map/tilelook.mjs');
  assert.match(look, /const half = kind !== 'ground' && w >= 16 && h >= 16;/);
  assert.match(s, /const draw = \(img, t\) => g\.drawImage\(img, t\.x - s\.ax \* k, t\.y - s\.ay \* k \+ TOP_LIFT, s\.w \* k, s\.h \* k\);/, 'a sprite is drawn into its box, whatever its own size');
});

test('every module that reads a tile switch imports the list (a missing import is a ReferenceError only in the browser)', () => {
  const files = ['../demo/src/tilelook-start.mjs', '../demo/src/tileprops-hud.mjs', '../demo/src/pathtiles-hud.mjs', '../demo/src/page-app.mjs', SPRITES];
  for (const f of files) {
    const s = src(f);
    if (!/\btileSwitchOff\(/.test(s)) continue;
    assert.match(s, /^import \{ tileSwitchOff \} from '[./]*(?:\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/map\/|\.\/)tileswitch\.mjs';$/m, `${f} calls tileSwitchOff without importing it`);
  }
});

test('the starters run with every switch on and with ?tiles=off (no throw), and stop', async () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'location');
  const { startPathTiles } = await import('../demo/src/pathtiles-hud.mjs');
  const { startTileProps } = await import('../demo/src/tileprops-hud.mjs');
  const { startTileLook } = await import('../demo/src/tilelook-start.mjs');
  const stops = [];
  try {
    for (const search of ['', '?tiles=off']) {
      Object.defineProperty(globalThis, 'location', { value: { search }, configurable: true });
      stops.push(startPathTiles({ every: 1 << 30 }));
      stops.push(startTileProps({ every: 1 << 30 }));
      const got = [];
      startTileLook({ search, set: l => got.push(l) });
      assert.equal(got.length, search ? 0 : 1, `tile-art with "${search}"`);
    }
    for (const s of stops) assert.equal(typeof s, 'function');
  } finally {
    for (const s of stops) try { s(); } catch { /* stopped */ }
    if (had) Object.defineProperty(globalThis, 'location', had); else delete globalThis.location;
  }
});

test('tile-props has a set for every tile-art biome (swamp included: D-verify-pr609-3), made of sprites in the roster', async () => {
  const { BIOMES, biomeAt } = await import('../../permutation-server/web/frontier/map/tilelook.mjs');
  const { TILE_BIOMES, TILE_PROP_BIOME, TILE_PROPS, tilePropsFor } = await import('../../permutation-server/web/frontier/map/tileprops-scatter.mjs');
  for (const b of BIOMES) {
    assert.ok(TILE_BIOMES.includes(b), `${b} in TILE_BIOMES`);
    const set = TILE_PROP_BIOME[b];
    assert.ok(set, `${b} has a set`);
    for (const id of [...Object.keys(set.landmarks), ...Object.keys(set.trees), ...Object.keys(set.meadows), ...set.wood.filter(Boolean)]) assert.ok(TILE_PROPS[id], `${b}: ${id} is a sprite of the roster`);
  }
  // swamp land gets swamp props, never a cactus or a snowy fir
  const swampOnly = new Set([...Object.keys(TILE_PROP_BIOME.swamp.landmarks), ...Object.keys(TILE_PROP_BIOME.swamp.trees), ...Object.keys(TILE_PROP_BIOME.swamp.meadows)]);
  let seen = 0;
  for (let q = -60; q <= 60 && seen < 40; q++) for (let r = -60; r <= 60 && seen < 40; r++) {
    if (biomeAt(q, r) !== 'swamp') continue;
    const tp = tilePropsFor(q, r, 'plains', () => 'plains', 'swamp');
    for (const it of [...(tp?.flat ?? []), ...(tp?.tall ?? [])]) { assert.ok(!['cactus', 'palms', 'snowpines', 'icespires'].includes(it.id), `${it.id} on swamp`); if (swampOnly.has(it.id)) seen++; }
  }
  assert.ok(seen > 0, 'some swamp props stand on swamp land');
});
