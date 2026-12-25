// p3-firststeps-phone-readability (2026-12-25): the first session's sentences (hud/firststeps.mjs) at 390 px and 1440 px.
// Measured in a browser by screens/firststeps-readable.screen.mjs (not run in CI): nothing cut, nothing covered, the
// button's short label breaks between words. This file holds the words and the rules that make it so. Keyless: it reads
// source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { whole, wholeSpans } from '../../permutation-server/web/lang/ja-lines.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/firststeps.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const english = ['en-frontier', 'en-frontier-play', 'en-frontier-hand'].flatMap(f => web(`lang/${f}.mjs`).split('\n'));
const JOINER = '\u2060';

test('the short label of an idle "Form a host" keeps its words whole on a button; the label itself is plain', () => {
  const label = /export const allFormedShort = \(\) => L`([^`]+)`;/.exec(src)?.[1];
  assert.equal(label, '全員編成済み：訓練で次の一隊へ');
  assert.match(web('frontier/hud/hand.mjs'), /<span class="hand-why">\$\{wholeSpans\(b\.why\)\}<\/span>/, 'the button draws it through wholeSpans()');
  const t = whole(label);
  // a line of the button (six letters on a phone, fourteen on a wide screen) may not end inside these
  for (const word of ['済み', '訓練で', '一隊へ']) assert.ok(t.includes([...word].join(JOINER)), word);
  assert.equal(t.split(JOINER).length, 6, 'and is free to break everywhere else');
  assert.equal(wholeSpans(label).map(String).join(''), t.replace(/(?:.\u2060)+./gu, w => `<span class="nowrap">${w.replaceAll(JOINER, '')}</span>`), 'the same words in spans');
  assert.ok(english.some(l => l.includes(`'${label}': 'All formed: train for another'`)), 'the English is found by the words as written');
});

test('the reason on a button is whole: it wraps, is cut on no upright screen, and the button grows with it', () => {
  const rule = sel => css.split('\n').filter(l => l.trim().startsWith(`${sel} {`)).join(' ');
  assert.match(rule('.hand-why'), /white-space: normal/);
  // the clamp and what goes with it stand only in the block of a phone held sideways
  const sideways = /@media \(orientation: landscape\) and \(max-height: 500px\) and \(pointer: coarse\) \{((?:[^{}]|\{[^{}]*\})*)\}/g;
  assert.match(css, /\.hand-why \{ display: -webkit-box;/);
  assert.doesNotMatch(css.replace(sideways, ''), /\.hand-why[^{]*\{[^}]*(-webkit-box|overflow: hidden|text-overflow)/);
  assert.match(rule('.hand-btn'), /height: auto; min-height: 68px/);
});

test('no sentence speaks of a wallet or of signing up; "connection" stands only in the test key\'s line, an open question', () => {
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{[^{}]*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 25, `${said.length} sentences read`);
  let read = 0; const connected = [];
  for (const s of said) {
    let n = 0; const key = s.replace(/\$\{[^{}]*\}/g, () => `{${n++}}`), line = english.find(l => l.includes(`'${key}':`) || l.includes(`"${key}":`)) ?? '';
    if (line) read++;
    assert.doesNotMatch(`${s} ${line}`, /ウォレット|サインアップ|登録|wallet|sign.?up/i);
    if (/接続|connect/i.test(`${s} ${line}`)) connected.push(s);
  }
  assert.equal(read, said.length, 'every sentence has its English');
  assert.deepEqual(connected, ['このページの試験用の鍵と接続が確かめられないため、進軍は使えません。']);
});
