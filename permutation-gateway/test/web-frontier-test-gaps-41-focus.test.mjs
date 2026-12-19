// test-gaps-41: deliberate breaks of #458 (a11y-audit: the upright notice and result screen focus fences, names, states)
// and #460 (fix-loop54-kb + fix-460: the goal card keeps the keyboard focus — cardFocusKey / cardRefocus / cardMorph)
// that no test caught. Key-free: plain-object documents, no browser, no network, no key, no port.
//
// What each block pins (the break it turns red is in brackets; reports/test-gaps-41.md lists them):
//   R   resultKeys (goalhud.mjs) — the result screen's modal keyboard: the Tab ring skips disabled buttons and wraps both
//       ways, Enter and the other keys stay the page's, the focus on "Play again" is not pulled to "Keep looking" by a
//       body change, a hidden cover / notice is not "above", what lifts a modal above it is observed (body children,
//       body class, a resize), the listeners run in the capture phase
//   U   uprightFence (phonelayout.mjs) — Enter reaches "Continue sideways anyway", the focus is not re-given to the button
//       it is on, a turn of the phone (the media query's change) and a rewrite of the notice's words pull it, a notice
//       already shown when the fence starts takes it at once, a notice taken off the page fences nothing
//   N   the Show/Fold button's aria-expanded agrees with its own label, in both languages; the card's / panel's names
//   M   cardMorph — a seeded random walk of card markups: the patched card always equals a fresh write, the focus never
//       lands on another control, the focused node survives a write that keeps its row where it was; and the cases the walk
//       does not reach: a node holding the focus is not removed for a later match, a control two levels down tells rows
//       apart, a changed tag is not patched, a class-only change keeps the section; no <template> → false
//   K   cardFocusKey names the JSDoc's other controls (A / INPUT / SELECT / TEXTAREA) too
//
// Not pinned here (open PRs that change the same lines — #466 fix-loop56 rewrites resultKeys' focusin and resize
// handlers; the assertions below hold for its version too: it still pulls on resize, in the capture phase) and no open
// owner question (Q-A11Y-1..6: after Escape the focus is left where it falls, the race line's announcement, …).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resultKeys, cardHtml, cardFocusKey, cardRefocus, cardMorph } from '../demo/src/goalhud.mjs';
import { uprightFence } from '../demo/src/phonelayout.mjs';
import { inEachLang } from '../../permutation-server/web/lang.mjs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');

/**
 * A page of plain objects for the two fences: elements with focus()/click()/contains()/querySelector(All); listeners kept
 * with their options; a MutationObserver that is told only what it observes (target + childList / class attribute);
 * window listeners (resize) and a media query whose `change` can be fired; every focus counted (a focus event).
 */
function page({ display = 'flex' } = {}) {
  const listeners = [], observers = [], winListeners = {}, mq = [];
  const doc = { activeElement: null, focusEvents: 0, cover: null, upright: null, result: null };
  doc.body = { name: 'body', classes: new Set() };
  doc.activeElement = doc.body;
  const el = (name, kids = [], extra = {}) => {
    const e = { name, kids, parent: null, clicked: 0, disabled: false, hidden: false, isConnected: true, ...extra,
      focus() { if (e.disabled || !e.isConnected) return; if (doc.activeElement === e) return; doc.activeElement = e; doc.focusEvents++; doc.fire('focusin', { target: e }); },
      click() { e.clicked++; },
      contains(x) { for (let y = x; y; y = y.parent) if (y === e) return true; return false; },
      querySelector(sel) { return e.find(sel)[0] ?? null; },
      querySelectorAll(sel) { return e.find(sel); },
      find(sel) { const out = []; const walk = n => { for (const k of n.kids) { if (k.matches(sel)) out.push(k); walk(k); } }; walk(e); return out; },
      matches(sel) {
        if (sel === '[data-du="go"]') return e.role === 'go';
        if (sel === '[data-dr="look"]') return e.role === 'look';
        if (sel === 'button:not([disabled])') return !!e.button && !e.disabled;
        if (sel === 'button') return !!e.button;
        return false;
      } };
    for (const k of kids) k.parent = e;
    return e;
  };
  doc.button = (role, extra = {}) => el(role, [], { role, button: true, ...extra });
  doc.el = el;
  doc.addEventListener = (type, fn, opts) => listeners.push({ type, fn, capture: opts === true || !!opts?.capture });
  doc.listeners = type => listeners.filter(l => l.type === type);
  doc.fire = (type, ev) => { for (const l of doc.listeners(type)) l.fn(ev); };
  doc.getElementById = id => (id === 'demo-cover' ? doc.cover : id === 'demo-result' ? doc.result : id === 'demo-upright' ? doc.upright : null);
  doc.state = { display };
  doc.defaultView = {
    getComputedStyle: () => ({ display: doc.state.display }),
    MutationObserver: class { constructor(fn) { this.fn = fn; this.on = []; observers.push(this); } observe(target, opts) { this.on.push({ target, opts }); } },
    matchMedia: query => { const q = { query, fns: [], addEventListener(t, fn) { if (t === 'change') q.fns.push(fn); } }; mq.push(q); return q; },
    addEventListener: (t, fn) => { (winListeners[t] ??= []).push(fn); },
  };
  /** The page changes: `kind` 'childList' of `target`, or 'class' (a class attribute of `target`). Only observers that
   *  watch that are told — as a browser's MutationObserver. */
  doc.mutate = (target, kind) => {
    for (const o of observers) {
      const hit = o.on.some(({ target: t, opts }) => t === target && (kind === 'childList' ? !!opts.childList : !!opts.attributes && (!opts.attributeFilter || opts.attributeFilter.includes('class'))));
      if (hit) o.fn([{ type: kind === 'childList' ? 'childList' : 'attributes', target }]);
    }
  };
  doc.resize = () => { for (const fn of winListeners.resize ?? []) fn({}); };
  doc.mediaChange = () => { for (const q of mq) for (const fn of q.fns) fn({ matches: doc.state.display !== 'none' }); };
  return doc;
}
const key = (k, shiftKey = false) => { const ev = { key: k, shiftKey, prevented: false, preventDefault() { ev.prevented = true; } }; return ev; };
/** The result screen: Play again, Keep looking (+ more buttons). */
function resultScreen(doc, more = []) {
  const again = doc.button('again'), look = doc.button('look');
  const box = doc.el('box', [again, ...more, look]);
  return { again, look, box };
}

// ---------------------------------------------------------------- R: resultKeys
test('TG41-R1: the result screen\'s Tab ring skips a disabled button and wraps both ways; the Tab is the ring\'s, not the browser\'s', () => {
  const doc = page();
  const off = doc.button('off', { disabled: true });
  const { again, look, box } = resultScreen(doc, [off]);
  resultKeys(doc);
  doc.result = box;
  look.focus();
  const t1 = key('Tab'); doc.fire('keydown', t1);
  assert.equal(doc.activeElement, again, 'after the last: the first');
  assert.equal(t1.prevented, true, 'the browser does not move the focus a second time');
  doc.fire('keydown', key('Tab'));
  assert.equal(doc.activeElement, look, 'the disabled button between them is no stop');
  const s = key('Tab', true); doc.fire('keydown', s);
  assert.equal(doc.activeElement, again);
  doc.fire('keydown', key('Tab', true));
  assert.equal(doc.activeElement, look, 'Shift+Tab before the first: the last (it wraps backwards too)');
  assert.equal(s.prevented, true);
});

test('TG41-R2: Enter, Space and the arrows stay the page\'s while the result screen stands (Enter presses the focused button)', () => {
  const doc = page();
  const { look, box } = resultScreen(doc);
  resultKeys(doc);
  doc.result = box;
  look.focus();
  for (const k of ['Enter', ' ', 'ArrowDown', 'ArrowLeft', 'a']) {
    const ev = key(k); doc.fire('keydown', ev);
    assert.equal(ev.prevented, false, `${JSON.stringify(k)} is not taken`);
    assert.equal(doc.activeElement, look, `${JSON.stringify(k)} moves no focus`);
  }
});

test('TG41-R3: a Tab from outside the screen (the focus on <body>) goes to its first button', () => {
  const doc = page();
  const { again, box } = resultScreen(doc);
  resultKeys(doc);
  doc.result = box;
  assert.equal(doc.activeElement, doc.body);
  const t = key('Tab'); doc.fire('keydown', t);
  assert.equal(doc.activeElement, again);
  assert.equal(t.prevented, true);
  // no button to go to (none enabled): the Tab is left alone
  const doc2 = page();
  const lone = doc2.el('box', [doc2.button('look', { disabled: true })]);
  resultKeys(doc2); doc2.result = lone;
  const t2 = key('Tab'); doc2.fire('keydown', t2);
  assert.equal(t2.prevented, false);
});

test('TG41-R4: the focus on "Play again" stays there through body changes and resizes — no pull to "Keep looking", no new focus event', () => {
  const doc = page({ display: 'none' });
  const { again, look, box } = resultScreen(doc);
  resultKeys(doc);
  doc.result = box;
  look.focus();
  doc.fire('keydown', key('Tab'));
  assert.equal(doc.activeElement, again);
  const n = doc.focusEvents;
  for (let i = 0; i < 5; i++) { doc.mutate(doc.body, 'class'); doc.mutate(doc.body, 'childList'); doc.resize(); }
  assert.equal(doc.activeElement, again, 'the player\'s choice is kept');
  assert.equal(doc.focusEvents, n, 'and nothing is re-announced');
});

test('TG41-R5: a cover still in the page but hidden, or a hidden upright notice, is not a modal above the screen', () => {
  const doc = page({ display: 'flex' });
  const { look, box } = resultScreen(doc);
  const rk = resultKeys(doc);
  doc.result = box;
  doc.cover = doc.el('cover', [], { hidden: true });
  assert.equal(rk.above(), false, 'a hidden cover');
  rk.pull();
  assert.equal(doc.activeElement, look, 'so the screen takes the focus');
  doc.cover = doc.el('cover');
  assert.equal(rk.above(), true, 'a cover that stands is above');
  doc.cover = null;
  doc.upright = doc.el('up', [], { hidden: true });
  assert.equal(rk.above(), false, 'a notice with `hidden` (display flex from the style alone) is not above');
  doc.upright.hidden = false;
  assert.equal(rk.above(), true);
  doc.state.display = 'none';
  assert.equal(rk.above(), false, 'a notice the media query does not show');
});

test('TG41-R6: what lifts a modal above the screen is watched — the cover leaving <body>, the body class, a resize — each alone gives "Keep looking" the focus', () => {
  // (1) the cover leaves <body>: a childList change of <body>, nothing else
  {
    const doc = page({ display: 'none' });
    const { look, box } = resultScreen(doc);
    resultKeys(doc);
    doc.cover = doc.el('cover'); doc.result = box;
    doc.cover = null; doc.mutate(doc.body, 'childList');
    assert.equal(doc.activeElement, look, 'cover gone');
  }
  // (2) "Continue sideways anyway": the body class dpl-sideways-ok, the notice now display:none — a class change only
  {
    const doc = page({ display: 'flex' });
    const { look, box } = resultScreen(doc);
    resultKeys(doc);
    doc.upright = doc.el('up'); doc.result = box;
    assert.notEqual(doc.activeElement, look);
    doc.state.display = 'none'; doc.mutate(doc.body, 'class');
    assert.equal(doc.activeElement, look, 'Continue sideways anyway');
  }
  // (3) the phone turned upright: the media query stops showing the notice; no DOM change at all, a resize
  {
    const doc = page({ display: 'flex' });
    const { look, box } = resultScreen(doc);
    resultKeys(doc);
    doc.upright = doc.el('up'); doc.result = box;
    doc.state.display = 'none'; doc.resize();
    assert.equal(doc.activeElement, look, 'phone turned');
  }
});

test('TG41-R7: the result screen\'s keys and focus fence listen in the capture phase (a page handler below cannot stop them); no document → nothing', () => {
  const doc = page();
  resultKeys(doc);
  assert.deepEqual(doc.listeners('keydown').map(l => l.capture), [true]);
  assert.deepEqual(doc.listeners('focusin').map(l => l.capture), [true]);
  assert.equal(resultKeys(undefined), undefined);
  assert.equal(resultKeys({}), undefined);
});

// ---------------------------------------------------------------- U: uprightFence
function notice(doc) {
  const go = doc.button('go');
  const up = doc.el('up', [go]);
  doc.upright = up;
  return { go, up };
}

test('TG41-U1: Enter and Space reach "Continue sideways anyway" — the notice takes the Tab only', () => {
  const doc = page();
  const { go, up } = notice(doc);
  uprightFence(doc, up);
  assert.equal(doc.activeElement, go);
  for (const k of ['Enter', ' ', 'Escape', 'ArrowRight']) {
    const ev = key(k); doc.fire('keydown', ev);
    assert.equal(ev.prevented, false, `${JSON.stringify(k)} is not swallowed`);
  }
  const t = key('Tab'); doc.fire('keydown', t);
  assert.equal(t.prevented, true);
});

test('TG41-U2: a notice already shown when the fence starts (no load cover) takes the focus at once', () => {
  const doc = page();
  const { go, up } = notice(doc);
  uprightFence(doc, up);
  assert.equal(doc.activeElement, go);
});

test('TG41-U3: the focus already on the button is not given again by page changes — one focus event, not one per change', () => {
  const doc = page();
  const { go, up } = notice(doc);
  uprightFence(doc, up);
  assert.equal(doc.focusEvents, 1);
  // (a burst of body changes and media-query changes: the button is not focused anew)
  for (let i = 0; i < 5; i++) { doc.mutate(doc.body, 'childList'); doc.mediaChange(); }
  assert.equal(doc.activeElement, go);
  assert.equal(doc.focusEvents, 1);
});

test('TG41-U4: a phone turned sideways (the media query\'s change, no DOM change) pulls the focus to the notice', () => {
  const doc = page({ display: 'none' });
  const brand = doc.button('brand');
  const { go, up } = notice(doc);
  uprightFence(doc, up);
  brand.focus();
  assert.equal(doc.activeElement, brand, 'upright: the page has the keyboard');
  doc.state.display = 'flex'; doc.mediaChange();
  assert.equal(doc.activeElement, go, 'sideways: on "Continue sideways anyway"');
});

test('TG41-U5: the notice\'s words rewritten (the language switched: a new button) — the new button takes the focus', () => {
  const doc = page();
  const { go, up } = notice(doc);
  uprightFence(doc, up);
  assert.equal(doc.activeElement, go);
  // fillUp(): innerHTML anew — the old button leaves (the browser's focus falls to <body>), a new one stands
  go.isConnected = false; go.parent = null;
  const go2 = doc.button('go'); go2.parent = up; up.kids = [go2];
  doc.activeElement = doc.body;
  doc.mutate(up, 'childList');
  assert.equal(doc.activeElement, go2);
});

test('TG41-U6: a notice taken off the page fences nothing; no MutationObserver → no fence; the fence listens in the capture phase', () => {
  const doc = page();
  const brand = doc.button('brand');
  const { up } = notice(doc);
  up.isConnected = false;
  uprightFence(doc, up);
  brand.focus();
  assert.equal(doc.activeElement, brand);
  const t = key('Tab'); doc.fire('keydown', t);
  assert.equal(t.prevented, false);
  assert.deepEqual(doc.listeners('focusin').map(l => l.capture), [true]);
  assert.deepEqual(doc.listeners('keydown').map(l => l.capture), [true]);
  const doc2 = page(); delete doc2.defaultView.MutationObserver;
  assert.equal(uprightFence(doc2, notice(doc2).up), null);
});

test('TG41-U7: the page starts the fence — startPhoneLayout calls uprightFence on its notice once it is in <body>', () => {
  const src = read('../demo/src/phonelayout.mjs');
  const start = src.slice(src.indexOf('export function startPhoneLayout('));
  const append = start.indexOf('doc.body.appendChild(up);'), fence = start.indexOf('uprightFence(doc, up);');
  assert.ok(append > 0 && fence > append, 'uprightFence(doc, up) after the notice is appended');
  assert.ok(fence < start.indexOf('\n}\n'), 'inside startPhoneLayout');
});

// ---------------------------------------------------------------- N: names and states
test('TG41-N1: Show/Fold — aria-expanded agrees with the button\'s own label, in English and Japanese', () => {
  const m = { posted: false, player: 1, need: 3, hold: 3 };
  const out = inEachLang(() => [true, false].map(folded => cardHtml(m, undefined, { folded }).match(/<button type="button" data-dg="fold" aria-expanded="(true|false)">([^<]*)<\/button>/).slice(1)));
  for (const [l, [[fx, fLabel], [ux, uLabel]]] of Object.entries(out)) {
    assert.equal(fx, 'false', `${l}: folded → collapsed`);
    assert.equal(ux, 'true', `${l}: open → expanded`);
    assert.notEqual(fLabel, uLabel, `${l}: Show and Fold differ`);
  }
  assert.deepEqual([out.en[0][1], out.en[1][1]], ['Show', 'Fold']);
  assert.deepEqual([out.ja[0][1], out.ja[1][1]], ['ひらく', 'たたむ']);
});

test('TG41-N2: the card\'s and the travelers\' panel\'s names follow the language and the open traveler; the Travelers button\'s state follows the panel', () => {
  const g = read('../demo/src/goalhud.mjs'), tr = read('../demo/src/travelhud.mjs');
  // the card: its name written on every render (a language switch renames it), before the card is shown
  const render = g.slice(g.indexOf('  function render(force = false) {'), g.indexOf('  function placeFlags() {'));
  const set = render.indexOf("if (card.getAttribute('aria-label') !== name) card.setAttribute('aria-label', name);");
  assert.ok(set > 0 && set < render.indexOf('card.hidden = false;'), 'the card is renamed whenever its name differs, before it shows');
  // the travelers' panel: aria-expanded is brought up to date first (also when it closes), the name is the open traveler's
  const panel = tr.slice(tr.indexOf('  function renderPanel(force = false) {'));
  const exp = panel.indexOf("if (list.getAttribute('aria-expanded') !== String(!!(open && last))) list.setAttribute('aria-expanded', String(!!(open && last)));");
  assert.ok(exp > 0 && exp < panel.indexOf('if (!open || !last)'), 'aria-expanded before the early return that closes the panel');
  const detail = panel.slice(panel.indexOf('const m = panelModel(last, open, talk, l);'));
  assert.ok(/^\s*name = m\.name;/m.test(detail.slice(0, detail.indexOf('const rec ='))), 'one traveler open: the panel is named after them');
  const write = panel.indexOf('if (next !== html || force) { panel.innerHTML = next;');
  const name = panel.indexOf("if (panel.getAttribute('aria-label') !== name) panel.setAttribute('aria-label', name);");
  assert.ok(write > 0 && name > write && name < panel.indexOf('panel.hidden = false;'), 'the panel renamed on each render, before it shows');
  // and the names are in the page's language: Japanese words in Japanese, not the English 'goal' / 'traveler'
  // (fix-goalcard-lp, LP85-7: a Japanese title is printed as phrase spans — goalhud.mjs titleMarkup — so its text is read with the tags dropped)
  const titles = inEachLang(() => cardHtml({ posted: false, player: 1, need: 3, hold: 3 }).match(/<header>.*?<span>(.*?)<\/span>(?=<span class="dg-pill|<button)/)[1].replace(/<[^>]+>/g, ''));
  assert.match(titles.ja, /[^\x00-\x7f]/, 'the Japanese card title is Japanese');
  assert.notEqual(titles.en, titles.ja);
});

// ---------------------------------------------------------------- M: cardMorph, a seeded walk
/** A small DOM (element / text nodes, attributes, data-* → dataset, a <template> that parses plain markup); a removed node
 *  holding the focus drops it to <body>, as a browser does. */
function miniDom() {
  const doc = {};
  const node = props => Object.defineProperties({ parentNode: null, childNodes: [],
    get firstChild() { return this.childNodes[0] ?? null; },
    get nextSibling() { const k = this.parentNode?.childNodes; return k ? k[k.indexOf(this) + 1] ?? null : null; },
    contains(x) { for (let n = x; n; n = n.parentNode) if (n === this) return true; return false; },
    insertBefore(n, ref) { n.parentNode?.childNodes.splice(n.parentNode.childNodes.indexOf(n), 1); n.parentNode = this; const i = ref ? this.childNodes.indexOf(ref) : -1; if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n); return n; },
    removeChild(n) { this.childNodes.splice(this.childNodes.indexOf(n), 1); n.parentNode = null; if (n.contains(doc.activeElement)) doc.activeElement = doc.body; return n; },
  }, Object.getOwnPropertyDescriptors(props));
  const elem = tag => node({ nodeType: 1, nodeName: tag.toUpperCase(), tagName: tag.toUpperCase(), attributes: [],
    getAttribute(k) { return this.attributes.find(a => a.name === k)?.value ?? null; },
    hasAttribute(k) { return this.attributes.some(a => a.name === k); },
    setAttribute(k, v) { const a = this.attributes.find(x => x.name === k); if (a) a.value = String(v); else this.attributes.push({ name: k, value: String(v) }); },
    removeAttribute(k) { this.attributes = this.attributes.filter(a => a.name !== k); },
    get dataset() { return Object.fromEntries(this.attributes.filter(a => a.name.startsWith('data-')).map(a => [a.name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), a.value])); },
    get disabled() { return this.hasAttribute('disabled'); },
    get hidden() { return this.hasAttribute('hidden'); },
    querySelectorAll() { const out = []; const walk = n => { for (const c of n.childNodes) if (c.nodeType === 1) { if (/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(c.tagName)) out.push(c); walk(c); } }; walk(this); return out; },
    focus() { if (this.disabled) return; let n = this; while (n && n !== doc.body) n = n.parentNode; if (!n) return; if (this.tagName === 'SECTION' && !this.hasAttribute('tabindex')) return; doc.activeElement = this; } });
  const parse = (html, into) => {
    const stack = [into];
    for (const [, close, tag, attrs, text] of html.matchAll(/<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/g)) {
      const top = stack.at(-1);
      if (text !== undefined) { const t = node({ nodeType: 3, nodeName: '#text', data: text }); t.parentNode = top; top.childNodes.push(t); continue; }
      if (close) { stack.pop(); continue; }
      const e = elem(tag); for (const [, k, v] of attrs.matchAll(/([a-z-]+)(?:="([^"]*)")?/g)) e.setAttribute(k, v ?? '');
      e.parentNode = top; top.childNodes.push(e); stack.push(e);
    }
  };
  doc.body = elem('body');
  doc.activeElement = doc.body;
  doc.createElement = tag => { const e = elem(tag); if (tag === 'template') { e.content = node({ nodeType: 11, nodeName: '#document-fragment' }); Object.defineProperty(e, 'innerHTML', { set(h) { e.content.childNodes = []; parse(h, e.content); } }); } return e; };
  const card = elem('section'); card.ownerDocument = doc; card.parentNode = doc.body; doc.body.childNodes.push(card);
  card.write = h => { for (const c of [...card.childNodes]) card.removeChild(c); parse(h, card); };
  return { doc, card };
}
const shape = n => (n.nodeType === 3 ? `#${n.data}` : `<${n.tagName} ${n.attributes.map(a => `${a.name}=${a.value}`).sort().join(' ')}>${n.childNodes.map(shape).join('')}</>`);
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

/** One card markup from a state: sections (class, optional id) of rows; a row is a label and 0–2 controls. */
function markup(st) {
  return st.map(sec => `<section class="${sec.cls}"${sec.id ? ` id="${sec.id}"` : ''}><h3>${sec.title}</h3>${sec.rows.map(r => `<p class="${r.cls}">${r.text}${r.ctrls.map(c => ` <button type="button" data-dg="${c.dg}" data-n="${c.n}"${c.amount != null ? ` data-amount="${c.amount}"` : ''}${c.off ? ' disabled' : ''}>${c.label}</button>`).join('')}</p>`).join('')}</section>`).join('');
}
/** Where the control named `key` is in a state: section, row, disabled. */
const ctrlKey = c => `BUTTON|${c.amount != null ? `amount=${c.amount}|` : ''}dg=${c.dg}|n=${c.n}`.replace(/amount=\d+\|/, '');
function where(st, key) {
  for (let s = 0; s < st.length; s++) for (let r = 0; r < st[s].rows.length; r++) for (const c of st[s].rows[r].ctrls) if (ctrlKey(c) === key) return { s, r, off: !!c.off };
  return null;
}
function step(st, R, uid) {
  const s = structuredClone(st);
  const sec = s[Math.floor(R() * s.length)];
  const k = Math.floor(R() * 9);
  if (k === 0 && sec.rows.length) sec.rows.splice(Math.floor(R() * sec.rows.length), 1);                     // a row gone
  else if (k === 1) sec.rows.splice(Math.floor(R() * (sec.rows.length + 1)), 0, { cls: R() < 0.5 ? 'dg-me' : 'dg-row', text: `line ${uid()}`, ctrls: R() < 0.6 ? [{ dg: R() < 0.5 ? 'vote' : 'aid', n: String(uid()), label: 'Go' }] : [] });
  else if (k === 2 && sec.rows.length > 1) { const i = Math.floor(R() * sec.rows.length), j = Math.floor(R() * sec.rows.length); [sec.rows[i], sec.rows[j]] = [sec.rows[j], sec.rows[i]]; }
  else if (k === 3) for (const r of sec.rows) for (const c of r.ctrls) c.off = R() < 0.3;                        // busy / back
  else if (k === 4) for (const r of sec.rows) r.text = `${r.text.split(' ·')[0]} · ${uid()}`;                // words
  else if (k === 5) for (const r of sec.rows) for (const c of r.ctrls) if (c.amount != null) c.amount += 5;   // stocks grew
  else if (k === 6) sec.cls = sec.cls.endsWith(' dg-alert') ? sec.cls.replace(' dg-alert', '') : `${sec.cls} dg-alert`;
  else if (k === 7 && s.length < 4) s.splice(Math.floor(R() * (s.length + 1)), 0, { cls: 'dg-new', title: `T${uid()}`, rows: [] });
  else if (k === 8 && s.length > 1 && !sec.rows.length) s.splice(s.indexOf(sec), 1);
  return s;
}
const start = () => [
  { cls: 'dg-head', title: 'Goal', rows: [{ cls: 'dg-pill', text: 'turn 1', ctrls: [{ dg: 'fold', n: '', label: 'Fold' }] }] },
  { cls: 'dg-sci', title: 'Science', rows: [{ cls: 'dg-me', text: 'tech 2', ctrls: [{ dg: 'sci', n: '2', amount: 40, label: 'Contribute' }] }, { cls: 'dg-me', text: 'tech 3', ctrls: [{ dg: 'sci', n: '3', amount: 40, label: 'Contribute' }] }] },
  { cls: 'dg-dip', id: 'dg-dip', title: 'Council', rows: [1, 4, 5].map(n => ({ cls: 'dg-row', text: `nation ${n}`, ctrls: [{ dg: 'vote', n: String(n), label: 'Vote' }] })) },
];

test('TG41-M1: a seeded walk of 4 × 400 card writes with the focus on a control — patched = fresh write, never another control, kept when its row stays', () => {
  let kept = 0, keptOpportunities = 0, moved = 0;
  for (const seed of [1, 2, 3, 41]) {
    const R = rng(seed); let n = 1000; const uid = () => ++n;
    const { doc, card } = miniDom();
    let st = start();
    card.write(markup(st));
    for (let i = 0; i < 400; i++) {
      // the keyboard on some enabled control (as a Tab leaves it)
      if (!card.contains(doc.activeElement) || doc.activeElement === card) {
        const all = card.querySelectorAll().filter(b => !b.disabled);
        if (all.length) all[Math.floor(R() * all.length)].focus();
      }
      const was = doc.activeElement, wasKey = cardFocusKey(was);
      const at = wasKey ? where(st, wasKey) : null;
      const next = step(st, R, uid);
      const html = markup(next);
      assert.equal(cardMorph(card, html, doc), true);
      const fresh = miniDom(); fresh.card.write(html);
      assert.equal(card.childNodes.map(shape).join(''), fresh.card.childNodes.map(shape).join(''), `seed ${seed} step ${i}: the patched card = a fresh write`);
      const a = doc.activeElement;
      if (a !== doc.body && a !== card) assert.equal(cardFocusKey(a), wasKey, `seed ${seed} step ${i}: the focus is on the same control or nowhere — never another order`);
      // the focused control's row still in the same place (same sections, same rows in its section), enabled: the very node
      const to = wasKey ? where(next, wasKey) : null;
      const stays = at && to && !to.off && at.s === to.s && at.r === to.r && next.length === st.length && next.every((x, k) => x.cls === st[k].cls) && next[at.s].rows.length === st[at.s].rows.length;
      if (stays) { keptOpportunities++; if (a === was) kept++; }
      if (a !== was && a !== doc.body) moved++;
      // the fallback, as render() does: on the same control again or on the card
      if (wasKey && a === doc.body) assert.ok(['control', 'card'].includes(cardRefocus(card, wasKey, doc)));
      st = next;
    }
  }
  assert.ok(keptOpportunities > 100, `the walk exercised kept rows (${keptOpportunities})`);
  assert.equal(kept, keptOpportunities, 'every write that kept the focused row in place kept the very node (no focus event)');
  assert.equal(moved, 0, 'cardMorph itself never moves the focus to another node');
});

test('TG41-M2: a soft match is not taken from a later exact one — a new row inserted above the focused row of the same class keeps the focused node', () => {
  const { doc, card } = miniDom();
  const row = (n, t) => `<p class="dg-row">${t} <button type="button" data-dg="vote" data-n="${n}">Vote</button></p>`;
  card.write(`<section class="dg-dip">${row(4, 'Ember')}${row(5, 'Dunmar')}</section>`);
  const v5 = card.querySelectorAll().find(b => b.dataset.n === '5');
  v5.focus();
  // a plain line (same class, no control) appears first, and nation 4's row goes
  cardMorph(card, `<section class="dg-dip"><p class="dg-row">news</p>${row(5, 'Dunmar 2')}</section>`, doc);
  assert.equal(doc.activeElement, v5);
  assert.equal(v5.parentNode.childNodes[0].data, 'Dunmar 2 ');
  // the tree matches a fresh write
  const fresh = miniDom(); fresh.card.write(`<section class="dg-dip"><p class="dg-row">news</p>${row(5, 'Dunmar 2')}</section>`);
  assert.equal(card.childNodes.map(shape).join(''), fresh.card.childNodes.map(shape).join(''));
});

test('TG41-M3: a node holding the focus is never removed to reach a later match — swapped sections keep the focused section', () => {
  const { doc, card } = miniDom();
  const a = '<section class="dg-sci"><p>tech <button type="button" data-dg="sci" data-tech="2" data-amount="40">Contribute 40</button></p></section>';
  const b = '<section class="dg-eco"><p>caravan <button type="button" data-dg="eco" data-load="10">Send</button></p></section>';
  card.write(a + b);
  const sci = card.querySelectorAll()[0];
  sci.focus();
  cardMorph(card, b + a.replace(/40/g, '45'), doc);
  assert.equal(doc.activeElement, sci, 'the science button is the same node');
  assert.equal(sci.getAttribute('data-amount'), '45');
  const fresh = miniDom(); fresh.card.write(b + a.replace(/40/g, '45'));
  assert.equal(card.childNodes.map(shape).join(''), fresh.card.childNodes.map(shape).join(''));
});

test('TG41-M4: no <template> support → cardMorph declines (false) and leaves the card as it was, so render writes innerHTML', () => {
  const { doc, card } = miniDom();
  card.write('<p>x <button type="button" data-dg="fold">Fold</button></p>');
  const was = card.childNodes.map(shape).join('');
  const old = doc.createElement;
  doc.createElement = tag => { const e = old(tag); if (tag === 'template') delete e.content; return e; };
  assert.equal(cardMorph(card, '<p>y</p>', doc), false);
  assert.equal(card.childNodes.map(shape).join(''), was);
  assert.equal(cardMorph(null, '<p>y</p>', doc), false);
});

test('TG41-K1: cardFocusKey names a link, an input, a select and a textarea of the card too (the JSDoc\'s controls), by their data-*', () => {
  for (const tag of ['A', 'INPUT', 'SELECT', 'TEXTAREA']) {
    assert.equal(cardFocusKey({ tagName: tag, dataset: { act: 'x', n: '2' } }), `${tag}|act=x|n=2`, tag);
    assert.equal(cardFocusKey({ tagName: tag, dataset: {} }), null, `${tag} without data-*`);
  }
  assert.equal(cardFocusKey({ tagName: 'DIV', dataset: { act: 'x' } }), null);
});

test('TG41-M5: "holds the same controls" looks inside the row — a control two levels down still tells the rows apart, so the focused row is kept', () => {
  const { doc, card } = miniDom();
  const row = (n, t) => `<li class="dg-row"><span class="dg-who">${t} <button type="button" data-dg="vote" data-n="${n}">Vote</button></span></li>`;
  card.write(`<ul>${row(1, 'Aster')}${row(4, 'Ember')}</ul>`);
  const v4 = card.querySelectorAll().find(b => b.dataset.n === '4');
  v4.focus();
  // nation 1's row goes: the row of 1 is not taken for the row of 4 (its button would be replaced, the focus lost)
  cardMorph(card, `<ul>${row(4, 'Ember 2')}</ul>`, doc);
  assert.equal(doc.activeElement, v4, 'the very node');
  assert.equal(v4.parentNode.childNodes[0].data, 'Ember 2 ');
});

test('TG41-M6: an element whose tag changed is not patched in place — the tree is the fresh write\'s, tag for tag', () => {
  const { doc, card } = miniDom();
  card.write('<p class="dg-me">a</p><p class="dg-row">r <button type="button" data-dg="fold">Fold</button></p>');
  card.querySelectorAll()[0].focus();
  const next = '<div class="dg-me">a</div><p class="dg-row">r <button type="button" data-dg="fold">Fold</button></p>';
  cardMorph(card, next, doc);
  const fresh = miniDom(); fresh.card.write(next);
  assert.equal(card.childNodes.map(shape).join(''), fresh.card.childNodes.map(shape).join(''));
  assert.equal(card.childNodes[0].tagName, 'DIV');
});

test('TG41-M7: the focused control\'s section changes only its class (an alert on, then off) — the same node, no focus event', () => {
  const { doc, card } = miniDom();
  const sec = cls => `<section class="${cls}"><h3>Science</h3><p>tech <button type="button" data-dg="sci" data-tech="2" data-amount="40">Contribute</button></p></section><section class="dg-eco"><p>x</p></section>`;
  card.write(sec('dg-sci'));
  const b = card.querySelectorAll()[0];
  b.focus();
  for (const cls of ['dg-sci dg-alert', 'dg-sci', 'dg-sci dg-flash']) {
    cardMorph(card, sec(cls), doc);
    assert.equal(doc.activeElement, b, cls);
    assert.equal(card.childNodes[0].getAttribute('class'), cls);
  }
});
