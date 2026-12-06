// The living map's detail on the land and on the buildings (permutation-server/web/frontier/living/detail/ground.mjs,
// town.mjs): what is scattered on which tile, and how finely a building is drawn at a size.
// Nothing of it stands for a record, so the rule it must keep is the other one: it is left off every tile that carries
// a picture of something that IS a record, and a tile is the same every time it is drawn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RADIUS, hexPoints } from '../../permutation-server/web/map.mjs';
import { CALM, CELL, CLEAR, CRISP, DRIFT, FLOWERS, GRAIN, INSET, KINDS, LAND_OWNS_LOW, MOTTLE, POINTS, SCATTER, SHADE, VARIANTS, clearOf, driftAt, fieldFade, hueAt, inside, landCalm, landDetail, landOver, paintCrops, paintThing, pointTile, scatterOf, setCentreFree, setPatchHaze, shadeStep, sheetFor, takesScatter, thickAt } from '../../permutation-server/web/frontier/living/detail/ground.mjs';
import { ANNEX_YARD, BAY, FURNITURE, MIN_PITCH, STRUCTURE_FROM, TIERS, TOWN_DETAIL, TOWN_DETAIL_PLAIN, YARD, baysOf, tierOf } from '../../permutation-server/web/frontier/living/detail/town.mjs';
import { FLATTEN } from '../../permutation-server/web/map.mjs';
import { VILLAGE, paintFortress, paintVillage, setVillageDetail } from '../../permutation-server/web/frontier/map/village.mjs';
import { paintFortArt, paintPalisadeArt, paintTowerArt, paintVaultArt } from '../../permutation-server/web/frontier/map/structures.mjs';
import { fieldPlan, paintFields, paintMine, paintQuarry, paintTimber } from '../../permutation-server/web/frontier/map/landuse.mjs';
import { checked, given, lent, markKey, reachOf, sealed, spareCanvases } from './living-context-fixtures.mjs';

const tile = (q, r, name, more = {}) => ({ q, r, x: 300 + q * 76 + r * 38, y: 200 + r * 50, name, lv: 3, ...more });
/**
 * A tile's things without what lies at the sward's own closer set of places: the sward itself (the ground's own fine
 * marks) and the flowers the core of a patch sows there (both held in web-frontier-living-flora.test.mjs).
 */
const thingsOf = (t, o) => scatterOf(t, o).filter(it => it.kind !== SCATTER[t.name]?.under?.kind && !it.under);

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
    rect: log('rect'), clip: log('clip'), setLineDash: log('setLineDash'), drawImage: log('drawImage'),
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
  // (a site that is a village, a camp or a free city: nothing. A site nobody holds takes it round its ring: below)
  for (const more of [{ site: 3, state: 1 }, { site: 3, state: 2 }, { site: 3, state: 5 }, { river: 5 }, { road: true }, { camp: true }, { relic: {} }, { waystone: {} }, { cloud: true }, { centre: true, ring: 1 }]) {
    assert.equal(takesScatter(tile(0, 0, 'grassland', more)), false, JSON.stringify(more));
  }
  const vacant = tile(2, 2, 'grassland', { site: 3 });
  assert.equal(takesScatter(vacant), true);
  const round = scatterOf(vacant);
  // (the sward only — the ground's own fine marks —, and it keeps the ring of stones clear. No thing lies on such a
  // tile: between the ring's hole and the clear band of a border only a strip along the tile's edge was left, and
  // the sprigs in it were a row — "planted hedgerows", the fifth check of the photographs)
  assert.ok(round.length >= 4, `${round.length} marks of the sward round a site nobody holds`);
  for (const it of round) assert.ok(Math.hypot(it.x - vacant.x, (it.y - vacant.y) / FLATTEN) >= CLEAR.site * RADIUS - 1e-9, 'its ring of stones is kept clear');
  assert.equal(thingsOf(vacant).length, 0, 'no thing on a site nobody holds');
  assert.ok(thingsOf(tile(2, 2, 'grassland')).length > 0, 'the same tile without a site has its things');
  // not surveyed (the chart): nothing. The fringe of the survey is painted land that fades into the chart's paper:
  // nothing there either (a tuft on it stood on the paper: the second and the third check of the photographs)
  assert.equal(takesScatter(tile(0, 0, 'plains', { lv: 1 })), false);
  assert.equal(takesScatter(tile(0, 0, 'plains', { lv: 1, fringe: true })), false);
  // (land the viewer has seen and does not see now — the survey's second level — is painted as it was seen: it takes
  // the scatter as land in sight does)
  assert.equal(takesScatter(tile(0, 0, 'plains', { lv: 2 })), true);
  // a tile whose land is worked (a field, a yard, a quarry, a mine) has that picture and no scatter
  const worked = tile(1, 0, 'plains');
  assert.equal(takesScatter(worked, new Set([worked])), false);
  assert.equal(takesScatter(tile(2, 0, 'plains'), new Set([worked])), true);
  // a kind of land the scatter does not know
  assert.equal(takesScatter(tile(0, 0, 'lava')), false);
  assert.equal(takesScatter(null), false);
  // the middle tile of a first-ring province: the map draws a seat's camp there unless the season says its rings 0–1
  // are land like any other (whoever puts the detail on the map hands that word over: living/index.mjs). Only a plain
  // yes makes it land; no word, another answer, or a word that cannot be asked: a camp, and no scatter
  try {
    const seat = () => tile(0, 0, 'grassland', { centre: true, ring: 1 });
    assert.equal(takesScatter(seat()), false, 'no word: a camp');
    for (const ring of [0, 2]) assert.equal(takesScatter(tile(0, 0, 'grassland', { centre: true, ring })), true, `the middle of a province of ring ${ring}`);
    assert.equal(takesScatter(tile(1, 0, 'grassland', { ring: 1 })), true, 'another tile of a first-ring province');
    setCentreFree(() => true);
    assert.equal(takesScatter(seat()), true, 'the season says it is land');
    for (const word of [() => 1, () => 'yes', () => { throw new Error('no season'); }, 'true', null]) {
      setCentreFree(word);
      assert.equal(takesScatter(seat()), false, String(word));
    }
  } finally { setCentreFree(null); }
});

test('a tile\'s scatter is the same every time, lies inside its hex clear of the edge, and is of its kind of land', () => {
  for (const name of Object.keys(SCATTER)) {
    // (a mix names `flowers`; the place's own colour says which flower. A land's patches are of its kinds too)
    const kinds = new Set([...SCATTER[name].mix, ...(SCATTER[name].patches ?? [])].flatMap(m => (m[0] === 'flowers' ? FLOWERS : [m[0]])));
    if (SCATTER[name].under) kinds.add(SCATTER[name].under.kind);
    let all = 0;
    // (a patch of the country: a tile where the land is sown thin has few things, and the patch as a whole has many)
    for (let q = 2; q <= 6; q++) for (let r = -5; r <= -1; r++) {
      const t = tile(q, r, name), a = scatterOf(t), b = scatterOf(t), main = thingsOf(t);
      assert.deepEqual(a, b, name);
      all += main.length;
      const hex = hexPoints(t.x, t.y, INSET * 0.98);
      for (const it of a) {
        assert.ok(inside(hex, it.x, it.y), `${name}: a thing outside its hex`);
        assert.ok(kinds.has(it.kind), `${name}: ${it.kind}`);
        assert.ok(Number.isInteger(it.v) && it.v >= 0 && it.v < VARIANTS, `${name}: picture ${it.v}`);
      }
      // no two nearer than the kind's spacing; laid from the back of the picture to the front
      for (let i = 0; i < main.length; i++) for (let j = i + 1; j < main.length; j++) assert.ok(Math.hypot(main[i].x - main[j].x, main[i].y - main[j].y) >= SCATTER[name].r - 1e-9);
      for (let i = 1; i < a.length; i++) assert.ok(a[i].y >= a[i - 1].y);
    }
    // (water has few: its glints are its own art's, and only lily pads are laid on it)
    assert.ok(all >= (name === 'water' ? 8 : 50), `${name}: ${all} things on 25 tiles`);
  }
  // two tiles of one kind are not the same meadow, nor a tile and its mirror across the board
  const at = (q, r) => scatterOf(tile(q, r, 'grassland')).map(it => [Math.round(it.x - tile(q, r, 'grassland').x), Math.round(it.y - tile(q, r, 'grassland').y), it.kind]);
  assert.notDeepEqual(at(2, 1), at(3, 1));
  assert.notDeepEqual(at(2, -5), at(-2, 5));
  // every share of a mix adds up to one
  for (const [name, S] of Object.entries(SCATTER)) assert.ok(Math.abs(S.mix.reduce((s, m) => s + m[1], 0) - 1) < 1e-9, name);
});

test('the places are the world\'s, not a hex\'s: one set repeated without a seam, so the scatter runs over a hex\'s edge and draws no grid', () => {
  // the set: no two places nearer than the spacing, across the square's own edges too; the same every time
  for (const r of [6, 7.2, 13]) {
    const T = pointTile(r), n = T.pts.length / 2, S = POINTS.size;
    assert.equal(pointTile(r), T, 'kept');
    assert.ok(n * r * r / (S * S) > 0.5, `${n} places at a spacing of ${r}: the square is full`);
    let min = Infinity;
    for (let i = 0; i < n; i++) {
      assert.ok(T.pts[i * 2] >= 0 && T.pts[i * 2] < S && T.pts[i * 2 + 1] >= 0 && T.pts[i * 2 + 1] < S);
      for (let j = i + 1; j < n; j++) {
        let dx = Math.abs(T.pts[i * 2] - T.pts[j * 2]), dy = Math.abs(T.pts[i * 2 + 1] - T.pts[j * 2 + 1]);
        if (dx > S / 2) dx = S - dx;
        if (dy > S / 2) dy = S - dy;
        min = Math.min(min, Math.hypot(dx, dy));
      }
    }
    assert.ok(min >= r - 1e-4, `two places ${min} apart at a spacing of ${r}`);
    assert.equal(T.buckets.reduce((s, b) => s + b.length, 0), n, 'every place is found through one bucket');
  }
  // a spacing that is no number of at least a world px: no places, every bucket there and empty — not a search
  // without end (0 first: without the guard it throws at once, where the others would not end)
  for (const r of [0, -3, 0.5, Infinity, NaN, undefined, 'x']) {
    const T = pointTile(r);
    assert.equal(T.pts.length, 0, String(r));
    assert.ok(T.buckets.length === (POINTS.size / POINTS.bucket) ** 2 && T.buckets.every(b => b.length === 0), String(r));
  }
  assert.ok(pointTile(1).pts.length > 0, 'a world px is a spacing');
  // two meadows side by side: their things keep the spacing across the edge between them, and things stand right
  // up to that edge (no bare band along it)
  let across = Infinity, atEdge = 0;
  for (let q = -5; q <= 5; q++) for (let r = -5; r <= 5; r++) {
    const a = tile(q, r, 'grassland'), A = thingsOf(a), B = thingsOf(tile(q + 1, r, 'grassland'));
    for (const p of A) { if (a.x + (RADIUS * Math.sqrt(3)) / 2 - p.x < 3) atEdge++; for (const o of B) across = Math.min(across, Math.hypot(p.x - o.x, p.y - o.y)); }
  }
  assert.ok(across >= SCATTER.grassland.r - 1e-4, `two things of neighbouring tiles ${across} apart`);
  assert.ok(atEdge > 20, `${atEdge} things within three px of the edge to the next tile`);
  assert.ok(INSET < 2, 'a thing may stand a pixel or two from its hex\'s edge');
});

test('where the scatter keeps clear: a border\'s line, the shore, the rim of what is painted', () => {
  const t = { ...tile(0, 0, 'plains'), wash: { edges: [1, 0, 0, 0, 0, 0] } };
  // (the six ways out: [0, −1], [−1, 0], [−1, 1], [0, 1], [1, 0], [1, −1])
  const nameAt = (q, r) => (q === 1 && r === 0 ? 'water' : q === -1 && r === 0 ? 'cloud' : 'plains'), paints = (q, r) => !(q === 0 && r === 1);
  const clear = clearOf(t, nameAt, paints);
  assert.deepEqual(clear.map(c => +(c / RADIUS).toFixed(4)), [CLEAR.border, CLEAR.rim, 0, CLEAR.rim, CLEAR.shore, 0]);
  assert.ok(CLEAR.rim > CLEAR.shore && CLEAR.shore > CLEAR.border && CLEAR.border * RADIUS > INSET);
  // nothing known about the land around (no names, everything painted): no edge asks for more
  assert.deepEqual(clearOf(tile(0, 0, 'plains')), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(clearOf(tile(0, 0, 'water'), () => 'cloud', () => false), [0, 0, 0, 0, 0, 0], 'water keeps off its coast in its own way');
  // (hexes on a slant — neither of the two steps to them nought —: the cloud to the south-west, a hex the picture does
  // not paint to the north-east. The rim is asked for at those two edges, the third and the sixth, and at no other)
  assert.deepEqual(clearOf(tile(0, 0, 'plains'), (q, r) => (q === -1 && r === 1 ? 'cloud' : 'plains'), (q, r) => !(q === 1 && r === -1)).map(c => +(c / RADIUS).toFixed(4)), [0, 0, CLEAR.rim, 0, 0, CLEAR.rim]);
  // the things keep that far from those edges, measured on the board before its flattening
  const away = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]].map(([dq, dr]) => { const x = Math.sqrt(3) * (dq + dr / 2), y = 1.5 * dr, d = Math.hypot(x, y); return [x / d, y / d]; });
  const apothem = (RADIUS * Math.sqrt(3)) / 2;
  let kept = 0, open = 0;
  for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) {
    const u = tile(q, r, 'plains'), all = scatterOf(u), some = scatterOf(u, { clear });
    assert.ok(some.length <= all.length);
    for (const it of some) away.forEach(([ax, ay], e) => { const d = apothem - ((it.x - u.x) * ax + ((it.y - u.y) / FLATTEN) * ay); assert.ok(d >= clear[e] - 1e-9, `a thing ${d.toFixed(2)} px from an edge that asks for ${clear[e].toFixed(2)}`); });
    kept += some.length; open += all.length;
  }
  assert.ok(kept < open && kept > open * 0.4, `${kept} of ${open} things are left`);
});

test('the sprite\'s own small marks are painted out of a meadow\'s and a plain\'s face only, and a site\'s cleared ground is left as it is', () => {
  const had = globalThis.OffscreenCanvas, made = [];
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; this.g = recorder(); made.push(this); } getContext() { return this.g; } };
  try {
    const at = land => ({ w: 176, h: 208, cx: 88, cy: 110, k: 2, land });
    // other lands: the sprite as it is (a hill's sprite is its mounds; the water's marks are its glints)
    for (const land of ['hills', 'water', 'forest', 'mountain', undefined]) assert.equal(landCalm({}, at(land)), null, String(land));
    assert.equal(landCalm(null, at('grassland')), null);
    assert.equal(landCalm({}, { ...at('grassland'), w: 0 }), null);
    assert.deepEqual([...CALM.lands], ['grassland', 'plains']);
    // a meadow: a canvas of the sprite's size — the sprite, then its face reduced and enlarged again, laid back inside the face
    const img = {}, calm = landCalm(img, at('grassland'));
    assert.ok(calm && calm.width === 176 && calm.height === 208);
    assert.equal(landCalm(img, at('grassland')), calm, 'kept by the sprite');
    const small = made.find(c => c !== calm && c.width < 40);
    assert.ok(small && small.width === Math.ceil(176 / Math.round(CALM.by * 2)), 'reduced to a px for every CALM.by world px');
    assert.ok(small.g.calls.includes('clip') && small.g.calls.includes('drawImage'), 'only the face feeds the reduction');
    assert.equal(calm.g.calls.filter(n => n === 'drawImage').length, 2);
    assert.ok(calm.g.calls.indexOf('clip') > calm.g.calls.indexOf('drawImage'), 'the sprite first, then the calm face inside a clip');
    assert.equal(calm.g.calls.filter(n => n === 'save').length, calm.g.calls.filter(n => n === 'restore').length);
    // a site: another picture of the same sprite, with a round hole about its middle
    const holed = landCalm(img, at('plains'), 27);
    assert.ok(holed && holed !== calm);
    assert.ok(holed.g.calls.includes('ellipse'), 'the hole is cut out of what is laid back');
    assert.ok(!calm.g.calls.includes('ellipse'));
    assert.equal(landCalm(img, at('plains'), 27), holed);
    // a sprite of one size stands in for another while that one loads (map/sprites.mjs `image`), asked for at the
    // size it stands in for: it is calmed at that size, and that leaves what it gives at its own size as it was —
    // whichever size asks first
    const half = { w: 88, h: 104, cx: 44, cy: 55, k: 1 };
    const stand = landCalm(img, { ...half, land: 'grassland' });
    assert.ok(stand && stand !== calm && stand.width === 88 && stand.height === 104, 'calmed at the size it is drawn at');
    assert.equal(landCalm(img, at('grassland')), calm, 'its own size still gives its own');
    assert.equal(landCalm(img, { ...half, land: 'plains' }), stand);
    const other = {}, first = landCalm(other, { ...half, land: 'plains' }), own = landCalm(other, at('plains'));
    assert.ok(first.width === 88 && own !== first && own.width === 176 && own.height === 208, 'the larger size asked for second is not given the smaller one');
    assert.notEqual(landCalm(other, { ...at('plains'), cy: 100 }), own, 'nor a face that lies elsewhere in it');
  } finally {
    if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had;
  }
});

test('water keeps what floats on it off its coast, and has no glints laid on it: its own art has them', () => {
  let open = 0, coast = 0;
  for (let q = -6; q <= 6; q++) for (let r = -6; r <= 6; r++) {
    const t = tile(q, r, 'water'), far = scatterOf(t, { open: () => true }), near = scatterOf(t, { open: (dq, dr) => !(dq === 1 && dr === 0) });
    open += far.length; coast += near.length;
    const reach = Math.max(0, ...near.map(it => Math.hypot(it.x - t.x, it.y - t.y)));
    assert.ok(reach < RADIUS * 0.6, `a thing ${reach} px from the middle of a coastal tile`);
    for (const it of far) assert.equal(it.kind, 'pad');
  }
  assert.ok(open > coast * 2, `${open} things on open water, ${coast} on as much coastal water`);
  // few: a lake is water, not a pond of leaves
  assert.ok(open / 169 < 2.5, `${(open / 169).toFixed(1)} a tile`);
  assert.ok(!KINDS.includes('ripple'));
});

test('the land is sown in patches: thick here and thin there, each kind in drifts, a stone anywhere, flowers of one colour together', () => {
  // the two slow fields: inside 0..1, the same every time, slow (a step of a few px changes little), and spread
  // evenly (a share of a mix is that share of the land)
  let below = 0, bare = 0, n = 0, step = 0;
  for (let x = -600; x < 600; x += 13) for (let y = -400; y < 400; y += 17) {
    const a = thickAt(x, y), d = driftAt(x, y);
    assert.ok(a >= 0 && a <= 1 && d >= 0 && d < 1);
    assert.equal(a, thickAt(x, y)); assert.equal(d, driftAt(x, y));
    step += Math.abs(driftAt(x + 3, y) - d); below += d < 0.2 ? 1 : 0; bare += a < 0.25 ? 1 : 0; n++;
  }
  assert.ok(step / n < 0.08, `the drift changes ${(step / n).toFixed(3)} in three px`);
  assert.ok(Math.abs(below / n - 0.2) < 0.06, `${(below / n).toFixed(3)} of the land lies under a fifth`);
  assert.ok(Math.abs(bare / n - 0.25) < 0.07, `${(bare / n).toFixed(3)} of the land is sown thinner than a quarter`);
  assert.ok(DRIFT.thin > 0 && DRIFT.thin < 0.2 && DRIFT.thin + DRIFT.span > 1, 'bare ground between the drifts');
  assert.ok(DRIFT.near > DRIFT.wide && DRIFT.share > 0 && DRIFT.share < 0.5, 'the near noise has the larger say: two or three drifts to a hex');
  // a meadow: its tiles are not all as full as one another, and a flower's nearest neighbour is far more often a
  // flower than flowers are common; a stone's is seldom a stone
  const isFlower = k => FLOWERS.includes(k), kindOf = it => (isFlower(it.kind) ? 'flowers' : it.kind);
  const counts = [], near = { flowers: [0, 0], stone: [0, 0] }, share = { flowers: 0, stone: 0 };
  let things = 0, sameHue = 0, pairs = 0;
  for (let q = -8; q <= 8; q++) for (let r = -8; r <= 8; r++) {
    const list = thingsOf(tile(q, r, 'grassland'));
    counts.push(list.length); things += list.length;
    list.forEach((it, i) => {
      if (isFlower(it.kind)) assert.equal(FLOWERS.indexOf(it.kind), hueAt(it.x, it.y), 'a flower is of the colour that grows where it stands');
      const kind = kindOf(it);
      if (!(kind in near)) return;
      share[kind]++;
      let best = null, d0 = Infinity;
      list.forEach((o, j) => { const d = Math.hypot(o.x - it.x, o.y - it.y); if (j !== i && d < d0) { d0 = d; best = o; } });
      if (!best) return;
      near[kind][0] += kindOf(best) === kind ? 1 : 0; near[kind][1]++;
      if (kind === 'flowers' && isFlower(best.kind)) { pairs++; sameHue += best.kind === it.kind ? 1 : 0; }
    });
  }
  counts.sort((a, b) => a - b);
  assert.ok(counts[Math.floor(counts.length * 0.9)] >= counts[Math.floor(counts.length * 0.1)] * 2, `the fullest tiles ${counts[Math.floor(counts.length * 0.9)]}, the barest ${counts[Math.floor(counts.length * 0.1)]}`);
  const of = k => near[k][0] / near[k][1], common = k => share[k] / things;
  assert.ok(of('flowers') > common('flowers') * 2, `a flower's neighbour is a flower ${of('flowers').toFixed(2)} of the time; flowers are ${common('flowers').toFixed(2)} of the things`);
  assert.ok(of('stone') < 0.2, `a stone's neighbour is a stone ${of('stone').toFixed(2)} of the time`);
  assert.ok(sameHue / pairs > 0.7, `${(sameHue / pairs).toFixed(2)} of neighbouring flowers are of one colour`);
  // what lies singly is marked so in a mix, and is a stone or a fallen trunk
  for (const S of Object.values(SCATTER)) for (const [kind, , how] of S.mix) { if (how !== undefined) { assert.equal(how, 'even'); assert.ok(['stone', 'sandstone', 'log'].includes(kind), kind); } }
});

test('a thing in shade is drawn darker: the step of shade is read from the ground under it, against its land\'s usual ground', () => {
  assert.deepEqual([1.2, 1, SHADE.under[0], SHADE.under[0] - 0.01, SHADE.under[1], SHADE.under[1] - 0.01, 0.2].map(shadeStep), [0, 0, 0, 1, 1, 2, 2]);
  assert.equal(SHADE.dark[0], 0);
  assert.ok(SHADE.dark[1] > 0 && SHADE.dark[2] > SHADE.dark[1] && SHADE.dark[2] < 0.5);
  assert.equal(LAND_OWNS_LOW, true);
  const had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return recorder(); } };
  try {
    // the sheets: one a step, the same cells; the dark ones are copies with the shade laid over what is drawn
    const lit = sheetFor(2, 0), dim = sheetFor(2, 1), dark = sheetFor(2, 2);
    assert.ok(lit && dim && dark && lit.cv !== dim.cv && dim.cv !== dark.cv);
    assert.equal(dim.rows, lit.rows); assert.equal(dark.rows, lit.rows);
    assert.equal(sheetFor(2, 1), dim, 'kept');
    // a province's bitmap: bright ground, and a strip of deep shade down the right of the tile (a plain: no flowers
    // grow on it, and a flower in deep shade is not laid at all — below)
    const t = tile(7, 7, 'plains'), edge = t.x + 14, drawn = [];
    const ctx = {
      canvas: { width: 4000, height: 3000 }, globalAlpha: 1,
      save() {}, restore() {}, setTransform() {}, ellipse() {},
      getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }),
      getImageData: (x0, y0, w, h) => { const data = new Uint8ClampedArray(w * h * 4); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = (x0 + i) / 2 > edge ? 80 : 200, o = (j * w + i) * 4; data[o] = data[o + 1] = data[o + 2] = v; data[o + 3] = 255; } return { data }; },
      drawImage: (...a) => drawn.push(a),
    };
    // (the tile among plains on every side, for the list and for the passes alike: a patch of dry grass runs on over
    // an edge beyond which the land is the tile's own kind and thins toward any other, so a tile's list is the list
    // of the tile with those neighbours)
    const things = scatterOf(t), among = () => 'plains';
    assert.equal(landDetail(ctx, [t], { kept: true, nameAt: among }), things.length);
    let inShade = 0;
    drawn.forEach(([cv], i) => {
      const x = things[i].x;
      if (x > edge + 3) { assert.equal(cv, dark.cv, `a thing ${(x - edge).toFixed(1)} px into the shade`); inShade++; } else if (x < edge - 3) assert.equal(cv, lit.cv, `a thing ${(edge - x).toFixed(1)} px out of it`);
    });
    assert.ok(inShade >= 2, `${inShade} things stand in the strip`);
    // the second pass lays them from the same sheets' finer selves: what was dark in the bitmap is dark over it
    const over = [];
    const top = { canvas: { width: 1200, height: 800 }, getTransform: () => ({ a: 4.4, b: 0, c: 0, d: 4.4, e: 600 - t.x * 4.4, f: 400 - t.y * 4.4 }), save() {}, restore() {}, setTransform() {}, drawImage: (...a) => over.push(a) };
    assert.equal(landOver(top, [t], { made: 2, nameAt: among }), things.length);
    over.forEach(([cv], i) => { if (things[i].x > edge + 3) assert.equal(cv, sheetFor(4.4, 2).cv); else if (things[i].x < edge - 3) assert.equal(cv, sheetFor(4.4, 0).cv); });
    // a bitmap that is painted with every frame is not read: nothing changes
    const t2 = tile(9, 7, 'plains'), plainDrawn = [];
    landDetail({ ...ctx, drawImage: (...a) => plainDrawn.push(a), getImageData() { throw new Error('read'); } }, [t2], {});
    assert.ok(plainDrawn.length > 0 && plainDrawn.every(([cv]) => cv === lit.cv));
    // no flower in deep shade: on a meadow with a strip of deep shade down its right, the flowers in the strip are left out
    let meadow = null;
    for (let q = 20; q < 400 && !meadow; q++) { const m = tile(q, 3, 'grassland'), list = scatterOf(m); if (list.some(it => FLOWERS.includes(it.kind) && it.x > m.x + 17) && list.filter(it => it.x < m.x + 11).length > list.length * 0.65) meadow = m; }
    assert.ok(meadow, 'a meadow with a flower near its right edge');
    const all = scatterOf(meadow), laid = [];
    // (the meadow in the middle of its bitmap, wherever on the board it was found)
    const e = 600 - meadow.x * 2, f = 400 - meadow.y * 2;
    const shady = { ...ctx, canvas: { width: 1200, height: 800 }, getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e, f }), drawImage: (...a) => laid.push(a), getImageData: (x0, y0, w, h) => { const data = new Uint8ClampedArray(w * h * 4); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = (x0 + i - e) / 2 > meadow.x + 14 ? 60 : 200, o = (j * w + i) * 4; data[o] = data[o + 1] = data[o + 2] = v; data[o + 3] = 255; } return { data }; } };
    const count = landDetail(shady, [meadow], { kept: true, nameAt: () => 'grassland' }), gone = all.filter(it => FLOWERS.includes(it.kind) && it.x > meadow.x + 17).length;
    assert.ok(gone >= 1 && count <= all.length - gone && count >= all.length - all.filter(it => FLOWERS.includes(it.kind)).length, `${count} of ${all.length} things laid, ${gone} flowers in the dark`);
  } finally {
    if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had;
  }
});

test('the land\'s detail draws nothing through a context that cannot say its scale, and nothing on an empty list', () => {
  assert.equal(landDetail(null, [tile(0, 0, 'grassland')]), 0);
  assert.equal(landDetail({ save() {} }, [tile(0, 0, 'grassland')]), 0);
  assert.equal(landDetail({ save() {}, getTransform: () => ({ a: 2, b: 0 }) }, []), 0);
});

test('the first pass keeps the rules the second keeps: nothing on worked land or on a tile the caller says is bare, no plants of a tile it was not given, and a tile clear of the edge toward a hex the picture does not paint or the survey\'s fringe', () => {
  const had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return recorder(); } };
  try {
    const among = () => 'plains', t = tile(4, 4, 'plains'), beside = tile(5, 4, 'plains');
    // (what is laid through a province's bitmap at twice the world's px: a copy a thing, as many as the call says)
    const laid = (tiles, more = {}) => {
      const g = Object.assign(recorder(), { canvas: { width: 4000, height: 3000 }, getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }) });
      const n = landDetail(g, tiles, { nameAt: among, ...more });
      assert.equal(n, g.calls.filter(k => k === 'drawImage').length);
      return n;
    };
    const alone = laid([t]);
    assert.ok(alone > 0);
    // a tile of fields: the plants the map paints, and no scatter
    assert.equal(laid([t], { use: new Map([['p', { list: [{ t, kind: 'field', seed: 5 }] }]]) }), 0);
    // a tile the caller says is bare (a province's keep stands on it): nothing on it; the tile beside it keeps its own
    assert.equal(laid([t], { bare: x => x === t }), 0);
    assert.equal(laid([t, beside], { bare: x => x === t }), laid([beside]));
    // the plants of a field on a tile the call was not given are not painted here: the bitmap of that tile's own
    // province paints them (the land's use is the whole picture's; the list is this bitmap's)
    const calls = more => { const g = Object.assign(recorder(), { canvas: { width: 4000, height: 3000 }, getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }) }); landDetail(g, [beside], { nameAt: among, ...more }); return g.calls; };
    assert.deepEqual(calls({ use: new Map([['p', { list: [{ t, kind: 'field', seed: 5 }] }]]) }), calls());
    // beside a hex the picture does not paint, on a slant: the tile's things keep clear of that edge
    const paints = (q, r) => !(q === t.q + 1 && r === t.r - 1), rim = laid([t], { paints });
    assert.equal(rim, scatterOf(t, { clear: clearOf(t, among, paints) }).length);
    assert.ok(rim < alone, `${rim} things with the rim kept clear, ${alone} without it`);
    // and the second pass is given the same answer: one list a tile
    const top = { canvas: { width: 1200, height: 800 }, getTransform: () => ({ a: 4.4, b: 0, c: 0, d: 4.4, e: 600 - t.x * 4.4, f: 400 - t.y * 4.4 }), save() {}, restore() {}, setTransform() {}, drawImage() {} };
    assert.equal(landOver(top, [t], { made: 2, nameAt: among, paints }), rim);
    // the survey's fringe there is that rim as well, in both passes (its ground fades into the chart's paper across
    // the tile: what stood at the edge toward it stood in the fade)
    const NE = (q, r) => q === t.q + 1 && r === t.r - 1, fringe = (q, r) => (NE(q, r) ? { fringe: true } : null), unfaded = (q, r) => (NE(q, r) ? { fringe: false } : null);
    const faded = laid([t], { tileAt: fringe });
    assert.equal(faded, laid([t], { tileAt: unfaded, paints }));
    assert.ok(faded < laid([t], { tileAt: unfaded }), `${faded} things beside the fringe, ${laid([t], { tileAt: unfaded })} beside land that is not`);
    assert.equal(landOver(top, [t], { made: 2, nameAt: among, tileAt: fringe }), faded);
  } finally {
    if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had;
  }
});

test('the mottle and the grain lie over the land\'s own hexes only: land in sight or seen, and the survey\'s fringe', () => {
  const tiles = [tile(0, 0, 'plains'), tile(1, 0, 'grassland', { lv: 2 }), tile(2, 0, 'plains', { lv: 1, fringe: true }), tile(3, 0, 'plains', { lv: 1 }), tile(4, 0, 'plains', { cloud: true, lv: 0 }), tile(5, 0, 'water'), tile(6, 0, 'lava')];
  // (the hexes are traced into a clip before anything is laid through it: a context with patterns, so that they are)
  let starts = [], clipped = null;
  const g = { save() {}, restore() {}, beginPath() { starts = []; }, closePath() {}, lineTo() {}, moveTo: (x, y) => starts.push([x, y]), clip: () => { clipped = starts; }, createPattern: () => null, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) };
  landDetail(g, tiles, {});
  assert.deepEqual(clipped, tiles.slice(0, 3).map(t => hexPoints(t.x, t.y, 0)[0]));
});

test('a patch does not run on toward a site nobody holds: it thins toward that edge as toward a village\'s', () => {
  const had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return recorder(); } };
  try {
    const id = (q, r) => `${q},${r}`, WAYS = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]];
    // a country of meadow — the board as the map tells it to the detail —, and the same with some hexes changed
    const country = (changed = new Map()) => {
      const all = new Map();
      for (let q = -9; q <= 9; q++) for (let r = -9; r <= 9; r++) all.set(id(q, r), tile(q, r, 'grassland', changed.get(id(q, r)) ?? {}));
      return { all, o: { nameAt: (q, r) => all.get(id(q, r))?.name ?? null, tileAt: (q, r) => all.get(id(q, r)) ?? null } };
    };
    // what is laid on one tile of a country, kind by kind in the order it is laid (a copy a thing: its row on the sheet says its kind)
    const sheet = sheetFor(2), kindAt = new Map(sheet.rows.map((row, k) => [row.y, KINDS[k]]));
    const laid = (W, q, r) => {
      const drawn = [];
      const n = landDetail({ canvas: { width: 4000, height: 3000 }, globalAlpha: 1, save() {}, restore() {}, setTransform() {}, ellipse() {}, getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }), drawImage: (...a) => drawn.push(kindAt.get(a[2])) }, [W.all.get(id(q, r))], W.o);
      assert.equal(n, drawn.length);
      return drawn;
    };
    // and what the second pass lays on it, for the screen's own pixels at rest (its sheet's rows say the kinds there)
    const fine = sheetFor(4.4), kindAtFine = new Map(fine.rows.map((row, k) => [row.y, KINDS[k]]));
    const over = (W, q, r) => {
      const t = W.all.get(id(q, r)), drawn = [];
      const n = landOver({ canvas: { width: 1200, height: 800 }, globalAlpha: 1, save() {}, restore() {}, setTransform() {}, getTransform: () => ({ a: 4.4, b: 0, c: 0, d: 4.4, e: 600 - t.x * 4.4, f: 400 - t.y * 4.4 }), drawImage: (...a) => drawn.push(kindAtFine.get(a[2])) }, [t], { made: 2, ...W.o });
      assert.equal(n, drawn.length);
      return drawn;
    };
    // what a tile's list is to be: its own scatter, a patch running on over the edges beyond which the hex carries
    // what a patch sows — meadow that is no site, held or not
    const want = (W, q, r) => scatterOf(W.all.get(id(q, r)), { same: e => { const nb = W.all.get(id(q + WAYS[e][0], r + WAYS[e][1])); return !!nb && nb.site === undefined; } });
    const kinds = list => list.map(it => it.kind), sown = list => list.filter(it => it.haze).length;
    const plain = country();
    let tried = 0, full = 0, thinned = 0;
    for (let q = -5; q <= 5 && tried < 5; q++) for (let r = -5; r <= 5 && tried < 5; r++) {
      const among = want(plain, q, r);
      if (sown(among) < 12) continue;
      tried++;
      assert.deepEqual(laid(plain, q, r), kinds(among));
      // four of the hexes round it are sites nobody holds — their tiles take the sward and no thing —: the patch
      // thins toward those edges and is laid thinner, as it is where they are four villages. (Counted as land a
      // patch runs on over, it ran to a site's edge at its full and stopped there: the flower tile beside a keep)
      const four = [0, 1, 2, 3].map(e => id(q + WAYS[e][0], r + WAYS[e][1]));
      const sites = country(new Map(four.map((k, i) => [k, { site: 3 + i }]))), left = want(sites, q, r);
      assert.deepEqual(laid(sites, q, r), kinds(left));
      // (and the second pass is told so too: one list a tile)
      assert.deepEqual(over(sites, q, r), kinds(left));
      assert.deepEqual(laid(country(new Map(four.map((k, i) => [k, { site: 3 + i, state: 1 }]))), q, r), kinds(left));
      full += sown(among); thinned += sown(left);
      // all six of them: no patch is laid on the hex at all
      const ringed = country(new Map(WAYS.map(([dq, dr], i) => [id(q + dq, r + dr), { site: 3 + i }])));
      assert.equal(sown(want(ringed, q, r)), 0);
      assert.deepEqual(laid(ringed, q, r), kinds(want(ringed, q, r)));
    }
    assert.ok(tried >= 3, `${tried} tiles in a patch`);
    assert.ok(thinned < full * 0.7, `${thinned} of ${full} things of a patch are left where four of the hexes round the tile are sites nobody holds`);
  } finally {
    if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had;
  }
});

test('the patches\' own tone is left out unless it is asked for', () => {
  const had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return recorder(); } };
  try {
    // a tile of meadow with things a patch has sown, among meadow on every side
    let t = null, sown = 0;
    for (let q = -6; q <= 6 && !t; q++) for (let r = -6; r <= 6 && !t; r++) { const m = tile(q, r, 'grassland'), n = scatterOf(m).filter(it => it.haze).length; if (n >= 6) { t = m; sown = n; } }
    assert.ok(t, 'a tile in a patch');
    // (the tone is a round dab under each thing a patch has sown: the only arcs drawn into the bitmap itself)
    const dabs = (tiles = [t], more = {}) => {
      const g = Object.assign(recorder(), { canvas: { width: 4000, height: 3000 }, getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }) });
      landDetail(g, tiles, { nameAt: () => 'grassland', ...more });
      return g.calls.filter(k => k === 'arc').length;
    };
    assert.equal(dabs(), 0, 'no tone under a patch: its flowers are seen by themselves');
    setPatchHaze(true);
    try {
      assert.equal(dabs(), sown);
      // (and only where the scatter is laid: none on land not surveyed or under the cloud, none on a village's site,
      // none on worked land — the same tile, with the same list kept for it)
      for (const more of [{ lv: 1 }, { cloud: true }, { site: 3, state: 1 }]) assert.equal(dabs([{ ...t, ...more }]), 0, JSON.stringify(more));
      assert.equal(dabs([t], { use: new Map([['p', { list: [{ t, kind: 'field', seed: 7 }] }]]) }), 0, 'worked land');
    } finally { setPatchHaze(false); }
    assert.equal(dabs(), 0);
    // (anything but a plain yes leaves it out)
    setPatchHaze(); assert.equal(dabs(), 0);
    setPatchHaze(1); assert.equal(dabs(), 0);
  } finally {
    setPatchHaze(false);
    if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had;
  }
});

test('every picture of every kind of thing keeps inside its kind\'s cell, and is the same picture whoever draws it', () => {
  assert.deepEqual([...KINDS].sort(), Object.keys(CELL).sort());
  // every kind a land scatters has its pictures (`flowers`: one kind a colour)
  for (const S of Object.values(SCATTER)) for (const [kind] of S.mix) assert.ok(kind === 'flowers' || KINDS.includes(kind), kind);
  for (const f of FLOWERS) assert.ok(KINDS.includes(f), f);
  assert.equal(FLOWERS.length, 5);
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
    const tiles = [tile(0, 0, 'grassland'), tile(1, 0, 'grassland', { lv: 2 }), tile(0, 1, 'plains', { fringe: true, lv: 1 }), tile(1, 1, 'hills', { site: 2, state: 1 }), tile(30, 30, 'grassland')];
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
    // (no neighbour's land is known here, so a patch thins toward every edge of the hex: `same` false)
    const c = ctxAt(4.4), want = scatterOf(tiles[0], { same: () => false }), sheet = sheetFor(4.4);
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
    // (land the viewer has seen and does not see now, inside the picture, keeps its quieter self: nothing is laid on it)
    assert.equal(landOver(ctxAt(4.4), [tiles[0], tile(-1, 0, 'grassland', { lv: 2 })], { made: 2 }), want.length);
    // the sheet: a row a kind, a cell a variant, each as large as the kind's cell at that fineness
    assert.equal(sheet.rows.length, KINDS.length);
    KINDS.forEach((kind, k) => { const [l, u, r, d] = CELL[kind]; assert.equal(sheet.rows[k].w, Math.ceil((l + r) * 4.4) + 2); assert.equal(sheet.rows[k].h, Math.ceil((u + d) * 4.4) + 2); });
    assert.equal(sheetFor(4.4), sheet, 'kept');
    // a tile the caller says is bare (something stands on it that the tile does not carry: a province's keep) has
    // no scatter; the tiles beside it keep theirs
    // (the tile to the left: inside this picture, as the first is)
    const b = ctxAt(4.4), beside = tile(-1, 0, 'grassland'), wantBeside = scatterOf(beside, { same: () => false });
    assert.ok(wantBeside.length > 0);
    assert.equal(landOver(b, [tiles[0], beside], { made: 2, bare: t => t === tiles[0] }), wantBeside.length);
    assert.equal(landOver(ctxAt(4.4), [tiles[0]], { made: 2, bare: () => true }), 0);
    // a tile of fields in sight has its plants, and no scatter
    const field = tile(0, 0, 'plains'), use = new Map([['0,0', { list: [{ t: field, kind: 'field', seed: 77 }] }]]);
    const f = ctxAt(4.4);
    assert.equal(landOver(f, [field], { made: 2, use }), 1);
    assert.equal(f.drawn.length, 1);
    assert.ok(f.drawn[0].slice(1).every(Number.isInteger));
    // (its picture is made for the fineness it is shown at: shown coarser, a smaller bitmap — not the finer one kept)
    const f3 = ctxAt(3);
    assert.equal(landOver(f3, [field], { made: 2, use }), 1);
    assert.ok(f.drawn[0][0].width > f3.drawn[0][0].width, `${f.drawn[0][0].width} px wide at 4.4, ${f3.drawn[0][0].width} at 3`);
    // (a field on land the viewer has seen and does not see now, inside the picture: its plants are not laid either —
    // only the scatter of the tile in sight is)
    const old = tile(-1, 0, 'plains', { lv: 2 });
    assert.equal(landOver(ctxAt(4.4), [tiles[0], old], { made: 2, use: new Map([['p', { list: [{ t: old, kind: 'field', seed: 77 }] }]]) }), want.length);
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

test('a worked tile\'s detail never hides the map\'s own picture of it: a mine\'s bank lies under the map\'s mine, drawn again whole and at its place, and a nearer look\'s picture of a yard of logs, a quarry or a mine starts with the map\'s own', () => {
  // (a recorder that also keeps each call with what it was given, objects as such, and draws curves)
  const keeping = (more = {}) => {
    const g = Object.assign(recorder(), more), seen = [];
    for (const [k, v] of Object.entries(g)) {
      if (typeof v !== 'function' || k.startsWith('create') || k === 'getTransform') continue;
      g[k] = (...a) => { seen.push(JSON.stringify([k, ...a.map(x => (x && typeof x === 'object' ? 'object' : x))])); return v(...a); };
    }
    g.bezierCurveTo = (...a) => { seen.push(JSON.stringify(['bezierCurveTo', ...a])); };
    return { g, seen };
  };
  const runAt = (all, part, from = 0) => { for (let i = from; i + part.length <= all.length; i++) if (part.every((s, k) => all[i + k] === s)) return i; return -1; };
  const lastRun = (all, part) => { let at = -1; for (let i = runAt(all, part); i >= 0; i = runAt(all, part, i + 1)) at = i; return at; };
  const curves = seen => seen.reduce((at, s, i) => (s.startsWith('["bezierCurveTo"') ? i : at), -1);
  const had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; Object.assign(this, keeping()); } getContext() { return this.g; } };
  try {
    const t = tile(2, -3, 'hills'), seed = 91, useOf = kind => new Map([['p', { list: [{ t, kind, seed }] }]]);
    const own = paint => { const k = keeping(); paint(k.g, t.x, t.y, seed); return k.seen; };
    const mine = own(paintMine);
    assert.ok(mine.length > 20);
    // the first pass (into a province's bitmap, which has the map's mine on it already): the bank behind the frame,
    // then the map's mine once more, whole and at its place, over the bank
    const first = keeping({ canvas: { width: 4000, height: 3000 }, getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }) });
    landDetail(first.g, [t], { nameAt: () => 'hills', use: useOf('mine') });
    const bank = curves(first.seen);
    assert.ok(bank >= 0, 'a bank');
    assert.ok(runAt(first.seen, mine, bank) > bank, 'the map\'s mine over the bank');
    // the second pass: the tile's own picture at the fineness it is shown at starts with the map's own picture (what
    // a nearer look expects lies on it), and a mine's has the map's mine again over the bank
    const top = () => { const drawn = []; return { drawn, canvas: { width: 1200, height: 800 }, getTransform: () => ({ a: 4.4, b: 0, c: 0, d: 4.4, e: 600 - t.x * 4.4, f: 400 - t.y * 4.4 }), save() {}, restore() {}, setTransform() {}, drawImage: (...a) => drawn.push(a) }; };
    for (const [kind, paint] of [['timber', paintTimber], ['quarry', paintQuarry], ['mine', paintMine]]) {
      const c = top();
      assert.equal(landOver(c, [t], { made: 2, use: useOf(kind) }), 1, kind);
      const { seen } = c.drawn[0][0], its = own(paint);
      assert.equal(runAt(seen, its), 1, `${kind}: the map's own picture first, once the fineness is set`);
      if (kind === 'mine') assert.ok(curves(seen) > 0 && lastRun(seen, its) > curves(seen), 'and the map\'s mine again over the bank');
    }
  } finally {
    if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had;
  }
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

test('a yard is furnished, not stocked: only furniture stands in it, inside the ring of its village, off the gate\'s road', () => {
  // (nothing that is stored, sold or worked with: a village's stores are a record, and none says what lies in its yard)
  // (no box: a water trough was among them, and read as a chest)
  assert.deepEqual(Object.keys(FURNITURE).sort(), ['bench', 'bush', 'rail', 'stump']);
  assert.equal(YARD.length, 4);
  YARD.forEach((list, tier) => {
    for (const [kind, gx, gy] of list) {
      assert.equal(typeof FURNITURE[kind], 'function', kind);
      assert.ok(Math.hypot(gx, gy) < VILLAGE.ring[tier] * 0.92, `tier ${tier}: ${kind} at ${gx},${gy} outside the ring`);
      assert.ok(!(Math.abs(gx) < 0.035 && gy > 0.2), `tier ${tier}: ${kind} on the gate road`);
    }
  });
  // beside an annex: a piece of furniture where one belongs, nothing of the trade itself; none by the quarry, the mine, the school
  for (const [i, it] of Object.entries(ANNEX_YARD)) { assert.equal(typeof FURNITURE[it[0]], 'function', `annex ${i}: ${it[0]}`); assert.ok(Number.isFinite(it[1]) && Number.isFinite(it[2])); }
  assert.deepEqual(Object.keys(ANNEX_YARD).sort(), ['0', '1', '4']);
  let added = 0;
  const K = { P: (gx, gy) => [gx * 300, gy * 200], Q: (gx, gy, a, b, z = 0) => [(gx + (a - b) * 0.5) * 300, (gy + (a + b) * 0.5) * 200 - z * 300], tree() {} };
  for (let i = 0; i < 7; i++) TOWN_DETAIL.annex(i, { g: recorder(), K, u: 300, lw: 1, gx: 0, gy: 0, add: (gy, fn) => { added++; fn(); } });
  assert.equal(added, Object.keys(ANNEX_YARD).length);
  // every piece of furniture draws through the kit and leaves the context as it found it
  for (const [kind, paint] of Object.entries(FURNITURE)) {
    const g = recorder(); let trees = 0;
    paint(g, { ...K, tree: () => { trees++; } }, 300, 1, 0.1, 0.1);
    assert.ok(kind === 'bush' ? trees === 1 : g.calls.includes('fill'), kind);
    assert.equal(g.calls.filter(n => n === 'save').length, g.calls.filter(n => n === 'restore').length, kind);
  }
});

test('a drum that carries no cone has its courses and nothing else: no slit, no door, no roof\'s rows', () => {
  const at = { u: 300, lw: 1, bx: 100, by: 200, rr: 40, ry: 24, top: 80, er: 48, h: 0.4, roof: {} };
  const tower = recorder(), drum = recorder();
  TOWN_DETAIL.tower(tower, { ...at, cone: 0.22 });
  TOWN_DETAIL.tower(drum, { ...at, cone: 0 });
  assert.ok(tower.calls.includes('fillRect') && tower.calls.includes('quadraticCurveTo'), 'a tower has its slit and its door');
  assert.ok(!drum.calls.includes('fillRect') && !drum.calls.includes('quadraticCurveTo'), 'a footing has neither');
  assert.ok(drum.calls.includes('ellipse') && drum.calls.filter(n => n === 'ellipse').length < tower.calls.filter(n => n === 'ellipse').length);
  assert.equal(drum.calls.filter(n => n === 'save').length, drum.calls.filter(n => n === 'restore').length);
});

test('the watchtower, the palisade and the fort are drawn more finely from the geometry their own painter used, and only what they are made of', () => {
  const P = (gx, gy, z = 0) => [gx * 300, gy * 200 - z * 300], Q = (a, b, z = 0) => P((a - b) * 0.5, (a + b) * 0.5, z);
  const of = { tower: { P, legs: [[[0, 0], [2, -200]], [[30, 0], [28, -200]], [[30, 20], [28, -180]], [[0, 20], [2, -180]]], top: 0.78, s: 0.15, r0: 0.2, z0: 0.94, apex: [0, -330] }, palisade: { stakes: [[10, 0, 90, 9], [40, 6, 96, 9], [70, 12, 90, 9]], gate: [100, 20, 140, 28, 100] }, fort: { Q, o: 0.4, h: 0.1 } };
  for (const [kind, o] of Object.entries(of)) {
    const g = recorder(), small = recorder();
    TOWN_DETAIL.structure(kind, g, { u: STRUCTURE_FROM + 100, lw: 2, ...o });
    assert.ok(g.calls.filter(n => n === 'stroke').length >= 6, `${kind}: ${g.calls.filter(n => n === 'stroke').length} strokes`);
    assert.equal(g.calls.filter(n => n === 'save').length, g.calls.filter(n => n === 'restore').length, kind);
    // nothing but strokes, and the studs of a gate's band: no thing is added to a structure
    assert.ok(!g.calls.includes('ellipse') && !g.calls.includes('rect') && !g.calls.includes('fillRect'), kind);
    assert.equal(g.calls.includes('arc'), kind === 'palisade', kind);
    TOWN_DETAIL.structure(kind, small, { u: STRUCTURE_FROM - 1, lw: 1, ...o });
    assert.equal(small.calls.length, 0, `${kind}: nothing on a thing too small for it`);
  }
  // a kind it does not know, a context that cannot draw: nothing, and nothing thrown
  const g = recorder();
  TOWN_DETAIL.structure('cart', g, { u: 300, lw: 2 });
  assert.ok(!g.calls.includes('stroke') && !g.calls.includes('fill'));
  assert.doesNotThrow(() => TOWN_DETAIL.structure('tower', null, { u: 300, lw: 2, ...of.tower }));
});

test('the town\'s detail gives back the context it is lent as it found it — on a village\'s picture, on a keep\'s, and straight on the board at any zoom, where it draws about the thing it is given', () => {
  // (all that a canvas keeps between calls: the transform, the saves, the clips, alpha, compositing, the dash, the
  // line's ends and joins, the styles. The context is lent as a caller lends it, saved once: a save too few gives back
  // the caller's own earlier state. And each of the detail's painters is checked as the village painter calls it,
  // between two strokes of the village's own: it gives back all but the paint and the line's width — and those it
  // leaves change nothing drawn after it: the picture is the same, mark for mark, with each of its painters sealed in a
  // save and a restore of its own)
  const both = (detail, paint, what, m = [1, 0, 0, 1, 0.5, 0.25]) => {
    setVillageDetail(checked(detail, what));
    const drawn = given(lent(m), paint, what);
    setVillageDetail(sealed(detail));
    const shut = given(lent(m), paint, `${what}, sealed`).map(markKey), keys = drawn.map(markKey), at = keys.findIndex((k, i) => k !== shut[i]);
    assert.ok(keys.length === shut.length && at < 0, `${what}: what a painter of the detail leaves changes what is drawn after it (mark ${at} of ${keys.length})`);
    return drawn;
  };
  try {
    for (const [detail, nations] of [[TOWN_DETAIL, [0, 1, 2, 3, 4, 5]], [TOWN_DETAIL_PLAIN, [1]]]) {
      for (const u of [150, 400]) for (let tier = 0; tier < 4; tier++) for (const faction of nations) for (const walls of [false, true]) {
        const drawn = both(detail, g => paintVillage(g, 300, 300, u, { tier, faction, variant: (tier + faction) % 2, walls, look: (tier + faction) % 4, annex: [1, 1, 1, 1, 1, 1] }), `a village ${u} px wide, of size ${tier}, of nation ${faction}${walls ? ', walled' : ''}`);
        assert.ok(drawn.length > 20);
      }
      for (const u of [150, 400]) for (const faction of [null, ...nations]) both(detail, g => paintFortress(g, 300, 300, u, { faction, mine: faction === 1, look: (faction ?? 0) % 3 }), `a keep ${u} px wide, of nation ${faction}`);
    }
    // the watchtower, the palisade, the fort and the vault, painted straight onto the board: at a zoom that is none,
    // and at one where the detail is given device px (living/detail/town.mjs onDevice). Whatever is drawn lies about
    // the thing's place: within its own painter's reach of it, in shares of `u`
    for (const k of [1, 4.4]) for (const [name, paint] of [['watchtower', paintTowerArt], ['palisade', paintPalisadeArt], ['fort', paintFortArt], ['vault', paintVaultArt]]) for (let faction = 0; faction < 6; faction++) {
      const drawn = both(TOWN_DETAIL, g => paint(g, 1000, 800, 41.8, { faction }), `the ${name} at a zoom of ${k}, of nation ${faction}`, [k, 0, 0, k, 600 - 1000 * k, 400 - 800 * k]);
      const [x0, y0, x1, y1] = reachOf(drawn).map((v, i) => (v - (i % 2 ? 400 : 600)) / (k * 41.8));
      assert.ok(x0 > -1 && y0 > -1.3 && x1 < 1 && y1 < 0.6, `the ${name} at ${k}: reaches ${[x0, y0, x1, y1].map(n => n.toFixed(2))} of u about its place`);
    }
  } finally { setVillageDetail(null); }
});

test('what the town\'s detail hands the village painter to draw later is checked as it is drawn: a yard\'s furniture that leaves the alpha or the line\'s ends changed is seen, and sealed it changes nothing after it', () => {
  // (a yard's bench, rail, stump and bush: the detail's `village` and `annex` add them — `add(gy, fn)` —, and the village
  // painter draws them after the detail's painter has returned, in depth order with the houses. They were not checked
  // one by one as the painters are: a bench that left the alpha halved passed. The AI check of unit 3b, its second)
  const leaving = (set) => ({ ...TOWN_DETAIL, village: (o) => TOWN_DETAIL.village({ ...o, add: (gy, fn) => o.add(gy, () => { fn(); set(o.g); }) }) });
  const paint = g => paintVillage(g, 300, 300, 150, { tier: 1, faction: 0 });
  try {
    for (const [what, set] of [['alpha', g => { g.globalAlpha *= 0.5; }], ['line ends', g => { g.lineCap = 'butt'; }]]) {
      setVillageDetail(checked(leaving(set), `a yard that leaves its ${what}`));
      assert.throws(() => given(lent(), paint, what), new RegExp(`a yard that leaves its ${what}\\.village, a thing it adds: the context is not given back`));
      setVillageDetail(sealed(TOWN_DETAIL));
      const plain = given(lent(), paint, 'sealed').map(markKey);
      setVillageDetail(sealed(leaving(set)));
      assert.deepEqual(given(lent(), paint, `sealed, ${what}`).map(markKey), plain, `${what}: sealed, what a yard's thing leaves outlives it`);
    }
  } finally { setVillageDetail(null); }
});

test('the board\'s watchtower keeps its stones as the board zooms: they are chosen by where it stands, not by its size on screen', () => {
  // (the joints between the blocks of its footing, in world px. A stream started from the footing's place in device
  // px gave the tower other joints at every step of the zoom: the AI check of unit 3b)
  setVillageDetail(TOWN_DETAIL);
  try {
    const joints = k => given(lent([k, 0, 0, k, 600 - 1000 * k, 400 - 800 * k]), g => paintTowerArt(g, 1000, 800, 41.8, { faction: 0 }), `the watchtower at ${k}`)
      .filter(m => m.how === 'stroke' && m.style === 'rgba(70,58,36,.15)')
      .map(m => m.box.map((v, i) => (v - (i % 2 ? 400 : 600)) / k));
    const near = joints(3.1);
    assert.ok(near.length >= 3, `${near.length} joints`);
    for (const k of [4.4, 6.6]) {
      const at = joints(k);
      assert.equal(at.length, near.length, `at ${k}`);
      at.forEach((box, i) => box.forEach((v, j) => assert.ok(Math.abs(v - near[i][j]) < 1e-6, `at ${k}: joint ${i} moved`)));
    }
  } finally { setVillageDetail(null); }
});

test('a village\'s towers keep their stones as the map makes its picture larger (216, 280, 340 and 420 px of u): a smaller picture\'s joints are where a larger one has them, chosen by where each tower stands, not by the picture\'s px', () => {
  // (the map makes a village's picture afresh at each step of its size — map/village.mjs villageSprite, the middle of
  // its ground at the box's left and top. A stream started from a tower's place in the picture's px gave a walled
  // town's towers other joints at every step: the AI check of unit 3b, its second. Joints in units of `u` about the
  // ground's middle: a tower drawn finely enough for them at a step is drawn so at every larger step, with the same)
  setVillageDetail(TOWN_DETAIL);
  try {
    for (let tier = 1; tier < 4; tier++) for (let faction = 0; faction < 6; faction++) {
      const joints = u => {
        const x = VILLAGE.box.left * u, y = VILLAGE.box.top * u;
        return given(lent(), g => paintVillage(g, x, y, u, { tier, faction, walls: true }), `a village of size ${tier}, of nation ${faction}, at ${u}`)
          .filter(m => m.how === 'stroke' && m.style === 'rgba(70,58,36,.15)')
          .map(m => m.box.map((v, i) => (v - (i % 2 ? y : x)) / u));
      };
      const steps = [216, 280, 340, 420].map(joints);
      assert.ok(steps[3].length >= 4, `size ${tier}, nation ${faction}: ${steps[3].length} joints`);
      for (let i = 1; i < steps.length; i++) for (const box of steps[i - 1]) {
        assert.ok(steps[i].some(b => b.every((v, j) => Math.abs(v - box[j]) < 1e-9)), `size ${tier}, nation ${faction}: a joint at the step ${i} is not at the step ${i + 1}`);
      }
    }
  } finally { setVillageDetail(null); }
});

test('a thing\'s picture gives back the context it is drawn through, moves with its place, and is drawn no stronger than it is lent', () => {
  for (const kind of KINDS) for (let v = 0; v < VARIANTS; v++) {
    const here = given(lent([3, 0, 0, 3, 7, 9]), g => paintThing(g, kind, v, 0, 0), `${kind} ${v}`);
    const there = given(lent([3, 0, 0, 3, 7, 9]), g => paintThing(g, kind, v, 13, -7), `${kind} ${v}, moved`);
    assert.equal(there.length, here.length, `${kind} ${v}`);
    there.forEach((m, i) => m.box.forEach((n, j) => assert.ok(Math.abs(n - here[i].box[j] - (j % 2 ? -21 : 39)) < 1e-6, `${kind} ${v}: a part of it does not move with it`)));
    assert.ok(here.every(m => m.alpha <= 0.9 + 1e-12), `${kind} ${v}: a part of it drawn stronger than the context was lent`);
  }
});

test('the first pass gives back the context it is lent: the mottle and the grain blended over the land under its clip, each copy laid under no transform at whole pixels, and what lies on land out of sight laid fainter', async () => {
  // (a module of its own: the mottle and the grain are made once, by the first pass that asks — here, with canvases
  // whose pixels can be set — and are kept)
  const own = await import('../../permutation-server/web/frontier/living/detail/ground.mjs?lent');
  const { Spare } = spareCanvases(), had = { OffscreenCanvas: globalThis.OffscreenCanvas, DOMMatrix: globalThis.DOMMatrix };
  globalThis.OffscreenCanvas = Spare;
  // (a matrix as a page has one: the grain is laid a pixel of its own to a pixel of the bitmap)
  globalThis.DOMMatrix = class { constructor() { Object.assign(this, { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }); } scale(k) { return Object.assign(new DOMMatrix(), { a: this.a * k, d: this.d * k }); } };
  own.setPatchHaze(true);
  try {
    const all = (lv) => [tile(0, 0, 'grassland', { lv }), tile(1, 0, 'plains', { lv }), tile(2, 0, 'hills', { lv }), tile(0, 1, 'grassland', { lv }), tile(1, 1, 'plains', { lv }), tile(2, 1, 'hills', { lv }), tile(3, 0, 'grassland', { lv })];
    const useOf = tiles => new Map([['p', { list: [{ t: tiles[1], kind: 'field', seed: 5 }, { t: tiles[2], kind: 'mine', seed: 9 }, { t: tiles[5], kind: 'quarry', seed: 4 }, { t: tiles[6], kind: 'timber', seed: 3 }] }]]);
    const nameOf = tiles => (q, r) => tiles.find(t => t.q === q && t.r === r)?.name ?? 'grassland';
    for (const res of [1, 2, 3.1]) {
      const m = [res, 0, 0, res, 0, 0], tiles = all(3);
      const drawn = given(lent(m), g => own.landDetail(g, tiles, { use: useOf(tiles), nameAt: nameOf(tiles), muted: () => false }), `the first pass at ${res}`);
      // the mottle (and, on a bitmap finer than the world, the grain): blended over the land, under the land's clip, at
      // their own strength, the grain a pixel of its own to a pixel of the bitmap
      const blends = drawn.filter(d => d.style?.kind === 'pattern');
      assert.deepEqual(blends.map(d => [d.comp, d.alpha, d.clips.length]), [['overlay', MOTTLE.alpha, 1], ...(res >= 1.5 ? [['soft-light', GRAIN.alpha, 1]] : [])], `${res}`);
      if (res >= 1.5) assert.ok(Math.abs(blends[1].style.matrix.a - 1 / res) < 1e-12);
      // the copies of the things: at whole pixels, the context's own transform set aside
      const copies = drawn.filter(d => d.how === 'drawImage');
      assert.ok(copies.length > (res >= 1.5 ? 100 : 0), `${res}: ${copies.length} copies`);
      for (const c of copies) { assert.deepEqual(c.m, [1, 0, 0, 1, 0, 0]); assert.ok(c.at.slice(0, 2).every(Number.isInteger)); }
      // everything over the tiles given, none of it far off
      const [x0, y0, x1, y1] = reachOf(drawn).map((v, i) => v / res);
      assert.ok(x0 >= Math.min(...tiles.map(t => t.x)) - RADIUS * 1.5 && x1 <= Math.max(...tiles.map(t => t.x)) + RADIUS * 1.5 && y0 >= Math.min(...tiles.map(t => t.y)) - RADIUS * 1.5 && y1 <= Math.max(...tiles.map(t => t.y)) + RADIUS * 1.5, `${res}: reaches ${[x0, y0, x1, y1].map(n => n.toFixed(0))}`);
    }
    // land out of sight: the copies and the patches' hazes at 0.45, what lies on a worked tile at 0.55 (the fields'
    // plants are fainter in their own colours: strokes of a gradient)
    const out = all(2), m = [2, 0, 0, 2, 0, 0];
    const quiet = given(lent(m), g => own.landDetail(g, out, { use: useOf(out), nameAt: nameOf(out), muted: () => true }), 'the first pass on land out of sight')
      .filter(d => d.comp === 'source-over' && !(d.how === 'stroke' && d.style?.kind === 'linear'));
    assert.ok(quiet.filter(d => d.how === 'drawImage').length > 100 && quiet.some(d => d.how === 'fill' && d.style?.kind === 'radial'), 'copies and hazes');
    for (const d of quiet) assert.ok(d.alpha <= 0.55 + 1e-12, `a ${d.how} at ${d.alpha} on land out of sight`);
  } finally {
    own.setPatchHaze(false);
    for (const [k, v] of Object.entries(had)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v;
  }
});

test('the second pass gives back the context it is lent, and lays the copies and the tiles\' own pictures under no transform at whole pixels', () => {
  const { Spare } = spareCanvases(), had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = Spare;
  try {
    const tiles = [tile(0, 0, 'grassland'), tile(1, 0, 'plains'), tile(2, 0, 'hills'), tile(0, 1, 'grassland', { lv: 2 }), tile(3, 0, 'grassland')];
    const use = new Map([['p', { list: [{ t: tiles[1], kind: 'field', seed: 5 }, { t: tiles[2], kind: 'mine', seed: 9 }, { t: tiles[4], kind: 'timber', seed: 3 }] }]]);
    for (const res of [3.3, 4.9]) {
      const drawn = given(lent([res, 0, 0, res, 600 - 400 * res, 400 - 240 * res]), g => landOver(g, tiles, { made: 1, use, nameAt: () => 'grassland' }), `the second pass at ${res}`);
      assert.ok(drawn.length > 50 && drawn.every(d => d.how === 'drawImage'), `${res}: ${drawn.length}`);
      for (const d of drawn) { assert.deepEqual(d.m, [1, 0, 0, 1, 0, 0]); assert.ok(d.at.slice(0, 2).every(Number.isInteger)); }
      assert.equal(drawn.filter(d => !d.part).length, 3, 'the three worked tiles\' own pictures, whole');
    }
  } finally {
    if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had;
  }
});

test('a sheet of pictures: each in its own cell, under that cell\'s clip; in shade, the dark laid over what is drawn and nothing else. A sprite\'s marks are painted out inside its face, and round a site\'s ground', async () => {
  // (a module of its own: its sheets are made here, not found kept from another test's canvases)
  const { sheetFor, landCalm } = await import('../../permutation-server/web/frontier/living/detail/ground.mjs?sheet');
  const { Spare, canvases } = spareCanvases(), had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = Spare;
  try {
    const lit = sheetFor(2.71, 0), cells = new Set();
    for (const d of lit.cv.ctx.marks) {
      assert.equal(d.clips.length, 1, 'one clip: its cell\'s');
      const [cx0, cy0, cx1, cy1] = d.clips[0].box, [x0, y0, x1, y1] = d.box;
      assert.ok(x0 >= cx0 - 1e-6 && y0 >= cy0 - 1e-6 && x1 <= cx1 + 1e-6 && y1 <= cy1 + 1e-6, 'inside its cell');
      cells.add(`${cx0} ${cy0}`);
    }
    KINDS.forEach((kind, k) => { const row = lit.rows[k]; for (let v = 0; v < VARIANTS; v++) assert.ok(cells.has(`${v * row.w} ${row.y}`), `${kind} ${v} drawn in its cell`); });
    assert.equal(cells.size, KINDS.length * VARIANTS);
    for (const level of [1, 2]) {
      const dark = sheetFor(2.71, level).cv.ctx.marks;
      assert.deepEqual(dark.map(d => [d.how, d.comp]), [['drawImage', 'source-over'], ['fillRect', 'source-atop']], `shade ${level}`);
      assert.equal(dark[0].img, lit.cv);
      assert.deepEqual(dark[1].box, [0, 0, lit.cv.width, lit.cv.height]);
    }
    // the sprite's face reduced inside the face (from the face's own colours), then laid back inside it: round the
    // cleared ground of a site, a ring
    for (const hole of [0, 0.4]) {
      const img = { width: 176, height: 152 }, from = canvases.length;
      assert.ok(landCalm(img, { w: 176, h: 152, cx: 88, cy: 60, k: 1.6, land: 'grassland' }, hole));
      const [cv, small] = canvases.slice(from);
      assert.deepEqual(small.ctx.marks.map(d => [d.img === img, d.clips.map(c => c.rule)]), [[true, ['nonzero']]]);
      assert.deepEqual(cv.ctx.marks.map(d => [d.img === img ? 'sprite' : d.img === small ? 'reduced' : '?', d.clips.map(c => c.rule)]), [['sprite', []], ['reduced', [hole > 0 ? 'evenodd' : 'nonzero']]], `hole ${hole}`);
    }
  } finally {
    if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had;
  }
});

test('a stall\'s counter is bare: its posts and planks are drawn, nothing is laid out on it', () => {
  const g = recorder();
  TOWN_DETAIL.stall(g, { u: 300, lw: 1, sx: 100, sy: 100, w: 21, h: 25 });
  assert.ok(g.calls.includes('stroke'));
  assert.ok(!g.calls.includes('ellipse') && !g.calls.includes('arc'), 'no baskets');
  const small = recorder();
  TOWN_DETAIL.stall(small, { u: 60, lw: 1, sx: 100, sy: 100, w: 4, h: 5 });
  assert.equal(small.calls.length, 0);
});

test('the detail names only what the village painter draws, and draws nothing where a thing is too small', () => {
  // (`begin`, `end`, `shape`, `forms`, `gate`: the nations' ways of building — held in web-frontier-living-styles.test.mjs)
  assert.deepEqual(Object.keys(TOWN_DETAIL).sort(), ['annex', 'begin', 'end', 'field', 'forms', 'gate', 'ground', 'hay', 'house', 'keep', 'ring', 'shape', 'stall', 'structure', 'tower', 'tree', 'village', 'well']);
  // a recorder that fails the test if anything is drawn (asking the context how it is scaled draws nothing: a painter
  // asks, to know a thing's size on screen where it is painted straight onto the board)
  const quiet = new Proxy({}, { get: (t, k) => (k === 'save' || k === 'restore' ? () => {} : k === 'getTransform' ? () => undefined : () => { throw new Error(`drew ${String(k)}`); }) });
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
