// tiles-all (2026-12-08): the tile drafts combined — #608 tile-art, #609 tile-props, #607 tile-edges, #610 tile-paths.
// Pins what the integration itself decides (each part keeps its own test file):
//   1. ONE switch list (map/tileswitch.mjs): ?tileart / ?tileprops (?props) / ?edges / ?pathvariety / ?tilefx / ?tileweather, ?tiles=off = all;
//   2. the props follow tile-art's biome, and stay off a biome's grassland (tile-art bakes its large pieces there);
//   3. tile-edges' bleed reads tile-art's ground choice: edgeOpts.imageAt calls groundImage(t).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TILE_SWITCHES, tileSwitchOff } from '../../permutation-server/web/frontier/map/tileswitch.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const SPRITES = '../../permutation-server/web/frontier/map/sprites.mjs';

test('one switch list: each name, its alias, `0` as off, and ?tiles=off for all', () => {
  assert.deepEqual([...TILE_SWITCHES], ['tileart', 'tileprops', 'edges', 'pathvariety', 'tilefx', 'tilefields', 'tilewater', 'tilesea', 'tileweather', 'bigbld']);   // (tile-fields-biome, tile-water and tile-weather each added its own; demo-sea the sea and river; multitile-bld the big buildings, on by default since Q-MTB-5 (b))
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
  assert.match(s, /const lb = LOOK \? LOOK\.of\(t\.q, t\.r, false, this\.homeLook\(t\)\)\.b : '';/);
  assert.match(s, /if \(lb && !tpBiome && t\.name === 'grassland'\) \{ t\.tp = null; continue; \}/);
  assert.match(s, /tpBiome\?\.\(t\.q, t\.r\) \?\? \(lb \|\| 'temperate'\)\);/);
  // the look's own ground (with its low props painted in) still keeps the first art's tufts away, the flat props stay
  assert.match(s, /if \(lowProp\(t\) && !lk\?\.own && !waterOf\(t\)\?\.sprite\) \{[^\n]*\n\s*if \(t\.tp\?\.flat\.length && tpShown\(t\)\) for \(const it of t\.tp\.flat\) tpDraw\(it, t, true\);/);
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
  assert.match(s, /\$\{EDGES \? '\+e' : ''\}\|[^\n]*\|\$\{tpNow\.version\}\|\$\{this\.homeProv === `\$\{e\.p\},\$\{e\.q\}` \? 'h' : this\.homeNearSig\?\.get\(`\$\{e\.p\},\$\{e\.q\}`\) \?\? ''\}`;/);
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
  assert.match(s, /if \(t\.cloud \|\| t\.site !== undefined \|\| t\.road \|\| t\.river \|\| t\.delta \|\| t\.relic \|\| t\.waystone \|\| t\.path \|\| t\.camp\) continue;/);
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
  assert.match(look, /const half = kind !== 'ground' && !grading && w >= 16 && h >= 16;/);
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


// ------------------------------------------------------------------ round 2 (owner 2026-12-08 22:11, tile-fx, tile-art-3)
test('Q-VPR608-2 (b): the mist ground is grey-teal and keeps dE76 >= 15 from every nation colour (normal, protanopia, deuteranopia)', async () => {
  const { PALETTE, gradePixel } = await import('../../permutation-server/web/frontier/map/tilelook.mjs');
  // (the same Machado 2009 matrices and CIELAB dE76 as tile-art-3's cbcheck.py; nation colours: palette.mjs FILL / DARK / LAND)
  const SIM = { normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]], deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]] };
  const lin = c => c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const mul = (M, v) => M.map(r => Math.min(1, Math.max(0, r[0] * v[0] + r[1] * v[1] + r[2] * v[2])));
  const lab = v => { const X = [0.4124564, 0.3575761, 0.1804375], Y = [0.2126729, 0.7151522, 0.0721750], Z = [0.0193339, 0.1191920, 0.9503041]; const d = (A, w) => (A[0] * v[0] + A[1] * v[1] + A[2] * v[2]) / w; const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); const fx = f(d(X, 0.95047)), fy = f(d(Y, 1)), fz = f(d(Z, 1.08883)); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]; };
  const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const de = (a, b, sim) => { const A = lab(mul(SIM[sim], lin(a))), B = lab(mul(SIM[sim], lin(b))); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
  const NATIONS = ['#cc303b', '#31bedb', '#eac21b', '#a34cd8', '#edeee7', '#f19232', '#81242c', '#237489', '#8c721c', '#69338c', '#5f6a68', '#9c581f', '#58727e'];
  let worst = Infinity;
  // the palette's ground ramp (the first art recoloured), and the own sprites' purples as gradePixel regrades them (dark to light)
  const graded = ['#1e1a38', '#2e254e', '#3a3d70', '#40306a', '#565a98', '#5a4a8a', '#665aa2', '#7c7ec0', '#9080c8'].map(h => gradePixel(...hx(h), 'mist', 'mistgrade').map(Math.round));
  for (const g of [...PALETTE.mist.ground, ...graded]) for (const n of NATIONS) for (const sim of Object.keys(SIM)) worst = Math.min(worst, de(g, hx(n), sim));
  assert.ok(worst >= 15, `worst dE ${worst.toFixed(1)}`);
  // grey-teal: hue between green-cyan and cyan, low saturation (not purple, not jade)
  for (const [r, g, b] of PALETTE.mist.ground) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); assert.ok(g >= r && Math.abs(g - b) < 12 && (mx - mn) / mx < 0.3, `grey-teal ${[r, g, b]}`); }
});

test('the own sprites are regraded once: mist purple → grey-teal, lava −30 % brightness, nothing else touched', async () => {
  const { gradePixel, LAVA_DIM } = await import('../../permutation-server/web/frontier/map/tilelook.mjs');
  const purple = gradePixel(0x56, 0x5a, 0x98, 'mist', 'mistgrade');
  assert.ok(purple[1] > purple[0] && Math.abs(purple[1] - purple[2]) < 14, `purple → teal (${purple.map(Math.round)})`);
  assert.deepEqual(gradePixel(110, 150, 70, 'mist', 'mistgrade'), [110, 150, 70], 'a green leaf on mist land stays');
  assert.equal(LAVA_DIM, 0.7);
  assert.deepEqual(gradePixel(250, 120, 30, 'ash', 'lavagrade').map(Math.round), [175, 84, 21], 'bright lava × 0.7');
  assert.deepEqual(gradePixel(74, 69, 65, 'ash', 'lavagrade'), [74, 69, 65], 'the ash ground stays');
  const look = src('../../permutation-server/web/frontier/map/tilelook.mjs');
  assert.match(look, /if \(own\) return lk\.b === 'mist' \? tint\(own, 'mist', 'mistgrade'\) : lk\.b === 'ash' \? tint\(own, 'ash', 'lavagrade'\) : own;/);
  // tile-fx's lava glow is dimmed the same, its mist banks are grey-teal
  const fx = src('../../permutation-server/web/frontier/map/tilefx.mjs');
  assert.match(fx, /lava: radial\(\[\[0, 'rgba\(255,170,60,0\.665\)'\], \[0\.35, 'rgba\(255,96,24,0\.385\)'\]/);
  assert.match(fx, /mist: radial\(\[\[0, 'rgba\(226,240,236,0\.85\)'\]/);
});

test('Q-VPR608-1 (b): the viewer\'s home province always wears the temperate look (ground, props\' biome, bitmap key)', async () => {
  const { createTileLook, biomeAt } = await import('../../permutation-server/web/frontier/map/tilelook.mjs');
  const look = createTileLook();
  let n = 0;
  for (let q = -40; q <= 40; q++) for (let r = -40; r <= 40; r++) if (biomeAt(q, r) !== 'temperate') { n++; assert.equal(look.of(q, r, false, true).b, ''); assert.notEqual(look.of(q, r).b, ''); }
  assert.ok(n > 1000);
  const s = src(SPRITES);
  assert.match(s, /this\.homeProv = survey && !survey\.showAll && Number\.isInteger\(survey\.home\?\.p\) && Number\.isInteger\(survey\.home\?\.q\) \? `\$\{survey\.home\.p\},\$\{survey\.home\.q\}` : null;/);
  assert.match(s, /t\.lk \?\?= LOOK\.of\(t\.q, t\.r, coastOf\(t\), this\.homeLook\(t\)\)/);
  assert.match(s, /homeLook\(t\) \{ return this\.homeProv === `\$\{t\.p\},\$\{t\.pq\}` \|\| /);
});

test('Q-VPR613-1 (b): every tile within 2 tiles of one of the viewer\'s own villages wears the temperate look, in whatever province (ground, props\' biome, bitmap key)', async () => {
  const { createTileLook, biomeAt, HOME_REACH } = await import('../../permutation-server/web/frontier/map/tilelook.mjs');
  const { tileHex, locate } = await import('../../permutation-server/web/frontier/fgeo.mjs');
  assert.equal(HOME_REACH, 2);
  const look = createTileLook(), dist = (a, b) => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));
  // the rule, by coordinates alone: 19 tiles round each village, none further; no village, no tile
  const homes = [{ q: 3, r: -7 }, { q: 20, r: 11 }];
  let inside = 0;
  for (let q = -10; q <= 30; q++) for (let r = -20; r <= 20; r++) {
    const want = homes.some(h => dist(h, { q, r }) <= 2);
    assert.equal(look.near(q, r, homes), want, `${q},${r}`);
    if (want) inside++;
    assert.equal(look.near(q, r, []), false);
  }
  assert.equal(inside, 38);
  // the newcomer's first screen on the fixed demo map (verify-pr613: Moby, province -1,2 tile 3): the village stands on
  // the edge of its province, tiles of other provinces within 2 are not temperate by climate, and now all are drawn so
  const moby = tileHex(-1, 2, 3);
  let foreign = 0, strange = 0;
  for (let dq = -2; dq <= 2; dq++) for (let dr = -2; dr <= 2; dr++) {
    const t = { q: moby.q + dq, r: moby.r + dr };
    if (dist(moby, t) > 2) continue;
    const at = locate(t.q, t.r);
    if (at.p === -1 && at.q === 2) continue;
    foreign++;
    if (biomeAt(t.q, t.r) !== 'temperate') strange++;
    assert.equal(look.of(t.q, t.r, false, look.near(t.q, t.r, [moby])).b, '', `${t.q},${t.r}`);
  }
  assert.ok(foreign >= 3 && strange >= 1, `tiles of another province within 2 of Moby: ${foreign}, not temperate by climate: ${strange}`);
  // three tiles away the climate shows again
  let far = 0;
  for (let q = -60; q <= 60; q++) for (let r = -60; r <= 60; r++) if (dist(moby, { q, r }) === 3 && biomeAt(q, r) !== 'temperate') { far++; assert.notEqual(look.of(q, r, false, look.near(q, r, [moby])).b, ''); }
  assert.ok(far >= 1);
  // the painter: the villages are the survey's own (none for the spectator), every reader of a tile's look asks homeLook,
  // and a province outside the home one keys its ground bitmap by which of its tiles are near
  const s = src(SPRITES);
  assert.match(s, /homeLook\(t\) \{ return this\.homeProv === `\$\{t\.p\},\$\{t\.pq\}` \|\| \(!!LOOK && this\.homeNear\?\.length > 0 && LOOK\.near\(t\.q, t\.r, this\.homeNear\)\); \}/);
  assert.match(s, /this\.homeNear = survey && !survey\.showAll \? \(survey\.villages \?\? \[\]\)\.filter\(v => Number\.isInteger\(v\?\.p\) && Number\.isInteger\(v\?\.q\) && Number\.isInteger\(v\?\.tile\)\)\.map\(v => tileHex\(v\.p, v\.q, v\.tile\)\) : \[\];/);
  assert.match(s, /for \(const t of tiles\) if \(!t\.cloud && this\.homeProv !== t\.pk && LOOK\.near\(t\.q, t\.r, this\.homeNear\)\) /);
  assert.equal(s.split('this.homeProv === `${t.p},${t.pq}`').length, 2, 'the province test is homeLook\'s alone');
  assert.doesNotMatch(src('../../permutation-server/web/frontier/map/tilelook.mjs'), /season/i);
});

test('tile-art-3 #621: coast grounds for every coast kind on disk, and its 17 props in the roster and the sets (with #625: the five biome field pairs, no temperate pair; jade mist NOT used)', async () => {
  const { readdirSync } = await import('node:fs');
  const { PICTURES } = await import('../../permutation-server/web/frontier/map/tilelook.mjs');
  const { TILE_PROPS, TILE_PROP_MIX, TILE_PROP_BIOME, TILE_PROP_COAST } = await import('../../permutation-server/web/frontier/map/tileprops-scatter.mjs');
  const looks = new Set(readdirSync(new URL('../../permutation-server/web/frontier/art/looks/@1x/', import.meta.url)));
  for (const [k, n] of Object.entries(PICTURES.coast)) for (let v = 1; v <= n; v++) assert.ok(looks.has(`coast_${k}_${v}.webp`), `coast_${k}_${v}`);
  const props = new Set(readdirSync(new URL('../../permutation-server/web/frontier/art/tileprops/@1x/', import.meta.url)));
  const NEW = ['lighthouse_ruin', 'tidepools', 'seaarch', 'mammoth', 'icecave', 'basalt', 'embertree', 'giantlily', 'sunkenshrine', 'mangrove', 'millruin', 'greatoak', 'henge', 'dolmen', 'mesa', 'crystal_silver', 'moonpool'];
  const used = new Set([...Object.values(TILE_PROP_MIX), ...Object.values(TILE_PROP_BIOME), ...Object.values(TILE_PROP_COAST).map(c => ({ landmarks: c }))].flatMap(m => [...Object.keys(m.landmarks ?? {}), ...Object.keys(m.trees ?? {})]));
  for (const id of NEW) { assert.ok(TILE_PROPS[id] && props.has(`${id}.webp`), id); assert.ok(used.has(id) || id === 'giantlily', `${id} is placed somewhere`); }
  // (tile-fields-biome #625, Q-VPR608-3 (b) on top of tiles-all: the five biomes' field sets come in; the temperate pair
  //  stays out — temperate fields keep the code-drawn picture (Q-VPR608-3 (a) / Q-TA3-2))
  const fields = readdirSync(new URL('../../permutation-server/web/frontier/art/fields/@1x/', import.meta.url)).sort();
  assert.deepEqual(fields, ['ash', 'mist', 'sand', 'snow', 'swamp'].flatMap(b => [1, 2].map(v => `field_${b}_${v}.webp`)), 'biome field sets only, no temperate pair');
  assert.ok(!existsSyncAny('../../permutation-server/web/frontier/art/looks3-mist'), 'the jade mist stays out (owner chose grey-teal)');
  // (fix-625: the mist FIELD art is jade as it came from #621, so it is never drawn as it is — regraded grey-teal)
  const tf = src('../../permutation-server/web/frontier/map/tilefields.mjs');
  assert.match(tf, /^ {6}draw\(gradeField\(img, biome\), u\.t\);$/m, 'fields are drawn through the grade');
  assert.doesNotMatch(tf, /^ {6}draw\(img, u\.t\);$/m, 'not the sprite as it came');
  const { fieldPixel } = await import('../../permutation-server/web/frontier/map/tilefields.mjs');
  const jade = fieldPixel(0x5f, 0xc8, 0x9a, 'mist').map(Math.round);
  assert.ok(Math.abs(jade[1] - jade[2]) <= 12 && (jade[1] - jade[0]) / jade[1] < 0.4, `jade → grey-teal (${jade})`);
  const scatter = src('../../permutation-server/web/frontier/map/tileprops-scatter.mjs');
  assert.match(scatter, /id = land >= 3 \? \(biome === 'swamp' \? 'giantlily' : 'lilies'\)/, 'giant lilies on swamp water');
});
function existsSyncAny(rel) { try { readFileSync(new URL(rel, import.meta.url)); return true; } catch (e) { return e.code === 'EISDIR'; } }
