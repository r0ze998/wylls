// test-gaps-14: the player guide's Travelers button matches the page (#332 fix-loop33, verify-pr332 fix 5, ec8db18f2).
// #318's guide said "the Travelers button at the bottom left" / 「左下の「旅人」ボタン」; #332 moved the button to free map only
// (pickSlot: on a phone first just above the bottom card, on a wide screen first beside the "Playable demo" tag), hidden while
// covered, and the walking markers open a traveler too. Text only: the guides, travelhud.mjs and the EN table are READ, nothing
// is imported or run (no key code in reach).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const EN = read('../../docs/frontier/PLAY-DEMO.md'), JA = read('../../docs/frontier/PLAY-DEMO.ja.md');
const HUD = read('../demo/src/travelhud.mjs'), TABLE = read('../../permutation-server/web/lang/en-frontier-play.mjs');
// the Travelers section's "list" bullet (to the next bullet)
const bullet = (doc, head) => { const i = doc.indexOf(head); assert.ok(i >= 0, `the guide has ${head}`); const j = doc.indexOf('\n- **', i + 1); return doc.slice(i, j < 0 ? undefined : j).replace(/\s+/g, ' '); };

test('the guide (EN + JA) does not put the Travelers button at the bottom left; the page never does', () => {
  const en = bullet(EN, '- **The list.**'), ja = bullet(JA, '- **一覧**');
  assert.doesNotMatch(en, /bottom left|lower left/i, en);
  assert.doesNotMatch(ja, /左下/, ja);
  // (the page: no fixed bottom-left place — the button's CSS has no bottom, its place comes from pickSlot only)
  assert.doesNotMatch(/#demo-trav-list\{[^}]*\}/.exec(HUD)[0], /bottom:/);
  assert.match(HUD, /const at = pickSlot\(/);
});

test('the guide names the places pickSlot tries first, says it hides while covered, and that markers open a traveler', () => {
  const en = bullet(EN, '- **The list.**'), ja = bullet(JA, '- **一覧**');
  // the page: phone order [above, under, beside], wide screen with the tag only its home right of the tag (fix-chips-plate, Q-LP85-1 (a)), else [beside, under, above, …]
  assert.match(HUD, /pickSlot\(innerWidth < 760 \? \[above, under, beside\] : home \? \[homeAt\(\{ h \}\)\] : \[beside, under, above, \.\.\.next\]/);
  assert.match(en, /on a phone just above the card at the\s+bottom/);
  assert.match(en, /on a wide screen beside the "Playable demo" tag in the top row, its fixed place: it never moves onto the map/);
  assert.match(ja, /スマホでは下の札のすぐ上、広い画面では上の段の「体験版」の札の横が決まった場所で、地図の上へは動きません/);
  // (the tag's words as the page shows them: 体験版 → "Playable demo")
  assert.match(TABLE, /"体験版": "Playable demo",/);
  assert.match(en, /hidden while a card or drawer\s+covers that place/);
  assert.match(ja, /札や引き出しがその場所をふさいでいるあいだは消えます/);
  assert.match(HUD, /list\.classList\.toggle\('placed', !!at\)/, 'no place = not shown');
  assert.match(en, /the walking marker on the map opens a traveler too/);
  assert.match(ja, /地図の上を歩く旅人の印を押しても開きます/);
  assert.match(HUD, /el\.dataset\.dt = 'open'; el\.dataset\.id = id;/, 'a marker opens its traveler');
});

test('the button\'s words in the guide are the page\'s (EN + JA)', () => {
  const en = bullet(EN, '- **The list.**'), ja = bullet(JA, '- **一覧**');
  assert.match(HUD, /list: n => \(n \? `Travelers · \$\{n\} visiting` : 'Travelers'\)/);
  assert.match(HUD, /list: n => \(n \? `旅人・\$\{n\}人が来訪中` : '旅人'\)/);
  assert.match(en, /The "Travelers" button/);
  assert.match(en, /"Travelers · 1 visiting"/);
  assert.match(ja, /「旅人」ボタン/);
  assert.match(ja, /「旅人・1人が来訪中」/);
  assert.doesNotMatch(en + ja, /season|シーズン/i);
});
