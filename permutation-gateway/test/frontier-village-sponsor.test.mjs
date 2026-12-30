// item25-1-village (r0ze 2026-12-07 Q-I25-1-2 = b): the operator-paid FIRST village, key-free — the book's `kind:
// 'village'` (the same daily caps as the Joins, one per wallet and per guest key EVER, asked for a few times at most, per
// network per day, fail-closed writes of its records), its config switch and resume check, the relay's first-village test (firstVillageOf) over a
// stub chain, the devnet play info and the page's flag, routing and texts. No key is made, nothing is signed or sent.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEVNET_WORST, giveBack, giveOldVillageBack, JoinSponsorBook, SPONSOR_VILLAGE_CODES, sponsorJoinConfigProblems, sponsorJoinLimits, VILLAGE_ROOM_SECS } from '../src/frontier/join-sponsor.mjs';
import { checkFrontierConfig, loadFrontierConfig, validateRelayRecords } from '../src/frontier/config.mjs';
import { clusterCitizenRentExtra, clusterHoldingRentExtra, firstVillageOf, relayRoutes } from '../src/frontier/routes/relay.mjs';
import { CITIZEN_RENT, HOLDING_RENT } from '../src/frontier/shapes.mjs';
import { baseFee, rentAt } from '../client/src/frontier/fees.mjs';
import { layoutOf } from '../client/src/frontier/codec.mjs';
import { encode as base58 } from '../client/src/base58.mjs';
import { FILE_TICKET_TAG, JOIN_TAG, PLACE_HOME_TAG, relayLoadedLimit, shapeMessage } from '../client/src/frontier/shapes.mjs';
import { FrontierAddresses } from '../client/src/frontier/addresses.mjs';
import { toBase64 } from '../client/src/bytes.mjs';
import { wireTransaction } from '../client/src/solana-tx.mjs';
import { createDevnetPlayAct, DEVNET_ACT_INFO_SCHEMA } from '../src/frontier/devnet-play-act.mjs';
import { devnetPlayOf } from '../../permutation-server/web/frontier/fdevnetplay.mjs';
import { failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { encode } from '../../permutation-server/web/sdk/base58.mjs';

afterEach(() => setLang('ja'));

const W1 = '11111111111111111111111111111112';
const W2 = 'SysvarC1ock11111111111111111111111111111111';
const G1 = 'Vote111111111111111111111111111111111111111';
const W3 = 'SysvarRent111111111111111111111111111111111', G2 = 'Stake11111111111111111111111111111111111111';
const T0 = Date.UTC(2026, 11, 7, 5, 0, 0);   // 14:00 JST

function book({ limits = {}, now = () => T0, save, state = {} } = {}) {
  const store = { state, save() { if (save) save(store); } };
  const logs = [];
  const lim = Object.freeze({ dailyCount: 3, dailyLamports: 100_000, perWallet: 1, perIp: 2, perGuest: 1, requireGuest: false, dayOffsetMinutes: 540, firstVillage: true, ...limits });
  return { b: new JoinSponsorBook({ limits: lim, store, now, log: l => logs.push(l) }), store, logs };
}
const code = fn => { try { fn(); } catch (e) { return e.code; } return null; };

test('a first village is one unit of the SAME daily count and lamports as the Joins', () => {
  const { b, store } = book({ limits: { dailyCount: 2 } });
  b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 10_000 }).commit();
  const v = b.reserve({ kind: 'village', wallet: W1, ip: '203.0.113.1', worstLamports: 30_000 });
  assert.equal(v.kind, 'village');
  v.commit();
  v.settle(25_000);
  assert.equal(store.state.sponsorJoin.count, 2);
  assert.equal(store.state.sponsorJoin.lamports, 35_000);
  assert.equal(store.state.sponsorJoin.villages.count, 1);
  assert.deepEqual(store.state.sponsorJoin.wallets, { [W1]: 1 }, 'the Join\'s per-wallet day count is not touched by the village');
  const err = (() => { try { b.reserve({ kind: 'village', wallet: W2, ip: '203.0.113.2', worstLamports: 1 }); } catch (e) { return e; } })();
  assert.equal(err.status, 429);
  assert.equal(err.code, 'SponsorVillageDailyCount');
  assert.equal(err.extra.retryAt, Date.UTC(2026, 11, 7, 15) / 1000);
  assert.equal(code(() => b.reserve({ wallet: W2, ip: '203.0.113.2', worstLamports: 1 })), 'SponsorDailyCount', 'and the next Join by the same count');
  const s = book({ limits: { dailyLamports: 40_000, dailyCount: 10 } }).b;
  s.reserve({ wallet: W1, worstLamports: 15_000 }).commit();
  assert.equal(code(() => s.reserve({ kind: 'village', wallet: W1, worstLamports: 30_000 })), 'SponsorVillageDailySol');
  assert.ok(s.reserve({ kind: 'village', wallet: W1, worstLamports: 25_000 }));
});

test('once per wallet and once per guest key EVER (not per day); in-flight counts; release gives it back', () => {
  let t = T0;
  const { b, store } = book({ limits: { dailyCount: 50, dailyLamports: 10_000_000, perIp: 50 }, now: () => t });
  const a = b.reserve({ kind: 'village', wallet: W1, guest: G1, worstLamports: 1 });
  assert.equal(code(() => b.reserve({ kind: 'village', wallet: W1, worstLamports: 1 })), 'SponsorVillageUsed', 'one in flight holds the wallet');
  assert.equal(code(() => b.reserve({ kind: 'village', wallet: W2, guest: G1, worstLamports: 1 })), 'SponsorVillageGuestUsed', 'and the guest key');
  a.release();
  const c = b.reserve({ kind: 'village', wallet: W1, guest: G1, worstLamports: 1 });
  c.commit();
  assert.deepEqual(store.state.sponsorVillageDone, { wallets: { [W1]: '2026-12-07' }, guests: { [G1]: '2026-12-07' } });
  t += 3 * 86_400_000;
  assert.equal(code(() => b.reserve({ kind: 'village', wallet: W1, worstLamports: 1 })), 'SponsorVillageUsed', 'days later: still used');
  assert.equal(code(() => b.reserve({ kind: 'village', wallet: W2, guest: G1, worstLamports: 1 })), 'SponsorVillageGuestUsed');
  assert.equal(store.state.sponsorJoin.day, '2026-12-10');
  assert.equal(store.state.sponsorJoin.count, 0, 'the day ledger rolled over; the once-ever record did not');
  // a Join of the same wallet is still its own (per day) limit
  assert.ok(b.reserve({ wallet: W1, worstLamports: 1 }));
});

test('giveBack: after a send that never landed the book is what it would be without it, on its own day and later', () => {
  const DAY = 86_400_000;
  const SECRET = '5e'.repeat(32);   // (one for both books: two gateways never have the same tags)
  const sends = [   // `cost` null: the RPC never answered, so the worst case is what is counted
    { wallet: W1, ip: '203.0.113.1', guest: G1, worst: 30_000, cost: 26_000 },
    { wallet: W2, ip: '203.0.113.1', worst: 30_000, cost: null, dropped: true },
    { kind: 'village', wallet: W1, ip: '203.0.113.1', guest: G1, worst: 70_000, cost: 69_000 },
    { kind: 'village', wallet: W2, ip: '203.0.113.1', guest: G2, worst: 70_000, cost: 64_000, dropped: true },
    { wallet: W3, ip: null, guest: G2, worst: 30_000, cost: 30_000, dropped: true },
    { kind: 'village', wallet: W3, ip: '198.51.100.7', worst: 70_000, cost: 70_000 },
  ];
  const run = (list, fair) => {
    const clock = { at: T0 }, { b, store } = book({ limits: { ...(fair ? { shares: { from: 50, perNetwork: 3 } } : {}), dailyCount: 60, dailyLamports: 100_000_000, perIp: 3 }, now: () => clock.at });
    b.ledger().L.secret = SECRET;
    const receipts = list.map(({ worst, cost, dropped, ...who }) => { const k = b.reserve({ ...who, worstLamports: worst }); k.commit(); if (cost !== null) k.settle(cost); return dropped ? k.receipt : null; }).filter(Boolean);
    return { b, store, clock, receipts };
  };
  // (with the fair shares: what the network and its provider had, and the room a Join keeps for its village)
  for (const fair of [false, true]) for (const days of [0, 1]) {
    const never = run(sends.filter(s => !s.dropped), fair), { b, store, clock, receipts } = run(sends, fair);
    if (fair) assert.deepEqual([store, never.store].map(x => Object.values(x.state.sponsorJoin.groups).sort()), [[1, 1, 2, 2, 4], [1, 1, 1, 1, 2]]);
    for (const x of [{ b, clock }, never]) {
      x.clock.at = T0 + days * DAY; x.b.ledger().L.secret = SECRET;
      if (days) x.b.reserve({ wallet: W2, ip: '203.0.113.1', guest: G2, worstLamports: 200_000 }).commit();   // (the new day has a send of its own: its counts stay)
    }
    const full = structuredClone(store.state), kept = structuredClone(receipts);
    const undo = receipts.map(r => giveBack(store.state, r));
    // (how many came back to a network today is counted beside it: the two of 203.0.113.1, not the one without a network)
    const returns = () => { const n = Object.values(store.state.sponsorJoin.returns ?? {}); delete store.state.sponsorJoin.returns; return n; };
    assert.deepEqual(returns(), days ? [] : [2]);
    assert.deepEqual(store.state, never.store.state, `${days} days later`);
    undo.reverse().forEach(f => f());
    assert.deepEqual([store.state, receipts], [full, kept], 'the closing record could not be saved: all as before');
    // as read back from the file, which does not say from which network they came: the networks' own counts stay until midnight
    for (const r of JSON.parse(JSON.stringify(receipts))) giveBack(store.state, r);
    const want = structuredClone(never.store.state), { ips, groups, villages } = full.sponsorJoin;
    Object.assign(want.sponsorJoin, { ips, ...(groups ? { groups } : {}) }).villages.ips = villages.ips;
    assert.deepEqual([returns(), store.state], [[], want], `${days} days later, after a restart`);
    if (!days) assert.notDeepEqual(ips, never.store.state.sponsorJoin.ips);
  }
  // a dropped village gives its player the room back too, for as long as it was theirs
  const { b, store } = book({ limits: { shares: { from: 50, perNetwork: 1 }, dailyCount: 60, dailyLamports: 100_000_000 } });
  b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 30_000 }).commit();
  const { rooms } = structuredClone(store.state.sponsorJoin), v = b.reserve({ kind: 'village', wallet: W1, ip: '203.0.113.1', worstLamports: 70_000 }); v.commit();
  assert.deepEqual([Object.keys(rooms), store.state.sponsorJoin.rooms], [[W1], {}]);
  giveBack(store.state, v.receipt); assert.deepEqual(store.state.sponsorJoin.rooms, rooms);
  // a mark of another day belongs to another send
  const state = { sponsorVillageDone: { wallets: { [W1]: '2026-12-09' }, guests: {} } };
  giveBack(state, { kind: 'village', day: '2026-12-07', wallet: W1, lamports: 1 });
  assert.deepEqual(state.sponsorVillageDone.wallets, { [W1]: '2026-12-09' });
});

test('giveBack: a network gets `most` places of a day back; after that a Join stays used for the day, and a village is there again but the day keeps its count', () => {
  const { b, store } = book({ limits: { dailyCount: 60, dailyLamports: 100_000_000, perIp: 9 } });
  const send = (kind, wallet) => { const t = b.reserve({ kind, wallet, ip: '203.0.113.1', guest: wallet, worstLamports: 70_000 }); t.commit(); return t.receipt; };
  const first = send('join', W1), join = send('join', W2), village = send('village', W2);
  assert.equal(typeof giveBack(store.state, first, { most: 1 }), 'function');
  const day = structuredClone(store.state.sponsorJoin);
  assert.equal(giveBack(store.state, join, { most: 1 }), null, 'nothing came back');
  assert.deepEqual([store.state.sponsorJoin, join.lamports], [day, 70_000]);
  const undo = giveBack(store.state, village, { most: 1 });
  assert.deepEqual([store.state.sponsorJoin, store.state.sponsorVillageDone], [day, { wallets: {}, guests: {} }]);
  undo(); assert.deepEqual([store.state.sponsorVillageDone.wallets, village.lamports], [{ [W2]: '2026-12-07' }, 70_000]);
  // (a place of an earlier day counts for no network of today, and one without a network never does)
  giveBack(store.state, { ...village, day: '2026-12-06' }, { most: 0 }); assert.deepEqual(store.state.sponsorJoin, day);
});

test('giveOldVillageBack: only the marks of that wallet, and of its own key as the device when both were set together', () => {
  const state = () => ({ sponsorJoin: { day: '2026-12-07', count: 3 }, sponsorVillageDone: { wallets: { [W1]: '2026-12-05', [W2]: '2026-12-05' }, guests: { [W1]: '2026-12-05', [W2]: '2026-12-06' } } });
  const s = state(), undo = giveOldVillageBack(s, W1);
  assert.deepEqual(s, { sponsorJoin: { day: '2026-12-07', count: 3 }, sponsorVillageDone: { wallets: { [W2]: '2026-12-05' }, guests: { [W2]: '2026-12-06' } } });
  giveOldVillageBack(s, W2);
  assert.deepEqual(s.sponsorVillageDone, { wallets: {}, guests: { [W2]: '2026-12-06' } });
  undo(); assert.deepEqual(s, state());
  for (const none of [{}, { sponsorVillageDone: { wallets: {}, guests: { [W1]: '2026-12-05' } } }]) assert.equal(giveOldVillageBack(none, W1), null);
});

// launch lane 2, 2026-12-27: used is what the wallet HAS, not what it asked for. That it has nothing is for the relay to show
// (routes/relay.mjs `reserveVillage`, tested in frontier-test-gaps-61-sponsor-off.test.mjs); the book only counts.
const refusal = f => { try { f(); } catch (e) { return [e.status, e.code, e.extra]; } return null; };
const ROOM = { dailyCount: 50, dailyLamports: 10_000_000, perIp: 50 };

test('a further request says how many there were when the wallet was shown to hold nothing (`again`); an older or missing number is no proof; three in all, a wallet and a device', () => {
  const { b, store, logs } = book({ limits: ROOM }), ask = (again, who = {}) => b.reserve({ kind: 'village', wallet: W1, guest: G1, worstLamports: 1, again, ...who });
  assert.deepEqual(b.villagesPaid({ wallet: W1, guest: G1 }), { wallet: 0, guest: 0, open: false });
  ask().commit();
  assert.equal(store.state.sponsorVillageTries, undefined, 'one request: the file is as every gateway writes it');
  for (const again of [undefined, null, 0, 2, '1', true]) assert.deepEqual(refusal(() => ask(again)), [429, 'SponsorVillageUsed', {}], String(again));
  const two = ask(1);
  assert.deepEqual(b.villagesPaid({ wallet: W1, guest: G1 }), { wallet: 1, guest: 1, open: true });
  assert.deepEqual([refusal(() => ask(1, { guest: null })), refusal(() => ask(undefined, { wallet: W2 }))].map(r => r[1]), ['SponsorVillageUsed', 'SponsorVillageGuestUsed'], 'one on its way holds the wallet and the device');
  two.release(); const again = ask(1); again.commit(); again.settle(1);
  assert.deepEqual([store.state.sponsorVillageTries, b.villagesPaid({ wallet: W1 }).open], [{ wallets: { [W1]: 2 }, guests: { [G1]: 2 } }, false]);
  assert.deepEqual(refusal(() => ask(1)), [429, 'SponsorVillageUsed', {}], 'what was shown before that request is no proof any more');
  ask(2).commit();
  for (const n of [3, 4, undefined]) assert.deepEqual(refusal(() => ask(n)), [429, 'SponsorVillageUsed', n === 3 ? { tries: 3 } : {}]);
  assert.deepEqual([b.snapshot().used.villageWalletsEver, b.snapshot().used.villageWalletsAgain, b.snapshot().used.villages, store.state.sponsorJoin.count], [1, 1, 3, 3], 'each of them is one of the day\'s');
  assert.ok(logs.some(l => /^f\/relay first village sponsored \(wallet 1111…1112, request 2 of 3; day /.test(l)), logs.join('\n'));
  // the device: another wallet's first request is refused as ever, and a wallet that may ask again meets the device's three too
  assert.deepEqual(refusal(() => ask(undefined, { wallet: W2 })), [429, 'SponsorVillageGuestUsed', {}]);
  ask(undefined, { wallet: W2, guest: null }).commit(); assert.deepEqual(refusal(() => ask(1, { wallet: W2 })), [429, 'SponsorVillageGuestUsed', {}]);
  ask(1, { wallet: W2, guest: null }).commit(); assert.deepEqual(store.state.sponsorVillageTries, { wallets: { [W1]: 3, [W2]: 2 }, guests: { [G1]: 3 } });
  // one in all (--sponsor-village-tries 1): the number is no help
  const once = book({ limits: { ...ROOM, villageTries: 1 } }).b; once.reserve({ kind: 'village', wallet: W1, worstLamports: 1 }).commit();
  assert.deepEqual(refusal(() => once.reserve({ kind: 'village', wallet: W1, worstLamports: 1, again: 1 })), [429, 'SponsorVillageUsed', { tries: 1 }]);
});

// Days with nothing left after `n` requests: the limits, what whoever may still ask hears, and when it is open again. (The
// last one: what is left is kept for somebody who has just joined.)
const MIDNIGHT = Date.UTC(2026, 11, 7, 15) / 1000, FULL_DAYS = [
  ['SponsorVillageDailyCount', MIDNIGHT, n => ({ dailyCount: n })],
  ['SponsorVillageDailySol', MIDNIGHT, n => ({ dailyLamports: n })],
  ['SponsorVillageDailyCount', T0 / 1000 + VILLAGE_ROOM_SECS, n => ({ dailyCount: n + 2, shares: { from: 50, perNetwork: 1 } }), b => b.reserve({ wallet: W2, worstLamports: 1 }).commit()],
];

test('who has no request left hears "used" on a full day too, not a time after which it is refused again; who has one left hears the time, and is served then', () => {
  const used = [429, 'SponsorVillageUsed', { tries: 3 }];
  for (const [code, opens, full, others = () => {}] of FULL_DAYS) for (const n of [2, 3]) {
    let at = T0; const { b } = book({ limits: { ...ROOM, ...full(n) }, now: () => at }), ask = again => b.reserve({ kind: 'village', wallet: W1, guest: G1, worstLamports: 1, again });
    for (let i = 0; i < n; i++) ask(i).commit();
    others(b);
    assert.deepEqual(refusal(() => ask(n)), n < 3 ? [429, code, { retryAt: opens }] : used, `${code}, ${n} asked for`);
    at = opens * 1000;
    if (n < 3) ask(n).commit(); else assert.deepEqual(refusal(() => ask(n)), used);
  }
});

test('who had a village and lost it hears "used" on a full day too; whoever never asked hears the time, and is served then', () => {
  const used = [429, 'SponsorVillageUsed', {}];
  for (const [code, opens, full, others = () => {}] of FULL_DAYS) {
    // (the relay names no `again` for it: the chain shows the village it had)
    let at = T0; const { b } = book({ limits: { ...ROOM, ...full(1) }, now: () => at }), ask = (wallet, guest) => b.reserve({ kind: 'village', wallet, guest, worstLamports: 1 });
    ask(W1, G1).commit();
    others(b);
    assert.deepEqual([refusal(() => ask(W1, G1)), refusal(() => ask(W3, G2))], [used, [429, code, { retryAt: opens }]], code);
    at = opens * 1000;
    assert.deepEqual(refusal(() => ask(W1, G1)), used); ask(W3, G2).commit();
  }
});

test('another wallet of a device that asked before hears "used" on a full day too, and when its network has had its villages of the day; the same wallet without that device hears the time, and is served then', () => {
  const used = [429, 'SponsorVillageGuestUsed', {}];
  for (const [code, opens, full, others = () => {}, ip = null] of [...FULL_DAYS, ['SponsorVillageIpLimit', MIDNIGHT, n => ({ perIp: n }), undefined, '203.0.113.1']]) for (const n of [1, 3]) {
    // (`n` 1: a wallet that never asked. 3: one that asked with a device of its own the day before and holds nothing; this device has no request left)
    let at = T0 - 86_400_000; const { b } = book({ limits: { ...ROOM, ...full(n) }, now: () => at }), ask = (wallet, guest, again) => b.reserve({ kind: 'village', wallet, guest, ip, worstLamports: 1, again });
    const again = n < 3 ? undefined : 1;
    if (again) ask(W3, G2).commit();
    at = T0;
    for (let i = 0; i < n; i++) ask(W1, G1, i).commit();
    others(b);
    assert.deepEqual([refusal(() => ask(W3, G1, again)), refusal(() => ask(W3, null, again))], [used, [429, code, { retryAt: opens }]], `${code}, ${n} asked for`);
    at = opens * 1000;
    assert.deepEqual(refusal(() => ask(W3, G1, again)), used); ask(W3, null, again).commit();
  }
});

test('a further request that cannot be written, or never landed, leaves the number as it was before; a mark that an older gateway took away is read on the safe side', () => {
  let fail = false, at = T0;
  const { b, store } = book({ limits: ROOM, now: () => at, save: () => { if (fail) throw new Error('disk full'); } });
  const ask = again => b.reserve({ kind: 'village', wallet: W1, guest: G1, worstLamports: 5, again }), sent = again => { const k = ask(again); k.commit(); return k.receipt; };
  const one = sent(), before = structuredClone(store.state), k = ask(1);
  fail = true; assert.equal(code(() => k.commit()), 'SponsorVillageBookUnavailable'); assert.deepEqual(store.state, before); k.release(); fail = false;
  at += 86_400_000; const two = sent(1); const both = structuredClone(store.state);
  assert.deepEqual([both.sponsorVillageDone.wallets, both.sponsorVillageTries.wallets], [{ [W1]: '2026-12-08' }, { [W1]: 2 }]);
  // whichever of them it was: the other one stays counted
  for (const [gone, count] of [[two, 0], [one, 1]]) {
    const undo = giveBack(store.state, gone);
    assert.deepEqual([b.villagesPaid({ wallet: W1, guest: G1 }), store.state.sponsorVillageTries, store.state.sponsorVillageDone, store.state.sponsorJoin.count],
      [{ wallet: 1, guest: 1, open: false }, { wallets: {}, guests: {} }, both.sponsorVillageDone, count]);
    undo(); assert.deepEqual(store.state, both);
  }
  // an older gateway knows the mark only: it takes the mark, and leaves the number (two were paid for, and one of them came back)
  delete store.state.sponsorVillageDone.wallets[W1];
  assert.equal(b.villagesPaid({ wallet: W1 }).wallet, 2); sent(2); assert.deepEqual([store.state.sponsorVillageDone.wallets, store.state.sponsorVillageTries.wallets], [{ [W1]: '2026-12-08' }, { [W1]: 3 }]);
  delete store.state.sponsorVillageDone.wallets[W1]; store.state.sponsorVillageTries.wallets[W1] = 2;
  giveBack(store.state, structuredClone(one)); assert.deepEqual(b.villagesPaid({ wallet: W1 }).wallet, 1, 'one of two came back: the other is not forgotten with the number');
  // a village sent before receipts were kept: only what is certain
  const old = { sponsorVillageDone: { wallets: { [W1]: '2026-12-05' }, guests: { [W1]: '2026-12-06' } }, sponsorVillageTries: { wallets: { [W1]: 2 }, guests: { [W1]: 2 } } };
  giveOldVillageBack(old, W1); assert.deepEqual(old, { sponsorVillageDone: { wallets: { [W1]: '2026-12-05' }, guests: { [W1]: '2026-12-06' } }, sponsorVillageTries: { wallets: {}, guests: { [W1]: 2 } } });
});

test('a further request leaves the network\'s first villages of the day to those behind the same address who have just joined and have not asked: ten minutes, and the refusal names the end', () => {
  let at = T0; const IP = '198.51.100.7', shares = { from: 50, perNetwork: 1 };
  const { b, store } = book({ limits: { dailyCount: 500, dailyLamports: 1_000_000_000_000, perIp: 3, shares }, now: () => at }), join = (wallet, ip = IP) => b.reserve({ wallet, ip, worstLamports: 1 }), ask = (wallet, again, ip = IP) => b.reserve({ kind: 'village', wallet, ip, worstLamports: 1, again });
  for (const w of ['A', 'B', 'C']) join(w).commit();
  join('D', '203.0.113.9').commit();   // (of another network: its village takes nothing from this one)
  ask('A').commit();
  const ends = Math.floor(T0 / 1000) + VILLAGE_ROOM_SECS;
  assert.deepEqual(refusal(() => ask('A', 1)), [429, 'SponsorVillageIpLimit', { retryAt: ends }], 'one used, two waited for');
  ask('A', 1, '192.0.2.4').release();   // (another network has nobody to wait for)
  ask('B').commit(); ask('C').commit();
  assert.equal(refusal(() => ask('A', 1))[1], 'SponsorVillageIpLimit', 'three used');
  assert.equal(store.state.sponsorJoin.villages.count, 3);
  // B never asks: after its ten minutes the place is anybody's, and A's further request takes it
  at += 86_400_000; const E = 'E', F = 'F'; join(E).commit(); join(F).commit(); ask(E).commit();
  ask(E, 1).commit();   // (one used, one waited for, one free)
  assert.equal(refusal(() => ask(E, 2))[1], 'SponsorVillageIpLimit', 'the last one is F\'s');
  at += VILLAGE_ROOM_SECS * 1000; ask(E, 2).commit();
});

test('per network per day: the first villages\' own count beside the Joins\'', () => {
  const { b } = book({ limits: { dailyCount: 50, dailyLamports: 10_000_000, perIp: 1 } });
  b.reserve({ wallet: W1, ip: '198.51.100.1', worstLamports: 1 }).commit();
  b.reserve({ kind: 'village', wallet: W1, ip: '198.51.100.1', worstLamports: 1 }).commit();
  assert.equal(code(() => b.reserve({ kind: 'village', wallet: W2, ip: '198.51.100.1', worstLamports: 1 })), 'SponsorVillageIpLimit');
  // IPv6: the /64 is one network
  b.reserve({ kind: 'village', wallet: W2, ip: '2001:db8:1:2::5', worstLamports: 1 }).commit();
  assert.equal(code(() => b.reserve({ kind: 'village', wallet: G1, ip: '2001:db8:1:2::9', worstLamports: 1 })), 'SponsorVillageIpLimit');
});

test('requireGuest refuses with the village\'s own code; a village without --sponsor-first-village is a programming error', () => {
  assert.equal(code(() => book({ limits: { requireGuest: true } }).b.reserve({ kind: 'village', wallet: W1, worstLamports: 1 })), 'SponsorVillageGuestRequired');
  assert.throws(() => book({ limits: { firstVillage: undefined } }).b.reserve({ kind: 'village', wallet: W1, worstLamports: 1 }), /not sponsored/);
  assert.throws(() => book().b.reserve({ kind: 'outpost', wallet: W1, worstLamports: 1 }), /unknown sponsor kind/);
});

test('fail closed: a failed write restores the day ledger AND the once-ever record; nothing kept', () => {
  let fail = false;
  const { b, store } = book({ save: () => { if (fail) throw new Error('disk full'); } });
  const t = b.reserve({ kind: 'village', wallet: W1, guest: G1, ip: '203.0.113.5', worstLamports: 9 });
  fail = true;
  assert.equal(code(() => t.commit()), 'SponsorVillageBookUnavailable');
  assert.equal(store.state.sponsorJoin.count, 0);
  assert.equal(store.state.sponsorJoin.villages.count, 0);
  assert.deepEqual(store.state.sponsorVillageDone, { wallets: {}, guests: {} });
  t.release();
  fail = false;
  assert.ok(b.reserve({ kind: 'village', wallet: W1, guest: G1, worstLamports: 9 }), 'the wallet still has its one sponsored village');
});

test('metrics and the public view: first villages counted, no addresses or keys', () => {
  const { b, logs } = book();
  b.reserve({ kind: 'village', wallet: W1, ip: '203.0.113.77', worstLamports: 10 }).settle?.(0);
  const t = b.reserve({ kind: 'village', wallet: W2, ip: '203.0.113.78', worstLamports: 10 });
  t.commit(); t.settle(8);
  const s = b.snapshot();
  assert.equal(s.used.villages, 1);
  assert.equal(s.used.villageNetworks, 1);
  assert.equal(s.used.villageWalletsEver, 1);
  assert.equal(s.limits.firstVillage, true);
  assert.doesNotMatch(JSON.stringify(s), /203\.0\.113|SysvarC1ock/);
  assert.deepEqual(b.publicView().firstVillage, { on: true, available: true });
  assert.ok(logs.some(l => /^f\/relay first village sponsored \(wallet Sysv…1111;/.test(l)));
  assert.ok(logs.every(l => !l.includes('203.0.113')));
  assert.equal(book({ limits: { firstVillage: undefined } }).b.publicView().firstVillage, undefined, 'absent when off (the #554 view unchanged)');
});

test('config: --sponsor-first-village (or FRONTIER_SPONSOR_FIRST_VILLAGE=1) needs --sponsor-join; limits carry it only when on', () => {
  const PIN = ['--program', W1, '--season', '7'];
  assert.equal(loadFrontierConfig([...PIN, '--sponsor-join'], {}).sponsorFirstVillage, false);
  assert.equal(loadFrontierConfig([...PIN, '--sponsor-join', '--sponsor-first-village'], {}).sponsorFirstVillage, true);
  assert.equal(loadFrontierConfig(PIN, { FRONTIER_SPONSOR_JOIN: '1', FRONTIER_SPONSOR_FIRST_VILLAGE: '1' }).sponsorFirstVillage, true);
  assert.throws(() => loadFrontierConfig([...PIN, '--sponsor-first-village'], {}), /--sponsor-first-village needs --sponsor-join/);
  assert.ok(sponsorJoinConfigProblems({ cluster: 'devnet', sponsorJoin: false, sponsorFirstVillage: true }).some(p => /needs --sponsor-join/.test(p)));
  assert.ok(checkFrontierConfig({ ...loadFrontierConfig(PIN, {}), sponsorFirstVillage: true }).some(p => /--sponsor-first-village needs --sponsor-join/.test(p)));
  assert.deepEqual(sponsorJoinConfigProblems({ cluster: 'devnet', sponsorJoin: true, sponsorFirstVillage: true, sponsorJoinDailyCount: 60, sponsorJoinDailySol: 0.41 }), []);
  assert.equal(sponsorJoinLimits({ cluster: 'localnet', sponsorJoin: true, sponsorFirstVillage: true }).firstVillage, true);
  assert.equal('firstVillage' in sponsorJoinLimits({ cluster: 'localnet', sponsorJoin: true }), false);
});

test('config: --sponsor-village-tries (or FRONTIER_SPONSOR_VILLAGE_TRIES), 1 to 10, three when it is not stated; needs --sponsor-first-village', () => {
  const PIN = ['--program', W1, '--season', '7'], ON = [...PIN, '--sponsor-join', '--sponsor-first-village'], tries = (argv, env = {}) => sponsorJoinLimits(loadFrontierConfig(argv, env)).villageTries;
  assert.deepEqual([tries(ON), tries([...ON, '--sponsor-village-tries', '1']), tries(ON, { FRONTIER_SPONSOR_VILLAGE_TRIES: '10' }), tries([...PIN, '--sponsor-join'])], [3, 1, 10, undefined]);
  assert.equal(book().b.villageTries, 3);
  for (const n of ['0', '11', '1.5', '-1', 'three']) assert.throws(() => loadFrontierConfig([...ON, '--sponsor-village-tries', n], {}), /--sponsor-village-tries must be an integer in \[1, 10\]/, n);
  for (const flags of [['--sponsor-join'], []]) assert.throws(() => loadFrontierConfig([...PIN, ...flags, '--sponsor-village-tries', '2'], {}), /--sponsor-village-tries needs .*--sponsor-first-village/, flags.join());
});

test('resume: the day\'s first villages and the once-ever record are checked; a broken one refuses resume', () => {
  const ok = { quota: {}, invitesUsed: {}, relayPending: {}, sponsorJoin: { day: '2026-12-07', count: 2, lamports: 5, wallets: {}, ips: {}, guests: {}, villages: { count: 1, ips: { '0123456789abcdef': 1 } } },
    sponsorVillageDone: { wallets: { [W1]: '2026-12-07' }, guests: {} } };
  const v = s => { try { validateRelayRecords(s); return null; } catch (e) { return e.message; } };
  assert.equal(v(ok), null);
  for (const bad of [
    { ...ok, sponsorJoin: { ...ok.sponsorJoin, villages: { count: -1, ips: {} } } },
    { ...ok, sponsorJoin: { ...ok.sponsorJoin, villages: { count: 1, ips: { x: 0 } } } },
    { ...ok, sponsorVillageDone: { wallets: { [W1]: 'yesterday' }, guests: {} } },
    { ...ok, sponsorVillageDone: { wallets: {} } },
    { ...ok, sponsorVillageDone: [] },
    ...[[], 3, { wallets: {} }, { wallets: { [W1]: 0 }, guests: {} }, { wallets: {}, guests: { [G1]: '2' } }, { wallets: { [W1]: 1.5 }, guests: {} }].map(sponsorVillageTries => ({ ...ok, sponsorVillageTries })),
  ]) assert.match(v(bad) ?? '', /sponsored/);
  assert.equal(v({ ...ok, sponsorVillageTries: { wallets: { [W1]: 2 }, guests: { [G1]: 3 } } }), null);
});

test('firstVillageOf: PlaceHome / FileTicket of this wallet\'s canonical Citizen holding no village; anything else that is known → null', async () => {
  const wallet = new Uint8Array(32).fill(7), w58 = base58(wallet), cit = `CIT:${w58}`;
  const ctxOf = (c, firstVillage = true) => ({ joinSponsor: { limits: { firstVillage } }, addresses: { citizen: k => `CIT:${k}` }, chain: { citizen: async a => (a === cit ? c : null) } });
  const C = { WALLET: wallet, HOLDINGS_N: 0, TICKET_ESCROW: 0n };
  const shape = (tag, extra = {}) => ({ tag, accounts: { citizen: cit }, ...extra });
  assert.deepEqual(await firstVillageOf(ctxOf(C), shape(PLACE_HOME_TAG)), { citizen: C, wallet: w58 });
  assert.equal((await firstVillageOf(ctxOf(C), shape(FILE_TICKET_TAG))).wallet, w58);
  assert.equal(await firstVillageOf(ctxOf({ ...C, HOLDINGS_N: 1 }), shape(PLACE_HOME_TAG)), null, 'a later village');
  assert.equal(await firstVillageOf(ctxOf(C, false), shape(PLACE_HOME_TAG)), null, 'not sponsored');
  assert.equal(await firstVillageOf({ ...ctxOf(C), joinSponsor: null }, shape(PLACE_HOME_TAG)), null, 'no book');
  assert.equal(await firstVillageOf(ctxOf(C), shape(JOIN_TAG)), null);
  assert.equal(await firstVillageOf(ctxOf(C), shape(PLACE_HOME_TAG, { wrapper: 'ResidentAct' })), null, 'an NFT resident\'s keeps the ordinary path');
  assert.equal(await firstVillageOf(ctxOf({ ...C, WALLET: new Uint8Array(32).fill(8) }), shape(PLACE_HOME_TAG)), null, 'not the canonical Citizen of its wallet');
});

// launch lane 2: when the player's record could not be read, the relay went on as if this were no first village. The ordinary
// path pays no rent, so an honest newcomer's village was refused for good, as a transaction the relay does not take.
test('a first village whose player cannot be read, or is not there yet, is told to come back; nothing is reserved, simulated or sent', async () => {
  const addresses = new FrontierAddresses({ programId: W1, seasonId: 7n }), asked = [], home = { p: -3, q: 7, site: 11 };
  const { b, store } = book({ limits: { acts: { dailyCount: 9, dailyLamports: 100_000, perWallet: 9, perIp: 9 } } });
  const order = (name, fields) => ({ tx: toBase64(wireTransaction(shapeMessage({ programId: W1, name, recentBlockhash: G1, feePayer: W2, fields, loadedLimit: relayLoadedLimit('devnet'),
    accounts: { actor: G1, season: addresses.season, citizen: addresses.citizen(G1), holding: addresses.holding(home.p, home.q, home.site), province: addresses.province(home.p, home.q), frontier: addresses.frontier, joinshard: addresses.joinShardFor(2, G1) } }),
  [null, null])) });
  const press = (name, fields, read, state = store.state, relayed = new Set()) => relayRoutes['POST /f/relay']({ cfg: { cluster: 'devnet' }, programId: W1, addresses, joinSponsor: b, store: { state }, relayed,
    chain: { season: async () => ({ LAYOUT_VERSION: 1 }), citizen: async at => { asked.push(at); return read(); } }, connection: new Proxy({}, { get: (_, what) => { throw new Error(`asked for ${String(what)}`); } }) },
  { surface: 'public', ip: '203.0.113.1', json: async () => order(name, fields) }).then(() => null, x => x);
  b.ledger(); const before = structuredClone(store.state), limited = async () => { throw new Error('429 Too Many Requests'); };
  for (const [name, fields] of [['PlaceHome', home], ['FileTicket', { sites: [home] }]]) for (const [read, says] of [[limited, /could not be read/], [async () => null, /is not there/]]) {
    const e = await press(name, fields, read);
    assert.deepEqual([e?.status, e?.code, e?.extra, e?.headers], [503, 'Unavailable', { retryIn: 5 }, { 'Retry-After': '5' }], `${name}: ${e?.message}`);
    assert.match(e.message, says); assert.match(e.message, /nothing was sent/);
  }
  assert.deepEqual(asked, Array(4).fill(addresses.citizen(G1)));
  assert.deepEqual([store.state, b.snapshot().inFlight.count, b.snapshot().acts.inFlight.count], [before, 0, 0]);
  // the same bytes again after a lost answer: that one WAS sent, and its signature is told, also while the player cannot be read
  const key = `sig:${base58(new Uint8Array(64))}`;
  for (const [state, relayed, extra] of [[{ relayPending: { [key]: { signature: 'SENT' } } }, undefined, { signature: 'SENT' }], [{}, new Set([key]), {}]]) {
    const e = await press('PlaceHome', home, limited, state, relayed);
    assert.deepEqual([e?.status, e?.code, e?.extra], [409, 'Duplicate', extra], e?.message);
  }
});

test('the cluster\'s rent: a read that failed is no figure to keep for ten minutes; the last one read stands until the next', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  for (const [extraOf, model] of [[clusterCitizenRentExtra, CITIZEN_RENT], [clusterHoldingRentExtra, HOLDING_RENT]]) {
    let more = null, reads = 0; const ctx = { connection: { getMinimumBalanceForRentExemption: async () => { reads++; if (more === null) throw new Error('429 Too Many Requests'); return Number(model) + more; } } };
    const at = async (ms, n) => { t.mock.timers.tick(ms); const extra = await extraOf(ctx); assert.equal(reads, n); return extra; };
    assert.equal(await at(0, 1), 0n, 'nothing read yet: the model\'s figure');
    assert.equal(await at(9_000, 1), 0n, 'not asked at every order');
    more = 500; assert.equal(await at(1_000, 2), 500n, 'asked again after 10 s: a cluster above the model refuses nobody for longer');
    more = null; assert.equal(await at(599_000, 2), 500n); assert.equal(await at(1_000, 3), 500n, 'the last figure read stands');
    more = -7; assert.equal(await at(10_000, 4), 0n, 'below the model: nothing on top');
  }
});

test('the proposed cap\'s figures: the devnet worst case of a Join, a first village and one onboarding', () => {
  const at = (n, rate) => rentAt(layoutOf(n).size, rate);
  // devnet today (5,080 a byte, SIMD-0437-2) = the model rate
  assert.equal(DEVNET_WORST.join, Number(baseFee(2) + CITIZEN_RENT));
  assert.equal(DEVNET_WORST.village, Number(baseFee(2) + HOLDING_RENT));
  assert.equal(DEVNET_WORST.join, Number(baseFee(2) + at('Citizen', 5_080)));
  assert.equal(DEVNET_WORST.onboarding, DEVNET_WORST.join + DEVNET_WORST.village);
  // the old 6,960 (if SIMD-0438 activates)
  assert.equal(DEVNET_WORST.at6960.join, Number(baseFee(2) + at('Citizen', 6_960)));
  assert.equal(DEVNET_WORST.at6960.village, Number(baseFee(2) + at('Holding', 6_960)));
  assert.equal(DEVNET_WORST.at6960.onboarding, DEVNET_WORST.at6960.join + DEVNET_WORST.at6960.village);
  // 30 onboardings a day (the 30 players of #554's cap) = 0.293208 SOL → the proposed 0.3 SOL and 60 transactions;
  // #554's 0.1 SOL holds 30 Joins (0.0783288) but only 10 onboardings
  assert.equal(30 * DEVNET_WORST.onboarding, 293_208_000);
  assert.ok(30 * DEVNET_WORST.onboarding <= 0.3e9 && 31 * DEVNET_WORST.onboarding > 0.3e9);
  assert.equal(Math.floor(0.1e9 / DEVNET_WORST.onboarding), 10);
  assert.equal(Math.floor(0.3e9 / DEVNET_WORST.at6960.onboarding), 22, 'at 6,960 the same cap stops after 22: the cap holds, fewer players');
  assert.deepEqual(sponsorJoinConfigProblems({ cluster: 'devnet', sponsorJoin: true, sponsorFirstVillage: true, sponsorJoinDailyCount: 60, sponsorJoinDailySol: 0.3 }), []);
});

// ---- the page side
const PROGRAM = encode(new Uint8Array(32).fill(0x61)), SEASON_ID = '1', A = seasonAddresses(PROGRAM, SEASON_ID);
const HASH = 'c3'.repeat(32), ORIGIN = 'http://127.0.0.1:41705';
const cfg = { cluster: 'devnet', rpc: 'https://rpc.devnet.example', programId: PROGRAM, seasonId: SEASON_ID, devnetPlay: true, devnetPlayRulesetHash: HASH };
const noRpc = async () => { throw new Error('no RPC in this test'); };
const pinned = { origin: ORIGIN, programId: PROGRAM, season: A.season, seasonId: SEASON_ID, rulesetHash: HASH };

test('the page reads sponsoredVillage from the gateway info: only with the sponsored Join and --sponsor-first-village', () => {
  const info = c => createDevnetPlayAct({ cfg: { ...cfg, ...c }, rpc: noRpc }).info();
  assert.equal(devnetPlayOf(info({}), pinned).sponsoredVillage, false);
  assert.equal(devnetPlayOf(info({ sponsorJoin: true }), pinned).sponsoredVillage, false);
  assert.equal(devnetPlayOf(info({ sponsorFirstVillage: true }), pinned).sponsoredVillage, false);
  const on = devnetPlayOf(info({ sponsorJoin: true, sponsorFirstVillage: true }), pinned);
  assert.equal(on.sponsoredVillage, true);
  assert.equal(on.sponsoredJoin, true);
  const { first_village: _fv, ...older } = info({ sponsorJoin: true, sponsorFirstVillage: true });
  assert.equal(devnetPlayOf(older, pinned).sponsoredVillage, false, 'a gateway from before this change: wallet-paid village');
  assert.equal(devnetPlayOf({ ...older, first_village: { sponsored: 1 } }, pinned).sponsoredVillage, false);
  assert.equal(devnetPlayOf({ ...older, join: { sponsored: false }, first_village: { sponsored: true } }, pinned).sponsoredVillage, false, 'never without the sponsored Join');
});

test('the gateway\'s public answer says how many requests for the first village it pays for in all: three, or what --sponsor-village-tries says; no number when it pays for none', async () => {
  const PLAY = ['--cluster', 'devnet', '--rpc', cfg.rpc, '--public-proxy', 'xff', '--program', PROGRAM, '--season', SEASON_ID, '--devnet-play', '--devnet-play-ruleset-hash', HASH];
  const JOINS = [...PLAY, '--sponsor-join', '--sponsor-join-daily-count', '60', '--sponsor-join-daily-sol', '0.3'], PAYS = [...JOINS, '--sponsor-first-village'];
  // (asked as the page asks: from the gateway's start options to the answer of POST /f/devnet-play/act/context)
  const says = async options => (await createDevnetPlayAct({ cfg: options, rpc: noRpc }).context({ schema: DEVNET_ACT_INFO_SCHEMA })).first_village;
  for (const [flags, tries] of [[[], 3], [['--sponsor-village-tries', '5'], 5], [['--sponsor-village-tries', '1'], 1]]) {
    const options = loadFrontierConfig([...PAYS, ...flags], {});
    assert.deepEqual(await says(options), { sponsored: true, route: 'POST /f/relay', tries }, flags.join(' '));
    assert.equal(sponsorJoinLimits(options).villageTries, tries, 'and that is the number its book goes by');
  }
  for (const flags of [PLAY, JOINS]) assert.deepEqual(await says(loadFrontierConfig(flags, {})), { sponsored: false, route: 'act' });
  assert.deepEqual(await says({ ...cfg, sponsorFirstVillage: true, sponsorVillageTries: 5 }), { sponsored: false, route: 'act' }, 'never without the sponsored Join');
});

test('every refusal of the first village has its own Japanese and English text; "already used" and the day\'s caps offer the wallet-paid press', () => {
  // (r0ze Q-VPR562-1 b) a cap says so and the next press is wallet-paid; no wait for midnight
  const used = ['SponsorVillageUsed', 'SponsorVillageGuestUsed', 'SponsorVillageDailyCount', 'SponsorVillageDailySol', 'SponsorVillageIpLimit'];
  for (const c of SPONSOR_VILLAGE_CODES) {
    setLang('ja');
    const ja = failureText({ code: c, httpStatus: 429 });
    assert.doesNotMatch(ja, /不明なエラー|今日送れる操作/, c);
    assert.equal(/もう一度押すと、自分の鍵から/.test(ja), used.includes(c), c);   // (p2-w4-guest-join-jp-audit: the join copy says "key", Q-P1AO-5)
    setLang('en');
    const en = failureText({ code: c, httpStatus: 429 });
    assert.doesNotMatch(en, /[ぁ-んァ-ン一-龥]/, `${c}: English text has no Japanese left`);
    assert.equal(/Press again to place your village with your own key paying/.test(en), used.includes(c), c);
    assert.notEqual(en, ja);
  }
  // (r0ze Q-VPR562-1 b) the cap texts no longer promise a midnight wait; they say nothing was sent
  for (const c of ['SponsorVillageDailyCount', 'SponsorVillageDailySol', 'SponsorVillageIpLimit']) {
    setLang('en');
    const en = failureText({ code: c, httpStatus: 429 });
    assert.doesNotMatch(en, /midnight|00:00|resets|comes? back/, c);
    assert.match(en, /Nothing was sent\./, c);
    setLang('ja');
    const ja = failureText({ code: c, httpStatus: 429 });
    assert.doesNotMatch(ja, /0時/, c);
    assert.match(ja, /何も送っていません。/, c);
  }
});

test('controller: the first village takes the relay only when sponsored, signed by the wallet, noted as relay-sent; "already used" or a cap turns the next press wallet-paid', () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
  const via = src.slice(src.indexOf('function firstVillageVia() {'), src.indexOf('/** The relay\'s answer that this wallet\'s (or device\'s) one operator-paid first village is used'));
  assert.ok(via.length > 0 && via.length < 1_000);
  assert.match(via, /devnetPlay\?\.sponsoredVillage !== true/);
  assert.match(via, /localPlay \|\|/, 'never in local play');
  assert.match(via, /FS\.holdings\?\.length/, 'only while the wallet holds no village');
  assert.match(via, /sponsorVillageRefused\.has\(FS\.wallet\.address\)/);
  assert.match(via, /return \{ via: 'relay', signer: 'wallet', actor: FS\.wallet\.address \};/);
  // "already used" and the day's caps turn this wallet's next press wallet-paid (r0ze Q-VPR562-1 b); the guest-proof and
  // book refusals do not (the relay can still sponsor once they are fixed)
  const list = src.slice(src.indexOf('export const SPONSOR_VILLAGE_REFUSALS'), src.indexOf('function firstVillageVia() {'));
  const flips = ['SponsorVillageUsed', 'SponsorVillageGuestUsed', 'SponsorVillageDailyCount', 'SponsorVillageDailySol', 'SponsorVillageIpLimit'];
  for (const c of SPONSOR_VILLAGE_CODES) assert.equal(list.includes(`'${c}'`), flips.includes(c), c);
  // PlaceHome and both FileTicket sends ask firstVillageVia and note the route
  assert.equal((src.match(/const fv = firstVillageVia\(\);/g) ?? []).length, 3);
  assert.match(src, /pending: \{ kind: 'PlaceHome', signature: r\.signature, \.\.\.\(fv \? \{ via: 'relay' \}/);
  assert.match(src, /pending: \{ kind: 'FileTicket', signature: r\.signature, \.\.\.\(fv \? \{ via: 'relay' \}/);
  assert.equal((src.match(/if \(fv && !(placed|filed|out)\?\.ok\) noteVillageRefusal\((placed|filed|out)\);/g) ?? []).length, 3);
  // a relay-sent rim request is followed by the ordinary tracker until its ticket shows
  assert.match(src, /if \(saved\.pending\.kind === 'FileTicket'\) \{\n\s+if \(tracked\.ok && !ticketShown\(\)/);
  const card = readFileSync(new URL('../../permutation-server/web/frontier/screens/join.mjs', import.meta.url), 'utf8');
  assert.match(card, /FS\.devnetPlay\?\.sponsoredVillage === true \? L`devnet では、参加と最初の村の手数料と家賃は運営が立て替えます/);
});

test('page behaviour (r0ze Q-VPR562-1 b): a cap refusal sends nothing, and the SAME wallet\'s next press is wallet-paid at once', () => {
  // Run controller.mjs's own firstVillageVia / noteVillageRefusal (sliced from the source) against a stub page state.
  const src = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
  const from = src.indexOf('const sponsorVillageRefused = new Map();');
  const to = src.indexOf('/** Local play\'s orders that were sent and are not confirmed yet');
  assert.ok(from > 0 && to > from && to - from < 2_000);
  const body = src.slice(from, to).replace('export const SPONSOR_VILLAGE_REFUSALS', 'const SPONSOR_VILLAGE_REFUSALS');
  const make = () => new Function('FS', 'localPlay', 'devnetPlay', `${body}\nreturn { firstVillageVia, noteVillageRefusal };`);
  for (const code of ['SponsorVillageDailyCount', 'SponsorVillageDailySol', 'SponsorVillageIpLimit', 'SponsorVillageUsed', 'SponsorVillageGuestUsed']) {
    const FS = { wallet: { address: 'W1' }, holdings: [], resident: null, notice: null };
    const page = make()(FS, false, { sponsoredVillage: true });
    assert.deepEqual(page.firstVillageVia(), { via: 'relay', signer: 'wallet', actor: 'W1' }, `${code}: first press goes to the operator`);
    page.noteVillageRefusal({ ok: false, code, httpStatus: 429 });
    assert.equal(page.firstVillageVia(), null, `${code}: next press is wallet-paid (no midnight wait)`);
    FS.wallet = { address: 'W2' };
    assert.deepEqual(page.firstVillageVia(), { via: 'relay', signer: 'wallet', actor: 'W2' }, `${code}: another wallet on the page is asked afresh`);
  }
  // the code can also arrive only on the notice (toast) — same result
  const FS = { wallet: { address: 'W1' }, holdings: [], notice: { ok: false, code: 'SponsorVillageDailySol' } };
  const page = make()(FS, false, { sponsoredVillage: true });
  page.noteVillageRefusal(null);
  assert.equal(page.firstVillageVia(), null);
  // refusals that the operator can still fix keep the relay route: guest proof, book write
  for (const code of ['SponsorVillageGuestRequired', 'SponsorVillageBookUnavailable', 'QuotaExceeded']) {
    const FS2 = { wallet: { address: 'W1' }, holdings: [] };
    const p2 = make()(FS2, false, { sponsoredVillage: true });
    p2.noteVillageRefusal({ ok: false, code });
    assert.deepEqual(p2.firstVillageVia(), { via: 'relay', signer: 'wallet', actor: 'W1' }, code);
  }
});
