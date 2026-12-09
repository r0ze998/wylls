// tile-weather (r0ze 2026-12-08 19:59 「演出。増やしていこう」; manager 12-09): weather over the land at the near view
// (web/frontier/map/tileweather.mjs). Held here: visual only (reads model tiles, writes nothing on them); the weather of
// a tile is a pure function of its biome, its place and the turn's number (salts 700..799 of the shared tileHash
// contract, no Math.random); showers come and go; only tiles in view and in sight; a village, a camp, a path building
// and the selected tile get none, and nothing falls across them; veils and banks stay under their alpha caps; reduced
// motion = still mist only and no frame asked; Effects off / hidden / far = nothing; the budget thins and then stops it;
// no sound; the demo starts it from the one lazy chunk behind ?tileweather=off (and ?tiles=off).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BANK_ALPHA, BUDGET_MS, FIELD_CELL, FIELD_DRIFT, MAX_FACES, MAX_MARKS, TILEWEATHER_MIN_R, TILEWEATHER_SALT, VEIL_ALPHA, WEATHER_CURVE, WEATHER_OF,
  installTileWeather, paintTileWeather, tileHash, weatherAt, weatherField,
} from '../../permutation-server/web/frontier/map/tileweather.mjs';
import { TILE_SWITCHES, tileSwitchOff } from '../../permutation-server/web/frontier/map/tileswitch.mjs';

// (node has no canvas: a stand-in so the pre-rendered stamps exist and the painter takes its drawImage paths, as in a
//  browser; each stamp carries its name, `wk`, which the recording context below reads)
globalThis.OffscreenCanvas ??= class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : /^create/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } }); } };
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const SRC = src('../../permutation-server/web/frontier/map/tileweather.mjs');
const R = 44, SQRT3 = Math.sqrt(3), FL = 0.76;
const tileAt = (q, r, biome = 'temperate', more = {}) => ({ q, r, x: SQRT3 * R * (q + r / 2), y: R * 1.5 * r * FL, name: 'plains', cloud: false, lv: 3, fog: 'clear', p: 0, pq: 0, idx: (q + 50) * 100 + (r + 50), lk: { b: biome }, ...more });

/**
 * A 2D context that records what is asked of it: `paints` (every fillRect / drawImage / fill with the alpha then; op =
 * 'rect' (a flake, a streak, an ember), or the stamp's name 'veil' | 'bank' | 'ring', or 'fill') and `points`: where each
 * MARK is, in world px — both ends of a rect (the rain's shear applied) and of a ring (veils and banks are faces of a
 * tile, checked apart).
 */
function fakeCtx() {
  const log = { points: [], paints: [], total: 0 };
  let shear = 0; const stack = [];
  const ctx = {
    log, globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, globalCompositeOperation: 'source-over',
    save() { stack.push([shear, ctx.globalAlpha, ctx.fillStyle]); }, restore() { const t = stack.pop(); if (t) [shear, ctx.globalAlpha, ctx.fillStyle] = t; },
    transform(a, b, c, d, e, f) { assert.deepEqual([a, b, d, e, f], [1, 0, 1, 0, 0], 'a shear along x only'); shear += c; },
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
    fill() { log.total++; log.paints.push({ op: 'fill', a: ctx.globalAlpha, style: ctx.fillStyle }); },
    stroke() { throw new Error('no stroke: every mark is a fillRect or a stamp'); },
    fillRect(x, y, w, h) {
      log.total++; assert.ok(w > 0 && h > 0 && [x, y, w, h].every(Number.isFinite), `rect ${[x, y, w, h]}`);
      log.paints.push({ op: 'rect', a: ctx.globalAlpha, style: ctx.fillStyle, w, h });
      if (w > h) log.points.push([x + shear * (y + h / 2), y + h / 2], [x + w + shear * (y + h / 2), y + h / 2]); else log.points.push([x + w / 2 + shear * y, y], [x + w / 2 + shear * (y + h), y + h]);
    },
    drawImage(img, x, y, w, h) {
      log.total++; assert.ok(w > 0 && h > 0 && [x, y, w, h].every(Number.isFinite), `stamp ${[x, y, w, h]}`);
      const op = String(img?.wk ?? '?').replace(/-.*/, '');
      log.paints.push({ op, a: ctx.globalAlpha, x: x + w / 2, y: y + h / 2, w, h });
      if (op === 'ring') log.points.push([x, y + h / 2], [x + w, y + h / 2]);
    },
  };
  return ctx;
}
const view = (over = {}) => ({ t: 3.7, zoom: 1, px: 1, mode: 'full', view: { x: 0, y: 0, zoom: 1 }, size: { width: 1440, height: 900 }, invalidate() {}, turn: 0, ...over });
/** A block of tiles of one biome round the origin. */
const block = (biome, n = 6, more = () => ({})) => { const out = []; for (let q = -n; q <= n; q++) for (let r = -n; r <= n; r++) out.push(tileAt(q, r, biome, more(q, r))); return out; };
/** A turn on which the field is high (rain) / low (dry) at the origin. */
const turnWhere = pred => { for (let t = 0; t < 400; t++) if (pred(weatherField(0, 0, t))) return t; throw new Error('no such turn'); };
const WET = turnWhere(v => v > 0.8), DRY = turnWhere(v => v < 0.3);

test('salts: this file takes 700..799 of the shared tileHash contract, the hash is tile-art\'s formula, nothing is random', () => {
  for (const s of Object.values(TILEWEATHER_SALT)) assert.ok(s >= 700 && s <= 799, `salt ${s}`);
  assert.equal(new Set(Object.values(TILEWEATHER_SALT)).size, Object.keys(TILEWEATHER_SALT).length, 'no salt twice');
  const ref = (q, r, salt) => { let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return h >>> 0; };
  for (const [q, r] of [[0, 0], [5, -3], [-40, 17], [123, 456]]) assert.equal(tileHash(q, r, 700), ref(q, r, 700));
  assert.doesNotMatch(SRC, /Math\.random|Date\.now\(\)\s*[%*/]/);
  // every literal salt in the code comes from the table
  assert.doesNotMatch(SRC, /unit\([^)]*,\s*\d+\)/);
});

test('the schedule: the same turn and tile give the same weather; the field is smooth, drifts east, and showers come and go', () => {
  for (const [q, r, t] of [[0, 0, 0], [7, -2, 13], [-30, 44, 250.5]]) {
    assert.equal(weatherField(q, r, t), weatherField(q, r, t));
    assert.deepEqual(weatherAt('temperate', q, r, t), weatherAt('temperate', q, r, t));
    const v = weatherField(q, r, t);
    assert.ok(v >= 0 && v <= 1, `field ${v}`);
  }
  // smooth: neighbours and the next turn differ by little (a front has soft edges and never jumps)
  let worstSpace = 0, worstTime = 0;
  for (let q = -20; q <= 20; q++) for (let r = -20; r <= 20; r++) {
    worstSpace = Math.max(worstSpace, Math.abs(weatherField(q, r, 40) - weatherField(q + 1, r, 40)), Math.abs(weatherField(q, r, 40) - weatherField(q, r + 1, 40)));
    worstTime = Math.max(worstTime, Math.abs(weatherField(q, r, 40) - weatherField(q, r, 41)));
  }
  assert.ok(worstSpace < 0.4, `a tile to the next ${worstSpace}`);
  assert.ok(worstTime < 0.25, `a turn to the next ${worstTime}`);
  // drift east: the field of turn t at q is the field of turn t + 1 at q + CELL·DRIFT (here on r = 0: whole tiles after 5 turns)
  const shift = FIELD_CELL * FIELD_DRIFT * 5;
  assert.equal(shift, 3);
  for (let q = -10; q <= 10; q++) assert.ok(Math.abs(weatherField(q, 0, 10) - weatherField(q + shift, 0, 15)) < 1e-9);
  // rain at one place over 300 turns: some turns wet, most dry, and it changes many times (it comes AND goes)
  const wet = Array.from({ length: 300 }, (_, t) => !!weatherAt('temperate', 3, -2, t));
  const share = wet.filter(Boolean).length / wet.length, flips = wet.filter((w, i) => i && w !== wet[i - 1]).length;
  assert.ok(share > 0.1 && share < 0.6, `rain on ${Math.round(share * 100)} % of the turns`);
  assert.ok(flips >= 8, `${flips} changes in 300 turns`);
  // and over the land on one turn: some of it under a shower, most of it dry
  let under = 0, all = 0;
  for (let q = -40; q <= 40; q++) for (let r = -40; r <= 40; r++) { all++; if (weatherAt('temperate', q, r, 77)) under++; }
  assert.ok(under / all > 0.1 && under / all < 0.6, `${Math.round(under / all * 100)} % of the land under rain`);
});

test('biomes: each land has its own sky; snow, ash and mist are always there a little, rain and sand only at times; unknown land has none', () => {
  assert.deepEqual({ ...WEATHER_OF }, { temperate: 'rain', snow: 'snow', ash: 'ash', sand: 'sand', mist: 'mist', swamp: 'mist' });
  for (const b of ['snow', 'ash', 'mist', 'swamp']) for (let t = 0; t < 60; t++) { const w = weatherAt(b, 2, 3, t); assert.ok(w && w.kind === WEATHER_OF[b] && w.i >= WEATHER_CURVE[w.kind].base - 1e-9 && w.i <= 1, `${b} turn ${t}`); }
  for (const b of ['temperate', 'sand']) { assert.equal(weatherAt(b, 0, 0, DRY), null, `${b}: clear sky on a dry turn`); assert.equal(weatherAt(b, 0, 0, WET).kind, WEATHER_OF[b]); assert.equal(weatherAt(b, 0, 0, WET).i, 1); }
  assert.equal(weatherAt('tundra', 0, 0, WET), null);
  assert.equal(weatherAt(undefined, 0, 0, WET), null);
  // every kind has a curve and the painter draws it
  for (const k of new Set(Object.values(WEATHER_OF))) { assert.ok(WEATHER_CURVE[k], k); assert.match(SRC, new RegExp(`by\\.${k}\\.length`), k); }
});

test('culling: only tiles in view and in sight carry weather (Q-TFX-1 a)', () => {
  const tiles = [tileAt(0, 0, 'snow'), tileAt(80, 0, 'snow'), tileAt(1, 0, 'snow', { fog: 'unopened' }), tileAt(0, 1, 'snow', { fog: 'distant' }), tileAt(1, 1, 'snow', { lv: 2 }), tileAt(-1, 0, 'snow', { cloud: true })];
  assert.equal(paintTileWeather(fakeCtx(), view({ tiles })), 1);
  // nothing is written on a tile
  const before = JSON.stringify(tiles);
  paintTileWeather(fakeCtx(), view({ tiles, t: 9 }));
  assert.equal(JSON.stringify(tiles), before);
});

test('kept clear: a village, a camp, a path building, the large own village and the selected tile get no weather, and nothing falls across them', () => {
  const hexDist = (x, y, t) => Math.hypot(x - t.x, (y - t.y) / FL);
  const cases = { village: { site: 0, state: 1 }, camp: { camp: true }, path: { path: ['library_1'] }, hero: { hero: true } };
  for (const biome of ['temperate', 'snow', 'ash', 'sand', 'mist']) {
    for (const [name, more] of [...Object.entries(cases), ['selected', null]]) {
      const tiles = block(biome, 4, (q, r) => (more && q === 0 && r === 0 ? more : {}));
      const mid = tiles.find(t => t.q === 0 && t.r === 0), selected = more ? null : { p: mid.p, q: mid.pq, idx: mid.idx };
      let marks = 0, tilesDrawn = 0;
      for (let t = 0; t < 12; t += 0.37) {
        const ctx = fakeCtx();
        tilesDrawn = Math.max(tilesDrawn, paintTileWeather(ctx, view({ tiles, t, turn: WET, selected })));
        // no mark's point and no bank's body inside the kept tile (0.8 of the hex radius: its face without the very rim)
        // no mark inside the kept tile's hex (both ends of every mark; its face up to 0.8 of the radius: a mark is a few px
        // wide and its end may sit on the very border line)
        for (const [x, y] of ctx.log.points) { marks++; assert.ok(hexDist(x, y, mid) > R * 0.8, `${biome}/${name}: a mark at ${x.toFixed(1)},${y.toFixed(1)} on the kept tile (t ${t.toFixed(2)})`); }
        // no bank centred on it, and the banks of the six tiles round it stay inside their own hex (no wider than the hex, not drifting)
        for (const b of ctx.log.paints.filter(p => p.op === 'bank')) {
          const d = hexDist(b.x, b.y, mid);
          assert.ok(d > R, `${biome}/${name}: a bank on the kept tile`);
          if (d < R * 1.8) assert.ok(b.w <= R * 1.73 + 1e-9, `${biome}/${name}: a neighbour's bank ${b.w.toFixed(1)} wide reaches over the kept tile`);
        }
      }
      assert.ok(tilesDrawn > 0 && tilesDrawn <= tiles.length - 1, `${biome}/${name}: ${tilesDrawn} tiles under weather, never the kept one`);
      if (biome !== 'mist') assert.ok(marks > 100, `${biome}/${name}: ${marks} points checked`);
    }
  }
  // a selection in another province with the same tile index keeps nothing clear here
  const tiles = block('snow', 2);
  assert.equal(paintTileWeather(fakeCtx(), view({ tiles, selected: { p: 9, q: 9, idx: tiles[0].idx } })), tiles.length);
});

test('alpha caps: no veil above VEIL_ALPHA, no bank above BANK_ALPHA, at any moment', () => {
  assert.ok(VEIL_ALPHA <= 0.15 && BANK_ALPHA <= 0.3);
  for (const biome of ['temperate', 'snow', 'ash', 'sand', 'mist', 'swamp']) {
    const tiles = block(biome, 5);
    let faces = 0;
    for (let t = 0; t < 30; t += 0.7) for (const mode of ['full', 'reduced']) {
      const ctx = fakeCtx();
      paintTileWeather(ctx, view({ tiles, t, turn: WET, mode }));
      for (const p of ctx.log.paints) {
        if (p.op === 'bank') { faces++; assert.ok(p.a <= BANK_ALPHA + 1e-9, `${biome}: bank alpha ${p.a}`); }
        if (p.op === 'veil') { faces++; assert.ok(p.a <= VEIL_ALPHA + 1e-9, `${biome}: veil alpha ${p.a}`); assert.ok(p.w <= SQRT3 * R + 1e-9 && p.h <= 2 * R * FL + 1e-9, `${biome}: a veil is the tile's own hex (${p.w} × ${p.h})`); }
        assert.notEqual(p.op, 'fill', 'stamps exist: no fallback path');
        assert.ok(p.a > 0 && p.a <= 0.95, `${biome}: alpha ${p.a}`);
      }
    }
    assert.ok(faces > 0, `${biome}: veils / banks seen`);
  }
});

test('modes: full moves; reduced motion draws the still mist banks only and asks no frame; off, hidden and far draw nothing', () => {
  const tiles = [...block('temperate', 2), ...block('mist', 2).map(t => ({ ...t, q: t.q + 6, x: t.x + SQRT3 * R * 6 }))];
  // (a shower has an edge: the block's wet tiles are those the schedule says)
  const wet = tiles.filter(t => t.lk.b === 'temperate' && weatherAt('temperate', t.q, t.r, WET)).length;
  assert.ok(wet >= 9 && wet <= 25, `${wet} of 25 temperate tiles under the shower`);
  const full = fakeCtx(); assert.equal(paintTileWeather(full, view({ tiles, turn: WET })), wet + 25);
  assert.ok(full.log.paints.some(p => p.op === 'rect' && p.h > p.w * 4) && full.log.paints.some(p => p.op === 'veil') && full.log.paints.some(p => p.op === 'bank'), 'rain streaks, the veil under the shower, the banks');
  // the rain moves: the marks are elsewhere a moment later; and rings open where drops land, at some moment of a second
  const later = fakeCtx(); paintTileWeather(later, view({ tiles, turn: WET, t: 3.9 }));
  assert.notDeepEqual(later.log.points, full.log.points);
  let rings = 0; for (let t = 0; t < 1; t += 0.05) { const c = fakeCtx(); paintTileWeather(c, view({ tiles, turn: WET, t })); rings += c.log.paints.filter(p => p.op === 'ring').length; }
  assert.ok(rings > 5, `${rings} rings in a second`);
  const red = fakeCtx(), nRed = paintTileWeather(red, view({ tiles, turn: WET, mode: 'reduced' }));
  assert.equal(nRed, 25, 'the mist tiles only');
  assert.ok(red.log.paints.length > 0 && red.log.paints.every(p => p.op === 'bank'), 'banks only: nothing that falls or travels');
  // …and still: the same picture at another moment
  const red2 = fakeCtx(); paintTileWeather(red2, view({ tiles, turn: WET, mode: 'reduced', t: 55.5 }));
  assert.deepEqual(red2.log.paints, red.log.paints);
  assert.equal(paintTileWeather(fakeCtx(), view({ tiles, turn: WET, mode: 'off' })), 0);
  // through the engine
  const painters = {}, fx = { onPaint(layer, fn) { painters[layer] = fn; return () => { delete painters[layer]; }; } };
  const timers = [], was = globalThis.setTimeout;
  globalThis.setTimeout = (f, ms) => { timers.push(ms); return 1; };
  try {
    const h = installTileWeather(fx, { now: () => 0, turn: () => WET });
    assert.deepEqual(Object.keys(painters), ['over'], 'one painter, over the props and under the hosts');
    assert.equal(painters.over(fakeCtx(), view({ tiles, mode: 'off' })), 0);
    assert.equal(painters.over(fakeCtx(), view({ tiles, zoom: (TILEWEATHER_MIN_R - 1) / R })), 0);
    assert.equal(painters.over(fakeCtx(), view({ tiles, mode: 'reduced' })), 25);
    assert.equal(timers.length, 0, 'reduced motion asks no frame');
    assert.equal(painters.over(fakeCtx(), view({ tiles })), wet + 25);
    assert.equal(timers.length, 1, 'full motion asks the next frame');
    assert.equal(h.stats().mode, 'full');
    assert.ok(h.stats().kinds.rain === wet && h.stats().kinds.mist === 25);
    // (fix-lp81 LP81-3: the figures say what the last frame drew — Effects off: mode 'off', nothing — not the frame before)
    assert.equal(painters.over(fakeCtx(), view({ tiles, mode: 'off' })), 0);
    { const s = h.stats(); assert.deepEqual([s.mode, s.tiles, s.marks, s.faces, s.banks, s.kinds], ['off', 0, 0, 0, 0, {}]); }
    painters.over(fakeCtx(), view({ tiles }));
    assert.equal(h.stats().mode, 'full'); assert.ok(h.stats().tiles > 0);
    { const f = h.stats().frames; painters.over(fakeCtx(), view({ tiles, zoom: (TILEWEATHER_MIN_R - 1) / R })); const s = h.stats(); assert.deepEqual([s.mode, s.tiles, s.marks, s.frames], ['full', 0, 0, f], 'the far view: nothing drawn, no frame counted'); }
    h.enable(false); assert.equal(painters.over(fakeCtx(), view({ tiles })), 0); h.enable(true);
    h.off();
    assert.deepEqual(Object.keys(painters), []);
  } finally { globalThis.setTimeout = was; }
});

test('the turn: the field follows the page\'s turn number, eased (no jump at a turn\'s change); the probe can hold it', () => {
  const painters = {}, fx = { onPaint(layer, fn) { painters[layer] = fn; return () => {}; } };
  let turn = 10;
  const h = installTileWeather(fx, { now: () => 0, turn: () => turn });
  const tiles = block('snow', 1);
  painters.over(fakeCtx(), view({ tiles, t: 0 }));
  assert.equal(h.stats().turn, 10);
  turn = 11;
  painters.over(fakeCtx(), view({ tiles, t: 0.2 }));
  const a = h.stats().turn;
  assert.ok(a > 10 && a < 10.2, `eased ${a}`);
  for (let t = 0.4; t < 40; t += 0.2) painters.over(fakeCtx(), view({ tiles, t }));
  assert.ok(Math.abs(h.stats().turn - 11) < 0.01);
  turn = 60;   // (a loaded game, a skip: no long catching up)
  painters.over(fakeCtx(), view({ tiles, t: 41 }));
  assert.equal(h.stats().turn, 60);
  h.force(123); painters.over(fakeCtx(), view({ tiles, t: 42 })); assert.equal(h.stats().turn, 123);
  h.force(null); painters.over(fakeCtx(), view({ tiles, t: 43 })); assert.equal(h.stats().turn, 60);
  // a turn source that throws or is not a number is clear-sky turn 0, never an error
  const p2 = {}; const h2 = installTileWeather({ onPaint(l, fn) { p2[l] = fn; return () => {}; } }, { now: () => 0, turn: () => { throw new Error('no'); }, selected: () => { throw new Error('no'); } });
  assert.doesNotThrow(() => p2.over(fakeCtx(), view({ tiles })));
  assert.equal(h2.stats().turn, 0);
  h2.off(); h.off();
});

// fix-0732-small (owner Q-VPR634-1 (b), 2026-12-09): the tiles the village's buildings stand on are kept clear as the village is
test('Q-VPR634-1 (b): a tile that holds a village BUILDING (a plot of the board record) gets no weather, and nothing falls across it', () => {
  const hexDist = (x, y, t) => Math.hypot(x - t.x, (y - t.y) / FL);
  for (const biome of ['temperate', 'snow', 'ash', 'sand', 'mist']) {
    const tiles = block(biome, 4), mid = tiles.find(t => t.q === 0 && t.r === 0);
    const run = (plots) => {
      let on = 0, marks = 0, banks = 0, drawn = 0;
      for (let t = 0; t < 12; t += 0.37) {
        const ctx = fakeCtx();
        drawn = Math.max(drawn, paintTileWeather(ctx, view({ tiles, t, turn: WET, plots })));
        for (const [x, y] of ctx.log.points) { marks++; if (hexDist(x, y, mid) <= R * 0.8) on++; }
        for (const b of ctx.log.paints.filter(q => q.op === 'bank')) if (hexDist(b.x, b.y, mid) <= R) banks++;
      }
      return { on, marks, banks, drawn };
    };
    // the control: without the plot the same tile is under weather (so the next lines are not vacuous)
    const open = run(null);
    assert.ok(open.drawn > 1 && open.drawn <= tiles.length, `${biome}: ${open.drawn} tiles under weather without a plot`);
    // (mist has no marks, and its banks are stamps a test without a canvas does not get: the tile count below is its control)
    if (biome !== 'mist') assert.ok(open.on > 0, `${biome}: marks on the tile while nothing is built on it (${open.on})`);
    // a Library's plot on it: kept clear, as a village
    const kept = run([{ p: mid.p, q: mid.pq, tile: mid.idx, item: 6, copies: [1] }]);
    assert.equal(kept.on, 0, `${biome}: ${kept.on} marks on the building's tile`);
    assert.equal(kept.banks, 0, `${biome}: a bank on the building's tile`);
    assert.equal(kept.drawn, open.drawn - 1, `${biome}: never the building's tile`);
    if (biome !== 'mist') assert.ok(kept.marks > 100, `${biome}: ${kept.marks} points checked`);
    // a staked plot (its first copy still under way: a scaffold stands there) counts as well; a plot of another province does not
    assert.equal(run([{ p: mid.p, q: mid.pq, tile: mid.idx, item: 2, copies: [999999] }]).drawn, open.drawn - 1);
    assert.equal(run([{ p: mid.p + 7, q: mid.pq, tile: mid.idx, item: 6, copies: [1] }]).drawn, open.drawn);
    assert.equal(run([]).drawn, open.drawn);
  }
  // a building finished while the same tiles are on screen (the record's list grows in place): clear from the next frame
  const tiles = block('snow', 2), mid = tiles.find(t => t.q === 0 && t.r === 0), plots = [];
  assert.equal(paintTileWeather(fakeCtx(), view({ tiles, plots })), tiles.length);
  plots.push({ p: mid.p, q: mid.pq, tile: mid.idx });
  assert.equal(paintTileWeather(fakeCtx(), view({ tiles, plots })), tiles.length - 1);
  // the engine's painter asks the page for the plots each frame; a source that throws is no plots, never an error
  const painters = {}; let list = [{ p: mid.p, q: mid.pq, tile: mid.idx }];
  const h = installTileWeather({ onPaint(l, fn) { painters[l] = fn; return () => {}; } }, { now: () => 0, plots: () => list });
  assert.equal(painters.over(fakeCtx(), view({ tiles })), tiles.length - 1);
  assert.equal(h.at(mid), null, 'the probe: no weather at a building\'s tile');
  assert.notEqual(h.at(tiles.find(t => t.q === 1 && t.r === 0)), null);
  list = null;
  assert.equal(painters.over(fakeCtx(), view({ tiles, t: 9 })), tiles.length);
  const p2 = {}; const h2 = installTileWeather({ onPaint(l, fn) { p2[l] = fn; return () => {}; } }, { now: () => 0, plots: () => { throw new Error('no'); } });
  assert.doesNotThrow(() => p2.over(fakeCtx(), view({ tiles, t: 10 })));
  h2.off(); h.off();
  // the demo hands the board record's plots (the list map/sprites.mjs draws the buildings from), none on a show-all view
  const app = src('../demo/src/page-app.mjs');
  assert.match(app, /^const tileWeatherPlots = \(\) => \{ const sv = fstate\.FS\?\.survey; return sv && !sv\.showAll \? sv\.board\?\.work\?\.plots \?\? null : null; \};$/m);
  assert.match(app, /installTileWeather\(pageFx, \{ turn: [^\n]*, plots: tileWeatherPlots \}\);/);
  assert.match(src('../../permutation-server/web/frontier/map/sprites.mjs'), /const work0 = survey && !survey\.showAll \? survey\.board\?\.work \?\? null : null;/, 'the painter reads the same record');
});

test('budget: marks are capped a frame; over BUDGET_MS the weather halves, then none for a long pause, and does not blink back', () => {
  assert.equal(BUDGET_MS, 0.5);
  // the cap: a whole world of snow in view carries at most MAX_MARKS marks (+ rounding by tile)…
  const world = block('snow', 20), wide = { tiles: world, zoom: 0.7, px: 1 / 0.7, size: { width: 6000, height: 6000 } };
  const ctx = fakeCtx();
  assert.equal(paintTileWeather(ctx, view(wide)), world.length);
  const flakes = ctx.log.paints.filter(p => p.op === 'rect' && p.style === 'rgb(255,255,255)').length;   // (each has a blue-grey underside too: not counted)
  assert.ok(flakes > MAX_MARKS * 0.3 && flakes <= MAX_MARKS * 1.1, `${flakes} flakes over ${world.length} tiles`);
  // …kept where the snow is strongest: the tiles under the front's heart carry far more than its edge
  const strength = t => weatherAt('snow', t.q, t.r, 0).i, near = (pts, t) => pts.filter(([x, y]) => Math.hypot(x - t.x, y - t.y) < R).length;
  const heart = world.filter(t => strength(t) >= 0.95), edge = world.filter(t => strength(t) < 0.5);
  assert.ok(heart.length > 20 && edge.length > 200, `${heart.length} heart tiles, ${edge.length} edge tiles in the sample`);
  const mean = ts => ts.reduce((s, t) => s + near(ctx.log.points, t), 0) / ts.length;
  assert.ok(mean(heart) > 8 * Math.max(0.01, mean(edge)), `marks near a heart tile ${mean(heart).toFixed(2)}, near an edge tile ${mean(edge).toFixed(2)}`);
  // a small view is not cut: about ten flakes a tile at full strength
  const few = fakeCtx(), some = block('snow', 3);
  paintTileWeather(few, view({ tiles: some, turn: WET }));
  assert.ok(few.log.paints.filter(p => p.op === 'rect' && p.style === 'rgb(255,255,255)').length > some.length * 4, 'a small view keeps its full weather');
  // a flake shows on white ground too: every white flake has its blue-grey underside, drawn before it
  const kinds = few.log.paints.filter(p => p.op === 'rect').map(p => p.style);
  assert.equal(kinds.filter(c => c === 'rgb(112,134,168)').length, kinds.filter(c => c === 'rgb(255,255,255)').length);
  assert.ok(kinds.lastIndexOf('rgb(112,134,168)') < kinds.indexOf('rgb(255,255,255)'), 'undersides first');
  // the faces (veils + banks) cost by their area: at most MAX_FACES a frame (+ rounding by hash), whatever is in view
  for (const biome of ['mist', 'temperate', 'snow']) {
    const c = fakeCtx();
    paintTileWeather(c, view({ ...wide, tiles: block(biome, 20), turn: WET }));
    const faces = c.log.paints.filter(p => p.op === 'bank' || p.op === 'veil').length;
    assert.ok(faces > MAX_FACES * 0.3 && faces <= MAX_FACES * 1.8, `${biome}: ${faces} faces over 1,681 tiles`);
    // a dense screen (a phone: 3 device px a CSS px) pays several times the pixels for the same face: fewer of them
    const d = fakeCtx();
    paintTileWeather(d, view({ ...wide, zoom: 1, px: 1, dpr: 3, tiles: block(biome, 20), turn: WET }));
    const dense = d.log.paints.filter(p => p.op === 'bank' || p.op === 'veil').length;
    assert.ok(dense > 0 && dense <= MAX_FACES / 3 * 1.8 && dense < faces, `${biome}: ${dense} faces at 3 px a px (${faces} at 0.7)`);
  }
  // the timed budget
  const tiles = block('snow', 5), painters = {}, fx = { onPaint(layer, fn) { painters[layer] = fn; return () => {}; } };
  let clock = 0, step = 1;
  const h = installTileWeather(fx, { now: () => (clock += step) });   // every frame "takes" 1 ms
  const count = () => { const c = fakeCtx(); painters.over(c, view({ tiles })); return c.log.total; };
  const before = count();
  for (let i = 0; i < 6; i++) count();
  const low = h.stats().density;
  assert.ok(low < 1 && h.stats().slow >= 1, `density ${low}`);
  step = 0;
  const after = count();
  assert.ok(after < before, `${after} < ${before} canvas calls`);
  for (let i = 0; i < 100; i++) count();
  assert.equal(h.stats().density, low, 'still the lowered share after 100 quiet frames');
  for (let i = 0; i < 400; i++) count();
  assert.ok(h.stats().density > low, 'back up after a long quiet run');
  step = 1;
  for (let i = 0; i < 60; i++) count();
  assert.equal(h.stats().density, 0, 'too slow even for an eighth: none');
  assert.equal(count(), 0, 'and nothing is drawn while it is paused');
  h.off();
});

test('no shape can throw: every moment of a minute, every kind, no negative radius, only finite numbers', () => {
  for (const biome of ['temperate', 'snow', 'ash', 'sand', 'mist']) {
    const tiles = block(biome, 3);
    for (let t = 0; t < 60; t += 0.11) {
      const ctx = fakeCtx();
      assert.doesNotThrow(() => paintTileWeather(ctx, view({ tiles, t, turn: WET + t / 12 })), `${biome} t ${t.toFixed(2)}`);
      for (const [x, y] of ctx.log.points) assert.ok(Number.isFinite(x) && Number.isFinite(y), `${biome}: ${x}, ${y}`);
      assert.equal(ctx.globalAlpha, 1, 'the context is left as it was found');
    }
  }
});

test('the demo starts it from the one lazy chunk (not first-load), demo only, behind ?tileweather=off and ?tiles=off; no sound; no player text', () => {
  const app = src('../demo/src/page-app.mjs'), lazy = src('../demo/src/pathfx-lazy.mjs');
  assert.match(lazy, /^export \{ installTileWeather \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/map\/tileweather\.mjs';$/m);
  assert.match(app, /^const tileWeatherOff = tileSwitchOff\('tileweather'\);$/m);
  assert.match(app, /^if \(globalThis\.document && !tileWeatherOff\) pathFxChunk\(\)\.then\(\(\{ installTileWeather \}\) => \{ globalThis\.__wyllsTileWeather = installTileWeather\(pageFx, \{ turn: \(\) => fstate\.FS\.nowBell \?\? 0, selected: /m);
  assert.ok(TILE_SWITCHES.includes('tileweather'));
  assert.equal(tileSwitchOff('tileweather', '?tileweather=off'), true);
  assert.equal(tileSwitchOff('tileweather', '?tiles=off'), true);
  assert.equal(tileSwitchOff('tileweather', '?tilefx=off'), false, 'tile-fx off leaves the weather on');
  assert.equal(tileSwitchOff('tilefx', '?tileweather=off'), false, 'and the other way round');
  // demo only: no module of the shared page (local play, the devnet page) names it; no static import in the demo's entry
  assert.doesNotMatch(app, /from '[^']*map\/tileweather\.mjs'/);
  for (const f of ['map/sprites.mjs', 'map/fmap.mjs', 'app.mjs', 'fx/index.mjs', 'fx/engine.mjs', 'fx/idle.mjs', 'map/tilefx.mjs'])
    assert.doesNotMatch(src(`../../permutation-server/web/frontier/${f}`), /tileweather/, f);
  // its closure: the map's geometry only
  assert.deepEqual([...SRC.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]), ['../../map.mjs']);
  // no sound, and nothing a player reads (so no word to translate, and never the word the page must not say)
  assert.doesNotMatch(SRC, /audio|sound\(|Audio|speechSynthesis/);
  assert.doesNotMatch(SRC, /fillText|strokeText|textContent|innerHTML|aria-/);
  // every mark is a stamp or a small rect: no stroke, no gradient a frame, no long path (measured: a screen-wide path costs ms)
  assert.doesNotMatch(SRC, /ctx\.stroke\(|ctx\.create(Linear|Radial)Gradient|ctx\.ellipse|ctx\.rect\(/);
  assert.doesNotMatch(SRC.replace(/^\s*\/\/.*$/gm, ''), /season/i);
});
