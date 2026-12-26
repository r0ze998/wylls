// p3-waitpanel-phone-readability (2026-12-25): "While you wait" (hud/waitpanel.mjs) is readable on a phone (390 px) and in
// the desktop's left column. The layout is measured in a browser by screens/waitpanel-readable.screen.mjs (not run in CI);
// this file holds the markup and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/waitpanel.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
/** The first rule with exactly this selector, a line of its own. */
const rule = sel => { const l = css.split('\n').map(x => x.trim()).find(x => x.startsWith(`${sel} {`)); assert.ok(l, `no rule for ${sel}`); return l; };

test('a Japanese word of the panel is not broken over two lines', () => {
  const roots = [...src.matchAll(/<section class="([^"$]*)/g)].map(m => m[1]);
  assert.deepEqual(roots, ['waitp village-read', 'waitp village-read']);
  const line = web('frontier/people/leaders.css').split('\n').find(l => l.startsWith(':lang(ja)') && l.includes('.village-read'));
  assert.match(line ?? '', /word-break: auto-phrase/);
  assert.match(web('frontier/index.html'), /<link rel="stylesheet" href="people\/leaders\.css">/);
});

test('every key of the panel is 44 px high on a phone', () => {
  assert.match(css, /:root \{[^}]*--target: 44px/);
  const keys = [...src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, (src.match(/<button\b/g) ?? []).length);
  assert.deepEqual([...new Set(keys)].sort(), ['btn small primary', 'btn small waitp-do-b waitp-go', 'waitp-go', 'waitp-tab']);
  for (const k of ['waitp-tab', 'waitp-go']) assert.match(rule(`#panel-body > .waitp .${k}`), /min-height: var\(--target\)/);
  assert.match(css, /^\.btn\.small \{ min-height: var\(--target\)/m);
});

test("an outlook line's press is as wide as its words, not as the panel", () => {
  // `waitp-go` is 100 % wide: each press has a box of its own to be 100 % of, in a row that wraps
  assert.match(src, /<span><button type="button" class="btn small waitp-do-b waitp-go"[^\n]*<\/button><\/span>`\)\}<\/span>`/);
  assert.match(rule('.waitp-do'), /display: flex; flex-wrap: wrap/);
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const word = /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, en = web('lang/en-frontier-play.mjs').split('\n');
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 40, `${said.length} lines read`);
  let english = 0;
  for (const s of said) {
    assert.doesNotMatch(s, word);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.map(l => l.trim()).find(l => l.startsWith(`'${key}':`) || l.startsWith(`"${key}":`));
    if (line) { english++; assert.doesNotMatch(line.slice(key.length + 3), word); }
  }
  assert.ok(english >= 20, `${english} English lines read`);
});
