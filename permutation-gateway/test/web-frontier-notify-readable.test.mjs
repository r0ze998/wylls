// p3-notify-phone-readability (2026-12-25): the notices outside the page (hud/notify.mjs) are readable on a phone (390 px)
// and on a desktop: the card under "More" and what the module says there. The layout is measured in a browser by
// screens/notify-readable.screen.mjs (not run in CI); this file holds the markup, the rules and the words it rests on.
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/notify.mjs'), app = web('frontier/app.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const card = app.slice(app.indexOf('function notifyMarkup(FS)'), app.indexOf("document?.addEventListener?.('visibilitychange', front)"));
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
/** The declarations of every rule with exactly this selector (what stands in an @media is among them). */
const own = sel => { const d = rules.filter(([s]) => s === sel).map(([, x]) => x).join(' '); assert.ok(d, `no rule for ${sel}`); return d; };
/** The words of a source: the text of each L`…`, with its places as the dictionary writes them. */
const said = s => [...s.matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => { let n = 0; return m[1].replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`); });

test('each event is one row: its switch keeps its size, and its words wrap beside it', () => {
  assert.match(card, /<label class="choice"><input type="checkbox" data-act="notify-kind"/);
  assert.match(own('.choice'), /display: flex/);
  assert.match(own('.choice input'), /flex: none/);
  assert.match(own('fieldset'), /min-width: 0/);
  for (const [s, d] of rules) if (/\.choice\b(?!-)|\.notify-|fieldset/.test(s)) assert.doesNotMatch(d, /text-overflow|line-clamp|white-space: nowrap/, s);
});

test('the rows and the keys are 44 px on a phone', () => {
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(own('.choice'), /min-height: var\(--target\)/);
  assert.match(own('.btn'), /min-height: var\(--target\)/);
  assert.match(own('.btn.small'), /min-height: var\(--target\)/);
  const keys = [...card.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, 4);
  for (const k of keys) assert.match(k, /^btn( |$)/);
});

test('the words: English for every line, and never a wallet, a connection or signing up in either language', () => {
  const word = /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, en = ['en-frontier', 'en-frontier-play'].flatMap(f => web(`lang/${f}.mjs`).split('\n'));
  const lines = [...said(src), ...said(card)];
  assert.ok(said(src).length >= 25 && said(card).length >= 15, `${said(src).length} + ${said(card).length} lines read`);
  for (const s of lines) {
    assert.doesNotMatch(s, word);
    const at = en.filter(l => l.includes(`"${s}":`) || l.includes(`'${s}':`));
    assert.ok(at.length, `no English for: ${s}`);
    for (const l of at) assert.doesNotMatch(l.slice(l.indexOf(s) + s.length), word, s);
  }
});
