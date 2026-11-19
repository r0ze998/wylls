// The living map's detail on the relief (permutation-server/web/frontier/living/detail/relief.mjs, through the seam
// in map/relief.mjs).
// The rules held here: a finer picture never moves the coarser one (the seam draws after the piece and from a stream
// of its own); nothing is drawn where a piece is too small for it; a picture is the same every time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RELIEF_DETAIL, RELIEF_FINE, tint } from '../../permutation-server/web/frontier/living/detail/relief.mjs';
import { paintMountain, paintTree, setReliefDetail } from '../../permutation-server/web/frontier/map/relief.mjs';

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
  assert.deepEqual(Object.keys(RELIEF_DETAIL).sort(), ['fir', 'leaf', 'mountain', 'peak']);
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

test('a finer picture does not move the coarser one: the piece draws the same with and without its detail, and the detail the same every time', () => {
  const draw = (fn) => { const g = recorder(); fn(g); return g.calls; };
  try {
    for (const v of [0, 1, 2]) {
      setReliefDetail(null);
      const bare = draw(g => paintMountain(g, 0, 0, 200, { variant: v }));
      // (hooks that draw nothing: the piece's own calls are the same, call for call)
      setReliefDetail({ peak() {}, mountain() {}, fir() {}, leaf() {} });
      assert.deepEqual(draw(g => paintMountain(g, 0, 0, 200, { variant: v })), bare, `massif ${v}`);
      setReliefDetail(RELIEF_DETAIL);
      const fine = draw(g => paintMountain(g, 0, 0, 200, { variant: v })), again = draw(g => paintMountain(g, 0, 0, 200, { variant: v }));
      assert.deepEqual(fine, again, `massif ${v}: the same picture twice`);
      assert.ok(fine.length > bare.length + 40, `massif ${v}: ${fine.length - bare.length} calls of detail`);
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
    }
  } finally { setReliefDetail(null); }
});
