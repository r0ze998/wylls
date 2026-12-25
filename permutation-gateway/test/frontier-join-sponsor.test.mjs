// item25-1: the operator-paid Join's budget book (src/frontier/join-sponsor.mjs) on its own — daily caps (count and
// lamports), per-wallet / per-address / per-guest-key limits, the operator day, reserve → commit → settle / release,
// fail-closed persistence, metrics without addresses, the config checks and the resume check. Pure: no key, no chain,
// no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JoinSponsorBook, ipTag, operatorDay, sponsorJoinConfigProblems, sponsorJoinLimits, SPONSOR_JOIN_MAX_DAILY_SOL } from '../src/frontier/join-sponsor.mjs';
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

// launch lane 2 (2026-12-25): the relay's own words for a finished send, spelled out here on purpose. The restart tests
// proper are frontier-relay-resume.test.mjs (a file CI's key-free jobs leave out); this one keeps the list in CI.
test('resume: a landed, a failed and a dropped (expired) send all load again; an outcome no relay writes does not', () => {
  const sig = '1'.repeat(64);
  const state = over => ({ quota: {}, invitesUsed: {}, relayPending: { [`sig:${sig}`]: { status: 'finalized', signature: sig, lastValidBlockHeight: 150,
    feePayer: W2, slotFloor: 77, kind: 'Join', quotaKey: 'addr:203.0.113.9', day: 3, moved: '2600960', ...over } } });
  for (const outcome of ['landed', 'failed', 'expired']) assert.doesNotThrow(() => validateRelayRecords(state({ outcome })), outcome);
  assert.doesNotThrow(() => validateRelayRecords(state({ status: 'submitted' })));
  for (const outcome of ['pending', 'unknown', 'cleared', null]) assert.throws(() => validateRelayRecords(state({ outcome })), /signed-attempt record is invalid/, String(outcome));
  assert.throws(() => validateRelayRecords(state({})), /signed-attempt record is invalid/, 'finalized without an outcome');
});

test('resume: a stored sponsored-Join ledger is checked like the other relay records', () => {
  const ok = { quota: {}, invitesUsed: {}, relayPending: {}, sponsorJoin: { day: '2026-12-07', count: 2, lamports: 20_000, wallets: { [W1]: 1, [W2]: 1 }, ips: { '0123456789abcdef': 2 }, guests: {} } };
  validateRelayRecords(ok);
  validateRelayRecords({ quota: {}, invitesUsed: {}, relayPending: {} });
  for (const bad of [{ ...ok.sponsorJoin, day: 'today' }, { ...ok.sponsorJoin, count: -1 }, { ...ok.sponsorJoin, wallets: { [W1]: 0 } }, { ...ok.sponsorJoin, ips: null }]) {
    assert.throws(() => validateRelayRecords({ ...ok, sponsorJoin: bad }), /sponsored-Join record is invalid/);
  }
});
