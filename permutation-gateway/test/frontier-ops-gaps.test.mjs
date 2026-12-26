// v1-ops-gaps: the gateway's read-only RPC fallback and URL redaction (G-2), the operator token from a file (G-3)
// and --data-dir (G-9). Key-free, no network, no listening port: every RPC is an injected fetch / call.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PublicKey } from '@solana/web3.js';
import { DATA_DIR_FILES, FRONTIER_DEFAULTS, loadFrontierConfig, readOperatorTokenFile, runIdentity } from '../src/frontier/config.mjs';
import { devnetPlayConfigProblems } from '../src/frontier/devnet-play-act.mjs';
import { devnetPlayRpc } from '../src/frontier/app.mjs';
import { relayConnection, startAgentWallet } from '../src/frontier/server.mjs';
import { PayerPool } from '../src/frontier/payers.mjs';
import { fallbackLogger, isReadMethod, readFallbackFetch, readFallbackRpc, redactRpcUrl, rpcFallbackList } from '../src/frontier/rpc-fallback.mjs';

const PROGRAM = new PublicKey(Buffer.alloc(32, 7)).toBase58();
const HASH = 'ab'.repeat(32);
const SECRET = 'SECRETKEY123';
const P = `https://primary.devnet.example/${SECRET}`;
const F = `https://fallback.devnet.example/?api-key=${SECRET}`;
// config only: these ports are never bound
const BASE = ['--program', PROGRAM, '--season', '1', '--port', '41706', '--public-port', '41707', '--dev', '--pool-size', '1'];
const DEVNET = [...BASE, '--cluster', 'devnet', '--rpc', P, '--devnet-play', '--devnet-play-ruleset-hash', HASH, '--public-proxy', 'xff'];

const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
/** A fetch over per-URL handlers; `calls` records [url, method] in order. */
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
const rpcBody = (method, id = 1) => ({ method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id, method, params: [] }) });

test('redactRpcUrl: scheme and host only; a path, query, fragment or credentials become /…', () => {
  assert.equal(redactRpcUrl('https://api.devnet.solana.com'), 'https://api.devnet.solana.com');
  assert.equal(redactRpcUrl('https://api.devnet.solana.com/'), 'https://api.devnet.solana.com');
  assert.equal(redactRpcUrl(P), 'https://primary.devnet.example/…');
  assert.equal(redactRpcUrl(F), 'https://fallback.devnet.example/…');
  assert.equal(redactRpcUrl('https://u:pw@h.example'), 'https://h.example/…');
  assert.equal(redactRpcUrl('http://127.0.0.1:41010'), 'http://127.0.0.1:41010');
  assert.equal(redactRpcUrl(`ttps//x/${SECRET}`), '(not a URL)');
  assert.deepEqual(rpcFallbackList(null), []);
  assert.deepEqual(rpcFallbackList(' a , b ,'), ['a', 'b']);
  for (const m of ['getBalance', 'getLatestBlockhash', 'getMultipleAccounts', 'getSignatureStatuses']) assert.ok(isReadMethod(m), m);
  for (const m of ['sendTransaction', 'simulateTransaction', 'requestAirdrop', 'get', 'getX;', undefined]) assert.ok(!isReadMethod(m), String(m));
});

test('readFallbackFetch: a read goes to the next URL on throw / non-2xx (429, 503) / not JSON; a JSON-RPC error is an answer', async () => {
  for (const [name, primary] of [
    ['throw', null],
    ['503', () => new Response('busy', { status: 503 })],
    ['429', () => new Response('slow down', { status: 429 })],
    ['not JSON', () => new Response('<html>', { status: 200 })],
  ]) {
    const { f, calls } = fakeFetch({ ...(primary ? { [P]: primary } : {}), [F]: () => json({ jsonrpc: '2.0', id: 1, result: 42 }) });
    const seen = [];
    const fetch = readFallbackFetch({ urls: [P, F], fetch: f, onFallback: x => seen.push(x) });
    const r = await fetch(P, rpcBody('getSlot'));
    assert.equal(r.status, 200, name);
    assert.deepEqual(await r.json(), { jsonrpc: '2.0', id: 1, result: 42 }, name);
    assert.deepEqual(calls.map(c => c[0]), [P, F], name);
    assert.equal(seen.length, 1, name);
    assert.ok(!JSON.stringify(seen).includes(SECRET), 'the hook gets positions, never a URL');
  }
  // a JSON-RPC error from the primary is passed back (never asked elsewhere)
  const { f, calls } = fakeFetch({ [P]: () => json({ jsonrpc: '2.0', id: 1, error: { code: -32005, message: 'node is behind' } }), [F]: () => json({ result: 1 }) });
  const r = await readFallbackFetch({ urls: [P, F], fetch: f })(P, rpcBody('getAccountInfo'));
  assert.equal((await r.json()).error.code, -32005);
  assert.deepEqual(calls.map(c => c[0]), [P]);
});

test('readFallbackFetch: sendTransaction, simulateTransaction and a batch holding a write go to the primary ONCE, even when it fails', async () => {
  for (const method of ['sendTransaction', 'simulateTransaction', 'requestAirdrop']) {
    const { f, calls } = fakeFetch({ [P]: () => new Response('down', { status: 503 }), [F]: () => json({ result: 'never' }) });
    const r = await readFallbackFetch({ urls: [P, F], fetch: f })(P, rpcBody(method));
    assert.equal(r.status, 503, method);
    assert.deepEqual(calls, [[P, method]], `${method}: one request, primary only`);
  }
  const { f, calls } = fakeFetch({ [F]: () => json([]) });
  const batch = { method: 'POST', body: JSON.stringify([{ jsonrpc: '2.0', id: 1, method: 'getSlot' }, { jsonrpc: '2.0', id: 2, method: 'sendTransaction', params: ['x'] }]) };
  await assert.rejects(readFallbackFetch({ urls: [P, F], fetch: f })(P, batch), /fetch failed/);
  assert.deepEqual(calls, [[P, 'getSlot+sendTransaction']], 'a batch with a write is not split or retried');
});

test('readFallbackFetch: the last URL failing is passed back (status as it is; a throw without any URL)', async () => {
  const { f } = fakeFetch({ [P]: () => new Response('', { status: 502 }), [F]: () => new Response('', { status: 429 }) });
  assert.equal((await readFallbackFetch({ urls: [P, F], fetch: f })(P, rpcBody('getSlot'))).status, 429, 'web3.js meets its own 429 back-off');
  const dead = fakeFetch({});
  const e = await readFallbackFetch({ urls: [P, F], fetch: dead.f })(P, rpcBody('getSlot')).catch(x => x);
  assert.match(e.message, /^rpc #2: unreachable$/);
  assert.ok(!e.message.includes(SECRET) && !e.message.includes('example'));
});

test('relayConnection: web3.js reads fail over, a sent transaction never reaches the fallback; no fallback → the plain Connection', async () => {
  const primary = () => new Response('down', { status: 503 });
  const { f, calls } = fakeFetch({ [P]: primary, [F]: b => json({ jsonrpc: '2.0', id: b.id, result: b.method === 'getSlot' ? 5_000 : { context: { slot: 1 }, value: 5_000 } }) });
  const logs = [];
  const conn = relayConnection({ rpc: P, rpcFallback: [F] }, { fetch: f, log: m => logs.push(m) });
  assert.equal(await conn.getSlot(), 5_000);
  assert.deepEqual(calls.map(c => c[0]), [P, F]);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^rpc fallback: getSlot read from rpc #2 \(rpc #1: HTTP 503\)$/);
  calls.length = 0;
  // v1-ops-gaps-3 (D-verify-pr818-1): the fee payer's balance feeds the drain checks → primary only, its failure passed back
  const quiet = console.error; console.error = () => {};
  try { await assert.rejects(conn.getBalance(new PublicKey(PROGRAM))); } finally { console.error = quiet; }
  assert.ok(calls.length >= 1 && calls.every(c => c[0] === P && c[1] === 'getBalance'), JSON.stringify(calls));
  calls.length = 0;
  const before = console.error; console.error = () => {}; // web3.js prints its own 429/5xx lines
  try { await assert.rejects(conn.sendEncodedTransaction(Buffer.alloc(8).toString('base64'))); } finally { console.error = before; }
  assert.deepEqual(calls, [[P, 'sendTransaction']], 'one send, primary only');
  const plain = relayConnection({ rpc: 'http://127.0.0.1:41010', rpcFallback: [] });
  assert.equal(plain.rpcEndpoint, 'http://127.0.0.1:41010');
  assert.equal(plain.commitment, 'confirmed');
});

test('readFallbackRpc (devnet play routes): reads go on while fetchRpc throws; {error} is an answer; sends stay on the primary', async () => {
  const calls = [];
  const call = async (url, method) => {
    calls.push([url, method]);
    if (url === P) throw new Error('LocalPlayRpcUnavailable');
    return method === 'getMultipleAccounts' ? { result: { value: [] } } : { error: { code: -1 } };
  };
  const rpc = readFallbackRpc({ urls: [P, F], call });
  assert.deepEqual(await rpc('getMultipleAccounts', []), { result: { value: [] } });
  assert.deepEqual(calls, [[P, 'getMultipleAccounts'], [F, 'getMultipleAccounts']]);
  calls.length = 0;
  await assert.rejects(rpc('sendTransaction', ['x']), /LocalPlayRpcUnavailable/);
  assert.deepEqual(calls, [[P, 'sendTransaction']]);
  assert.deepEqual(devnetPlayRpc({ rpc: P, rpcFallback: [] }), {}, 'no fallback: createDevnetPlayAct keeps its default rpc');
  assert.equal(typeof devnetPlayRpc({ rpc: P, rpcFallback: [F] }).rpc, 'function');
  let t = 0; const lines = []; const hook = fallbackLogger(m => lines.push(m), { everyMs: 60_000, now: () => t });
  hook({ from: 1, to: 2, reason: 'x', method: 'getSlot' }); t = 1_000; hook({ from: 1, to: 2, reason: 'x', method: 'getSlot' }); t = 61_000; hook({ from: 1, to: 2, reason: 'x', method: 'getSlot' });
  assert.equal(lines.length, 2); assert.match(lines[1], /1 more since the last line/);
});

test('--rpc-fallback flags: absent = []; checked as URLs; the devnet-only rule covers every fallback; no error prints a URL key', () => {
  assert.deepEqual(loadFrontierConfig(BASE).rpcFallback, []);
  assert.deepEqual(loadFrontierConfig(DEVNET).rpcFallback, []);
  assert.deepEqual(loadFrontierConfig([...DEVNET, '--rpc-fallback', F]).rpcFallback, [F]);
  assert.deepEqual(loadFrontierConfig([...DEVNET, '--rpc-fallback', '']).rpcFallback, [], 'systemd: an empty ${WYLLS_RPC_FALLBACK} is one empty argument = no fallback');
  assert.deepEqual(loadFrontierConfig(DEVNET, { FRONTIER_RPC_FALLBACK: `${F},https://third.devnet.example` }).rpcFallback, [F, 'https://third.devnet.example']);
  const refused = [
    [[...DEVNET, '--rpc-fallback', `ttps//nope/${SECRET}`], /--rpc-fallback #1 is not a URL/],
    [[...DEVNET, '--rpc-fallback', P], /same URL as --rpc/],
    [[...DEVNET, '--rpc-fallback', `https://u:${SECRET}@h.devnet.example`], /no credentials/],
    [[...DEVNET, '--rpc-fallback', `http://plain.devnet.example/${SECRET}`], /--rpc-fallback #1 http:\/\/plain\.devnet\.example\/…: the devnet play routes send through an https RPC only/],
    [[...DEVNET, '--rpc-fallback', `https://api.mainnet-beta.solana.com/${SECRET}`], /--rpc-fallback #1 .*refused/],
    [[...DEVNET, '--rpc-fallback', 'https://a.example,https://b.example,https://c.example,https://d.example,https://e.example'], /at most 4/],
    [[...BASE, '--cluster', 'devnet', '--rpc', 'http://127.0.0.1:41700', '--devnet-play', '--devnet-play-offline-rpc', '--devnet-play-ruleset-hash', HASH, '--public-proxy', 'xff', '--rpc-fallback', F], /offline test form has one chain/],
    [[...BASE, '--cluster', 'devnet', '--rpc', `http://h.devnet.example/${SECRET}`, '--devnet-play', '--devnet-play-ruleset-hash', HASH, '--public-proxy', 'xff'], /--rpc http:\/\/h\.devnet\.example\/…: the devnet play routes send/],
    [[...BASE, '--cluster', 'devnet', '--rpc', `ttps://x/${SECRET}?api-key=${SECRET}`, '--devnet-play', '--devnet-play-ruleset-hash', HASH, '--public-proxy', 'xff'], /--rpc .*https RPC only|--rpc is not a URL/],
    [[...BASE, `https://stray.example/?api-key=${SECRET}`], /unexpected argument https:\/\/stray\.example\/…/],
  ];
  for (const [argv, re] of refused) {
    const e = (() => { try { loadFrontierConfig(argv); return null; } catch (x) { return x; } })();
    assert.ok(e, `refused: ${argv.at(-1)}`);
    assert.match(e.message, re);
    // the host may be shown (the operator must see which one); the path / query / credentials never are
    assert.ok(!e.message.includes(SECRET), `no key in: ${e.message}`);
  }
  assert.deepEqual(devnetPlayConfigProblems({ cluster: 'devnet', programId: PROGRAM, seasonId: '1', devnetPlay: true, devnetPlayRulesetHash: HASH, rpc: P, rpcFallback: [F] }), []);
});

test('--operator-token-file / FRONTIER_OPERATOR_TOKEN_FILE (G-3): read once, never with the variable, never printed', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'v1-ops-gaps-tok-'));
  try {
    const file = path.join(dir, 'gateway-operator.token');
    const token = 'a1'.repeat(24);
    writeFileSync(file, `${token}\n`, { mode: 0o600 });
    const none = loadFrontierConfig(BASE, {});
    assert.equal(none.operatorToken, null, 'neither: server.mjs makes or reads <data-dir or .local/frontier>/operator-token as before');
    assert.equal(none.operatorTokenFile, null);
    assert.equal(loadFrontierConfig(BASE, { FRONTIER_OPERATOR_TOKEN: 'from-env' }).operatorToken, 'from-env', 'the variable alone: unchanged');
    assert.equal(loadFrontierConfig([...BASE, '--operator-token-file', file]).operatorToken, token);
    assert.equal(loadFrontierConfig(BASE, { FRONTIER_OPERATOR_TOKEN_FILE: file }).operatorToken, token);
    assert.throws(() => loadFrontierConfig([...BASE, '--operator-token-file', file], { FRONTIER_OPERATOR_TOKEN: 'x' }), /give one, not both/);
    assert.throws(() => loadFrontierConfig([...BASE, '--operator-token-file', 'rel/token']), /absolute path/);
    assert.throws(() => loadFrontierConfig([...BASE, '--operator-token-file', path.join(dir, 'missing')]), /cannot read it \(ENOENT\)/);
    for (const bad of ['short', 'has a space in it here', `${token}\nsecond-line`]) {
      writeFileSync(file, bad);
      const e = (() => { try { readOperatorTokenFile(file); return null; } catch (x) { return x; } })();
      assert.match(e.message, /not a token/);
      assert.ok(!e.message.includes(bad.slice(0, 5)), 'the content is never in the error');
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--data-dir / FRONTIER_DATA_DIR (G-9): moves the file defaults; explicit flags win; absent = the old defaults', () => {
  const plain = loadFrontierConfig(BASE);
  assert.equal(plain.dataDir, null);
  for (const k of Object.keys(DATA_DIR_FILES)) assert.equal(plain[k], FRONTIER_DEFAULTS[k], `${k}: unchanged without --data-dir`);
  const D = '/var/lib/wylls/gateway';
  const moved = loadFrontierConfig([...BASE, '--data-dir', D]);
  assert.equal(moved.dataDir, D);
  assert.equal(moved.stateFile, `${D}/relay-state.json`);
  assert.equal(moved.inviteSecretFile, `${D}/invite.secret`);
  assert.equal(moved.masterSeedFile, `${D}/relay-master.seed`);
  assert.equal(moved.agentCustodyKeyFile, `${D}/agent-custody.json`);
  assert.equal(moved.agentKeysDir, `${D}/agent-keys`);
  assert.equal(moved.residentTurnsDir, null, 'resident-turns/ follows --state-file (server.mjs), so it lands in D too');
  const mixed = loadFrontierConfig([...BASE, '--data-dir', D, '--master-seed-file', '/run/credentials/wylls-gateway.service/relay-master.seed'], { FRONTIER_RELAY_STATE: '/elsewhere/state.json' });
  assert.equal(mixed.masterSeedFile, '/run/credentials/wylls-gateway.service/relay-master.seed');
  assert.equal(mixed.stateFile, '/elsewhere/state.json');
  assert.equal(mixed.inviteSecretFile, `${D}/invite.secret`);
  assert.equal(loadFrontierConfig(BASE, { FRONTIER_DATA_DIR: D }).stateFile, `${D}/relay-state.json`);
  assert.throws(() => loadFrontierConfig([...BASE, '--data-dir', 'relative/dir']), /--data-dir must be an absolute path/);
});

// launch lane 2: a fee payer that still waits for the outcome of its last send is passed over. Here because this file reads
// the payer pool already (through server.mjs); the pool's own tests derive keys, so CI leaves them out. No key here: the
// pool's code runs on names.
test('the payer pool: a waiting payer is passed over while another funded one is left; one is always named, and never a poor one for a waiting one', () => {
  const pool = (balances, minLamports = 0) => {
    const p = Object.create(PayerPool.prototype);
    Object.assign(p, { keys: balances.map((_, i) => ({ publicKey: { toBase58: () => `P${i}` } })), balances, minLamports });
    // every payer this draw can name, in order
    return avoid => { const names = []; let n = 1; for (let i = 0; i < n; i++) { p.randomIndex = k => { n = k; return i; }; names.push(p.draw(avoid).publicKey.toBase58()); } return names; };
  };
  const fresh = pool([null, null, null]);
  for (const none of [undefined, {}, { avoid: null }, { avoid: new Set() }, { avoid: new Set(['someone else']) }]) assert.deepEqual(fresh(none), ['P0', 'P1', 'P2']);
  assert.deepEqual(fresh({ avoid: new Set(['P0']) }), ['P1', 'P2']);
  assert.deepEqual(fresh({ avoid: new Set(['P0', 'P2']) }), ['P1']);
  assert.deepEqual(fresh({ avoid: new Set(['P0', 'P1', 'P2']) }), ['P0', 'P1', 'P2'], 'all wait: one is still named, and the relay answers for it');
  const mixed = pool([9, 1, 9], 5);   // P1 is below the floor
  assert.deepEqual(mixed({ avoid: new Set(['P0']) }), ['P2']);
  assert.deepEqual(mixed({ avoid: new Set(['P0', 'P2']) }), ['P0', 'P2']);
  assert.deepEqual(pool([1, 1], 5)({ avoid: new Set(['P0']) }), ['P0', 'P1'], 'none is funded: as before');
});

// A gateway killed inside a write leaves its half-written copy beside the file. For the relay's own state file the start takes
// it away; the agent wallet has a state file of its own. (Found by the independent check of that repair.)
test('the agent wallet: once its state file is locked and known as this run\'s, the copies a killed gateway left beside it go; a start refused before that takes nothing', t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'agent-state-')), at = f => path.join(dir, f), FILE = 'agent-wallet.json';
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // (no key is read: every start here ends, at the latest, where the custody key's file is missing)
  const cfg = { programId: PROGRAM, seasonId: '1', stateFile: at('relay-state.json'), agentCustodyKeyFile: at('missing-custody.key') };
  const ours = { runIdentity: runIdentity(cfg), agentWallet: { agents: {}, deposits: {}, ownerNonces: {}, depositSends: {} } };
  const left = [`${FILE}.4242.0123456789abcdef.tmp`, `${FILE}.7.${'f'.repeat(16)}.tmp`], stay = [FILE, `${FILE}.bak`, 'relay-state.json.4242.0123456789abcdef.tmp'];
  const begin = (state, why, lock = null) => {
    for (const f of [...left, ...stay]) writeFileSync(at(f), 'x');
    if (state === null) rmSync(at(FILE)); else writeFileSync(at(FILE), state);
    if (lock) writeFileSync(at(`${FILE}.lock`), lock);
    assert.throws(() => startAgentWallet(cfg, {}, { connection: {}, pool: {}, log() {} }), why);
    if (state !== null) assert.equal(readFileSync(at(FILE), 'utf8'), state);
    const now = readdirSync(dir).sort(); rmSync(at(`${FILE}.lock`), { force: true });
    return now;
  };
  // a file that is empty, another run's or damaged: whoever repairs it by hand still finds the copies
  for (const [state, why] of [['', /JSON/], [JSON.stringify({ ...ours, runIdentity: { ...ours.runIdentity, seasonId: '2' } }), /another run/], [JSON.stringify({ ...ours, agentWallet: {} }), /records are invalid/]]) {
    assert.deepEqual(begin(state, why), [...left, ...stay].sort());
  }
  // no file at all: a copy may be the last there is of the agents' balances. (`requireExistingState` here only so that no key is made.)
  cfg.requireExistingState = true;
  assert.deepEqual(begin(null, /custody key is missing/), [...left, ...stay].filter(f => f !== FILE).sort());
  // a gateway that runs is using the file: the copy may be the one it is writing
  assert.deepEqual(begin(JSON.stringify(ours), /in use by process/, `${process.ppid}\n`), [...left, ...stay, `${FILE}.lock`].sort());
  assert.deepEqual(begin(JSON.stringify(ours), /custody key is missing/), [...stay].sort());
});
