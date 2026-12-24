// p3-hall-phone-readability (2026-12-25): the Hall of Records can be read on a phone (390 px) and on the desktop, and
// stays so. The layout and the contrast are measured by screens/hall-readable.screen.mjs (a browser); this file holds the
// rules and the markup they rest on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = web('hall/hall.css').replace(/\/\*[\s\S]*?\*\//g, ''), page = web('hall/hall.mjs'), html = web('hall.html');
const token = name => { const m = new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(css); assert.ok(m, `--${name}`); return [1, 3, 5].map(i => parseInt(m[1].slice(i, i + 2), 16)); };
const lum = c => { const [r, g, b] = c.map(v => v / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const mix = (a, b, o) => a.map((v, i) => v * o + b[i] * (1 - o));

test('the words stand out from their ground, on the dimmed preview card too', () => {
  for (const ink of ['ink', 'mute', 'a', 'bad']) for (const on of ['bg', 'panel']) assert.ok(contrast(token(ink), token(on)) >= 4.5, `${ink} on ${on}`);
  for (const t of ['a', 'b', 'c']) assert.ok(contrast(token('bg'), token(t)) >= 4.5, `tier ${t}`);
  const o = Number(/\.hall-card\.tier-C \{ opacity: ([.\d]+); \}/.exec(css)?.[1]), bg = token('bg');
  assert.ok(o > 0 && contrast(mix(bg, bg, o), mix(token('c'), bg, o)) >= 4.5, 'the C badge');
  assert.ok(contrast(mix(token('mute'), bg, o), mix(token('panel'), bg, o)) >= 4.5, 'its small words');
  assert.match(css, /\.hall-card\.tier-C:has\(\.is-bad\) \{ opacity: 1; \}/, 'an edited card is not dimmed');
});

test('lines break between Japanese phrases, and a long name breaks inside its card', () => {
  assert.match(css, /\.hall:lang\(ja\) \{ word-break: auto-phrase; \}/);
  assert.match(css, /\.hall \{ overflow-wrap: anywhere; \}/);
  assert.doesNotMatch(css, /break-all/);
  assert.match(css, /\.hall-flag \{ display: inline-block; \}/);
  assert.ok(page.includes("el(doc, 'span', 'hall-flag', T.flagged)"));
  assert.ok(page.indexOf('document.documentElement.lang = lang;') > 0 && page.indexOf('document.documentElement.lang = lang;') < page.indexOf('await Promise.all'), 'the language is set before the files are read');
});

test('the leaderboard shows that it scrolls, and keeps the General\'s name in sight', () => {
  assert.match(css, /\.hall-table-wrap \{ overflow-x: auto; background: [^;]*\blocal, [^;]*\bscroll; \}/);
  const [r, g, b, o] = /rgba\(([\d.,]+)\), transparent\) right \/ 22px/.exec(css)[1].split(',').map(Number);
  assert.ok(contrast(token('mute'), mix([r, g, b], token('bg'), o)) >= 4.5, 'the words can be read on the light edge');
  assert.match(css, /\.hall-board :is\(th, td\):nth-child\(2\) \{ position: sticky; left: 0; background: var\(--bg\); \}/);
  assert.match(page, /\[\[T\.rank, 1\], \[T\.general\],/, 'the name is the second column');
});

test('every key of the page is a finger\'s size on a phone', () => {
  const touch = /@media \(max-width: 520px\), \(pointer: coarse\) \{ (.*) \}/.exec(css)?.[1] ?? '';
  assert.match(touch, /\.hall-back, \.hall-lang a, \.hall-try \{ min-width: 44px; min-height: 44px; \}/);
  assert.match(touch, /\.hall-steps summary \{ padding: 11px 0; \}/);
  // no other key: the two links, the button and the fold
  assert.equal([...html.matchAll(/<(?:a|button|input|select|summary)\b/g)].length, 2);
  assert.deepEqual([...page.matchAll(/el\(doc, '(a|button|input|select|summary)'/g)].map(m => m[1]).sort(), ['a', 'summary']);
});
