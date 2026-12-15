// THE WAR's DEMO USDC POT (Pot PR 1, owner r0ze 2026-12-13 18:09 JST; spec ch.6 「12/13追加」 PR 1): six seats × 10 Demo USDC
// + the operator's bonus 40 = POT 100, the winner takes all. Keyless: the sample world is made with the keyless viewer and
// signs nothing; the player joins through the world's own test instruction.
//   - the pure module (screens/demopot.mjs): the numbers in one place, base units (USDC's 6 decimals), the equal split of a
//     shared first place (Q-POT1-1 ★: the remainder to the lowest nation index), Pot PR 2's share-promise hook;
//   - the world (screens/liveworld.mjs goalRecord `pot`): open from the start, paid to the result's winners (a path's
//     first, a same-turn tie, the time-up's first place — Q-SW1-3), the same seed → the same pot, a save's replay → the same
//     pot, and the pot never changes who wins (other pot numbers, the same result); the classic world has none;
//   - the page (demo/src/pothud.mjs through goalhud.mjs): the card's line (under the card's header, above the strip) at the start and after the result, the result
//     screen's settlement; "Demo USDC" is the only crypto-ish word, and only inside data-pot.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as DP from '../screens/demopot.mjs';
import { createClock, createRecorder, readSave, replay } from '../demo/src/save.mjs';
import { usdc, potModel, potLineHtml, potSettleHtml, POT_TEXT } from '../demo/src/pothud.mjs';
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
// every crypto word the demo bans; the pot UI may say "Demo USDC" (r0ze 2026-12-13 18:09) — and nothing else of these
const CRYPTO = /\b(wallet|token|crypto|blockchain|NFT|Solana|USDC|on-chain|lamports?|SOL|gas|connect|sign[- ]?up|chain)\b|ウォレット|トークン|暗号資産|ブロックチェーン|チェーン|ガス|登録|接続/i;
const potFree = html => html.replace(/Demo USDC/g, '');

// ------------------------------------------------------------------ the pure module
test('DEMO_POT: 6 seats × 10 + bonus 40 = 100 Demo USDC, in USDC base units; potRules overrides with whole numbers only', () => {
  assert.deepEqual({ ...DP.DEMO_POT }, { seats: 6, entry: 10, bonus: 40 });
  assert.ok(Object.isFrozen(DP.DEMO_POT));
  assert.equal(DP.USDC_UNIT, 1_000_000);
  assert.equal(DP.potTotal(), 100 * U);
  assert.equal(DP.potTotal(DP.potRules({ bonus: 0 })), 60 * U);
  assert.deepEqual({ ...DP.potRules({ entry: 25, bonus: -1, seats: 9 }) }, { seats: 6, entry: 25, bonus: 40 }, 'a bad value keeps DEMO_POT\'s');
  assert.deepEqual({ ...DP.potRules({ entry: 1.5 }) }, { ...DP.DEMO_POT });
  assert.deepEqual({ ...DP.potRules(true) }, { ...DP.DEMO_POT });
  assert.deepEqual([...DP.SHARE_PCTS], [20, 35, 50]);
});

test('the winner takes all; a shared first splits equally, the remainder to the lowest nation index (Q-POT1-1 ★); nobody → nothing', () => {
  const T = DP.potTotal();
  assert.deepEqual(DP.splitPot(T, [3]), [0, 0, 0, 100 * U, 0, 0]);
  assert.deepEqual(DP.splitPot(T, [4, 1]), [0, 50 * U, 0, 0, 50 * U, 0]);
  const three = DP.splitPot(T, [5, 0, 2]);
  assert.deepEqual(three, [33_333_334, 0, 33_333_333, 0, 0, 33_333_333]);
  assert.equal(sum(three), T, 'every base unit paid');
  const six = DP.splitPot(7, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(six, [2, 1, 1, 1, 1, 1]);
  assert.deepEqual(DP.splitPot(T, []), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(DP.splitPot(T, [2, 2, 9, -1]), [0, 0, 100 * U, 0, 0, 0], 'duplicates and seats off the table ignored');
});

test('potRecord: open before the result (stakes 10 each), paid at it (net = payout − entry); a time-up result flagged', () => {
  const open = DP.potRecord(DP.DEMO_POT, null);
  assert.deepEqual(open, { v: 1, currency: 'Demo USDC', unit: U, seats: 6, entry: 10, bonus: 40, total: 100 * U, stakes: Array(6).fill(10 * U), state: 'open', winners: [], paid: Array(6).fill(0), net: Array(6).fill(0), shares: [], timeout: false });
  const won = DP.potRecord(DP.DEMO_POT, { state: 'lost', bell: 90, nations: [4], paths: [{ path: 'science', nations: [4] }] });
  assert.equal(won.state, 'paid');
  assert.deepEqual(won.winners, [4]);
  assert.deepEqual(won.paid, [0, 0, 0, 0, 100 * U, 0]);
  assert.deepEqual(won.net, [-10 * U, -10 * U, -10 * U, -10 * U, 90 * U, -10 * U]);
  assert.equal(sum(won.net), 40 * U, 'the seats gain exactly the operator\'s bonus');
  const up = DP.potRecord(DP.DEMO_POT, { state: 'won', bell: 120, nations: [0, 2], paths: [], timeout: true, ranks: [] });
  assert.equal(up.timeout, true);
  assert.deepEqual(up.paid, [50 * U, 0, 50 * U, 0, 0, 0]);
  assert.equal(JSON.stringify(up), JSON.stringify(structuredClone(up)), 'plain JSON (the save and the page carry it)');
});

test('Pot PR 2\'s hook: share promises move pct % of a winner\'s split payout to its ally; only 20/35/50; the total kept', () => {
  const paid = DP.splitPot(DP.potTotal(), [1]);
  assert.deepEqual(DP.applyShares(paid, [{ from: 1, to: 4, pct: 35 }]), [0, 65 * U, 0, 0, 35 * U, 0]);
  assert.deepEqual(DP.applyShares(paid, [{ from: 1, to: 4, pct: 25 }]), paid, 'the old fixed 25 % is no share any more');
  assert.deepEqual(DP.applyShares(paid, [{ from: 3, to: 4, pct: 50 }]), paid, 'a promise of a seat that was not paid moves nothing');
  const two = DP.applyShares(paid, [{ from: 1, to: 4, pct: 20 }, { from: 1, to: 5, pct: 50 }]);
  assert.deepEqual(two, [0, 30 * U, 0, 0, 20 * U, 50 * U], 'each promise on the split payout, so the order does not matter');
  assert.deepEqual(DP.applyShares(paid, [{ from: 1, to: 5, pct: 50 }, { from: 1, to: 4, pct: 20 }]), two);
  assert.equal(sum(two), DP.potTotal());
  const r = DP.potRecord(DP.DEMO_POT, { nations: [1] }, { shares: [{ from: 1, to: 4, pct: 50 }] });
  assert.deepEqual(r.paid, [0, 50 * U, 0, 0, 50 * U, 0]);
  assert.deepEqual(r.shares, [{ from: 1, to: 4, pct: 50 }]);
});

// ------------------------------------------------------------------ the world
test('the war world keeps the pot from the start: 6 × 10 + 40 = 100, open; the classic world has none', async () => {
  const w = await world({ seed: 1 });
  for (const g of [w.before, w.live.goal()]) {
    assert.equal(g.pot.state, 'open');
    assert.equal(g.pot.total, 100 * U);
    assert.deepEqual(g.pot.stakes, Array(6).fill(10 * U));
    assert.equal(sum(g.pot.stakes) + g.pot.bonus * U, g.pot.total);
  }
  const c = await world({ war: false });
  assert.equal(c.live.goal().pot, undefined, 'no pot in the classic world');
  assert.equal(c.live.goal().war, undefined);
});

test('the pot is paid to the result\'s winners (a path\'s first); every base unit paid; the same seed → the same pot', async () => {
  for (const seed of [1, 7]) {
    const g = toResult(await world({ seed }));
    assert.ok(g.result, `seed ${seed}: a result`);
    assert.equal(g.pot.state, 'paid');
    assert.deepEqual(g.pot.winners, [...g.result.nations].sort((a, b) => a - b));
    assert.deepEqual(g.pot.paid, DP.splitPot(100 * U, g.result.nations));
    assert.equal(sum(g.pot.paid), g.pot.total);
    const again = toResult(await world({ seed }));
    assert.deepEqual(again.pot, g.pot, `seed ${seed}: the same pot`);
    assert.deepEqual(again.result.nations, g.result.nations);
  }
});

test('a time-up result pays the first place(s) (Q-SW1-3: 1st place = won)', async () => {
  const g = toResult(await world({ war: SLOW, nation: 0 }));
  assert.equal(g.result.timeout, true);
  const first = g.result.ranks.filter(r => r.rank === 1).map(r => r.nation).sort((a, b) => a - b);
  assert.deepEqual(g.pot.winners, first);
  assert.equal(g.pot.timeout, true);
  assert.deepEqual(g.pot.paid, DP.splitPot(100 * U, first));
  assert.equal(g.pot.paid[0] > 0, g.result.rank === 1, 'the player is paid exactly when ranked first');
});

test('the pot never changes who wins: other pot numbers, the same result and the same log', async () => {
  for (const seed of [2, 5]) {
    const a = toResult(await world({ seed })), b = toResult(await world({ seed, war: { pot: { entry: 99, bonus: 0 } } }));
    assert.deepEqual(b.result, a.result, `seed ${seed}`);
    assert.equal(b.pot.total, 6 * 99 * U);
    assert.deepEqual(b.pot.winners, a.pot.winners);
  }
});

test('a save\'s replay makes the same pot (save.mjs: the inputs replayed, the pot follows the result)', async () => {
  const ls = mem(), A = hand(), live = await make(A.c.wall, { seed: 4 }), wid = 'test:war:s4';
  const rec = createRecorder({ storage: ls, worldId: wid, clock: A.c });
  A.move(700); rec.seen(live); A.move(4_000);
  assert.ok(live.testPlay.join(1, null).ok);
  A.move(12 * TURN * 1000);
  const send = body => rec.post('POST', '/gw/f/sample/pact', JSON.stringify(body), () => live.relay('POST', '/gw/f/sample/pact', body));
  assert.ok((await send({ op: 'offer', to: 3, kind: 'ally', share_pct: 35 })).body.ok);
  for (let k = 0; k < 90 && !live.goal().result; k++) { A.move(TURN * 1000); live.summary(); }
  rec.write();
  const pot = live.goal().pot;
  assert.equal(pot.state, 'paid');
  const found = readSave(ls, wid);
  assert.equal(found.status, 'resume');
  const B = hand(), two = await make(B.c.wall, { seed: 4 }), ev = found.save.events, seen = ev.findIndex(e => e.k === 'seen');
  await replay(two, { ...found.save, events: ev.slice(0, seen + 1), w: ev[seen].w + 4_000 }, B.c);
  assert.ok(two.testPlay.join(1, null).ok);
  await replay(two, { ...found.save, events: ev.slice(seen + 1) }, B.c);
  two.summary();
  assert.deepEqual(two.goal().pot, pot, 'the replayed save: the same pot');
});

// ------------------------------------------------------------------ the page
test('usdc(): whole amounts whole, cents rounded down, a sign on request', () => {
  assert.equal(usdc(100 * U), '100');
  assert.equal(usdc(33_333_334), '33.33');
  assert.equal(usdc(50_500_000), '50.50');
  assert.equal(usdc(90 * U, { sign: true }), '+90');
  assert.equal(usdc(-10 * U, { sign: true }), '−10');
  assert.equal(usdc(0, { sign: true }), '0');
  // (demo-polish B-2) down = toward −∞: a net (payout − entry) is rounded with the payout's own rule, so the line adds up
  assert.equal(usdc(1), '0', 'a payout of 0.000001 shows 0 …');
  assert.equal(usdc(1 - 10 * U, { sign: true }), '−10', '… and its net −10, never −9.99');
  assert.equal(usdc(33_333_333 - 10 * U, { sign: true }), '+23.33');
  assert.equal(usdc(-9_990_000, { sign: true }), '−9.99');
  assert.equal(usdc(-9_990_001, { sign: true }), '−10');
  assert.equal(usdc(-1, { sign: true }), '−0.01');
  assert.equal(usdc(9_999, { sign: true }), '0', 'under a cent: no sign on a shown zero');
  // payout and net agree at the cent for every payout: shown net = shown payout − entry
  for (const got of [0, 1, 9_999, 10_000, 33_333_333, 33_333_334, 65 * U, 100 * U]) {
    const cents = x => Math.round(Number(usdc(x)) * 100), net = usdc(got - 10 * U, { sign: true });
    assert.equal(Math.round(Number(net.replace('−', '-').replace('+', '')) * 100), cents(got) - 1000, `payout ${got}`);
  }
});

test('the card\'s line: "Pot 100 Demo USDC · your entry 10 · winner takes all" at the start; the payout after; EN and JA', () => {
  const name = n => ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'][n];
  const open = DP.potRecord(DP.DEMO_POT, null);
  assert.match(potLineHtml(open, 2, 'en', { name }), /data-pot="open"[^>]*>Pot 100 Demo USDC · your entry 10 · winner takes all</);
  assert.match(potLineHtml(open, 2, 'ja', { name }), />ポット 100 Demo USDC・あなたの参加 10・勝者が総取り</);
  assert.match(potLineHtml(open, 2, 'en'), /title="6 seats × 10 \+ 40 bonus\. Demo USDC is practice money with no value\."/);
  const mine = DP.potRecord(DP.DEMO_POT, { nations: [2] });
  assert.match(potLineHtml(mine, 2, 'en', { name }), /data-pot="paid"[^>]*>Pot 100 Demo USDC → you 100 \(\+90\)</);
  assert.match(potLineHtml(mine, 2, 'ja', { name }), />ポット 100 Demo USDC → あなた 100（\+90）</);
  const other = DP.potRecord(DP.DEMO_POT, { nations: [4] });
  assert.match(potLineHtml(other, 2, 'en', { name }), />Pot 100 Demo USDC → Ember · your entry −10</);
  const tie = DP.potRecord(DP.DEMO_POT, { nations: [2, 4, 5] });
  assert.match(potLineHtml(tie, 2, 'en', { name }), />Pot 100 Demo USDC → you 33.33 \(\+23.33\)</);
  assert.equal(potLineHtml(null, 2), '');
  assert.deepEqual(potModel(tie, 2).winners, [2, 4, 5]);
});

test('the result screen\'s settlement: who took the pot or how it was split; the player\'s entry → payout; nothing before the result', () => {
  const name = n => ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'][n];
  assert.equal(potSettleHtml(DP.potRecord(DP.DEMO_POT, null), 2, 'en'), '');
  const won = potSettleHtml(DP.potRecord(DP.DEMO_POT, { nations: [2] }), 2, 'en', { name });
  assert.match(won, /data-pot="settle"/);
  assert.match(won, /Pot settlement<\/b> 100 Demo USDC to You \(Cinder\)\. Your entry 10 → payout 100 \(net \+90\)\./);
  const lost = potSettleHtml(DP.potRecord(DP.DEMO_POT, { nations: [3], timeout: true }), 2, 'en', { name });
  assert.match(lost, /100 Demo USDC to Dunmar\. Your entry 10 → payout 0 \(net −10\)\./);
  // (demo-polish, Q-VWP-1 (b)) promises over 100 % were scaled (Q-POT2-1 (a), the rule unchanged): the settlement says so — the player's
  // own ("Your promises"), another winner's by name; at 100 % or under, no such line
  const sh = (from, tos, pct = 35) => ({ shares: tos.map(to => ({ from, to, pct })) });
  const over = potSettleHtml(DP.potRecord(DP.DEMO_POT, { nations: [2] }, sh(2, [0, 4, 5])), 2, 'en', { name });
  assert.match(over, /\(33\.33\)\.<span data-pot-scaled="2:105"> Your promises came to 105%, so they were scaled\.<\/span> Your entry 10 → payout 0 \(net −10\)\./);
  assert.match(potSettleHtml(DP.potRecord(DP.DEMO_POT, { nations: [2] }, sh(2, [0, 4, 5])), 2, 'ja', { name }), /<span data-pot-scaled="2:105"> あなたの約束は合計105%だったので、縮めて払いました。<\/span> あなたの参加 10 → 受け取り 0（差し引き −10）。/);
  assert.match(potSettleHtml(DP.potRecord(DP.DEMO_POT, { nations: [3] }, sh(3, [0, 1, 2, 4, 5])), 2, 'en', { name }), new RegExp(`<span data-pot-scaled="3:175"> ${name(3)}&#39;s promises came to 175%, so they were scaled\\.</span> Your entry 10 → payout 20 \\(net \\+10\\)\\.`));
  for (const tos of [[0], [0, 4]]) assert.doesNotMatch(potSettleHtml(DP.potRecord(DP.DEMO_POT, { nations: [2] }, sh(2, tos)), 2, 'en', { name }), /scaled/);
  assert.doesNotMatch(potSettleHtml(DP.potRecord(DP.DEMO_POT, { nations: [2] }, { shares: [{ from: 2, to: 0, pct: 50 }, { from: 2, to: 4, pct: 50 }] }), 2, 'en', { name }), /scaled/, 'exactly 100 %: paid in full, not scaled');
  assert.doesNotMatch(`${POT_TEXT.en.scaled('X', 105, false)} ${POT_TEXT.ja.scaled('X', 105, true)}`, /wallet|sign.?up|登録|connect|接続|chain|token/i);
  const tie = potSettleHtml(DP.potRecord(DP.DEMO_POT, { nations: [0, 2] }), 2, 'ja', { name });
  assert.match(tie, /100 Demo USDC をAster・あなた（Cinder）で山分け：1国 50。/);
  assert.match(potSettleHtml(DP.potRecord(DP.DEMO_POT, { nations: [4] }), 2, 'ja', { name }), /100 Demo USDC はEmberのものに。/);
  assert.match(tie, /あなたの参加 10 → 受け取り 50（差し引き \+40）。/);
});

test('words: "Demo USDC" is the pot\'s only crypto-ish word — no wallet, token, chain, gas, sign-up or connect word, EN or JA', () => {
  const all = JSON.stringify(POT_TEXT, (k, v) => (typeof v === 'function' ? v.toString() : v));
  assert.doesNotMatch(potFree(all), CRYPTO);
  for (const l of ['en', 'ja']) for (const r of [DP.potRecord(DP.DEMO_POT, null), DP.potRecord(DP.DEMO_POT, { nations: [1] }), DP.potRecord(DP.DEMO_POT, { nations: [2, 3] })]) {
    const html = potLineHtml(r, 2, l) + potSettleHtml(r, 2, l);
    assert.doesNotMatch(potFree(html), CRYPTO, `${l}: ${html}`);
    assert.equal((html.match(/USDC/g) ?? []).length, (html.match(/Demo USDC/g) ?? []).length, 'USDC only as "Demo USDC"');
  }
});

test('the war card does not show an entry, a pot or a winner-takes-all line; the classic card none', async () => {
  const w = await world({ seed: 1 });
  w.step(5 * TURN * 1000);
  const g = w.live.goal();
  const html = cardHtml(cardModel(g), TEXT.en);
  assert.match(html, /<\/header><p class="dg-war-top"/);
  assert.doesNotMatch(html, /data-pot|USDC|winner takes all|your entry/);
  assert.doesNotMatch(cardHtml(cardModel(g), TEXT.ja), /USDC|ポット|総取り|あなたの参加/);
  const c = await world({ war: false });
  c.step(5 * TURN * 1000);
  assert.doesNotMatch(cardHtml(cardModel(c.live.goal()), TEXT.en), /data-pot|USDC/);
});
