// item25-1: the operator-paid Join's budget book (src/frontier/join-sponsor.mjs) on its own — daily caps (count and
// lamports), per-wallet / per-address / per-guest-key limits, the operator day, reserve → commit → settle / release,
// fail-closed persistence, metrics without addresses, the config checks and the resume check. Pure: no key, no chain,
// no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVNET_WORST, JoinSponsorBook, groupOf, ipTag, networkOf, operatorDay, releasedNow, shareWait, sponsorJoinConfigProblems, sponsorJoinLimits, SPONSOR_JOIN_MAX_DAILY_SOL } from '../src/frontier/join-sponsor.mjs';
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

test('per wallet, per network (IPv6 by /48), per guest key; the operator listener (ip null) is not address-limited', () => {
  const { b } = book({ limits: { dailyCount: 20, dailyLamports: 10_000_000, perWallet: 1, perIp: 2, perGuest: 1 } });
  b.reserve({ wallet: W1, ip: '2001:db8:1:2::10', worstLamports: 1 }).commit();
  assert.equal(code(() => b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 1 })), 'SponsorWalletLimit');
  b.reserve({ wallet: W2, ip: '2001:db8:1:2:ffff::1', worstLamports: 1 });            // held, same /48
  assert.equal(code(() => b.reserve({ wallet: W3, ip: '2001:db8:1:2::99', worstLamports: 1 })), 'SponsorIpLimit');
  assert.equal(code(() => b.reserve({ wallet: W3, ip: '2001:db8:1:3::1', worstLamports: 1 })), 'SponsorIpLimit', 'another /64 of the same /48 is the same network');
  b.reserve({ wallet: W3, ip: '2001:db8:2:2::1', worstLamports: 1, guest: G1 }).commit();   // another /48
  assert.equal(code(() => b.reserve({ wallet: 'Stake11111111111111111111111111111111111111', ip: null, guest: G1, worstLamports: 1 })), 'SponsorGuestLimit');
  // the operator listener: no address limit
  for (const w of ['Config1111111111111111111111111111111111111', 'BPFLoader1111111111111111111111111111111111']) b.reserve({ wallet: w, ip: null, worstLamports: 1 }).commit();
  const snap = b.snapshot();
  assert.equal(snap.used.count, 4);
  assert.equal(snap.used.networks, 2);
  assert.ok(!JSON.stringify(snap).includes('2001:db8'), 'no address in the metrics');
  assert.ok(!JSON.stringify(b.store.state).includes('2001:db8'), 'no address in the stored ledger');
  assert.equal(ipTag('2026-12-07', '2001:db8:1:2::10'), ipTag('2026-12-07', '2001:db8:1:2:ffff::1'));
  assert.notEqual(ipTag('2026-12-07', '2001:db8:1:2::10'), ipTag('2026-12-08', '2001:db8:1:2::10'), 'the tag changes daily');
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
  assert.ok(logs.some(l => /ip#[0-9a-f]{16}/.test(l)));
});

test('publicView says only whether a free Join is likely now', () => {
  const { b } = book({ limits: { dailyCount: 1 } });
  assert.deepEqual(b.publicView(), { on: true, day: '2026-12-07', resetsAt: Date.UTC(2026, 11, 7, 15) / 1000, available: true, requireGuest: false });
  b.reserve({ wallet: W1, ip: '203.0.113.1', worstLamports: 1 }).commit();
  assert.equal(b.publicView().available, false);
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

// ---- launch lane 2 (2026-12-25): fair shares -------------------------------------------------------------------------
// The live caps (runbook §2a): 60 units and 0.3 SOL a day, 3 a network, one a wallet; 2,000 acts, 200 a player, 400 a network.
const LIVE = { cluster: 'devnet', sponsorJoin: true, sponsorJoinDailyCount: 60, sponsorJoinDailySol: 0.3, sponsorFirstVillage: true, sponsorActs: true, sponsorFairShares: true };
const DAY0 = Date.UTC(2026, 11, 6, 15, 0, 0);   // 00:00 JST on the 7th
const hours = h => DAY0 + h * 3_600_000;
function live(extra = {}, at = hours(0.1)) {
  const clock = { t: at }, store = { state: {}, save() {} };
  const b = new JoinSponsorBook({ limits: sponsorJoinLimits({ ...LIVE, ...extra }), store, now: () => clock.t, log() {} });
  /** One whole start (Join and first village) at the real worst case; the refusal's code, or null. */
  const start = (wallet, ip) => {
    try {
      const j = b.reserve({ wallet, ip, worstLamports: DEVNET_WORST.join }); j.commit(); j.settle(DEVNET_WORST.join);
      const v = b.reserve({ kind: 'village', wallet, ip, worstLamports: DEVNET_WORST.village }); v.commit(); v.settle(DEVNET_WORST.village);
      return null;
    } catch (e) { return e; }
  };
  const act = (wallet, ip, o = {}) => { try { const t = b.reserveAct({ wallet, ip, worstLamports: 10_000, ...o }); t.commit(); t.settle(o.moved ?? o.worstLamports ?? 10_000); return null; } catch (e) { return e; } };
  return { b, store, clock, start, act };
}

test('fair shares: networks are an IPv4 address or an IPv6 /48, groups an IPv4 /16 or an IPv6 /32', () => {
  assert.deepEqual(['203.0.113.9', '::ffff:203.0.113.9', '2001:db8:1:2::9', '2001:0DB8:0001:ffff::1', '::1'].map(networkOf), ['203.0.113.9', '203.0.113.9', '2001:db8:1::/48', '2001:db8:1::/48', '0:0:0::/48']);
  assert.deepEqual(['203.0.113.9', '::ffff:203.0.113.9', '2001:db8:1:2::9', 'unknown'].map(groupOf), ['203.0.0.0/16', '203.0.0.0/16', '2001:db8::/32', 'unknown']);
});

test('fair shares: nobody takes more than is left; the last quarter of the day lets the kept room go', () => {
  const endsAt = DAY0 / 1000 + 86_400, at = (h, o) => shareWait({ cap: 60, nowMs: hours(h), endsAt, ...o });
  assert.equal(at(1, { mine: 28, units: 2, free: 32 }), null);
  assert.equal(at(1, { mine: 0, units: 2, free: 2 }), null, 'who has had nothing passes to the last unit');
  const wait = at(1, { mine: 30, units: 2, free: 30 });
  assert.ok(wait > hours(18) / 1000 && wait < endsAt);
  assert.notEqual(at((wait - 60 - DAY0 / 1000) / 3600, { mine: 30, units: 2, free: 30 }), null);
  assert.equal(at((wait + 1 - DAY0 / 1000) / 3600, { mine: 30, units: 2, free: 30 }), null, 'the time it names is the time it opens');
});

test('a flood from thousands of addresses of a few providers leaves whole starts for newcomers from elsewhere', () => {
  for (const [name, groups] of [['one IPv4 provider', ['v4:203.0']], ['one IPv6 provider', ['v6:2001:db8']], ['four providers', ['v4:203.0', 'v4:198.51', 'v6:2001:db8', 'v6:2001:db9']]]) {
    const { b, start } = live();
    let took = 0;
    for (let i = 0; i < 8_000; i++) {
      const g = groups[i % groups.length], k = Math.floor(i / groups.length);
      if (start(`FLOOD${i}`, g.startsWith('v4:') ? `${g.slice(3)}.${k >> 8 & 255}.${k & 255}` : `${g.slice(3)}:${k.toString(16)}::1`) === null) took++;
    }
    let welcome = 0;
    while (start(`NEW${welcome}`, `${20 + welcome}.7.7.7`) === null) welcome++;
    assert.ok(took <= Math.ceil(30 * groups.length / (groups.length + 1)), `${name}: the flood took ${took} of 30 starts`);
    assert.ok(welcome >= Math.floor(30 / (groups.length + 1)), `${name}: ${welcome} newcomers had a whole start after the flood`);
    assert.ok(b.snapshot().used.count <= 60 && b.snapshot().used.lamports <= 300_000_000, 'the operator\'s caps hold');
  }
});

test('fair shares: one provider alone gets the whole day in the end, and the refusal names the network and a time before midnight', () => {
  const { start, clock } = live({}, hours(9));
  let n = 0, e;
  while ((e = start(`HOME${n}`, `203.0.${n}.1`)) === null) n++;
  assert.equal(n, 15);
  assert.equal(e.code, 'SponsorIpLimit'); assert.equal(e.status, 429);
  assert.ok(e.extra.retryAt * 1000 > clock.t && e.extra.retryAt * 1000 < hours(24));
  clock.t = e.extra.retryAt * 1000 + 1000;
  assert.equal(start(`HOME${n++}`, `203.0.${n}.1`), null);
  clock.t = hours(23.99);
  while (start(`HOME${n}`, `203.0.${n}.1`) === null) n++;
  assert.equal(n, 30, 'nothing is left unused at midnight');
});

test('fair shares: a Join is taken only with room for its village, and the room stays that player\'s', () => {
  const { b, start } = live();
  const join = i => { const t = b.reserve({ wallet: `W${i}`, ip: `${20 + i}.1.1.1`, worstLamports: DEVNET_WORST.join }); t.commit(); t.settle(DEVNET_WORST.join); };
  for (let i = 0; i < 30; i++) join(i);
  assert.equal(code(() => join(30)), 'SponsorDailyCount', '30 players, not 60 without a village');
  assert.equal(b.publicView().available, false);
  assert.deepEqual(b.snapshot().kept, { count: 30, lamports: 30 * DEVNET_WORST.village });
  // someone who joined another day cannot take a kept place…
  assert.equal(code(() => b.reserve({ kind: 'village', wallet: 'OLD', ip: '99.1.1.1', worstLamports: DEVNET_WORST.village })), 'SponsorVillageDailyCount');
  // …acts cannot spend its SOL…
  assert.equal(code(() => b.reserveAct({ wallet: 'W1', ip: '21.1.1.1', worstLamports: 7_000_000 })), 'SponsorActDailySol');
  // …and all 30 place theirs
  for (let i = 0; i < 30; i++) b.reserve({ kind: 'village', wallet: `W${i}`, ip: `${20 + i}.1.1.1`, worstLamports: DEVNET_WORST.village }).commit();
  assert.equal(b.snapshot().used.count, 60);
  assert.equal(b.snapshot().kept.count, 0);
  assert.equal(start('late', '9.9.9.9').code, 'SponsorDailyCount');
  // a refused Join keeps nothing
  const c = live(); c.b.reserve({ wallet: 'W1', ip: '1.1.1.1', worstLamports: 1 }).release();
  assert.deepEqual([c.b.snapshot().kept.count, c.b.held.groups.size], [0, 0]);
});

test('fair shares: when more places were promised than fit, the first players to come still place their villages', () => {
  // 40 Joins from before the shares were on: 20 units are left, and 20 villages go in
  const join = (b, i) => { const t = b.reserve({ wallet: `W${i}`, ip: `${20 + i}.1.1.1`, worstLamports: DEVNET_WORST.join }); t.commit(); t.settle(DEVNET_WORST.join); };
  const village = (b, i, w) => { try { const t = b.reserve({ kind: 'village', wallet: `W${i}`, ip: `${20 + i}.1.1.1`, worstLamports: w }); t.commit(); t.settle(w); return null; } catch (e) { return e.code; } };
  const before = live({ sponsorFairShares: false });
  for (let i = 0; i < 40; i++) join(before.b, i);
  const on = live(); on.store.state = before.store.state;
  const placed = Array.from({ length: 40 }, (_, i) => village(on.b, i, 5_000_000));
  assert.deepEqual([placed.filter(x => x === null).length, placed.at(-1)], [20, 'SponsorVillageDailyCount']);
  // the cluster's rent rises after 30 Joins: as many villages as the SOL cap holds
  const { b } = live();
  for (let i = 0; i < 30; i++) join(b, i);
  const dear = Array.from({ length: 30 }, (_, i) => village(b, i, 9_800_000));
  assert.equal(dear.filter(x => x === null).length, Math.floor((300_000_000 - 30 * DEVNET_WORST.join) / 9_800_000));
  assert.ok(b.snapshot().used.lamports <= 300_000_000);
});

test('fair shares: acts of busy players and networks give way to players who acted less', () => {
  const { b, act } = live();
  let flood = 0, last;
  for (let i = 0; i < 12_000; i++) { const net = i % 20, e = act(`BUSY${net}-${i % 3}`, `203.0.${net}.1`); if (e) last = e; else flood++; }
  assert.equal(flood, 1_000, 'one provider: half of the day');
  assert.equal(last.code, 'SponsorActIpLimit');
  for (let n = 0; n < 40; n++) for (let k = 0; k < 20; k++) assert.equal(act(`NEW${n}`, `${20 + n}.1.1.1`), null, `newcomer ${n}, act ${k}`);
  // the last acts of the day: a player with many is refused, one with none is not
  const c = live();
  c.store.state.sponsorJoin = { day: '2026-12-07', count: 0, lamports: 0, wallets: {}, ips: {}, guests: {}, acts: { count: 1_900, lamports: 0, wallets: { busy: 150 }, ips: {} } };
  assert.equal(c.act('busy', '1.1.1.1').code, 'SponsorActWalletLimit');
  assert.equal(c.act('new', '2.2.2.2'), null);
  assert.ok(b.snapshot().acts.used.count <= 2_000);
});

test('fair shares: marches fund their escrow from at most half of the day\'s SOL, so they never close the door to new players', () => {
  const { b, act, start } = live({ sponsorMarches: true });
  const worst = 2_411_788;
  let sent = 0, e;
  for (let i = 0; i < 200; i++) { const r = act(`M${i % 20}`, `${20 + i % 20}.1.1.1`, { march: true, worstLamports: worst, moved: worst }); if (r) e = r; else sent++; }
  assert.equal(e.code, 'SponsorActDailySol');
  assert.ok(sent * worst <= 150_000_000 && sent >= 61, `${sent}`);
  // one more wide march is refused, so once the share is really used the view says so; acts go on
  let small = 0; while (act(`S${small % 40}`, `${20 + small % 40}.2.1.1`, { march: true, worstLamports: 60_000, moved: 60_000 }) === null) small++;
  assert.deepEqual([b.publicView().marches, b.publicView().acts], [{ on: true, available: false }, { on: true, available: true }]);
  let n = 0; while (start(`NEW${n}`, `${50 + n}.1.1.1`) === null) n++;
  assert.ok(n >= 15, `${n} newcomers after the marches`);
  // what a march did not spend is given back to the share
  const c = live({ sponsorMarches: true });
  assert.equal(c.act('m', '1.1.1.1', { march: true, worstLamports: 60_000, moved: 50_000 }), null);
  assert.equal(c.store.state.sponsorJoin.acts.marches.lamports, 50_000);
  assert.deepEqual(c.b.publicView().marches, { on: true, available: true });
  assert.equal('marches' in live().b.publicView(), false, 'absent without --sponsor-marches');
});

test('option --sponsor-join-releases: the day opens in steps, each refusal names the next one', () => {
  const { start, clock, b } = live({ sponsorJoinReleases: 6 });
  let n = 0; const fill = () => { let e; while ((e = start(`R${n}`, `${20 + n}.1.1.1`)) === null) n++; return e; };
  const e = fill();
  assert.equal(n, 5); assert.equal(e.code, 'SponsorDailyCount'); assert.equal(e.extra.retryAt * 1000, hours(4));
  assert.equal(b.publicView().available, false);
  clock.t = hours(4); assert.equal(b.publicView().available, true); fill(); assert.equal(n, 10);
  clock.t = hours(23.9); fill(); assert.equal(n, 30);
  assert.deepEqual(releasedNow({ cap: 60, releases: 6, nowMs: hours(23.9), endsAt: hours(24) / 1000 }), { units: 60, nextAt: hours(24) / 1000 });
});

test('fair shares: on in the relay\'s configuration, off by flag; the stored groups survive a restart and hold no address', () => {
  const P = ['--program', W1, '--season', '7', '--sponsor-join'];
  assert.equal(sponsorJoinLimits(loadFrontierConfig(P, {})).fairShares, true);
  assert.equal(sponsorJoinLimits(loadFrontierConfig([...P, '--sponsor-fair-shares', 'off'], {})).fairShares, undefined);
  assert.equal(loadFrontierConfig(P, { FRONTIER_SPONSOR_FAIR_SHARES: 'off' }).sponsorFairShares, false);
  assert.throws(() => loadFrontierConfig([...P, '--sponsor-fair-shares', 'no'], {}), /on or off/);
  assert.equal(sponsorJoinLimits(loadFrontierConfig([...P, '--sponsor-join-releases', '6'], {})).releases, 6);
  for (const bad of ['1', '25', '2.5', 'x']) assert.throws(() => loadFrontierConfig([...P, '--sponsor-join-releases', bad], {}), /sponsor-join-releases/);
  const { b, start, act, store } = live({ sponsorMarches: true });
  start('A', '203.0.113.9'); act('A', '2001:db8:1::1', { march: true, worstLamports: 60_000 });
  const saved = JSON.parse(JSON.stringify(store.state));
  assert.ok(!/203\.0|2001:db8/.test(JSON.stringify(saved)));
  const relay = s => ({ quota: {}, invitesUsed: {}, relayPending: {}, ...s });
  validateRelayRecords(relay(saved));
  const again = new JoinSponsorBook({ limits: b.limits, store: { state: saved, save() {} }, now: () => hours(1), log() {} });
  assert.equal(Object.values(again.ledger().L.groups)[0], 2, 'a Join and its village: two units, counted once');
  // a file from before the shares goes on counting; a broken one is refused
  const old = structuredClone(saved); delete old.sponsorJoin.groups; delete old.sponsorJoin.acts.groups; delete old.sponsorJoin.acts.marches.lamports;
  validateRelayRecords(relay(old));
  new JoinSponsorBook({ limits: b.limits, store: { state: old, save() {} }, now: () => hours(1), log() {} }).reserve({ wallet: 'B', ip: '203.0.113.10', worstLamports: 1 }).commit();
  for (const mut of [s => { s.groups = { x: 0 }; }, s => { s.acts.groups = []; }, s => { s.acts.marches.lamports = -1; }]) { const s = structuredClone(saved); mut(s.sponsorJoin); assert.throws(() => validateRelayRecords(relay(s)), /record is invalid/); }
});
