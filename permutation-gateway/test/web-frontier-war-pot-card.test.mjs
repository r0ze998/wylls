// THE WAR's RESULT CARD + RESULT SCREEN with the PRIZE FROM WYLLS (Pot PR 6, spec ch.6 Pot PR 6; owner r0ze 2026-12-15 22:39
// JST, inbox 2026-12-15-2239: the pooled pot became a prize Wylls puts up — no entry fee, nobody pays anything):
//   - the prize row: who received the prize and what the player received, and the alliance shares passed on / received
//     (Pot PR 4's flow amounts) — no entry, no net, no minus sign on anything the player owns;
//   - the player's alliance record: kept / broke and the masked rate before → after (Pot PR 5 maskedRep / repHistory);
//   - the Pot PR 6 real-table line (「本番の卓なら、これが本物のUSDC」) is GONE: it implied a pooled real-money table;
//   - filming mode (?film=1): PRIZE numbers, no currency word, no seat button;
//   - the seat-reservation button (Q-POT6-1 ★ a; reworded, open Q-OM-4): only when SEAT_URL is set (empty), nothing sent;
//   - the War # (warhash.mjs) keeps the prize out (Q-POT1-3 a); the ?seed= challenge link is PR 6's.
// (File name kept: CI lists it.)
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
/** A paid prize: `winners`, `shares` [{from, to, pct}]. */
const paid = (winners, shares = []) => DP.prizeRecord(DP.DEMO_PRIZE, { nations: winners }, { shares });
const REP0 = { kept: 2, broke: 1, from: { rate: null, matches: 0 }, to: { rate: 67, matches: 1 } };
const M = (o = {}) => SC.cardModel({ l: 'en', no: 2841, turns: 75, turnSecs: 12, nation: 'Cinder', rank: 2, best: '', stats: { pacts: 3, kept: 2, betrayed: 1 },
  ally: { name: 'Ember', guess: 'The Mediator', truth: 'The Opportunist' }, score: { correct: 4, of: 5 }, link: 'https://r0ze998.github.io/wylls/?war=1&seed=2841', names: NAMES, ...o });
const BANNED = /wallet|ウォレット|connect|接続|sign.?up|登録|chain|チェーン|token|トークン|\bSOL\b|\bNFT\b|\bgas\b|ガス|crypto|暗号資産|blockchain|ブロックチェーン|hash|ハッシュ/i;
/** The text without the allowed prize words: "Demo USDC". */
const strip = s => s.replace(/Demo USDC/g, '');
/** The pooled-stake words that must never come back (owner 2026-12-15). */
const STAKE = /\b(pot|entry|stake|buy-?in|bet|wager|net)\b|takes all|took it|real table|real USDC|総取り|参加費|参加 |ポット|賭け|差し引き|本番の卓|本物のUSDC/i;

test('potCard: what the player received and the shares passed on / received, as the flow moved them (winner, ally, loser, a tie); no entry or net', () => {
  const prize = paid([4], [{ from: 4, to: 2, pct: 35 }]);
  assert.deepEqual(SC.potCard(prize, 4), { total: 100 * U, got: 65 * U, mine: true, winners: [4], shareIn: [], shareOut: [{ nation: 2, pct: 35, amt: 35 * U }] });
  assert.deepEqual(SC.potCard(prize, 2), { total: 100 * U, got: 35 * U, mine: false, winners: [4], shareIn: [{ nation: 4, pct: 35, amt: 35 * U }], shareOut: [] });
  assert.deepEqual(SC.potCard(prize, 0), { total: 100 * U, got: 0, mine: false, winners: [4], shareIn: [], shareOut: [] });
  const tie = SC.potCard(paid([1, 2]), 2);
  assert.equal(tie.got, 50 * U); assert.equal(tie.mine, true); assert.deepEqual(tie.winners, [1, 2]);
  assert.equal(SC.potCard(null, 2), null);
  assert.equal(SC.potCard(DP.prizeRecord(DP.DEMO_PRIZE, null), 2), null, 'an open prize: no row');
  assert.equal(SC.potCard(prize, null), null);
});

test('the text card: the record, the prize row, the shares — EN and JA, word for word; no real-table line', () => {
  const prize = paid([4], [{ from: 4, to: 2, pct: 35 }]);
  assert.equal(SC.cardText(M({ pot: SC.potCard(prize, 2), rep: REP0 })), [
    'Wylls — War #2841 · 15:00',
    'I ruled Cinder · 2nd',
    'Pacts 3 · kept 2 · betrayed 1',
    'Alliance record: kept 2, broke 1 · 0 matches → 67% · 1 match',
    'Prize from Wylls: 100 Demo USDC → Ember · my share 35',
    'Ally share from Ember: 35% = 35',
    'My ally Ember — I guessed: The Mediator',
    'Ember was The Opportunist.',
    'Read the rulers: 4/5',
    'Play the same war → https://r0ze998.github.io/wylls/?war=1&seed=2841',
  ].join('\n'));
  assert.equal(SC.cardText(M({ l: 'ja', nation: 'Ember', pot: SC.potCard(prize, 4), rep: { ...REP0, kept: 1, broke: 0, to: { rate: 100, matches: 1 } }, ally: null })), [
    'Wylls — 戦争 #2841 · 15:00',
    'Emberを率いた · 2位',
    '協定 3 · 守った 2 · 裏切った 1',
    '同盟の履行：守った 1・破った 0・0戦 → 100%・1戦',
    'Wyllsが出す賞金：100 Demo USDC → 私 65',
    '同盟の取り分 Cinderへ 35%＝35',
    '同盟相手なし — ひとりで戦った。',
    '君主の見破り：4/5',
    '同じ戦争に挑む → https://r0ze998.github.io/wylls/?war=1&seed=2841',
  ].join('\n'));
  // a loser's row (no "my entry −10" any more: nobody paid in); a tie; no alliance formed (no rate after: "1 match")
  assert.match(SC.cardText(M({ pot: SC.potCard(paid([4]), 0) })), /\nPrize from Wylls: 100 Demo USDC → Ember\n/);
  assert.match(SC.cardText(M({ pot: SC.potCard(paid([1, 2]), 2) })), /\nPrize from Wylls: 100 Demo USDC → me 50\n/);
  assert.match(SC.cardText(M({ rep: { kept: 0, broke: 0, from: { rate: null, matches: 0 }, to: { rate: null, matches: 1 } } })), /\nAlliance record: kept 0, broke 0 · 0 matches → 1 match\n/);
  // without a prize and a record: PR 6's seven lines, unchanged
  assert.equal(SC.cardText(M()).split('\n').length, 7);
  assert.equal('real' in SC.CARD_TEXT.en || 'real' in SC.CARD_TEXT.ja, false, 'the real-table line is gone');
  assert.equal('realLine' in SC, false);
});

test('filming mode: PRIZE numbers, no currency word', () => {
  const prize = paid([4], [{ from: 4, to: 2, pct: 50 }]);
  for (const l of ['en', 'ja']) {
    const text = SC.cardText(M({ l, pot: SC.potCard(prize, 2), rep: REP0, film: true }));
    assert.doesNotMatch(text, /USDC|本物|real table/, `${l}: no currency word, no real-table line`);
    assert.match(text, /\nPRIZE 100 → /, `${l}: "PRIZE 100"`);
  }
});

test('the text still pastes cleanly with the prize: plain text, every line but the link ≤ 60 characters, no banned or pooled-stake word, no amount below zero', () => {
  const prizes = [paid([4], [{ from: 4, to: 2, pct: 35 }]), paid([2], [{ from: 2, to: 5, pct: 20 }]), paid([0]), paid([1, 3], [{ from: 1, to: 2, pct: 50 }, { from: 3, to: 2, pct: 20 }]), paid([0, 1, 3], [{ from: 0, to: 2, pct: 50 }])];
  for (const l of ['en', 'ja']) for (const prize of prizes) for (const film of [false, true]) {
    const text = SC.cardText(M({ l, nation: 'Fjordal', names: ['Borealis', 'Borealis', 'Fjordal', 'Borealis', 'Borealis', 'Borealis'], pot: SC.potCard(prize, 2), rep: { kept: 3, broke: 2, from: { rate: null, matches: 0 }, to: { rate: 60, matches: 1 } }, film }));
    assert.doesNotMatch(text, /\p{Extended_Pictographic}/u);
    assert.doesNotMatch(text, /[\t<>*_`]/);
    for (const line of text.split('\n')) {
      assert.equal(line, line.trim());
      if (!/https?:/.test(line)) assert.ok([...line].length <= 60, `${l}: "${line}" ≤ 60`);
    }
    assert.doesNotMatch(strip(text), /USDC/, 'USDC only as "Demo USDC"');
    assert.doesNotMatch(strip(text), BANNED);
    assert.doesNotMatch(text, STAKE, `${l}: a pooled-stake word: ${text}`);
    assert.doesNotMatch(text, /[−-]\d/, `${l}: no amount below zero: ${text}`);
  }
  for (const l of ['en', 'ja']) for (const [k, v] of Object.entries(SC.CARD_TEXT[l])) {
    const s = typeof v === 'function' ? v.toString() : JSON.stringify(v, (kk, vv) => (typeof vv === 'function' ? vv.toString() : vv));
    assert.doesNotMatch(strip(s), BANNED, `${l}.${k}`);
  }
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

test('the result screen\'s "Your result" box: prize row (data-pot), record, seat button only when SEAT_URL is set; film hides it; no real-table line', () => {
  const prize = SC.potCard(paid([4], [{ from: 4, to: 2, pct: 35 }]), 2);
  const html = SC.mineHtml(M({ pot: prize, rep: REP0 }));
  assert.match(html, /<section class="dw-yours" data-dw-yours="1"/);
  assert.match(html, /<p class="dw-yours-pot" data-pot="mine" data-pot-got="35000000" data-pot-in="4:35:35000000" data-pot-out=""><b>Prize from Wylls: 100 Demo USDC → Ember · my share 35<\/b><span>Ally share from Ember: 35% = 35<\/span><\/p>/);
  assert.match(html, /<p class="dw-yours-rep" data-rep-kept="2" data-rep-broke="1" data-rep-from="\/0" data-rep-to="67\/1">Alliance record: kept 2, broke 1 · 0 matches → 67% · 1 match<\/p>/);
  assert.doesNotMatch(html, /dw-real|real table|data-pot-net/);
  assert.doesNotMatch(html, /dw-seat|<a /, 'SEAT_URL empty: no button');
  assert.equal(SC.SEAT_URL, '', 'the default: no address (r0ze supplies it, Q-POT6-1)');
  const withSeat = SC.mineHtml(M({ pot: prize, rep: REP0 }), { seat: SC.seatHref('https://example.org/seat?x=1') });
  assert.match(withSeat, /<a href="https:\/\/example\.org\/seat\?x=1" target="_blank" rel="noopener noreferrer" data-dw-seat="1">Reserve a seat in the full game<\/a>/);
  const film = SC.mineHtml(M({ pot: prize, rep: REP0, film: true }), { seat: 'https://example.org/seat' });
  assert.match(film, /data-film="1"><b>PRIZE 100 → Ember · my share 35/);
  assert.doesNotMatch(film, /USDC|dw-real|dw-seat/);
  const ja = SC.mineHtml(M({ l: 'ja', pot: prize, rep: REP0 }));
  assert.match(ja, /<h3 id="dw-yours-h">あなたの結果<\/h3>.*Wyllsが出す賞金：100 Demo USDC → Ember・私の取り分 35/);
  assert.doesNotMatch(ja, /本番の卓|本物のUSDC/);
  assert.equal(SC.mineHtml(M()), '', 'no prize, no record: nothing');
  // seatHref: https only (no http, javascript:, mailto:, relative, empty)
  for (const bad of ['', 'http://example.org/', 'javascript:alert(1)', 'mailto:a@b.c', '/seat', null, undefined]) assert.equal(SC.seatHref(bad), null, String(bad));
  assert.equal(SC.seatHref(), null);
});

test('drawCard with the prize: the record, the prize row, a share; no real-table line in either mode', () => {
  const rec = () => { const calls = []; const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 10 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => calls.push([k, ...a])), set: (o, k, v) => { calls.push([`=${String(k)}`, v]); return true; } }); return { ctx, calls }; };
  const prize = SC.potCard(paid([4], [{ from: 4, to: 2, pct: 35 }]), 2);
  const a = rec();
  SC.drawCard(a.ctx, M({ pot: prize, rep: REP0, events: [{ T: 10, kind: 'pact', mine: true }] }));
  const texts = a.calls.filter(c => c[0] === 'fillText');
  const at = s => texts.find(c => c[1] === s);
  for (const s of ['Alliance record: kept 2, broke 1 · 0 matches → 67% · 1 match', 'Prize from Wylls: 100 Demo USDC → Ember · my share 35', 'Ally share from Ember: 35% = 35']) assert.ok(at(s), s);
  assert.ok(!texts.some(c => /real table|real USDC/.test(c[1])), 'no real-table line on the picture');
  // every line inside the frame, and the lower lines above the timeline's tallest mark (552 − 34)
  for (const c of texts) assert.ok(c[3] > 40 && c[3] < 612, `${c[1]} at y ${c[3]}`);
  assert.ok(at('Prize from Wylls: 100 Demo USDC → Ember · my share 35')[3] < 552 - 34, 'the prize row clears the timeline');
  assert.ok(at('Play the same war: https://r0ze998.github.io/wylls/?war=1&seed=2841'));
  const b = rec();
  SC.drawCard(b.ctx, M({ pot: prize, rep: REP0, film: true }));
  const bt = b.calls.filter(c => c[0] === 'fillText').map(c => c[1]);
  assert.ok(bt.includes('PRIZE 100 → Ember · my share 35'));
  assert.ok(!bt.some(s => /USDC/.test(s)), 'film: no currency word on the picture');
});

test('demo-polish B-1: three or more shares — the picture draws EVERY line of the card text, inside the prize band; 105 % promised: the winner keeps 0 (never below zero)', () => {
  const rec = () => { const calls = []; const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 10 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => calls.push([k, ...a])), set: (o, k, v) => { calls.push([`=${String(k)}`, v]); return true; } }); return { ctx, calls }; };
  for (const [allies, first] of [[[0, 4, 5], 'Prize from Wylls: 100 Demo USDC → me 0'], [[0, 1, 3, 4, 5], 'Prize from Wylls: 100 Demo USDC → me 0'], [[0, 4], 'Prize from Wylls: 100 Demo USDC → me 30'], [[5], 'Prize from Wylls: 100 Demo USDC → me 65']]) {
    const prize = SC.potCard(paid([2], allies.map(to => ({ from: 2, to, pct: 35 }))), 2);
    for (const l of ['en', 'ja']) for (const film of [false, true]) {
      const m = M({ l, pot: prize, rep: REP0, film }), pl = SC.potLines(m), a = rec();
      assert.equal(pl.length, 1 + allies.length);
      if (l === 'en' && !film) assert.equal(pl[0], first);
      SC.drawCard(a.ctx, m);
      const texts = a.calls.filter(c => c[0] === 'fillText'), band = a.calls.filter(c => c[0] === 'fillRect')[2];
      // card text = picture: every prize line of the text is on the picture, once
      for (const s of pl) assert.equal(texts.filter(c => c[1] === s).length, 1, `${l} ${allies.length} shares: ${s}`);
      for (const s of SC.cardText(m).split('\n').filter(x => pl.includes(x))) assert.ok(texts.some(c => c[1] === s), s);
      // every share line sits in the band, right of the prize row, inside the frame, and no two share the same spot
      const [, bx, by, bw, bh] = band, sh = pl.slice(1).map(s => texts.find(c => c[1] === s));
      for (const c of sh) { assert.ok(c[3] > by && c[3] <= by + bh, `${c[1]} y ${c[3]} in ${by}..${by + bh}`); assert.ok(c[2] >= 580 && c[2] + c[4] <= bx + bw, `${c[1]} x ${c[2]} w ${c[4]}`); }
      assert.equal(new Set(sh.map(c => `${c[2]},${c[3]}`)).size, sh.length);
      const row = texts.find(c => c[1] === pl[0]);
      if (sh.length) assert.ok(row[2] + row[4] <= Math.min(...sh.map(c => c[2])), 'the prize row ends before the shares begin');
    }
  }
  // six lines (a co-winner paid by / paying five) still fit: 3 rows × 2 columns
  const six = { total: 100 * U, got: 0, mine: true, winners: [2], shareIn: [{ nation: 0, pct: 20, amt: U }], shareOut: [0, 1, 3, 4, 5].map(nation => ({ nation, pct: 20, amt: 20 * U })) };
  const a = rec(); SC.drawCard(a.ctx, M({ pot: six, rep: REP0 }));
  const ys = a.calls.filter(c => c[0] === 'fillText' && /^Ally share/.test(c[1])).map(c => c[3]);
  assert.equal(ys.length, 6); assert.equal(new Set(ys).size, 3);
});

test('wiring: the result screen builds the box and hands the card its prize, record and filming flag; nothing is sent; the War # keeps the prize out', async () => {
  const hud = await src('warresult-hud.mjs');
  assert.match(hud, /mineAt\.insertAdjacentHTML\('afterend', mineHtml\(mine\)\)/);
  assert.match(hud, /pot: mine\.pot \?\? null, rep: mine\.rep \?\? null, film: !!mine\.film, names: mine\.names \?\? \[\]/);
  assert.match(hud, /pot = potCard\(g\.prize, me\)/);
  assert.match(hud, /row = tally\(f\.log, \{ over: true \}\)\[me\]/);
  assert.match(hud, /const rep = repCard\(row, hist\?\.\[me\] \?\? null\)/);
  assert.doesNotMatch(hud, /\bfetch\(|sendBeacon|XMLHttpRequest/);
  const card = await src('sharecard.mjs');
  assert.doesNotMatch(card.replace(/^\s*\/\/.*$/gm, ''), /\bfetch\b|sendBeacon|XMLHttpRequest|WebSocket|<form|<input|mailto:|localStorage|e-?mail\b/i, 'the card asks no address, keeps nothing, sends nothing');
  const wh = await src('warhash.mjs');
  assert.doesNotMatch(wh.replace(/^\s*\/\/.*$/gm, ''), /\b(pot|prize)\b/, 'Q-POT1-3 a: the prize is not in the War #');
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

// (online-match-d) The #769 60-character rule on the PRIZE lines too: every prize line the page can make fits (the
// longest, "Prize from Wylls: 100 Demo USDC → 3 winners · my share 33.33", is exactly 60), and a longer one (a longer
// name) breaks at its last " · " / "・" — the same words, the separator becomes the line break; the link is exempt.
test('online-match-d: the prize lines keep the card\'s 60-character rule (EN / JA / ?film=1)', () => {
  const JA_NAMES = ['アステル', 'ボレアリス', 'シンダー', 'ダンマール', 'エンバー', 'フィヨルダル'];
  let longest = 0;
  for (const l of ['en', 'ja']) for (const film of [false, true]) for (const me of [0, 1, 2, 3, 4, 5])
    for (const winners of [[0], [1], [0, 1], [0, 1, 2], [1, 2, 3], [0, 1, 2, 3, 4, 5]]) for (const pct of [1, 33, 35, 50, 99, 100]) {
      const shares = [{ from: winners[0], to: me === winners[0] ? (me + 1) % 6 : me, pct }];
      const pot = SC.potCard(paid(winners, shares), me);
      if (!pot) continue;
      const m = M({ l, film, pot, rep: null, nation: (l === 'ja' ? JA_NAMES : NAMES)[me], names: l === 'ja' ? JA_NAMES : NAMES });
      for (const x of SC.potLines(m)) longest = Math.max(longest, [...x].length);
      for (const x of SC.cardText(m).split('\n')) assert.ok(/https?:/.test(x) || [...x].length <= SC.CARD_LINE_MAX, `${l}${film ? ' film' : ''}: "${x}" (${[...x].length})`);
    }
  assert.equal(longest, 60, 'the longest prize line today');
  assert.deepEqual(SC.fitLine('Prize from Wylls: 100 Demo USDC → 3 winners · my share 33.33'), ['Prize from Wylls: 100 Demo USDC → 3 winners · my share 33.33']);
  // a longer line: broken at the separator, the same words
  const long = M({ pot: SC.potCard(paid([0, 1, 2], [{ from: 0, to: 3, pct: 35 }]), 1), rep: null, names: ['Asterhold', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'] });
  const over = 'Prize from Wylls: 100 Demo USDC → 3 winners · my share 33.33 · and more';
  assert.deepEqual(SC.fitLine(over), ['Prize from Wylls: 100 Demo USDC → 3 winners · my share 33.33', 'and more']);
  assert.deepEqual(SC.fitLine('Wyllsが出す賞金：100 Demo USDC → 勝者3国・私の取り分 33.33・' + 'あ'.repeat(40)), ['Wyllsが出す賞金：100 Demo USDC → 勝者3国・私の取り分 33.33', 'あ'.repeat(40)]);
  assert.deepEqual(SC.fitLine('x'.repeat(70)), ['x'.repeat(70)], 'no break: one line');
  assert.ok(SC.cardText(long).split('\n').every(x => /https?:/.test(x) || [...x].length <= SC.CARD_LINE_MAX));
  // (verify-online-match-c) the card really runs its prize row through fitLine: with a longer winner name the row is 68
  // characters and breaks at its " · " (the JA row, 58, stays one line); without the fitLine call in cardText this fails
  const longWin = l => M({ l, nation: 'Dunmar', pot: SC.potCard(paid([0], [{ from: 0, to: 3, pct: 35 }]), 3), rep: null, names: ['Asterhold-by-the-Sea', ...NAMES.slice(1)] });
  assert.match(SC.cardText(longWin('en')), /\nPrize from Wylls: 100 Demo USDC → Asterhold-by-the-Sea\nmy share 35\n/);
});
