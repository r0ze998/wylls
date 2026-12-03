// fix-kb2 (LP21 KB-2; loop-play54: after Join 1/1 and after Build 3/3 the keyboard's focus fell to <body>). Key-free: no
// browser, no network, no key. Join turns the join sheet into the "First village" card, a first Build turns that card into
// the Village drawer: a new drawer VIEW, where app.mjs keepState (rightly) does not look for the focused button, and a
// button disabled while its order is on its way drops the focus as well. hud/kbfocus.mjs carries the control's name over
// the write: the same control, else the part that held it (#hp-build), else the drawer's body (tabindex=-1) — the goal
// card's rule (#460 cardFocusKey / cardRefocus) for the drawer. The browser half is demo/smoke-drawer-focus.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nameControl, controlKey, canHold, carryName, landFocus, trackModality } from '../../permutation-server/web/frontier/hud/kbfocus.mjs';

const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');

/** A tiny DOM of plain objects: what focus() does in a browser (a disabled, hidden or removed control takes none; a div
 *  takes it only with a tabindex), and innerHTML = … dropping the focus on a removed node to <body>. */
function fakeDom() {
  const doc = {};
  const CONTROL = new Set(['BUTTON', 'SUMMARY', 'INPUT', 'SELECT', 'TEXTAREA']);
  const node = (tag, { id = '', data = {}, disabled = false, kids = [] } = {}) => {
    const n = {
      tagName: tag, id, dataset: { ...data }, disabled, hidden: false, attrs: new Map(), parentElement: null, kids: [], ownerDocument: doc,
      get isConnected() { let p = this; while (p.parentElement) p = p.parentElement; return p === doc.root; },
      contains(x) { for (let p = x; p; p = p.parentElement) if (p === this) return true; return false; },
      all() { return this.kids.flatMap(k => [k, ...k.all()]); },
      querySelectorAll(sel) { return this.all().filter(k => sel === '*' || k.tagName === sel); },
      querySelector(sel) { return this.all().find(k => sel.startsWith('#') && k.id === sel.slice(1)) ?? null; },
      matches() { return CONTROL.has(this.tagName) || (this.attrs.has('tabindex') && this.attrs.get('tabindex') !== '-1'); },
      closest(sel) { for (let p = this; p; p = p.parentElement) if (sel.includes('hidden') && p.hidden) return p; return null; },
      getClientRects() { return this.isConnected && !this.closest('[hidden]') ? [1] : []; },
      getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
      setAttribute(k, v) { this.attrs.set(k, String(v)); },
      removeAttribute(k) { this.attrs.delete(k); },
      ls: [],
      addEventListener(t, f) { this.ls.push([t, f]); },
      focus() {
        if (!(this.isConnected && !this.disabled && !this.closest('[hidden]') && (CONTROL.has(this.tagName) || this.attrs.has('tabindex')))) return;
        const was = doc.activeElement; doc.activeElement = this;
        if (was && was !== this) { const b = was.ls.filter(([t]) => t === 'blur'); was.ls = was.ls.filter(([t]) => t !== 'blur'); for (const [, f] of b) f(); }
      },
      write(list) { for (const k of this.kids) k.parentElement = null; this.kids = []; for (const k of list) { k.parentElement = this; this.kids.push(k); } if (doc.activeElement !== doc.body && !doc.activeElement.isConnected) doc.activeElement = doc.body; },
    };
    for (const k of kids) { k.parentElement = n; n.kids.push(k); }
    return n;
  };
  doc.root = node('HTML');
  doc.body = node('BODY'); doc.body.parentElement = doc.root; doc.root.kids.push(doc.body);
  const panel = node('DIV', { id: 'panel-body' }); panel.parentElement = doc.body; doc.body.kids.push(panel);
  doc.activeElement = doc.body;
  return { doc, panel, node };
}
const joinSheet = node => [node('SECTION', { id: 'join-pick', kids: [node('BUTTON', { data: { act: 'pick-faction', n: '0' } }), node('BUTTON', { data: { act: 'home-confirm', stable: 'join-go' } })] })];
const firstVillage = node => [node('SECTION', { id: 'hp-welcome', kids: [node('BUTTON', { data: { act: 'home-begin' } })] })];
const buildCard = (node, { farmOff = false } = {}) => [node('SECTION', { id: 'hp-build', kids: [
  node('BUTTON', { data: { act: 'build', item: '0' }, disabled: farmOff }), node('BUTTON', { data: { act: 'build', item: '1' } }), node('BUTTON', { data: { act: 'build', item: '2' } })] })];

test('controlKey / nameControl: a control is named by what it does, not by its node', () => {
  const { panel, node } = fakeDom();
  panel.write(buildCard(node));
  const [farm, camp] = panel.querySelectorAll('BUTTON');
  assert.equal(controlKey(farm), 'BUTTON|act=build|item=0');
  assert.equal(controlKey(node('BUTTON', { data: { item: '0', act: 'build' } })), 'BUTTON|act=build|item=0', 'attribute order does not matter');
  assert.notEqual(controlKey(farm), controlKey(camp), 'another building is another button');
  const n = nameControl(farm, panel);
  assert.deepEqual([n.key, n.nth, n.ids], ['BUTTON|act=build|item=0', 0, ['hp-build']]);
  assert.equal(nameControl(panel, panel), null, 'the drawer body itself is no control');
  assert.equal(nameControl(panel.querySelector('#hp-build'), panel), null, 'a card is no control');
  assert.equal(nameControl(null, panel), null);
});

test('Join: the pressed button leaves with the join sheet → the drawer body, and ONE Tab goes into the First village card', () => {
  const { doc, panel, node } = fakeDom();
  panel.write(joinSheet(node));
  panel.querySelectorAll('BUTTON')[1].focus();
  const name = carryName(panel, null, doc);
  assert.equal(name.key, 'BUTTON|act=home-confirm|stable=join-go');
  panel.write(firstVillage(node));                 // the view changed: keepState does not look
  assert.equal(doc.activeElement, doc.body, 'before the fix: <body> (LP54 Join 1/1)');
  const r = landFocus(panel, name, doc);
  assert.equal(r.how, 'body');
  assert.equal(doc.activeElement, panel, 'on the drawer body');
  assert.equal(panel.getAttribute('tabindex'), '-1', 'no Tab stop of its own');
  assert.equal(panel.dataset.kbLand, '1');
  // the writes that follow ("Preparing your village…" → the card) keep the focus waiting on the body, never <body>
  const again = carryName(panel, r.name, doc);
  assert.equal(again, r.name);
  panel.write(firstVillage(node));
  assert.equal(doc.activeElement, panel, 'a write that leaves the body in place keeps the focus there');
  assert.equal(landFocus(panel, again, doc).how, null);
  // Tab on: the focus leaves the body, which gives its tabindex back (no click target that holds the focus)
  panel.querySelectorAll('BUTTON')[0].focus();
  assert.equal(panel.getAttribute('tabindex'), null);
  assert.equal(panel.dataset.kbLand, undefined);
});

test('Build: the same Build in the new view (first Build turns the card into the Village drawer)', () => {
  const { doc, panel, node } = fakeDom();
  panel.write(buildCard(node));
  panel.querySelectorAll('BUTTON')[0].focus();
  const name = carryName(panel, null, doc);
  panel.write([node('SECTION', { id: 'hp-tile' }), ...buildCard(node)]);
  assert.equal(doc.activeElement, doc.body, 'before the fix: <body> (LP54 Build 3/3)');
  const r = landFocus(panel, name, doc);
  assert.equal(r.how, 'control');
  assert.equal(controlKey(doc.activeElement), 'BUTTON|act=build|item=0', 'the same Farm "Build"');
  assert.equal(r.name.el, doc.activeElement);
});

test('Build: while that Build is disabled (its order on its way, or queued) → its card; back on the Build once enabled', () => {
  const { doc, panel, node } = fakeDom();
  panel.write(buildCard(node));
  panel.querySelectorAll('BUTTON')[0].focus();
  let name = carryName(panel, null, doc);
  panel.write(buildCard(node, { farmOff: true }));
  let r = landFocus(panel, name, doc);
  assert.equal(r.how, 'part');
  assert.equal(doc.activeElement.id, 'hp-build', 'its panel: the build card');
  assert.equal(doc.activeElement.getAttribute('tabindex'), '-1');
  name = carryName(panel, r.name, doc);
  assert.ok(name, 'the name is kept while the focus waits on the card');
  panel.write(buildCard(node, { farmOff: true }));
  r = landFocus(panel, name, doc);
  assert.equal(doc.activeElement.id, 'hp-build', 'still disabled: the new card');
  name = carryName(panel, r.name, doc);
  panel.write(buildCard(node));
  r = landFocus(panel, name, doc);
  assert.equal(r.how, 'control');
  assert.equal(controlKey(doc.activeElement), 'BUTTON|act=build|item=0', 'enabled again: back on the Farm Build');
  // a button disabled in place (no write yet) drops the focus too: the name is carried while <body> has it
  doc.activeElement.disabled = true; const el = doc.activeElement; doc.activeElement = doc.body;
  assert.equal(canHold(el), false);
  assert.ok(carryName(panel, r.name, doc), 'the page took the control away: carried');
});

test('the person moved the focus elsewhere (or a click left <body> on a control still there): nothing is carried or moved', () => {
  const { doc, panel, node } = fakeDom();
  panel.write(buildCard(node));
  const farm = panel.querySelectorAll('BUTTON')[0];
  farm.focus();
  const name = carryName(panel, null, doc);
  const map = node('CANVAS'); map.parentElement = doc.body; doc.body.kids.push(map); map.setAttribute('tabindex', '0'); map.focus();
  assert.equal(carryName(panel, name, doc), null, 'focus on the map: dropped');
  doc.activeElement = doc.body;                    // a click on empty space: the control is still there and enabled
  assert.equal(carryName(panel, name, doc), null);
  map.focus();
  panel.write(buildCard(node));
  assert.equal(landFocus(panel, name, doc).how, null, 'focus already elsewhere: not taken');
  assert.equal(doc.activeElement, map);
});

test('trackModality: the last input — a key or a pointer — decides; before any input nothing is moved', () => {
  const ls = {};
  const doc = { addEventListener: (t, f, cap) => { assert.equal(cap, true, 'capturing'); ls[t] = f; } };
  const now = trackModality(doc);
  assert.equal(now(), null);
  ls.keydown({ isComposing: false }); assert.equal(now(), 'key');
  ls.pointerdown({}); assert.equal(now(), 'pointer');
  ls.keydown({ isComposing: true }); assert.equal(now(), 'pointer', 'an IME composition is no navigation');
  assert.doesNotThrow(() => trackModality(undefined)());
});

test('app.mjs renderDrawer carries the name over its write, for the keyboard only', () => {
  const i = app.indexOf('function renderDrawer(');
  const fn = app.slice(i, app.indexOf('\n}\n', i));
  const carry = fn.indexOf("const kbWas = d && kbModality() === 'key' ? kbfocus.carryName(body, drawerKb) : null;");
  const write = fn.indexOf('if (d || phone()) keepState(body, () => setHtml(body, markupOf(d)), same ? scroller : null);');
  const land = fn.indexOf('drawerKb = kbWas && d ? kbfocus.landFocus(body, kbWas).name : null;');
  assert.ok(carry > 0 && write > carry && land > write, 'named before the write, landed after it');
  assert.match(app, /import \* as kbfocus from '\.\/hud\/kbfocus\.mjs';/);
  assert.match(app, /const kbModality = kbfocus\.trackModality\(\);/);
  // the pointer's hold comes first: a press in the drawer is never replaced under the pointer
  assert.ok(fn.indexOf('drawerPress.hold(') < carry);
});
