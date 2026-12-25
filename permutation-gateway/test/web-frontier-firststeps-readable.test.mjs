// p3-firststeps-phone-readability (2026-12-25): the first session's sentences (hud/firststeps.mjs) at 390 px and 1440 px.
// Measured in a browser by screens/firststeps-readable.screen.mjs (not run in CI): nothing cut, nothing covered, the
// button's short label breaks between words. This file holds the words and the rules that make it so. Keyless.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as F from '../../permutation-server/web/frontier/hud/firststeps.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const src = web('hud/firststeps.mjs'), css = web('frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const JOINER = '\u2060', REASONS = ['LocalMarchNoCapability', 'LocalMarchGate', 'LocalMarchWideHolding', 'LocalMarchHeld', 'LocalMarchNotReady'];
afterEach(() => setLang('ja'));

test('the short label of an idle "Form a host" keeps its words whole; the words are the same', () => {
  setLang('ja');
  const t = F.allFormedShort();
  assert.equal(t.replaceAll(JOINER, ''), '全員編成済み：訓練で次の一隊へ');
  // a line of the button (six letters on a phone, fourteen on a wide screen) may not end inside these
  for (const word of ['済み', '訓練で', '一隊へ']) assert.ok(t.includes([...word].join(JOINER)), word);
  assert.equal(t.split(JOINER).length, 6, 'and is free to break everywhere else');
  setLang('en');
  assert.equal(F.allFormedShort(), 'All formed: train for another');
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
  for (const s of said) assert.doesNotMatch(s, /ウォレット|サインアップ|登録|wallet|sign.?up/i);
  assert.deepEqual(said.filter(s => /接続/.test(s)), ['このページの試験用の鍵と接続が確かめられないため、進軍は使えません。']);
  for (const lang of ['ja', 'en']) {
    setLang(lang);
    const all = [...REASONS.map(F.marchClosedReasonText), ...['camp', 'seeKeeps', 'addTroops', 'growToward', 'keepsOnly'].map(n => F.firstHostNextLine(n, { need: 180 })), F.allFormedText(), F.allFormedShort(), F.musterRuleText(), F.whileWaitingLine({ kind: 'train', short: 80 }), F.whileWaitingLine({ kind: 'build', free: 2 })];
    for (const t of all) { assert.ok(t); assert.doesNotMatch(t, /wallet|sign.?up/i, t); }
    assert.equal(all.filter(t => /接続|connect/i.test(t)).length, 1);
  }
});
