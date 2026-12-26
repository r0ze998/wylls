// p3-turnlist-phone-readability (2026-12-25): this turn's list (hud/turnlist.mjs) is readable on a phone (390 px) and on a
// desktop. The layout is measured in a browser by screens/turnlist-readable.screen.mjs (not run in CI); this file holds the
// markup and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/turnlist.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const row = src.split('\n').find(l => l.startsWith('const row = ')) ?? '', list = src.slice(src.indexOf('export function renderTurnList('));
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);

test('a Japanese word is not broken over two lines: the whole list keeps words together', () => {
  assert.match(list, /return html`<div class="village-read"><section class="turn-list" [\s\S]*<\/section><\/div>`;\n\}/);
  const line = web('frontier/people/leaders.css').split('\n').find(l => l.startsWith(':lang(ja)') && l.includes('.village-read'));
  assert.match(line ?? '', /word-break: auto-phrase/);
});

test("a warning stands on the card's own ground, not on the pale box the page's general .warn draws for paper", () => {
  assert.ok(rules.some(([s, d]) => s.split(',').some(x => x.trim() === '.warn') && /background:/.test(d)), 'the general .warn is a box');
  assert.match(row, /x\.tone === 'warn' \? ' tl-warn' : ''/);
  assert.doesNotMatch(row, /['" ]warn['"]\s*:/, 'the row has no class of that name');
  // (the live page's CSP is style-src 'self': a style attribute would do nothing there)
  assert.doesNotMatch(src, / style="/);
});

test("a warning's triangle is amber, as a refused order's: the colour rule names the class the row wears", () => {
  const amber = rules.filter(([s, d]) => /\.tl-row/.test(s) && /color: var\(--amber\)/.test(d)).flatMap(([s]) => s.split(',').map(x => x.trim()));
  assert.deepEqual(amber.filter(x => /> \.ic$/.test(x)), ['.tl-row.tl-warn > .ic', '.tl-row.refused > .ic']);
});

test('its keys are 44 px high on a phone, its words take the room beside them, and no rule cuts a line short', () => {
  assert.match(css, /@media \(max-width: 759px\) \{ \.tl-row \{ min-height: 44px; \} \.dial-pop \.btn \{ min-height: 44px; \} \}/);
  assert.match(css, /\.tl-row \{[^}]*grid-template-columns: 20px minmax\(0, 1fr\) auto/);
  const on = rules.filter(([s]) => /\.tl(?![\w])/.test(s));
  assert.ok(on.length >= 7, `${on.length} rules`);
  for (const [s, d] of on) assert.doesNotMatch(d, /nowrap|line-clamp|text-overflow|overflow(-[xy])?: *(hidden|clip)/, s);
});

test('its own words never speak of a wallet, a connection or signing up', () => {
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 45, `${said.length} lines read`);
  for (const s of said) assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
});
