// p3-sampleclaim-phone-readability (2026-12-25): the demo's "Claim a tile" card (screens/sampleclaim.mjs) is readable on a
// phone (390 px) and in the desktop's corner sheet, and stays so. The layout is measured in a browser by
// screens/sampleclaim-readable.screen.mjs (not run in CI); this file holds the markup and the rules it rests on.
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const bare = f => web(f).replace(/\/\*[\s\S]*?\*\//g, '');
const src = web('frontier/screens/sampleclaim.mjs'), css = bare('frontier/frontier.css'), own = bare('frontier/people/leaders.css');
/** The one line of the sheet that starts with this. */
const line = (start, all) => { const l = all.split('\n').filter(x => x.startsWith(start)); assert.equal(l.length, 1, start); return l[0]; };

test('every key of the card is a .btn: 44 px high and wide on a phone', () => {
  const keys = [...src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, 3, 'the row, the claim, the cancel');
  assert.equal(keys.length, (src.match(/<button\b/g) ?? []).length);
  for (const k of keys) assert.match(k, /^btn small\b/);
  assert.match(css, /--target: 44px/);
  assert.match(line('.btn { display', css), /min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(line('.btn.small {', css), /min-height: var\(--target\)/);
});

test('a Japanese word of the card is not broken over two lines', () => {
  assert.match(src, /<section class="vcard" id="hp-land-claim"/);
  const l = line(':lang(ja) :is(.village-head', own);
  assert.ok(l.includes('#hp-land-claim')); assert.match(l, /word-break: auto-phrase/);
});

test('each reason the claim is shut is one framed block', () => {
  assert.match(line(':is(#hp-wide, #hp-land-claim) span.blocked', own), /display: inline-block; max-width: 100%; box-sizing: border-box/);
  for (const id of ['hp-tile-why-price', 'hp-tile-why-unpaid', 'hp-tile-why-ore']) assert.match(src, new RegExp(`<p class="muted"><span class="blocked" id="${id}">`));
  assert.match(src, /id="hp-own-land-stalled"><span class="blocked">/);
});

test('the list stays short, each row names its province, and the cost stands between the rows and the rule', () => {
  assert.match(src, /pinnedRows\([^;]*, 6, pins\)/);
  assert.match(src, /<li data-claim-row="[^>]*><span>\$\{L`州 \$\{t\.p\},\$\{t\.q\}`\}/);
  assert.match(src, /aria-label="\$\{L`1マス取る`\}: \$\{L`州 \$\{t\.p\},\$\{t\.q\}`\}"/);
  assert.match(src, /<\/li>`\)\}<\/ul>\s*\$\{sampleTilePreviewBlock\(w\.preview, busy\)\}\s*<p class="muted">/);
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const en = ['en-frontier-play', 'en-frontier-hand', 'en-frontier', 'en-frontier-proto-hand'].flatMap(f => web(`lang/${f}.mjs`).split('\n'));
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 18, `${said.length} lines read`);
  for (const s of said) {
    assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    let n = 0;
    const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), l = en.find(x => x.includes(`'${key}':`) || x.includes(`"${key}":`));
    assert.ok(l, `no English line for ${key}`);
    assert.doesNotMatch(l.slice(l.indexOf(key) + key.length), /wallet|connect|sign.?up/i);
  }
});
