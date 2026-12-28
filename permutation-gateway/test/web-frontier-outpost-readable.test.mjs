// p3-outpost-card-phone-readability (2026-12-25): the card for a second or third village (screens/outpostcard.mjs) is
// readable on a phone (390 px) and in the desktop's corner sheet. The layout is measured in a browser by
// screens/outpost-readable.screen.mjs (not run in CI); this file holds the markup and the rules it rests on.
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const bare = f => web(f).replace(/\/\*[\s\S]*?\*\//g, '');
const src = web('screens/outpostcard.mjs'), css = bare('frontier.css');
/** The one line of the sheet that starts with this. */
const line = (start, all = css) => { const l = all.split('\n').filter(x => x.startsWith(start)); assert.equal(l.length, 1, start); return l[0]; };

test('a Japanese word of the card is not broken over two lines', () => {
  assert.match(src, /<section class="vcard village-read" id="hp-outpost"/);
  const l = line(':lang(ja) :is(.village-head', bare('people/leaders.css'));
  assert.match(l, /\.village-read\b/); assert.match(l, /word-break: auto-phrase/);
});

test('a reason is a block: its dashed frame is one box, not drawn through the words', () => {
  assert.match(css, /\.blocked, \.problems \{ border: 1px dashed/);
  assert.deepEqual([...src.matchAll(/<(\w+) class="blocked"/g)].map(m => m[1]), ['div', 'div'], 'not opened yet; not possible now');
});

test('a row keeps the way to the province and the village site apart, and the site with its number', () => {
  assert.match(src, /\$\{meta\} <span class="muted">· <span class="nowrap">\$\{L`村の場所/);
  for (const s of ['まだ調べていません', '見えている空きマスがありません']) assert.ok(src.includes(`<span class="muted">· \${L\`${s}`), s);
  assert.match(css, /\n\.nowrap \{ white-space: nowrap; \}/);
});

test('every key of the card is a .btn: 44 px high and wide on a phone', () => {
  const keys = [...src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, 4, 'the row, the send, the cancel, the look around');
  assert.equal(keys.length, (src.match(/<button\b/g) ?? []).length);
  for (const k of keys) assert.match(k, /^btn\b/);
  assert.match(css, /--target: 44px/);
  assert.match(line('.btn { display'), /min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(line('.btn.small {'), /min-height: var\(--target\)/);
});
