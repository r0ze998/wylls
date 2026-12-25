// Where a line of Japanese may not break (web/lang/ja-lines.mjs): the file is language data. The rule that every Japanese text
// of a page is marked for translation (web-lang.test.mjs) reads the page's modules and not lang/, so this test is what keeps
// a text to show from standing there: whatever goes in comes back the same but for what is not drawn, over every text the
// game has, in both languages. Keyless: no key, no network, no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EN } from '../../permutation-server/web/lang.mjs';
import * as JL from '../../permutation-server/web/lang/ja-lines.mjs';

const TEXTS = Object.keys(EN), ENGLISH = Object.values(EN).filter(x => typeof x === 'string');
/** A text as it reads: no joiner, no zero-width space, no span round a word, a no-break space as a space. */
const read = x => [x].flat(Infinity).map(String).join('').replace(/<span class="nowrap">([^<]*)<\/span>/g, '$1').replace(/[\u2060\u200b]/g, '').replaceAll('\u00a0', ' ');

test('the file gives five things and nothing else: a new one is to be held to the checks below', () => {
  assert.deepEqual(Object.keys(JL).sort(), ['sideEnd', 'titleLines', 'unparted', 'whole', 'wholeSpans']);
  assert.ok(TEXTS.length > 3000 && ENGLISH.length > 3000, `${TEXTS.length} texts, ${ENGLISH.length} English`);
});

test('every Japanese text of the game reads the same after it', () => {
  for (const f of ['whole', 'wholeSpans', 'unparted', 'titleLines']) for (const s of TEXTS) assert.equal(read(JL[f](s)), read(s), `${f}: ${s}`);
});

test('every English text comes back as it is', () => {
  for (const s of ENGLISH) { assert.equal(JL.whole(s), s); assert.equal(JL.titleLines(s), s); assert.deepEqual(JL.unparted(s), [s]); assert.deepEqual(JL.wholeSpans(s), [s]); }
});

test('whole(): a word is held by joiners between its letters only, never two words together, never wider than a phone\'s button', () => {
  let held = 0;
  for (const s of TEXTS) {
    const t = JL.whole(s);
    assert.doesNotMatch(t, /^\u2060|\u2060$|\u2060\u2060|\s\u2060(?!\S)/, s);
    for (const run of t.match(/(?:.\u2060)+./gu) ?? []) { held++; const w = read(run); assert.ok(w.replace(/^[\d,.]+ ?/, '').length <= 6, `${w} in ${s}`); }
  }
  assert.ok(held > 1000, String(held));
  for (const x of [null, undefined, 3, { a: 1 }]) { assert.equal(JL.whole(x), x, 'anything but a text passes'); assert.equal(JL.wholeSpans(x), x); }
  // the spans hold the same words, and put no letter into the text
  for (const s of TEXTS) assert.equal(JL.wholeSpans(s).map(String).join('').replace(/<span class="nowrap">([^<]*)<\/span>/g, (_, w) => [...w.replace(' ', '\u00a0')].join('\u2060')), JL.wholeSpans(s).some(x => typeof x !== 'string') ? JL.whole(s) : s, s);
});

test('sideEnd(): a province\'s name may be parted after its side, before its ring; a name of coordinates never', () => {
  for (const [name, head] of [['フィヨルダル方面・第12輪の州', 'フィヨルダル方面・'], ['Fjordal side, ring 12', 'Fjordal side, '], ['州 -104,23', ''], ['Province -104,23', '']]) assert.equal(name.slice(0, JL.sideEnd(name)), head);
});
