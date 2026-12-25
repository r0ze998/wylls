// p3-march-phone-readability (2026-12-25): the march screen (screens/march.mjs `render`, the order in progress in the
// Marches drawer; hud/marchcard.mjs, the order itself) at 390 px and in the desktop's corner sheet. Measured in a browser by
// screens/march-readable.screen.mjs (not run in CI): nothing cut, nothing over other words, no sideways scroll, every key
// 44 px high on a phone. This file holds the markup and the rules that make it so.
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = [web('frontier.css'), web('uplift.css')].join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
const march = web('screens/march.mjs'), card = web('hud/marchcard.mjs');
/** Every rule of the sheets as [selector, declarations] (the innermost blocks: what stands in an @media is among them). */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
const own = sel => rules.filter(([s]) => s === sel).map(([, d]) => d).join(' ');

test('the order in progress: its host in the title, then two real buttons in a row that wraps', () => {
  const view = march.slice(march.indexOf('export function render('));
  assert.match(view, /<section class="vcard draft-card" aria-labelledby="march-title"><h3 id="march-title">/);
  const keys = view.match(/<button [^>]*>/g) ?? [];
  assert.deepEqual(keys.map(k => /data-act="([\w-]+)"/.exec(k)[1]), ['sel-open', 'compose-close']);
  for (const k of keys) assert.match(k, /^<button type="button" class="btn (primary|quiet)" /);
  assert.match(view, /<div class="actions"><button/);
  assert.match(own('.actions'), /flex-wrap: wrap/);
});

test('no rule cuts the order\'s words short or keeps them on one line', () => {
  // (`.os-part`, "Turn 44" in the summary line, is one short word group: the line itself wraps between the groups)
  const on = rules.filter(([s]) => s.split(',').some(x => /(^|\s)\.(draft-card( h3)?|order-titles|order-head|mc-(dest|dest-name|route|sealed|when|rest|moved|odds|odds-head|hint)|order-sum|os-main|os-dest|order-irrev|order-taken|pick-line|march-now|march-secret|march-to)$/.test(x.trim())));
  assert.ok(on.length >= 15, 'the order\'s rules are there');
  for (const [s, d] of on) assert.doesNotMatch(d, /text-overflow|line-clamp|nowrap|overflow(-[xy])?:\s*(hidden|clip)|(?<![-\w])height:|max-height|position:\s*(absolute|fixed)/, s);
  assert.match(css, /overflow-wrap: break-word/, 'a long unbroken word wraps instead of running out');
  assert.match(own('.order-sum'), /flex-wrap: wrap/);
});

test('the keys: 44 px high on a phone; the seal stays in the foot while the order\'s body scrolls', () => {
  assert.match(css, /--target: 44px/);
  assert.match(own('.btn'), /min-height: var\(--target\)/);
  assert.match(own('.order-sum'), /min-height: var\(--target\)/);
  assert.match(own('.btn.primary.seal-btn'), /min-height: 46px/);
  assert.match(own('.order-body'), /overflow: auto/);
  assert.match(card, /<footer class="order-foot">\$\{sum\}<div class="actions order-acts">\$\{acts\}<\/div><\/footer>/);
  assert.match(own('.panel:has(#panel-body > .order) .order-foot > .order-acts'), /position: sticky/);
});

test('the march screen asks for nothing outside the game', () => {
  const words = [...march.matchAll(/L`([^`]*)`/g)].map(m => m[1]);
  assert.ok(words.length >= 15);
  for (const w of words) assert.doesNotMatch(w, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
});
