// p3-dialcard-phone-readability (2026-12-25): the turn dial's card (hud/dialcard.mjs) is readable on a phone (390 px) and on
// a desktop. The layout is measured in a browser by screens/dialcard-readable.screen.mjs (not run in CI); this file holds the
// markup and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/dialcard.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const card = src.slice(src.indexOf('export function renderDialCard('));

test('a Japanese word is not broken over two lines: the whole card, this turn\'s list with it, keeps words together', () => {
  assert.match(card, /return html`<div class="village-read"><p class="dial-pop-now">[\s\S]*\$\{running && list \? list : [\s\S]*data-act="dial-close">\$\{L`閉じる`\}<\/button><\/p><\/div>`;\n\}/);
  const line = web('frontier/people/leaders.css').split('\n').find(l => l.startsWith(':lang(ja)') && l.includes('.village-read'));
  assert.match(line ?? '', /word-break: auto-phrase/);
});

test('its keys are 44 px high on a phone, and a long list scrolls inside the card', () => {
  assert.match(css, /@media \(max-width: 759px\) \{ \.tl-row \{ min-height: 44px; \} \.dial-pop \.btn \{ min-height: 44px; \} \}/);
  assert.match(css, /\n\.dial-pop \{[^}]*max-height: calc\([^}]*overflow: auto/);
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.(dial-pop|tl-)/.test(sel)) assert.doesNotMatch(body, /nowrap|line-clamp|text-overflow|overflow(-[xy])?: *(hidden|clip)/, sel.trim());
});

test('its own words never speak of a wallet, a connection or signing up', () => {
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{[^{}]*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 25, `${said.length} lines read`);
  for (const s of said) assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
});
