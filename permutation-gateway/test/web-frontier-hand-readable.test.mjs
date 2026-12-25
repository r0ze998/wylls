// p3-hand-phone-readability (2026-12-25): the action bar of the player's own village or host and its cards (hud/hand.mjs)
// at 390 px and 1440 px. Measured in a browser by screens/hand-readable.screen.mjs (not run in CI); this holds, without a
// browser or a key, the markup those measurements rest on.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as hand from '../../permutation-server/web/frontier/hud/hand.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/hand.mjs'), css = f => web(`frontier/${f}`).replace(/\/\*[\s\S]*?\*\//g, '');
const J = '\u2060';
const button = o => ({ id: 'keeps', icon: 'flag', word: 'x', act: 'hand-pop', data: { pop: 'keeps' }, figure: '1', why: null, hint: '', ...o });
const model = (buttons, o = {}) => ({ kind: 'village', key: 'v:0,0,0', name: 'Town', label: 'Town', sub: '', note: null, chips: [], buttons, orders: 0, ...o });
const bar = (buttons, o) => String(hand.renderHand(model(buttons, o)));
const phone = on => { globalThis.matchMedia = on === null ? undefined : q => ({ matches: on && q === '(max-width: 759px)' }); };
afterEach(() => { phone(null); delete globalThis.matchMedia; setLang('ja'); });

test('on a phone an English button word of 11 letters or more stands on two lines; a desktop parts only what is wider than its button', () => {
  const word = w => /<span class="hand-word">(.*?)<\/span>/.exec(bar([button({ word: w })]))[1];
  phone(true);
  assert.equal(word('March on a keep'), 'March on <br>a keep');
  assert.equal(word('Form a host'), 'Form a <br>host');
  assert.equal(word('Next host'), 'Next host');
  assert.equal(word('境界への道を準備'), '境界への道を準備');
  phone(false);
  assert.equal(word('March on a keep'), 'March on a keep');
  assert.equal(word('Prepare a boundary route'), 'Prepare a <br>boundary route');
});

test('in a button the Japanese words that broke are kept whole; the text is the same but for the joiners', () => {
  const fig = f => /<span class="num">(.*?)<\/span>/.exec(bar([button({ figure: f })]))[1], why = w => /<span class="hand-why">(.*?)<\/span>/.exec(bar([button({ why: w })]))[1];
  assert.equal(fig('72 ターンで奪取'), `72 ターンで奪${J}取`);
  assert.equal(why('控えの兵がいません：先に訓練しましょう'), `控えの兵がいません：先に訓練し${J}ま${J}し${J}ょ${J}う`);
  assert.equal(why('体力 3/74 — ターン 113 から'), `体力 3/74 — ターン 113 か${J}ら`);
  assert.equal(why('村が確定してからです'), '村が確定してからです', 'other words are not touched');
  assert.equal(why('Not enough stamina'), 'Not enough stamina');
});

test('the note and every card wrap Japanese between phrases, by a class the page already has and no inline style', () => {
  assert.match(bar([button()], { note: 'n', noteTone: 'why' }), /<div class="village-read"><p class="hand-note hand-note-why">n<\/p><\/div>/);
  assert.match(css('people/leaders.css'), /:lang\(ja\) :is\([^{]*\.village-read[,)][^{]*\{ word-break: auto-phrase; \}/);
  assert.doesNotMatch(bar([button()]), /hand-acts[^"]*village-read/, 'not the buttons: a phrase is wider than a phone\'s button and ran out of it');
  // the tile list of the walletless demo is laid out as the card's own children: not wrapped
  assert.match(src, /return !card \|\| \(model\.pop === 'build' && FS\?\.buildPick\) \? card : inPhrases\(card\);/);
});

test('a chip says a whole host; a title beside a place keeps its line; P and Q stay with their fields', () => {
  assert.match(bar([button()], { chips: [{ id: '1', unit: 4, text: '29,999 Crossbowmen', state: { text: '' }, ready: true }] }), /<bdi>29,999 Crossbowmen<\/bdi>/, 'not a span: a phone cuts a chip\'s span at 9em');
  assert.match(css('frontier.css'), /\.nowrap \{ white-space: nowrap; \}/);
  assert.ok(src.includes('<strong class="pop-title${sub ? \' nowrap\' : \'\'}">'));
  assert.ok(src.includes('<span class="nowrap">${L`集める場所：`}</span>'));
  for (const k of ['P', 'Q']) assert.ok(src.includes(`<label class="nowrap">${k} <input`), k);
  assert.ok(src.includes("replace('Crossbowman', 'Cross\\u00adbowman')"), 'the one English unit name wider than its column may part');
});
