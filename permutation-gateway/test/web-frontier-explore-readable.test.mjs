// p3-explore-phone-readability (2026-12-25): the exploration card is readable on a phone (390 px) and on the desktop, and
// stays so. The layout itself is measured by screens/explore-readable.screen.mjs (a browser); this file holds the markup
// and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, ''), src = web('frontier/screens/explore.mjs');
const card = src.slice(src.indexOf('export function render(FS)')), en = web('lang/en-frontier-hand.mjs');
/** The declarations of the first rule with exactly this selector. */
const rule = sel => { const l = css.split('\n').find(x => x.startsWith(`${sel} {`)); assert.ok(l, `no rule for ${sel}`); return l; };

test('every key of the card is a .btn, 44 px high on a phone', () => {
  const keys = [...card.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, (card.match(/<button\b/g) ?? []).length);
  assert.equal(keys.length, 4, 'collect, check, see the other village, send');
  for (const k of keys) assert.match(k, /^btn\b/);
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(rule('.btn'), /min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(rule('.btn.small'), /min-height: var\(--target\)/);
});

test('a row of keys and words wraps; a key is never wider than its row', () => {
  assert.match(rule('.actions'), /display: flex; flex-wrap: wrap/);
  assert.match(rule('.btn'), /flex-wrap: wrap/);
  assert.match(rule('.list .btn'), /max-width: 100%/);
  assert.match(rule('.list > li'), /min-width: 0/);
  assert.match(card, /class="actions"><button type="button" class="btn\$\{[^}]*\}" data-act="settle-explore"/);
  assert.match(card, /class="explore-others">[\s\S]*<ul class="list">/);
});

test('no rule holds the card to one line or to a height, and it sets no style of its own', () => {
  assert.doesNotMatch(card, /\bstyle=/);
  for (const f of ['frontier/frontier.css', 'frontier/proto-hand.css', 'frontier/conquest-hand.css', 'frontier/uplift.css']) {
    const all = web(f).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, sel, body] of all.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.explore-others|explore-title/.test(sel) || sel.split(',').some(x => /^\s*(\.vcard( > )?( ?p)?|\.wait-row( p)?|\.foot-note|\.notice(\.error)?|\.muted|\.actions)\s*$/.test(x))) assert.doesNotMatch(body, /nowrap|line-clamp|max-height|text-overflow|overflow(-[xy])?: *(hidden|clip)/, `${f}: ${sel.trim()}`);
  }
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const said = [...card.matchAll(/\bLh?`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 15, `${said.length} lines read`);
  for (const s of said) {
    assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.split('\n').find(l => l.includes(`'${key}':`));
    if (line) assert.doesNotMatch(line.slice(line.indexOf("':") + 2), /wallet|connect|sign.?up/i);
  }
});
