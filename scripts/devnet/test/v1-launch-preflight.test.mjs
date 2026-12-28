// p2-w4-launch-preflight-bundle-1223: the one-command v1 launch readiness preflight
// (scripts/devnet/load/v1-launch-preflight.mjs). KEY-FREE and loopback only: the "live" origin of these tests is a
// node:http server on 127.0.0.1 port 0, the local checks of the failing cases are stub scripts in a temp directory, and
// the one full run starts the repository's own key-free checks. No devnet / mainnet call, no key, no model.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  checkLiveUrl, EXIT, LOCAL_CHECKS, LOCAL_IDS, main, MCP_READ_METHODS, parseArgs, PREFLIGHT_SCHEMA, readOnlyRequest, renderMarkdown, REPO_ROOT, runLive, runLocal, runNode,
  summarize, UsageError, USAGE, WORLD3_PROGRAM, WORLD4_PROGRAM, world4Program,
} from '../load/v1-launch-preflight.mjs';

const RUNNER = 'scripts/devnet/load/v1-launch-preflight.mjs';
const cli = (args, o = {}) => runNode([path.join(REPO_ROOT, RUNNER), ...args], { cwd: o.cwd ?? REPO_ROOT, timeoutMs: o.timeoutMs ?? 240_000 });
/** `main` in this process, its output captured. */
const inProcess = async (argv, o = {}) => { const out = [], err = []; const code = await main(argv, { out: s => out.push(s), err: s => err.push(s), ...o }); return { code, out: out.join('\n'), err: err.join('\n') }; };

/**
 * Listens on a port the system picks → that port; asks again while it is one the tool itself refuses. On Linux about one
 * in 200 lies in 41920-41989 (a server gets an odd port of 32768-46883 first; CI of #995: 41965), on macOS none does.
 */
async function listenClear(server) {
  const refused = port => { try { checkLiveUrl(`http://127.0.0.1:${port}`, 'the stand-in'); return false; } catch { return true; } };
  for (let i = 0; i < 20; i++) {
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    if (!refused(port)) return port;
    await new Promise(r => server.close(r));
  }
  throw new Error('the system gave 20 ports in a row that the preflight refuses');
}

/**
 * A stand-in for a World 4 origin and its public MCP endpoint on 127.0.0.1, an ephemeral port. `over`: path → a
 * handler's answer `{status, type, body, headers}` (or null for the default). Every request is recorded.
 */
async function mockWorld(over = {}) {
  const seen = [];
  const json = (status, body, headers = {}) => ({ status, type: 'application/json', body: JSON.stringify(body), headers });
  const defaults = {
    '/gw/f/season': () => json(200, { programId: WORLD4_PROGRAM, season: 'SIMSEASON', seasonId: '4', cluster: 'devnet' }),
    '/gw/f/goals/state': () => json(200, { ok: true, v: 1, kind: 'world-goals', ruleset: 'sim', effects: { money: 'none', chain: 'none' }, season: { seasonId: '4' } }),
    '/frontier/frontier/': () => ({ status: 200, type: 'text/html; charset=utf-8', body: '<!doctype html><html lang="en"><title>Wylls</title></html>' }),
    '/public/mcp': ({ rpc }) => rpc?.method === 'initialize'
      ? json(200, { jsonrpc: '2.0', id: rpc.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'wylls-public', version: '0.0.0-sim' } } }, { 'mcp-session-id': 'simsession' })
      : rpc?.method === 'tools/list'
        ? json(200, { jsonrpc: '2.0', id: rpc.id, result: { tools: [{ name: 'world_state' }, { name: 'goals' }, { name: 'play_act' }] } })
        : json(200, { jsonrpc: '2.0', id: rpc?.id ?? null, error: { code: -32601, message: 'method not found' } }),
  };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c)).on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let rpc = null; try { rpc = raw ? JSON.parse(raw) : null; } catch { rpc = null; }
      seen.push({ method: req.method, path: req.url, rpc: rpc?.method ?? null, session: req.headers['mcp-session-id'] ?? null, bytes: raw.length });
      const h = over[req.url] ?? defaults[req.url];
      const a = h ? h({ req, rpc }) : { status: 404, type: 'application/json', body: '{"code":"NotFound"}' };
      res.writeHead(a.status, { 'content-type': a.type, ...(a.headers ?? {}) });
      res.end(a.body);
    });
  });
  const origin = `http://127.0.0.1:${await listenClear(server)}`;
  return { origin, mcp: `${origin}/public/mcp`, seen, json, close: () => new Promise(r => { server.closeAllConnections?.(); server.close(() => r()); }) };
}
const statusOf = (checks, id) => checks.find(c => c.id === id)?.status;
/** A temp tree holding stub scripts at the paths the runner starts. `stubs`: script path → its source. */
function stubTree(t, stubs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wylls-preflight-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [rel, src] of Object.entries(stubs)) { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), src); }
  return dir;
}
const OK = msg => `console.log(${JSON.stringify(msg)});\n`;
const VERDICT = v => `console.log(JSON.stringify({ verdict: ${JSON.stringify(v)}, checks: [{}, {}] }));\n`;
const CORE_STUBS = {
  'scripts/devnet/load/vps-cutover-dryrun.mjs': VERDICT('GO'),
  'scripts/devnet/load/rpc-failover-drill.mjs': VERDICT('PASS'),
  'scripts/devnet/load/soak-harness.mjs': 'console.log(JSON.stringify({ verdict: "PASS", checks: [], argv: process.argv.slice(2) }));\n',
  'scripts/devnet/production/unit-lint.mjs': OK('unit-lint: stub'),
  'scripts/ci/scan-node-key-tests.mjs': 'if (!process.argv.includes("--check")) process.exit(9);\nconsole.log("scan: stub");\n',
  'scripts/ci/browser-mute.mjs': OK('browser-mute: stub'),
  'scripts/ci/demo-doc-refs.mjs': OK('ok: stub'),
};

test('arguments: defaults, every flag, --help, and usage errors exit 64 without running anything', async () => {
  assert.deepEqual(parseArgs([]), { json: false, help: false, only: null, timeoutMs: 180_000, liveReadonly: null, mcpUrl: null, liveTimeoutMs: 8_000, strict: false, root: REPO_ROOT });
  const o = parseArgs(['--json', '--strict', '--only', 'unit-lint,key-scan,unit-lint', '--timeout-ms', '5000', '--live-timeout-ms', '900', '--live-readonly', 'https://world.example/', '--mcp-url', 'https://mcp.example/public/mcp']);
  assert.deepEqual({ ...o, root: null }, { json: true, help: false, only: ['unit-lint', 'key-scan'], timeoutMs: 5000, liveReadonly: 'https://world.example', mcpUrl: 'https://mcp.example/public/mcp', liveTimeoutMs: 900, strict: true, root: null });
  assert.equal(parseArgs(['-h']).help, true);
  for (const bad of [['--nope'], ['--only'], ['--only', 'nope'], ['--only', ','], ['--timeout-ms', '0'], ['--timeout-ms', 'x'], ['--live-timeout-ms', '1.5'], ['--live-readonly'], ['--live-readonly', '--json'], ['--mcp-url', 'not a url'], ['extra']]) {
    assert.throws(() => parseArgs(bad), UsageError, bad.join(' '));
  }
  const help = await inProcess(['--help']);
  assert.equal(help.code, 0); assert.equal(help.out, USAGE);
  for (const id of LOCAL_IDS) assert.ok(USAGE.includes(id), id);
  const bad = await inProcess(['--frobnicate']);
  assert.equal(bad.code, EXIT.USAGE); assert.equal(bad.code, 64); assert.equal(bad.out, '');
  assert.match(bad.err, /unknown argument --frobnicate/); assert.ok(bad.err.includes(USAGE));
  // the same through the real process: exit code 64, nothing on stdout
  const r = await cli(['--only', 'nope']);
  assert.equal(r.exitCode, 64); assert.equal(r.stdout, ''); assert.match(r.stderr, /--only: unknown check nope/);
});

test('the World 3 / owner port guard: 41920-41989 is refused on both URL flags, before any socket', async () => {
  for (const port of [41920, 41921, 41950, 41989]) {
    for (const flag of ['--live-readonly', '--mcp-url']) {
      for (const host of ['127.0.0.1', 'localhost', '[::1]']) {
        assert.throws(() => parseArgs([flag, `http://${host}:${port}/x`]), e => e instanceof UsageError && new RegExp(`port ${port} refused`).test(e.message), `${flag} ${host}:${port}`);
      }
      assert.throws(() => parseArgs([flag, `https://world.example:${port}`]), /refused/);
    }
  }
  // the neighbours are not this guard's business
  for (const port of [41919, 41990, 41233]) assert.equal(new URL(parseArgs(['--live-readonly', `http://127.0.0.1:${port}`]).liveReadonly).port, String(port));
  // other refusals of a URL
  for (const [url, why] of [['ftp://world.example', /http or https/], ['https://u:p@world.example', /credential/], ['https://world.example/?a=1', /query/], ['https://world.example/#x', /query or a fragment/],
    ['http://world.example', /loopback only/], ['https://api.mainnet-beta.solana.com', /mainnet or testnet/], ['https://api.testnet.solana.com', /mainnet or testnet/]]) {
    assert.throws(() => checkLiveUrl(url, '--live-readonly'), why, url);
  }
  // nothing is asked: a fetch that would count stays at 0, through main() and through the functions
  let asked = 0;
  const fetchImpl = async () => { asked++; throw new Error('must not be called'); };
  const r = await inProcess(['--live-readonly', 'http://127.0.0.1:41920'], { fetchImpl });
  assert.equal(r.code, 64); assert.match(r.err, /port 41920 refused: 41920-41989 is the owner's local world and the World 3 range/); assert.equal(r.out, '');
  await assert.rejects(runLive({ baseUrl: 'http://127.0.0.1:41920', fetchImpl }), /port 41920 refused/);
  await assert.rejects(runLive({ mcpUrl: 'http://127.0.0.1:41989/public/mcp', fetchImpl }), /port 41989 refused/);
  await assert.rejects(readOnlyRequest('http://127.0.0.1:41920/gw/f/season', { fetchImpl }), /port 41920 refused/);
  assert.equal(asked, 0);
  const p = await cli(['--only', 'unit-lint', '--mcp-url', 'http://localhost:41920/public/mcp']);
  assert.equal(p.exitCode, 64); assert.equal(p.stdout, '');
});

test('the stand-in world of these tests never keeps a port the preflight refuses: it asks the system again', async () => {
  // (no socket: a server that is given these ports, one after the other)
  const given = ports => ({ closed: [], listen(port, host, cb) { assert.deepEqual([port, host], [0, '127.0.0.1']); this.at = ports.shift(); cb(); }, address() { return { port: this.at }; }, close(cb) { this.closed.push(this.at); cb(); } });
  const some = given([41920, 41965, 41989, 41990, 50000]);
  assert.equal(await listenClear(some), 41990); assert.deepEqual(some.closed, [41920, 41965, 41989]);
  const none = given(Array(30).fill(41965));
  await assert.rejects(listenClear(none), /20 ports in a row/); assert.equal(none.closed.length, 20);
});

test('the request function can only read: GET, or a POST of initialize / tools/list', async () => {
  let asked = 0;
  const fetchImpl = async () => { asked++; return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }); };
  const u = 'http://127.0.0.1:41233/public/mcp';
  assert.deepEqual([...MCP_READ_METHODS], ['initialize', 'tools/list']);
  for (const method of ['PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS']) await assert.rejects(readOnlyRequest(u, { method, fetchImpl }), /refused/);
  for (const rpc of [null, { method: 'tools/call', params: { name: 'play_act' } }, { method: 'notifications/initialized' }, { method: 'sendTransaction' }]) {
    await assert.rejects(readOnlyRequest(u, { method: 'POST', rpc, fetchImpl }), /read-only: POST is for initialize \/ tools\/list only/);
  }
  await assert.rejects(readOnlyRequest(u, { method: 'GET', rpc: { method: 'initialize' }, fetchImpl }), /a GET carries no body/);
  assert.equal(asked, 0);
  let sent = null;
  const r = await readOnlyRequest(u, { method: 'POST', rpc: { id: 7, method: 'tools/list' }, session: 's1', fetchImpl: async (url, init) => { sent = { url, init }; return fetchImpl(); } });
  assert.equal(r.status, 200);
  assert.equal(sent.init.redirect, 'manual'); assert.equal(sent.init.headers['mcp-session-id'], 's1');
  assert.deepEqual(JSON.parse(sent.init.body), { jsonrpc: '2.0', id: 7, method: 'tools/list', params: {} });
});

test('--live-readonly against a healthy loopback world: GO, five reads, nothing else sent', async t => {
  const w = await mockWorld(); t.after(w.close);
  const { checks, requests } = await runLive({ baseUrl: w.origin, mcpUrl: w.mcp });
  assert.deepEqual(checks.map(c => [c.id, c.status]), [['live.season', 'PASS'], ['live.goals', 'PASS'], ['live.page', 'PASS'], ['live.mcp-initialize', 'PASS'], ['live.mcp-tools', 'PASS']]);
  assert.match(checks[4].detail, /^3 tools listed; none was called$/);
  assert.deepEqual(w.seen.map(s => `${s.method} ${s.path} ${s.rpc ?? '-'}`), ['GET /gw/f/season -', 'GET /gw/f/goals/state -', 'GET /frontier/frontier/ -', 'POST /public/mcp initialize', 'POST /public/mcp tools/list']);
  assert.deepEqual(w.seen.slice(0, 3).map(s => s.bytes), [0, 0, 0]);          // a GET carries no body
  assert.equal(w.seen[4].session, 'simsession');                             // the session the server issued, on the second read
  assert.deepEqual(requests, [{ method: 'GET', path: '/gw/f/season' }, { method: 'GET', path: '/gw/f/goals/state' }, { method: 'GET', path: '/frontier/frontier/' },
    { method: 'POST', path: '/public/mcp', rpc: 'initialize' }, { method: 'POST', path: '/public/mcp', rpc: 'tools/list' }]);
  assert.equal(summarize(checks).verdict, 'GO');

  // the same through the real process, with one fast local check: exit 0, GO, the report names hosts only
  const r = await cli(['--json', '--only', 'unit-lint', '--live-readonly', `${w.origin}/`, '--mcp-url', w.mcp]);
  assert.equal(r.exitCode, 0, r.stderr);
  const s = JSON.parse(r.stdout);
  assert.equal(s.verdict, 'GO'); assert.equal(s.complete, false);
  assert.deepEqual(s.checks.map(c => c.id), ['unit-lint', 'live.season', 'live.goals', 'live.page', 'live.mcp-initialize', 'live.mcp-tools']);
  assert.deepEqual(s.live.world, new URL(w.origin).host); assert.equal(s.live.requests.length, 5);
  assert.ok(w.seen.every(x => x.method === 'GET' || ['initialize', 'tools/list'].includes(x.rpc)));
});

test('--live-readonly against an unhealthy loopback world: NO-GO, each fault named', async t => {
  const cases = [
    ['the gateway is down (503)', { '/gw/f/season': () => ({ status: 503, type: 'application/json', body: '{"code":"WorldUnavailable"}' }) }, { 'live.season': 'FAIL', 'live.goals': 'PASS', 'live.page': 'PASS' }, /HTTP 503 WorldUnavailable/],
    ['the page is missing', { '/frontier/frontier/': () => ({ status: 404, type: 'text/plain', body: 'no' }) }, { 'live.season': 'PASS', 'live.page': 'FAIL' }, /HTTP 404/],
    ['the page is not HTML', { '/frontier/frontier/': () => ({ status: 200, type: 'application/json', body: '{}' }) }, { 'live.page': 'FAIL' }, /not an HTML page/],
    ['the page redirects', { '/frontier/frontier/': () => ({ status: 302, type: 'text/plain', body: '', headers: { location: 'http://127.0.0.1:41920/' } }) }, { 'live.page': 'FAIL' }, /HTTP 302 \(a redirect is not followed\)/],
    ['the goals answer is broken', { '/gw/f/goals/state': () => ({ status: 500, type: 'text/plain', body: 'oops' }) }, { 'live.goals': 'FAIL', 'live.page': 'PASS' }, /HTTP 500: not a goals answer/],
    ['a goals answer with money', { '/gw/f/goals/state': () => ({ status: 200, type: 'application/json', body: JSON.stringify({ ok: true, kind: 'world-goals', effects: { money: 'usdc', chain: 'none' } }) }) }, { 'live.goals': 'FAIL' }, /no money, no chain effect/],
    ['another cluster', { '/gw/f/season': () => ({ status: 200, type: 'application/json', body: JSON.stringify({ programId: WORLD4_PROGRAM, cluster: 'mainnet-beta' }) }) }, { 'live.season': 'FAIL', 'live.goals': 'FAIL', 'live.page': 'FAIL' }, /cluster mainnet-beta, not devnet: stopped/],
  ];
  for (const [name, over, want, detail] of cases) {
    const w = await mockWorld(over);
    try {
      const { checks } = await runLive({ baseUrl: w.origin });
      for (const [id, st] of Object.entries(want)) assert.equal(statusOf(checks, id), st, `${name}: ${id}`);
      assert.ok(checks.some(c => c.status === 'FAIL' && detail.test(c.detail)), `${name}: ${checks.map(c => c.detail).join(' | ')}`);
      const s = summarize(checks);
      assert.equal(s.verdict, 'NO-GO', name); assert.ok(s.blockers.length >= 1);
      if (name === 'the page redirects') assert.deepEqual(w.seen.map(x => x.path), ['/gw/f/season', '/gw/f/goals/state', '/frontier/frontier/']);   // the Location was never asked
    } finally { await w.close(); }
  }

  // WORLD 3 behind the address: one read, then nothing more is asked of it (not even the MCP endpoint)
  const w3 = await mockWorld({ '/gw/f/season': () => ({ status: 200, type: 'application/json', body: JSON.stringify({ programId: WORLD3_PROGRAM, cluster: 'devnet' }) }) });
  t.after(w3.close);
  const r3 = await runLive({ baseUrl: w3.origin, mcpUrl: w3.mcp });
  assert.deepEqual(r3.checks.map(c => c.status), ['FAIL', 'FAIL', 'FAIL', 'FAIL', 'FAIL']);
  assert.match(r3.checks[0].detail, /serves WORLD 3: stopped/); assert.match(r3.checks[1].detail, /^not asked:/);
  assert.deepEqual(w3.seen.map(x => `${x.method} ${x.path}`), ['GET /gw/f/season']);

  // the judges' answer is not there yet: a WARN (GO), a FAIL under --strict; 404 the same
  for (const goals of [() => ({ status: 200, type: 'application/json', body: '{"ok":false,"code":"WorldGoalsNotYet"}' }), () => ({ status: 404, type: 'application/json', body: '{"code":"NotFound"}' })]) {
    const w = await mockWorld({ '/gw/f/goals/state': goals });
    try {
      const soft = await runLive({ baseUrl: w.origin });
      assert.equal(statusOf(soft.checks, 'live.goals'), 'WARN');
      const s = summarize(soft.checks);
      assert.equal(s.verdict, 'GO'); assert.deepEqual(s.warnings, ['live.goals']);
      const strict = await runLive({ baseUrl: w.origin, strict: true });
      assert.equal(statusOf(strict.checks, 'live.goals'), 'FAIL'); assert.equal(summarize(strict.checks).verdict, 'NO-GO');
    } finally { await w.close(); }
  }

  // MCP: a key is wanted → FAIL and tools/list is not asked; an empty tool list → FAIL
  const locked = await mockWorld({ '/public/mcp': () => ({ status: 401, type: 'application/json', body: '{"error":"invalid_request"}' }) });
  t.after(locked.close);
  const rl = await runLive({ mcpUrl: locked.mcp });
  assert.deepEqual(rl.checks.map(c => [c.id, c.status]), [['live.mcp-initialize', 'FAIL'], ['live.mcp-tools', 'FAIL']]);
  assert.match(rl.checks[0].detail, /wants a key/); assert.equal(locked.seen.length, 1);
  const empty = await mockWorld({ '/public/mcp': ({ rpc }) => ({ status: 200, type: 'application/json', body: JSON.stringify(rpc.method === 'initialize' ? { result: { protocolVersion: '2025-06-18' } } : { result: { tools: [] } }) }) });
  t.after(empty.close);
  assert.deepEqual((await runLive({ mcpUrl: empty.mcp })).checks.map(c => c.status), ['PASS', 'FAIL']);

  // nothing listens: FAIL with a reason, never a throw; and the process says NO-GO with exit 1
  const gone = await mockWorld(); await gone.close();
  const rg = await runLive({ baseUrl: gone.origin, timeoutMs: 2_000 });
  assert.deepEqual(rg.checks.map(c => c.status), ['FAIL', 'FAIL', 'FAIL']); assert.match(rg.checks[0].detail, /^no answer: /);
  const p = await cli(['--only', 'unit-lint', '--live-readonly', gone.origin, '--live-timeout-ms', '2000']);
  assert.equal(p.exitCode, 1); assert.match(p.stdout, /^# v1 launch preflight: NO-GO \(subset: not the launch gate\)/); assert.match(p.stdout, /## NO-GO: what failed/);
});

test('the summary: GO / NO-GO aggregation, the JSON report and the Markdown table', () => {
  const pass = { id: 'a', what: 'first', level: 'MUST', status: 'PASS', duration_ms: 12, exitCode: 0, detail: 'fine | really', command: 'node a.mjs' };
  const fail = { id: 'b', what: 'second', level: 'MUST', status: 'FAIL', duration_ms: 30, exitCode: 1, detail: 'broken', command: 'node b.mjs', tail: ['line 1', 'line 2'] };
  const warn = { id: 'live.goals', what: 'goals', level: 'SHOULD', status: 'WARN', duration_ms: 3, exitCode: null, detail: 'not yet', command: 'GET /gw/f/goals/state' };
  const info = { id: 'c', what: 'third', level: 'INFO', status: 'INFO', duration_ms: 0, exitCode: null, detail: 'not-present: x', command: null };

  const go = summarize([pass, warn, info], { total_ms: 1234 });
  assert.equal(go.schema, PREFLIGHT_SCHEMA); assert.equal(go.verdict, 'GO'); assert.equal(go.complete, true); assert.equal(go.total_ms, 1234);
  assert.deepEqual(go.counts, { PASS: 1, FAIL: 0, WARN: 1, INFO: 1 });
  assert.deepEqual([go.blockers, go.warnings, go.notPresent], [[], ['live.goals'], ['c']]);
  for (const c of go.checks) assert.deepEqual(Object.keys(c), ['id', 'what', 'level', 'status', 'duration_ms', 'exitCode', 'detail', 'command']);
  assert.deepEqual(JSON.parse(JSON.stringify(go)), go);                       // plain data: the --json report is this object

  const nogo = summarize([pass, fail, info]);
  assert.equal(nogo.verdict, 'NO-GO'); assert.deepEqual(nogo.blockers, ['b']); assert.deepEqual(nogo.checks[1].tail, ['line 1', 'line 2']);
  // one FAIL among any number of passes is NO-GO; nothing run at all is not a GO either
  assert.equal(summarize([pass, pass, pass, fail]).verdict, 'NO-GO');
  assert.equal(summarize([]).verdict, 'NO-GO'); assert.equal(summarize([info, info]).verdict, 'NO-GO'); assert.equal(summarize([warn]).verdict, 'NO-GO');
  assert.equal(summarize([pass], { subset: true }).complete, false);

  const md = renderMarkdown(go).split('\n');
  assert.equal(md[0], '# v1 launch preflight: GO');
  assert.equal(md[2], '1 passed, 0 failed, 1 warning(s), 1 not present; 1.2 s.');
  assert.equal(md[4], '| # | Check | Level | Status | ms | Exit | Detail |');
  assert.equal(md[6], '| 1 | `a` first | MUST | PASS | 12 | 0 | fine \\| really |');
  assert.equal(md[7], '| 2 | `live.goals` goals | SHOULD | WARN | 3 | – | not yet |');
  assert.equal(md[8], '| 3 | `c` third | INFO | INFO | 0 | – | not-present: x |');
  assert.ok(md.includes('Warnings (not a NO-GO without --strict): `live.goals`.')); assert.ok(md.includes('Not in this checkout (INFO): `c`.'));
  assert.ok(md.some(l => /GO is not permission to launch/.test(l)));
  const bad = renderMarkdown(nogo);
  assert.match(bad, /^# v1 launch preflight: NO-GO\n/); assert.match(bad, /\| \*\*FAIL\*\* \| 30 \| 1 \| broken \|/);
  assert.match(bad, /## NO-GO: what failed\n\n- `b`: broken \(`node b\.mjs`\)\n\n {2}```\n {2}line 1\n {2}line 2\n {2}```/);
  assert.match(renderMarkdown(summarize([pass], { subset: true })), /^# v1 launch preflight: GO \(subset: not the launch gate\)\n/);
  const live = renderMarkdown(summarize([pass], { live: { world: 'h', mcp: null, requests: [{ method: 'GET', path: '/gw/f/season' }, { method: 'POST', path: '/public/mcp', rpc: 'initialize' }] } }));
  assert.match(live, /Live reads: 2 request\(s\) \(GET \/gw\/f\/season, POST initialize\); nothing was written\./);
});

test('the local runner on stub scripts: order, arguments, verdict reading, not-present, a failure, a timeout', async t => {
  // an older base commit: the seven core checks are there, the two sibling harnesses are not → GO with two INFO rows
  const old = stubTree(t, CORE_STUBS);
  const a = await runLocal({ root: old });
  assert.deepEqual(a.map(c => c.id), LOCAL_IDS);
  assert.deepEqual(a.map(c => c.status), ['PASS', 'PASS', 'PASS', 'PASS', 'PASS', 'PASS', 'PASS', 'INFO', 'INFO']);
  assert.deepEqual(a.slice(0, 7).map(c => c.command), ['node scripts/devnet/load/vps-cutover-dryrun.mjs --json', 'node scripts/devnet/load/rpc-failover-drill.mjs --json',
    'node scripts/devnet/load/soak-harness.mjs --agents 12 --soak-ms 400 --json', 'node scripts/devnet/production/unit-lint.mjs', 'node scripts/ci/scan-node-key-tests.mjs --check',
    'node scripts/ci/browser-mute.mjs', 'node scripts/ci/demo-doc-refs.mjs']);
  assert.equal(a[0].detail, 'verdict GO, 2 checks'); assert.equal(a[3].detail, 'unit-lint: stub');
  assert.match(a[7].detail, /^not-present: scripts\/devnet\/ai-residents-soak-dryrun\.mjs is not in this checkout \(#912 not merged here\)$/);
  assert.match(a[8].detail, /^not-present: .*mcp-starter-bot-e2e-smoke\.mjs \/ .*mcp-starter-bot-e2e\.test\.mjs is not in this checkout \(#913 not merged here\)$/);
  assert.deepEqual([a[7].exitCode, a[7].command, a[7].level], [null, null, 'INFO']);
  assert.equal(summarize(a).verdict, 'GO');

  // the sibling harnesses, when present, are run and count: the smoke script first, else the node --test file
  const full = stubTree(t, { ...CORE_STUBS, 'scripts/devnet/ai-residents-soak-dryrun.mjs': OK('RESULT: PASS (stub)'), 'scripts/devnet/mcp-starter-bot-e2e-smoke.mjs': 'console.log(process.argv.slice(2).join(" "));\n',
    'examples/external-ai-starter-bot/test/mcp-starter-bot-e2e.test.mjs': 'process.exit(1);\n' });
  const b = await runLocal({ root: full, only: ['ai-residents-soak', 'starter-bot-e2e'] });
  assert.deepEqual(b.map(c => [c.status, c.level, c.detail]), [['PASS', 'MUST', 'RESULT: PASS (stub)'], ['PASS', 'MUST', '--quiet']]);
  const viaTest = stubTree(t, { 'examples/external-ai-starter-bot/test/mcp-starter-bot-e2e.test.mjs': 'import test from "node:test";\ntest("stub", () => {});\n' });
  const c = await runLocal({ root: viaTest, only: ['starter-bot-e2e'] });
  assert.equal(c[0].status, 'PASS'); assert.equal(c[0].command, 'node --test examples/external-ai-starter-bot/test/mcp-starter-bot-e2e.test.mjs');
  const sibFail = stubTree(t, { 'scripts/devnet/ai-residents-soak-dryrun.mjs': 'console.log("RESULT: FAIL (1 of 9 checks failed)"); process.exit(1);\n' });
  const d = await runLocal({ root: sibFail, only: ['ai-residents-soak'] });
  assert.deepEqual([d[0].status, d[0].exitCode, d[0].detail], ['FAIL', 1, 'RESULT: FAIL (1 of 9 checks failed)']);

  // failures: exit 0 with the wrong verdict, a non-zero exit, output that is not JSON, a missing core script, a timeout
  const broken = stubTree(t, { ...CORE_STUBS, 'scripts/devnet/load/vps-cutover-dryrun.mjs': 'console.log(JSON.stringify({ verdict: "NO-GO", checks: [{}], blockers: [{ id: "parity.sponsor-flags" }] }));\n',
    'scripts/devnet/load/rpc-failover-drill.mjs': 'console.log("not json"); console.error("drill: boom");\n', 'scripts/devnet/production/unit-lint.mjs': 'console.error("unit-lint: 2 problem(s)"); process.exit(1);\n',
    'scripts/ci/browser-mute.mjs': 'setTimeout(() => {}, 60000);\n' });
  fs.rmSync(path.join(broken, 'scripts/ci/demo-doc-refs.mjs'));
  const e = await runLocal({ root: broken, timeoutMs: 1_500 });
  assert.deepEqual(e.map(c => c.status), ['FAIL', 'FAIL', 'PASS', 'FAIL', 'PASS', 'FAIL', 'FAIL', 'INFO', 'INFO']);
  assert.equal(e[0].detail, 'verdict NO-GO, 1 checks; blockers: parity.sponsor-flags'); assert.equal(e[0].exitCode, 0);
  assert.match(e[1].detail, /its --json output is not JSON: drill: boom/);
  assert.deepEqual([e[3].exitCode, e[3].detail], [1, 'unit-lint: 2 problem(s)']); assert.deepEqual(e[3].tail, ['unit-lint: 2 problem(s)']);
  assert.equal(e[5].detail, 'timed out after 1500 ms'); assert.equal(e[5].exitCode, null);
  assert.equal(e[6].detail, 'missing: scripts/ci/demo-doc-refs.mjs is not in this checkout');
  const s = summarize(e);
  assert.equal(s.verdict, 'NO-GO'); assert.deepEqual(s.blockers, ['cutover-dryrun', 'rpc-failover-drill', 'unit-lint', 'browser-mute', 'demo-doc-refs']);

  // the process: exit 1 and a NO-GO table on a failing tree, exit 0 on the good one; --json is one JSON document
  const p = await cli(['--root', broken, '--timeout-ms', '1500', '--json']);
  assert.equal(p.exitCode, 1);
  const j = JSON.parse(p.stdout);
  assert.equal(j.verdict, 'NO-GO'); assert.equal(j.complete, true); assert.equal(j.live, null); assert.equal(j.counts.FAIL, 5);
  for (const k of ['id', 'status', 'duration_ms', 'exitCode', 'detail']) assert.ok(j.checks.every(x => k in x), k);
  const g = await cli(['--root', old]);
  assert.equal(g.exitCode, 0); assert.match(g.stdout, /^# v1 launch preflight: GO\n/); assert.match(g.stderr, /\[1\] cutover-dryrun: PASS/);
  assert.equal(world4Program(old), WORLD4_PROGRAM);                         // no profile in the stub tree: the constant
});

test('zero node_modules: the runner imports Node built-ins only, and names every script it starts', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, RUNNER), 'utf8');
  const froms = [...src.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]);
  assert.ok(froms.length >= 5);
  for (const f of froms) assert.match(f, /^node:/, f);
  assert.doesNotMatch(src, /\bimport\(|\brequire\(/);
  // the core scripts exist in this checkout, and World 4's program is the profile's
  for (const c of LOCAL_CHECKS.filter(c => !c.optional)) assert.ok(fs.existsSync(path.join(REPO_ROOT, c.run[0].script)), c.run[0].script);
  assert.equal(world4Program(), WORLD4_PROGRAM); assert.notEqual(WORLD4_PROGRAM, WORLD3_PROGRAM);
  // the checklist points at this tool by its real path
  assert.ok(fs.readFileSync(path.join(REPO_ROOT, 'docs/frontier/devnet/WORLD4-LAUNCH-CHECKLIST.md'), 'utf8').includes(`node ${RUNNER}`));
});

test('the real preflight, end to end in this checkout: exit 0, GO, every core check PASS (JSON and Markdown)', async () => {
  const r = await cli(['--json']);
  assert.equal(r.exitCode, 0, `${r.stdout.slice(-2000)}\n${r.stderr.slice(-2000)}`);
  const s = JSON.parse(r.stdout);
  assert.equal(s.schema, PREFLIGHT_SCHEMA); assert.equal(s.verdict, 'GO'); assert.equal(s.complete, true); assert.equal(s.live, null);
  assert.deepEqual(s.checks.map(c => c.id), LOCAL_IDS);
  assert.deepEqual(s.checks.slice(0, 7).map(c => [c.status, c.exitCode]), Array(7).fill(['PASS', 0]));
  // the sibling harnesses: PASS when the checkout has them, INFO / not-present when it does not; never a FAIL here
  for (const c of s.checks.slice(7)) {
    const present = LOCAL_CHECKS.find(x => x.id === c.id).run.some(x => fs.existsSync(path.join(REPO_ROOT, x.script)));
    assert.equal(c.status, present ? 'PASS' : 'INFO', `${c.id}: ${c.detail}`);
  }
  assert.deepEqual(s.blockers, []); assert.equal(s.counts.FAIL, 0);
  assert.match(s.checks[0].detail, /^verdict GO, \d+ checks$/); assert.match(s.checks[1].detail, /^verdict PASS, \d+ checks$/); assert.match(s.checks[2].detail, /^verdict PASS, \d+ checks$/);
  const md = renderMarkdown(s);
  assert.match(md, /^# v1 launch preflight: GO\n/); assert.equal(md.split('\n').filter(l => /^\| \d+ \|/.test(l)).length, LOCAL_IDS.length);
});
