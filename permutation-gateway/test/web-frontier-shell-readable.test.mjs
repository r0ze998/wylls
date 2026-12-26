// p3-shell-phone-readability (2026-12-25): the play shell (screens/shell.mjs) at 390 px and 1440 px. Measured in a browser
// by screens/shell-readable.screen.mjs (not run in CI): nothing cut, nothing over other words, every phone key 44 px. This
// file holds the markup and the rules that make it so. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, ''), src = web('frontier/screens/shell.mjs');
/** Every rule as [selector, declarations]; the bodies of every phone block (`max-width: 759px`), one after the other. */
const rulesOf = text => [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
const phoneText = [...css.matchAll(/@media \(max-width: 759px\) \{((?:[^{}]|\{[^{}]*\})*)\}/g)].map(m => m[1]).join('\n');
const own = (rules, sel) => rules.filter(([s]) => s === sel).map(([, d]) => d).join(' ');
const all = rulesOf(css), phone = rulesOf(phoneText);
const px = name => Number(new RegExp(`:root \\{[^}]*--${name}: (\\d+)px`).exec(css)[1]);

test('a dock key is an icon over its word, and the word is always in the markup', () => {
  assert.match(src, /<button type="button" class="tab" data-act="tab"[^`]*\$\{icon\(t\.icon\)\}<span class="tab-label">\$\{t\.label\}<\/span><\/button>/);
  assert.match(src, /aria-current="page"/);
});

test('on a phone the dock is a bar of equal keys, each at least 44 px high, and six of them are wide enough', () => {
  assert.ok(px('target') >= 44); assert.ok(px('tabs') >= 44);
  assert.match(own(phone, '.tab'), /flex: 1 1 0; min-width: 0; height: var\(--tabs\)/);
  assert.match(own(phone, '.tabs'), /left: 0; right: 0; bottom: 0;[^}]*gap: 0; padding: 0 0 env\(safe-area-inset-bottom\)/);
  assert.ok(390 / 6 >= 44);
});

test('an English dock label may take two short lines on a phone and is never cut', () => {
  const d = own(phone, 'html[lang="en"] .tab-label');
  assert.match(d, /white-space: normal/); assert.match(d, /overflow-wrap: normal/); assert.ok(px('t0') >= 11);
  for (const [s, x] of phone) if (/\.tab(-label)?(?![\w-])/.test(s)) assert.doesNotMatch(x, /text-overflow|line-clamp|overflow: hidden/, s);
});

test("the dock's words stand out from its metal (4.5 : 1)", () => {
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)), lum = h => { const [r, g, b] = hex(h); return .2126 * r + .7152 * g + .0722 * b; };
  const ink = name => new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(css)[1];
  assert.match(own(all, '.tab'), /color: var\(--hud-ink-2\)/); assert.match(own(all, '.tab[aria-current="page"]'), /color: var\(--brass-hi\)/);
  const grounds = [/--plate-bg: linear-gradient\(180deg, (#[0-9a-f]{6}), (#[0-9a-f]{6})\)/.exec(css), /background: linear-gradient\(180deg, (#[0-9a-f]{6}), (#[0-9a-f]{6})\)/.exec(own(phone, '.tabs'))].flatMap(m => m.slice(1));
  assert.equal(grounds.length, 4);
  for (const c of [ink('hud-ink-2'), ink('brass-hi')]) for (const g of grounds) assert.ok((lum(c) + .05) / (lum(g) + .05) >= 4.5, `${c} on ${g}`);
});

test("the sheet's handle is a key of 44 px over the whole width, named in words", () => {
  const d = own(phone, '.sheet-handle');
  assert.match(d, /width: 100%; min-height: var\(--target\); height: var\(--target\)/);
  assert.match(src, /handle\.setAttribute\('aria-label', sheetLabel\(s\)\)/); assert.match(src, /setAttribute\('aria-expanded'/);
});

test("on a phone the nation's name is kept for a screen reader and shown before a village; the count is not in the strip", () => {
  assert.match(own(phone, '.crest-chip .chip-text'), /position: absolute; width: 1px/);
  assert.match(own(phone, '.crest-chip:has(~ .res-strip[hidden]) .chip-text'), /position: static; width: auto/);
  assert.match(own(phone, '#quota-chip'), /display: none !important/);
  assert.match(own(all, '.quota'), /flex: none;[^}]*white-space: nowrap/);
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const said = [...src.matchAll(/\bLh?`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 20, `${said.length} lines read`);
  const en = ['en-frontier', 'en-frontier-play'].flatMap(f => web(`lang/${f}.mjs`).split('\n'));
  let english = 0;
  for (const s of said) {
    assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`));
    if (line) { english++; assert.doesNotMatch(line.slice(line.indexOf(`'${key}':`) + key.length + 3).split(/',\s*'/)[0], /wallet|connect|sign.?up/i, key); }
  }
  assert.ok(english >= 15, `${english} English lines read`);
});
