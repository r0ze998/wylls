// The living map's detail on the land and on the buildings (permutation-server/web/frontier/living/detail/ground.mjs,
// town.mjs): what is scattered on which tile, and how finely a building is drawn at a size.
// Nothing of it stands for a record, so the rule it must keep is the other one: it is left off every tile that carries
// a picture of something that IS a record, and a tile is the same every time it is drawn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RADIUS, hexPoints } from '../../permutation-server/web/map.mjs';
import { CELL, CRISP, INSET, KINDS, SCATTER, VARIANTS, fieldFade, inside, landDetail, landOver, paintCrops, paintThing, scatterOf, sheetFor, takesScatter } from '../../permutation-server/web/frontier/living/detail/ground.mjs';
import { BAY, MIN_PITCH, TIERS, TOWN_DETAIL, YARD, baysOf, tierOf } from '../../permutation-server/web/frontier/living/detail/town.mjs';
import { VILLAGE } from '../../permutation-server/web/frontier/map/village.mjs';
import { fieldPlan, paintFields } from '../../permutation-server/web/frontier/map/landuse.mjs';

const tile = (q, r, name, more = {}) => ({ q, r, x: 300 + q * 76 + r * 38, y: 200 + r * 50, name, lv: 3, ...more });

/**
 * A context that draws nothing and remembers how far what was drawn reached (in its own units, through the moves and
 * scalings it was given), and every call by name. Gradients and patterns are things that take stops.
 */
function recorder() {
  const stops = { addColorStop() {} };
  const rec = { box: [Infinity, Infinity, -Infinity, -Infinity], calls: [], lineWidth: 1, fillStyle: null, strokeStyle: null, globalAlpha: 1, lineCap: 'butt', lineJoin: 'miter', lineDashOffset: 0, fills: [] };
  let m = [1, 1, 0, 0], path = [];   // (x' = a·x + e, y' = d·y + f: the things turn nothing)
  const stack = [];
  const at = (x, y) => [m[0] * x + m[2], m[1] * y + m[3]];
  const reach = (x, y, hx = 0, hy = 0) => { const [px, py] = at(x, y); path.push([px - hx * Math.abs(m[0]), py - hy * Math.abs(m[1]), px + hx * Math.abs(m[0]), py + hy * Math.abs(m[1])]); };
  const commit = (grow = 0) => { for (const [x0, y0, x1, y1] of path) { rec.box[0] = Math.min(rec.box[0], x0 - grow); rec.box[1] = Math.min(rec.box[1], y0 - grow); rec.box[2] = Math.max(rec.box[2], x1 + grow); rec.box[3] = Math.max(rec.box[3], y1 + grow); } };
  const log = (name, fn) => (...a) => { rec.calls.push(name); return fn?.(...a); };
  Object.assign(rec, {
    save: log('save', () => { stack.push([...m]); }), restore: log('restore', () => { m = stack.pop() ?? m; }),
    translate: log('translate', (x, y) => { m = [m[0], m[1], m[2] + m[0] * x, m[3] + m[1] * y]; }),
    scale: log('scale', (sx, sy) => { m = [m[0] * sx, m[1] * sy, m[2], m[3]]; }),
    setTransform: log('setTransform', (a, b, c, d, e, f) => { m = [a, d, e, f]; }),
    beginPath: log('beginPath', () => { path = []; }), closePath: log('closePath'),
    moveTo: log('moveTo', (x, y) => reach(x, y)), lineTo: log('lineTo', (x, y) => reach(x, y)),
    quadraticCurveTo: log('quadraticCurveTo', (cx, cy, x, y) => { reach(cx, cy); reach(x, y); }),
    arc: log('arc', (x, y, r) => reach(x, y, r, r)),
    ellipse: log('ellipse', (x, y, rx, ry, rot = 0) => reach(x, y, Math.hypot(rx * Math.cos(rot), ry * Math.sin(rot)), Math.hypot(rx * Math.sin(rot), ry * Math.cos(rot)))),
    rect: log('rect'), clip: log('clip'), setLineDash: log('setLineDash'),
    fillRect: log('fillRect', () => { rec.fills.push(rec.fillStyle); }), strokeRect: log('strokeRect'),
    fill: log('fill', () => { rec.fills.push(rec.fillStyle); commit(0); }),
    stroke: log('stroke', () => commit((rec.lineWidth / 2) * Math.max(Math.abs(m[0]), Math.abs(m[1])))),
    createRadialGradient: () => stops, createLinearGradient: () => stops,
  });
  return rec;
}

test('the scatter is left off every tile that carries a picture of a record, and off land the viewer has not painted', () => {
  assert.equal(takesScatter(tile(0, 0, 'grassland')), true);
  assert.equal(takesScatter(tile(0, 0, 'water')), true);
  for (const more of [{ site: 3 }, { river: 5 }, { road: true }, { camp: true }, { relic: {} }, { waystone: {} }, { cloud: true }, { centre: true, ring: 1 }]) {
    assert.equal(takesScatter(tile(0, 0, 'grassland', more)), false, JSON.stringify(more));
  }
  // not surveyed (the chart): nothing; the fringe of the survey is painted land
  assert.equal(takesScatter(tile(0, 0, 'plains', { lv: 1 })), false);
  assert.equal(takesScatter(tile(0, 0, 'plains', { lv: 1, fringe: true })), true);
  // a tile whose land is worked (a field, a yard, a quarry, a mine) has that picture and no scatter
  const worked = tile(1, 0, 'plains');
  assert.equal(takesScatter(worked, new Set([worked])), false);
  assert.equal(takesScatter(tile(2, 0, 'plains'), new Set([worked])), true);
  // a kind of land the scatter does not know
  assert.equal(takesScatter(tile(0, 0, 'lava')), false);
  assert.equal(takesScatter(null), false);
});

test('a tile\'s scatter is the same every time, lies inside its hex clear of the edge, and is of its kind of land', () => {
  for (const name of Object.keys(SCATTER)) {
    const t = tile(4, -3, name), a = scatterOf(t), b = scatterOf(t);
    assert.deepEqual(a, b, name);
    assert.ok(a.length >= 4, `${name}: ${a.length} things`);
    const hex = hexPoints(t.x, t.y, INSET * 0.98), kinds = new Set(SCATTER[name].mix.map(m => m[0]));
    for (const it of a) {
      assert.ok(inside(hex, it.x, it.y), `${name}: a thing outside its hex`);
      assert.ok(kinds.has(it.kind), `${name}: ${it.kind}`);
    }
    // no two nearer than the kind's spacing
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) assert.ok(Math.hypot(a[i].x - a[j].x, a[i].y - a[j].y) >= SCATTER[name].r - 1e-9);
  }
  // two tiles of one kind are not the same meadow, nor a tile and its mirror across the board
  const at = (q, r) => scatterOf(tile(q, r, 'grassland')).map(it => [Math.round(it.x - tile(q, r, 'grassland').x), Math.round(it.y - tile(q, r, 'grassland').y), it.kind]);
  assert.notDeepEqual(at(2, 1), at(3, 1));
  assert.notDeepEqual(at(2, -5), at(-2, 5));
  // every share of a mix adds up to one
  for (const [name, S] of Object.entries(SCATTER)) assert.ok(Math.abs(S.mix.reduce((s, m) => s + m[1], 0) - 1) < 1e-9, name);
});

test('water keeps its ripples off its coast', () => {
  const t = tile(0, 0, 'water'), open = scatterOf(t, { open: () => true }), coast = scatterOf(t, { open: (dq, dr) => !(dq === 1 && dr === 0) });
  const reach = list => Math.max(0, ...list.map(it => Math.hypot(it.x - t.x, it.y - t.y)));
  assert.ok(open.length > coast.length);
  assert.ok(reach(coast) < RADIUS * 0.6, `a ripple ${reach(coast)} px from the middle of a coastal tile`);
});

test('the land\'s detail draws nothing through a context that cannot say its scale, and nothing on an empty list', () => {
  assert.equal(landDetail(null, [tile(0, 0, 'grassland')]), 0);
  assert.equal(landDetail({ save() {} }, [tile(0, 0, 'grassland')]), 0);
  assert.equal(landDetail({ save() {}, getTransform: () => ({ a: 2, b: 0 }) }, []), 0);
});

test('every picture of every kind of thing keeps inside its kind\'s cell, and is the same picture whoever draws it', () => {
  assert.deepEqual([...KINDS].sort(), Object.keys(CELL).sort());
  // every kind a land scatters has its pictures
  for (const S of Object.values(SCATTER)) for (const [kind] of S.mix) assert.ok(KINDS.includes(kind), kind);
  for (const kind of KINDS) for (let v = 0; v < VARIANTS; v++) {
    const a = recorder(), b = recorder();
    assert.equal(paintThing(a, kind, v, 0, 0), true);
    paintThing(b, kind, v, 0, 0);
    assert.deepEqual(a.calls, b.calls, `${kind} ${v}`);
    assert.deepEqual(a.box, b.box, `${kind} ${v}`);
    const [l, u, r, d] = CELL[kind], [x0, y0, x1, y1] = a.box;
    assert.ok(x0 >= -l && y0 >= -u && x1 <= r && y1 <= d, `${kind} ${v}: reaches ${[x0, y0, x1, y1].map(n => n.toFixed(2))} outside ${[-l, -u, r, d]}`);
    // (and a cell is not much larger than its largest picture needs: a sheet is not made of air)
  }
  for (const kind of KINDS) {
    const reach = [0, 0, 0, 0];
    for (let v = 0; v < VARIANTS; v++) { const a = recorder(); paintThing(a, kind, v, 0, 0); reach[0] = Math.max(reach[0], -a.box[0]); reach[1] = Math.max(reach[1], -a.box[1]); reach[2] = Math.max(reach[2], a.box[2]); reach[3] = Math.max(reach[3], a.box[3]); }
    CELL[kind].forEach((c, i) => assert.ok(c - reach[i] >= 0.3 && c - reach[i] < 1.2, `${kind}: its cell is ${(c - reach[i]).toFixed(2)} px wider than its pictures on side ${i}`));
  }
  // moved, the same picture moved; a kind that is not one draws nothing
  const a = recorder(), b = recorder();
  paintThing(a, 'bush', 3, 0, 0); paintThing(b, 'bush', 3, 40, -12);
  b.box.forEach((n, i) => assert.ok(Math.abs(n - a.box[i] - (i % 2 ? -12 : 40)) < 1e-6));
  assert.equal(paintThing(recorder(), 'dragon', 0, 0, 0), false);
  assert.equal(paintThing(null, 'tuft', 0, 0, 0), false);
});

test('the second pass lays one copy a thing at whole pixels, only where the bitmap under it is coarser than the picture, and only on land in sight', () => {
  // (a spare canvas for the sheet of pictures: a recorder, as a page's would be)
  const had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return recorder(); } };
  try {
    const tiles = [tile(0, 0, 'grassland'), tile(1, 0, 'grassland', { lv: 2 }), tile(0, 1, 'plains', { fringe: true, lv: 1 }), tile(1, 1, 'hills', { site: 2 }), tile(30, 30, 'grassland')];
    const ctxAt = (res, more = {}) => {
      const drawn = [];
      return { drawn, canvas: { width: 1200, height: 800 }, getTransform: () => ({ a: res, b: 0, c: 0, d: res, e: 14.5, f: -9.25, ...more }), save() {}, restore() {}, setTransform() {}, drawImage: (...a) => drawn.push(a) };
    };
    // the bitmap as fine as the picture: nothing
    assert.equal(landOver(ctxAt(2), tiles, { made: 2 }), 0);
    assert.equal(landOver(ctxAt(2 * CRISP.from), tiles, { made: 2 }), 0);
    // travelling: no new sheet of pictures below CRISP.travel (a zoom on its way); one from there; and a pan at the
    // fineness of the resting picture, whose sheet is here, is laid as the resting picture was
    assert.equal(landOver(ctxAt(2.3), tiles, { made: 2, passing: true }), 0);
    assert.ok(landOver(ctxAt(2 * CRISP.travel + 0.1), tiles, { made: 2, passing: true }) > 0);
    const rested = landOver(ctxAt(2.3), tiles, { made: 2 });
    assert.ok(rested > 0);
    assert.equal(landOver(ctxAt(2.3), tiles, { made: 2, passing: true }), rested);
    // a turned picture, a context without a canvas: nothing
    assert.equal(landOver(ctxAt(4.4, { b: 0.2 }), tiles, { made: 2 }), 0);
    assert.equal(landOver({ ...ctxAt(4.4), canvas: null }, tiles, { made: 2 }), 0);
    assert.equal(landOver(null, tiles), 0);
    // at rest, shown more than twice as large as it was made: the things of the one tile in sight, in the picture
    const c = ctxAt(4.4), want = scatterOf(tiles[0]), sheet = sheetFor(4.4);
    assert.equal(landOver(c, tiles, { made: 2 }), want.length);
    assert.equal(c.drawn.length, want.length);
    c.drawn.forEach(([cv, sx, sy, sw, sh, dx, dy, dw, dh], i) => {
      assert.equal(cv, sheet.cv);
      assert.ok(Number.isInteger(dx) && Number.isInteger(dy), 'a copy lands on whole pixels');
      assert.equal(dw, sw); assert.equal(dh, sh);
      const row = sheet.rows[KINDS.indexOf(want[i].kind)];
      assert.equal(sy, row.y); assert.equal(sx, want[i].v * row.w);
      // its foot within half a pixel of where the thing stands
      assert.ok(Math.abs(dx + row.fx - (want[i].x * 4.4 + 14.5)) <= 0.5 + 1e-9 && Math.abs(dy + row.fy - (want[i].y * 4.4 - 9.25)) <= 0.5 + 1e-9);
    });
    // the sheet: a row a kind, a cell a variant, each as large as the kind's cell at that fineness
    assert.equal(sheet.rows.length, KINDS.length);
    KINDS.forEach((kind, k) => { const [l, u, r, d] = CELL[kind]; assert.equal(sheet.rows[k].w, Math.ceil((l + r) * 4.4) + 2); assert.equal(sheet.rows[k].h, Math.ceil((u + d) * 4.4) + 2); });
    assert.equal(sheetFor(4.4), sheet, 'kept');
    // a tile of fields in sight has its plants, and no scatter
    const field = tile(0, 0, 'plains'), use = new Map([['0,0', { list: [{ t: field, kind: 'field', seed: 77 }] }]]);
    const f = ctxAt(4.4);
    assert.equal(landOver(f, [field], { made: 2, use }), 1);
    assert.equal(f.drawn.length, 1);
    assert.ok(f.drawn[0].slice(1).every(Number.isInteger));
  } finally {
    if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had;
  }
});

test('the fields are drawn more finely from the plan the map paints them from, and melt into the grass as they do', () => {
  const a = fieldPlan(100, 60, 4242), b = fieldPlan(100, 60, 4242);
  assert.equal(a.parcels.length, a.cols * a.rows * 2);
  assert.deepEqual(a.parcels, b.parcels);
  assert.deepEqual(a.at(3, 4), b.at(3, 4));
  assert.ok(a.parcels.every(p => Number.isInteger(p.crop) && p.crop >= 0 && p.crop < 6 && Math.abs(p.x1 - p.x0 - a.W) < 1e-9 && Math.abs(p.y1 - p.y0 - a.D) < 1e-9));
  assert.notDeepEqual(a.parcels.map(p => p.crop), fieldPlan(100, 60, 4243).parcels.map(p => p.crop));
  // the map's own painter paints that plan's parcels, in its order
  const g = recorder();
  paintFields(g, 100, 60, 4242);
  const crops = g.fills.filter(c => typeof c === 'string' && c.startsWith('#'));
  assert.equal(crops.length, a.parcels.length);
  // (one colour a crop, and no two crops one colour)
  const colourOf = new Map();
  a.parcels.forEach((p, i) => { if (colourOf.has(p.crop)) assert.equal(colourOf.get(p.crop), crops[i], `parcel ${i}`); else colourOf.set(p.crop, crops[i]); });
  assert.equal(new Set(colourOf.values()).size, colourOf.size);
  // the plants: strokes along the rows; nothing through a context that has no dashes
  const c = recorder();
  assert.ok(paintCrops(c, 100, 60, 4242) > 100);
  assert.ok(c.calls.includes('setLineDash') && c.calls.filter(n => n === 'save').length === c.calls.filter(n => n === 'restore').length);
  assert.equal(paintCrops({ save() {} }, 100, 60, 4242), 0);
  // they keep inside the tile's own hex box
  assert.ok(c.box[0] > 100 - RADIUS * 1.1 && c.box[2] < 100 + RADIUS * 1.1);
  // and fade where the field does
  assert.equal(fieldFade(0), 1); assert.equal(fieldFade(0.44), 1); assert.equal(fieldFade(0.8), 0); assert.equal(fieldFade(1.2), 0);
  assert.ok(fieldFade(0.62) > 0.4 && fieldFade(0.62) < 0.6);
});

test('a building is drawn more finely the larger it is, and never with a texture finer than three pixels', () => {
  assert.deepEqual([0, TIERS.dots - 1, TIERS.dots, TIERS.openings, TIERS.courses, TIERS.fine, 999].map(tierOf), [0, 0, 1, 2, 3, 4, 4]);
  assert.ok(TIERS.dots < TIERS.openings && TIERS.openings < TIERS.courses && TIERS.courses < TIERS.fine);
  assert.equal(MIN_PITCH, 3);
  // the sizes of the board (1440 × 900, a screen of ratio 2): a cottage of the viewer's own town has its windows and
  // its roof in rows at the view the page opens at, its joints at the closest view; another village's has its windows
  const cottage = u => (0.12 + 0.1) * u, hall = u => (0.3 + 0.16) * u;
  assert.equal(tierOf(cottage(164)), 2);
  assert.equal(tierOf(cottage(340)), 3);
  assert.equal(tierOf(hall(340)), 4);
  assert.ok(tierOf(hall(92)) >= 2);
});

test('one opening a bay: a cottage has two bays, a hall three', () => {
  assert.equal(BAY, 1.15);
  assert.equal(baysOf(0.24, 0.1), 2);
  assert.equal(baysOf(0.6, 0.17), 3);
  assert.equal(baysOf(0.05, 0.2), 1, 'a wall is never without a bay');
});

test('the things of a yard stand inside the ring of their village, off the gate\'s road', () => {
  assert.equal(YARD.length, 4);
  YARD.forEach((list, tier) => {
    for (const [kind, gx, gy] of list) {
      assert.ok(['barrel', 'crate', 'woodpile', 'sacks'].includes(kind));
      assert.ok(Math.hypot(gx, gy) < VILLAGE.ring[tier] * 0.92, `tier ${tier}: ${kind} at ${gx},${gy} outside the ring`);
      assert.ok(!(Math.abs(gx) < 0.035 && gy > 0.2), `tier ${tier}: ${kind} on the gate road`);
    }
  });
});

test('the detail names only what the village painter draws, and draws nothing where a thing is too small', () => {
  assert.deepEqual(Object.keys(TOWN_DETAIL).sort(), ['annex', 'field', 'ground', 'hay', 'house', 'keep', 'ring', 'stall', 'tower', 'tree', 'village', 'well']);
  // a recorder that fails the test if anything is drawn
  const quiet = new Proxy({}, { get: (t, k) => (k === 'save' || k === 'restore' ? () => {} : () => { throw new Error(`drew ${String(k)}`); }) });
  const q = (a, b, z) => [a * 10, b * 10 - z * 10];
  assert.doesNotThrow(() => TOWN_DETAIL.house(quiet, { u: 60, lw: 1, q, gx: 0, gy: 0, ha: 0.12, hb: 0.1, h: 0.1, rh: 0.1, along: 'a', roof: {}, wall: {}, door: true, chimney: false, timber: false, near: [[0, 0], [1, 0], [1, 1], [0, 1]] }));
  assert.doesNotThrow(() => TOWN_DETAIL.ring(quiet, { u: 40, lw: 1, x: 0, y: 0, rx: 10, ry: 6, hh: 3, s: 0, e: 3, n: 6, back: false, stone: false }));
  assert.doesNotThrow(() => TOWN_DETAIL.ground(quiet, { u: 40, x: 0, y: 0, r: 0.78, paths: [1.57], F: 0.6 }));
  let added = 0;
  TOWN_DETAIL.village({ g: quiet, K: {}, u: 60, lw: 1, add: () => { added++; }, tier: 1 });
  assert.equal(added, 0, 'no yard things on a village drawn small');
  TOWN_DETAIL.village({ g: quiet, K: {}, u: 200, lw: 1, add: () => { added++; }, tier: 1 });
  assert.equal(added, YARD[1].length);
});
