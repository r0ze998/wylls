// p3-council-phone-readability (2026-12-25): the council page's words can be read and its keys pressed on a phone (390 px)
// and on the desktop, and stay so. The layout is measured by screens/council-readable.screen.mjs (a browser); this file
// holds the rules it rests on. It reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = web('council/council.css').replace(/\/\*[\s\S]*?\*\//g, ''), page = web('council.html');
/** The body of the one `@media` block with this condition. */
const media = cond => { const parts = css.split(`@media (${cond}) {`); assert.equal(parts.length, 2, `one block for ${cond}`); return parts[1].split('\n}')[0]; };

test('Japanese breaks between phrases on the whole page, and lang.mjs\'s language reaches the root', () => {
  assert.match(css, /\n:root:lang\(ja\) \{ word-break: auto-phrase; \}/);
  assert.equal(css.match(/word-break:/g).length, 2, 'no later rule sets it back');
  assert.ok(css.indexOf('word-break: normal') < css.indexOf('word-break: auto-phrase'));
  assert.match(web('council/main.mjs'), /doc\.documentElement\.lang = getLang\(\)/);
});

test('on a wide screen a column holds what is placed inside it: the page cannot be scrolled off the screen', () => {
  const wide = media('min-width: 1100px');
  assert.match(wide, /body \{[^}]*height: 100vh; overflow: hidden/);
  assert.match(wide, /\.col \{ position: relative; overflow-y: auto/);
  assert.match(page, /class="visually-hidden" data-t="dec\.filter_all"/, 'the label that made the page grow is still there');
});

test('on a phone the section links and every line that folds out are 44 px targets', () => {
  const phone = media('max-width: 760px');
  assert.match(css, /--target: 44px/);
  assert.match(phone, /\.jump a \{ min-height: var\(--target\); min-width: var\(--target\)/);
  const folds = /\n {2}([^{}\n]*summary) \{ min-height: var\(--target\)/.exec(phone)?.[1].split(', ');
  assert.deepEqual(folds, ['.cand-box summary', '.cand-box .cand-facts summary', '.scope summary', '.sig summary']);
  // every fold of the page is one of them
  const classes = ['decisions', 'trace', 'ballot', 'cards', 'events', 'feed', 'call', 'notice'].flatMap(m => [...web(`council/${m}.mjs`).matchAll(/h\('details', \{ class: '([\w-]+)'/g)].map(x => x[1]));
  assert.deepEqual([...new Set(classes)].sort(), ['cand-box', 'cand-facts', 'scope', 'sig']);
});
