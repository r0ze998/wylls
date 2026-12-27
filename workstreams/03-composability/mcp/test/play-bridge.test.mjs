// (2026-12-23, p1-mcp-world4-public) The local play bridge's plumbing (src/play-remote.mjs: no game module, no package), KEY-FREE:
// no key is made, read or used here (the signing path is test/play-bridge-e2e.test.mjs, a key test). Scripted answers only.
//   P1 arguments: the server URL (https, or loopback http), the world's address, the player's directory, limits
//   P2 the remote client: one session, a 429 waited out, an ended session opened again once, refusals named
//   P2d an address that only sends its visitors on
//   P3 the gateway shim: one gateway route ↔ one play tool; a server refusal that sent nothing is the gateway's RateLimited;
//      dry-run is a refusal; a lost answer of a write is a network failure (never "refused"); nothing else is fetched
//   P4 MCP over stdio by hand: initialize, tools/list, tools/call, ping, notifications, bad lines; HALT stops play_act only
//   P13 the same over two streams: answers when they are ready, calls that the client gives up, a client that has gone
//   P14 two windows that start for the very first time in the same moment
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, chmodSync, rmSync, symlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { PassThrough, Writable } from 'node:stream';
import { createRemote, gatewayShim, createStdioHandler, serveStdio, onceMade, HALTED, serverUrl, heraldUrl, parseArgs, readToken, SHIM_BASE, BRIDGE_TOOLS, BRIDGE_INSTRUCTIONS, SERVER_PLAY_TOOLS, DRY_RUN_AHEAD, DRY_RUN_SAYS, nationNote, nationOf, storeName, saidCode, mayAct, DRY_RUN_OUTCOME } from '../src/play-remote.mjs';
import { NEVER_OFFERED } from '../src/play-march.mjs';
import { PLAY_TOOLS } from '../src/public-play.mjs';
import { startedAs } from '../src/started-as.mjs';
import { GUIDE } from '../src/world-guide.mjs';
import { scriptedGateway, playServer, lookSigned, PLAYER, SESSION, POOL } from './play-fixture.mjs';

test('P1 arguments', () => {
  assert.throws(() => parseArgs(['--server', 'https://mcp.test'], { platform: 'win32' }), /does not run on Windows itself: start it inside WSL/);
  assert.equal(serverUrl('https://mcp.example/public/mcp'), 'https://mcp.example/public/mcp');
  assert.equal(serverUrl('https://mcp.example'), 'https://mcp.example/public/mcp', 'the path may be left out');
  assert.equal(serverUrl('http://127.0.0.1:41871/public/mcp'), 'http://127.0.0.1:41871/public/mcp');
  for (const bad of ['http://mcp.example/public/mcp', 'https://u:p@mcp.example/', 'https://mcp.example/public/mcp?k=1', 'ftp://x', 'nope']) assert.throws(() => serverUrl(bad), /--server/, bad);
  assert.equal(heraldUrl('https://world4.example/'), 'https://world4.example');
  for (const bad of ['http://world4.example', 'https://world4.example/h', 'https://world4.example/?a=1']) assert.throws(() => heraldUrl(bad), /--herald/, bad);
  const o = parseArgs(['--server', 'https://mcp.example'], { home: '/home/u' });
  assert.deepEqual(o, { server: 'https://mcp.example/public/mcp', herald: null, dir: '/home/u/.wylls-mcp-play/mcp.example', nation: null, tokenFile: null, maxSendsDay: 48, maxMarchesDay: 4, minGapMs: 20_000 });
  const p = parseArgs(['--server', 'http://127.0.0.1:41871', '--herald', 'https://w.example', '--dir', '/tmp/x', '--nation', '5', '--max-sends-day', '10', '--max-marches-day', '0', '--min-gap-ms', '5000', '--token-file', '/t']);
  assert.deepEqual([p.herald, p.dir, p.nation, p.maxSendsDay, p.maxMarchesDay, p.minGapMs, p.tokenFile], ['https://w.example', '/tmp/x', 5, 10, 0, 5000, '/t']);
  for (const bad of [[], ['--server'], ['--server', 'https://a.example', '--dir', 'relative'], ['--server', 'https://a.example', '--nation', '6'], ['--server', 'https://a.example', '--max-sends-day', '201'], ['--server', 'https://a.example', '--max-marches-day', '11'],
    ['--server', 'https://a.example', '--min-gap-ms', '100'], ['--server', 'https://a.example', '--key', 'x'], ['--server', 'https://a.example', '--token', 'wylls_pk_x']]) assert.throws(() => parseArgs(bad), Error, JSON.stringify(bad));
  const d = mkdtempSync(path.join(os.tmpdir(), 'wylls-mcp-play-args-'));
  try {
    const f = path.join(d, 'token');
    writeFileSync(f, 'wylls_pk_0123456789abcdef_SECRETSECRETSECRET\n', { mode: 0o600 });
    assert.equal(readToken(f), 'wylls_pk_0123456789abcdef_SECRETSECRETSECRET');
    chmodSync(f, 0o644);
    assert.throws(() => readToken(f), /readable by its owner only/);
    writeFileSync(path.join(d, 'other'), 'Bearer abc\n', { mode: 0o600 });
    assert.throws(() => readToken(path.join(d, 'other')), /not a Wylls public key/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('P2 the remote client over a real loopback server: one session, reads, a write; an ended session is opened again once', async () => {
  const gw = scriptedGateway();
  // (marches open: a server without them lists one tool less, public-play.test.mjs W10)
  const s = await playServer(gw, { limits: { globalMarchesPerDay: 5, sessionRate: { burst: 100, everySecs: 0.001 } } });
  try {
    const remote = createRemote({ url: s.url, wait: async () => {} });
    const names = (await remote.tools()).map(t => t.name);
    for (const n of SERVER_PLAY_TOOLS) assert.ok(names.includes(n), n);
    assert.deepEqual(SERVER_PLAY_TOOLS.slice().sort(), PLAY_TOOLS.map(t => t.name).sort(), 'the bridge knows exactly the server\'s play tools');
    assert.equal(remote.info.serverInfo.name, 'wylls-mcp-public');
    const info = await remote.call('get_play_info', {});
    assert.equal(info.ok, true); assert.equal(info.value.operatorPays.acts, true);
    const w = await remote.call('submit_signed_entry', { tx: lookSigned() });
    assert.deepEqual(w, { ok: true, value: { status: 200, body: { ok: true, signature: 'S'.repeat(88) } } });
    const bad = await remote.call('submit_signed_entry', { tx: lookSigned({ filled: false }) });
    assert.deepEqual([bad.ok, bad.error.code, bad.error.sent], [false, 'BadTransaction', false]);
    const unknownTool = await remote.call('send_caravan', {});
    assert.deepEqual([unknownTool.ok, unknownTool.error.code, unknownTool.error.sent], [false, 'BadRequest', false]);
    // the session ends on the server (idle): the next write opens a new one and goes through
    s.clock.t += 2 * 3600 * 1000;
    const again = await remote.call('submit_signed_village', { tx: lookSigned() });
    assert.equal(again.ok, true, JSON.stringify(again));
    assert.equal(s.gate.metrics.issued, 2, 'exactly one new session');
    const raw = await remote.passthrough('get_world_season', {});
    assert.equal(raw.structuredContent.season, '4');
  } finally { await s.close(); }
});

test('P2b the remote client against scripted answers: 429 waited out, quota and auth refusals named, no answer throws', async () => {
  const script = [];
  const waits = [];
  const res = (status, body, headers = {}) => new Response(body === null ? '' : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  const seen = [];
  const remote = createRemote({ url: 'https://mcp.example/public/mcp', token: 'wylls_pk_test_token', wait: async ms => { waits.push(ms); },
    fetch: async (url, init) => { const m = JSON.parse(init.body); seen.push({ m, headers: init.headers }); if (m.method === 'initialize') return res(200, { jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18', serverInfo: { name: 'x' } } }, { 'mcp-session-id': 'a'.repeat(32) }); if (m.method === 'notifications/initialized') return res(202, null); const next = script.shift(); if (next instanceof Error) throw next; return next; } });
  script.push(res(429, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'rate limited', data: { reason: 'rate' } } }, { 'retry-after': '3' }), res(200, { jsonrpc: '2.0', id: 9, result: { isError: false, structuredContent: { status: 200, body: {} } } }));
  assert.equal((await remote.call('get_play_relay', {})).ok, true);
  assert.deepEqual(waits, [1000, 1000, 1000], 'the 429 was waited out once');
  assert.equal(seen[0].m.method, 'initialize');
  assert.equal(seen.at(-1).headers['mcp-session-id'], 'a'.repeat(32));
  assert.equal(seen.at(-1).headers.authorization, 'Bearer wylls_pk_test_token');
  script.push(res(429, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'daily quota used up', data: { reason: 'quota' } } }, { 'retry-after': '40000' }));
  const q = await remote.call('get_play_relay', {});
  assert.deepEqual([q.ok, q.error.code, q.error.sent, waits.length], [false, 'QuotaExceeded', false, 3], 'a long wait is not slept through');
  script.push(res(401, { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'a Wylls public key is required' } }));
  assert.equal((await remote.call('get_play_relay', {})).error.code, 'NotAllowed');
  script.push(new TypeError('fetch failed'));
  await assert.rejects(remote.call('submit_signed_act', {}), /fetch failed/);
  script.push(res(502, null));
  await assert.rejects(remote.call('submit_signed_act', {}), /HTTP 502/);
  // somebody stops it while it waits: it is not asked again, though there may be room by then; nor is a write sent in a session that had to be opened anew
  let asked = seen.length; waits.length = 0;
  script.push(res(429, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'rate limited', data: { reason: 'rate' } } }, { 'retry-after': '9' }));
  const late = await remote.call('submit_signed_act', {}, { stopped: () => waits.length === 2 });
  assert.deepEqual([late.ok, late.error.code, late.error.sent, waits.length, seen.length - asked], [false, 'RateLimited', false, 2, 1]);
  asked = seen.length; script.push(res(200, { jsonrpc: '2.0', id: 9, result: { isError: true, structuredContent: { ok: false, error: { code: 'SessionUnknown', message: 'open a new one' } } } }));
  const ended = await remote.call('submit_signed_act', {}, { stopped: () => seen.length > asked, write: true });
  assert.deepEqual([ended.ok, ended.error, seen.slice(asked).map(x => x.m.method)], [false, { code: 'Stopped', message: 'stopped before it left', sent: false, retryAfterSecs: 1 }, ['tools/call', 'initialize', 'notifications/initialized']]);
  // (what became of an order that left is asked for all the same)
  script.push(res(200, { jsonrpc: '2.0', id: 9, result: { isError: false, structuredContent: { status: 200, body: { state: 'landed' } } } }));
  assert.equal((await remote.call('get_play_transaction', {}, { stopped: () => true })).value.body.state, 'landed');
});

test('P2c an order is told as "not sent" when it is known that the server never ran it, else as "not known"; a client that gives up while it connects takes the connection from nobody', async () => {
  const res = (status, body, headers = {}) => new Response(body === null ? '' : JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }), { status, headers: { 'content-type': 'application/json', ...headers } });
  const hello = () => res(200, { result: { protocolVersion: '2025-06-18', serverInfo: { name: 'x' } } }, { 'mcp-session-id': 'b'.repeat(32) }), no = error => res(200, { result: { isError: true, structuredContent: { ok: false, error: { message: 'why', ...error } } } });
  const full = (reason, secs) => res(429, { error: { code: -32000, message: `${reason} is used up`, data: { reason } } }, { 'retry-after': String(secs) });
  const server = (wait = async () => {}) => { const script = [], doors = []; return { script, doors, remote: createRemote({ url: 'https://mcp.example/public/mcp', wait, fetch: async (_u, init) => { const m = JSON.parse(init.body); return m.method === 'initialize' ? doors.shift() ?? hello() : m.method === 'notifications/initialized' ? res(202, null) : script.shift(); } }) }; };
  const { script, doors, remote } = server(), order = () => remote.call('submit_signed_act', {}, { write: true });
  // it failed, or something on the way to it did
  for (const r of [res(500, { error: 'server_error' }), res(503, null), res(504, null), res(200, { error: { code: -32603, message: 'internal error' } })]) { script.push(r); await assert.rejects(order(), /the server answered HTTP/); }
  // it does not say whether the order left: known of what is found out before one is sent, and of a read
  for (const [error, sent] of [[{ code: 'InternalError' }, null], [{ code: 'ResultTooLarge' }, null], [{ code: 'HeraldUnavailable' }, false], [{ code: 'WrongWorld' }, false], [{ code: 'PlayOff', sent: false }, false], [{ code: 'GatewayUnavailable', sent: null }, null]]) { script.push(no(error)); assert.equal((await order()).error.sent, sent, error.code); }
  script.push(no({ code: 'InternalError' })); assert.equal((await remote.call('get_play_relay', {})).error.sent, false);
  // there is no session yet, and none is opened
  const start = server(); start.doors.push(res(503, null)); assert.deepEqual((await start.remote.call('submit_signed_act', {}, { write: true })).error, { code: 'ServerUnavailable', message: 'the MCP server did not answer: the server refused the connection (HTTP 503)', sent: false });
  // it knows the session no more, and opens no new one (it starts again, or this network's day is used up): the order was not asked for
  for (const [door, code] of [[res(503, null), 'ServerUnavailable'], [full('quota', 40_000), 'QuotaExceeded']]) {
    script.push(no({ code: 'SessionUnknown' })); doors.push(door);
    const { ok, error } = await order(); assert.deepEqual([ok, error.code, error.sent], [false, code, false]);
  }
  // (a tool of the server's own that is passed on says the same)
  const shut = server(); shut.doors.push(full('quota', 40_000)); const read = await shut.remote.passthrough('get_world_status', {});
  assert.deepEqual([read.isError, read.structuredContent, JSON.parse(read.content[0].text)], [true, ...Array(2).fill({ ok: false, error: { code: 'QuotaExceeded', message: 'quota is used up', sent: false, retryAfterSecs: 40_000 } })]);
  for (const [answer, message] of [[res(503, null), 'HTTP 503'], [res(200, { error: { code: -32603, message: 'internal error' } }), 'internal error']]) { shut.script.push(answer); assert.deepEqual((await shut.remote.passthrough('get_world_status', {})).structuredContent.error, { code: 'ServerUnavailable', message: `the MCP server failed: ${message}`, sent: false }); }
  // two calls wait for one connection, and the one that began it is given up
  let given = false; const two = server(async () => { given = true; }); two.doors.push(full('rate', 5)); two.script.push(res(200, { result: { isError: false, structuredContent: { is: 'info' } } }));
  const [first, second] = await Promise.all([two.remote.call('get_play_info', {}, { stopped: () => given }), two.remote.call('get_play_info', {})]);
  assert.deepEqual([first.ok, first.error?.code, second], [false, 'RateLimited', { ok: true, value: { is: 'info' } }]);
});

test('P2d an address that only sends its visitors on is no MCP server: said with the address it sends to, and nothing is followed', async () => {
  const asked = []; let to = 'https://mcp.example/public/mcp';
  const remote = createRemote({ url: 'https://old.example/public/mcp', wait: async () => {}, fetch: async (url, init) => { asked.push([url, init.redirect]); return new Response(null, { status: 307, headers: to ? { location: to } : {} }); } });
  const { error } = await remote.call('get_play_info', {});
  assert.deepEqual([error.code, error.sent, error.message], ['ServerUnavailable', false, 'the MCP server did not answer: https://old.example only sends its visitors on, to https://mcp.example, and this bridge follows no redirect: start it with the MCP server\'s own address (--server)']);
  assert.deepEqual(asked, [['https://old.example/public/mcp', 'manual']]);
  // (to another page of its own, or nowhere: it is told as any other answer that is none)
  for (to of ['/elsewhere', null, 'http://']) assert.match((await remote.call('get_play_info', {})).error.message, /the server refused the connection \(HTTP 307\)$/);
});

test('P3 the gateway shim: one route, one tool; refusals keep their meaning; nothing else is fetched', async () => {
  const calls = [];
  let answer = () => ({ ok: true, value: { status: 200, body: { ok: true } } });
  const remote = { call: async (name, args) => { calls.push({ name, args }); return answer(name, args); } };
  let dry = 0;
  const shim = gatewayShim(remote, { onDryRun: () => { dry++; } });
  const post = (p, body) => shim(`${SHIM_BASE}${p}`, { method: 'POST', body: JSON.stringify(body) });
  answer = () => ({ ok: true, value: { gatewayInfo: { schema: 'frontier-devnet-play-act-info-v1', cluster: 'devnet' }, sponsorToday: { on: true } } });
  assert.equal((await (await post('/f/devnet-play/act/context', { schema: 'frontier-devnet-play-act-info-v1' })).json()).cluster, 'devnet');
  assert.deepEqual(await (await shim(`${SHIM_BASE}/f/sponsor/join`)).json(), { on: true });
  answer = () => ({ ok: true, value: { status: 200, body: { feePayer: POOL } } });
  assert.equal((await (await shim(`${SHIM_BASE}/f/relay`)).json()).feePayer, POOL);
  await post('/f/devnet-play/act/context', { schema: 'frontier-devnet-play-act-sponsored-context-v1', wallet: PLAYER });
  await shim(`${SHIM_BASE}/f/tx/${'S'.repeat(88)}`);
  await post('/f/join', { tx: 'AAAA', lastValidBlockHeight: 7, invite: 'never-forwarded' });
  await post('/f/relay', { tx: 'BBBB', lastValidBlockHeight: 8, requester: 'x', requesterSig: 'y' });
  await post('/f/devnet-play/act/sponsored', { schema: 's', wallet: PLAYER, name: 'Harvest', subject: { a: 1 }, fields: {}, transaction_b64: 'CCCC' });
  await post('/f/devnet-play/march/sponsored', { schema: 's', wallet: PLAYER, name: 'Depart', subject: { a: 1 }, fields: { b: 2 }, transaction_b64: 'DDDD' });
  assert.deepEqual(calls.map(c => c.name), ['get_play_info', 'get_play_relay', 'get_play_act_context', 'get_play_transaction', 'submit_signed_entry', 'submit_signed_village', 'submit_signed_act', 'submit_signed_march']);
  assert.deepEqual(calls[4].args, { tx: 'AAAA', lastValidBlockHeight: 7 }, 'only the fields the tool takes');
  assert.deepEqual(calls[5].args, { tx: 'BBBB', lastValidBlockHeight: 8 });
  assert.deepEqual(calls[6].args, { wallet: PLAYER, name: 'Harvest', subject: { a: 1 }, fields: {}, transaction_b64: 'CCCC' });
  assert.deepEqual(calls[7].args, { wallet: PLAYER, name: 'Depart', subject: { a: 1 }, fields: { b: 2 }, transaction_b64: 'DDDD' });
  // the gateway's own refusal passes as it is
  answer = () => ({ ok: true, value: { status: 429, body: { code: 'SponsorActDailyCount', error: 'used up', retryAt: 5 } } });
  const g = await post('/f/devnet-play/act/sponsored', { wallet: PLAYER });
  assert.deepEqual([g.status, await g.json()], [429, { code: 'SponsorActDailyCount', error: 'used up', retryAt: 5 }]);
  // a refusal of the SERVER that sent nothing
  answer = () => ({ ok: false, error: { code: 'PlayDailyCap', message: 'used up today', sent: false, retryAt: 1_900_000_000 } });
  const r = await post('/f/join', { tx: 'AAAA' });
  assert.deepEqual([r.status, await r.json()], [429, { code: 'RateLimited', error: 'PlayDailyCap: used up today', retryIn: 1800 }]);
  // how long the bridge rests after one: as long as the server says, and half an hour at most (the player may be on another network by then)
  const at = 1_800_000_000, rests = gatewayShim(remote, { now: () => at * 1000 + 999, wait: async () => {} }), rest = async (error, p = '/f/join') => {
    answer = () => ({ ok: false, error: { message: 'why', sent: false, ...error } });
    const { retryIn, retryAt } = await (await rests(`${SHIM_BASE}${p}`, { method: 'POST', body: '{"tx":"AAAA"}' })).json(); return retryIn ?? (retryAt === undefined ? null : `at ${retryAt}`);
  };
  for (const [error, secs] of [[{ code: 'PlayDailyCap', retryAt: at + 600 }, 600], [{ code: 'PlayDailyCap', retryAt: at + 7200 }, 1800], [{ code: 'PlayDailyCap', retryAt: at - 5 }, 1], [{ code: 'TooManySessions', retryAfterSecs: 899.2 }, 900],
    [{ code: 'TooManySessions', retryAfterSecs: 1801 }, 1800], [{ code: 'WritesPaused' }, 1800], [{ code: 'GatewayUnavailable' }, 30], [{ code: 'BadTransaction' }, null], [{ code: 'WrongWorld' }, null]]) assert.equal(await rest(error), secs, JSON.stringify(error));
  const march = '/f/devnet-play/march/sponsored';
  assert.deepEqual([await rest({ code: 'PlayMarchCap', retryAt: at + 7200 }, march), await rest({ code: 'TooManySessions', retryAfterSecs: 7200 }, march), await rest({ code: 'PlayUnavailable' }, march), await rest({ code: 'SponsorMarchOff' }, march)],
    [`at ${at + 7200}`, 1800, 30, null], 'used-up marches stop nothing else: they wait for their day');
  answer = () => ({ ok: false, error: { code: 'KeyRequired', message: 'a key', sent: false } });
  assert.equal((await post('/f/join', { tx: 'AAAA' })).status, 403);
  answer = () => ({ ok: false, error: { code: 'BadTransaction', message: 'no', sent: false } });
  assert.equal((await (await post('/f/join', { tx: 'AAAA' })).json()).code, 'BadRequest');
  // a SHORT rate limit of the server is waited out inside the shim (twice at most), a long one is not
  const waits = [];
  const patient = gatewayShim(remote, { wait: async ms => { waits.push(ms); } });
  let n429 = 0;
  answer = () => (n429++ < 2 ? { ok: false, error: { code: 'PlayRateLimited', message: 'this session writes too fast', sent: false, retryAfterSecs: 7 } } : { ok: true, value: { status: 200, body: { ok: true } } });
  assert.equal((await patient(`${SHIM_BASE}/f/join`, { method: 'POST', body: JSON.stringify({ tx: 'AAAA' }) })).status, 200);
  assert.deepEqual(waits, Array(14).fill(1000));
  answer = () => ({ ok: false, error: { code: 'PlayRateLimited', message: 'busy', sent: false, retryAfterSecs: 7 } });
  assert.equal((await patient(`${SHIM_BASE}/f/join`, { method: 'POST', body: JSON.stringify({ tx: 'AAAA' }) })).status, 429, 'after two waits it is a refusal');
  assert.equal(waits.length, 28);
  // (an order that is stopped meanwhile is not asked again: the refusal is its end)
  let asks = 0, stop = false; answer = () => { asks++; return { ok: false, error: { code: 'PlayRateLimited', message: 'busy', sent: false, retryAfterSecs: 7 } }; };
  const halting = gatewayShim(remote, { wait: async () => { stop = true; }, stopped: () => stop });
  assert.deepEqual([(await halting(`${SHIM_BASE}/f/join`, { method: 'POST', body: JSON.stringify({ tx: 'AAAA' }) })).status, asks], [429, 1]);
  answer = () => ({ ok: false, error: { code: 'RateLimited', message: 'rate limited', sent: false, retryAfterSecs: 900 } });
  const long = await patient(`${SHIM_BASE}/f/join`, { method: 'POST', body: JSON.stringify({ tx: 'AAAA' }) });
  assert.deepEqual([long.status, await long.json()], [429, { code: 'RateLimited', error: 'RateLimited: rate limited', retryIn: 900 }], 'the sender waits as long as the server says');
  assert.equal(waits.length, 28, 'a long wait is not slept through');
  // dry-run: refused, counted
  answer = () => ({ ok: true, value: { dryRun: true, sent: false } });
  const d = await post('/f/relay', { tx: 'AAAA' });
  assert.deepEqual([d.status, (await d.json()).code, dry], [403, 'BadRequest', 1]);
  // not known whether a write left: a network failure, so the transport marks it unknown and never sends it again
  answer = () => ({ ok: false, error: { code: 'GatewayUnavailable', message: 'x', sent: null } });
  await assert.rejects(post('/f/devnet-play/act/sponsored', { wallet: PLAYER }), TypeError);
  answer = () => { throw new Error('socket hang up'); };
  await assert.rejects(post('/f/join', { tx: 'AAAA' }), TypeError);
  // a read that got no answer says nothing of the order that begins with it: asked again in half a minute
  const none = await shim(`${SHIM_BASE}/f/relay`); assert.deepEqual([none.status, await none.json()], [429, { code: 'RateLimited', error: 'ServerUnavailable: the MCP server did not answer: socket hang up', retryIn: 30 }]);
  // nothing else
  const n = calls.length;
  assert.equal((await post('/f/agent/command', {})).status, 404);
  assert.equal((await shim(`${SHIM_BASE}/f/season`)).status, 404);
  assert.equal((await post('/f/devnet-play/march/submit', {})).status, 404);
  await assert.rejects(shim('https://example.com/f/relay'), TypeError);
  assert.equal(calls.length, n, 'no tool was called for a route the bridge does not forward');
  void SESSION;
});

test('P4 MCP over stdio by hand', async () => {
  const called = [];
  let halted = false;
  const bridge = { info: { name: 'wylls-mcp-play', version: '0.1.0' }, instructions: BRIDGE_INSTRUCTIONS, halted: () => halted,
    listTools: async () => [...BRIDGE_TOOLS, { name: 'get_world_status', title: 'World now', description: 'd', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true }, cost: 1 }],
    callTool: async (name, args) => { called.push({ name, args }); return { content: [{ type: 'text', text: '{}' }], structuredContent: {}, isError: false }; } };
  const handle = createStdioHandler(bridge);
  const ask = async o => { const a = await handle(JSON.stringify(o)); return a === null ? null : JSON.parse(a); };
  const init = await ask({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'cursor', version: '1' } } });
  assert.deepEqual([init.result.protocolVersion, init.result.serverInfo.name, init.result.capabilities], ['2025-06-18', 'wylls-mcp-play', { tools: { listChanged: false } }]);
  assert.equal((await ask({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } })).result.protocolVersion, '2025-11-25', 'an unknown version gets the newest');
  assert.equal(await ask({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.equal(await ask({ jsonrpc: '2.0', method: 'notifications/cancelled', params: {} }), null);
  assert.deepEqual((await ask({ jsonrpc: '2.0', id: 3, method: 'ping' })).result, {});
  const list = (await ask({ jsonrpc: '2.0', id: 4, method: 'tools/list' })).result.tools;
  assert.deepEqual(list.map(t => t.name), ['play_status', 'play_options', 'play_act', 'get_world_status']);
  assert.ok(list.every(t => !('cost' in t)));
  assert.deepEqual([list[0].annotations.readOnlyHint, list[1].annotations.readOnlyHint, list[2].annotations.readOnlyHint], [true, true, false]);
  for (const t of BRIDGE_TOOLS) assert.doesNotMatch(JSON.stringify(t), /private key|seed phrase|secret/i);
  await ask({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'play_act', arguments: { choice: 'join' } } });
  assert.deepEqual(called, [{ name: 'play_act', args: { choice: 'join' } }]);
  halted = true;
  const h = await ask({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'play_act', arguments: { choice: 'join' } } });
  assert.equal(h.result.isError, true); assert.match(h.result.content[0].text, /Halted/); assert.deepEqual(h.result.structuredContent, JSON.parse(h.result.content[0].text)); assert.equal(called.length, 1, 'nothing ran');
  await ask({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'play_status' } });
  assert.equal(called.length, 2, 'reads still work while halted');
  assert.equal((await ask({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: {} })).error.code, -32602);
  assert.equal((await ask({ jsonrpc: '2.0', id: 9, method: 'resources/list' })).error.code, -32601);
  assert.equal(JSON.parse(await handle('{nope')).error.code, -32700);
  assert.equal(JSON.parse(await handle('[]')).error.code, -32600);
  assert.equal(await handle(JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} })), null, 'a stray response is not answered');
  assert.match(BRIDGE_INSTRUCTIONS, /no money value/);
});

test('P5 what a player is told before anything is asked: dry run, the nation, a store by its name in the guide', () => {
  assert.match(DRY_RUN_AHEAD, /nothing is sent/); assert.match(DRY_RUN_SAYS, /not an error/);
  assert.doesNotMatch(DRY_RUN_SAYS, /next turn/, 'the bridge holds the order for a few turns after a dry run');
  assert.equal(nationNote(2), 'You would enter Cinder (nation 2); this bridge has no order that changes it later. For another nation, start the bridge with --nation 0-5 before you enter: 0 Aster, 1 Borealis, 2 Cinder, 3 Dunmar, 4 Ember, 5 Fjordal.');
  assert.deepEqual(['Food', 'Horses', 'Gold'].map(storeName), ['Food', 'Arms', 'Gold']);
});

test('P6 the nation: the first start keeps one, it can change until an entry may have left, and a restart needs no --nation', () => {
  const at = (nation, ...lines) => ({ nation, journal: Object.fromEntries(lines.map(([kind, state], i) => [`b${i}`, { kind, state }])) });
  assert.deepEqual([nationOf({ state: null, asked: null, own: 4 }), nationOf({ state: null, asked: 2, own: 4 })], [4, 2]);
  assert.deepEqual([nationOf({ state: at(4), asked: 2, own: 4 }), nationOf({ state: at(2, ['join', 'landed']), asked: null, own: 4 }), nationOf({ state: at(2, ['join', 'landed']), asked: 2, own: 4 })], [2, 2, 2]);
  for (const s of ['intended', 'refused', 'not-sent', 'failed']) assert.equal(nationOf({ state: at(4, ['join', s]), asked: 0, own: 4 }), 0, s);
  for (const line of [['join', 'landed'], ['join', 'signed'], ['join', 'sent'], ['join', 'unknown'], ['join', 'expired-unknown'], ['home', 'refused'], ['harvest', 'landed']]) {
    assert.throws(() => nationOf({ state: at(4, line), asked: 2, own: 4 }), e => e.code === 'NationFixed' && /already asked to enter Ember \(nation 4\)/.test(e.message), line.join());
  }
});

test('P7 the gateway\'s answer to an entry or a village passes in its own words, with the transaction that it names: which of them say "not sent" is the transport\'s to know; no answer at all is a failure of the network', async () => {
  let answer; const shim = gatewayShim({ call: async () => answer });
  const post = p => shim(`${SHIM_BASE}${p}`, { method: 'POST', body: JSON.stringify({ tx: 'AAAA' }) });
  // (what a player hears after each of the first four: play-bridge-answers.test.mjs A4)
  for (const [status, body] of [[500, { error: 'boom' }], [502, { code: 'Bad' }], [504, { code: 'RelayOutcomeUnknown', error: 'unknown', signature: 'its name' }], [503, { error: 'no code' }],
    [503, { code: 'SponsorBookUnavailable', error: 'x' }], [429, { code: 'SponsorDailyCount', error: 'x' }], [409, { code: 'RelayPending', error: 'x' }], [503, { code: 'RelayPending', error: 'x', signature: 'its name', retryIn: 15 }], [503, { code: 'RelayPending', error: 'x' }], [400, { code: 'BadRequest', error: 'x' }]]) {
    answer = { ok: true, value: { status, body } };
    for (const p of ['/f/join', '/f/relay']) { const r = await post(p); assert.deepEqual([r.status, await r.json()], [status, body], p); }
  }
  // (its "not yet" about an earlier order of this player, which names no transaction and says how long to wait: none about this one)
  answer = { ok: true, value: { status: 503, body: { code: 'RelayPending', error: 'the request sent before waits for its draw', retryIn: 60 } } };
  for (const p of ['/f/join', '/f/relay']) { const r = await post(p); assert.deepEqual([r.status, await r.json()], [429, { code: 'RateLimited', error: 'RelayPending: the request sent before waits for its draw', retryIn: 60 }], p); }
  answer = { ok: false, error: { code: 'GatewayUnavailable', message: 'x', sent: null } };
  for (const p of ['/f/join', '/f/relay']) await assert.rejects(post(p), TypeError, p);
  // a read that failed at the gateway is no word on the order either; what the gateway says of itself passes as it is
  const read = async (status, body) => { answer = { ok: true, value: { status, body } }; const r = await shim(`${SHIM_BASE}/f/relay`), { code, retryIn } = await r.json(); return [r.status, code, retryIn]; };
  assert.deepEqual([await read(500, null), await read(503, { code: 'WorldUnavailable', error: 'x', retryIn: 7 }), await read(503, { code: 'OperatorLowFunds', error: 'x' })], [[429, 'RateLimited', 30], [429, 'RateLimited', 7], [503, 'OperatorLowFunds', undefined]]);
});

test('P8 a refusal of the server keeps its name; only a limit is told as a limit', async () => {
  let answer; const shim = gatewayShim({ call: async () => answer });
  const of = async error => { answer = { ok: false, error: { sent: false, message: 'why', ...error } }; const r = await shim(`${SHIM_BASE}/f/join`, { method: 'POST', body: '{"tx":"AAAA"}' }); return [r.status, (await r.json()).code]; };
  assert.deepEqual(await of({ code: 'WrongWorld', retryable: false }), [403, 'BadRequest'], 'another world: waiting does not help');
  assert.deepEqual(await of({ code: 'TooManySessions', retryable: true, retryAfterSecs: 900 }), [429, 'RateLimited']);
  assert.equal(saidCode('RateLimited', 'TooManySessions: 3 playing sessions are already open'), 'TooManySessions');
  assert.equal(saidCode('BadRequest', 'WrongWorld: the gateway serves another world'), 'WrongWorld');
  assert.equal(saidCode('SponsorActDailyCount', 'used up: 5'), 'SponsorActDailyCount');
  assert.equal(saidCode('RateLimited', 'slow down'), 'RateLimited');
  assert.equal(saidCode(null, null), null);
});

test('P9 whether an order may go now: a HALT file, an open order and the bridge\'s own wait all say no, and why', () => {
  assert.deepEqual(mayAct({ now: 5 }), { canActNow: true });
  const h = mayAct({ halted: true, now: 5 });
  assert.equal(h.canActNow, false); assert.match(h.blocked, /HALT/);
  assert.deepEqual(mayAct({ blocked: 'already acted', now: 5 }), { canActNow: false, blocked: 'already acted' });
  assert.deepEqual(mayAct({ wait: { untilMs: 60_000, why: 'my own gap' }, now: 5 }), { canActNow: false, myLimit: { why: 'my own gap', until: '1970-01-01T00:01:00.000Z' } });
  assert.deepEqual(mayAct({ wait: { untilMs: 4, why: 'over' }, now: 5 }), { canActNow: true });
  assert.equal(DRY_RUN_OUTCOME, 'dry-run');
  assert.match(NEVER_OFFERED, /marching to a keep of your own choice/); assert.match(NEVER_OFFERED, /camps/);
  // (what an answer says to do next is not contradicted here)
  assert.match(BRIDGE_INSTRUCTIONS, /askAgainInSecs/); assert.doesNotMatch(BRIDGE_INSTRUCTIONS, /read why and wait for the next turn/);
  assert.match(BRIDGE_INSTRUCTIONS, /marches only when play_options offers it/); assert.match(BRIDGE_INSTRUCTIONS, /Never promise a march/);
  // no promise about the page: a guest can march there only where the operator pays for it
  assert.doesNotMatch(NEVER_OFFERED + GUIDE.rules.march + GUIDE.rules.camp, /page/);
});

test('P10 a program started through a link to it, or to a folder above it, starts', () => {
  const file = fileURLToPath(new URL('../bin/wylls-mcp-play.mjs', import.meta.url)), url = new URL('../bin/wylls-mcp-play.mjs', import.meta.url).href;
  const d = mkdtempSync(path.join(os.tmpdir(), 'wylls-link-'));
  try {
    symlinkSync(file, path.join(d, 'play')); symlinkSync(path.dirname(path.dirname(file)), path.join(d, 'current'));
    assert.deepEqual([file, path.join(d, 'play'), path.join(d, 'current', 'bin', 'wylls-mcp-play.mjs')].map(f => startedAs(url, f)), [true, true, true]);
    assert.deepEqual([undefined, '', d, fileURLToPath(import.meta.url), path.join(d, 'none')].map(f => startedAs(url, f)), [false, false, false, false, false]);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('P11 a march through the shim: open only where this server says so; a refusal keeps its own word beside the one the sender reads; a lost answer stays unknown', async () => {
  let answer; const told = [];
  const shim = gatewayShim({ call: async () => answer }, { wait: async () => {}, onRefused: (name, e) => told.push([name, e.code]) });
  const info = async v => { answer = { ok: true, value: v }; return (await (await gatewayShim({ call: async () => answer })(`${SHIM_BASE}/f/devnet-play/act/context`, { method: 'POST', body: '{"schema":"frontier-devnet-play-act-info-v1"}' })).json()).marches; };
  const paid = { sponsored: true, commands: ['Depart'] }, shut = { sponsored: false, commands: [] };
  assert.deepEqual(await info({ gatewayInfo: { marches: paid }, operatorPays: { marches: true } }), paid);
  // (the world pays, and this server forwards none, or is one from before marches)
  assert.deepEqual([await info({ gatewayInfo: { marches: paid }, operatorPays: { marches: false } }), await info({ gatewayInfo: { marches: paid }, operatorPays: {} }), await info({ gatewayInfo: {} })], [shut, shut, shut]);

  const go = async () => { const r = await shim(`${SHIM_BASE}/f/devnet-play/march/sponsored`, { method: 'POST', body: '{"wallet":"x","name":"Depart"}' }); return [r.status, await r.json()]; };
  answer = { ok: false, error: { code: 'PlayMarchCap', message: 'used up', sent: false, retryAt: 1_900_000_000 } };
  assert.deepEqual(await go(), [429, { code: 'SponsorMarchDailyCount', error: 'PlayMarchCap: used up', retryAt: 1_900_000_000 }]);
  // the world's gateway refused: its answer as it is
  answer = { ok: true, value: { status: 403, body: { code: 'LocalMarchSeal', error: 'the seal is not the fields\''} } };
  assert.deepEqual(await go(), [403, { code: 'LocalMarchSeal', error: 'the seal is not the fields\'' }]);
  answer = { ok: true, value: { dryRun: true, sent: false } };
  const [status, body] = await go(); assert.deepEqual([status, body.code], [403, 'LocalMarchInvalid']); assert.match(body.error, /^McpDryRun/);
  assert.deepEqual(told, [['submit_signed_march', 'PlayMarchCap'], ['submit_signed_march', 'LocalMarchSeal']], 'a rehearsal is no refusal');
  // it may have left: no refusal is told, and no word the sender would take for one
  answer = { ok: false, error: { code: 'GatewayUnavailable', message: 'x', sent: null } }; await assert.rejects(go(), TypeError);
  answer = { ok: true, value: { status: 504, body: { code: 'RelayOutcomeUnknown', error: 'x' } } };
  assert.deepEqual((await go())[1].code, 'RelayOutcomeUnknown'); assert.equal(told.length, 2);
});

test('P12 the bridge\'s first line says where the two test keys are, and that they are not encrypted', () => {
  const bin = readFileSync(new URL('../bin/wylls-mcp-play.mjs', import.meta.url), 'utf8');
  assert.match(bin, /note\(`player \$\{.*files in \$\{o\.dir\} \(its two TEST keys too, unencrypted\)/);
});

test('P13 over two streams: an answer goes out when it is ready; a call given up gets none; what is under way is finished when the client goes', async () => {
  const input = new PassThrough(), said = [], calls = {}, output = new Writable({ write(b, _, done) { said.push(...String(b).split('\n').filter(Boolean).map(l => JSON.parse(l))); done(gone ? new Error('EPIPE') : null); } });
  let gone = false;
  const bridge = { info: BRIDGE_TOOLS[0], instructions: '', halted: () => false, listTools: async () => [], callTool: (name, _args, { signal }) => new Promise(r => { calls[name] = { signal, done: () => r({ content: [], isError: false }) }; }) };
  const over = serveStdio(bridge, { input, output }), say = o => input.write(typeof o === 'string' ? `${o}\n` : `${JSON.stringify({ jsonrpc: '2.0', ...o })}\n`);
  const call = (id, name) => say({ id, method: 'tools/call', params: { name } }), until = async ok => { for (let i = 0; i < 500 && !ok(); i++) await new Promise(r => setTimeout(r, 2)); assert.ok(ok()); };
  call(1, 'slow'); call('1', 'given-up'); say({ id: 2, method: 'ping' }); say(''); say('{nope');
  await until(() => said.length === 2);
  assert.deepEqual(said.map(m => m.id), [2, null], 'neither waits for the calls before it');
  // (the id as it was sent: 1 and "1" are two calls; one that nobody made, or that has its answer, is not minded)
  for (const requestId of ['1', 7, undefined]) say({ method: 'notifications/cancelled', params: { requestId, reason: 'stopped' } });
  await until(() => calls['given-up'].signal.aborted); assert.equal(calls.slow.signal.aborted, false);
  calls['given-up'].done(); calls.slow.done(); await until(() => said.length === 3); assert.equal(said[2].id, 1);
  say({ method: 'notifications/cancelled', params: { requestId: 1 } });
  call(3, 'an-order'); call(4, 'the-next'); await until(() => calls['the-next']); gone = true; input.end();
  let ended = false; over.then(() => { ended = true; });
  calls['an-order'].done(); await until(() => said.length === 4); assert.equal(ended, false, 'nobody reads the answers any more, and the other call goes on');
  calls['the-next'].done(); await over;
});

test('P14 two windows that start for the very first time in the same moment share what the quicker one made', async () => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'wylls-first-')), file = path.join(d, 'player.json'), load = f => JSON.parse(readFileSync(f, 'utf8')), never = () => assert.fail('not asked for');
  // (the other window is quicker by a hair: its file is there, still empty, and is written to its end while this one waits)
  const taken = f => { writeFileSync(f, ''); throw Object.assign(new Error('EEXIST: file already exists'), { code: 'EEXIST' }); };
  try {
    let looks = 0;
    assert.deepEqual(await onceMade(file, { load, make: taken, wait: async () => { looks += 1; if (looks === 3) writeFileSync(file, '{"who":"the quicker one"}'); } }), { who: 'the quicker one' }); assert.equal(looks, 3);
    assert.deepEqual(await onceMade(file, { load, make: never, wait: never }), { who: 'the quicker one' }, 'and at every later start');
    writeFileSync(file, '{"who'); await assert.rejects(onceMade(file, { load, make: never, wait: async () => {} }), e => e.message.startsWith(`${file}: `), 'one that stays broken is named');
    // (whatever else is wrong is said at once)
    await assert.rejects(onceMade(path.join(d, 'none'), { load, make: () => { throw new Error('the new file is readable by others'); }, wait: never }), /^Error: the new file is readable by others$/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
