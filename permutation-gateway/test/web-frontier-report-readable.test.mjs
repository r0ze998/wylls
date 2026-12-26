// p3-report-screen-phone-readability (2026-12-25): the battle report stays readable at 390 px and in the spectator's 350 px
// drawer. Found in the browser: the host table's last column ran off the sheet, a player's name was cut into pieces
// ("Isy / aw / en"), "22,200 → / 17,480" stood on two lines, the drawer printed one side's loss over the other's figures,
// "Copy" was 24 px high on a phone. The layout itself is measured by screens/report-readable.screen.mjs (a browser);
// this file holds the rules and the markup they need. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = web('conquest-hand.css').replace(/\/\*[\s\S]*?\*\//g, ''), report = web('screens/report.mjs'), keephand = web('hud/keephand.mjs');
/** The declarations of the rule with exactly this selector (every one of them, in order). */
const rule = sel => { const at = css.split('\n').filter(l => l.trim().startsWith(`${sel} {`)); assert.ok(at.length, `no rule for ${sel}`); return at.join(' '); };

test('a figure stays in one piece, its loss may go under it', () => {
  assert.match(rule('.report :is(.side-ba, .side-lost), .report-x'), /white-space: nowrap/);
  assert.match(rule('.report .vs-n'), /flex-wrap: wrap/);
});

test('the host table fits the paper: names whole, the stance and the result may wrap', () => {
  assert.match(rule('.report .stores .person-name'), /overflow-wrap: normal; word-break: keep-all/);
  assert.match(rule('.report .stores .person'), /flex-wrap: wrap/);
  assert.match(rule('.report .stores td:nth-child(n + 3)'), /white-space: normal/);
  // Safari knows no auto-phrase: without this its cells are one letter wide
  assert.match(css, /@supports not \(word-break: auto-phrase\) \{\s*:lang\(ja\) \.report \.stores td \{ word-break: keep-all; \}/);
  assert.match(css, /:lang\(ja\) \.report :is\([^{]*\) \{ word-break: auto-phrase; \}/);
  // (「（あなたの国の全軍｜勢）」: two lines of like length break before 「全軍勢」)
  assert.match(css, /:lang\(ja\) \.report \.mine-mark \{ text-wrap: balance; \}/);
  // a phone of 360 px or less: four columns of 14 px letters need up to 336 px of its 332
  const small = css.match(/@media \(max-width: 374px\) \{\n([\s\S]*?)\n\}/)?.[1] ?? '';
  assert.match(small, /\.report \.stores \{[^}]*font-size: var\(--t1\); \}/); assert.match(small, /\.report \.stores :is\(th, td\) \{ padding-left: 2px; padding-right: 2px; \}/);
  // …and up to 389 px the province has a line of its own: at 375 px it stood on three beside the turn's chip
  const title = css.match(/@media \(max-width: 389px\) \{\n([\s\S]*?)\n\}/)?.[1] ?? '';
  assert.match(title, /\.report \.doc-head \{ flex-wrap: wrap; /); assert.match(title, /\.report \.doc-titles \{ flex-basis: 100%; \}/, 'the province does not run under the turn');
});

test('on a phone "Copy" is 44 px high', () => {
  assert.match(css, /@media \(max-width: 759px\) \{ \.report \.rep-ref \.kh-copy \{ min-height: var\(--target\); min-width: var\(--target\); \} \}/);
  assert.match(web('frontier.css'), /--target: 44px/);
});

test('the drawer beside the map: one column to a side; the wide sheet is left as it is', () => {
  assert.match(rule('.panel:not([data-doc="wide"]) .report .vs-side'), /grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(rule('.panel:not([data-doc="wide"]) .report .doc-titles'), /flex-basis: 100%/);
});

test('the rules come after frontier.css on both pages that show a report', () => {
  for (const page of ['index.html', 'spectate.html']) {
    const h = web(page), a = h.indexOf('href="frontier.css"'), b = h.indexOf('href="conquest-hand.css"');
    assert.ok(a > 0 && b > a, page);
  }
});

test('the markup the rules hold on to', () => {
  assert.match(report, /class="report doc"/);
  assert.match(report, /<table class="stores">/);
  assert.match(report, /<td>\$\{fmtNum\(r\.before\)\} → [^\n]*<\/td><td>\$\{stance\}<\/td><td>\$\{fate\}<\/td><\/tr>/, 'the stance and the result are the third cell on');
  assert.match(report, /class="vs-n"><span class="side-ba">/);
  assert.match(report, /class="rep-ref">\$\{sigChip\(/);
  assert.match(keephand, /class="kh-copy"/);
});
