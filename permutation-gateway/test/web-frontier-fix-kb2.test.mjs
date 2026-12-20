// fix-kb2 (LP21 KB-2; loop-play54: after Join 1/1 and after Build 3/3 the keyboard's focus fell to <body>). Key-free: no
// browser, no network, no key. Join turns the join sheet into the "First village" card, a first Build turns that card into
// the Village drawer: a new drawer VIEW, where app.mjs keepState (rightly) does not look for the focused button, and a
// button disabled while its order is on its way drops the focus as well. hud/kbfocus.mjs carries the control's name over
// the write: the same control, else the part that held it (#hp-build), else the drawer's body (tabindex=-1) — the goal
// card's rule (#460 cardFocusKey / cardRefocus) for the drawer. The browser half is demo/smoke-drawer-focus.mjs.
// fix-462 (verify-pr462 HOLD): F1 a name more than one control answers to is no name (Train's bare submit button was
// "found" as Muster's "Form" and the next Enter sent Muster) — never a lookalike; F2 the focus is put back only when it
// really fell to <body>, once (the same view is patched in place in the browser: kbfocus.morphHtml).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nameControl, controlKey, canHold, carryName, landFocus, trackModality, morphHtml } from '../../permutation-server/web/frontier/hud/kbfocus.mjs';

const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');

/** A tiny DOM of plain objects: what focus() does in a browser (a disabled, hidden or removed control takes none; a div
 *  takes it only with a tabindex), and innerHTML = … dropping the focus on a removed node to <body>. */
function fakeDom() {
  const doc = {};
  const CONTROL = new Set(['BUTTON', 'SUMMARY', 'INPUT', 'SELECT', 'TEXTAREA']);
  const node = (tag, { id = '', data = {}, disabled = false, kids = [], attrs = {}, hidden = false } = {}) => {
    const n = {
      tagName: tag, id, dataset: { ...data }, disabled, hidden, attrs: new Map(Object.entries(attrs)), parentElement: null, kids: [], ownerDocument: doc,
      get isConnected() { let p = this; while (p.parentElement) p = p.parentElement; return p === doc.root; },
      contains(x) { for (let p = x; p; p = p.parentElement) if (p === this) return true; return false; },
      all() { return this.kids.flatMap(k => [k, ...k.all()]); },
      querySelectorAll(sel) { return this.all().filter(k => sel === '*' || k.tagName === sel); },
      querySelector(sel) { return this.all().find(k => sel.startsWith('#') && k.id === sel.slice(1)) ?? null; },
      matches() { return CONTROL.has(this.tagName) || (this.attrs.has('tabindex') && this.attrs.get('tabindex') !== '-1'); },
      closest(sel) {
        for (let p = this; p; p = p.parentElement) {
          if (sel.includes('hidden') && p.hidden) return p;
          if (sel === 'form' && p.tagName === 'FORM') return p;
          if (sel === '[data-fold]' && p.dataset.fold) return p;
        }
        return null;
      },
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
  assert.equal(controlKey(farm), 'BUTTON|act=build|item=0|#|||');
  assert.equal(controlKey(node('BUTTON', { data: { item: '0', act: 'build' } })), controlKey(farm), 'attribute order does not matter');
  assert.notEqual(controlKey(farm), controlKey(camp), 'another building is another button');
  const n = nameControl(farm, panel);
  assert.deepEqual([n.key, n.ids], [controlKey(farm), ['hp-build']]);
  assert.equal(nameControl(panel, panel), null, 'the drawer body itself is no control');
  assert.equal(nameControl(panel.querySelector('#hp-build'), panel), null, 'a card is no control');
  assert.equal(nameControl(null, panel), null);
});

test('Join: the pressed button leaves with the join sheet → the drawer body, and ONE Tab goes into the First village card', () => {
  const { doc, panel, node } = fakeDom();
  panel.write(joinSheet(node));
  panel.querySelectorAll('BUTTON')[1].focus();
  const name = carryName(panel, null, doc);
  assert.equal(name.key, 'BUTTON|act=home-confirm|stable=join-go|#|||');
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
  assert.equal(doc.activeElement.dataset.item, '0', 'the same Farm "Build"');
  assert.equal(r.name.el, doc.activeElement);
});

test('Build: while that Build is disabled (its order on its way, or queued) → its card, ONCE; the focus then rests there', () => {
  const { doc, panel, node } = fakeDom();
  panel.write(buildCard(node));
  panel.querySelectorAll('BUTTON')[0].focus();
  let name = carryName(panel, null, doc);
  panel.write(buildCard(node, { farmOff: true }));
  let r = landFocus(panel, name, doc);
  assert.equal(r.how, 'part');
  assert.equal(doc.activeElement.id, 'hp-build', 'its panel: the build card');
  assert.equal(doc.activeElement.getAttribute('tabindex'), '-1');
  const card = doc.activeElement;
  name = carryName(panel, r.name, doc);
  assert.ok(name, 'the name is kept while the focus waits on the card');
  // (fix-462 F2) in the browser the same view is patched in place (morphHtml): the card is the same node and nothing moves
  r = landFocus(panel, name, doc);
  assert.equal(r.how, null, 'already on the card: not focused again');
  assert.equal(doc.activeElement, card);
  card.kids[0].disabled = false;                   // the Farm "Build" enabled again while the person rests on the card
  r = landFocus(panel, carryName(panel, r.name, doc), doc);
  assert.equal(r.how, null, 'a control that comes back does not pull the focus to itself (verify-pr462 F1/F2)');
  assert.equal(doc.activeElement, card);
  // only a write that really replaced the card puts the focus back — on the control, when it can take it now
  panel.write(buildCard(node));
  assert.equal(doc.activeElement, doc.body);
  r = landFocus(panel, carryName(panel, r.name, doc), doc);
  assert.equal(r.how, 'control');
  assert.equal(doc.activeElement.dataset.item, '0', 'the Farm Build');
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

// the drawer's troops card (screens/holding.mjs): Train and Muster are bare submit buttons in their forms; once the reserve
// reaches 100 the card swaps them — Muster stands open, Train goes behind the closed fold "v-train"
const troopsCard = (node, musterFirst) => {
  const form = (id, form, label) => node('FORM', { id, data: { form }, kids: [node('BUTTON', { attrs: { type: 'submit' }, data: {} }), node('SPAN', { id: `${label}-x` })] });
  const train = () => form('hp-train', 'train', 'train'), muster = () => form('hp-muster', 'muster', 'muster');
  const fold = (name, kid) => node('DETAILS', { data: { fold: name }, kids: [node('SUMMARY', {}), node('DIV', { hidden: true, kids: [kid] })] });
  return [node('SECTION', { kids: musterFirst ? [muster(), fold('v-train', train())] : [train(), fold('v-muster', muster())] })];
};

test('fix-462 F1: Train is not Muster — the bare submit buttons are named by their form, and a swapped card lands on the drawer, never on "Form"', () => {
  const { doc, panel, node } = fakeDom();
  panel.write(troopsCard(node, false));
  const [trainBtn, musterBtn] = panel.querySelectorAll('BUTTON');
  assert.notEqual(controlKey(trainBtn), controlKey(musterBtn), 'before the fix both read BUTTON|#');
  trainBtn.focus();
  const name = carryName(panel, null, doc);
  assert.ok(name.key?.includes('|train|'), 'named by its form');
  panel.write(troopsCard(node, true));             // the reserve reached 100: Muster stands open, Train in the closed fold
  assert.equal(doc.activeElement, doc.body);
  const r = landFocus(panel, name, doc);
  assert.equal(r.how, 'body', 'Train cannot take the focus (closed fold), and #hp-train is hidden with it: the drawer body');
  assert.equal(doc.activeElement, panel);
  assert.notEqual(doc.activeElement.tagName, 'BUTTON', 'never Muster\'s "Form": the next Enter sends nothing');
  // and the focus stays there through the writes that follow, even when a "BUTTON" could take it
  for (let i = 0; i < 5; i++) { panel.write(troopsCard(node, true)); assert.equal(landFocus(panel, carryName(panel, r.name, doc), doc).how, null); }
  assert.equal(doc.activeElement, panel);
});

test('fix-462 F1: a name two controls answer to is no name — only the parts that held it are carried', () => {
  const { doc, panel, node } = fakeDom();
  const twins = () => [node('SECTION', { id: 'hp-x', kids: [node('BUTTON', { data: { act: 'go' } }), node('BUTTON', { data: { act: 'go' } })] })];
  panel.write(twins());
  panel.querySelectorAll('BUTTON')[1].focus();
  const name = carryName(panel, null, doc);
  assert.equal(name.key, null, 'ambiguous: no key');
  assert.deepEqual(name.ids, ['hp-x']);
  panel.write(twins());
  const r = landFocus(panel, name, doc);
  assert.equal(r.how, 'part', 'not "the first of its like": its card');
  assert.equal(doc.activeElement.id, 'hp-x');
  // after the write ONE control matches a key only once: two matches are never guessed between either
  const solo = () => [node('SECTION', { id: 'hp-y', kids: [node('BUTTON', { data: { act: 'go' } })] })];
  panel.write(solo());
  panel.querySelectorAll('BUTTON')[0].focus();
  const n2 = carryName(panel, null, doc);
  assert.ok(n2.key);
  panel.write([node('SECTION', { id: 'hp-y', kids: [node('BUTTON', { data: { act: 'go' } }), node('BUTTON', { data: { act: 'go' } })] })]);
  assert.equal(landFocus(panel, n2, doc).how, 'part');
});

test('morphHtml: without a <template> (no DOM) it says so and writes nothing', () => {
  assert.equal(morphHtml({ ownerDocument: { createElement: () => ({}) } }, '<b>x</b>'), false);
  assert.equal(morphHtml(null, ''), false);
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
  const write = fn.indexOf('if (d || phone()) keepState(body, () => (morph ? morphDrawer(body, markupOf(d)) : setHtml(body, markupOf(d))), same && !head.toHead ? scroller : null);');
  // (fix-462 F2) the same view, the keyboard's focus inside the drawer: patched in place
  assert.ok(fn.indexOf('const morph = !!kbWas && same && !!act && act !== body && body.contains(act);') > carry);
  const land = fn.indexOf('drawerKb = kbWas && d ? kbfocus.landFocus(body, kbWas).name : null;');
  assert.ok(carry > 0 && write > carry && land > write, 'named before the write, landed after it');
  assert.match(app, /import \* as kbfocus from '\.\/hud\/kbfocus\.mjs';/);
  assert.match(app, /const kbModality = kbfocus\.trackModality\(\);/);
  // the pointer's hold comes first: a press in the drawer is never replaced under the pointer
  assert.ok(fn.indexOf('drawerPress.hold(') < carry);
});
