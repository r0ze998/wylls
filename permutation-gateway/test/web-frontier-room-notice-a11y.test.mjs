// room-notice-a11y (verify-pr784 N-1): the room's two notices — out of step and closed — are alert dialogs named by their
// heading, and while one stands the keyboard focus is on its button (WAI-ARIA APG alert dialog pattern,
// https://www.w3.org/WAI/ARIA/apg/patterns/alertdialog/). The other page fences (the result screen, the upright notice)
// stand down meanwhile, so no two fences pull against each other. No visual or text change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');

// a small document: elements with focus(), contains(), querySelector(All) by name; listeners by type
function fakeDoc() {
  const listeners = {}, observers = [];
  const doc = { activeElement: null, cover: null, result: null, upright: null, notice: null, body: { children: [] } };
  const el = (name, kids = []) => {
    const e = { name, kids, parent: null, clicked: 0, disabled: false, nodeType: 1, isConnected: true, hidden: false,
      focus() { doc.activeElement = e; doc.fire('focusin', { target: e }); },
      click() { e.clicked++; },
      contains(x) { for (let y = x; y; y = y.parent) if (y === e) return true; return false; },
      querySelector(sel) { return e.find(sel)[0] ?? null; },
      querySelectorAll(sel) { return e.find(sel); },
      find(sel) { const out = []; const walk = n => { for (const k of n.kids) { if (k.matches(sel)) out.push(k); walk(k); } }; walk(e); return out; },
      matches(sel) { return sel === '[data-du="go"]' ? name === 'go' : sel === '[data-dr="look"]' ? name === 'look' : sel.startsWith('button') ? ['go', 'look', 'again', 'alone'].includes(name) : false; } };
    for (const k of kids) k.parent = e;
    return e;
  };
  doc.el = el;
  doc.addEventListener = (type, fn) => { (listeners[type] ??= []).push(fn); };
  doc.fire = (type, ev) => { for (const fn of [...(listeners[type] ?? [])]) fn(ev); };
  doc.getElementById = id => (id === 'demo-cover' ? doc.cover : id === 'demo-result' ? doc.result : id === 'demo-upright' ? doc.upright : null);
  // (the room notice as the page finds it: '#wylls-online [role="alertdialog"]')
  doc.querySelector = sel => (sel === '#wylls-online [role="alertdialog"]' ? doc.notice : null);
  doc.defaultView = {
    getComputedStyle: () => ({ display: 'flex' }),
    MutationObserver: class { constructor(fn) { this.fn = fn; observers.push(this); } observe() {} },
    matchMedia: () => ({ addEventListener() {} }),
  };
  doc.mutate = () => { for (const o of observers) o.fn([]); };
  return doc;
}
const key = (k, shiftKey = false) => { const ev = { key: k, shiftKey, prevented: false, preventDefault() { ev.prevented = true; } }; return ev; };

test('both room notices are alert dialogs named by their heading and described by their words (source)', () => {
  const play = read('../demo/src/matchplay.mjs');
  for (const phase of ['outofstep', 'closed']) {
    assert.match(play, new RegExp(`<section data-online-phase="${phase}" role="alertdialog" aria-modal="true" aria-labelledby="wylls-online-h" aria-describedby="wylls-online-p"><h2 id="wylls-online-h"></h2><p id="wylls-online-p"></p><button type="button" data-online="alone"></button></section>`), phase);
    // (built once: a repaint does not rebuild it — a screen reader is not told the alert again, the focus is not dropped)
    assert.match(play, new RegExp(`if \\(!box\\.querySelector\\('\\[data-online-phase="${phase}"\\]'\\)\\) box\\.innerHTML = `), phase);
  }
  const paint = play.slice(play.indexOf('  function paint() {'), play.indexOf('    if (phase !== \'play\') {'));
  assert.equal(paint.match(/noticeFence\(\);\n\s+return;/g)?.length, 2, 'each notice takes the focus when it is painted');
  assert.match(play, /fence \?\?= roomNoticeFence\(doc, \(\) => \(box\.isConnected && \(adrift \|\| closed\) \? box\.querySelector\('section\[role="alertdialog"\]'\) : null\)\);/);
  // the ids are the room box's own (one notice at a time) and no other part of the page uses them
  for (const id of ['wylls-online-h', 'wylls-online-p']) assert.equal(play.split(`id="${id}"`).length - 1, 2, id);
  // no visual / text change: the words are the room's existing ones
  assert.match(play, /box\.querySelector\('p'\)\.textContent = t\.outOfStep;/);
  assert.match(play, /box\.querySelector\('p'\)\.textContent = t\.closed;/);
});

test('roomNoticeFence: the focus goes to Play alone, Tab / Shift+Tab stay there, a focus behind comes back; not under the load cover', async () => {
  const { roomNoticeFence } = await import('../demo/src/matchplay.mjs');
  const doc = fakeDoc();
  const alone = doc.el('alone'), section = doc.el('section', [alone]), map = doc.el('map');
  let up = null;
  doc.cover = { hidden: false, isConnected: true };
  const f = roomNoticeFence(doc, () => up);
  assert.ok(f);
  assert.equal(doc.activeElement, null, 'no notice yet: nothing moves');
  map.focus(); assert.equal(doc.activeElement, map);
  up = section; f.pull();
  assert.equal(doc.activeElement, map, 'under the load cover the notice takes no focus (the cover fences the keyboard)');
  const t0 = key('Tab'); doc.fire('keydown', t0);
  assert.equal(t0.prevented, false, 'under the cover a Tab is the cover fence\'s');
  doc.cover = null; doc.mutate();
  assert.equal(doc.activeElement, alone, 'the cover gone: the focus goes to Play alone');
  for (const ev of [key('Tab'), key('Tab', true), key('Tab')]) { doc.fire('keydown', ev); assert.equal(ev.prevented, true); assert.equal(doc.activeElement, alone, 'Tab / Shift+Tab stay inside'); }
  map.focus();
  assert.equal(doc.activeElement, alone, 'a focus() of a control behind the notice comes back');
  const other = key('Enter'); doc.fire('keydown', other);
  assert.equal(other.prevented, false, 'other keys are left alone (Enter presses the focused button)');
  up = null; map.focus();
  assert.equal(doc.activeElement, map, 'no notice: the page has the keyboard');
  const t1 = key('Tab'); doc.fire('keydown', t1); assert.equal(t1.prevented, false);
  assert.equal(roomNoticeFence({}, () => section), null, 'no document: nothing starts');
});

test('the result screen and the upright notice stand down while a room notice stands (no two fences pulling)', async () => {
  const { roomNoticeFence } = await import('../demo/src/matchplay.mjs');
  const { resultKeys } = await import('../demo/src/goalhud.mjs');
  const { uprightFence, ROOM_NOTICE } = await import('../demo/src/phonelayout.mjs');
  assert.equal(ROOM_NOTICE, '#wylls-online [role="alertdialog"]');
  const doc = fakeDoc();
  const again = doc.el('again'), look = doc.el('look'), result = doc.el('result', [again, look]);
  const go = doc.el('go'), upright = doc.el('upright', [go]);
  const alone = doc.el('alone'), section = doc.el('section', [alone]), map = doc.el('map');
  doc.result = result; doc.upright = upright;
  const rk = resultKeys(doc);
  uprightFence(doc, upright);
  doc.notice = section;
  const f = roomNoticeFence(doc, () => doc.notice);
  assert.doesNotThrow(() => { f.pull(); look.focus(); go.focus(); map.focus(); rk.pull(); }, 'no "Maximum call stack size exceeded"');
  assert.equal(doc.activeElement, alone, 'the room notice (the topmost layer) keeps the focus');
  for (const ev of [key('Tab'), key('Tab', true)]) { doc.fire('keydown', ev); assert.equal(doc.activeElement, alone, 'Tab stays on Play alone'); }
  const esc = key('Escape'); doc.fire('keydown', esc);
  assert.equal(look.clicked, 0, 'Escape does not press the result screen\'s "Keep looking" under the notice');
  // pins: the two stand-downs
  assert.match(read('../demo/src/goalhud.mjs'), /if \(doc\.querySelector\?\.\(ROOM_NOTICE\)\) return true;/);
  assert.match(read('../demo/src/phonelayout.mjs'), /const covered = \(\) => !!doc\.getElementById\(coverId\) \|\| !!doc\.querySelector\?\.\(ROOM_NOTICE\);/);
});
