// p3-provstrip-phone-readability (2026-12-25): "Provinces held" and the season-end card (hud/provstrip.mjs) are readable.
// The layout is measured in a browser by screens/provstrip-readable.screen.mjs (not run in CI), the strip's markup is tried
// by web-frontier-conquest-hand.test.mjs; this file holds what both rest on. Key-free: it reads source files as text and
// imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/provstrip.mjs'), code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('long counts: only the "You" tag and the chevron give way to the turn dial', () => {
  assert.match(code, /const longCounts = m => m\.rows\.reduce\(\(a, r\) => a \+ String\(r\.provinces\)\.length, 0\) > 12;/);
  const strip = code.slice(code.indexOf('export function renderStrip'), code.indexOf('export function changedCounts'));
  assert.match(strip, /r\.mine && !long \? html`<span class="ps-you">/);
  assert.match(strip, /long \? '' : html`<span class="ps-go"/);
  assert.equal(strip.match(/\blong\b/g).length, 3, 'nothing else hangs on it');
});

test('no Japanese word of the season-end card is broken over two lines: it has the class whose rule keeps them whole', () => {
  assert.match(code, /<section class="se-card village-read\$\{/);
  assert.match(web('frontier/people/leaders.css'), /:lang\(ja\) :is\([^)]*\.village-read\b[^)]*\) \{ word-break: auto-phrase; \}/);
  for (const page of ['index.html', 'spectate.html']) assert.match(web(`frontier/${page}`), /href="people\/leaders\.css"/, page);
});

test('no line speaks of a wallet, a connection or signing up, in either language', () => {
  const word = /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, said = [...code.matchAll(/[^\w]L`([^`]*)`/g)].map(m => m[1]).filter(s => /[^\x00-\x7f]/.test(s));
  assert.ok(said.length >= 12, `${said.length} lines read`);
  const en = ['en-frontier', 'en-frontier-play', 'en-core'].map(f => web(`lang/${f}.mjs`)).join('\n');
  for (const s of said) {
    assert.doesNotMatch(s, word);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), at = [`'${key}': `, `"${key}": `].map(k => en.indexOf(k)).find(i => i >= 0);
    assert.notEqual(at, undefined, `no English for: ${key}`);
    assert.doesNotMatch(en.slice(at + key.length + 4).match(/^(['"])(?:\\.|(?!\1).)*\1/)[0], word, key);
  }
});
