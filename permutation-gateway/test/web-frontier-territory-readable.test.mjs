// p3-territory-phone-readability (2026-12-25): the territory screen (screens/territory.mjs) at 390 px and in the desktop's
// corner sheet. Measured in a browser by screens/territory-readable.screen.mjs (not run in CI): nothing cut, nothing over
// other words, no sideways scroll, every key 44 px high on a phone. This file holds the markup and the rules that make it so.
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = ['frontier.css', 'uplift.css', 'conquest-hand.css'].map(web).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
const view = web('screens/territory.mjs');
/** Every rule of the sheets as [selector, declarations] (the innermost blocks: what stands in an @media is among them). */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
const own = sel => rules.filter(([s]) => s === sel).map(([, d]) => d).join(' ');

test('the screen: a title that names the section, the count, then two real buttons in a row that wraps', () => {
  assert.match(view, /<section class="vcard territory-panel" aria-labelledby="territory-title">\s*\$\{cardHead\(\{ id: 'territory-title'/);
  assert.match(view, /<p class="territory-count">/);
  const keys = view.match(/<button [^>]*>/g) ?? [];
  assert.deepEqual(keys.map(k => /data-act="tab" data-tab="(\w+)"/.exec(k)?.[1]), ['holding', 'hosts']);
  for (const k of keys) assert.match(k, /^<button class="btn( primary)?" type="button" /);
  assert.match(view, /<div class="actions"><button/);
  assert.match(own('.actions'), /flex-wrap: wrap/);
});

test('no rule cuts the screen\'s words short or keeps them on one line', () => {
  const on = rules.filter(([s]) => s.split(',').some(x => /(^|\s)(\.territory-(panel|count)|\.c-head( h3)?|\.c-titles|\.vcard|\.actions)$/.test(x.trim())));
  assert.ok(on.some(([s]) => s === '.territory-count') && on.some(([s]) => s === '.c-head h3'), 'the screen\'s rules are there');
  // (a report's foot has its own `.actions` row on one line)
  for (const [s, d] of on) if (!s.includes('.doc-foot')) assert.doesNotMatch(d, /text-overflow|line-clamp|nowrap|overflow(-[xy])?:\s*(hidden|clip)|(?<![-\w])height:|max-height|position:\s*(absolute|fixed)/, s);
  assert.match(css, /overflow-wrap: break-word/, 'a long unbroken word wraps instead of running out');
});

test('the keys are 44 px high on a phone', () => {
  assert.match(css, /--target: 44px/);
  assert.match(own('.btn'), /min-height: var\(--target\)/);
});

test('the territory screen asks for nothing outside the game', () => {
  const words = [...view.matchAll(/L`((?:[^`$]|\$\{[^}]*\})*)`/g)].map(m => m[1]);
  assert.equal(words.length, 6);
  for (const w of words) assert.doesNotMatch(w, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
});
