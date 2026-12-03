// a11y-audit (WCAG 2.2 AA audit of the walletless demo): the fixes A11Y-1 … A11Y-8, as behaviour where the code is a
// function (uprightFence, resultKeys, cardHtml, coverHtml) and as the page's own markup / style otherwise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');

// a small document: elements with focus(), contains(), querySelector by data attribute; listeners by type
function fakeDoc({ display = 'flex' } = {}) {
  const listeners = {}, observers = [];
  const doc = { activeElement: null, cover: null, body: { children: [] } };
  const el = (name, kids = []) => {
    const e = { name, kids, parent: null, clicked: 0, disabled: false,
      focus() { doc.activeElement = e; doc.fire('focusin', { target: e }); },
      click() { e.clicked++; },
      contains(x) { for (let y = x; y; y = y.parent) if (y === e) return true; return false; },
      querySelector(sel) { return e.find(sel)[0] ?? null; },
      querySelectorAll(sel) { return e.find(sel); },
      find(sel) { const out = []; const walk = n => { for (const k of n.kids) { if (k.matches(sel)) out.push(k); walk(k); } }; walk(e); return out; },
      matches(sel) { return sel === `[data-du="go"]` ? name === 'go' : sel === `[data-dr="look"]` ? name === 'look' : sel.startsWith('button') ? ['go', 'look', 'again'].includes(name) : false; },
      isConnected: true };
    for (const k of kids) k.parent = e;
    return e;
  };
  doc.el = el;
  doc.addEventListener = (type, fn) => { (listeners[type] ??= []).push(fn); };
  doc.fire = (type, ev) => { for (const fn of listeners[type] ?? []) fn(ev); };
  doc.getElementById = id => (id === 'demo-cover' ? doc.cover : id === 'demo-result' ? doc.result ?? null : null);
  doc.state = { display };
  doc.defaultView = {
    getComputedStyle: () => ({ display: doc.state.display }),
    MutationObserver: class { constructor(fn) { this.fn = fn; observers.push(this); } observe() {} },
    matchMedia: () => ({ addEventListener() {} }),
  };
  doc.mutate = () => { for (const o of observers) o.fn([]); };
  return doc;
}
const key = (k, shiftKey = false) => { const ev = { key: k, shiftKey, prevented: false, preventDefault() { ev.prevented = true; } }; return ev; };

test('A11Y-1: the upright notice holds the focus on its button while shown, not under the load cover', async () => {
  const { uprightFence } = await import('../demo/src/phonelayout.mjs');
  const doc = fakeDoc();
  const go = doc.el('go'), up = doc.el('up', [go]), brand = doc.el('brand');
  doc.cover = { id: 'demo-cover' };
  const f = uprightFence(doc, up);
  assert.ok(f, 'a browser-like window: the fence starts');
  assert.equal(doc.activeElement, null, 'under the cover the notice takes no focus (the cover fences the keyboard: #408/#411)');
  const t0 = key('Tab'); doc.fire('keydown', t0);
  assert.equal(t0.prevented, false, 'under the cover a Tab is the cover fence\'s, not the notice\'s');
  doc.cover = null; doc.mutate();
  assert.equal(doc.activeElement, go, 'the cover gone: the focus goes to "Continue sideways anyway"');
  for (const ev of [key('Tab'), key('Tab', true)]) { doc.fire('keydown', ev); assert.equal(ev.prevented, true); assert.equal(doc.activeElement, go, 'Tab / Shift+Tab stay on the button'); }
  brand.focus();
  assert.equal(doc.activeElement, go, 'a focus() of a control behind the notice comes back');
  doc.state.display = 'none';
  brand.focus();
  assert.equal(doc.activeElement, brand, 'the notice gone (Continue pressed / phone upright): the page has the keyboard again');
  const t1 = key('Tab'); doc.fire('keydown', t1);
  assert.equal(t1.prevented, false);
  assert.equal(uprightFence({}, up), null, 'no window (node, a fake page): nothing starts');
});

test('A11Y-6: the result screen — Tab goes round its buttons, Escape is "Keep looking", focus behind it comes back', async () => {
  const { resultKeys } = await import('../demo/src/goalhud.mjs');
  const doc = fakeDoc();
  const again = doc.el('again'), look = doc.el('look'), box = doc.el('box', [again, look]), map = doc.el('map');
  resultKeys(doc);
  const t0 = key('Tab'); doc.fire('keydown', t0);
  assert.equal(t0.prevented, false, 'no result screen: keys are the page\'s');
  doc.result = box;
  look.focus();
  doc.fire('keydown', key('Tab')); assert.equal(doc.activeElement, again);
  doc.fire('keydown', key('Tab')); assert.equal(doc.activeElement, look, 'round: after the last, the first');
  doc.fire('keydown', key('Tab', true)); assert.equal(doc.activeElement, again, 'Shift+Tab goes back');
  map.focus(); assert.equal(doc.activeElement, look, 'a focus() behind the screen comes back to "Keep looking"');
  const esc = key('Escape'); doc.fire('keydown', esc);
  assert.equal(esc.prevented, true); assert.equal(look.clicked, 1, 'Escape presses "Keep looking" (never "Play again")'); assert.equal(again.clicked, 0);
  const src = read('../demo/src/goalhud.mjs');
  assert.match(src, /box\.setAttribute\('aria-labelledby', 'demo-result-title'\)/, 'the dialog is named by its heading');
  assert.match(src, /<h2 id="demo-result-title">/);
  assert.match(src, /box\.querySelector\('\[data-dr="look"\]'\)\?\.focus\?\.\(\{ preventScroll: true \}\);/, 'it opens with the focus on "Keep looking"');
});

test('A11Y-3 / A11Y-8: the goal card and the travelers\' panel are named in the page\'s language; Show/Fold says its state', async () => {
  const src = read('../demo/src/goalhud.mjs'), trav = read('../demo/src/travelhud.mjs');
  assert.doesNotMatch(src, /setAttribute\('aria-label', 'goal'\)/);
  assert.match(src, /const name = m\.science \|\| m\.economy \|\| m\.exploration \|\| m\.diplomacy \? t\.titleAny : t\.title;/);
  assert.doesNotMatch(trav, /setAttribute\('aria-label', 'traveler'\)/);
  assert.match(trav, /list\.setAttribute\('aria-controls', 'demo-trav-panel'\); list\.setAttribute\('aria-expanded', 'false'\);/);
  assert.match(src, /data-dg="fold" aria-expanded="\$\{folded \? 'false' : 'true'\}"/);
});

test('A11Y-2: the demo\'s dark cards draw the focus ring in the HUD\'s light brass (#f0d48a), not the parchment teal', () => {
  assert.match(read('../demo/src/goalhud.mjs'), /#demo-goal :focus-visible\{outline-color:#f0d48a\}/);
  // (not the Travelers / Relations buttons and the traveler markers: their ring lies on the map, light and dark — Q-A11Y-2)
  assert.match(read('../demo/src/phonelayout.mjs'), /#demo-upright :focus-visible,#dpl-held :focus-visible\{outline-color:#f0d48a\}/);
  assert.match(read('../../permutation-server/web/frontier/frontier.css'), /--brass-hi: #f0d48a;/, 'the colour is the theme\'s own --brass-hi');
});

test('A11Y-4: the sound button\'s label says the action and it carries no aria-pressed; the icon follows data-on', () => {
  const app = read('../../permutation-server/web/frontier/app.mjs'), css = read('../../permutation-server/web/frontier/frontier.css');
  assert.doesNotMatch(app, /b\.setAttribute\('aria-pressed', String\(on\)\)/);
  assert.match(app, /if \(b\.dataset\.on !== String\(on\)\) b\.dataset\.on = String\(on\);/);
  for (const page of ['index.html', 'practice.html', 'spectate.html']) {
    const html = read(`../../permutation-server/web/frontier/${page}`);
    assert.match(html, /id="sound-btn" data-act="sound" data-on="false"/, page);
    assert.doesNotMatch(html, /id="sound-btn"[^>]*aria-pressed/, page);
  }
  assert.doesNotMatch(css, /#sound-btn\[aria-pressed/);
  assert.equal((css.match(/#sound-btn\[data-on="false"\]/g) ?? []).length, 3);
});

test('A11Y-5: the wait plate\'s muted line takes the plate\'s secondary ink', () => {
  assert.match(read('../../permutation-server/web/frontier/frontier.css'), /\n\.waitp-body \.muted \{ color: var\(--hud-ink-2\); \}\n/);
});

test('A11Y-7: the load cover sets <html lang> with its words, before the bundle runs', async () => {
  const { coverHtml } = await import('../demo/src/loadcover.mjs');
  const html = coverHtml();
  assert.match(html, /try\{document\.documentElement\.lang=l\}catch\(e\)\{\}var p=document\.getElementById\('demo-cover-text'\);/);
});
