// infinite-zoomout (owner r0ze 2026-12-13 08:04, ★ high priority: "the zoomed-out whole map is not an infinite map yet,
// it has a weird shape"). VISUAL ONLY. Held here:
//   - the demo's sea OUT OF SIGHT thins away into the endless sea from the coast outwards (map/tilesea.mjs SEA_VEIL /
//     veilKeep / veilGrid / `veil`): kept along the coast, gone past the band, its edge wandering with the place (no
//     offset copy of the land's outline, no scallop per hex); seeded and static; a grid aligned to the world (two
//     bitmaps agree where they meet); only tiles out of sight are touched; nothing about the survey is written;
//   - the far view draws a province of the sea as a sheet of its SEA tiles only (no 61-tile sheet past the sea's own
//     edge: the first closed ring's hex-stepped rosette), and the province view draws no border round it;
//   - the surround's paper round the open land thins into the water over a wandering width (map/surround.mjs);
//     the paper under the open land itself is as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SEA_VEIL, TILESEA_SALT, createTileSea, isSeaTile, veilGrid, veilKeep, veilWander } from '../../permutation-server/web/frontier/map/tilesea.mjs';
import { PROVINCE_TILES, ringProvinces, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { seaField } from '../../permutation-server/web/frontier/map/cloudsea.mjs';
import { LATTICE, SURROUND, SURROUND_STEPS, surroundAt } from '../../permutation-server/web/frontier/map/surround.mjs';
import { CHART } from '../../permutation-server/web/frontier/map/chart.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const TILESEA = src('../../permutation-server/web/frontier/map/tilesea.mjs');
const SPRITES = src('../../permutation-server/web/frontier/map/sprites.mjs');
const RINGS_OPEN = 3, RADIUS = 44, FLATTEN = 0.76, STEP = Math.sqrt(3) * RADIUS;
const project = (q, r) => ({ x: STEP * (q + r / 2), y: RADIUS * 1.5 * r * FLATTEN });
const depth = seaField(RINGS_OPEN).depth;
const seaTiles = () => { const out = []; for (const { p, q } of ringProvinces(RINGS_OPEN)) for (let i = 0; i < PROVINCE_TILES; i++) { const h = tileHex(p, q, i); if (isSeaTile(h.q, h.r, RINGS_OPEN)) out.push({ ...h, ...project(h.q, h.r) }); } return out; };

test('the veil: seeded salts of the contract (700..799), pure (no clock, no random), the wander within −1..1', () => {
  for (const s of Object.values(TILESEA_SALT)) assert.ok(s >= 700 && s <= 799);
  assert.doesNotMatch(TILESEA, /Math\.random|Date\.now|performance\.now/);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 4000; i++) { const w = veilWander(i * 37.3 - 70000, (i % 97) * 51.1 - 2000, STEP); lo = Math.min(lo, w); hi = Math.max(hi, w); }
  assert.ok(lo >= -1 && hi <= 1 && hi - lo > 1, `wander ${lo}..${hi}`);
  assert.equal(veilWander(123.4, -567.8, STEP), veilWander(123.4, -567.8, STEP));
});

test('kept along the coast, gone past the band whatever the wander; between, monotone in the depth at one place', () => {
  for (let i = 0; i < 500; i++) {
    const x = i * 91.7 - 20000, y = (i * 53) % 9000 - 4500;
    assert.equal(veilKeep(x, y, SEA_VEIL.from - SEA_VEIL.wander - 0.01, STEP), 1);
    assert.equal(veilKeep(x, y, SEA_VEIL.cut[1], STEP), 0);
    let last = 1;
    for (let d = 0; d <= 3; d += 0.1) { const k = veilKeep(x, y, d, STEP); assert.ok(k <= last + 1e-12 && k >= 0 && k <= 1); last = k; }
  }
});

test('the edge wanders: along the whole coast the depth where half the paint is left spreads over more than a hex step (no offset copy of the outline)', () => {
  const half = [];
  for (const t of seaTiles()) {
    let d = -1.5; while (d < 3 && veilKeep(t.x, t.y, d, STEP) > 0.5) d += 0.02;
    half.push(d);
  }
  const min = Math.min(...half), max = Math.max(...half);
  assert.ok(max - min > 1, `half-depth spread ${min.toFixed(2)}..${max.toFixed(2)}`);
});

test('the grid is aligned to the world: two boxes that overlap sample the same values at their shared vertices', () => {
  const a = veilGrid(-900, -700, 300, 400, depth, STEP), b = veilGrid(-200, -100, 1100, 900, depth, STEP);
  assert.ok(a.any || b.any);
  let shared = 0;
  for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) {
    const ai = b.i0 + i - a.i0, aj = b.j0 + j - a.j0;
    if (ai < 0 || aj < 0 || ai >= a.w || aj >= a.h) continue;
    assert.equal(a.erase[aj * a.w + ai], b.erase[j * b.w + i]); shared++;
  }
  assert.ok(shared > 100, `shared ${shared}`);
});

test('the painter: one clip of the tiles out of sight, destination-out, the grid laid on world vertices, the context restored; all in sight → nothing drawn', () => {
  const made = [];
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; made.push(this); } getContext() { return { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => {} }; } };
  try {
    const ops = [];
    const g = new Proxy({}, { get: (_, k) => (k === 'drawImage' ? (...a) => ops.push(['drawImage', ...a]) : (...a) => ops.push([k, ...a])), set: (_, k, v) => (ops.push(['=' + k, v]), true) });
    const sea = createTileSea();
    const tiles = seaTiles().slice(0, 140).map((t, i) => ({ ...t, lv: i % 3 === 0 ? 3 : 1 }));
    const hexPoints = (x, y) => [[x, y - 1], [x + 1, y], [x, y + 1]];
    const n = sea.veil(g, tiles, { hexPoints, depth, step: STEP, sight: 3, hair: 0 });
    assert.equal(n, tiles.filter(t => t.lv < 3).length);
    const names = ops.map(o => o[0]);
    assert.equal(names[0], 'save'); assert.equal(names.at(-1), 'restore');
    assert.equal(names.filter(x => x === 'clip').length, 1);
    assert.equal(names.filter(x => x === 'moveTo').length, n);
    assert.ok(ops.some(o => o[0] === '=globalCompositeOperation' && o[1] === 'destination-out'));
    const d = ops.find(o => o[0] === 'drawImage');
    const cell = SEA_VEIL.cell * STEP;
    const onVertex = v => Math.abs(v / cell + 0.5 - Math.round(v / cell + 0.5)) < 1e-9;
    assert.ok(onVertex(d[6]) && onVertex(d[7]), 'the grid\'s first pixel centred on a world vertex');
    assert.ok(Math.abs(d[8] - d[4] * cell) < 1e-9 && Math.abs(d[9] - d[5] * cell) < 1e-9, 'one pixel a cell');
    ops.length = 0;
    assert.equal(sea.veil(g, tiles.map(t => ({ ...t, lv: 3 })), { hexPoints, depth, step: STEP }), 0);
    assert.equal(ops.length, 0);
    for (const t of tiles) assert.ok(t.lv === 1 || t.lv === 3, 'levels untouched');
  } finally { delete globalThis.OffscreenCanvas; }
});

test('the veil reads no survey, fog or record and writes no level; the module still imports only the geometry', () => {
  const body = TILESEA.slice(TILESEA.indexOf('    veil: (g, tiles'), TILESEA.indexOf('    entry: (p, q, ringsOpen)'));
  assert.ok(body.length > 200);
  assert.doesNotMatch(body, /survey|fog|record|\.lv\s*=[^=]/);
  assert.deepEqual([...TILESEA.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]), ['../fgeo.mjs']);
});

test('the painter hooks: the four sea bitmaps are veiled; the far sheet of a sea province is its sea tiles only; no province border round the sea', () => {
  assert.equal((SPRITES.match(/seaVeil\(g{1,2}, /g) ?? []).length, 4);
  assert.match(SPRITES, /paintChart\(g, e\.sea && SEA \? all\.filter\(t => SEA\.isSea\(t\.q, t\.r, e\.seaRings\)\) : all,/);
  assert.match(SPRITES, /if \(lod === 'province'\) for \(const e of entries\) \{\n\s+if \(e\.fog === 'unopened' \|\| e\.sea\) continue;/);
  assert.doesNotMatch(SPRITES, /SEA\?\.fade\?\./);
});

test('the surround: paper under the open land as before; past it the paper thins out over a wandering width, deep water beyond', () => {
  assert.deepEqual(surroundAt(0, 0, RINGS_OPEN), [...SURROUND.paper]);
  // along the coast, at one depth just past the land, some places are still mostly paper and some mostly water
  const mid = SURROUND.paper.map((v, i) => (v + SURROUND.shallow[i]) / 2), paperish = c => c[0] > mid[0], f = seaField(RINGS_OPEN);
  let p = 0, w = 0;
  for (const t of seaTiles()) { const c = surroundAt(t.x, t.y, RINGS_OPEN, f); const s = f.depth(t.x, t.y); if (s > 0.85 && s < 1.05) (paperish(c) ? p++ : w++); }
  assert.ok(p > 5 && w > 5, `paperish ${p} watery ${w}`);
  // and past the coast's reach, water everywhere
  for (const t of seaTiles()) { const s = f.depth(t.x, t.y); if (s >= SURROUND_STEPS.coast + SURROUND_STEPS.wander * 2 + 0.05) assert.ok(!paperish(surroundAt(t.x, t.y, RINGS_OPEN, f)), `water at depth ${s}`); }
});

test('the endless sea is uncharted sea in the land\'s own paper tone (one material with the unseen core), its waves and lattice in the chart\'s ink', () => {
  // (manager 10:20 / r0ze 10:38: the unseen core land and the surround are the same base tone — no lighter island)
  for (const c of [SURROUND.deep, SURROUND.shallow]) c.forEach((v, i) => assert.ok(Math.abs(v - CHART.paperRgb[i]) <= 14, `${c} channel ${i} within 14 of the paper ${CHART.paperRgb[i]}`));
  // far out, wherever: the sea, never blue water (#675's deep) and never the land's paper
  for (let i = 0; i < 50; i++) { const c = surroundAt(4e5 + i * 1733, -2e5 + i * 911, RINGS_OPEN); assert.ok(c[2] < c[0] + 5, `not blue: ${c.map(Math.round)}`); }
  // the lattice: the chart's line ink, fainter, drawn in the surround's pieces, three edges a hex
  assert.equal(LATTICE.ink, CHART.line.match(/rgba\((\d+),(\d+),(\d+)/).slice(1).join(','));
  assert.ok(LATTICE.alpha > 0 && LATTICE.alpha <= Number(CHART.line.match(/[\d.]+\)$/)[0].replace(")", "")), "no stronger than the chart's own line");
  const SUR = src('../../permutation-server/web/frontier/map/surround.mjs');
  assert.match(SUR, /if \(hexPx >= LATTICE\.minPx\) \{/);
  assert.match(SUR, /g\.moveTo\(px, py - hh\); g\.lineTo\(px \+ hw, py - hh \/ 2\); g\.lineTo\(px \+ hw, py \+ hh \/ 2\); g\.lineTo\(px, py \+ hh\);/);
});

// ---- the regional camera (owner r0ze 2026-12-13 10:38, Civ 7 style) ----
import * as CAM from '../../permutation-server/web/frontier/map/camera.mjs';
const FMAP = src('../../permutation-server/web/frontier/map/fmap.mjs');

test('regional camera: the farthest zoom shows at most REGION.fill of the battlefield both ways, so the map fills the screen', () => {
  assert.deepEqual({ ...CAM.REGION }, { fill: 0.6, share: 0.2 });
  // (r0ze 13:05: never the whole map in one frame — a regional slice: 1440×900 between 0.80 and 0.90)
  const desk = CAM.regionZoomMin(RINGS_OPEN, { width: 1440, height: 900 });
  assert.ok(desk >= 0.8 && desk <= 0.9, `1440x900 floor ${desk}`);
  const b = CAM.landBox(RINGS_OPEN);
  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 667, height: 375 }, { width: 1920, height: 1080 }]) {
    const z = CAM.regionZoomMin(RINGS_OPEN, size);
    assert.ok(size.width / z <= 2 * b.x * CAM.REGION.fill + 1e-6 && size.height / z <= 2 * b.y * CAM.REGION.fill + 1e-6, `${size.width}x${size.height} at ${z}`);
    assert.ok(Math.abs(Math.max(size.width / z / (2 * b.x), size.height / z / (2 * b.y)) - CAM.REGION.fill) < 1e-9, 'one side exactly at the fill');
  }
  assert.equal(CAM.regionZoomMin(RINGS_OPEN, { width: 0, height: 0 }), 0);
});

test('regional camera: off by default (every other page keeps its camera); on, a pan pushed out keeps at most REGION.share of the picture past the battlefield', () => {
  assert.equal(CAM.regionalCamera(), false);
  const size = { width: 1440, height: 900 }, b = CAM.landBox(RINGS_OPEN);
  const z = CAM.regionZoomMin(RINGS_OPEN, size), out = { x: 1e6, y: 0, zoom: z };
  const before = CAM.clampCentre(out, { ringsOpen: RINGS_OPEN, size });
  try {
    CAM.setRegionalCamera(true);
    assert.equal(CAM.regionalCamera(), true);
    for (const zoom of [z, z * 1.5, z * 3]) for (let a = 0; a < 16; a++) {
      const v = CAM.clampCentre({ x: Math.cos(a) * 1e6, y: Math.sin(a) * 1e6, zoom }, { ringsOpen: RINGS_OPEN, size });
      const halfW = size.width / 2 / zoom, halfH = size.height / 2 / zoom;
      assert.ok((Math.abs(v.x) + halfW - b.x) / (2 * halfW) <= CAM.REGION.share + 1e-9, `x past by ${((Math.abs(v.x) + halfW - b.x) / (2 * halfW)).toFixed(3)}`);
      assert.ok((Math.abs(v.y) + halfH - b.y) / (2 * halfH) <= CAM.REGION.share + 1e-9, `y past by ${((Math.abs(v.y) + halfH - b.y) / (2 * halfH)).toFixed(3)}`);
    }
    // a centre inside the battlefield is left alone
    assert.deepEqual(CAM.clampCentre({ x: 10, y: -10, zoom: z }, { ringsOpen: RINGS_OPEN, size }), { x: 10, y: -10, zoom: z });
  } finally { CAM.setRegionalCamera(false); }
  // and off again: the same answer as before it was on (SEA_SHARE's eased limit)
  assert.deepEqual(CAM.clampCentre(out, { ringsOpen: RINGS_OPEN, size }), before);
});

test('regional camera hooks: the zoom floor, the opening view, M and the World button follow it; only the walletless demo turns it on, before app.mjs', () => {
  assert.match(FMAP, /return regionalCamera\(\) \? Math\.max\(chart, Math\.min\(ZOOM_MAX \* 0\.5, regionZoomMin\(this\.ringsNow\(\), size\)\)\) : chart;/);
  assert.match(FMAP, /if \(regionalCamera\(\)\) return centreOn\(\{ x: 0, y: 0 \}, this\.zoomMin\(size\), size, this\.inset\(\)\);/);
  assert.match(FMAP, /if \(regionalCamera\(\)\) \{ this\.back = null; this\.setView\(\{ zoom: this\.zoomMin\(size\) \}, \{ clamp: true, ms: MOVE_MS\.zoom \* 2 \}\); return; \}/);
  assert.match(FMAP, /MAP_TOOLS\.filter\(t => !\(t\.id === 'chart' && regionalCamera\(\)\)\)\.map\(/);
  const PAGE = src('../demo/src/page-app.mjs'), START = src('../demo/src/camera-start.mjs');
  const first = PAGE.match(/^import [^\n]*$/m)[0];
  assert.equal(first, "import './camera-start.mjs';", 'the first import of the demo page');
  assert.ok(PAGE.indexOf("import './camera-start.mjs';") < PAGE.indexOf("frontier/app.mjs'"));
  assert.match(START, /^setRegionalCamera\(true\);$/m);
  // the on-chain / local page (app.mjs, index.html) never turns it on
  for (const f of ['../../permutation-server/web/frontier/app.mjs']) assert.doesNotMatch(src(f), /setRegionalCamera/);
});

test('no chart border faces the surround: a province outline segment whose other side is no open province is left out of the sepia chart line (frame and the province view); painted-land and selected borders as before', () => {
  assert.match(SPRITES, /e\.nr = ringOf\(at\.p, at\.q\); segs\.push\(e\);/);
  assert.match(SPRITES, /const inner = sg => !\(Number\.isInteger\(rings\) && sg\.nr >= rings\);/);
  assert.match(SPRITES, /for \(const sg of o\.segs\) \{ const lit = sg\.lv\(survey\) >= L2; if \(!lit && !inner\(sg\)\) continue;/);
  assert.match(SPRITES, /if \(onChart && Number\.isInteger\(this\.lastRings\)/);
  // a selected province keeps its whole line (the chart path is only taken when not selected)
  assert.match(SPRITES, /if \(sv && !selected && sv\.kind !== 'sight' && typeof Path2D !== 'undefined'\) \{/);
});

// ---- verify-infinite-zoomout (independent verification of #719, 2026-12-13): two ways the regional camera was left ----
test('regional camera: the opening view and Home without a village are aimed at the zoom the camera rests at (not the whole-world fit held at the floor afterwards)', () => {
  // (found by play: aimed at the plan's zoom 0.118 and then held at the floor 0.567, the camera stood 1,754 world px south
  //  of the battlefield before joining — 7 % of a 1440x900 picture was land, 1.4 % on a 390x844 phone, no castle in sight)
  assert.match(FMAP, /openZoom\(zoom, size = this\.size\(\)\) \{ return regionalCamera\(\) \? this\.clampZoom\(zoom, size\) : zoom; \}/);
  assert.match(FMAP, /const to = this\.aim\(plan\.at, this\.openZoom\(plan\.view\.zoom, size\), size, inset, drop\);/);
  assert.match(FMAP, /const to = this\.aim\(plan\.at, this\.openZoom\(plan\.view\.zoom, size\), size, inset\);/);
  assert.doesNotMatch(FMAP, /this\.aim\(plan\.at, plan\.view\.zoom,/);
});

test('regional camera: a press on the minimap is aimed inside the pan\'s limit (never a whole screen of uncharted sea); every other page and every flight as before', () => {
  assert.match(FMAP, /regionPoint\(pt\) \{\n    if \(!regionalCamera\(\)\) return pt;\n    const v = this\.limitView\(\{ x: pt\.x, y: pt\.y, zoom: this\.cam\.view\.zoom \}, \{ clamp: true \}\);\n    return \{ \.\.\.pt, x: v\.x, y: v\.y \};\n  \}/);
  const APP = src('../../permutation-server/web/frontier/app.mjs');
  assert.match(APP, /const w = map\.regionPoint\(fr\.toWorld\(e\.clientX - r\.left, e\.clientY - r\.top\)\);\n      map\.flyTo\(\{ x: w\.x, y: w\.y \}, null, \{ exact: true \}\);/);
  // only the minimap asks for it; a flight itself is still not held by the limit (web-frontier-wyl16-panlimit L5)
  assert.equal((APP.match(/regionPoint\(/g) ?? []).length, 1);
  // the clamp it asks for: at the farthest zoom, a point far out over the sea comes back to where land fills the picture
  const size = { width: 1440, height: 900 }, b = CAM.landBox(RINGS_OPEN);
  try {
    CAM.setRegionalCamera(true);
    const z = CAM.regionZoomMin(RINGS_OPEN, size), v = CAM.clampCentre({ x: 0, y: -1885, zoom: z }, { ringsOpen: RINGS_OPEN, size });
    assert.ok(Math.abs(v.y) < b.y, `centre ${v.y} inside the battlefield's box ${b.y}`);
  } finally { CAM.setRegionalCamera(false); }
});

test('regional camera: a canvas made larger (a window, a phone turned) brings a view below the new floor back to it at once; every other page: nothing', () => {
  // (found by play: 1440x900 at the floor 0.567, the window made 2560x1300 — floor 1.009 — kept zoom 0.567: the island again)
  assert.match(FMAP, /this\.resizer = new ResizeObserver\(\(\) => \{ this\.invalidate\(\); this\.holdFloor\(\); \}\);/);
  assert.match(FMAP, /this\.onResize = \(\) => \{ this\.invalidate\(\); this\.holdFloor\(\); \};/);
  assert.match(FMAP, /holdFloor\(\) \{\n    if \(!regionalCamera\(\)\) return false;\n    const size = this\.size\(\);\n    if \(!\(size\.width > 0\) \|\| !\(size\.height > 0\) \|\| !\(this\.cam\.view\.zoom < this\.zoomMin\(size\) - 1e-9\)\) return false;\n    this\.cam\.set\(this\.cam\.view, \{ clamp: true, tag: 'settle' \}\);/);
  // the floor does rise with the canvas
  assert.ok(CAM.regionZoomMin(RINGS_OPEN, { width: 2560, height: 1300 }) > CAM.regionZoomMin(RINGS_OPEN, { width: 1440, height: 900 }) * 1.5);
});

test('CI round 5: an opening framed again for a sheet that grew a little does not glide the regional camera; the landing check joins after the cover, as a player must', async () => {
  const { REGION_REAIM } = await import('../../permutation-server/web/frontier/map/fmap.mjs');
  assert.equal(REGION_REAIM, 0.12);
  // only under the regional camera, only the same subject at the same size, no title, no flight under way, and only a small shift
  assert.match(FMAP, /if \(regionalCamera\(\) && prev && prev\.subject === subject && prev\.width === size\.width && prev\.height === size\.height && !title && !prev\.title && !this\.cam\.moving\n\s+&& Math\.hypot\(to\.x - this\.cam\.view\.x, to\.y - this\.cam\.view\.y\) \* to\.zoom < REGION_REAIM \* Math\.min\(size\.width, size\.height\)\) return true;/);
  // (it comes after the opening's key is taken, so the same frame is not worked out again every tick)
  assert.ok(FMAP.indexOf('this.openKey = key;') < FMAP.indexOf('REGION_REAIM * Math.min(size.width, size.height)) return true;'));
  const PJ = src('../demo/postjoin-landing-check.mjs');
  const wait = PJ.indexOf("await page.waitForFunction(() => !document.getElementById('demo-cover')"), join = PJ.indexOf('testPlay.join(n)');
  assert.ok(wait > 0 && wait < join, 'the join waits for the load cover');
});

test('CI round 5: while the picker\'s land candidates load under the regional camera the map waits — no glide, pictures spaced AMBIENT_QUIET_MS — and every other page is as before', async () => {
  const { AMBIENT_QUIET_MS, AMBIENT_FRAME_MS } = await import('../../permutation-server/web/frontier/map/fmap.mjs');
  assert.equal(AMBIENT_QUIET_MS, 300); assert.equal(AMBIENT_FRAME_MS, 70);
  // the page says the candidates are loading on the nation frame only (app.mjs stageFrame)
  const APP = src('../../permutation-server/web/frontier/app.mjs');
  assert.match(APP, /return Number\.isInteger\(nationLook\) \? \{ nation: nationLook, \.\.\.\(FS\.homeChoice\?\.loading \? \{ wait: true \} : \{\}\) \} : \{\};/);
  // read at the top of every opening, only under the regional camera
  assert.match(FMAP, /open\(src, size, \{ dpr = this\.dpr\(\), now = clock\(\) \} = \{\}\) \{\n(?:\s*\/\/[^\n]*\n)*\s*this\.quietFor = regionalCamera\(\) && !!src\?\.open\?\.frame\?\.wait && !\(src\?\.own\?\.length\);/);
  assert.match(FMAP, /if \(this\.quietFor && this\.opened\) return true;/);
  // the frame loop: ambient spaced, and a picture held only while the camera rests
  assert.match(FMAP, /\(this\.quietFor \? AMBIENT_QUIET_MS : AMBIENT_FRAME_MS\)/);
  assert.match(FMAP, /const hold = this\.quietFor && !this\.cam\.moving && now - \(this\.drawnAt \?\? -Infinity\) < AMBIENT_QUIET_MS;\n\s+if \(this\.dirty && !hold\)/);
});
