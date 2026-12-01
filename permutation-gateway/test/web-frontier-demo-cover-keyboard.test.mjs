// fix-cover-keyboard (verify-pr408b §3): while the walletless demo's load cover stands, the keyboard reaches nothing under
// it — the keyboard / focus / assistive-tech half of `inert` (demo/src/loadcover.mjs coverFence). `inert` itself is not
// used: it takes the page out of hit testing too, and the placement hit tests look through the cover (#408, D-1).
// The browser check is ~/Projects/wylls-grok-state/evidence/fix-cover-keyboard/scripts/probe-keys.mjs (8 views).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coverFence, coverHtml, COVER_ID, COVER_MAX_MS } from '../demo/src/loadcover.mjs';

const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');

// a small stand-in DOM: elements with attributes, children, contains/focus; a window with capture listeners
function world() {
  const L = new Map();
  const win = {
    addEventListener: (t, f, o) => { assert.equal(o?.capture, true, `${t}: capture`); L.set(t, [...(L.get(t) ?? []), f]); },
    removeEventListener: (t, f) => L.set(t, (L.get(t) ?? []).filter(g => g !== f)),
    setTimeout: (f, ms) => { win.timer = { f, ms }; },
  };
  const doc = { activeElement: null };
  const el = (tag, id = '', attrs = {}) => {
    const e = { nodeType: 1, tagName: tag, id, isConnected: true, hidden: false, kids: [], A: { ...attrs },
      hasAttribute: a => a in e.A, getAttribute: a => e.A[a] ?? null, setAttribute: (a, v) => { e.A[a] = String(v); }, removeAttribute: a => { delete e.A[a]; },
      contains: o => o === e || e.kids.some(k => k.contains(o)), focus: () => { doc.activeElement = e; }, blur: () => { if (doc.activeElement === e) doc.activeElement = doc.body; } };
    return e;
  };
  doc.body = el('BODY'); doc.activeElement = doc.body;
  const cover = el('DIV', COVER_ID); cover.kids.push(el('P', `${COVER_ID}-text`));
  const style = el('STYLE'), page = el('MAIN', 'frontier'), map = el('DIV', 'map-clip', { 'aria-hidden': 'true' }), btn = el('BUTTON', 'demo-rel-btn');
  page.kids.push(btn);
  doc.body.children = [style, cover, page, map];
  cover.parentNode = doc.body;
  const fire = (t, target, init = {}) => {
    const e = { type: t, target, key: init.key, ctrlKey: !!init.ctrl, metaKey: !!init.meta, altKey: false, prevented: false, stopped: false,
      preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
    for (const f of L.get(t) ?? []) f(e);
    return e;
  };
  return { win, doc, cover, page, map, btn, style, fire, L };
}

test('fix-cover-keyboard: while the cover stands, keys, clicks and focus never reach the page; then it all comes back', () => {
  const W = world();
  const f = coverFence(W.win, W.doc, W.cover);
  assert.equal(W.win.__wyllsCoverFence, f); assert.equal(f.on, true);
  assert.equal(coverFence(W.win, W.doc, W.cover), f, 'idempotent');
  assert.equal(W.doc.activeElement, W.cover, 'the cover takes the focus');
  // keys: none reaches the page's own listeners; Tab / Enter / Space / arrows do nothing; browser shortcuts still work
  for (const key of ['Tab', 'Enter', ' ', 'ArrowRight', 'h', 'Escape']) for (const t of ['keydown', 'keypress', 'keyup']) {
    const e = W.fire(t, W.cover, { key }); assert.ok(e.stopped && e.prevented, `${t} ${key}`);
  }
  for (const [key, mod] of [['r', { ctrl: true }], ['f', { meta: true }], ['F5', {}]]) {
    const e = W.fire('keydown', W.cover, { key, ...mod }); assert.ok(e.stopped, key); assert.equal(e.prevented, false, `${key}: the browser's own shortcut`);
  }
  // activation of a control under the cover (a screen reader's or a script's click) is stopped; one on the cover is not
  for (const t of ['click', 'dblclick', 'auxclick', 'contextmenu', 'submit']) { const e = W.fire(t, W.btn); assert.ok(e.stopped && e.prevented, t); }
  assert.equal(W.fire('click', W.cover).stopped, false); assert.equal(W.fire('click', W.cover.kids[0]).stopped, false, 'inside the cover');
  assert.doesNotThrow(() => W.fire('click', W.win), 'a non-node target');
  // focus under the cover goes back to the cover and is remembered
  W.doc.activeElement = W.btn; W.fire('focusin', W.btn);
  assert.equal(W.doc.activeElement, W.cover);
  // assistive tech: the page's parts beside the cover are hidden and busy; the page's own aria-hidden is left alone
  assert.equal(W.page.getAttribute('aria-hidden'), 'true'); assert.equal(W.page.getAttribute('aria-busy'), 'true');
  assert.equal(W.map.getAttribute('aria-hidden'), 'true'); assert.equal(W.map.getAttribute('aria-busy'), 'true');
  assert.equal(W.style.hasAttribute('aria-hidden'), false, 'not a <style>'); assert.equal(W.cover.hasAttribute('aria-hidden'), false, 'never the cover');
  // the cover goes (as startLoadCover's lift: removed, then release)
  W.cover.isConnected = false; W.doc.activeElement = W.doc.body;
  f.release(); f.release();
  assert.equal(f.on, false);
  assert.equal(W.page.hasAttribute('aria-hidden'), false); assert.equal(W.page.hasAttribute('aria-busy'), false);
  assert.equal(W.map.getAttribute('aria-hidden'), 'true', "the page's own aria-hidden stays"); assert.equal(W.map.hasAttribute('aria-busy'), false);
  assert.equal(W.doc.activeElement, W.btn, 'the focus goes to what the page last focused');
  for (const t of ['keydown', 'keypress', 'keyup', 'click', 'submit', 'focusin']) assert.equal((W.L.get(t) ?? []).length, 0, `${t} listener removed`);
  assert.equal(W.win.timer.ms, COVER_MAX_MS + 1000, 'the latest time is the inline script\'s');
});

test('fix-cover-keyboard: a cover taken away without release (the inline latest-time removal) stops fencing at once', () => {
  const W = world();
  coverFence(W.win, W.doc, W.cover);
  W.cover.isConnected = false;
  const e = W.fire('keydown', W.doc.body, { key: 'Tab' }); assert.equal(e.stopped || e.prevented, false);
  assert.equal(W.fire('click', W.btn).stopped, false);
  W.win.timer.f(); assert.equal(W.win.__wyllsCoverFence.on, false, 'and the timer releases it');
  assert.equal(coverFence({}, W.doc, null), null, 'no cover: nothing');
});

test('fix-cover-keyboard: the page in the build — the fence script right after the cover, the cover focusable, lift releases it', () => {
  const html = coverHtml();
  assert.match(html, new RegExp(`<div id="${COVER_ID}" role="status" aria-live="polite" tabindex="-1">`));
  assert.match(html, new RegExp(`#${COVER_ID}:focus\\{outline:none\\}`));
  assert.match(html, /<\/p><\/div><script>\(function\(\)\{try\{[\s\S]*?<\/script><script>\(function coverFence\(win, doc, cover\) \{[\s\S]*\}\)\(window,document,document\.getElementById\('demo-cover'\)\);<\/script>\n$/, 'after the cover\'s own script, before the bundle');
  assert.equal(html.match(/<\/script>/g).length, 2, 'no </script> inside the fence source');
  assert.match(html, /win\.setTimeout\(release, 9000\)/); assert.equal(COVER_MAX_MS + 1000, 9000);
  // the test-gaps harnesses still strip the cover's div with the same pattern
  assert.match(html, /<div id="demo-cover"[\s\S]*?<\/p><\/div>/);
  const lc = src('../demo/src/loadcover.mjs');
  assert.match(lc, /doc\.getElementById\(`\$\{COVER_ID\}-css`\)\?\.remove\(\);\n {4}\/\/ [^\n]*\n {4}globalThis\.__wyllsCoverFence\?\.release\?\.\(\);/);
  // not `inert`: it would take the canvas out of elementsFromPoint (WHATWG HTML §6.3) and bring the pop-in back
  assert.doesNotMatch(lc.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ''), /\.inert\b|'inert'|"inert"/);
});

test('fix-cover-keyboard: the browser check (smoke-cover-keys.mjs) runs in CI before joining, on the phone, the PC and sideways, EN/JA', () => {
  const ci = src('../../.github/workflows/ci.yml');
  assert.match(ci, /\n {8}run: node smoke-cover-keys\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE" --view 375x667,390x844,1440x900,667x375 --lang en,ja --pre-join\n/);
  const sm = src('../demo/smoke-cover-keys.mjs');
  assert.match(sm, /if \(!opt\['pre-join'\]\) \{/, 'refuses to run as a joining smoke');
  for (const k of [': the focus is on the cover', 'under the cover: the focus stayed on it, no key or click reached the page', "a script's focus() on", 'K4 every key under the cover: at its going the page is as a load with no keys leaves it', 'under the cover navigated the page', 'K5 Enter on Relations opens its panel', 'nothing signed but the load-time preflight', 'no request left the host']) assert.ok(sm.includes(k), k);
  // (a key is judged only while the cover still stood after it — CI's first run saw the cover go after Enter — and the core
  //  keys must have been judged in at most TRIES loads)
  assert.match(sm, /if \(!s\.cover\) \{ seen\.push\(`\$\{k\}:\(cover went\)`\); all = false; break; \}/);
  assert.match(sm, /\['K3', 'Tab', 'Shift\+Tab', 'Enter', 'Space'\]\.every\(k => judged\.get\(k\)\)/);
});
