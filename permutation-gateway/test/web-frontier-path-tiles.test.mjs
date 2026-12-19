// WYL-16 path-tiles (r0ze 2026-12-07 23:41, inbox 2342/2345): the win paths' tile art — web/frontier/map/pathtiles.mjs,
// drawn by map/sprites.mjs from art/paths/<size>/<id>.webp (Blender, docs/frontier/art/paths/_src/paths3d.py), fed in the
// walletless demo by demo/src/pathtiles-hud.mjs. VISUAL ONLY: the art follows the goal record and never changes it.
// Held here: every id has its three sprites; the default art comes from the right record fields (the great work's stage,
// the marker's holder, a library after the first tech, the council beside the chosen nation, trails, peace); the record
// and the world are not changed by reading the art (a deep-frozen record; the world's summary before and after); the
// layers' store only bumps its version on a real change; pathTileChanges finds the moments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { PATH_ART, workStage, setPathLayer, pathTileState, pathTilesNow, clearPathTiles, onPathTiles } from '../../permutation-server/web/frontier/map/pathtiles.mjs';
// (lazy-pathfx: the goal record's reader is its own module, loaded with the demo's path effects' chunk)
import { pathTilesFromGoal, pathTileChanges, pathMemory } from '../../permutation-server/web/frontier/map/pathtiles-goal.mjs';
import { tileHex, locate, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';

const art = new URL('../../permutation-server/web/frontier/art/paths/', import.meta.url);
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) freeze(v); } return o; };

test('every art id has its sprite at @0.5x, @1x and @2x (one tile cell each: 44x52, 88x104, 176x208), small on disk', () => {
  let bytes = 0;
  for (const id of Object.keys(PATH_ART)) for (const size of ['@0.5x', '@1x', '@2x']) {
    const f = new URL(`${size}/${id}.webp`, art);
    assert.ok(existsSync(f), `${size}/${id}.webp`);
    const b = readFileSync(f);
    assert.equal(b.subarray(0, 4).toString(), 'RIFF'); assert.equal(b.subarray(8, 12).toString(), 'WEBP');
    bytes += statSync(f).size;
  }
  // (+ 39: tile-paths' variations v_* — 19 at 18:30, 20 more in the 20:15 expansion; web-frontier-tile-paths.test.mjs)
  assert.equal(Object.keys(PATH_ART).length, 6 * 11 + 3 + 39, 'library, 5 work stages, route, marker, survey, council, aid a nation + marker_open, council_open, peace + 39 variations');
  assert.ok(bytes < 2_100_000, `the family stays small (${bytes} bytes)`);
});

test('the great work\'s stage follows its share: staked out, three rising stages, complete only when done', () => {
  assert.deepEqual([0, 0.01, 0.32, 0.33, 0.65, 0.66, 0.99, 1].map(s => workStage(s)), [0, 1, 1, 2, 2, 3, 3, 3]);
  assert.equal(workStage(1, true), 4);
  assert.equal(workStage(0.4, true), 4);
  assert.equal(workStage(undefined), 0);
});

const castle = (nation, p, q, tile) => ({ nation, p, q, tile, holder: nation });
function record() {
  return {
    player: 0, turn: 80,
    goal: { castles: [castle(0, 1, 0, 0), castle(1, 0, 1, 0), castle(2, -1, 1, 0), castle(3, -1, 0, 0), castle(4, 0, -1, 0), castle(5, 1, -1, 0)] },
    science: { techs: [], known: [0, 2, 0, 0, 1, 0] },
    economy: { rules: { cost: [1, 1, 1] }, sites: [{ nation: 0, p: 1, q: 0, tile: 5, share: 0 }, { nation: 2, p: -1, q: 1, tile: 5, share: 0.5 }, { nation: 5, p: 1, q: -1, tile: 5, share: 1, done: 70 }],
      caravans: [{ id: 'c1', nation: 2, hex: tileHex(-1, 1, 9) }] },
    exploration: { rules: { holdBells: 65 }, marker: { p: 2, q: 0, tile: 3 }, holder: 3, legs: [{ p: 2, q: -1, tile: 4, steps: 20 }] },
    diplomacy: { rules: {}, sessions: [{ bell: 70, chosen: 4 }], caravans: [{ id: 'a1', from: 1, to: 0, at: { p: 0, q: 0, tile: 7 } }], truces: [{ a: 0, b: 3, state: 'on' }] },
  };
}

test('the default art comes from the record: works by stage, the held marker, libraries, the council, trails, peace, survey stakes', () => {
  const g = freeze(record());
  const list = pathTilesFromGoal(g);
  const ids = list.map(e => e.id);
  for (const id of ['work_0_0', 'work_2_2', 'work_4_5', 'marker_3', 'library_1', 'library_4', 'council_4', 'route_2', 'aid_1', 'peace', 'survey_0']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.some(i => /^library_[0235]$/.test(i)), 'no library before a nation\'s first tech');
  const at = id => list.find(e => e.id === id);
  assert.deepEqual([at('marker_3').p, at('marker_3').q, at('marker_3').tile], [2, 0, 3]);
  assert.deepEqual([at('work_2_2').p, at('work_2_2').q, at('work_2_2').tile], [-1, 1, 5]);
  // the library and the council stand on a neighbour of their nation's castle, never on a castle
  const near = (e, n) => { const c = g.goal.castles[n], a = tileHex(c.p, c.q, c.tile), b = tileHex(e.p, e.q, e.tile); return hexDistance(a.q, a.r, b.q, b.r); };
  assert.equal(near(at('library_1'), 1), 1); assert.equal(near(at('council_4'), 4), 1);
  for (const e of list) assert.ok(!g.goal.castles.some(c => c.p === e.p && c.q === e.q && c.tile === e.tile), `nothing on a castle (${e.id})`);
  // at most one big art a tile
  const big = new Map(); for (const e of list) if (PATH_ART[e.id].big) { const k = `${e.p},${e.q},${e.tile}`; assert.ok(!big.has(k), k); big.set(k, e.id); }
  // the unheld marker, and no record → no art
  // no survey stake on the marker's own tile (the last leg)
  const onMarker = pathTilesFromGoal({ ...record(), exploration: { ...record().exploration, legs: [{ p: 2, q: 0, tile: 3, steps: 30 }] } });
  assert.ok(!onMarker.some(e => e.id.startsWith('survey_')));
  const open = pathTilesFromGoal({ ...record(), exploration: { ...record().exploration, holder: null } });
  assert.ok(open.some(e => e.id === 'marker_open'));
  assert.deepEqual(pathTilesFromGoal(null), []);
  // the feed's own places skip what is not buildable (water, mountain); the world's own places stay
  const wet = new Set(list.filter(e => /^library_|^council_|^peace$/.test(e.id)).map(e => `${e.p},${e.q},${e.tile}`));
  const dry = pathTilesFromGoal(g, null, { buildable: t => !wet.has(`${t.p},${t.q},${t.tile}`) });
  for (const e of dry) if (/^library_|^council_|^peace$/.test(e.id)) assert.ok(!wet.has(`${e.p},${e.q},${e.tile}`), `${e.id} moved off the unbuildable tile`);
  assert.ok(dry.some(e => e.id === 'library_1') && dry.some(e => e.id === 'council_4') && dry.some(e => e.id === 'peace'));
  assert.ok(dry.some(e => e.id === 'marker_3') && dry.some(e => e.id === 'work_2_2'), 'the world\'s own places are kept');
  assert.deepEqual(pathTilesFromGoal({ player: 0 }), []);
});

test('caravan trails are remembered while the caravan walks and dropped when it is gone', () => {
  const mem = pathMemory(), g = record();
  const step = (i) => { g.economy.caravans[0].hex = tileHex(-1, 1, i); return pathTilesFromGoal(g, mem).filter(e => e.id === 'route_2').length; };
  assert.equal(step(9), 1); assert.equal(step(10), 2); assert.equal(step(11), 3); assert.equal(step(11), 3, 'standing still adds nothing');
  g.economy.caravans = [];
  assert.equal(pathTilesFromGoal(g, mem).filter(e => e.id === 'route_2').length, 0, 'arrived: its road mark goes');
  assert.equal(mem.eco.size, 0);
});

test('the store: layers merge, big art first, the same list is no change, unknown ids are dropped; changes are told', () => {
  clearPathTiles();
  let told = 0; const off = onPathTiles(() => told++);
  const v0 = pathTilesNow().version;
  assert.equal(setPathLayer('economy', [{ p: 0, q: 0, tile: 1, id: 'route_1' }, { p: 0, q: 0, tile: 2, id: 'nope' }]), true);
  assert.equal(setPathLayer('science', [{ p: 0, q: 0, tile: 1, id: 'library_1' }]), true);
  assert.deepEqual(pathTileState(0, 0, 1), ['library_1', 'route_1'], 'big first');
  assert.deepEqual(pathTileState(0, 0, 2), [], 'the unknown id was dropped');
  const v1 = pathTilesNow().version;
  assert.equal(setPathLayer('science', [{ p: 0, q: 0, tile: 1, id: 'library_1' }]), false, 'the same list');
  assert.equal(pathTilesNow().version, v1);
  assert.equal(v1 - v0, 2); assert.equal(told, 2);
  setPathLayer('science', []);
  assert.deepEqual(pathTileState(0, 0, 1), ['route_1']);
  off(); clearPathTiles();
  assert.deepEqual(pathTileState(0, 0, 1), []);
});

test('pathTileChanges: the moments (a stage up, a new holder, art that comes or goes), nothing for the same art', () => {
  const a = [{ p: 1, q: 0, tile: 5, id: 'work_1_0' }, { p: 2, q: 0, tile: 3, id: 'marker_open' }, { p: 0, q: 0, tile: 0, id: 'peace' }];
  const b = [{ p: 1, q: 0, tile: 5, id: 'work_2_0' }, { p: 2, q: 0, tile: 3, id: 'marker_3' }, { p: 0, q: 0, tile: 0, id: 'peace' }, { p: 0, q: 1, tile: 1, id: 'library_0' }];
  const ch = pathTileChanges(a, b);
  assert.deepEqual(ch.map(c => `${c.p},${c.q},${c.tile}:${c.from.join('+')}>${c.to.join('+')}`).sort(), ['0,1,1:>library_0', '1,0,5:work_1_0>work_2_0', '2,0,3:marker_open>marker_3']);
  assert.deepEqual(pathTileChanges(a, a), []);
});

test('in the real demo world: art for every path appears, and reading it changes neither the record nor the world', async () => {
  let real = 1_000_000; const wall = () => real, move = ms => { real += ms; };
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall, goal: true, science: true, economy: true, exploration: true, diplomacy: true });
  live.seen(); move(4_000); live.clock();
  assert.equal(live.testPlay.join(1).ok, true);
  const mem = pathMemory();
  let seen = new Set();
  for (let i = 0; i < 40; i++) {
    move(12_000); live.clock();
    const g = live.goal(), before = JSON.stringify(g), sum = JSON.stringify(live.summary());
    for (const e of pathTilesFromGoal(g, mem)) seen.add(e.id.replace(/_\d$/, '').replace(/^work_\d/, 'work'));
    assert.equal(JSON.stringify(g), before, 'the record is not changed');
    assert.equal(JSON.stringify(live.summary()), sum, 'the world is not changed');
  }
  for (const k of ['work', 'marker']) assert.ok([...seen].some(x => x.startsWith(k)), `${k} art in the first 40 turns (${[...seen].join(', ')})`);
});

test('the painter draws path art from the store, big art instead of the props, never on a village; the demo feeds the goal layer', () => {
  const s = src('../../permutation-server/web/frontier/map/sprites.mjs');
  assert.match(s, /import \{ PATH_ART, pathTilesNow \} from '\.\/pathtiles\.mjs';/);
  assert.match(s, /pathTilesNow\(\)\.version\];/, 'the model is re-read when the art changes');
  assert.match(s, /if \(t && !\(t\.site !== undefined && t\.state\)\) \{ t\.path = ids; t\.pathN = pathNow\.tintByTile\?\.get\(k\) \?\? null; \}/);
  assert.match(s, /this\.image\('paths', s\.key, id\)/);
  const hud = src('../demo/src/pathtiles-hud.mjs');
  // (tile-paths 2026-12-08: the goal layer's list is kept as `base` — the variations' layer avoids its tiles — and the map
  //  is asked for a frame when either layer changed)
  assert.match(hud, /const base = pathTilesFromGoal\(g, mem, \{ buildable \}\);\n\s*const a = setPathLayer\('goal', base\);/);
  assert.match(hud, /if \(a \|\| b\) invalidate\?\.\('map'\);/);
  assert.doesNotMatch(hud, /testPlay|\.march\(|POST|fetch\(/, 'the hud only reads');
  assert.match(hud, /\.demo-castle\.demo-site,\.demo-castle\.demo-marker\{margin-top:-24px\}/, 'the pins over big art are lifted');
  assert.match(src('../demo/src/page-app.mjs'), /startPathTiles\(\{ FS: fstate\.FS, invalidate: fstate\.invalidate \}\)/);
});
