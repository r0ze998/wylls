// v1-ops-gaps-2: (1) with --rpc-fallback, the reads that settle a send go to the primary only (D-verify-pr812-1); (2) the
// public listener checks its 15 s request limit every second, not every 30 s. Key-free: every RPC is an injected fetch /
// call (no network); the listener test binds 127.0.0.1:0 (an ephemeral port) and closes it.
import assert from 'node:assert/strict';
import net from 'node:net';
import test from 'node:test';
import { PublicKey } from '@solana/web3.js';
import { PUBLIC_CHECK_INTERVAL_MS, PUBLIC_REQUEST_TIMEOUT_MS, createPublicServer, relayConnection } from '../src/frontier/server.mjs';
import { PRIMARY_ONLY_READS, isReadMethod, mayFallBack, readFallbackFetch, readFallbackRpc } from '../src/frontier/rpc-fallback.mjs';

const P = 'https://primary.devnet.example/KEY';
const F = 'https://fallback.devnet.example/KEY';
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
function fakeFetch(handlers) {
  const calls = [];
  const f = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push([String(url), Array.isArray(body) ? body.map(b => b.method).join('+') : body.method]);
    const h = handlers[String(url)];
    if (!h) throw new TypeError('fetch failed');
    return h(body);
  };
  return { f, calls };
}
const rpcBody = method => ({ method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] }) });
const SETTLING = ['getSignatureStatuses', 'getTransaction', 'getParsedTransaction', 'getConfirmedTransaction', 'getSignaturesForAddress',
  'getBlockHeight', 'getFirstAvailableBlock', 'getLatestBlockhash', 'getRecentBlockhash'];

test('PRIMARY_ONLY_READS: the reads that settle a send; every other get* read may still fall back', () => {
  assert.deepEqual([...PRIMARY_ONLY_READS].sort(), [...SETTLING].sort());
  for (const m of SETTLING) { assert.ok(isReadMethod(m), m); assert.ok(!mayFallBack(m), m); }
  for (const m of ['getMultipleAccounts', 'getAccountInfo', 'getBalance', 'getSlot', 'getProgramAccounts', 'getGenesisHash']) assert.ok(mayFallBack(m), m);
  // not get*: primary only already (getConfirmedSignaturesForAddress2 too: isReadMethod takes letters only)
  for (const m of ['sendTransaction', 'simulateTransaction', 'isBlockhashValid', 'requestAirdrop', 'getConfirmedSignaturesForAddress2', undefined]) assert.ok(!mayFallBack(m), String(m));
});

test('readFallbackFetch: a settling read goes to the primary ONCE when it fails (no fallback answer can say "not found")', async () => {
  for (const method of SETTLING) {
    const { f, calls } = fakeFetch({ [P]: () => new Response('busy', { status: 503 }), [F]: b => json({ jsonrpc: '2.0', id: b.id, result: { context: { slot: 1 }, value: [null] } }) });
    const seen = [];
    const r = await readFallbackFetch({ urls: [P, F], fetch: f, onFallback: x => seen.push(x) })(P, rpcBody(method));
    assert.equal(r.status, 503, method);
    assert.deepEqual(calls, [[P, method]], `${method}: primary only`);
    assert.equal(seen.length, 0, method);
  }
  // a batch holding a settling read is not split or retried
  const { f, calls } = fakeFetch({ [F]: () => json([]) });
  const batch = { method: 'POST', body: JSON.stringify([{ jsonrpc: '2.0', id: 1, method: 'getSlot' }, { jsonrpc: '2.0', id: 2, method: 'getSignatureStatuses', params: [['x']] }]) };
  await assert.rejects(readFallbackFetch({ urls: [P, F], fetch: f })(P, batch), /fetch failed/);
  assert.deepEqual(calls, [[P, 'getSlot+getSignatureStatuses']]);
  // an ordinary read still fails over (G-2 unchanged)
  const ok = fakeFetch({ [P]: () => new Response('', { status: 429 }), [F]: () => json({ jsonrpc: '2.0', id: 1, result: 5 }) });
  assert.equal((await (await readFallbackFetch({ urls: [P, F], fetch: ok.f })(P, rpcBody('getMultipleAccounts'))).json()).result, 5);
  assert.deepEqual(ok.calls.map(c => c[0]), [P, F]);
});

test('readFallbackRpc (devnet play): a settling read is asked of the primary once; its failure is passed back', async () => {
  for (const method of SETTLING) {
    const calls = [];
    const rpc = readFallbackRpc({ urls: [P, F], call: async (url, m) => { calls.push([url, m]); if (url === P) throw new Error('LocalPlayRpcUnavailable'); return { result: { value: [null] } }; } });
    await assert.rejects(rpc(method, []), /LocalPlayRpcUnavailable/, method);
    assert.deepEqual(calls, [[P, method]], method);
  }
  const calls = [];
  const rpc = readFallbackRpc({ urls: [P, F], call: async (url, m) => { calls.push([url, m]); if (url === P) throw new Error('down'); return { result: 1 }; } });
  assert.deepEqual(await rpc('getMultipleAccounts', []), { result: 1 });
  assert.deepEqual(calls, [[P, 'getMultipleAccounts'], [F, 'getMultipleAccounts']]);
});

test('relayConnection (web3.js): status, transaction, history, block height and blockhash reads never reach the fallback', async () => {
  const { f, calls } = fakeFetch({ [P]: () => new Response('{"bad gateway"', { status: 502 }), [F]: b => json({ jsonrpc: '2.0', id: b.id, result: { context: { slot: 1 }, value: [null] } }) });
  const logs = [];
  const conn = relayConnection({ rpc: P, rpcFallback: [F] }, { fetch: f, log: m => logs.push(m) });
  const sig = '1'.repeat(64), who = new PublicKey(Buffer.alloc(32, 3));
  const before = console.error; console.error = () => {};
  try {
    for (const [name, call] of [
      ['getSignatureStatuses', () => conn.getSignatureStatuses([sig], { searchTransactionHistory: true })],
      ['getTransaction', () => conn.getTransaction(sig, { maxSupportedTransactionVersion: 0 })],
      ['getSignaturesForAddress', () => conn.getSignaturesForAddress(who, { limit: 1 })],
      ['getBlockHeight', () => conn.getBlockHeight('finalized')],
      ['getFirstAvailableBlock', () => conn.getFirstAvailableBlock()],
      ['getLatestBlockhash', () => conn.getLatestBlockhash('confirmed')],
    ]) {
      calls.length = 0;
      await assert.rejects(call(), name);
      assert.ok(calls.length >= 1 && calls.every(c => c[0] === P), `${name}: ${JSON.stringify(calls)}`);
    }
  } finally { console.error = before; }
  assert.deepEqual(logs, [], 'no fallback switch was logged');
});

test('the public listener: 15 s request limit as before, checked every second (Node default 30 s)', async () => {
  assert.equal(PUBLIC_REQUEST_TIMEOUT_MS, 15_000);
  assert.equal(PUBLIC_CHECK_INTERVAL_MS, 1_000);
  const defaults = createPublicServer(() => {});
  assert.equal(defaults.requestTimeout, 15_000);
  assert.equal(defaults.connectionsCheckingInterval, 1_000);
  assert.equal(defaults.headersTimeout, 60_000, 'headersTimeout as before (Node default; the 15 s request limit covers a half head)');
  // a half-sent head, with a 2 s limit for speed: closed with 408 within limit + one check interval (+ slack)
  const srv = createPublicServer((req, res) => res.end('ok'), { requestTimeoutMs: 2_000 });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  try {
    const { port } = srv.address();
    const t0 = Date.now();
    const got = await new Promise((resolve, reject) => {
      const s = net.connect(port, '127.0.0.1', () => s.write('GET /f/season HTTP/1.1\r\nHost: x\r\n'));
      let text = '';
      s.on('data', d => { text += d; });
      s.on('close', () => resolve({ text, ms: Date.now() - t0 }));
      s.on('error', reject);
      setTimeout(() => { s.destroy(); resolve({ text, ms: Date.now() - t0, open: true }); }, 10_000);
    });
    assert.ok(!got.open, 'closed before 10 s');
    assert.match(got.text, /^HTTP\/1\.1 408/);
    assert.ok(got.ms >= 1_900 && got.ms <= 3_800, `closed after ${got.ms} ms (limit 2 s + ≤ 1 s check)`);
    // an ordinary request is answered as before
    const r = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(await r.text(), 'ok');
  } finally {
    srv.closeAllConnections?.();
    await new Promise(r => srv.close(r));
  }
});
