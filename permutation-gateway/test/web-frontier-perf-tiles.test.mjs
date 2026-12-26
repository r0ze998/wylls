// perf-tiles (manager-1800, 2026-12-09): the spectator's near view drew 25–35 % longer with the tile work (#613) on —
// loop-play79 LP79-3. The cost was per sprite (the near view draws ~5,000 a frame, ~580 more with the tiles): a key
// string built for every tree and prop, the species of every wood tree and the climate of every tile worked out again,
// and every piece drawn from a canvas. The fixes keep every value and every pixel the same:
//   - map/relief.mjs reliefSprite: kept per kind / variant / size step in arrays (no key string); pieces handed on as
//     ImageBitmaps (settled) — the same pixels (checked in Chrome and Chromium: evidence/perf-tiles/logs/ident.txt)
//   - map/sprites.mjs tpCut: kept per picture / box / width (no key string), handed on as ImageBitmaps; image(): the
//     sprites that are here by set / size / name (no key string per ask)
//   - map/tileprops-scatter.mjs: a wood's species kept per tree; map/tilelook.mjs: the climate kept per tile
//   - map/tilelook.mjs tint and map/tilefx.mjs's soft sprites: handed on as ImageBitmaps
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { settled, reliefSprite } from '../../permutation-server/web/frontier/map/relief.mjs';
import { tpCut } from '../../permutation-server/web/frontier/map/sprites.mjs';
import { tilePropsFor, woodSpecies, WOOD_SCALE, TILE_PROP_SIZE, TILE_BIOMES } from '../../permutation-server/web/frontier/map/tileprops-scatter.mjs';
import { biomeAt, createTileLook } from '../../permutation-server/web/frontier/map/tilelook.mjs';

const src = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');

test('settled: an ImageBitmap where the canvas gives one up; the canvas itself where it cannot, or where giving up throws', () => {
  const bitmap = { width: 3, height: 4 };
  assert.equal(settled({ width: 3, height: 4, transferToImageBitmap: () => bitmap }), bitmap);
  const page = { width: 3, height: 4, getContext: () => null };
  assert.equal(settled(page), page);
  const broken = { transferToImageBitmap: () => { throw new Error('detached'); } };
  assert.equal(settled(broken), broken);
  assert.equal(settled(null), null);
});

// (the pieces are kept for the module's life — a null too, as before — so this test asks for the leaf only; the next one, with a canvas, the fir and the mountain)
test('reliefSprite without a canvas: null for every step and variant (as before), and asked again it is still null', () => {
  for (const kind of ['leaf']) for (const px of [1, 9.7, 10, 60, 224, 500, NaN]) for (const v of [0, 1, 2, 5, -1]) {
    assert.equal(reliefSprite(kind, px, v), null);
    assert.equal(reliefSprite(kind, px, v), null);
  }
  assert.equal(reliefSprite('nothing', 40, 0), null);
});

test('reliefSprite with a canvas: one piece per kind, variant and size step (the steps as before: the first at or above 97 % of px)', () => {
  const made = [];
  const was = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class {
    constructor(w, h) { this.width = w; this.height = h; made.push(this); }
    getContext() { const noop = () => {}; return new Proxy({}, { get: (_, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop: noop }) : noop), set: () => true }); }
    transferToImageBitmap() { return { bitmapOf: this }; }
  };
  try {
    const STEPS = [10, 14, 20, 28, 38, 52, 70, 94, 126, 168, 224];
    const stepOf = px => STEPS.find(s => s >= px * 0.97) ?? STEPS.at(-1);
    for (const px of [3, 10.3, 14.4, 30, 99, 168, 300]) {
      const a = reliefSprite('fir', px, 4), b = reliefSprite('fir', px, 1);
      assert.ok(a && a.cv?.bitmapOf, 'handed on as the bitmap of its canvas');
      assert.equal(a, b, 'variant 4 and 1 are the same piece, the same step');
      // (the canvas is as large as its step asks: the step chosen as SIZES.find did)
      const r = stepOf(px);
      assert.equal(a.cv.bitmapOf.width, Math.ceil(a.w * r));
    }
    const n = made.length;
    reliefSprite('fir', 30, 1); reliefSprite('mountain', 30, 0); reliefSprite('mountain', 30, 0);
    assert.equal(made.length, n + 1, 'only the new mountain piece is made; the rest come from the arrays');
  } finally { if (was === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = was; }
});

test('tpCut: one cut per picture, box and width step, handed on as a bitmap; null near the sprite\'s own size (as before)', () => {
  const was = globalThis.OffscreenCanvas;
  let made = 0;
  globalThis.OffscreenCanvas = class {
    constructor(w, h) { this.width = w; this.height = h; made++; }
    getContext() { return { drawImage() {}, set imageSmoothingEnabled(v) {}, set imageSmoothingQuality(v) {} }; }
    transferToImageBitmap() { return { cutOf: this }; }
  };
  try {
    const pic = { width: 176, height: 208 }, box = [20, 10, 60, 100], other = [20, 10, 60, 100];
    const a = tpCut(pic, box, 2, 40), b = tpCut(pic, box, 2, 41);
    assert.ok(a?.cutOf, 'a bitmap');
    assert.equal(a.cutOf.width, 52, 'the step at or just above 97 % of the width on screen');
    assert.equal(a, b, 'the same step: the same cut');
    assert.equal(made, 1);
    assert.notEqual(tpCut(pic, other, 2, 40), a, 'kept per box array (the roster gives each prop its own)');
    assert.equal(tpCut(pic, box, 2, 70), null, 'about the sprite\'s own size (80 px): drawn as it is');
    assert.equal(tpCut(null, box, 2, 40), null);
  } finally { if (was === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = was; }
});

test('a wood\'s species, kept per tree, are the species woodSpecies gives — for every biome, asked twice', () => {
  let woods = 0;
  for (const biome of TILE_BIOMES) for (let q = -30; q < 30; q += 3) for (let r = -30; r < 30; r += 2) {
    const tp = tilePropsFor(q, r, 'forest', () => 'forest', biome);
    if (!tp?.wood) continue;
    woods++;
    for (let i = 0; i < 27; i++) {
      const id = woodSpecies(q, r, i, biome), got = tp.wood(i);
      assert.deepEqual(got, id ? { id, s: WOOD_SCALE[id] ?? TILE_PROP_SIZE.wood } : null);
      assert.equal(tp.wood(i), got, 'the second ask is the kept answer');
    }
  }
  assert.ok(woods > 100);
});

test('the look\'s climate, kept per tile, is biomeAt\'s — over 40,000 tiles, asked twice, home tiles temperate', () => {
  const look = createTileLook();
  for (let pass = 0; pass < 2; pass++) for (let q = -100; q < 100; q++) for (let r = -100; r < 100; r++) {
    const b = biomeAt(q, r);
    assert.equal(look.of(q, r).b, b === 'temperate' ? '' : b);
  }
  assert.equal(look.of(3, 4, false, true).b, '');
});

test('source: no key string per relief piece, per cut or per sprite asked; the pieces are handed on settled', () => {
  const relief = src('map/relief.mjs'), sprites = src('map/sprites.mjs'), look = src('map/tilelook.mjs'), fx = src('map/tilefx.mjs');
  assert.doesNotMatch(relief, /const key = `\$\{kind\}\|\$\{r\}\|\$\{v\}`/);
  assert.match(relief, /const out = \{ cv: settled\(cv\), ox: B\.left/);
  assert.doesNotMatch(sprites, /const k = `\$\{b\[0\]\},\$\{b\[1\]\},\$\{b\[2\]\},\$\{b\[3\]\}\|\$\{w\}`/);
  assert.match(sprites, /const out = c \? settled\(cv\) : null;/);
  assert.match(sprites, /const hit = byName\.get\(name\);\n    if \(hit\) return hit;/);
  assert.match(look, /out = settledTint\(cv\);/);
  assert.match(fx, /c\.transferToImageBitmap\(\)/);
});
