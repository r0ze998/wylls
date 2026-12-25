// p3-status-phone-readability (2026-12-25): the order's own status card (hud/status.mjs) is readable on a phone (390 px) and
// on a desktop. The layout is measured in a browser by screens/status-readable.screen.mjs (not run in CI); this file holds the
// markup and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/status.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
/** The part of renderStatus that draws this state. */
const part = (from, to) => { const a = src.indexOf(from, src.indexOf('export function renderStatus(')), b = src.indexOf(to, a); assert.ok(a > 0 && b > a, `${from} … ${to}`); return src.slice(a, b); };
const refused = part("if (st.state === 'refused')", "if (st.state === 'unconfirmed')"), unconfirmed = part("if (st.state === 'unconfirmed')", "if (st.state === 'loss')");
const order = (s, ...marks) => { const at = marks.map(m => { const i = s.indexOf(m); assert.ok(i >= 0, `${m} is there`); return i; }); assert.deepEqual(at, [...at].sort((a, b) => a - b), marks.join(' < ')); };

test('a Japanese word is not broken over two lines, in any state of the card', () => {
  const texts = [...part('if (!st)', '\n}\n').matchAll(/<span class="(toast-text[^"]*)">/g)].map(m => m[1]);
  assert.equal(texts.length, 4);
  for (const c of texts) assert.match(c, /^toast-text village-read( addr)?$/);
  const line = web('frontier/people/leaders.css').split('\n').find(l => l.startsWith(':lang(ja)') && l.includes('.village-read'));
  assert.match(line ?? '', /word-break: auto-phrase/);
});

test('a sent order whose outcome is not known: the signature at its end may break anywhere', () => {
  assert.match(unconfirmed, /<span class="toast-text village-read addr">/);
  assert.match(css, /code, \.addr \{[^}]*overflow-wrap: anywhere/);
});

test('on a phone the keys stand above the words, where the half-open sheet does not cover them; two are not on the title row', () => {
  assert.match(src, /export function renderStatus\(st, \{ phone = !!globalThis\.matchMedia\?\.\('\(max-width: 759px\)'\)\.matches \} = \{\}\)/);
  assert.match(refused, /row = phone && st\.agentLink;/);
  order(refused, 'class="toast-kind"', '${row ? html`<span class="tx-why">${acts}</span>` : \'\'}', '${st.what}', '${st.text}', 'class="toast-x"', "${row ? '' : acts}");
  order(unconfirmed, "${phone ? acts : ''}${st.text}", 'class="toast-x"', "${phone ? '' : acts}");
  // the rule that puts a single key on the title row, and the one that gives `tx-why` the card's whole width
  assert.match(css, /\.tx-refused \.toast-acts \{ grid-column: 3; grid-row: 1;/);
  assert.match(css, /\.tx-refused \.tx-what, \.tx-refused \.tx-why \{ grid-column: 1 \/ -1; \}/);
});

test('a phone narrower than 360 px: the title, one word in Japanese, has the place of the mark before it as well, and ends before the retry key', () => {
  const narrow = css.split('\n@media ').filter(b => b.startsWith('(max-width: 359px)')).join('\n');
  assert.match(narrow, /\.tx-refused \.toast-icon \{ display: none; \}/);
  assert.match(narrow, /\.tx-refused \.toast-kind \{ grid-column: 1 \/ 3; \}/);
});

test('the keys are 44 px on a phone', () => {
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(css, /\.plate \.btn, \.toast \.btn \{ min-height: var\(--target\); \}/);
  assert.match(css, /\.toast-x \{ width: var\(--target\); height: var\(--target\)/);
});

test('its own words never speak of a wallet, a connection or signing up', () => {
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{[^}]*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 25, `${said.length} lines read`);
  for (const s of said) assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
});
