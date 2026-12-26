// item25-1: the operator-paid Join's budget book (src/frontier/join-sponsor.mjs) on its own — daily caps (count and
// lamports), per-wallet / per-address / per-guest-key limits, the operator day, reserve → commit → settle / release,
// fail-closed persistence, metrics without addresses, the config checks and the resume check. Pure: no key, no chain,
// no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVNET_WORST, forgetAddresses, JoinSponsorBook, VILLAGE_ROOM_SECS, groupOf, ipTag, networkOf, operatorDay, releasedNow, sponsorJoinConfigProblems, sponsorJoinLimits, SPONSOR_JOIN_MAX_DAILY_SOL } from '../src/frontier/join-sponsor.mjs';
import { checkFrontierConfig, loadFrontierConfig, validateRelayRecords } from '../src/frontier/config.mjs';

const W1 = '11111111111111111111111111111112';
const W2 = 'SysvarC1ock11111111111111111111111111111111';
const W3 = 'SysvarRent111111111111111111111111111111111';
const G1 = 'Vote111111111111111111111111111111111111111';
// 2026-12-07 05:00 UTC = 14:00 JST
const T0 = Date.UTC(2026, 11, 7, 5, 0, 0);

function book({ limits = {}, now = () => T0, save } = {}) {
  const store = { state: {}, saves: 0, save() { if (save) save(); store.saves++; } };
  const logs = [];
  const lim = Object.freeze({ dailyCount: 3, dailyLamports: 100_000, perWallet: 1, perIp: 2, perGuest: 1, requireGuest: false, dayOffsetMinutes: 540, ...limits });
  return { b: new JoinSponsorBook({ limits: lim, store, now, log: l => logs.push(l) }), store, logs };
}
const code = fn => { try { fn(); } catch (e) { return e.code; } return null; };

test('operatorDay: JST midnight by default; the day key and its end', () => {
  // 14:00 JST on the 7th
  assert.deepEqual(operatorDay(T0, 540), { day: '2026-12-07', endsAt: Date.UTC(2026, 11, 7, 15, 0, 0) / 1000 });
  // 23:59 JST on the 7th is still the 7th; 00:00 JST on the 8th is the 8th
  assert.equal(operatorDay(Date.UTC(2026, 11, 7, 14, 59, 0), 540).day, '2026-12-07');
  assert.equal(operatorDay(Date.UTC(2026, 11, 7, 15, 0, 0), 540).day, '2026-12-08');
  // UTC offset 0
  assert.deepEqual(operatorDay(T0, 0), { day: '2026-12-07', endsAt: Date.UTC(2026, 11, 8) / 1000 });
});

test('reserve → commit → settle counts one Join at what it really cost; release counts nothing', () => {
  const { b, store, logs } = book();
  const t = b.reserve({ wallet: W1, ip: '203.0.113.9', worstLamports: 30_000 });
  assert.equal(b.snapshot().inFlight.count, 1);
  assert.equal(store.state.sponsorJoin.count, 0, 'nothing stored while it is only held');
  t.commit();
  assert.equal(store.state.sponsorJoin.count, 1);
  assert.equal(store.state.sponsorJoin.lamports, 30_000, 'the worst case is stored before the bytes leave');
  assert.equal(b.snapshot().inFlight.count, 0);
  t.settle(12_000n);
  assert.equal(store.state.sponsorJoin.lamports, 12_000, 'settled down to fee + moved');
  t.release();
  assert.equal(store.state.sponsorJoin.count, 1, 'release after commit is a no-op');
  const r = b.reserve({ wallet: W2, ip: '203.0.113.10', worstLamports: 30_000 });
  r.release();
  r.release();
  assert.equal(b.snapshot().inFlight.count, 0);
  assert.equal(store.state.sponsorJoin.count, 1);
  assert.deepEqual(b.metrics.refused, {});
  assert.equal(b.metrics.committed, 1);
  assert.equal(b.metrics.released, 1);
  assert.ok(logs.some(l => /f\/join sponsored/.test(l)));
  assert.ok(logs.every(l => !l.includes('203.0.113')), 'no client address in a log line');
});

test('the daily count cap: in-flight Joins count, refusals name it and when it resets', () => {
  const { b } = book({ limits: { dailyCount: 2, perIp: 10 } });
  const a = b.reserve({ wallet: W1, ip: '198.51.100.1', worstLamports: 1 });
  const c = b.reserve({ wallet: W2, ip: '198.51.100.2', worstLamports: 1 });
  let err;
  try { b.reserve({ wallet: W3, ip: '198.51.100.3', worstLamports: 1 }); } catch (e) { err = e; }
  assert.equal(err.status, 429);
  assert.equal(err.code, 'SponsorDailyCount');
  assert.equal(err.extra.retryAt, Date.UTC(2026, 11, 7, 15) / 1000);
  c.release();
  const d = b.reserve({ wallet: W3, ip: '198.51.100.3', worstLamports: 1 });
  a.commit(); d.commit();
  assert.equal(code(() => b.reserve({ wallet: W2, ip: '198.51.100.4', worstLamports: 1 })), 'SponsorDailyCount');
  assert.equal(b.metrics.refused.SponsorDailyCount, 2);
});

test('the daily SOL cap: reserved at the worst case, freed by settle', () => {
  const { b } = book({ limits: { dailyCount: 10, dailyLamports: 50_000, perIp: 10 } });
  const a = b.reserve({ wallet: W1, ip: '198.51.100.1', worstLamports: 30_000 });
  assert.equal(code(() => b.reserve({ wallet: W2, ip: '198.51.100.2', worstLamports: 30_000 })), 'SponsorDailySol');
  a.commit();
  a.settle(10_000);
  const c = b.reserve({ wallet: W2, ip: '198.51.100.2', worstLamports: 30_000 });
  c.commit();
  assert.equal(b.snapshot().used.lamports, 40_000);
  assert.equal(code(() => b.reserve({ wallet: W3, ip: '198.51.100.3', worstLamports: 10_001 })), 'SponsorDailySol');
});

test('per wallet, per address (IPv6 by /64), per guest key; the operator listener (ip null) is not address-limited', () => {
  const { b } = book({ limits: { dailyCount: 20, dailyLamports: 10_000_000, perWallet: 1, perIp: 2, perGuest: 1 } });
  b.reserve({ wallet: W1, ip: '2001:db8:1:2::10', worstLamports: 1 }).commit();
  assert.equal(code(() => b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 1 })), 'SponsorWalletLimit');
  b.reserve({ wallet: W2, ip: '2001:db8:1:2:ffff::1', worstLamports: 1 });            // held, same /64
  assert.equal(code(() => b.reserve({ wallet: W3, ip: '2001:db8:1:2::99', worstLamports: 1 })), 'SponsorIpLimit');
  b.reserve({ wallet: W3, ip: '2001:db8:1:3::1', worstLamports: 1, guest: G1 }).commit();   // another /64
  assert.equal(code(() => b.reserve({ wallet: 'Stake11111111111111111111111111111111111111', ip: null, guest: G1, worstLamports: 1 })), 'SponsorGuestLimit');
  // the operator listener: no address limit
  for (const w of ['Config1111111111111111111111111111111111111', 'BPFLoader1111111111111111111111111111111111']) b.reserve({ wallet: w, ip: null, worstLamports: 1 }).commit();
  const snap = b.snapshot();
  assert.equal(snap.used.count, 4);
  assert.equal(snap.used.networks, 2);
  assert.ok(!JSON.stringify(snap).includes('2001:db8'), 'no address in the metrics');
  assert.ok(!JSON.stringify(b.store.state).includes('2001:db8'), 'no address in the stored ledger');
  const L = b.store.state.sponsorJoin;
  assert.equal(ipTag(L, '2001:db8:1:2::10'), ipTag(L, '2001:db8:1:2:ffff::1')); assert.ok(L.ips[ipTag(L, '2001:db8:1:2::10')] > 0);
});

test('requireGuest refuses a Join without the proof (403)', () => {
  const { b } = book({ limits: { requireGuest: true } });
  let err;
  try { b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 1 }); } catch (e) { err = e; }
  assert.equal(err.status, 403);
  assert.equal(err.code, 'SponsorGuestRequired');
  b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 1, guest: G1 }).commit();
});

test('a new operator day starts empty; a Join held across midnight is refused at commit, not counted on either day', () => {
  let t = T0;
  const { b, store } = book({ now: () => t, limits: { dailyCount: 1 } });
  b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 5 }).commit();
  assert.equal(code(() => b.reserve({ wallet: W2, ip: '203.0.113.2', worstLamports: 5 })), 'SponsorDailyCount');
  t = Date.UTC(2026, 11, 7, 15, 0, 1);   // 00:00:01 JST on the 8th
  const held = b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 5 });
  assert.equal(store.state.sponsorJoin.day, '2026-12-08');
  t = Date.UTC(2026, 11, 8, 15, 0, 1);   // and the 9th before it commits
  assert.equal(code(() => held.commit()), 'SponsorBookUnavailable');
  held.release();
  assert.equal(b.snapshot().used.count, 0);
  assert.equal(b.snapshot().inFlight.count, 0);
});

test('fail closed: a commit whose write fails refuses the Join and leaves the ledger as it was', () => {
  let broken = false;
  const { b, store } = book({ save: () => { if (broken) throw new Error('disk full'); } });
  b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 7 }).commit();
  broken = true;
  const t = b.reserve({ wallet: W2, ip: '203.0.113.2', worstLamports: 7 });
  let err;
  try { t.commit(); } catch (e) { err = e; }
  assert.equal(err.status, 503);
  assert.equal(err.code, 'SponsorBookUnavailable');
  assert.equal(store.state.sponsorJoin.count, 1);
  assert.equal(store.state.sponsorJoin.lamports, 7);
  assert.deepEqual(Object.keys(store.state.sponsorJoin.wallets), [W1]);
  assert.equal(t.committed, false);
  t.release();
  assert.equal(b.snapshot().inFlight.count, 0);
});

test('refusal log lines are rate-limited per code and carry no address', () => {
  let t = T0;
  const { b, logs } = book({ now: () => t, limits: { perWallet: 1 } });
  b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 1 }).commit();
  for (let i = 0; i < 5; i++) code(() => b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 1 }));
  assert.equal(logs.filter(l => l.includes('SponsorWalletLimit')).length, 1);
  t += 61_000;
  code(() => b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 1 }));
  assert.equal(logs.filter(l => l.includes('SponsorWalletLimit')).length, 2);
  assert.equal(b.metrics.refused.SponsorWalletLimit, 6);
  assert.ok(logs.every(l => !l.includes('203.0.113')));
  assert.ok(logs.some(l => l.includes('(wallet ')) && logs.every(l => !/ip#|\b[0-9a-f]{16,}\b/.test(l)), 'nor a tag of one beside the player');
});

test('publicView says only whether a free Join is likely now, and while it is not, from when', () => {
  const { b } = book({ limits: { dailyCount: 1 } });
  assert.deepEqual(b.publicView(), { on: true, day: '2026-12-07', resetsAt: Date.UTC(2026, 11, 7, 15) / 1000, available: true, requireGuest: false });
  b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 1 }).commit();
  const { available, retryAt, resetsAt } = b.publicView();
  assert.deepEqual([available, retryAt], [false, resetsAt], 'used up: from the operator\'s midnight');
});

test('config: off by default; devnet needs both caps stated; mainnet/testnet refused; typo guard on SOL', () => {
  const base = { cluster: 'devnet' };
  assert.deepEqual(sponsorJoinConfigProblems(base), []);
  assert.equal(sponsorJoinLimits(base), null);
  assert.deepEqual(sponsorJoinConfigProblems({ ...base, sponsorJoinDailyCount: 5 }), ['--sponsor-join-* options need --sponsor-join']);
  const on = { ...base, sponsorJoin: true };
  assert.deepEqual(sponsorJoinConfigProblems(on).sort(), ['--sponsor-join-daily-count is required off localnet', '--sponsor-join-daily-sol is required off localnet']);
  assert.deepEqual(sponsorJoinConfigProblems({ ...on, sponsorJoinDailyCount: 30, sponsorJoinDailySol: 0.1 }), []);
  assert.match(sponsorJoinConfigProblems({ ...on, cluster: 'mainnet-beta', sponsorJoinDailyCount: 30, sponsorJoinDailySol: 0.1 })[0], /no mainnet/);
  assert.match(sponsorJoinConfigProblems({ ...on, sponsorJoinDailyCount: 30, sponsorJoinDailySol: SPONSOR_JOIN_MAX_DAILY_SOL + 1 })[0], /daily-sol/);
  assert.match(sponsorJoinConfigProblems({ ...on, sponsorJoinDailyCount: 1.5, sponsorJoinDailySol: 0.1 })[0], /daily-count/);
  assert.match(sponsorJoinConfigProblems({ ...on, sponsorJoinDailyCount: 3, sponsorJoinDailySol: 0.1, sponsorJoinPerIp: 0 })[0], /per-ip/);
  // localnet: built-in small caps
  const lim = sponsorJoinLimits({ cluster: 'localnet', sponsorJoin: true });
  assert.deepEqual({ ...lim }, { dailyCount: 20, dailyLamports: 100_000_000, perWallet: 1, perIp: 3, perGuest: 1, requireGuest: false, dayOffsetMinutes: 540 });
  assert.equal(sponsorJoinLimits({ ...on, sponsorJoinDailyCount: 30, sponsorJoinDailySol: 0.25 }).dailyLamports, 250_000_000);
});

test('config: the relay flags parse and are checked with the rest', () => {
  const PIN = ['--program', W1, '--season', '7'];
  const cfg = loadFrontierConfig([...PIN, '--sponsor-join', '--sponsor-join-daily-count', '30', '--sponsor-join-daily-sol', '0.2', '--sponsor-join-per-ip', '4', '--sponsor-join-require-guest'], {});
  assert.equal(cfg.sponsorJoin, true);
  assert.equal(cfg.sponsorJoinDailyCount, 30);
  assert.equal(cfg.sponsorJoinDailySol, 0.2);
  assert.equal(cfg.sponsorJoinPerIp, 4);
  assert.equal(cfg.sponsorJoinRequireGuest, true);
  assert.equal(cfg.sponsorJoinPerWallet, null);
  assert.throws(() => loadFrontierConfig([...PIN, '--sponsor-join-daily-count', '30'], {}), /need --sponsor-join/);
  assert.ok(checkFrontierConfig({ ...cfg, sponsorJoinDailySol: -1 }).some(p => /daily-sol/.test(p)));
  const env = loadFrontierConfig(PIN, { FRONTIER_SPONSOR_JOIN: '1', FRONTIER_SPONSOR_JOIN_DAILY_COUNT: '5' });
  assert.equal(env.sponsorJoin, true);
  assert.equal(env.sponsorJoinDailyCount, 5);
});

test('resume: a stored sponsored-Join ledger is checked like the other relay records', () => {
  const ok = { quota: {}, invitesUsed: {}, relayPending: {}, sponsorJoin: { day: '2026-12-07', count: 2, lamports: 20_000, wallets: { [W1]: 1, [W2]: 1 }, ips: { '0123456789abcdef': 2 }, guests: {} } };
  validateRelayRecords(ok);
  validateRelayRecords({ quota: {}, invitesUsed: {}, relayPending: {} });
  for (const bad of [{ ...ok.sponsorJoin, day: 'today' }, { ...ok.sponsorJoin, count: -1 }, { ...ok.sponsorJoin, wallets: { [W1]: 0 } }, { ...ok.sponsorJoin, ips: null }]) {
    assert.throws(() => validateRelayRecords({ ...ok, sponsorJoin: bad }), /sponsored-Join record is invalid/);
  }
});

// ---- launch lane 2: fair shares ---------------------------------------------------------------------------------------
// The live caps (runbook §2a): 60 units and 0.3 SOL a day, 3 a network, one a wallet; 2,000 acts, 200 a player, 400 a network.
const LIVE = { cluster: 'devnet', sponsorJoin: true, sponsorJoinDailyCount: 60, sponsorJoinDailySol: 0.3, sponsorFirstVillage: true, sponsorActs: true, sponsorFairShares: true };
const DAY0 = Date.UTC(2026, 11, 6, 15, 0, 0);   // 00:00 JST on the 7th
const hours = h => DAY0 + h * 3_600_000;
const OFF = { sponsorFairShares: false };
function live(extra = {}, at = hours(0)) {
  const clock = { t: at }, store = { state: {}, save() {} };
  const limits = sponsorJoinLimits({ ...LIVE, ...extra });
  const b = new JoinSponsorBook({ limits, store, now: () => clock.t, log() {} });
  /** One Join or first village at the real worst case; the refusal, or null. */
  const one = (kind, wallet, ip, w = DEVNET_WORST[kind]) => { try { const t = b.reserve({ kind, wallet, ip, worstLamports: w }); t.commit(); t.settle(w); return null; } catch (e) { return e; } };
  const start = (wallet, ip) => one('join', wallet, ip) ?? one('village', wallet, ip);
  const act = (wallet, ip, o = {}) => { try { const t = b.reserveAct({ wallet, ip, worstLamports: 10_000, ...o }); t.commit(); t.settle(o.moved ?? o.worstLamports ?? 10_000); return null; } catch (e) { return e; } };
  return { b, store, clock, start, act, one, limits, join: (w, ip) => one('join', w, ip), village: (w, ip) => one('village', w, ip) };
}
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const passed = l => l.filter(e => e === null).length;
const far = i => `${20 + i}.7.7.7`;   // unrelated networks: each its own provider

test('fair shares: networks are an IPv4 address or an IPv6 /48, providers an IPv4 /16 or an IPv6 /32; the limits themselves go on counting an IPv6 /64', () => {
  assert.deepEqual(['203.0.113.9', '::ffff:203.0.113.9', '2001:db8:1:2::9', '2001:0DB8:0001:ffff::1', '::1'].map(networkOf), ['203.0.113.9', '203.0.113.9', '2001:db8:1::/48', '2001:db8:1::/48', '0:0:0::/48']);
  assert.deepEqual(['203.0.113.9', '::ffff:203.0.113.9', '2001:db8:1:2::9', 'unknown'].map(groupOf), ['203.0.0.0/16', '203.0.0.0/16', '2001:db8::/32', 'unknown']);
  const tag = ip => ipTag({ day: '2026-12-07', secret: 'ab'.repeat(32) }, ip);
  assert.notEqual(tag('2001:db8:1:2::9'), tag('2001:db8:1:3::9')); assert.equal(tag('2001:db8:1:2::9'), tag('2001:db8:1:2::a'));
});

test('an ordinary day: people who share a carrier, a school or a building start as without the shares', () => {
  const crowds = {
    '10 phones of one carrier, a /64 each, one /48': i => (i < 10 ? `2001:db8:77:${(0x100 + i).toString(16)}::1` : null),
    '10 homes of one provider, a /56 each, one /48': i => (i < 10 ? `2001:db8:78:${(i * 0x100).toString(16)}::1` : null),
    '15 pupils in 5 rooms, a /64 each, one /48': i => (i < 15 ? `2001:db8:79:${i % 5 + 1}::${i + 1}` : null),
    '10 people behind one IPv4 address': i => (i < 10 ? '203.0.113.50' : null),
  };
  for (const [name, ip] of Object.entries(crowds)) for (const h of [0, 10, 20]) {
    const got = extra => { const x = live(extra, hours(h)); return many(15, i => (ip(i) === null ? undefined : x.start(`P${i}`, ip(i))?.code ?? 'started')); };
    assert.deepEqual(got({}), got(OFF), `${name}, ${h}:00`);
  }
  // the players' acts too: four players of one carrier use what they would without the shares
  const acts = extra => { const x = live(extra); return passed(many(1_000, i => x.act(`A${i % 4}`, `2001:db8:77:${i % 4 + 1}::1`))); };
  assert.deepEqual([acts({}), acts(OFF)], [800, 800]);
});

test('--sponsor-fair-shares off: every answer and every stored count is what it was before them', () => {
  const x = live(OFF), y = live(OFF);
  assert.equal(passed(many(10, i => x.join(`P${i}`, `2001:db8:77:${i + 1}::1`))), 10, 'an IPv6 /64 is a network, as before');
  assert.equal(x.join('P10', '2001:db8:77:1::2'), null); assert.equal(x.join('P11', '2001:db8:77:1::3'), null); assert.equal(x.join('P12', '2001:db8:77:1::4').code, 'SponsorIpLimit');
  y.join('A', '1.1.1.1');
  assert.deepEqual(Object.keys(y.store.state.sponsorJoin), ['day', 'count', 'lamports', 'wallets', 'ips', 'guests', 'secret', 'villages']);
  assert.equal('kept' in y.b.snapshot() || 'shares' in y.b.snapshot(), false);
  // the last unit goes to a Join, with or without room for its village
  const z = live(OFF); assert.deepEqual([passed(many(61, i => z.join(`J${i}`, far(i)))), z.b.publicView().available], [60, false]);
});

test('a flood from one provider leaves whole starts for people from elsewhere, all day long', () => {
  for (const [name, ip] of [['IPv4', k => `203.0.${k >> 8 & 255}.${k & 255}`], ['IPv6', k => `2001:db8:${(k & 0xffff).toString(16)}::1`], ['one /48', k => `2001:db8:1:${(k & 0xffff).toString(16)}::1`]]) {
    for (const h of [0, 6, 12, 18]) {
      const { b, start } = live({}, hours(h));
      many(3_000, i => start(`F${i}`, ip(i)));
      const welcome = passed(many(30, i => start(`N${i}`, far(i))));
      assert.ok(welcome >= Math.floor(15 * (24 - h) / 24), `${name} at ${h}:00: ${welcome} newcomers started after the flood`);
      const u = b.snapshot().used; assert.ok(u.count <= 60 && u.lamports <= 300_000_000, 'the operator\'s caps hold');
    }
    // the flood goes on all day, a newcomer comes every hour
    const x = live(), came = [];
    for (let m = 0; m < 1_440; m += 5) { x.clock.t = hours(m / 60); x.start(`F${m}`, ip(m)); if (m % 60 === 30) came.push(x.start(`N${m}`, far(m / 60 | 0)) === null); }
    assert.ok(came.slice(0, 15).every(Boolean), `${name}: half of the day's 30 starts went to them, one by one as they came (${came.map(Number).join('')})`);
    assert.ok(x.b.snapshot().used.count >= 59, 'and hardly a place is left unused');
  }
  // people who have only joined so far count with the room kept for their villages: 15 of one provider are half of the day
  const { join } = live(); assert.equal(passed(many(40, i => join(`J${i}`, `203.0.${i}.1`))), 15);
});

test('a flood from many unrelated networks: one start each while places are low, so people from new networks still find some', () => {
  for (const [k, least] of [[5, 15], [10, 15], [15, 15], [20, 10]]) {
    const x = live(); for (let round = 0; round < 3; round++) many(k, i => x.start(`F${i}-${round}`, far(i)));
    assert.ok(passed(many(30, i => x.start(`N${i}`, `${120 + i}.1.1.1`))) >= least, `${k} networks with 3 wallets each`);
  }
});

test('joining and doing nothing costs one place, as without the shares: the room for a village is kept for ten minutes', () => {
  const x = live();
  assert.equal(passed(many(10, i => x.join(`W${i}`, far(i)))), 10);
  assert.deepEqual(x.b.snapshot().kept, { count: 10, lamports: 10 * DEVNET_WORST.village });
  x.clock.t += VILLAGE_ROOM_SECS * 1000 - 1000; assert.equal(x.b.snapshot().kept.count, 10);
  x.clock.t += 1000; assert.equal(x.b.snapshot().kept.count, 0);
  // the verifier's table: 3 wallets from each of K networks join and never place a village; who can still start?
  for (const k of [4, 6, 8, 10, 15, 20]) {
    const left = extra => { const y = live(extra); for (let round = 0; round < 3; round++) { many(k, i => y.join(`F${i}-${round}`, far(i))); y.clock.t += 11 * 60_000; } return passed(many(30, i => y.start(`N${i}`, `${120 + i}.1.1.1`))); };
    assert.ok(left({}) >= left(OFF), `${k} networks: ${left({})} newcomers, ${left(OFF)} without the shares`);
  }
  // someone who comes back later is not worse off than before: one free unit is enough, also from a network that had its share
  assert.equal(x.village('W0', far(0)), null);
  const y = live(); for (let i = 0; i < 3; i++) y.join(`S${i}`, `2001:db8:5:${i}::1`); many(40, i => y.start(`F${i}`, `203.0.${i}.1`)); y.clock.t += 11 * 60_000;
  assert.equal(y.join('S9', '2001:db8:5:9::1').code, 'SponsorIpLimit', 'places are low, and this network had its start');
  assert.equal(passed(many(3, i => y.village(`S${i}`, `2001:db8:5:${i}::1`))), 3, 'but those who joined place their villages');
  assert.equal(y.village('OLD', '203.0.250.1').code, 'SponsorVillageIpLimit', 'someone of that provider who joined another day waits');
});

test('a Join is taken only with room for its village; the room is that player\'s, and the refusal names when it opens', () => {
  const x = live(), { b } = x;
  assert.equal(passed(many(30, i => x.join(`W${i}`, far(i)))), 30);
  const full = x.join('W30', far(30));
  assert.deepEqual([full.code, full.extra.retryAt], ['SponsorDailyCount', DAY0 / 1000 + VILLAGE_ROOM_SECS]);
  // (the start screen names the time at which somebody new is let in: not a second too early)
  const { available, retryAt } = b.publicView(); assert.deepEqual([available, retryAt], [false, full.extra.retryAt]);
  for (const [ms, is] of [[-1, [false, retryAt, 'SponsorDailyCount']], [0, [true, undefined, undefined]]]) {
    const y = live(); many(30, i => y.join(`W${i}`, far(i))); y.clock.t = retryAt * 1000 + ms;
    const v = y.b.publicView(); assert.deepEqual([v.available, v.retryAt, y.join('W30', far(30))?.code], is);
  }
  // someone who joined another day waits too, acts cannot spend its SOL, and all 30 place theirs
  assert.deepEqual([x.village('OLD', '99.1.1.1').code, x.village('OLD', '99.1.1.1').extra.retryAt], ['SponsorVillageDailyCount', DAY0 / 1000 + VILLAGE_ROOM_SECS]);
  assert.equal(x.act('W1', far(1), { worstLamports: 7_000_000 }).code, 'SponsorActDailySol');
  assert.equal(passed(many(30, i => x.village(`W${i}`, far(i)))), 30);
  assert.deepEqual([b.snapshot().used.count, b.snapshot().kept.count], [60, 0]);
  assert.deepEqual([x.join('late', '9.9.9.9').code, x.join('late', '9.9.9.9').extra.retryAt], ['SponsorDailyCount', hours(24) / 1000]);
  // unused rooms open at the time the refusal named; one unit left is no start
  const y = live(); many(30, i => y.join(`W${i}`, far(i)));
  y.clock.t = y.join('N', '9.9.9.9').extra.retryAt * 1000; assert.equal(y.start('N', '9.9.9.9'), null);
  const z = live(OFF); many(59, i => z.join(`W${i}`, far(i))); const on = live(); on.store.state = z.store.state;
  assert.equal(on.join('N', '99.9.9.9').code, 'SponsorDailyCount');
  // a refused Join keeps nothing; the room survives a restart
  const c = live(); c.b.reserve({ wallet: 'W1', ip: '1.1.1.1', worstLamports: 1 }).release();
  assert.deepEqual([c.b.snapshot().kept.count, c.b.held.groups.size, c.b.held.rooms.size], [0, 0, 0]);
  c.join('W2', '2.2.2.2');
  const again = new JoinSponsorBook({ limits: c.limits, store: { state: JSON.parse(JSON.stringify(c.store.state)), save() {} }, now: () => c.clock.t, log() {} });
  assert.equal(again.snapshot().kept.count, 1);
});

test('fair shares: when more places were promised than fit, the first players to come still place their villages', () => {
  // the cluster's rent rises after 30 Joins: as many villages as the SOL cap holds
  const x = live(); many(30, i => x.join(`W${i}`, far(i)));
  const dear = many(30, i => x.one('village', `W${i}`, far(i), 9_800_000));
  assert.equal(passed(dear), Math.floor((300_000_000 - 30 * DEVNET_WORST.join) / 9_800_000));
  assert.ok(x.b.snapshot().used.lamports <= 300_000_000);
});

test('fair shares: a refusal names the first second at which the same request passes, never the second before', () => {
  let checked = 0;
  for (const h of [0, 3.3, 9, 14.7, 20.2, 23.5]) for (const [who, ips] of [['one provider', i => `203.0.${i}.1`], ['one building', () => '198.51.100.7'], ['unrelated', far]]) for (const villages of [true, false]) {
    const x = live({}, hours(h) + 777);
    many(40, i => (villages ? x.start : x.join)(`W${i}`, ips(i)));
    for (const [kind, w, ip] of [['join', 'NEXT', ips(3)], ['village', 'W3', ips(3)], ['village', 'OLD', ips(4)]]) {
      const e = x.one(kind, w, ip); if (e === null || e.extra.retryAt === undefined) continue;
      const at = e.extra.retryAt; assert.ok(at * 1000 > x.clock.t && at <= hours(24) / 1000);
      if (at === hours(24) / 1000) continue;
      const now = x.clock.t, asks = t => { x.clock.t = t; try { x.b.reserve({ kind, wallet: w, ip, worstLamports: DEVNET_WORST[kind] }).release(); return null; } catch (r) { return r; } finally { x.clock.t = now; } };
      assert.notEqual(asks(at * 1000 - 1), null, `${who} ${kind} at ${h}: refused until then`);
      assert.equal(asks(at * 1000), null, `${who} ${kind} at ${h}: passes in that very second`); checked++;
    }
  }
  assert.ok(checked >= 20, `${checked}`);
});

test('fair shares: one provider alone gets every place in the end', () => {
  const { start, clock } = live({}, hours(9));
  let n = 0, e;
  while ((e = start(`HOME${n}`, `203.0.${n}.1`)) === null) n++;
  assert.equal(n, 21, 'at 9:00, 18 of the 60 places are kept'); assert.deepEqual([e.code, e.status], ['SponsorIpLimit', 429]);
  clock.t = hours(23.99);
  while (start(`HOME${n}`, `203.0.${n}.1`) === null) n++;
  assert.equal(n, 30, 'nothing is left unused at midnight');
});

test('fair shares: an ordinary day of 100 visitors gives out as many places as without them, whoever of them places a village', () => {
  for (const part of [1, 0.75, 0.5, 0.25]) {
    const day = extra => { const x = live(extra); let joined = 0;
      for (let i = 0; i < 100; i++) { x.clock.t = hours(i * 0.239); if (x.join(`H${i}`, far(i)) !== null) continue; joined++; if (i * 7919 % 100 / 100 < part) x.village(`H${i}`, far(i)); }
      return { joined, used: x.b.snapshot().used.count }; };
    const on = day({}), off = day(OFF);
    assert.ok(on.used >= off.used - 1 && on.joined >= off.joined - 1, `${part}: ${JSON.stringify({ on, off })}`);
  }
});

test('fair shares: acts of busy players and networks give way to players who acted less', () => {
  const { b, act } = live();
  let flood = 0, last;
  for (let i = 0; i < 12_000; i++) { const net = i % 20, e = act(`BUSY${net}-${i % 3}`, `203.0.${net}.1`); if (e) last = e; else flood++; }
  assert.equal(flood, 1_000, 'one provider: half of the day');
  assert.equal(last.code, 'SponsorActIpLimit'); assert.ok(last.extra.retryAt > DAY0 / 1000 && last.extra.retryAt < hours(1) / 1000, 'and the time the next act opens');
  for (let n = 0; n < 40; n++) for (let k = 0; k < 20; k++) assert.equal(act(`NEW${n}`, far(n)), null, `newcomer ${n}, act ${k}`);
  // the last acts of the day: a player with many is refused, one with none is not
  const c = live();
  c.store.state.sponsorJoin = { day: '2026-12-07', count: 0, lamports: 0, wallets: {}, ips: {}, guests: {}, acts: { count: 1_900, lamports: 0, wallets: { busy: 150 }, ips: {} } };
  assert.equal(c.act('busy', '1.1.1.1').code, 'SponsorActWalletLimit');
  assert.equal(c.act('new', '2.2.2.2'), null);
  assert.ok(b.snapshot().acts.used.count <= 2_000);
  // one IPv6 customer with a /48 and many /64: 400 a /64 while acts are plenty, 400 in all once they are low
  const d = live(); let got = 0; for (let i = 0; i < 2_000; i++) got += act6(d, i); assert.equal(got, 1_000);
});
const act6 = (x, i) => (x.act(`S${i % 10}`, `2001:db8:1:${i % 5 + 1}::1`) === null ? 1 : 0);

test('fair shares: marches fund their escrow from a part of the day\'s SOL, so they never close the door to new players', () => {
  const { b, act, start } = live({ sponsorMarches: true });
  const worst = 2_411_788;
  let sent = 0, e;
  for (let i = 0; i < 200; i++) { const r = act(`M${i % 20}`, far(i % 20), { march: true, worstLamports: worst, moved: worst }); if (r) e = r; else sent++; }
  assert.equal(e.code, 'SponsorActDailySol');
  assert.ok(sent * worst <= 150_000_000 && sent >= 61, `${sent}`);
  // one more wide march is refused, so once the share is really used the view says so; acts go on
  let small = 0; while (act(`S${small % 40}`, `${60 + small % 40}.2.1.1`, { march: true, worstLamports: 60_000, moved: 60_000 }) === null) small++;
  assert.deepEqual([b.publicView().marches, b.publicView().acts], [{ on: true, available: false }, { on: true, available: true }]);
  // the SOL that is left is 15 starts: one provider does not get them all either
  many(200, i => start(`F${i}`, `203.0.${i}.1`));
  const n = passed(many(30, i => start(`NEW${i}`, `${120 + i}.1.1.1`)));
  assert.ok(n >= 6, `${n} newcomers after the marches and a flood`);
  // what a march did not spend is given back to the share
  const c = live({ sponsorMarches: true });
  assert.equal(c.act('m', '1.1.1.1', { march: true, worstLamports: 60_000, moved: 50_000 }), null);
  assert.equal(c.store.state.sponsorJoin.acts.marches.lamports, 50_000);
  assert.deepEqual(c.b.publicView().marches, { on: true, available: true });
  assert.equal('marches' in live().b.publicView(), false, 'absent without --sponsor-marches');
});

test('option --sponsor-join-releases: the day opens in steps, each refusal names the next one', () => {
  const { start, clock, b } = live({ sponsorJoinReleases: 6 }, hours(0.1));
  let n = 0; const fill = () => { let e; while ((e = start(`R${n}`, far(n))) === null) n++; return e; };
  const e = fill();
  assert.equal(n, 5); assert.equal(e.code, 'SponsorDailyCount'); assert.equal(e.extra.retryAt * 1000, hours(4));
  assert.deepEqual([b.publicView().available, b.publicView().retryAt], [false, e.extra.retryAt]);
  clock.t = hours(4); assert.equal(b.publicView().available, true); fill(); assert.equal(n, 10);
  clock.t = hours(23.9); fill(); assert.equal(n, 30);
  assert.equal(releasedNow({ cap: 60, releases: 6, s: hours(23.9) / 1000, endsAt: hours(24) / 1000 }), 60);
});

test('fair shares: on in the relay\'s configuration, with a start point and a start per network; off by flag', () => {
  const P = ['--program', W1, '--season', '7', '--sponsor-join'], limits = (...a) => sponsorJoinLimits(loadFrontierConfig([...P, ...a], {}));
  assert.deepEqual(limits().shares, { from: 50, perNetwork: 1 });
  assert.deepEqual(limits('--sponsor-shares-from', '40', '--sponsor-shares-per-network', '3').shares, { from: 40, perNetwork: 3 });
  assert.equal(limits('--sponsor-fair-shares', 'off').shares, undefined);
  assert.equal(loadFrontierConfig(P, { FRONTIER_SPONSOR_FAIR_SHARES: 'off' }).sponsorFairShares, false);
  assert.throws(() => loadFrontierConfig([...P, '--sponsor-fair-shares', 'no'], {}), /on or off/);
  for (const bad of ['0', '100', '-1', '1.5', 'x']) assert.throws(() => limits('--sponsor-shares-from', bad), /sponsor-shares-from/);
  for (const bad of ['0', '-1', '1.5', 'x']) assert.throws(() => limits('--sponsor-shares-per-network', bad), /sponsor-shares-per-network/);
  assert.throws(() => limits('--sponsor-fair-shares', 'off', '--sponsor-shares-from', '40'), /need --sponsor-fair-shares on/);
  assert.throws(() => loadFrontierConfig(['--program', W1, '--season', '7', '--sponsor-shares-from', '40'], {}), /need --sponsor-join/);
  assert.equal(limits('--sponsor-join-releases', '6').releases, 6);
  for (const bad of ['1', '25', '2.5', 'x']) assert.throws(() => limits('--sponsor-join-releases', bad), /sponsor-join-releases/);
});

test('fair shares: what they store survives a restart, holds no address, and a file without it goes on counting', () => {
  const { b, start, act, join, store } = live({ sponsorMarches: true }, hours(1));
  start('A', '203.0.113.9'); join('C', '2001:db8:2::1'); act('A', '2001:db8:1::1', { march: true, worstLamports: 60_000 });
  const saved = JSON.parse(JSON.stringify(store.state));
  assert.ok(!/203\.0|2001:db8/.test(JSON.stringify(saved)));
  const relay = s => ({ quota: {}, invitesUsed: {}, relayPending: {}, ...s });
  validateRelayRecords(relay(saved));
  assert.equal(saved.sponsorJoin.rooms.C.until, hours(1) / 1000 + VILLAGE_ROOM_SECS);
  const old = structuredClone(saved); for (const k of ['groups', 'rooms']) delete old.sponsorJoin[k]; delete old.sponsorJoin.acts.groups; delete old.sponsorJoin.acts.marches.lamports;
  validateRelayRecords(relay(old));
  new JoinSponsorBook({ limits: b.limits, store: { state: old, save() {} }, now: () => hours(1), log() {} }).reserve({ wallet: 'B', ip: '203.0.113.10', worstLamports: 1 }).commit();
  for (const mut of [s => { s.groups = { x: 0 }; }, s => { s.acts.groups = []; }, s => { s.acts.marches.lamports = -1; }, s => { s.rooms = []; }, s => { s.rooms.C.until = 'soon'; }]) { const s = structuredClone(saved); mut(s.sponsorJoin); assert.throws(() => validateRelayRecords(relay(s)), /record is invalid/); }
});

// ---- launch lane 2: the day's secret (address-tags.mjs) ---------------------------------------------------------------------
/** The gateway stopped and started again, `h` hours into the day: what is on file, in a new process. */
const restarted = (x, h) => { const y = live({}, hours(h)); y.store.state = JSON.parse(JSON.stringify(x.store.state)); return y; };

test('addresses: the limits go on over a restart; at the operator\'s midnight the secret goes, with everything that was counted by address', () => {
  const x = live(), me = '203.0.113.9';
  assert.equal(passed(many(4, i => x.start(`P${i}`, me))), 3); x.act('P0', me);
  const y = restarted(x, 20), was = structuredClone(y.store.state.sponsorJoin);
  assert.deepEqual([y.start('P9', me).code, y.act('P9', me), y.start('P9', '203.0.113.10')], ['SponsorIpLimit', null, null]);
  assert.equal(y.store.state.sponsorJoin.acts.ips[ipTag(was, me)], 2);
  y.clock.t = hours(24); y.b.ledger();
  const { sponsorJoin: L } = y.store.state;
  assert.match(was.secret, /^[0-9a-f]{64}$/); assert.match(L.secret, /^[0-9a-f]{64}$/); assert.notEqual(L.secret, was.secret);
  assert.deepEqual([L.ips, L.villages.ips, L.groups, L.acts], [{}, {}, undefined, undefined]);
  assert.equal(y.start('Q0', me), null); assert.ok(!Object.keys(was.ips).includes(Object.keys(L.ips)[0]), 'the same address, another tag');
});

test('addresses: what an older gateway counted under plain hashes goes on under tags, also when it ran in between', () => {
  // (sha256 of a fixed text, the day and the address: whoever has the file can try every address)
  const PLAIN = { '203.0.113.9': '7a7bfadfb46a417c', '2001:db8:1:2::9': 'f3cfd96f92768778' }, [v4, v6] = Object.keys(PLAIN), counts = o => Object.values(o).sort();
  const old = { day: '2026-12-07', count: 5, lamports: 9, wallets: { A: 1, B: 1, C: 1 }, ips: { [PLAIN[v4]]: 3 }, guests: {}, villages: { count: 2, ips: { [PLAIN[v6]]: 2 } }, acts: { count: 4, lamports: 1, wallets: { A: 4 }, ips: { [PLAIN[v4]]: 4 } } };
  const x = live({}, hours(1)); x.store.state = { sponsorJoin: structuredClone(old) };
  assert.equal(x.join('D', v4).code, 'SponsorIpLimit'); assert.equal(x.start('D', v6), null); assert.equal(x.act('D', v4), null);
  const { sponsorJoin: L } = x.store.state;
  assert.deepEqual([L.ips, L.villages.ips, L.acts.ips].map(counts), [[1, 3], [3], [5]]);
  L.ips[PLAIN[v4]] = 1; L.ips[PLAIN[v6]] = 2;   // (the older gateway again: it counts anew, beside the tags it does not know)
  const y = restarted(x, 2); assert.equal(y.join('E', v6).code, 'SponsorIpLimit');
  assert.deepEqual(counts(y.store.state.sponsorJoin.ips), [3, 4]);
  assert.ok(!Object.values(PLAIN).some(h => JSON.stringify([L.villages, L.acts, y.store.state]).includes(h)));
  // a secret that is none: a new one, never a reason to stay down
  for (const wrong of [undefined, null, 7, 'x']) { const z = restarted(y, 3); z.store.state.sponsorJoin.secret = wrong; assert.equal(z.start('F', '198.51.100.1'), null); assert.match(z.store.state.sponsorJoin.secret, /^[0-9a-f]{64}$/); }
});

test('addresses: no order tells whose tag is whose, and a gateway without the book keeps none', () => {
  const x = live(); many(12, i => { x.start(`P${i}`, far(i)); x.act(`P${i}`, far(i)); });
  const state = JSON.parse(JSON.stringify(x.store.state)), { sponsorJoin: L } = state;
  for (const o of [L.ips, L.villages.ips, L.groups, L.acts.ips, L.acts.groups]) assert.deepEqual(Object.keys(o), Object.keys(o).sort());
  assert.notDeepEqual(Object.keys(L.ips), many(12, i => ipTag(L, far(i))));
  forgetAddresses(state);
  assert.deepEqual([L.ips, L.villages.ips, L.groups, L.acts.ips, L.acts.groups, L.secret], [{}, {}, {}, {}, {}, undefined]);
  assert.deepEqual([L.count, L.villages.count, L.acts.count, Object.keys(L.wallets).length], [24, 12, 12, 12]);
  validateRelayRecords({ quota: {}, invitesUsed: {}, relayPending: {}, ...state });
  for (const none of [{}, null, undefined]) assert.doesNotThrow(() => forgetAddresses(none));
});
