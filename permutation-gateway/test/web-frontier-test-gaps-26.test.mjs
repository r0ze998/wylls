// test-gaps-26 (#411 fix-cover-keyboard, verify-pr411): what PR CI did not hold about the load cover's keyboard fence
// (demo/src/loadcover.mjs coverFence).
//   - #411's node test runs coverFence with no MutationObserver (Node has none), so its two observers never ran: a part
//     the page adds under the cover, and the page's own aria-hidden / aria-busy written meanwhile, were checked nowhere but
//     by hand. Here a stand-in MutationObserver delivers the records.
//   - the focus at the release: only the one happy path (the remembered control gets it) — not "the page moved the focus on
//     meanwhile" (kept), "the remembered control left the page" (the cover's focus dropped), or "only the body tried".
//   - the fence as WRITTEN INTO THE PAGE (coverHtml's second <script>, the function's source) was only matched as text: a
//     name from outside the function (COVER_ID, an import) passes every module test and throws in the page. Here that
//     script runs alone in a fresh VM context.
//   - the build puts the cover and its two scripts after <body> and before the bundle's module scripts (first registered:
//     the fence's window listeners run before any of the page's).
//   - the browser checks this file's partner runs in CI: demo/test-gaps-26-fence.mjs (cover held: every key judged, the
//     browser's shortcuts keep their default, AX tree, page-owned aria, focus given back, the 9 s latest time, no bundle).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { coverFence, coverHtml, COVER_ID } from '../demo/src/loadcover.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');

// a stand-in DOM (as #411's test) plus a MutationObserver whose records the test delivers
function world({ mo = true } = {}) {
  const L = new Map(), observers = [];
  const win = {
    addEventListener: (t, f) => L.set(t, [...(L.get(t) ?? []), f]),
    removeEventListener: (t, f) => L.set(t, (L.get(t) ?? []).filter(g => g !== f)),
    setTimeout: (f, ms) => { win.timer = { f, ms }; },
  };
  const doc = { activeElement: null };
  const el = (tag, id = '', attrs = {}) => {
    const e = { nodeType: 1, tagName: tag, id, isConnected: true, hidden: false, kids: [], A: { ...attrs },
      hasAttribute: a => a in e.A, getAttribute: a => e.A[a] ?? null,
      setAttribute: (a, v) => { e.A[a] = String(v); for (const o of observers) o.attr(e, a); },
      removeAttribute: a => { delete e.A[a]; for (const o of observers) o.attr(e, a); },
      contains: o => o === e || e.kids.some(k => k.contains(o)), focus: () => { doc.activeElement = e; }, blur: () => { if (doc.activeElement === e) doc.activeElement = doc.body; } };
    return e;
  };
  class MO {
    constructor(cb) { this.cb = cb; this.targets = new Map(); this.queue = []; observers.push(this); }
    observe(t, o) { this.targets.set(t, o); }
    disconnect() { this.targets.clear(); this.queue = []; this.off = true; }
    takeRecords() { const q = this.queue; this.queue = []; return q; }
    attr(t, a) { const o = this.targets.get(t); if (o?.attributes && (!o.attributeFilter || o.attributeFilter.includes(a))) this.queue.push({ type: 'attributes', target: t, attributeName: a }); }
    child(t, n) { if (this.targets.get(t)?.childList) this.queue.push({ type: 'childList', target: t, addedNodes: [n] }); }
    flush() { const q = this.takeRecords(); if (q.length) this.cb(q, this); }
  }
  doc.body = el('BODY'); doc.activeElement = doc.body;
  const cover = el('DIV', COVER_ID); cover.kids.push(el('P', `${COVER_ID}-text`));
  const page = el('MAIN', 'frontier'), btn = el('BUTTON', 'demo-rel-btn'), other = el('BUTTON', 'sound-btn');
  page.kids.push(btn, other);
  doc.body.children = [cover, page];
  cover.parentNode = doc.body;
  const add = n => { doc.body.children.push(n); for (const o of observers) o.child(doc.body, n); };
  const flush = () => { for (const o of observers) o.flush(); };
  const prev = globalThis.MutationObserver;
  if (mo) globalThis.MutationObserver = MO;
  const restore = () => { if (prev === undefined) delete globalThis.MutationObserver; else globalThis.MutationObserver = prev; };
  const fire = (t, target) => { const e = { type: t, target, key: 'Tab', preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; } }; for (const f of L.get(t) ?? []) f(e); return e; };
  return { win, doc, cover, page, btn, other, el, add, flush, observers, restore, fire, L };
}
const aria = e => `${e.getAttribute('aria-hidden') ?? '-'}/${e.getAttribute('aria-busy') ?? '-'}`;

test('tg26: a part the page adds under the cover is hidden and busy, and given back at the release; one added after it is never touched', () => {
  const W = world();
  try {
    const f = coverFence(W.win, W.doc, W.cover);
    assert.equal(W.observers.length, 2, 'two observers: added parts, and the page writing its own attributes');
    const late = W.el('SECTION', 'demo-trav-panel'), script = W.el('SCRIPT'), own = W.el('ASIDE', 'fx-hud', { 'aria-hidden': 'true' });
    W.add(late); W.add(script); W.add(own); W.flush();
    assert.equal(aria(late), 'true/true', 'a part the parser / the page adds while the cover stands');
    assert.equal(aria(script), '-/-', 'never a <script>');
    assert.equal(aria(own), 'true/true', "a part added with its own aria-hidden: only aria-busy is the fence's");
    f.release();
    assert.equal(aria(late), '-/-'); assert.equal(aria(own), 'true/-', "the page's own aria-hidden stays");
    assert.ok(W.observers.every(o => o.off), 'both observers disconnected');
    const after = W.el('DIV', 'toast'); W.add(after); W.flush();
    assert.equal(aria(after), '-/-', 'a part added after the release is not hidden');
  } finally { W.restore(); }
});

test("tg26: the page's own aria-hidden / aria-busy written while the cover stands is the page's: the release leaves it", () => {
  const W = world();
  try {
    const f = coverFence(W.win, W.doc, W.cover);
    assert.equal(aria(W.page), 'true/true');
    W.page.setAttribute('aria-hidden', 'true'); // the page hides its own part meanwhile (same value: still the page's)
    W.flush();
    const p2 = W.el('NAV', 'rail'); W.add(p2); W.flush();
    p2.setAttribute('aria-busy', 'false'); // not yet flushed when the cover goes: release takes its records first
    f.release();
    assert.equal(aria(W.page), 'true/-', "aria-hidden is the page's now; aria-busy still the fence's");
    assert.equal(aria(p2), '-/false', "aria-busy written just before the release is the page's");
  } finally { W.restore(); }
});

test('tg26: the focus at the release — the remembered control, unless the page moved on, it left, or only the body tried', () => {
  // the page moved the focus on (after the cover went but before release, as a page script would): kept
  let W = world();
  try {
    const f = coverFence(W.win, W.doc, W.cover);
    W.doc.activeElement = W.btn; W.fire('focusin', W.btn);
    assert.equal(W.doc.activeElement, W.cover);
    W.cover.isConnected = false; W.doc.activeElement = W.other; // the page focused sound-btn once the cover went
    f.release();
    assert.equal(W.doc.activeElement, W.other, 'the page\'s own later focus is not taken away');
  } finally { W.restore(); }
  // the remembered control left the page: the cover's focus is dropped, nothing focused that is gone
  W = world();
  try {
    const f = coverFence(W.win, W.doc, W.cover);
    W.fire('focusin', W.btn);
    W.btn.isConnected = false;
    f.release();
    assert.equal(W.doc.activeElement, W.doc.body, 'not a removed control, not the cover');
  } finally { W.restore(); }
  // only the body "took" the focus: nothing remembered; the cover still standing in the page gives the focus up
  W = world();
  try {
    const f = coverFence(W.win, W.doc, W.cover);
    W.fire('focusin', W.doc.body);
    assert.equal(W.doc.activeElement, W.cover);
    f.release();
    assert.equal(W.doc.activeElement, W.doc.body);
  } finally { W.restore(); }
  // the last control that tried wins (two tries)
  W = world();
  try {
    const f = coverFence(W.win, W.doc, W.cover);
    W.fire('focusin', W.btn); W.fire('focusin', W.other);
    f.release();
    assert.equal(W.doc.activeElement, W.other);
  } finally { W.restore(); }
});

test('tg26: a hidden cover (cover.hidden, as the lift sets it before removing it) fences nothing', () => {
  const W = world({ mo: false });
  try {
    coverFence(W.win, W.doc, W.cover);
    W.cover.hidden = true;
    const k = W.fire('keydown', W.cover), c = W.fire('click', W.btn);
    assert.ok(!k.stopped && !k.prevented && !c.stopped && !c.prevented);
  } finally { W.restore(); }
});

test('tg26: the fence script as written into the page runs alone (no name from outside its own source) and fences', () => {
  const html = coverHtml();
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.equal(scripts.length, 2);
  const fence = scripts[1];
  assert.match(fence, /^\(function coverFence\(/);
  const W = world();
  try {
    // (a fresh context: only window, document and MutationObserver, as the page has; W.doc stays the one the elements focus)
    const sandbox = { window: W.win, MutationObserver: globalThis.MutationObserver,
      document: new Proxy(W.doc, { get: (t, k) => (k === 'getElementById' ? id => (id === COVER_ID ? W.cover : null) : t[k]) }) };
    vm.runInNewContext(fence, sandbox, { filename: 'coverFence-in-page.js' });
    assert.equal(W.win.__wyllsCoverFence?.on, true, 'the inline script started the fence');
    assert.equal(W.doc.activeElement, W.cover);
    for (const t of ['keydown', 'keypress', 'keyup', 'click', 'submit', 'focusin']) assert.equal((W.L.get(t) ?? []).length, 1, `${t} listener`);
    const e = W.fire('keydown', W.cover); assert.ok(e.stopped && e.prevented);
    assert.equal(W.win.timer.ms, 9000);
    W.win.timer.f();
    assert.equal(W.win.__wyllsCoverFence.on, false);
    assert.equal(aria(W.page), '-/-');
  } finally { W.restore(); }
});

test('tg26: the build writes the cover and its two scripts right after <body>, before the bundle\'s module scripts', () => {
  const build = src('../demo/build.mjs');
  // the game page: index.html whose app.mjs becomes the world + app bundles; the cover goes after the <body ...> line
  assert.match(build, /s = s\.replace\(\/\(<body\[\^>\]\*>\\n\)\/, \(m, b\) => b \+ coverHtml\(\)\);/);
  const page = src('../../permutation-server/web/frontier/index.html');
  const body = page.search(/<body[^>]*>\n/), app = page.indexOf('<script type="module" src="app.mjs"></script>');
  assert.ok(body >= 0 && app > body, 'the game page loads app.mjs after <body> (the fence then registers its window listeners first)');
  assert.equal((page.slice(0, body).match(/<script\b(?![^>]*type="module")[^>]*>/g) ?? []).length, 0, 'no classic script in <head> that could register listeners before the fence');
});

test('tg26: the browser check runs in PR CI (4 sizes × EN/JA, muted), after #411\'s smoke-cover-keys', () => {
  const ci = src('../../.github/workflows/ci.yml');
  const at = ci.indexOf('\n        run: node test-gaps-26-fence.mjs --dir dist-pages --origin "$ORIGIN" --prefix "$BASE" --view 375x667,390x844,667x375,1440x900 --lang en,ja\n');
  assert.ok(at > 0, 'the CI step');
  assert.ok(at > ci.indexOf('run: node smoke-cover-keys.mjs'), 'after smoke-cover-keys');
  const h = src('../demo/test-gaps-26-fence.mjs');
  assert.match(h, /chromium\.launch\(\{ headless: true, args: \['--mute-audio'\] \}\)/, 'muted (r0ze 2026-12-01)');
  for (const k of ['F2 the accessibility tree exposes no interactive', 'F4 real presses of the browser\'s shortcuts are not default-prevented', 'F7 the page\'s own aria-hidden written meanwhile stays', 'F7 the focus went to the control the script focused under the cover', 'F7 nothing in the page is aria-busy after the cover', 'F8 the cover went at the 9 s latest time']) assert.ok(h.includes(k), k);
});
