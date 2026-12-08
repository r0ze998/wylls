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

test('tile-edges: the bleed lays tile-art\'s ground (groundImage), its switch is in the list, its key next to the props\'', () => {
  const s = src(SPRITES);
  assert.match(s, /imageAt: \(q, r\) => \{ const t = byHex\.get\(keyOf\(q, r\)\); return t && !t\.river && !t\.cloud && FLAT\[t\.name\] \? groundImage\(t\) : null; \}/);
  assert.ok(s.indexOf('const groundImage = (t) =>') < s.indexOf('const edgeOpts = EDGES ?'), 'groundImage is defined before edgeOpts reads it');
  assert.match(s, /^const EDGES_OFF = tileSwitchOff\('edges'\) \|\| !SHORES_DRAWN;/m);
  assert.match(s, /^import \{ tileSwitchOff \} from '\.\/tileswitch\.mjs';$/m);
  // the ground bitmap's key: edges (+e) and the props' version both make a province's bitmap again
  assert.match(s, /\$\{EDGES \? '\+e' : ''\}\|[^\n]*\|\$\{tpNow\.version\}`;/);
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
