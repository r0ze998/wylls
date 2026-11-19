// The living map's flora (permutation-server/web/frontier/living/detail/flora.mjs): more kinds of tree, bush and rock,
// which of them a wood is made of, and what stands on open land and at a shore.
// The rules held here: nothing of it stands for a record (it keeps off every tile that carries a picture of one, and
// is no thing somebody made); the terrain stays readable (a wood keeps its trees' places and classes, open land has
// three things at most); a host's place and an army's way stay free; and everything is the same every time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLATTEN, RADIUS } from '../../permutation-server/web/map.mjs';
import { FLORA, FLORA_KINDS, FLORA_SIG, FLORA_VARIANTS, OPEN, PARK_PACE, PARK_TREES, SHORE, STANDS, TREES, TREE_OVER, WOOD_FRONT, WOOD_RIM, floraGround, landStanding, paintFlora, standAt, woodKinds } from '../../permutation-server/web/frontier/living/detail/flora.mjs';
import { SCATTER, PATCH_CELL, PATCH_CORE, PATCH_FADE, PATCH_MIDDLE, SWARD_CLUMP, patchAt, scatterOf, slowAt } from '../../permutation-server/web/frontier/living/detail/ground.mjs';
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
    bezierCurveTo: log('bezierCurveTo', (ax, ay, bx, by, x, y) => { reach(ax, ay); reach(bx, by); reach(x, y); }),
    arc: log('arc', (x, y, r) => reach(x, y, r, r)),
    ellipse: log('ellipse', (x, y, rx, ry, rot = 0) => reach(x, y, Math.hypot(rx * Math.cos(rot), ry * Math.sin(rot)), Math.hypot(rx * Math.sin(rot), ry * Math.cos(rot)))),
    fillRect: log('fillRect', (x, y, w, h) => { path = []; reach(x, y); reach(x + w, y + h); commit(0); path = []; }),
    fill: log('fill', () => commit(0)),
    stroke: log('stroke', () => commit((rec.lineWidth / 2) * Math.max(Math.abs(m[0]), Math.abs(m[1])))),
    createRadialGradient: () => stops, createLinearGradient: () => stops,
  });
  return rec;
}

const CONIFERS = new Set(['fir', 'spruce', 'pine']);
const CROWNS = new Set(['oak', 'beech', 'birch', 'poplar', 'willow', 'elm', 'thorn']);

test('the kinds: none is a thing somebody made, each has four pictures that are the same every time and stay inside their box', () => {
  // (the list itself: a kind is added on purpose. No stump, no stack, no post, no standing stone, no ruin — and, since
  // the fourth independent check of the photographs, no dead tree (a blasted landmark: an event no record holds) and
  // no flat-crowned tree of a savanna)
  assert.deepEqual([...FLORA], ['spruce', 'pine', 'oak', 'beech', 'birch', 'poplar', 'willow', 'elm', 'thorn', 'sapling', 'juniper', 'thicket', 'gorse', 'scrub', 'crag', 'sandcrag', 'boulder', 'reeds']);
  for (const gone of ['snag', 'umbrella', 'stump', 'stack', 'post', 'menhir', 'ruin']) assert.ok(!FLORA.includes(gone), gone);
  assert.deepEqual([...TREES], ['spruce', 'pine', 'oak', 'beech', 'birch', 'poplar', 'willow', 'elm', 'thorn']);
  for (const kind of TREES) assert.ok(FLORA.includes(kind));
  // no tree stands taller than the map's own fir may (half as tall again, a spruce stood over a town's tower); a rock
  // is low and wide: nothing upright, nothing squared
  for (const kind of TREES) for (let v = 0; v < FLORA_VARIANTS; v++) { const g = recorder(); paintFlora(g, 0, 0, 100, { kind, variant: v }); assert.ok(-g.box[1] / 100 <= 0.86, `${kind} ${v}: ${(-g.box[1] / 100).toFixed(2)} tall`); }
  for (const kind of ['crag', 'sandcrag', 'boulder']) for (let v = 0; v < FLORA_VARIANTS; v++) {
    const g = recorder(); paintFlora(g, 0, 0, 100, { kind, variant: v });
    assert.ok(-g.box[1] / 100 <= 0.3, `${kind} ${v}: ${(-g.box[1] / 100).toFixed(2)} tall`);
    assert.ok(g.box[2] - g.box[0] > -g.box[1] * 1.6, `${kind} ${v}: wider than it is tall`);
  }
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
    // (by how far it reaches and by how many strokes it is made of: a stone and a lesser one beside it are two pictures though one shadow holds both)
    const pic = v => { const g = recorder(); paintFlora(g, 0, 0, 120, { kind, variant: v }); return JSON.stringify([g.box, g.calls.length]); };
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
  // (the relief's own round crown is in no stand: three checks in a row read it as a cabbage)
  assert.ok(!STANDS.some(s => s.leaf.some(([kind]) => kind === 'leaf')));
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
  // round a village (the map draws it over the wood): no tree before the village's middle — only its foot showed
  // below the village's picture, a bare trunk; the wood behind it and at its sides stands
  assert.ok(ringed.some(tr => tr.y / FLATTEN > WOOD_FRONT) && ringed.some(tr => tr.y / FLATTEN <= WOOD_FRONT), 'a ring has trees before and behind the middle');
  for (const state of [1, 2, 5]) {
    const held = woodKinds(tile(4, 4, 'forest', { site: 3, state }), ringed, { nameAt: () => 'forest', ring: true });
    assert.equal(held.length, ringed.filter(tr => tr.y / FLATTEN <= WOOD_FRONT).length, `state ${state}: the trees behind and beside stay`);
    for (const tr of held) assert.ok(tr.y / FLATTEN <= WOOD_FRONT + 1e-9, `state ${state}: a tree ${(tr.y / FLATTEN).toFixed(2)} before the middle`);
  }
  // (a site nobody holds has its whole ring of trees: nothing is drawn over them)
  assert.equal(woodKinds(tile(4, 4, 'forest', { site: 3, state: 0 }), ringed, { nameAt: () => 'forest', ring: true }).length, ringed.length);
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
      // one tree at most (two were a grove: another terrain than the treeless tiles round it); no two things of a
      // kind on a tile are one picture
      assert.ok(a.filter(pc => TREES.includes(pc.kind)).length <= 1, `${name} ${q},${r}: ${a.map(pc => pc.kind)}`);
      assert.equal(new Set(a.map(pc => `${pc.kind}|${pc.variant}`)).size, a.length);
      for (let i = 1; i < a.length; i++) assert.ok(a[i].y >= a[i - 1].y, 'back to front');
      for (const pc of a) {
        assert.ok(kinds.has(pc.kind), `${name}: ${pc.kind}`);
        const ux = pc.x, uy = pc.y / FLATTEN, d = Math.hypot(ux, uy), deg = (Math.atan2(uy, ux) * 180) / Math.PI;
        // (a tall tree's foot is moved toward the viewer until its crown ends at the tile's upper edge: a little
        // farther from the middle, still well inside the hex — its lower edges lie 0.9 away that way)
        assert.ok(d >= 0.45 && d <= (low.has(pc.kind) ? 0.72 : 0.8), `${pc.kind} ${d.toFixed(2)} hex radii from the middle`);
        // (the lanes run from the middle to the edges' middles: at 0°, ±60°, ±120°, 180°)
        const lane = Math.min(...[0, 60, 120, 180, -60, -120, -180].map(l => Math.abs(deg - l)));
        assert.ok(lane >= 15, `${lane.toFixed(0)}° off a lane`);
        // (a tall thing stands toward one of the two lower corners at the tile's sides — 30° and 150°, a little off
        // either way — and nowhere else: well to the side of a host in the middle, and low enough on its tile that
        // its crown ends under the tile's own upper edges, where a border's line may run)
        if (!low.has(pc.kind)) {
          // (a tree stands in company — in a stretch of country at least as wooded as the average —, never alone
          // on bare land: a lone tree on an open hill was a landmark)
          assert.ok(slowAt(t.x, t.y, PARK_PACE, 9, 141) >= PARK_TREES, `${pc.kind} on bare country (${name} ${q},${r})`);
          counts.trees = (counts.trees ?? 0) + 1;
          assert.ok(Math.min(Math.abs(deg - 30), Math.abs(deg - 150)) <= 16, `${pc.kind} at ${deg.toFixed(0)}°`);
          // the top of its picture (the kind's box at its size: a picture stands upright, so in hex radii on screen)
          // against the tile's upper edge at the tree's own x — the edges run from the top corner (0, −1) to the
          // upper side corners (±√3/2, −½) on the board, flattened on screen
          const top = uy * FLATTEN - FLORA_KINDS[pc.kind].box.top * pc.s, edge = -FLATTEN * (1 - (Math.abs(ux) / (Math.sqrt(3) / 2)) * 0.5);
          assert.ok(top >= edge - TREE_OVER - 1e-9, `${pc.kind}'s picture ${(edge - top).toFixed(2)} hex radii over its tile's upper edge`);
        }
        assert.ok(pc.s > 0.6 && pc.s < 1.3);
      }
    }
  }
  // no two tiles side by side begin with one picture of a kind (three of the four pictures by the tile's own number
  // of three, the fourth now and then): of neighbours that carry the same kind first, few are one picture
  let pairs = 0, twins = 0;
  for (let q = -12; q < 12; q++) for (let r = -12; r < 12; r++) {
    const a = landStanding(tile(q, r, 'hills'), env)?.[0], b = landStanding(tile(q + 1, r, 'hills'), env)?.[0];
    if (!a || !b || a.kind !== b.kind) continue;
    pairs++; if (a.variant === b.variant) twins++;
  }
  assert.ok(pairs > 20 && twins / pairs < 0.12, `${twins} of ${pairs} neighbours with one kind are one picture`);
  assert.ok(counts.with > counts.tiles * 0.15 && counts.with < counts.tiles * 0.7, `${counts.with} of ${counts.tiles} tiles carry something`);
  assert.ok(counts.trees > counts.tiles * 0.05, `${counts.trees} trees on ${counts.tiles} tiles: the wooded stretches have theirs`);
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
  // beside a site (another's village, a ring of stones nobody holds): no corner next to that edge is used either
  let beside = 0;
  for (let q = 0; q < 60; q++) {
    const t = tile(q, 13, 'grassland'), a = landStanding(t, { ...env, tileAt: (qq, rr) => (qq === t.q + 1 && rr === t.r ? { site: 4, state: 0 } : null) });
    for (const pc of a ?? []) { beside++; assert.ok(!(pc.x > 0.3 && Math.abs(pc.y) < 0.5), `nothing toward the site (${pc.x.toFixed(2)}, ${pc.y.toFixed(2)})`); }
  }
  assert.ok(beside > 5, 'the rest of such a tile is used');
  // a meadow's tree at a corner by the water is often a willow; no willow stands away from water
  let wet = 0, dry = 0;
  for (let q = 0; q < 200; q++) {
    // (the water lies beyond the two edges to the right: the corners next to them are the top's, at −90°, and the two on the right, at −30° and 30°)
    for (const pc of landStanding(tile(q, 15, 'grassland'), { ...env, nameAt: (qq) => (qq > q ? 'water' : 'grassland') }) ?? []) if (pc.kind === 'willow') { wet++; const deg = (Math.atan2(pc.y / FLATTEN, pc.x) * 180) / Math.PI; assert.ok(deg > -115 && deg < 55, `a willow at ${deg.toFixed(0)}°: at a corner by the water`); }
    for (const pc of landStanding(tile(q, 17, 'grassland'), env) ?? []) if (pc.kind === 'willow') dry++;
  }
  assert.ok(wet >= 3, `${wet} willows by the water`);
  assert.equal(dry, 0);
});

test('a shore: reeds are strung along an edge of water toward land, in the shallows, and stand nowhere on open water', () => {
  assert.ok(SHORE.chance > 0 && SHORE.inside[0] < SHORE.inside[1] && SHORE.inside[1] <= 0.24 && SHORE.step > 0.1 && SHORE.gap < 0.5);
  let stands = 0, shores = 0;
  for (let q = 0; q < 40; q++) for (let r = 0; r < 6; r++) {
    const t = tile(q, r, 'water');
    assert.equal(landStanding(t, { nameAt: () => 'water' }), null, 'open water');
    const a = landStanding(t, { nameAt: (qq) => (qq > t.q ? 'grassland' : 'water') });
    assert.deepEqual(landStanding(tile(q, r, 'water'), { nameAt: (qq) => (qq > q ? 'grassland' : 'water') }), a, 'the same every time');
    if (a) shores++;
    for (const pc of a ?? []) {
      stands++;
      assert.equal(pc.kind, 'reeds');
      const ux = pc.x, uy = pc.y / FLATTEN, off = Math.min(...OPEN_WAYS.map(([ax, ay]) => 0.866 - (ux * ax + uy * ay)));
      assert.ok(off > SHORE.inside[0] - 0.02 && off < SHORE.inside[1] + 0.06, `${off.toFixed(2)} hex radii inside the edge toward the land`);
      assert.ok(Math.hypot(ux, uy) < 0.98, 'inside its own hex');
      // (small stands: a fringe, not a token)
      assert.ok(pc.s <= 0.86, `a stand ${pc.s.toFixed(2)} of full size`);
    }
  }
  assert.ok(shores > 40, `${shores} of 240 tiles of shore carry reeds`);
  assert.ok(stands / shores >= 3, `${(stands / shores).toFixed(1)} stands a shore: a fringe`);
  // beside a village (a site's tile to the right): no reeds at the edge toward it — its fields reach onto the water's
  // tile there —, and at the two edges next to that one only on the half that lies away from the village; the three
  // edges away from it keep theirs
  // (the six ways out of a hex in the order the map names its edges: north-west, west, south-west, south-east, east,
  // north-east; which edge a stand belongs to: the one it is nearest; where along that edge: toward the next way round)
  const SIX = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]].map(([dq, dr]) => { const x = Math.sqrt(3) * (dq + dr / 2), y = 1.5 * dr, d = Math.hypot(x, y); return [x / d, y / d]; });
  // (the village lies to the east: edge 4; the edges on either side of it are 3 and 5. A stand at the village's end
  // of edge 3 or 5 lies as near edge 4 as its own, and is "at edge 4" here: it is beside the village either way)
  const beside = pc => {
    const p = [pc.x, pc.y / FLATTEN], e = SIX.map((a, i) => [p[0] * a[0] + p[1] * a[1], i]).sort((x, y) => y[0] - x[0])[0][1];
    if (e === 4) return true;
    if (e !== 3 && e !== 5) return false;
    const t = [-SIX[e][1], SIX[e][0]], along = p[0] * t[0] + p[1] * t[1], side = t[0] * SIX[4][0] + t[1] * SIX[4][1];
    return along * side > -SHORE.off + 1e-9;
  };
  const nearEdge = pc => { const p = [pc.x, pc.y / FLATTEN]; return SIX.map((a, i) => [p[0] * a[0] + p[1] * a[1], i]).sort((x, y) => y[0] - x[0])[0][1]; };
  let away = 0, without = 0, next = 0;
  for (let q = 0; q < 240; q++) {
    const t = tile(q, 21, 'water'), land = { nameAt: () => 'grassland' };
    for (const pc of landStanding(t, { ...land, tileAt: (qq, rr) => (qq === t.q + 1 && rr === t.r ? { site: 2, state: 1 } : null) }) ?? []) {
      assert.ok(!beside(pc), `reeds beside the village (${pc.x.toFixed(2)}, ${pc.y.toFixed(2)})`);
      away++;
      if ([3, 5].includes(nearEdge(pc))) next++;
    }
    // (the same tile with no village beside it has reeds there too: the rule is the village's)
    for (const pc of landStanding(t, land) ?? []) if (beside(pc)) without++;
  }
  assert.ok(away > 30, `${away} stands away from the village`);
  assert.ok(next > 8, `${next} stands on the far halves of the two edges next to the village's (a lake by a village is not bare)`);
  assert.ok(without > 30, `${without} stands beside where no village lies`);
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
    for (const [kind, share, keep, size] of S.patches ?? []) { assert.ok(share > 0.1 && share < 0.8 && keep > 0 && keep <= 1 && size > 0.3 && size < 1.2, `${name}: ${kind}`); }
    if (S.under) assert.ok(S.under.r < S.r && S.under.keep <= 1 && S.under.thin > 0 && S.under.thin < 1, name);
  }
  assert.ok(PATCH_CORE > 0.2 && PATCH_CORE < 0.8 && PATCH_CELL > RADIUS * 2);
  // a patch is a round of its own, not a ridge of a noise: `patchAt` is 0 over most of the country, the same every
  // time, and where it is not 0 the country round it within a hex radius is mostly in the patch too (a trail of
  // clusters along a line, as a noise's ridge gave, would have most of its neighbourhood outside)
  const layerOf = (name, j) => Object.keys(SCATTER).indexOf(name) * 7 + j;
  const [, share, , size] = SCATTER.grassland.patches[0], layer = layerOf('grassland', 0);
  let inside = 0, all = 0, around = 0, cores = 0;
  for (let x = -900; x < 900; x += 9) for (let y = -600; y < 600; y += 7) {
    const v = patchAt(x, y, layer, share, size);
    assert.equal(patchAt(x, y, layer, share, size), v);
    assert.ok(v >= 0 && v <= 1);
    all++; if (v > 0) inside++;
    if (v > 0.7) { cores++; for (const [dx, dy] of [[14, 0], [-14, 0], [0, 10], [0, -10]]) if (patchAt(x + dx, y + dy, layer, share, size) > 0) around++; }
  }
  assert.ok(inside > all * 0.04 && inside < all * 0.4, `${inside} of ${all} places lie in a patch of flowers`);
  assert.ok(cores > 50 && around / (cores * 4) > 0.95, 'a patch\'s middle has the patch all round it');
  // (each kind of patch of each land has its own rounds: two layers are not one pattern)
  let differ = 0;
  for (let x = -900; x < 900; x += 30) for (let y = -600; y < 600; y += 30) if ((patchAt(x, y, layer, share, size) > 0) !== (patchAt(x, y, layerOf('grassland', 1), share, size) > 0)) differ++;
  assert.ok(differ > 100, 'the patches of tall grass lie elsewhere than those of flowers');
  // in a patch of flowers the places carry flowers; out of every patch they do so only as often as the mix says
  let inP = 0, inFl = 0, outP = 0, outFl = 0, sward = 0, things = 0;
  for (let q = -14; q < 14; q++) for (let r = -14; r < 14; r++) for (const it of scatterOf(tile(q, r, 'grassland'))) {
    things++;
    if (it.kind === 'sward') { sward++; continue; }
    const flower = ['daisy', 'buttercup', 'campion', 'bluebell', 'marigold'].includes(it.kind), v = patchAt(it.x, it.y, layer, share, size);
    if (v > PATCH_CORE) { inP++; if (flower) inFl++; } else if (v === 0) { outP++; if (flower) outFl++; }
  }
  assert.ok(inP > 100 && inFl / inP > 0.8, `${inFl} of ${inP} things in the middle of a patch of flowers are flowers`);
  assert.ok(outFl / outP < 0.1, `${outFl} of ${outP} out of it`);
  // tall grass stands loose in its patch (a hex full of it was another terrain) and keeps off a tile's middle, where
  // a host stands; there is tall grass elsewhere
  assert.ok(PATCH_MIDDLE > 0.25 && PATCH_MIDDLE < 0.5);
  let tall = 0;
  for (const land of ['grassland', 'hills']) for (let q = -14; q < 14; q++) for (let r = -14; r < 14; r++) {
    const t = tile(q, r, land), mine = scatterOf(t).filter(it => it.kind === 'tall');
    tall += mine.length;
    assert.ok(mine.length <= 26, `${mine.length} clumps of tall grass on one tile of ${land}`);
    for (const it of mine) assert.ok(Math.hypot(it.x - t.x, (it.y - t.y) / FLATTEN) >= PATCH_MIDDLE * RADIUS - 1e-9, `tall grass on the middle of ${land} ${q},${r}`);
  }
  assert.ok(tall > 200, `${tall} clumps of tall grass in all`);
  // the sward: most of what lies on a meadow, on every tile, and none on water or under a wood
  assert.ok(sward > things * 0.5, `${sward} of ${things}`);
  for (let q = 0; q < 12; q++) assert.ok(scatterOf(tile(q, 3, 'grassland')).filter(it => it.kind === 'sward').length >= 20, 'no tile of meadow is bare of it');
  for (const name of ['water', 'forest', 'mountain']) assert.ok(!scatterOf(tile(2, 2, name)).some(it => it.kind === 'sward' || it.kind === 'straw'), name);
  assert.ok(scatterOf(tile(2, 2, 'plains')).some(it => it.kind === 'straw'));
  // (the sward grows in clumps: a fine noise of its own leaves barer spots)
  assert.ok(SWARD_CLUMP.pace > 1 && SWARD_CLUMP.bare > 0.2 && SWARD_CLUMP.bare < 0.6 && SWARD_CLUMP.thin > 0 && SWARD_CLUMP.thin < 0.5);
  // a patch has no edge on a hex's edge: where the land beyond an edge is another kind, the patch thins toward it —
  // near such an edge (within a third of PATCH_FADE) hardly a place carries the patch, far from every edge as many as before
  assert.ok(PATCH_FADE > 0.3 && PATCH_FADE < 0.9);
  const flowerKinds = ['daisy', 'buttercup', 'campion', 'bluebell', 'marigold'], apothem = (RADIUS * Math.sqrt(3)) / 2;
  let alone = 0, joined = 0, rimAlone = 0, rimJoined = 0;
  for (let q = -10; q < 10; q++) for (let r = -10; r < 10; r++) {
    const t = tile(q, r, 'grassland');
    const count = (same) => { let all = 0, rim = 0; for (const it of scatterOf(t, { same })) { if (!flowerKinds.includes(it.kind) || !(patchAt(it.x, it.y, layer, share, size) > PATCH_CORE)) continue; all++; const d = Math.hypot(it.x - t.x, (it.y - t.y) / FLATTEN); if (d > apothem - PATCH_FADE * RADIUS * 0.3) rim++; } return [all, rim]; };
    const [a0, r0] = count(() => false), [a1, r1] = count(() => true);
    alone += a0; rimAlone += r0; joined += a1; rimJoined += r1;
  }
  assert.ok(joined > 100 && alone < joined * 0.75, `${alone} of ${joined} flowers of a patch are left where the land round the hex is another kind`);
  assert.ok(rimAlone < rimJoined * 0.45, `${rimAlone} of ${rimJoined} at the hex's rim`);
});
