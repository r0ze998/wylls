// bug-hunt-goalhud-1: two phone-layout defects in the walletless demo (permutation-gateway/demo/src).
//
//   BH1-W  the phone breakpoint: the page's phone layout — the resting sheet — is frontier.css's `max-width: 759px`
//          (phonelayout.mjs SIDE_SHEET reads the same), but goalhud.mjs and phonelayout.mjs `narrow()` said 700 px. A 701–759 px
//          phone (740x360 held sideways) had the sheet and the card's sideways place but none of the notice rules: in the
//          browser (race-side-check --view 740x360) the card covered the sheet's handle and "Go to the hamlet" (R3) and the
//          notices lay over the race line / Show (R8). Before: R3, R4, R7, R8 failed; after: R3, R8 pass.
//   BH1-F  the March card's castle box is written anew when its markup changes (the fold pressed — aria-expanded — or the
//          1.5 s castle read changed a distance): the focused button went with it and the keyboard fell to <body>. The
//          focus now lands on the same control in the new box (the fold row when that castle is gone).
// Key-free: no browser, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boxFocusKey, refocusBox, SIDE_SHEET } from '../demo/src/phonelayout.mjs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const GOAL = read('../demo/src/goalhud.mjs'), PHONE = read('../demo/src/phonelayout.mjs');
const CSS = read('../../permutation-server/web/frontier/frontier.css');

test('BH1-W: every phone-width query of the goal card and the phone layout is the page sheet breakpoint (759 px)', () => {
  const sheet = [...CSS.matchAll(/@media \(max-width: (\d+)px\)/g)].map(m => Number(m[1]));
  const most = [...new Set(sheet)].sort((a, b) => sheet.filter(x => x === b).length - sheet.filter(x => x === a).length)[0];
  assert.equal(most, 759, 'frontier.css: the phone layout breakpoint');
  assert.match(SIDE_SHEET, /max-width: 759px/);
  for (const [name, src] of [['goalhud.mjs', GOAL], ['phonelayout.mjs', PHONE]]) {
    // (fix-503c: phonelayout.mjs PILL_ONLY's `max-width: 360px` is not the phone layout but the owner's pill-only width —
    //  Q-TP-4 (a) / Q-VTP2-1 (b): "360 px wide and narrower"; every other width query is the phone layout's 759 px)
    // (fix-demo-village-bar-desktop-1223: goalhud.mjs cornerRail's max-width: 1399px is the desktop <1400 px rail-above-bar breakpoint, not the phone layout)
    const stripped = name === 'phonelayout.mjs'
      ? src.replace("export const PILL_ONLY = '(max-width: 360px), ", '')
      : src.replace("view.matchMedia?.('(max-width: 1399px)')", '');
    const widths = [...stripped.matchAll(/max-width: ?(\d+)px\)/g)].map(m => Number(m[1]));
    assert.ok(widths.length > 0, name);
    assert.deepEqual([...new Set(widths)], [759], `${name}: phone-width queries ${widths.join(', ')}`);
  }
  // the card folded on a phone at start, its phone CSS and the fit loop's narrow() all read it
  // (Q-LDC2-1 (a)) 16 px lower under the upright phone's 88 px dial; 150 px where the dial stays 72 px (sideways, coarse pointer)
  assert.match(GOAL, /@media \(max-width:759px\)\{#demo-goal\{top:166px/);
  assert.ok(GOAL.includes('@media (max-width:759px) and (orientation:landscape) and (max-height:500px) and (pointer:coarse){#demo-goal{top:150px}}'));
  assert.ok(readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8').includes('@media (max-width: 759px) and (orientation: landscape) and (max-height: 500px) and (pointer: coarse) {\n  .dial { width: var(--dial); height: var(--dial); }'), 'the dial is 72 px under the same query');
  assert.match(GOAL, /if \(globalThis\.matchMedia\?\.\('\(max-width: 759px\)'\)\.matches\) card\.classList\.add\('folded'\);/);
  assert.match(GOAL, /const narrow = \(\) => !!globalThis\.matchMedia\?\.\('\(max-width: 759px\)'\)\.matches;/);
  assert.match(PHONE, /const narrow = \(\) => !!globalThis\.matchMedia\?\.\('\(max-width: 759px\)'\)\.matches;/);
});

/** A tiny element: dataset, children, contains, querySelector over `[data-x="v"]`, focus. */
function el(dataset = {}, kids = []) {
  const e = { dataset, kids, focused: 0, focus() { e.focused++; doc.activeElement = e; } };
  e.contains = x => x === e || e.kids.some(k => k.contains(x));
  e.querySelector = sel => {
    const m = /^\[data-([a-z-]+)="([^"]*)"\]$/.exec(sel);
    const key = m[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    for (const k of e.kids) { if (k.dataset[key] === m[2]) return k; const d = k.querySelector(sel); if (d) return d; }
    return null;
  };
  return e;
}
const doc = { activeElement: null };
const box = (castles, open = true) => el({}, [el({ dpl: 'castles' }), ...(open ? castles.map(n => el({ dplCastle: String(n) })) : [])]);

test('BH1-F: the focused fold row / castle row keeps the focus when the castle box is written anew', () => {
  // the fold row pressed with the keyboard: the list opens (a new box), the focus is on the new fold row
  let old = box([1, 3], false);
  doc.activeElement = old.kids[0];
  let key = boxFocusKey(old, doc);
  assert.equal(key, '[data-dpl="castles"]');
  let fresh = box([1, 3]);
  assert.equal(refocusBox(fresh, key), true);
  assert.equal(doc.activeElement, fresh.kids[0]);
  // a castle's "March here" focused when a distance changes: the same castle's button in the new box
  old = fresh; doc.activeElement = old.kids[2];
  key = boxFocusKey(old, doc);
  assert.equal(key, '[data-dpl-castle="3"]');
  fresh = box([1, 3]);
  refocusBox(fresh, key);
  assert.equal(doc.activeElement, fresh.kids[2]);
  // that castle gone from the list: the fold row (still in the card), not <body>
  old = fresh; doc.activeElement = old.kids[2];
  key = boxFocusKey(old, doc);
  fresh = box([1]);
  refocusBox(fresh, key);
  assert.equal(doc.activeElement, fresh.kids[0]);
});

test('BH1-F: the focus elsewhere (or a tap that focuses nothing) is never moved into the box', () => {
  const old = box([1]), outside = el({ act: 'hand-march' });
  doc.activeElement = outside;
  assert.equal(boxFocusKey(old, doc), null);
  doc.activeElement = null;
  assert.equal(boxFocusKey(old, doc), null);
  assert.equal(boxFocusKey(null, doc), null);
  const fresh = box([1]);
  assert.equal(refocusBox(fresh, null), false);
  assert.equal(fresh.kids[0].focused, 0);
});

test('BH1-F: phoneMarch keeps the key across the box it replaces', () => {
  assert.match(PHONE, /const had = boxFocusKey\(box, doc\);\n {6}box\?\.remove\(\);/);
  assert.match(PHONE, /if \(foot\) foot\.before\(el\); else pop\.appendChild\(el\);\n {6}refocusBox\(el, had\);/);
});
