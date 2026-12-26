// p3-forecast-phone-readability (2026-12-25): the march order's forecast (hud/forecast.mjs works it out, hud/marchcard.mjs
// and hud/proto.mjs draw it) at 390 px and in the desktop's corner sheet. Measured in a browser by
// screens/forecast-readable.screen.mjs (not run in CI): nothing cut, nothing over other words, no sideways scroll, every
// key 44 px high on a phone. This file holds the markup and the rules that make it so.
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = [web('frontier.css'), web('uplift.css'), web('proto-hand.css')].join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
const forecast = web('hud/forecast.mjs'), card = web('hud/marchcard.mjs'), proto = web('hud/proto.mjs');
/** Every rule of the sheets as [selector, declarations] (the innermost blocks: what stands in an @media is among them). */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
const own = sel => rules.filter(([s]) => s === sel).map(([, d]) => d).join(' ');
/** The source of one function or constant of `src`, to the next one at the start of a line. */
const part = (src, head) => { const at = src.indexOf(head); assert.ok(at >= 0, head); return src.slice(at, src.indexOf('\n}\n', at) + 2); };

test('the forecast itself draws nothing and says nothing: numbers and names of results only', () => {
  assert.doesNotMatch(forecast, /\bL`|html`|innerHTML|document\./);
});

test('every result a clash can end in has its words on the card', () => {
  // (people/battle.mjs FATES: what a clash gives. fi18n.mjs also names Routed, which is how a journey ends, not a clash)
  const named = /const FATE_SHORT = \{(.*)\};/.exec(card)[1], fates = /export const FATES = Object\.freeze\(\[([^\]]*)\]\)/.exec(web('people/battle.mjs'))[1];
  const clash = [...fates.matchAll(/'(\w+)'/g)].map(m => m[1]).sort();
  assert.equal(clash.length, 5);
  assert.deepEqual([...named.matchAll(/(\w+): \(/g)].map(m => m[1]).sort(), clash);
});

test('no rule cuts the forecast\'s words short or keeps them on one line', () => {
  // (`.state-tag`, 「予測」, is one short label and stays whole; the outlook's frame hides only what lies outside its round corners)
  const on = rules.filter(([s]) => s.split(',').some(x => /\.(mo-(cell|k|v|n|fc)|mcc-(head|row|cap|stance|left|fate|same|note)|mc-(fc|fc-unread|fates|fate-\w+|odds|odds-head|proto|proto-fc|compare))( (li|span|small|b|p|strong))?$/.test(x.trim())));
  assert.ok(on.length >= 15, `the forecast's rules are there (${on.length})`);
  for (const [s, d] of on) assert.doesNotMatch(d, /text-overflow|line-clamp|white-space:\s*nowrap|overflow(-[xy])?:\s*(hidden|clip)|(?<![-\w])height:|max-height|position:\s*(absolute|fixed)/, s);
  assert.match(own('.mc-outlook'), /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.doesNotMatch(own('.mc-outlook'), /height/, 'the outlook grows with its words');
});

test('the keys: a stance\'s row and "work it out again" are real buttons, 44 px high on a phone', () => {
  const rows = part(card, 'export function stanceCompare('), look = part(card, 'export function outlook(');
  assert.match(rows, /<button type="button" class="mcc-row" role="radio" aria-checked=/);
  assert.match(look, /<button type="button" class="btn small" data-act="forecast-retry">/);
  assert.ok(Number(/min-height: (\d+)px/.exec(own('.mcc-row'))?.[1]) >= 44);
  assert.match(css, /--target: 44px/);
  assert.match(own('.btn'), /min-height: var\(--target\)/);
});

test('the forecast asks for nothing outside the game', () => {
  const src = [part(card, 'const FATE_SHORT'), part(card, 'export function renderForecast('), part(card, 'export function outlook('), part(card, 'export function stanceCompare('), part(proto, 'export function forecastLine(')].join('\n');
  const words = [...src.matchAll(/L`([^`]*)`/g)].map(m => m[1]);
  assert.ok(words.length >= 30, String(words.length));
  for (const w of words) assert.doesNotMatch(w, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
});
