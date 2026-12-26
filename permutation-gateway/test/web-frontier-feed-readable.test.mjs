// p3-feed-phone-readability (2026-12-25): the notices of what happened (hud/feed.mjs) are readable on a phone (390 px) and
// on a desktop: the cards over the map, the card of this turn's results, the list under "More". The layout is measured in a
// browser by screens/feed-readable.screen.mjs (not run in CI); this file holds the markup and the rules it rests on.
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/feed.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
/** The declarations of every rule with exactly this selector (what stands in an @media is among them). */
const own = sel => { const d = rules.filter(([s]) => s === sel).map(([, x]) => x).join(' '); assert.ok(d, `no rule for ${sel}`); return d; };

test('a Japanese word is not broken over two lines, in any of the three places', () => {
  assert.match(src, /<div class="toast toast-\$\{x\.kind\} village-read"/, 'a card over the map');
  assert.match(src, /<ol class="turn-rows village-read">/, "this turn's results");
  assert.match(src, /<section class="vcard village-read" aria-labelledby="feed-title">/, 'the list');
  const line = web('frontier/people/leaders.css').split('\n').find(l => l.startsWith(':lang(ja)') && l.includes('.village-read'));
  assert.match(line ?? '', /word-break: auto-phrase/);
  for (const page of ['index', 'spectate', 'practice']) assert.match(web(`frontier/${page}.html`), /<link rel="stylesheet" href="people\/leaders\.css">/);
});

test('a notice keeps its words in its own column, and its keys wrap', () => {
  assert.match(own('.feed'), /grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(own('.toast-text'), /min-width: 0/);
  assert.match(own('.toast-acts'), /flex-wrap: wrap/);
  assert.match(own('.turn-row'), /grid-template-columns: 26px minmax\(0, 1fr\) auto/);
  // only the one-line notice of a phone at play cuts its words, and a tap opens the whole of it (hud/phonelines.mjs)
  for (const [s, d] of rules) if (/\.(toast|turn|feed)-text|\.turn-rows|\.feed-list/.test(s) && !s.includes('[data-dpl-line]')) assert.doesNotMatch(d, /text-overflow|line-clamp|max-height/, s);
});

test('the keys are 44 px on a phone: "see", "report", the answers, the filter, the fold and ×', () => {
  const keys = [...src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, (src.match(/<button\b/g) ?? []).length);
  assert.ok(keys.length >= 9, `${keys.length} keys`);
  for (const k of keys) assert.match(k, /^(btn small\b|toast-x$|seg-btn$)/);
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(own('.plate .btn, .toast .btn'), /min-height: var\(--target\)/);
  assert.match(own('.toast-x'), /width: var\(--target\); height: var\(--target\)/);
  for (const s of ['.btn.small', '.seg-btn', '.fold > summary']) assert.match(own(s), /min-height: var\(--target\)/, s);
});

test('its own words never speak of a wallet, a connection or signing up, in either language', () => {
  const word = /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, en = ['en-frontier', 'en-frontier-play'].flatMap(f => web(`lang/${f}.mjs`).split('\n'));
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 50, `${said.length} lines read`);
  let english = 0;
  for (const s of said) {
    assert.doesNotMatch(s, word);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`));
    if (line) { english++; assert.doesNotMatch(line.slice(line.indexOf("':") + 2), word, key); }
  }
  assert.ok(english >= 30, `${english} English lines read`);
});
