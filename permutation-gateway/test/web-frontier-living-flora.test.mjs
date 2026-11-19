// The living map's flora (permutation-server/web/frontier/living/detail/flora.mjs): more kinds of tree, bush and rock,
// which of them a wood is made of, and what stands on open land and at a shore.
// The rules held here: nothing of it stands for a record (it keeps off every tile that carries a picture of one, and
// is no thing somebody made); the terrain stays readable (a wood keeps its trees' places and classes, open land has
// three things at most); a host's place and an army's way stay free; and everything is the same every time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLATTEN, RADIUS } from '../../permutation-server/web/map.mjs';
import { FLORA, FLORA_KINDS, FLORA_SIG, FLORA_VARIANTS, OPEN, SHORE, STANDS, WOOD_RIM, floraGround, landStanding, paintFlora, standAt, woodKinds } from '../../permutation-server/web/frontier/living/detail/flora.mjs';
import { SCATTER, PATCH_RIM, scatterOf, slowAt } from '../../permutation-server/web/frontier/living/detail/ground.mjs';
import { RELIEF, reliefSprite, setReliefKinds, woodOf } from '../../permutation-server/web/frontier/map/relief.mjs';

const tile = (q, r, name, more = {}) => ({ q, r, x: 300 + q * 76 + r * 38, y: 200 + r * 50, name, lv: 3, v: 1, ...more });
/** The two ways out of a hex toward a neighbour with a greater q (to the right, and up to the right), as unit vectors before the flattening. */
const OPEN_WAYS = [[1, 0], [0.5, -Math.sqrt(3) / 2]];

/** A context that draws nothing, remembers every call by name and how far what was drawn reached (through the moves and scalings it was given). */
function recorder() {
  const stops = { addColorStop() {} };
  const rec = { box: [Infinity, Infinity, -Infinity, -Infinity], calls: [], lineWidth: 1 };
  let m = [1, 1, 0, 0], path = [];
  const stack = [];
  const at = (x, y) => [m[0] * x + m[2], m[1] * y + m[3]];
  const reach = (x, y, hx = 0, hy = 0) => { const [px, py] = at(x, y); path.push([px - hx * Math.abs(m[0]), py - hy * Math.abs(m[1]), px + hx * Math.abs(m[0]), py + hy * Math.abs(m[1])]); };
  const commit = (grow = 0) => { for (const [x0, y0, x1, y1] of path) { rec.box[0] = Math.min(rec.box[0], x0 - grow); rec.box[1] = Math.min(rec.box[1], y0 - grow); rec.box[2] = Math.max(rec.box[2], x1 + grow); rec.box[3] = Math.max(rec.box[3], y1 + grow); } };
  const log = (name, fn) => (...a) => { rec.calls.push(name); return fn?.(...a); };
  Object.assign(rec, {
    save: log('save', () => { stack.push([...m]); }), restore: log('restore', () => { m = stack.pop() ?? m; }),
    translate: log('translate', (x, y) => { m = [m[0], m[1], m[2] + m[0] * x, m[3] + m[1] * y]; }),
    scale: log('scale', (sx, sy) => { m = [m[0] * sx, m[1] * sy, m[2], m[3]]; }),
    rotate: log('rotate'),
    beginPath: log('beginPath', () => { path = []; }), closePath: log('closePath'),
    moveTo: log('moveTo', (x, y) => reach(x, y)), lineTo: log('lineTo', (x, y) => reach(x, y)),
    quadraticCurveTo: log('quadraticCurveTo', (cx, cy, x, y) => { reach(cx, cy); reach(x, y); }),
    arc: log('arc', (x, y, r) => reach(x, y, r, r)),
    ellipse: log('ellipse', (x, y, rx, ry, rot = 0) => reach(x, y, Math.hypot(rx * Math.cos(rot), ry * Math.sin(rot)), Math.hypot(rx * Math.sin(rot), ry * Math.cos(rot)))),
    fillRect: log('fillRect', (x, y, w, h) => { path = []; reach(x, y); reach(x + w, y + h); commit(0); path = []; }),
    fill: log('fill', () => commit(0)),
    stroke: log('stroke', () => commit((rec.lineWidth / 2) * Math.max(Math.abs(m[0]), Math.abs(m[1])))),
    createRadialGradient: () => stops, createLinearGradient: () => stops,
  });
  return rec;
}

const CONIFERS = new Set(['fir', 'spruce', 'pine', 'juniper', 'snag']);
const CROWNS = new Set(['leaf', 'oak', 'beech', 'birch', 'poplar', 'willow', 'thorn']);

test('the kinds: none is a thing somebody made, each has four pictures that are the same every time and stay inside their box', () => {
  // (the list itself: a kind is added on purpose. No stump, no stack, no post, no standing stone, no ruin)
  assert.deepEqual([...FLORA], ['spruce', 'juniper', 'pine', 'oak', 'beech', 'birch', 'poplar', 'willow', 'thorn', 'umbrella', 'sapling', 'snag', 'thicket', 'gorse', 'scrub', 'crag', 'sandcrag', 'boulder', 'reeds']);
  assert.equal(FLORA_VARIANTS, 4);
  assert.match(FLORA_SIG, /^flora-\d+$/);
  for (const kind of FLORA) {
    const K = FLORA_KINDS[kind];
    assert.equal(typeof K.paint, 'function');
    assert.equal(K.variants, FLORA_VARIANTS);
    for (const side of ['left', 'right', 'top', 'bottom']) assert.ok(K.box[side] > 0, `${kind}: ${side}`);
    for (const u of [180, 60, 20]) for (let v = 0; v < FLORA_VARIANTS; v++) {
      const a = recorder(), b = recorder();
      assert.equal(paintFlora(a, 0, 0, u, { kind, variant: v }), true);
      paintFlora(b, 0, 0, u, { kind, variant: v });
      assert.deepEqual(a.calls, b.calls, `${kind} ${v}: the same picture twice`);
      assert.deepEqual(a.box, b.box);
      assert.equal(a.calls.filter(k => k === 'save').length, a.calls.filter(k => k === 'restore').length, `${kind}: every save restored`);
      const [x0, y0, x1, y1] = a.box.map(n => n / u);
      assert.ok(-x0 <= K.box.left && x1 <= K.box.right && -y0 <= K.box.top && y1 <= K.box.bottom, `${kind} ${v} at ${u}: reaches ${[-x0, -y0, x1, y1].map(n => n.toFixed(3))} of a box ${JSON.stringify(K.box)}`);
    }
    // (the variants are different pictures, and a variant out of range is one of them)
    const pic = v => { const g = recorder(); paintFlora(g, 0, 0, 120, { kind, variant: v }); return JSON.stringify(g.box); };
    assert.ok(new Set([0, 1, 2, 3].map(pic)).size >= 2, `${kind}: its variants differ`);
    assert.equal(pic(5), pic(1));
  }
  assert.equal(paintFlora(recorder(), 0, 0, 100, { kind: 'stump' }), false);
  assert.equal(paintFlora(null, 0, 0, 100, { kind: 'oak' }), false);
});

test('the relief keeps a picture of a kind set from outside as it keeps its own, and none of a kind nobody knows', () => {
  const had = globalThis.OffscreenCanvas;
  const made = [];
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; made.push(this); } getContext() { return (this.g ??= recorder()); } };
  try {
    setReliefKinds(null);
    assert.equal(reliefSprite('oak', 40, 0), null, 'nothing is set by default');
    assert.equal(reliefSprite('stump', 40, 0), null);
    setReliefKinds(FLORA_KINDS);
    const sp = reliefSprite('oak', 40, 1), box = FLORA_KINDS.oak.box;
    assert.ok(sp?.cv, 'a bitmap');
    assert.deepEqual([sp.ox, sp.oy, sp.w, sp.h], [box.left, box.top, box.left + box.right, box.top + box.bottom]);
    assert.equal(reliefSprite('oak', 40, 1), sp, 'kept');
    assert.equal(reliefSprite('oak', 40, 1 + FLORA_VARIANTS), sp, 'a variant out of range is one of the four');
    assert.notEqual(reliefSprite('oak', 40, 2), sp);
    // (the relief's own names stay its own: a fir is the relief's fir, in the relief's box)
    const fir = reliefSprite('fir', 40, 0);
    assert.deepEqual([fir.ox, fir.oy], [RELIEF.tree.left, RELIEF.tree.top]);
    setReliefKinds(null);
    assert.equal(reliefSprite('oak', 40, 1), null, 'and none once the kinds are taken away');
  } finally { setReliefKinds(null); globalThis.OffscreenCanvas = had; }
});

test('a wood: every tree keeps its place and its class, the stand says which kind; it thins toward open land and nowhere else', () => {
  assert.equal(STANDS.length, 6);
  for (const s of STANDS) for (const side of ['fir', 'leaf']) {
    assert.ok(Math.abs(s[side].reduce((a, [, share]) => a + share, 0) - 1) < 1e-9, `${s.name}: the ${side} shares are the whole`);
    for (const [kind] of s[side]) assert.ok((side === 'fir' ? CONIFERS : CROWNS).has(kind), `${s.name}: ${kind} among its ${side}`);
  }
  assert.ok(STANDS.includes(standAt(300, 200)));
  const inWood = () => 'forest';
  for (let q = 0; q < 6; q++) for (let r = 0; r < 5; r++) for (const v of [1, 2, 3]) {
    const t = tile(q, r, 'forest', { v }), trees = woodOf(q, r, v);
    const a = woodKinds(t, trees, { nameAt: inWood }), b = woodKinds(t, trees, { nameAt: inWood });
    assert.deepEqual(a, b, 'the same wood twice');
    // (deep in a wood: every tree is there, in its place, of its class; nothing is added)
    assert.equal(a.length, trees.length);
    const at = new Map(trees.map(tr => [`${tr.x},${tr.y}`, tr]));
    for (const tr of a) {
      const was = at.get(`${tr.x},${tr.y}`);
      assert.ok(was, 'a tree where the wood has one');
      assert.ok((was.kind === 'fir' ? CONIFERS : CROWNS).has(tr.kind), `${was.kind} → ${tr.kind}`);
      assert.ok(tr.kind === 'fir' || tr.kind === 'leaf' || FLORA.includes(tr.kind));
      assert.ok(Number.isInteger(tr.variant) && tr.variant >= 0 && tr.variant < FLORA_VARIANTS);
      assert.ok(tr.s > was.s * 0.5 && tr.s < was.s * 1.2, 'about its size, or a young one');
    }
    for (let i = 1; i < a.length; i++) assert.ok(a[i].y >= a[i - 1].y, 'back to front');
  }
  // a wood with open land to its right (the two edges that way): fewer trees in the band along them, a thicket or a
  // sapling at the rim, and no tree missing anywhere else
  let kept = 0, all = 0, rim = 0, far = 0;
  const toOpen = (tr) => Math.min(...OPEN_WAYS.map(([ax, ay]) => 0.866 - (tr.x * ax + (tr.y / FLATTEN) * ay)));
  for (let q = 0; q < 12; q++) for (let r = 0; r < 8; r++) {
    const t = tile(q, r, 'forest'), trees = woodOf(q, r, 1), a = woodKinds(t, trees, { nameAt: (qq) => (qq > q ? 'grassland' : 'forest') });
    const at = new Set(trees.map(tr => `${tr.x},${tr.y}`));
    for (const tr of trees) if (toOpen(tr) < WOOD_RIM.band) all++;
    for (const tr of a) { if (at.has(`${tr.x},${tr.y}`)) { if (toOpen(tr) < WOOD_RIM.band) kept++; } else { rim++; assert.ok(['thicket', 'sapling', 'thorn'].includes(tr.kind)); assert.ok(toOpen(tr) < 0.2, `at the rim toward the open land (${toOpen(tr).toFixed(2)} from it)`); } }
    for (const tr of trees) if (toOpen(tr) >= WOOD_RIM.band && !a.some(o => o.x === tr.x && o.y === tr.y)) far++;
  }
  assert.ok(kept < all * 0.85 && kept > all * 0.4, `${kept} of ${all} trees in the band are left`);
  assert.ok(rim > 30, `${rim} things at the rim of 96 woods`);
  assert.equal(far, 0, 'no tree is missing away from the open land');
  // willows and poplars only where a crown stands by water; a wood round a site's clearing gets nothing at its rim
  const dry = woodKinds(tile(2, 2, 'forest', { v: 2 }), woodOf(2, 2, 2), { nameAt: inWood });
  assert.ok(!dry.some(tr => tr.kind === 'willow'));
  let wet = 0;
  for (let q = 0; q < 10; q++) wet += woodKinds(tile(q, 3, 'forest', { v: 2 }), woodOf(q, 3, 2), { nameAt: (qq) => (qq > q ? 'water' : 'forest') }).filter(tr => tr.kind === 'willow' && Math.min(...OPEN_WAYS.map(([ax, ay]) => 0.866 - (tr.x * ax + (tr.y / FLATTEN) * ay))) < 0.42).length;
  assert.ok(wet >= 3, `${wet} willows by the water`);
  const ringed = woodOf(4, 4, 1, { ring: true });
  assert.equal(woodKinds(tile(4, 4, 'forest'), ringed, { nameAt: () => 'grassland', ring: true }).length, ringed.length);
  // what is not a wood's list is given back as it came
  assert.equal(woodKinds(tile(0, 0, 'forest'), null), null);
});

test('open land: something stands on some tiles, three things at most, clear of the middle and of the lanes, and on no tile that carries a record', () => {
  const env = { nameAt: () => 'grassland', paints: () => true, tileAt: () => null };
  const counts = { tiles: 0, with: 0, things: 0 };
  for (const name of Object.keys(OPEN)) {
    const kinds = new Set(OPEN[name].mix.map(m => m[0])), low = new Set(OPEN[name].mix.filter(m => m[2]).map(m => m[0]));
    assert.ok(Math.abs(OPEN[name].mix.reduce((a, m) => a + m[1], 0) - 1) < 1e-9, `${name}: the shares are the whole`);
    for (const kind of kinds) assert.ok(FLORA.includes(kind), kind);
    for (let q = -12; q < 12; q++) for (let r = -12; r < 12; r++) {
      const t = tile(q, r, name), a = landStanding(t, env);
      counts.tiles++;
      assert.deepEqual(landStanding(tile(q, r, name), env), a, 'the same every time');
      if (!a) continue;
      counts.with++; counts.things += a.length;
      assert.ok(a.length >= 1 && a.length <= 3);
      for (let i = 1; i < a.length; i++) assert.ok(a[i].y >= a[i - 1].y, 'back to front');
      for (const pc of a) {
        assert.ok(kinds.has(pc.kind), `${name}: ${pc.kind}`);
        const ux = pc.x, uy = pc.y / FLATTEN, d = Math.hypot(ux, uy), deg = (Math.atan2(uy, ux) * 180) / Math.PI;
        assert.ok(d >= 0.45 && d <= 0.72, `${d.toFixed(2)} hex radii from the middle`);
        // (the lanes run from the middle to the edges' middles: at 0°, ±60°, ±120°, 180°)
        const lane = Math.min(...[0, 60, 120, 180, -60, -120, -180].map(l => Math.abs(deg - l)));
        assert.ok(lane >= 15, `${lane.toFixed(0)}° off a lane`);
        // (a tall thing does not stand before the tile's middle: a host there would be drawn over a tree nearer the eye)
        if (!low.has(pc.kind)) assert.ok(!(deg > 60 && deg < 120), `${pc.kind} at ${deg.toFixed(0)}°`);
        assert.ok(pc.s > 0.6 && pc.s < 1.3);
      }
    }
  }
  assert.ok(counts.with > counts.tiles * 0.15 && counts.with < counts.tiles * 0.7, `${counts.with} of ${counts.tiles} tiles carry something`);
  assert.ok(counts.things / counts.tiles < 1.2, 'open land stays open');
  // where nothing stands: a tile with a record's picture, land not surveyed or its fringe, a wood, a mountain
  for (const more of [{ site: 3 }, { site: 3, state: 1 }, { river: 5 }, { road: true }, { camp: true }, { relic: {} }, { waystone: {} }, { cloud: true }, { lv: 1 }, { lv: 1, fringe: true }, { centre: true, ring: 1 }]) {
    for (let q = 0; q < 30; q++) assert.equal(landStanding(tile(q, 7, 'grassland', more), env), null, JSON.stringify(more));
  }
  for (let q = 0; q < 30; q++) for (const name of ['forest', 'mountain']) assert.equal(landStanding(tile(q, 2, name), env), null);
  // a tile whose land is worked; a tile beside the viewer's own village
  let some = null;
  for (let q = 0; q < 60 && !some; q++) { const t = tile(q, 9, 'grassland'); if (landStanding(t, env)) some = t; }
  assert.ok(some, 'a tile with something on it');
  assert.equal(landStanding(some, { ...env, use: new Map([['p', { list: [{ t: some, kind: 'field' }] }]]) }), null);
  assert.equal(landStanding(some, { ...env, tileAt: (q, r) => (q === some.q + 1 && r === some.r ? { hero: true, state: 1 } : null) }), null);
  // beside land the picture does not paint: no corner next to that edge is used
  for (let q = 0; q < 60; q++) {
    const t = tile(q, 11, 'grassland'), a = landStanding(t, { ...env, paints: (qq, rr) => !(qq === t.q + 1 && rr === t.r) });
    for (const pc of a ?? []) assert.ok(!(pc.x > 0.3 && Math.abs(pc.y) < 0.5), `nothing toward the unpainted side (${pc.x.toFixed(2)}, ${pc.y.toFixed(2)})`);
  }
});

test('a shore: reeds stand in the water at an edge toward land, and nowhere on open water', () => {
  assert.ok(SHORE.chance > 0 && SHORE.inside[0] < SHORE.inside[1]);
  let stands = 0;
  for (let q = 0; q < 40; q++) for (let r = 0; r < 6; r++) {
    const t = tile(q, r, 'water');
    assert.equal(landStanding(t, { nameAt: () => 'water' }), null, 'open water');
    const a = landStanding(t, { nameAt: (qq) => (qq > t.q ? 'grassland' : 'water') });
    for (const pc of a ?? []) {
      stands++;
      assert.equal(pc.kind, 'reeds');
      const ux = pc.x, uy = pc.y / FLATTEN, off = Math.min(...OPEN_WAYS.map(([ax, ay]) => 0.866 - (ux * ax + uy * ay)));
      assert.ok(off > 0.1 && off < SHORE.inside[1] + 0.06, `${off.toFixed(2)} hex radii inside the edge toward the land`);
      assert.ok(Math.hypot(ux, uy) < 0.95, 'inside its own hex');
    }
  }
  assert.ok(stands > 20, `${stands} stands of reeds on 240 tiles of shore`);
});

test('the shadows of what stands on open land are laid on the ground, one a thing, none for reeds', () => {
  const env = { nameAt: () => 'grassland', paints: () => true, tileAt: () => null };
  const tiles = [];
  for (let q = 0; q < 20; q++) tiles.push(tile(q, 0, 'hills'));
  const want = tiles.reduce((n, t) => n + (landStanding(t, env)?.length ?? 0), 0);
  assert.ok(want > 3);
  const g = recorder();
  assert.equal(floraGround(g, tiles, env), want);
  assert.equal(g.calls.filter(k => k === 'fill').length, want);
  const water = tiles.map(t => ({ ...t, name: 'water' })), wet = { nameAt: (q) => (q % 2 ? 'grassland' : 'water') };
  assert.ok(water.some(t => landStanding(t, wet)), 'reeds somewhere');
  assert.equal(floraGround(recorder(), water, wet), 0);
  assert.equal(floraGround(null, tiles, env), 0);
});

test('the land\'s patches and its sward: a stretch of country that is one thing sown thick, and the ground\'s own fine marks under everything', () => {
  for (const [name, S] of Object.entries(SCATTER)) {
    for (const [kind, from, keep, pace] of S.patches ?? []) { assert.ok(from > 0.5 && from < 1 && keep > 0 && keep <= 1 && pace > 0, `${name}: ${kind}`); }
    if (S.under) assert.ok(S.under.r < S.r && S.under.keep <= 1 && S.under.thin > 0 && S.under.thin < 1, name);
  }
  assert.ok(PATCH_RIM > 0 && PATCH_RIM < 0.2);
  // in a patch of flowers the places carry flowers; out of every patch they do so only as often as the mix says
  const [, from, , pace] = SCATTER.grassland.patches[0];
  let inP = 0, inFl = 0, outP = 0, outFl = 0, sward = 0, things = 0;
  for (let q = -10; q < 10; q++) for (let r = -10; r < 10; r++) for (const it of scatterOf(tile(q, r, 'grassland'))) {
    things++;
    if (it.kind === 'sward') { sward++; continue; }
    const flower = ['daisy', 'buttercup', 'campion', 'bluebell', 'marigold'].includes(it.kind), over = slowAt(it.x, it.y, pace, 300, 500) - from;
    if (over > PATCH_RIM) { inP++; if (flower) inFl++; } else if (over < 0) { outP++; if (flower) outFl++; }
  }
  assert.ok(inP > 100 && inFl / inP > 0.9, `${inFl} of ${inP} things in a patch of flowers are flowers`);
  assert.ok(outFl / outP < 0.3, `${outFl} of ${outP} out of it`);
  // the sward: most of what lies on a meadow, on every tile, and none on water or under a wood
  assert.ok(sward > things * 0.5, `${sward} of ${things}`);
  for (let q = 0; q < 12; q++) assert.ok(scatterOf(tile(q, 3, 'grassland')).filter(it => it.kind === 'sward').length >= 20, 'no tile of meadow is bare of it');
  for (const name of ['water', 'forest', 'mountain']) assert.ok(!scatterOf(tile(2, 2, name)).some(it => it.kind === 'sward' || it.kind === 'straw'), name);
  assert.ok(scatterOf(tile(2, 2, 'plains')).some(it => it.kind === 'straw'));
});
