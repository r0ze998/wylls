// test-gaps-62 (manager-1800, 12-10): what CI let through in the map work of merge trains 6–11 —
//   multitile-bld (#649): the selection fades a building only when a TILE is selected (a province pick does not); the
//     recorder's matrix is read afresh after every transform; an empty settlement site is never covered; the painter's
//     kept cut-outs are capped (12);
//   tile-weather (#634, #654): a hidden page draws nothing; the selected tile is matched by its province too (p, q AND
//     idx); the probe's at() answers null on a village, a camp, a path building and a building plot, as the painter;
//   demo-sea (#631): SEA_BAND's numbers as literals; the sea's bitmap cache is left as it was when a bitmap can never fit;
//   fix-0730-tiles (#643): a nation index past the six leaves a banner as it is; the banner red needs its saturation; a
//     path entry's nation tint is kept only for 0..5.
// All visual only; no world, rule or record is read. Node has no canvas: stand-ins where a canvas is needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planBig, createBigBuildings, recordFront } from '../../permutation-server/web/frontier/map/bigbld.mjs';
import { PATH_ART, setPathLayer, pathTilesNow } from '../../permutation-server/web/frontier/map/pathtiles.mjs';
import { PROVINCE_TILES } from '../../permutation-server/web/frontier/fgeo.mjs';
import { startBigBuildings } from '../demo/src/bigbld-hud.mjs';
import { installTileWeather, paintTileWeather } from '../../permutation-server/web/frontier/map/tileweather.mjs';
import { SEA_BAND, createTileSea } from '../../permutation-server/web/frontier/map/tilesea.mjs';
import { bannerRed, bannerSprite } from '../../permutation-server/web/frontier/map/pathink.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');

// ------------------------------------------------------------------ multitile-bld
test('bigbld: the selection fades a building only for a selected TILE — a province pick is not a tile selection', () => {
  const sets = [];
  const FS = { selected: null };
  const stop = startBigBuildings({ set: b => sets.push(b), FS });
  try {
    const big = sets[0];
    assert.ok(big && typeof big.selected === 'function');
    FS.selected = { p: 1, q: 2, idx: 7, kind: 'province' };
    assert.equal(big.selected(), null, 'a province pick: nothing faded');
    FS.selected = { p: 1, q: 2, idx: 7, kind: 'tile' };
    assert.deepEqual(big.selected(), FS.selected);
    FS.selected = { p: 1, q: 2, idx: 7 };
    assert.deepEqual(big.selected(), FS.selected, 'a tap stores no kind: still a tile');
    FS.selected = { p: 1, q: 2, idx: null, kind: 'tile' };
    assert.equal(big.selected(), null);
  } finally { stop(); }
});

test('bigbld recordFront: the relative matrix is read afresh after each transform (a moved draw is a different record)', () => {
  const pic = { name: 'p' };
  const a = recordFront(g => { g.drawImage(pic, 0, 0); g.translate(10, 0); g.drawImage(pic, 0, 0); }, {});
  const b = recordFront(g => { g.drawImage(pic, 0, 0); g.drawImage(pic, 0, 0); }, {});
  assert.equal(a.sig, b.sig, 'the same calls');
  assert.equal(a.rel.length, 12);
  assert.deepEqual(a.rel.slice(0, 6), b.rel.slice(0, 6));
  assert.notDeepEqual(a.rel.slice(6), b.rel.slice(6), 'the second draw, translated, has its own matrix');
  assert.equal(a.rel[10] - b.rel[10], 10, 'moved 10 px along x');
  // a save/restore round a transform puts the old matrix back for the next draw
  const c = recordFront(g => { g.save(); g.scale(2, 2); g.drawImage(pic, 0, 0); g.restore(); g.drawImage(pic, 0, 0); }, {});
  assert.deepEqual(c.rel.slice(6), b.rel.slice(6));
  assert.notDeepEqual(c.rel.slice(0, 6), b.rel.slice(0, 6));
});

// the real painter (map/sprites.mjs SpriteArt.paint), as web-frontier-bigbld.test.mjs drives it
class Scratch {
  constructor(w, h) { this.width = w; this.height = h; this.log = []; }
  getContext() {
    const c = this, grad = { addColorStop() {} };
    return (c.ctx ??= new Proxy({ canvas: c, createLinearGradient: () => grad, createRadialGradient: () => grad, getTransform: () => null, measureText: () => ({ width: 10 }) }, {
      get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'drawImage') c.log.push(a[0]?.name ?? '?'); }),
      set: () => true,
    }));
  }
}
async function bigPainter() {
  const { SpriteArt, setBigBuildings } = await import('../../permutation-server/web/frontier/map/sprites.mjs');
  const NAMES = ['Grassland', 'Forest', 'Mountain', 'Hills', 'Plains', 'Water'];
  const entry = { p: 2, q: 0, terrain: Array(PROVINCE_TILES).fill(0), sites: [], names: NAMES, rec: null, fog: 'clear', prov: null };
  let last = null;
  const art = new SpriteArt({ onLoad: () => {}, onTick: () => {} });
  const pics = new Map();
  art.image = (set, size, name) => { const k = `${set}/${name}`; if (!pics.has(k)) pics.set(k, { set, name }); return pics.get(k); };
  const paint = () => {
    const drawn = [];
    const g = new Proxy({ getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), measureText: () => ({ width: 10 }) }, {
      get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'drawImage') drawn.push(`${a[0]?.set}/${a[0]?.name}`); }), set: () => true,
    });
    art.paint(g, [entry], { zoom: 1, sea: true, part: 'props', up: null });
    return drawn;
  };
  const hook = () => setBigBuildings({ ...createBigBuildings(), plan: (tiles, o) => (last = planBig(tiles, o)) });
  const anchor = () => [...(last ?? new Map()).values()].find(e => e.role === 'anchor') ?? null;
  return { art, paint, hook, anchor, off: () => setBigBuildings(null) };
}
const inner = (art) => {
  const T = art.modelNow.tiles, by = new Map(T.map(t => [`${t.q},${t.r}`, t]));
  return T.find(t => [[-2, 0], [-1, 0], [1, 0], [2, 0], [3, 0], [0, -1], [1, -1], [0, 1], [-1, 1], [2, -1], [2, 1], [1, 1], [-1, -1], [0, 2]].every(([a, b]) => by.get(`${t.q + a},${t.r + b}`))) ?? null;
};

test('bigbld painter: an empty settlement site is never covered — the next placement, or the one-hex art', async () => {
  const had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = Scratch;
  let P = null;
  try {
    P = await bigPainter();
    P.paint();
    const t = inner(P.art), at = (dq, dr) => P.art.modelNow.byHex.get(`${t.q + dq},${t.r + dr}`);
    setPathLayer('tg62-bigbld', [{ p: t.p, q: t.pq, tile: t.idx, id: 'council_1' }]);
    P.hook();
    P.paint();
    const key = e => e.foot.map(u => `${u.q - t.q},${u.r - t.r}`).sort();
    assert.deepEqual(key(P.anchor()), ['0,0', '1,0'], 'free land: the hall takes its right neighbour');
    at(1, 0).site = 3;   // an empty site (no holding: state unset)
    P.paint();
    assert.deepEqual(key(P.anchor()), ['-1,0', '0,0'], 'the right neighbour is a settlement site: the left one');
    at(-1, 0).site = 4;
    P.paint();
    assert.equal(P.anchor(), null, 'both neighbours are sites: the one-hex art');
  } finally {
    setPathLayer('tg62-bigbld', []);
    P?.off();
    if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had;
  }
});

test('bigbld painter: its kept cut-outs are capped at 12 (oldest dropped), source line held', () => {
  assert.match(src('../../permutation-server/web/frontier/map/sprites.mjs'), /if \(!hit\) \{ cache\.set\(ck, \(hit = \{ cv, at \}\)\); if \(cache\.size > 12\) cache\.delete\(cache\.keys\(\)\.next\(\)\.value\); \}/);
});

// ------------------------------------------------------------------ tile-weather
const R = 44, SQRT3 = Math.sqrt(3), FL = 0.76;
const tileAt = (q, r, biome, more = {}) => ({ q, r, x: SQRT3 * R * (q + r / 2), y: R * 1.5 * r * FL, name: 'plains', cloud: false, lv: 3, fog: 'clear', p: 0, pq: 0, idx: (q + 50) * 100 + (r + 50), lk: { b: biome }, ...more });
const block = (biome, n = 2, more = () => ({})) => { const out = []; for (let q = -n; q <= n; q++) for (let r = -n; r <= n; r++) out.push(tileAt(q, r, biome, more(q, r))); return out; };
const view = (over = {}) => ({ t: 3.7, zoom: 1, px: 1, mode: 'reduced', view: { x: 0, y: 0, zoom: 1 }, size: { width: 1440, height: 900 }, invalidate() {}, turn: 0, ...over });
const ctx = () => new Proxy({ globalAlpha: 1 }, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });

test('weather: the selected tile is matched by its province too — the same p and idx in another province keeps its weather', () => {
  const tiles = block('mist');
  const all = paintTileWeather(ctx(), view({ tiles }));
  assert.equal(all, 25, 'reduced motion: a still bank on every mist tile');
  const t = tiles[12];
  assert.equal(paintTileWeather(ctx(), view({ tiles, selected: { p: t.p, q: t.pq, idx: t.idx } })), 24, 'the selected tile is kept clear');
  assert.equal(paintTileWeather(ctx(), view({ tiles, selected: { p: t.p, q: t.pq + 1, idx: t.idx } })), 25, 'another province\'s tile of the same index: not this one');
});

test('weather: a hidden page draws nothing (and asks no frame); shown again, it draws', () => {
  const painters = {}, fx = { onPaint(layer, fn) { painters[layer] = fn; return () => { delete painters[layer]; }; } };
  const had = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const timers = [], was = globalThis.setTimeout;
  globalThis.setTimeout = (f, ms) => { timers.push(ms); return 1; };
  try {
    Object.defineProperty(globalThis, 'document', { value: { hidden: true }, configurable: true, writable: true });
    const h = installTileWeather(fx, { now: () => 0 });
    const tiles = block('mist');
    assert.equal(painters.over(ctx(), view({ tiles, mode: 'full' })), 0, 'hidden: nothing');
    assert.equal(timers.length, 0, 'hidden: no frame asked');
    assert.equal(h.stats().tiles, 0);
    globalThis.document.hidden = false;
    assert.ok(painters.over(ctx(), view({ tiles, mode: 'full' })) > 0, 'shown: the weather');
    h.off();
  } finally {
    globalThis.setTimeout = was;
    if (had) Object.defineProperty(globalThis, 'document', had); else delete globalThis.document;
  }
});

test('weather probe at(): null on a village, a camp, a path building, the large own village and a building plot', () => {
  const painters = {}, fx = { onPaint(layer, fn) { painters[layer] = fn; return () => {}; } };
  const plot = tileAt(1, 1, 'mist');
  const h = installTileWeather(fx, { now: () => 0, plots: () => [{ p: plot.p, q: plot.pq, tile: plot.idx }] });
  const tiles = block('mist');
  painters.over(ctx(), view({ tiles }));
  const open = tileAt(0, 0, 'mist');
  assert.ok(h.at(open), 'open mist land has weather');
  assert.equal(h.at(tileAt(0, 0, 'mist', { site: 2, state: 1 })), null, 'a village');
  assert.equal(h.at(tileAt(0, 0, 'mist', { camp: true })), null, 'a camp');
  assert.equal(h.at(tileAt(0, 0, 'mist', { path: ['council_1'] })), null, 'a path building');
  assert.equal(h.at(tileAt(0, 0, 'mist', { hero: true })), null, 'the large own village');
  assert.equal(h.at(plot), null, 'a building plot of the board record');
  assert.ok(h.at(tileAt(0, 0, 'mist', { site: 2 })), 'an empty site is open land');
  h.off();
});

// ------------------------------------------------------------------ demo-sea
test('demo-sea: SEA_BAND is near 2, far 3, share [1, 1, 1, 0.6] (the reach the docs give)', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(SEA_BAND)), { near: 2, far: 3, share: [1, 1, 1, 0.6] });
  assert.ok(Object.isFrozen(SEA_BAND) && Object.isFrozen(SEA_BAND.share));
});

test('demo-sea room(): a bitmap that can never fit drops nothing from the cache', () => {
  const sea = createTileSea();
  const cache = new Map([['a', { px: 40, pass: 1 }], ['b', { px: 40, pass: 2 }]]);
  const r = sea.room(cache, 80, 500, 10, 100);
  assert.deepEqual(r, { ok: false, used: 80 });
  assert.deepEqual([...cache.keys()], ['a', 'b'], 'nothing evicted for a bitmap over the whole budget');
  // control: one that fits after the oldest goes
  const r2 = sea.room(cache, 80, 50, 10, 100);
  assert.deepEqual(r2, { ok: true, used: 40 });
  assert.deepEqual([...cache.keys()], ['b']);
});

// ------------------------------------------------------------------ fix-0730-tiles: banners and path tints
test('banners: the render red needs its saturation; a nation index past the six leaves the sprite as it is', () => {
  assert.equal(bannerRed(204, 40, 40), true);
  assert.equal(bannerRed(150, 100, 100), false, 'a dull red-brown (saturation 0.33) is not a banner');
  assert.equal(bannerRed(140, 105, 60), false, 'wood (more green than blue)');
  const had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class {
    constructor(w, h) { this.width = w; this.height = h; }
    getContext() { const w = this.width, h = this.height; return { drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(w * h * 4).fill(200) }), putImageData() {} }; }
  };
  try {
    const img = { width: 4, height: 4 };
    assert.notEqual(bannerSprite(img, 2), img, 'control: a nation 0..5 is recoloured (a canvas of its own)');
    for (const n of [6, 7, -1, 1.5, null]) assert.equal(bannerSprite(img, n), img, `nation ${n}: unchanged`);
  } finally { if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had; }
});

test('path tints: an entry\'s nation is kept only for 0..5 (the castle holder\'s colour), else the tile has none', () => {
  const id = Object.keys(PATH_ART)[0];
  try {
    setPathLayer('tg62-tint', [{ p: 9, q: 9, tile: 1, id, n: 6 }, { p: 9, q: 9, tile: 2, id, n: -1 }, { p: 9, q: 9, tile: 3, id, n: 2 }, { p: 9, q: 9, tile: 4, id, n: 0 }]);
    const tint = pathTilesNow().tintByTile;
    assert.equal(tint.get('9,9,3'), 2);
    assert.equal(tint.get('9,9,4'), 0);
    assert.equal(tint.has('9,9,1'), false, 'nation 6: no tint');
    assert.equal(tint.has('9,9,2'), false, 'nation -1: no tint');
  } finally { setPathLayer('tg62-tint', []); }
});
