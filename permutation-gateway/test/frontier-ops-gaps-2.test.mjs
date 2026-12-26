// v1-ops-gaps-2: (1) with --rpc-fallback, the reads that settle a send go to the primary only (D-verify-pr812-1; and
// getBalance since v1-ops-gaps-3, D-verify-pr818-1); (2) the public listener checks its limits every second, not every
// 30 s; v1-ops-gaps-3 (D-verify-pr818-2): head 10 s, whole request 30 s, a stalled body cut too. Key-free: every RPC is an injected fetch /
// call (no network); the listener test binds 127.0.0.1:0 (an ephemeral port) and closes it.
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import test from 'node:test';
import { PublicKey } from '@solana/web3.js';
import { PUBLIC_CHECK_INTERVAL_MS, PUBLIC_HEADERS_TIMEOUT_MS, PUBLIC_REQUEST_TIMEOUT_MS, createPublicServer, relayConnection } from '../src/frontier/server.mjs';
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
  'getBlockHeight', 'getFirstAvailableBlock', 'getLatestBlockhash', 'getRecentBlockhash',
  'getBalance']; // v1-ops-gaps-3 (D-verify-pr818-1): the drain checks compare it with the primary's simulation

test('PRIMARY_ONLY_READS: the reads that settle a send; every other get* read may still fall back', () => {
  assert.deepEqual([...PRIMARY_ONLY_READS].sort(), [...SETTLING].sort());
  for (const m of SETTLING) { assert.ok(isReadMethod(m), m); assert.ok(!mayFallBack(m), m); }
  for (const m of ['getMultipleAccounts', 'getAccountInfo', 'getSlot', 'getProgramAccounts', 'getGenesisHash']) assert.ok(mayFallBack(m), m);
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

/** Write `parts` (strings / Buffers) to a raw socket, `gapMs` apart; resolve with the answer when the server closes
 * it (or `{open: true}` after `giveUpMs`). 127.0.0.1 only. */
function rawRequest(port, parts, { gapMs = 0, giveUpMs = 10_000 } = {}) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const s = net.connect(port, '127.0.0.1', async () => {
      for (const [i, p] of parts.entries()) { if (i && gapMs) await new Promise(r => setTimeout(r, gapMs)); if (!s.destroyed) s.write(p); }
    });
    let text = '';
    s.on('data', d => { text += d; });
    s.on('close', () => { clearTimeout(t); resolve({ text, ms: Date.now() - t0 }); });
    s.on('error', e => (e.code === 'ECONNRESET' ? null : reject(e)));
    const t = setTimeout(() => { s.destroy(); resolve({ text, ms: Date.now() - t0, open: true }); }, giveUpMs);
  });
}
const readsBody = (req, res) => { let n = 0; req.on('data', c => { n += c.length; }); req.on('end', () => res.end(`got ${n}`)); req.on('error', () => {}); };

test('the public listener: head 10 s, whole request (head + body) 30 s, checked every second (Node default 30 s)', () => {
  assert.equal(PUBLIC_REQUEST_TIMEOUT_MS, 30_000);
  assert.equal(PUBLIC_HEADERS_TIMEOUT_MS, 10_000);
  assert.equal(PUBLIC_CHECK_INTERVAL_MS, 1_000);
  const d = createPublicServer(() => {});
  assert.equal(d.requestTimeout, 30_000);
  assert.equal(d.headersTimeout, 10_000);
  assert.equal(d.connectionsCheckingInterval, 1_000);
  // v1-ops-gaps-3 (D-verify-pr818-2): headersTimeout > requestTimeout would make Node swap them (the body limit would
  // become the head's): capped
  const capped = createPublicServer(() => {}, { requestTimeoutMs: 2_000, headersTimeoutMs: 60_000 });
  assert.equal(capped.headersTimeout, 2_000);
  assert.ok(capped.headersTimeout <= capped.requestTimeout);
});

test('the public listener: a half-sent head → 408 at its limit (2 s here, + ≤ 1 s check); an ordinary request answered', async () => {
  const srv = createPublicServer(readsBody, { requestTimeoutMs: 4_000, headersTimeoutMs: 2_000 });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  try {
    const { port } = srv.address();
    const got = await rawRequest(port, ['GET /f/season HTTP/1.1\r\nHost: x\r\n']);
    assert.ok(!got.open, 'closed before 10 s');
    assert.match(got.text, /^HTTP\/1\.1 408/);
    assert.ok(got.ms >= 1_900 && got.ms <= 3_800, `closed after ${got.ms} ms (head limit 2 s + ≤ 1 s check)`);
    assert.equal(await (await fetch(`http://127.0.0.1:${port}/`)).text(), 'got 0');
  } finally { srv.closeAllConnections?.(); await new Promise(r => srv.close(r)); }
});

test('the public listener: a complete head with a STALLED body → 408 at the request limit (D-verify-pr818-2; before: 60 s)', async () => {
  const srv = createPublicServer(readsBody, { requestTimeoutMs: 2_000, headersTimeoutMs: 1_000 });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  try {
    const got = await rawRequest(srv.address().port, ['POST /f/relay HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{"a":']);
    assert.ok(!got.open, 'closed before 10 s');
    assert.match(got.text, /^HTTP\/1\.1 408/);
    assert.ok(got.ms >= 1_900 && got.ms <= 3_800, `closed after ${got.ms} ms (request limit 2 s + ≤ 1 s check)`);
  } finally { srv.closeAllConnections?.(); await new Promise(r => srv.close(r)); }
  // the old construction (requestTimeout set alone, headersTimeout left at Node's 60 s): the same body is NOT cut at 2 s
  const old = http.createServer({ connectionsCheckingInterval: 500 }, readsBody);
  old.requestTimeout = 2_000;
  await new Promise(r => old.listen(0, '127.0.0.1', r));
  try {
    const got = await rawRequest(old.address().port, ['POST /f/relay HTTP/1.1\r\nHost: x\r\nContent-Length: 100\r\n\r\n{"a":'], { giveUpMs: 4_000 });
    assert.ok(got.open, `the pre-v1-ops-gaps-3 listener kept a stalled body open (Node swaps the limits): ${JSON.stringify(got)}`);
  } finally { old.closeAllConnections?.(); await new Promise(r => old.close(r)); }
});

test('the public listener: a slow but steady 64 KiB body inside the request limit is answered (slow mobile upload)', async () => {
  // scaled: 64 KiB in 16 parts 90 ms apart (~1.4 s) under a 2.5 s limit, as 64 KiB at ~20 kbit/s (~26 s) under 30 s
  const srv = createPublicServer(readsBody, { requestTimeoutMs: 2_500, headersTimeoutMs: 1_000 });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  try {
    const body = Buffer.alloc(64 << 10, 0x61);
    const parts = ['POST /f/relay HTTP/1.1\r\nHost: x\r\nConnection: close\r\nContent-Length: 65536\r\n\r\n'];
    for (let i = 0; i < 16; i++) parts.push(body.subarray(i * 4096, (i + 1) * 4096));
    const got = await rawRequest(srv.address().port, parts, { gapMs: 90 });
    assert.match(got.text, /^HTTP\/1\.1 200/);
    assert.match(got.text, /got 65536$/);
  } finally { srv.closeAllConnections?.(); await new Promise(r => srv.close(r)); }
});

test('readFallbackRpc passes { max429Retries: 0 } to non-last URLs so a 429 primary fails over immediately', async () => {
  const seen = [];
  const rpc = readFallbackRpc({
    urls: ['https://p.example', 'https://f.example'],
    call: async (url, m, params, opts) => {
      seen.push({ url, m, opts });
      if (url === 'https://p.example') throw new Error('LocalPlayRpcUnavailable');
      return { result: 42 };
    },
  });
  const res = await rpc('getMultipleAccounts', [['1111']]);
  assert.equal(res.result, 42);
  assert.deepEqual(seen[0].opts, { max429Retries: 0 }, 'non-last URL skips 429 retries');
  assert.equal(seen[1].opts, undefined, 'last URL keeps default 429 retries');
});
