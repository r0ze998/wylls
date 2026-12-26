// p3-hand-phone-readability (2026-12-25): the action bar of the player's own village or host and its cards (hud/hand.mjs)
// at 390 px and 1440 px. Measured in a browser by screens/hand-readable.screen.mjs (not run in CI); this holds, without a
// browser or a key, the markup those measurements rest on.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as hand from '../../permutation-server/web/frontier/hud/hand.mjs';
import { setLang, EN } from '../../permutation-server/web/lang.mjs';
import { unparted } from '../../permutation-server/web/lang/ja-lines.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/hand.mjs'), css = f => web(`frontier/${f}`).replace(/\/\*[\s\S]*?\*\//g, '');
/** A word as a narrow column has it (lang/ja-lines.mjs). */
const joined = w => [...w.replace(' ', '\u00a0')].join('\u2060');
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

test('a reason read back from its button is the text as written: app.mjs refuseInPlace says it in the live line, and finds its English by it', () => {
  const read = h => h.replace(/<[^>]+>/g, ''), why = w => read(/<span class="hand-why">(.*?)<\/span>(?=\s*<\/button>)/s.exec(bar([button({ why: w })]))[1]);
  for (const w of ['村が確定してからです', '全員編成済み：訓練で次の一隊へ', '控えの兵がいません：先に訓練しましょう']) { assert.equal(why(w), w); assert.notEqual(EN[why(w)], undefined, `${w} has an English entry`); }
});

test('in a button the Japanese words that broke are kept whole; its title says the text as it is', () => {
  const fig = f => /<span class="num">(.*?)<\/span>/.exec(bar([button({ figure: f })]))[1], why = w => /<span class="hand-why">(.*?)<\/span>(?=\s*<\/button>)/s.exec(bar([button({ why: w })]))[1], held = w => `<span class="nowrap">${w}</span>`;
  assert.equal(fig('72 ターンで奪取'), `${joined('72 ターン')}で${joined('奪取')}`); assert.equal(fig('あと 1時間59分'), `あと ${joined('1時間')}${joined('59分')}`, 'a time may turn between its hours and its minutes only');
  // (the words of the bar, #965, and of the shared order pieces, #984, are one list: 「いません」 stands in both)
  assert.equal(why('控えの兵がいません：先に訓練しましょう'), `${held('控え')}の兵が${held('いません')}：${held('先に')}${held('訓練')}${held('しましょう')}`);
  assert.equal(why('体力 3/74 — ターン 113 から'), `${held('体力')} 3/74 — ${held('ターン')} 113 ${held('から')}`);
  assert.equal(why('Not enough stamina'), 'Not enough stamina');
  assert.match(bar([button({ why: '先に訓練しましょう' })]), / title="先に訓練しましょう"/, 'a title is not a narrow column');
});

test('on a phone the row of how many to train fits its card: a smaller gap and smaller keys, and the middle preset gives way on the narrowest', () => {
  const sheet = css('conquest-hand.css'), part = w => sheet.split('\n@media ').filter(b => b.startsWith(`(max-width: ${w}px)`)).join('\n');
  assert.match(part(409), /\.hand-pop \.pop-count \.pop-n \{ flex: none; min-width: 3\.5em; white-space: nowrap; \}/, 'the number is never squeezed');
  assert.match(part(409), /\.hand-pop \.pop-presets \.btn \{ padding-inline: 6px; \}/);
  assert.match(part(349), /\.hand-pop \.pop-presets \.btn:nth-child\(2\):nth-last-child\(2\) \{ display: none; \}/, 'the middle one of three gives way: + from 100 gives the same');
  assert.doesNotMatch(part(349), /flex-wrap/, 'one line: a second one takes the room of the troops on a low phone');
  assert.match(css('frontier.css'), /\.pop-presets \.btn \{ min-width: 44px; \}/, 'a finger\'s width stays');
});

test('the explore card keeps a count and its counter together: 「あと 3 / 回」 at 360 px', () => {
  assert.equal(unparted('はじめの探索はあと 3 回、必ず功績 4 を得ます。').map(String).join('|'), 'はじめの探索はあと |<span class="nowrap">3 回</span>|、必ず功績 4 を得ます。');
  assert.match(src, /unparted\(L`はじめの探索はあと \$\{floor\} 回、必ず功績 4 を得ます。`\)/);
});

test('the note and every card wrap Japanese between phrases, by a rule of the sheet and with no box of their own', () => {
  const out = bar([button()], { note: 'n', noteTone: 'why' });
  assert.match(out, /<\/div>\s*<p class="hand-note hand-note-why">n<\/p>/, 'the note is the bar\'s own child');
  assert.doesNotMatch(src, /village-read/);
  const rule = /:lang\(ja\) :is\(([^{]*)\) \{ word-break: auto-phrase; \}/.exec(css('people/leaders.css'))?.[1].split(',').map(s => s.trim()) ?? [];
  assert.ok(rule.includes('.hand-note') && rule.includes('.hand-pop'), rule.join(' '));
  for (const s of ['.hand', '.hand-acts', '.hand-btn', '#hand']) assert.ok(!rule.includes(s), `not ${s}: a phrase is wider than a phone's button and ran out of it`);
});

test('a chip says a whole host; a title beside a place keeps its line; P and Q stay with their fields', () => {
  assert.match(bar([button()], { chips: [{ id: '1', unit: 4, text: '29,999 Crossbowmen', state: { text: '' }, ready: true }] }), /<bdi>29,999 Crossbowmen<\/bdi>/, 'not a span: a phone cuts a chip\'s span at 9em');
  assert.match(css('frontier.css'), /\.nowrap \{ white-space: nowrap; \}/);
  // (five letters held whole are wider than a key of the bar on a phone narrower than 360 px: they may part there)
  assert.match(css('frontier.css').split('\n@media ').filter(b => b.startsWith('(max-width: 359px)')).join('\n'), /\.hand-why \.nowrap \{ white-space: normal; \}/);
  assert.ok(src.includes('<strong class="pop-title${sub ? \' nowrap\' : \'\'}">'));
  assert.ok(src.includes('<span class="nowrap">${L`集める場所：`}</span>'));
  for (const k of ['P', 'Q']) assert.ok(src.includes(`<label class="nowrap">${k} <input`), k);
  assert.ok(src.includes("replace('Crossbowman', 'Cross\\u00adbowman')"), 'the one English unit name wider than its column may part');
});
