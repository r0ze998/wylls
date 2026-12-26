// p3-conquestguide-phone-readability (2026-12-25): the conquest world's guide, the eight steps from the first village to a
// province taken, is readable on a phone (390 px) and in the drawer beside the map, and stays so. The layout itself is
// measured by screens/conquestguide-readable.screen.mjs (a browser); this file holds the markup and the rules it rests on.
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, ''), src = web('frontier/screens/conquestguide.mjs');
const card = src.slice(src.indexOf('export function renderConquestGuide'));
/** The first rule with exactly this selector, a line of its own. */
const rule = sel => { const l = css.split('\n').find(x => x.startsWith(`${sel} {`)); assert.ok(l, `no rule for ${sel}`); return l; };

test('the card is the step in words, its one press, the eight steps, then Skip and Close', () => {
  assert.match(src, /CONQUEST_STEPS = Object\.freeze\(\['village', 'train', 'muster', 'camp', 'build', 'march', 'hold', 'capture'\]\)/);
  const at = ['<p>${o.text}</p>', 'class="btn primary" data-act="${o.go.act}"', '<ol class="checklist">', 'class="actions ck-foot"', 'data-act="ob-skip"', 'data-act="ob-dismiss"'].map(s => { const i = card.indexOf(s); assert.ok(i > 0, s); return i; });
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  assert.match(card, /<section class="vcard onboarding" aria-labelledby="ob-title">/, 'the classes the rules hold on to');
});

test('every press of the card is 44 px high at every width, and stands clear of the list', () => {
  const keys = [...card.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, (card.match(/<button\b/g) ?? []).length);
  assert.equal(keys.length, 4);
  for (const k of keys) assert.match(k, /^btn\b/);
  for (const r of [':is(.onboarding, .ob-repeat) .actions .btn { min-height: 44px; }', '.onboarding > .actions + .checklist { margin-top: var(--s2); }']) {
    const i = css.indexOf(r); assert.ok(i > 0, r);
    assert.equal(css.slice(0, i).split('{').length, css.slice(0, i).split('}').length, `inside a block: ${r}`);
  }
  assert.match(rule('.btn'), /min-width: var\(--target\)/); assert.match(css, /:root \{[^}]*--target: 44px/);
});

test('presses wrap onto a new line, and a step\'s name onto a second one beside its mark: nothing is cut', () => {
  assert.match(rule('.actions'), /display: flex; flex-wrap: wrap/);
  assert.match(rule('.checklist li'), /display: flex;.*min-height: 30px/);
  assert.match(rule('.ck-mark'), /flex: none;.*width: 20px; height: 20px/);
  assert.match(card, /<span class="ck-mark" aria-hidden="true">.*<span class="ck-name">\$\{s\.title\}<\/span>/);
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (/\.(onboarding|checklist|ck-name|cg-next)\b/.test(sel)) assert.doesNotMatch(body, /nowrap|ellipsis|line-clamp|overflow: hidden|(?:^|[\s;])(?:max-)?height:/, sel.trim());
  }
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const en = ['en-frontier-play', 'en-frontier-hand', 'en-frontier'].flatMap(f => web(`lang/${f}.mjs`).split('\n'));
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 90, `${said.length} lines read`);
  let english = 0;
  for (const s of said) {
    assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`));
    if (line) { english++; assert.doesNotMatch(line.slice(line.indexOf("':") + 2), /wallet|connect|sign.?up/i, key); }
  }
  assert.ok(english >= 60, `${english} English lines read`);
});
