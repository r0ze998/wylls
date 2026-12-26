// p3-onboarding-phone-readability (2026-12-25): the guide's card is readable on a phone (390 px) and in the drawer beside the
// map, and stays so. The layout itself is measured by screens/onboarding-readable.screen.mjs (a browser); this file holds the
// headings, the markup and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, ''), src = web('frontier/screens/onboarding.mjs');

test('a heading of the demo\'s guide keeps 「準備」, 「待つ」 and 「終わりました」 in one piece, and says the same', () => {
  const body = /^const whole = head => (.*);$/m.exec(src); assert.ok(body, 'whole()');
  const [, re, by] = /^String\(head\)\.replace\(\/([^/]+)\/g, w => \[\.\.\.w\]\.join\('(\\u2060)'\)\)$/.exec(body[1]) ?? assert.fail(body[1]);
  assert.equal(by, '\\u2060');
  const whole = s => s.replace(new RegExp(re, 'g'), w => [...w].join('\u2060'));
  assert.equal(whole('建設を待つ間に、兵を準備'), '建設を待\u2060つ間に、兵を準\u2060備');
  assert.equal(whole('到着と領土の確保を待つ'), '到着と領土の確保を待\u2060つ');
  assert.equal(whole('勝利：ゲームは終わりました'), '勝利：ゲームは終\u2060わ\u2060り\u2060ま\u2060し\u2060た');
  for (const t of ['建設を待つ間に、兵を準備', '到着と領土の確保を待つ', '勝利：ゲームは終わりました', '敗北：ゲームは終わりました']) assert.ok(src.includes(`L\`${t}\``), `a title as written: ${t}`);
  // both places that draw the demo's step as a heading: the card and its repeat in the village drawer
  assert.equal((src.match(/title: whole\(/g) ?? []).length, 2);
  const card = src.slice(src.indexOf('function renderArrivalGuide'), src.indexOf('export function marchObjective')), repeat = src.slice(src.indexOf('export function renderGuideRepeat'), src.indexOf('export function renderObjective'));
  for (const part of [card, repeat]) assert.match(part, /cardHead\(\{[^\n]*title: whole\(/);
});

test('nothing in the card is held on one line, cut or shortened: presses and names wrap', () => {
  assert.match(css, /^\.actions \{[^}]*display: flex; flex-wrap: wrap/m);
  assert.match(css, /^\.ck-mark \{[^}]*flex: none/m);
  let seen = 0;
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/\.(onboarding|ob-repeat|checklist|ck-name|ck-now|ck-foot|home-guide|home-status|guide-more|guide-build-clock)\b/.test(sel)) continue;
    seen++; assert.doesNotMatch(body, /nowrap|ellipsis|line-clamp|overflow: hidden|(?:^|[\s;])(?:max-)?height:/, sel.trim());
  }
  assert.ok(seen >= 15, `${seen} rules read`);
});

test('every press of the card is a .btn, 44 px on a phone', () => {
  const card = src.slice(0, src.indexOf('export function renderObjective')) + src.slice(src.indexOf('export function renderScoutAction'), src.indexOf('/** The "show the guide again"'));
  const keys = [...card.matchAll(/<button\b[^>]*?class="([^"]*)/g)].map(m => m[1]);
  assert.equal(keys.length, (card.match(/<button\b/g) ?? []).length); assert.ok(keys.length >= 20, `${keys.length} presses`);
  for (const k of keys) assert.match(k, /^btn\b/);
  assert.match(css, /:root \{[^}]*--target: 44px/);
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const en = web('lang/en-frontier-play.mjs').split('\n'), said = [...src.matchAll(/\bLh?`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 90, `${said.length} lines read`);
  let english = 0;
  for (const s of said) {
    assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`) || l.includes(`"${key}":`));
    if (line) { english++; assert.doesNotMatch(line.slice(line.indexOf(key) + key.length), /wallet|connect|sign.?up/i, key); }
  }
  assert.ok(english >= 60, `${english} English lines read`);
});
