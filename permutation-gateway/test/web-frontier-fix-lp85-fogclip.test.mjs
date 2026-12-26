// fix-lp85-fogclip (loop-play85 LP85-4; owner r0ze 2026-12-10 10:58 Q-LP85-3 (a)): what stands on the SEEN land (a
// great tree, a landmark, a win path's art, any tall prop — today's and any added later) is clipped to the seen land,
// so it never draws over the fog edge. The fog rules are unchanged (map/survey.mjs levels): props of seen tiles near
// the edge still draw, cut at the seen boundary; nothing new is hidden or shown.
//
// The real painter (map/sprites.mjs SpriteArt.paint, part 'props') on a context that writes down every call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { L2, L3, buildSurvey } from '../../permutation-server/web/frontier/map/survey.mjs';
import { PROVINCE_TILES, provinceCentre } from '../../permutation-server/web/frontier/fgeo.mjs';

const NAMES = ['Grassland', 'Forest', 'Mountain', 'Hills', 'Plains', 'Water'];

// (the relief — a wood's trees, a mountain — is drawn by code into kept canvases: a canvas that draws nothing)
class Scratch {
  constructor(w, h) { this.width = w; this.height = h; }
  getContext() {
    const c = this;
    return (c.ctx ??= new Proxy({ canvas: c, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), getTransform: () => null, measureText: () => ({ width: 10 }), getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) },
      { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true }));
  }
}

async function paintProps({ survey }) {
  const had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = Scratch;
  try { return await paintWith({ survey }); } finally { if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had; }
}
async function paintWith({ survey }) {
  const { SpriteArt } = await import('../../permutation-server/web/frontier/map/sprites.mjs');
  const art = new SpriteArt({ onLoad: () => {}, onTick: () => {} });
  const pics = new Map();
  art.image = (set, size, name) => { const k = `${set}/${name}`; if (!pics.has(k)) pics.set(k, { set, name }); return pics.get(k); };
  // a wood everywhere: each tile stands its tall trees (the great trees of LP85-4 are such code-drawn relief)
  const entry = { p: 2, q: 0, terrain: Array(PROVINCE_TILES).fill(1), sites: [], names: NAMES, rec: null, fog: 'clear', prov: null };
  const calls = [];
  const g = new Proxy({ getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), measureText: () => ({ width: 10 }) }, {
    get: (o, k) => (k in o ? o[k] : (...a) => { calls.push([k, ...(k === 'drawImage' ? [a[0] instanceof Scratch ? 'props/relief' : `${a[0]?.set}/${a[0]?.name}`, a[1], a[2]] : a)]); }),
    set: () => true,
  });
  art.paint(g, [entry], { zoom: 2, sea: true, part: 'props', survey });
  return { calls, tiles: art.modelNow.tiles, byHex: art.modelNow.byHex };
}

// the clip state at each call: depth of save()s, and whether a clip() is in force at that depth or below
function clipTrace(calls) {
  const stack = [false];
  return calls.map(c => {
    if (c[0] === 'save') stack.push(stack[stack.length - 1]);
    else if (c[0] === 'restore') stack.pop();
    else if (c[0] === 'clip') stack[stack.length - 1] = true;
    return { c, clipped: stack[stack.length - 1] };
  });
}

// a viewer that sees round the province's centre (radius 2: 19 tiles in sight), the rest of the province is the chart
const halfSeen = () => { const c = provinceCentre(2, 0); return buildSurvey({ ringsOpen: 4, anchors: [{ q: c.q, r: c.r, radius: 2, level: L3 }], memory: new Set() }); };

test('LP85-4: with the fog, every prop of the seen land is drawn inside a clip made of the seen tiles alone', async () => {
  const survey = halfSeen();
  const { calls, tiles } = await paintProps({ survey });
  const seen = tiles.filter(t => !t.cloud && t.lv >= L2), chart = tiles.filter(t => !t.cloud && t.lv < L2);
  assert.ok(seen.length >= 19 && chart.length > 0, `a province half seen (${seen.length} seen, ${chart.length} chart)`);
  const trace = clipTrace(calls);
  const props = trace.filter(x => x.c[0] === 'drawImage' && x.c[1].startsWith('props/'));
  assert.ok(props.length >= seen.length, 'each seen tile stands its prop');
  assert.deepEqual(props.filter(x => !x.clipped).map(x => x.c[1]), [], 'no prop of the seen land is drawn unclipped');
  // the clip's path: one hexagon per seen tile (its six corners), none of a chart tile
  const ci = calls.findIndex(c => c[0] === 'clip');
  assert.ok(ci > 0, 'a clip');
  let bi = ci; while (bi >= 0 && calls[bi][0] !== 'beginPath') bi--;
  const path = calls.slice(bi + 1, ci);
  const moves = path.filter(c => c[0] === 'moveTo'), lines = path.filter(c => c[0] === 'lineTo');
  assert.equal(moves.length, seen.length, 'one closed hexagon a seen tile');
  assert.equal(lines.length, seen.length * 5);
  // (a hexagon's first corner, as map.mjs hexPoints: 30° above the east, radius 44, flattened 0.76)
  const first = t => `${(t.x + Math.cos(-Math.PI / 6) * 44).toFixed(3)},${(t.y + Math.sin(-Math.PI / 6) * 44 * 0.76).toFixed(3)}`;
  const moved = new Set(moves.map(([, x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`));
  assert.deepEqual([...moved].sort(), seen.map(first).sort(), 'the path is the seen tiles, every one');
  for (const t of chart) assert.ok(!moved.has(first(t)), `no chart tile (${t.q},${t.r}) in the path`);
  // the clip is undone: every save() has its restore() by the end of the pass
  assert.equal(calls.filter(c => c[0] === 'save').length, calls.filter(c => c[0] === 'restore').length);
  assert.equal(trace[trace.length - 1].clipped, false, 'the context ends unclipped');
});

test('LP85-4: one clip a pass, its path kept with the model; the whole province seen still clips at its rim', async () => {
  const { seenFence } = await import('../../permutation-server/web/frontier/map/sprites.mjs');
  // the whole province in sight (radius 4 round its centre); past it no tile is in the picture (not seen)
  const c = provinceCentre(2, 0);
  const survey = buildSurvey({ ringsOpen: 4, anchors: [{ q: c.q, r: c.r, radius: 4, level: L3 }], memory: new Set() });
  const { calls, tiles } = await paintProps({ survey });
  assert.equal(tiles.filter(t => t.lv >= L2).length, PROVINCE_TILES);
  assert.equal(seenFence(tiles), seenFence(tiles), 'kept with the model');
  assert.equal(calls.filter(x => x[0] === 'clip').length, 1, 'one clip for the pass (a clip toggled near the edge measured slower)');
  const props = clipTrace(calls).filter(x => x.c[0] === 'drawImage' && x.c[1].startsWith('props/'));
  assert.ok(props.length > 0 && props.every(x => x.clipped));
  assert.equal(calls.filter(x => x[0] === 'save').length, calls.filter(x => x[0] === 'restore').length);
});

test('LP85-4: no fog (no survey, or the survey shows everything) → no clip; the props are drawn exactly as before', async () => {
  for (const survey of [null, buildSurvey({ ringsOpen: 4, showAll: true })]) {
    const { calls } = await paintProps({ survey });
    assert.equal(calls.filter(c => c[0] === 'clip').length, 0, survey ? 'showAll' : 'no survey');
    assert.ok(calls.some(c => c[0] === 'drawImage' && c[1].startsWith('props/')));
  }
});

test('LP85-4: the clip is in the props pass itself (any prop painter added later is inside it), the fog rules untouched', () => {
  const src = fs.readFileSync(new URL('../../permutation-server/web/frontier/map/sprites.mjs', import.meta.url), 'utf8');
  const pass = src.indexOf('// pass 2: props, holdings, cloud sea');
  assert.ok(pass > 0);
  const body = src.slice(pass, pass + 1600);
  assert.match(body, /if \(fence\) \{ g\.save\(\); fence\.clip\(g\); \}/, 'the pass opens the seen-land clip');
  assert.match(body, /if \(fence\) for \(const t of tiles\) if \(seenT\(t\)\) propsOf\(t\);/, 'the seen tiles\' props inside it');
  assert.match(body, /bigOf\(e\);[^\n]*\n    if \(fence\) g\.restore\(\);/, 'undone after the villages and the headline buildings');
  // the survey's levels and the fog's switches are not touched by this fix
  const survey = fs.readFileSync(new URL('../../permutation-server/web/frontier/map/survey.mjs', import.meta.url), 'utf8');
  assert.ok(!survey.includes('seenFence'));
});
