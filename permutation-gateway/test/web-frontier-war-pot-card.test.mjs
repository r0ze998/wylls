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
    'Alliance record: kept 2, broke 1 · 0 matches → 67% · 1 match',
    'Pot 100 Demo USDC · Ember took it · my share 35 (+25)',
    'Ally share from Ember: 35% = +35',
    'At a real table, this would be real USDC',
    'My ally Ember — I guessed: The Mediator',
    'Ember was The Opportunist.',
    'Read the rulers: 4/5',
    'Play the same war → https://r0ze998.github.io/wylls/?war=1&seed=2841',
  ].join('\n'));
  assert.equal(SC.cardText(M({ l: 'ja', nation: 'Ember', pot: SC.potCard(pot, 4), rep: { ...REP0, kept: 1, broke: 0, to: { rate: 100, matches: 1 } }, ally: null })), [
    'Wylls — 戦争 #2841 · 15:00',
    'Emberを率いた · 2位',
    '協定 3 · 守った 2 · 裏切った 1',
    '同盟の履行：守った 1・破った 0・0戦 → 100%・1戦',
    'ポット 100 Demo USDC・私の受け取り 65（+55）',
    '同盟の取り分 Cinderへ 35%＝−35',
    '本番の卓なら、これが本物のUSDC',
    '同盟相手なし — ひとりで戦った。',
    '君主の見破り：4/5',
    '同じ戦争に挑む → https://r0ze998.github.io/wylls/?war=1&seed=2841',
  ].join('\n'));
  // a loser's row; a tie; no alliance formed (no rate after: "1 match")
  assert.match(SC.cardText(M({ pot: SC.potCard(paid([4]), 0) })), /\nPot 100 Demo USDC · Ember took it · my entry −10\n/);
  assert.match(SC.cardText(M({ pot: SC.potCard(paid([1, 2]), 2) })), /\nPot 100 Demo USDC · I took 50 \(\+40\)\n/);
  assert.match(SC.cardText(M({ rep: { kept: 0, broke: 0, from: { rate: null, matches: 0 }, to: { rate: null, matches: 1 } } })), /\nAlliance record: kept 0, broke 0 · 0 matches → 1 match\n/);
  // without a pot and a record: PR 6's seven lines, unchanged
  assert.equal(SC.cardText(M()).split('\n').length, 7);
});

test('filming mode: POT numbers, no currency word, no real-table line', () => {
  const pot = paid([4], [{ from: 4, to: 2, pct: 50 }]);
  for (const l of ['en', 'ja']) {
    const text = SC.cardText(M({ l, pot: SC.potCard(pot, 2), rep: REP0, film: true }));
    assert.doesNotMatch(text, /USDC|本物|real table/, `${l}: no currency word, no real-table line`);
    assert.match(text, /\nPOT 100[ ・]/, `${l}: "POT 100"`);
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
  assert.equal(SC.CARD_TEXT.ja.real, '本番の卓なら、これが本物のUSDC');
  assert.equal(SC.CARD_TEXT.en.real, 'At a real table, this would be real USDC');
});

test('the record: the player\'s repHistory row + the end tally (kept / broke), 0 matches → this war\'s rate', () => {
  const log = [{ kind: 'pact', bell: 10, a: 2, b: 4, pact: 1, what: 'ally', share: 35 }, { kind: 'pact', bell: 12, a: 2, b: 1, pact: 2, what: 'ally', share: 20 },
    { kind: 'betray', bell: 30, a: 2, b: 1, pact: 2, what: 'ally', share: 20 }];
  const past = [{ rate: 80, matches: 10 }, { rate: 90, matches: 20 }, { rate: null, matches: 0 }, null, { rate: 70, matches: 12 }, null];
  const hist = PE.repHistory(past, log, { posted: 0, end: 75 });
  const row = PA.tally(log, { over: true })[2];
  const r = SC.repCard(row, hist[2]);
  assert.deepEqual(r, { kept: 1, broke: 1, from: { rate: null, matches: 0 }, to: { rate: 50, matches: 1 } });
  assert.equal(SC.repLine(M({ rep: r })), 'Alliance record: kept 1, broke 1 · 0 matches → 50% · 1 match');
  assert.equal(SC.repCard(row, null), null);
  // a seat WITH a past (future-proof: the line reads both sides)
  assert.equal(SC.repLine(M({ rep: SC.repCard(PA.tally(log, { over: true })[4], hist[4]) })), `Alliance record: kept 1, broke 0 · 70% · 12 matches → ${hist[4].to.rate}% · 13 matches`);
});

test('the result screen\'s "Your result" box: pot row (data-pot), record, real-table line, seat button only when SEAT_URL is set; film hides both', () => {
  const pot = SC.potCard(paid([4], [{ from: 4, to: 2, pct: 35 }]), 2);
  const html = SC.mineHtml(M({ pot, rep: REP0 }));
  assert.match(html, /<section class="dw-yours" data-dw-yours="1"/);
  assert.match(html, /<p class="dw-yours-pot" data-pot="mine" data-pot-got="35000000" data-pot-net="25000000" data-pot-in="4:35:35000000" data-pot-out=""><b>Pot 100 Demo USDC · Ember took it · my share 35 \(\+25\)<\/b><span>Ally share from Ember: 35% = \+35<\/span><\/p>/);
  assert.match(html, /<p class="dw-yours-rep" data-rep-kept="2" data-rep-broke="1" data-rep-from="\/0" data-rep-to="67\/1">Alliance record: kept 2, broke 1 · 0 matches → 67% · 1 match<\/p>/);
  assert.match(html, /<p class="dw-real" data-pot="real">At a real table, this would be real USDC<\/p>/);
  assert.doesNotMatch(html, /dw-seat|<a /, 'SEAT_URL empty: no button');
  assert.equal(SC.SEAT_URL, '', 'the default: no address (r0ze supplies it, Q-POT6-1)');
  const withSeat = SC.mineHtml(M({ pot, rep: REP0 }), { seat: SC.seatHref('https://example.org/seat?x=1') });
  assert.match(withSeat, /<a href="https:\/\/example\.org\/seat\?x=1" target="_blank" rel="noopener noreferrer" data-dw-seat="1">Reserve a seat at a real table<\/a>/);
  const film = SC.mineHtml(M({ pot, rep: REP0, film: true }), { seat: 'https://example.org/seat' });
  assert.match(film, /data-film="1"><b>POT 100 · Ember took it/);
  assert.doesNotMatch(film, /USDC|dw-real|dw-seat/);
  assert.match(SC.mineHtml(M({ l: 'ja', pot, rep: REP0 })), /<h3 id="dw-yours-h">あなたの結果<\/h3>.*本番の卓なら、これが本物のUSDC/);
  assert.equal(SC.mineHtml(M()), '', 'no pot, no record: nothing');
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
  for (const s of ['Alliance record: kept 2, broke 1 · 0 matches → 67% · 1 match', 'Pot 100 Demo USDC · Ember took it · my share 35 (+25)', 'Ally share from Ember: 35% = +35', 'At a real table, this would be real USDC']) assert.ok(at(s), s);
  // every line inside the frame, and the lower lines above the timeline's tallest mark (552 − 34)
  for (const c of texts) assert.ok(c[3] > 40 && c[3] < 612, `${c[1]} at y ${c[3]}`);
  assert.ok(at('At a real table, this would be real USDC')[3] < 552 - 34, 'the real-table line clears the timeline');
  assert.ok(at('Play the same war: https://r0ze998.github.io/wylls/?war=1&seed=2841'));
  const b = rec();
  SC.drawCard(b.ctx, M({ pot, rep: REP0, film: true }));
  const bt = b.calls.filter(c => c[0] === 'fillText').map(c => c[1]);
  assert.ok(bt.includes('POT 100 · Ember took it · my share 35 (+25)'));
  assert.ok(!bt.some(s => /USDC/.test(s)), 'film: no currency word on the picture');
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
      const texts = a.calls.filter(c => c[0] === 'fillText'), band = a.calls.filter(c => c[0] === 'fillRect')[2];
      // card text = picture: every pot line of the text is on the picture, once
      for (const s of pl) assert.equal(texts.filter(c => c[1] === s).length, 1, `${l} ${allies.length} shares: ${s}`);
      for (const s of SC.cardText(m).split('\n').filter(x => pl.includes(x))) assert.ok(texts.some(c => c[1] === s), s);
      // every share line sits in the band, right of the pot row, inside the frame, and no two share the same spot
      const [, bx, by, bw, bh] = band, sh = pl.slice(1).map(s => texts.find(c => c[1] === s));
      for (const c of sh) { assert.ok(c[3] > by && c[3] <= by + bh, `${c[1]} y ${c[3]} in ${by}..${by + bh}`); assert.ok(c[2] >= 580 && c[2] + c[4] <= bx + bw, `${c[1]} x ${c[2]} w ${c[4]}`); }
      assert.equal(new Set(sh.map(c => `${c[2]},${c[3]}`)).size, sh.length);
      const row = texts.find(c => c[1] === pl[0]);
      if (sh.length) assert.ok(row[2] + row[4] <= Math.min(...sh.map(c => c[2])), 'the pot row ends before the shares begin');
    }
  }
  // six lines (a co-winner paid by / paying five) still fit: 3 rows × 2 columns
  const six = { total: 100 * U, entry: 10 * U, got: 0, net: -10 * U, mine: true, winners: [2], shareIn: [{ nation: 0, pct: 20, amt: U }], shareOut: [0, 1, 3, 4, 5].map(nation => ({ nation, pct: 20, amt: 20 * U })) };
  const a = rec(); SC.drawCard(a.ctx, M({ pot: six, rep: REP0 }));
  const ys = a.calls.filter(c => c[0] === 'fillText' && /^Ally share/.test(c[1])).map(c => c[3]);
  assert.equal(ys.length, 6); assert.equal(new Set(ys).size, 3);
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

// (live-playtest-1215, owner Q-LPT-3 (a)) m2 of that playtest: one truce accepted at T55, no alliance — the card said
// "Pacts 1 · kept 1" over "My record: kept 0" (alliances only). The pacts line now names its truces and the record line
// says it is the alliance record.
test('Q-LPT-3: the pacts line names its truces; the record line is the alliance record (EN / JA)', () => {
  const log = [{ kind: 'offer', bell: 100, a: 1, b: 0, what: 'truce' }, { kind: 'accept', bell: 100, a: 0, b: 1, what: 'truce' }, { kind: 'truce', bell: 100, a: 0, b: 1, pact: 24, end: 105 }];
  const st = SC.pactStats(log, 0);
  assert.deepEqual([st.pacts, st.truces, st.kept], [1, 1, 1]);
  const rep = { kept: 0, broke: 0, from: { rate: null, matches: 0 }, to: { rate: null, matches: 1 } };
  const en = SC.cardText(M({ stats: st, rep })), ja = SC.cardText(M({ l: 'ja', stats: st, rep }));
  assert.match(en, /\nPacts 1 \(1 truce\) · kept 1 · betrayed 0\n/);
  assert.match(en, /\nAlliance record: kept 0, broke 0 · 0 matches → 1 match\n/);
  assert.match(ja, /\n協定 1（停戦 1） · 守った 1 · 裏切った 0\n/);
  assert.match(ja, /\n同盟の履行：守った 0・破った 0・0戦 → 1戦\n/);
  // alliances only: the pacts line reads as before
  assert.match(SC.cardText(M()), /\nPacts 3 · kept 2 · betrayed 1\n/);
});

// (main-fixes-1216, D-online-match-18) #757's record line at a 100 % rate, "Alliance record: kept 1, broke 0 · 0 matches →
// 100% · 1 match", is 61 characters: the text card's own 60-character rule (pot-pr6-check). The text card now puts a
// record over CARD_LINE_MAX on two lines — the same words (Q-LPT-3 (a)), the separator between kept/broke and the rates
// becomes the break. A line that fits stays one line; the result box and the picture keep one line.
test('D-online-match-18: the record line fits the card at a 100 % rate and with long records (EN / JA)', () => {
  const at100 = { kept: 1, broke: 0, from: { rate: null, matches: 0 }, to: { rate: 100, matches: 1 } };
  assert.equal(SC.CARD_LINE_MAX, 60);
  assert.equal([...SC.repLine(M({ rep: at100 }))].length, 61);
  assert.deepEqual(SC.repLines(M({ rep: at100 })), ['Alliance record: kept 1, broke 0', '0 matches → 100% · 1 match']);
  assert.match(SC.cardText(M({ rep: at100 })), /\nPacts 3 · kept 2 · betrayed 1\nAlliance record: kept 1, broke 0\n0 matches → 100% · 1 match\nMy ally Ember/);
  // 60 characters exactly: one line, as before
  assert.deepEqual(SC.repLines(M({ rep: { ...at100, broke: 1, to: { rate: 50, matches: 1 } } })), ['Alliance record: kept 1, broke 1 · 0 matches → 50% · 1 match']);
  // Japanese: the same rule; the 100 % line is 30 characters, one line
  assert.deepEqual(SC.repLines(M({ l: 'ja', rep: at100 })), ['同盟の履行：守った 1・破った 0・0戦 → 100%・1戦']);
  // no record: no line
  assert.deepEqual(SC.repLines(M()), []);
  // every card line but the link ≤ 60, every record the page can show (kept/broke 0–20, rates 0–100, 0–999 matches)
  for (const l of ['en', 'ja']) for (const kept of [0, 1, 9, 20]) for (const broke of [0, 1, 9, 20]) for (const [fr, fm, tr, tm] of [[null, 0, 100, 1], [null, 0, null, 1], [67, 12, 100, 13], [100, 99, 100, 100], [33, 998, 100, 999]]) {
    const m = M({ l, pot: null, rep: { kept, broke, from: { rate: fr, matches: fm }, to: { rate: tr, matches: tm } } });
    const text = SC.cardText(m), lines = text.split('\n'), rls = SC.repLines(m);
    for (const x of lines) assert.ok(/https?:/.test(x) || [...x].length <= SC.CARD_LINE_MAX, `${l}: "${x}" (${[...x].length})`);
    assert.ok(text.includes(rls.join('\n')), 'the record\'s lines in the card, in order');
    assert.equal(rls.join(' ').replace(/[ ·・]/g, ''), SC.repLine(m).replace(/[ ·・]/g, ''), 'the same words as the one-line record');
  }
  // the result screen's box keeps the record on one line (it wraps by width)
  assert.ok(SC.mineHtml(M({ rep: at100 })).includes('>Alliance record: kept 1, broke 0 · 0 matches → 100% · 1 match</p>'));
});
