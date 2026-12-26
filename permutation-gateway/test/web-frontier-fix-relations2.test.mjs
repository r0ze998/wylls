// fix-relations2 (merge-live-381: the ㉔-3 Relations button LIVE failure). Before joining, the button jumped between two
// slots every 200 ms: its free-map hit test (relhud.mjs place()) looked through the button itself but not through its own
// <svg> and <span>, so at its own slot it found itself "covered" and fled; clicks missed it, fell to the map and closed the
// nation picker. Here: the shared test (travelhud.mjs mapUnder), and the real startRelationsHud on a stand-in document
// with boxes and a z-ordered elementsFromPoint (the button's children on top of it, as in a browser), run over many
// frames before AND after joining. The browser half (real clicks, the picker) is demo/smoke.mjs --pre-join (CI) and
// demo/ux24-relations-probe.mjs. Node only: no browser, no network, nothing signed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mapUnder, pickSlot } from '../demo/src/travelhud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');

/** A tiny element tree: ids, children, contains(), closest() for `#id` / `[data-x]` lists, a box. */
class El {
  constructor(doc, tag) { Object.assign(this, { doc, tagName: tag.toUpperCase(), children: [], parent: null, style: {}, dataset: {}, hidden: false, attrs: new Map(), html: '', _id: '', rect: null, cls: new Set() }); }
  get id() { return this._id; }
  set id(v) { this._id = v; this.doc.ids.set(v, this); }
  get classList() { const c = this.cls; return { add: x => c.add(x), remove: x => c.delete(x), contains: x => c.has(x), toggle: (x, on) => { const w = on === undefined ? !c.has(x) : !!on; if (w) c.add(x); else c.delete(x); return w; } }; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  contains(e) { for (let x = e; x; x = x.parent) if (x === this) return true; return false; }
  matches(sel) { return sel.split(',').map(s => s.trim()).some(s => (s.startsWith('#') ? this.id === s.slice(1) : /^\[data-([a-z-]+)\]$/.test(s) ? this.attrs.has(s.slice(1, -1)) : false)); }
  closest(sel) { for (let x = this; x; x = x.parent) if (x.matches?.(sel)) return x; return null; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  get innerHTML() { return this.html; }
  set innerHTML(v) {
    this.html = String(v); this.children = [];
    // the button's content as the browser makes it: an <svg> and a <span>, both drawn ON the button
    if (/^<svg/.test(this.html)) { this.appendChild(new El(this.doc, 'svg')).part = 'svg'; this.appendChild(new El(this.doc, 'span')).part = 'span'; }
  }
  get offsetWidth() { return this.w ?? 120; }
  get offsetHeight() { return this.h ?? 32; }
  get scrollHeight() { return 300; }
  getClientRects() { return this.hidden || this.box() === null ? [] : [1]; }
  box() {
    if (this.rect) return this.rect;
    if (this.part) { const b = this.parent.box(); if (!b) return null; return this.part === 'svg' ? { l: b.l + 12, t: b.t + 8, r: b.l + 28, b: b.t + 24 } : { l: b.l + 34, t: b.t + 6, r: b.r - 12, b: b.b - 6 }; }
    const l = parseFloat(this.style.left), t = parseFloat(this.style.top);
    return Number.isFinite(l) && Number.isFinite(t) ? { l, t, r: l + this.offsetWidth, b: t + this.offsetHeight } : null;
  }
  getBoundingClientRect() { const b = this.box() ?? { l: 0, t: 0, r: 0, b: 0 }; return { left: b.l, top: b.t, right: b.r, bottom: b.b, width: b.r - b.l, height: b.b - b.t }; }
}

/** The page: a 1440×900 (or 390×844) view, the map, the goal card at the top left, the button and its card. */
function page({ w = 1440, h = 900 } = {}) {
  const frames = [], polls = [], listeners = new Map();
  let clock = 1_000_000;
  const real = { raf: globalThis.requestAnimationFrame, MO: globalThis.MutationObserver, si: globalThis.setInterval, gcs: globalThis.getComputedStyle, now: Date.now, iw: globalThis.innerWidth, ih: globalThis.innerHeight, demo: globalThis.__wyllsDemo };
  globalThis.requestAnimationFrame = f => { frames.push(f); return frames.length; };
  delete globalThis.MutationObserver;          // redraw.mjs: every frame (the hardest case: place() runs as often as allowed)
  globalThis.setInterval = f => { polls.push(f); return polls.length; };
  Date.now = () => clock;
  globalThis.innerWidth = w; globalThis.innerHeight = h;
  const doc = { ids: new Map() };
  const mk = tag => new El(doc, tag);
  Object.assign(doc, {
    createElement: mk, getElementById: k => doc.ids.get(k) ?? null,
    addEventListener: (ev, f) => listeners.set(ev, [...(listeners.get(ev) ?? []), f]),
    querySelectorAll: sel => (/#demo-goal/.test(sel) ? hud.filter(e => sel.includes(`#${e.id}`)) : []),
  });
  doc.head = mk('head'); doc.body = mk('body'); doc.documentElement = mk('html');
  const main = doc.body.appendChild(mk('main')); main.id = 'frontier';
  const map = main.appendChild(mk('canvas')); map.id = 'frontier-map'; map.rect = { l: 0, t: 0, r: w, b: h };
  const goal = main.appendChild(mk('section')); goal.id = 'demo-goal'; goal.rect = { l: 12, t: 112, r: 310, b: 200 };
  const hud = [goal];
  // a browser's hit test: the topmost first; an element under visibility:hidden is not hit (the button before it is placed)
  const visible = e => !e.hidden && globalThis.getComputedStyle(e).visibility !== 'hidden';
  const inside = (b, x, y) => !!b && x >= b.l && x < b.r && y >= b.t && y < b.b;
  doc.elementsFromPoint = (x, y) => {
    const out = [];
    for (const e of hud) if (inside(e.box(), x, y)) out.push(e);
    const panel = doc.ids.get('demo-rel-panel'), btn = doc.ids.get('demo-rel-btn');
    if (panel && visible(panel) && inside(panel.box(), x, y)) out.push(panel);
    if (btn && visible(btn)) { for (const c of btn.children) if (inside(c.box(), x, y)) out.push(c); if (inside(btn.box(), x, y)) out.push(btn); }
    out.push(map, main, doc.body);
    return out;
  };
  globalThis.getComputedStyle = e => ({ visibility: e.id === 'demo-rel-btn' && !e.cls.has('placed') ? 'hidden' : 'visible', opacity: '1' });
  let me = null;
  globalThis.__wyllsDemo = { world: async () => ({ summary: () => ({ me: me === null ? null : { nation: me } }), camps: () => null, travelers: () => null }) };
  return {
    doc, map, goal,
    btn: () => doc.ids.get('demo-rel-btn'), panel: () => doc.ids.get('demo-rel-panel'),
    join: n => { me = n; },
    async poll() { for (const p of polls) await p(); await new Promise(r => setImmediate(r)); },
    /** One browser frame `ms` after the last. */
    frame(ms = 50) { clock += ms; const fs = frames.splice(0); for (const f of fs) f(clock); },
    /** Where the button stands over `n` frames (`ms` apart): the distinct places, and the frames it was not placed. */
    watch(n, ms = 50) { const at = new Set(); let off = 0; for (let i = 0; i < n; i++) { this.frame(ms); const b = this.btn(); if (b.cls.has('placed')) at.add(`${b.style.left},${b.style.top}`); else off++; } return { at: [...at], off }; },
    click(target) { let stopped = false, prevented = false; const e = { type: 'click', target, stopPropagation() { stopped = true; }, preventDefault() { prevented = true; } }; for (const f of listeners.get('click') ?? []) f(e); return { stopped, prevented }; },
    restore() {
      globalThis.requestAnimationFrame = real.raf; globalThis.MutationObserver = real.MO; globalThis.setInterval = real.si; globalThis.getComputedStyle = real.gcs; Date.now = real.now;
      globalThis.innerWidth = real.iw; globalThis.innerHeight = real.ih;
      if (real.demo === undefined) delete globalThis.__wyllsDemo; else globalThis.__wyllsDemo = real.demo;
    },
  };
}

test('mapUnder: the HUD piece is looked through WITH its children (merge-live-381: its own <svg>/<span> hid the map)', () => {
  const doc = { ids: new Map() };
  const btn = new El(doc, 'button'), svg = btn.appendChild(new El(doc, 'svg')), span = btn.appendChild(new El(doc, 'span'));
  const panel = new El(doc, 'section'), row = panel.appendChild(new El(doc, 'p'));
  const map = new El(doc, 'canvas'); map.id = 'frontier-map';
  const card = new El(doc, 'section'); card.id = 'demo-goal';
  const isMap = e => e?.id === 'frontier-map';
  assert.equal(mapUnder([span, btn, map], isMap, btn, panel), true, 'its own span is not "something on top"');
  assert.equal(mapUnder([svg, btn, map], isMap, btn, panel), true, 'nor its own svg');
  assert.equal(mapUnder([row, panel, map], isMap, btn, panel), true, 'nor its open card\'s rows');
  assert.equal(mapUnder([card, span, btn, map], isMap, btn, panel), false, 'a HUD card over it is');
  assert.equal(mapUnder([], isMap, btn, panel), false, 'nothing at all is not the map');
  assert.equal(mapUnder([span, btn, map], isMap, null, panel), false, 'without the button to look through, its span covers the map');
  // the old test (the element itself only) failed exactly here
  assert.equal(isMap([span, btn, map].find(e => e !== btn && !panel.contains(e))), false, 'the pre-fix test sees its own span');
});

test('both demo buttons hit-test through themselves with mapUnder (relhud.mjs, travelhud.mjs); no element-only test is left', () => {
  const rel = src('../demo/src/relhud.mjs'), trav = src('../demo/src/travelhud.mjs');
  assert.match(rel, /mapUnder\(doc\.elementsFromPoint\([^;]*\), isMap, btn, panel\)/);
  assert.match(trav, /mapUnder\(doc\.elementsFromPoint\([^;]*\), isMap, list, panel, relBtn\(\), relPanel\(\)\)/);
  for (const [f, s] of [['relhud.mjs', rel], ['travelhud.mjs', trav]]) assert.doesNotMatch(s, /\.find\(e => e !== (btn|list)\b/, `${f}: no hit test that skips the element but not its children`);
});

for (const [name, view] of [['PC 1440×900', { w: 1440, h: 900 }], ['phone 390×844', { w: 390, h: 844 }]]) {
  test(`${name}: the placed Relations button stays put over 3 s of frames before joining AND after joining`, async () => {
    const P = page(view);
    try {
      const { startRelationsHud } = await import(`../demo/src/relhud.mjs?v=${encodeURIComponent(name)}`);
      startRelationsHud(P.doc);
      await P.poll();
      const pre = P.watch(60);
      assert.equal(pre.at.length, 1, `before joining one place only, saw ${JSON.stringify(pre.at)}`);
      assert.ok(pre.off <= 1, `placed from the first frames on (${pre.off} frames unplaced)`);
      assert.ok(P.btn().children.length === 2, 'the button has its <svg> and <span> (the case that broke)');
      // the same with a slow page (frames 200+ ms apart: every frame re-places)
      assert.equal(P.watch(20, 230).at.length, 1, 'still one place at one re-placement per frame');
      P.join(3); await P.poll();
      const post = P.watch(60);
      assert.equal(post.at.length, 1, `after joining one place only, saw ${JSON.stringify(post.at)}`);
      assert.deepEqual(post.at, pre.at, 'joining does not move it (nothing else moved)');
      // open: the card is looked through too, the button still stays
      const span = P.btn().children[1];
      const c = P.click(span);
      assert.ok(c.stopped && c.prevented, 'a click on the button\'s own text is the button\'s: stopped there, it never goes on to the map');
      assert.equal(P.panel().hidden, false, 'it opens the card');
      assert.equal(P.watch(40, 230).at.length, 1, 'with the card open the button stays');
      P.click(P.btn().children[0]);
      assert.equal(P.panel().hidden, true, 'a click on its mark closes it again');
    } finally { P.restore(); }
  });
}

test('it moves only when it must: covered, it steps aside; uncovered again, it stays where it now stands (no back and forth)', async () => {
  const P = page();
  try {
    const { startRelationsHud } = await import('../demo/src/relhud.mjs?v=sticky');
    startRelationsHud(P.doc);
    await P.poll();
    assert.deepEqual(P.watch(20).at, ['12px,208px'], 'under the goal card');
    P.goal.rect = { l: 12, t: 112, r: 310, b: 260 };          // the goal card grows over its place
    const moved = P.watch(20).at;
    assert.equal(moved.length, 1); assert.notEqual(moved[0], '12px,208px', 'covered: it steps aside');
    P.goal.rect = { l: 12, t: 112, r: 310, b: 200 };          // and shrinks back
    assert.deepEqual(P.watch(40).at, moved, 'its new place is still free: it stays there');
  } finally { P.restore(); }
});

// fix-vpr539 (owner Q-VPR539-1 (a), r0ze 2026-12-06 19:57): the open card closes when a build-tile pick starts — on a
// desktop it lay over 3 of 4 lit tiles (verify-pr539), and its tag is hidden during the pick (fix-vpr533), so only its own
// Close took it away. The browser half (real clicks on every lit tile) is demo/fix-vpr539-check.mjs.
test('fix-vpr539: a build-tile pick closes the open Relations card; it stays closed after the pick and the tag opens it again', async () => {
  const P = page();
  try {
    const { startRelationsHud } = await import('../demo/src/relhud.mjs?v=vpr539');
    startRelationsHud(P.doc);
    await P.poll(); P.join(3); await P.poll(); P.watch(10);
    P.click(P.btn());
    assert.equal(P.panel().hidden, false, 'open before the pick');
    assert.equal(P.btn().getAttribute('aria-expanded'), 'true');
    P.watch(10);
    assert.equal(P.panel().hidden, false, 'no pick: it stays open over the frames');
    // another pick-fold value is not a build pick (the flag is only ever "build": app.mjs pickFold)
    P.doc.body.dataset.pickFold = 'other'; P.watch(3);
    assert.equal(P.panel().hidden, false);
    P.doc.body.dataset.pickFold = 'build';          // app.mjs pickFold(true): Build on the village card → the lens
    P.frame();
    assert.equal(P.panel().hidden, true, 'the pick starts: closed in the next frame');
    assert.equal(P.btn().getAttribute('aria-expanded'), 'false');
    await P.poll(); P.watch(10);
    assert.equal(P.panel().hidden, true, 'closed all through the pick (the 1 s poll does not bring it back)');
    delete P.doc.body.dataset.pickFold;             // picked, Cancel or Esc
    await P.poll(); P.watch(10);
    assert.equal(P.panel().hidden, true, 'after the pick it stays closed (option (a), not (b))');
    P.click(P.btn());
    assert.equal(P.panel().hidden, false, 'the tag opens it again');
    // a closed card and a pick: nothing to do, and the tag still opens it afterwards
    P.click(P.btn()); assert.equal(P.panel().hidden, true);
    P.doc.body.dataset.pickFold = 'build'; P.watch(3); delete P.doc.body.dataset.pickFold; P.watch(3);
    assert.equal(P.panel().hidden, true);
    P.click(P.btn()); assert.equal(P.panel().hidden, false);
  } finally { P.restore(); }
});

test('pre-fix control: the same page with the element-only hit test makes the button flee its own children (the test can fail)', () => {
  // pickSlot over the two slots the PC page offers, hit-tested as relhud.mjs did before the fix: it alternates
  const doc = { ids: new Map() };
  const btn = new El(doc, 'button'); btn.innerHTML = '<svg></svg><span></span>';
  const map = { id: 'frontier-map' }, isMap = e => e?.id === 'frontier-map';
  const stack = (x, y) => { const out = []; for (const c of btn.children) { const b = c.box(); if (b && x >= b.l && x < b.r && y >= b.t && y < b.b) out.push(c); } const b = btn.box(); if (b && x >= b.l && x < b.r && y >= b.t && y < b.b) out.push(btn); return [...out, map]; };
  const slots = [{ left: 12, top: 208 }, { left: 12, top: 600 }];
  const run = hitOf => { const seen = new Set(); for (let i = 0; i < 6; i++) { const at = pickSlot(slots, 120, 32, { w: 1440, h: 900 }, [], hitOf); btn.style.left = `${at.left}px`; btn.style.top = `${at.top}px`; seen.add(`${at.left},${at.top}`); } return seen.size; };
  const pts = b => [0.04, 0.5, 0.96].flatMap(fx => [0.1, 0.5, 0.9].map(fy => [b.l + (b.r - b.l) * fx, b.t + (b.b - b.t) * fy]));
  assert.equal(run(b => pts(b).every(([x, y]) => isMap(stack(x, y).find(e => e !== btn)))), 2, 'the old test: two places, back and forth');
  assert.equal(run(b => pts(b).every(([x, y]) => mapUnder(stack(x, y), isMap, btn))), 1, 'mapUnder: one place');
});
