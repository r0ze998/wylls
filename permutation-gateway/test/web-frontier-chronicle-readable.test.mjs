// p3-chronicle-phone-readability (2026-12-25): the chronicle's and the war digest's lines stay readable at 390 px and in
// the 350 px drawer. Found in the browser: "Turn / 47" on two lines, a wrapped digest line starting under the nation's
// mark, a part's heading pressed against the rule above it, a Japanese name broken in the middle, plain lines standing 4 px
// left of the others. The layout itself is measured by screens/chronicle-readable.screen.mjs (a browser; not run in CI);
// this file holds the rules and the markup they need. Keyless: it reads three source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = web('frontier.css').replace(/\/\*[\s\S]*?\*\//g, ''), digest = web('screens/digest.mjs'), chronicle = web('screens/chronicle.mjs');
/** The declarations of the rule with exactly this selector (every one of them, in order). */
const rule = sel => { const at = css.split('\n').filter(l => l.trim().startsWith(`${sel} {`)); assert.ok(at.length, `no rule for ${sel}`); return at.join(' '); };

test('the digest: a turn stays in one piece, a wrapped line hangs under its words, a heading stands clear', () => {
  assert.match(rule('.war-digest .hl-go .muted'), /white-space: nowrap/);
  const pad = /padding-left: (\d+)px/.exec(rule('.war-digest .highlights li > span, .war-digest .hl-go > span'))?.[1];
  const back = /margin-left: -(\d+)px/.exec(rule('.war-digest .highlights li > span > .swatch:first-child, .war-digest .hl-go > span > .swatch:first-child'))?.[1];
  const sw = /width: (\d+)px.*margin-right: (\d+)px/.exec(rule('.swatch'));
  assert.equal(pad, back, 'the mark goes back exactly as far as the words come in');
  assert.equal(Number(pad), Number(sw[1]) + Number(sw[2]), 'the words of the second line start under those of the first');
  assert.match(rule('.war-digest .digest-part + .digest-part'), /margin-top: var\(--s3\)/);
});

test('the chronicle: words are not broken apart, plain lines start where the others do', () => {
  assert.match(rule(':is(.chron-text, .war-digest) .mine-mark'), /white-space: nowrap/);
  assert.match(css, /:lang\(ja\) :is\(\.chron-text,[^{]*\{ word-break: auto-phrase; \}/);
  const line = /padding: 2px (\d+)px/.exec(rule('.chron-line'))?.[1];
  assert.match(rule('.chron-lines > li > .chron-text'), new RegExp(`padding-left: ${line}px`));
});

test('phone keys keep 44 px; nothing in either list is cut with an ellipsis', () => {
  assert.match(css, /--target: 44px/);
  for (const sel of ['.chron-line', '.seg-btn', '.btn.small', '.fold > summary']) assert.match(rule(sel), /min-height: var\(--target\)/, sel);
  assert.match(css, /@media \(max-width: 759px\) \{[^@]*\.hl-go \{ min-height: 44px; \}/);
  for (const l of css.split('\n')) if (/\.(chron-|war-digest|hl-go|highlights)/.test(l)) assert.doesNotMatch(l, /text-overflow|line-clamp/, l.trim().slice(0, 80));
});

test('the markup the rules hold on to', () => {
  assert.match(digest, /class="vcard war-digest"/);
  assert.match(digest, /class="hl-go"[^\n]*><span>\$\{body\}<\/span><\/button>/, 'a line\'s words are the one span of its button');
  assert.match(digest, /const stamp = b => html` <span class="muted">/);
  assert.match(chronicle, /<li class="\$\{mark\}"[^\n]*><span class="chron-text">/, 'a line without a place: its words straight in the row');
});
