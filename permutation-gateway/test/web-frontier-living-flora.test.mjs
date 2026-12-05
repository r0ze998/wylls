// The living map's flora (permutation-server/web/frontier/living/detail/flora.mjs): more kinds of tree, bush and rock,
// which of them a wood is made of, and what stands on open land and at a shore.
// The rules held here: nothing of it stands for a record (it keeps off every tile that carries a picture of one, and
// is no thing somebody made); the terrain stays readable (a wood keeps its trees' places and is a tile full of trees,
// open land has three things at most); one wood can be told from another (a stand is one kind of tree for the most
// part, the stands run from dark to light, and no stand ends on a hex's edge); a host's place and an army's way stay
// free; and everything is the same every time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLATTEN, RADIUS } from '../../permutation-server/web/map.mjs';
import { FIR_SHAPES, FLOOR, FLORA, FLORA_KINDS, FLORA_SIG, FLORA_VARIANTS, OPEN, PARK_PACE, PARK_TREES, PINE_SHAPES, SHORE, STANDS, STAND_BLEND, STAND_NEAR, TREES, TREE_GREENS, TREE_OVER, WIDE_AT, WOOD_FIRS, WOOD_FRONT, WOOD_LOOSE, WOOD_RIM, WOOD_WET, floraGround, landStanding, paintFlora, pineLayout, standAt, standValue, woodFloor, woodKinds } from '../../permutation-server/web/frontier/living/detail/flora.mjs';
import { FLOWER_HEAD, HAZE, SCATTER, PATCH_ACROSS, PATCH_CELL, PATCH_CORE, PATCH_DENSE, PATCH_FADE, PATCH_LONG, PATCH_MIDDLE, PATCH_POCKET, SWARD_CLUMP, acrossOf, coreShare, cornerNear, patchAt, scatterOf, slowAt } from '../../permutation-server/web/frontier/living/detail/ground.mjs';
import { NATION_FILL } from '../../permutation-server/web/frontier/palette.mjs';
import { RELIEF, reliefSprite, setReliefKinds, woodOf } from '../../permutation-server/web/frontier/map/relief.mjs';
import { given, lent } from './living-context-fixtures.mjs';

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

const CONIFERS = new Set(['fir', 'silverfir', 'spruce', 'pine']);
const CROWNS = new Set(['oak', 'beech', 'birch', 'poplar', 'willow', 'elm', 'thorn']);

test('the kinds: none is a thing somebody made, each has four pictures that are the same every time and stay inside their box', () => {
  // (the list itself: a kind is added on purpose. No stump, no stack, no post, no standing stone, no ruin — and, since
  // the fourth independent check of the photographs, no dead tree (a blasted landmark: an event no record holds) and
  // no flat-crowned tree of a savanna)
  // (and since the owner's word of 2026-11-20 a fir of this file's own — 'silverfir' —, where the map's own stood
  // in a wood: the map's is the ground art's blue-black, "another art set" beside spruces that had been made lighter)
  assert.deepEqual([...FLORA], ['spruce', 'silverfir', 'pine', 'oak', 'beech', 'birch', 'poplar', 'willow', 'elm', 'thorn', 'sapling', 'juniper', 'thicket', 'gorse', 'scrub', 'crag', 'sandcrag', 'boulder', 'reeds']);
  for (const gone of ['snag', 'umbrella', 'stump', 'stack', 'post', 'menhir', 'ruin']) assert.ok(!FLORA.includes(gone), gone);
  assert.deepEqual([...TREES], ['spruce', 'silverfir', 'pine', 'oak', 'beech', 'birch', 'poplar', 'willow', 'elm', 'thorn']);
  // (the relief's own names stay the relief's: this file's fir has a name of its own)
  for (const own of ['fir', 'leaf', 'mountain']) assert.ok(!FLORA.includes(own), own);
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
    // (what the relief is given paints each of them as this file does: its own kind and variant, the first without one)
    for (let v = 0; v < FLORA_VARIANTS; v++) {
      const a = recorder(), b = recorder();
      K.paint(a, 10, 20, 30, { variant: v }); paintFlora(b, 10, 20, 30, { kind, variant: v });
      assert.deepEqual([a.calls, a.box], [b.calls, b.box], `${kind} ${v}: the relief's picture is this one`);
    }
    { const a = recorder(), b = recorder(); K.paint(a, 10, 20, 30); paintFlora(b, 10, 20, 30, { kind, variant: 0 }); assert.deepEqual([a.calls, a.box], [b.calls, b.box], `${kind}: no variant, the first`); }
  }
  assert.equal(paintFlora(recorder(), 0, 0, 100, { kind: 'stump' }), false);
  assert.equal(paintFlora(null, 0, 0, 100, { kind: 'oak' }), false);
  // the four pictures of a kind are four (the seventh check counted "nearly one picture" for the spruce, the poplar,
  // the juniper and the boulder — a wood's spruces were one picture at four sizes): no two reach as far, or — a
  // boulder lies inside its own shadow's reach — no two are made of as many strokes
  const boxOf = (kind, v) => { const g = recorder(); paintFlora(g, 0, 0, 100, { kind, variant: v }); return g.box; };
  const strokesOf = (kind, v) => { const g = recorder(); paintFlora(g, 0, 0, 100, { kind, variant: v }); return g.calls.length; };
  // (by how far it reaches and by how many strokes it is made of: a low thing lies inside its own shadow's reach)
  for (const kind of ['spruce', 'silverfir', 'poplar', 'juniper', 'pine', 'birch', 'thicket', 'crag', 'sandcrag', 'boulder', 'thorn', 'sapling', 'gorse', 'scrub']) {
    assert.equal(new Set([0, 1, 2, 3].map(v => `${boxOf(kind, v).map(n => n.toFixed(1)).join()}|${strokesOf(kind, v)}`)).size, 4, `${kind}: four pictures`);
  }
  assert.equal(new Set([0, 1, 2, 3].map(v => strokesOf('boulder', v))).size, 4, 'a boulder: one, one and a lesser one, one split in two, a low one with stones before it');
  // a spruce's and a poplar's four are unlike in height — the tallest stands a quarter over the shortest —, and a
  // spruce's in the number of its tiers
  for (const kind of ['spruce', 'poplar']) { const tall = [0, 1, 2, 3].map(v => -boxOf(kind, v)[1]); assert.ok(Math.max(...tall) / Math.min(...tall) >= 1.22, `${kind}: ${tall.map(n => n.toFixed(0))}`); }
  assert.ok(new Set([0, 1, 2, 3].map(v => strokesOf('spruce', v))).size >= 3, 'spruces of four, five, six and seven tiers');
  // a fir is the broad cone among the spires: every one of its four reaches wider than every spruce — a fifth wider
  // on average, their shadows counted in —, and none is taller than the tallest spruce (a wood of slim spires alone
  // "reads young and thin" — the seventeenth check)
  { const wide = (kind) => [0, 1, 2, 3].map(v => { const b = boxOf(kind, v); return b[2] - b[0]; }), tall = (kind) => [0, 1, 2, 3].map(v => -boxOf(kind, v)[1]), mean = (a) => a.reduce((p, q) => p + q, 0) / a.length;
    assert.ok(Math.min(...wide('silverfir')) > Math.max(...wide('spruce')) && mean(wide('silverfir')) >= mean(wide('spruce')) * 1.18, `firs ${wide('silverfir').map(n => n.toFixed(0))} wide, spruces ${wide('spruce').map(n => n.toFixed(0))}`);
    assert.ok(Math.max(...tall('silverfir')) <= Math.max(...tall('spruce'))); }
  // a juniper and a thicket are low: a juniper of thin flames a third of a hex radius high was a cypress — a planted
  // tree, alone on its tile and the darkest thing on it (the seventh check); "two stubby flames" was still one of its
  // four (the twelfth)
  for (let v = 0; v < FLORA_VARIANTS; v++) { assert.ok(-boxOf('juniper', v)[1] / 100 <= 0.17, `a juniper ${(-boxOf('juniper', v)[1] / 100).toFixed(2)} tall`); assert.ok(-boxOf('thicket', v)[1] / 100 <= 0.34, `a thicket ${(-boxOf('thicket', v)[1] / 100).toFixed(2)} tall`); }
  // a boulder is large enough to be seen from the distance the page opens at; an outcrop no wider than the space
  // between two lanes (it stands toward a corner, a twelfth of a turn off each: `WIDE_AT`)
  for (let v = 0; v < FLORA_VARIANTS; v++) for (const kind of ['crag', 'sandcrag']) { const b = boxOf(kind, v); assert.ok(-b[1] / 100 <= 0.2, `${kind} ${v}: ${(-b[1] / 100).toFixed(2)} tall`); }
});

test('a pine carries its needles in clumps and pads — a crown of two unequal clumps, a bough or two under it, the trunk bare between —, and a fir\'s four pictures are four trees', () => {
  // (the pine: drawn with a leafy tree's rounds it was "an oak on a red stem" through two checks, whatever its
  // green — "change the pine's crown shape: flatter, separate pads, more gaps; not more colour", the eighteenth.
  // Drawn then with one flat pad on the trunk's end, in its middle, the same on every tree, and a left and a right
  // pad under it: "a bonsai" alone and close, "an umbrella" over other trees, "saucers" in a wood, "pictures 1 and
  // 3 mirror twins" — the nineteenth. What its parts are held to is what keeps them from the drawings before)
  assert.equal(PINE_SHAPES.length, FLORA_VARIANTS);
  const stems = [];
  for (let v = 0; v < FLORA_VARIANTS; v++) {
    const T = pineLayout(v), [A, B] = T.crown, pads = [...T.boughs.map(b => b.pad), B, A];
    assert.deepEqual(pineLayout(v), T, 'the same every time');
    assert.deepEqual(pineLayout(v + FLORA_VARIANTS), T, 'a picture out of range is one of the four');
    stems.push(T.stem);
    assert.equal(T.crown.length, 2);
    // the crown: two unequal clumps, domed — each about twice as wide as it is high (a flat lens was the bonsai)
    for (const c of T.crown) { const dome = (2 * c.w) / c.h; assert.ok(dome >= 1.8 && dome <= 2.4, `pine ${v}: a clump ${dome.toFixed(2)} times as wide as high`); }
    // the greater sits on the trunk's end — it covers it — and off its middle
    assert.equal(A.out, 0);
    assert.ok(A.x - A.w < T.lean && T.lean < A.x + A.w && A.y <= T.stem && A.y >= T.stem - 0.03, `pine ${v}: the greater clump on the trunk's end`);
    assert.ok(Math.abs(A.x - T.lean) >= 0.015 && Math.abs(A.x - T.lean) <= 0.08, `pine ${v}: ${(A.x - T.lean).toFixed(3)} off the trunk's end`);
    // the lesser: on the greater's other side, lower, two thirds of its width at the most, and touching it — one
    // crown, heavier on one side; a short limb carries it
    assert.ok((B.x - T.lean) * (A.x - T.lean) < 0, `pine ${v}: the lesser clump on the other side`);
    assert.ok(B.w <= A.w * 0.67 && B.w >= A.w * 0.4, `pine ${v}: clumps ${A.w} and ${B.w}`);
    assert.ok(B.y <= A.y - 0.03 && B.y + B.h >= A.y && Math.abs(B.x - A.x) <= A.w + B.w, `pine ${v}: the lesser clump lower than the greater, and against it`);
    assert.ok(B.out === 1 || B.out === -1);
    assert.ok(T.limb.by < B.y && T.limb.by >= T.stem - 0.15 && Math.abs(T.limb.ex - B.x) <= B.w && Math.abs(T.limb.bx - T.lean) < 0.02);
    // under the crown one or two boughs, a flat pad on each (four or five small pads to a tree: "a table of dark
    // discs" in a wood)
    assert.ok(T.boughs.length >= 1 && T.boughs.length <= 2, `pine ${v}: ${T.boughs.length} boughs`);
    for (const b of T.boughs) {
      const flat = (2 * b.pad.w) / b.pad.h;
      assert.ok(flat >= 2.3 && flat <= 3.2, `pine ${v}: a bough's pad ${flat.toFixed(2)} times as wide as high`);
      assert.ok(b.pad.w >= 0.1 && b.pad.w <= A.w * 0.9, `pine ${v}: a bough's pad ${b.pad.w} against the greater clump's ${A.w}`);
      assert.ok(b.pad.out === 1 || b.pad.out === -1);
      assert.ok((b.pad.x - b.bx) * b.pad.out > 0.1, 'its pad lies out from the trunk');
      // apart: between a bough's pad and the crown a gap in which the trunk goes on bare
      const gap = Math.min(A.y, B.y) - (b.pad.y + b.pad.h);
      assert.ok(gap >= 0.07, `pine ${v}: ${gap.toFixed(3)} between a bough's pad and the crown`);
      // the bough rises to its pad, and leaves the trunk in its upper part: the lower third and more is bare stem
      assert.ok(b.ey > b.by && b.by >= T.stem * 0.3 && b.by <= T.stem * 0.75);
    }
    // two boughs leave to opposite sides and not at one height
    if (T.boughs.length === 2) { assert.equal(T.boughs[0].pad.out, -T.boughs[1].pad.out); assert.ok(T.boughs[0].by - T.boughs[1].by >= 0.06); }
    // every clump and pad: two or three humps of unlike heights (of one height it was a disc)
    for (const p of pads) {
      const high = p.humps.map(h => h[1]);
      assert.ok(p.humps.length >= 2 && p.humps.length <= 3 && Math.max(...high) === 1 && Math.max(...high) - Math.min(...high) >= 0.25, `pine ${v}: humps ${high}`);
      for (const [k] of p.humps) assert.ok(k > -0.8 && k < 0.8);
    }
    // taller than it is wide (a wide flat crown on a short stem was the savanna's tree, twice)
    const reach = pads.flatMap(p => [p.x - p.w, p.x + p.w]), wide = Math.max(...reach) - Math.min(...reach), tall = A.y + A.h;
    assert.ok(tall >= wide * 1.08, `pine ${v}: ${tall.toFixed(2)} tall, ${wide.toFixed(2)} wide`);
  }
  // the four are unlike: in height (the tallest a fifth over the shortest and more), in how far they lean, in the
  // number of their boughs — and no two are set out alike: to which side the greater clump sits and to which sides
  // the boughs leave is each picture's own (two that were each other's mirror were "twins")
  // (What is held here is held against the lean, which changes side from picture to picture — not on the canvas:
  // the three pictures of one bough carry it on the left, all three, and pictures 3 and 4 have one crown. The
  // twentieth check saw it in the photographs. Not mended: the owner's word on it was to stop here — "ここで止める",
  // 2026-11-20)
  assert.equal(new Set(stems).size, FLORA_VARIANTS);
  assert.ok(Math.max(...stems) / Math.min(...stems) >= 1.2);
  assert.equal(new Set(PINE_SHAPES.map(p => p.lean)).size, FLORA_VARIANTS);
  assert.ok(new Set(PINE_SHAPES.map(p => p.boughs.length)).size >= 2);
  { const set = (v) => { const T = pineLayout(v), to = (x) => ((x - T.lean) * T.side > 0 ? 'to' : 'from'); return `${to(T.crown[0].x)}|${T.boughs.map(b => (b.pad.out === T.side ? 'to' : 'from')).join()}`; };
    assert.equal(new Set([0, 1, 2, 3].map(set)).size, FLORA_VARIANTS, `${[0, 1, 2, 3].map(set)}`); }
  // (and its picture has more to it than a crown's rounds: strokes — its needles — from the size boughs are drawn at)
  { const g = recorder(); paintFlora(g, 0, 0, 100, { kind: 'pine', variant: 0 }); const small = recorder(); paintFlora(small, 0, 0, 20, { kind: 'pine', variant: 0 });
    assert.ok(g.calls.filter(k => k === 'stroke').length >= 40, 'needles');
    assert.equal(small.calls.filter(k => k === 'stroke').length, 0, 'none at a small size');
    assert.equal(g.calls.filter(k => k === 'arc').length, 1, 'no round of leaf: the one arc is the dark at its foot'); }

  // the fir: four trees and not four sizes of one cone ("near-twins: at the closest view one cone repeats and looks
  // stamped", "trunkless like game pieces" — the eighteenth check)
  assert.equal(FIR_SHAPES.length, FLORA_VARIANTS);
  assert.equal(new Set(FIR_SHAPES.map(f => f.n)).size, FLORA_VARIANTS, 'no two of as many tiers');
  { const tall = FIR_SHAPES.map(f => f.h), wide = FIR_SHAPES.map(f => f.w);
    assert.ok(Math.max(...tall) / Math.min(...tall) >= 1.33, `firs ${tall} tall`);
    assert.ok(Math.max(...wide) / Math.min(...wide) >= 1.25, `firs ${wide} half as wide`);
    assert.equal(FIR_SHAPES.filter(f => f.bare > 0.06).length, 2, 'two on a bare stem');
    assert.equal(FIR_SHAPES.filter(f => !(f.bare > 0.06)).length, 2, 'two with their skirts to the ground');
    // (every one broader than the broadest spruce is drawn: the kinds' own test measures the pictures)
    for (const f of FIR_SHAPES) assert.ok(f.w >= 0.175 && f.w <= 0.24 && f.h <= 0.78 && f.n >= 3 && f.n <= 6); }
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

/** How light a colour of the palettes is ('#rrggbb' or 'rgb(r,g,b)'): 0 … 255. */
const luma = (colour) => {
  const m = /^#([0-9a-f]{6})$/i.exec(colour), n = m ? parseInt(m[1], 16) : null;
  const [r, g, b] = n !== null ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(colour).slice(1).map(Number);
  return 0.299 * r + 0.587 * g + 0.114 * b;
};
/** A wood's trees with every place in the order of the stands `at` (0 … 1): a wood of one stand. */
const woodAt = (t, trees, at, more = {}) => woodKinds(t, trees, { nameAt: () => 'forest', valueAt: () => at, ...more });
const share = (list, has) => (list.length ? list.filter(has).length / list.length : 0);

test('the stands: five kinds of wood, each of one kind of tree for the most part and of a few others, in an order that runs from the darkest to the lightest', () => {
  // (the order, on purpose: the stands lie across the country in it — two that are neighbours here are neighbours on
  // the land —, so the wood grows lighter or darker by steps and no light wood lies against a dark one. No stand of
  // firs by itself: nobody could tell it from the spruces' — the twelfth check; the fir stands with them)
  assert.deepEqual(STANDS.map(s => s.name), ['spruce', 'pine', 'oak', 'beech', 'birch']);
  for (const s of STANDS) {
    assert.ok(Math.abs(s.mix.reduce((a, [, k]) => a + k, 0) - 1) < 1e-9, `${s.name}: the shares are the whole`);
    // one kind of wood: the tree it is named for is the most by far — three trees in five; in the first stand the
    // spruce and the fir together. (As long as a stand was a list of conifers and a list of crowns, shared
    // out by the tile's own number, a "spruce wood" was two thirds birch on one tile: seven checks of the
    // photographs could not tell one wood from another)
    assert.equal(s.mix[0][0], s.name);
    const own = s.mix[0][1] + (s.name === 'spruce' ? s.mix.find(m => m[0] === 'silverfir')[1] : 0);
    assert.ok(own >= 0.56 && s.mix[0][1] >= 0.44, `${s.name}: ${own} of it`);
    // and a wood of several trees: at least three other kinds, a quarter of the wood and more between them, none a
    // third of it — and not all of the stand's own shape (a round crown among spires, a conifer or a column among
    // crowns). Four trees in five of one kind was a wood that had "lost its variety", and its spruces "a field of
    // identical spikes: a plantation" — the twelfth check
    assert.ok(s.mix.length >= 4, `${s.name}: ${s.mix.length} kinds`);
    assert.ok(1 - own >= 0.22, `${s.name}: ${(1 - own).toFixed(2)} of it are other trees`);
    for (const [kind, k] of s.mix.slice(1)) assert.ok(k <= 0.3, `${s.name}: ${kind}`);
    // (the lightest wood is of crowns only: no conifer is light enough to stand in it — a pine's dark crown over
    // birches was a lid. And no stand has the poplar: a column of leaf over a wood's crowns was "a thin spike above
    // the canopy", a clipped tree — the thirteenth check. Among the oaks and the beeches stand a few conifers: a
    // wood all of spires beside a wood all of round crowns were "two terrain kinds")
    const shapeOf = kind => (CONIFERS.has(kind) ? (kind === 'pine' ? 'pine' : 'cone') : 'crown');
    if (s.name !== 'birch') assert.ok(new Set(s.mix.map(m => shapeOf(m[0]))).size >= 2, `${s.name}: trees of more shapes than one`);
    assert.ok(!s.mix.some(m => m[0] === 'poplar' || m[0] === 'willow'), `${s.name}: the waterside's trees stand at the water only`);
    if (s.name === 'oak' || s.name === 'beech') { const k = s.mix.filter(m => CONIFERS.has(m[0])).reduce((a, m) => a + m[1], 0); assert.ok(k >= 0.06 && k <= 0.13, `${s.name}: ${k} of it are conifers`); }
    for (const [kind] of s.mix) assert.ok(CONIFERS.has(kind) || CROWNS.has(kind), `${s.name}: ${kind}`);
    assert.ok(s.open >= 0 && s.open <= 0.25, `${s.name}: a wood, not a park`);
    // no tree in a stand is much lighter than the stand's own (a darker tree among lighter ones is depth; a lighter
    // one among darker ones was a tennis ball — the fourth check), nor much darker (a pine's dark crown over a wood
    // of birches stood on it like a lid — seen on the bench, 2026-11-20)
    for (const [kind] of s.mix.slice(1)) { const off = luma(TREE_GREENS[kind].mid) - luma(TREE_GREENS[s.name].mid); assert.ok(off <= 18 && off > -40, `${kind} in a wood of ${s.name}: ${off.toFixed(0)}`); }
  }
  // (the relief's own round crown is in no stand: three checks in a row read it as a cabbage. Nor is its fir, since
  // the owner's word of 2026-11-20: the ground art's blue-black cone among spruces that had been made lighter was
  // "an off-hue blot, another art set" — the seventeenth check. The fir of a wood is this file's own)
  assert.ok(!STANDS.some(s => s.mix.some(([kind]) => kind === 'leaf' || kind === 'fir')));
  // from the darkest to the lightest, apart at its ends, and by steps: no two neighbours far apart, the conifers'
  // two woods as light as one another, and from there each stand lighter than the one before it
  const tones = STANDS.map(s => luma(TREE_GREENS[s.name].mid));
  // (apart by thirty and more. The dark end was lifted three times: the twelfth, the thirteenth and the fourteenth
  // check all found the wood of spruces darker than the map's wood had been, and on 2026-11-20 the owner chose a
  // lighter wood of conifers over woods that are far apart in tone — the ends were forty apart and each stand six
  // over the last until then. The stands are told by their shapes and stems first: a spruce, a pine and an oak are
  // about as light as one another. A pine is no step over a spruce any more: lifted a whole step with it, its crown
  // had the oak's own green — "an oak on a red stem", the seventeenth check —, and half of that step was taken
  // back the same day)
  assert.ok(tones[4] - tones[0] >= 30, `a wood of birch is ${(tones[4] - tones[0]).toFixed(0)} lighter than one of spruce`);
  assert.ok(Math.abs(tones[1] - tones[0]) <= 3, `a pine against a spruce: ${(tones[1] - tones[0]).toFixed(1)}`);
  for (let i = 2; i < tones.length; i++) { assert.ok(tones[i] - tones[i - 1] < 30, `${STANDS[i - 1].name} → ${STANDS[i].name}`); assert.ok(tones[i] >= Math.max(tones[i - 1], tones[0]) + 1.5, `${STANDS[i].name} is lighter than ${STANDS[i - 1].name}`); }
  // (by what stands in them, the woods run from dark to light all the same: a stand's trees by their shares — the
  // firs among the spruces make theirs the darkest)
  { const whole = STANDS.map(s => s.mix.reduce((a, [kind, k]) => a + k * luma(TREE_GREENS[kind].mid), 0)); for (let i = 1; i < whole.length; i++) assert.ok(whole[i] > whole[i - 1], `a wood of ${STANDS[i].name} (${whole[i].toFixed(1)}) against one of ${STANDS[i - 1].name} (${whole[i - 1].toFixed(1)})`); }
  // (the conifers are no darker than this: as light as an elm at the least, and their shade well over the map's own
  // fir's — a wood of spires whose every tree was dark down its right side was a dark wood, whatever its mean)
  for (const kind of ['spruce', 'pine']) { assert.ok(luma(TREE_GREENS[kind].mid) >= 105, `${kind}: ${luma(TREE_GREENS[kind].mid).toFixed(0)}`); assert.ok(luma(TREE_GREENS[kind].shade) >= luma(TREE_GREENS.fir.shade) + 30 && luma(TREE_GREENS[kind].deep) >= luma(TREE_GREENS.fir.deep) + 22, `${kind}: its shade`); }
  // (a pine's green is not an oak's: greyer — less colour in it — and its shade darker)
  { const sat = (hex) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(r, g, b); };
    assert.ok(sat(TREE_GREENS.pine.mid) <= sat(TREE_GREENS.oak.mid) - 0.06, `a pine's green ${sat(TREE_GREENS.pine.mid).toFixed(2)}, an oak's ${sat(TREE_GREENS.oak.mid).toFixed(2)}`);
    assert.ok(luma(TREE_GREENS.pine.mid) <= luma(TREE_GREENS.oak.mid) - 3 && luma(TREE_GREENS.pine.shade) < luma(TREE_GREENS.oak.shade)); }
  // not the darkest thing on the map, and not the lightest: a spruce is no darker than the map's own fir (darker and
  // bluer, a wood of spruces was "the darkest, coldest, heaviest thing on the map" — the twelfth check), a birch's
  // green a step over the meadow's and no more (paler, a wood of birches was an orchard in blossom)
  assert.ok(luma(TREE_GREENS.spruce.mid) >= luma(TREE_GREENS.fir.mid) + 18);
  // (the fir of a wood: the spruce's own green — the same hue, as much colour —, every tone of it a step darker and
  // no more: well over the map's blue-black fir, about halfway from it to the spruce. A sixth to a quarter of a
  // wood of spruces: the broad cones among its spires; fewer in a wood of pines, a few among the oaks. A thorn among
  // the spruces is no lighter than they)
  { const hsv = (hex) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), hi = Math.max(r, g, b), lo = Math.min(r, g, b); return [60 * (2 + (b - r) / (hi - lo)), (hi - lo) / hi]; };
    for (const tone of ['lit', 'mid', 'shade', 'deep']) {
      const [h, s] = hsv(TREE_GREENS.silverfir[tone]), [h0, s0] = hsv(TREE_GREENS.spruce[tone]), off = luma(TREE_GREENS.spruce[tone]) - luma(TREE_GREENS.silverfir[tone]);
      assert.ok(Math.abs(h - h0) <= 4 && Math.abs(s - s0) <= 0.04, `a fir's ${tone}: hue ${h.toFixed(0)} against ${h0.toFixed(0)}, colour ${s.toFixed(2)} against ${s0.toFixed(2)}`);
      assert.ok(off >= 8 && off <= 24, `a fir's ${tone} is ${off.toFixed(0)} under a spruce's`);
      assert.ok(luma(TREE_GREENS.silverfir[tone]) >= luma(TREE_GREENS.fir[tone]) + 12, `a fir's ${tone} over the map's own`);
    }
    const share = (i) => STANDS[i].mix.find(m => m[0] === 'silverfir')?.[1] ?? 0;
    assert.ok(share(0) >= 0.16 && share(0) <= 0.25, `${share(0)} of a wood of spruces are firs`);
    assert.ok(share(1) > 0 && share(1) <= share(0) && share(2) > 0 && share(2) <= share(1) && share(3) === 0 && share(4) === 0); }
  assert.ok(luma(TREE_GREENS.thorn.mid) <= luma(TREE_GREENS.spruce.mid) && luma(TREE_GREENS.thorn.lit) <= luma(TREE_GREENS.spruce.lit));
  { const [r, g, b] = [1, 3, 5].map(i => parseInt(TREE_GREENS.spruce.mid.slice(i, i + 2), 16)); assert.ok(g > b + 20 && g > r + 30, 'a spruce is green, not teal'); }
  assert.ok(luma(TREE_GREENS.birch.mid) <= 145);
  // the first two of the order are the conifers': under a mountain a wood is drawn toward them (`STAND_NEAR`)
  assert.deepEqual(STANDS.map(s => CONIFERS.has(s.name)), [true, true, false, false, false]);
  // two stands grow into one another over a band — a wide one, narrower than a stand
  assert.ok(STAND_BLEND >= 0.1 && STAND_BLEND < 1 / STANDS.length);
  assert.ok(STANDS.includes(standAt(300, 200)));
  for (const [x, y] of [[0, 0], [300, 200], [-950, 420]]) { assert.ok(standValue(x, y) >= 0 && standValue(x, y) <= 1); assert.equal(standAt(x, y), STANDS[Math.min(STANDS.length - 1, Math.floor(standValue(x, y) * STANDS.length))]); }
});

test('a wood: every tree stands about the place the map gave it, the stand at its own place says its kind; a wood of one stand is one wood on every tile', () => {
  // (farther behind or before its place than to its side — the map's rows lie a quarter of a hex radius apart —,
  // and never so far that a tree leaves its row for the next)
  assert.ok(WOOD_LOOSE.off > 0.03 && WOOD_LOOSE.off <= 0.08 && WOOD_LOOSE.up >= WOOD_LOOSE.off && WOOD_LOOSE.up <= 0.11 && WOOD_LOOSE.old > 0 && WOOD_LOOSE.old < 0.3 && WOOD_LOOSE.larger > 1 && WOOD_LOOSE.larger <= 1.15);
  STANDS.forEach((s, i) => {
    const at = (i + 0.5) / STANDS.length, all = [];
    let places = 0, moved = 0, tiles = 0, odd = 0, most = 0;
    const sizes = new Set();
    for (let q = 0; q < 6; q++) for (let r = 0; r < 5; r++) for (const v of [1, 2, 3]) {
      const t = tile(q, r, 'forest', { v }), trees = woodOf(q, r, v), a = woodAt(t, trees, at);
      assert.deepEqual(woodAt(t, trees, at), a, 'the same wood twice');
      places += trees.length;
      // (deep in a wood: every tree stands about a place the map has one at — off it by a little, either way: the
      // map's places are rows, and spires of one size on rows were a plantation —; nothing is added)
      for (const tr of a) {
        assert.ok(!tr.rim, 'deep in a wood nothing is the rim\'s');
        const off = w => Math.hypot(w.x - tr.x, (w.y - tr.y) / FLATTEN);
        const cands = trees.filter(w => off(w) <= Math.hypot(WOOD_LOOSE.off, WOOD_LOOSE.up) + 1e-9).sort((p, q) => off(p) - off(q));
        assert.ok(cands.length >= 1, `a tree ${Math.min(...trees.map(off)).toFixed(3)} hex radii off the nearest place the wood has`);
        if (off(cands[0]) > 0.01) moved++;
        // (every tree of a wood is one of this file's kinds: neither the relief's round crown nor — since the
        // owner's word of 2026-11-20 — its blue-black fir)
        assert.ok(FLORA.includes(tr.kind), tr.kind);
        assert.notEqual(tr.kind, 'leaf');
        assert.notEqual(tr.kind, 'fir');
        assert.ok(Number.isInteger(tr.variant) && tr.variant >= 0 && tr.variant < FLORA_VARIANTS);
        // (about the size of the place it stands at: a young one smaller, an old one a little larger — and no
        // larger than a wood's largest are: nothing stands over a town's tower)
        assert.ok(cands.some(w => tr.s > w.s * 0.5 && tr.s <= Math.max(w.s, 1) * 1.03), `a tree ${(tr.s / cands[0].s).toFixed(2)} of its place's size`);
        sizes.add(Math.round((tr.s / cands[0].s) * 20));
      }
      for (let k = 1; k < a.length; k++) assert.ok(a[k].y >= a[k - 1].y, 'back to front');
      // (the firs — the broad, darker cones: so many a tile and no more, whatever chance gives. Of the map's own
      // blue-black ones one tile in three hundred had six, and a tile of the sample world's north wood was one)
      assert.ok(a.filter(tr => tr.kind === 'silverfir').length <= WOOD_FIRS, `${a.filter(tr => tr.kind === 'silverfir').length} firs on one tile of ${s.name}`);
      if (a.length >= 12) most = Math.max(most, share(a, tr => tr.kind === 'silverfir'));
      // whatever the tile's own number says of firs and crowns (the map gives a wood a third to three quarters of
      // conifers by it), the wood is its stand's: of conifers or of crowns
      // (on one tile of twenty trees or so: half at least, two in five at most, on nearly every tile — a wood of
      // three pines in five has a tile now and then on which the others are the most —, and never the other wood
      // outright; over the whole wood, below)
      if (a.length >= 12) {
        const k = share(a, tr => CONIFERS.has(tr.kind));
        tiles++; if (CONIFERS.has(s.name) ? k < 0.5 : k > 0.4) odd++;
        assert.ok(CONIFERS.has(s.name) ? k >= 0.25 : k <= 0.5, `${s.name}, a tile of number ${v}: ${k.toFixed(2)} conifers`);
      }
      all.push(...a);
    }
    assert.ok(tiles > 60 && odd <= tiles * 0.1, `${s.name}: ${odd} of ${tiles} tiles lean the other way`);
    assert.ok(moved > all.length * 0.8, 'the trees stand off the map\'s rows');
    assert.ok(sizes.size >= 4, 'young trees, grown ones and old ones');
    // the stand's own tree is the most by far, and the wood is still one of several trees
    const mine = share(all, tr => tr.kind === s.name || (s.name === 'spruce' && tr.kind === 'silverfir'));
    assert.ok(mine >= 0.54 && mine <= 0.82, `${s.name}: ${mine.toFixed(2)} of a wood of it`);
    // (the firs of a wood of spruces: about one tree in five over the whole wood, and on no tile so many that the
    // tile is a wood of firs — two trees in five at the most)
    if (s.name === 'spruce') { const firs = share(all, tr => tr.kind === 'silverfir'); assert.ok(firs >= 0.15 && firs <= 0.23, `${firs.toFixed(3)} of a wood of spruces are firs`); assert.ok(most <= 0.4, `${most.toFixed(2)} of one tile`); }
    if (s.name === 'beech' || s.name === 'birch') assert.equal(share(all, tr => tr.kind === 'silverfir'), 0);
    assert.ok(new Set(all.map(tr => tr.kind)).size >= 4, `${s.name}: ${[...new Set(all.map(tr => tr.kind))]}`);
    assert.ok(CONIFERS.has(s.name) ? share(all, tr => CONIFERS.has(tr.kind)) >= 0.66 : share(all, tr => CONIFERS.has(tr.kind)) <= 0.14, `${s.name}: ${share(all, tr => CONIFERS.has(tr.kind)).toFixed(2)} conifers in all`);
    // an airy stand leaves places empty
    const left = all.length / places;
    assert.ok(Math.abs(left - (1 - s.open)) < 0.05, `${s.name}: ${left.toFixed(2)} of the places carry a tree`);
  });
  // the stand is the country's at the tree's own place, not its tile's: where the country turns from spruce to birch
  // in the middle of a tile, the tile's left half is spruce and its right half birch (a tile wholly of the one beside
  // a tile wholly of the other would be two terrains, and the line between them the grid's)
  let left = [], right = [];
  for (let q = 0; q < 8; q++) for (let r = 0; r < 6; r++) {
    const t = tile(q, r, 'forest'), a = woodKinds(t, woodOf(q, r, 1), { nameAt: () => 'forest', valueAt: (x) => (x < t.x ? 0.08 : 0.92) });
    for (const tr of a) (tr.x < 0 ? left : right).push(tr);
  }
  assert.ok(share(left, tr => CONIFERS.has(tr.kind)) > 0.7 && share(right, tr => CONIFERS.has(tr.kind)) < 0.22, 'a tile across which the country changes has both woods, each on its side');
  assert.ok(share(left, tr => tr.kind === 'birch') < 0.02 && share(right, tr => tr.kind === 'spruce') < 0.02);
  // where two stands meet they grow into one another: at the very line between pine and oak both stand
  const line = [];
  for (let q = 0; q < 8; q++) for (let r = 0; r < 6; r++) line.push(...woodAt(tile(q, r, 'forest'), woodOf(q, r, 1), 2 / STANDS.length));
  assert.ok(share(line, tr => tr.kind === 'pine') > 0.2 && share(line, tr => tr.kind === 'oak') > 0.2, 'pines and oaks at the line between their stands');
  // (and over a band: a tenth of a stand's width to either side of the line there are still trees of both)
  for (const off of [-0.1, 0.1]) { const near = []; for (let q = 0; q < 8; q++) for (let r = 0; r < 6; r++) near.push(...woodAt(tile(q, r, 'forest'), woodOf(q, r, 1), (2 + off) / STANDS.length)); assert.ok(share(near, tr => tr.kind === 'pine') > 0.14 && share(near, tr => tr.kind === 'oak') > 0.14, `${off} of a stand off the line`); }
  // under a mountain a wood turns to conifers: toward the mountain's edge it is of them whatever the country says,
  // at the far side of the tile it is the wood it would be
  assert.ok(STAND_NEAR.mountain > 0.4 && STAND_NEAR.mountain <= 0.8);
  const toRight = (tr) => Math.min(...OPEN_WAYS.map(([ax, ay]) => 0.866 - (tr.x * ax + (tr.y / FLATTEN) * ay)));
  const under = [], across = [], plainly = [];
  for (let q = 0; q < 10; q++) for (let r = 0; r < 6; r++) {
    const t = tile(q, r, 'forest'), trees = woodOf(q, r, 1);
    for (const tr of woodKinds(t, trees, { nameAt: (qq) => (qq > q ? 'mountain' : 'forest'), valueAt: () => 0.95 })) (toRight(tr) < 0.12 ? under : toRight(tr) > 1.3 ? across : []).push(tr);
    plainly.push(...woodAt(t, trees, 0.95));
  }
  assert.ok(under.length > 20 && share(under, tr => CONIFERS.has(tr.kind)) > 0.55, `${share(under, tr => CONIFERS.has(tr.kind)).toFixed(2)} of the trees at a mountain's foot are conifers, in birch country`);
  assert.ok(across.length > 20 && share(across, tr => tr.kind === 'birch') > 0.45, 'and across the tile the wood is birch');
  assert.ok(share(plainly, tr => CONIFERS.has(tr.kind)) < 0.2);
  // beside open land a wood is the wood it would be: no other land than a mountain says which trees it has (by the
  // dry plain a wood turned to pine and oak, as long as a stand was its tile's; said tree by tree that gave a wood
  // of spruces three pines at its rim — taken out)
  for (const land of ['plains', 'grassland', 'hills']) {
    const t = tile(3, 3, 'forest'), trees = woodOf(3, 3, 1);
    const inside = new Map(woodAt(t, trees, 0.05).map(tr => [`${tr.x},${tr.y}`, tr.kind]));
    for (const tr of woodKinds(t, trees, { nameAt: (qq) => (qq > 3 ? land : 'forest'), valueAt: () => 0.05 })) if (inside.has(`${tr.x},${tr.y}`)) assert.equal(tr.kind, inside.get(`${tr.x},${tr.y}`), `beside ${land}: every tree is the tree it was`);
  }
  // what is not a wood's list is given back as it came
  assert.equal(woodKinds(tile(0, 0, 'forest'), null), null);
});

test('a wood\'s rims: it thins toward open land and nowhere else, with bushes and young trees at unlike depths; willows at the water; a village\'s wood stands behind it', () => {
  // a wood with open land to its right (the two edges that way) beside the same wood with wood all round it: fewer
  // trees in the band along those edges, a bush or a young tree at the rim, and no tree missing anywhere else
  let kept = 0, all = 0, rim = 0, far = 0, pairs = 0, near = 0;
  const depths = [];
  const toOpen = (tr) => Math.min(...OPEN_WAYS.map(([ax, ay]) => 0.866 - (tr.x * ax + (tr.y / FLATTEN) * ay)));
  for (const at of [0.08, 0.92]) for (let q = 0; q < 12; q++) for (let r = 0; r < 8; r++) {
    const t = tile(q, r, 'forest'), trees = woodOf(q, r, 1), deep = woodAt(t, trees, at), a = woodKinds(t, trees, { nameAt: (qq) => (qq > q ? 'grassland' : 'forest'), valueAt: () => at });
    assert.ok(!deep.some(tr => tr.rim), 'deep in a wood nothing is the rim\'s');
    const stays = new Set(a.filter(tr => !tr.rim).map(tr => `${tr.x},${tr.y}`)), was = new Set(deep.map(tr => `${tr.x},${tr.y}`));
    const mine = a.filter(tr => tr.rim);
    for (const tr of mine) {
      rim++; depths.push(toOpen(tr));
      // (a juniper at the rim of a wood of conifers, a thorn at that of a wood of crowns)
      assert.ok((at < 0.5 ? ['thicket', 'juniper', 'sapling'] : ['thicket', 'sapling', 'thorn']).includes(tr.kind), `${tr.kind} at the rim of a wood at ${at}`);
      assert.ok(toOpen(tr) < 0.3, `at the rim toward the open land (${toOpen(tr).toFixed(2)} from it)`);
      assert.ok(Number.isInteger(tr.variant) && tr.variant >= 0 && tr.variant < FLORA_VARIANTS && tr.s > 0.7 && tr.s <= 1);
    }
    // (two at most an edge — and of two, one is a thicket: three small trees at even steps along an edge were a
    // planted row; and the two do not stand side by side)
    assert.ok(mine.length <= 4, `${mine.length} things at the rim of one tile's two open edges`);
    for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) { pairs++; if (Math.hypot(mine[i].x - mine[j].x, (mine[i].y - mine[j].y) / FLATTEN) < 0.2) near++; }
    // (every tree the open land leaves is a tree the wood has, at its own place)
    for (const key of stays) assert.ok(was.has(key), 'a tree at a place the wood has none');
    if (at > 0.5) continue;
    for (const tr of deep) { if (toOpen(tr) < WOOD_RIM.band) { all++; if (stays.has(`${tr.x},${tr.y}`)) kept++; } else if (!stays.has(`${tr.x},${tr.y}`)) far++; }
  }
  assert.ok(kept < all * 0.85 && kept > all * 0.4, `${kept} of ${all} trees in the band are left`);
  assert.ok(rim > 120 && rim < 192 * 3, `${rim} things at the rims of 192 woods`);
  assert.equal(far, 0, 'no tree of a wood is missing away from the open land');
  assert.ok(pairs > 40 && near / pairs < 0.2, `${near} of ${pairs} pairs of the rim's things stand side by side`);
  // (at unlike depths inside the edge: two at one depth along every open edge were a row along the hex's edge)
  assert.ok(Math.max(...depths) - Math.min(...depths) > 0.15, 'the rim\'s bushes stand at unlike depths');
  assert.ok(WOOD_RIM.fringe > 0.2 && WOOD_RIM.fringe < 0.7);
  // willows and poplars only at the water; a wood round a site's clearing gets nothing at its rim
  assert.ok(WOOD_WET.band > 0.15 && WOOD_WET.band <= 0.42 && WOOD_WET.share > 0.3 && WOOD_WET.share < 0.8);
  for (const at of [0.08, 0.92]) assert.ok(!woodAt(tile(2, 2, 'forest', { v: 2 }), woodOf(2, 2, 2), at).some(tr => tr.kind === 'willow'));
  let wet = 0, astray = 0;
  for (const at of [0.08, 0.92]) for (let q = 0; q < 10; q++) for (const tr of woodKinds(tile(q, 3, 'forest', { v: 2 }), woodOf(q, 3, 2), { nameAt: (qq) => (qq > q ? 'water' : 'forest'), valueAt: () => at })) {
    if (tr.kind !== 'willow') continue;
    if (toOpen(tr) < WOOD_WET.band) wet++; else astray++;
  }
  assert.ok(wet >= 6, `${wet} willows by the water`);
  assert.equal(astray, 0, 'and none away from it');
  // (a ring of trees round a clearing: open land beside it takes none of them and sets nothing at its rim)
  const ringed = woodOf(4, 4, 1, { ring: true }), whole = woodAt(tile(4, 4, 'forest'), ringed, 0.08, { ring: true });
  const ringOpen = woodKinds(tile(4, 4, 'forest'), ringed, { nameAt: () => 'grassland', ring: true, valueAt: () => 0.08 });
  assert.ok(!ringOpen.some(tr => tr.rim));
  assert.deepEqual(ringOpen.map(tr => [tr.x, tr.y]), whole.map(tr => [tr.x, tr.y]));
  assert.ok(whole.length >= ringed.length * 0.8 && whole.length <= ringed.length, `${whole.length} of a ring's ${ringed.length} places carry a tree`);
  // round a village (the map draws it over the wood): no tree before the village's middle — only its foot showed
  // below the village's picture, a bare trunk; the wood behind it and at its sides stands
  assert.ok(whole.some(tr => tr.y / FLATTEN > WOOD_FRONT) && whole.some(tr => tr.y / FLATTEN <= WOOD_FRONT), 'a ring has trees before and behind the middle');
  for (const state of [1, 2, 5]) {
    const held = woodAt(tile(4, 4, 'forest', { site: 3, state }), ringed, 0.08, { ring: true });
    assert.deepEqual(held.map(tr => [tr.x, tr.y]), whole.filter(tr => tr.y / FLATTEN <= WOOD_FRONT).map(tr => [tr.x, tr.y]), `state ${state}: the trees behind and beside stay`);
    for (const tr of held) assert.ok(tr.y / FLATTEN <= WOOD_FRONT + 1e-9, `state ${state}: a tree ${(tr.y / FLATTEN).toFixed(2)} before the middle`);
  }
  // (a site nobody holds has its whole ring of trees: nothing is drawn over them)
  assert.deepEqual(woodAt(tile(4, 4, 'forest', { site: 3, state: 0 }), ringed, 0.08, { ring: true }).map(tr => [tr.x, tr.y]), whole.map(tr => [tr.x, tr.y]));
});

test('a wood\'s floor: under each tree what its kind lays, and the trees\' shadows over it; the map\'s own floor under a fir', () => {
  // (a floor is the stand's colour from afar as much as its crowns are: sunlit grass under birches, copper leaves
  // under beeches, pale needles under pines, moss under spruces — a green, and lighter than the map's own shade under
  // a wood: a cool dark there made the darkest wood darker still, the twelfth check)
  { const [r, g, b] = FLOOR.spruce[0].split(',').map(Number); assert.ok(g > r + 20 && g > b + 20 && 0.299 * r + 0.587 * g + 0.114 * b > 85, 'moss under a spruce'); }
  for (const kind of ['birch', 'beech', 'oak', 'pine', 'spruce', 'silverfir']) assert.ok(FLOOR[kind], kind);
  // (under this file's fir the spruces' moss: it stands among them)
  assert.deepEqual(FLOOR.silverfir, FLOOR.spruce);
  assert.equal(FLOOR.fir, undefined, 'the map\'s own floor under its own fir');
  for (const [kind, [rgb, a, wide]] of Object.entries(FLOOR)) { assert.match(rgb, /^\d+,\d+,\d+$/, kind); assert.ok(a > 0.1 && a <= 0.4 && wide > 0.2 && wide < 0.5, kind); }
  // light under the light woods, dark under the darkest
  const light = (kind) => { const [r, g, b] = FLOOR[kind][0].split(',').map(Number); return 0.299 * r + 0.587 * g + 0.114 * b; };
  assert.ok(light('birch') > light('beech') && light('beech') > light('spruce') && light('pine') > light('oak'));
  const t = tile(2, 2, 'forest'), trees = woodOf(2, 2, 1);
  t.wood = woodAt(t, trees, 0.92);
  const mine = t.wood.filter(tr => FLOOR[tr.kind]).length;
  assert.ok(mine > 10);
  const g = recorder();
  assert.equal(woodFloor(g, [t]), mine);
  // (a floor and a shadow to a tree)
  assert.equal(g.calls.filter(k => k === 'fill').length, mine * 2);
  assert.equal(g.calls.filter(k => k === 'save').length, g.calls.filter(k => k === 'restore').length);
  // a wood of the map's own firs alone: nothing is laid; nor on a tile whose trees are not known, on open land, on cloud
  const firs = tile(3, 2, 'forest'); firs.wood = trees.map(tr => ({ ...tr, kind: 'fir' }));
  assert.equal(woodFloor(recorder(), [firs]), 0);
  assert.equal(woodFloor(recorder(), [tile(4, 2, 'forest'), { ...t, name: 'grassland' }, { ...t, cloud: true }]), 0);
  assert.equal(woodFloor(null, [t]), 0);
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
        // (a wide thing — an outcrop, a thicket — nearer its corner's own line and farther out: an outcrop a third
        // of a hex radius wide, halfway out and well off the line, "pressed on the lanes" — the twelfth check)
        if (['crag', 'sandcrag', 'thicket'].includes(pc.kind)) {
          counts.wide = (counts.wide ?? 0) + 1;
          assert.ok(lane >= 24, `${pc.kind} ${lane.toFixed(0)}° off a lane`);
          assert.ok(d >= WIDE_AT.from - 1e-9 && d <= WIDE_AT.from + WIDE_AT.span + 1e-9, `${pc.kind} ${d.toFixed(2)} hex radii from the middle`);
        }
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
  assert.ok(counts.wide > 100 && WIDE_AT.turn > 0 && WIDE_AT.turn <= 0.24 && WIDE_AT.from >= 0.58 && WIDE_AT.from + WIDE_AT.span <= 0.72, `${counts.wide} wide things, each by its corner`);
  // (no column of leaf stands by itself in a meadow: an avenue's tree, a planted one — the twelfth check)
  for (const name of Object.keys(OPEN)) assert.ok(!OPEN[name].mix.some(m => m[0] === 'poplar'), `${name}: no poplar on open land`);
  // where nothing stands: a tile with a record's picture, land not surveyed or its fringe, a wood, a mountain
  for (const more of [{ site: 3 }, { site: 3, state: 1 }, { river: 5 }, { road: true }, { camp: true }, { relic: {} }, { waystone: {} }, { cloud: true }, { lv: 1 }, { lv: 1, fringe: true }, { centre: true, ring: 1 }]) {
    for (let q = 0; q < 30; q++) assert.equal(landStanding(tile(q, 7, 'grassland', more), env), null, JSON.stringify(more));
  }
  for (let q = 0; q < 30; q++) for (const name of ['forest', 'mountain']) assert.equal(landStanding(tile(q, 2, name), env), null);
  // land the viewer has seen and does not see now (the survey's second level) is painted as it was seen: what stands
  // on it is what stands on it in sight
  let seen = 0;
  for (let q = 0; q < 30; q++) {
    const b = landStanding(tile(q, 5, 'grassland'), env);
    assert.deepEqual(landStanding(tile(q, 5, 'grassland', { lv: 2 }), env), b);
    if (b) seen++;
  }
  assert.ok(seen > 3, `${seen} tiles with something on them`);
  // a tile whose land is worked; a tile beside the viewer's own village
  let some = null;
  for (let q = 0; q < 60 && !some; q++) { const t = tile(q, 9, 'grassland'); if (landStanding(t, env)) some = t; }
  assert.ok(some, 'a tile with something on it');
  assert.equal(landStanding(some, { ...env, use: new Map([['p', { list: [{ t: some, kind: 'field' }] }]]) }), null);
  assert.equal(landStanding(some, { ...env, tileAt: (q, r) => (q === some.q + 1 && r === some.r ? { hero: true, state: 1 } : null) }), null);
  // beside land the picture does not paint: no corner next to that edge is used — whichever of the six edges it is
  // (the six ways out as the map names its edges, as unit vectors before the flattening. A thing toward an edge stands
  // past a third of the way out to it and within half a radius, flattened, of the line from the middle to it: toward
  // the east, x over 0.3 and y within 0.5)
  const STEPS = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]];
  const OUT = STEPS.map(([dq, dr]) => { const x = Math.sqrt(3) * (dq + dr / 2), y = 1.5 * dr, d = Math.hypot(x, y); return [x / d, y / d]; });
  const toward = (pc, e) => { const ux = pc.x, uy = pc.y / FLATTEN, along = ux * OUT[e][0] + uy * OUT[e][1], across = uy * OUT[e][0] - ux * OUT[e][1]; return along > 0.3 && Math.abs(across) < 0.5 / FLATTEN; };
  const at = (t, e) => (qq, rr) => qq === t.q + STEPS[e][0] && rr === t.r + STEPS[e][1];
  let rim = 0, beside = 0, both = 0;
  for (let e = 0; e < 6; e++) for (let q = 0; q < 60; q++) {
    const t = tile(q, 11, 'grassland'), off = at(t, e);
    for (const pc of landStanding(t, { ...env, paints: (qq, rr) => !off(qq, rr) }) ?? []) { rim++; assert.ok(!toward(pc, e), `nothing toward the unpainted side, edge ${e} (${pc.x.toFixed(2)}, ${pc.y.toFixed(2)})`); }
    // beside a site (another's village, a ring of stones nobody holds): no corner next to that edge is used either
    const u = tile(q, 13, 'grassland'), site = at(u, e);
    for (const pc of landStanding(u, { ...env, tileAt: (qq, rr) => (site(qq, rr) ? { site: 4, state: 0 } : null) }) ?? []) { beside++; assert.ok(!toward(pc, e), `nothing toward the site, edge ${e} (${pc.x.toFixed(2)}, ${pc.y.toFixed(2)})`); }
    // (the two at once, at opposite edges: each keeps the corners next to its own edge free)
    const o = (e + 3) % 6, w = tile(q, 19, 'grassland'), wOff = at(w, e), wSite = at(w, o);
    for (const pc of landStanding(w, { ...env, paints: (qq, rr) => !wOff(qq, rr), tileAt: (qq, rr) => (wSite(qq, rr) ? { site: 4, state: 0 } : null) }) ?? []) { both++; assert.ok(!toward(pc, e) && !toward(pc, o), `nothing toward edge ${e} or edge ${o} (${pc.x.toFixed(2)}, ${pc.y.toFixed(2)})`); }
  }
  assert.ok(rim > 30 && beside > 30 && both > 10, `${rim}, ${beside} and ${both} things: the rest of such a tile is used`);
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
  // beside a village (a site's tile at one edge): no reeds at the edge toward it — its fields reach onto the water's
  // tile there —, and at the two edges next to that one only on the half that lies away from the village; the three
  // edges away from it keep theirs. The same whichever of the six edges the village lies at
  // (the six ways out of a hex in the order the map names its edges: north-west, west, south-west, south-east, east,
  // north-east; which edge a stand belongs to: the one it is nearest; where along that edge: toward the next way round)
  const STEPS = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]];
  const SIX = STEPS.map(([dq, dr]) => { const x = Math.sqrt(3) * (dq + dr / 2), y = 1.5 * dr, d = Math.hypot(x, y); return [x / d, y / d]; });
  const nearEdge = pc => { const p = [pc.x, pc.y / FLATTEN]; return SIX.map((a, i) => [p[0] * a[0] + p[1] * a[1], i]).sort((x, y) => y[0] - x[0])[0][1]; };
  // (the village at edge v; the edges on either side of it, v ± 1. A stand at the village's end of one of those lies
  // as near edge v as its own, and is "at edge v" here: it is beside the village either way)
  const beside = (pc, v) => {
    const p = [pc.x, pc.y / FLATTEN], e = nearEdge(pc);
    if (e === v) return true;
    if (e !== (v + 1) % 6 && e !== (v + 5) % 6) return false;
    const t = [-SIX[e][1], SIX[e][0]], along = p[0] * t[0] + p[1] * t[1], side = t[0] * SIX[v][0] + t[1] * SIX[v][1];
    return along * side > -SHORE.off + 1e-9;
  };
  let away = 0, without = 0, next = 0;
  for (let v = 0; v < 6; v++) for (let q = 0; q < 240; q++) {
    const t = tile(q, 21, 'water'), land = { nameAt: () => 'grassland' }, village = (qq, rr) => qq === t.q + STEPS[v][0] && rr === t.r + STEPS[v][1];
    for (const pc of landStanding(t, { ...land, tileAt: (qq, rr) => (village(qq, rr) ? { site: 2, state: 1 } : null) }) ?? []) {
      assert.ok(!beside(pc, v), `reeds beside the village at edge ${v} (${pc.x.toFixed(2)}, ${pc.y.toFixed(2)})`);
      away++;
      if ([(v + 1) % 6, (v + 5) % 6].includes(nearEdge(pc))) next++;
    }
    // (the same tile with no village beside it has reeds there too: the rule is the village's)
    for (const pc of landStanding(t, land) ?? []) if (beside(pc, v)) without++;
  }
  assert.ok(away > 180, `${away} stands away from the village`);
  assert.ok(next > 48, `${next} stands on the far halves of the two edges next to the village's (a lake by a village is not bare)`);
  assert.ok(without > 180, `${without} stands beside where no village lies`);
});

test('what lies on a hex the picture does not paint is not read: a site there moves no reed and no tree', () => {
  // (the map gives a tile its site only where the viewer has surveyed it — map/sprites.mjs —; a hex it does not paint,
  // under the cloud or at the survey's fringe, is bare paper beside a tile, whatever lies on it: no reed and no tree
  // may say where a village lies that the picture does not show)
  const SITES = [{ site: 2, state: 1 }, { site: 4, state: 0 }, { site: 3, state: 5 }, { site: 1, state: 2 }];
  let shores = 0, lands = 0, told = 0;
  for (const name of ['water', 'grassland']) for (let q = 0; q < 240; q++) {
    const t = tile(q, 25, name), east = (qq, rr) => qq === t.q + 1 && rr === t.r, at = nb => (qq, rr) => (east(qq, rr) ? nb : null);
    const ways = {
      unpainted: { nameAt: () => 'grassland', paints: (qq, rr) => !east(qq, rr) },
      clouded: { nameAt: (qq, rr) => (east(qq, rr) ? null : 'grassland'), paints: () => true },
      named: { nameAt: (qq, rr) => (east(qq, rr) ? 'cloud' : 'grassland'), paints: () => true },
    };
    for (const [way, env] of Object.entries(ways)) {
      const bare = landStanding(t, { ...env, tileAt: () => null });
      for (const nb of SITES) assert.deepEqual(landStanding(t, { ...env, tileAt: at(nb) }), bare, `${name} at ${q}, ${way}: ${JSON.stringify(nb)}`);
      if (bare && way === 'unpainted') (name === 'water' ? shores++ : lands++);
    }
    // (the fringe of the survey is painted, and a site may lie on it: it is read as the fringe, as bare paper)
    const fringe = { nameAt: () => 'grassland', paints: () => true };
    const rim = landStanding(t, { ...fringe, tileAt: at({ fringe: true }) });
    for (const nb of SITES) assert.deepEqual(landStanding(t, { ...fringe, tileAt: at({ ...nb, fringe: true }) }), rim, `${name} at ${q}, at the fringe: ${JSON.stringify(nb)}`);
    // (and the same site on a hex the picture paints IS read: reeds keep off the half of the next edges toward it)
    if (name === 'water' && JSON.stringify(landStanding(t, { ...fringe, tileAt: at(SITES[0]) })) !== JSON.stringify(landStanding(t, { ...ways.unpainted, tileAt: () => null }))) told++;
  }
  assert.ok(shores > 30 && lands > 30, `${shores} shores and ${lands} tiles of land with something on them beside the unpainted hex`);
  assert.ok(told > 5, `${told} shores where a site that is painted moves the reeds: the comparison above would see it`);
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
  // what the map hands the painter of the shadows is handed on to what says what stands, so a shadow is a thing's,
  // one for one: none on worked land, none beside the viewer's own village, and beside a row the picture does not
  // paint, where the things stand then
  assert.equal(floraGround(recorder(), tiles, { ...env, use: new Map([['p', { list: tiles.map(t => ({ t, kind: 'field' })) }]]) }), 0, 'worked land');
  assert.equal(floraGround(recorder(), tiles, { ...env, tileAt: (q, r) => (r === 1 ? { hero: true, state: 1 } : null) }), 0, 'beside the viewer\'s own village');
  // (where each shadow is laid, on a longer row of hills: a hill carries a thing on about one tile in two. A corner
  // next to the unpainted side stays free, so the things move to the other corners)
  const row = Array.from({ length: 120 }, (_, q) => tile(q, 3, 'hills'));
  const spots = (o) => { const at = [], gg = recorder(), moved = gg.translate; gg.translate = (x, y) => { at.push([x, y]); moved(x, y); }; floraGround(gg, row, o); return at; };
  const rim = { ...env, paints: (q, r) => r !== 4 };
  assert.deepEqual(spots(rim), spots({ ...rim, standing: t => landStanding(t, rim) }));
  assert.notDeepEqual(spots(rim), spots(env), 'the unpainted row moves things off its corners');
  const water = tiles.map(t => ({ ...t, name: 'water' })), wet = { nameAt: (q) => (q % 2 ? 'grassland' : 'water') };
  assert.ok(water.some(t => landStanding(t, wet)), 'reeds somewhere');
  assert.equal(floraGround(recorder(), water, wet), 0);
  assert.equal(floraGround(null, tiles, env), 0);
});

test('the flora\'s pictures, a wood\'s floor and the shadows on open land give back the context they are lent as they found it, lie about their thing or their tile, and a wood out of sight is laid fainter', () => {
  // (all that a canvas keeps between calls: the transform, the saves, the clips, alpha, compositing, the line's ends,
  // the styles; lent as a caller lends a context, saved once)
  for (const kind of FLORA) for (let v = 0; v < FLORA_VARIANTS; v++) for (const u of [30, 90]) {
    const here = given(lent([2, 0, 0, 2, 5, 3]), g => paintFlora(g, 0, 0, u, { kind, variant: v }), `${kind} ${v} at ${u}`);
    const there = given(lent([2, 0, 0, 2, 5, 3]), g => paintFlora(g, 40, -25, u, { kind, variant: v }), `${kind} ${v} at ${u}, moved`);
    assert.equal(there.length, here.length, `${kind} ${v} at ${u}`);
    there.forEach((m, i) => m.box.forEach((n, j) => assert.ok(Math.abs(n - here[i].box[j] - (j % 2 ? -50 : 80)) < 1e-6, `${kind} ${v} at ${u}: a part of it does not move with it`)));
  }
  // (where a mark lies about, in world px: the middle of its reach)
  const middle = m => [(m.box[0] + m.box[2]) / 2 - 0.5, (m.box[1] + m.box[3]) / 2 - 0.25];
  // a wood's floor and its trees' shadows: each about a tree of a wood; a wood out of sight fainter than one in sight
  const trees = woodOf(2, 2, 1), wood = (q, r, lv) => { const t = tile(q, r, 'forest', { lv }); t.wood = woodAt(t, trees, 0.92); return t; };
  // (two woods well apart: what is laid about one is not near the other)
  const woods = [wood(2, 2, 3), wood(6, 2, 2)];
  const floor = given(lent([1, 0, 0, 1, 0.5, 0.25]), g => woodFloor(g, woods, { muted: t => t.lv < 3 }), 'a wood\'s floor');
  assert.equal(floor.length, 2 * woods.reduce((n, t) => n + t.wood.filter(tr => FLOOR[tr.kind]).length, 0));
  for (const m of floor) {
    // (a tree stands inside its hex; its shadow falls a little off it)
    const [x, y] = middle(m), t = woods.find(w => Math.hypot(x - w.x, y - w.y) < RADIUS * 1.25);
    assert.ok(t, `a floor or a shadow about ${x.toFixed(0)}, ${y.toFixed(0)}: in no wood`);
    assert.ok(t.lv < 3 ? m.alpha <= 0.5 : m.alpha > 0.5, `a wood ${t.lv < 3 ? 'out of' : 'in'} sight laid at ${m.alpha}`);
  }
  // the shadows of what stands on open land: each about the tile its thing stands on
  const open = Array.from({ length: 20 }, (_, q) => tile(q, 0, 'hills'));
  const shadows = given(lent([1, 0, 0, 1, 0.5, 0.25]), g => floraGround(g, open, { nameAt: () => 'grassland', paints: () => true, tileAt: () => null }), 'the shadows on open land');
  assert.ok(shadows.length > 3);
  for (const m of shadows) { const [x, y] = middle(m); assert.ok(open.some(t => Math.hypot(x - t.x, y - t.y) < RADIUS * 1.25), `a shadow about ${x.toFixed(0)}, ${y.toFixed(0)}: on no tile`); }
});

test('the land\'s patches and its sward: a stretch of country that is one thing sown thick, and the ground\'s own fine marks under everything', () => {
  for (const [name, S] of Object.entries(SCATTER)) {
    for (const [kind, share, keep, size] of S.patches ?? []) { assert.ok(share > 0.1 && share < 0.8 && keep > 0 && keep <= 1 && size > 0.3 && size < 1.6, `${name}: ${kind}`); }
    if (S.under) assert.ok(S.under.r < S.r && S.under.keep <= 1 && S.under.thin > 0 && S.under.thin < 1, name);
  }
  assert.ok(PATCH_CORE > 0.2 && PATCH_CORE < 0.8 && PATCH_CELL > RADIUS * 2);
  // (a patch is a drift: longer than it is wide, and no ring — a round patch inside one hex was "a flower tile", the
  // twelfth check)
  assert.ok(PATCH_LONG[0] >= 1.2 && PATCH_LONG[1] > PATCH_LONG[0] && PATCH_LONG[1] <= 3);
  // (a flower's head is larger than it was first drawn — under a pixel at the distance the page opens at, a meadow
  // in flower was "a sprinkle you must search for" — and no more than half as large again: a head is a head)
  assert.ok(FLOWER_HEAD > 1.1 && FLOWER_HEAD <= 1.5);
  // a patch's middle lies on a corner of the board's hexes — where three meet —, so no patch lies in one hex and
  // fills it (the one beside a keep did, "wall to wall", through two checks). `cornerNear`: a radius from the middle
  // of the hex the point lies in, never farther from the point than that, and a corner's own nearest corner
  const SQ3 = Math.sqrt(3);
  for (let i = 0; i < 400; i++) {
    const x = ((i * 137) % 1900) - 950, y = ((i * 71) % 1300) - 650, [vx, vy] = cornerNear(x, y);
    assert.ok(Math.hypot(vx - x, vy - y) <= RADIUS + 1e-6, `${Math.hypot(vx - x, vy - y).toFixed(1)} from its corner`);
    // (a corner lies a radius from the three hexes' middles: from the middle of the hex at r = round(vy / 1.5R) or of one beside it)
    let near = Infinity;
    for (let r = Math.round(vy / (1.5 * RADIUS)) - 1; r <= Math.round(vy / (1.5 * RADIUS)) + 1; r++) for (let dq = -2; dq <= 2; dq++) { const q = Math.round(vx / (SQ3 * RADIUS) - r / 2) + dq; near = Math.min(near, Math.abs(Math.hypot(vx - SQ3 * RADIUS * (q + r / 2), vy - 1.5 * RADIUS * r) - RADIUS)); }
    assert.ok(near < 1e-6, 'a corner of the hexes');
    const [wx, wy] = cornerNear(vx, vy);
    assert.ok(Math.hypot(wx - vx, wy - vy) < 1e-6, 'a corner is its own nearest corner');
  }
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
  // (a patch is at its full at a corner of the hexes: every place found at a patch's very fullest — it is drawn out,
  // so its fullest part is a short line through its middle — lies about a corner, nearer it than half a hex
  // radius; a hex's own middle lies a whole radius from its corners)
  let peaks = 0, atCorner = 0;
  for (let x = -900; x < 900; x += 6) for (let y = -600; y < 600; y += 5) {
    if (!(patchAt(x, y, layer, share, size) > 0.995)) continue;
    peaks++; const [vx, vy] = cornerNear(x, y / FLATTEN); if (Math.hypot(vx - x, vy - y / FLATTEN) < RADIUS * 0.5) atCorner++;
  }
  assert.ok(peaks > 10 && atCorner === peaks, `${atCorner} of ${peaks} places at a patch's fullest lie about a corner`);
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
  // the core of a patch of flowers is sown thick — a mass from afar, not a sprinkle: there some of the sward's own
  // places (a closer set than the things') carry flowers too (`under`), of the colour that grows there, and nowhere
  // else; about as many again as the things' places carry
  assert.ok(PATCH_DENSE >= 0.1 && PATCH_DENSE <= 0.4);
  let dense = 0, coreMain = 0;
  for (let q = -14; q < 14; q++) for (let r = -14; r < 14; r++) for (const it of scatterOf(tile(q, r, 'grassland'))) {
    const v = patchAt(it.x, it.y, layer, share, size), flower = ['daisy', 'buttercup', 'campion', 'bluebell', 'marigold'].includes(it.kind);
    if (it.under) { dense++; assert.ok(flower && it.haze === 'flowers' && v >= PATCH_CORE, `${it.kind} at one of the sward's places, ${v.toFixed(2)} into a patch`); }
    else if (flower && it.haze === 'flowers' && v >= PATCH_CORE) coreMain++;
  }
  assert.ok(dense > coreMain * 0.5 && dense < coreMain * 2.5, `${dense} flowers at the sward's places in the cores, ${coreMain} at the things'`);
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
  let alone = 0, joined = 0, rimAlone = 0, rimJoined = 0, lone = 0, plain = 0, sownLone = 0;
  for (let q = -10; q < 10; q++) for (let r = -10; r < 10; r++) {
    const t = tile(q, r, 'grassland');
    const count = (same) => { let all = 0, rim = 0; for (const it of scatterOf(t, { same })) { if (!flowerKinds.includes(it.kind) || !(patchAt(it.x, it.y, layer, share, size) > PATCH_CORE)) continue; all++; const d = Math.hypot(it.x - t.x, (it.y - t.y) / FLATTEN); if (d > apothem - PATCH_FADE * RADIUS * 0.3) rim++; } return [all, rim]; };
    // (the land beyond two edges is this tile's kind, beyond the four others another; beyond all six this tile's)
    const [a0, r0] = count(e => e === 4 || e === 5), [a1, r1] = count(() => true);
    alone += a0; rimAlone += r0; joined += a1; rimJoined += r1;
    // a hex over none of whose edges a patch runs on carries none — a round of flowers in the middle of one hex
    // among fields was "a flower tile", the twelfth check —, and is the meadow it would be without patches
    const byItself = scatterOf(t, { same: () => false });
    sownLone += byItself.filter(it => it.haze).length;
    lone += byItself.filter(it => flowerKinds.includes(it.kind)).length; plain += byItself.filter(it => it.kind !== 'sward').length;
  }
  // (a hex in a pocket carries its patch thin — as much thinner as it has fewer than `PATCH_POCKET` edges a patch
  // may run on over: sown thick, the one free hex beside a keep was a flower tile inside its own border, the
  // thirteenth check — and thins toward the edges it may not cross)
  assert.ok(PATCH_POCKET >= 3 && PATCH_POCKET <= 6);
  assert.ok(joined > 100 && alone < joined * (2 / PATCH_POCKET) * 0.9 && alone > joined * 0.08, `${alone} of ${joined} flowers of a patch are left where the land beyond four edges of the hex is another kind`);
  assert.ok(rimAlone < rimJoined * 0.45, `${rimAlone} of ${rimJoined} at the hex's rim`);
  assert.equal(sownLone, 0, 'a hex by itself carries no patch');
  assert.ok(plain > 1000 && lone / plain < 0.1, `${lone} of ${plain} things on hexes by themselves are flowers: the mix's own few`);
});

test('a patch is laid where it lies across hexes: a hex lays it as thick as its cores lie on the next hex over an edge it may cross', () => {
  // (a patch's core in one hex, and beyond that hex's edges a lake, a field, two sites nobody holds: what it sowed
  // gathered in the one hex — "a flower tile" beside a keep, through four checks of the photographs)
  assert.ok(PATCH_ACROSS.none >= 0.1 && PATCH_ACROSS.none < PATCH_ACROSS.full && PATCH_ACROSS.full <= 0.45);
  // how thick, by the two shares: not at all, at its full, between the two as much thinner; a hex that lies in no
  // core lays a patch's rim as it is
  assert.ok(acrossOf(0.8, 0) === 0 && acrossOf(0.8, 0.8 * PATCH_ACROSS.none) < 1e-9);
  assert.ok(acrossOf(0.8, 0.8 * PATCH_ACROSS.full) > 1 - 1e-9 && acrossOf(0.8, 0.9) === 1);
  assert.ok(Math.abs(acrossOf(0.8, 0.8 * (PATCH_ACROSS.none + PATCH_ACROSS.full) / 2) - 0.5) < 1e-9);
  assert.equal(acrossOf(0, 0), 1); assert.equal(acrossOf(0, 0.7), 1);
  // `coreShare`: what share of a hex of the board lies in a patch's core — the same every time, and about what a
  // finer reading of the hex gives
  const SQ3 = Math.sqrt(3), mid = (q, r) => [SQ3 * RADIUS * (q + r / 2), 1.5 * RADIUS * r], WAYS = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]];
  const [, share, , size] = SCATTER.grassland.patches[0], layer = Object.keys(SCATTER).indexOf('grassland') * 7;
  let inCores = 0, off = 0, lowest = Infinity;
  for (let q = -10; q <= 10; q++) for (let r = -10; r <= 10; r++) {
    const own = coreShare(q, r, layer, share, size);
    assert.ok(own >= 0 && own <= 1);
    assert.equal(coreShare(q, r, layer, share, size), own);
    const [hx, hy] = mid(q, r);
    let all = 0, core = 0;
    for (let dx = -RADIUS; dx <= RADIUS; dx += 4) for (let dy = -RADIUS; dy <= RADIUS; dy += 4) {
      if (Math.abs(dx) > (SQ3 / 2) * RADIUS || Math.abs(dy) > RADIUS - Math.abs(dx) / SQ3) continue;
      all++; if (patchAt(hx + dx, (hy + dy) * FLATTEN, layer, share, size) >= PATCH_CORE) core++;
    }
    off = Math.max(off, Math.abs(own - core / all));
    if (!(own > 0)) continue;
    inCores++;
    lowest = Math.min(lowest, Math.max(...WAYS.map(([dq, dr]) => coreShare(q + dq, r + dr, layer, share, size))) / own);
  }
  assert.ok(off < 0.2, `a hex read at a few points is at most ${off.toFixed(2)} off a finer reading of it`);
  assert.ok(inCores > 60, `${inCores} hexes lie in a core`);
  // a patch's middle lies on a corner of the hexes, so in a country that is one kind of land no hex has a core to
  // itself: the next hex lies in it half as much at the least. Every hex lays its patches at their full there — the
  // country is what it was before this rule
  assert.ok(lowest > PATCH_ACROSS.full + 0.05, `the least a next hex lies in a core, against the hex itself: ${lowest.toFixed(2)}`);
  // (this file's tiles lie on the board's hexes to within a few px and are numbered from a tile of their own: the hex
  // of the board a tile is — the one with the nearest middle — is the tile's own (q, r) and one offset for all of them)
  const hexIn = (x, y) => {
    let best = null, near = Infinity;
    const r0 = Math.round(y / (1.5 * RADIUS));
    for (let r = r0 - 1; r <= r0 + 1; r++) { const q0 = Math.round(x / (SQ3 * RADIUS) - r / 2); for (let q = q0 - 1; q <= q0 + 1; q++) { const [hx, hy] = mid(q, r), d = Math.hypot(x - hx, y - hy); if (d < near) { near = d; best = [q, r]; } } }
    return best;
  };
  const [oq, or] = hexIn(300, 200 / FLATTEN);
  for (let q = -9; q <= 9; q += 3) for (let r = -9; r <= 9; r += 3) { const t = tile(q, r, 'grassland'); assert.deepEqual(hexIn(t.x, t.y / FLATTEN), [q + oq, r + or]); }
  // a hex that lies in a core, where a patch may cross only toward hexes that hardly lie in it (the others are a lake,
  // a field, a site): nothing of the patch of flowers is laid there — and where no other patch sows either, the hex is
  // the meadow it would be without patches. Let the patch cross one more edge, toward a hex that lies in the core as
  // well, and it is laid
  const sown = list => list.filter(it => it.haze === 'flowers').length;
  let alone = 0, plain = 0, joined = 0, laid = 0;
  for (let q = -8; q <= 8; q++) for (let r = -8; r <= 8; r++) {
    const t = tile(q, r, 'grassland'), own = coreShare(q + oq, r + or, layer, share, size);
    if (own < 0.3) continue;
    const next = WAYS.map(([dq, dr]) => coreShare(q + oq + dq, r + or + dr, layer, share, size));
    const thin = next.map(v => v < own * PATCH_ACROSS.none * 0.9), thick = next.findIndex(v => v >= own * PATCH_ACROSS.full);
    if (!thin.some(Boolean) || thick < 0) continue;
    const byItself = scatterOf(t, { same: e => thin[e] });
    assert.equal(sown(byItself), 0, `${sown(byItself)} flowers of a patch on a hex that has its core to itself`);
    alone++;
    if (!byItself.some(it => it.haze)) { plain++; assert.deepEqual(byItself, scatterOf(t, { same: () => false })); }
    const across = sown(scatterOf(t, { same: e => thin[e] || e === thick }));
    if (across > 0) joined++;
    laid += across;
  }
  assert.ok(alone >= 8 && plain >= 4, `${alone} hexes with a core to themselves, ${plain} of them with no other patch`);
  assert.ok(joined >= alone * 0.7 && laid >= alone * 4, `${joined} of ${alone} lay their patch once it may cross toward the next hex in its core: ${laid} flowers`);
});

test('a patch from afar: its own tone lies under what it has sown, in the ground\'s hues and never in a nation\'s colour', () => {
  // every kind of patch of every land has its haze, and what a patch has sown says which (and nothing else does)
  const patches = new Set(Object.values(SCATTER).flatMap(S => (S.patches ?? []).map(p => p[0])));
  assert.deepEqual([...patches].sort(), Object.keys(HAZE).sort());
  let sown = 0, other = 0;
  for (let q = -8; q < 8; q++) for (let r = -8; r < 8; r++) for (const land of ['grassland', 'plains', 'hills']) for (const it of scatterOf(tile(q, r, land))) {
    if (!it.haze) { other++; continue; }
    sown++;
    assert.ok(HAZE[it.haze], it.haze);
    // (a patch's thing lies in its patch: the haze has the patch's own shape, and thins where the patch does)
    assert.ok(it.haze === 'flowers' ? ['daisy', 'buttercup', 'campion', 'bluebell', 'marigold'].includes(it.kind) : it.kind === it.haze, `${it.kind} sown by a patch of ${it.haze}`);
  }
  assert.ok(sown > 500 && other > sown, `${sown} things sown by patches, ${other} by none`);
  // soft, and of the ground: a haze is no stronger than a third at its middle (at a sixth nobody saw one: the
  // twelfth check), wider than the things are apart (the dabs of a patch run into one another), and its colour is
  // the ground's own — a green, a pale straw. A soft red, yellow, blue, purple or orange lying on the land is a
  // nation's colour: the map's sign for whose the land is
  const hsl = ([r, g, b]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn; const h = c === 0 ? 0 : mx === r ? (((g - b) / c) % 6 + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4; return [h * 60, c]; };
  const nations = NATION_FILL.map(hex => { const n = parseInt(hex.slice(1), 16); return hsl([(n >> 16) & 255, (n >> 8) & 255, n & 255]); });
  for (const [name, [rgb, a, rx, ry]] of Object.entries(HAZE)) {
    assert.ok(a >= 0.15 && a <= 0.32, `${name}: ${a}`);
    // (a dab as wide as two things are apart, so that the dabs of a patch are one tone and not a sprinkle of spots;
    // and narrower than a third of a hex radius: a patch's tone ends where its things do)
    assert.ok(rx >= 9 && rx <= 14 && ry > 4 && ry < rx, `${name}: ${rx} by ${ry}`);
    const [hue, chroma] = hsl(rgb.split(',').map(Number));
    assert.ok(chroma <= 90, `${name}: a soft colour (${chroma})`);
    for (const [nh, nc] of nations) { if (nc < 60) continue; const off = Math.min(Math.abs(hue - nh), 360 - Math.abs(hue - nh)); assert.ok(off > 15 || chroma <= 48, `${name}: its hue ${hue.toFixed(0)}° is ${off.toFixed(0)}° from a nation's ${nh.toFixed(0)}°, at ${chroma} of colour`); }
  }
});
