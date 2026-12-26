// (v1-ops-gaps-2 G-6, owner Q-OPS-3 (a)) health.mjs --rpc-url-env NAME: the dedicated primary devnet RPC instead of the
// public endpoint, opt-in; the default (no flag) is unchanged. Key-free: the RPC is an injected fetch (no network), the
// stand-in herald / gateway / keeper listen on 127.0.0.1:0, no ps, no systemctl. The "secret" below is a made-up token.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEVNET_GENESIS, DEVNET_RPC, LINUX_UNITS, dedicatedRpcProblems, makeRpc, parseRpcHeader, rpcEndpointOf, runChecks } from '../health.mjs';

const HEALTH = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'health.mjs');
const SECRET = 'MADEUPKEY0123456789';
const PRIMARY = `https://devnet.provider.example/v2/${SECRET}?api-key=${SECRET}`;
const MAINNET_GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';

/** A fake fetch for the RPC: answers by method; records [url, method, headers]. */
function fakeRpc({ genesis = DEVNET_GENESIS, fail = null } = {}) {
  const calls = [];
  const fn = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url: String(url), method: body.method, headers: { ...init.headers }, redirect: init.redirect });
    if (fail) return fail(body);
    const result = {
      getGenesisHash: genesis, getSlot: 1000, getAccountInfo: { value: null }, getBalance: { value: 100e9 }, getProgramAccounts: [],
    }[body.method];
    return { ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: body.id, result }) };
  };
  return { fn, calls };
}

function stub(routes) {
  const srv = http.createServer((req, res) => {
    const r = routes[req.url] ?? { status: 404, body: 'nope' };
    res.writeHead(r.status, { 'content-type': typeof r.body === 'string' ? 'text/html' : 'application/json' });
    res.end(typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, port: srv.address().port })));
}
const UNITS = LINUX_UNITS.map((u) => [`Id=${u.id}`, 'LoadState=loaded', 'ActiveState=active', 'SubState=running', 'Result=success', 'NRestarts=0'].join('\n')).join('\n\n') + '\n';

/** One --host linux run with the RPC on (the RPC part is the same on the Mac). */
async function run(extra = {}, rpc = fakeRpc()) {
  const servers = [];
  const up = async (routes) => { const s = await stub(routes); servers.push(s.srv); return s.port; };
  const ph = await up({ '/h/season': { status: 200, body: { statusName: 'Running', rings: [1], ringsOpened: 1, rMax: 16, rulesetHash: 'ab'.repeat(32) } },
    '/h/status': { status: 200, body: { ingest: { state: 'ok', failures: 0, error: null }, alarms: {}, events: '9', provinces: 2, ws: { open: 1 }, live: [995, 0] } } });
  const pg = await up({ '/f/season': { status: 200, body: { ok: true } } });
  const pk = await up({ '/v1/status': { status: 401, body: { code: 'Unauthorized' } } });
  const goals = fs.mkdtempSync(path.join(os.tmpdir(), 'health-g6-'));
  try {
    const r = await runChecks({
      host: 'linux', rpc: true, public: false, logLines: 50, runDir: null, logs: null, goalsDir: goals, rpcGapMs: 0, rpcFetch: rpc.fn,
      ports: { herald: ph, gateway: 1, gatewayPublic: pg, keeper: pk }, unitsText: UNITS, dfText: 'Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/vda1 9 1 104857600 1% /\n',
      psText: 'never read on linux', ...extra,
    });
    return { ...r, by: Object.fromEntries(r.out.map((c) => [c.key, c])), calls: rpc.calls, text: JSON.stringify(r.out) };
  } finally {
    for (const s of servers) s.close();
    fs.rmSync(goals, { recursive: true, force: true });
  }
}

test('default (no --rpc-url-env): the public endpoint only, as before — even with WYLLS_RPC_PRIMARY in the environment', async () => {
  const r = await run({ env: { WYLLS_RPC_PRIMARY: PRIMARY } });
  assert.ok(r.calls.length >= 5);
  assert.ok(r.calls.every((c) => c.url === DEVNET_RPC), 'every call to api.devnet.solana.com');
  assert.deepEqual(r.calls[0].headers, { 'content-type': 'application/json' });
  assert.equal(r.calls[0].method, 'getGenesisHash');
  assert.match(r.by['rpc.calls'].detail, /^\d+ read-only calls$/, 'the line is unchanged');
  assert.ok(!r.text.includes(SECRET));
});

test('--rpc-url-env: every call goes to the dedicated primary (genesis first, same methods), the URL is never printed', async () => {
  const pub = await run();
  const r = await run({ rpcUrlEnv: 'WYLLS_RPC_PRIMARY', env: { WYLLS_RPC_PRIMARY: PRIMARY } });
  assert.ok(r.calls.every((c) => c.url === PRIMARY), 'no call to the public endpoint');
  assert.deepEqual(r.calls.map((c) => c.method), pub.calls.map((c) => c.method), 'the same read-only calls in the same order');
  assert.equal(r.by['rpc.genesis'].detail, 'devnet');
  assert.equal(r.by['rpc.calls'].detail, `${r.calls.length} read-only calls (dedicated RPC from WYLLS_RPC_PRIMARY)`);
  assert.ok(!r.text.includes(SECRET) && !r.text.includes('provider.example'));
  // header-auth provider: one header line, sent with every call, never printed
  const hdr = await run({ rpcUrlEnv: 'WYLLS_RPC_PRIMARY', rpcHeaderFile: '/x/rpc-header', env: { WYLLS_RPC_PRIMARY: 'https://devnet.provider.example' },
    readHeaderFile: () => `x-api-key: ${SECRET}\n` });
  assert.ok(hdr.calls.every((c) => c.headers['x-api-key'] === SECRET && c.headers['content-type'] === 'application/json'));
  assert.ok(!hdr.text.includes(SECRET));
});

test('--rpc-url-env: a non-devnet genesis stops every further call; failures are WARN lines without the URL', async () => {
  const mainnet = fakeRpc({ genesis: MAINNET_GENESIS });
  const g = await run({ rpcUrlEnv: 'WYLLS_RPC_PRIMARY', env: { WYLLS_RPC_PRIMARY: PRIMARY } }, mainnet);
  assert.equal(g.by['rpc.genesis'].level, 'FAIL');
  assert.deepEqual(g.calls.map((c) => c.method), ['getGenesisHash']);
  // the fetch throws with the URL in its message/cause → "unreachable"; no silent switch to the public endpoint
  const dead = fakeRpc({ fail: () => { throw new TypeError(`fetch failed ${PRIMARY}`, { cause: new Error(PRIMARY) }); } });
  const d = await run({ rpcUrlEnv: 'WYLLS_RPC_PRIMARY', env: { WYLLS_RPC_PRIMARY: PRIMARY } }, dead);
  assert.equal(d.by.rpc.level, 'WARN');
  assert.equal(d.by.rpc.detail, 'devnet RPC read failed: unreachable');
  assert.deepEqual(d.calls.map((c) => c.url), [PRIMARY], 'one call, no fall back');
  // a JSON-RPC error that echoes the URL or its key
  const echo = fakeRpc({ fail: (b) => ({ ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: b.id, error: { code: -32000, message: `bad key ${SECRET} for ${PRIMARY}` } }) }) });
  const e = await run({ rpcUrlEnv: 'WYLLS_RPC_PRIMARY', env: { WYLLS_RPC_PRIMARY: PRIMARY } }, echo);
  assert.match(e.by.rpc.detail, /^devnet RPC read failed: -32000 bad key/);
  assert.ok(!e.text.includes(SECRET), e.by.rpc.detail);
  const s429 = await run({ rpcUrlEnv: 'WYLLS_RPC_PRIMARY', env: { WYLLS_RPC_PRIMARY: PRIMARY } }, fakeRpc({ fail: () => ({ ok: false, status: 429 }) }));
  assert.equal(s429.by.rpc.detail, 'devnet RPC read failed: HTTP 429');
});

test('v1-ops-gaps-3 (D-verify-pr818-3/-4): the dedicated RPC\'s redirect is not followed; a non-devnet genesis value is printed through hide()', async () => {
  // the public endpoint: fetch's default (follow), as before; the dedicated one: 'manual'
  const pub = fakeRpc();
  await run({}, pub);
  assert.ok(pub.calls.length > 0 && pub.calls.every((c) => c.redirect === undefined), JSON.stringify(pub.calls[0]));
  const ok = fakeRpc();
  await run({ rpcUrlEnv: 'WYLLS_RPC_PRIMARY', env: { WYLLS_RPC_PRIMARY: PRIMARY } }, ok);
  assert.ok(ok.calls.length > 0 && ok.calls.every((c) => c.redirect === 'manual'));
  // a 3xx (Node's fetch with redirect: 'manual' hands it back as it is) is a failed call; its Location is never printed
  const LOC = `http://api.mainnet-beta.solana.com/${SECRET}`;
  const moved = fakeRpc({ fail: () => ({ ok: false, status: 307, type: 'basic', headers: new Headers({ location: LOC }), json: async () => ({}) }) });
  const m = await run({ rpcUrlEnv: 'WYLLS_RPC_PRIMARY', env: { WYLLS_RPC_PRIMARY: PRIMARY } }, moved);
  assert.equal(m.by.rpc.level, 'WARN');
  assert.equal(m.by.rpc.detail, 'devnet RPC read failed: HTTP 307, redirect not followed');
  assert.deepEqual(m.calls.map((c) => c.url), [PRIMARY], 'one call, not sent on');
  assert.ok(!m.text.includes(SECRET) && !m.text.includes('mainnet-beta'), m.text);
  // a browser-style opaque redirect (status 0) says so too
  const opaque = fakeRpc({ fail: () => ({ ok: false, status: 0, type: 'opaqueredirect', json: async () => ({}) }) });
  assert.equal((await run({ rpcUrlEnv: 'WYLLS_RPC_PRIMARY', env: { WYLLS_RPC_PRIMARY: PRIMARY } }, opaque)).by.rpc.detail, 'devnet RPC read failed: HTTP 3xx, redirect not followed');
  // D-4: a provider answering its own key / URL as the genesis hash: the FAIL line hides it
  const leak = await run({ rpcUrlEnv: 'WYLLS_RPC_PRIMARY', env: { WYLLS_RPC_PRIMARY: PRIMARY } }, fakeRpc({ genesis: `${PRIMARY} ${SECRET}` }));
  assert.equal(leak.by['rpc.genesis'].level, 'FAIL');
  assert.match(leak.by['rpc.genesis'].detail, /^genesis .* is not devnet: no further RPC$/);
  assert.ok(!leak.text.includes(SECRET), leak.by['rpc.genesis'].detail);
  // the public endpoint's FAIL line is unchanged (a mainnet hash, as before)
  const pm = await run({}, fakeRpc({ genesis: MAINNET_GENESIS }));
  assert.equal(pm.by['rpc.genesis'].detail, `genesis ${MAINNET_GENESIS} is not devnet: no further RPC`);
});

test('dedicated URL rules: https, no user:pass, no mainnet/testnet host; config errors name the variable, never the URL', () => {
  assert.deepEqual(dedicatedRpcProblems(PRIMARY), []);
  assert.deepEqual(dedicatedRpcProblems(DEVNET_RPC), []);
  assert.deepEqual(dedicatedRpcProblems(`http://devnet.provider.example/${SECRET}`), ['https only']);
  assert.deepEqual(dedicatedRpcProblems(`https://u:${SECRET}@devnet.provider.example`), ['no user:pass in the URL']);
  assert.match(dedicatedRpcProblems(`https://mainnet.helius-rpc.example/?api-key=${SECRET}`).join(), /mainnet; devnet only/);
  assert.match(dedicatedRpcProblems('https://api.testnet.solana.com').join(), /testnet; devnet only/);
  assert.deepEqual(dedicatedRpcProblems(`not a url ${SECRET}`), ['not a URL']);
  const env = { GOOD: PRIMARY, HTTP: `http://h.example/${SECRET}`, MAIN: `https://api.mainnet-beta.solana.com/${SECRET}`, EMPTY: '' };
  assert.equal(rpcEndpointOf({}, { env }), null, 'no flag: the public endpoint');
  assert.deepEqual(rpcEndpointOf({ rpcUrlEnv: 'GOOD' }, { env }), { url: PRIMARY, label: 'dedicated RPC from GOOD', headers: {} });
  for (const [o, re] of [
    [{ rpcUrlEnv: 'NOPE' }, /--rpc-url-env NOPE: the variable is not set/],
    [{ rpcUrlEnv: 'EMPTY' }, /--rpc-url-env EMPTY: the variable is not set \(or empty\)/],
    [{ rpcUrlEnv: 'HTTP' }, /--rpc-url-env HTTP: https only/],
    [{ rpcUrlEnv: 'MAIN' }, /--rpc-url-env MAIN: its host names mainnet/],
    [{ rpcHeaderFile: '/x/h' }, /--rpc-header-file needs --rpc-url-env/],
  ]) {
    assert.throws(() => rpcEndpointOf(o, { env, readFile: () => 'a: b' }), (e) => e.code === 'HEALTH_CONFIG' && re.test(e.message) && !e.message.includes(SECRET), re.source);
  }
  assert.throws(() => rpcEndpointOf({ rpcUrlEnv: 'GOOD', rpcHeaderFile: '/x/h' }, { env, readFile: () => { throw new Error('ENOENT'); } }), /cannot be read/);
  assert.throws(() => rpcEndpointOf({ rpcUrlEnv: 'GOOD', rpcHeaderFile: '/x/h' }, { env, readFile: () => `a: ${SECRET}\nb: c\n` }), (e) => /one `Name: value` line/.test(e.message) && !e.message.includes(SECRET));
  assert.deepEqual(parseRpcHeader(`Authorization: Bearer ${SECRET}\r\n`), { name: 'Authorization', value: `Bearer ${SECRET}` });
  for (const t of ['', 'no colon', ': v', 'a b: v', 'x-k:   ', 'Host: evil.example', 'content-type: text/plain']) assert.ok(parseRpcHeader(t).error, JSON.stringify(t));
  // makeRpc keeps refusing a plain non-devnet url; a dedicated one is checked again there
  assert.throws(() => makeRpc({ url: PRIMARY }), /only https:\/\/api\.devnet\.solana\.com/);
  assert.throws(() => makeRpc({ dedicated: { url: 'https://api.mainnet-beta.solana.com' } }), /devnet only/);
});

test('CLI: --rpc-url-env takes a variable NAME (a URL is refused unprinted); a missing variable is exit 2 before anything is read', () => {
  const env = { ...process.env, WYLLS_RPC_PRIMARY: '' };
  const url = spawnSync(process.execPath, [HEALTH, '--no-public', '--host', 'linux', '--rpc-url-env', PRIMARY], { encoding: 'utf8', env, timeout: 30_000 });
  assert.equal(url.status, 2);
  assert.match(url.stderr, /--rpc-url-env needs an environment variable NAME/);
  assert.ok(!url.stderr.includes(SECRET) && !url.stdout.includes(SECRET));
  const unset = spawnSync(process.execPath, [HEALTH, '--no-public', '--host', 'linux', '--units', '/nonexistent-units', '--rpc-url-env', 'WYLLS_RPC_PRIMARY'], { encoding: 'utf8', env, timeout: 30_000 });
  assert.equal(unset.status, 2);
  assert.match(unset.stderr, /^health\.mjs: --rpc-url-env WYLLS_RPC_PRIMARY: the variable is not set \(or empty\)\n$/);
  assert.equal(unset.stdout, '');
  const rel = spawnSync(process.execPath, [HEALTH, '--rpc-url-env', 'X', '--rpc-header-file', 'rel/h'], { encoding: 'utf8', env, timeout: 30_000 });
  assert.equal(rel.status, 2);
  assert.match(rel.stderr, /--rpc-header-file needs an absolute path/);
});

// ---- p1-vps-migration-blockers: --rpc-fallback-public ----
/** A fake fetch: `primary(body, n)` answers the dedicated URL (n = its call count), the public endpoint answers well. */
function twoRpcs(primary, { publicGenesis = DEVNET_GENESIS } = {}) {
  const good = fakeRpc({ genesis: publicGenesis });
  const calls = [];
  let n = 0;
  const fn = async (url, init) => {
    const body = JSON.parse(init.body);
    if (String(url) === DEVNET_RPC) { calls.push({ url: String(url), method: body.method, headers: { ...init.headers } }); return good.fn(url, init); }
    calls.push({ url: String(url), method: body.method, headers: { ...init.headers } });
    const r = primary(body, ++n);
    return r ?? good.fn(url, init);
  };
  return { fn, calls };
}
const FB = { rpcUrlEnv: 'WYLLS_RPC_PRIMARY', rpcFallbackPublic: true, env: { WYLLS_RPC_PRIMARY: PRIMARY } };

test('--rpc-fallback-public: a dead dedicated primary → the run reads the public endpoint (genesis first) and says so in one WARN line', async () => {
  for (const [name, primary, why] of [
    ['unreachable', () => { throw new TypeError(`fetch failed ${PRIMARY}`); }, 'unreachable'],
    ['HTTP 429', () => ({ ok: false, status: 429 }), 'HTTP 429'],
    ['HTTP 503', () => ({ ok: false, status: 503 }), 'HTTP 503'],
    ['not JSON', () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad'); } }), 'not JSON'],
    ['redirect', () => ({ ok: false, status: 302, type: 'basic' }), 'HTTP 302, redirect not followed'],
  ]) {
    const pub = await run();
    const r = await run({ ...FB, rpcHeaderFile: '/x/rpc-header', readHeaderFile: () => `x-api-key: ${SECRET}\n` }, twoRpcs(primary));
    assert.deepEqual(r.calls.map((c) => c.url === PRIMARY ? 'P' : 'pub').slice(0, 2), ['P', 'pub'], name);
    assert.equal(r.calls.filter((c) => c.url === PRIMARY).length, 1, `${name}: one failed read, then no more primary calls in this run`);
    const pubCalls = r.calls.filter((c) => c.url === DEVNET_RPC);
    assert.equal(pubCalls[0].method, 'getGenesisHash');
    assert.deepEqual(pubCalls.map((c) => c.method), pub.calls.map((c) => c.method), `${name}: the same reads as a public run`);
    assert.ok(pubCalls.every((c) => !('x-api-key' in c.headers)), 'the provider header never goes to the public endpoint');
    assert.equal(r.by['rpc.failover'].level, 'WARN');
    assert.equal(r.by['rpc.failover'].detail, `dedicated RPC from WYLLS_RPC_PRIMARY failed (${why}); this run read the public devnet endpoint instead (genesis checked). The next run asks the primary again`);
    assert.equal(r.by['rpc.genesis'].detail, 'devnet');
    assert.equal(r.by.rpc, undefined, 'no "RPC read failed" line: the reads were made');
    assert.equal(r.by['rpc.calls'].detail, `${r.calls.length} read-only calls (dedicated RPC from WYLLS_RPC_PRIMARY: 1; public fallback: ${pubCalls.length})`);
    assert.ok(!r.text.includes(SECRET) && !r.text.includes('provider.example'), name);
  }
});

test('--rpc-fallback-public: a primary that dies mid-run moves the rest of the run; a healthy primary never touches the public endpoint', async () => {
  const mid = await run(FB, twoRpcs((b, n) => (n >= 3 ? { ok: false, status: 502 } : null)));
  assert.deepEqual(mid.calls.slice(0, 5).map((c) => `${c.url === PRIMARY ? 'P' : 'pub'} ${c.method}`), ['P getGenesisHash', 'P getSlot', 'P getAccountInfo', 'pub getGenesisHash', 'pub getAccountInfo']);
  assert.ok(mid.calls.slice(3).every((c) => c.url === DEVNET_RPC));
  assert.equal(mid.by['rpc.failover'].level, 'WARN');
  const ok = await run(FB, twoRpcs(() => null));
  assert.ok(ok.calls.every((c) => c.url === PRIMARY));
  assert.equal(ok.by['rpc.failover'], undefined);
  assert.equal(ok.by['rpc.calls'].detail, `${ok.calls.length} read-only calls (dedicated RPC from WYLLS_RPC_PRIMARY)`);
});

test('--rpc-fallback-public never hides a wrong chain or an answer: a non-devnet primary stops; a JSON-RPC error is not retried elsewhere; a non-devnet fallback stops', async () => {
  const wrong = await run(FB, twoRpcs((b) => ({ ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: b.id, result: MAINNET_GENESIS }) })));
  assert.equal(wrong.by['rpc.genesis'].level, 'FAIL');
  assert.deepEqual(wrong.calls.map((c) => c.url), [PRIMARY], 'a primary on another chain: FAIL, no fall back');
  const err = await run(FB, twoRpcs((b) => ({ ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: b.id, error: { code: -32005, message: 'limit' } }) })));
  assert.equal(err.by.rpc.detail, 'devnet RPC read failed: -32005 limit');
  assert.deepEqual(err.calls.map((c) => c.url), [PRIMARY]);
  const bad = await run(FB, twoRpcs(() => ({ ok: false, status: 503 }), { publicGenesis: MAINNET_GENESIS }));
  assert.equal(bad.by.rpc.level, 'WARN');
  assert.match(bad.by.rpc.detail, /HTTP 503; and the public fallback's genesis is not devnet: no further RPC$/);
  assert.deepEqual(bad.calls.map((c) => c.method), ['getGenesisHash', 'getGenesisHash']);
  assert.equal(bad.by['rpc.failover'], undefined);
});

test('--rpc-fallback-public needs --rpc-url-env (config error, exit 2); without the flag a dead primary is the old WARN with no second URL', async () => {
  assert.throws(() => rpcEndpointOf({ rpcFallbackPublic: true }), (e) => e.code === 'HEALTH_CONFIG' && /--rpc-fallback-public needs --rpc-url-env/.test(e.message));
  const cli = spawnSync(process.execPath, [HEALTH, '--host', 'linux', '--units', '/nonexistent', '--rpc-fallback-public'], { encoding: 'utf8', env: { PATH: process.env.PATH } });
  assert.equal(cli.status, 2, cli.stderr);
  assert.match(cli.stderr + cli.stdout, /--rpc-fallback-public needs --rpc-url-env/);
  const old = await run({ rpcUrlEnv: 'WYLLS_RPC_PRIMARY', env: { WYLLS_RPC_PRIMARY: PRIMARY } }, twoRpcs(() => ({ ok: false, status: 503 })));
  assert.deepEqual(old.calls.map((c) => c.url), [PRIMARY]);
  assert.equal(old.by.rpc.detail, 'devnet RPC read failed: HTTP 503');
});
