// test-gaps-63 (2026-12-10): what CI let through in tile-fields-biome (#625, merge train 9; map/tilefields.mjs).
// web-frontier-tile-fields-biome.test.mjs runs the yard (woodcutter / quarry / mine on biome land) only where no canvas
// can be made, so the yard's whole canvas path — its size and transform, the painter's seed, clear pixels, the alpha
// handed to yardPixel, the read-once / keep-on-another canvas, its cache and where it is laid on the tile — never ran.
// Here a stand-in OffscreenCanvas runs it. Also yardPixel's thresholds and the rock blend's exact numbers, the ash
// fields' crimson fire colours, and the temperate yard. Key-free, no network, no timers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTileFields, yardPixel, fieldPixel, ASH_FIELD } from '../../permutation-server/web/frontier/map/tilefields.mjs';
import { PALETTE } from '../../permutation-server/web/frontier/map/tilelook.mjs';
import { paintLandUse } from '../../permutation-server/web/frontier/map/landuse.mjs';

const RADIUS = 44, SCALE = 3, N = RADIUS * 2 * SCALE;   // map.mjs RADIUS; the yard canvas: 3 canvas px a world unit

// A stand-in OffscreenCanvas: the context records its transform at each call; the painter writes pixels through `px`.
function withCanvas(fn) {
  const had = globalThis.OffscreenCanvas, made = [];
  globalThis.OffscreenCanvas = class {
    constructor(w, h) { this.width = w; this.height = h; this.data = new Uint8ClampedArray(w * h * 4); this.log = []; made.push(this); }
    getContext() {
      const cv = this; let tf = [1, 0, 0, 1, 0, 0];
      return {
        canvas: cv,
        setTransform(...m) { tf = m; },
        get tf() { return tf; },
        getImageData(x, y, w, h) { cv.log.push(['get', w, h, [...tf]]); return { data: Uint8ClampedArray.from(cv.data) }; },
        putImageData(im) { cv.log.push(['put', [...tf]]); cv.data = Uint8ClampedArray.from(im.data); },
        drawImage(src) { cv.log.push(['draw', src]); cv.data = Uint8ClampedArray.from(src.data); },
      };
    }
  };
  try { return fn(made); } finally { if (had) globalThis.OffscreenCanvas = had; else delete globalThis.OffscreenCanvas; }
}

// three pixels the "painter" writes: [0] an opaque quarry face, [1] translucent trodden ground, [2] clear
const FACE = [0xe4, 0xdc, 0xc4, 255], TROD = [160, 128, 82, 120], CLEAR = [228, 228, 228, 0];   // (clear but pale grey: stone if it were read)
function painter(calls) {
  return (c, x, y, seed) => {
    calls.push({ x, y, seed, tf: [...c.tf] });
    c.canvas.data.set([...FACE, ...TROD, ...CLEAR], 0);
  };
}

test('the yard on biome land: a 264 px canvas, painted once at 3 px a unit about its centre with the picture\'s seed', () => withCanvas((made) => {
  const lu = createTileFields(), calls = [], laid = [];
  const g = { drawImage: (...a) => laid.push(a) };
  const t = { x: 500, y: -300 };
  assert.equal(lu(g, { t, kind: 'quarry', seed: 4242 }, 'snow', painter(calls), () => null, () => {}), true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { x: 0, y: 0, seed: 4242, tf: [SCALE, 0, 0, SCALE, RADIUS * SCALE, RADIUS * SCALE] });
  assert.equal(made.length, 2, 'read on one canvas, kept on another');
  assert.deepEqual([made[0].width, made[0].height, made[1].width, made[1].height], [N, N, N, N]);
  // read whole, written back with the transform reset (putImageData would be placed by it otherwise)
  assert.deepEqual(made[0].log.find(e => e[0] === 'get').slice(1, 3), [N, N]);
  assert.deepEqual(made[0].log.find(e => e[0] === 'put')[1], [1, 0, 0, 1, 0, 0]);
  // laid on the tile: centred on it, one hex across, and it is the kept canvas (never the one read from)
  assert.equal(laid.length, 1);
  const [img, x, y, w, h] = laid[0];
  assert.equal(img, made[1], 'the kept canvas');
  assert.notEqual(img, made[0], 'not the canvas read with willReadFrequently');
  assert.deepEqual([x, y, w, h], [t.x - RADIUS, t.y - RADIUS, RADIUS * 2, RADIUS * 2]);
}));

test('the yard\'s pixels: yardPixel with each pixel\'s own alpha; clear pixels untouched', () => withCanvas((made) => {
  const lu = createTileFields();
  assert.equal(lu({ drawImage() {} }, { t: { x: 0, y: 0 }, kind: 'mine', seed: 1 }, 'ash', painter([]), () => null, () => {}), true);
  const d = made[1].data, px = a => [...Uint8ClampedArray.from(a)];   // (the canvas stores bytes as ImageData does)
  assert.deepEqual([...d.slice(0, 3)], px(yardPixel(...FACE, 'ash')), 'the face takes the basalt');
  assert.deepEqual([...d.slice(4, 7)], px(yardPixel(...TROD, 'ash')), 'translucent ground: alpha 120 handed on');
  assert.notDeepEqual([...d.slice(4, 7)], px(yardPixel(TROD[0], TROD[1], TROD[2], 255, 'ash')), 'alpha matters for this pixel');
  assert.deepEqual([...d.slice(8, 12)], CLEAR, 'a clear pixel keeps its colour');
}));

test('the yard cache: one canvas per kind, seed and biome; asked again → no new canvas, no new paint', () => withCanvas((made) => {
  const lu = createTileFields(), calls = [], paint = painter(calls), g = { drawImage() {} };
  const ask = (kind, seed, biome) => lu(g, { t: { x: 0, y: 0 }, kind, seed }, biome, paint, () => null, () => {});
  ask('quarry', 1, 'snow'); ask('quarry', 1, 'snow'); ask('quarry', 1, 'snow');
  assert.equal(calls.length, 1); assert.equal(made.length, 2);
  ask('quarry', 1, 'ash');
  assert.equal(calls.length, 2, 'another biome: another yard'); assert.equal(made.length, 4);
  ask('quarry', 2, 'snow'); ask('timber', 1, 'snow');
  assert.equal(calls.length, 4);
  ask('quarry', 1, 'snow'); ask('quarry', 1, 'ash');
  assert.equal(calls.length, 4, 'the earlier yards are still kept');
}));

test('a yard on temperate land (or an unknown biome) is left to landuse.mjs, even with a canvas', () => withCanvas((made) => {
  const lu = createTileFields(), calls = [], laid = [];
  for (const b of ['', 'temperate', 'lava']) assert.equal(lu({ drawImage: (...a) => laid.push(a) }, { t: { x: 0, y: 0 }, kind: 'timber', seed: 3 }, b, painter(calls), () => null, () => {}), false, `'${b}'`);
  assert.equal(calls.length, 0); assert.equal(made.length, 0); assert.equal(laid.length, 0);
}));

test('yardPixel thresholds: dark ink under 36, pale stone over 150 with saturation under 70, grey under 28, translucent earth only', () => {
  const rock = PALETTE.snow.rock, ground = PALETTE.snow.ground[1];
  const same = (p, a = 255) => assert.deepEqual(yardPixel(p[0], p[1], p[2], a, 'snow'), p, `${p} ${a}: untouched`);
  same([30, 30, 30]);                 // lum 30 < 36: the adit's dark
  same([120, 100, 90]);               // saturation 30, lum < 150: neither stone nor (opaque) earth
  same([140, 100, 60]);               // brown, opaque: wood stays
  const lean = yardPixel(140, 100, 60, 199, 'snow');
  assert.deepEqual(lean.map(Math.round), [140, 100, 60].map((v, k) => Math.round(v + (ground[k] - v) * 0.5)), 'alpha 199: trodden ground');
  // stone: the biome's rock at its own lightness (rock[0..2] over lum 40..230), a third of its own light kept (0.35)
  const stone = (r, g, b) => {
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b, t = Math.min(1, Math.max(0, (lum - 40) / 190)) * 2, i = t < 1 ? 0 : 1, f = t - i;
    return [r, g, b].map((v, k) => { const m = rock[i][k] + (rock[i + 1][k] - rock[i][k]) * f; return m + (v - m) * 0.35; });
  };
  for (const p of [[200, 180, 150], [60, 60, 60], [128, 128, 128], [228, 228, 228], [250, 245, 240], [100, 110, 120]]) {
    const got = yardPixel(p[0], p[1], p[2], 255, 'snow'), want = stone(...p);
    got.forEach((v, k) => assert.ok(Math.abs(v - want[k]) < 1e-9, `${p}: stone ${got} vs ${want}`));
  }
  // the blend is not the rock alone: a dark and a light grey of the same rock band differ by more than the ramp step
  assert.notDeepEqual(yardPixel(60, 60, 60, 255, 'snow').map(Math.round), rock[0].map(Math.round));
});

test('ash fields: crimson and orange fire colours (hue ≥ 330 or ≤ 48) both take the deep indigo band; dull reds the earth band', () => {
  const hueOf = ([r, g, b]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return -1; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
  for (const fire of [[220, 20, 60], [200, 30, 90], [230, 120, 30], [200, 60, 40]]) {
    const out = fieldPixel(...fire, 'ash');
    assert.ok(Math.abs(hueOf(out) - ASH_FIELD.fire.hue) < 1.5, `${fire} → hue ${hueOf(out)} (fire band ${ASH_FIELD.fire.hue})`);
  }
  for (const earth of [[120, 110, 100], [90, 60, 140], [60, 120, 60]]) {
    const out = fieldPixel(...earth, 'ash');
    assert.ok(Math.abs(hueOf(out) - ASH_FIELD.earth.hue) < 1.5, `${earth} → hue ${hueOf(out)} (earth band ${ASH_FIELD.earth.hue})`);
  }
});

test('paintLandUse: no context, or one without save (a test page), paints nothing and throws nothing', () => {
  let asked = 0;
  const list = [{ t: { x: 0, y: 0 }, kind: 'field', seed: 1 }];
  for (const g of [null, undefined, {}, { drawImage() {} }]) assert.doesNotThrow(() => paintLandUse(g, list, { own: () => { asked++; return true; } }));
  assert.equal(asked, 0);
});
