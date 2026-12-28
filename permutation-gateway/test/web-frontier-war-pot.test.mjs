// THE WAR's PRIZE FROM WYLLS (owner r0ze 2026-12-15 22:39 JST, inbox 2026-12-15-2239 「Potは「Wyllsが出す賞金」の表示に変えて、
// 参加費はなしにする」; it replaced Pot PR 1's pooled table): Wylls puts up 100 Demo USDC, the winner receives it, and NOBODY
// PAYS ANYTHING — no entry, no stake, no net, no amount below zero. Keyless: the sample world is made with the keyless
// viewer and signs nothing; the player joins through the world's own test instruction. (File name kept: CI lists it.)
//   - the pure module (screens/demopot.mjs): the amount in one place, base units (USDC's 6 decimals), the equal split of a
//     shared first place (Q-POT1-1 ★: the remainder to the lowest nation index), the share promises (Pot PR 2; r0ze 22:48 Q-OM-1 (a));
//   - NOBODY IS EVER DEBITED: every paid amount ≥ 0 and the paid amounts add up to exactly the prize, for every winner set
//     and every share list (a property run) and in the war world over many seeds;
//   - the world (screens/liveworld.mjs goalRecord `prize`): open from the start, paid to the result's winners (a path's
//     first, a same-turn tie, the time-up's first place — Q-SW1-3), the same seed → the same prize, a save's replay → the
//     same prize, and the prize never changes who wins (another amount, the same result); the classic world has none;
//   - the page (demo/src/pothud.mjs through goalhud.mjs): the card's line (under the card's header, above the strip) at the
//     start and after the result, the result screen's prize line; "Demo USDC" is the only crypto-ish word, only inside
//     data-pot; no entry / stake / pot / takes-all word.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as DP from '../screens/demopot.mjs';
import { createClock, createRecorder, readSave, replay } from '../demo/src/save.mjs';
import { usdc, prizeModel, potLineHtml, potSettleHtml, PRIZE_TEXT } from '../demo/src/pothud.mjs';
import { cardModel, cardHtml, TEXT } from '../demo/src/goalhud.mjs';

const TURN = 12, U = DP.USDC_UNIT;
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
const hand = () => { let t = 0; const c = createClock(() => t); return { c, move: ms => { t += ms; } }; };
const make = async (wall, { seed = 1, war = true } = {}) => createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
  turn: TURN, delay: 3, landMs: 400, wall, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, seed, pacts: attachPacts,
  ...(war ? { war } : { camps: true, travelers: true }) });
/** A page-like world on a hand-moved clock, the player joined as `nation`. */
async function world({ seed = 1, war = true, nation = 2 } = {}) {
  let real = 1_000_000;
  const live = await make(() => real, { seed, war });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  const before = live.goal();
  assert.ok(live.testPlay.join(nation, null).ok);
  return { live, step, before };
}
const toResult = (w, max = 90) => { for (let k = 0; k < max && !w.live.goal().result; k++) w.step(TURN * 1000); return w.live.goal(); };
/** War numbers that no path reaches in 75 turns: the match can only end on time. */
const SLOW = { science: { cost: 100_000 }, economy: { cost: [100_000, 100_000, 100_000] }, exploration: { aiFromBells: 999 }, diplomacy: { firstSession: 999 } };
const sum = a => a.reduce((x, y) => x + y, 0);
// every crypto word the demo bans; the prize UI may say "Demo USDC" (r0ze 2026-12-13 18:09) — and nothing else of these
const CRYPTO = /\b(wallet|token|crypto|blockchain|NFT|Solana|USDC|on-chain|lamports?|SOL|gas|connect|sign[- ]?up|chain)\b|ウォレット|トークン|暗号資産|ブロックチェーン|チェーン|ガス|登録|接続/i;
const potFree = html => html.replace(/Demo USDC/g, '');
// the pooled-stake words that must never come back on a player surface (owner 2026-12-15: no entry fee, no winner-takes-all)
const STAKE = /\b(pot|entry|entries|stake|stakes|buy-?in|bet|wager|net)\b|takes all|総取り|参加費|参加 \d|ポット|賭け|差し引き|本番の卓/i;

// ------------------------------------------------------------------ the pure module
test('DEMO_PRIZE: 100 Demo USDC put up by Wylls (the earlier table\'s 6 × 10 + 40), in USDC base units; prizeRules overrides with whole numbers only; no entry anywhere', () => {
  assert.deepEqual({ ...DP.DEMO_PRIZE }, { seats: 6, amount: 100 });
  assert.equal(DP.DEMO_PRIZE.amount, 6 * 10 + 40, 'the same total a player saw before; only who pays changed');
  assert.ok(Object.isFrozen(DP.DEMO_PRIZE));
  assert.equal(DP.USDC_UNIT, 1_000_000);
  assert.equal(DP.prizeTotal(), 100 * U);
  assert.equal(DP.prizeTotal(DP.prizeRules({ amount: 60 })), 60 * U);
  assert.deepEqual({ ...DP.prizeRules({ amount: -1, seats: 9 }) }, { ...DP.DEMO_PRIZE }, 'a bad value keeps DEMO_PRIZE\'s');
  assert.deepEqual({ ...DP.prizeRules({ amount: 1.5 }) }, { ...DP.DEMO_PRIZE });
  assert.deepEqual({ ...DP.prizeRules(true) }, { ...DP.DEMO_PRIZE });
  assert.deepEqual({ ...DP.prizeRules({ entry: 10, bonus: 40 }) }, { ...DP.DEMO_PRIZE }, 'the old pooled keys mean nothing');
  assert.deepEqual([...DP.SHARE_PCTS], [20, 35, 50]);
  for (const k of ['DEMO_POT', 'potRules', 'potTotal', 'potRecord', 'splitPot']) assert.equal(k in DP, false, `${k} is gone`);
});

test('the prize goes to the winner; a shared first splits it equally, the remainder to the lowest nation index (Q-POT1-1 ★); nobody → nothing', () => {
  const T = DP.prizeTotal();
  assert.deepEqual(DP.splitPrize(T, [3]), [0, 0, 0, 100 * U, 0, 0]);
  assert.deepEqual(DP.splitPrize(T, [4, 1]), [0, 50 * U, 0, 0, 50 * U, 0]);
  const three = DP.splitPrize(T, [5, 0, 2]);
  assert.deepEqual(three, [33_333_334, 0, 33_333_333, 0, 0, 33_333_333]);
  assert.equal(sum(three), T, 'every base unit paid');
  const six = DP.splitPrize(7, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(six, [2, 1, 1, 1, 1, 1]);
  assert.deepEqual(DP.splitPrize(T, []), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(DP.splitPrize(T, [2, 2, 9, -1]), [0, 0, 100 * U, 0, 0, 0], 'duplicates and seats off the table ignored');
});

test('prizeRecord: open before the result (all zero, nobody owes anything), paid at it; no entry, stake, bonus or net field; a time-up result flagged', () => {
  const open = DP.prizeRecord(DP.DEMO_PRIZE, null);
  assert.deepEqual(open, { v: 2, from: 'wylls', currency: 'Demo USDC', unit: U, seats: 6, total: 100 * U, state: 'open', winners: [], paid: Array(6).fill(0), shares: [], timeout: false });
  for (const k of ['entry', 'stakes', 'bonus', 'net']) assert.equal(k in open, false, `no ${k}`);
  const won = DP.prizeRecord(DP.DEMO_PRIZE, { state: 'lost', bell: 90, nations: [4], paths: [{ path: 'science', nations: [4] }] });
  assert.equal(won.state, 'paid');
  assert.deepEqual(won.winners, [4]);
  assert.deepEqual(won.paid, [0, 0, 0, 0, 100 * U, 0]);
  assert.equal(sum(won.paid), won.total, 'the seats receive exactly the prize from Wylls');
  const up = DP.prizeRecord(DP.DEMO_PRIZE, { state: 'won', bell: 120, nations: [0, 2], paths: [], timeout: true, ranks: [] });
  assert.equal(up.timeout, true);
  assert.deepEqual(up.paid, [50 * U, 0, 50 * U, 0, 0, 0]);
  assert.equal(JSON.stringify(up), JSON.stringify(structuredClone(up)), 'plain JSON (the save and the page carry it)');
});

test('the share promises (r0ze Q-OM-1 (a)): a winner shares pct % of its part of the prize with its ally; only 20/35/50; the total kept', () => {
  const paid = DP.splitPrize(DP.prizeTotal(), [1]);
  assert.deepEqual(DP.applyShares(paid, [{ from: 1, to: 4, pct: 35 }]), [0, 65 * U, 0, 0, 35 * U, 0]);
  assert.deepEqual(DP.applyShares(paid, [{ from: 1, to: 4, pct: 25 }]), paid, 'the old fixed 25 % is no share any more');
  assert.deepEqual(DP.applyShares(paid, [{ from: 3, to: 4, pct: 50 }]), paid, 'a promise of a seat that received nothing moves nothing');
  const two = DP.applyShares(paid, [{ from: 1, to: 4, pct: 20 }, { from: 1, to: 5, pct: 50 }]);
  assert.deepEqual(two, [0, 30 * U, 0, 0, 20 * U, 50 * U], 'each promise on the split, so the order does not matter');
  assert.deepEqual(DP.applyShares(paid, [{ from: 1, to: 5, pct: 50 }, { from: 1, to: 4, pct: 20 }]), two);
  assert.equal(sum(two), DP.prizeTotal());
  const r = DP.prizeRecord(DP.DEMO_PRIZE, { nations: [1] }, { shares: [{ from: 1, to: 4, pct: 50 }] });
  assert.deepEqual(r.paid, [0, 50 * U, 0, 0, 50 * U, 0]);
  assert.deepEqual(r.shares, [{ from: 1, to: 4, pct: 50 }]);
});

test('NOBODY IS EVER DEBITED: for every winner set and share list, every amount ≥ 0 and the amounts add up to exactly the prize', () => {
  // a seeded walk over winner sets (1–6 winners) and share lists (0–10 promises, any from/to, the three shares and bad ones)
  let x = 0x2545F491;
  const rnd = n => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) % n; };
  const pcts = [20, 35, 50, 25, 0, 100];
  for (let k = 0; k < 4000; k++) {
    const winners = [...new Set(Array.from({ length: 1 + rnd(6) }, () => rnd(6)))];
    const shares = Array.from({ length: rnd(11) }, () => ({ from: rnd(6), to: rnd(6), pct: pcts[rnd(pcts.length)] }));
    const amount = k % 7 === 0 ? 1 + rnd(1000) : 100;
    const r = DP.prizeRecord(DP.prizeRules({ amount }), { nations: winners, timeout: !!rnd(2) }, { shares });
    assert.equal(r.state, 'paid');
    assert.ok(r.paid.every(a => Number.isInteger(a) && a >= 0), `case ${k}: an amount below zero ${JSON.stringify({ winners, shares, paid: r.paid })}`);
    assert.equal(sum(r.paid), amount * U, `case ${k}: total paid = the prize`);
    // a seat that won nothing and was promised nothing receives 0 and is never charged
    for (let n = 0; n < 6; n++) if (!winners.includes(n) && !shares.some(s => s.to === n)) assert.equal(r.paid[n], 0);
  }
  const open = DP.prizeRecord(DP.DEMO_PRIZE, null, { shares: [{ from: 0, to: 1, pct: 50 }] });
  assert.ok(open.paid.every(a => a === 0), 'before the result nobody has anything taken and nobody is paid');
});

// ------------------------------------------------------------------ the world
test('the war world keeps the prize from the start: 100 from Wylls, open, nobody owes anything; the classic world has none', async () => {
  const w = await world({ seed: 1 });
  for (const g of [w.before, w.live.goal()]) {
    assert.equal(g.prize.state, 'open');
    assert.equal(g.prize.total, 100 * U);
    assert.equal(g.prize.from, 'wylls');
    assert.deepEqual(g.prize.paid, Array(6).fill(0));
    assert.equal(g.pot, undefined, 'no pooled pot in the record');
  }
  const c = await world({ war: false });
  assert.equal(c.live.goal().prize, undefined, 'no prize in the classic world');
  assert.equal(c.live.goal().war, undefined);
});

test('the prize is paid to the result\'s winners (a path\'s first); every base unit paid, nobody below zero, over many seeds; the same seed → the same prize', async () => {
  for (const seed of [1, 3, 5, 7, 9, 11]) {
    const g = toResult(await world({ seed, nation: seed % 6 }));
    assert.ok(g.result, `seed ${seed}: a result`);
    assert.equal(g.prize.state, 'paid');
    assert.deepEqual(g.prize.winners, [...g.result.nations].sort((a, b) => a - b));
    assert.deepEqual(g.prize.paid, DP.applyShares(DP.splitPrize(100 * U, g.result.nations), g.prize.shares));
    assert.equal(sum(g.prize.paid), g.prize.total, `seed ${seed}: total paid = the prize`);
    assert.ok(g.prize.paid.every(a => a >= 0), `seed ${seed}: nobody debited`);
    if (seed > 3) continue;
    const again = toResult(await world({ seed, nation: seed % 6 }));
    assert.deepEqual(again.prize, g.prize, `seed ${seed}: the same prize`);
    assert.deepEqual(again.result.nations, g.result.nations);
  }
});

test('a time-up result pays the first place(s) (Q-SW1-3: 1st place = won)', async () => {
  const g = toResult(await world({ war: SLOW, nation: 0 }));
  assert.equal(g.result.timeout, true);
  const first = g.result.ranks.filter(r => r.rank === 1).map(r => r.nation).sort((a, b) => a - b);
  assert.deepEqual(g.prize.winners, first);
  assert.equal(g.prize.timeout, true);
  assert.deepEqual(g.prize.paid, DP.splitPrize(100 * U, first));
  assert.equal(g.prize.paid[0] > 0, g.result.rank === 1, 'the player receives the prize exactly when ranked first');
});

test('the prize never changes who wins: another amount, the same result and the same log', async () => {
  for (const seed of [2, 5]) {
    const a = toResult(await world({ seed })), b = toResult(await world({ seed, war: { prize: { amount: 594 } } }));
    assert.deepEqual(b.result, a.result, `seed ${seed}`);
    assert.equal(b.prize.total, 594 * U);
    assert.deepEqual(b.prize.winners, a.prize.winners);
  }
});

test('a save\'s replay makes the same prize (save.mjs: the inputs replayed, the prize follows the result)', async () => {
  const ls = mem(), A = hand(), live = await make(A.c.wall, { seed: 4 }), wid = 'test:war:s4';
  const rec = createRecorder({ storage: ls, worldId: wid, clock: A.c });
  A.move(700); rec.seen(live); A.move(4_000);
  assert.ok(live.testPlay.join(1, null).ok);
  A.move(12 * TURN * 1000);
  const send = body => rec.post('POST', '/gw/f/sample/pact', JSON.stringify(body), () => live.relay('POST', '/gw/f/sample/pact', body));
  assert.ok((await send({ op: 'offer', to: 3, kind: 'ally', share_pct: 35 })).body.ok);
  for (let k = 0; k < 90 && !live.goal().result; k++) { A.move(TURN * 1000); live.summary(); }
  rec.write();
  const prize = live.goal().prize;
  assert.equal(prize.state, 'paid');
  const found = readSave(ls, wid);
  assert.equal(found.status, 'resume');
  const B = hand(), two = await make(B.c.wall, { seed: 4 }), ev = found.save.events, seen = ev.findIndex(e => e.k === 'seen');
  await replay(two, { ...found.save, events: ev.slice(0, seen + 1), w: ev[seen].w + 4_000 }, B.c);
  assert.ok(two.testPlay.join(1, null).ok);
  await replay(two, { ...found.save, events: ev.slice(seen + 1) }, B.c);
  two.summary();
  assert.deepEqual(two.goal().prize, prize, 'the replayed save: the same prize');
});

// ------------------------------------------------------------------ the page
test('usdc(): whole amounts whole, cents rounded down, a sign on request', () => {
  assert.equal(usdc(100 * U), '100');
  assert.equal(usdc(33_333_334), '33.33');
  assert.equal(usdc(50_500_000), '50.50');
  assert.equal(usdc(90 * U, { sign: true }), '+90');
  assert.equal(usdc(-10 * U, { sign: true }), '−10');
  assert.equal(usdc(0, { sign: true }), '0');
  assert.equal(usdc(1), '0', 'under a cent shows 0');
  assert.equal(usdc(9_999, { sign: true }), '0', 'under a cent: no sign on a shown zero');
});

const NAME = n => ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'][n];
test('the card\'s line: "Prize from Wylls: 100 Demo USDC" at the start (JA 「Wyllsが出す賞金：100 Demo USDC」); who received it after; no entry, no net; ?film=1 "PRIZE 100"', () => {
  const name = NAME;
  const open = DP.prizeRecord(DP.DEMO_PRIZE, null);
  assert.match(potLineHtml(open, 2, 'en', { name, film: false }), /data-pot="open"[^>]*>Prize from Wylls: 100 Demo USDC</);
  assert.match(potLineHtml(open, 2, 'ja', { name, film: false }), />Wyllsが出す賞金：100 Demo USDC</);
  assert.match(potLineHtml(open, 2, 'en', { film: false }), /title="Wylls puts up the prize\. Nobody pays to play\. Demo USDC is practice money with no value\."/);
  assert.match(potLineHtml(open, 2, 'en', { film: true }), /data-film="1" title="Wylls puts up the prize\. Nobody pays to play\.">PRIZE 100</);
  assert.match(potLineHtml(open, 2, 'ja', { film: true }), />PRIZE 100</);
  const mine = DP.prizeRecord(DP.DEMO_PRIZE, { nations: [2] });
  assert.match(potLineHtml(mine, 2, 'en', { name, film: false }), /data-pot="paid"[^>]*>Prize from Wylls: 100 Demo USDC → you 100</);
  assert.match(potLineHtml(mine, 2, 'ja', { name, film: false }), />Wyllsが出す賞金：100 Demo USDC → あなた 100</);
  const other = DP.prizeRecord(DP.DEMO_PRIZE, { nations: [4] });
  assert.match(potLineHtml(other, 2, 'en', { name, film: false }), />Prize from Wylls: 100 Demo USDC → Ember</);
  const share = DP.prizeRecord(DP.DEMO_PRIZE, { nations: [4] }, { shares: [{ from: 4, to: 2, pct: 35 }] });
  assert.match(potLineHtml(share, 2, 'en', { name, film: false }), />Prize from Wylls: 100 Demo USDC → Ember · your ally&#39;s share 35</);
  const tie = DP.prizeRecord(DP.DEMO_PRIZE, { nations: [2, 4, 5] });
  assert.match(potLineHtml(tie, 2, 'en', { name, film: false }), />Prize from Wylls: 100 Demo USDC → you 33.33</);
  assert.equal(potLineHtml(null, 2), '');
  assert.deepEqual(prizeModel(tie, 2).winners, [2, 4, 5]);
  for (const k of ['entry', 'net', 'bonus']) assert.equal(k in prizeModel(tie, 2), false, `the model has no ${k}`);
});

test('the result screen\'s prize line: who received the prize or how it was split; what the player received; nothing before the result', () => {
  const name = NAME, o = { name, film: false };
  assert.equal(potSettleHtml(DP.prizeRecord(DP.DEMO_PRIZE, null), 2, 'en', o), '');
  const won = potSettleHtml(DP.prizeRecord(DP.DEMO_PRIZE, { nations: [2] }), 2, 'en', o);
  assert.match(won, /data-pot="settle"/);
  assert.match(won, /Prize from Wylls<\/b> 100 Demo USDC to You \(Cinder\)\. You received 100\. <small>Nobody pays to play\. Demo USDC is practice money with no value\.<\/small>/);
  const lost = potSettleHtml(DP.prizeRecord(DP.DEMO_PRIZE, { nations: [3], timeout: true }), 2, 'en', o);
  assert.match(lost, /100 Demo USDC to Dunmar\. You received 0\./);
  // (demo-polish, Q-VWP-1 (b)) promises over 100 % were scaled (Q-POT2-1 (a), the rule unchanged): the line says so — the player's
  // own ("Your promises"), another winner's by name; at 100 % or under, no such line
  const sh = (from, tos, pct = 35) => ({ shares: tos.map(to => ({ from, to, pct })) });
  const over = potSettleHtml(DP.prizeRecord(DP.DEMO_PRIZE, { nations: [2] }, sh(2, [0, 4, 5])), 2, 'en', o);
  assert.match(over, /\(33\.33\)\.<span data-pot-scaled="2:105"> Your promises came to 105%, so they were scaled\.<\/span> You received 0\./);
  assert.match(potSettleHtml(DP.prizeRecord(DP.DEMO_PRIZE, { nations: [2] }, sh(2, [0, 4, 5])), 2, 'ja', o), /<span data-pot-scaled="2:105"> あなたの約束は合計105%だったので、縮めて渡しました。<\/span> あなたの受け取り 0。/);
  assert.match(potSettleHtml(DP.prizeRecord(DP.DEMO_PRIZE, { nations: [3] }, sh(3, [0, 1, 2, 4, 5])), 2, 'en', o), new RegExp(`<span data-pot-scaled="3:175"> ${name(3)}&#39;s promises came to 175%, so they were scaled\\.</span> You received 20\\.`));
  for (const tos of [[0], [0, 4]]) assert.doesNotMatch(potSettleHtml(DP.prizeRecord(DP.DEMO_PRIZE, { nations: [2] }, sh(2, tos)), 2, 'en', o), /scaled/);
  assert.doesNotMatch(potSettleHtml(DP.prizeRecord(DP.DEMO_PRIZE, { nations: [2] }, { shares: [{ from: 2, to: 0, pct: 50 }, { from: 2, to: 4, pct: 50 }] }), 2, 'en', o), /scaled/, 'exactly 100 %: passed on in full, not scaled');
  assert.doesNotMatch(`${PRIZE_TEXT.en.scaled('X', 105, false)} ${PRIZE_TEXT.ja.scaled('X', 105, true)}`, /wallet|sign.?up|登録|connect|接続|chain|token/i);
  const tie = potSettleHtml(DP.prizeRecord(DP.DEMO_PRIZE, { nations: [0, 2] }), 2, 'ja', o);
  assert.match(tie, /100 Demo USDC をAster・あなた（Cinder）で山分け：1国 50。/);
  assert.match(potSettleHtml(DP.prizeRecord(DP.DEMO_PRIZE, { nations: [4] }), 2, 'ja', o), /<b>Wyllsが出す賞金<\/b> 100 Demo USDC はEmberへ。/);
  assert.match(tie, /あなたの受け取り 50。/);
  const film = potSettleHtml(DP.prizeRecord(DP.DEMO_PRIZE, { nations: [4] }), 2, 'en', { name, film: true });
  assert.match(film, /PRIZE 100 to Ember\. You received 0\.<\/p>$/);
  assert.doesNotMatch(film, /USDC/);
});

test('words: "Demo USDC" is the prize\'s only crypto-ish word; no wallet, token, chain, gas, sign-up or connect word, and no pot / entry / stake / takes-all word, EN or JA', () => {
  const all = JSON.stringify(PRIZE_TEXT, (k, v) => (typeof v === 'function' ? v.toString() : v));
  assert.doesNotMatch(potFree(all), CRYPTO);
  for (const l of ['en', 'ja']) for (const film of [false, true]) for (const r of [DP.prizeRecord(DP.DEMO_PRIZE, null), DP.prizeRecord(DP.DEMO_PRIZE, { nations: [1] }), DP.prizeRecord(DP.DEMO_PRIZE, { nations: [2, 3] }), DP.prizeRecord(DP.DEMO_PRIZE, { nations: [4] }, { shares: [{ from: 4, to: 2, pct: 50 }] })]) {
    const html = potLineHtml(r, 2, l, { film, name: NAME }) + potSettleHtml(r, 2, l, { film, name: NAME });
    assert.doesNotMatch(potFree(html), CRYPTO, `${l}: ${html}`);
    const text = html.replace(/<[^>]*>/g, ' ');
    assert.doesNotMatch(text, STAKE, `${l}${film ? ' film' : ''}: a pooled-stake word: ${text}`);
    assert.doesNotMatch(text, /[−-]\s?\d/, `${l}: no amount below zero shown: ${text}`);
    assert.equal((html.match(/USDC/g) ?? []).length, (html.match(/Demo USDC/g) ?? []).length, 'USDC only as "Demo USDC"');
    if (film) assert.doesNotMatch(html, /USDC/, 'filming mode: no currency word');
  }
});

test('the start screen (before a nation is joined) shows no prize / Demo USDC line; after join the war card still does', async () => {
  const w = await world({ seed: 1 });
  const startEn = cardHtml(cardModel(w.before), TEXT.en), startJa = cardHtml(cardModel(w.before), TEXT.ja);
  assert.equal(cardModel(w.before).player, null);
  assert.doesNotMatch(startEn, /data-pot|USDC|Prize from Wylls/);
  assert.doesNotMatch(startJa, /data-pot|USDC|Wyllsが出す賞金/);
  w.step(5 * TURN * 1000);
  const g = w.live.goal();
  const html = cardHtml(cardModel(g), TEXT.en);
  assert.match(html, /<\/header><p class="dg-pot" data-pot="open"[^>]*>[^<]*<\/p><p class="dg-war-top"/);
  assert.match(cardHtml(cardModel(g), TEXT.ja), /Wyllsが出す賞金：100 Demo USDC|PRIZE 100/);
  const c = await world({ war: false });
  c.step(5 * TURN * 1000);
  assert.doesNotMatch(cardHtml(cardModel(c.live.goal()), TEXT.en), /data-pot|USDC/);
});
