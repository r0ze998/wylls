// fix-notice-band-lag-1222 (reports/playlocal-823-main.md D-playlocal-823-main-1): at 1024 × 768 the right column's
// notices stayed at y 64 under the milestone band's right part (x 664–772) for 0.2–0.7 s after the band came up, and came
// back 0.22 s late when it left. Three causes, each held here: `.feed`'s `top 0s linear .22s` wait (frontier.css) also
// held where livehud writes `top` itself; the band comes in faded and 12 px higher (`mile-in`), so the pass that came
// with it saw nothing or a foot too high; and nothing announced the band's making (a body child) or ran before its
// first painted frame. Fakes and text only: no browser, no port, no network. The frame-by-frame browser before/after
// is in reports/fix-notice-band-lag-1222.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as LH from '../../permutation-server/web/frontier/hud/livehud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const css = src('../../permutation-server/web/frontier/frontier.css');
const lh = src('../../permutation-server/web/frontier/hud/livehud.mjs');

const style = () => { const m = new Map(); return { getPropertyValue: k => m.get(k) ?? '', setProperty: (k, v) => m.set(k, v), removeProperty: k => m.delete(k), maxHeight: '', overflowY: '', top: '', right: '', width: '', clipPath: '' }; };
const el = (r, extra = {}) => ({ hidden: false, style: style(), dataset: {}, scrollHeight: r.height, getClientRects: () => [r], getBoundingClientRect: () => r, children: [], ...extra });
const box = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
/** Computed styles per element: `styles` a Map(el → partial style); everything else is plainly visible. */
const withStyles = (styles, fn) => {
  const gcs = globalThis.getComputedStyle;
  globalThis.getComputedStyle = e => ({ display: 'block', visibility: 'visible', opacity: '1', transform: 'none', getPropertyValue: () => '', ...(styles.get(e) ?? {}) });
  try { return fn(); } finally { globalThis.getComputedStyle = gcs; }
};
/** A fake 1024 × 768 live page with the village bar up: no room above the corner stack, the notices in the right column. */
function page1024() {
  const feed = el(box(664, 64, 1012, 228), { scrollHeight: 164 });
  // ("While you wait" from y 150: 34 px under the search button, less than one notice — livehud feedSpot 'top')
  const rail = el(box(12, 150, 300, 537)), hand = el(box(12, 548, 532, 748)), tabs = el(box(24, 513, 250, 550));
  const keys = el(box(700, 470, 1012, 600)), sb = el(box(12, 64, 48, 100));
  const cls = new Set(), state = { line: null };
  const doc = {
    defaultView: { innerWidth: 1024, innerHeight: 768, matchMedia: () => ({ matches: false }) },
    body: { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: c => cls.has(c) }, dataset: {} },
    documentElement: { style: style() },
    getElementById: id => ({ rail, 'search-btn': sb, feed, 'mile-banner': state.line, panel: { dataset: { drawer: 'closed' } } })[id] ?? null,
    querySelectorAll: sel => (sel.startsWith('#rail') ? [rail, hand, tabs] : sel.startsWith('.lenses') ? [keys] : sel.startsWith('#mile-banner') ? (state.line ? [state.line] : []) : []),
    querySelector: () => null,
  };
  return { doc, feed, state };
}
/** The band as it is in its first frame: laid out, opacity 0, 12 px above its place (frontier.css mile-in), an animation running. */
const rising = () => el(box(252, 100, 772, 191), { id: 'mile-banner', classList: { contains: () => false }, getAnimations: () => [{}], listeners: [], addEventListener(type, fn) { this.listeners.push([type, fn]); } });
const RISING_STYLE = { opacity: '0', transform: 'matrix(1, 0, 0, 1, -260, -12)' };

test('restBox (pure): the band\'s box less the rise still to go; untouched at rest', () => {
  const b = box(252, 100, 772, 191);
  assert.deepEqual(LH.restBox(b, 'matrix(1, 0, 0, 1, -260, -12)', true), box(252, 112, 772, 203), 'first frame of mile-in: 12 px to go');
  assert.deepEqual(LH.restBox(box(252, 106.5, 772, 197.5), 'matrix(1, 0, 0, 1, -260, -5.5)', true), box(252, 112, 772, 203), 'mid-rise');
  assert.equal(LH.restBox(b, 'matrix(1, 0, 0, 1, -260, -12)', false), b, 'not moving: the box as it is');
  assert.equal(LH.restBox(b, 'matrix(1, 0, 0, 1, -260, 0)', true), b, 'no vertical shift');
  for (const t of ['none', '', undefined, 'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -260, -12, 0, 1)']) assert.equal(LH.restBox(b, t, true), b, `unread transform ${t}: the box as it is`);
});

test('1024 × 768: the pass in the band\'s first frame (opacity 0, 12 px high) puts the notices under its resting foot', () => {
  const { doc, feed, state } = page1024();
  withStyles(new Map(), () => {
    LH.fitLive(doc);
    assert.equal(feed.dataset.liveSpot, 'top');
    assert.equal(feed.style.top, '64px', 'no band: under the top bar');
    const line = state.line = rising();
    withStyles(new Map([[line, RISING_STYLE]]), () => LH.fitLive(doc));
    assert.equal(feed.style.top, `${203 + LH.GAP}px`, 'y 211 at once (it stayed at 64, then 199–206 until the slow pass)');
    // at rest: the same place — nothing moves a second time
    const rest = state.line = el(box(252, 112, 772, 203), { id: 'mile-banner', classList: { contains: () => false }, getAnimations: () => [] });
    LH.fitLive(doc);
    assert.equal(feed.style.top, '211px');
    // hidden behind the turn's banner or an open card (visibility: frontier.css): the notices go back up
    withStyles(new Map([[rest, { visibility: 'hidden' }]]), () => LH.fitLive(doc));
    assert.equal(feed.style.top, '64px');
    rest.hidden = true;
    LH.fitLive(doc);
    assert.equal(feed.style.top, '64px', 'and when it leaves');
  });
});

test('a band clear of the column (1366 px) moves nothing; the page\'s other banners still count by what is seen', () => {
  const col = box(1006, 64, 1354, 228);
  assert.equal(LH.topPlace(64, col, [LH.restBox(box(423, 100, 943, 191), 'matrix(1, 0, 0, 1, -260, -12)', true)], 420, null).top, 64);
  // only the milestone's line is read through its fade: `shown` (opacity) holds for #stale-banner / #error-line
  assert.ok(lh.includes("const boxes = (doc, sel) => [...doc.querySelectorAll(sel)].filter(e => (isLine(e) ? laidOut(e) : shown(e))).map(e => (isLine(e) ? lineBox(e) : e.getBoundingClientRect()));"));
  assert.ok(lh.includes("const isLine = e => e?.id === 'mile-banner';"));
});

test('startLiveHud: the band\'s making and its show / hide are answered in the same turn, before a frame', () => {
  const { doc, feed, state } = page1024();
  const observed = [], frames = [];
  let moCb = null;
  const runFrames = () => { while (frames.length) frames.shift()(); };
  const saved = { MO: globalThis.MutationObserver, RO: globalThis.ResizeObserver, si: globalThis.setInterval };
  globalThis.MutationObserver = class { constructor(cb) { moCb = cb; } observe(target, opts) { observed.push([target, opts]); } };
  globalThis.ResizeObserver = class { observe() {} };
  globalThis.setInterval = () => 0;   // (the slow pass: not kept running in a test)
  doc.defaultView.requestAnimationFrame = f => frames.push(f);
  doc.defaultView.addEventListener = () => {};
  const styles = new Map();
  try {
    withStyles(styles, () => {
      LH.startLiveHud(doc);
      assert.equal(feed.style.top, '64px');
      const bodyWatch = observed.find(([t]) => t === doc.body)?.[1];
      assert.equal(bodyWatch?.childList, true, 'the body\'s children are watched: app.mjs appends #mile-banner on its first showing');
      assert.deepEqual(bodyWatch.attributeFilter, ['data-drawer', 'data-doc', 'class'], 'as before');
      // app.mjs showMilestone: the band is made, filled and shown in one turn; the observer's turn comes right after
      const line = state.line = rising();
      styles.set(line, RISING_STYLE);
      frames.length = 0;
      moCb([{ type: 'childList', target: doc.body, addedNodes: [line] }]);
      assert.equal(feed.style.top, '211px', 'placed before any animation frame ran');
      assert.equal(frames.length, 1, 'and a frame\'s pass follows, as for every other change');
      runFrames();
      assert.equal(feed.style.top, '211px', 'which changes nothing');
      assert.ok(observed.some(([t, o]) => t === line && o.attributeFilter?.includes('hidden')), 'the new band is watched from then on');
      assert.deepEqual(line.listeners.map(l => l[0]), ['animationend'], 'a pass when its entrance ends');
      // it leaves (its own `hidden`): back up at once
      line.hidden = true;
      moCb([{ type: 'attributes', target: line, attributeName: 'hidden' }]);
      assert.equal(feed.style.top, '64px');
      runFrames();
      // a later showing of the same element
      line.hidden = false;
      moCb([{ type: 'attributes', target: line, attributeName: 'hidden' }]);
      assert.equal(feed.style.top, '211px');
      runFrames();
      // anything else waits for the frame, as before (one pass a frame)
      line.hidden = true;
      moCb([{ type: 'attributes', target: feed, attributeName: 'class' }]);
      assert.equal(feed.style.top, '211px', 'not answered in the observer\'s turn');
      assert.equal(frames.length, 1);
      runFrames();
      assert.equal(feed.style.top, '64px', 'answered in the frame');
    });
  } finally { globalThis.MutationObserver = saved.MO; globalThis.ResizeObserver = saved.RO; globalThis.setInterval = saved.si; }
});

test('frontier.css: the right column\'s notices move at once; `.feed`\'s own wait for the drawer is untouched', () => {
  assert.ok(css.includes('  body:not(.dpl-sideways-ok) #feed[data-live-spot="top"] { transition: right .22s cubic-bezier(.2,.8,.2,1), top 0s; }'));
  assert.ok(css.includes('pointer-events: none; transition: right .22s cubic-bezier(.2,.8,.2,1), top 0s linear .22s; }'), '.feed: as it was (the stack comes back up after the drawer has slid away)');
  assert.ok(css.includes('body:not(.dpl-sideways-ok) #feed[data-live-spot="top"] { top: calc(var(--strip) + var(--edge)); bottom: auto; left: auto; right: var(--edge); }'), 'its place: as it was');
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }'), 'reduced motion: no transition at all, as before');
  assert.ok(css.includes('@media (prefers-reduced-motion: no-preference) { .mile-banner:not([hidden]) { animation: mile-in .5s ease-out; } @keyframes mile-in { from { opacity: 0; transform: translate(-50%, -12px); } } }'), 'the entrance restBox answers: 12 px, no vertical shift at rest');
});

test('no player text added', () => {
  assert.doesNotMatch(lh, /\bL`|\bt\(['"]/, 'livehud writes no words');
});
