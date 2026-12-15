// THE WAR's RESULT CARD + RESULT SCREEN with the Demo USDC pot (Pot PR 6, owner r0ze 2026-12-13 18:09 JST, inbox
// 2026-12-13-1809; spec ch.6 「12/13追加」 Pot PR 6 「結果カードのポットの行、「本番の卓なら」の1行と席の予約」):
//   - the pot row: the player's payout (entry → payout, net) and the alliance shares paid / received (Pot PR 4's flow amounts);
//   - the player's alliance record: kept / broke and the masked rate before → after (Pot PR 5 maskedRep / repHistory);
//   - the one line 「本番の卓なら、これが本物のUSDC」 / "At a real table, this would be real USDC" — the only "USDC" outside
//     "Demo USDC" (r0ze 18:09); no wallet / connect / sign-up / chain / token / SOL / NFT / gas word anywhere;
//   - filming mode (?film=1): POT numbers, no currency word, no real-table line, no seat button;
//   - the seat reservation (Q-POT6-1 ★ a): a link to r0ze's page, SEAT_URL — empty by default = no button; nothing sent;
//   - the War # (warhash.mjs) keeps the pot out (Q-POT1-3 a); the ?seed= challenge link is PR 6's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as SC from '../demo/src/sharecard.mjs';
import * as DP from '../screens/demopot.mjs';
import * as PA from '../screens/demopact.mjs';
import * as PE from '../screens/demopersona.mjs';

const U = DP.USDC_UNIT;
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const src = f => readFile(new URL(`../demo/src/${f}`, import.meta.url), 'utf8');
/** A paid pot: `winners`, `shares` [{from, to, pct}]. */
const paid = (winners, shares = []) => DP.potRecord(DP.DEMO_POT, { nations: winners }, { shares });
const REP0 = { kept: 2, broke: 1, from: { rate: null, matches: 0 }, to: { rate: 67, matches: 1 } };
const M = (o = {}) => SC.cardModel({ l: 'en', no: 2841, turns: 75, turnSecs: 12, nation: 'Cinder', rank: 2, best: '', stats: { pacts: 3, kept: 2, betrayed: 1 },
  ally: { name: 'Ember', guess: 'The Mediator', truth: 'The Opportunist' }, score: { correct: 4, of: 5 }, link: 'https://r0ze998.github.io/wylls/?war=1&seed=2841', names: NAMES, ...o });
const BANNED = /wallet|ウォレット|connect|接続|sign.?up|登録|chain|チェーン|token|トークン|\bSOL\b|\bNFT\b|\bgas\b|ガス|crypto|暗号資産|blockchain|ブロックチェーン|hash|ハッシュ/i;
/** The text without the allowed pot words: "Demo USDC" and the exact real-table line. */
const strip = s => s.split(SC.CARD_TEXT.en.real).join('').split(SC.CARD_TEXT.ja.real).join('').replace(/Demo USDC/g, '');

test('potCard: the player\'s payout and the shares paid / received, as the flow moved them (winner, ally, loser, a tie)', () => {
  const pot = paid([4], [{ from: 4, to: 2, pct: 35 }]);
  assert.deepEqual(SC.potCard(pot, 4), { total: 100 * U, entry: 10 * U, got: 65 * U, net: 55 * U, mine: true, winners: [4], shareIn: [], shareOut: [{ nation: 2, pct: 35, amt: 35 * U }] });
  assert.deepEqual(SC.potCard(pot, 2), { total: 100 * U, entry: 10 * U, got: 35 * U, net: 25 * U, mine: false, winners: [4], shareIn: [{ nation: 4, pct: 35, amt: 35 * U }], shareOut: [] });
  assert.deepEqual(SC.potCard(pot, 0), { total: 100 * U, entry: 10 * U, got: 0, net: -10 * U, mine: false, winners: [4], shareIn: [], shareOut: [] });
  const tie = SC.potCard(paid([1, 2]), 2);
  assert.equal(tie.got, 50 * U); assert.equal(tie.mine, true); assert.deepEqual(tie.winners, [1, 2]);
  assert.equal(SC.potCard(null, 2), null);
  assert.equal(SC.potCard(DP.potRecord(DP.DEMO_POT, null), 2), null, 'an open pot: no row');
  assert.equal(SC.potCard(pot, null), null);
});

test('the text card: the record, the pot row, the shares, the real-table line — EN and JA, word for word', () => {
  const pot = paid([4], [{ from: 4, to: 2, pct: 35 }]);
  assert.equal(SC.cardText(M({ pot: SC.potCard(pot, 2), rep: REP0 })), [
    'Wylls — War #2841 · 15:00',
    'I ruled Cinder · 2nd',
    'Pacts 3 · kept 2 · betrayed 1',
    'My record: kept 2, broke 1 · 0 matches → 67% · 1 match',
    'My ally Ember — I guessed: The Mediator',
    'Ember was The Opportunist.',
    'Read the rulers: 4/5',
    'Play the same war → https://r0ze998.github.io/wylls/?war=1&seed=2841',
  ].join('\n'));
  assert.equal(SC.cardText(M({ l: 'ja', nation: 'Ember', pot: SC.potCard(pot, 4), rep: { ...REP0, kept: 1, broke: 0, to: { rate: 100, matches: 1 } }, ally: null })), [
    'Wylls — 戦争 #2841 · 15:00',
    'Emberを率いた · 2位',
    '協定 3 · 守った 2 · 裏切った 1',
    '私の履行：守った 1・破った 0・0戦 → 100%・1戦',
    '同盟相手なし — ひとりで戦った。',
    '君主の見破り：4/5',
    '同じ戦争に挑む → https://r0ze998.github.io/wylls/?war=1&seed=2841',
  ].join('\n'));
  // a loser's row; a tie; no alliance formed (no rate after: "1 match")
  assert.doesNotMatch(SC.cardText(M({ pot: SC.potCard(paid([4]), 0) })), /USDC|pot|entry|Pot /i);
  assert.doesNotMatch(SC.cardText(M({ pot: SC.potCard(paid([1, 2]), 2) })), /USDC|pot|entry|Pot /i);
  assert.match(SC.cardText(M({ rep: { kept: 0, broke: 0, from: { rate: null, matches: 0 }, to: { rate: null, matches: 1 } } })), /\nMy record: kept 0, broke 0 · 0 matches → 1 match\n/);
  // without a pot and a record: PR 6's seven lines, unchanged
  assert.equal(SC.cardText(M()).split('\n').length, 7);
});

test('filming mode: POT numbers, no currency word, no real-table line', () => {
  const pot = paid([4], [{ from: 4, to: 2, pct: 50 }]);
  for (const l of ['en', 'ja']) {
    const text = SC.cardText(M({ l, pot: SC.potCard(pot, 2), rep: REP0, film: true }));
    assert.doesNotMatch(text, /USDC|本物|real table|POT /, `${l}: the card names no pot`);
    assert.equal(SC.realLine(M({ l, pot: SC.potCard(pot, 2), film: true })), '');
  }
  assert.equal(SC.realLine(M({ pot: null })), '', 'no pot: no line');
});

test('the text still pastes cleanly with the pot: plain text, every line but the link ≤ 60 characters, no banned word', () => {
  const pots = [paid([4], [{ from: 4, to: 2, pct: 35 }]), paid([2], [{ from: 2, to: 5, pct: 20 }]), paid([0]), paid([1, 3], [{ from: 1, to: 2, pct: 50 }, { from: 3, to: 2, pct: 20 }])];
  for (const l of ['en', 'ja']) for (const pot of pots) for (const film of [false, true]) {
    const text = SC.cardText(M({ l, nation: 'Fjordal', names: ['Borealis', 'Borealis', 'Fjordal', 'Borealis', 'Borealis', 'Borealis'], pot: SC.potCard(pot, 2), rep: { kept: 3, broke: 2, from: { rate: null, matches: 0 }, to: { rate: 60, matches: 1 } }, film }));
    assert.doesNotMatch(text, /\p{Extended_Pictographic}/u);
    assert.doesNotMatch(text, /[\t<>*_`]/);
    for (const line of text.split('\n')) {
      assert.equal(line, line.trim());
      if (!/https?:/.test(line)) assert.ok([...line].length <= 60, `${l}: "${line}" ≤ 60`);
    }
    assert.doesNotMatch(strip(text), /USDC/, 'USDC only as "Demo USDC" or in the real-table line');
    assert.doesNotMatch(strip(text), BANNED);
  }
  for (const l of ['en', 'ja']) for (const [k, v] of Object.entries(SC.CARD_TEXT[l])) {
    const s = typeof v === 'function' ? v.toString() : JSON.stringify(v, (kk, vv) => (typeof vv === 'function' ? vv.toString() : vv));
    assert.doesNotMatch(strip(s), BANNED, `${l}.${k}`);
  }
  assert.equal(SC.realLine(M({ pot: SC.potCard(paid([4]), 2) })), '');
});

test('the record: the player\'s repHistory row + the end tally (kept / broke), 0 matches → this war\'s rate', () => {
  const log = [{ kind: 'pact', bell: 10, a: 2, b: 4, pact: 1, what: 'ally', share: 35 }, { kind: 'pact', bell: 12, a: 2, b: 1, pact: 2, what: 'ally', share: 20 },
    { kind: 'betray', bell: 30, a: 2, b: 1, pact: 2, what: 'ally', share: 20 }];
  const past = [{ rate: 80, matches: 10 }, { rate: 90, matches: 20 }, { rate: null, matches: 0 }, null, { rate: 70, matches: 12 }, null];
  const hist = PE.repHistory(past, log, { posted: 0, end: 75 });
  const row = PA.tally(log, { over: true })[2];
  const r = SC.repCard(row, hist[2]);
  assert.deepEqual(r, { kept: 1, broke: 1, from: { rate: null, matches: 0 }, to: { rate: 50, matches: 1 } });
  assert.equal(SC.repLine(M({ rep: r })), 'My record: kept 1, broke 1 · 0 matches → 50% · 1 match');
  assert.equal(SC.repCard(row, null), null);
  // a seat WITH a past (future-proof: the line reads both sides)
  assert.equal(SC.repLine(M({ rep: SC.repCard(PA.tally(log, { over: true })[4], hist[4]) })), `My record: kept 1, broke 0 · 70% · 12 matches → ${hist[4].to.rate}% · 13 matches`);
});

test('the result screen\'s "Your result" box: pot row (data-pot), record, real-table line, seat button only when SEAT_URL is set; film hides both', () => {
  const pot = SC.potCard(paid([4], [{ from: 4, to: 2, pct: 35 }]), 2);
  const html = SC.mineHtml(M({ pot, rep: REP0 }));
  assert.match(html, /<section class="dw-yours" data-dw-yours="1"/);
  assert.doesNotMatch(html, /data-pot|USDC|POT |dw-real|dw-seat|entry|pot/);
  assert.match(html, /<p class="dw-yours-rep" data-rep-kept="2" data-rep-broke="1" data-rep-from="\/0" data-rep-to="67\/1">My record: kept 2, broke 1 · 0 matches → 67% · 1 match<\/p>/);
  assert.equal(SC.SEAT_URL, '', 'the default: no address (r0ze supplies it, Q-POT6-1)');
  const film = SC.mineHtml(M({ pot, rep: REP0, film: true }));
  assert.doesNotMatch(film, /USDC|POT |dw-real|dw-seat|data-pot/);
  assert.match(SC.mineHtml(M({ l: 'ja', pot, rep: REP0 })), /<h3 id="dw-yours-h">あなたの結果<\/h3>/);
  assert.doesNotMatch(SC.mineHtml(M({ l: 'ja', pot, rep: REP0 })), /USDC|ポット|本番の卓/);
  assert.equal(SC.mineHtml(M()), '', 'no record: nothing');
  // seatHref: https only (no http, javascript:, mailto:, relative, empty)
  for (const bad of ['', 'http://example.org/', 'javascript:alert(1)', 'mailto:a@b.c', '/seat', null, undefined]) assert.equal(SC.seatHref(bad), null, String(bad));
  assert.equal(SC.seatHref(), null);
});

test('drawCard with the pot: the record, the pot row, a share, the real-table line; filming mode draws no real-table line', () => {
  const rec = () => { const calls = []; const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 10 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => calls.push([k, ...a])), set: (o, k, v) => { calls.push([`=${String(k)}`, v]); return true; } }); return { ctx, calls }; };
  const pot = SC.potCard(paid([4], [{ from: 4, to: 2, pct: 35 }]), 2);
  const a = rec();
  SC.drawCard(a.ctx, M({ pot, rep: REP0, events: [{ T: 10, kind: 'pact', mine: true }] }));
  const texts = a.calls.filter(c => c[0] === 'fillText');
  const at = s => texts.find(c => c[1] === s);
  assert.ok(at('My record: kept 2, broke 1 · 0 matches → 67% · 1 match'), 'the record is on the picture');
  for (const s of texts.map(c => c[1])) assert.doesNotMatch(String(s), /USDC|POT |real table|took it|my share|my entry/);
  for (const c of texts) assert.ok(c[3] > 40 && c[3] < 612, `${c[1]} at y ${c[3]}`);
  assert.ok(at('Play the same war: https://r0ze998.github.io/wylls/?war=1&seed=2841'));
  const b = rec();
  SC.drawCard(b.ctx, M({ pot, rep: REP0, film: true }));
  const bt = b.calls.filter(c => c[0] === 'fillText').map(c => c[1]);
  assert.ok(!bt.some(s => /USDC|POT /.test(s)), 'film: no pot line on the picture');
});

test('demo-polish B-1 / B-2: three or more shares — the picture draws EVERY line of the card text, inside the pot band; 105 % promised shows payout 0 (−10)', () => {
  const rec = () => { const calls = []; const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 10 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => calls.push([k, ...a])), set: (o, k, v) => { calls.push([`=${String(k)}`, v]); return true; } }); return { ctx, calls }; };
  for (const [allies, first] of [[[0, 4, 5], 'Pot 100 Demo USDC · I took 0 (−10)'], [[0, 1, 3, 4, 5], 'Pot 100 Demo USDC · I took 0 (−10)'], [[0, 4], 'Pot 100 Demo USDC · I took 30 (+20)'], [[5], 'Pot 100 Demo USDC · I took 65 (+55)']]) {
    const pot = SC.potCard(paid([2], allies.map(to => ({ from: 2, to, pct: 35 }))), 2);
    for (const l of ['en', 'ja']) for (const film of [false, true]) {
      const m = M({ l, pot, rep: REP0, film }), pl = SC.potLines(m), a = rec();
      assert.equal(pl.length, 1 + allies.length);
      if (l === 'en' && !film) assert.equal(pl[0], first);
      SC.drawCard(a.ctx, m);
      const texts = a.calls.filter(c => c[0] === 'fillText').map(c => c[1]);
      for (const s of pl) assert.equal(texts.filter(x => x === s).length, 0, `${l}: the picture hides ${s}`);
      assert.doesNotMatch(SC.cardText(m), /USDC|POT |ポット|本番の卓/);
    }
  }
});

test('wiring: the result screen builds the box and hands the card its pot, record and filming flag; nothing is sent; the War # keeps the pot out', async () => {
  const hud = await src('warresult-hud.mjs');
  assert.match(hud, /mineAt\.insertAdjacentHTML\('afterend', mineHtml\(mine\)\)/);
  assert.match(hud, /pot: mine\.pot \?\? null, rep: mine\.rep \?\? null, film: !!mine\.film, names: mine\.names \?\? \[\]/);
  assert.match(hud, /row = tally\(f\.log, \{ over: true \}\)\[me\]/);
  assert.match(hud, /const rep = repCard\(row, hist\?\.\[me\] \?\? null\)/);
  assert.doesNotMatch(hud, /\bfetch\(|sendBeacon|XMLHttpRequest/);
  const card = await src('sharecard.mjs');
  assert.doesNotMatch(card.replace(/^\s*\/\/.*$/gm, ''), /\bfetch\b|sendBeacon|XMLHttpRequest|WebSocket|<form|<input|mailto:|localStorage|e-?mail\b/i, 'the card asks no address, keeps nothing, sends nothing');
  const wh = await src('warhash.mjs');
  assert.doesNotMatch(wh.replace(/^\s*\/\/.*$/gm, ''), /\bpot\b/, 'Q-POT1-3 a: the pot is not in the War #');
  // goalhud imports none of it: the first load is unchanged (the war's result chunk only)
  const goal = await src('goalhud.mjs');
  assert.doesNotMatch(goal, /sharecard\.mjs/);
});
