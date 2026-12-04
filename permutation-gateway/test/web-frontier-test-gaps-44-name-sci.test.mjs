// test-gaps-44: breaks no test caught in code merged 12-04 late morning — #469 fix-loop57 (hud/kbfocus.mjs nameRest: the
// part / drawer body the keyboard focus rests on is role=group named by its heading or the drawer's title while it rests;
// goalhud ownSciJudged: the player's own price from knownBy from the turn after `at`). The #473 half (repin tool) is in
// scripts/ci/repin-node-key-reviewed.test.mjs. Key-free: no browser, no network, no key. Method and the break list:
// ~/Projects/wylls-grok-state/reports/test-gaps-44.md. The repo has no jsdom: the small DOM below is test-gaps-42's
// (web-frontier-test-gaps-42-kbfocus.test.mjs), copied (a test file cannot be imported without running its tests), with
// the drawer as index.html has it: section#panel aria-labelledby="panel-title" > h2#panel-title + div#panel-body.
//
//   TG44-N  nameRest: who is named and by what (a Tab stop of its own, role / aria-label / aria-labelledby already there,
//           h2–h4 with an id, no heading, no named ancestor), what is given back (on blur, on a refused focus, never a
//           name the node had), and that a same-view patch (morphHtml) keeps the given name only while it is given
//   TG44-S  ownSciJudged: a record without a tech's cost prices it from knownBy in turn `at` as well
import test from 'node:test';
import assert from 'node:assert/strict';
import { carryName, landFocus, morphHtml } from '../../permutation-server/web/frontier/hud/kbfocus.mjs';
import * as H from '../demo/src/goalhud.mjs';

// ---------------------------------------------------------------- a small DOM
const VOID = new Set(['INPUT', 'BR', 'IMG', 'HR']);
const FOCUSABLE = new Set(['BUTTON', 'SUMMARY', 'INPUT', 'SELECT', 'TEXTAREA']);
/** one compound selector: tag, #id (CSS escapes), .class, [attr], [attr="v"], :not(compound), :disabled */
function parseCompound(s) {
  const parts = []; let i = 0;
  const ident = () => { let out = ''; while (i < s.length) { const c = s[i]; if (c === '\\') { out += s[i + 1]; i += 2; } else if (/[\w-]/.test(c)) { out += c; i++; } else break; } return out; };
  if (s[i] === '*') i++; else if (/[a-zA-Z]/.test(s[i] ?? '')) { const t = ident(); parts.push(e => e.tagName === t.toUpperCase()); }
  while (i < s.length) {
    const c = s[i];
    if (c === '#') { i++; const id = ident(); parts.push(e => e.getAttribute('id') === id); }
    else if (c === '.') { i++; const k = ident(); parts.push(e => (e.getAttribute('class') ?? '').split(/\s+/).includes(k)); }
    else if (c === '[') { const j = s.indexOf(']', i); const m = s.slice(i + 1, j).match(/^([\w-]+)(?:="([^"]*)")?$/); if (!m) throw new SyntaxError(s); i = j + 1; parts.push(m[2] === undefined ? e => e.hasAttribute(m[1]) : e => e.getAttribute(m[1]) === m[2]); }
    else if (s.startsWith(':not(', i)) { const j = s.indexOf(')', i); const inner = parseCompound(s.slice(i + 5, j)); i = j + 1; parts.push(e => !inner(e)); }
    else if (s.startsWith(':disabled', i)) { i += 9; parts.push(e => e.disabled); }
    else throw new SyntaxError(`selector: ${s}`);
  }
  return e => e.nodeType === 1 && parts.every(p => p(e));
}
const selector = sel => { const list = sel.split(',').map(x => parseCompound(x.trim())); return e => list.some(f => f(e)); };
const styleOf = e => e.getAttribute?.('style') ?? '';

function miniDom({ titled = true } = {}) {
  const doc = { focusCalls: [] };
  const base = {
    parentNode: null,
    get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; },
    get firstChild() { return this.childNodes[0] ?? null; },
    get nextSibling() { const k = this.parentNode?.childNodes; return k ? k[k.indexOf(this) + 1] ?? null : null; },
    get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === doc.root; },
    get ownerDocument() { return doc; },
    contains(x) { for (let n = x; n; n = n.parentNode) if (n === this) return true; return false; },
    insertBefore(n, ref) {
      if (n.parentNode) n.parentNode.removeChild(n);
      n.parentNode = this; const i = ref ? this.childNodes.indexOf(ref) : -1;
      if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n);
      return n;
    },
    appendChild(n) { return this.insertBefore(n, null); },
    removeChild(n) {
      this.childNodes.splice(this.childNodes.indexOf(n), 1); n.parentNode = null;
      if (doc.activeElement && n.contains(doc.activeElement)) doc.activeElement = doc.body;   // as a browser: the focus falls to <body>
      return n;
    },
  };
  const mk = props => { const n = Object.create(base); n.childNodes = []; Object.defineProperties(n, Object.getOwnPropertyDescriptors(props)); return n; };
  const text = data => mk({ nodeType: 3, nodeName: '#text', data });
  const elem = tag => {
    const T = tag.toUpperCase();
    const e = mk({
      nodeType: 1, nodeName: T, tagName: T, attributes: [], listeners: [], _checked: null, _selected: null,
      getAttribute(k) { return this.attributes.find(a => a.name === k)?.value ?? null; },
      hasAttribute(k) { return this.attributes.some(a => a.name === k); },
      setAttribute(k, v) { const a = this.attributes.find(x => x.name === k); if (a) a.value = String(v); else this.attributes.push({ name: k, value: String(v), namespaceURI: null }); },
      setAttributeNS(ns, k, v) { this.setAttribute(k, v); },
      removeAttribute(k) { this.attributes = this.attributes.filter(a => a.name !== k); },
      get id() { return this.getAttribute('id') ?? ''; },
      get disabled() { return this.hasAttribute('disabled'); },
      get hidden() { return this.hasAttribute('hidden'); },
      get type() { return (this.getAttribute('type') ?? (T === 'BUTTON' ? 'submit' : 'text')).toLowerCase(); },
      get checked() { return this._checked ?? this.hasAttribute('checked'); }, set checked(v) { this._checked = !!v; },
      get defaultSelected() { return this.hasAttribute('selected'); },
      get selected() { return this._selected ?? this.defaultSelected; },
      set selected(v) { if (v) for (const o of this.parentNode?.options ?? []) if (o !== this) o._selected = false; this._selected = !!v; },
      get options() { return this.childNodes.filter(c => c.tagName === 'OPTION'); },
      get value() { return (this.options.find(o => o.selected) ?? this.options[0])?.getAttribute('value') ?? ''; },
      matches(sel) { return selector(sel)(this); },
      closest(sel) { const f = selector(sel); for (let n = this; n?.nodeType === 1; n = n.parentNode) if (f(n)) return n; return null; },
      querySelectorAll(sel) { const f = selector(sel), out = []; const walk = n => { for (const c of n.childNodes) if (c.nodeType === 1) { if (f(c)) out.push(c); walk(c); } }; walk(this); return out; },
      querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; },
      getClientRects() { return this.isConnected && !this.closest('[hidden]') && !this.closest('[data-none]') ? [{}] : []; },
      checkVisibility(opts = {}) {
        doc.visOpts = opts;
        for (let n = this.parentNode; n?.nodeType === 1; n = n.parentNode) if (/content-visibility:hidden/.test(styleOf(n))) return false;
        if (opts.visibilityProperty) for (let n = this; n?.nodeType === 1; n = n.parentNode) if (/(^|;)visibility:hidden/.test(styleOf(n))) return false;
        return true;
      },
      addEventListener(type, f, o) { this.listeners.push({ type, f, once: !!o?.once }); },
      focus(opts) {
        doc.focusCalls.push({ el: this, opts });
        if (this.refuse || !this.isConnected || this.disabled || this.closest('[hidden], [inert], [data-none]')) return;
        if (!this.checkVisibility({ visibilityProperty: true })) return;
        if (!FOCUSABLE.has(T) && !(T === 'A' && this.hasAttribute('href')) && !this.hasAttribute('tabindex')) return;
        const was = doc.activeElement; if (was === this) return;
        doc.activeElement = this;
        if (was?.listeners) { const b = was.listeners.filter(l => l.type === 'blur'); was.listeners = was.listeners.filter(l => !(l.type === 'blur' && l.once)); for (const l of b) l.f(); }
      },
    });
    // data-* as dataset (read, write, delete), as a browser's DOMStringMap
    const camel = k => k.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), dash = k => k.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
    e.dataset = new Proxy({}, {
      get: (_, k) => (typeof k === 'string' ? e.getAttribute(`data-${dash(k)}`) ?? undefined : undefined),
      set: (_, k, v) => { e.setAttribute(`data-${dash(k)}`, v); return true; },
      deleteProperty: (_, k) => { e.removeAttribute(`data-${dash(k)}`); return true; },
      ownKeys: () => e.attributes.filter(a => a.name.startsWith('data-')).map(a => camel(a.name.slice(5))),
      getOwnPropertyDescriptor: (_, k) => { const v = e.getAttribute(`data-${dash(k)}`); return v == null ? undefined : { value: v, enumerable: true, configurable: true }; },
    });
    Object.defineProperty(e, 'innerHTML', { configurable: true, set(h) { for (const c of [...this.childNodes]) this.removeChild(c); parse(h, this); } });
    return e;
  };
  const parse = (html, into) => {
    const stack = [into];
    for (const [, close, tag, attrs, data] of html.matchAll(/<(\/?)([a-zA-Z0-9]+)([^>]*)>|([^<]+)/g)) {
      const top = stack.at(-1);
      if (data !== undefined) { top.appendChild(text(data)); continue; }
      if (close) { stack.pop(); continue; }
      const e = elem(tag);
      for (const [, k, v] of attrs.matchAll(/([a-zA-Z-]+)(?:="([^"]*)")?/g)) e.setAttribute(k, v ?? '');
      top.appendChild(e); if (!VOID.has(e.tagName)) stack.push(e);
    }
  };
  doc.root = elem('html'); doc.body = elem('body'); doc.root.appendChild(doc.body);
  doc.activeElement = doc.body;
  doc.createElement = tag => { const e = elem(tag); if (tag === 'template') e.content = mk({ nodeType: 11, nodeName: '#document-fragment', get innerHTML() { return ''; } }), Object.defineProperty(e, 'innerHTML', { set(h) { e.content.childNodes = []; parse(h, e.content); } }); return e; };
  // (test-gaps-44) the drawer as index.html has it; `titled: false` = a body with no named ancestor
  const panel = elem('div'); panel.setAttribute('id', 'panel-body');
  if (titled) {
    const sec = elem('section'); sec.setAttribute('id', 'panel'); sec.setAttribute('aria-labelledby', 'panel-title');
    const h = elem('h2'); h.setAttribute('id', 'panel-title'); sec.appendChild(h); sec.appendChild(panel); doc.body.appendChild(sec);
  } else doc.body.appendChild(panel);
  return { doc, panel, parse, elem };
}
/** a node's shape: tag, sorted attributes, live checked / selected, children — what the page shows */
const shape = n => (n.nodeType === 3 ? n.data
  : `<${n.tagName}${n.attributes.map(a => ` ${a.name}=${a.value}`).sort().join('')}${n.tagName === 'INPUT' ? ` :${n.checked}` : ''}${n.tagName === 'OPTION' ? ` :${n.selected}` : ''}>${n.childNodes.map(shape).join('')}</>`);
const fresh = markup => { const { panel } = miniDom(); panel.innerHTML = markup; return panel.childNodes.map(shape).join(''); };
const $$ = (root, sel) => root.querySelectorAll(sel);

/** the focus on a control of view `a`, then view `b` written into the drawer, then landFocus → { r, doc, panel } */
function landAfter(a, b, opts) {
  const { panel, doc } = miniDom(opts);
  panel.innerHTML = a;
  $$(panel, 'button')[0].focus();
  const name = carryName(panel, null, doc);
  panel.innerHTML = b;
  return { r: landFocus(panel, name, doc), doc, panel };
}
const attrs = (el, ...ks) => Object.fromEntries(ks.map(k => [k, el.getAttribute(k)]));
const GO = '<button data-act="go">Go</button>';
const OTHER = '<button data-act="other">o</button>';

// ---------------------------------------------------------------- N: nameRest (#469 nit-3)
test('TG44-N1: a part with a Tab stop of its own is not named — the landing gives back only what it added, and it added nothing', () => {
  const { r, doc, panel } = landAfter(`<section id="hp-list" tabindex="0">${GO}</section>${OTHER}`, `<section id="hp-list" tabindex="0"><h3 id="hp-list-h">List</h3></section>${OTHER}`);
  assert.equal(r.how, 'part');
  const part = doc.activeElement;
  assert.equal(part.id, 'hp-list');
  assert.deepEqual(attrs(part, 'role', 'aria-labelledby', 'data-kb-name'), { role: null, 'aria-labelledby': null, 'data-kb-name': null }, 'no name given: blur would never take it back (the blur hook is for own landings only)');
  $$(panel, 'button')[0].focus();
  assert.deepEqual(attrs(part, 'role', 'aria-labelledby', 'tabindex'), { role: null, 'aria-labelledby': null, tabindex: '0' });
});

test('TG44-N2: a part that already has a role, an aria-label or an aria-labelledby keeps exactly what it had — on landing and after the blur', () => {
  for (const [own, want] of [
    [' role="list"', { role: 'list', 'aria-label': null, 'aria-labelledby': null }],
    [' aria-label="Lots"', { role: null, 'aria-label': 'Lots', 'aria-labelledby': null }],
    [' role="region" aria-labelledby="hp-build-h"', { role: 'region', 'aria-label': null, 'aria-labelledby': 'hp-build-h' }],
  ]) {
    const { r, doc, panel } = landAfter(`<section id="hp-build"${own}>${GO}</section>${OTHER}`, `<section id="hp-build"${own}><h3 id="hp-build-h">Building</h3><p>queued</p></section>${OTHER}`);
    assert.equal(r.how, 'part', own);
    const part = doc.activeElement;
    assert.deepEqual(attrs(part, 'role', 'aria-label', 'aria-labelledby'), want, `${own}: landing`);
    assert.equal(part.dataset.kbName, undefined, `${own}: not marked as named`);
    assert.equal(part.getAttribute('tabindex'), '-1', `${own}: the landing's tabindex is still given`);
    $$(panel, 'button')[0].focus();   // Tab on
    assert.deepEqual(attrs(part, 'role', 'aria-label', 'aria-labelledby'), want, `${own}: after the blur, its own name is not taken away`);
    assert.equal(part.getAttribute('tabindex'), null, `${own}: only the tabindex goes back`);
  }
});

test('TG44-N3: a part is named by its first h2 / h3 / h4 that has an id — a heading without an id, or an h5, does not name it', () => {
  for (const [inner, want] of [
    ['<h2 id="p-h2">A</h2>', 'p-h2'],
    ['<h4 id="p-h4">A</h4>', 'p-h4'],
    ['<h3>no id</h3><p>x</p><h4 id="p-late">B</h4>', 'p-late'],
    ['<div><h3 id="p-deep">C</h3></div>', 'p-deep'],
    ['<h5 id="p-h5">D</h5>', 'panel-title'],
    ['<h3>no id</h3>', 'panel-title'],
  ]) {
    const { r, doc } = landAfter(`<div id="v-part">${GO}</div>${OTHER}`, `<div id="v-part">${inner}</div>${OTHER}`);
    assert.equal(r.how, 'part', inner);
    assert.deepEqual(attrs(doc.activeElement, 'role', 'aria-labelledby'), { role: 'group', 'aria-labelledby': want }, inner);
  }
});

test('TG44-N4: a part with no heading of its own is named by the drawer\'s title; the drawer body by the title even with a heading inside', () => {
  const p = landAfter(`<div id="v-x">${GO}</div>${OTHER}`, `<div id="v-x"><p>Your order is on its way</p></div>${OTHER}`);
  assert.equal(p.r.how, 'part');
  assert.deepEqual(attrs(p.doc.activeElement, 'role', 'aria-labelledby'), { role: 'group', 'aria-labelledby': 'panel-title' });
  const b = landAfter(`<div id="join">${GO}</div>`, '<h3 id="first-h">First village</h3><p>This is your village.</p>');
  assert.equal(b.r.how, 'body');
  assert.equal(b.doc.activeElement, b.panel);
  assert.deepEqual(attrs(b.panel, 'role', 'aria-labelledby'), { role: 'group', 'aria-labelledby': 'panel-title' });
});

test('TG44-N5: no named ancestor (no title to point at): the landing still takes the focus, with no role and no empty name', () => {
  const { r, doc, panel } = landAfter(`<div id="join">${GO}</div>`, '<p>This is your village.</p>', { titled: false });
  assert.equal(r.how, 'body');
  assert.equal(doc.activeElement, panel);
  assert.deepEqual(attrs(panel, 'role', 'aria-labelledby', 'data-kb-name', 'tabindex'), { role: null, 'aria-labelledby': null, 'data-kb-name': null, tabindex: '-1' });
  // a part with no heading in such a drawer: the same
  const p = landAfter(`<div id="v-x">${GO}</div>${OTHER}`, `<div id="v-x"><p>queued</p></div>${OTHER}`, { titled: false });
  assert.equal(p.r.how, 'part');
  assert.deepEqual(attrs(p.doc.activeElement, 'role', 'aria-labelledby'), { role: null, 'aria-labelledby': null });
});

test('TG44-N6: a focus refused after the name was given leaves no role, no name and no mark behind (part and body)', () => {
  const { panel, doc } = miniDom();
  panel.innerHTML = `<div id="v-x">${GO}</div>`;
  $$(panel, 'button')[0].focus();
  const name = carryName(panel, null, doc);
  panel.innerHTML = '<div id="v-x"><h3 id="v-x-h">X</h3></div>';
  const part = $$(panel, 'div')[0]; part.refuse = true;
  assert.equal(landFocus(panel, name, doc).how, 'body');
  assert.deepEqual(attrs(part, 'role', 'aria-labelledby', 'data-kb-name', 'tabindex'), { role: null, 'aria-labelledby': null, 'data-kb-name': null, tabindex: null }, 'the refused part');
  assert.deepEqual(attrs(panel, 'role', 'aria-labelledby'), { role: 'group', 'aria-labelledby': 'panel-title' }, 'the body took it, named');
  // the body refusing too
  doc.activeElement = doc.body;
  for (const k of ['role', 'aria-labelledby', 'tabindex', 'data-kb-name', 'data-kb-land']) panel.removeAttribute(k);
  panel.refuse = true;
  assert.equal(landFocus(panel, name, doc).how, 'body');
  assert.deepEqual(attrs(panel, 'role', 'aria-labelledby', 'data-kb-name', 'tabindex'), { role: null, 'aria-labelledby': null, 'data-kb-name': null, tabindex: null }, 'the refused body');
});

test('TG44-N7: a same-view patch (morphHtml) keeps the given name while the focus rests; after the blur the next patch follows the markup', () => {
  const { panel, doc } = miniDom();
  const view = n => `<div id="v-train" class="c${n}"><h3 id="v-train-h">Train</h3><p>${n}</p></div>${OTHER}`;
  panel.innerHTML = `<div id="v-train">${GO}</div>${OTHER}`;
  $$(panel, 'button')[0].focus();
  const name = carryName(panel, null, doc);
  panel.innerHTML = view(1);
  assert.equal(landFocus(panel, name, doc).how, 'part');
  const part = doc.activeElement;
  morphHtml(panel, view(2), doc);
  assert.equal(doc.activeElement, part, 'the same node');
  assert.deepEqual(attrs(part, 'role', 'aria-labelledby', 'data-kb-name', 'class'), { role: 'group', 'aria-labelledby': 'v-train-h', 'data-kb-name': '1', class: 'c2' }, 'the name survives; other attributes follow the markup');
  $$(panel, 'button')[0].focus();
  assert.deepEqual(attrs(part, 'role', 'aria-labelledby', 'data-kb-name'), { role: null, 'aria-labelledby': null, 'data-kb-name': null }, 'taken back on blur');
  morphHtml(panel, view(3), doc);
  assert.deepEqual(attrs(part, 'role', 'aria-labelledby'), { role: null, 'aria-labelledby': null }, 'not put back by a later patch');
});

test('TG44-N8: a landed part that was NOT named (its own role) follows the markup for role / name — only a given name is kept', () => {
  const { panel, doc } = miniDom();
  panel.innerHTML = `<section id="hp-build" role="region" aria-labelledby="hp-build-h">${GO}</section>${OTHER}`;
  $$(panel, 'button')[0].focus();
  const name = carryName(panel, null, doc);
  panel.innerHTML = `<section id="hp-build" role="region" aria-labelledby="hp-build-h"><h3 id="hp-build-h">Building</h3></section>${OTHER}`;
  assert.equal(landFocus(panel, name, doc).how, 'part');
  const part = doc.activeElement;
  assert.equal(part.dataset.kbLand, '1');
  morphHtml(panel, `<section id="hp-build"><h3 id="hp-build-h">Building</h3></section>${OTHER}`, doc);
  assert.equal(doc.activeElement, part);
  assert.deepEqual(attrs(part, 'role', 'aria-labelledby', 'tabindex'), { role: null, 'aria-labelledby': null, tabindex: '-1' }, 'the markup dropped role and name: so does the node; the landing keeps only its tabindex');
});

// ---------------------------------------------------------------- S: ownSciJudged (#469 nit-1)
// loop-play57 k4's record shape (web-frontier-demo-fix-loop57.test.mjs): Cinder (2), tech 1 learned first by 1 and 4 at t116
const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3 };
const FAVOURS = ['diplomacy', 'science', 'science', 'territory', 'science', 'territory'];
const rec = ({ turn, at, cost1, village = 0 }) => {
  const knownBy = i => at.map((x, n) => (Number.isInteger(x[i]) ? n : null)).filter(n => n !== null);
  const pledged = [59, 28, 23, 23];
  return {
    v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 600, posted: 43, player: 2,
    castles: [], progress: [], leader: null, nextWave: null, waveTroops: 0, late: false, result: null, favours: FAVOURS, paths: ['territory', 'science'],
    science: { rules: RULES, start: 44, at, known: at.map(a => a.filter(Number.isInteger).length), village, perHour: 14,
      techs: [0, 1, 2, 3].map(i => ({ id: i, key: `t${i}`, cost: i === 0 ? 36 : i === 1 ? cost1 : 60, pledged: pledged[i], known: i === 0, first: null, knownBy: knownBy(i) })) },
  };
};
const before = [[null, null, null, null], [80, null, null, null], [79, null, null, null], [null, null, null, null], [80, null, null, null], [null, null, null, null]];
const learn116 = before.map((x, n) => (n === 1 || n === 4 ? [80, 116, null, null] : [...x]));

test('TG44-S1: a record with no cost for a tech prices it from knownBy in turn `at` too — the same count as that price written out', () => {
  // (village > 0: science banked now is pledged in turn `at` itself, so that turn's price is asked — with 0 it never is)
  for (const [turn, at, priced, village] of [[117, learn116, 36, 10], [115, before, 60, 10], [117, learn116, 36, 30]]) {
    const withCost = H.ownSciJudged(rec({ turn, at, cost1: priced, village }));
    const noCost = H.ownSciJudged(rec({ turn, at, cost1: null, village }));
    assert.ok(Number.isInteger(withCost), `t${turn}: a count (${withCost})`);
    assert.equal(noCost, withCost, `t${turn}: no record cost → price(knownBy) = ${priced}`);
  }
});
