// p3-conquest-phone-readability (2026-12-25): the conquest screen is readable on a phone (390 px) and in the drawer beside
// the map, and stays so. The layout itself is measured by screens/conquest-readable.screen.mjs (a browser); this file holds
// the markup and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const bare = f => web(f).replace(/\/\*[\s\S]*?\*\//g, '');
const css = bare('frontier/frontier.css'), hand = bare('frontier/conquest-hand.css'), own = bare('frontier/conquest-readable.css'), src = web('frontier/screens/conquest.mjs');
/** The first rule with exactly this selector, a line of its own. */
const rule = (sel, all) => { const l = all.split('\n').find(x => x.startsWith(`${sel} {`)); assert.ok(l, `no rule for ${sel}`); return l; };

test('both pages that show the screen link its rules, after the ones they adjust', () => {
  const links = page => [...web(`frontier/${page}.html`).matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(links('index').slice(-3), ['conquest-hand.css', 'uplift.css', 'conquest-readable.css']);
  // (the spectator's page: beside its recording sheet, at the end of the body)
  assert.deepEqual(links('spectate').slice(-3), ['conquest-hand.css', 'conquest-readable.css', 'spectate-clean.css']);
});

test("a held keep without a crest keeps its words and its key inside the row", () => {
  assert.match(rule('.kr-row', hand), /display: grid; grid-template-columns: auto minmax\(0, 1fr\) auto/, 'crest, words, key');
  assert.match(src, /data-keep-wide="1"><span class="kr-main">/, 'the wide land\'s row begins with its words: no crest');
  assert.match(rule('.kr-row > .kr-main:first-child', own), /grid-column: 1 \/ 3/);
  // (every other row begins with a crest, so the rule touches the wide land's alone)
  const rows = [...src.matchAll(/<li class="kr-row[^>]*>(.{0,24})/g)].map(m => m[1]);
  assert.equal(rows.length, 5);
  assert.equal(rows.filter(r => r.startsWith('${crest(')).length, 4);
});

test("a nation's name in the record is not broken inside the word", () => {
  assert.match(src, /<table class="stores conquest-scores">/);
  assert.match(rule('#panel-body .conquest-scores tbody th[scope="row"]', own), /overflow-wrap: normal/);
  assert.match(rule('#panel-body .conquest-scores thead th', own), /letter-spacing: 0/);
});

test("the spectator's corner plate has room for its figures and its English headings", () => {
  const w = n => Number(own.match(new RegExp(`(?:^|\\s)\\.plate-watch \\.conquest-scores thead th:${n} \\{ width: (\\d+)px`))?.[1]);
  assert.ok(w('nth-child\\(4\\)') >= 66); assert.ok(w('first-child') <= 36);
  assert.match(rule(':lang(en) .plate-watch .conquest-scores thead th:nth-child(3)', own), /width: 58px/);
});

test('a Japanese word of the screen is not broken over two lines', () => {
  assert.match(rule(':lang(ja) :is(.conquest-panel, .conquest-standings, .conquest-keep, .conquest-outpost)', own), /word-break: auto-phrase/);
  for (const c of ['class="conquest-panel"', 'class="conquest-standings ', 'class="conquest-keep ', 'class="conquest-outpost"']) assert.ok(src.includes(c), c);
});

test('every key of the screen is 44 px high on a phone', () => {
  const keys = [...src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, (src.match(/<button\b/g) ?? []).length);
  assert.ok(keys.length >= 12, `${keys.length} keys`);
  for (const k of keys) assert.match(k, /^btn\b/);
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(rule('.btn', css), /min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(rule('.btn.small', css), /min-height: var\(--target\)/);
  // (the one key that is no .btn: the signature's 「コピー」, hud/keephand.mjs sigChip)
  assert.match(own, /@media \(max-width: 759px\) \{ \.conquest-keep \.kh-copy \{ min-height: var\(--target\); min-width: var\(--target\); \} \}/);
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const en = ['en-frontier-play', 'en-frontier-hand', 'en-frontier'].flatMap(f => web(`lang/${f}.mjs`).split('\n'));
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 70, `${said.length} lines read`);
  let english = 0;
  for (const s of said) {
    assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`));
    if (line) { english++; assert.doesNotMatch(line.slice(line.indexOf("':") + 2), /wallet|connect|sign.?up/i); }
  }
  assert.ok(english >= 50, `${english} English lines read`);
});
