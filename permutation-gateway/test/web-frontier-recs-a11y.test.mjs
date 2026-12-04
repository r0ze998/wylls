// recs-a11y (owner 2026-12-04 09:02: every open question = its recommended option). One block per question; the browser
// play of the same answers is demo/smoke-recs-a11y.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nameOpener, findOpener } from '../../permutation-server/web/frontier/hud/kbfocus.mjs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const APP = '../../permutation-server/web/frontier/app.mjs';

// a small document: elements with dataset, tagName, contains(), matches(CONTROL), a box (getClientRects)
function fakeDoc() {
  const doc = { activeElement: null, all: [] };
  const el = (tagName, dataset = {}, parent = null) => {
    const e = { tagName, dataset, parent, isConnected: true, disabled: false, id: '',
      getAttribute: () => null, closest: () => null, getClientRects: () => [1],
      matches: sel => /button/.test(sel) && tagName === 'BUTTON',
      contains(x) { for (let y = x; y; y = y.parent) if (y === e) return true; return false; },
      focus() { doc.activeElement = e; } };
    doc.all.push(e);
    return e;
  };
  doc.body = el('BODY');
  doc.querySelectorAll = tag => doc.all.filter(x => x.isConnected && x.tagName === tag);   // (as a real document: connected nodes only)
  doc.el = el;
  return doc;
}

test('Q-A11Y-4 (b): the drawer learns its opener — the control outside it; a press inside keeps the one before; <body> knows none', () => {
  const doc = fakeDoc(), panel = doc.el('SECTION'), tab = doc.el('BUTTON', { act: 'tab', tab: 'territory' }), inner = doc.el('BUTTON', { act: 'x' }, panel);
  panel.ownerDocument = doc;
  doc.activeElement = tab;
  const n = nameOpener(panel, null, doc);
  assert.equal(n.el, tab);
  doc.activeElement = inner;
  assert.equal(nameOpener(panel, n, doc), n, 'a press inside the drawer (its view changed) keeps the opener');
  doc.activeElement = doc.body;
  assert.equal(nameOpener(panel, null, doc), null);
});

test('Q-A11Y-4 (b): the opener found again — the same node, else the one control doing the same thing (the dock is written anew), never a lookalike', () => {
  const doc = fakeDoc(), panel = doc.el('SECTION');
  const tab = doc.el('BUTTON', { act: 'tab', tab: 'territory' });
  doc.activeElement = tab;
  const n = nameOpener(panel, null, doc);
  assert.equal(findOpener(n, panel, doc), tab);
  tab.isConnected = false;                                        // the dock written anew
  const again = doc.el('BUTTON', { act: 'tab', tab: 'territory' });
  assert.equal(findOpener(n, panel, doc), again);
  doc.el('BUTTON', { act: 'tab', tab: 'territory' });             // two answer: none is taken
  assert.equal(findOpener(n, panel, doc), null);
  assert.equal(findOpener(null, panel, doc), null);
});

test('Q-A11Y-4 (b), loop-play57 nit-2: app.mjs — Escape and "Close" give the focus back to the opener (Close by key on a phone too)', () => {
  const app = read(APP);
  assert.match(app, /if \(d && !same\) drawerOpener = kbfocus\.nameOpener\(\$\('panel'\), drawerOpener\);/);
  assert.match(app, /if \(focus\) giveBackDrawerFocus\(\);/);
  assert.match(app, /'drawer-close': \(\) => shutDrawer\(\{ focus: !phone\(\) \|\| kbModality\(\) === 'key' \}\),/);
  assert.doesNotMatch(app, /if \(focus\) \$\('frontier-map'\)\?\.focus\(\{ preventScroll: true \}\);\n\}/, 'the map is only the fallback now');
});

test('Q-LP56-1 (b), loop-play56 nit-2: the result screen closed ("Keep looking" / Escape) → the goal card\'s result button takes the focus', () => {
  const g = read('../demo/src/goalhud.mjs');
  assert.match(g, /if \(b\.dataset\.dr === 'look'\) \{ dismissed = last\?\.result\?\.bell \?\? true; doc\.getElementById\('demo-result'\)\?\.remove\(\); resultClosedFocus\(card, doc\); \}/);
  assert.match(g, /export function resultClosedFocus\(card, doc = card\?\.ownerDocument\) \{\n  const again = card && !card\.hidden \? card\.querySelector\?\.\('header \.dg-again\[data-demo-reset\]'\) : null;/);
  // (Escape is "Keep looking": the same click — resultKeys)
  assert.match(g, /if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); look\(b\)\?\.click\(\); return; \}/);
  // the button it focuses is the card's own result button, named by the result
  assert.match(g, /class="dg-pill dg-again" data-demo-reset="now">\$\{esc\(t\.result\(m\.result\.state\)\)\}<\/button>/);
  assert.match(g, /result: s => \(s === 'won' \? 'You won — Play again' : 'You lost — Play again'\),/);
  assert.match(g, /result: s => \(s === 'won' \? '勝利 — もう一度遊ぶ' : '敗北 — もう一度遊ぶ'\),/);
});

test('Q-A11Y-2 (c): the demo\'s controls standing on the map draw the two-colour ring (C40) the page\'s map tools draw', () => {
  const RING = 'outline:3px solid #f0d48a;outline-offset:2px;box-shadow:0 0 0 7px rgba(8,18,16,.8)';
  assert.ok(read('../demo/src/travelhud.mjs').includes(`#demo-trav-list:focus-visible,.demo-trav:focus-visible{${RING}}`));
  assert.ok(read('../demo/src/relhud.mjs').includes(`#demo-rel-btn:focus-visible{${RING}}`));
  const css = read('../../permutation-server/web/frontier/frontier.css');
  assert.match(css, /--brass-hi: #f0d48a;/, 'the ring is the theme\'s own light brass');
  assert.match(css, /\.map-btn:focus-visible, [^{]*\{ box-shadow: 0 0 0 7px rgba\(8,18,16,\.8\); \}/, 'the page\'s map tools: the same halo');
});

test('Q-A11Y-5 (b): the in-game "Motion: Reduced / Off" sets <html class="motion-calm">, the same rule as the system\'s reduce-motion', () => {
  const css = read('../../permutation-server/web/frontier/frontier.css'), app = read(APP);
  const sys = css.match(/@media \(prefers-reduced-motion: reduce\) \{ \* \{ ([^}]*) \} \}/)?.[1];
  assert.ok(sys, 'frontier.css keeps its system rule');
  assert.ok(css.includes(`html.motion-calm, html.motion-calm * { ${sys} }`), 'the class applies the very same declarations');
  assert.match(app, /const on = \['reduced', 'off'\]\.includes\(FS\.ui\?\.effects\);/);
  assert.match(app, /function renderPlay\(\) \{\n  nationChatTick\(\);\n  syncMotionClass\(\);/);
  assert.match(app, /function renderMode\(\) \{\n  syncMotionClass\(\);/);
  // the setting's own press re-renders the panel (and so the class follows at once)
  assert.match(app, /'fx-level': d => \{[^\n]*effects: d\.v[^\n]*invalidate\('panel', 'map'\); \},/);
});
