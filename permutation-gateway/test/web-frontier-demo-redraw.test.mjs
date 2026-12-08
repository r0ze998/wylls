// demo-overlay-perf (verify-pr336 Q-V336-1): the walletless demo's three overlays (camp markers camphud.mjs, goal card and
// castle flags goalhud.mjs, travelers travelhud.mjs) are placed again only when something moved (demo/src/redraw.mjs) —
// they each ran an always-on requestAnimationFrame loop that read the page's boxes and hit-tested it every frame
// (≈115 forced layouts/s on a resting page; 92 % of the main thread at CPU ×4).
//
// A stand-in document (plain objects), a stand-in MutationObserver and a hand-run requestAnimationFrame: no browser, no
// network, no key. The browser half (layouts/s, a hidden tab, markers following a pan) is demo/smoke-idle.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FrontierMap } from '../../permutation-server/web/frontier/map/fmap.mjs';
import { redrawLoop, changed, cameraKey, STYLE_MS, MAX_RUN, PAINT } from '../demo/src/redraw.mjs';
// (lazy-pathfx: the goal card waits for the path effects' chunk before its first record; loaded here first, so a
//  hand-called poll finds it in the module cache — in the page it is fetched beside the card's start)
import '../demo/src/pathfx-lazy.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');

/** The page's frames and timers by hand, a stand-in observer: what each test drives. */
function harness() {
  const frames = [], timers = [], observers = [];
  let clock = 0;
  const real = { raf: globalThis.requestAnimationFrame, MO: globalThis.MutationObserver, st: globalThis.setTimeout, ct: globalThis.clearTimeout, si: globalThis.setInterval, perf: globalThis.performance, gcs: globalThis.getComputedStyle, mm: globalThis.matchMedia };
  globalThis.requestAnimationFrame = f => { frames.push(f); return frames.length; };
  globalThis.setTimeout = (f, ms = 0) => { const t = { f, at: clock + ms, id: timers.length + 1 }; timers.push(t); return t.id; };
  globalThis.clearTimeout = id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); };
  globalThis.setInterval = () => 0;          // the overlays' polls: not run here
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => clock } });
  globalThis.getComputedStyle = e => e?.cs ?? {};
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.innerWidth = 1280; globalThis.innerHeight = 800;
  globalThis.MutationObserver = class {
    constructor(cb) { this.cb = cb; this.q = []; observers.push(this); }
    observe() {}
    takeRecords() { const q = this.q; this.q = []; return q; }
  };
  const doc = fakeDocument(observers);
  return {
    doc, frames, timers, observers,
    /** Run the frames scheduled now (one browser frame); how many ran. */
    frame() { const fs = frames.splice(0); for (const f of fs) f(clock); clock += 16; return fs.length; },
    /** Frames until none is asked for (at most n); how many browser frames had one. */
    settle(n = 400) { let k = 0; while (frames.length && k < n) { this.frame(); k++; } return k; },
    /** Time passes: the due timers fire. */
    later(ms) { clock += ms; for (const t of timers.filter(x => x.at <= clock)) { timers.splice(timers.indexOf(t), 1); t.f(); } },
    /** The page writes something: the observer is told (as a browser does after the task). */
    mutate(rec) { for (const o of observers) o.q.push(rec); for (const o of observers) { const q = o.takeRecords(); if (q.length) o.cb(q); } },
    restore() {
      globalThis.requestAnimationFrame = real.raf; globalThis.MutationObserver = real.MO; globalThis.setTimeout = real.st; globalThis.clearTimeout = real.ct; globalThis.setInterval = real.si;
      Object.defineProperty(globalThis, 'performance', { configurable: true, value: real.perf }); globalThis.getComputedStyle = real.gcs; globalThis.matchMedia = real.mm;
    },
  };
}

/** A document of plain objects, enough for the three overlays to start on (and for writes the observer sees). */
function fakeDocument(observers) {
  const byId = new Map(), docListeners = new Map();
  const tell = rec => { for (const o of observers) o.q.push(rec); };
  const make = tag => {
    const listeners = new Map(), classes = new Set(), attrs = new Map();
    let id = '', html = '';
    const el = {
      nodeType: 1, tagName: tag.toUpperCase(), dataset: {}, hidden: false, children: [], parent: null, textContent: '', isConnected: true,
      offsetWidth: 90, offsetHeight: 30, scrollHeight: 100,
      get id() { return id; }, set id(v) { id = v; byId.set(v, el); },
      get innerHTML() { return html; }, set innerHTML(v) { tell({ type: 'childList', target: el, addedNodes: [1], removedNodes: [1] }); html = String(v); },
      classList: { add: c => classes.add(c), remove: (...c) => c.forEach(x => classes.delete(x)), contains: c => classes.has(c), toggle: (c, on) => { const w = on === undefined ? !classes.has(c) : !!on; if (w) classes.add(c); else classes.delete(c); return w; } },
      setAttribute: (k, v) => { tell({ type: 'attributes', target: el, attributeName: k, oldValue: attrs.get(k) ?? null }); attrs.set(k, String(v)); },
      getAttribute: k => attrs.get(k) ?? null,
      style: {},
      appendChild: c => { c.parent = el; el.children.push(c); return c; },
      remove: () => { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null; },
      contains: () => false,
      addEventListener: (ev, f) => { listeners.set(ev, [...(listeners.get(ev) ?? []), f]); },
      getClientRects: () => [1], getBoundingClientRect: () => ({ top: 0, bottom: 10, left: 0, right: 10, width: 10, height: 10 }),
      closest: () => null, querySelector: () => null,
    };
    return el;
  };
  const doc = {
    visibilityState: 'visible', createElement: make, getElementById: k => byId.get(k) ?? null, querySelectorAll: () => [], querySelector: () => null,
    elementFromPoint: () => null, elementsFromPoint: () => [],
    addEventListener: (ev, f) => { docListeners.set(ev, [...(docListeners.get(ev) ?? []), f]); },
    fire: (ev, e = {}) => { for (const f of docListeners.get(ev) ?? []) f({ type: ev, ...e }); },
  };
  doc.documentElement = make('html'); doc.head = make('head'); doc.body = make('body');
  return doc;
}

test('changed(): a write of the same value, or back to the first value, is no change; a node or a new value is; a style change alone is "style"', () => {
  const el = { getAttribute: k => ({ class: 'a', style: 'left:2px', title: 'x' }[k] ?? null) };
  assert.equal(changed([]), null);
  assert.equal(changed([{ type: 'attributes', target: el, attributeName: 'class', oldValue: 'a' }]), null, 'classList.toggle to the state it had');
  assert.equal(changed([{ type: 'attributes', target: el, attributeName: 'class', oldValue: 'a' }, { type: 'attributes', target: el, attributeName: 'class', oldValue: 'b' }]), null, 'a → b → a in one go');
  assert.equal(changed([{ type: 'attributes', target: el, attributeName: 'class', oldValue: 'b' }]), 'node');
  assert.equal(changed([{ type: 'attributes', target: el, attributeName: 'style', oldValue: 'left:1px' }]), 'style');
  assert.equal(changed([{ type: 'childList', target: el, addedNodes: [], removedNodes: [] }]), null);
  assert.equal(changed([{ type: 'childList', target: el, addedNodes: [1], removedNodes: [] }]), 'node');
  assert.equal(changed([{ type: 'characterData', target: { data: 'b' }, oldValue: 'a' }]), 'node');
  assert.equal(changed([{ type: 'childList', target: el, addedNodes: [1], removedNodes: [] }], () => true), null, 'inside the markers\' own layers: ignored');
  assert.ok(PAINT.test('stroke-dashoffset') && PAINT.test('background-color') && !PAINT.test('transform') && !PAINT.test('opacity') && !PAINT.test('top'));
  assert.notEqual(cameraKey({ cam: { drawn: { x: 1, y: 2, zoom: 3 } } }), cameraKey({ cam: { drawn: { x: 1, y: 2.5, zoom: 3 } } }));
});

test('the loop: a few frames after a wake, then none — until the page changes, a style changes (≤ every STYLE_MS), an overlay asks, or the map\'s camera moves', () => {
  const h = harness();
  try {
    const L = redrawLoop(h.doc);
    assert.equal(L.stats.mode, 'on-change');
    let runs = 0;
    L.add(() => { runs++; });
    const ran = h.settle();
    assert.ok(ran >= 1 && ran <= 3, `settles in a few frames (${ran})`);
    assert.equal(h.frames.length, 0, 'nothing changes: no frame is asked for');
    h.later(5000); assert.equal(h.frames.length, 0, 'still none 5 s later');
    // a no-op write of the page (the same class again): no frame
    const el = h.doc.createElement('div');
    el.setAttribute('class', 'x'); h.observers[0].takeRecords();
    h.mutate({ type: 'attributes', target: el, attributeName: 'class', oldValue: 'x' });
    assert.equal(h.frames.length, 0, 'the same value again is no change');
    // a real change: frames again, then quiet
    const r0 = runs;
    h.mutate({ type: 'childList', target: el, addedNodes: [1], removedNodes: [] });
    assert.equal(h.frames.length, 1, 'a node added: the next frame looks');
    h.settle(); assert.ok(runs > r0); assert.equal(h.frames.length, 0);
    // a style change alone: not at once, within STYLE_MS
    el.getAttribute = k => (k === 'style' ? 'top:2px' : null);
    h.mutate({ type: 'attributes', target: el, attributeName: 'style', oldValue: 'top:1px' });
    assert.equal(h.frames.length, 0, 'a style write is not looked at in the same frame');
    h.mutate({ type: 'attributes', target: el, attributeName: 'style', oldValue: 'top:2.5px' });
    h.later(STYLE_MS); assert.equal(h.frames.length, 1, 'one look after STYLE_MS for any number of style writes');
    h.settle(); assert.equal(h.frames.length, 0);
    // an overlay's own asks
    L.wake(); assert.equal(h.frames.length, 1); h.settle();
    L.wakeIn(300); L.wakeIn(900); h.later(299); assert.equal(h.frames.length, 0); h.later(1); assert.equal(h.frames.length, 1, 'the earliest ask'); h.settle();
    h.later(1000); assert.equal(h.frames.length, 0, 'the later ask was folded into the earlier one');
    // the map's camera: placed at once after the draw that moved it, not after a draw that did not
    const m = Object.create(FrontierMap.prototype);
    m.cam = { drawn: { x: 0, y: 0, zoom: 1 } };
    m.dirty = true; m.stage = null; m.ground = { getContext: () => null }; m.canvas = { getContext: () => null };
    const before = runs;
    m.draw(); assert.equal(runs, before + 1, 'the first draw of a map: placed in the same frame');
    h.settle();
    const still = runs; m.draw(); m.draw(); assert.equal(runs, still, 'the camera did not move: nothing runs');
    m.cam.drawn = { x: 5, y: 0, zoom: 1 }; m.draw(); assert.equal(runs, still + 1, 'the camera moved: placed right after the draw');
    h.settle(); assert.equal(h.frames.length, 0);
  } finally { h.restore(); }
});

test('the loop: frames while a transition runs (not for a colour-only one), a placement that keeps writing stops at MAX_RUN, a hidden tab runs nothing', () => {
  const h = harness();
  try {
    const L = redrawLoop(h.doc);
    let runs = 0;
    L.add(() => { runs++; });
    h.settle();
    const drawer = { nodeType: 1, isConnected: true, closest: () => null, cs: { transitionDuration: '0.3s', transitionDelay: '0s' } };
    h.doc.fire('transitionrun', { target: drawer, propertyName: 'transform' });
    const n = h.settle();
    assert.ok(n >= 300 / 16 && n <= 400 / 16 + 2, `every frame of the 300 ms slide (${n})`);
    const arc = { ...drawer, cs: { transitionDuration: '1s' } };
    h.doc.fire('transitionrun', { target: arc, propertyName: 'stroke-dashoffset' });
    assert.equal(h.frames.length, 0, 'the turn dial\'s arc (colour only): no frames');
    // a placement that writes something new every frame (an oscillation): stopped, not forever
    const el = h.doc.createElement('div'); let k = 0;
    el.getAttribute = () => String(k);
    L.add(() => { k++; el.setAttribute('class', String(k)); });
    const m = h.settle(MAX_RUN * 3);
    assert.ok(m <= MAX_RUN + 2, `stopped after MAX_RUN frames (${m})`);
    assert.equal(h.frames.length, 0);
    // hidden: nothing runs, nothing is asked for; shown again: placed
    h.doc.visibilityState = 'hidden';
    L.wake(); h.mutate({ type: 'childList', target: el, addedNodes: [1], removedNodes: [] });
    assert.equal(h.frames.length, 0, 'a hidden tab asks for no frame');
    const r = runs;
    h.doc.visibilityState = 'visible'; h.doc.fire('visibilitychange');
    assert.equal(h.frames.length, 1); h.frame(); assert.ok(runs > r, 'shown again: placed');
  } finally { h.restore(); }
});

test('the three overlays, started on the page\'s document: once settled, none asks for a frame (each was an always-on loop) — deliberate-break target', async () => {
  const h = harness();
  try {
    globalThis.__wyllsDemo = { world: async () => null, section: { get: () => null, set: () => {} } };
    const { startCampHud } = await import('../demo/src/camphud.mjs');
    const { startGoalHud } = await import('../demo/src/goalhud.mjs');
    const { startTravelHud } = await import('../demo/src/travelhud.mjs');
    startCampHud(h.doc); startGoalHud(h.doc); startTravelHud(h.doc);
    for (const id of ['demo-camps', 'demo-goal', 'demo-castles', 'demo-travelers', 'demo-trav-list']) assert.ok(h.doc.getElementById(id), `${id} is in the page`);
    await new Promise(r => setImmediate(r));
    const n = h.settle();
    assert.ok(n < 20, `settled in ${n} frames`);
    assert.equal(h.frames.length, 0, 'no overlay asks for a frame while nothing changes');
    h.later(10_000);
    assert.equal(h.frames.length, 0, 'nor 10 s later');
    assert.equal(redrawLoop(h.doc).stats.mode, 'on-change');
  } finally { h.restore(); delete globalThis.__wyllsDemo; }
});

test('source: no overlay schedules its own animation frame; each adds its placement to the one redraw loop; the markers are compared with what was written', () => {
  for (const f of ['camphud.mjs', 'goalhud.mjs', 'travelhud.mjs']) {
    const s = src(`../demo/src/${f}`);
    assert.doesNotMatch(s, /requestAnimationFrame/, `${f}: no requestAnimationFrame of its own`);
    assert.match(s, /redrawLoop\(doc\)/, `${f}: the page's one redraw loop`);
    assert.match(s, /\.add\(/, `${f}: its placement added to it`);
    // (innerHTML read back never equals the SVG markup written: <path/> comes back as <path></path>)
    assert.doesNotMatch(s, /\.innerHTML !== next/, `${f}: compared with what was written, not with innerHTML`);
  }
  const r = src('../demo/src/redraw.mjs');
  assert.match(r, /visibilityState === 'hidden'/, 'a hidden tab: no frame');
  assert.equal((r.match(/globalThis\.requestAnimationFrame/g) ?? []).length, 1, 'one place asks for frames');
});
