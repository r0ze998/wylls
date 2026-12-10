// tile-water (r0ze 2026-12-08 23:32 「水のタイルのバリエーションがもうちょい欲しい」): more looks of the water (web/frontier/map/tilewater.mjs).
// Held here: VISUAL ONLY and pure (a tile's coordinates and the kinds of land round it; no clock, no Math.random), salts
// 600..699 of the shared tileHash contract, the kinds by place (deep by distance from land, sea / lake / pond by the body's
// size, a river's mouth, the biomes' own water), a lake is one water (no seam where two climates meet), the mist lake's
// grey-teal keeps the owner's colour distance from every nation colour, the art is all there (three sizes), the props
// go through tile-props' rules and never where a prop of its own stands, the effects stop with Effects off and stand
// still under reduced motion, ?tilewater=off (and ?tiles=off) leaves the map as it was, and the demo starts it from the
// one lazy chunk (first-load budget untouched).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  MIST_LAKE, SEA_MIN, TILEWATER_SALT, WATER_BIOME, WATER_COLOUR, WATER_FX_SHARE, WATER_PICTURES, WATER_PROPS, WATER_PROP_MIX, WATER_PROP_SHARE, WATER_SHARE, WATER_SHEET,
  createTileWater, tileHash, waterFxFor, waterInfo, waterKindOf, waterPropsFor, withWaterProps,
} from '../../permutation-server/web/frontier/map/tilewater.mjs';
import { tileFxKinds, setTileFxWater, paintTileFxGround, paintTileFxOver, installTileFx } from '../../permutation-server/web/frontier/map/tilefx.mjs';
import { tileSwitchOff, TILE_SWITCHES } from '../../permutation-server/web/frontier/map/tileswitch.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const MOD = '../../permutation-server/web/frontier/map/tilewater.mjs', SRC = src(MOD);
const ART = new URL('../../permutation-server/web/frontier/art/water/', import.meta.url);
const key = (q, r) => `${q},${r}`;
/** A small world: `water` a list of [q, r]; every other hex within `rad` is `land` (a name, or a function of q, r); beyond: not charted. */
const world = (water, { land = 'grassland', rad = 6 } = {}) => {
  const wet = new Set(water.map(([q, r]) => key(q, r)));
  return (q, r) => (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) > rad ? null : wet.has(key(q, r)) ? 'water' : typeof land === 'function' ? land(q, r) : land);
};
const disc = (n) => { const out = []; for (let q = -n; q <= n; q++) for (let r = Math.max(-n, -q - n); r <= Math.min(n, -q + n); r++) out.push([q, r]); return out; };

test('salts: this file takes 600..699 of the shared tileHash contract; the hash is the contract\'s formula; nothing random, no clock, no import', () => {
  for (const s of Object.values(TILEWATER_SALT)) assert.ok(s >= 600 && s <= 699, `salt ${s}`);
  assert.equal(new Set(Object.values(TILEWATER_SALT)).size, Object.values(TILEWATER_SALT).length, 'no salt twice');
  const ref = (q, r, salt) => { let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return h >>> 0; };
  for (const [q, r] of [[0, 0], [5, -3], [-40, 17], [123, 456]]) assert.equal(tileHash(q, r, 600), ref(q, r, 600));
  assert.doesNotMatch(SRC, /Math\.random|Date\.now|performance\.now/);
  assert.doesNotMatch(SRC, /^\s*import\s/m, 'imports nothing: no module shared with the first-load script');
});

test('where a water tile lies: land beside it, distance from land, the size of its body, hills, its anchor', () => {
  const pond = world([[0, 0]]);
  assert.deepEqual(waterInfo(0, 0, pond), { land: 6, depth: 1, size: 1, hills: 0, anchor: [0, 0] });
  const lake = world([[0, 0], [1, 0], [1, -1]], { land: (q, r) => (r < 0 ? 'hills' : 'plains') });
  const a = waterInfo(1, 0, lake);
  assert.equal(a.size, 3); assert.equal(a.depth, 1); assert.deepEqual(a.anchor, [0, 0], 'the least tile by q, then r');
  assert.deepEqual(waterInfo(1, -1, lake).anchor, [0, 0], 'the same anchor from every tile of the lake');
  assert.ok(waterInfo(1, -1, lake).hills >= 2);
  const sea = world(disc(3));
  assert.deepEqual(waterInfo(0, 0, sea), { land: 0, depth: 3, size: SEA_MIN, hills: 0, anchor: null }, 'far from land: depth 3; a sea has no anchor; the body is counted no further than a sea needs');
  assert.equal(waterInfo(2, 0, sea).depth, 2); assert.equal(waterInfo(3, 0, sea).depth, 1);
  // what is not charted is neither land nor water
  const edge = world(disc(1), { rad: 1 });
  assert.equal(waterInfo(1, 0, edge).land, 0); assert.equal(waterInfo(1, 0, edge).depth, 3);
});

test('the kind by place: deep far from land, a sea\'s shore reef or shoal, lake, pond, a river\'s mouth; a share keeps its old picture', () => {
  const at = (o) => ({ land: 3, depth: 1, size: 2, hills: 0, mouth: false, ...o });
  assert.equal(waterKindOf(at({ depth: 2, land: 0, size: SEA_MIN })), 'deep');
  assert.equal(waterKindOf(at({ depth: 3, land: 0, size: SEA_MIN })), 'deep');
  assert.equal(waterKindOf(at({ size: SEA_MIN }), '', 0.2, 0), 'reef'); assert.equal(waterKindOf(at({ size: SEA_MIN }), '', 0.7, 0), 'shoal');
  assert.equal(waterKindOf(at({ size: SEA_MIN }), '', 0.2, WATER_SHARE.sea), null, 'kept');
  assert.equal(waterKindOf(at({ size: 1, land: 6 }), '', 0.9, 0), 'pond'); assert.equal(waterKindOf(at({ size: 1, land: 6 }), '', 0.9, WATER_SHARE.pond), null);
  assert.equal(waterKindOf(at({ size: 3 }), '', 0.5, 0), 'lake'); assert.equal(waterKindOf(at({ size: 3 }), '', 0.8, 0), 'shoal'); assert.equal(waterKindOf(at({ size: 3 }), '', 0.5, WATER_SHARE.lake), null);
  assert.equal(waterKindOf(at({ mouth: true }), '', 0.99, 0.99), 'delta', 'a river\'s mouth is always a delta');
  assert.equal(waterKindOf(at({ hills: 2 }), '', WATER_SHARE.brook - 0.01, 0.99), 'delta', 'under hills, a share: a brook\'s fan');
  assert.equal(waterKindOf(at({ hills: 2 }), '', WATER_SHARE.brook, 0), 'lake');
  for (const [b, k] of Object.entries(WATER_BIOME)) {
    assert.equal(waterKindOf(at({}), b, 0.5, 0), k, `${b} water`);
    assert.equal(waterKindOf(at({ mouth: true, depth: 3 }), b, 0.5, 0), k, 'a biome\'s water whatever the place');
    assert.equal(waterKindOf(at({}), b, 0.5, WATER_SHARE.biome), null);
    assert.equal(waterKindOf(at({}), b, 0.5, 0, true), null, 'under a prop a biome\'s water keeps its old, quiet picture');
  }
  assert.equal(waterKindOf(at({}), '', 0.5, 0.99, true), 'lake'); assert.equal(waterKindOf(at({ depth: 2 }), '', 0.5, 0, true), 'deep');
  for (const k of [...Object.values(WATER_BIOME), 'deep', 'reef', 'shoal', 'lake', 'pond', 'delta']) { assert.ok(WATER_PICTURES[k] >= 2, k); assert.equal(WATER_COLOUR[k].length, 3, `${k} has its water colour`); }
  assert.deepEqual(Object.keys(WATER_COLOUR).sort(), Object.keys(WATER_PICTURES).sort());
});

test('the painter\'s object: deterministic, a picture that exists, a quiet one under a prop, and a lake is ONE water across two climates', () => {
  const W = createTileWater();
  assert.equal(W.sheet, WATER_SHEET); assert.ok(WATER_SHEET > 0 && WATER_SHEET < 0.5, 'a thin sheet: what lies on a tile shows through');
  const names = new Set(readdirSync(new URL('@1x/', ART)).map(f => f.replace(/\.webp$/, '')));
  const seen = new Set();
  let kept = 0, all = 0;
  for (let q = -40; q <= 40; q++) for (let r = -40; r <= 40; r++) {
    const nameAt = world([[q, r], [q + 1, r]], { rad: 99 });
    const biome = ['', 'snow', 'ash', 'swamp', 'mist', 'sand', 'temperate'][((q * 7 + r * 3) % 7 + 7) % 7];
    const a = W.of(q, r, { nameAt, biome }), b = W.of(q, r, { nameAt, biome });
    assert.deepEqual(a, b, 'the same answer twice');
    all++;
    if (!a.sprite) { kept++; assert.equal(a.kind, ''); continue; }
    assert.ok(names.has(a.sprite), `art/water has ${a.sprite}`);
    assert.ok(a.v >= 1 && a.v <= WATER_PICTURES[a.kind]); assert.deepEqual(a.rgb, WATER_COLOUR[a.kind]);
    seen.add(a.sprite);
    const busy = W.of(q, r, { nameAt, biome, busy: true });
    assert.ok(busy.sprite === null || busy.sprite === 'lake_1', `under a prop: ${busy.sprite}`);
  }
  assert.ok(kept / all > 0.12 && kept / all < 0.4, `a share keeps tiles-all's pictures (${(kept / all).toFixed(2)})`);
  for (const k of ['lake', 'shoal', 'snow_ice', 'ash_water', 'swamp_pool', 'mist_lake', 'sand_lagoon']) for (let v = 1; v <= WATER_PICTURES[k]; v++) assert.ok(seen.has(`${k}_${v}`), `${k}_${v} is worn somewhere`);
  // a three-tile lake across a climate border: every tile takes the anchor's biome and the anchor's "keep"
  for (let q = -30; q <= 30; q++) {
    const lake = [[q, 0], [q + 1, 0], [q + 2, 0]], nameAt = world(lake, { rad: 99 });
    const biomeAt = (x) => (x <= q ? 'snow' : 'sand');
    const got = lake.map(([x, y]) => W.of(x, y, { nameAt, biomeAt }));
    const kinds = new Set(got.map(g => g.kind));
    assert.ok(kinds.size === 1 && (kinds.has('snow_ice') || kinds.has('')), `one water: ${[...kinds]}`);
  }
  // deep water and a river's mouth
  const sea = world(disc(4), { rad: 99 });
  assert.equal(W.of(0, 0, { nameAt: sea }).kind, 'deep'); assert.equal(W.of(0, 0, { nameAt: sea, biomeAt: () => 'snow' }).kind === 'snow_ice' || W.of(0, 0, { nameAt: sea, biomeAt: () => 'snow' }).kind === '', true);
  assert.equal(W.of(4, 0, { nameAt: sea, mouth: true }).kind, 'delta');
  assert.equal(W.ground({ image: (set, size, name) => `${set}/${size}/${name}` }, '@1x', { sprite: 'deep_1' }), 'water/@1x/deep_1', 'the sprite is asked from art/water');
  assert.equal(W.ground({ image: () => { throw new Error('not asked'); } }, '@1x', { sprite: null }), null);
});

test('the art: every picture and prop in three sizes, nothing else, a small pack', () => {
  const want = [...Object.entries(WATER_PICTURES).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => `${k}_${i + 1}`)), ...Object.keys(WATER_PROPS)].sort();
  assert.equal(want.length, 31);
  let bytes = 0;
  for (const size of ['@0.5x', '@1x', '@2x']) {
    const dir = new URL(`${size}/`, ART);
    assert.deepEqual(readdirSync(dir).sort(), want.map(n => `${n}.webp`), `${size}: the 31 sprites and nothing else`);
    for (const n of want) { const b = readFileSync(new URL(`${n}.webp`, dir)); assert.equal(b.subarray(0, 4).toString('latin1'), 'RIFF'); assert.equal(b.subarray(8, 12).toString('latin1'), 'WEBP'); bytes += b.length; }
  }
  assert.ok(bytes < 400 * 1024, `the pack is ${(bytes / 1024).toFixed(0)} KiB (fetched tile by tile, never in a script)`);
  for (const [id, p] of Object.entries(WATER_PROPS)) { assert.equal(p.set, 'water', `${id} lies in art/water`); const [x0, y0, x1, y1] = p.box; assert.ok(x0 >= 0 && y0 >= 0 && x1 <= 88 && y1 <= 104 && x1 > x0 && y1 > y0, `${id} box`); }
});

test('the mist lake is the owner\'s grey-teal: dE76 >= 18.4 from every nation colour (normal, protanopia, deuteranopia), light, low saturation', () => {
  // (the same Machado 2009 matrices and CIELAB dE76 as web-frontier-tiles-all.test.mjs; nation colours: palette.mjs FILL / DARK / LAND)
  const SIM = { normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]], deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]] };
  const lin = c => c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const mul = (M, v) => M.map(r => Math.min(1, Math.max(0, r[0] * v[0] + r[1] * v[1] + r[2] * v[2])));
  const lab = v => { const X = [0.4124564, 0.3575761, 0.1804375], Y = [0.2126729, 0.7151522, 0.0721750], Z = [0.0193339, 0.1191920, 0.9503041]; const d = (A, w) => (A[0] * v[0] + A[1] * v[1] + A[2] * v[2]) / w; const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); const fx = f(d(X, 0.95047)), fy = f(d(Y, 1)), fz = f(d(Z, 1.08883)); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]; };
  const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const de = (a, b, sim) => { const A = lab(mul(SIM[sim], lin(a))), B = lab(mul(SIM[sim], lin(b))); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
  const NATIONS = ['#cc303b', '#31bedb', '#eac21b', '#a34cd8', '#edeee7', '#f19232', '#81242c', '#237489', '#8c721c', '#69338c', '#5f6a68', '#9c581f', '#58727e'];
  const pal = src('../../permutation-server/web/frontier/palette.mjs');
  for (const n of NATIONS) assert.ok(pal.toLowerCase().includes(n) , `${n} is a nation colour in palette.mjs`);
  let worst = Infinity;
  // the body's ramp, its glancing colour and fleck, the stones' and the sedge's colours, and the colour the coast's painter takes
  for (const c of [...MIST_LAKE, '#84aaa4', '#96b8b4', `#${WATER_COLOUR.mist_lake.map(v => v.toString(16).padStart(2, '0')).join('')}`]) for (const n of NATIONS) for (const sim of Object.keys(SIM)) worst = Math.min(worst, de(hx(c), hx(n), sim));
  assert.ok(worst >= 18.4, `worst dE ${worst.toFixed(1)}`);
  for (const c of MIST_LAKE.slice(0, 3)) { const [r, g, b] = hx(c), mx = Math.max(r, g, b), mn = Math.min(r, g, b); assert.ok(g >= r && Math.abs(g - b) < 12 && (mx - mn) / mx < 0.3 && (mx + mn) / 510 >= 0.56, `light grey-teal ${c}`); }
  // the art's generator paints the same body
  const py = src('../../docs/frontier/art/tilewater/_src/tilewater.py');
  assert.match(py, new RegExp(`mist=\\(\\["${MIST_LAKE[0]}", "${MIST_LAKE[1]}", "${MIST_LAKE[2]}"\\], "${MIST_LAKE[3]}", "${MIST_LAKE[4]}"\\)`));
});

test('on-water props: a share of water tiles, by the land round them and the biome; never beside a prop of tile-props\' own; water only', () => {
  const nbOf = (land) => (dq, dr) => { const i = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]].findIndex(([a, b]) => a === dq && b === dr); return i < land ? 'plains' : 'water'; };
  const tally = {};
  let n = 0, some = 0;
  for (let q = -60; q <= 60; q++) for (let r = -60; r <= 60; r++) {
    n++;
    const p = waterPropsFor(q, r, nbOf(6), 'temperate');
    assert.deepEqual(p, waterPropsFor(q, r, nbOf(6), 'temperate'));
    if (!p) continue;
    some++;
    assert.equal(p.flat.length, 0); assert.equal(p.tall.length, 1); assert.equal(p.wood, null);
    const it = p.tall[0];
    assert.ok(WATER_PROPS[it.id], it.id); assert.ok(Math.abs(it.x) <= 0.1 && Math.abs(it.y - 0.04) <= 0.06, 'near the tile\'s middle');
    tally[it.id] = (tally[it.id] ?? 0) + 1;
  }
  assert.ok(Math.abs(some / n - WATER_PROP_SHARE) < 0.02, `share ${(some / n).toFixed(3)}`);
  assert.deepEqual(Object.keys(tally).sort(), Object.keys(WATER_PROP_MIX.pond).sort(), 'a pond: lotus, cattails, swans');
  const idsAt = (land, biome) => { const s = new Set(); for (let q = 0; q < 400; q++) { const p = waterPropsFor(q, 7, nbOf(land), biome); if (p) s.add(p.tall[0].id); } return [...s].sort(); };
  assert.deepEqual(idsAt(4, 'temperate'), Object.keys(WATER_PROP_MIX.lake).sort());
  assert.deepEqual(idsAt(1, 'temperate'), Object.keys(WATER_PROP_MIX.shore).sort());
  assert.deepEqual(idsAt(0, 'temperate'), Object.keys(WATER_PROP_MIX.open).sort());
  assert.deepEqual(idsAt(6, 'snow'), [], 'no prop on the ice (its floes are in the picture)');
  assert.deepEqual(idsAt(6, 'swamp'), Object.keys(WATER_PROP_MIX.swamp).sort());
  for (const t of Object.values(WATER_PROP_MIX)) for (const id of Object.keys(t ?? {})) assert.ok(WATER_PROPS[id], id);
  // through tile-props' picker: land is never touched, a water tile with a prop of tile-props' own keeps it
  const own = { flat: [], tall: [{ id: 'reef', x: 0, y: 0, s: 1 }], wood: null, clear: 0 }, none = null, wood = { flat: [], tall: [], wood: () => null, clear: 0 };
  let spot = null;
  for (let q = 0; q < 99 && !spot; q++) if (waterPropsFor(q, 0, nbOf(6), 'temperate')) spot = q;
  assert.equal(withWaterProps(() => own)(spot, 0, 'water', nbOf(6), 'temperate'), own);
  assert.equal(withWaterProps(() => own)(spot, 0, 'grassland', nbOf(6), 'temperate'), own);
  assert.equal(withWaterProps(() => none)(spot, 0, 'plains', nbOf(6), 'temperate'), null, 'land gets nothing from here');
  assert.equal(withWaterProps(() => wood)(spot, 0, 'forest', nbOf(6), 'temperate'), wood);
  assert.ok(WATER_PROPS[withWaterProps(() => none)(spot, 0, 'water', nbOf(6), 'temperate').tall[0].id]);
  assert.ok(WATER_PROPS[withWaterProps(null)(spot, 0, 'water', nbOf(6), 'temperate').tall[0].id]);
  // the painter draws them by tile-props' own rules: the roster's set, and tall props only where tpFree (no host, pin, selection)
  const s = src('../../permutation-server/web/frontier/map/sprites.mjs');
  assert.match(s, /const img = this\.image\(tpNow\.props\?\.\[it\.id\]\?\.set \?\? 'tileprops', s\.key, it\.id\);/);
  assert.match(s, /if \(t\.tp\?\.tall\.length && tpShown\(t\) && tpFree\(t\)\) for \(const it of t\.tp\.tall\) tpDraw\(it, t, false\);/);
  assert.match(s, /if \(t\.cloud \|\| t\.site !== undefined \|\| t\.road \|\| t\.river \|\| t\.delta \|\| t\.relic \|\| t\.waystone \|\| t\.path \|\| t\.camp\) continue;/, 'no prop where a tile carries a mark of its own');
});

// ------------------------------------------------------------------ the effects
const R = 44, SQRT3 = Math.sqrt(3), FL = 0.76;
const tileAt = (q, r, name, more = {}) => ({ q, r, x: SQRT3 * R * (q + r / 2), y: R * 1.5 * r * FL, name, cloud: false, lv: 3, fog: 'clear', ...more });
function fakeCtx() {
  const calls = { total: 0 };
  return new Proxy({}, { get(o, k) { if (k === 'calls') return calls; if (k in o) return o[k]; if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} }); return () => { calls.total++; }; }, set(o, k, v) { o[k] = v; return true; } });
}
const view = (over = {}) => ({ t: 3.7, zoom: 1, px: 1, mode: 'full', view: { x: 0, y: 0, zoom: 1 }, size: { width: 1440, height: 900 }, invalidate() {}, ...over });

test('effects: fish, glints and a buoy\'s lamp are anchors of water tiles only, pure, in their shares', () => {
  assert.deepEqual(waterFxFor(tileAt(0, 0, 'grassland')), []); assert.deepEqual(waterFxFor(tileAt(0, 0, 'water', { cloud: true })), []); assert.deepEqual(waterFxFor(null), []);
  let fish = 0, shimmer = 0, n = 0;
  for (let q = -50; q <= 50; q++) for (let r = -50; r <= 50; r++) {
    n++;
    const t = tileAt(q, r, 'water', { wk: { kind: 'lake' } }), a = waterFxFor(t);
    assert.deepEqual(a, waterFxFor(t));
    for (const x of a) assert.ok(['fish', 'shimmer'].includes(x.k));
    fish += a.some(x => x.k === 'fish'); shimmer += a.some(x => x.k === 'shimmer');
  }
  assert.ok(Math.abs(fish / n - WATER_FX_SHARE.fish) < 0.02 && Math.abs(shimmer / n - WATER_FX_SHARE.shimmer) < 0.02);
  for (let q = 0; q < 200; q++) {
    assert.ok(!waterFxFor(tileAt(q, 0, 'water', { wk: { kind: 'snow_ice' } })).length, 'no fish under the ice, no glints on it');
    assert.ok(!waterFxFor(tileAt(q, 0, 'water', { wk: { kind: 'lake' }, tp: { flat: [], tall: [{ id: 'p_swans', x: 0, y: 0 }] } })).some(x => x.k === 'fish'), 'no fish drawn under a prop');
  }
  assert.deepEqual(waterFxFor(tileAt(0, 0, 'water', { wk: { kind: 'swamp_pool' }, tp: { flat: [], tall: [{ id: 'p_buoy', x: 0.05, y: 0.02 }] } })), [{ k: 'blink', x: 0.09, y: -0.5 }]);
});

test('effects through tile-fx: none until the page hands the water over, none on a hidden / unsurveyed tile, Effects off draws nothing, reduced motion only the lamp (still)', () => {
  const tiles = [];
  for (let q = -6; q <= 6; q++) for (let r = -4; r <= 4; r++) tiles.push(tileAt(q, r, 'water', { wk: { kind: 'lake' }, tp: q === 0 && r === 0 ? { flat: [], tall: [{ id: 'p_buoy', x: 0, y: 0 }] } : null }));
  try {
    setTileFxWater(null);
    assert.ok(tiles.every(t => !tileFxKinds(t, 'temperate').some(a => ['fish', 'shimmer', 'blink'].includes(a.k))), 'without tile-water: tile-fx as it was');
    setTileFxWater(waterFxFor);
    const kinds = tiles.flatMap(t => tileFxKinds(t, 'temperate').map(a => a.k));
    assert.ok(kinds.includes('fish') && kinds.includes('shimmer') && kinds.includes('blink'));
    assert.deepEqual(tileFxKinds(tileAt(0, 0, 'grassland'), 'temperate').filter(a => ['fish', 'shimmer', 'blink'].includes(a.k)), [], 'land has none');
    // an engine: the painters run, and the per-frame figures name the kinds drawn
    const painters = {};
    const fx = { onPaint(pass, fn) { painters[pass] = fn; return () => {}; } };
    const h = installTileFx(fx, { now: () => 0 });
    const run = (st) => { const c = fakeCtx(); painters.ground(c, st); painters.over(c, st); return { calls: c.calls.total, kinds: h.stats().kinds }; };
    const full = run(view({ tiles }));
    assert.ok(full.kinds.fish > 0 && full.kinds.shimmer > 0 && full.kinds.blink === 1, JSON.stringify(full.kinds));
    const still = run(view({ tiles, mode: 'reduced', t: 9.1 }));
    assert.equal(still.kinds.fish, undefined, 'reduced motion: no fish'); assert.equal(still.kinds.shimmer, undefined, 'reduced motion: no glints'); assert.equal(still.kinds.blink, 1, 'the lamp stays, steady');
    const off = run(view({ tiles, mode: 'off' }));
    assert.equal(off.calls, 0, 'Effects off: nothing is drawn'); assert.deepEqual(off.kinds, {});
    // out of sight: clouded, unopened / distant fog, not surveyed to the full
    for (const hide of [{ cloud: true }, { fog: 'unopened' }, { fog: 'distant' }, { lv: 2 }]) {
      const hidden = run(view({ tiles: tiles.map(t => ({ ...t, ...hide })), t: 5.5 }));
      assert.ok(!hidden.kinds.fish && !hidden.kinds.shimmer && !hidden.kinds.blink, `not drawn when ${JSON.stringify(hide)}`);
    }
    // the far view (a hex under tile-fx's smallest size): nothing
    assert.equal(run(view({ tiles, zoom: 0.4, t: 6.6 })).calls, 0);
    h.off();
    // the still lamp does not move with the clock
    const lamp = (t) => { const c = []; const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (k === 'drawImage' || k === 'ellipse' ? (...a) => c.push([k, ...a.slice(1).map(v => Math.round(v * 100))]) : () => ({ addColorStop() {} }))), set: (o, k, v) => { if (k === 'globalAlpha') c.push(['a', Math.round(v * 1000)]); o[k] = v; return true; } }); paintTileFxOver(ctx, view({ tiles: [tiles.find(x => x.tp)], mode: 'reduced', t })); return JSON.stringify(c); };
    assert.equal(lamp(1.2), lamp(7.9));
    void paintTileFxGround;
  } finally { setTileFxWater(null); }
});

test('the switch and the wiring: ?tilewater=off / ?tiles=off, the lazy chunk alone, the painter\'s hook only', async () => {
  assert.ok(TILE_SWITCHES.includes('tilewater'));
  assert.equal(tileSwitchOff('tilewater', ''), false); assert.equal(tileSwitchOff('tilewater', '?tilewater=off'), true); assert.equal(tileSwitchOff('tilewater', '?tilewater=0'), true); assert.equal(tileSwitchOff('tilewater', '?tiles=off'), true);
  assert.equal(tileSwitchOff('tileart', '?tilewater=off'), false, 'the water\'s switch turns nothing else off');
  const { startTileWater, tileWaterOff } = await import('../demo/src/tilewater-start.mjs');
  let got = 0;
  assert.equal(startTileWater({ search: '?tilewater=off', set: () => { got++; } }), null); assert.equal(startTileWater({ search: '?tiles=off', set: () => { got++; } }), null);
  assert.equal(got, 0, 'off: the painter is handed nothing');
  assert.equal(tileWaterOff('?lang=en'), false);
  try {
    let handed = null;
    const w = startTileWater({ search: '', set: (x) => { handed = x; } });
    assert.ok(w && handed === w && typeof w.of === 'function' && typeof w.ground === 'function');
    assert.ok(tileFxKinds(tileAt(0, 0, 'water', { wk: { kind: 'lake' }, tp: { flat: [], tall: [{ id: 'p_buoy', x: 0, y: 0 }] } }), 'temperate').some(a => a.k === 'blink'), 'and tile-fx its anchors');
  } finally { setTileFxWater(null); }
  // who imports what: only the demo's lazy chunk reaches the module; the painter (first-load) has a setter and no import
  const app = src('../demo/src/page-app.mjs'), lazy = src('../demo/src/pathfx-lazy.mjs'), s = src('../../permutation-server/web/frontier/map/sprites.mjs'), hud = src('../demo/src/tileprops-hud.mjs');
  assert.match(lazy, /^export \{ startTileWater \} from '\.\/tilewater-start\.mjs';$/m);
  assert.match(app, /^const tileWaterOff = tileSwitchOff\('tilewater'\);/m);
  assert.match(app, /if \(globalThis\.document && !tileWaterOff\) pathFxChunk\(\)\.then\(\(\{ startTileWater \}\) => startTileWater\(\{ set: setTileWater \}\)/);
  assert.doesNotMatch(app, /tilewater\.mjs|tilewater-start/, 'the page\'s first-load script does not import the module');
  assert.doesNotMatch(s, /^import[^\n]*tilewater/m); assert.doesNotMatch(src('../../permutation-server/web/frontier/map/groundblend.mjs'), /^import[^\n]*tilewater/m);
  assert.match(s, /^let WATER = null;\nexport function setTileWater\(water\) \{ WATER = water \?\? null; for \(const a of ARTS\) a\.relook\(\); \}$/m);
  assert.match(s, /const waterOf = \(t\) => \(WATER && t\.name === 'water' && !t\.cloud && plainGround\(t\) \? /, 'no water object: no tile is asked');
  assert.match(s, /bodySheet: WATER \? WATER\.sheet \?\? null : null \};/, 'without it the coast is painted exactly as before');
  assert.match(src('../../permutation-server/web/frontier/map/groundblend.mjs'), /if \(bodySheet !== null\) for \(const b of seen\.values\(\)\) \{[\s\S]*?\} else \{\n    const wet = here\.find\(x => x\.name === 'water'\) \?\? null, col = wet \? colourAt\(wet\.q, wet\.r\) : null;/);
  assert.match(hud, /if \(tileSwitchOff\('tileprops'\)\) return \(\) => \{\};/); assert.match(hud, /const water = !tileSwitchOff\('tilewater'\);/);
  // no other page starts it: local play and the devnet page keep their water (manager ruling 2026-12-08 22:56: demo only)
  for (const f of ['../../permutation-server/web/frontier/app.mjs']) assert.doesNotMatch(src(f), /setTileWater|tilewater/);
});

test('the props\' starter: with the water on, the picker and the roster carry the water\'s props; ?tilewater=off: tile-props\' own', async () => {
  const { tilePropsNow } = await import('../../permutation-server/web/frontier/map/tileprops.mjs');
  const { TILE_PROPS, tilePropsFor } = await import('../../permutation-server/web/frontier/map/tileprops-scatter.mjs');
  const { startTileProps } = await import('../demo/src/tileprops-hud.mjs');
  const had = globalThis.location;
  let stop = () => {};
  try {
    Object.defineProperty(globalThis, 'location', { value: { search: '' }, configurable: true });
    stop = startTileProps({ every: 1 << 30 });
    const now = tilePropsNow();
    assert.notEqual(now.pick, tilePropsFor); assert.ok(now.props.p_boat && now.props.tree_oak, 'both rosters');
    for (const [q, r] of [[0, 0], [3, -2], [-7, 5], [11, 4]]) for (const name of ['grassland', 'plains', 'forest', 'hills', 'mountain']) assert.deepEqual(JSON.stringify(now.pick(q, r, name, () => 'plains', 'temperate')), JSON.stringify(tilePropsFor(q, r, name, () => 'plains', 'temperate')), 'land: tile-props\' answer, unchanged');
    stop(); stop = () => {};
    Object.defineProperty(globalThis, 'location', { value: { search: '?tilewater=off' }, configurable: true });
    stop = startTileProps({ every: 1 << 30 });
    assert.equal(tilePropsNow().pick, tilePropsFor); assert.equal(tilePropsNow().props, TILE_PROPS);
  } finally { stop(); if (had === undefined) delete globalThis.location; else Object.defineProperty(globalThis, 'location', { value: had, configurable: true }); }
});

// verify-pr629 F-1 (Q-VPR629-1 (a)): the PAINTER's lines (map/sprites.mjs `waterOf`: pinned word for word below, and the
// same lines run here over pictures of the map) give a water tile one picture whatever provinces the picture holds and in
// whatever order they came — a lake across a province border used to take its anchor's climate only while the anchor's
// province was on screen (8 of the demo's 60 flipped).
test('the painter: 60 water tiles of lakes across province borders wear ONE picture over 20 camera paths (provinces loaded in any order, the anchor\'s province absent or under cloud); the home rule is the tile\'s own', () => {
  const s = src('../../permutation-server/web/frontier/map/sprites.mjs');
  const from = s.indexOf('const waterOf = (t) => ('), to = s.indexOf('})) : null);', from);
  assert.ok(from > 0 && to > from, 'the painter\'s waterOf statement');
  const code = s.slice(from, to + '})) : null);'.length).split('\n').map(l => l.trim()).filter(l => !l.startsWith('//'));
  assert.deepEqual(code, [
    'const waterOf = (t) => (WATER && t.name === \'water\' && !t.cloud && plainGround(t) ? (t.wk ??= WATER.of(t.q, t.r, {',
    'nameAt: chartName, busy: !!(t.tp && (t.tp.tall.length || t.tp.flat.length)),',
    'mouth: EDGE_DIRS.some(([dq, dr], e) => { const rt = byHex.get(keyOf(t.q + dq, t.r + dr)); return !!rt?.river && (rt.river >> ((e + 3) % 6) & 1) === 1; }),',
    'biomeAt: (q, r) => (SEA?.offshore(q, r, ringsOpen) ? \'\' : LOOK && !this.homeLook(t) ? LOOK.of(q, r, false, false).b : \'\'),',
    '})) : null);',
  ], 'the painter\'s lines are the ones this test runs: the anchor\'s climate by coordinates, not from the tiles of the picture');
  // a world of provinces five tiles wide (by q); twenty three-tile lakes, each across a border, anchor on the west side
  const provOf = (q) => Math.floor(q / 5), lakes = [], wet = new Set();
  for (let i = 0; i < 20; i++) { const q = 5 * (i % 4) + 3 + (i % 2), r = 3 * i; lakes.push([[q, r], [q + 1, r], [q + 2, r]]); }
  for (const l of lakes) for (const [q, r] of l) wet.add(key(q, r));
  assert.equal(wet.size, 60);
  const chartName = (q, r) => (wet.has(key(q, r)) ? 'water' : 'grassland');   // (the chart's terrain is the world's, whatever is loaded)
  const climate = (q) => ['snow', 'sand', '', 'ash', 'swamp'][((q % 5) + 5) % 5];
  const LOOK = { of: (q, r, coast, home) => ({ b: home ? '' : climate(q) }) };
  const EDGE_DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]], keyOf = key, plainGround = () => true;
  const W = createTileWater();
  const SEA = null, ringsOpen = 2;   // (demo-sea's open-sea rule: no sea here — the lakes' climates by coordinates)
  // one picture of the map: the tiles of `provs` (fresh objects, as a model is), `cloud` the provinces under cloud, `home` a province
  const picture = (provs, { cloud = new Set(), home = null } = {}) => {
    const byHex = new Map();
    for (const k of wet) { const [q, r] = k.split(',').map(Number); if (provs.has(provOf(q))) byHex.set(k, { q, r, name: 'water', p: provOf(q), pq: 0, cloud: cloud.has(provOf(q)) }); }
    const art = { homeProv: home === null ? null : `${home},0`, homeLook(t) { return this.homeProv === `${t.p},${t.pq}`; } };
    // (the painter's lines, as pinned above; `this` is the painter)
    const waterOf = function (t) {
      return (W && t.name === 'water' && !t.cloud && plainGround(t) ? (t.wk ??= W.of(t.q, t.r, {
        nameAt: chartName, busy: !!(t.tp && (t.tp.tall.length || t.tp.flat.length)),
        mouth: EDGE_DIRS.some(([dq, dr], e) => { const rt = byHex.get(keyOf(t.q + dq, t.r + dr)); return !!rt?.river && (rt.river >> ((e + 3) % 6) & 1) === 1; }),
        biomeAt: (q, r) => (SEA?.offshore(q, r, ringsOpen) ? '' : LOOK && !this.homeLook(t) ? LOOK.of(q, r, false, false).b : ''),
      })) : null);
    }.bind(art);
    const out = {};
    for (const [k, t] of byHex) { const wk = waterOf(t); if (wk) out[k] = wk.sprite ?? '(kept)'; }
    return out;
  };
  const ALL = new Set([0, 1, 2, 3, 4]), ref = picture(ALL);
  assert.equal(Object.keys(ref).length, 60, 'every water tile is chosen for');
  assert.ok(new Set(Object.values(ref)).size >= 4 && Object.values(ref).filter(v => /^(ash_water|swamp_pool)_/.test(v)).length >= 20, `the lakes wear their anchors' climates (${[...new Set(Object.values(ref))]})`);
  for (const l of lakes) assert.equal(new Set(l.map(([q, r]) => ref[key(q, r)].replace(/_\d+$/, ''))).size, 1, 'a lake is one water');
  // twenty camera paths: provinces come into the picture and leave it in different orders (a fixed sequence, no clock)
  let seed = 629; const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
  const seenBy = {};
  for (let path = 0; path < 20; path++) {
    const provs = new Set([Math.floor(rnd() * 5)]);
    for (let step = 0; step < 12; step++) {
      const p = Math.floor(rnd() * 5);
      if (provs.has(p) && provs.size > 1 && rnd() < 0.5) provs.delete(p); else provs.add(p);
      for (const [k, v] of Object.entries(picture(provs))) { assert.equal(v, ref[k], `path ${path} step ${step}, provinces ${[...provs]}: ${k}`); seenBy[k] = true; }
    }
  }
  assert.equal(Object.keys(seenBy).length, 60, 'all 60 were drawn on some path');
  // (a) the hidden half: the anchor's province under cloud, or one province alone — the seen half wears the same picture
  for (let p = 0; p < 5; p++) {
    for (const [k, v] of Object.entries(picture(ALL, { cloud: new Set([p]) }))) assert.equal(v, ref[k], `province ${p} under cloud: ${k}`);
    for (const [k, v] of Object.entries(picture(new Set([p])))) assert.equal(v, ref[k], `province ${p} alone: ${k}`);
  }
  // the viewer's home province is drawn temperate: its own water tiles take no climate's water, with the anchor's province
  // in the picture or not; the tiles outside it are as everywhere
  for (let home = 0; home < 5; home++) for (const provs of [ALL, new Set([home]), new Set([home, (home + 1) % 5])]) {
    for (const [k, v] of Object.entries(picture(provs, { home }))) {
      const q = Number(k.split(',')[0]);
      if (provOf(q) === home) assert.equal(/^(ash_water|swamp_pool|snow_ice|sand_lagoon|mist_lake)_/.test(v), false, `home ${home}: ${k} ${v}`);
      else assert.equal(v, ref[k], `home ${home}, outside it: ${k}`);
    }
    assert.deepEqual(picture(provs, { home }), Object.fromEntries(Object.entries(picture(ALL, { home })).filter(([k]) => provs.has(provOf(Number(k.split(',')[0]))))), `home ${home}: the same from every picture`);
  }
});
