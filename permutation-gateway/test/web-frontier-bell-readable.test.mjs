// p3-bell-phone-readability (2026-12-25): the turn sheet (screens/bell.mjs) at 390 px and in the desktop drawer, under
// "More → details" and on the spectator's page. Measured in a browser by screens/bell-readable.screen.mjs (not run in
// CI): nothing cut, nothing over other words, no sideways scroll, every key 44 px high on a phone. This file holds the
// markup and the rules that make it so. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, ''), src = web('frontier/screens/bell.mjs');
/** Every rule of the sheet as [selector, declarations] (the innermost blocks: what stands in an @media is among them). */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
const own = sel => rules.filter(([s]) => s === sel).map(([, d]) => d).join(' ');

test("a turn's row wraps: its number, why it matters, its state; the sentence stands under it", () => {
  assert.match(src, /<li><div class="bell-row"><strong>[\s\S]{0,60}<\/strong><span class="bell-why">[\s\S]{0,160}<\/span>\$\{chip\(/);
  assert.match(src, /<p class="bell-what">[\s\S]{0,140}<span class="bell-until">/);
  assert.match(own('.bell-row'), /display: flex; flex-wrap: wrap/);
  assert.match(own('.bell-why'), /flex: 1 1 auto; min-width: 0/);
});

test('no rule cuts the sheet short; only the time to the next stage is kept whole, on a line of its own', () => {
  const on = rules.filter(([s]) => /\.(bells|bell-(row|why|what|until|sheet)|quota-line)(?![\w-])/.test(s));
  assert.ok(on.length >= 9, `${on.length} rules`);
  for (const [s, d] of on) {
    assert.doesNotMatch(d, /text-overflow|line-clamp|overflow(-[xy])?:\s*(hidden|clip)|max-height|position:\s*(absolute|fixed)/, s);
    if (s !== '.bell-until') assert.doesNotMatch(d, /nowrap/, s);
  }
  assert.match(own('.bell-until'), /white-space: nowrap[\s\S]*display: block/);
});

test('the keys, "?" and "How a turn works", are 44 px on a phone', () => {
  assert.match(src, /side: termButton\('bell'\)/); assert.match(src, /\$\{fold\('bell-how',/);
  assert.doesNotMatch(src, /<button|<a /, 'the sheet has no other key');
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(own('.term-q'), /width: 44px; height: 44px/);
  assert.match(own('.fold > summary'), /min-height: var\(--target\)/);
  for (const [s, d] of rules) if (/\.bell-sheet|\.bells/.test(s)) assert.doesNotMatch(d, /min-height|(?<![-\w])(width|height):/, `${s}: the keys keep the size of every other`);
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const texts = web('frontier/fi18n.mjs'), table = texts.slice(texts.indexOf('export const PIPELINE_TEXT'), texts.indexOf('export const SEASON_STATUS_TEXT'));
  const said = [...(src + table).matchAll(/\bLh?`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 25, `${said.length} lines read`);
  const en = ['en-frontier', 'en-frontier-play'].flatMap(f => web(`lang/${f}.mjs`).split('\n'));
  let english = 0;
  for (const s of said) {
    assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`));
    if (line) { english++; assert.doesNotMatch(line.slice(line.indexOf("':") + 2), /wallet|connect|sign.?up/i, key); }
  }
  assert.ok(english >= 20, `${english} English lines read`);
});
