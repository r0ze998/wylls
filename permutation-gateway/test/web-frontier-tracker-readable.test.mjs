// p3-tracker-phone-readability (2026-12-25): the march tracker is readable on a phone (390 px) and on the desktop, and
// stays so. The layout itself is measured by screens/tracker-readable.screen.mjs (a browser); this file holds the markup
// and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const bare = f => web(f).replace(/\/\*[\s\S]*?\*\//g, '');
const css = bare('frontier/frontier.css'), sheet = bare('frontier/proto-hand.css'), src = web('frontier/screens/tracker.mjs');
/** The first rule with exactly this selector, a line of its own. */
const rule = (sel, all = css) => { const l = all.split('\n').find(x => x.startsWith(`${sel} {`)); assert.ok(l, `no rule for ${sel}`); return l; };

test('a Japanese word of the march tracker is not broken over two lines', () => {
  assert.match(rule(':lang(ja) [aria-labelledby="tracker-title"]', sheet), /word-break: auto-phrase/);
  assert.match(web('frontier/index.html'), /<link rel="stylesheet" href="proto-hand\.css">/);
  // both of the screen's sections (the list, and "none") carry the name the rule holds on to
  const sections = src.match(/<section\b[^>]*>/g) ?? [];
  assert.equal(sections.length, 2);
  for (const s of sections) assert.match(s, /aria-labelledby="tracker-title"/);
});

test('every key of the screen is a .btn or a fold, 44 px high on a phone, in a row that wraps', () => {
  const keys = [...src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, (src.match(/<button\b/g) ?? []).length);
  assert.ok(keys.length >= 10, `${keys.length} keys`);
  for (const k of keys) assert.match(k, /^btn\b/);
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(rule('.btn'), /min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(rule('.btn.small'), /min-height: var\(--target\)/);
  assert.match(rule('.actions'), /display: flex; flex-wrap: wrap/);
});

test("a march's name, chip and private line wrap instead of being cut", () => {
  assert.match(rule('.march-top'), /flex-wrap: wrap/);
  assert.match(rule('.march-to'), /min-width: 0/);
  assert.match(rule('.march-secret'), /flex-wrap: wrap/);
  for (const all of [css, sheet]) for (const [, sel, body] of all.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.march-(card|top|to|secret|now|hint|out|hold|next|unread|back)\b|\.marches\b|\.track\b|\.track-(phases|name|steps)\b/.test(sel)) assert.doesNotMatch(body, /nowrap|line-clamp|max-height|text-overflow|overflow(-[xy])?: *(hidden|clip)/, sel.trim());
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  // (the one line that did before this test, reported to the owner and let through as it stands: "your wallet is not needed")
  const KNOWN = '到着のターンが始まると、この端末が封を開けます（ウォレットの操作は要りません）。', word = /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i;
  const en = web('lang/en-frontier-play.mjs').split('\n');
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]).filter(s => s !== KNOWN);
  assert.ok(said.length >= 60, `${said.length} lines read`);
  let english = 0;
  for (const s of said) {
    assert.doesNotMatch(s, word);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`));
    if (line) { english++; assert.doesNotMatch(line.slice(line.indexOf("':") + 2), word); }
  }
  assert.ok(english >= 30, `${english} English lines read`);
});
