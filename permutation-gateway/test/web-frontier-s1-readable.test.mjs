// p3-s1-phone-readability (2026-12-25): what S1 adds to the village and to a chosen tile (screens/s1.mjs) is readable on a
// phone (390 px) and in the desktop's corner sheet. The layout is measured in a browser by screens/s1-readable.screen.mjs
// (not run in CI); this file holds the markup and the rules it rests on. Keyless: it reads source files as text and
// imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const bare = f => web(f).replace(/\/\*[\s\S]*?\*\//g, '');
const src = web('screens/s1.mjs'), css = bare('frontier.css');

test('a Japanese word of either part is not broken over two lines', () => {
  const rule = bare('people/leaders.css').split('\n').find(l => l.startsWith(':lang(ja)') && l.includes('.village-read'));
  assert.match(rule ?? '', /word-break: auto-phrase/);
  assert.ok(rule.includes('.vcard-folds'));
  assert.match(src, /return html`<div class="s1-tile village-read">/);
  assert.match(src, /<section class="vcard vcard-folds s1-card" id="hp-trade"/);
});

test('the field of a caravan\'s start names the place alone; what each start holds is a list under it', () => {
  const form = src.slice(src.indexOf('data-form="s1-caravan"'), src.indexOf('data-form="s1-fort"'));
  const field = form.slice(form.indexOf('<select name="src"'), form.indexOf('</select>'));
  assert.match(field, />\$\{placeWord\(s\)\}<\/option>/, 'a closed list shows one line: a longer choice is cut there');
  assert.match(field, /data-have="/, 'the amounts still follow the chosen start (app.mjs capCaravanAmounts)');
  const list = form.indexOf('<ul class="list s1-src-stores">');
  assert.ok(list > form.indexOf('<select name="src"') && list < form.indexOf('<select name="dst"'));
  assert.ok(list < form.indexOf('出発地ごとの在庫は上の一覧のとおり'), 'the note speaks of a list above it');
  assert.match(form.slice(list, form.indexOf('</ul>', list)), /m\.sources\.map[\s\S]*errorText\('CapturePending'\) : haveText\(s\)/);
  assert.match(src, /const haveText = [^\n]*costLine\(haveOf6\(s\)\)/, 'a good and its amount stay together');
  assert.match(src, /const costLine = [^\n]*class="nowrap"/);
});

test('every key is 44 px high on a phone, and a reason stands on its own line', () => {
  for (const [, c] of src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)) assert.match(c, /^btn\b/);
  assert.match(css, /--target: 44px/);
  assert.match(css, /\n\.btn\.small \{[^}]*min-height: var\(--target\)/);
  assert.match(css, /\n\.fold > summary \{[^}]*min-height: var\(--target\)/);
  assert.match(css, /\n\.s1-offers \.s1-offer \.blocked \{ flex-basis: 100%/);
});
