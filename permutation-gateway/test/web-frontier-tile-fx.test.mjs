// tile-fx (r0ze 2026-12-08 19:59 「演出。増やしていこう」): ambient tile effects at the near view (web/frontier/map/tilefx.mjs).
// Held here: visual only (reads model tiles, writes nothing on them), only tiles in view and in
// sight, nothing with Effects off / a hidden page / a far view, still glows only with reduced motion (and no frame asked),
// the frame budget halves the share of effect tiles, the kinds per terrain / biome / prop / path art, the salts stay in
// 400..499 of the shared tileHash contract, and the demo starts it from the one lazy chunk (first-load budget untouched).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BIOME_FX, PATH_FX, PROP_FX, TILEFX_MIN_R, TILEFX_SALT, installTileFx, paintTileFxGround, paintTileFxOver,
  setTileFxBiome, tileFxKinds, tileHash,
} from '../../permutation-server/web/frontier/map/tilefx.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const SRC = src('../../permutation-server/web/frontier/map/tilefx.mjs');
const R = 44, SQRT3 = Math.sqrt(3), FL = 0.76;
const tileAt = (q, r, name, more = {}) => ({ q, r, x: SQRT3 * R * (q + r / 2), y: R * 1.5 * r * FL, name, cloud: false, lv: 3, fog: 'clear', ...more });

/** A 2D context that only counts what is asked of it. */
function fakeCtx() {
  const calls = { drawImage: 0, fillRect: 0, stroke: 0, fill: 0, total: 0 };
  const ctx = new Proxy({}, {
    get(o, k) {
      if (k === 'calls') return calls;
      if (k in o) return o[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      return (..._a) => { calls.total++; if (k in calls) calls[k]++; };
    },
    set(o, k, v) { o[k] = v; return true; },
  });
  return ctx;
}
const view = (over = {}) => ({ t: 3.7, zoom: 1, px: 1, mode: 'full', view: { x: 0, y: 0, zoom: 1 }, size: { width: 1440, height: 900 }, invalidate() {}, ...over });

test('salts: this file takes 400..499 of the shared tileHash contract, and the hash is tile-art\'s formula', () => {
  for (const s of Object.values(TILEFX_SALT)) assert.ok(s >= 400 && s <= 499, `salt ${s}`);
  // the contract's formula (inbox 2026-12-08-1850), recomputed here
  const ref = (q, r, salt) => { let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return h >>> 0; };
  for (const [q, r] of [[0, 0], [5, -3], [-40, 17], [123, 456]]) assert.equal(tileHash(q, r, 400), ref(q, r, 400));
  assert.doesNotMatch(SRC, /Math\.random/);
});

test('kinds: biome, terrain, camp, props and path art each give their effect; a village tile gives none', () => {
  assert.deepEqual(tileFxKinds(tileAt(0, 0, 'plains'), 'ash').map(a => a.k), ['lava']);
  assert.deepEqual(tileFxKinds(tileAt(0, 0, 'mountain'), 'ash').map(a => a.k), ['lava', 'crater']);
  for (const [b, k] of Object.entries(BIOME_FX)) assert.ok(tileFxKinds(tileAt(1, 2, 'grassland'), b).some(a => a.k === k), b);
  assert.deepEqual(tileFxKinds(tileAt(0, 0, 'grassland'), 'temperate'), []);
  // ponds: most water tiles have a ripple now and then (by the tile's hash), never a land effect
  const ponds = Array.from({ length: 200 }, (_, i) => tileFxKinds(tileAt(i, 3 - i, 'water'), 'ash').map(a => a.k).join());
  assert.ok(ponds.every(k => k === '' || k === 'ripple'));
  assert.ok(ponds.filter(Boolean).length > 80 && ponds.filter(Boolean).length < 160, `${ponds.filter(Boolean).length}/200 ponds ripple`);
  assert.deepEqual(tileFxKinds(tileAt(0, 0, 'plains', { camp: true })).map(a => a.k), ['fire']);
  assert.deepEqual(tileFxKinds(tileAt(0, 0, 'plains', { tp: { tall: [{ id: 'vent', x: 0.1, y: 0.2 }], flat: [{ id: 'crystal_blue', x: 0, y: 0 }] } })).map(a => a.k), ['vent', 'glint']);
  assert.deepEqual(tileFxKinds(tileAt(0, 0, 'plains', { path: ['library_2', 'v_exp_lighthouse', 'route_1'] })).map(a => a.k), ['lamp', 'beam']);
  assert.deepEqual(tileFxKinds(tileAt(0, 0, 'plains', { site: 0, state: 1, camp: true }), 'ash'), []);
  // some forests have birds, some mountains a wisp (by the tile's hash), never all
  const forests = Array.from({ length: 400 }, (_, i) => tileFxKinds(tileAt(i, -i, 'forest')).length).filter(Boolean).length;
  assert.ok(forests > 10 && forests < 100, `birds over ${forests}/400 woods`);
  // every prop and path id named maps to a kind the painters draw
  const drawn = new Set([...SRC.matchAll(/case '([a-z]+)'/g)].map(m => m[1]));
  for (const k of [...Object.values(PROP_FX), ...PATH_FX.map(e => e[1]), ...Object.values(BIOME_FX)]) assert.ok(drawn.has(k), k);
});

test('culling: only tiles in view and in sight are drawn', () => {
  const tiles = [tileAt(0, 0, 'plains', { camp: true }), tileAt(60, 0, 'plains', { camp: true }), tileAt(1, 0, 'plains', { camp: true, fog: 'unopened' }), tileAt(0, 1, 'plains', { camp: true, lv: 2 }), tileAt(1, 1, 'plains', { camp: true, cloud: true })];
  assert.equal(paintTileFxOver(fakeCtx(), view({ tiles })), 1);
  assert.equal(paintTileFxGround(fakeCtx(), view({ tiles })), 1);
});

test('modes: full draws the moving marks; reduced only still glows; off (and hidden, far) nothing through the engine', () => {
  const tiles = [tileAt(0, 0, 'plains', { camp: true }), tileAt(1, 0, 'grassland'), tileAt(0, 1, 'grassland')];
  setTileFxBiome((q, r) => (q === 1 && r === 0 ? 'mist' : 'temperate'));
  try {
    const full = fakeCtx(); assert.equal(paintTileFxOver(full, view({ tiles })), 2);   // camp smoke + mist banks
    const red = fakeCtx(); assert.equal(paintTileFxOver(red, view({ tiles, mode: 'reduced' })), 1);   // the camp's glow only
    assert.ok(red.calls.total < full.calls.total);
    // through the engine: painters registered, Effects off and a far zoom paint nothing and ask no frame
    const painters = {}, fx = { onPaint(layer, fn) { painters[layer] = fn; return () => { delete painters[layer]; }; } };
    const h = installTileFx(fx, { now: () => 0 });
    let asked = 0; const st = o => view({ tiles, invalidate: () => asked++, ...o });
    assert.equal(painters.ground(fakeCtx(), st({ mode: 'off' })) + painters.over(fakeCtx(), st({ mode: 'off' })), 0);
    assert.equal(painters.over(fakeCtx(), st({ zoom: (TILEFX_MIN_R - 1) / R })), 0);
    assert.ok(painters.ground(fakeCtx(), st()) + painters.over(fakeCtx(), st()) > 0);
    assert.equal(h.stats().mode, 'full');
    assert.ok(h.stats().kinds.fire > 0 && h.stats().kinds.mist > 0);
    h.off();
    assert.deepEqual(Object.keys(painters), []);
  } finally { setTileFxBiome(null); }
});

test('budget: over BUDGET_MS a frame the share of effect tiles halves, then none for a long pause', () => {
  const tiles = Array.from({ length: 200 }, (_, i) => tileAt((i % 20) - 10, Math.floor(i / 20) - 5, 'plains', { camp: true }));
  const painters = {}, fx = { onPaint(layer, fn) { painters[layer] = fn; return () => {}; } };
  let clock = 0;
  // each painter call "takes" 2 ms of the fake clock
  const h = installTileFx(fx, { now: () => (clock += 1), budget: 1.5 });
  const before = painters.over(fakeCtx(), view({ tiles }));
  for (let i = 0; i < 40; i++) { painters.ground(fakeCtx(), view({ tiles })); painters.over(fakeCtx(), view({ tiles })); }
  const s = h.stats();
  assert.ok(s.density < 1, `density ${s.density}`);
  assert.ok(s.slow >= 1);
  const after = painters.over(fakeCtx(), view({ tiles }));
  assert.ok(after < before, `${after} < ${before} tiles`);
  // a machine too slow even for an eighth: none, and they stay off for the pause (no blinking)
  for (let i = 0; i < 200; i++) { painters.ground(fakeCtx(), view({ tiles, t: i })); painters.over(fakeCtx(), view({ tiles, t: i })); }
  assert.equal(h.stats().density, 0);
  assert.equal(painters.over(fakeCtx(), view({ tiles, t: 999 })), 0);
  h.off();
});

test('the demo starts it from the one lazy chunk (not first-load), with ?tilefx=off as the way back', () => {
  const app = src('../demo/src/page-app.mjs'), lazy = src('../demo/src/pathfx-lazy.mjs');
  assert.match(lazy, /^export \{ installTileFx \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/map\/tilefx\.mjs';$/m);
  assert.match(app, /^if \(globalThis\.document && !tileFxOff\) pathFxChunk\(\)\.then\(\(\{ installTileFx \}\) => \{ globalThis\.__wyllsTileFx = installTileFx\(pageFx\); \}/m);
  assert.match(app, /^const tileFxOff = tileSwitchOff\('tilefx'\);/m);   // (tiles-all: the one switch list, map/tileswitch.mjs)
  // no page module imports the effects statically
  assert.doesNotMatch(app, /from '[^']*map\/tilefx\.mjs'/);
  assert.doesNotMatch(src('../../permutation-server/web/frontier/map/sprites.mjs'), /tilefx\.mjs/);
  assert.doesNotMatch(src('../../permutation-server/web/frontier/app.mjs'), /tilefx\.mjs/);
  // no sound: the effects module touches no audio
  assert.doesNotMatch(SRC, /audio|sound\(|Audio/);
  // (the chunk itself is not imported here: its closure reaches the page's key-named modules — web-frontier-demo-lazy-pathfx
  //  imports it under its own review; this file stays key-free with tilefx.mjs + map.mjs only)
  assert.equal(typeof installTileFx, 'function');
});

test('reduced motion: nothing that travels is drawn (no ember, spore, smoke, mist, glint, flag, bird, beam)', () => {
  const tiles = [tileAt(0, 0, 'plains', { tp: { tall: [{ id: 'vent', x: 0, y: 0 }, { id: 'glowshrooms', x: 0.2, y: 0 }], flat: [] } }), tileAt(1, 0, 'grassland', { path: ['v_exp_lighthouse', 'work_4_1'] })];
  installTileFx({ onPaint: () => () => {} }).off();   // (the full share again after the budget test)
  setTileFxBiome(() => 'ash');
  try {
    const ctx = fakeCtx();
    paintTileFxOver(ctx, view({ tiles, mode: 'reduced' }));
    // still glows are stamped with drawImage / the fallback ellipse; nothing travelling uses fillRect (embers) or stroke (flags' poles, birds)
    assert.equal(ctx.calls.fillRect, 0);
    assert.equal(ctx.calls.stroke, 0);
    const full = fakeCtx();
    paintTileFxOver(full, view({ tiles }));
    assert.ok(full.calls.fillRect > 0 && full.calls.stroke > 0);
  } finally { setTileFxBiome(null); }
});

test('budget: a lowered share does not blink back at once (only after many quiet frames)', () => {
  const tiles = Array.from({ length: 50 }, (_, i) => tileAt((i % 10) - 5, Math.floor(i / 10) - 2, 'plains', { camp: true }));
  const painters = {}, fx = { onPaint(layer, fn) { painters[layer] = fn; return () => {}; } };
  let clock = 0, step = 1;
  const h = installTileFx(fx, { now: () => (clock += step), budget: 1.5 });
  for (let i = 0; i < 10; i++) { painters.ground(fakeCtx(), view({ tiles, t: i })); painters.over(fakeCtx(), view({ tiles, t: i })); }
  const low = h.stats().density;
  assert.ok(low < 1);
  step = 0;   // painting is free from now on
  for (let i = 0; i < 100; i++) { painters.ground(fakeCtx(), view({ tiles, t: 100 + i })); painters.over(fakeCtx(), view({ tiles, t: 100 + i })); }
  assert.equal(h.stats().density, low, 'still the lowered share after 100 quiet frames');
  for (let i = 0; i < 400; i++) { painters.ground(fakeCtx(), view({ tiles, t: 300 + i })); painters.over(fakeCtx(), view({ tiles, t: 300 + i })); }
  assert.ok(h.stats().density > low, 'back up after a long quiet run');
  h.off();
});

test('LPT-1: a pond ripple never asks ellipse() for a negative radius, at any moment of its cycle', () => {
  // (a canvas throws IndexSizeError on a negative radius; the fx engine then drops the rest of that frame's ground pass)
  const ponds = Array.from({ length: 60 }, (_, i) => tileAt(i % 10 - 5, Math.floor(i / 10) - 3, 'water')).filter(t => tileFxKinds(t, 'temperate').some(a => a.k === 'ripple'));
  assert.ok(ponds.length > 10, `${ponds.length} rippling ponds in the sample`);
  let ellipses = 0, worst = Infinity;
  const ctx = fakeCtx();
  ctx.ellipse = (x, y, rx, ry) => { ellipses++; worst = Math.min(worst, rx, ry); if (!(rx >= 0) || !(ry >= 0)) throw new RangeError(`ellipse radius ${rx}, ${ry}`); };
  // the cycle is 4–7 s long: 40 s in 20 ms steps passes every ring through its first (smallest) moments many times
  for (let t = 0; t < 40; t += 0.02) assert.doesNotThrow(() => paintTileFxGround(ctx, view({ tiles: ponds, t })), `t = ${t.toFixed(2)} s`);
  assert.ok(ellipses > 1000, `${ellipses} rings drawn`);
  assert.ok(worst > 0, `smallest radius ${worst}`);
});

// fix-631 (verify-pr631's frame cost): a tile of the demo's open sea outside its effect share is marked `fxStill` by the
// painter (map/tilesea.mjs SEA_FX_SHARE) and carries no effect at all; without the mark (every other page) nothing changes
test('fix-631: a tile marked fxStill (the demo\'s still open sea) carries no effect; the same tile unmarked keeps its own', () => {
  let shown = 0;
  for (let q = -20; q <= 20; q++) {
    const t = tileAt(q, 3, 'water');
    const own = tileFxKinds(t, 'temperate');
    if (own.length) shown++;
    assert.deepEqual(tileFxKinds({ ...t, fxStill: true }, 'temperate'), [], `(${q},3)`);
    assert.deepEqual(tileFxKinds({ ...t, fxStill: false }, 'temperate'), own, 'the mark alone decides');
  }
  assert.ok(shown > 10, `unmarked water tiles keep their ripples (${shown})`);
  const idle = readFileSync(new URL('../../permutation-server/web/frontier/fx/idle.mjs', import.meta.url), 'utf8');
  assert.match(idle, /if \(tile\.name !== 'water' \|\| tile\.fxStill \|\| !visible\(tile\) \|\| !inView\(st, tile\.x, tile\.y, R\)\) continue;/, 'idle life\'s glints skip it too');
});
