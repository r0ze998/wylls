// p3-orderparts-phone-readability (2026-12-25): the shared order pieces (hud/orderparts.mjs) in the narrowest columns of the
// page. Measured in a browser by screens/orderparts-readable.screen.mjs (not run in CI); this holds, without a browser or a
// key, what those measurements rest on: which words are kept whole, and that nothing but the joiners was added to the text.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as OP from '../../permutation-server/web/frontier/hud/orderparts.mjs';
import { setTurnTerms, setWarLeft } from '../../permutation-server/web/frontier/clock.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const J = '\u2060', N = '\u00a0', joined = w => [...w.replace(' ', N)].join(J);
const CODES = ['QueueFull', 'Promoting', 'WallsBusy', 'TopTier', 'AboveCap', 'Insufficient', 'NotFinal', 'NoReserve', 'Forming', 'Resting', 'Stamina', 'MarchSlots', 'AtHome', 'NoTargets', 'Explored', 'OnlyOne', 'HostInTransit'];
const X = { tier: 1, freeIn: 4_000, turn: 1_234, stamina: 3, need: 74, short: [{ r: 0, need: 39 }, { r: 2, need: 19 }] };
const lines = () => [...CODES.map(c => OP.whyText(c, X)), OP.whyText('AboveCap', { walls: true }), ...[0, 1, 2, 3, 4, 5, 6].map(OP.unitGood), OP.leftWords(4_000), OP.tookWords(4_000), OP.exploreResultWords(44), OP.exploreResultWords(null), OP.exploreResultLine(44), OP.exploreResultLine(null)];
afterEach(() => { setTurnTerms(false); setWarLeft(null); setLang('ja'); });

test('the words that broke on a phone or in the training card are held whole', () => {
  const has = (text, ...words) => { for (const w of words) assert.ok(text.includes(joined(w)), `${w} in ${OP.plain(text)}`); };
  has(OP.whyText('Resting', X), 'ターン', '休息');
  has(OP.whyText('Forming'), 'から', '動かせます');
  has(OP.whyText('HostInTransit'), '受け取る', '動かせません');
  has(OP.whyText('NoTargets'), 'となり', 'まだ', 'ありません');
  has(OP.whyText('Insufficient', X), '石材');
  has(OP.unitGood(5), '射撃', '1.5倍', '進軍', '時間', '半分');
  has(OP.unitGood(6), 'となり', '探索');
  has(OP.exploreResultWords(44), 'ターン', 'はじめ');
  setTurnTerms(true);
  assert.equal(OP.leftWords(1_800), `あと ${joined('3 ターン')}`, 'the number stays with its unit; the line may part after あと');
  setWarLeft(() => 1);
  has(OP.leftWords(1_800), '終わり', 'ません'); has(OP.tookWords(1_800), 'より', '長い');
});

test('nothing else is in the text, and it can still break between words', () => {
  for (const s of lines()) {
    assert.match(s, /\S/);
    assert.doesNotMatch(OP.plain(s), /[\u2060\u00a0\u00ad\u200b]/);
    assert.doesNotMatch(s, /^\u2060|\u2060$|\u2060\u2060/, 'only between two letters');
    // no run without a break is wider than a phone's narrowest button (six letters; a number and its unit apart)
    for (const run of s.match(/(?:.\u2060)+./gu) ?? []) assert.ok(OP.plain(run).replace(/^[\d,. ]+/, '').length <= 6, OP.plain(run));
  }
  assert.equal(OP.plain(OP.whyText('Forming')), '編成中です。次のターンから動かせます');
  assert.equal(OP.plain(OP.unitGood(2)), '騎兵。射撃に強い（1.5倍）。進軍の時間が半分。');
  // (a joiner here hides the break before 高く from the page's phrase rule: the line then ran out of the walls' token)
  assert.ok(OP.whyText('AboveCap', { walls: true }).includes('これ以上高く'));
});

test('English is untouched; a plain length keeps its text', () => {
  assert.equal(OP.took(4_000), '1時間6分', 'took is part of other sentences: it joins nothing');
  setLang('en');
  for (const s of lines()) assert.equal(OP.plain(s), s, s);
});

test('a cost names itself to a screen reader, and what is short is marked by more than its colour', () => {
  const c = String(OP.costChips([60, 0, 20], [100, 0, 5]));
  assert.match(c, /role="img" aria-label="費用：[^"\u2060]+"/);
  assert.equal((c.match(/class="cost-i/g) ?? []).length, 2, 'only what is asked for');
  assert.equal((c.match(/cost-short/g) ?? []).length, 1);
});

test('no line asks for anything outside the game', () => {
  for (const l of ['ja', 'en']) { setLang(l); for (const s of lines()) assert.doesNotMatch(OP.plain(s), /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i); }
});
