// p3-awaysummary-phone-readability (2026-12-25): the "while you were away" summary (hud/returnsum.mjs, its words
// hud/returnwords.mjs) is readable on a phone and on a desktop. The layout is measured in a browser by
// screens/awaysummary-readable.screen.mjs (not run in CI); this file holds what that rests on in the two files.
// Key-free: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const sum = web('frontier/hud/returnsum.mjs'), words = web('frontier/hud/returnwords.mjs'), app = web('frontier/app.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const en = ['en-frontier', 'en-frontier-play', 'en-frontier-hand'].flatMap(f => web(`lang/${f}.mjs`).split('\n'));
/** The lines a source says (L`…`), with their holes numbered as the dictionaries number them. A line in a hole is one of its own. */
function linesOf(src) {
  const out = [];
  for (let i = src.indexOf('L`'); i >= 0; i = src.indexOf('L`', i + 2)) {
    if (/\w/.test(src[i - 1] ?? '')) continue;
    let key = '', n = 0, j = i + 2;
    while (src[j] !== '`') {
      if (src.startsWith('${', j)) {
        key += `{${n++}}`; j += 2;
        for (let deep = 1, quoted = false; deep; j++) { if (src[j] === '`') quoted = !quoted; else if (!quoted && src[j] === '{') deep++; else if (!quoted && src[j] === '}') deep--; }
      } else key += src[j++];
    }
    out.push(key);
  }
  return out;
}
const said = [...new Set(linesOf(words.replace(/^\s*\/\/.*$/gm, '')))];

test('every record the summary tells has a sentence of its own, not its bare name', () => {
  const told = [...sum.slice(sum.indexOf('export function itemOf'), sum.indexOf('export function itemsSince')).matchAll(/case '([A-Z_]+)':/g)].map(m => m[1]);
  assert.ok(told.length >= 10, `${told.length} kinds`);
  const item = words.slice(words.indexOf('export function itemText'), words.indexOf('export function itemDetail'));
  for (const k of told) assert.ok(item.includes(`case '${k}':`), k);
});

test('every line has its English one', () => {
  assert.ok(said.length >= 60, `${said.length} lines read`);
  const none = said.filter(k => !en.some(l => l.includes(`'${k}':`)));
  assert.deepEqual(none, []);
});

test('no line is held together or cut by its own mark-up: the words wrap where the notice does', () => {
  for (const s of [...said, sum]) assert.doesNotMatch(s, /\u00a0|\u2060|&nbsp;|white-space|<br/, s.slice(0, 60));
  // the notice's words are never cut, but for the one-line notice of a phone, which a tap opens (hud/phonelines.mjs)
  for (const [, s, d] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.away-entry|\.(toast|feed)-text/.test(s) && !s.includes('[data-dpl-line]')) assert.doesNotMatch(d, /text-overflow|line-clamp|max-height|nowrap/, s.trim());
});

test("the phone's line that opens the summary is a key of 44 px", () => {
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(css, /\.away-entry:not\(\[hidden\]\) \{[^}]*min-height: var\(--target\)/);
  assert.match(app, /b\.dataset\.act = 'away-open'/);
});

test('no new line speaks of a wallet, a connection or signing up (three old ones do: an open owner question)', () => {
  const word = /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i;
  const old = said.filter(s => word.test(s));
  const open = ['この端末では、この世界と', 'この端末で前に使ったウォ', '第{0}ターンまでを確認'];   // (take a line out here once its words are settled)
  assert.deepEqual(old.filter(s => !open.some(o => s.startsWith(o))), []);
  for (const s of said.filter(x => !old.includes(x))) { const l = en.find(x => x.includes(`'${s}':`)) ?? ''; assert.doesNotMatch(l.slice(l.indexOf("':") + 2), word, s); }
});
