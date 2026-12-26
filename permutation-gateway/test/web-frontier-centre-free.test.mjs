// ⑭ R2 on the page (world4-centre): a centre-free season (conquest byte 81 `centre` = 1, CENTRE_FREE — World 4)
// draws and routes province (0,0) as the ordinary land the program's OpenProvince writes there, not the old six-fold
// Concord. The S1 module (frontier-v3.wasm) has three centre-aware exports (`generate_province_in`, `plan_path_in`,
// `path_cost_in`: the older input + one bool); wasm.mjs `centreKernel(k, centreFree)` routes the page's three terrain
// and route calls through them in such a season and leaves every other season's kernel untouched (World 3 sees
// nothing new). Runs the committed modules themselves (no stand-in).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../../permutation-server/web/frontier/wasm.mjs';
import { createTerrain } from '../../permutation-server/web/frontier/map/terrain.mjs';
import { centreIsLand } from '../../permutation-server/web/frontier/map/world.mjs';
import { planRoute } from '../../permutation-server/web/frontier/fmarch.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';

const REPO = new URL('../../', import.meta.url);
const WASM_DIR = new URL('permutation-server/web/frontier/wasm/', REPO);
const kernelOf = async file => new W.Kernel((await WebAssembly.instantiate(readFileSync(new URL(file, WASM_DIR)), {})).instance.exports);
// the frontier-wasm host tests' seeds (frontier-wasm/tests/centre_free.rs seed_of)
const seedOf = ring => { const s = new Uint8Array(32); new DataView(s.buffer).setUint32(0, ring, true); s.set(new TextEncoder().encode('PSFW'), 4); return s; };
const hexOf = b => Buffer.from(b).toString('hex');
const SEEDS = [0, 1, 2, 3].map(ring => ({ ring, seed: seedOf(ring) }));
const RING1 = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];

test('only the S1 module has the centre-aware exports; the encoders are the older input and one bool', async () => {
  assert.deepEqual([...W.S1_EXPORTS], ['generate_province_in', 'plan_path_in', 'path_cost_in']);
  assert.equal((await kernelOf('frontier-v3.wasm')).centreAware, true);
  assert.equal((await kernelOf('frontier-v2.wasm')).centreAware, false);
  assert.equal((await kernelOf('frontier.wasm')).centreAware, false);
  const a = { ring_seed: seedOf(0), p: 0, q: 0 };
  for (const [old, twin] of Object.entries(W.CENTRE_IN)) {
    const args = old === 'generate_province' ? a : old === 'plan_path'
      ? { start: { q: 1, r: 2 }, dest: { q: 3, r: -1 }, unit: 0, blocked: [], seeds: SEEDS } : { start: { q: 1, r: 2 }, dirs: [0, 1], unit: 2, seeds: SEEDS };
    const base = W.ENCODE[old](args);
    assert.deepEqual(W.ENCODE[twin]({ ...args, centre_free: true }), Uint8Array.from([...base, 1]), twin);
    assert.deepEqual(W.ENCODE[twin](args), Uint8Array.from([...base, 0]), `${twin} defaults to the centre`);
  }
  // a module without them refuses the name (never a silent older answer)
  assert.throws(() => new W.Kernel((new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL('frontier.wasm', WASM_DIR))), {})).exports).call('generate_province_in', a), e => e.code === 'NoExport');
});

test('centreKernel: a season with the centre gets the kernel itself; a centre-free one sees (0,0) as land', async () => {
  const k = await kernelOf('frontier-v3.wasm');
  assert.equal(W.centreKernel(k, false), k);
  assert.equal(W.centreKernel(k, undefined), k);
  assert.equal(W.centreKernel(null, true), null);
  const free = W.centreKernel(k, true);
  assert.notEqual(free, k);
  assert.equal(W.centreKernel(free, true), free, 'wrapping twice is once');
  assert.equal(free.rulesetHash(), k.rulesetHash(), 'every other export passes through');
  const changed = [];
  for (let p = -2; p <= 2; p++) for (let q = -2; q <= 2; q++) {
    const ring = Math.max(Math.abs(p), Math.abs(q), Math.abs(p + q));
    if (ring > 2) continue;
    const args = { ring_seed: seedOf(ring), p, q };
    const old = k.call('generate_province', args), mine = free.call('generate_province', args);
    assert.ok(old.ok && mine.ok);
    assert.deepEqual(k.call('generate_province_in', { ...args, centre_free: false }), old, `(${p},${q}) with the centre = the older export`);
    assert.deepEqual(mine, k.call('generate_province_in', { ...args, centre_free: true }));
    if (JSON.stringify(mine.value.terrain) !== JSON.stringify(old.value.terrain)) changed.push(`${p},${q}`);
    assert.deepEqual([mine.value.ring, mine.value.wedge, mine.value.region], [old.value.ring, old.value.wedge, old.value.region]);
  }
  assert.deepEqual(changed, ['0,0'], 'only the old Concord province is other land');
  const older = await kernelOf('frontier.wasm');
  assert.deepEqual(W.centreKernel(older, true).call('generate_province', { ring_seed: seedOf(0), p: 0, q: 0 }),
    { ok: false, status: W.UNAVAILABLE, reason: 'NoCentreExports' }, 'a module without the exports never draws the Concord for a centre-free season');
});

test('the planner of a centre-free season routes over the land at (0,0) and its pricer accepts the route', async () => {
  const k = await kernelOf('frontier-v3.wasm'), free = W.centreKernel(k, true);
  const passable = (kk, p, q) => { const g = kk.call('generate_province', { ring_seed: seedOf(Math.max(Math.abs(p), Math.abs(q), Math.abs(p + q))), p, q }).value; return [...Array(61).keys()].filter(t => ((BigInt(g.passableMask) >> BigInt(t)) & 1n) === 1n); };
  let through = 0, changed = 0;
  for (let i = 0; i < 6; i++) {
    const [ap, aq] = RING1[i], [bp, bq] = RING1[(i + 3) % 6];
    const from = passable(free, ap, aq), to = passable(free, bp, bq);
    for (let j = 0; j < from.length; j += 9) {
      const f = { p: ap, q: aq, tile: from[j] }, t = { p: bp, q: bq, tile: to[(j * 3) % to.length] };
      const mine = planRoute(free, { from: f, to: t, unit: 0, seeds: SEEDS });
      const old = planRoute(k, { from: f, to: t, unit: 0, seeds: SEEDS });
      if (JSON.stringify(mine) !== JSON.stringify(old)) changed++;
      if (!mine.ok) continue;
      if (mine.route.provinces.some(pc => pc.p === 0 && pc.q === 0)) through++;
      const c = free.call('path_cost', { start: tileHex(f.p, f.q, f.tile), dirs: mine.route.dirs, unit: 0, seeds: SEEDS });
      assert.ok(c.ok, 'the centre-free pricer accepts the centre-free route');
      assert.deepEqual(c.value.end, tileHex(t.p, t.q, t.tile));
    }
  }
  assert.ok(through > 0, 'some route crosses (0,0)');
  assert.ok(changed > 0, 'the centre changes some route');
});

test('the map terrain of a centre-free season draws (0,0) from the centre-free kernel; World 3 draws as before', async () => {
  const k = await kernelOf('frontier-v3.wasm');
  const terrainFor = async kk => {
    let ready;
    const done = new Promise(r => { ready = r; });
    const t = createTerrain({ load: () => kk, seedOf: ring => hexOf(seedOf(ring)), onReady: () => ready() });
    assert.equal(t(0, 0), null, 'loading');
    await done;
    return [t(0, 0), t(1, 0)];
  };
  const [old0, old1] = await terrainFor(k);
  const [free0, free1] = await terrainFor(W.centreKernel(k, centreIsLand({ conquestParams: { centre: 1 } })));
  assert.deepEqual(free1, old1, 'ring 1 is the same land');
  assert.notDeepEqual(free0.terrain, old0.terrain, '(0,0) is the centre-free land');
  assert.deepEqual(free0.terrain, k.call('generate_province_in', { ring_seed: seedOf(0), p: 0, q: 0, centre_free: true }).value.terrain.terrain);
  assert.equal(centreIsLand({ conquestParams: { centre: 0 } }), false);
  assert.equal(centreIsLand({}), false);
});

test('every page load of the season kernel goes through centreKernel with the season byte (source guard)', () => {
  const src = f => readFileSync(new URL(`permutation-server/web/frontier/${f}`, REPO), 'utf8');
  assert.match(src('controller.mjs'), /FS\.kernel = centreKernel\(await loadKernel\(\{[^\n]*\}\), centreIsLand\(FS\.season\)\)/);
  assert.match(src('app.mjs'), /return centreKernel\(k, centreIsLand\(FS\.season\)\);/);
  assert.match(src('app.mjs'), /\(centreIsLand\(FS\.season\) \? seasonKernel\(\) : loadKernel\(\)\)/);
  assert.match(src('map/terrain.mjs'), /\.then\(k => centreKernel\(k, centreIsLand\(FS\.season\)\)\)/);
});
