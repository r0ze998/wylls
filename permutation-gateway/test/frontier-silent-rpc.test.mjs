// launch lane 2: an RPC that takes a request and never answers. Node waits 300 s for it; the operator-paid orders stand behind
// the check of the pool's money, which reads the pool's balances once in 30 s, so one such read held all of them up.
// No network, no process, no key: reads and fetches are functions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PublicKey } from '@solana/web3.js';
import { FundsGuard } from '../src/guards.mjs';
import { relayConnection } from '../src/frontier/server.mjs';
import { RELAY_RPC_TIMEOUT_MS, RELAY_SCAN_TIMEOUT_MS, timedFetch } from '../src/frontier/rpc-fallback.mjs';

const URL_ = 'https://rpc.devnet.example/key';
const answered = (init, result) => new Response(JSON.stringify({ jsonrpc: '2.0', id: JSON.parse(init.body).id, result }), { status: 200, headers: { 'content-type': 'application/json' } });
/** A read whose answers are given by hand. */
const slowReads = () => { const open = []; const read = () => new Promise((ok, no) => { open.push({ ok, no }); }); return { open, read }; };
const turn = () => new Promise(r => setImmediate(r));

test('the check of the operator\'s money waits for the RPC for a moment only, and the last balance counts until it answers', { timeout: 20_000 }, async () => {
  let t = 0; const { open, read } = slowReads(), logs = [];
  const guard = new FundsGuard({ read, minLamports: 10, intervalMs: 30_000, waitMs: 40, now: () => t, log: m => logs.push(m) });
  const first = guard.check(); await turn(); open[0].ok(50); await first;
  t = 31_000;   // the next read is never answered
  const began = performance.now();
  await Promise.all([guard.check(), guard.check(), guard.check()]);
  assert.ok(performance.now() - began < 5_000); assert.equal(open.length, 2, 'they share one read');
  await guard.check(); assert.equal(open.length, 2, 'and until the next one is due nobody waits again');
  // its answer comes late: it counts
  open[1].ok(5); await turn();
  await assert.rejects(guard.check(), e => e.status === 503 && e.code === 'OperatorLowFunds'); assert.equal(logs.length, 1);
});

test('a late answer never replaces a newer one; with no answer at all yet the check lets orders pass, as after a failed read', { timeout: 20_000 }, async () => {
  let t = 0; const { open, read } = slowReads();
  const guard = new FundsGuard({ read, minLamports: 10, intervalMs: 30_000, waitMs: 20, now: () => t });
  await guard.check();                                        // read 1: silent
  guard.waitMs = 15_000;                                      // (the rest is answered by hand: a slow machine must not be too late for it)
  t = 31_000; const second = guard.check(); await turn(); open[1].ok(5);
  await assert.rejects(second, /out of funds/);               // read 2: low
  open[0].ok(1_000_000); await turn();                        // read 1 at last
  await assert.rejects(guard.check(), /out of funds/);
  t = 62_000; const third = guard.check(); await turn(); open[2].no(new Error('down')); await assert.rejects(third, /out of funds/);
  assert.equal(guard.balance, 5);
});

test('every call of the relay\'s own connection gives up after a while: a scan later than the rest, a caller\'s own signal stays', async () => {
  const seen = [], timeouts = [], real = AbortSignal.timeout;
  AbortSignal.timeout = ms => { timeouts.push(ms); return real.call(AbortSignal, ms); };
  try {
    const fetch = async (url, init) => { const { method } = JSON.parse(init.body); seen.push([url, method, init.signal instanceof AbortSignal]); return answered(init, method === 'getProgramAccounts' ? [] : 7); };
    const conn = relayConnection({ rpc: URL_ }, { fetch, log: () => {} });
    assert.equal(conn.rpcEndpoint, URL_); assert.equal(conn.commitment, 'confirmed');
    assert.equal(await conn.getSlot(), 7);
    await conn.getProgramAccounts(new PublicKey(Buffer.alloc(32)));
    assert.deepEqual(seen, [[URL_, 'getSlot', true], [URL_, 'getProgramAccounts', true]]);
    assert.deepEqual(timeouts, [RELAY_RPC_TIMEOUT_MS, RELAY_SCAN_TIMEOUT_MS]); assert.ok(RELAY_RPC_TIMEOUT_MS <= 10_000 && RELAY_SCAN_TIMEOUT_MS > RELAY_RPC_TIMEOUT_MS);
    const own = new AbortController().signal; let got;
    await timedFetch(async (u, init) => { got = init.signal; return answered(init, 1); })(URL_, { body: '{"id":1,"method":"getSlot"}', signal: own });
    assert.equal(got, own); assert.equal(timeouts.length, 2);
  } finally { AbortSignal.timeout = real; }
});

test('a call that is given up is an error the connection reports, for a read and for a send; neither is asked twice', async () => {
  let asked = 0; const gone = new AbortController();
  // (the RPC never answers; the time limit is played by hand)
  const silent = (url, init) => { asked++; return new Promise((_, no) => { gone.signal.addEventListener('abort', () => no(gone.signal.reason), { once: true }); }); };
  const conn = relayConnection({ rpc: URL_ }, { fetch: silent, log: () => {} });
  const both = Promise.allSettled([conn.getBlockHeight(), conn.sendEncodedTransaction(Buffer.alloc(8).toString('base64'))]);
  await turn(); gone.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
  const r = await both;
  assert.deepEqual(r.map(x => x.status), ['rejected', 'rejected']); assert.equal(asked, 2);
  for (const x of r) assert.ok(!String(x.reason?.message).includes('key'));
});
