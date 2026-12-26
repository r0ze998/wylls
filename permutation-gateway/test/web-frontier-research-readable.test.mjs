// p3-research-card-phone-readability (2026-12-25): the village's research card (hud/research.mjs villageResearchCard) is
// readable on a phone (390 px) and on the desktop. The layout is measured in a browser by
// screens/research-readable.screen.mjs (not run in CI); this file holds the markup and the rules it rests on. Keyless: it
// reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const bare = f => web(f).replace(/\/\*[\s\S]*?\*\//g, '');
const css = bare('frontier.css'), own = bare('people/leaders.css'), src = web('hud/research.mjs');
const card = src.slice(src.indexOf('export function villageResearchCard('));

test('a Japanese word of the research card is not broken over two lines, in the first home and in a wide village', () => {
  const l = own.split('\n').filter(x => /\.village-research(?![\w-])/.test(x));
  assert.equal(l.length, 1);
  assert.match(l[0], /^:lang\(ja\) :is\([^)]*\) \{ word-break: auto-phrase; \}$/);
  assert.match(card, /<section class="vcard village-research"/);
  for (const screen of ['holding', 'wideholding']) assert.match(web(`screens/${screen}.mjs`), /villageResearchCard\(FS, /, screen);
  assert.match(web('index.html'), /href="frontier\.css"[\s\S]*href="people\/leaders\.css"/);
});

test('every key of the card is a .btn or the dialog\'s ×, 44 px on a phone', () => {
  const keys = [...card.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.ok(keys.length >= 5);
  assert.equal(keys.length, card.match(/<button\b/g).length);
  for (const k of keys) assert.match(k, /^(btn\b|research-x$)/);
  assert.match(css, /--target: 44px/);
  assert.match(css, /\n\.btn \{[^}]*min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(css, /\n\.btn\.small \{[^}]*min-height: var\(--target\)/);
  assert.match(css, /\n\.research-x \{[^}]*width: var\(--target\); height: var\(--target\)/);
});

test('the card sets no style of its own', () => { assert.doesNotMatch(card, /\sstyle="/); });
