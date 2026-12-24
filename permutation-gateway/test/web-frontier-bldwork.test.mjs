// buildings-on-tiles (owner r0ze 2026-12-14 19:28 「農場とか作ってもタイルに表示されないので、表示されるようにして動いている
// 様子が欲しい。」): the own buildings at work on their tiles (web/frontier/map/bldwork.mjs). Held here:
//   · from the board record ONLY, each built building maps to its kind and tier, and that (kind, tier) has a drawn tile
//     sprite in the shipped art (art/buildings2/manifest.json through map/buildings2.mjs pickSprite); a plot under way
//     maps to the staked-plot look; the village's own tile is marked `home` (its annex)
//   · every kind has work; each kind's tile gets hands at the near view (the Farm crops too, in the ground pass)
//   · visual only, deterministic (salts 900..949, no Math.random, no state on tiles); nothing at the far view, with Effects
//     off, on the selected tile or under a host; reduced motion = a still picture (no bits, no frame asked)
//   · a phone gets one hand a building and the slower frame
//   · the demo starts it from the one lazy chunk, on by default, ?bldwork=off / ?tiles=off: none (pinned page lines)
// bldwork-live-anim (2026-12-24): the buildings' own motion, and the live Frontier page. Held here:
//   · the tier-3 Farm's sails turn (a pure function of the clock and the tile), rest under reduced motion, are absent
//     at tier 1 / 2; over the code art the still picture leaves them (and the Mint's smoke) to this painter — one
//     windmill, one plume — and takes them back when the painter stops
//   · smoke: the Mint's forge plume with embers, the Farm's hearth wisp, the Lumber camp's fire; deterministic, nothing
//     kept between frames; still or none under reduced motion, nothing with Effects off
//   · the Quarry's hoist (tier 2+), the Mine's lantern and jolting cart, the Library's lamp and windows (tier 2+), a
//     plot's dust and spark; workOf() is pure
//   · the live page (app.mjs) asks for the module on demand (never a static import), on by default, ?bldwork=off /
//     ?tiles=off: none; not in the walletless demo (which starts its own)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BLDWORK_FRAME_MS, BLDWORK_MIN_R, BLDWORK_SALT, BUDGET_MS, MAX_WORKERS, PHONE_W, WORK, SAIL_REST, CODE_AT, SPRITE_FARM_HEARTH,
  bldWorkSpots, buildingWorkStats, installBuildingWork, paintBuildingWork, workOf, sailAngle, landWorkSpots,
} from '../../permutation-server/web/frontier/map/bldwork.mjs';
import { pickSprite, readManifest } from '../../permutation-server/web/frontier/map/buildings2.mjs';
import { BUILDING_KINDS, buildingArtNow, paintBuildingCode, paintFarmSails, setBuildingArt, setLiveCues } from '../../permutation-server/web/frontier/map/tilebuild.mjs';
import { tileHash as lifeHash } from '../../permutation-server/web/frontier/map/villagelife.mjs';
import { tileHash as bld2Hash, BLD2_SALT, CELL_LIFT } from '../../permutation-server/web/frontier/map/buildings2.mjs';
import { tileSwitchOff } from '../../permutation-server/web/frontier/map/tileswitch.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const SRC = src('../../permutation-server/web/frontier/map/bldwork.mjs');
const MANIFEST = JSON.parse(src('../../permutation-server/web/frontier/art/buildings2/manifest.json'));
const R = 44, SQRT3 = Math.sqrt(3), FL = 0.76;
const tileAt = (q, r, more = {}) => ({ q, r, x: SQRT3 * R * (q + r / 2), y: R * 1.5 * r * FL, name: 'plains', cloud: false, lv: 3, fog: 'clear', p: 0, pq: 0, idx: (q + 50) * 100 + (r + 50), ...more });
const land = (n = 4, extra = []) => { const at = new Map(extra.map(t => [`${t.q},${t.r}`, t])), out = []; for (let q = -n; q <= n; q++) for (let r = -n; r <= n; r++) out.push(at.get(`${q},${r}`) ?? tileAt(q, r)); return out; };
const idx = (q, r) => (q + 50) * 100 + (r + 50);
/** A 2D context that records every mark (rects, arcs, paths) — tolerant of every call the painter makes. */
function fakeCtx() {
  const log = { rects: 0, arcs: 0, fills: 0, strokes: 0, colours: [] };
  const ctx = new Proxy({ log, globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, globalCompositeOperation: 'source-over' }, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'fillRect') return (x, y, w, h) => { assert.ok([x, y, w, h].every(Number.isFinite), `rect ${[x, y, w, h]}`); log.rects++; log.colours.push(o.fillStyle); };
      if (k === 'arc') return (...a) => { assert.ok(a.every(Number.isFinite), 'arc'); log.arcs++; };
      if (k === 'fill') return () => { log.fills++; log.colours.push(o.fillStyle); };
      if (k === 'stroke') return () => { log.strokes++; };
      if (k === 'createRadialGradient') return () => ({ addColorStop() {} });
      return () => {};
    },
    set(o, k, v) { o[k] = v; return true; },
  });
  return ctx;
}
const view = (over = {}) => ({ t: 3.7, zoom: 1, px: 1, mode: 'full', view: { x: 0, y: 0, zoom: 1 }, size: { width: 1440, height: 900 }, invalidate() {}, ...over });
const plot = (item, q, r, done, more = {}) => ({ p: 0, q: 0, tile: idx(q, r), item, copies: done, ...more });
const NOW = 1000;

test('buildings-on-tiles: each built building maps to a drawn tile sprite from the record only', () => {
  const man = readManifest(MANIFEST);
  assert.ok(man, 'the shipped manifest reads');
  assert.deepEqual(BUILDING_KINDS, ['farm', 'lumber', 'quarry', 'mine', 'mint', 'library']);
  const village = { p: 0, q: 0, tile: idx(0, 0) };
  for (let item = 0; item < 6; item++) for (let n = 1; n <= 4; n++) {
    // n finished copies (a 4th copy goes to another tile in the rules, but the record may say so: tier caps at 3)
    const rec = [plot(item, 1, 0, Array.from({ length: n }, (_, i) => NOW - 10 - i))];
    const [s] = bldWorkSpots(rec, NOW, village);
    assert.equal(s.kind, BUILDING_KINDS[item]);
    assert.equal(s.tier, Math.min(3, n));
    assert.equal(s.home, false);
    for (const [hq, hr] of [[0, 0], [3, -2], [-7, 5]]) {
      const sp = pickSprite(man, s.kind, s.tier, hq, hr);
      assert.ok(sp && sp.kind === s.kind && sp.tier === s.tier, `${s.kind} tier ${s.tier} has its own sprite at (${hq},${hr})`);
    }
    assert.ok(workOf(s.kind, s.tier), `${s.kind} has work`);
  }
  // a plot under way (no copy finished): the staked-plot look, which the art has
  const [u] = bldWorkSpots([plot(0, 1, 0, [NOW + 50])], NOW, village);
  assert.equal(u.kind, 'plot'); assert.equal(u.built, 'farm');
  assert.ok(man.plots.length > 0, 'the art has the staked plot');
  // the village's own tile: home (its annex)
  assert.equal(bldWorkSpots([plot(1, 0, 0, [NOW - 1])], NOW, village)[0].home, true);
  // nothing from a bad record
  assert.deepEqual(bldWorkSpots(null, NOW), []);
  assert.deepEqual(bldWorkSpots([{ item: 9, copies: [1] }, { item: 0, copies: [] }], NOW), []);
  // the record is not written
  const rec = [plot(2, 1, 0, [5, 6])]; const copy = JSON.stringify(rec);
  bldWorkSpots(rec, NOW, village); assert.equal(JSON.stringify(rec), copy);
});

test('buildings-on-tiles: every kind works on its tile at the near view; the farm also has crops (ground pass)', () => {
  const tiles = land();
  for (let item = 0; item < 6; item++) {
    const kind = BUILDING_KINDS[item];
    const spots = bldWorkSpots([plot(item, 2, 0, [NOW - 5])], NOW, { p: 0, q: 0, tile: idx(0, 0) });
    const over = fakeCtx(), ground = fakeCtx();
    const n = paintBuildingWork(over, view({ tiles, spots }), 'over');
    const g = paintBuildingWork(ground, view({ tiles, spots }), 'ground');
    assert.ok(n > 0 && over.log.rects > 0, `${kind}: hands drawn (${n})`);
    assert.equal(buildingWorkStats().kinds[kind], 1);
    if (kind === 'farm') assert.ok(g > 0 && ground.log.fills > 0, 'farm: crops'); else assert.equal(g, 0, `${kind}: no crops`);
  }
  // tier 3 farm: three hands; a phone: one
  const spots = bldWorkSpots([plot(0, 2, 0, [1, 2, 3])], NOW);
  paintBuildingWork(fakeCtx(), view({ tiles, spots }), 'over');
  assert.equal(buildingWorkStats().workers, 3);
  paintBuildingWork(fakeCtx(), view({ tiles, spots, size: { width: 390, height: 844 } }), 'over');
  assert.equal(buildingWorkStats().workers, 1);
  for (const k of Object.keys(WORK)) assert.equal(workOf(k, 3, true).crew, 1, `${k}: one hand on a phone`);
  assert.equal(workOf('nope', 1), null);
});

test('buildings-on-tiles: visual only and deterministic; kept clear; reduced motion still; off / out of view nothing', () => {
  for (const v of Object.values(BLDWORK_SALT)) assert.ok(v >= 900 && v <= 949, `salt ${v}`);
  const code = SRC.replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.random/);
  assert.doesNotMatch(code, /\bt\.(?:hero|tier|state|owner|site|path|name|camp|x|y|q|r|p|idx)\s*=[^=]/, 'never writes a tile field');
  assert.doesNotMatch(code, /localStorage|\.order\(|fetch\(|Audio/, 'no save, no order, no network, no sound');
  const tiles = land(), spots = bldWorkSpots([plot(1, 1, 0, [1]), plot(4, -1, 1, [1, 2]), plot(0, 0, -2, [1])], NOW);
  const a = fakeCtx(), b = fakeCtx();
  paintBuildingWork(a, view({ tiles, spots }), 'over'); paintBuildingWork(b, view({ tiles, spots }), 'over');
  assert.equal(JSON.stringify(a.log), JSON.stringify(b.log), 'the same time → the same picture');
  // Effects off: nothing
  assert.equal(paintBuildingWork(fakeCtx(), view({ tiles, spots, mode: 'off' }), 'over'), 0);
  // reduced motion: the hands stand, no chips / dust / sparks, no carrier
  paintBuildingWork(fakeCtx(), view({ tiles, spots, mode: 'reduced' }), 'over');
  const red = buildingWorkStats();
  assert.ok(red.workers > 0 && red.bits === 0, `reduced: still hands (${red.workers}), no bits (${red.bits})`);
  // the selected tile is skipped; a tile out of sight too
  const one = bldWorkSpots([plot(1, 1, 0, [1])], NOW);
  assert.equal(paintBuildingWork(fakeCtx(), view({ tiles, spots: one, selected: { p: 0, q: 0, idx: idx(1, 0) } }), 'over'), 0);
  const fogged = land(4, [tileAt(1, 0, { fog: 'unopened' })]);
  assert.equal(paintBuildingWork(fakeCtx(), view({ tiles: fogged, spots: one }), 'over'), 0);
  // a host's figure on the spot: its hands are not drawn there
  const t = tileAt(1, 0);
  paintBuildingWork(fakeCtx(), view({ tiles, spots: one, tokens: [{ x: t.x, y: t.y + 0.36 * R }] }), 'over');
  assert.ok(buildingWorkStats().hidden > 0 && buildingWorkStats().workers === 0, 'kept clear of a host');
  // out of view
  assert.equal(paintBuildingWork(fakeCtx(), view({ tiles, spots: one, view: { x: 5000, y: 5000, zoom: 1 } }), 'over'), 0);
  assert.ok(MAX_WORKERS >= 20 && PHONE_W === 700);
});

test('buildings-on-tiles: the engine — ground + over painters, frames only with full motion and the near view', async () => {
  const painters = { ground: [], over: [] };
  const fx = { onPaint(layer, fn) { painters[layer].push(fn); return () => { painters[layer] = painters[layer].filter(f => f !== fn); }; } };
  let asked = 0;
  const h = installBuildingWork(fx, { plots: () => [plot(3, 1, 0, [1])], now: () => NOW });
  assert.equal(painters.ground.length, 1); assert.equal(painters.over.length, 1);
  const tiles = land();
  const st = over => view({ tiles, invalidate: () => { asked++; }, ...over });
  painters.ground[0](fakeCtx(), st()); assert.ok(painters.over[0](fakeCtx(), st()) > 0, 'the mine works');
  await new Promise(r => setTimeout(r, BLDWORK_FRAME_MS.desk + 40));
  assert.ok(asked >= 1, 'a frame asked at full motion');
  asked = 0;
  painters.ground[0](fakeCtx(), st({ mode: 'reduced' })); painters.over[0](fakeCtx(), st({ mode: 'reduced' }));
  await new Promise(r => setTimeout(r, BLDWORK_FRAME_MS.desk + 40));
  assert.equal(asked, 0, 'no frame asked under reduced motion');
  // the far view (hex radius under BLDWORK_MIN_R on screen): nothing
  const far = (BLDWORK_MIN_R - 1) / R;
  assert.equal(painters.over[0](fakeCtx(), st({ zoom: far, px: 1 / far, view: { x: 0, y: 0, zoom: far } })), 0);
  h.enable(false); assert.equal(painters.over[0](fakeCtx(), st()), 0, 'disabled: nothing');
  h.off(); assert.equal(painters.ground.length + painters.over.length, 0);
  assert.ok(BLDWORK_FRAME_MS.phone > BLDWORK_FRAME_MS.desk, 'slower frame on a phone');
});

test('buildings-on-tiles: the demo starts it from the lazy chunk, on by default; ?bldwork=off / ?tiles=off: none (pinned lines)', () => {
  const app = src('../demo/src/page-app.mjs'), lazy = src('../demo/src/pathfx-lazy.mjs'), life = src('../../permutation-server/web/frontier/map/villagelife.mjs');
  assert.match(app, /^if \(globalThis\.document && !tileSwitchOff\('bldwork'\)\) pathFxChunk\(\)\.then\(\(\{ installBuildingWork \}\) => \{ .*globalThis\.__wyllsBldWork = installBuildingWork\(pageFx, \{ plots: tileWeatherPlots, village: rec, now: \(\) => Number\(fstate\.FS\?\.survey\?\.chainNow\?\.\(\) \?\? 0\)/m);
  assert.doesNotMatch(app, /^import .*bldwork/m, 'never a static import: the lazy chunk only');
  assert.match(lazy, /^export \{ installBuildingWork \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/map\/bldwork\.mjs';$/m);
  assert.match(life, /^export function figure\(ctx, x, y, h, cloth, moving, step, load\) \{$/m);
  assert.match(life, /^export function cart\(ctx, x0, y, s, face, step, moving\) \{$/m);
  assert.equal(tileSwitchOff('bldwork', '?bldwork=off'), true);
  assert.equal(tileSwitchOff('bldwork', '?tiles=off'), true);
  assert.equal(tileSwitchOff('bldwork', '?bldwork=on'), false);
  assert.equal(tileSwitchOff('bldwork', ''), false);
});

// ---------------------------------------------------------------- bldwork-live-anim
/** A 2D context that keeps every mark's numbers (the path points, arcs, rects, with the alpha and colour they were drawn in). */
function traceCtx() {
  const marks = [];
  const grad = () => ({ addColorStop() {} });
  const ctx = new Proxy({ marks, globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, globalCompositeOperation: 'source-over', lineJoin: '', lineCap: '' }, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return grad;
      if (['moveTo', 'lineTo', 'arc', 'fillRect', 'ellipse', 'quadraticCurveTo'].includes(k)) return (...a) => { assert.ok(a.every(v => typeof v !== 'number' || Number.isFinite(v)), `${k} ${a}`); marks.push([k, ...a.map(v => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)), Math.round(o.globalAlpha * 1000) / 1000, typeof o.fillStyle === 'string' ? o.fillStyle : 'g']); };
      return () => {};
    },
    set(o, k, v) { o[k] = v; return true; },
  });
  return ctx;
}
const draw = (rec, over = {}, layer = 'over') => { const ctx = traceCtx(); const n = paintBuildingWork(ctx, view({ tiles: land(), spots: bldWorkSpots(rec, NOW), ...over }), layer); return { n, marks: JSON.stringify(ctx.marks), stats: buildingWorkStats() }; };

test('bldwork-live-anim: the tier-3 Farm\'s sails turn with the clock, rest under reduced motion, are absent at tier 1 / 2', () => {
  assert.equal(workOf('farm', 3).sails, true); assert.equal(workOf('farm', 2).sails, false); assert.equal(workOf('farm', 1).sails, false);
  for (const k of ['lumber', 'quarry', 'mine', 'mint', 'library', 'plot']) assert.equal(workOf(k, 3).sails, false, `${k}: no sails`);
  // the angle: pure, the rest angle when still, moving on with the clock (and by the tile)
  assert.equal(sailAngle(12.5, 0.3, true), SAIL_REST); assert.equal(SAIL_REST, Math.PI / 4);
  assert.equal(sailAngle(12.5, 0.3), sailAngle(12.5, 0.3));
  assert.notEqual(sailAngle(12.5, 0.3), sailAngle(12.62, 0.3)); assert.notEqual(sailAngle(12.5, 0.3), sailAngle(12.5, 0.6));
  const t3 = [plot(0, 2, 0, [1, 2, 3])];
  const a = draw(t3, { t: 5 }), b = draw(t3, { t: 5.12 }), a2 = draw(t3, { t: 5 });
  assert.equal(a.stats.sails, 1, 'tier 3: one windmill turning');
  assert.notEqual(a.marks, b.marks, 'a tick later the picture has moved');
  assert.equal(a.marks, a2.marks, 'the same time: the same picture');
  // the sails alone move between two ticks of a still Farm (reduced motion: nothing moves at all)
  const r1 = draw(t3, { t: 5, mode: 'reduced' }), r2 = draw(t3, { t: 9.7, mode: 'reduced' });
  assert.equal(r1.stats.sails, 1, 'reduced motion: the sails are drawn');
  assert.equal(r1.marks, r2.marks, 'reduced motion: a still picture whatever the clock');
  // …and they stand at the still picture's own angle, on its own hub (map/tilebuild.mjs paintFarmSails)
  const rest = traceCtx(), tile = tileAt(2, 0); paintFarmSails(rest, tile.x, tile.y, R, SAIL_REST);
  assert.ok(r1.marks.includes(JSON.stringify(rest.marks).slice(1, -1)), 'reduced motion: the sails at rest, where the still picture has them');
  // tier 1 / 2: no windmill
  assert.equal(draw([plot(0, 2, 0, [1])]).stats.sails, 0); assert.equal(draw([plot(0, 2, 0, [1, 2])]).stats.sails, 0);
  // Effects off: nothing; a page's own art (the demo's sprites turn their own sails): none from here
  assert.equal(draw(t3, { mode: 'off' }).n, 0);
  assert.equal(draw(t3, { art: 'page' }).stats.sails, 0);
  // the selected tile and a tile the budget passes over keep their sails (the still picture left them to this painter)
  const sel = draw(t3, { selected: { p: 0, q: 0, idx: idx(2, 0) } });
  assert.ok(sel.stats.sails === 1 && sel.stats.workers === 0, 'selected: the sails, no hands');
  const paused = draw(t3, { density: 0 });
  assert.ok(paused.stats.sails === 1 && paused.stats.workers === 0, 'the budget at none: the sails, no hands');
  // the village's own tile (the annex: no windmill is drawn there)
  const home = traceCtx(); paintBuildingWork(home, view({ tiles: land(), spots: bldWorkSpots(t3, NOW, { p: 0, q: 0, tile: idx(2, 0) }) }), 'over');
  assert.equal(buildingWorkStats().sails, 0);
});

test('bldwork-live-anim: smoke — the forge\'s plume and embers, the barn\'s wisp, the camp\'s fire; pure; still or none when reduced', () => {
  assert.equal(workOf('mint', 1).smoke, 'forge'); assert.equal(workOf('farm', 1).smoke, 'wisp'); assert.equal(workOf('lumber', 1).fire, true);
  assert.equal(workOf('mint', 1).embers, true); assert.equal(workOf('quarry', 3).smoke, null);
  for (const [item, kind] of [[4, 'mint'], [0, 'farm'], [1, 'lumber']]) {
    const rec = [plot(item, 2, 0, [1])];
    const a = draw(rec, { t: 8 }), b = draw(rec, { t: 8 }), c = draw(rec, { t: 8.4 });
    assert.ok(a.stats.smoke >= 1, `${kind}: smoke at full motion (${a.stats.smoke})`);
    assert.ok(/236,230,214/.test(a.marks), `${kind}: the smoke's own pale colour`);
    assert.equal(a.marks, b.marks, `${kind}: the same time → the same smoke (no state, no chance)`);
    assert.notEqual(a.marks, c.marks, `${kind}: it rises with the clock`);
    // Effects off: nothing at all
    assert.equal(draw(rec, { mode: 'off' }).n, 0, `${kind}: Effects off`);
  }
  // every puff fades in and out: no mark is drawn with an alpha outside 0..1
  for (const t of [0, 0.3, 1.7, 44.4, 9000.25]) for (const m of JSON.parse(draw([plot(4, 2, 0, [1]), plot(0, 1, 1, [1, 2, 3]), plot(1, -2, 0, [1, 2])], { t }).marks)) assert.ok(m.at(-2) >= 0 && m.at(-2) <= 1, `alpha ${m.at(-2)} at t ${t}`);
  // the forge: embers too (warm), at full motion only
  const forge = draw([plot(4, 2, 0, [1])], { t: 8 });
  assert.ok(forge.stats.embers >= 1 && /#ffd27a|#ff8a3a/.test(forge.marks), 'the forge throws embers');
  // reduced motion: the Mint's smoke is the still picture's three puffs (no embers), the Farm and the camp have no wisp
  const still1 = draw([plot(4, 2, 0, [1])], { t: 8, mode: 'reduced' }), still2 = draw([plot(4, 2, 0, [1])], { t: 31, mode: 'reduced' });
  assert.ok(still1.stats.smoke === 1 && still1.stats.embers === 0, 'reduced: still smoke, no embers');
  assert.equal(still1.marks, still2.marks, 'reduced: the Mint is a still picture');
  for (const item of [0, 1]) { const r = draw([plot(item, 2, 0, [1])], { t: 8, mode: 'reduced' }); assert.equal(r.stats.smoke, 0, 'reduced: no wisp'); assert.equal(r.marks, draw([plot(item, 2, 0, [1])], { t: 31, mode: 'reduced' }).marks); }
  assert.equal(draw([plot(1, 2, 0, [1])], { mode: 'reduced' }).stats.cues, 1, 'reduced: the camp fire stands (a steady flame)');
  // over a page's own art (its sprites smoke their own chimneys): no forge plume from here; the barn's wisp on the sprite's roof
  const page = draw([plot(4, 2, 0, [1])], { t: 8, art: 'page' });
  assert.ok(page.stats.smoke === 0 && page.stats.embers === 1, 'page art: the anvil\'s embers only');
  assert.equal(draw([plot(0, 2, 0, [1])], { t: 8, art: 'page' }).stats.smoke, 1);
  // …placed by the sprites' own rules (map/buildings2.mjs: the shared tile hash, its look salt, its lift)
  for (const [q, r] of [[0, 0], [3, -2], [-7, 5], [12, 9]]) assert.equal(lifeHash(q, r, 500), bld2Hash(q, r, BLD2_SALT.variant));
  assert.equal(BLD2_SALT.variant, 500); assert.ok(Math.abs(CELL_LIFT - 0.24 * Math.sqrt(1 - 0.76 * 0.76) * 44) < 1e-9);
  assert.equal(SPRITE_FARM_HEARTH.length, 3);
  // nothing is kept between frames: no particle list, no chance, in the smoke's code
  const marksSrc = SRC.slice(SRC.indexOf('function plume('), SRC.indexOf('/** The Farm\'s crop rows'));
  assert.ok(marksSrc.length > 500); assert.doesNotMatch(marksSrc, /\.push\(|new Array|\[\]|Math\.random|Date\.now|performance/);
});

test('bldwork-live-anim: the Quarry\'s hoist and dust, the Mine\'s lantern and cart, the Library\'s lamp and windows, a plot\'s spark; workOf is pure', () => {
  // quarry: the hoist from tier 2 (moving with the clock, hanging still when reduced), the wide dust puff on the strike
  assert.equal(workOf('quarry', 1).hoist, false); assert.equal(workOf('quarry', 2).hoist, true);
  assert.equal(draw([plot(2, 2, 0, [1])]).stats.cues, 0);
  const q1 = draw([plot(2, 2, 0, [1, 2])], { t: 3 }), q2 = draw([plot(2, 2, 0, [1, 2])], { t: 4.5 });
  assert.equal(q1.stats.cues, 1); assert.notEqual(q1.marks, q2.marks);
  assert.equal(draw([plot(2, 2, 0, [1, 2])], { t: 3, mode: 'reduced' }).marks, draw([plot(2, 2, 0, [1, 2])], { t: 4.5, mode: 'reduced' }).marks);
  let dust = 0; for (let i = 0; i < 40; i++) if (/232,226,210/.test(draw([plot(2, 2, 0, [1])], { t: i * 0.05 }).marks)) dust++;
  assert.ok(dust > 0 && dust < 40, `the stone dust comes with the strike and goes (${dust} of 40 ticks)`);
  assert.equal(draw([plot(2, 2, 0, [1, 2])], { art: 'page' }).stats.cues, 0, 'page art: no hoist of the code art');
  // mine: the lantern in its mouth (pulsing: a gradient mark at the adit), the cart out on the rail, jolting as it rolls
  assert.equal(workOf('mine', 1).lantern, true); assert.equal(workOf('mine', 1).cart, true);
  const m = draw([plot(3, 2, 0, [1])], { t: 3 });
  assert.ok(m.stats.cues === 1 && m.stats.carts === 1, 'the lantern and the cart');
  const tile = tileAt(2, 0), mouth = JSON.parse(m.marks).find(k => k[0] === 'arc' && Math.abs(k[1] - (tile.x + CODE_AT.mineMouth[0] * R)) < 0.01 && Math.abs(k[2] - (tile.y + CODE_AT.mineMouth[1] * R)) < 0.01);
  assert.ok(mouth, 'the lantern\'s light is in the adit');
  assert.match(SRC, /const hop = c\.moving \? Math\.abs\(Math\.sin\(T \* 9 \+ seed \* 5\)\) \* R \* 0\.022 : 0;/);
  assert.equal(draw([plot(3, 2, 0, [1])], { t: 3, mode: 'reduced' }).marks, draw([plot(3, 2, 0, [1])], { t: 7, mode: 'reduced' }).marks);
  // library: from tier 2 a reading lamp (either art) and the hall's lit windows (the code art's)
  assert.equal(workOf('library', 1).lamp, false); assert.equal(workOf('library', 2).lamp, true);
  assert.equal(draw([plot(5, 2, 0, [1])]).stats.cues, 0);
  assert.equal(draw([plot(5, 2, 0, [1, 2])]).stats.cues, 2);
  assert.equal(draw([plot(5, 2, 0, [1, 2])], { art: 'page' }).stats.cues, 1);
  assert.equal(CODE_AT.libraryWindows.length, 3);
  // a plot under way: dust, chips and, just after the blow, a spark
  assert.equal(workOf('plot', 1).sparks, true);
  let bits = 0, quietTicks = 0; for (let i = 0; i < 40; i++) { const r = draw([plot(0, 2, 0, [NOW + 50])], { t: i * 0.04 }); if (r.stats.bits) bits++; else quietTicks++; assert.equal(r.stats.kinds.plot, 1); }
  assert.ok(bits > 0 && quietTicks > 0, 'the hammering throws its dust on the blow only');
  assert.equal(draw([plot(0, 2, 0, [NOW + 50])], { mode: 'reduced' }).stats.bits, 0);
  // workOf: pure — the same answer every time, a fresh object, the table untouched (frozen), a phone lighter
  const table = JSON.stringify(WORK);
  for (const k of Object.keys(WORK)) for (const tier of [1, 2, 3]) for (const phone of [false, true]) {
    const a = workOf(k, tier, phone), b = workOf(k, tier, phone);
    assert.deepEqual(a, b); assert.notEqual(a, b);
    a.crew = 99; a.sails = 'x'; assert.notEqual(workOf(k, tier, phone).crew, 99);
    assert.ok(Object.isFrozen(WORK[k]));
    for (const key of ['act', 'crew', 'crops', 'cart', 'carrier', 'pick', 'glow', 'sails', 'smoke', 'embers', 'fire', 'hoist', 'lantern', 'lamp', 'sparks']) assert.ok(key in a, `${k}: ${key}`);
  }
  assert.equal(JSON.stringify(WORK), table);
  assert.deepEqual(workOf('farm', 9), workOf('farm', 3)); assert.deepEqual(workOf('farm', -4), workOf('farm', 1));
  // the limits of the first cut are the limits still
  assert.equal(BUDGET_MS, 0.4); assert.equal(MAX_WORKERS, 60); assert.equal(BLDWORK_MIN_R, 30); assert.equal(BLDWORK_FRAME_MS.phone, 200);
});

test('bldwork-live-anim: over the code art the still picture leaves its sails and smoke to the painter, and takes them back', () => {
  const marksOf = (opts) => { const g = traceCtx(); paintBuildingCode(g, 0, 0, R, opts); return g.marks.length; };
  const farm = { kind: 'farm', level: 3, own: true }, mint = { kind: 'mint', level: 1, own: true };
  setLiveCues(false);
  const farm0 = marksOf(farm), mint0 = marksOf(mint), v0 = buildingArtNow().version;
  const rivalFarm0 = marksOf({ ...farm, own: false }), rivalMint0 = marksOf({ ...mint, own: false });
  const painters = { ground: [], over: [] };
  const fx = { onPaint(layer, fn) { painters[layer].push(fn); return () => { painters[layer] = painters[layer].filter(f => f !== fn); }; } };
  let asked = 0;
  const h = installBuildingWork(fx, { plots: () => [plot(0, 1, 0, [1, 2, 3])], now: () => NOW });
  const st = over => view({ tiles: land(), invalidate: () => { asked++; }, ...over });
  assert.equal(marksOf(farm), farm0, 'before the first paint: the still picture whole');
  painters.ground[0](traceCtx(), st()); painters.over[0](traceCtx(), st());
  assert.ok(buildingArtNow().version > v0 && asked >= 1, 'the still layers are painted again');
  assert.ok(marksOf(farm) < farm0, 'own tier-3 Farm: the still picture without its sails');
  assert.ok(marksOf(mint) < mint0, 'own Mint: the still picture without its smoke');
  assert.equal(marksOf({ ...farm, own: false }), rivalFarm0, 'another nation\'s Farm keeps its still sails');
  assert.equal(marksOf({ ...mint, own: false }), rivalMint0, 'another nation\'s Mint keeps its still smoke');
  assert.equal(marksOf({ kind: 'farm', level: 2, own: true }), (() => { setLiveCues(false); const n = marksOf({ kind: 'farm', level: 2, own: true }); setLiveCues(true); return n; })(), 'tier 2: nothing to leave out');
  assert.equal(h.stats().sails, 1);
  // the same paint again: no further re-paint asked for (no thrash)
  const v1 = buildingArtNow().version;
  for (let i = 0; i < 5; i++) { painters.ground[0](traceCtx(), st({ t: 4 + i })); painters.over[0](traceCtx(), st({ t: 4 + i })); }
  assert.equal(buildingArtNow().version, v1);
  // Effects off, the far view: the still picture whole again
  painters.ground[0](traceCtx(), st({ mode: 'off' }));
  assert.equal(marksOf(farm), farm0, 'Effects off: the still sails are back');
  painters.over[0](traceCtx(), st());
  assert.ok(marksOf(farm) < farm0);
  const far = (BLDWORK_MIN_R - 1) / R;
  painters.over[0](traceCtx(), st({ zoom: far, px: 1 / far, view: { x: 0, y: 0, zoom: far } }));
  assert.equal(marksOf(farm), farm0, 'the far view: the still sails are back');
  // a page's own art (the demo's sprites): the code art is left whole
  painters.over[0](traceCtx(), st()); assert.ok(marksOf(farm) < farm0);
  setBuildingArt({ paint: () => true });
  painters.over[0](traceCtx(), st());
  assert.equal(marksOf(farm), farm0, 'a page\'s art: nothing left out of the code art');
  assert.equal(h.stats().sails, 0, 'a page\'s art: no sails from here');
  setBuildingArt({});
  painters.over[0](traceCtx(), st()); assert.ok(marksOf(farm) < farm0);
  // disabled / removed: back
  h.enable(false); assert.equal(marksOf(farm), farm0, 'disabled: the still sails are back');
  h.enable(true); painters.over[0](traceCtx(), st()); assert.ok(marksOf(farm) < farm0);
  h.off(); assert.equal(marksOf(farm), farm0, 'removed: the still sails are back');
});

test('bldwork-live-anim: the live page asks for the module on demand, on by default; ?bldwork=off / ?tiles=off: none; not in the demo', async () => {
  const app = src('../../permutation-server/web/frontier/app.mjs'), start = src('../../permutation-server/web/frontier/map/bldwork-start.mjs');
  // app.mjs: the start alone (a few hundred bytes), called once the map and its effects are up; the painter never static
  assert.doesNotMatch(app, /^import [^\n]*bldwork\.mjs/m, 'never a static import of the painter');
  assert.doesNotMatch(app, /bldwork\.mjs'\)/, 'app.mjs itself asks for nothing: the start does');
  assert.match(app, /^import [^\n]*import \{ startBuildingWork \} from '\.\/map\/bldwork-start\.mjs';/m);
  assert.match(app, /startFx\(\{ map, canvas, [^\n]*\n    startBuildingWork\(\{ FS, fx: pageFx \}\);/, 'started once the map and its effects are up');
  assert.equal(app.match(/startBuildingWork\(/g).length, 1, 'one call');
  // the start: the painter by a dynamic import only; its one static import is the switch list
  assert.deepEqual([...start.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]), ['./tileswitch.mjs']);
  assert.match(start, /load = \(\) => import\('\.\/bldwork\.mjs'\)/);
  assert.match(start, /^  if \(!G\.document \|\| G\.__wyllsDemo \|\| !FS \|\| !fx \|\| tileSwitchOff\('bldwork', search\)\) return null;$/m);
  // no word of an account in what this adds (it adds no words at all: marks only)
  for (const code of [SRC, start]) assert.doesNotMatch(code.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''), /wallet|connect|sign-up/i);
  // the function: the module is not even asked for when switched off, without a page, or in the walletless demo
  const { startBuildingWork } = await import('../../permutation-server/web/frontier/map/bldwork-start.mjs');
  let asked = 0, got = null;
  const load = async () => { asked++; return { installBuildingWork: (fx, opts) => { got = { fx, opts }; return { off() {}, stats: () => ({}), enable() {} }; } }; };
  const fx = { onPaint() { return () => {}; } }, FS = {};
  const page = (search, more = {}) => ({ document: { hidden: false }, location: { search }, ...more });
  assert.equal(startBuildingWork({ FS, fx, load, G: { location: { search: '' } } }), null, 'no page: nothing');
  for (const q of ['?bldwork=off', '?bldwork=0', '?tiles=off', '?lang=en&tiles=0']) assert.equal(startBuildingWork({ FS, fx, load, G: page(q) }), null, q);
  assert.equal(startBuildingWork({ FS, fx, load, G: page('', { __wyllsDemo: { modules: {} } }) }), null, 'the walletless demo starts its own');
  assert.equal(startBuildingWork({ fx, load, G: page('') }), null); assert.equal(startBuildingWork({ FS, load, G: page('') }), null);
  assert.equal(asked, 0, 'switched off: the module is never asked for');
  const G = page('?lang=en'), h = await startBuildingWork({ FS, fx, load, G });
  assert.equal(asked, 1); assert.ok(h && G.__wyllsBldWork === h, 'on by default');
  assert.equal(got.fx, fx, 'on the page\'s effects engine');
  // with no record yet every read is empty, and none throws
  assert.equal(got.opts.plots(), null); assert.equal(got.opts.village(), null); assert.equal(got.opts.now(), 0); assert.equal(got.opts.selected(), null); assert.equal(got.opts.tokens(), null);
  // the reads: the board record's own plots and village, the chain clock, the selected tile, the hosts' places
  const work = { p: 0, q: 0, tile: 7, plots: [plot(0, 1, 0, [1])] };
  FS.survey = { showAll: false, board: { work }, chainNow: () => 42 }; FS.selected = { idx: 3, kind: 'tile' }; G.__wyllsMap = { art: { tokens: [{ x: 1, y: 2 }] } };
  assert.equal(got.opts.plots(), work.plots); assert.equal(got.opts.village(), work); assert.equal(got.opts.now(), 42); assert.equal(got.opts.selected(), FS.selected); assert.deepEqual(got.opts.tokens(), [{ x: 1, y: 2 }]);
  FS.selected = { idx: 3, kind: 'province' }; assert.equal(got.opts.selected(), null);
  FS.survey.showAll = true; assert.equal(got.opts.plots(), null, 'a view of every nation\'s land: none'); assert.equal(got.opts.village(), null);
  // the real painter through the real start: it installs on an engine
  const painters = { ground: [], over: [] };
  const real = await startBuildingWork({ FS: { survey: { showAll: false, board: { work }, chainNow: () => NOW } }, fx: { onPaint(layer, fn) { painters[layer].push(fn); return () => {}; } }, G: page('') });
  assert.ok(real && painters.ground.length === 1 && painters.over.length === 1);
  painters.ground[0](fakeCtx(), view({ tiles: land() })); assert.ok(painters.over[0](fakeCtx(), view({ tiles: land() })) > 0, 'the Farm works on the live page');
  real.off();
  // a module that cannot be fetched: the buildings stand still (no rejection)
  assert.equal(await startBuildingWork({ FS, fx, G: page(''), load: () => Promise.reject(new Error('offline')) }), null);
});

test('bldwork-live-anim: a chain world (no plots in its record) — the hands work on the land the map draws for the buildings', async () => {
  const { landUse } = await import('../../permutation-server/web/frontier/map/landuse.mjs');
  const ground = { '1,0': 'hills', '2,0': 'forest', '0,1': 'hills' };
  const tiles = land(4).map(t => ({ ...t, name: ground[`${t.q},${t.r}`] ?? 'plains' })), at = new Map(tiles.map(t => [`${t.q},${t.r}`, t]));
  const work = { p: 0, q: 0, tile: idx(0, 0), queue: [] }, built = [2, 1, 1, 1, 0, 0];
  const lands = landUse([{ q: 0, r: 0, tier: 1, own: true, built }, { q: 4, r: 0, tier: 1, own: false, built: null }], (q, r) => at.get(`${q},${r}`) ?? null);
  assert.ok(lands.some(u => u.own) && lands.some(u => !u.own), 'the land says whose it is');
  const spots = landWorkSpots(work, lands, built, NOW), by = k => spots.filter(s => s.kind === k);
  assert.equal(by('farm').length, 2, 'one field a Farm, not every field');
  for (const k of ['lumber', 'quarry', 'mine']) if (lands.some(u => ({ timber: 'lumber' }[u.kind] ?? u.kind) === k)) assert.equal(by(k).length, 1, k);
  assert.ok(by('quarry').length + by('mine').length + by('lumber').length >= 2);
  const own = new Set(lands.filter(u => u.own).map(u => u.t.idx));
  for (const s of spots) assert.ok(s.land && own.has(s.tile), 'only on the own village\'s land');
  // nothing built: nobody works; no record: nothing
  assert.deepEqual(landWorkSpots(work, lands, [0, 0, 0, 0, 0, 0], NOW), []);
  assert.deepEqual(landWorkSpots(null, lands, built, NOW), []); assert.deepEqual(landWorkSpots(work, lands, null, NOW), []);
  // beside the village: the builder first, then the Mint, then the Library — two at most, one a side; a finished item is no work
  const q = [{ kind: 1, arg: 0, doneAt: String(NOW + 9) }];
  assert.deepEqual(landWorkSpots({ ...work, queue: q }, [], [0, 0, 0, 0, 1, 2], NOW).map(s => [s.kind, s.side]), [['plot', 1], ['mint', -1]]);
  assert.deepEqual(landWorkSpots({ ...work, queue: q }, [], [0, 0, 0, 0, 1, 2], NOW + 10).map(s => [s.kind, s.tier, s.side]), [['mint', 1, 1], ['library', 2, -1]]);
  // drawn: hands and carts, none of the code art's own parts (no windmill, chimney smoke or crops where none is pictured)
  const st = over => view({ tiles, spots, ...over });
  assert.ok(paintBuildingWork(fakeCtx(), st(), 'over') > 0);
  const s1 = buildingWorkStats(); assert.ok(s1.workers >= 3 && s1.sails === 0 && s1.embers === 0);
  assert.equal(paintBuildingWork(fakeCtx(), st(), 'ground'), 0);
  // through the page's start: the map's own land-use list; a record WITH plots never uses it
  const { startBuildingWork } = await import('../../permutation-server/web/frontier/map/bldwork-start.mjs');
  const painters = { ground: [], over: [] }, fx = { onPaint(l, fn) { painters[l].push(fn); return () => {}; } };
  const FS = { survey: { showAll: false, board: { work }, chainNow: () => NOW } };
  const G = { document: {}, location: { search: '' }, __wyllsMap: { art: { luBy: new Map([['0,0', { list: lands }]]), luBuilt: built } } };
  const h = await startBuildingWork({ FS, fx, G });
  const run = () => { painters.ground[0](fakeCtx(), view({ tiles })); painters.over[0](fakeCtx(), view({ tiles })); return h.stats(); };
  assert.equal(run().kinds.farm, 2);
  work.plots = []; assert.equal(run().spots, 0, 'the record has plots (none built): the land-use list is not read');
  delete work.plots; FS.survey.showAll = true; assert.equal(run().spots, 0);
  h.off();
});
