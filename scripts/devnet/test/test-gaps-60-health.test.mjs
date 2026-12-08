// test-gaps-60: what health.test.mjs let through in #571's keeper.resolve (keeper-skip-fix, D-keeper-w3-2).
// Breaks of scripts/devnet/health.mjs that the PR's tests did not see (evidence/test-gaps-60/table.md):
//   - the three thresholds at their exact edges (caught up ≤ 6 bells, WARN > 24, FAIL > 144 behind; stall minutes rounded);
//   - a previous record with no usable advance time, a non-array read, and what the record keeps when nothing is read;
//   - the getProgramAccounts filter OFFSETS (the PR test checked the filter bytes only), a u32 above 65,535, a null result;
//   - runChecks: no read before the world runs / without a bell length, a failed read keeps the stall clock (WARN, the
//     previous record), the chain bell floored, "furthest behind" is the LOWEST resolved_next.
// No network, no port, no process: runChecks gets a fake RPC fetch, temp dirs and ps/df text; every local port is 1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEVNET_GENESIS, KEEPER_RESOLVE, defaultWorld, keeperResolveCheck, readResolvedNext, runChecks } from '../health.mjs';

const NOW = 2_000_000;
const level = (rns, bell, prev = null, now = NOW) => keeperResolveCheck(rns, bell, prev, now).level;

test('keeper.resolve thresholds at their edges: 6 bells is caught up, 24 / 144 behind are still the lower level', () => {
  assert.deepEqual(KEEPER_RESOLVE, { caughtUpBells: 6, behindBells: { warn: 24, fail: 144 }, stallMin: { warn: 20, fail: 60 } });
  // caught up: gap ≤ 6 → OK "all caught up", whatever the trend
  const six = keeperResolveCheck([94, 100], 100, null, NOW);
  assert.equal(six.level, 'OK');
  assert.match(six.detail, /furthest behind 6 bells; all caught up$/);
  const seven = keeperResolveCheck([93, 100], 100, null, NOW);
  assert.equal(seven.level, 'OK');
  assert.match(seven.detail, /furthest behind 7 bells; no previous run to compare$/);
  // a stalled sum just behind the caught-up line is judged; at the line it is not
  const prev = { sum: 193, advancedAt: NOW - 61 * 60 };
  assert.equal(level([93, 100], 100, prev), 'FAIL', '7 behind, not advanced for 61 min');
  assert.equal(level([94, 99], 100, { sum: 193, advancedAt: NOW - 61 * 60 }), 'OK', '6 behind: nothing to resolve yet');
  // behind, whatever the trend: 24 OK, 25 WARN, 144 WARN, 145 FAIL
  assert.equal(level([76, 100], 100), 'OK');
  assert.equal(level([75, 100], 100), 'WARN');
  assert.equal(level([0, 100], 144), 'WARN');
  assert.equal(level([0, 100], 145), 'FAIL');
});

test('keeper.resolve stall minutes are rounded (19.5 min is 20: WARN; 59.5 is 60: FAIL)', () => {
  const prev = { sum: 180, advancedAt: NOW };
  const at = (s) => keeperResolveCheck([80, 100], 100, prev, NOW + s);
  assert.equal(at(19 * 60 + 29).level, 'OK');
  assert.match(at(19 * 60 + 29).detail, /NOT advanced for 19 min$/);
  assert.equal(at(19 * 60 + 30).level, 'WARN');
  assert.match(at(19 * 60 + 30).detail, /NOT advanced for 20 min$/);
  assert.equal(at(59 * 60 + 30).level, 'FAIL');
  // the record keeps the chain bell it was judged at and the last advance time
  assert.deepEqual(at(600).rec, { sum: 180, min: 80, max: 100, chainBell: 100, advancedAt: NOW });
});

test('keeper.resolve: a previous record without a usable advance time is no trend; bad reads keep the previous record', () => {
  // {sum} alone (an older state file, a hand edit): not "known", so no stall is counted from an undefined time
  for (const prev of [{ sum: 180 }, { sum: 180, advancedAt: null }, { sum: 180, advancedAt: 'x' }]) {
    const r = keeperResolveCheck([80, 100], 100, prev, NOW);
    assert.equal(r.level, 'OK', JSON.stringify(prev));
    assert.match(r.detail, /no previous run to compare/);
    assert.equal(r.rec.advancedAt, NOW);
  }
  const prev = { sum: 180, min: 80, max: 100, chainBell: 99, advancedAt: NOW - 600 };
  // nothing read, or not an array: WARN and the previous record stays (the stall clock is not reset)
  for (const rns of [[], null, undefined, { length: 2 }, '12']) {
    const r = keeperResolveCheck(rns, 100, prev, NOW);
    assert.equal(r.level, 'WARN', String(rns));
    assert.equal(r.detail, 'no Province of this world found');
    assert.equal(r.rec, prev);
  }
  assert.equal(keeperResolveCheck([], 100, undefined, NOW).rec, null);
});

test('readResolvedNext: Province magic at offset 0, the season id (u64 LE) at offset 8, u32 at 72; a null answer is no province', async () => {
  const seen = [];
  const big = [0, 1, 65_535, 65_536, 1_000_000, 0xffffffff];
  const rpc = { call: async (m, p) => { seen.push([m, p]); return big.map((n) => { const d = Buffer.alloc(4); d.writeUInt32LE(n); return { pubkey: 'x', account: { data: [d.toString('base64'), 'base64'] } }; }); } };
  assert.deepEqual(await readResolvedNext(rpc, 'Prog', 0x0102030405n), big);
  const [[method, [program, cfg]]] = seen;
  assert.equal(method, 'getProgramAccounts');
  assert.equal(program, 'Prog');
  assert.equal(cfg.commitment, 'confirmed');
  assert.equal(cfg.encoding, 'base64');
  assert.deepEqual(cfg.dataSlice, { offset: 72, length: 4 });
  assert.equal(cfg.filters.length, 2);
  assert.equal(cfg.filters[0].memcmp.offset, 0);
  assert.equal(cfg.filters[1].memcmp.offset, 8);
  assert.equal(cfg.filters[1].memcmp.encoding, 'base64');
  assert.deepEqual([...Buffer.from(cfg.filters[1].memcmp.bytes, 'base64')], [5, 4, 3, 2, 1, 0, 0, 0]);
  assert.deepEqual(await readResolvedNext({ call: async () => null }, 'Prog', 1), []);
});

// ---------- runChecks: keeper.resolve's wiring ----------
const T = 1795516707;
function seasonBytes({ stored = 2, genesisTs = T + 1300, bellSecs = 600 } = {}) {
  const b = Buffer.alloc(384);
  b.write('PSF1SEAS', 0, 'latin1');
  b[64] = stored;
  b.writeUInt32LE(bellSecs, 140);
  b.writeBigInt64LE(BigInt(genesisTs), 144);
  b.writeUInt32LE(1008, 164);
  b.writeBigInt64LE(BigInt(T), 368);
  return b;
}
/** A fake devnet fetch: `rns` the resolved_next values, or a function that throws for getProgramAccounts. */
function fakeRpc({ rns = [3, 3], season = seasonBytes() } = {}) {
  const calls = [];
  const fn = async (url, init) => {
    const { method } = JSON.parse(init.body);
    calls.push(method);
    if (method === 'getProgramAccounts' && typeof rns === 'function') return rns();
    const result = {
      getGenesisHash: DEVNET_GENESIS,
      getSlot: 1000,
      getAccountInfo: { value: { owner: defaultWorld().program, data: [season.toString('base64'), 'base64'] } },
      getBalance: { value: 100e9 },
      getProgramAccounts: (Array.isArray(rns) ? rns : []).map((n) => { const d = Buffer.alloc(4); d.writeUInt32LE(n); return { pubkey: 'x', account: { data: [d.toString('base64'), 'base64'] } }; }),
    }[method];
    return { ok: true, status: 200, json: async () => ({ result }) };
  };
  return { fn, calls };
}
async function resolveOf({ rpc = fakeRpc(), now = T + 3600, prevState = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg60-health-'));
  const logs = path.join(dir, 'logs'), run = path.join(dir, 'run');
  fs.mkdirSync(logs); fs.mkdirSync(run);
  try {
    const r = await runChecks({
      rpc: true, public: false, logs, runDir: run, logLines: 50, rpcGapMs: 0, rpcFetch: rpc.fn, now, prevState,
      ports: { herald: 1, gateway: 1, gatewayPublic: 1, keeper: 1 }, joinResult: path.join(dir, 'absent.json'), psText: '', dfText: 'x\n/dev/d 1 1 104857600 1% /System/Volumes/Data\n',
      keeperJournal: { maxLanded: 990, maxSent: 994, sent: 3 },
    });
    return { check: r.out.find((c) => c.key === 'keeper.resolve') ?? null, resolve: r.resolve, calls: rpc.calls };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('runChecks keeper.resolve: read only once the world runs, and only with a bell length', async () => {
  // Seeded before genesis (status 2): no read, no check, no record
  const seeded = await resolveOf({ rpc: fakeRpc({ season: seasonBytes({ genesisTs: T + 99_999 }) }) });
  assert.equal(seeded.check, null);
  assert.equal(seeded.resolve, null);
  assert.ok(!seeded.calls.includes('getProgramAccounts'));
  // Running (Seeded past genesis reads as Running, status 3): read
  const running = await resolveOf();
  assert.ok(running.calls.includes('getProgramAccounts'));
  assert.equal(running.check.level, 'OK');
  // a season with no bell length: no division by zero, no read
  const noBell = await resolveOf({ rpc: fakeRpc({ season: seasonBytes({ bellSecs: 0 }) }) });
  assert.equal(noBell.check, null);
  assert.ok(!noBell.calls.includes('getProgramAccounts'));
});

test('runChecks keeper.resolve: the chain bell is floored, "furthest behind" is the lowest province, the level is the check\'s', async () => {
  // genesis T + 1300, now T + 1300 + 600 * 30 + 599: bell 30 (not 31)
  const r = await resolveOf({ rpc: fakeRpc({ rns: [10, 30] }), now: T + 1300 + 600 * 30 + 599 });
  assert.match(r.check.detail, /^2 provinces resolved_next 10\.\.30, chain bell 30, furthest behind 20 bells; no previous run to compare$/);
  assert.equal(r.resolve.chainBell, 30);
  // 145 behind the lowest: FAIL in the report itself, not only in the record
  const far = await resolveOf({ rpc: fakeRpc({ rns: [0, 150] }), now: T + 1300 + 600 * 145 });
  assert.equal(far.check.level, 'FAIL');
  assert.match(far.check.detail, /furthest behind 145 bells/);
});

test('runChecks keeper.resolve: a failed province read is WARN and keeps the previous record (the stall clock is not reset)', async () => {
  const prevState = { resolve: { sum: 40, min: 10, max: 30, chainBell: 29, advancedAt: T } };
  const r = await resolveOf({ rpc: fakeRpc({ rns: () => ({ ok: false, status: 503, json: async () => ({}) }) }), now: T + 1300 + 600 * 30, prevState });
  assert.equal(r.check.level, 'WARN');
  assert.equal(r.check.detail, 'province read failed: HTTP 503');
  assert.equal(r.resolve, prevState.resolve);
  // and the rest of the RPC checks still ran (balances after the failed read)
  assert.ok(r.calls.indexOf('getBalance') > r.calls.indexOf('getProgramAccounts'));
  // no previous record: null, not a fresh one
  const first = await resolveOf({ rpc: fakeRpc({ rns: () => ({ ok: false, status: 503, json: async () => ({}) }) }), now: T + 1300 + 600 * 30 });
  assert.equal(first.resolve, null);
});
