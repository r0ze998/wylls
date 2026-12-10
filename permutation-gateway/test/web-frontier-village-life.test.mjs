// village-life-fx (r0ze 2026-12-08 20:00 「てかタイル、上のデザイン、演出。増やしていこう」; manager-1800 12-10): ambient
// village life at the near view (web/frontier/map/villagelife.mjs). Held here: visual only (reads model tiles, writes
// nothing on them); every mark is a pure function of the clock and the tile's hash (salts 800..899, no Math.random, no
// state); villagers / lights / smoke scale with the village's tier; the own village's walkers go out to its buildings'
// plots; buyers only on a market (plot item 4 with a copy, or the economy market art); carts only between two own
// villages and never across water; only tiles in view and in sight; nothing on the selected tile, near a host's figure,
// on a camp or a win-path building, or on land out of sight; reduced motion = a still picture (no carts, no smoke, no
// frame asked); Effects off / hidden / far = nothing; the budget thins and then stops it; no sound; the demo starts it
// from the one lazy chunk ONLY behind ?villagelife=on (default off; ?tiles=off wins).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BUDGET_MS, BUYERS, CART_MAX_HEX, CLOTHES, FIGURE_H, HOST_CLEAR, LIGHTS, MARKET_ITEM, MAX_FIGURES, MAX_GLOWS, PUFFS, TILELIFE_MIN_R, TILELIFE_SALT, WALKERS,
  cartLinks, installVillageLife, lifeOf, paintVillageLife, tileHash, walkerAt,
} from '../../permutation-server/web/frontier/map/villagelife.mjs';
import { TILE_OPT_IN, TILE_SWITCHES, tileSwitchOn } from '../../permutation-server/web/frontier/map/tileswitch.mjs';

// (node has no canvas: a stand-in so the pre-rendered stamps exist and the painter takes its drawImage paths)
globalThis.OffscreenCanvas ??= class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : /^create/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } }); } };
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const SRC = src('../../permutation-server/web/frontier/map/villagelife.mjs');
const R = 44, SQRT3 = Math.sqrt(3), FL = 0.76;
const tileAt = (q, r, more = {}) => ({ q, r, x: SQRT3 * R * (q + r / 2), y: R * 1.5 * r * FL, name: 'plains', cloud: false, lv: 3, fog: 'clear', p: 0, pq: 0, idx: (q + 50) * 100 + (r + 50), ...more });
const village = (q, r, more = {}) => tileAt(q, r, { site: 0, state: 1, owner: 1, tier: 0, ...more });
/** A block of open land round the origin, with `extra` tiles put in place of the plain ones at their (q, r). */
const land = (extra = [], n = 6) => { const at = new Map(extra.map(t => [`${t.q},${t.r}`, t])), out = []; for (let q = -n; q <= n; q++) for (let r = -n; r <= n; r++) out.push(at.get(`${q},${r}`) ?? tileAt(q, r)); return out; };
const keyOfPt = (x, y) => { const rf = y / (R * 1.5 * FL), qf = x / (SQRT3 * R) - rf / 2, sf = -qf - rf; let q = Math.round(qf), r = Math.round(rf); const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(Math.round(sf) - sf); if (dq > dr && dq > ds) q = -r - Math.round(sf); else if (dr > ds) r = -q - Math.round(sf); return `${q},${r}`; };

/** A 2D context that records: `figures` (the feet of every villager / buyer: its first rect is its shadow), `stamps`, `rects`. */
function fakeCtx() {
  const log = { rects: [], stamps: [], total: 0, saves: 0 };
  const stack = [];
  const ctx = {
    log, globalAlpha: 1, fillStyle: '', globalCompositeOperation: 'source-over',
    save() { stack.push([ctx.globalAlpha, ctx.fillStyle]); log.saves++; }, restore() { const t = stack.pop(); if (t) [ctx.globalAlpha, ctx.fillStyle] = t; },
    translate() {}, scale() {}, transform() {},
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() { throw new Error('no path fill: rects and stamps only'); }, stroke() { throw new Error('no stroke'); },
    fillRect(x, y, w, h) { log.total++; assert.ok(w > 0 && h > 0 && [x, y, w, h].every(Number.isFinite), `rect ${[x, y, w, h]}`); log.rects.push({ x, y, w, h, style: ctx.fillStyle, a: ctx.globalAlpha }); },
    drawImage(img, x, y, w, h) { log.total++; assert.ok(w > 0 && h > 0 && [x, y, w, h].every(Number.isFinite), `stamp ${[x, y, w, h]}`); log.stamps.push({ x: x + w / 2, y: y + h / 2, w, h, a: ctx.globalAlpha }); },
  };
  return ctx;
}
/** The feet of every figure drawn: its shadow rect (the first of a figure) is centred on its feet. */
const feet = ctx => ctx.log.rects.filter(r => r.style === 'rgba(20,16,10,0.28)').map(r => ({ x: r.x + r.w / 2, y: r.y + r.h * (0.06 / 0.14) }));
const view = (over = {}) => ({ t: 3.7, zoom: 1, px: 1, mode: 'full', view: { x: 0, y: 0, zoom: 1 }, size: { width: 1440, height: 900 }, invalidate() {}, ...over });

test('village-life: deterministic, stateless, salts 800..899 of the shared hash; visual only (writes nothing on tiles)', () => {
  // the shared tileHash formula (tile-art's contract, own copy): the same numbers as map/tileweather.mjs's copy
  const tw = src('../../permutation-server/web/frontier/map/tileweather.mjs');
  const body = s => s.slice(s.indexOf('export function tileHash'), s.indexOf('}', s.indexOf('export function tileHash')));
  assert.equal(body(SRC), body(tw), 'the same tileHash body as tile-weather');
  for (const v of Object.values(TILELIFE_SALT)) assert.ok(v >= 800 && v <= 899, `salt ${v} in 800..899`);
  assert.equal(tileHash(3, -2, 800), tileHash(3, -2, 800));
  assert.doesNotMatch(SRC, /Math\.random|Date\.now\(\)\s*[-+*/]|new Map\(\)\s*;\s*\/\/ agents/);
  assert.doesNotMatch(SRC.replace(/\/\/.*$/gm, ''), /\bt\.(?:hero|tier|state|owner|site|path|name|camp|x|y|q|r)\s*=[^=]/, 'never writes a tile field');
  // the same time → the same picture; another time → another
  const tiles = land([village(0, 0, { tier: 2, hero: true })]);
  const a = fakeCtx(), b = fakeCtx(), c = fakeCtx();
  paintVillageLife(a, view({ tiles })); paintVillageLife(b, view({ tiles })); paintVillageLife(c, view({ tiles, t: 9.1 }));
  assert.deepEqual(a.log.rects, b.log.rects);
  assert.notDeepEqual(a.log.rects, c.log.rects);
  const before = JSON.stringify(tiles);
  paintVillageLife(fakeCtx(), view({ tiles, plots: [{ p: 0, pq: 0, q: 0, tile: tiles[0].idx, item: 4, copies: [1] }], selected: null, tokens: [{ x: 0, y: 0 }] }));
  assert.equal(JSON.stringify(tiles), before, 'the tiles are as they were');
  // no audio anywhere in the module
  assert.doesNotMatch(SRC, /Audio|\.play\(|sfx|bell/i);
  // clothes are not the nations' colours
  for (const c of CLOTHES) assert.match(c, /^#[0-9a-f]{6}$/);
  assert.ok(FIGURE_H > 0.15 && FIGURE_H < 0.35, 'a villager reads at the normal zoom but stays under a house');
});

test('village-life: life scales with the village — walkers, lights, smoke by tier; the own village one more; markets', () => {
  for (let tier = 0; tier < 4; tier++) {
    assert.deepEqual(lifeOf(village(0, 0, { tier })), { walkers: WALKERS[tier], lights: LIGHTS[tier], puffs: PUFFS[tier], market: false });
    assert.deepEqual(lifeOf(village(0, 0, { tier, hero: true })), { walkers: WALKERS[tier] + 1, lights: LIGHTS[tier] + 1, puffs: PUFFS[tier], market: false });
  }
  for (let i = 1; i < 4; i++) { assert.ok(WALKERS[i] > WALKERS[i - 1]); assert.ok(LIGHTS[i] > LIGHTS[i - 1]); assert.ok(PUFFS[i] > PUFFS[i - 1]); }
  assert.equal(lifeOf(tileAt(0, 0)), null, 'plain land: nothing');
  assert.equal(lifeOf(village(0, 0, { state: 0 })), null, 'a site nobody holds: nothing');
  assert.equal(lifeOf(village(0, 0, { owner: 6 })), null, 'not a nation\'s');
  assert.equal(lifeOf(tileAt(0, 0, { path: ['v_eco_market_2'] })).market, true, 'the economy path\'s market art');
  assert.equal(lifeOf(tileAt(0, 0, { path: ['library_1'] })), null);
  // drawn counts follow: a city has more figures and lights than a hamlet
  const count = tier => { const ctx = fakeCtx(); paintVillageLife(ctx, view({ tiles: land([village(0, 0, { tier })]) })); return { figs: feet(ctx).length, lights: ctx.log.stamps.length }; };
  assert.ok(count(3).figs > count(0).figs && count(3).lights > count(0).lights, JSON.stringify([count(0), count(3)]));
});

test('village-life: walkers — a pure trip with pauses at both ends; the own village goes out to its plots; buyers only at a market', () => {
  const A = { x: 0, y: 0 }, B = { x: 100, y: 0 };
  assert.equal(walkerAt(0, A, B, 0, 10, 0.2).moving, false, 'standing at the start');
  assert.equal(walkerAt(0, A, B, 0, 10, 0.2).x, 0);
  const mid = walkerAt(3.5, A, B, 0, 10, 0.2);
  assert.ok(mid.moving && mid.x > 0 && mid.x < 100 && mid.face === 1, JSON.stringify(mid));
  assert.equal(walkerAt(5.5, A, B, 0, 10, 0.2).x, 100, 'standing at the other end');
  const back = walkerAt(8.5, A, B, 0, 10, 0.2);
  assert.ok(back.moving && back.face === -1 && back.x < 100);
  const round = w => Object.fromEntries(Object.entries(w).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v]));
  assert.deepEqual(round(walkerAt(13.5, A, B, 0, 10, 0.2)), round(walkerAt(3.5, A, B, 0, 10, 0.2)), 'one trip a period');
  // the own village with a plot two tiles away: some walkers' feet are over the plot's tile at some time
  const home = village(0, 0, { hero: true, tier: 1 }), plotT = tileAt(2, 0);
  const tiles = land([home]), plots = [{ p: 0, q: 0, tile: plotT.idx, item: 0, copies: [1] }];
  let onPlot = 0, onPlotNoPlots = 0;
  for (let t = 0; t < 60; t += 0.5) {
    const a = fakeCtx(); paintVillageLife(a, view({ tiles, plots, t }));
    onPlot += feet(a).filter(f => { const k = keyOfPt(f.x, f.y); return k === '2,0' || k === '1,0'; }).length;
    const b = fakeCtx(); paintVillageLife(b, view({ tiles, t }));
    onPlotNoPlots += feet(b).filter(f => keyOfPt(f.x, f.y) === '2,0').length;
  }
  assert.ok(onPlot > 0, 'walkers go out to the plot');
  assert.equal(onPlotNoPlots, 0, 'without plots they stay in the village');
  // buyers: a market plot (item 4 with a built copy) gets BUYERS figures; an unbuilt market or another item gets none
  const mk = tileAt(1, -1);
  const buyers = pl => { const ctx = fakeCtx(); paintVillageLife(ctx, view({ tiles: land([]), plots: [pl] })); return feet(ctx).filter(f => keyOfPt(f.x, f.y) === '1,-1').length; };
  assert.equal(buyers({ p: 0, q: 0, tile: mk.idx, item: MARKET_ITEM, copies: [5] }), BUYERS);
  assert.equal(buyers({ p: 0, q: 0, tile: mk.idx, item: MARKET_ITEM, copies: [] }), 0, 'a market not built yet');
  assert.equal(buyers({ p: 0, q: 0, tile: mk.idx, item: 0, copies: [5] }), 0, 'a farm is not a market');
});

test('village-life: carts only between own villages within reach, never across water; links are pure and deduplicated', () => {
  assert.deepEqual(cartLinks([{ q: 0, r: 0 }]), []);
  assert.deepEqual(cartLinks([{ q: 0, r: 0 }, { q: 3, r: 0 }]), [[{ q: 0, r: 0 }, { q: 3, r: 0 }]]);
  assert.deepEqual(cartLinks([{ q: 0, r: 0 }, { q: CART_MAX_HEX + 1, r: 0 }]), [], 'too far apart');
  const three = cartLinks([{ q: 0, r: 0 }, { q: 2, r: 0 }, { q: 5, r: 0 }]);
  assert.equal(three.length, 2, 'each to its nearest, each pair once');
  assert.deepEqual(cartLinks([{ q: 5, r: 0 }, { q: 2, r: 0 }, { q: 0, r: 0 }]), three, 'order of input does not matter');
  const cartsOf = (tiles, mode = 'full') => { let n = 0; for (let t = 0; t < 40; t += 0.7) { const ctx = fakeCtx(); paintVillageLife(ctx, view({ tiles, t, mode })); n += ctx.log.rects.filter(r => r.style === '#8b6338').length; } return n; };
  const a = village(-2, 0, { hero: true }), b = village(2, 0, { hero: true });
  assert.ok(cartsOf(land([a, b])) > 0, 'two own villages: a cart');
  assert.equal(cartsOf(land([a, village(2, 0)])), 0, 'one own village and a stranger\'s: none');
  assert.equal(cartsOf(land([a, b, tileAt(0, 0, { name: 'water' })])), 0, 'water on the way: none');
  assert.equal(cartsOf(land([a, b]), 'reduced'), 0, 'reduced motion: none');
});

test('village-life: culling — only in view and in sight; nothing on the selected tile, near a host, on a camp / path building / water', () => {
  const v = village(0, 0, { tier: 3 });
  const n = (tiles, over = {}) => { const ctx = fakeCtx(); paintVillageLife(ctx, view({ tiles, ...over })); return feet(ctx).length + ctx.log.stamps.length; };
  assert.ok(n(land([v])) > 0);
  assert.equal(n(land([village(0, 0, { tier: 3, cloud: true })])), 0, 'cloud');
  assert.equal(n(land([village(0, 0, { tier: 3, fog: 'unopened' })])), 0, 'unopened');
  assert.equal(n(land([village(0, 0, { tier: 3, lv: 2 })])), 0, 'surveyed at L2 only: out of sight');
  assert.equal(n(land([v]), { view: { x: 40000, y: 0, zoom: 1 } }), 0, 'out of view');
  // the selected tile: nothing on it (its villagers are not drawn)
  assert.equal(n(land([v]), { selected: { p: 0, q: 0, idx: v.idx } }), 0, 'selected');
  // a host's figure: no figure's feet inside its box, whatever the time
  const host = { x: v.x + R * 0.1, y: v.y + R * 0.1 };
  for (let t = 0; t < 30; t += 0.9) {
    const ctx = fakeCtx(); paintVillageLife(ctx, view({ tiles: land([v]), tokens: [host], t }));
    for (const f of feet(ctx)) { const dx = f.x - host.x, dy = f.y - host.y; assert.ok(!(Math.abs(dx) < HOST_CLEAR.x * R && dy > -HOST_CLEAR.up * R && dy < HOST_CLEAR.down * R), `a figure at ${f.x},${f.y} under the host`); }
  }
  // a camp, a win-path building (not a market) and water next to a market plot: the buyers stay off them
  for (const blocker of [{ camp: true }, { path: ['council_1'] }, { name: 'water' }]) {
    const mk = tileAt(1, -1, blocker);
    const ctx = fakeCtx(); paintVillageLife(ctx, view({ tiles: land([mk]), plots: [{ p: 0, q: 0, tile: mk.idx, item: MARKET_ITEM, copies: [1] }] }));
    assert.equal(feet(ctx).length, 0, JSON.stringify(blocker));
  }
  // every figure stands on open land in sight: around a village beside water, no feet over the water tile
  const wet = tileAt(1, 0, { name: 'water' });
  for (let t = 0; t < 30; t += 1.3) { const ctx = fakeCtx(); paintVillageLife(ctx, view({ tiles: land([v, wet]), t })); for (const f of feet(ctx)) assert.notEqual(keyOfPt(f.x, f.y), '1,0'); }
});

test('village-life: modes — full moves, reduced is a still picture (no carts, no smoke, no frame), off / far / hidden draw nothing', () => {
  const tiles = land([village(0, 0, { tier: 3, hero: true }), village(3, 0, { hero: true })]);
  const pic = (t, mode) => { const ctx = fakeCtx(); paintVillageLife(ctx, view({ tiles, t, mode })); return ctx.log; };
  assert.notDeepEqual(pic(1, 'full').rects, pic(2.3, 'full').rects, 'full: it moves');
  const r1 = pic(1, 'reduced'), r2 = pic(7.7, 'reduced');
  assert.deepEqual(r1.rects, r2.rects, 'reduced: the same picture at any time');
  assert.deepEqual(r1.stamps, r2.stamps, 'reduced: steady lights');
  assert.ok(r1.rects.length > 0, 'reduced: the villagers stand there');
  assert.equal(r1.rects.filter(r => r.style === '#8b6338').length, 0, 'reduced: no carts');
  assert.equal(pic(1, 'off').total, 0, 'off: nothing');
  // the installed painter: far / hidden / effects off draw nothing and ask no frame; reduced asks none either
  let painter = null, asked = 0;
  const fx = { onPaint(layer, fn) { assert.equal(layer, 'over'); painter = fn; return () => { painter = null; }; } };
  const timers = [];
  const st0 = globalThis.setTimeout; globalThis.setTimeout = (f, ms) => { timers.push(ms); return 1; };
  try {
    const inst = installVillageLife(fx, { now: () => 0 });
    const run = (over = {}) => { const ctx = fakeCtx(); painter(ctx, view({ tiles, invalidate: () => asked++, ...over })); return ctx.log.total; };
    assert.equal(run({ zoom: (TILELIFE_MIN_R - 1) / R }), 0, 'far');
    assert.equal(run({ mode: 'off' }), 0, 'effects off');
    globalThis.document = { hidden: true };
    assert.equal(run(), 0, 'hidden');
    delete globalThis.document;
    assert.ok(run({ mode: 'reduced' }) > 0); assert.equal(timers.length, 0, 'reduced: no frame asked');
    assert.ok(run() > 0); assert.equal(timers.length, 1, 'full: one frame asked (its own pace)');
    inst.enable(false); assert.equal(run(), 0, 'disabled'); inst.enable(true);
    inst.off(); assert.equal(painter, null, 'removed');
  } finally { globalThis.setTimeout = st0; delete globalThis.document; }
});

test('village-life: budget — over BUDGET_MS a frame the share halves, then none; caps on figures and glows', () => {
  assert.ok(BUDGET_MS <= 0.5);
  let painter = null, clock = 0;
  const fx = { onPaint(layer, fn) { painter = fn; return () => {}; } };
  const st0 = globalThis.setTimeout; globalThis.setTimeout = () => 1;
  try {
    // every frame costs 1.5 ms on the budget's clock (each reading of it moves it on by that much)
    const inst = installVillageLife(fx, { now: () => (clock += 1.5) });
    const tiles = land([village(0, 0, { tier: 3 })]);
    const seen = [];
    for (let i = 0; i < 200; i++) { painter(fakeCtx(), view({ tiles })); seen.push(inst.stats().density); }
    assert.ok(seen.includes(0.5) && seen.includes(0.25) && seen.includes(0.125), `halves: ${[...new Set(seen)]}`);
    assert.equal(inst.stats().density, 0, 'then none');
    assert.ok(inst.stats().slow >= 4);
    inst.off();
  } finally { globalThis.setTimeout = st0; }
  // caps: a screen full of cities draws at most MAX_FIGURES figures and MAX_GLOWS lights / puffs
  const many = []; for (let q = -12; q <= 12; q++) for (let r = -12; r <= 12; r++) many.push(village(q, r, { tier: 3 }));
  const ctx = fakeCtx(); paintVillageLife(ctx, view({ tiles: many, size: { width: 4000, height: 3000 } }));
  assert.ok(feet(ctx).length <= MAX_FIGURES, `${feet(ctx).length} figures`);
  assert.ok(ctx.log.stamps.length <= MAX_GLOWS, `${ctx.log.stamps.length} glows`);
  // a share of ½ keeps about half the figures, and the same ones go first (by hash)
  const full = fakeCtx(), half = fakeCtx(), tiles = land([village(0, 0, { tier: 3 }), village(3, 1, { tier: 3 }), village(-3, 2, { tier: 2 })]);
  paintVillageLife(full, view({ tiles })); paintVillageLife(half, view({ tiles, density: 0.5 }));
  assert.ok(feet(half).length < feet(full).length && feet(half).length > 0, `${feet(half).length} of ${feet(full).length}`);
});

test('village-life: the demo starts it only behind ?villagelife=on, from the lazy chunk; off by default; ?tiles=off wins', () => {
  assert.deepEqual([...TILE_OPT_IN], ['villagelife']);
  assert.ok(!TILE_SWITCHES.includes('villagelife'), 'not one of the off-switches (those default to on)');
  assert.equal(tileSwitchOn('villagelife', ''), false, 'default: off');
  assert.equal(tileSwitchOn('villagelife', '?villagelife=on'), true);
  assert.equal(tileSwitchOn('villagelife', '?villagelife=1'), true);
  assert.equal(tileSwitchOn('villagelife', '?villagelife=yes'), false);
  assert.equal(tileSwitchOn('villagelife', '?villagelife=on&tiles=off'), false, '?tiles=off wins');
  assert.equal(tileSwitchOn('villagelife', '?villagelife=off'), false);
  assert.equal(tileSwitchOn('tilefx', '?tilefx=on'), false, 'only opt-in names');
  const app = src('../demo/src/page-app.mjs'), lazy = src('../demo/src/pathfx-lazy.mjs');
  assert.match(lazy, /^export \{ installVillageLife \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/map\/villagelife\.mjs';$/m);
  assert.match(app, /^const villageLifeOn = tileSwitchOn\('villagelife'\);$/m);
  assert.match(app, /^if \(globalThis\.document && villageLifeOn\) pathFxChunk\(\)\.then\(\(\{ installVillageLife \}\) => \{/m);
  assert.doesNotMatch(app, /^import .*villagelife\.mjs/m, 'no static import: the first-load script is unchanged');
  // (demo only: the walletless demo's page-app.mjs is the one starter — local play and the devnet page load app.mjs, which
  //  does not name it; not read here, app.mjs's closure would make this test keyed: village-life-check.mjs covers the page)
  // it imports map.mjs only (key-free, small)
  assert.deepEqual([...SRC.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]), ['../../map.mjs']);
});
