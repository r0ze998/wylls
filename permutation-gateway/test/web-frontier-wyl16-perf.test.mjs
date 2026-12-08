// wyl16-perf: the battle scene's cheap paths (no visual change).
//  - fx/engine.mjs: the top canvas is cleared once when nothing is live and then left alone (a clear is a change, and a
//    change of a canvas on the tilted stage makes the software compositor draw the whole picture again); it carries
//    `data-blank` while it is empty (fx.css hides it), never while an effect is on it.
//  - fx/battle.mjs dimStill: the spotlight dim is painted once at full strength and laid at its strength each frame;
//    a geometry that changed in the last frame draws directly; proxies and the A/B seam fall back to the gradient.
//  - the CSS that takes the blank canvases out of the picture, and the opaque ground laid with source-over.
// Measured with permutation-gateway/demo/perf-battle.mjs (frame times) and perf-battle-stills.mjs (same-page on/off).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createClock } from '../../permutation-server/web/frontier/fx/clock.mjs';
import { createBus } from '../../permutation-server/web/frontier/fx/bus.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';
import { installEffects } from '../../permutation-server/web/frontier/fx/effects.mjs';
import { dimStill, dropDimStill } from '../../permutation-server/web/frontier/fx/battle.mjs';

const WEB = new URL('../../permutation-server/web/', import.meta.url);
const src = p => readFileSync(new URL(p, WEB), 'utf8');

/** A 2D context that records its calls and does nothing. */
function recCtx(extra = {}) {
  const calls = [];
  const noop = () => {};
  return new Proxy({ calls, ...extra }, {
    get: (o, k) => {
      if (k in o) return o[k];
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop: noop });
      return (...a) => { calls.push([k, ...a]); };
    },
    set: (o, k, v) => { o[k] = v; return true; },
  });
}
/** The smallest page the engine mounts on: a map canvas, the top canvas and #fx-hud made by script. */
function fakePage() {
  const made = [];
  const el = tag => {
    const e = {
      tag, id: '', className: '', hidden: false, dataset: {}, children: [], parent: null, textContent: '', width: 0, height: 0,
      style: { setProperty: () => {}, getPropertyValue: () => '' }, setAttribute: () => {}, getAttribute: () => null,
      append(...kids) { for (const k of kids) { k.parent = e; e.children.push(k); } },
      after(k) { k.parent = e.parent; e.parent?.children.push(k); },
      remove() { const l = e.parent?.children ?? []; const i = l.indexOf(e); if (i >= 0) l.splice(i, 1); e.parent = null; },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
      offsetLeft: 0, offsetTop: 0, clientWidth: 800, clientHeight: 600,
      getContext: () => (e.ctx ??= recCtx()), querySelector: () => null,
    };
    made.push(e);
    return e;
  };
  const doc = { createElement: el, head: el('head'), body: el('body'), getElementById: id => made.find(e => e.id === id && e.parent) ?? null, querySelector: () => null, defaultView: null };
  const main = el('main'); doc.body.append(main);
  const canvas = el('canvas'); canvas.id = 'frontier-map'; main.append(canvas);
  for (const e of made) e.ownerDocument = doc;
  const mk = doc.createElement; doc.createElement = t => { const e = mk(t); e.ownerDocument = doc; return e; };
  return { canvas };
}

test('wyl16-perf engine: an empty top canvas is cleared once, then left alone and marked data-blank; ink takes the mark off', () => {
  const { canvas } = fakePage();
  const raf = globalThis.requestAnimationFrame, caf = globalThis.cancelAnimationFrame;
  const queue = [];
  globalThis.requestAnimationFrame = fn => { queue.push(fn); return queue.length; };
  globalThis.cancelAnimationFrame = () => {};
  try {
    let ms = 1000; const clock = createClock({ now: () => ms }); clock.now();
    const eng = installEffects(createEngine({ clock, motion: () => 'full', bus: createBus() }));
    const map = { view: { x: 0, y: 0, zoom: 1 }, lod: 'world', art: null, size: () => ({ width: 800, height: 600 }), invalidate: () => {} };
    eng.mount({ map, canvas });
    const top = eng.top, clears = () => top.ctx.calls.filter(c => c[0] === 'clearRect').length;
    // the first frame with nothing live: one clear (the canvas was never known clear), then the mark
    eng.frame();
    assert.equal(clears(), 1);
    assert.equal(top.dataset.blank, '1', 'an empty top canvas is out of the picture');
    for (let i = 0; i < 5; i++) { ms += 16; eng.frame(); }
    assert.equal(clears(), 1, 'a clear canvas is not cleared again: a clear is a change the compositor answers');
    // an effect: cleared and drawn every frame while it lives, the mark is off
    eng.play('spark', { x: 0, y: 0, seed: 'wyl16-perf' });
    ms += 16; eng.frame();
    assert.equal(clears(), 2);
    assert.equal(top.dataset.blank, undefined, 'a canvas with ink on it is in the picture');
    ms += 16; eng.frame();
    assert.equal(clears(), 3, 'every live frame starts from a clear canvas');
    // everything over: one last clear, the mark again, and no more clears
    for (let i = 0; i < 200 && eng.live().live; i++) { ms += 50; eng.frame(); }
    ms += 16; eng.frame();
    const after = clears();
    assert.equal(top.dataset.blank, '1');
    for (let i = 0; i < 5; i++) { ms += 16; eng.frame(); }
    assert.equal(clears(), after, 'cleared once after the last effect, then left alone');
    eng.unmount();
  } finally { globalThis.requestAnimationFrame = raf; globalThis.cancelAnimationFrame = caf; }
});

test('wyl16-perf dimStill: painted once per geometry at full strength, laid at the strength; a moving geometry and proxies draw directly', () => {
  const OC = globalThis.OffscreenCanvas;
  const made = [];
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; this.g = recCtx(); made.push(this); } getContext() { return this.g; } };
  try {
    dropDimStill();
    const target = (m = { a: 1.4, b: 0, c: 0, d: 1.4, e: 10, f: 20 }) => recCtx({ canvas: { width: 280, height: 140 }, globalAlpha: 1, getTransform: () => m });
    const rect = [-10, -10, 220, 120];
    let ctx = target();
    assert.equal(dimStill(ctx, 50, 40, 30, rect, 0.5), false, 'a geometry seen once is drawn directly (it may be a flight)');
    ctx = target();
    assert.equal(dimStill(ctx, 50, 40, 30, rect, 0.5), true, 'seen twice in a row: the still is made and laid');
    assert.equal(made.length, 1);
    const still = made[0];
    assert.deepEqual([still.width, still.height], [280, 140], 'as large as the target canvas');
    const fills = () => still.g.calls.filter(c => c[0] === 'fillRect');
    assert.equal(fills().length, 1);
    assert.deepEqual(fills()[0].slice(1), rect, 'the same rectangle through the same transform');
    assert.deepEqual(still.g.calls.find(c => c[0] === 'setTransform' && c[1] !== 1).slice(1), [1.4, 0, 0, 1.4, 10, 20]);
    const laid = ctx.calls.find(c => c[0] === 'drawImage');
    assert.ok(laid && laid[1] === still && laid[2] === 0 && laid[3] === 0, 'laid whole at the canvas origin');
    assert.equal(ctx.globalAlpha, 0.5, 'at the dim\'s strength (stops are multiples of it)');
    // a breath darker at a contact: the same still, another strength, nothing painted again
    ctx = target();
    assert.equal(dimStill(ctx, 50, 40, 30, rect, 0.8), true);
    assert.equal(fills().length, 1, 'the strength alone never paints the still again');
    assert.equal(ctx.globalAlpha, 0.8);
    // the camera moved: drawn directly until the new geometry holds for two frames
    ctx = target({ a: 1.5, b: 0, c: 0, d: 1.5, e: 10, f: 20 });
    assert.equal(dimStill(ctx, 50, 40, 30, rect, 0.8), false);
    // the A/B seam of the performance checks, and contexts that cannot help (the node tests' proxies)
    globalThis.__wyllsPerf = { dimStill: false };
    assert.equal(dimStill(target(), 50, 40, 30, rect, 0.8), false);
    delete globalThis.__wyllsPerf;
    assert.equal(dimStill(recCtx(), 50, 40, 30, rect, 0.8), false, 'no getTransform/canvas: the gradient path');
    dropDimStill();
    assert.equal(still.width, 0, 'the still lets its canvas go when the scene ends');
  } finally { if (OC) globalThis.OffscreenCanvas = OC; else delete globalThis.OffscreenCanvas; dropDimStill(); }
});

test('wyl16-perf CSS and map: blank canvases are out of the picture, the words\' canvas keeps the pointer, the opaque ground is laid with source-over', () => {
  const fxCss = src('frontier/fx/fx.css'), css = src('frontier/frontier.css'), fmap = src('frontier/map/fmap.mjs'), battle = src('frontier/fx/battle.mjs');
  assert.match(fxCss, /\.fx-top\[data-blank\] \{ visibility: hidden; \}/);
  // opacity, not visibility or display: the map canvas still takes the pointer; and the focus ring stays visible
  assert.match(css, /#frontier-map\[data-blank\]:not\(:focus-visible\) \{ opacity: 0; \}/);
  assert.match(fmap, /if \(staged\) markBlank\(this\.canvas, !wordsOn && !probing\);/);
  assert.match(fmap, /if \(!\(staged && !wordsOn && !probing && this\.canvas\.dataset\?\.blank === '1'\)\) wipe\(\);/);
  assert.doesNotMatch(fmap, /globalCompositeOperation = 'copy'; ctx\.drawImage\(L\.ground\.cv/, 'the kept ground (alpha: false) is laid with source-over');
  assert.match(fmap, /L\[n\] = \{ cv, g \}/);
  assert.match(fmap, /getContext\?\.\('2d', n === 'ground' \? \{ alpha: false \} : undefined\)/, 'the kept ground is opaque, so source-over is an exact copy');
  assert.match(battle, /if \(dimStill\(ctx, x, y, radius, rect, alpha\)\) return;/);
  assert.match(battle, /onEnd: dropDimStill/);
});
