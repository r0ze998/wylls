// tile-props (owner r0ze 2026-12-08 16:13 「タイルに乗っかるのもバリエーションあってもいいね」, 18:30 "big, bold, not samey"):
// on-tile props — web/frontier/map/tileprops.mjs (the painter's hook), map/tileprops-scatter.mjs (which tile carries
// what), drawn by map/sprites.mjs from art/tileprops/<size>/<id>.webp (Blender, docs/frontier/art/tileprops/_src),
// started in the walletless demo by demo/src/tileprops-hud.mjs from the lazy chunk. DECORATION ONLY.
// Held here: every prop has its three sprites; the picture is the same every time (no clock, no random, no import: the
// scatter cannot read a rule or the world); no two landmarks touch; every terrain shows several kinds and stays mostly
// open; a wood has several species; the painter draws nothing without a picker (every other page as before), flat
// props with the ground and standing ones with the props, none on a site, under a host, a pin, the selection, the
// viewer's own village's neighbours, or on land that is not surveyed; the demo loads all of it lazily.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { PROVINCE_TILES, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { setTileProps, setTilePropsBiome, setTilePropsBlocked, tilePropsNow } from '../../permutation-server/web/frontier/map/tileprops.mjs';
import { TILE_BIOMES, TILE_PROPS, TILE_PROP_BIOME, TILE_PROP_MIX, TILE_PROP_SALT, WOOD_ACCENTS, WOOD_SCALE, landmarkSpot, tilePropsFor, tileHash, woodSpecies } from '../../permutation-server/web/frontier/map/tileprops-scatter.mjs';
import { buildSurvey } from '../../permutation-server/web/frontier/map/survey.mjs';

const art = new URL('../../permutation-server/web/frontier/art/tileprops/', import.meta.url);
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const DIRS = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]];
const span = 40;
const each = fn => { for (let q = -span; q < span; q++) for (let r = -span; r < span; r++) fn(q, r); };

test('every prop has its sprite at @0.5x, @1x and @2x; nothing else is in the folder; the family is small', () => {
  let bytes = 0;
  const ids = Object.keys(TILE_PROPS);
  for (const size of ['@0.5x', '@1x', '@2x']) {
    for (const id of ids) {
      const f = new URL(`${size}/${id}.webp`, art);
      assert.ok(existsSync(f), `${size}/${id}.webp`);
      const b = readFileSync(f);
      assert.equal(b.subarray(0, 4).toString(), 'RIFF'); assert.equal(b.subarray(8, 12).toString(), 'WEBP');
      bytes += statSync(f).size;
    }
    assert.deepEqual(readdirSync(new URL(`${size}/`, art)).sort(), ids.map(id => `${id}.webp`).sort(), `${size}: only the roster's sprites`);
  }
  assert.equal(ids.length, 76, '(tile-variety-6: + 3 crystal outcrops, flat — emerald, rose, smoky quartz — and 3 exploration marks: cairn, menhir, stakes) (tiles-all: + 17 of tile-art-3 #621: lighthouse ruin, tide pools, sea arch, mammoth, ice cave, basalt, ember tree, giant lily, sunken shrine, mangrove, mill ruin, great oak, henge, dolmen, mesa, silver crystal, moon pool) 36 of the first set (8 trees, 3 crystals, 3 ruins, monolith, stone ring, fountain, vent, camp fire, camp, den, boulders, crag, mushrooms, berries, 5 of the biomes, 4 meadows, lilies, reef) + 17 of the expansion (statue, windmill, obelisk, aqueduct, totem, dragon bones, geode, waterfall, hot spring, bazaar, mushroom ring, sunflowers, pumpkins, bamboo, ice spires, lava arch, shipwreck)');
  assert.ok(bytes < 1_400_000, `the family stays small (${bytes} bytes)`);
  // each sprite's opaque box lies inside its 88 × 104 cell and is a part of it (the painter copies only the box)
  for (const id of ids) { const [x0, y0, x1, y1] = TILE_PROPS[id].box; assert.ok(x0 >= 0 && y0 >= 0 && x1 <= 88 && y1 <= 104 && x1 - x0 >= 30 && y1 - y0 >= 30 && (x1 - x0) * (y1 - y0) < 88 * 104 * 0.75, `${id} box`); }
  // the owner's bar (18:30): what stands is big — its picture at least 55 of the cell's 88 px wide or 50 of its 104 high
  for (const id of ids.filter(id => !TILE_PROPS[id].flat)) { const [x0, y0, x1, y1] = TILE_PROPS[id].box; assert.ok(x1 - x0 >= 55 || y1 - y0 >= 50, `${id} is big (${x1 - x0} × ${y1 - y0})`); }
  for (const [biome, B] of Object.entries(TILE_PROP_BIOME)) { assert.ok(TILE_BIOMES.includes(biome)); for (const id of [...Object.keys(B.landmarks), ...Object.keys(B.trees), ...Object.keys(B.meadows), ...B.wood.filter(Boolean)]) assert.ok(TILE_PROPS[id], `${biome}: ${id}`); }
  assert.deepEqual(TILE_BIOMES, ['temperate', 'sand', 'snow', 'ash', 'mist', 'swamp'], 'tile-art\'s biomes (tiles-all: swamp added)');
  // every id a terrain or a wood may ask for is in the roster
  for (const [name, mix] of Object.entries(TILE_PROP_MIX)) for (const table of [mix.landmarks, mix.trees, mix.meadows]) for (const id of Object.keys(table)) assert.ok(TILE_PROPS[id], `${name}: ${id}`);
  for (const id of [...WOOD_ACCENTS.filter(Boolean), ...Object.keys(WOOD_SCALE)]) assert.ok(TILE_PROPS[id], id);
  assert.equal(TILE_PROP_MIX.mountain, undefined, 'a mountain carries no prop (its own art fills the tile)');
});

test('the same picture every time, for every player: the hex and the terrain alone (no clock, no random, no import)', () => {
  const s = src('../../permutation-server/web/frontier/map/tileprops-scatter.mjs');
  assert.doesNotMatch(s, /Math\.random|Date\.|performance\.|globalThis|localStorage|navigator/);
  assert.doesNotMatch(s, /^import /m, 'the scatter imports nothing: it cannot read a rule, a number or the world');
  const plain = t => t && { flat: t.flat, tall: t.tall, clear: t.clear, wood: t.wood ? Array.from({ length: 12 }, (_, i) => t.wood(i)) : null };
  each((q, r) => { for (const name of ['grassland', 'forest', 'hills']) assert.deepEqual(plain(tilePropsFor(q, r, name)), plain(tilePropsFor(q, r, name))); });
  // the tile workers' shared hash (tile-art's contract, inbox 2026-12-08-1850): the formula itself, and this file's salts 100..199
  const contract = (q, r, salt) => { let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return h >>> 0; };
  each((q, r) => assert.equal(tileHash(q, r, 104), contract(q, r, 104)));
  assert.notEqual(tileHash(3, -7, 100), tileHash(3, -7, 101));
  const salts = Object.values(TILE_PROP_SALT);
  assert.ok(salts.every(x => x >= 100 && x <= 199) && new Set(salts).size === salts.length, 'salts 100..199, one a use');
  assert.equal(tilePropsFor(0, 0, 'mountain'), null);
  assert.equal(tilePropsFor(0, 0, 'cloud'), null);
});

test('landmarks never touch (the local-maximum rule) and about one tile in seven is a candidate', () => {
  let n = 0, spots = 0;
  each((q, r) => {
    n++;
    if (!landmarkSpot(q, r)) return;
    spots++;
    for (const [dq, dr] of DIRS) assert.ok(!landmarkSpot(q + dq, r + dr), `${q},${r} and its neighbour ${q + dq},${r + dr}`);
  });
  assert.ok(spots / n > 0.11 && spots / n < 0.17, `share of candidates ${spots / n}`);
});

test('every open terrain shows many kinds, big ones included, and most of its tiles stay open', () => {
  for (const name of ['grassland', 'plains', 'hills']) {
    const ids = new Set();
    let n = 0, stands = 0, flats = 0;
    each((q, r) => { n++; const t = tilePropsFor(q, r, name, () => 'mountain'); if (!t) return; if (t.tall.length) stands++; if (t.flat.length) flats++; for (const it of [...t.tall, ...t.flat]) { ids.add(it.id); assert.ok(it.s >= 0.55 && it.s <= 1.2 && Math.hypot(it.x, it.y) < 0.5, `${name} ${it.id}`); } });
    assert.ok(ids.size >= 12, `${name}: ${ids.size} kinds`);
    assert.ok(stands / n > 0.18 && stands / n < 0.34, `${name}: a standing prop on ${stands / n} of its tiles`);
    assert.ok((stands + flats) / n < 0.5, `${name}: half of its tiles or more carry nothing new`);
  }
  const hills = new Set();
  each((q, r) => { for (const it of tilePropsFor(q, r, 'hills', () => 'hills')?.tall ?? []) hills.add(it.id); });
  assert.ok(!hills.has('vent') && hills.has('crag'), 'a fire vent stands only beside a mountain');
  const water = { open: new Set(), shore: new Set(), pond: new Set() };
  each((q, r) => {
    for (const it of [...(tilePropsFor(q, r, 'water', () => 'water')?.tall ?? []), ...(tilePropsFor(q, r, 'water', () => 'water')?.flat ?? [])]) water.open.add(it.id);
    const shore = tilePropsFor(q, r, 'water', (dq, dr) => (dq === 1 && dr === 0 ? 'plains' : 'water')); for (const it of [...(shore?.tall ?? []), ...(shore?.flat ?? [])]) water.shore.add(it.id);
    const pond = tilePropsFor(q, r, 'water', () => 'grassland'); for (const it of [...(pond?.tall ?? []), ...(pond?.flat ?? [])]) water.pond.add(it.id);
  });
  assert.deepEqual([...water.open], [], 'open water carries nothing');
  assert.deepEqual([...water.shore].sort(), ['lilies', 'reef', 'seaarch', 'shipwreck']);   // (tiles-all: tile-art-3's sea arch)
  assert.deepEqual([...water.pond], ['lilies'], 'inland water: lilies');
});

test('a wood has several species: some trees another kind, the same one or two over a region, the rest as before', () => {
  const kinds = new Set();
  let trees = 0, swapped = 0;
  const perTile = [];
  each((q, r) => {
    const t = tilePropsFor(q, r, 'forest');
    assert.equal(typeof t.wood, 'function', 'every forest tile has a wood');
    const mine = new Set();
    for (let i = 0; i < 10; i++) { trees++; const sp = t.wood(i); if (sp) { swapped++; kinds.add(sp.id); mine.add(sp.id); assert.ok(sp.s >= 0.6 && sp.s <= 1, sp.id); assert.equal(sp.id, woodSpecies(q, r, i)); } }
    perTile.push(mine.size);
  });
  assert.ok(kinds.size >= 6, `${[...kinds]}`);
  assert.ok(swapped / trees > 0.2 && swapped / trees < 0.5, `share of a wood that turns ${swapped / trees}`);
  assert.ok(perTile.some(n => n >= 2) && perTile.some(n => n === 0), 'woods differ: some mixed, some plain');
});

test('each biome has its own set: cactus and palms on sand, snowed firs and ice on snow, vents and black glass on ash, lit mushrooms in the mist', () => {
  const seen = {};
  for (const biome of TILE_BIOMES) {
    const ids = new Set();
    each((q, r) => { for (const name of ['grassland', 'plains', 'hills', 'forest']) { const t = tilePropsFor(q, r, name, () => 'plains', biome); for (const it of [...(t?.tall ?? []), ...(t?.flat ?? [])]) ids.add(it.id); } });
    seen[biome] = ids;
  }
  for (const [biome, own, never] of [['sand', ['cactus', 'palms'], ['snowpines', 'tree_blossom', 'meadow_blue']], ['snow', ['snowpines', 'crystal_blue', 'icespires'], ['cactus', 'palms', 'meadow_red', 'vent', 'lavaarch', 'sunflowers']], ['ash', ['vent', 'obsidian', 'lavaarch'], ['tree_blossom', 'meadow_red', 'fountain', 'snowpines', 'icespires', 'windmill']], ['mist', ['glowshrooms', 'crystal_silver', 'moonpool'], ['cactus', 'vent', 'lavaarch', 'crystal_violet', 'meadow_violet']]]) {
    for (const id of own) { assert.ok(seen[biome].has(id), `${biome} has ${id}`); assert.ok(!seen.temperate.has(id) || id.startsWith('crystal_') || id === 'vent', `${id} is ${biome}'s, not the green land's`); }
    for (const id of never) assert.ok(!seen[biome].has(id), `${biome} never shows ${id}`);
  }
  // an unknown biome and none are the green land; the same landmark tiles in every biome (the rule is the hex's)
  each((q, r) => { assert.deepEqual(tilePropsFor(q, r, 'grassland', () => null, 'nowhere')?.tall, tilePropsFor(q, r, 'grassland')?.tall); });
  assert.equal(woodSpecies(5, 5, 0, 'ash') === null || woodSpecies(5, 5, 0, 'ash') === 'tree_dead', true, 'an ash wood turns to dead trees only');
});

// ------------------------------------------------------------------ the painter
class Spare {
  constructor(w, h) { this.width = w; this.height = h; }
  getContext() { const grad = { addColorStop() {} }; return new Proxy({ canvas: this, createLinearGradient: () => grad, createRadialGradient: () => grad, getTransform: () => null, measureText: () => ({ width: 10 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'drawImage' && Spare.log && a[0]?.set) Spare.log.push(`${a[0].set}/${a[0].name}`); }), set: () => true }); }
}
async function painter() {
  const { SpriteArt } = await import('../../permutation-server/web/frontier/map/sprites.mjs');
  const NAMES = ['Grassland', 'Forest', 'Mountain', 'Hills', 'Plains', 'Water'];
  const entryAt = (p, q, { land = 0, sites = [], prov = null } = {}) => ({ p, q, terrain: Array(PROVINCE_TILES).fill(land), sites, names: NAMES, rec: null, fog: 'clear', prov });
  const paint = (entry, opts = {}) => {
    const art = new SpriteArt();
    art.image = (set, size, name) => ({ set, name });
    const drawn = [], grad = { addColorStop() {} };
    Spare.log = drawn;
    const g = new Proxy({ createLinearGradient: () => grad, createRadialGradient: () => grad, getTransform: () => null, measureText: () => ({ width: 10 }) }, {
      get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'drawImage' && a[0]?.set) drawn.push(`${a[0].set}/${a[0].name}`); }), set: () => true,
    });
    art.paint(g, [entry], { zoom: 1, sea: true, ...opts });
    Spare.log = null;
    return { props: drawn.filter(d => d.startsWith('tileprops/')).map(d => d.slice(10)), all: drawn, model: art.lastModel };
  };
  return { entryAt, paint };
}
const withSpare = async fn => {
  const had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = Spare;
  try { await fn(); } finally { setTileProps(null); setTilePropsBiome(null); setTilePropsBlocked([]); if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had; }
};

test('without a picker the painter draws no prop (every page but the demo as before); with one: flat with the ground, standing with the props', async () => withSpare(async () => {
  const { entryAt, paint } = await painter();
  for (const part of ['ground', 'props']) assert.deepEqual(paint(entryAt(2, 0), { part }).props, [], `${part}: nothing without a picker`);
  const before = { ground: paint(entryAt(2, 0), { part: 'ground' }).all, props: paint(entryAt(2, 0), { part: 'props' }).all };
  const v0 = tilePropsNow().version;
  assert.equal(setTileProps(tilePropsFor), true);
  assert.equal(setTileProps(tilePropsFor), false, 'the same picker again changes nothing');
  assert.equal(tilePropsNow().version, v0 + 1);
  const ground = paint(entryAt(2, 0), { part: 'ground' }), props = paint(entryAt(2, 0), { part: 'props' });
  assert.ok(ground.props.length > 0 && ground.props.every(id => TILE_PROPS[id].flat), `the ground carries the flat props: ${ground.props}`);
  assert.ok(props.props.length > 3 && props.props.every(id => !TILE_PROPS[id].flat), `the props part carries what stands: ${props.props}`);
  // nothing else of the picture changed: the same other sprites, in the same order
  assert.deepEqual(ground.all.filter(d => !d.startsWith('tileprops/')), before.ground);
  assert.deepEqual(props.all.filter(d => !d.startsWith('tileprops/')), before.props);
  // what the model gave each tile is the scatter's own
  for (const t of props.model.byProv.get('2,0')) assert.deepEqual(t.tp?.tall ?? [], tilePropsFor(t.q, t.r, t.name, () => 'grassland')?.tall ?? []);
  // a wood: some of its trees are sprites of another species
  const wood = paint(entryAt(2, 0, { land: 1 }), { part: 'props' });
  assert.ok(wood.props.filter(id => id.startsWith('tree_')).length > 20, `species in the wood: ${new Set(wood.props).size} kinds`);
  // a mountain province: nothing
  assert.deepEqual(paint(entryAt(2, 0, { land: 2 }), { part: 'props' }).props, []);
  // tile-art's look of the land reaches the picker: a sand province shows sand's set, the model is re-read
  const v1 = tilePropsNow().version;
  assert.equal(setTilePropsBiome(() => 'sand'), true);
  assert.equal(tilePropsNow().version, v1 + 1);
  const sand = paint(entryAt(2, 0), { part: 'props' }).props;
  assert.ok(sand.includes('cactus') && !sand.includes('tree_oak'), `sand: ${[...new Set(sand)]}`);
  setTilePropsBiome(null);
  assert.equal(setTileProps(null), true);
  assert.deepEqual(paint(entryAt(2, 0), { part: 'props' }).props, [], 'the picker taken away: nothing again');
}));

test('units, pins, the selection and sites stay readable: no standing prop under a host, a pin, the selected tile or on a site; none on land that is not surveyed', async () => withSpare(async () => {
  const { entryAt, paint } = await painter();
  setTileProps(tilePropsFor);
  const base = paint(entryAt(2, 0), { part: 'props' });
  const carrying = base.model.byProv.get('2,0').filter(t => t.tp?.tall.length);
  assert.ok(carrying.length >= 6);
  const a = carrying[0], b = carrying[1], c = carrying[2];
  const ids = t => t.tp.tall.map(it => it.id);
  const without = (list, gone) => { const out = list.slice(); for (const id of gone) { const i = out.indexOf(id); assert.ok(i >= 0, id); out.splice(i, 1); } return out.sort(); };
  // a host stands on tile a
  const hosted = paint(entryAt(2, 0, { prov: { entries: [{ id: 1, state: 2, tile: a.idx, faction: 0, troops: 100000 }] } }), { part: 'props' });
  assert.deepEqual(hosted.props.slice().sort(), without(base.props, ids(a)), 'the host\'s tile shows no standing prop');
  // a pin of the page on tile b
  setTilePropsBlocked([`2,0,${b.idx}`]);
  assert.deepEqual(paint(entryAt(2, 0), { part: 'props' }).props.slice().sort(), without(base.props, ids(b)));
  assert.equal(setTilePropsBlocked([`2,0,${b.idx}`]), false, 'the same pins again change nothing');
  setTilePropsBlocked([]);
  // the selected tile c
  setTileProps(tilePropsFor, { selected: () => ({ kind: 'tile', p: 2, q: 0, idx: c.idx }) });
  assert.deepEqual(paint(entryAt(2, 0), { part: 'props' }).props.slice().sort(), without(base.props, ids(c)));
  setTileProps(tilePropsFor);
  // a site's tile carries nothing (tile a becomes a site)
  const sited = paint(entryAt(2, 0, { sites: [a.idx] }), { part: 'props' });
  assert.equal(sited.model.byProv.get('2,0').find(t => t.idx === a.idx).tp, undefined);
  // land that is not surveyed (chart): no prop at all, flat or standing
  const blind = buildSurvey({ ringsOpen: 3, anchors: [] });
  assert.deepEqual(paint(entryAt(2, 0), { part: 'props', survey: blind }).props, [], 'nothing stands on the chart');
  // (the ground's flat props go through the same gate: surveyed land of the tile view only)
  assert.match(src('../../permutation-server/web/frontier/map/sprites.mjs'), /const tpShown = \(t\) => \{\n      if \(!t\.tp \|\| far \|\| t\.lv < L2\) return false;/);
  assert.match(src('../../permutation-server/web/frontier/map/sprites.mjs'), /if \(t\.tp\?\.flat\.length && tpShown\(t\)\) for \(const it of t\.tp\.flat\) tpDraw\(it, t, true\);/);
  // the far bitmaps (province / world view) carry none
  assert.deepEqual(paint(entryAt(2, 0), { part: 'props', far: true }).props, []);
}));

test('the source: the painter imports only the hook; the scatter and its art are asked for by the demo\'s lazy chunk alone', () => {
  const sprites = src('../../permutation-server/web/frontier/map/sprites.mjs');
  // (fix-0730-tiles: the hook's ring rule too — TILE_PROP_RINGS / ringPropClear live in the hook, not in the lazy scatter)
  assert.match(sprites, /^import \{ TILE_PROP_RINGS, ringPropClear, tilePropsNow \} from '\.\/tileprops\.mjs';$/m);
  assert.doesNotMatch(sprites, /tileprops-scatter/);
  assert.doesNotMatch(src('../../permutation-server/web/frontier/map/tileprops.mjs'), /^import /m);
  // no module of the page imports the scatter: only the demo's starter does
  const web = new URL('../../permutation-server/web/frontier/', import.meta.url);
  const walk = (dir = '') => readdirSync(new URL(dir || '.', web), { withFileTypes: true }).flatMap(d => (d.isDirectory() ? (d.name === 'art' || d.name === 'vendor' ? [] : walk(`${dir}${d.name}/`)) : d.name.endsWith('.mjs') ? [`${dir}${d.name}`] : []));
  for (const f of walk()) assert.doesNotMatch(readFileSync(new URL(f, web), 'utf8'), /from '[^']*tileprops-scatter\.mjs'/, f);
  const app = src('../demo/src/page-app.mjs'), lazy = src('../demo/src/pathfx-lazy.mjs'), hud = src('../demo/src/tileprops-hud.mjs');
  assert.doesNotMatch(app, /^import [^(]*tileprops/m, 'page-app imports nothing of the props statically');
  assert.match(app, /if \(globalThis\.document && !tilePropsOff\) pathFxChunk\(\)\.then\(\(\{ startTileProps \}\)/);
  assert.match(lazy, /^export \{ startTileProps \} from '\.\/tileprops-hud\.mjs';$/m);
  assert.match(hud, /if \(tileSwitchOff\('tileprops'\)\) return \(\) => \{\};/);   // (tiles-all: the one switch list, map/tileswitch.mjs)
  assert.doesNotMatch(hud, /requestAnimationFrame|setTimeout|animate\(/, 'no animation: the Effects and reduced-motion settings have nothing to stop');
});

test('the demo\'s starter: the page\'s pins (castles, sites, camps, travelers) become the blocked tiles; ?tileprops=off starts nothing', async () => {
  const { pinTiles, startTileProps } = await import('../demo/src/tileprops-hud.mjs');
  assert.deepEqual([...pinTiles({ goal: { castles: [{ nation: 0, p: 1, q: 0, tile: 4 }] }, list: [{ at: { p: 2, q: -1, tile: 7 } }, { p: 0, q: 0 }] })].sort(), ['1,0,4', '2,-1,7']);
  assert.deepEqual([...pinTiles(null)], []);
  const had = globalThis.location;
  let stop = () => {};   // (verify-pr609: stopped in `finally`, so a failed assertion cannot leave the interval running)
  try {
    const v0 = tilePropsNow().version;
    Object.defineProperty(globalThis, 'location', { value: { search: '?tileprops=off' }, configurable: true });
    startTileProps({})();
    assert.equal(tilePropsNow().version, v0, 'off: no picker');
    Object.defineProperty(globalThis, 'location', { value: { search: '?tilewater=off' }, configurable: true });   // (tile-water adds its on-water props to the picker and the roster: web-frontier-tile-water.test.mjs)
    let asked = 0;
    const FS = { selected: { kind: 'tile', p: 1, q: 1, idx: 3 } };
    stop = startTileProps({ FS, invalidate: () => { asked++; }, every: 1 << 30 });
    assert.equal(tilePropsNow().pick, tilePropsFor);
    assert.equal(tilePropsNow().props, TILE_PROPS, 'the roster (the sprites\' boxes) goes with the picker');
    assert.deepEqual(tilePropsNow().selected(), FS.selected);
    // a tap on the map stores the pick itself, {tileQ, tileR, p, q, idx} with no kind (app.mjs FS.selected = hit), and a
    // host's pick stores {p, q, idx}: both are a selected tile (verify-pr609 D-verify-pr609-1)
    FS.selected = { tileQ: 4, tileR: -2, p: 1, q: 1, idx: 3 };
    assert.deepEqual(tilePropsNow().selected(), FS.selected, 'a tapped tile (no kind) is the selected tile');
    FS.selected = { kind: 'province', p: 1, q: 1 };
    assert.equal(tilePropsNow().selected(), null, 'a selected province is not a tile');
    assert.ok(asked >= 1, 'the map is asked to draw again');
    stop(); stop = () => {};
    assert.equal(tilePropsNow().pick, null);
  } finally { stop(); if (had === undefined) delete globalThis.location; else Object.defineProperty(globalThis, 'location', { value: had, configurable: true }); }
});
