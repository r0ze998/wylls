#!/usr/bin/env node
// v1-launch-preflight: the key-free v1 launch readiness gate of World 4 in ONE command (p2-w4-launch-preflight-bundle-1223;
// docs/frontier/devnet/WORLD4-LAUNCH-CHECKLIST.md "One-command key-free preflight"). It runs the checks the checklist
// names one by one, each as its own `node` process, and prints one GO / NO-GO table.
//
//   node scripts/devnet/load/v1-launch-preflight.mjs [--json] [--only id,id] [--timeout-ms 180000]
//                                                    [--live-readonly <WORLD_URL>] [--mcp-url <MCP_URL>] [--strict]
//                                                    [--live-timeout-ms 8000]
//   exit 0 = GO, 1 = NO-GO, 64 = bad arguments (a refused URL is a bad argument: nothing was asked)
//
// KEY-FREE: Node >= 20 built-ins only (no node_modules), no key, no model call, no devnet / mainnet RPC. Without
// --live-readonly / --mcp-url it opens no connection of its own; the checks it starts bind loopback mocks only.
//
// Local checks, in this order (about 20 s together; the key-test scan is most of it):
//   cutover-dryrun      vps-cutover-dryrun.mjs --json                      exit 0 and verdict GO
//   rpc-failover-drill  rpc-failover-drill.mjs --json                      exit 0 and verdict PASS (its default 120 ms faults)
//   soak-quick          soak-harness.mjs --agents 12 --soak-ms 400 --json  exit 0 and verdict PASS (the caps are exact at
//                                                                          12 agents; only the random soak phase is shorter)
//   unit-lint           scripts/devnet/production/unit-lint.mjs
//   key-scan            scripts/ci/scan-node-key-tests.mjs --check
//   browser-mute        scripts/ci/browser-mute.mjs
//   demo-doc-refs       scripts/ci/demo-doc-refs.mjs
//   ai-residents-soak   scripts/devnet/ai-residents-soak-dryrun.mjs        when the checkout has it (#912); else INFO
//   starter-bot-e2e     scripts/devnet/mcp-starter-bot-e2e-smoke.mjs --quiet, or the node --test file of the same loop,
//                       when the checkout has one (#913); else INFO
// A check that is in the checkout and fails is NO-GO. A core script that is missing is NO-GO. `--only` runs a subset:
// its verdict is marked as a subset and is not the launch gate.
//
// --live-readonly <WORLD_URL> adds READ-ONLY probes of a live World 4 origin (GET only; nothing is sent to the chain):
//   live.season   GET <WORLD_URL>/gw/f/season        200, World 4's program (the profile's programId), cluster devnet
//   live.goals    GET <WORLD_URL>/gw/f/goals/state   200 with the judges' answer; "not yet" / 404 is a WARN (--strict: FAIL)
//   live.page     GET <WORLD_URL>/frontier/frontier/ 200, an HTML page
// --mcp-url <MCP_URL> adds two JSON-RPC READS of the public MCP endpoint (POST, as MCP requires): `initialize`, then
//   `tools/list`. No tool is ever called. (`initialize` makes the server issue one session id, in its memory; that is
//   all the server keeps of this run.)
// Guards, before any socket is opened: a URL whose port is 41920-41989 is refused (r0ze's local world and the World 3
// range), so is a credential in the URL, a query, plain http to anything but loopback, and a host that names mainnet
// or testnet. Redirects are never followed. An origin whose /f/season names World 3's program is NO-GO and nothing
// more is asked of it. The request function below can send nothing but GET and those two JSON-RPC methods.
//
// GO is not permission to launch or to cut over: that stays r0ze's decision (checklist §10).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PREFLIGHT_SCHEMA = 'wylls-v1-launch-preflight-v1';
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const EXIT = Object.freeze({ GO: 0, NO_GO: 1, USAGE: 64 });
/** World 3's program: an origin that serves it is never probed further. */
export const WORLD3_PROGRAM = 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr';
/** World 4's program when the profile cannot be read (scripts/devnet/devnet-world4-profile.json programId). */
export const WORLD4_PROGRAM = 'Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes';
export const REFUSED_PORTS = Object.freeze([41920, 41989]);
/** The only JSON-RPC methods this tool may POST to an MCP endpoint. */
export const MCP_READ_METHODS = Object.freeze(['initialize', 'tools/list']);
const LOAD = 'scripts/devnet/load/';

const lastLine = s => String(s ?? '').split('\n').map(l => l.trim()).filter(Boolean).pop() ?? '';
const clip = (s, n = 200) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
/** A check whose script prints a JSON report with `verdict`: exit 0 is not enough, the verdict must be the one named. */
const verdictIs = want => r => {
  let j;
  try { j = JSON.parse(r.stdout); } catch { return { ok: false, detail: `exit ${r.exitCode}, and its --json output is not JSON: ${clip(lastLine(r.stderr) || lastLine(r.stdout))}` }; }
  const n = Array.isArray(j.checks) ? `, ${j.checks.length} checks` : '';
  const blockers = Array.isArray(j.blockers) && j.blockers.length ? `; blockers: ${clip(j.blockers.map(b => b.id ?? b).join(', '), 120)}` : '';
  return { ok: r.exitCode === 0 && j.verdict === want, detail: `verdict ${j.verdict}${n}${blockers}` };
};

/**
 * The local checks. `run`: the candidates, first one whose script exists is run (node <script> <args>, or
 * node --test <script> when `test`). `optional`: a missing script is INFO, not a failure. `since`: where it comes from.
 */
export const LOCAL_CHECKS = Object.freeze([
  { id: 'cutover-dryrun', what: 'VPS cut-over dry run (GO)', run: [{ script: `${LOAD}vps-cutover-dryrun.mjs`, args: ['--json'] }], judge: verdictIs('GO') },
  { id: 'rpc-failover-drill', what: 'RPC failover drill (PASS)', run: [{ script: `${LOAD}rpc-failover-drill.mjs`, args: ['--json'] }], judge: verdictIs('PASS') },
  { id: 'soak-quick', what: 'Soak harness, quick (12 agents, 400 ms soak)', run: [{ script: `${LOAD}soak-harness.mjs`, args: ['--agents', '12', '--soak-ms', '400', '--json'] }], judge: verdictIs('PASS') },
  { id: 'unit-lint', what: 'systemd unit templates lint', run: [{ script: 'scripts/devnet/production/unit-lint.mjs', args: [] }] },
  { id: 'key-scan', what: 'key-test lists are current', run: [{ script: 'scripts/ci/scan-node-key-tests.mjs', args: ['--check'] }] },
  { id: 'browser-mute', what: 'every browser start is muted', run: [{ script: 'scripts/ci/browser-mute.mjs', args: [] }] },
  { id: 'demo-doc-refs', what: 'PLAY-DEMO code references', run: [{ script: 'scripts/ci/demo-doc-refs.mjs', args: [] }] },
  { id: 'ai-residents-soak', what: 'AI residents soak dry run', optional: true, since: '#912', run: [{ script: 'scripts/devnet/ai-residents-soak-dryrun.mjs', args: [] }] },
  { id: 'starter-bot-e2e', what: 'MCP starter bot end to end', optional: true, since: '#913', run: [
    { script: 'scripts/devnet/mcp-starter-bot-e2e-smoke.mjs', args: ['--quiet'] },
    { script: 'examples/external-ai-starter-bot/test/mcp-starter-bot-e2e.test.mjs', args: [], test: true }] },
]);
export const LOCAL_IDS = Object.freeze(LOCAL_CHECKS.map(c => c.id));

export class UsageError extends Error {}

export const USAGE = `usage: node scripts/devnet/load/v1-launch-preflight.mjs [options]
  --json                    print one JSON report instead of the Markdown table
  --only id,id              run only these local checks (a subset is not the launch gate): ${LOCAL_IDS.join(', ')}
  --timeout-ms N            per local check (default 180000)
  --live-readonly URL       also read a live World 4 origin: GET /gw/f/season, /gw/f/goals/state, /frontier/frontier/
  --mcp-url URL             also read a public MCP endpoint: initialize, tools/list (no tool is called)
  --live-timeout-ms N       per live request (default 8000)
  --strict                  a live WARN (the judges' answer is not served yet) counts as NO-GO
  --help                    this text
exit 0 = GO, 1 = NO-GO, 64 = bad arguments. A URL on port ${REFUSED_PORTS[0]}-${REFUSED_PORTS[1]} is refused (the owner's local world / World 3).`;

/**
 * A URL this tool may read, or a UsageError. Checked before any socket: http(s) only, no credential, no query or
 * fragment, never a port of 41920-41989, plain http only to loopback, never a host that names mainnet or testnet.
 */
export function checkLiveUrl(value, flag) {
  let u;
  try { u = new URL(String(value)); } catch { throw new UsageError(`${flag}: not a URL`); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new UsageError(`${flag}: http or https only`);
  if (u.username || u.password) throw new UsageError(`${flag}: a URL with a credential is refused`);
  if (u.search || u.hash) throw new UsageError(`${flag}: a query or a fragment is refused`);
  const port = u.port === '' ? (u.protocol === 'https:' ? 443 : 80) : Number(u.port);
  if (port >= REFUSED_PORTS[0] && port <= REFUSED_PORTS[1]) throw new UsageError(`${flag}: port ${port} refused: ${REFUSED_PORTS[0]}-${REFUSED_PORTS[1]} is the owner's local world and the World 3 range; this tool never asks it anything`);
  const host = u.hostname.toLowerCase();
  const loopback = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  if (u.protocol === 'http:' && !loopback) throw new UsageError(`${flag}: plain http is accepted for loopback only`);
  if (/mainnet|testnet/.test(host)) throw new UsageError(`${flag}: a host that names mainnet or testnet is refused (devnet only)`);
  return u;
}

export function parseArgs(argv) {
  const o = { json: false, help: false, only: null, timeoutMs: 180_000, liveReadonly: null, mcpUrl: null, liveTimeoutMs: 8_000, strict: false, root: REPO_ROOT };
  const ms = (k, s) => { const n = Number(s); if (!Number.isInteger(n) || n < 1 || n > 3_600_000) throw new UsageError(`${k}: a whole number of milliseconds (1-3600000)`); return n; };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = () => { if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new UsageError(`${k} needs a value`); return argv[++i]; };
    if (k === '--json') o.json = true;
    else if (k === '--help' || k === '-h') o.help = true;
    else if (k === '--strict') o.strict = true;
    else if (k === '--only') {
      const ids = v().split(',').map(s => s.trim()).filter(Boolean);
      const unknown = ids.filter(x => !LOCAL_IDS.includes(x));
      if (!ids.length || unknown.length) throw new UsageError(`--only: unknown check ${unknown.join(', ') || '(none given)'} (known: ${LOCAL_IDS.join(', ')})`);
      o.only = [...new Set(ids)];
    } else if (k === '--timeout-ms') o.timeoutMs = ms(k, v());
    else if (k === '--live-timeout-ms') o.liveTimeoutMs = ms(k, v());
    else if (k === '--live-readonly') o.liveReadonly = checkLiveUrl(v(), k).href.replace(/\/+$/, '');
    else if (k === '--mcp-url') o.mcpUrl = checkLiveUrl(v(), k).href;
    // --root DIR: another tree to run the local checks in (this tool's own tests)
    else if (k === '--root') o.root = path.resolve(v());
    else throw new UsageError(`unknown argument ${k}`);
  }
  return o;
}

/** Run `node args` in `cwd` → {exitCode, stdout, stderr, timedOut}. Never throws. Output is kept to 8 MB a stream. */
export function runNode(args, { cwd, timeoutMs }) {
  return new Promise(resolve => {
    const cap = 8 * 1024 * 1024, out = [], err = [];
    let nOut = 0, nErr = 0, timedOut = false, done = false;
    const finish = (exitCode, extra = '') => { if (done) return; done = true; clearTimeout(timer); resolve({ exitCode, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') + extra, timedOut }); };
    let child;
    try { child = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { resolve({ exitCode: null, stdout: '', stderr: String(e?.message ?? e), timedOut: false }); return; }
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.stdout.on('data', c => { if (nOut < cap) { out.push(c); nOut += c.length; } });
    child.stderr.on('data', c => { if (nErr < cap) { err.push(c); nErr += c.length; } });
    child.on('error', e => finish(null, String(e?.message ?? e)));
    child.on('close', (code, signal) => finish(code, code === null && signal ? `\nkilled by ${signal}` : ''));
  });
}

/**
 * Run the local checks one after another (they are timing checks on loopback mocks: never side by side).
 * → [{id, what, level, status, duration_ms, exitCode, detail, command, tail?}]
 */
export async function runLocal({ root = REPO_ROOT, only = null, timeoutMs = 180_000, checks = LOCAL_CHECKS, run = runNode, onResult = () => {} } = {}) {
  const results = [];
  for (const c of checks) {
    if (only && !only.includes(c.id)) continue;
    const base = { id: c.id, what: c.what, level: 'MUST' };
    const pick = c.run.find(x => fs.existsSync(path.join(root, x.script)));
    let r;
    if (!pick) {
      r = c.optional
        ? { ...base, level: 'INFO', status: 'INFO', duration_ms: 0, exitCode: null, detail: `not-present: ${c.run.map(x => x.script).join(' / ')} is not in this checkout (${c.since} not merged here)`, command: null }
        : { ...base, status: 'FAIL', duration_ms: 0, exitCode: null, detail: `missing: ${c.run[0].script} is not in this checkout`, command: null };
    } else {
      const args = [...(pick.test ? ['--test'] : []), pick.script, ...pick.args];
      const t0 = performance.now();
      const x = await run(args, { cwd: root, timeoutMs });
      const duration_ms = Math.round(performance.now() - t0);
      let ok, detail;
      if (x.timedOut) { ok = false; detail = `timed out after ${timeoutMs} ms`; }
      else if (c.judge) ({ ok, detail } = c.judge(x));
      else { ok = x.exitCode === 0; detail = clip(ok ? lastLine(x.stdout) : (lastLine(x.stderr) || lastLine(x.stdout) || 'no output')); }
      r = { ...base, status: ok ? 'PASS' : 'FAIL', duration_ms, exitCode: x.exitCode, detail, command: `node ${args.join(' ')}` };
      if (!ok) r.tail = `${x.stdout}\n${x.stderr}`.split('\n').filter(l => l.trim()).slice(-12).map(l => clip(l, 240));
    }
    results.push(r);
    onResult(r, results.length);
  }
  return results;
}

/** World 4's program id from the profile in `root` (the constant when the profile is not there). */
export function world4Program(root = REPO_ROOT) {
  try {
    const p = JSON.parse(fs.readFileSync(path.join(root, 'scripts/devnet/devnet-world4-profile.json'), 'utf8')).programId;
    return typeof p === 'string' && p && p !== WORLD3_PROGRAM ? p : WORLD4_PROGRAM;
  } catch { return WORLD4_PROGRAM; }
}

/**
 * The ONLY function that sends anything to a live address: a GET, or a POST of one JSON-RPC read named in
 * MCP_READ_METHODS. Anything else throws before a socket is opened. Redirects are not followed.
 * → {status, type, text, json, headers}
 */
export async function readOnlyRequest(url, { method = 'GET', rpc = null, session = null, fetchImpl = fetch, timeoutMs = 8_000, log = null } = {}) {
  const u = checkLiveUrl(url, 'request');
  if (method === 'GET') { if (rpc !== null) throw new Error('read-only: a GET carries no body'); }
  else if (method === 'POST') { if (!rpc || !MCP_READ_METHODS.includes(rpc.method)) throw new Error(`read-only: POST is for ${MCP_READ_METHODS.join(' / ')} only (${rpc?.method ?? 'no method'} refused)`); }
  else throw new Error(`read-only: ${method} refused`);
  log?.push({ method, path: u.pathname, ...(rpc ? { rpc: rpc.method } : {}) });
  const headers = method === 'GET' ? { accept: 'application/json, text/html;q=0.9, */*;q=0.1' }
    : { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(session ? { 'mcp-session-id': session } : {}) };
  const res = await fetchImpl(u.href, { method, headers, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs),
    ...(method === 'POST' ? { body: JSON.stringify({ jsonrpc: '2.0', id: rpc.id ?? 1, method: rpc.method, params: rpc.params ?? {} }) } : {}) });
  const type = (res.headers.get('content-type') ?? '').toLowerCase();
  const text = (await res.text()).slice(0, 2 * 1024 * 1024);
  let json;
  try {
    // an MCP server may answer a POST as one server-sent event
    json = JSON.parse(type.includes('text/event-stream') ? (text.split('\n').filter(l => l.startsWith('data:')).pop() ?? '').slice(5) : text);
  } catch { json = undefined; }
  return { status: res.status, type, text, json, headers: res.headers };
}

const why = e => clip(e?.name === 'TimeoutError' ? 'no answer in time' : (e?.cause?.code ?? e?.cause?.message ?? e?.message ?? String(e)), 120);

/**
 * The read-only probes of a live World 4 origin and, with `mcpUrl`, of its public MCP endpoint.
 * → {checks: [...], requests: [{method, path, rpc?}]} (every request this run sent, in order)
 */
export async function runLive({ baseUrl = null, mcpUrl = null, expectProgram = WORLD4_PROGRAM, strict = false, timeoutMs = 8_000, fetchImpl = fetch } = {}) {
  const checks = [], requests = [];
  const ask = (url, o = {}) => readOnlyRequest(url, { ...o, fetchImpl, timeoutMs, log: requests });
  const probe = async (id, what, level, fn) => {
    const t0 = performance.now();
    let r;
    try { r = await fn(); } catch (e) { r = { status: 'FAIL', detail: `no answer: ${why(e)}` }; }
    if (r.status === 'WARN' && strict) r = { status: 'FAIL', detail: `${r.detail} (--strict)` };
    checks.push({ id, what, level, status: r.status, duration_ms: Math.round(performance.now() - t0), exitCode: null, detail: r.detail, command: r.command ?? null, ...(r.http !== undefined ? { http: r.http } : {}) });
    return r;
  };
  const notAsked = (id, what, level, reason) => checks.push({ id, what, level, status: 'FAIL', duration_ms: 0, exitCode: null, detail: `not asked: ${reason}`, command: null });

  if (baseUrl) {
    const base = checkLiveUrl(baseUrl, '--live-readonly').href.replace(/\/+$/, '');
    const season = await probe('live.season', 'live: the gateway names World 4', 'MUST', async () => {
      const r = await ask(`${base}/gw/f/season`);
      const command = 'GET /gw/f/season';
      if (r.status !== 200 || !r.json || typeof r.json !== 'object') return { status: 'FAIL', http: r.status, command, detail: `HTTP ${r.status}${r.json?.code ? ` ${clip(r.json.code, 40)}` : ''}: no season answer` };
      const program = r.json.programId ?? r.json.program;
      if (program === WORLD3_PROGRAM) return { status: 'FAIL', http: 200, command, wrongWorld: true, detail: 'this origin serves WORLD 3: stopped, nothing more is asked of it' };
      if (program !== expectProgram) return { status: 'FAIL', http: 200, command, wrongWorld: true, detail: `this origin serves program ${clip(program, 12)}, not World 4's: stopped` };
      if (r.json.cluster !== undefined && r.json.cluster !== 'devnet') return { status: 'FAIL', http: 200, command, wrongWorld: true, detail: `cluster ${clip(r.json.cluster, 20)}, not devnet: stopped` };
      return { status: 'PASS', http: 200, command, detail: `World 4's program, cluster ${r.json.cluster ?? 'not stated'}, season ${clip(r.json.seasonId ?? '?', 12)}` };
    });
    if (season.wrongWorld) {
      notAsked('live.goals', 'live: the judges\' answer is served', 'SHOULD', 'the origin is not World 4 on devnet');
      notAsked('live.page', 'live: the page loads', 'MUST', 'the origin is not World 4 on devnet');
      if (mcpUrl) { notAsked('live.mcp-initialize', 'live MCP: initialize', 'MUST', 'the origin is not World 4 on devnet'); notAsked('live.mcp-tools', 'live MCP: tools/list', 'MUST', 'the origin is not World 4 on devnet'); }
      return { checks, requests };
    }
    await probe('live.goals', 'live: the judges\' answer is served', 'SHOULD', async () => {
      const r = await ask(`${base}/gw/f/goals/state`);
      const command = 'GET /gw/f/goals/state', j = r.json;
      if (r.status === 200 && j?.ok === true && j.kind === 'world-goals') {
        if (j.effects?.money !== 'none' || j.effects?.chain !== 'none') return { status: 'FAIL', http: 200, command, detail: 'the answer does not say "no money, no chain effect"' };
        return { status: 'PASS', http: 200, command, detail: `world-goals answer, season ${clip(j.season?.seasonId ?? '?', 12)}` };
      }
      if (r.status === 200 && j?.ok === false) return { status: 'WARN', http: 200, command, detail: `no judges' answer yet (${clip(j.code ?? 'ok: false', 40)}): checklist §6 is open` };
      if (r.status === 404) return { status: 'WARN', http: 404, command, detail: 'the gateway runs without --world-goals-file: checklist §6 is open' };
      return { status: 'FAIL', http: r.status, command, detail: `HTTP ${r.status}: not a goals answer` };
    });
    await probe('live.page', 'live: the page loads', 'MUST', async () => {
      const r = await ask(`${base}/frontier/frontier/`);
      const command = 'GET /frontier/frontier/';
      if (r.status !== 200) return { status: 'FAIL', http: r.status, command, detail: `HTTP ${r.status}${r.status >= 300 && r.status < 400 ? ' (a redirect is not followed)' : ''}` };
      if (!r.type.includes('text/html') || !/<html[\s>]/i.test(r.text)) return { status: 'FAIL', http: 200, command, detail: `not an HTML page (${clip(r.type || 'no content type', 40)})` };
      return { status: 'PASS', http: 200, command, detail: `HTML, ${r.text.length} bytes` };
    });
  }

  if (mcpUrl) {
    const mcp = checkLiveUrl(mcpUrl, '--mcp-url').href;
    let session = null;
    const init = await probe('live.mcp-initialize', 'live MCP: initialize', 'MUST', async () => {
      const r = await ask(mcp, { method: 'POST', rpc: { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'wylls-v1-launch-preflight', version: '1' } } } });
      const command = 'POST initialize';
      if (r.status === 401 || r.status === 403) return { status: 'FAIL', http: r.status, command, detail: `HTTP ${r.status}: this endpoint wants a key (reads without a key are off)` };
      const res = r.json?.result;
      if (r.status !== 200 || !res || typeof res.protocolVersion !== 'string') return { status: 'FAIL', http: r.status, command, detail: `HTTP ${r.status}: ${r.json?.error ? `JSON-RPC error ${clip(r.json.error.message, 80)}` : 'no initialize result'}` };
      session = r.headers.get('mcp-session-id');
      return { status: 'PASS', http: 200, command, detail: `${clip(res.serverInfo?.name ?? 'server', 40)} ${clip(res.serverInfo?.version ?? '', 20)}, protocol ${clip(res.protocolVersion, 12)}`.replace(/\s+,/, ',') };
    });
    if (init.status !== 'PASS') notAsked('live.mcp-tools', 'live MCP: tools/list', 'MUST', 'initialize did not pass');
    else await probe('live.mcp-tools', 'live MCP: tools/list', 'MUST', async () => {
      const r = await ask(mcp, { method: 'POST', session, rpc: { id: 2, method: 'tools/list', params: {} } });
      const command = 'POST tools/list', tools = r.json?.result?.tools;
      if (r.status !== 200 || !Array.isArray(tools) || tools.length === 0) return { status: 'FAIL', http: r.status, command, detail: `HTTP ${r.status}: no tool list` };
      return { status: 'PASS', http: 200, command, detail: `${tools.length} tools listed; none was called` };
    });
  }
  return { checks, requests };
}

/** The report: verdict GO only when no check FAILed. `subset`: --only was given (not the launch gate). */
export function summarize(checks, { subset = false, live = null, total_ms = 0 } = {}) {
  const counts = { PASS: 0, FAIL: 0, WARN: 0, INFO: 0 };
  for (const c of checks) counts[c.status] = (counts[c.status] ?? 0) + 1;
  const ran = checks.filter(c => c.status === 'PASS' || c.status === 'FAIL').length;
  // nothing ran (every check not-present, or an empty list) is not a GO
  const verdict = counts.FAIL === 0 && ran > 0 ? 'GO' : 'NO-GO';
  return {
    schema: PREFLIGHT_SCHEMA, verdict, complete: !subset, counts, total_ms,
    blockers: checks.filter(c => c.status === 'FAIL').map(c => c.id),
    warnings: checks.filter(c => c.status === 'WARN').map(c => c.id),
    notPresent: checks.filter(c => c.status === 'INFO').map(c => c.id),
    checks: checks.map(({ tail, ...c }) => ({ ...c, ...(tail ? { tail } : {}) })),
    live,
    notReal: ['GO is not permission to launch or to cut over: that stays r0ze\'s decision (checklist §10)',
      'the local checks run against loopback mocks and the repository\'s templates, not against a VPS or the chain',
      ...(live ? ['the live probes read three pages and two MCP methods once; they do not show that a join or an act works'] : [])],
  };
}

const cell = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
export function renderMarkdown(s) {
  const L = [`# v1 launch preflight: ${s.verdict}${s.complete ? '' : ' (subset: not the launch gate)'}`, '',
    `${s.counts.PASS} passed, ${s.counts.FAIL} failed, ${s.counts.WARN} warning(s), ${s.counts.INFO} not present; ${(s.total_ms / 1000).toFixed(1)} s.`, '',
    '| # | Check | Level | Status | ms | Exit | Detail |', '|---|---|---|---|---|---|---|'];
  s.checks.forEach((c, i) => L.push(`| ${i + 1} | \`${c.id}\` ${cell(c.what)} | ${c.level} | ${c.status === 'FAIL' ? '**FAIL**' : c.status} | ${c.duration_ms} | ${c.exitCode ?? '–'} | ${cell(c.detail)} |`));
  if (s.live) L.push('', `Live reads: ${s.live.requests.length} request(s) (${s.live.requests.map(r => `${r.method} ${r.rpc ?? r.path}`).join(', ') || 'none'}); nothing was written.`);
  const failed = s.checks.filter(c => c.status === 'FAIL');
  if (failed.length) {
    L.push('', '## NO-GO: what failed', '');
    for (const c of failed) {
      L.push(`- \`${c.id}\`: ${c.detail}${c.command ? ` (\`${c.command}\`)` : ''}`);
      if (c.tail?.length) L.push('', '  ```', ...c.tail.map(l => `  ${l}`), '  ```');
    }
  }
  if (s.warnings.length) L.push('', `Warnings (not a NO-GO without --strict): ${s.warnings.map(x => `\`${x}\``).join(', ')}.`);
  if (s.notPresent.length) L.push('', `Not in this checkout (INFO): ${s.notPresent.map(x => `\`${x}\``).join(', ')}.`);
  L.push('', ...s.notReal.map(x => `- ${x}`), '');
  return L.join('\n');
}

/** The whole run for parsed options `o` → the report (see `summarize`). */
export async function runPreflight(o, { progress = () => {}, fetchImpl = fetch } = {}) {
  const t0 = performance.now();
  const checks = await runLocal({ root: o.root, only: o.only, timeoutMs: o.timeoutMs, onResult: progress });
  let live = null;
  if (o.liveReadonly || o.mcpUrl) {
    const r = await runLive({ baseUrl: o.liveReadonly, mcpUrl: o.mcpUrl, expectProgram: world4Program(o.root), strict: o.strict, timeoutMs: o.liveTimeoutMs, fetchImpl });
    r.checks.forEach(c => { checks.push(c); progress(c, checks.length); });
    // hosts only: a path or a tunnel's name stays out of a report that may be pasted somewhere
    live = { world: o.liveReadonly ? new URL(o.liveReadonly).host : null, mcp: o.mcpUrl ? new URL(o.mcpUrl).host : null, requests: r.requests };
  }
  return summarize(checks, { subset: o.only !== null, live, total_ms: Math.round(performance.now() - t0) });
}

export async function main(argv = process.argv.slice(2), { out = s => process.stdout.write(`${s}\n`), err = s => process.stderr.write(`${s}\n`), fetchImpl = fetch } = {}) {
  let o;
  try { o = parseArgs(argv); } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    err(`v1-launch-preflight: ${e.message}\n${USAGE}`);
    return EXIT.USAGE;
  }
  if (o.help) { out(USAGE); return EXIT.GO; }
  const s = await runPreflight(o, { fetchImpl, progress: o.json ? () => {} : (c, n) => err(`[${n}] ${c.id}: ${c.status}${c.duration_ms ? ` (${c.duration_ms} ms)` : ''}`) });
  out(o.json ? JSON.stringify(s, null, 2) : renderMarkdown(s));
  return s.verdict === 'GO' ? EXIT.GO : EXIT.NO_GO;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = await main();
