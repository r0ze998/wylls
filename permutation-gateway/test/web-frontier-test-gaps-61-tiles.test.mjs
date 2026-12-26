// test-gaps-61 (2026-12-09): what the tile-fx PR's own test let through (tiles-all #613 / tile-fx #623). Every break
// below survived the CI test lists: a hidden page still painted, distant fog drew effects, the 30 px floor was only read
// back from the module (so changing it to 3 passed), reduced motion still asked for frames, `enable(false)` was ignored,
// and a zero-width canvas still painted. tilefx.mjs's own header claims each of these; the tests hold them.
// Key-free: tilefx.mjs + map.mjs only, a counting fake 2D context, no DOM, no timers left running.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installTileFx, paintTileFxOver, setTileFxBiome } from '../../permutation-server/web/frontier/map/tilefx.mjs';

const R = 44, SQRT3 = Math.sqrt(3), FL = 0.76;
const tileAt = (q, r, name, more = {}) => ({ q, r, x: SQRT3 * R * (q + r / 2), y: R * 1.5 * r * FL, name, cloud: false, lv: 3, fog: 'clear', ...more });
function fakeCtx() {
  return new Proxy({}, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      return () => {};
    },
    set(o, k, v) { o[k] = v; return true; },
  });
}
const view = (over = {}) => ({ t: 3.7, zoom: 1, px: 1, mode: 'full', view: { x: 0, y: 0, zoom: 1 }, size: { width: 1440, height: 900 }, invalidate() {}, ...over });
const camps = () => [tileAt(0, 0, 'plains', { camp: true }), tileAt(1, 0, 'plains', { camp: true })];

/** The engine's two painters, with setTimeout counted and never run (no timer outlives the test). */
function withEngine(fn) {
  const painters = {}, fx = { onPaint(layer, f) { painters[layer] = f; return () => { delete painters[layer]; }; } };
  const realSet = globalThis.setTimeout, realClear = globalThis.clearTimeout;
  const timers = [];
  globalThis.setTimeout = (f, ms) => { timers.push(ms); return timers.length; };
  globalThis.clearTimeout = () => {};
  const h = installTileFx(fx, { now: () => 0 });
  const both = st => painters.ground(fakeCtx(), st) + painters.over(fakeCtx(), st);
  try { return fn({ h, both, timers }); } finally { h.off(); globalThis.setTimeout = realSet; globalThis.clearTimeout = realClear; }
}

test('a hidden page paints no tile effect (tilefx.mjs header: "a hidden page … nothing")', () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'document');
  withEngine(({ both }) => {
    assert.ok(both(view({ tiles: camps() })) > 0, 'a visible page paints');
    Object.defineProperty(globalThis, 'document', { value: { hidden: true }, configurable: true, writable: true });
    try { assert.equal(both(view({ tiles: camps() })), 0, 'document.hidden: nothing'); }
    finally { if (had) Object.defineProperty(globalThis, 'document', had); else delete globalThis.document; }
  });
});

test('distant fog is not "in sight": no effect on a distant or unopened tile, nor below survey level 3', () => {
  for (const more of [{ fog: 'distant' }, { fog: 'unopened' }, { lv: 2 }, { cloud: true }]) {
    assert.equal(paintTileFxOver(fakeCtx(), view({ tiles: [tileAt(0, 0, 'plains', { camp: true, ...more })] })), 0, JSON.stringify(more));
  }
  assert.equal(paintTileFxOver(fakeCtx(), view({ tiles: [tileAt(0, 0, 'plains', { camp: true, fog: 'clear' })] })), 1, 'a clear tile in sight draws');
});

test('the far view: nothing under 30 screen px of hex radius (the documented floor, not the module\'s own constant)', () => {
  withEngine(({ both }) => {
    assert.equal(both(view({ tiles: camps(), zoom: 29 / R })), 0, '29 px: nothing');
    assert.equal(both(view({ tiles: camps(), zoom: 10 / R })), 0, '10 px (the far bitmap view): nothing');
    assert.ok(both(view({ tiles: camps(), zoom: 30.5 / R })) > 0, '30.5 px: drawn (a phone at zoom 0.75 has them, 33 px)');
    assert.ok(both(view({ tiles: camps(), zoom: 0.75 })) > 0);
  });
});

test('reduced motion: still glows only and no frame is ever asked for; full motion asks for the next one', () => {
  setTileFxBiome(() => 'temperate');
  try {
    withEngine(({ both, timers }) => {
      assert.ok(both(view({ tiles: camps(), mode: 'reduced' })) > 0, 'the camps\' glow is drawn');
      assert.deepEqual(timers, [], 'reduced motion: no timer, the land stands still');
      both(view({ tiles: camps(), mode: 'full' }));
      assert.equal(timers.length, 1, 'full motion: one frame timer');
      assert.ok(timers[0] <= 160, `within TILEFX_FRAME_MS (${timers[0]})`);
    });
  } finally { setTileFxBiome(null); }
});

test('enable(false) stops every effect while the painters stay registered; enable(true) brings them back', () => {
  withEngine(({ h, both }) => {
    h.enable(false);
    assert.equal(both(view({ tiles: camps() })), 0);
    h.enable(true);
    assert.ok(both(view({ tiles: camps() })) > 0);
  });
});

test('a canvas with no width (not laid out yet) paints nothing; Effects off paints nothing', () => {
  withEngine(({ both }) => {
    assert.equal(both(view({ tiles: camps(), size: { width: 0, height: 900 } })), 0);
    assert.equal(both(view({ tiles: camps(), mode: 'off' })), 0);
  });
});
