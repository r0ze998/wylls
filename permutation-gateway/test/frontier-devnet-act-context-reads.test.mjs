// act-context-rpc-reads (World 4's 429s on one public devnet RPC): the devnet play context routes share their READS —
// a blockhash read for DEVNET_BLOCKHASH_SHARE_MS (1.5 s, Q-ACR-1 (b)) after it arrived, a rent read per size for
// DEVNET_RENT_SHARE_MS, and any read in flight with every concurrent asker; a failed read is never kept. The RPC is a
// stand-in function: no process, no chain, no network, no devnet; no key is made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDevnetPlayAct, DEVNET_ACT_CONTEXT_SCHEMA, DEVNET_EXPEDITION_CONTEXT_SCHEMA, DEVNET_OUTPOST_CONTEXT_SCHEMA, DEVNET_TERRITORY_CONTEXT_SCHEMA,
  DEVNET_WIDE_VILLAGE_CONTEXT_SCHEMA, DEVNET_BLOCKHASH_SHARE_MS, DEVNET_RENT_SHARE_MS, DEVNET_RENT_STALE_MS } from '../src/frontier/devnet-play-act.mjs';
import { RENT_CONTEXT_SCHEMA, RENT_HOLDING_BYTES } from '../../permutation-server/web/frontier/frent.mjs';
import { encode } from '../../permutation-server/web/sdk/base58.mjs';
import { rulesetFor } from '../../permutation-server/web/sdk/frontier/profile.mjs';

const PROGRAM = encode(new Uint8Array(32).fill(0x61)), WALLET = encode(new Uint8Array(32).fill(7));
const cfg = { cluster: 'devnet', rpc: 'https://rpc.devnet.example', programId: PROGRAM, seasonId: '3', devnetPlay: true, devnetPlayRulesetHash: rulesetFor(3) };
const ACT = { schema: DEVNET_ACT_CONTEXT_SCHEMA, wallet: WALLET };

function harness({ hold = false } = {}) {
  const clock = { t: 1_000_000 }, calls = [], waiting = [];
  let slot = 100, failNext = 0;
  const answer = (method, params) => {
    if (failNext > 0) { failNext--; return { error: { code: 429, message: 'Connection rate limits exceeded' } }; }
    if (method === 'getLatestBlockhash') return { result: { context: { slot }, value: { blockhash: encode(new Uint8Array(32).fill(slot % 250 + 1)), lastValidBlockHeight: 300 + slot } } };
    if (method === 'getMinimumBalanceForRentExemption') return { result: (params[0] + 128) * 5080 };
    if (method === 'getMultipleAccounts') return { result: { context: { slot }, value: params[0].map(() => null) } };
    return { error: { code: -1 } };
  };
  const rpc = async (method, params) => {
    calls.push(method);
    if (!hold) return answer(method, params);
    return new Promise(res => waiting.push(() => res(answer(method, params))));
  };
  const flow = createDevnetPlayAct({ cfg, rpc, now: () => clock.t });
  const count = m => calls.filter(c => c === m).length;
  return { flow, calls, count, clock, release: () => { while (waiting.length) waiting.shift()(); },
    setSlot: s => { slot = s; }, fail: n => { failNext = n; } };
}

test('ten concurrent act contexts ask the RPC for ONE blockhash, and all ten get that one', async () => {
  const h = harness({ hold: true });
  const all = Promise.all(Array.from({ length: 10 }, () => h.flow.context(ACT)));
  await new Promise(r => setImmediate(r));
  assert.equal(h.count('getLatestBlockhash'), 1, 'one read in flight, shared');
  h.release();
  const got = await all;
  assert.equal(new Set(got.map(g => g.blockhash.hash)).size, 1);
  assert.equal(h.calls.length, 1);
});

test('a blockhash is shared for DEVNET_BLOCKHASH_SHARE_MS after it ARRIVED; then it is asked again', async () => {
  assert.equal(DEVNET_BLOCKHASH_SHARE_MS, 1_500, 'Q-ACR-1 (b): 1.5 s');
  assert.ok(DEVNET_BLOCKHASH_SHARE_MS >= 1_000 && DEVNET_BLOCKHASH_SHARE_MS <= 2_000, 'inside the approved 1-2 s');
  const h = harness();
  const a = await h.flow.context(ACT);
  h.setSlot(101);
  h.clock.t += DEVNET_BLOCKHASH_SHARE_MS - 1;
  assert.deepEqual((await h.flow.context(ACT)).blockhash, a.blockhash, 'inside the window: the same answer');
  assert.equal(h.count('getLatestBlockhash'), 1);
  h.clock.t += 1;
  const b = await h.flow.context(ACT);
  assert.equal(h.count('getLatestBlockhash'), 2, 'at the window: asked again');
  assert.equal(b.blockhash.context_slot, '101');
  // (a clock that went back never stretches the window: asked again)
  h.clock.t -= 10_000;
  await h.flow.context(ACT);
  assert.equal(h.count('getLatestBlockhash'), 3);
});

test('the window starts when the answer arrives, not when it was asked (a slow read is not kept stale)', async () => {
  const h = harness({ hold: true });
  const first = h.flow.context(ACT);
  await new Promise(r => setImmediate(r));
  h.clock.t += 5_000;   // (the RPC took 5 s)
  const second = h.flow.context(ACT);   // (in flight: shared)
  await new Promise(r => setImmediate(r));
  assert.equal(h.count('getLatestBlockhash'), 1);
  h.release(); await first; await second;
  h.clock.t += DEVNET_BLOCKHASH_SHARE_MS - 1;
  await h.flow.context(ACT);
  assert.equal(h.count('getLatestBlockhash'), 1, 'still inside the window measured from the arrival');
});

test('a failed read is never kept: every asker of that read is refused, and the next ask reads again', async () => {
  const h = harness();
  h.fail(1);
  await assert.rejects(h.flow.context(ACT), e => e.code === 'LocalActRpcUnavailable');
  const ok = await h.flow.context(ACT);
  assert.equal(h.count('getLatestBlockhash'), 2);
  assert.equal(ok.blockhash.context_slot, '100');
  // (a malformed answer is a failed read too)
  const m = harness();
  const flow = createDevnetPlayAct({ cfg, now: () => m.clock.t, rpc: async () => { m.calls.push('getLatestBlockhash'); return { result: { context: { slot: 5 }, value: { blockhash: 'x', lastValidBlockHeight: 1 } } }; } });
  await assert.rejects(flow.context(ACT), e => e.code === 'LocalActRpcUnavailable');
  await assert.rejects(flow.context(ACT), e => e.code === 'LocalActRpcUnavailable');
  assert.equal(m.calls.length, 2);
});

test('rent is read once per size for DEVNET_RENT_SHARE_MS across every context that previews it; the figures are the cluster\'s', async () => {
  const h = harness();
  const ex = await h.flow.context({ schema: DEVNET_EXPEDITION_CONTEXT_SCHEMA, wallet: WALLET });
  const ou = await h.flow.context({ schema: DEVNET_OUTPOST_CONTEXT_SCHEMA, wallet: WALLET });
  const rent = await h.flow.context({ schema: RENT_CONTEXT_SCHEMA });
  const te = await h.flow.context({ schema: DEVNET_TERRITORY_CONTEXT_SCHEMA, wallet: WALLET, target: { p: '130', q: '-60' } });
  const wv = await h.flow.context({ schema: DEVNET_WIDE_VILLAGE_CONTEXT_SCHEMA, wallet: WALLET, village: { p: '130', q: '-60', site: 2 } });
  assert.equal(ex.transit_rent, String((336 + 128) * 5080));
  assert.equal(ou.holding_rent, rent.holding_rent, 'the outpost\'s Holding and the rent route\'s Holding: one size, one read');
  assert.equal(te.province_rent, String((672 + 128) * 5080)); assert.equal(te.player_rent, String((320 + 128) * 5080));
  const sizes = h.count('getMinimumBalanceForRentExemption');
  assert.equal(sizes, 5, 'transit, holding, territory province, territory player, wide roster');
  for (let i = 0; i < 3; i++) {
    await h.flow.context({ schema: DEVNET_TERRITORY_CONTEXT_SCHEMA, wallet: WALLET, target: { p: '130', q: '-60' } });
    await h.flow.context({ schema: RENT_CONTEXT_SCHEMA });
  }
  assert.equal(h.count('getMinimumBalanceForRentExemption'), sizes, 'shared');
  assert.equal(h.count('getMultipleAccounts'), 2 + 3, 'the account reads of a context are its own: never shared');
  h.clock.t += DEVNET_RENT_SHARE_MS;
  await h.flow.context({ schema: RENT_CONTEXT_SCHEMA });
  assert.equal(h.count('getMinimumBalanceForRentExemption'), sizes + 1, 'after the window: asked again');
});

test('a thrown blockhash read is never kept: concurrent askers all fail and the next ask reads again', async () => {
  const clock = { t: 1_000_000 };
  let calls = 0, release;
  const flow = createDevnetPlayAct({
    cfg,
    now: () => clock.t,
    rpc: async method => {
      if (method !== 'getLatestBlockhash') return { error: { code: -1 } };
      calls++;
      if (calls === 1) {
        await new Promise(r => { release = r; });
        throw new Error('boom');
      }
      return { result: { context: { slot: 102 }, value: { blockhash: encode(new Uint8Array(32).fill(102)), lastValidBlockHeight: 402 } } };
    },
  });
  const pending = Promise.allSettled(Array.from({ length: 5 }, () => flow.context(ACT)));
  await new Promise(r => setImmediate(r));
  assert.equal(calls, 1, 'all 5 concurrent askers shared one in-flight call');
  release();
  const settled = await pending;
  for (const r of settled) {
    assert.equal(r.status, 'rejected');
    assert.equal(r.reason?.code, 'LocalActRpcUnavailable');
  }
  const ok = await flow.context(ACT);
  assert.equal(calls, 2);
  assert.equal(ok.blockhash.context_slot, '102');
});

test('concurrent territory contexts share both rent reads and the blockhash read while keeping account reads per-request', async () => {
  const clock = { t: 1_000_000 }, calls = [];
  const flow = createDevnetPlayAct({
    cfg,
    now: () => clock.t,
    rpc: async (method, params) => {
      calls.push(method);
      await new Promise(r => setTimeout(r, 10));
      if (method === 'getLatestBlockhash') return { result: { context: { slot: 100 }, value: { blockhash: encode(new Uint8Array(32).fill(101)), lastValidBlockHeight: 400 } } };
      if (method === 'getMinimumBalanceForRentExemption') return { result: (params[0] + 128) * 5080 };
      if (method === 'getMultipleAccounts') return { result: { context: { slot: 100 }, value: params[0].map(() => null) } };
      return { error: { code: -1 } };
    },
  });
  const req = { schema: DEVNET_TERRITORY_CONTEXT_SCHEMA, wallet: WALLET, target: { p: '130', q: '-60' } };
  const out = await Promise.all(Array.from({ length: 6 }, () => flow.context(req)));
  const count = m => calls.filter(c => c === m).length;
  assert.equal(count('getLatestBlockhash'), 1);
  assert.equal(count('getMinimumBalanceForRentExemption'), 2, 'province + player sizes, once each');
  assert.equal(count('getMultipleAccounts'), 6, 'account reads stay per-request');
  for (const o of out) {
    assert.equal(o.blockhash.context_slot, '100');
    assert.equal(o.province_rent, String((672 + 128) * 5080));
    assert.equal(o.player_rent, String((320 + 128) * 5080));
  }
});

test('a malformed rent answer is never kept: the next ask reads again', async () => {
  const clock = { t: 1_000_000 };
  let rentCalls = 0;
  const flow = createDevnetPlayAct({
    cfg,
    now: () => clock.t,
    rpc: async (method, params) => {
      if (method === 'getMinimumBalanceForRentExemption') {
        rentCalls++;
        if (rentCalls === 1) return { result: -5 };
        return { result: (params[0] + 128) * 5080 };
      }
      return { error: { code: -1 } };
    },
  });
  await assert.rejects(() => flow.context({ schema: RENT_CONTEXT_SCHEMA }), e => e.code === 'LocalActRpcUnavailable');
  assert.equal(rentCalls, 1);
  const ok = await flow.context({ schema: RENT_CONTEXT_SCHEMA });
  assert.equal(rentCalls, 2);
  assert.equal(ok.holding_rent, String((RENT_HOLDING_BYTES + 128) * 5080));
});

// (p2-w4-console-noise-cleanup, 2026-12-23: World 4's page logged 503s at load with nobody joined — the display reads
//  failing whenever the public RPC throttled the gateway)
test('the plain rent preview is bridged by its last good answer when the RPC refuses; a blockhash and an act\'s own context never are', async () => {
  assert.equal(DEVNET_RENT_STALE_MS, 600_000, 'ten minutes: what the page itself keeps a rent answer');
  const h = harness();
  const RENT = { schema: RENT_CONTEXT_SCHEMA };
  const good = await h.flow.context(RENT);
  assert.equal(good.holding_rent, String((RENT_HOLDING_BYTES + 128) * 5080));
  h.clock.t += DEVNET_RENT_SHARE_MS;                                // (the shared read is over)
  h.fail(1);
  assert.deepEqual(await h.flow.context(RENT), good, 'the RPC said 429: the last good figure, a cluster constant');
  assert.equal(h.count('getMinimumBalanceForRentExemption'), 2, 'the RPC was asked: the failure is bridged, not skipped');
  // past the window: the real failure
  h.clock.t = 1_000_000 + DEVNET_RENT_STALE_MS;
  h.fail(1);
  await assert.rejects(h.flow.context(RENT), e => e.code === 'LocalActRpcUnavailable' && e.status === 503);
  // never from nothing
  const cold = harness(); cold.fail(1);
  await assert.rejects(cold.flow.context(RENT), e => e.code === 'LocalActRpcUnavailable');
  // a blockhash is never bridged: an order's context gets the real error at once, though a good one was read 2 s ago
  const b = harness();
  await b.flow.context(ACT);
  b.clock.t += DEVNET_BLOCKHASH_SHARE_MS;
  b.fail(1);
  await assert.rejects(b.flow.context(ACT), e => e.code === 'LocalActRpcUnavailable' && e.status === 503);
  // nor the rent inside an act's own context (the outpost's): read afresh, refused when the RPC refuses
  const o = harness();
  const OUTPOST = { schema: DEVNET_OUTPOST_CONTEXT_SCHEMA, wallet: WALLET };
  await o.flow.context(OUTPOST);
  o.clock.t += DEVNET_RENT_SHARE_MS;
  o.fail(2);
  await assert.rejects(o.flow.context(OUTPOST), e => e.code === 'LocalActRpcUnavailable');
});
