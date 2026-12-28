// p3-holding-phone-readability (2026-12-25): the holding screen (screens/holding.mjs) is readable on a phone (390 px) and
// in the desktop's corner sheet. The layout is measured in a browser by screens/holding-readable.screen.mjs (not run in
// CI); this file holds the markup and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const bare = f => web(f).replace(/\/\*[\s\S]*?\*\//g, '');
const css = bare('frontier.css'), own = bare('people/leaders.css'), src = web('screens/holding.mjs'), claim = web('screens/sampleclaim.mjs');
/** The one line of `all` that starts with this. */
const line = (start, all = own) => { const l = all.split('\n').filter(x => x.startsWith(start)); assert.equal(l.length, 1, start); return l[0]; };

test('the rules of the screen come after frontier.css on the page', () => {
  assert.match(web('index.html'), /href="frontier\.css"[\s\S]*href="people\/leaders\.css"/);
});

test('a Japanese word of the holding screen is not broken over two lines', () => {
  const l = line(':lang(ja) :is(.village-head');
  assert.match(l, /word-break: auto-phrase/);
  for (const [part, markup] of [['.village-head', 'class="vcard village-head"'], ['.village-read', 'class="village-read"'], ['.village-hosts', 'class="village-hosts"'], ['.vcard-folds', 'class="vcard vcard-folds"'],
    ...['hp-harvest', 'hp-wide', 'hp-build', 'hp-train', 'hp-muster'].map(id => [`#${id}`, `id="${id}"`])]) { assert.ok(l.includes(part), part); assert.ok(src.includes(markup), markup); }
  assert.ok(l.includes('#hp-land-claim') && claim.includes('id="hp-land-claim"'));
});

test("a reason inside a line is one framed block, not a frame drawn through the words", () => {
  assert.match(css, /\.blocked, \.problems \{ border: 1px dashed/);
  assert.match(line(':is(#hp-wide, #hp-land-claim) span.blocked'), /display: inline-block; max-width: 100%; box-sizing: border-box/);
  assert.match(src, /<span class="blocked"/);
});

test('three kinds of troops stand in a row where a quarter of the sheet is too narrow for their words', () => {
  assert.match(line(':is(:lang(en) #hp-muster, :lang(ja) #hp-train) .unit-picks'), /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
});

test('a count of five figures fits its field on the desktop', () => {
  const l = line('@media (min-width: 760px) { :is(#hp-train, #hp-muster, #hp-garrison) .count-row > input'), w = Number(/width: ([\d.]+)em/.exec(l)?.[1]);
  assert.ok(w >= 5.6, `${w}em`);
  for (const id of ['hp-train', 'hp-muster', 'hp-garrison']) assert.match(src, new RegExp(`<form class="vform" id="${id}"[\\s\\S]{0,900}?<div class="count-row">`));
});

test('every key of the screen is a .btn, 44 px high on a phone', () => {
  const keys = [...src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, (src.match(/<button\b/g) ?? []).length);
  for (const k of keys) assert.match(k, /^btn\b/);
  assert.match(css, /--target: 44px/);
  assert.match(css, /\n\.btn \{[^}]*min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(css, /\n\.btn\.small \{[^}]*min-height: var\(--target\)/);
  assert.match(css, /\n  \.stepper \.btn \{ min-width: 44px; min-height: 44px; \}/);
  assert.match(css, /\n\.fold > summary \{[^}]*min-height: var\(--target\)/);
});
