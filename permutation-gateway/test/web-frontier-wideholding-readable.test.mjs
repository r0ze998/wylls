// p3-wideholding-phone-readability (2026-12-25): the wide village on the village screen (screens/wideholding.mjs) is
// readable on a phone (390 px) and in the desktop's corner sheet. The layout is measured in a browser by
// screens/wideholding-readable.screen.mjs (not run in CI); this file holds the markup and the rules it rests on.
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const bare = f => web(f).replace(/\/\*[\s\S]*?\*\//g, '');
const css = bare('frontier.css'), own = bare('people/leaders.css'), src = web('screens/wideholding.mjs');

test('a Japanese word of the wide village is not broken over two lines: every card has a class of the phrase rule', () => {
  const rule = own.split('\n').find(l => l.startsWith(':lang(ja) :is(.village-head'));
  assert.match(rule ?? '', /word-break: auto-phrase/);
  const held = ['village-head', 'village-read', 'vcard-folds'];
  for (const c of held) assert.ok(rule.includes(`.${c}`), c);
  const cards = [...src.matchAll(/<section\b[^>]*?class="([^"]*)"/g)].map(m => m[1].split(' '));
  assert.equal(cards.length, (src.match(/<section\b/g) ?? []).length);
  assert.ok(cards.length >= 10, `${cards.length} cards`);
  for (const c of cards) assert.ok(c.some(x => held.includes(x)), c.join(' '));
});

test('a picture stands beside its line, not alone above it', () => {
  assert.match(css, /\n\.ic \{ display: block/);
  assert.match(css, /\n\.read-state \{ display: grid; grid-template-columns: auto minmax\(0, 1fr\)/);
  assert.match(css, /\n\.wide-village \.wide-noexec \{ display: flex/);
  const lines = [...src.matchAll(/<p\b([^>]*)>\$\{icon\(/g)].map(m => /class="([^"]*)"/.exec(m[1])?.[1].split(' ') ?? []);
  assert.ok(lines.length >= 7, `${lines.length} lines`);
  for (const c of lines) assert.ok(c.includes('read-state') || c.includes('wide-noexec'), c.join(' '));
});

test("no style attribute: the page's CSP (style-src 'self') would drop it", () => {
  assert.doesNotMatch(src, /\sstyle="/);
});

test('the stores table scrolls in its own box, and a line says so', () => {
  assert.match(css, /\.wide-village \.wide-ledger-scroll \{[^}]*max-width: 100%[^}]*overflow-x: auto/);
  assert.match(src, /wide-ledger-hint">[\s\S]{0,80}?<div class="wide-ledger-scroll" tabindex="0" role="region" aria-label=/);
});

test('every key of the screen is a .btn or a wide pip, 44 px high on a phone', () => {
  const keys = [...src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, (src.match(/<button\b/g) ?? []).length);
  for (const k of keys) assert.match(k, /^(btn|plate-pip)\b/);
  assert.match(css, /--target: 44px/);
  assert.match(css, /\n\.btn \{[^}]*min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(css, /\n\.btn\.small \{[^}]*min-height: var\(--target\)/);
  assert.match(css, /\n\.fold > summary \{[^}]*min-height: var\(--target\)/);
});
