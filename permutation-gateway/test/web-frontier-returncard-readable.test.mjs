// p3-returncard-phone-readability (2026-12-25): the expedition return card (hud/returncard.mjs) is readable on a phone
// (390 px) and on a desktop. The layout is measured in a browser by screens/returncard-readable.screen.mjs (not run in CI);
// this file holds the markup and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const CARD = web('frontier/hud/returncard.mjs'), LEADERS = web('frontier/people/leaders.css');

test('the card keeps Japanese words whole: its section has the class that the phrase rule names', () => {
  const section = CARD.match(/<section class="([^"]+)" data-return-phase=/);
  assert.ok(section, 'the card is one section');
  assert.deepEqual(section[1].split(' ').sort(), ['expedition-return', 'village-read']);
  const rule = [...LEADERS.matchAll(/:lang\(ja\) :is\(([^)]*)\) \{([^}]*)\}/g)].find(m => m[1].split(',').some(s => s.trim() === '.village-read'));
  assert.ok(rule, 'people/leaders.css has a Japanese rule for .village-read');
  assert.match(rule[2], /word-break:\s*auto-phrase/);
});

test('the pages that draw the card load the sheet that holds that rule', () => {
  assert.match(web('frontier/index.html'), /people\/leaders\.css/);
});

test('the steps are a numbered list, and the closing line is drawn as a reason', () => {
  assert.match(CARD, /<ol>\$\{returning\.steps\.map\(/);
  assert.match(CARD, /<p class="pop-line pop-why">\$\{L`帰還の送信はまだ利用できません/);
});

test('the card never says wallet, connect or sign up', () => {
  assert.doesNotMatch(CARD, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
});
