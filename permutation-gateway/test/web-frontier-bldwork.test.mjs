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
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BLDWORK_FRAME_MS, BLDWORK_MIN_R, BLDWORK_SALT, MAX_WORKERS, PHONE_W, WORK,
  bldWorkSpots, buildingWorkStats, installBuildingWork, paintBuildingWork, workOf,
} from '../../permutation-server/web/frontier/map/bldwork.mjs';
import { pickSprite, readManifest } from '../../permutation-server/web/frontier/map/buildings2.mjs';
import { BUILDING_KINDS } from '../../permutation-server/web/frontier/map/tilebuild.mjs';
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
