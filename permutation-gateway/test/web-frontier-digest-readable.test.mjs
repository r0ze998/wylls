// p3-digest-phone-readability (2026-12-25): the war digest is readable on a phone (390 px) and on the desktop, and
// 「（あなたの国）」 stands by the viewer's own nation. The lines as drawn are held by web-frontier-p2-war-digest.test.mjs, the
// layout by screens/digest-readable.screen.mjs (a browser); this file holds the markup and the rules both rest on.
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, ''), src = web('frontier/screens/digest.mjs');

test('the mark goes with a nation, not with the end of a line', () => {
  assert.match(src, /const side = \(f, me\) => html`\$\{swatch\(f\)\}\$\{factionName\(f\)\}\$\{nation\(f\) && f === me \? mineMark\(\) : ''\}`/);
  assert.match(src, /\$\{side\(f\.a, f\.mine \? me : null\)\} \$\{L`対`\} <span class="nowrap">\$\{side\(f\.b, f\.mine \? me : null\)\}<\/span>\$\{stamp\(f\.bell\)\}/, 'both nations of a pair are drawn the same way, the second in one piece');
  assert.match(src, /\$\{markedWords\(c, changeText\(c, where\), me\)\}\$\{stamp\(c\.bell\)\}/);
  // drawn in those two places only: once by a pair's nation, twice in a change's words
  assert.equal(src.match(/\bmineMark\(\)/g).length, 3);
  assert.equal(src.match(/（あなたの国）`/g).length, 1, 'its words are written once');
});

test('every key of the digest is a whole line, 44 px high on a phone, and no line is cut', () => {
  assert.deepEqual([...src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]), ['hl-go']);
  assert.match(css, /@media \(max-width: 759px\) \{[^@]*\.hl-go \{ min-height: 44px; \}/);
  assert.match(css, /\n\.hl-go \{[^}]*width: 100%/);
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.(war-digest|digest-part|hl-go|highlights)\b/.test(sel) && !/\.(muted|mine-mark)\b/.test(sel)) assert.doesNotMatch(body, /nowrap|line-clamp|max-height|text-overflow|overflow(-[xy])?: *(hidden|clip)/, sel.trim());
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const word = /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, en = web('lang/en-frontier-play.mjs').split('\n');
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{[^{}]*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 18, `${said.length} lines read`);
  let english = 0;
  for (const s of said) {
    assert.doesNotMatch(s, word);
    let n = 0; const key = s.replace(/\$\{[^{}]*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`));
    if (line) { english++; assert.doesNotMatch(line.slice(line.indexOf(`'${key}':`) + key.length + 3), word); }
  }
  assert.ok(english >= 14, `${english} English lines read`);
});
