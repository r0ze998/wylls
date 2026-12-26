// p1-vps-migration-blockers: the RPC URL list's circuit breaker, health tracking and cluster (genesis) guard
// (src/frontier/rpc-fallback.mjs createRpcHealth) and the operator's GET /f/operator/rpc. Key-free, no network, no
// listening port, no real clock: every RPC is an injected fetch / call and the time is a variable.
import assert from 'node:assert/strict';
import test from 'node:test';
import { devnetPlayRpc } from '../src/frontier/app.mjs';
import { relayConnection } from '../src/frontier/server.mjs';
import { operatorRoutes } from '../src/frontier/routes/operator.mjs';
import { CLUSTER_GENESIS, RPC_BREAKER_DEFAULTS, createRpcHealth, expectedGenesisOf, readFallbackFetch, readFallbackRpc, retryAfterMs,
  rpcHealthOf, rpcHealthReport } from '../src/frontier/rpc-fallback.mjs';

const SECRET = 'SECRETKEY123';
const P = `https://primary.devnet.example/${SECRET}`;
const F = `https://fallback.devnet.example/?api-key=${SECRET}`;
const G = `https://third.devnet.example/v2/${SECRET}`;
const json = (v, status = 200, headers = {}) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', ...headers } });
const rpcBody = (method, params = []) => ({ method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
const answer = result => b => json({ jsonrpc: '2.0', id: b.id, result });
/** A fetch over per-URL handlers; `calls` records [url, method] in order. */
function fakeFetch(handlers) {
  const calls = [];
  const f = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push([String(url), body.method]);
    const h = handlers[String(url)];
    if (!h) throw new TypeError('fetch failed');
    return h(body);
  };
  return { f, calls };
}
const noSecret = v => assert.ok(!JSON.stringify(v).includes(SECRET), `a URL path / key leaked: ${JSON.stringify(v)}`);

test('breaker: N failures in a row open the circuit, an open URL is tried last, half-open after the time, an answer closes it', () => {
  let t = 1_000;
  const lines = [];
  const h = createRpcHealth({ urls: [P, F], now: () => t, log: m => lines.push(m) });
  assert.deepEqual(RPC_BREAKER_DEFAULTS, { failThreshold: 3, openMs: 5_000, maxOpenMs: 60_000 });
  assert.deepEqual(h.order(), [0, 1]);
  h.fail(0, 'timeout'); h.fail(0, 'timeout');
  assert.deepEqual(h.order(), [0, 1], 'two failures: still closed (one blip does not divert reads)');
  assert.equal(h.snapshot()[0].state, 'closed');
  h.fail(0, 'HTTP 503');
  assert.deepEqual(h.order(), [1, 0], 'open: the fallback first, the primary only as the last resort');
  assert.equal(h.snapshot()[0].state, 'open');
  assert.equal(h.snapshot()[0].openForMs, 5_000);
  assert.match(lines[0], /^rpc #1: circuit open for 5 s \(3 failure\(s\) in a row, last: HTTP 503\)$/);
  h.fail(0, 'timeout'); // asked as the last resort while open: the time is not pushed out
  assert.equal(h.snapshot()[0].openForMs, 5_000);
  t += 5_000;
  assert.equal(h.snapshot()[0].state, 'half-open');
  assert.deepEqual(h.order(), [0, 1], 'half-open: the next read probes the primary');
  h.fail(0, 'timeout');
  assert.equal(h.snapshot()[0].openForMs, 10_000, 'a failed probe re-opens at once, doubled');
  for (const want of [20_000, 40_000, 60_000, 60_000]) { t += h.snapshot()[0].openForMs; h.fail(0, 'timeout'); assert.equal(h.snapshot()[0].openForMs, want); }
  t += 60_000;
  h.ok(0);
  const s = h.snapshot()[0];
  assert.equal(s.state, 'closed'); assert.equal(s.failuresInARow, 0); assert.equal(s.ok, 1); assert.equal(s.fail, 9); assert.equal(s.opens, 6);
  assert.match(lines.at(-1), /^rpc #1: answering again \(circuit closed\)$/);
  h.fail(0, 'timeout'); h.fail(0, 'timeout'); h.fail(0, 'timeout');
  assert.equal(h.snapshot()[0].openForMs, 5_000, 'after a close the back-off starts again');
  noSecret(lines); noSecret(h.snapshot());
  assert.equal(h.snapshot()[0].host, 'https://primary.devnet.example/…');
});

test('breaker: Retry-After of a 429 sets the open time (capped at the maximum); every URL open → all are still tried, in order', () => {
  let t = 0;
  const h = createRpcHealth({ urls: [P, F], now: () => t, failThreshold: 1 });
  h.fail(0, 'HTTP 429', { retryAfterMs: 10_000 });
  assert.equal(h.snapshot()[0].openForMs, 10_000);
  h.fail(1, 'HTTP 429', { retryAfterMs: 3_600_000 });
  assert.equal(h.snapshot()[1].openForMs, 60_000);
  assert.deepEqual(h.order(), [0, 1], 'the breaker never refuses a read by itself');
  assert.equal(retryAfterMs('10'), 10_000); assert.equal(retryAfterMs(null), null); assert.equal(retryAfterMs('soon'), null);
  assert.equal(retryAfterMs('Wed, 21 Oct 2015 07:28:10 GMT', Date.parse('Wed, 21 Oct 2015 07:28:00 GMT')), 10_000);
});

test('readFallbackFetch + health: a dead primary costs three reads, then reads go straight to the fallback until the probe', async () => {
  let t = 0, primaryUp = false;
  const { f, calls } = fakeFetch({ [P]: b => (primaryUp ? answer('p')(b) : new Response('down', { status: 503 })), [F]: answer('f') });
  const health = createRpcHealth({ urls: [P, F], now: () => t });
  const fetch = readFallbackFetch({ urls: [P, F], fetch: f, health });
  const read = async () => (await (await fetch(P, rpcBody('getSlot'))).json()).result;
  for (let i = 0; i < 3; i++) assert.equal(await read(), 'f');
  assert.equal(calls.filter(c => c[0] === P).length, 3);
  calls.length = 0;
  for (let i = 0; i < 5; i++) assert.equal(await read(), 'f');
  assert.deepEqual(calls.map(c => c[0]), [F, F, F, F, F], 'circuit open: no read waits for the dead primary');
  // a write and a settling read ignore the breaker: primary, once
  calls.length = 0;
  assert.equal((await fetch(P, rpcBody('sendTransaction'))).status, 503);
  assert.equal((await fetch(P, rpcBody('getSignatureStatuses'))).status, 503);
  assert.deepEqual(calls, [[P, 'sendTransaction'], [P, 'getSignatureStatuses']]);
  assert.equal(health.snapshot()[0].fail, 3, 'primary-only calls do not feed the breaker');
  // half-open probe finds the primary back
  calls.length = 0; t += 5_000; primaryUp = true;
  assert.equal(await read(), 'p');
  assert.equal(await read(), 'p');
  assert.deepEqual(calls.map(c => c[0]), [P, P]);
  assert.equal(health.snapshot()[0].state, 'closed');
});

test('readFallbackFetch + health: both down → the open primary is still asked last and its own failure is passed back', async () => {
  let t = 0;
  const { f, calls } = fakeFetch({ [P]: () => new Response('busy', { status: 429, headers: { 'retry-after': '10' } }), [F]: () => new Response('x', { status: 502 }) });
  const health = createRpcHealth({ urls: [P, F], now: () => t, failThreshold: 1 });
  const fetch = readFallbackFetch({ urls: [P, F], fetch: f, health });
  assert.equal((await fetch(P, rpcBody('getSlot'))).status, 502, 'first read: P then F, F is the last');
  assert.equal(health.snapshot()[0].openForMs, 10_000, 'Retry-After 10 honoured');
  assert.equal(health.snapshot()[1].openForMs, 5_000);
  calls.length = 0;
  assert.equal((await fetch(P, rpcBody('getSlot'))).status, 502);
  assert.deepEqual(calls.map(c => c[0]), [P, F], 'every circuit open: all are tried in list order');
});

test('cluster guard (fetch): a fallback is asked getGenesisHash once before its first read; mainnet / testnet / another chain is refused for good', async () => {
  for (const [name, hash] of [['mainnet-beta', CLUSTER_GENESIS['mainnet-beta']], ['testnet', CLUSTER_GENESIS.testnet], ['another chain', '11111111111111111111111111111111']]) {
    const lines = [];
    const { f, calls } = fakeFetch({ [P]: () => new Response('down', { status: 503 }), [F]: b => (b.method === 'getGenesisHash' ? answer(hash)(b) : answer('WRONG-CHAIN-DATA')(b)) });
    const health = createRpcHealth({ urls: [P, F], expectGenesis: CLUSTER_GENESIS.devnet, log: m => lines.push(m) });
    const fetch = readFallbackFetch({ urls: [P, F], fetch: f, health });
    await assert.rejects(fetch(P, rpcBody('getAccountInfo')), /rpc #1: HTTP 503/, `${name}: the read fails as without a fallback`);
    assert.deepEqual(calls, [[P, 'getAccountInfo'], [F, 'getGenesisHash']], 'no read ever reaches the other chain');
    assert.ok(lines.some(l => l.includes('rpc #2: REFUSED') && l.includes(name)), lines.join('\n'));
    calls.length = 0;
    await fetch(P, rpcBody('getAccountInfo')).catch(() => {});
    assert.deepEqual(calls, [[P, 'getAccountInfo']], 'refused for the life of the process: not asked again');
    assert.equal(health.snapshot()[1].state, 'refused');
    assert.deepEqual(health.order(), [0]);
    noSecret(lines);
  }
});

test('cluster guard (fetch): devnet is verified once, then reads go through; a failed genesis check is retried on a later read', async () => {
  let genesisUp = false;
  const { f, calls } = fakeFetch({ [P]: () => new Response('down', { status: 503 }),
    [F]: b => (b.method === 'getGenesisHash' ? (genesisUp ? answer(CLUSTER_GENESIS.devnet)(b) : new Response('x', { status: 500 })) : answer(7)(b)) });
  const health = createRpcHealth({ urls: [P, F], expectGenesis: expectedGenesisOf('devnet'), failThreshold: 99 });
  const fetch = readFallbackFetch({ urls: [P, F], fetch: f, health });
  await assert.rejects(fetch(P, rpcBody('getSlot')), /rpc #1: HTTP 503/);
  assert.equal(health.snapshot()[1].cluster, 'not asked yet');
  genesisUp = true; calls.length = 0;
  assert.equal((await (await fetch(P, rpcBody('getSlot'))).json()).result, 7);
  assert.equal((await (await fetch(P, rpcBody('getSlot'))).json()).result, 7);
  assert.deepEqual(calls.map(c => c.join(' ')), [`${P} getSlot`, `${F} getGenesisHash`, `${F} getSlot`, `${P} getSlot`, `${F} getSlot`], 'one genesis call in all');
  assert.equal(health.snapshot()[1].cluster, 'verified');
  assert.equal(expectedGenesisOf('localnet'), null); assert.equal(expectedGenesisOf(undefined), null);
});

test('readFallbackRpc + health (devnet play routes): breaker order, primary-only methods untouched, genesis guard', async () => {
  let t = 0;
  const calls = [];
  const call = async (url, m) => {
    calls.push([url, m]);
    if (url === P) throw new Error('LocalPlayRpcUnavailable');
    if (m === 'getGenesisHash') return { result: url === G ? CLUSTER_GENESIS['mainnet-beta'] : CLUSTER_GENESIS.devnet };
    return { result: url };
  };
  const lines = [];
  const health = createRpcHealth({ urls: [P, G, F], expectGenesis: CLUSTER_GENESIS.devnet, now: () => t, log: m => lines.push(m) });
  const rpc = readFallbackRpc({ urls: [P, G, F], call, health });
  assert.equal((await rpc('getAccountInfo', [])).result, F, 'P down, G is mainnet (refused), F answers');
  assert.deepEqual(calls.map(c => `${c[0] === P ? 'P' : c[0] === G ? 'G' : 'F'} ${c[1]}`), ['P getAccountInfo', 'G getGenesisHash', 'F getGenesisHash', 'F getAccountInfo']);
  await rpc('getAccountInfo', []); await rpc('getAccountInfo', []);
  calls.length = 0;
  assert.equal((await rpc('getAccountInfo', [])).result, F);
  assert.deepEqual(calls, [[F, 'getAccountInfo']], 'P open, G refused');
  await assert.rejects(rpc('sendTransaction', ['AA==']), /LocalPlayRpcUnavailable/);
  await assert.rejects(rpc('getLatestBlockhash', []), /LocalPlayRpcUnavailable/);
  assert.deepEqual(calls.slice(1), [[P, 'sendTransaction'], [P, 'getLatestBlockhash']], 'a send and a settling read: the primary, once');
  noSecret(lines);
});

test('rpcHealthOf: one health per relay config, shared by the web3.js Connection and the devnet play routes; --cluster devnet turns the guard on', async () => {
  const cfg = { cluster: 'devnet', rpc: P, rpcFallback: [F] };
  const { f, calls } = fakeFetch({ [P]: () => new Response('down', { status: 503 }), [F]: b => answer(b.method === 'getGenesisHash' ? CLUSTER_GENESIS.devnet : 4242)(b) });
  const logs = [];
  const conn = relayConnection(cfg, { fetch: f, log: m => logs.push(m) });
  assert.equal(rpcHealthOf(cfg), rpcHealthOf(cfg));
  assert.equal(typeof devnetPlayRpc(cfg).rpc, 'function');
  for (let i = 0; i < 3; i++) assert.equal(await conn.getSlot(), 4242);
  calls.length = 0;
  assert.equal(await conn.getSlot(), 4242);
  assert.deepEqual(calls, [[F, 'getSlot']]);
  const rep = rpcHealthReport(cfg);
  assert.equal(rep.fallback, true); assert.equal(rep.clusterGuard, 'devnet genesis');
  assert.deepEqual(rep.urls.map(u => [u.rpc, u.role, u.state, u.cluster]), [[1, 'primary', 'open', 'not probed (primary)'], [2, 'fallback', 'closed', 'verified']]);
  noSecret(rep); noSecret(logs);
  assert.ok(logs.some(l => /^rpc #1: circuit open for 5 s/.test(l)), logs.join('\n'));
  assert.equal(rpcHealthOf({ rpc: P, rpcFallback: [] }), null);
  assert.deepEqual(rpcHealthReport({ rpc: P, rpcFallback: [] }).urls, []);
  // not devnet (local play, tests): no genesis call
  const local = { cluster: 'localnet', rpc: P, rpcFallback: [F] };
  relayConnection(local, { fetch: f, log: () => {} });
  assert.equal(rpcHealthReport(local).clusterGuard, 'off (not --cluster devnet)');
});

test('GET /f/operator/rpc: operator listener + bearer token only; the body carries no URL path', async () => {
  const cfg = { cluster: 'devnet', rpc: P, rpcFallback: [F], operatorToken: 'operator-token-0123456789' };
  rpcHealthOf(cfg);
  const route = operatorRoutes['GET /f/operator/rpc'];
  const ok = await route({ cfg }, { surface: 'operator', headers: { authorization: `Bearer ${cfg.operatorToken}` } });
  assert.equal(ok.body.fallback, true); assert.equal(ok.body.urls.length, 2);
  noSecret(ok.body);
  await assert.rejects(route({ cfg }, { surface: 'public', headers: { authorization: `Bearer ${cfg.operatorToken}` } }));
  await assert.rejects(route({ cfg }, { surface: 'operator', headers: {} }));
});
