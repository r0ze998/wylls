// village-bld-wire (owner r0ze 2026-12-08 20:15 「ガンガン進めて」, inbox 2026-12-08-2015-r0ze-bigger-village-buildings.md):
// the bigger village buildings on their tiles and the village tile's growth — VISUAL ONLY, walletless demo, lazy chunk.
//   map/tilebuild.mjs   setBuildingArt / buildingArtNow / paintVillageGrowth (the hook; none set = the code art as before)
//   map/buildings2.mjs  the painter (placeholder from the code art, or the village-bld-art sprites by manifest), growth,
//                       effects gated by the engine's motion mode
//   demo/src/buildings2-hud.mjs + pathfx-lazy.mjs + page-app.mjs  started from the lazy chunk; ?bld2=off installs nothing
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as TB from '../../permutation-server/web/frontier/map/tilebuild.mjs';
import * as B2 from '../../permutation-server/web/frontier/map/buildings2.mjs';
import { bld2Off } from '../demo/src/buildings2-hud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const WEB = '../../permutation-server/web/frontier/';

/** A 2D context that records what was drawn (and draws nothing). */
function stubCtx(log = []) {
  const g = { log, globalAlpha: 1, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) };
  for (const m of ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'fill', 'stroke', 'arc', 'ellipse', 'rect', 'clip', 'translate', 'scale', 'rotate', 'fillRect', 'strokeRect', 'quadraticCurveTo', 'setTransform', 'clearRect']) g[m] = (...a) => { log.push([m, ...a]); };
  g.drawImage = (...a) => log.push(['drawImage', ...a]);
  g.createRadialGradient = () => ({ addColorStop() {} });
  g.createLinearGradient = () => ({ addColorStop() {} });
  return g;
}
const stubDoc = () => ({ createElement: () => { const c = { width: 0, height: 0 }; const g = stubCtx(); c.getContext = () => g; return c; } });

test('the hook: no art set → the code art draws (the map as before); art that draws → the code art does not', () => {
  TB.setBuildingArt({});
  const v0 = TB.buildingArtNow().version;
  const a = stubCtx(); TB.paintBuildingTile(a, 0, 0, 44, { kind: 'farm', level: 2, own: true });
  assert.ok(a.log.length > 20, 'code art drew');
  let asked = 0;
  TB.setBuildingArt({ paint: () => { asked++; return true; } });
  assert.ok(TB.buildingArtNow().version > v0, 'the version grows (the still layers repaint)');
  const b = stubCtx(); TB.paintBuildingTile(b, 0, 0, 44, { kind: 'farm', level: 2 });
  assert.equal(asked, 1); assert.equal(b.log.length, 0, 'only the page art drew');
  // art that declines (false) or throws: the code art
  TB.setBuildingArt({ paint: () => false });
  const c = stubCtx(); TB.paintBuildingTile(c, 0, 0, 44, { kind: 'mine', level: 1 }); assert.ok(c.log.length > 10);
  TB.setBuildingArt({ paint: () => { throw new Error('x'); } });
  const d = stubCtx(); TB.paintBuildingTile(d, 0, 0, 44, { kind: 'mine', level: 1 }); assert.ok(d.log.length > 10);
  // growth: nothing without a page's art
  TB.setBuildingArt({});
  assert.equal(TB.paintVillageGrowth(stubCtx(), 0, 0, 44, { count: 5 }), false);
  TB.setBuildingArt({ growth: () => true });
  assert.equal(TB.paintVillageGrowth(stubCtx(), 0, 0, 44, { count: 5 }), true);
  TB.setBuildingArt({});
});

test('tileHash is tile-art\'s shared seed (same numbers as map/tileprops-scatter.mjs), salts 500..502 are this file\'s', () => {
  // (the formula of the tile-art contract; pinned values)
  assert.equal(B2.tileHash(0, 0, 0), 0);
  assert.equal(B2.tileHash(3, -2, 500), B2.tileHash(3, -2, 500));
  assert.notEqual(B2.tileHash(3, -2, 500), B2.tileHash(3, -2, 501));
  assert.deepEqual({ ...B2.BLD2_SALT }, { variant: 500, fx: 501, growVariant: 502, sails: 503, growth: 504 }, 'the manifest\'s tileHash salts (500..503) + the placeholder growth 504');
  for (const s of Object.values(B2.BLD2_SALT)) assert.ok(s >= 500 && s <= 599);
  assert.match(src(WEB + 'map/buildings2.mjs'), /Math\.imul\(q \| 0, 0x9E3779B1\) \^ Math\.imul\(r \| 0, 0x85EBCA77\) \^ Math\.imul\(salt \| 0, 0xC2B2AE3D\)/);
});

test('tiers 1 → 2 → 3 are visibly more: a bigger main house and more structures; growth steps 1 / 3 / 5 / 7', () => {
  const T = B2.BLD2_TIERS;
  assert.ok(T[1].scale < T[2].scale && T[2].scale < T[3].scale);
  assert.deepEqual([T[1].extra.length, T[2].extra.length, T[3].extra.length], [0, 1, 2]);
  assert.ok(T[1].scale >= 1.5, 'tier 1 already bigger than the code art (1.0)');
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 12].map(B2.growthStep), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

const ROW = (id, kind, tier, variant, extra = {}) => ({ id, file: `${id}.webp`, cell: [88, 104], anchor: [44, 62], box: [16, 30, 72, 78], top: 32, kind, tier, variant, fx: [{ at: [21.5, 39.4], kind: 'flag' }], ...extra });
test('the manifest of village-bld-art: rows checked (no path outside its dir, only the code\'s kinds), tier fallback, variant by tile', () => {
  assert.equal(B2.readManifest(null), null);
  assert.equal(B2.readManifest({ buildings: [{ ...ROW('x', 'farm', 1, 'a'), file: '../x.webp' }] }), null, 'no path out of the art dir');
  assert.equal(B2.readManifest({ buildings: [ROW('b', 'barracks', 1, 'a')] }), null, 'only the code\'s kinds');
  const m = B2.readManifest({ cell: { hexRadiusPx: 44 }, buildings: [ROW('farm_1_a', 'farm', 1, 'a'), ROW('farm_1_b', 'farm', 1, 'b'), ROW('farm_3_a', 'farm', 3, 'a', { base: { file: 'farm_3_a_base.webp' }, fx: [{ at: [60, 30], kind: 'sails', set: 'l' }] })],
    plots: [ROW('plot_a', 'plot', 1, 'a', { fx: [{ at: [44, 36], kind: 'timer' }] })],
    sails: { l: { hub: [28.6, 30.4], anchor: [44, 62], frames: [{ file: 'sails_l_0.webp', box: [7, 15, 50, 45] }] } },
    growth: { stages: [{ ...ROW('grow_3_a', null, 1, 'a'), cell: [176, 208], anchor: [88, 124], stage: 2, minBuildings: 3 }, { ...ROW('grow_1_a', null, 1, 'a'), cell: [176, 208], anchor: [88, 124], stage: 1, minBuildings: 1 }, { ...ROW('grow_1_b', null, 1, 'b'), cell: [176, 208], anchor: [88, 124], stage: 1, minBuildings: 1 }] } });
  assert.equal(m.buildings.length, 3); assert.equal(m.plots.length, 1); assert.ok(m.sails.l);
  assert.equal(m.buildings[2].base.file, 'farm_3_a_base.webp');
  assert.deepEqual(m.growth.map(g => g.min), [1, 1, 3], 'sorted');
  assert.equal(B2.pickSprite(m, 'farm', 2, 0, 0).tier, 1, 'tier 2 missing → tier 1');
  assert.equal(B2.pickSprite(m, 'farm', 3, 0, 0).id, 'farm_3_a');
  assert.equal(B2.pickSprite(m, 'mine', 1, 0, 0), null);
  const seen = new Set(); for (let q = 0; q < 20; q++) seen.add(B2.pickSprite(m, 'farm', 1, q, 0).id);
  assert.equal(seen.size, 2, 'both variants appear over tiles');
  assert.equal(B2.pickSprite(m, 'farm', 1, 5, 7).id, B2.pickSprite(m, 'farm', 1, 5, 7).id, 'the same tile, the same look');
  assert.equal(B2.pickSprite(m, 'farm', 1, 5, 7).variant, ['a', 'b'][B2.tileHash(5, 7, 500) % 2], 'the manifest\'s pick rule');
  assert.equal(B2.pickGrowth(m, 0, 0, 0), null);
  assert.equal(B2.pickGrowth(m, 2, 0, 0).stage, 1);
  assert.equal(B2.pickGrowth(m, 9, 0, 0).id, 'grow_3_a', 'the highest stage reached');
});

test('the real manifest (art/buildings2, village-bld-art): every kind × tier × 2 variants, files present, growth 4 stages', async () => {
  const { existsSync } = await import('node:fs');
  const dir = new URL(WEB + 'art/buildings2/', import.meta.url);
  if (!existsSync(new URL('manifest.json', dir))) return;   // (before the art branch is in)
  const m = B2.readManifest(JSON.parse(src(WEB + 'art/buildings2/manifest.json')));
  assert.ok(m, 'readable');
  for (const kind of TB.BUILDING_KINDS) for (const tier of [1, 2, 3]) assert.equal(m.buildings.filter(x => x.kind === kind && x.tier === tier).length, 2, `${kind} ${tier}`);
  assert.deepEqual([...new Set(m.growth.map(g => g.stage))].sort(), [1, 2, 3, 4]);
  for (const r of [...m.buildings, ...m.plots, ...m.growth]) for (const size of m.sizes) assert.ok(existsSync(new URL(`${size}/${r.file}`, dir)), `${size}/${r.file}`);
  for (const r of m.buildings.filter(x => x.base)) for (const size of m.sizes) assert.ok(existsSync(new URL(`${size}/${r.base.file}`, dir)), `${size}/${r.base.file}`);
});

test('the painter: draws every kind, never a plot (its ring timer stays the code art), the gold ring for own only; a host keeps it smaller', () => {
  const art = B2.createBuildings2({ base: null, doc: stubDoc() });
  for (const kind of TB.BUILDING_KINDS) for (const level of [1, 2, 3]) {
    const g = stubCtx();
    assert.equal(art.paint(g, 100, 100, 44, { kind, level, faction: 2, own: false, at: { hq: 1, hr: 2 } }), true, `${kind} ${level}`);
    assert.ok(g.log.some(c => c[0] === 'drawImage'), 'one bitmap copy');
  }
  assert.equal(art.paint(stubCtx(), 0, 0, 44, { kind: 'plot', share: 0.5 }), false);
  const own = stubCtx(), other = stubCtx();
  art.paint(own, 0, 0, 44, { kind: 'mine', level: 1, own: true, at: {} });
  art.paint(other, 0, 0, 44, { kind: 'mine', level: 1, own: false, at: {} });
  assert.ok(own.log.length > other.log.length, 'own: the yours ring too');
  const big = stubCtx(), small = stubCtx();
  art.paint(big, 0, 0, 44, { kind: 'farm', level: 3, at: {} });
  art.paint(small, 0, 0, 44, { kind: 'farm', level: 3, at: { hosted: true } });
  const w = g => g.log.find(c => c[0] === 'drawImage')[4];
  assert.ok(w(small) < w(big), 'a host on the tile: smaller art');
  // capped: the bitmap is shorter above the centre (it never rises over a site's foot just above)
  const free = stubCtx(), capped = stubCtx();
  art.paint(free, 0, 0, 44, { kind: 'library', level: 3, at: {} });
  art.paint(capped, 0, 0, 44, { kind: 'library', level: 3, at: { capped: true } });
  const top = g => g.log.find(c => c[0] === 'drawImage')[3];
  assert.ok(top(capped) > top(free), 'capped art starts lower');
  assert.ok(top(capped) >= -B2.TOP_CAPPED * 44 - 1);
});

test('the growth overlay: none below one building, more each step; effects only with motion full', () => {
  const art = B2.createBuildings2({ base: null, doc: stubDoc() });
  assert.equal(art.growth(stubCtx(), 0, 0, 44, { count: 0 }), false);
  assert.equal(art.growth(stubCtx(), 0, 0, 44, { count: 1, faction: 1, hq: 2, hr: 3 }), true);
  assert.equal(art.growth(stubCtx(), 0, 0, 44, { count: 9, faction: 1, hq: 2, hr: 3 }), true);
  art.paint(stubCtx(), 0, 0, 44, { kind: 'mint', level: 1, at: { hq: 0, hr: 0 } });
  assert.ok(art.spots.size >= 1, 'the mint\'s smoke spot is known');
  const st = mode => ({ mode, zoom: 1, invalidate() {} });
  assert.equal(art.overPainter(stubCtx(), st('reduced')), 0, 'reduced motion: none');
  assert.equal(art.overPainter(stubCtx(), st('off')), 0, 'effects off: none');
  const g = stubCtx();
  assert.ok(art.overPainter(g, st('full')) > 0, 'full: smoke');
});

test('the outskirts (growth stages): under the village, kept off a marked tile above (cap) and beside (side clip)', async () => {
  const man = { buildings: [ROW('farm_1_a', 'farm', 1, 'a')], growth: { stages: [{ ...ROW('grow_1_a', null, 1, 'a'), box: [18, 20, 162, 130], cell: [176, 208], anchor: [88, 124], stage: 1, minBuildings: 1 }] } };
  const imgs = [];
  class Img { constructor() { imgs.push(this); } set src(v) { this._src = v; queueMicrotask(() => this.onload?.()); } }
  const art = B2.createBuildings2({ base: new URL('https://x.test/art/buildings2/'), doc: stubDoc(), Image: Img });
  assert.ok(art.setManifest(man));
  art.growth(stubCtx(), 0, 0, 44, { count: 1 });   // (asks for the picture)
  await new Promise(r => setTimeout(r, 5));
  const open = stubCtx(); assert.equal(art.growth(open, 0, 0, 44, { count: 1 }), true);
  assert.ok(!open.log.some(c => c[0] === 'clip'), 'nothing marked: no clip');
  const side = stubCtx(); art.growth(side, 0, 0, 44, { count: 1, left: true });
  const rect = side.log.find(c => c[0] === 'rect');
  assert.ok(rect && Math.abs(rect[1] + B2.SIDE_CLIP * 44) < 1e-9, 'left edge at the hex\'s own half-width');
  const capped = stubCtx(); art.growth(capped, 0, 0, 44, { count: 1, capped: true });
  const di = c => c.log.find(x => x[0] === 'drawImage');
  assert.ok(di(capped)[7] > di(open)[7] && di(capped)[9] < di(open)[9], 'capped: the top is cut');
  const sp = src(WEB + 'map/sprites.mjs');
  assert.match(sp, /left = marked\(t\.q - 1, t\.r\), right = marked\(t\.q \+ 1, t\.r\)/);
});

test('?bld2=off and the wiring: started from the lazy chunk only (first-load budget), nothing rule-side reads it', () => {
  assert.equal(bld2Off('?bld2=off'), true);
  assert.equal(bld2Off('?lang=en'), false);
  const app = src('../demo/src/page-app.mjs');
  assert.match(app, /pathFxChunk\(\)\.then\(\(\{ startBuildings2 \}\) => whenParsed\(\(\) => startBuildings2\(\{ fx: pathFx, invalidate: fstate\.invalidate \}\)\)/);
  assert.doesNotMatch(app, /import .*buildings2/, 'never a static import');
  assert.match(src('../demo/src/pathfx-lazy.mjs'), /export \{ startBuildings2 \} from '\.\/buildings2-hud\.mjs';/);
  const hud = src('../demo/src/buildings2-hud.mjs');
  assert.match(hud, /if \(bld2Off\(\)\) return \(\) => \{\};/);
  // the painter reads no rule: no world, rules, plots rule or state module
  const b2 = src(WEB + 'map/buildings2.mjs');
  for (const m of ['fplots', 'liveworld', 'rules.mjs', 'fstate', 'fland']) assert.ok(!new RegExp(`from '[^']*${m}`).test(b2), m);
  // the map passes where the building stands and draws the growth behind the village
  const sp = src(WEB + 'map/sprites.mjs');
  assert.match(sp, /const at = \{ hq: t\.q, hr: t\.r, capped, hosted:/);
  assert.match(sp, /paintVillageGrowth\(g, t\.x, t\.y, RADIUS, \{ count, own: !!mineV, faction: t\.owner/);
  assert.match(sp, /sig\.push\(`bld2:\$\{buildingArtNow\(\)\.version\}`\)/);
  // the effects: the engine's motion mode (fx/motion.mjs: Effects full and no reduced motion)
  assert.match(b2, /if \(st\.mode !== 'full' \|\| !spots\.size\) return 0;/);
});
