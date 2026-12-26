// p3-marchcard-phone-readability (2026-12-25): the sealed march order card (hud/marchcard.mjs) is readable on a phone
// (390 px) and in the desktop's corner sheet. The layout is measured in a browser by screens/marchcard-readable.screen.mjs
// (not run in CI); this file holds the markup and the rules it rests on.
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const bare = f => web(`frontier/${f}`).replace(/\/\*[\s\S]*?\*\//g, '');
const card = web('frontier/hud/marchcard.mjs'), css = bare('frontier.css');

test('a Japanese word of the order is not broken over two lines, with a destination or without', () => {
  const orders = [...card.matchAll(/<section class="([^"]*)"/g)].map(m => m[1].split(' '));
  assert.equal(orders.length, 2);
  for (const o of orders) { assert.ok(o.includes('order')); assert.ok(o.includes('village-read'), o.join(' ')); }
  const rules = bare('people/leaders.css').split('\n').filter(l => /\.village-read\b/.test(l));
  assert.equal(rules.length, 1, 'the one rule the class is borrowed for');
  assert.match(rules[0], /^:lang\(ja\) :is\([^)]*\.village-read\b[^)]*\) \{ word-break: auto-phrase; \}/);
});

test('the nation\'s tag on its drilled stance fits a quarter of the sheet in English: its figure on a second line', () => {
  // (the tag never wraps by itself, so a long one has to be broken by the markup)
  assert.match(css, /\n\.pick-drill \{[^}]*white-space: nowrap/);
  assert.match(css, /\.picks-4 \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}/);
  const en = /["'`]教義 \{0\}%["'`]: ?(["'`])(.*?)\1/.exec(web('lang/en-frontier-play.mjs'))?.[2];
  const of = /t\.length > (\d+) \? t\.split\((\/.*?\/)\)\.map\(\(x, j\) => html`\$\{j \? raw\('<br>'\) : ''\}\$\{x\}`\)/.exec(card);
  assert.ok(of, 'the tag is broken before its figure');
  const cut = t => (t.length > Number(of[1]) ? t.split(new RegExp(of[2].slice(1, -1))) : [t]);
  assert.ok(en, 'the tag in English');
  assert.deepEqual(cut(en.replace('{0}', '+10')), ['Doctrine', '+10%']);
  assert.deepEqual(cut('教義 +10%'), ['教義 +10%'], 'the Japanese tag fits on one line');
});

test('the main key and the way out stay in sight under a long foot', () => {
  assert.match(css, /\.panel:has\(#panel-body > \.order\) \.order-foot > \.order-acts \{ position: sticky; bottom: -6px/);
  assert.match(css, /\.panel:has\(#panel-body > \.order\) \.order-foot \{[^}]*overflow: auto/);
  assert.match(css, /\.btn\.primary\.seal-btn \{[^}]*min-height: 46px/);
});
