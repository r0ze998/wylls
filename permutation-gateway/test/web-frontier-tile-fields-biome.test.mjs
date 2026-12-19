// tile-fields-biome (2026-12-08, owner Q-VPR608-3 (b)): village fields and yards wear their biome (map/tilefields.mjs).
// Pins: the sprites exist for every biome and size; the picker is a pure function of the picture's seed; temperate
// land (the viewer's home province: the painter's look) is left to landuse.mjs; a missing sprite falls back; the
// module is lazy; the switch; and landUse (WHICH tiles are worked) does not know any of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { FIELD_BIOMES, FIELD_LAYOUTS, MIST_FIELD, ASH_FIELD, fieldSprite, fieldPixel, gradeField, yardPixel, createTileFields } from '../../permutation-server/web/frontier/map/tilefields.mjs';
import { BIOMES, PALETTE, LAVA_DIM, HOME_REACH, biomeAt, createTileLook, gradePixel } from '../../permutation-server/web/frontier/map/tilelook.mjs';
import { landUse, paintLandUse } from '../../permutation-server/web/frontier/map/landuse.mjs';
import { TILE_SWITCHES, tileSwitchOff } from '../../permutation-server/web/frontier/map/tileswitch.mjs';
import { startTileLook } from '../demo/src/tilelook-start.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const WEB = '../../permutation-server/web/frontier/';
const ART = new URL(`${WEB}art/fields/`, import.meta.url);

test('art/fields: two layouts for every tile-art biome in the three sizes, nothing else, under 160 KiB', () => {
  assert.deepEqual([...FIELD_BIOMES].sort(), [...BIOMES].sort(), 'a field look for every biome tile-art has');
  let bytes = 0;
  for (const size of ['@0.5x', '@1x', '@2x']) {
    const want = FIELD_BIOMES.flatMap(b => Array.from({ length: FIELD_LAYOUTS }, (_, i) => `field_${b}_${i + 1}.webp`)).sort();
    assert.deepEqual(readdirSync(new URL(`${size}/`, ART)).sort(), want, `${size}: the sprites the picker can name, no temperate set`);
    for (const f of want) bytes += statSync(new URL(`${size}/${f}`, ART)).size;
  }
  assert.ok(bytes < 160 * 1024, `art/fields is ${bytes} bytes`);
});

test('fieldSprite: by biome and seed alone, both layouts used, none for temperate or an unknown biome', () => {
  for (const b of FIELD_BIOMES) {
    const seen = new Set();
    for (let seed = 0; seed < 50; seed++) { const n = fieldSprite(b, seed); assert.equal(n, fieldSprite(b, seed)); assert.match(n, new RegExp(`^field_${b}_[12]$`)); seen.add(n); }
    assert.equal(seen.size, FIELD_LAYOUTS);
  }
  assert.equal(fieldSprite('', 3), null);
  assert.equal(fieldSprite('temperate', 3), null);
  assert.equal(fieldSprite('lava', 3), null);
});

test('landuse hook: a field draws its sprite on the tile; no sprite yet → false (landuse.mjs draws); temperate → false', () => {
  const lu = createTileFields(), calls = [];
  const g = { drawImage: (...a) => calls.push(['g', ...a]) }, t = { x: 100, y: 200, q: 1, r: 2 };
  const draw = (img, tt) => calls.push(['draw', img, tt]);
  const u = { t, kind: 'field', seed: 7 };
  assert.equal(lu(g, u, 'snow', () => {}, (name) => ({ name }), draw), true);
  assert.deepEqual(calls, [['draw', { name: 'field_snow_2' }, t]]);
  calls.length = 0;
  assert.equal(lu(g, u, 'snow', () => {}, () => null, draw), false, 'sprite on its way');
  assert.equal(lu(g, u, '', () => {}, (name) => ({ name }), draw), false, 'temperate');
  assert.equal(lu(g, u, 'temperate', () => {}, (name) => ({ name }), draw), false);
  assert.equal(lu({}, u, 'snow', () => {}, (name) => ({ name }), draw), false, 'a context that cannot draw');
  // a yard without a canvas to make it on (this test): left to landuse.mjs, nothing thrown
  assert.equal(lu(g, { t, kind: 'quarry', seed: 1 }, 'ash', () => { throw new Error('painter'); }, () => null, draw), false);
  assert.equal(calls.length, 0);
});

test('yardPixel: stone takes the biome\'s rock, the trodden ground leans to its earth, wood and ink stay', () => {
  for (const b of BIOMES) {
    const face = yardPixel(0xe4, 0xdc, 0xc4, 255, b), rock = PALETTE[b].rock;
    const near = (c, p) => Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]);
    assert.ok(Math.min(near(face, rock[1]), near(face, rock[2])) < near([0xe4, 0xdc, 0xc4], rock[1]) || near(face, rock[2]) < 60, `${b}: a quarry's face moves to the biome's rock`);
    assert.deepEqual(yardPixel(0x8a, 0x5f, 0x34, 255, b), [0x8a, 0x5f, 0x34], `${b}: a log stays wood`);
    assert.deepEqual(yardPixel(0x1c, 0x17, 0x12, 255, b), [0x1c, 0x17, 0x12], `${b}: the adit stays dark`);
    const earth = yardPixel(160, 128, 82, 120, b), G = PALETTE[b].ground[1];
    assert.deepEqual(earth.map(Math.round), [0, 1, 2].map(k => Math.round((([160, 128, 82])[k] + G[k]) / 2)), `${b}: the yard's ground half way to the biome's earth`);
  }
  assert.deepEqual(yardPixel(0xe4, 0xdc, 0xc4, 255, ''), [0xe4, 0xdc, 0xc4], 'temperate: untouched');
  const ash = yardPixel(0xe4, 0xdc, 0xc4, 255, 'ash'), snow = yardPixel(0xe4, 0xdc, 0xc4, 255, 'snow');
  assert.ok(ash[0] + ash[1] + ash[2] < snow[0] + snow[1] + snow[2] - 150, 'basalt is darker than a snow land\'s stone');
});

test('paintLandUse: `own` paints instead of the code-drawn picture, with the muted alpha; without it nothing changed', () => {
  const log = [];
  const g = { save() { log.push('save'); }, restore() { log.push('restore'); }, set globalAlpha(v) { log.push(`alpha ${v}`); } };
  const list = [{ t: { x: 1, y: 2, far: true }, kind: 'nothing', seed: 1 }, { t: { x: 3, y: 4 }, kind: 'nothing', seed: 2 }];
  const seen = [];
  paintLandUse(g, list, { muted: t => !!t.far, own: (g2, u, paint) => { seen.push([g2 === g, u, paint]); return true; } });
  assert.deepEqual(log, ['save', 'alpha 0.55', 'restore', 'save', 'restore']);
  assert.deepEqual(seen, [[true, list[0], undefined], [true, list[1], undefined]]);
  assert.doesNotThrow(() => paintLandUse(g, list));
  const s = src(`${WEB}map/landuse.mjs`);
  assert.match(s, /if \(!own\?\.\(g, u, PAINT\[u\.kind\]\)\) PAINT\[u\.kind\]\?\.\(g, u\.t\.x, u\.t\.y, u\.seed\);/);
});

test('which tiles are worked does not depend on the look: landUse reads no biome, no switch, no look', () => {
  const s = src(`${WEB}map/landuse.mjs`);
  assert.doesNotMatch(s, /^import[^\n]*(?:tilelook|tilefields|tileswitch)\.mjs|biomeAt|LOOK\b/m);
  assert.match(s, /^import \{ FLATTEN, RADIUS, hexPoints \} from '\.\.\/\.\.\/map\.mjs';\nimport \{ WORKED_RADIUS \} from '\.\/survey\.mjs';$/m, 'its imports are what they were');
  const tiles = new Map();
  for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) tiles.set(`${q},${r}`, { q, r, x: q, y: r, name: (q + r) % 2 ? 'plains' : 'grassland' });
  const a = landUse([{ q: 0, r: 0, tier: 2, own: false, built: null }], (q, r) => tiles.get(`${q},${r}`) ?? null);
  const b = landUse([{ q: 0, r: 0, tier: 2, own: false, built: null }], (q, r) => tiles.get(`${q},${r}`) ?? null);
  assert.deepEqual(a, b);
  assert.equal(a.length, 3);
});

test('the painter: the biome is its own look of the tile (home province stays temperate with it), sprites from art/fields, misses counted', () => {
  const s = src(`${WEB}map/sprites.mjs`);
  assert.match(s, /const lu = LOOK\?\.landuse, own = lu \? \(g2, u, paint\) => \{ const b = lookOf\(u\.t\)\?\.b; return !!b && lu\(g2, u, b, paint, \(name\) => this\.image\('fields', s\.key, name\), draw\); \} : null;/);
  assert.match(s, /paintLandUse\(g, e\.list\.filter\(u => list\.includes\(u\.t\)\), \{ muted: t => t\.lv === L2, own \}\);/);
  assert.doesNotMatch(s, /^import[^\n]*tilefields\.mjs/m, 'map/sprites.mjs (first load) does not import the lazy module');
});

test('lazy: only the demo\'s lazy starter imports map/tilefields.mjs; it imports only map/tilelook.mjs', () => {
  const s = src(`${WEB}map/tilefields.mjs`);
  assert.deepEqual(s.match(/^import .*$/gm), ["import { PALETTE, LAVA_DIM } from './tilelook.mjs';"]);
  assert.doesNotMatch(s, /Math\.random|Date\.now|localStorage|fetch\(/, 'no state, no clock, no network of its own');
  for (const f of ['../demo/src/page-app.mjs', '../demo/src/boot.mjs', `${WEB}app.mjs`, `${WEB}map/landuse.mjs`, `${WEB}map/tilebuild.mjs`, `${WEB}map/tilelook.mjs`])
    assert.doesNotMatch(src(f), /^import[^\n]*tilefields\.mjs/m, `${f} does not import it`);
  assert.match(src('../demo/src/tilelook-start.mjs'), /^import \{ createTileFields \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/map\/tilefields\.mjs';$/m);
  assert.match(src('../demo/src/pathfx-lazy.mjs'), /^export \{ startTileLook \} from '\.\/tilelook-start\.mjs';$/m);
  // buildings on tiles (#505 / #619) keep their pictures: tilebuild.mjs still takes landuse.mjs's own painters
  assert.match(src(`${WEB}map/tilebuild.mjs`), /^import \{ paintFields, paintTimber, paintQuarry, paintMine \} from '\.\/landuse\.mjs';$/m);
});

test('the switch: ?tilefields=off (or 0, or ?tiles=off, or ?tileart=off) leaves the look without `landuse`', () => {
  assert.ok(TILE_SWITCHES.includes('tilefields'));
  const start = (search) => { let got; const look = startTileLook({ search, set: l => { got = l; } }); assert.equal(got ?? null, look); return look; };
  assert.equal(typeof start('').landuse, 'function');
  assert.equal(typeof start('?lang=en&tileprops=off').landuse, 'function');
  assert.equal(start('?tilefields=off').landuse, undefined);
  assert.equal(start('?tilefields=0').landuse, undefined);
  assert.equal(start('?tiles=off'), null);
  assert.equal(start('?tileart=off'), null, 'no biomes, so no biome fields');
  assert.equal(tileSwitchOff('tileart', '?tilefields=off'), false, 'the fields switch turns nothing else off');
  assert.equal(createTileLook().landuse, undefined, 'tile-art\'s own object does not carry it');
});

// ------------------------------------------------------------------ fix-625 (2026-12-09): tiles-all round 2 on the fields
// (the dE helper is tile-integrate's: the same Machado 2009 matrices, CIELAB dE76 and nation colours as
//  web-frontier-tiles-all.test.mjs "Q-VPR608-2 (b)")
const SIM = { normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]], deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]] };
const lin = c => c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const mul = (M, v) => M.map(r => Math.min(1, Math.max(0, r[0] * v[0] + r[1] * v[1] + r[2] * v[2])));
const lab = v => { const X = [0.4124564, 0.3575761, 0.1804375], Y = [0.2126729, 0.7151522, 0.0721750], Z = [0.0193339, 0.1191920, 0.9503041]; const d = (A, w) => (A[0] * v[0] + A[1] * v[1] + A[2] * v[2]) / w; const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); const fx = f(d(X, 0.95047)), fy = f(d(Y, 1)), fz = f(d(Z, 1.08883)); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]; };
const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const NATIONS = ['#cc303b', '#31bedb', '#eac21b', '#a34cd8', '#edeee7', '#f19232', '#81242c', '#237489', '#8c721c', '#69338c', '#5f6a68', '#9c581f', '#58727e'];
const NATION_LAB = Object.keys(SIM).map(sim => NATIONS.map(n => lab(mul(SIM[sim], lin(hx(n))))));
const worstDe = (c) => { let w = Infinity; Object.keys(SIM).forEach((sim, i) => { const A = lab(mul(SIM[sim], lin(c))); for (const B of NATION_LAB[i]) w = Math.min(w, Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2])); }); return w; };

test('fix-625 mist fields: EVERY colour a sprite can hold is drawn grey-teal, dE76 >= 15 from every nation colour (normal, protanopia, deuteranopia)', () => {
  // the helper itself: the art's own colours fail (white flowers = Ember's white, the jade's dark = Ember's land)
  assert.ok(worstDe([212, 244, 228]) < 5 && worstDe([100, 108, 108]) < 5, 'the ungraded art sits on nation colours');
  let worst = Infinity, n = 0;
  for (let r = 0; r < 256; r += 15) for (let g = 0; g < 256; g += 15) for (let b = 0; b < 256; b += 15) {
    const o = fieldPixel(r, g, b, 'mist').map(Math.round);
    worst = Math.min(worst, worstDe(o)); n++;
    // grey-teal: green leads, blue close behind, red lowest, weakly coloured (not jade, not purple, not white)
    const mx = Math.max(...o), mn = Math.min(...o);
    assert.ok(o[1] === mx && o[0] === mn && o[1] - o[2] <= 12 && (mx - mn) / mx < 0.4 && mx < 215 && mn > 95, `grey-teal ${[r, g, b]} → ${o}`);
  }
  assert.equal(n, 18 ** 3);
  assert.ok(worst >= 15, `worst dE ${worst.toFixed(1)}`);
  // the measured colours of field_mist_1/2 (evidence/fix-625/check/analyse-none.txt): flowers, jade, its dark, the ink
  for (const c of [[244, 244, 236], [212, 244, 228], [220, 244, 228], [84, 108, 108], [100, 108, 108], [76, 92, 60], [20, 12, 20]])
    assert.ok(worstDe(fieldPixel(...c, 'mist').map(Math.round)) >= 15, `${c}`);
  // the same hue as the ground's regrade (tilelook.mjs gradePixel 'mistgrade' → 172°), and the picture keeps its light and dark
  assert.equal(MIST_FIELD.hue, 172);
  const hueOf = ([r, g, b]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return (60 * ((b - r) / (mx - mn) + 2) + 360) % 360; };
  assert.ok(Math.abs(hueOf(fieldPixel(212, 244, 228, 'mist')) - hueOf(gradePixel(0x56, 0x5a, 0x98, 'mist', 'mistgrade'))) < 1, 'field and ground share the hue');
  const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  assert.ok(lum(fieldPixel(244, 244, 236, 'mist')) > lum(fieldPixel(120, 180, 150, 'mist')) + 12 && lum(fieldPixel(120, 180, 150, 'mist')) > lum(fieldPixel(40, 60, 50, 'mist')) + 12, 'flowers > leaves > furrows');
});

test('Q-VTD-1 (b) ash fields: EVERY colour a sprite can hold is drawn away from Aster\'s red and every nation colour (dE76 >= 15: normal, protanopia, deuteranopia); the fire colours keep the lava\'s -30 % and turn deep indigo, the earth a dark cold grey', () => {
  assert.equal(LAVA_DIM, 0.7);
  // why: the art's red crop, and the same red × 0.7 (what fix-625 drew), sit on Aster's colours; the dark olive earth does for protanope eyes
  assert.ok(worstDe([200, 60, 40]) < 15 && worstDe([140, 42, 28]) < 15 && worstDe([104, 64, 42]) < 2 && worstDe([84, 92, 60]) < 2 && worstDe([60, 60, 52]) < 5, 'the art (and its dimmed red) sits on nation colours');
  const hsl = ([r, g, b]) => { const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, d = mx - mn; if (d < 1e-9) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); const h = mx === r / 255 ? ((g - b) / 255 / d) % 6 : mx === g / 255 ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4; return [(h * 60 + 360) % 360, s, l]; };
  const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  let worst = Infinity, n = 0, fires = 0;
  for (let r = 0; r < 256; r += 15) for (let g = 0; g < 256; g += 15) for (let b = 0; b < 256; b += 15) {
    const raw = fieldPixel(r, g, b, 'ash'), o = raw.map(Math.round), [h, s, l] = hsl(raw);
    worst = Math.min(worst, worstDe(o)); n++;
    // no red, orange, crimson or olive left: blue leads in every pixel, well over red and green
    assert.ok(o[2] > o[0] + 5 && o[2] > o[1] + 5 && o[0] >= o[1], `no warm colour ${[r, g, b]} → ${o}`);
    const fire = s > 0.5;
    if (fire) {
      fires++;
      assert.ok(Math.abs(h - ASH_FIELD.fire.hue) < 1.5 && l >= ASH_FIELD.fire.dark - 1e-6 && l <= ASH_FIELD.fire.light + 1e-6, `fire band ${[r, g, b]} → ${o}`);
      // the lava rule holds: never brighter than the art's colour × 0.7 (above the band's floor)
      if (lum([r, g, b]) * LAVA_DIM > 40) assert.ok(lum(raw) <= lum([r, g, b]) * LAVA_DIM + 1e-6, `-30 % kept ${[r, g, b]} → ${o}`);
    } else assert.ok(Math.abs(h - ASH_FIELD.earth.hue) < 4 && l >= ASH_FIELD.earth.dark - 1e-6 && l <= ASH_FIELD.earth.light + 1e-6, `earth band ${[r, g, b]} → ${o}`);
  }
  assert.equal(n, 18 ** 3);
  assert.ok(fires > 300 && fires < n / 2, `${fires} fire colours on the grid`);
  assert.ok(worst >= 15, `worst dE ${worst.toFixed(1)}`);
  // the measured colours of field_ash_1/2 (evidence/fix-625/check/analyse-field.txt): crops, embers, crimson, olive, earth, grey, ink
  for (const c of [[200, 60, 40], [164, 100, 36], [148, 92, 60], [140, 100, 60], [164, 52, 68], [172, 60, 68], [84, 92, 60], [60, 60, 52], [108, 100, 100], [52, 60, 44], [20, 12, 28]])
    assert.ok(worstDe(fieldPixel(...c, 'ash').map(Math.round)) >= 15, `${c}`);
  // which is which: the red crop, the ember and the crimson are fire (blue-violet); olive, earth and grey are not
  for (const c of [[200, 60, 40], [164, 100, 36], [250, 120, 30], [164, 52, 68]]) assert.ok(hsl(fieldPixel(...c, 'ash'))[1] > 0.7, `fire ${c}`);
  for (const c of [[84, 92, 60], [60, 60, 52], [90, 90, 90], [40, 60, 120]]) assert.ok(hsl(fieldPixel(...c, 'ash'))[1] < 0.25, `earth ${c}`);
  // the lava rule inside the band: a fire colour lands where its light × 0.7 says (so 30 % darker art → the same pixel)
  assert.deepEqual(fieldPixel(200, 60, 40, 'ash').map(Math.round), [24, 15, 132]);
  assert.deepEqual(fieldPixel(60, 60, 52, 'ash').map(Math.round), [33, 33, 49]);
  const F = ASH_FIELD.fire, at = (l) => F.dark + (F.light - F.dark) * Math.min(1, Math.max(0, (l * LAVA_DIM - F.from) / (F.to - F.from)));
  assert.ok(Math.abs(hsl(fieldPixel(200, 60, 40, 'ash'))[2] - at(240 / 510)) < 1e-9, 'the band is entered at the dimmed light');
  // the picture keeps its light and dark: crop > ember's dark side > earth > ink
  assert.ok(lum(fieldPixel(230, 90, 50, 'ash')) > lum(fieldPixel(120, 40, 30, 'ash')) + 6 && lum(fieldPixel(120, 100, 90, 'ash')) > lum(fieldPixel(30, 30, 28, 'ash')) + 10, 'light and dark stay');
  // (a crop reads on its earth by its colour, not its light: indigo is dark to the eye)
  assert.ok(fieldPixel(200, 60, 40, 'ash')[2] > fieldPixel(60, 60, 52, 'ash')[2] + 60, 'a crop still reads on its earth');
  for (const b of ['sand', 'snow', 'swamp', '', 'temperate']) for (const c of [[200, 60, 40], [212, 244, 228], [90, 90, 90]]) assert.deepEqual(fieldPixel(...c, b), c, `${b || 'temperate'}: as painted`);
});

test('fix-625 the hook draws the REGRADED sprite on mist and ash (made once per sprite), the sprite itself elsewhere', () => {
  const s = src(`${WEB}map/tilefields.mjs`);
  assert.match(s, /^ {6}draw\(gradeField\(img, biome\), u\.t\);$/m);
  assert.doesNotMatch(s, /^ {6}draw\(img, u\.t\);$/m, 'never the ungraded jade');
  // without a canvas (node): the sprite itself, nothing thrown; with one: a canvas of the same size holding fieldPixel's colours
  const plain = { width: 2, height: 1 };
  assert.equal(gradeField(plain, 'mist'), plain);
  assert.equal(gradeField(plain, 'snow'), plain);
  assert.equal(gradeField(null, 'mist'), null);
  const had = globalThis.OffscreenCanvas, made = [];
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; this.px = null; made.push(this); } getContext() { const cv = this; return { canvas: cv, drawImage(im) { cv.px = im.px ? Uint8ClampedArray.from(im.px) : cv.px; }, getImageData() { return { data: cv.px }; }, putImageData(im) { cv.px = im.data; } }; } };
  try {
    for (const [biome, want] of [['mist', [...fieldPixel(212, 244, 228, 'mist').map(Math.round), 255, 9, 9, 9, 0]], ['ash', [24, 15, 132, 255, 9, 9, 9, 0]]]) {
      const img = { width: 2, height: 1, px: biome === 'mist' ? [212, 244, 228, 255, 9, 9, 9, 0] : [200, 60, 40, 255, 9, 9, 9, 0] };
      made.length = 0;
      const out = gradeField(img, biome);
      assert.notEqual(out, img);
      assert.deepEqual([out.width, out.height, ...out.px], [2, 1, ...want], `${biome}: graded, a clear pixel untouched`);
      assert.equal(made.length, 2, 'read on one canvas, kept on another');
      assert.equal(gradeField(img, biome), out, 'once per sprite');
      assert.equal(made.length, 2);
      const snow = { width: 2, height: 1, px: [1, 2, 3, 255, 0, 0, 0, 0] };
      assert.equal(gradeField(snow, 'snow'), snow);
    }
    // through the hook
    const lu = createTileFields(), drawn = [], img = { width: 1, height: 1, px: [212, 244, 228, 255] };
    assert.equal(lu({ drawImage() {} }, { t: {}, kind: 'field', seed: 0 }, 'mist', () => {}, () => img, (im) => drawn.push(im)), true);
    assert.deepEqual([...drawn[0].px], [...fieldPixel(212, 244, 228, 'mist').map(Math.round), 255]);
  } finally { if (had) globalThis.OffscreenCanvas = had; else delete globalThis.OffscreenCanvas; }
});

test('fix-625 home stays temperate for the fields too: the hook is never asked on a tile in the home province or within 2 tiles of an own village', () => {
  // the painter hands the hook its OWN look of the tile; that look is '' (temperate) for home tiles, and `!!b &&` stops there
  const s = src(`${WEB}map/sprites.mjs`);
  assert.match(s, /const lookOf = \(t\) => \(LOOK && !t\.cloud \? \(t\.lk \?\?= LOOK\.of\(t\.q, t\.r, coastOf\(t\), this\.homeLook\(t\)\)\) : null\);/);
  assert.match(s, /^ {2}homeLook\(t\) \{ return this\.homeProv === `\$\{t\.p\},\$\{t\.pq\}` \|\| \(!!LOOK && this\.homeNear\?\.length > 0 && LOOK\.near\(t\.q, t\.r, this\.homeNear\)\); \}$/m);
  assert.match(s, /own = lu \? \(g2, u, paint\) => \{ const b = lookOf\(u\.t\)\?\.b; return !!b && lu\(/);
  // the same wiring, run: a painter's `own` built as sprites.mjs builds it, over a biome village
  assert.equal(HOME_REACH, 2);
  const look = createTileLook(), lu = createTileFields();
  let village = null;
  for (let q = -60; q <= 60 && !village; q++) for (let r = -60; r <= 60 && !village; r++) {
    let all = true;
    for (let dq = -3; dq <= 3; dq++) for (let dr = -3; dr <= 3; dr++) if (biomeAt(q + dq, r + dr) === 'temperate') all = false;
    if (all) village = { q, r };
  }
  assert.ok(village, 'a village deep in biome land');
  const dist = (a, b) => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));
  const run = ({ homes = [], homeProv = false }) => {
    const asked = [];
    const homeLook = (t) => homeProv || (homes.length > 0 && look.near(t.q, t.r, homes));
    const own = (g2, u, paint) => { const b = look.of(u.t.q, u.t.r, false, homeLook(u.t)).b; return !!b && lu(g2, u, b, paint, (name) => { asked.push(`${u.t.q},${u.t.r}`); return { name }; }, () => {}); };
    const out = new Map();
    for (let dq = -3; dq <= 3; dq++) for (let dr = -3; dr <= 3; dr++) { const t = { q: village.q + dq, r: village.r + dr }; if (dist(t, village) <= 3) out.set(`${t.q},${t.r}`, own({ drawImage() {} }, { t, kind: 'field', seed: 1 }, () => {})); }
    return { out, asked };
  };
  const stranger = run({});
  assert.ok([...stranger.out.values()].every(v => v === true) && stranger.asked.length === 37, 'someone else\'s village on biome land: every field in the biome\'s look');
  const mine = run({ homes: [village] });
  for (const [k, v] of mine.out) { const [q, r] = k.split(',').map(Number), near = dist({ q, r }, village) <= HOME_REACH; assert.equal(v, !near, `${k}: ${near ? 'temperate (landuse.mjs paints it)' : 'biome'}`); }
  assert.equal(mine.asked.length, 37 - 19, 'no biome sprite asked for within 2 tiles of the viewer\'s own village');
  const prov = run({ homeProv: true });
  assert.ok([...prov.out.values()].every(v => v === false) && prov.asked.length === 0, 'the home province: all temperate');
});

test('fix-625 demo only: nothing under permutation-server/web imports map/tilefields.mjs; the demo starts it from page-app\'s lazy chunk alone', () => {
  const root = new URL('../../permutation-server/web/', import.meta.url), hits = [];
  const walk = (u) => { for (const n of readdirSync(u)) { if (n === 'node_modules' || n === 'art') continue; const c = new URL(n, u); if (statSync(c).isDirectory()) walk(new URL(`${n}/`, u)); else if (/\.(mjs|js|html)$/.test(n) && /(?:\bfrom\s*|\bimport\s*\(?\s*)['"`][^'"`\n]*tilefields\.mjs/.test(readFileSync(c, 'utf8'))) hits.push(c.pathname.split('/permutation-server/web/')[1]); } };
  walk(root);
  // (static or dynamic, any file the server serves: local play and the devnet page run from this tree)
  assert.deepEqual(hits, []);
  const demo = new URL('../demo/src/', import.meta.url), users = readdirSync(demo).filter(n => n.endsWith('.mjs') && /^import[^\n]*tilefields\.mjs/m.test(readFileSync(new URL(n, demo), 'utf8')));
  assert.deepEqual(users, ['tilelook-start.mjs']);
  const starters = readdirSync(demo).filter(n => n.endsWith('.mjs') && /startTileLook\(/.test(readFileSync(new URL(n, demo), 'utf8')) && n !== 'tilelook-start.mjs');
  assert.deepEqual(starters, ['page-app.mjs'], 'only the walletless demo\'s entry starts the look that carries the fields');
});

test('fix-625 the guard with #625 in: five biome field pairs, no temperate duplicate, the jade mist pack not used', () => {
  for (const size of ['@0.5x', '@1x', '@2x']) {
    const have = readdirSync(new URL(`${size}/`, ART));
    assert.equal(have.length, 10);
    for (const b of ['sand', 'snow', 'ash', 'mist', 'swamp']) for (const i of [1, 2]) assert.ok(have.includes(`field_${b}_${i}.webp`), `${size} field_${b}_${i}`);
    assert.ok(!have.some(f => /temperate|grass|plain/.test(f)), 'no temperate pair: landuse.mjs draws temperate fields');
  }
  assert.equal(existsSync(new URL(`${WEB}art/looks3-mist`, import.meta.url)), false, 'tile-art-3\'s jade mist grounds are not in the tree');
  const all = [`${WEB}map/tilelook.mjs`, `${WEB}map/tilefields.mjs`, `${WEB}map/sprites.mjs`, '../demo/src/tilelook-start.mjs'].map(src).join('\n');
  assert.doesNotMatch(all, /looks3-mist|looks3/, 'and nothing names them');
  assert.equal(fieldSprite('temperate', 0), null);
});
