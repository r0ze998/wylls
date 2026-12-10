// test-gaps-42: breaks no test caught in code merged 12-04 — #462 fix-kb2 (hud/kbfocus.mjs: the drawer keyboard focus
// carried over a write — unique keys incl. form + fold, no guessing between lookalikes, the same view patched in place)
// and #463 fix-loop55 (goalhud `dg-judged`). Key-free: no browser, no network, no key. Method and the break list:
// ~/Projects/wylls-grok-state/reports/test-gaps-42.md. The repo has no jsdom: a small DOM below (elements, text, a
// selector subset, a <template> that parses plain markup, focus / blur as a browser does them).
//
//   TG42-N  nameControl / controlKey: the parts nearest first, the fold and the form's data-form, name and type, the root
//   TG42-L  canHold / carryName / landFocus / rest: inert, visibility, a refused focus, a part's own tabindex, escaped ids
//   TG42-M  morphHtml: the result is the fresh markup; the focus is never moved onto ANOTHER control (Train → Muster);
//           the focused row survives a sibling removed / inserted / moved; the landed part keeps its tabindex; bound fields
//   TG42-A  app.mjs: morphDrawer's setHtml cache and fallback, home-begin's frame retries and "the person moved" rule —
//           the functions cut from the source and run on stubs
//   TG42-G  goalhud: dg-judged is set before the press hold returns
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nameControl, controlKey, canHold, carryName, landFocus, morphHtml } from '../../permutation-server/web/frontier/hud/kbfocus.mjs';

const APP = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
const GOAL = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');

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

function miniDom() {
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
  const panel = elem('div'); panel.setAttribute('id', 'panel-body'); doc.body.appendChild(panel);
  return { doc, panel, parse, elem };
}
/** a node's shape: tag, sorted attributes, live checked / selected, children — what the page shows */
const shape = n => (n.nodeType === 3 ? n.data
  : `<${n.tagName}${n.attributes.map(a => ` ${a.name}=${a.value}`).sort().join('')}${n.tagName === 'INPUT' ? ` :${n.checked}` : ''}${n.tagName === 'OPTION' ? ` :${n.selected}` : ''}>${n.childNodes.map(shape).join('')}</>`);
const fresh = markup => { const { panel } = miniDom(); panel.innerHTML = markup; return panel.childNodes.map(shape).join(''); };
const $$ = (root, sel) => root.querySelectorAll(sel);

// ---------------------------------------------------------------- N: nameControl / controlKey
test('TG42-N1: the parts holding a control are carried nearest first, every one of them, the drawer itself not', () => {
  const { doc, panel } = miniDom();
  panel.innerHTML = '<section id="hp-troops"><div><form id="hp-train" data-form="train"><button type="submit">Train</button></form></div></section>';
  const n = nameControl($$(panel, 'button')[0], panel);
  assert.deepEqual(n.ids, ['hp-train', 'hp-troops']);
  // the form went (the card swapped its forms): the next part out takes the focus, not the drawer's body
  assert.equal(carryName(panel, null, doc), null, 'the focus is not in the drawer: nothing carried');
  $$(panel, 'button')[0].focus();
  const carried = carryName(panel, null, doc);
  panel.innerHTML = '<section id="hp-troops"><p>Training…</p></section>';
  const r = landFocus(panel, carried, doc);
  assert.equal(r.how, 'part');
  assert.equal(doc.activeElement.id, 'hp-troops', 'the next part that is still there');
  // the nearest first: with both parts still there the form takes it, not the card around it
  panel.innerHTML = '<section id="hp-troops"><div><form id="hp-train" data-form="train"><button type="submit" disabled>Train</button></form></div></section>';
  doc.activeElement = doc.body;
  assert.equal(landFocus(panel, carried, doc).how, 'part');
  assert.equal(doc.activeElement.id, 'hp-train', 'the nearest part');
});

test('TG42-N2: the same button in two folds, in two forms by their data-form, or by name / type is not one name', () => {
  const { panel } = miniDom();
  panel.innerHTML = '<details data-fold="v-a"><summary>A</summary><button data-act="go">Go</button></details><details data-fold="v-b"><summary>B</summary><button data-act="go">Go</button></details>';
  const [a, b] = $$(panel, 'button');
  assert.notEqual(controlKey(a), controlKey(b), 'the fold is part of the name');
  assert.ok(nameControl(a, panel).key, 'so each is the only one of its name');
  // a form is named by its data-form before its id: the same form, its id changed between writes, is the same form
  panel.innerHTML = '<form id="f-1" data-form="muster"><button type="submit">Form</button></form>';
  const k1 = controlKey($$(panel, 'button')[0]);
  panel.innerHTML = '<form id="f-2" data-form="muster"><button type="submit">Form</button></form>';
  assert.equal(controlKey($$(panel, 'button')[0]), k1, 'data-form names the form');
  // name and type tell two bare buttons apart
  panel.innerHTML = '<button name="all">All</button><button name="half">Half</button><button type="button">X</button><button type="reset">Y</button>';
  const keys = $$(panel, 'button').map(controlKey);
  assert.equal(new Set(keys).size, 4, keys.join(' / '));
  // an id names a control too
  panel.innerHTML = '<button id="x-a">A</button><button id="x-b">B</button>';
  assert.notEqual(controlKey($$(panel, 'button')[0]), controlKey($$(panel, 'button')[1]));
});

test('TG42-N3: no name for a control outside the drawer, a non-control, or the drawer itself (even with a Tab stop)', () => {
  const { doc, panel, elem } = miniDom();
  panel.innerHTML = '<section id="hp-x"><span>t</span><button data-act="go">Go</button><div tabindex="0">row</div></section>';
  const out = elem('button'); doc.body.appendChild(out);
  assert.equal(nameControl(out, panel), null, 'outside the drawer');
  assert.equal(nameControl($$(panel, 'span')[0], panel), null, 'a span is no control');
  assert.ok(nameControl($$(panel, 'div')[0], panel)?.key, 'a [tabindex="0"] row is a control');
  panel.setAttribute('tabindex', '0');
  assert.equal(nameControl(panel, panel), null, 'the drawer itself is no control of the drawer');
});

// ---------------------------------------------------------------- L: canHold / carryName / landFocus / rest
test('TG42-L1: canHold — inert, visibility:hidden (asked of checkVisibility), not laid out, disconnected', () => {
  const { panel, doc } = miniDom();
  panel.innerHTML = '<div inert=""><button data-act="a">A</button></div><div style="visibility:hidden"><button data-act="b">B</button></div><div data-none=""><button data-act="c">C</button></div><button data-act="d">D</button><div style="content-visibility:hidden"><button data-act="e">E</button></div>';
  const [a, b, c, d, e] = $$(panel, 'button');
  assert.equal(canHold(a), false, 'inert');
  assert.equal(canHold(b), false, 'visibility:hidden');
  assert.deepEqual(doc.visOpts, { visibilityProperty: true }, 'visibility asked for');
  assert.equal(canHold(c), false, 'no box (display:none)');
  assert.equal(canHold(d), true);
  assert.equal(canHold(e), false, 'closed fold (content-visibility:hidden)');
  d.remove = () => panel.removeChild(d); d.remove();
  assert.equal(canHold(d), false, 'gone');
  // a control the page made inert (a dialog opened over the drawer) while it had the focus: the name is carried
  panel.innerHTML = '<section id="hp-x"><button data-act="go">Go</button></section>';
  $$(panel, 'button')[0].focus();
  const name = carryName(panel, null, doc);
  $$(panel, 'section')[0].setAttribute('inert', ''); doc.activeElement = doc.body;
  assert.equal(carryName(panel, name, doc), name, 'taken away by the page: carried');
});

test('TG42-L2: a control that refuses the focus is not reported as landed — its part, else the drawer, takes it', () => {
  const { panel, doc } = miniDom();
  panel.innerHTML = '<section id="hp-build"><button data-act="build" data-item="0">Build</button></section>';
  $$(panel, 'button')[0].focus();
  const name = carryName(panel, null, doc);
  panel.innerHTML = '<section id="hp-build"><button data-act="build" data-item="0">Build</button></section>';
  $$(panel, 'button')[0].refuse = true;
  const r = landFocus(panel, name, doc);
  assert.equal(r.how, 'part');
  assert.equal(doc.activeElement.id, 'hp-build');
  assert.equal(r.name.el, name.el, 'the name carried on is the old one, not a control that never took the focus');
  // the control that does take it is the one carried on
  panel.innerHTML = '<section id="hp-build"><button data-act="build" data-item="0">Build</button></section>';
  doc.activeElement = doc.body;
  const r2 = landFocus(panel, name, doc);
  assert.equal(r2.how, 'control');
  assert.equal(r2.name.el, doc.activeElement, 'its el is the control that holds the focus now');
  assert.equal(r2.name.key, name.key);
});

test('TG42-L3: a part that refuses the focus → the drawer body, and the part gets no tabindex left behind', () => {
  const { panel, doc } = miniDom();
  panel.innerHTML = '<section id="hp-build"><button data-act="build" data-item="0">Build</button></section>';
  $$(panel, 'button')[0].focus();
  const name = carryName(panel, null, doc);
  panel.innerHTML = '<section id="hp-build"><p>queued</p></section>';
  const part = $$(panel, 'section')[0]; part.refuse = true;
  const r = landFocus(panel, name, doc);
  assert.equal(r.how, 'body');
  assert.equal(doc.activeElement, panel);
  assert.equal(part.getAttribute('tabindex'), null, 'the refused part keeps no tabindex');
  assert.equal(part.dataset.kbLand, undefined, 'nor the landing mark');
  assert.equal(panel.getAttribute('tabindex'), '-1');
  // the body itself refusing (no DOM focus at all): nothing is left on it either
  doc.activeElement = doc.body; panel.removeAttribute('tabindex'); delete panel.dataset.kbLand;
  part.refuse = true; panel.refuse = true;
  assert.equal(landFocus(panel, name, doc).how, 'body');
  assert.equal(panel.getAttribute('tabindex'), null);
  assert.equal(panel.dataset.kbLand, undefined);
});

test('TG42-L4: a part with a tabindex of its own keeps it — the landing gives back only what it added', () => {
  const { panel, doc } = miniDom();
  panel.innerHTML = '<section id="hp-list" tabindex="0"><button data-act="pick" data-n="1">1</button></section><button data-act="other">o</button>';
  $$(panel, 'button')[0].focus();
  const name = carryName(panel, null, doc);
  panel.innerHTML = '<section id="hp-list" tabindex="0"><p>none</p></section><button data-act="other">o</button>';
  assert.equal(landFocus(panel, name, doc).how, 'part');
  const part = doc.activeElement;
  assert.equal(part.id, 'hp-list');
  assert.equal(part.dataset.kbLand, undefined, 'not marked as a landing: it is a Tab stop of its own');
  $$(panel, 'button')[0].focus();                     // Tab on
  assert.equal(part.getAttribute('tabindex'), '0', 'its own tabindex stays');
  // and a part the module gave a tabindex gives back both the tabindex and the mark when the focus leaves it
  panel.innerHTML = '<section id="hp-x"><button data-act="go">Go</button></section><button data-act="other">o</button>';
  $$(panel, 'button')[0].focus();
  const n2 = carryName(panel, null, doc);
  panel.innerHTML = '<section id="hp-x"></section><button data-act="other">o</button>';
  assert.equal(landFocus(panel, n2, doc).how, 'part');
  const sec = doc.activeElement;
  assert.equal(sec.dataset.kbLand, '1');
  $$(panel, 'button')[0].focus();
  assert.equal(sec.getAttribute('tabindex'), null);
  assert.equal(sec.dataset.kbLand, undefined);
});

test('TG42-L5: a part whose id needs CSS escaping is found (no selector error, no wrong part)', () => {
  const { panel, doc } = miniDom();
  panel.innerHTML = '<section id="hp.v:1"><button data-act="build" data-item="0">Build</button></section><section id="hp"><button data-act="z">z</button></section>';
  $$(panel, 'button')[0].focus();
  const name = carryName(panel, null, doc);
  panel.innerHTML = '<section id="hp.v:1"><p>…</p></section><section id="hp"><button data-act="z">z</button></section>';
  assert.equal(landFocus(panel, name, doc).how, 'part');
  assert.equal(doc.activeElement.getAttribute('id'), 'hp.v:1');
});

test('TG42-L6: every focus the module moves is made without scrolling (preventScroll)', () => {
  const { panel, doc } = miniDom();
  const seen = () => doc.focusCalls.filter(c => c.el !== undefined).map(c => c.opts?.preventScroll);
  panel.innerHTML = '<section id="hp-build"><button data-act="build" data-item="0">Build</button></section>';
  $$(panel, 'button')[0].focus(); doc.focusCalls.length = 0;
  const name = carryName(panel, null, doc);
  panel.innerHTML = '<section id="hp-build"><button data-act="build" data-item="0">Build</button></section>';
  landFocus(panel, name, doc);                        // the control
  panel.innerHTML = '<section id="hp-build"></section>'; landFocus(panel, name, doc);   // the part
  panel.innerHTML = '<p>x</p>'; landFocus(panel, name, doc);                              // the body
  assert.ok(doc.focusCalls.length >= 3);
  assert.deepEqual(seen(), seen().map(() => true));
});

test('TG42-L7: what landFocus carries on when it moves nothing — another control in the drawer is named, outside the drawer nothing', () => {
  const { panel, doc, elem } = miniDom();
  panel.innerHTML = '<section id="hp-build"><button data-act="build" data-item="0">B0</button><button data-act="build" data-item="1">B1</button></section>';
  $$(panel, 'button')[0].focus();
  const name = carryName(panel, null, doc);
  $$(panel, 'button')[1].focus();                      // keepState / other code put the focus on another control
  const r = landFocus(panel, name, doc);
  assert.equal(r.how, null);
  assert.equal(r.name.key, controlKey($$(panel, 'button')[1]), 'the control that holds it now');
  const map = elem('canvas'); map.setAttribute('tabindex', '0'); doc.body.appendChild(map); map.focus();
  assert.deepEqual(landFocus(panel, name, doc), { how: null, name: null }, 'outside the drawer: dropped');
  assert.deepEqual(landFocus(panel, null, doc), { how: null, name: null }, 'no name: nothing');
  doc.activeElement = doc.body;
  assert.deepEqual(landFocus(panel, null, doc), { how: null, name: null }, 'no name, focus on <body>: nothing moved, no throw');
  assert.equal(doc.activeElement, doc.body);
  map.focus();
  assert.equal(doc.activeElement, map);
  // a focus inside the drawer on a non-control (a scroller another module made focusable) keeps the name
  panel.innerHTML = '<div id="sc" tabindex="-1"><p>x</p></div>';
  $$(panel, 'div')[0].focus();
  assert.equal(carryName(panel, name, doc), name);
});

// ---------------------------------------------------------------- M: morphHtml
const troops = ({ musterFirst = false, count = 0, ids = false } = {}) => {
  const form = f => `<form${ids ? ` id="hp-${f}"` : ''} data-form="${f}"><span>${f} ${count}</span><button type="submit">${f === 'train' ? 'Train' : 'Form'}</button></form>`;
  return `<section class="vcard" id="hp-troops"><h3>Troops ${count}</h3>${musterFirst ? form('muster') + form('train') : form('train') + form('muster')}</section>`;
};

test('TG42-M1: the focus is never patched onto ANOTHER control — forms swapped in place (Train ↔ Muster by data-form only)', () => {
  const { panel, doc } = miniDom();
  panel.innerHTML = troops();
  const train = $$(panel, 'button')[0]; train.focus();
  const before = controlKey(train);
  assert.ok(before.includes('|train|'));
  assert.equal(morphHtml(panel, troops({ musterFirst: true, count: 1 }), doc), true);
  assert.equal(panel.childNodes.map(shape).join(''), fresh(troops({ musterFirst: true, count: 1 })), 'the page is the new markup');
  const a = doc.activeElement;
  assert.ok(a === doc.body || controlKey(a) === before, `the focus is on Train or nowhere, never on ${a === doc.body ? '' : controlKey(a)}`);
  // and the same with ids on the forms
  panel.innerHTML = troops({ ids: true }); $$(panel, 'button')[0].focus();
  morphHtml(panel, troops({ ids: true, musterFirst: true }), doc);
  assert.ok(doc.activeElement === doc.body || controlKey(doc.activeElement) === before);
  // a control in the same place that is another control (another building) is not the focused node patched
  panel.innerHTML = '<section id="hp-build"><button data-act="build" data-item="0">Farm</button></section>';
  const farm = $$(panel, 'button')[0]; farm.focus();
  morphHtml(panel, '<section id="hp-build"><button data-act="build" data-item="1">Camp</button></section>', doc);
  assert.ok(doc.activeElement !== farm || farm.dataset.item === '0', 'the Farm node did not become the Camp');
  assert.equal(doc.activeElement, doc.body, 'the Farm left the page with its focus');
});

test('TG42-M2: the same view, a countdown and a label changing — the focused control and the part around it stay the same nodes', () => {
  const { panel, doc } = miniDom();
  const view = (s, off) => `<section class="vcard" id="hp-build"><h3>Build</h3><ul><li class="row"><span>Farm ${s}s</span><button data-act="build" data-item="0"${off ? ' disabled' : ''}>Build</button></li><li class="row"><span>Camp</span><button data-act="build" data-item="1">Build</button></li></ul></section>`;
  panel.innerHTML = view(9);
  const camp = $$(panel, 'button')[1], card = $$(panel, 'section')[0];
  camp.focus();
  for (let s = 8; s > 0; s--) { morphHtml(panel, view(s, s % 2), doc); assert.equal(panel.childNodes.map(shape).join(''), fresh(view(s, s % 2))); }
  assert.equal(doc.activeElement, camp, 'the same node: no focus event, nothing re-announced');
  assert.equal($$(panel, 'section')[0], card);
});

test('TG42-M3: the focused row survives a row removed before it, a row inserted before it, and a reorder', () => {
  const li = (k, label = k) => `<li class="row"><span>${label}</span><button data-act="go" data-k="${k}">${k}</button></li>`;
  const ul = (...rows) => `<ul id="rows">${rows.join('')}</ul>`;
  const cases = [
    ['a row removed before it', ul(li('a'), li('b'), li('c')), ul(li('b'), li('c'))],
    ['a row inserted before it', ul(li('b'), li('c')), ul(li('x'), li('b'), li('c'))],
    ['a row of another kind removed before it', ul('<li class="row"><span>n</span><button data-act="new">n</button></li>', li('b')), ul(li('b'))],
    ['moved after the next', ul(li('b'), li('c')), ul(li('c'), li('b'))],
    ['a section removed before its section', `<section id="s1">${li('a')}</section><section>${li('b')}</section>`, `<section>${li('b')}</section>`],
    ['a section of another class before its section', `<section class="x"><button data-act="o">o</button></section><section class="y"><button data-act="go" data-k="b">b</button></section>`, `<section class="y"><button data-act="go" data-k="b">b</button></section>`],
    ['a soft match before the exact one', `<section class="y"><button data-act="go" data-k="b">b</button></section>`, `<section class="z"><button data-act="new">n</button></section><section class="y"><button data-act="go" data-k="b">b</button></section>`],
  ];
  for (const [what, from, to] of cases) {
    const { panel, doc } = miniDom();
    panel.innerHTML = from;
    const target = to;
    const b = $$(panel, 'button').find(x => x.dataset.k === 'b');
    b.focus();
    morphHtml(panel, target, doc);
    assert.equal(panel.childNodes.map(shape).join(''), fresh(target), `${what}: the new markup`);
    assert.equal(doc.activeElement, b, `${what}: the focused node is kept`);
  }
});

test('TG42-M4: the part the focus waits on keeps its tabindex and landing mark through a patch; other attributes follow the markup', () => {
  const { panel, doc } = miniDom();
  const view = n => `<section class="vcard" id="hp-build" title="t${n}"><p>${n}</p></section><div tabindex="0" id="tab">x</div>`;
  panel.innerHTML = '<section class="vcard" id="hp-build"><button data-act="build" data-item="0">B</button></section>';
  $$(panel, 'button')[0].focus();
  const name = carryName(panel, null, doc);
  panel.innerHTML = view(1);
  assert.equal(landFocus(panel, name, doc).how, 'part');
  const part = doc.activeElement;
  morphHtml(panel, view(2), doc);
  assert.equal(doc.activeElement, part, 'the same node');
  assert.equal(part.getAttribute('tabindex'), '-1', 'still focusable: Tab goes on from it');
  assert.equal(part.dataset.kbLand, '1', 'still known as a landing: its tabindex is given back on blur');
  assert.equal(part.getAttribute('title'), 't2');
  // a node that was not landed on follows the markup, tabindex too
  morphHtml(panel, view(3).replace('<div tabindex="0" id="tab">', '<div id="tab">'), doc);
  assert.equal($$(panel, 'div')[0].getAttribute('tabindex'), null);
});

test('TG42-M5: store-bound radio / checkbox / select show the new markup\'s state; an unbound field keeps the person\'s', () => {
  const { panel, doc } = miniDom();
  const view = (pick, on, sel) => `<form data-form="o"><input type="radio" name="r" value="1" data-bind="r"${pick === 1 ? ' checked' : ''}><input type="radio" name="r" value="2" data-bind="r"${pick === 2 ? ' checked' : ''}><input type="checkbox" data-act="t"${on ? ' checked' : ''}><select data-bind="s"><option value="a"${sel === 'a' ? ' selected' : ''}>a</option><option value="b"${sel === 'b' ? ' selected' : ''}>b</option></select><select data-bind="z"><option value="p">p</option><option value="q">q</option></select><input type="checkbox" id="free"><button type="submit">Go</button></form>`;
  panel.innerHTML = view(1, true, 'b');
  const [r1, r2, cb, free] = $$(panel, 'input');
  const [sel, z] = $$(panel, 'select');
  $$(panel, 'button')[0].focus();
  r1.checked = false; r2.checked = true; cb.checked = false; free.checked = true;   // live state the store will overwrite
  z.options[1].selected = true;
  morphHtml(panel, view(1, true, 'a'), doc);
  assert.equal($$(panel, 'input')[0], r1, 'the same nodes');
  assert.deepEqual([r1.checked, r2.checked, cb.checked], [true, false, true], 'the store\'s state, as a new node would show');
  assert.equal(sel.value, 'a', 'the selected option of the new markup');
  assert.equal(z.value, 'p', 'no option marked: the first, as a new select');
  assert.equal(free.checked, true, 'an unbound field is keepState\'s: left as the person set it');
});

test('TG42-M7: a changed tag is a new node; a landed part replaced by ANOTHER part (another id) does not keep the focus or the landing', () => {
  const { panel, doc } = miniDom();
  panel.innerHTML = '<b>x</b><p>y</p>';
  morphHtml(panel, '<i>x</i><p>y</p>', doc);
  assert.equal(panel.childNodes.map(shape).join(''), fresh('<i>x</i><p>y</p>'));
  assert.equal(panel.childNodes[0].tagName, 'I');
  // the focus waits on #hp-build (landed); the next view has #hp-tile in its place
  panel.innerHTML = '<section class="vcard" id="hp-build"><button data-act="build" data-item="0">B</button></section>';
  $$(panel, 'button')[0].focus();
  const name = carryName(panel, null, doc);
  panel.innerHTML = '<section class="vcard" id="hp-build"><p>queued</p></section>';
  assert.equal(landFocus(panel, name, doc).how, 'part');
  morphHtml(panel, '<section class="vcard" id="hp-tile"><p>queued</p></section>', doc);
  assert.equal(panel.childNodes.map(shape).join(''), fresh('<section class="vcard" id="hp-tile"><p>queued</p></section>'), 'no landing mark or tabindex carried onto another part');
  assert.equal(doc.activeElement, doc.body, 'the part left: the focus is put back by landFocus, by name');
  // and a landed part whose next markup gives it a Tab stop of its own keeps the landing's -1 while it holds the focus
  panel.innerHTML = '<section class="vcard" id="hp-build"><p>queued</p></section>';
  doc.activeElement = doc.body; landFocus(panel, name, doc);
  const part = doc.activeElement;
  morphHtml(panel, '<section class="vcard" id="hp-build" tabindex="0"><p>q</p></section>', doc);
  assert.equal(doc.activeElement, part);
  assert.equal(part.getAttribute('tabindex'), '-1');
});

test('TG42-M8: controls told apart by name or type are not patched into each other; rows are told apart by the controls deep inside them and by class', () => {
  {
    const { panel, doc } = miniDom();
    panel.innerHTML = '<form data-form="c"><button name="all">All</button></form>';
    const all = $$(panel, 'button')[0]; all.focus();
    morphHtml(panel, '<form data-form="c"><button name="half">Half</button></form>', doc);
    assert.equal(doc.activeElement, doc.body, 'All is not turned into Half under the focus');
    panel.innerHTML = '<button type="submit">Go</button>'; const go = $$(panel, 'button')[0]; go.focus();
    morphHtml(panel, '<button type="reset">Go</button>', doc);
    assert.equal(doc.activeElement, doc.body, 'a submit is not turned into a reset');
  }
  {
    // the controls sit deeper than the row's children
    const row = k => `<li class="row"><div><span>${k}</span><button data-act="go" data-k="${k}">${k}</button></div></li>`;
    const { panel, doc } = miniDom();
    panel.innerHTML = `<ul>${row('a')}${row('b')}</ul>`;
    const b = $$(panel, 'button')[1]; b.focus();
    morphHtml(panel, `<ul>${row('b')}</ul>`, doc);
    assert.equal(panel.childNodes.map(shape).join(''), fresh(`<ul>${row('b')}</ul>`));
    assert.equal(doc.activeElement, b, 'the row before it went, the focused row stayed');
  }
  {
    // two rows with the same controls: the class says which is which
    const { panel, doc } = miniDom();
    panel.innerHTML = '<section class="x"><button data-act="go">Go</button></section><section class="y"><button data-act="go">Go</button></section>';
    const y = $$(panel, 'button')[1]; y.focus();
    morphHtml(panel, '<section class="y"><button data-act="go">Go</button></section>', doc);
    assert.equal(doc.activeElement, y, 'the .y section is kept, not the .x one patched into it');
  }
});

test('TG42-M6: a seeded walk of drawer views — the page is always the new markup, and the focus is on the same control or nowhere', () => {
  let s = 42; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const pick = a => a[Math.floor(rnd() * a.length)];
  const view = () => {
    const parts = [];
    for (const sec of ['hp-build', 'hp-troops', '', 'hp-tile'].filter(() => rnd() < 0.8)) {
      const rows = [];
      for (let i = 0, n = 1 + Math.floor(rnd() * 4); i < n; i++) {
        const k = pick(['build', 'train', 'muster', 'go']);
        const inForm = rnd() < 0.4 ? pick(['train', 'muster']) : null;
        const btn = `<button data-act="${k}" data-item="${Math.floor(rnd() * 3)}"${rnd() < 0.2 ? ' disabled' : ''}>${k}</button>`;
        const bare = '<button type="submit">Go</button>';
        rows.push(inForm ? `<form data-form="${inForm}"><span>${Math.floor(rnd() * 9)}</span>${bare}</form>` : `<li class="${pick(['row', 'row on'])}"><span>${Math.floor(rnd() * 9)}</span>${btn}</li>`);
      }
      const fold = rnd() < 0.3 ? ` data-fold="${pick(['v-a', 'v-b'])}"` : '';
      parts.push(`<section class="vcard"${sec ? ` id="${sec}"` : ''}${fold}><h3>${sec}</h3>${rows.join('')}</section>`);
    }
    return parts.join('');
  };
  for (let walk = 0; walk < 60; walk++) {
    const { panel, doc } = miniDom();
    panel.innerHTML = view();
    for (let step = 0; step < 6; step++) {
      const btns = $$(panel, 'button').filter(b => !b.disabled);
      if (btns.length && doc.activeElement === doc.body) pick(btns).focus();
      const was = doc.activeElement, key = was === doc.body ? null : controlKey(was);
      const next = view();
      morphHtml(panel, next, doc);
      assert.equal(panel.childNodes.map(shape).join(''), fresh(next), `walk ${walk} step ${step}: the new markup`);
      const a = doc.activeElement;
      assert.ok(a === doc.body || controlKey(a) === key, `walk ${walk} step ${step}: focus moved from ${key} onto ${a === doc.body ? 'body' : controlKey(a)}`);
      assert.ok(a === doc.body || a === was, 'the same node or none');
    }
  }
});

// ---------------------------------------------------------------- A: app.mjs, cut from the source and run on stubs
const sliceFrom = (head, end) => { const at = APP.indexOf(head); assert.ok(at >= 0, head); return APP.slice(at, APP.indexOf(end, at) + end.length); };

test('TG42-A1: morphDrawer — a patch keeps setHtml\'s cache in step, a page without <template> falls back to innerHTML, the same markup writes nothing', () => {
  const src = sliceFrom('function morphDrawer(el, markup) {', '\n}\n');
  const calls = [];
  // the page's html tag passes a trusted value on as it is
  const html = (strs, ...vals) => ({ toString: () => strs.reduce((a, x, i) => a + x + (i < vals.length ? String(vals[i]) : ''), '') });
  const make = morph => new Function('html', 'kbfocus', `${src}; return morphDrawer;`)(html, { morphHtml: (e, x) => { calls.push(x); return morph; } });
  const raw = { toString: () => '<b>1</b>' };
  const el = { __html: undefined, innerHTML: '' };
  const md = make(true);
  md(el, raw);
  assert.deepEqual(calls, ['<b>1</b>']);
  assert.equal(el.__html, '<b>1</b>', 'setHtml\'s cache follows the patch (a later setHtml of the same view is not skipped or doubled)');
  assert.equal(el.innerHTML, '', 'patched, not written');
  md(el, raw);
  assert.equal(calls.length, 1, 'the same markup again: nothing');
  // no <template>: written as setHtml would
  const el2 = { __html: undefined, innerHTML: '' };
  make(false)(el2, raw);
  assert.equal(el2.innerHTML, '<b>1</b>', 'innerHTML written');
  assert.equal(el2.__html, '<b>1</b>');
  // it goes through the page's html tag (the same string setHtml makes)
  assert.match(src, /const s = String\(html`\$\{markup\}`\);/);
  assert.match(readFileSync(new URL('../../permutation-server/web/util.mjs', import.meta.url), 'utf8'), /if \(el\.__html !== s\) \{ el\.innerHTML = s; el\.__html = s; \}/, 'setHtml\'s cache is __html');
});

test('TG42-A2: home-begin — waits up to 8 more frames for an enabled Build, and takes the focus only where the press left it', () => {
  const src = sliceFrom("  'home-begin': () => {", '\n  },\n');
  const run = ({ appearAt = 0, active = 'body', enabledAt = appearAt } = {}) => {
    const frames = []; let frame = 0; const focused = []; const scrolled = [];
    const body = { tag: 'BODY' };
    const btn = { focus: o => focused.push(o), dataset: {} };
    const panel = { scrollIntoView: o => scrolled.push(o), querySelector: sel => (frame >= enabledAt ? (sel === 'button:not(:disabled)' ? btn : btn) : frame >= appearAt && sel === 'button' ? { disabled: true } : null) };
    const doc = { body, activeElement: active === 'body' ? body : active };
    const g = { document: doc };
    const actions = { 'home-begin': () => {} };
    const obj = new Function('ACTIONS', 'requestAnimationFrame', '$', 'globalThis', `return ({${src}});`)(actions, f => frames.push(f), id => (id === 'hp-build' && frame >= appearAt ? panel : null), g);
    obj['home-begin']();
    while (frames.length && frame < 40) { frame++; frames.shift()(); }
    return { frames: frame, focused, scrolled };
  };
  let r = run({ appearAt: 1 });
  assert.equal(r.focused.length, 1, 'focused on the first frame with the card');
  assert.deepEqual(r.focused[0], { preventScroll: true });
  // (fix-lp84b, LP84-5: the build card heads the drawer — `nearest` opened it at the land card's upkeep paragraph)
  assert.deepEqual(r.scrolled[0], { block: 'start', behavior: 'auto' });
  r = run({ appearAt: 9 });
  assert.equal(r.focused.length, 1, 'the card came on the 9th frame (the 8th retry): still focused');
  r = run({ appearAt: 10 });
  assert.equal(r.focused.length, 0, 'later than that: given up');
  assert.equal(r.frames, 9, 'nine frames, no more');
  r = run({ appearAt: 1, enabledAt: 4 });
  assert.equal(r.focused.length, 1, 'a card whose Builds are all disabled is waited on');
  // where the focus is when the card comes
  const at = (a, n) => assert.equal(run({ appearAt: 1, active: a }).focused.length, n, JSON.stringify(a));
  at('body', 1);
  at({ isConnected: true, dataset: { act: 'home-begin' } }, 1);   // the pressed button
  at({ isConnected: true, dataset: { kbLand: '1' } }, 1);         // the drawer's body / a part kbfocus put it on
  at({ isConnected: false, dataset: {} }, 1);                     // a node the write took away
  at({ isConnected: true, dataset: { act: 'lens' } }, 0);         // the person moved on: left alone
});

// ---------------------------------------------------------------- G: goalhud dg-judged
test('TG42-G1: dg-judged follows the record on every render, before the press hold can return early', () => {
  const at = GOAL.indexOf('  function render(force = false) {');
  const r = GOAL.slice(at, at + 3000);
  const mark = r.indexOf("card.classList.toggle('dg-judged', !!m.result);");
  const hold = r.indexOf('if (!force && pressing && Date.now() - pressing < 3000) return;');
  assert.ok(mark > 0 && hold > 0 && mark < hold, 'a result arriving during a press on the card still lifts the trim');
  assert.ok(r.indexOf('const t = T(), m = cardModel(g);') < mark, 'with the record it draws');
});
