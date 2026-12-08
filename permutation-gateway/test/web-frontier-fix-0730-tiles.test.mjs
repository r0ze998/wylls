// fix-0730-tiles (owner 2026-12-09 07:30, "ok" to Grok's 07:28 batch: items 7, 8, 9 as ★; + BUG LP80-1). VISUAL ONLY.
//   (7) Q-LPT-1 (b)  tile-paths' variation buildings on land the viewer has not surveyed: in the chart's sepia ink (a faint
//                    line, no colour, no cast shadow); a conquest look's banners in the castle holder's colour
//   (8) Q-LPT-3 (b)  props off the six nation hues (fairy ring pale blue, big mushrooms brown / cream, the orange trees —
//                    the maple accent and the ash land's leaves round Fjordal — olive-gold / charred umber); ring-shaped
//                    props never within 1 tile of a castle or village
//   (9) Q-LPT-4 (b)  below the tile view the biome grounds lie half way back to the temperate green; a nation's wash once
//                    more over a biome's ground; a dark ring round the world view's village marks
//   LP80-1           the water's shimmer never showed: tile-fx reads a water tile's kind from `t.wk`, which only the
//                    (cached) ground bitmap set — the per-frame props pass now asks for it
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PATH_INK, bannerPixels, bannerRed, bannerSprite, hasBanners, inkPixels, inkSprite, isVariety } from '../../permutation-server/web/frontier/map/pathink.mjs';
import { clearPathTiles, pathTilesNow, setPathLayer } from '../../permutation-server/web/frontier/map/pathtiles.mjs';
import { pathVarietyFromGoal } from '../../permutation-server/web/frontier/map/pathtiles-variety.mjs';
import { TILE_PROP_RINGS, TILE_PROP_RING_CLEAR, ringPropClear } from '../../permutation-server/web/frontier/map/tileprops.mjs';
import { PALETTE } from '../../permutation-server/web/frontier/map/tilelook.mjs';
import { createTileWater, waterFxFor } from '../../permutation-server/web/frontier/map/tilewater.mjs';
import { NATION_FILL } from '../../permutation-server/web/frontier/palette.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const SPRITES = src('../../permutation-server/web/frontier/map/sprites.mjs');
// (the chart's ink, read from its source: importing map/chart.mjs brings the survey's whole import tree into this test)
const CHART = { ink: src('../../permutation-server/web/frontier/map/chart.mjs').match(/ink: '(#[0-9a-f]{6})'/)[1] };
const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lin = c => c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const lab = v => { const X = [0.4124564, 0.3575761, 0.1804375], Y = [0.2126729, 0.7151522, 0.0721750], Z = [0.0193339, 0.1191920, 0.9503041]; const d = (A, w) => (A[0] * v[0] + A[1] * v[1] + A[2] * v[2]) / w; const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); const fx = f(d(X, 0.95047)), fy = f(d(Y, 1)), fz = f(d(Z, 1.08883)); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]; };
/** The least CIELAB dE76 (normal vision) from a colour to the six nation colours. */
const offNations = c => Math.min(...NATION_FILL.map(n => { const A = lab(lin(typeof c === 'string' ? hx(c) : c)), B = lab(lin(hx(n))); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); }));

// ------------------------------------------------------------------ LP80-1
test('LP80-1: the per-frame props pass sets a water tile\'s kind (t.wk) before anything can return, so tile-fx sees lake water and glints it', () => {
  const body = SPRITES.slice(SPRITES.indexOf('const propsOf = (t) => {'));
  const call = body.indexOf("if (t.name === 'water') waterOf(t);"), chart = body.indexOf('if (t.lv < L2) {'), cloudEnd = body.indexOf('if (t.cloud) {');
  assert.ok(call > cloudEnd && call > 0, 'propsOf asks for the water\'s kind');
  assert.ok(call < chart, 'before the first return of a land tile (the chart / relic / path branches)');
  // waterOf keeps the kind on the tile: `t.wk ??= WATER.of(...)`
  assert.match(SPRITES, /const waterOf = \(t\) => \(WATER && t\.name === 'water' && !t\.cloud && plainGround\(t\) \? \(t\.wk \?\?= WATER\.of\(/);
  // and with the kind on the tile the effects are there: a lake glints on about half its tiles, ash water carries no fish
  const W = createTileWater(), lake = [[0, 0], [1, 0], [0, 1]], wet = new Set(lake.map(([q, r]) => `${q},${r}`));
  const nameAt = (q, r) => (wet.has(`${q},${r}`) ? 'water' : 'grassland');
  let shimmer = 0, n = 0;
  for (let dx = 0; dx < 60; dx++) {
    const at = new Set(lake.map(([q, r]) => `${q + dx * 9},${r}`)), name = (q, r) => (at.has(`${q},${r}`) ? 'water' : 'grassland');
    for (const [q0, r] of lake) { const q = q0 + dx * 9, t = { q, r, name: 'water', cloud: false, wk: W.of(q, r, { nameAt: name }) }; n++; if (waterFxFor(t).some(a => a.k === 'shimmer')) shimmer++; }
  }
  assert.ok(nameAt(0, 0) === 'water' && shimmer > n * 0.3 && shimmer < n * 0.7, `glints ${shimmer}/${n}`);
  const ash = { q: 3, r: 4, name: 'water', cloud: false, wk: { kind: 'ash_water' } };
  assert.equal(waterFxFor(ash).some(a => a.k === 'fish'), false, 'ash water: no fish');
  // the built demo's live check asserts it on the spectator's page
  assert.match(src('../demo/tile-fx-check.mjs'), /check\(!!spots\.shimmer, /);
});

// ------------------------------------------------------------------ (7) Q-LPT-1 (b)
/** An RGBA sprite w × h: a solid red banner block with a gold stripe, and a soft dark cast shadow beside it. */
const sprite = (w = 12, h = 10) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (x >= 2 && x < 7 && y >= 2 && y < 8) { const gold = y === 5; px.set(gold ? [230, 180, 40, 255] : [204, 30, 36, 255], i); }
    else if (x >= 7 && x < 11 && y >= 5 && y < 9) px.set([10, 10, 12, 110], i);   // the cast shadow: soft alpha
  }
  return px;
};
test('(7) the ink: only the solid building, in the chart\'s sepia, a line round it and its main edges, a faint wash inside, no shadow, no colour', () => {
  const w = 12, h = 10, out = inkPixels(sprite(w, h), w, h);
  assert.deepEqual([...PATH_INK.rgb], hx(CHART.ink), 'the chart\'s own ink');
  const at = (x, y) => [...out.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
  for (let y = 5; y < 9; y++) for (let x = 7; x < 11; x++) assert.equal(at(x, y)[3], 0, `no cast shadow at ${x},${y}`);
  assert.equal(at(2, 3)[3], Math.round(PATH_INK.line * 255), 'the outline');
  assert.equal(at(4, 4)[3], Math.round(PATH_INK.inner * 255), 'an edge inside (the gold stripe below)');
  assert.equal(at(4, 3)[3], Math.round(PATH_INK.wash * 255), 'the wash');
  for (let i = 0; i < out.length; i += 4) if (out[i + 3]) assert.deepEqual([out[i], out[i + 1], out[i + 2]], hx(CHART.ink));
  assert.ok(PATH_INK.line <= 0.5 && PATH_INK.wash <= 0.1, 'faint');
  // without a canvas the sprite is drawn as it is (and nothing throws)
  const img = { width: 4, height: 4 };
  assert.equal(inkSprite(img), img); assert.equal(bannerSprite(img, 2), img); assert.equal(bannerSprite(img, 9), img);
});
test('(7) the banners: the render\'s red turns into the holder\'s colour with its light kept; gold, wood, stone and shadow stay', () => {
  const w = 12, h = 10, px = sprite(w, h);
  for (let n = 0; n < 6; n++) {
    const out = bannerPixels(px, n), c = hx(NATION_FILL[n]);
    assert.deepEqual([...out.slice((3 * w + 3) * 4, (3 * w + 3) * 4 + 3)], c, `nation ${n}: banner = its colour`);
    assert.deepEqual([...out.slice((5 * w + 3) * 4, (5 * w + 3) * 4 + 4)], [230, 180, 40, 255], 'gold trim kept');
    assert.deepEqual([...out.slice((6 * w + 8) * 4, (6 * w + 8) * 4 + 4)], [10, 10, 12, 110], 'shadow kept');
  }
  assert.equal(bannerRed(204, 30, 36), true); assert.equal(bannerRed(120, 80, 50), false, 'wood'); assert.equal(bannerRed(230, 180, 40), false, 'gold');
  assert.equal(bannerRed(128, 128, 128), false, 'stone');
  assert.equal(isVariety('v_war_siege') && hasBanners('v_war_siege') && !hasBanners('v_sci_lab') && !isVariety('library_2'), true);
});
test('(7) a conquest look carries the castle holder; the store keeps it per tile; the painter inks variations on the chart and colours banners on surveyed land', () => {
  const castles = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]].map(([p, q], n) => ({ nation: n, p, q, tile: 30, holder: n }));
  const g = { turn: 100, castles: castles.map(c => ({ ...c })), progress: [], arriving: [{ p: 0, q: 1, tile: 30, nation: 4 }],
    science: { known: [2, 0, 0, 0, 0, 0] }, economy: { sites: [], caravans: [] }, exploration: { marker: null, holder: null }, diplomacy: null };
  g.castles[3].holder = 5;   // Fjordal took Dunmar's castle
  const list = pathVarietyFromGoal(g);
  const war = list.filter(e => e.id.startsWith('v_war_')), other = list.filter(e => !e.id.startsWith('v_war_'));
  assert.ok(war.length > 0 && other.length > 0);
  const nearCastle = (e, c) => e.p === c.p && e.q === c.q;
  for (const e of war) assert.ok(Number.isInteger(e.n), `${e.id} has its holder`);
  assert.ok(war.filter(e => nearCastle(e, castles[3])).every(e => e.n === 5), 'round the captured castle: the captor\'s colour');
  assert.ok(war.some(e => e.id === 'v_war_siege' && e.n === 1), 'the besieged castle\'s siege camp: its holder (Borealis)');
  for (const e of other) assert.equal('n' in e, false, `${e.id}: no colour of its own`);
  clearPathTiles();
  setPathLayer('variety', list);
  const now = pathTilesNow(), k = `${war[0].p},${war[0].q},${war[0].tile}`;
  assert.equal(now.tintByTile.get(k), war[0].n);
  assert.equal(setPathLayer('variety', list.map(e => ({ ...e }))), false, 'the same list: no new version');
  assert.equal(setPathLayer('variety', list.map(e => (e.id.startsWith('v_war_') ? { ...e, n: (e.n + 1) % 6 } : e))), true, 'a new holder: a new version');
  clearPathTiles();
  // the painter: on the chart (lv < L2) a variation is drawn through inkSprite; on surveyed land a war look through bannerSprite
  assert.match(SPRITES, /import \{ bannerSprite, hasBanners, inkSprite, isVariety \} from '\.\/pathink\.mjs';/);
  assert.match(SPRITES, /else if \(t\.path && !far\) for \(const id of t\.path\) \{ const img = this\.image\('paths', s\.key, id\); if \(img\) raise\(t\.x, t\.y, \(\) => draw\(isVariety\(id\) \? inkSprite\(img\) : img, t\)\); \}/);
  assert.match(SPRITES, /const pathImg = \(id\) => \{ const img = this\.image\('paths', s\.key, id\); return img && hasBanners\(id\) \? bannerSprite\(img, t\.pathN\) : img; \};/);
  assert.equal((SPRITES.match(/const img = pathImg\(id\); if \(img\) stand\(img, t\);/g) ?? []).length, 2, 'big art and small marks alike');
});

// ------------------------------------------------------------------ (8) Q-LPT-3 (b)
test('(8) the props\' colours are off the six nation hues (dE76 >= 20 from every nation colour); the old red, purple and orange are gone', () => {
  const py = src('../../docs/frontier/art/tileprops/_src/tileprops3d.py');
  const fn = name => py.slice(py.indexOf(`def ${name}(`), py.indexOf('\ndef ', py.indexOf(`def ${name}(`) + 4));
  const cols = s => [...s.matchAll(/#[0-9a-f]{6}/gi)].map(m => m[0].toLowerCase());
  // the fairy ring's caps (pale blue), the big mushrooms (brown → cream), the maple's crown (olive-gold)
  assert.match(fn('shroomring'), /C\.mix\(hx\("#6f8fb4"\), hx\("#b4cce4"\)/);
  assert.match(fn('mushrooms'), /def mushrooms\(K, rng, lo="#6e5038", hi="#c8aa82"/);
  assert.match(fn('tree_maple'), /crown\(K, rng, 0, Z0 \+ 0\.8, 0\.46, hx\("#5e5a24"\), hx\("#a8a048"\)/);
  for (const c of ['#6f8fb4', '#b4cce4', '#6e5038', '#c8aa82', '#5e5a24', '#a8a048']) assert.ok(offNations(c) >= 20, `${c} dE ${offNations(c).toFixed(1)}`);
  for (const old of ['#6a2ac0', '#c07af8', '#a81f1c', '#ee3b2c', '#b8321f', '#f08a2c']) assert.equal(cols(fn('shroomring') + fn('mushrooms') + fn('tree_maple')).includes(old), false, old);
  // the ash land's leaves (forests and every tree recoloured on ash): charred umber to ash-khaki, not Fjordal's orange
  for (const c of PALETTE.ash.leaf) assert.ok(offNations(c) >= 20, `ash leaf ${c} dE ${offNations(c).toFixed(1)}`);
  // the re-rendered maple's box (export.sh boxes.json) is the roster's
  assert.match(src('../../permutation-server/web/frontier/map/tileprops-scatter.mjs'), /tree_maple: \{ box: \[22, 12, 83, 66\] \}/);
});
test('(8) a ring-shaped prop (fairy ring, henge, stone circle) never stands within 1 tile of a castle or village', () => {
  assert.deepEqual([...TILE_PROP_RINGS].sort(), ['henge', 'shroomring', 'stones']);
  assert.equal(TILE_PROP_RING_CLEAR, 2);
  const at = (hq, hr) => (q, r) => q === hq && r === hr;
  assert.equal(ringPropClear(0, 0, at(0, 0)), false);
  for (const [dq, dr] of [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]]) assert.equal(ringPropClear(0, 0, at(dq, dr)), false, `next to ${dq},${dr}`);
  for (const [dq, dr] of [[2, 0], [2, -2], [0, 2], [-2, 1], [1, 1]]) assert.equal(ringPropClear(0, 0, at(dq, dr)), true, `2 tiles off: ${dq},${dr}`);
  assert.match(SPRITES, /const holdingAt = \(q, r\) => \{ const u = byHex\.get\(keyOf\(q, r\)\); return !!u && u\.site !== undefined && u\.state > 0; \};/);
  assert.match(SPRITES, /if \(TILE_PROP_RINGS\.has\(it\.id\) && !ringPropClear\(t\.q, t\.r, holdingAt\)\) return false;/);
});

// ------------------------------------------------------------------ (9) Q-LPT-4 (b)
test('(9) from afar the biome grounds lie half way back to green; the wash once more on biome land; the world\'s village marks ringed dark', () => {
  // (read from the source: importing the painter would put this test's closure through the whole map — key-free CI)
  assert.match(SPRITES, /^export const BIOME_WORLD = Object\.freeze\(\{ far: 0\.5, wash: 0\.6, ring: 1 \}\);$/m);
  // far: the temperate ground first, the biome's at BIOME_WORLD.far over it (land only, not water)
  assert.match(SPRITES, /const green = far && lk\?\.b && plainGround\(t\) && t\.name !== 'water' \? this\.image\('terrain', s\.key, `\$\{coded\(t\) \? RELIEF_GROUND\[t\.name\] : t\.name\}_\$\{t\.v\}`\) : null;/);
  // (one pre-blended sprite per pair, made once: the far bitmaps keep one draw a tile; the two-draw path without a canvas)
  assert.match(SPRITES, /const both = green && fadedGround\(img, green\);\n\s*if \(both\) draw\(both, t\);\n\s*else if \(green\) \{ draw\(green, t\); g\.globalAlpha = BIOME_WORLD\.far; draw\(img, t\); g\.globalAlpha = 1; \}\n\s*else draw\(img, t\);/);
  assert.match(SPRITES, /if \(g\) \{ g\.drawImage\(green, 0, 0, w, h\); g\.globalAlpha = BIOME_WORLD\.far; g\.drawImage\(img, 0, 0, w, h\); g\.globalAlpha = 1; out = cv; \}/);
  assert.match(SPRITES, /if \(o && !far && lookOf\(t\)\?\.b\) \{ g\.globalAlpha = \(w\.quiet \? OTHER_WASH : 1\) \* BIOME_WORLD\.wash; draw\(o, t\);/);
  assert.match(SPRITES, /ctx\.lineWidth = BIOME_WORLD\.ring \* unit; ctx\.strokeStyle = 'rgba\(20,26,24,0\.85\)'; ctx\.stroke\(\);/);
  // the far bitmaps are the views below the tile view: LOD_EDGES.tileIn is the owner's "zoom about 0.5"
  assert.match(src('../../permutation-server/web/frontier/map/fmap.mjs'), /export const LOD_EDGES = Object\.freeze\(\{ provinceIn: 0\.14, provinceOut: 0\.12, tileIn: 0\.5, tileOut: 0\.45 \}\);/);
});
