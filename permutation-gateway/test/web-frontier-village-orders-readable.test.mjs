// p3-village-orders-phone-readability (2026-12-25): the village's order notices (screens/villageorders.mjs) at 390 px and in
// the desktop drawer. Measured in a browser by screens/village-orders-readable.screen.mjs (not run in CI): nothing cut,
// nothing over other words, no sideways scroll, the re-read key 44 px high on a phone. This file holds the markup and the
// rules that make it so. Keyless: it reads two source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = web('frontier.css').replace(/\/\*[\s\S]*?\*\//g, ''), vo = web('screens/villageorders.mjs');
const view = vo.slice(vo.indexOf('export function renderVillageOrders('));
/** Every rule of the sheet as [selector, declarations] (the innermost blocks: what stands in an @media is among them). */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
const own = sel => rules.filter(([s]) => s === sel).map(([, d]) => d).join(' ');

test('each outcome is one notice: an icon, then all its words in one span that wraps', () => {
  const lines = view.match(/<p class="notice[^\n]*<\/p>/g) ?? [];
  assert.deepEqual(lines.map(l => /class="notice (?:error )?vo vo-(\w+)"/.exec(l)?.[1]), ['notsent', 'failed', 'held', 'waiting', 'unknown']);
  for (const l of lines) assert.match(l, /data-order="\$\{x\.cls\}">\$\{icon\('(flag|hourglass)'\)\}<span>.*<\/span><\/p>$/, 'nothing outside the span');
  assert.match(view, /<div class="village-orders" role="status"/);
});

test('no rule cuts a notice short or keeps it on one line', () => {
  const on = rules.filter(([s]) => /\.notice(?![-\w])|\.village-orders|\.vo(?![\w])|\.vo-/.test(s) && !/\.nation-confirm|\.doc-foot/.test(s));
  assert.ok(on.length >= 3, 'the notice\'s rules are there');
  for (const [s, d] of on) assert.doesNotMatch(d, /text-overflow|line-clamp|nowrap|overflow(-[xy])?:\s*(hidden|clip)|(?<!min-)(?<![-\w])height:|max-height|position:\s*(absolute|fixed)/, s);
  assert.match(css, /overflow-wrap: break-word/, 'a long unbroken word wraps instead of running out');
});

test('the re-read key: a real button of the small size, 44 px high on a phone', () => {
  assert.match(view, /<div class="actions"><button type="button" class="btn small" data-act="\$\{again\.act\}">/);
  assert.match(own('.btn.small'), /min-height: var\(--target\)/);
  assert.match(css, /--target: 44px/);
  assert.match(own('.actions'), /flex-wrap: wrap/);
  for (const [s, d] of rules) if (/\.village-orders/.test(s)) assert.doesNotMatch(d, /min-height/, `${s}: the key keeps the size of every small key`);
});
