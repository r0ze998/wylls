// p3-orderparts-phone-readability (2026-12-25): the shared order pieces (hud/orderparts.mjs) in the narrowest columns of the
// page. Measured in a browser by screens/orderparts-readable.screen.mjs (not run in CI); this holds, without a browser or a
// key, what those measurements rest on: which words are kept whole, and that nothing but the joiners was added to the text.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as OP from '../../permutation-server/web/frontier/hud/orderparts.mjs';
import { setTurnTerms, setWarLeft } from '../../permutation-server/web/frontier/clock.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { whole } from '../../permutation-server/web/lang/ja-lines.mjs';

const J = '\u2060', N = '\u00a0', joined = w => [...w.replace(' ', N)].join(J), plain = s => s.replaceAll(J, '').replaceAll(N, ' ');
const CODES = ['QueueFull', 'Promoting', 'WallsBusy', 'TopTier', 'AboveCap', 'Insufficient', 'NotFinal', 'NoReserve', 'Forming', 'Resting', 'Stamina', 'MarchSlots', 'AtHome', 'NoTargets', 'Explored', 'OnlyOne', 'HostInTransit'];
const X = { tier: 1, freeIn: 4_000, turn: 1_234, stamina: 3, need: 74, short: [{ r: 0, need: 39 }, { r: 2, need: 19 }] };
const lines = () => [...CODES.map(c => OP.whyText(c, X)), OP.whyText('AboveCap', { walls: true }), ...[0, 1, 2, 3, 4, 5, 6].map(OP.unitGood), OP.leftWords(4_000), OP.tookWords(4_000), OP.exploreResultWords(44), OP.exploreResultWords(null), OP.exploreResultLine(44), OP.exploreResultLine(null)];
afterEach(() => { setTurnTerms(false); setWarLeft(null); setLang('ja'); });

test('the words that broke on a phone or in the training card are held whole', () => {
  const has = (text, ...words) => { for (const w of words) assert.ok(whole(text).includes(joined(w)), `${w} in ${text}`); };
  has(OP.whyText('Resting', X), 'ターン', '休息');
  has(OP.whyText('Forming'), 'から', '動かせます');
  has(OP.whyText('HostInTransit'), '受け取る', '動かせません');
  has(OP.whyText('NoTargets'), 'となり', 'まだ', 'ありません');
  has(OP.whyText('Insufficient', X), '石材');
  has(OP.unitGood(5), '射撃', '1.5倍', '進軍', '時間', '半分');
  has(OP.unitGood(6), 'となり', '探索');
  has(OP.exploreResultWords(44), 'ターン', 'はじめ');
  setTurnTerms(true);
  assert.equal(whole(OP.leftWords(1_800)), `あと ${joined('3 ターン')}`, 'the number stays with its unit; the line may part after あと');
  setWarLeft(() => 1);
  has(OP.leftWords(1_800), '終わり', 'ません'); has(OP.tookWords(1_800), 'より', '長い');
});

test('the texts themselves are plain, and a narrow column can still break them between words', () => {
  for (const s of lines()) {
    assert.match(s, /\S/);
    // (they are also titles, labels a screen reader says, notices, and what other modules compare)
    assert.doesNotMatch(s, /[\u2060\u00a0\u00ad\u200b]/, s);
    const t = whole(s);
    assert.equal(plain(t), s);
    assert.doesNotMatch(t, /^\u2060|\u2060$|\u2060\u2060/, 'only between two letters');
    // no run without a break is wider than a phone's narrowest button (six letters; a number and its unit apart)
    for (const run of t.match(/(?:.\u2060)+./gu) ?? []) assert.ok(plain(run).replace(/^[\d,. ]+/, '').length <= 6, plain(run));
  }
  assert.equal(OP.whyText('Forming'), '編成中です。次のターンから動かせます');
  assert.equal(OP.unitGood(2), '騎兵。射撃に強い（1.5倍）。進軍の時間が半分。');
  // (a joiner here hides the break before 高く from the page's phrase rule: the line then ran out of the walls' token)
  assert.ok(whole(OP.whyText('AboveCap', { walls: true })).includes('これ以上高く'));
});

test('English is untouched', () => {
  setLang('en');
  for (const s of lines()) assert.equal(whole(s), s, s);
});

test('the columns that hold them take them through whole(), the bar\'s button for every text it is given', () => {
  const hand = readFileSync(new URL('../../permutation-server/web/frontier/hud/hand.mjs', import.meta.url), 'utf8');
  for (const s of ['const tookWords = secs => whole(tookSaid(secs)), unitGood = unit => whole(goodSaid(unit));', '<span class="hand-why">${wholeSpans(b.why)}</span>', '<span class="num">${whole(b.figure)}</span>', "${icon('hourglass')}${tookWords(o.secs)}</span>", '<span class="fan-why">${wholeSpans(own)}</span>', '<span class="unit-tok-good">${unitGood(unit)}</span>', '<span class="num">${whole(q.running ? leftWords(q.doneIn) :']) assert.equal(hand.split(s).length, 2, s);
});

test('the village drawer takes them held too (every reason, time and use of the shared list), as spans: its text stays as written', () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/screens/holding.mjs', import.meta.url), 'utf8');
  for (const s of ['${wholeSpans(tookWords(c.secs))}', '${wholeSpans(p.running ? leftWords(p.doneIn) : tookWords(p.secs))}', '${wholeSpans(shortWords(c.short))}', '${wholeSpans(shortWords(p.short))}', '${wholeSpans(shortWords(trainShort))}', '${wholeSpans(unitGood(x.unit))}', "${wholeSpans(whyText('QueueFull', { tier: Number(m.settled.tier ?? 0), freeIn }))}"]) assert.equal(src.split(s).length, 2, s);
  assert.doesNotMatch(src, /\$\{(?:tookWords|leftWords|shortWords|unitGood|whyText)\(/, 'none of them drawn bare');
});

test('a cost names itself to a screen reader, and what is short is marked by more than its colour', () => {
  const c = String(OP.costChips([60, 0, 20], [100, 0, 5]));
  assert.match(c, /role="img" aria-label="費用：[^"\u2060]+"/);
  assert.equal((c.match(/class="cost-i/g) ?? []).length, 2, 'only what is asked for');
  assert.equal((c.match(/cost-short/g) ?? []).length, 1);
});

test('no line asks for anything outside the game', () => {
  for (const l of ['ja', 'en']) { setLang(l); for (const s of lines()) assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i); }
});
