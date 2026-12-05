// The living map's detail on the relief (permutation-server/web/frontier/living/detail/relief.mjs, through the seam
// in map/relief.mjs).
// The rules held here: a finer picture never moves the coarser one (the seam draws after the piece and from a stream
// of its own); nothing is drawn where a piece is too small for it; a picture is the same every time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RELIEF_DETAIL, RELIEF_FINE, tint } from '../../permutation-server/web/frontier/living/detail/relief.mjs';
import { paintMountain, paintTree, setReliefDetail } from '../../permutation-server/web/frontier/map/relief.mjs';
import { checked, context, given, lent, markKey, within } from './living-context-fixtures.mjs';

/** A context that takes any call and remembers its name; gradients are things that take stops. */
function recorder() {
  const calls = [], stops = { addColorStop() {} };
  const g = new Proxy({ calls }, {
    get: (t, k) => (k in t ? t[k] : typeof k !== 'string' ? undefined : k.startsWith('create') ? () => stops : k === 'getTransform' || k === 'measureText' ? undefined : (...a) => { calls.push(k); }),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return g;
}

test('a colour of the relief\'s palettes is read in both the ways they are written', () => {
  assert.equal(tint('#567e3f', 0.3), 'rgba(86,126,63,0.3)');
  assert.equal(tint('rgb(80,126,71)', 0.3), 'rgba(80,126,71,0.3)');
  assert.equal(tint('rgb(80, 126, 71)', 1), 'rgba(80,126,71,1)');
  assert.match(tint('nonsense', 0.5), /^rgba\(\d+,\d+,\d+,0\.5\)$/);
});

test('the relief\'s detail names the four pieces, draws nothing on a piece too small for it, and never throws', () => {
  // (`grain(u)`: the relief painter leaves out its own thin lines down the faces of a peak large enough for the planes)
  assert.deepEqual(Object.keys(RELIEF_DETAIL).sort(), ['fir', 'grain', 'leaf', 'mountain', 'peak']);
  assert.equal(RELIEF_DETAIL.grain(RELIEF_FINE.facets), false);
  assert.equal(RELIEF_DETAIL.grain(RELIEF_FINE.facets - 1), true);
  assert.ok(RELIEF_FINE.boughs < RELIEF_FINE.needles && RELIEF_FINE.facets < RELIEF_FINE.strata);
  const quiet = new Proxy({}, { get: (t, k) => (k === 'save' || k === 'restore' ? () => {} : () => { throw new Error(`drew ${String(k)}`); }) });
  const line = [[0, 0], [10, 40], [20, 80]], pal = { lit: '#86a548', mid: '#658a3d', shade: '#4b7032', deep: '#335126' };
  assert.doesNotThrow(() => RELIEF_DETAIL.peak(quiet, { u: RELIEF_FINE.facets - 1, w: 30, h: 60, sx: 0, L: line, Rr: line, ridge: line, snow: null, n: 7 }));
  assert.doesNotThrow(() => RELIEF_DETAIL.mountain(quiet, { x: 0, y: 0, u: RELIEF_FINE.facets - 1, v: 0 }));
  assert.doesNotThrow(() => RELIEF_DETAIL.fir(quiet, { u: RELIEF_FINE.boughs - 1, x: 0, ty: -30, yb: 0, ww: 12, c: pal, i: 0, tiers: 3, v: 0 }));
  assert.doesNotThrow(() => RELIEF_DETAIL.leaf(quiet, { u: RELIEF_FINE.boughs - 1, x: 0, cy: -20, r: 10, lobes: [[0, 0, 1]], c: pal, v: 0 }));
  // a context that cannot draw an ellipse (a recorder of an older kind): the pieces that need one draw nothing
  assert.doesNotThrow(() => RELIEF_DETAIL.peak({ save() {}, restore() {} }, { u: 200, w: 30, h: 60, sx: 0, L: line, Rr: line, ridge: line, snow: null, n: 7 }));
});

test('tone, not line: the detail of a peak and of a crown strokes nothing — planes and soft patches only', () => {
  const line = [[0, 0], [10, 40], [20, 80], [30, 120], [40, 160]], ridge = [[0, 0], [2, 40], [4, 80], [6, 120], [8, 160]], left = line.map(([x, y]) => [-x * 2, y]);
  const pal = { lit: '#86a548', mid: '#658a3d', shade: '#4b7032', deep: '#335126' };
  const g = recorder();
  RELIEF_DETAIL.peak(g, { u: 200, w: 80, h: 160, sx: 0, L: left, Rr: line.map(([x, y]) => [x * 2, y]), ridge, snow: { lit: [[0, 0], [-8, 20], [0, 24]], shaded: [[0, 0], [8, 20], [0, 24]] }, n: 7 });
  assert.ok(g.calls.filter(k => k === 'fill').length > 20, 'planes are laid');
  assert.ok(!g.calls.includes('stroke'), 'and no line is drawn on the rock');
  assert.equal(g.calls.filter(k => k === 'save').length, g.calls.filter(k => k === 'restore').length);
  const c = recorder();
  RELIEF_DETAIL.leaf(c, { u: 200, x: 0, cy: -60, r: 40, lobes: [[0.5, 0.2, 0.74], [-0.5, 0.2, 0.78], [0, 0, 1], [-0.3, -0.5, 0.74]], c: pal, v: 1 });
  assert.ok(c.calls.filter(k => k === 'fill').length > 20);
  assert.ok(!c.calls.includes('stroke'), 'no arc is drawn round a leaf');
  // a fir's needles are short strokes, and there are no more of them than a tier can carry
  const f = recorder();
  RELIEF_DETAIL.fir(f, { u: 200, x: 0, ty: -60, yb: 0, ww: 30, c: pal, i: 0, tiers: 3, v: 0 });
  const strokes = f.calls.filter(k => k === 'stroke').length;
  assert.ok(strokes >= 8 && strokes <= 24, `${strokes} needles on a tier`);
  assert.ok(!f.calls.includes('quadraticCurveTo'), 'no bough is drawn whole, from stem to hem');
});

test('a finer picture does not move the coarser one: the piece draws the same with and without its detail, and the detail the same every time', () => {
  const draw = (fn) => { const g = recorder(); fn(g); return g.calls; };
  try {
    for (const v of [0, 1, 2]) {
      setReliefDetail(null);
      const bare = draw(g => paintMountain(g, 0, 0, 200, { variant: v }));
      // (hooks that draw nothing: the piece's own calls are the same, call for call)
      setReliefDetail({ peak() {}, mountain() {}, fir() {}, leaf() {} });
      assert.deepEqual(draw(g => paintMountain(g, 0, 0, 200, { variant: v })), bare, `massif ${v}`);
      // (and hooks that ask for no grain: the peak's own lines are not drawn, and nothing else of the piece changes —
      // the calls that are left are the piece's own in the same order, so its form has not moved)
      setReliefDetail({ peak() {}, mountain() {}, fir() {}, leaf() {}, grain: false });
      const plain = draw(g => paintMountain(g, 0, 0, 200, { variant: v }));
      assert.ok(plain.filter(k => k === 'stroke').length < bare.filter(k => k === 'stroke').length - 60, `massif ${v}: the grain is left out`);
      let at = 0;
      for (const k of plain) { at = bare.indexOf(k, at); assert.ok(at >= 0, `massif ${v}: a call the piece does not make`); at++; }
      setReliefDetail(RELIEF_DETAIL);
      const fine = draw(g => paintMountain(g, 0, 0, 200, { variant: v })), again = draw(g => paintMountain(g, 0, 0, 200, { variant: v }));
      assert.deepEqual(fine, again, `massif ${v}: the same picture twice`);
      assert.ok(fine.filter(k => k === 'fill').length > plain.filter(k => k === 'fill').length + 40, `massif ${v}: ${fine.filter(k => k === 'fill').length - plain.filter(k => k === 'fill').length} planes and patches of detail`);
      // small: only what the piece itself draws
      const small = draw(g => paintMountain(g, 0, 0, RELIEF_FINE.facets - 20, { variant: v }));
      setReliefDetail(null);
      assert.equal(small.length, draw(g => paintMountain(g, 0, 0, RELIEF_FINE.facets - 20, { variant: v })).length);
      for (const kind of ['fir', 'leaf']) {
        setReliefDetail(null);
        const t0 = draw(g => paintTree(g, 0, 0, 160, { kind, variant: v }));
        setReliefDetail(RELIEF_DETAIL);
        const t1 = draw(g => paintTree(g, 0, 0, 160, { kind, variant: v }));
        assert.ok(t1.length > t0.length + 10, `${kind} ${v}`);
        assert.deepEqual(t1, draw(g => paintTree(g, 0, 0, 160, { kind, variant: v })));
      }
      // and mark for mark: each stroke and fill of the piece's own — where it lies on the device, under which
      // transform, clips, alpha and compositing, in what paint — is in the finer picture, in its order (the detail
      // draws between them and over them, and moves none of them)
      const marks = (detail, paint) => { setReliefDetail(detail); const g = context(); paint(g); return g.marks.map(markKey); };
      const none = { peak() {}, mountain() {}, fir() {}, leaf() {}, grain: RELIEF_DETAIL.grain };
      for (const [name, paint] of [['massif', u => g => paintMountain(g, 0, 0, u, { variant: v })], ['fir', u => g => paintTree(g, 0, 0, u, { kind: 'fir', variant: v })], ['leaf', u => g => paintTree(g, 0, 0, u, { kind: 'leaf', variant: v })]]) for (const u of [160, 300]) {
        const own = marks(none, paint(u)), fine = marks(RELIEF_DETAIL, paint(u));
        assert.ok(fine.length > own.length, `${name} ${v} at ${u}: the detail draws`);
        assert.ok(within(own, fine), `${name} ${v} at ${u}: a stroke or a fill of the piece's own is not in the finer picture as it is in its own`);
      }
    }
  } finally { setReliefDetail(null); }
});

test('the relief\'s detail gives back the context it is lent as it found it, and draws where its massif or its tree stands: moved, the same picture moved', () => {
  // (all that a canvas keeps between calls: the transform, the saves, the clips, alpha, compositing, the line's ends,
  // the styles; lent as a caller lends a context, saved once. And each of the detail's painters checked as the relief
  // painter calls it, between two strokes of the piece's own)
  setReliefDetail(checked(RELIEF_DETAIL, 'the relief\'s detail'));
  try {
    for (const u of [40, 120, 300]) for (const v of [0, 1, 2]) for (const [name, paint] of [['massif', (g, x, y) => paintMountain(g, x, y, u, { variant: v })], ['fir', (g, x, y) => paintTree(g, x, y, u, { kind: 'fir', variant: v })], ['leaf', (g, x, y) => paintTree(g, x, y, u, { kind: 'leaf', variant: v })]]) {
      const here = given(lent([1.5, 0, 0, 1.5, 3, 2]), g => paint(g, 0, 0), `${name} ${u} ${v}`);
      const there = given(lent([1.5, 0, 0, 1.5, 3, 2]), g => paint(g, 70, -40), `${name} ${u} ${v}, moved`);
      assert.equal(there.length, here.length, `${name} ${u} ${v}`);
      there.forEach((m, i) => m.box.forEach((n, j) => assert.ok(Math.abs(n - here[i].box[j] - (j % 2 ? -60 : 105)) < 1e-6, `${name} ${u} ${v}: a part of it does not move with it`)));
    }
  } finally { setReliefDetail(null); }
});
