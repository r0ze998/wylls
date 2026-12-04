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
    const e = { name, kids, parent: null, clicked: 0, disabled: false, nodeType: 1,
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
  doc.off = (type, fn) => { listeners[type] = (listeners[type] ?? []).filter(f => f !== fn); };
  doc.fire = (type, ev) => { for (const fn of [...(listeners[type] ?? [])]) fn(ev); };
  doc.getElementById = id => (id === 'demo-cover' ? doc.cover : id === 'demo-result' ? doc.result ?? null : id === 'demo-upright' ? doc.upright ?? null : null);
  doc.state = { display };
  doc.defaultView = {
    getComputedStyle: () => ({ display: doc.state.display }),
    MutationObserver: class { constructor(fn) { this.fn = fn; observers.push(this); } observe() {} },
    matchMedia: () => ({ addEventListener() {} }),
  };
  doc.mutate = () => { for (const o of observers) o.fn([]); };
  return doc;
}
const key = (k, shiftKey = false) => { const ev = { key: k, shiftKey, prevented: false, stopped: false, preventDefault() { ev.prevented = true; }, stopImmediatePropagation() { ev.stopped = true; } }; return ev; };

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
  assert.match(src, /const rkeys = resultKeys\(doc\);/);
  assert.match(src, /doc\.body\.appendChild\(box\);\n(?:\s*\/\/.*\n)+\s*rkeys\?\.pull\(\);/, 'it opens with the focus on "Keep looking" (resultKeys\' pull: not under a modal above it)');
  doc.result = null; map.focus();
  doc.result = box; resultKeys(doc).pull();
  assert.equal(doc.activeElement, look, 'pull: the screen\'s first focus goes to "Keep looking"');
});

// (fix-458, verify-pr458 BREAK-1) the page's real cover fence (loadcover.mjs coverFence, #408/#411) on the fake page: its
// window listeners are the document's
function coverOn(doc) {
  const cover = doc.el('cover');
  doc.body.children.push(cover); cover.parentNode = doc.body; cover.hidden = false;
  doc.cover = cover;
  const win = Object.assign(doc.defaultView, { addEventListener: (t, fn) => doc.addEventListener(t, fn), removeEventListener: (t, fn) => doc.removeEventListener(t, fn), setTimeout() {} });
  return { cover, win };
}

test('fix-458 BREAK-1: a finished world reloaded — the result screen gives no focus under the load cover, then takes it when the cover goes', async () => {
  const { resultKeys } = await import('../demo/src/goalhud.mjs');
  const { coverFence } = await import('../demo/src/loadcover.mjs');
  const doc = fakeDoc();
  doc.removeEventListener = (t, fn) => doc.off(t, fn);
  const { cover, win } = coverOn(doc);
  const fence = coverFence(win, doc, cover);
  assert.equal(doc.activeElement, cover, 'the cover holds the focus (K1)');
  const rk = resultKeys(doc);
  const again = doc.el('again'), look = doc.el('look'), box = doc.el('box', [again, look]), map = doc.el('map');
  doc.result = box;
  // the screen's first focus (startGoalHud) and any script's focus() of "Keep looking" under the cover
  assert.doesNotThrow(() => { rk?.pull?.(); look.focus(); map.focus(); }, 'no "Maximum call stack size exceeded"');
  assert.equal(doc.activeElement, cover, 'the focus stays on the cover while it stands (#408/#411 K1)');
  for (const k of ['Tab', 'Escape']) { const ev = key(k); doc.fire('keydown', ev); assert.equal(doc.activeElement, cover, k); }
  assert.equal(look.clicked, 0, 'Escape under the cover presses nothing');
  // the cover goes (startLoadCover lift: removed, then the fence released)
  doc.cover = null; fence.release(); doc.mutate();
  assert.equal(doc.activeElement, look, 'the cover gone: "Keep looking" has the focus');
  doc.fire('keydown', key('Tab')); assert.equal(doc.activeElement, again, 'and Tab goes round the screen');
});

test('fix-458 BREAK-2: sideways phone — the upright notice (z 1000) leads over the result screen (z 200); the result takes the focus when it goes', async () => {
  const { resultKeys } = await import('../demo/src/goalhud.mjs');
  const { uprightFence } = await import('../demo/src/phonelayout.mjs');
  const doc = fakeDoc();
  const go = doc.el('go'), up = doc.el('up', [go]);
  const again = doc.el('again'), look = doc.el('look'), box = doc.el('box', [again, look]), map = doc.el('map');
  doc.upright = up;
  uprightFence(doc, up);
  const rk = resultKeys(doc);
  doc.result = box;
  assert.doesNotThrow(() => { rk?.pull?.(); look.focus(); }, 'no RangeError');
  assert.equal(doc.activeElement, go, 'the notice on top holds the focus');
  for (const ev of [key('Tab'), key('Tab', true), key('Tab')]) assert.doesNotThrow(() => doc.fire('keydown', ev), 'no RangeError per Tab');
  assert.equal(doc.activeElement, go, 'Tab stays on "Continue sideways anyway"');
  const esc = key('Escape'); doc.fire('keydown', esc);
  assert.equal(look.clicked, 0, 'Escape does not press the hidden screen\'s button under the notice');
  map.focus(); assert.equal(doc.activeElement, go);
  // "Continue sideways anyway" (body class) or the phone turned upright: the notice is display:none
  doc.state.display = 'none'; doc.mutate();
  assert.equal(doc.activeElement, look, 'the notice gone: the result screen takes the focus');
  doc.fire('keydown', key('Tab')); assert.equal(doc.activeElement, again);
});

test('fix-458 NIT-1: the playing speaker keeps its brass colour without aria-pressed', () => {
  const css = read('../../permutation-server/web/frontier/frontier.css');
  assert.match(css, /\n#sound-btn\[data-on="true"\] \{ color: var\(--brass-hi\); \}\n/);
  assert.match(css, /\.strip-r \.hud-btn \{ width: 36px; height: 36px; border-color: transparent;/, 'the strip keeps its transparent border');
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

test('fix-458: the finished-world reload browser check runs in key-tests (it joins through the page and signs), muted', () => {
  const ci = read('../../.github/workflows/ci.yml');
  const keyTests = ci.slice(ci.indexOf('\n  key-tests:'));
  assert.match(keyTests, /\n {10}node smoke-result-reload\.mjs --view 390x844,1440x900,667x375 --lang en,ja\n/);
  const sm = read('../demo/smoke-result-reload.mjs');
  assert.match(sm, /chromium\.launch\(muted\(\{ headless: true \}\)\)/);
  for (const k of ['R2 under the cover: the focus stays on the cover', 'R3 the upright notice holds the focus over the result screen', 'R4 after the cover: the focus is on "Keep looking"', 'R5 no page error after the reload']) assert.ok(sm.includes(k), k);
  // (#458 A11Y-1 with the cover: sideways, the upright notice takes the focus when the cover goes — the cover checks say so)
  assert.ok(read('../demo/smoke-cover-keys.mjs').includes('K5 the upright notice stands: the focus is on "Continue sideways anyway"'));
  assert.ok(read('../demo/test-gaps-26-fence.mjs').includes('F7 the upright notice stands: the focus is on "Continue sideways anyway", not under it'));
});

test('fix-loop56 BREAK-1: a focused result button below the card\'s fold is scrolled into the card\'s own view (not the page)', async () => {
  const { revealInCard, resultKeys } = await import('../demo/src/goalhud.mjs');
  // a card 17–358 px (border 2) that scrolls; its buttons laid out at content y 457–499 (667x375, loop-play56)
  const card = { scrollTop: 0, clientTop: 2, clientHeight: 339, getBoundingClientRect() { return { top: 17, bottom: 358 }; }, contains: x => x !== card && !!x?.inCard };
  const btn = (y0, y1) => ({ inCard: true, getBoundingClientRect: () => ({ top: y0 - card.scrollTop, bottom: y1 - card.scrollTop }) });
  const look = btn(474, 516);
  assert.equal(revealInCard(card, look), 516 + 8 - (19 + 339), 'scrolled by just enough, 8 px clear of the bottom edge');
  assert.equal(card.scrollTop, 166);
  const r = look.getBoundingClientRect(); assert.ok(r.top >= 19 && r.bottom <= 358, 'now in the card\'s visible box');
  assert.equal(revealInCard(card, look), 0, 'already in sight: no move (block "nearest")');
  const title = btn(40, 76);
  assert.equal(revealInCard(card, title), 40 - 8 - 19 - 166, 'above the visible part: scrolled up to it');
  card.scrollTop = 0;
  assert.equal(revealInCard(card, btn(10, 900)), -17, 'taller than the box: its top is shown');
  card.scrollTop = 0;
  assert.equal(revealInCard(card, { getBoundingClientRect: () => ({ top: 600, bottom: 640 }) }), 0, 'not inside the card: nothing');
  assert.equal(revealInCard(null, look), 0); assert.equal(revealInCard(card, {}), 0, 'no layout (node): nothing');
  assert.equal(card.scrollTop, 0);
  // wired: the screen's first focus and its Tab ring reveal the button in .dr-card; the page is never scrolled (preventScroll stays)
  const doc = fakeDoc();
  const again = doc.el('again'), lk = doc.el('look'), box = doc.el('box', [again, lk]);
  const dr = { scrollTop: 0, clientTop: 0, clientHeight: 100, getBoundingClientRect: () => ({ top: 0, bottom: 100 }), contains: x => x === again || x === lk };
  box.querySelector = sel => (sel === '.dr-card' ? dr : sel === '[data-dr="look"]' ? lk : null);
  for (const [b, y] of [[again, 300], [lk, 300]]) b.getBoundingClientRect = () => ({ top: y - dr.scrollTop, bottom: y + 40 - dr.scrollTop });
  doc.result = box; resultKeys(doc).pull();
  assert.equal(doc.activeElement, lk); assert.equal(dr.scrollTop, 248, 'first focus: "Keep looking" scrolled into the card\'s view');
  dr.scrollTop = 0; doc.fire('keydown', key('Tab'));
  assert.equal(doc.activeElement, again); assert.equal(dr.scrollTop, 248, 'Tab: "Play again" scrolled into view as well');
  const src = read('../demo/src/goalhud.mjs');
  assert.doesNotMatch(src.slice(src.indexOf('export function resultKeys'), src.indexOf('export function startGoalHud')), /\.focus\(\)|scrollIntoView/, 'the dialog\'s focus() keeps preventScroll and nothing walks up to scroll the page or the map');
});
