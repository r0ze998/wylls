#!/usr/bin/env node
// rpc-failover-drill: fault injection on a loopback mock RPC cluster, through the gateway's REAL read fallback
// (permutation-gateway/src/frontier/rpc-fallback.mjs readFallbackFetch + readFallbackRpc, fallbackLogger,
// redactRpcUrl, rpcFallbackProblems). p2-w4-load-cutover-harness-1223. KEY-FREE, loopback only, nothing written
// unless --out.
//
//   node scripts/devnet/load/rpc-failover-drill.mjs [--timeout-ms 120] [--out DIR] [--json]
//   exit 0 = every check passed, 1 = a check failed, 2 = bad arguments
//
// For each fault of the primary (429 storm with Retry-After 10, timeout, HTTP 502, a 200 that is not JSON, a reset
// connection) and through both code paths (the web3.js Connection `fetch`, and the devnet-play `rpc(method, params)`):
//   - a read that may fall back is answered by the secondary, at once (never after the primary's Retry-After);
//   - a read that settles a send (PRIMARY_ONLY_READS), simulateTransaction and sendTransaction never reach a
//     fallback: they fail on the primary, once;
//   - a batch holding a send goes to the primary only; a batch of reads falls over.
// Then: a JSON-RPC error is an answer (not retried elsewhere); two dead URLs → the third; all dead → an error that
// names a position, never a URL; the primary is asked first again once it is back; log lines are throttled and carry
// no URL path; the configuration rules of --rpc-fallback.
//
// A busy machine is no fault. The nodes and their caller are this one process, so while the system gives its time to
// others a healthy answer can take longer than --timeout-ms. That time is therefore given to the node that hangs only.
//
// Genesis: `genesisGate(urls)` asks EVERY configured URL for its genesis hash and refuses the set unless each one
// answers devnet's (mainnet-beta and testnet are named; an URL that cannot be read is refused too). The drill also
// shows what happens without it: see `findings` in the report (the gateway itself checks host NAMES only).
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { rpcFallback as realFallback } from './gateway-code.mjs';
import { closeClients, createChain, createLeakScanner, createRpcNode, DEVNET_GENESIS, encodeTx, MAINNET_GENESIS, percentiles, rpcCall, TESTNET_GENESIS } from './mock-world.mjs';

export const DRILL_SCHEMA = 'wylls-w4-rpc-failover-drill-v1';
export const FAULTS = Object.freeze(['429', 'timeout', '502', 'not-json', 'reset']);
const READS = Object.freeze(['getAccountInfo', 'getMultipleAccounts', 'getProgramAccounts', 'getSlot', 'getMinimumBalanceForRentExemption']);
/** Any other node may take its time (what production gives a read: rpc-fallback.mjs RPC_FALLBACK_TIMEOUT_MS). */
const PATIENT_MS = 20_000;
const CLUSTER_OF = Object.freeze({ [DEVNET_GENESIS]: 'devnet', [MAINNET_GENESIS]: 'mainnet-beta', [TESTNET_GENESIS]: 'testnet' });

/**
 * Ask every URL for its genesis hash (each one directly, never through the fallback) → `{ok, urls: [{at, cluster,
 * ok, why}]}`. `ok` only when EVERY URL answered devnet's hash. A URL is named by position (`rpc #2`), never printed.
 */
export async function genesisGate(urls, { call = rpcCall({ timeoutMs: 5_000 }), expect = DEVNET_GENESIS } = {}) {
  const out = await Promise.all(urls.map(async (url, i) => {
    const at = `rpc #${i + 1}`;
    let a;
    try { a = await call(url, 'getGenesisHash', []); } catch (e) { return { at, cluster: 'unknown', ok: false, why: `${at}: no genesis hash (${e.message}); not verified, so refused` }; }
    const g = a?.result;
    if (typeof g !== 'string') return { at, cluster: 'unknown', ok: false, why: `${at}: no genesis hash in the answer; not verified, so refused` };
    if (g === expect) return { at, cluster: CLUSTER_OF[g] ?? 'expected', ok: true, why: `${at}: ${CLUSTER_OF[g] ?? 'the expected cluster'}` };
    return { at, cluster: CLUSTER_OF[g] ?? 'another cluster', ok: false, why: `${at}: serves ${CLUSTER_OF[g] ?? 'another cluster'} (genesis ${g.slice(0, 8)}…), not devnet: refused` };
  }));
  return { ok: out.length > 0 && out.every(x => x.ok), urls: out };
}

export function parseArgs(argv) {
  const o = { timeoutMs: 120, out: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = () => { if (i + 1 >= argv.length) throw new Error(`${k} needs a value`); return argv[++i]; };
    if (k === '--timeout-ms') o.timeoutMs = Number(v());
    else if (k === '--out') o.out = v();
    else if (k === '--json') o.json = true;
    else throw new Error(`unknown argument ${k}`);
  }
  if (!(Number.isInteger(o.timeoutMs) && o.timeoutMs >= 50 && o.timeoutMs <= 20_000)) throw new Error('--timeout-ms must be 50-20000');
  return o;
}

/**
 * Is a read answered at once? `ms`: the times of each code path. → what check() takes, with `ok`.
 * A single slow read is this machine; half of ONE path's are a path that waits for something (of both together, the other path would hide it).
 */
export function cutOver(ms, { fault, timeoutMs }) {
  const given = fault === 'timeout' ? timeoutMs * 3 : 0, bound = 1_000 + given, most = 9_000 + given, p = Object.entries(ms).map(([path, list]) => [path, percentiles(list)]);
  return { ok: p.every(([, x]) => x.p50 < bound && x.max < most), expected: `each path: p50 < ${bound} ms, max < ${most} ms`, actual: p.map(([path, x]) => `${path} ${x.p50} ms p50, ${x.max} ms max`).join('; ') };
}

/** `fallback`: the gateway's module (a test hands in a broken one, to see that the drill notices). */
export async function runDrill({ timeoutMs = 120, fallback: rpcFallback = realFallback } = {}) {
  const chain = createChain();
  const mk = (name, genesis = DEVNET_GENESIS) => createRpcNode({ name, chain, genesis, secretPath: `/v2/CANARY-rpc-key-${name}-4d1e8a05` });
  const [primary, second, third, mainnet, testnet] = await Promise.all([mk('primary'), mk('fallback1'), mk('fallback2'), mk('mainnet', MAINNET_GENESIS), mk('testnet', TESTNET_GENESIS)]);
  const nodes = [primary, second, third, mainnet, testnet];
  const urls = [primary.url, second.url, third.url];
  const leak = createLeakScanner(nodes.map(x => ({ name: `rpc URL path (${x.name})`, value: new URL(x.url).pathname })));
  const checks = [], findings = [], scenarios = [], cutoverMs = {};
  const check = (id, ok, detail = {}) => checks.push({ id, ok: !!ok, ...detail });
  const eq = (id, actual, expected, note) => check(id, actual === expected, { expected, actual, ...(note ? { note } : {}) });
  const logs = [];
  let logNow = 0;
  const events = [];
  const say = rpcFallback.fallbackLogger(l => logs.push(l), { now: () => logNow });
  const onFallback = e => { events.push(e); say(e); };
  // the node that hangs is given up on `timeoutMs` after it HAS the request: what reached it is counted below
  const hangs = url => url === primary.url && primary.fault.mode === 'timeout';
  const givenUp = method => { const c = new AbortController(), end = () => c.abort(); primary.hangsOn(method).then(() => setTimeout(end, timeoutMs)); setTimeout(end, PATIENT_MS).unref(); return c.signal; };
  const patience = (url, method) => (hangs(url) ? givenUp(method) : AbortSignal.timeout(PATIENT_MS));
  const call = rpcCall({ signal: patience });
  const rpc = rpcFallback.readFallbackRpc({ urls, call, onFallback });
  // (a read that may fall back is given up on by the code under test: its own timer, `timeoutMs`. One that is used up before the node is even asked is a fault of that code, not of this machine: it stays)
  const viaFetch = rpcFallback.readFallbackFetch({ urls, timeoutMs, onFallback, fetch: (url, init) => fetch(url, hangs(url) || init?.signal?.aborted ? init : { ...init, signal: AbortSignal.timeout(PATIENT_MS) }) });
  let id = 0;
  const post = async (body, signal) => {
    const r = await viaFetch(urls[0], { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), ...(signal ? { signal } : {}) });
    const text = await r.text();
    leak.scan('an RPC answer passed to the caller', text);
    let json = null; try { json = JSON.parse(text); } catch { /* a failure passed back as it is */ }
    return { status: r.status, json };
  };
  const one = (method, params = []) => ({ jsonrpc: '2.0', id: ++id, method, params });
  const snap = () => nodes.map(x => ({ ...x.stats.calls, _sends: x.stats.sends.length, _sims: x.stats.simulations }));
  const delta = (a, b, i, k) => (b[i][k] ?? 0) - (a[i][k] ?? 0);
  const tx = encodeTx({ kind: 'act', wallet: 'SIMDRILLWALLET' });
  // "failed" = the caller got no JSON-RPC result: a throw, a non-200, a body that is not JSON, or a JSON-RPC error
  const hasResult = j => (Array.isArray(j) ? j.length > 0 && j.every(x => x?.result !== undefined) : j?.result !== undefined);
  const failed = async f => { try { const r = await f(); return !(r.status === 200 && hasResult(r.json)); } catch (e) { leak.scan('an error message', String(e?.message)); return true; } };
  const viaRpc = (m, params) => async () => ({ status: 200, json: await rpc(m, params) });
  const primaryOnly = [...rpcFallback.PRIMARY_ONLY_READS];

  try {
    // ---- the gate, and the baseline ---------------------------------------------------------------------------------
    const gate = await genesisGate(urls, { call });
    eq('genesis.all-devnet-urls-pass', gate.ok, true);
    const base = snap();
    for (const m of READS) await rpc(m, m === 'getMultipleAccounts' ? [[]] : ['X']);
    const b1 = snap();
    eq('baseline.reads-stay-on-the-primary', [READS.reduce((n, m) => n + delta(base, b1, 0, m), 0), READS.reduce((n, m) => n + delta(base, b1, 1, m), 0), events.length].join(), `${READS.length},0,0`);

    // ---- each fault of the primary, both code paths -----------------------------------------------------------------
    for (const fault of FAULTS) {
      primary.setFault(fault);
      const s0 = snap(), e0 = events.length, ms = { rpc: [], fetch: [] };
      let served = 0;
      for (const m of READS) {
        const t = performance.now();
        const a = await rpc(m, m === 'getMultipleAccounts' ? [[]] : ['X']);
        ms.rpc.push(performance.now() - t);
        if (a?.result !== undefined && !a.error) served++;
        const t2 = performance.now();
        const r = await post(one(m, m === 'getMultipleAccounts' ? [[]] : ['X']));
        ms.fetch.push(performance.now() - t2);
        if (r.status === 200 && r.json?.result !== undefined) served++;
      }
      const who = await rpc('getAccountInfo', ['X']);
      const s1 = snap();
      eq(`${fault}.reads-answered-by-the-secondary`, [served, who?.result?.value?.data?.[0], READS.reduce((n, m) => n + delta(s0, s1, 1, m), 0)].join(), [READS.length * 2, 'fallback1', READS.length * 2 + 1].join());
      eq(`${fault}.every-switch-is-reported-by-position`, events.slice(e0).every(e => e.from === 1 && e.to === 2 && typeof e.reason === 'string' && !/127\.0\.0\.1|CANARY/.test(e.reason)), true, `${events.length - e0} switches, reasons ${[...new Set(events.slice(e0).map(e => e.reason))].join(' / ')}`);
      const p = percentiles(Object.values(ms).flat()), { ok, ...said } = cutOver(ms, { fault, timeoutMs });
      cutoverMs[fault] = p;
      check(`${fault}.cut-over-is-immediate`, ok, { ...said, note: fault === '429' ? 'the primary said Retry-After 10 s; a read does not wait for it' : fault === 'timeout' ? `the read gives the primary ${timeoutMs} ms here (20 s in production: RPC_FALLBACK_TIMEOUT_MS)` : undefined });
      // the reads that settle a send, a simulation and a send: the primary only, once, and they FAIL rather than fall over
      const s2 = snap();
      const subset = fault === 'timeout' ? primaryOnly.slice(0, 2) : primaryOnly;
      let stayed = 0;
      for (const m of subset) {
        if (await failed(viaRpc(m, [[]]))) stayed++;
        if (await failed(() => post(one(m, [[]]), patience(urls[0], m)))) stayed++;
      }
      let sendsFailed = 0;
      for (const m of ['simulateTransaction', 'sendTransaction']) {
        if (await failed(viaRpc(m, [tx]))) sendsFailed++;
        if (await failed(() => post(one(m, [tx]), patience(urls[0], m)))) sendsFailed++;
      }
      const batchWithSend = await failed(() => post([one('getSlot'), one('sendTransaction', [tx])], patience(urls[0], 'sendTransaction')));
      const batchOfReads = await post([one('getSlot'), one('getAccountInfo', ['X'])]);
      const s3 = snap();
      const onFallbacks = k => [1, 2, 3, 4].reduce((n, i) => n + delta(s2, s3, i, k), 0);
      eq(`${fault}.settling-reads-fail-on-the-primary-and-never-fall-over`, [stayed, subset.reduce((n, m) => n + onFallbacks(m), 0)].join(), [subset.length * 2, 0].join(), `${subset.length} of PRIMARY_ONLY_READS × 2 paths`);
      eq(`${fault}.sends-and-simulations-never-reach-a-fallback`, [sendsFailed, batchWithSend, onFallbacks('sendTransaction'), onFallbacks('simulateTransaction'), onFallbacks('_sends'), onFallbacks('_sims')].join(), '4,true,0,0,0,0');
      eq(`${fault}.each-send-reached-the-primary-exactly-once`, [delta(s2, s3, 0, 'sendTransaction'), delta(s2, s3, 0, 'simulateTransaction'), delta(s2, s3, 0, '_sends')].join(), '3,2,0', 'two single sends + one in a batch, two simulations; none executed (the primary was failing)');
      eq(`${fault}.a-batch-of-reads-falls-over`, [batchOfReads.status, Array.isArray(batchOfReads.json) && batchOfReads.json.length].join(), '200,2');
      scenarios.push({ fault, switches: events.length - e0, cutoverMs: p });
      primary.setFault('ok');
      const s4 = snap();
      const back = await rpc('getAccountInfo', ['X']);
      eq(`${fault}.the-primary-is-asked-first-again-once-it-is-back`, [back?.result?.value?.data?.[0], delta(s4, snap(), 1, 'getAccountInfo')].join(), 'primary,0');
    }

    // ---- a JSON-RPC error is an answer -------------------------------------------------------------------------------
    primary.setFault('rpc-error');
    const r0 = snap();
    const a1 = await rpc('getAccountInfo', ['X']), a2 = await post(one('getAccountInfo', ['X']));
    eq('rpc-error.is-an-answer-not-retried-elsewhere', [a1?.error?.code, a2.json?.error?.code, delta(r0, snap(), 1, 'getAccountInfo')].join(), '-32005,-32005,0');
    primary.setFault('ok');

    // ---- two dead, then all dead ------------------------------------------------------------------------------------
    primary.setFault('502'); second.setFault('429');
    const d = await rpc('getAccountInfo', ['X']), d2 = await post(one('getAccountInfo', ['X']));
    eq('double-fault.the-third-url-answers', [d?.result?.value?.data?.[0], d2.json?.result?.value?.data?.[0]].join(), 'fallback2,fallback2');
    third.setFault('reset');
    let m1 = null, m2 = null;
    try { await rpc('getAccountInfo', ['X']); } catch (e) { m1 = e.message; }
    try { await post(one('getAccountInfo', ['X'])); } catch (e) { m2 = e.message; }
    eq('all-down.the-error-names-a-position-never-a-url', [m1, m2].join(' | '), 'rpc unreachable | rpc #3: unreachable');
    for (const x of [primary, second, third]) x.setFault('ok');

    // ---- genesis -----------------------------------------------------------------------------------------------------
    for (const [name, node, cluster] of [['mainnet', mainnet, 'mainnet-beta'], ['testnet', testnet, 'testnet']]) {
      const g = await genesisGate([primary.url, node.url], { call });
      eq(`genesis.a-${name}-fallback-is-refused`, [g.ok, g.urls[1].cluster, g.urls[1].at].join(), `false,${cluster},rpc #2`);
      const g2 = await genesisGate([node.url, second.url], { call });
      eq(`genesis.a-${name}-primary-is-refused`, [g2.ok, g2.urls[0].cluster].join(), `false,${cluster}`);
      for (const u of [...g.urls, ...g2.urls]) leak.scan('a genesis gate line', u.why);
    }
    second.setFault('reset');
    const gu = await genesisGate([primary.url, second.url], { call });
    eq('genesis.an-unreadable-url-is-refused-not-assumed', [gu.ok, gu.urls[1].cluster].join(), 'false,unknown');
    second.setFault('ok');
    // what the fallback does WITHOUT a gate: a URL that passes the gateway's host-name rules but serves another cluster
    primary.setFault('429');
    // (built the way the gateway builds it for --cluster devnet: with the URL list's health object and its expected
    //  genesis when rpc-fallback.mjs has one, so this finding closes itself the day the gateway gains the check)
    const pair = [primary.url, mainnet.url];
    const guard = typeof rpcFallback.createRpcHealth === 'function' && typeof rpcFallback.expectedGenesisOf === 'function'
      ? { health: rpcFallback.createRpcHealth({ urls: pair, expectGenesis: rpcFallback.expectedGenesisOf('devnet') }) } : {};
    const ungated = rpcFallback.readFallbackRpc({ urls: pair, call, ...guard });
    let wrong = null; try { wrong = await ungated('getAccountInfo', ['X']); } catch { /* refused: no answer from the other cluster */ }
    primary.setFault('ok');
    const served = wrong?.result?.value?.data?.[0] === 'mainnet';
    findings.push({ id: 'F-1', gap: served, text: served
      ? 'rpc-fallback.mjs has no genesis check: with the primary failing, a read was answered by a fallback that serves mainnet-beta\'s genesis. The gateway refuses mainnet / testnet by HOST NAME only (devnetPlayConfigProblems HARD_REFUSED_HOSTS); a provider URL without "mainnet" in its host passes. Reads only (a send never reaches a fallback), so no money moves, but a page could be shown another cluster\'s accounts. health.mjs, preflight-checks.mjs and readonly-guard.mjs do check the hash. Until the gateway does, run genesisGate (this file; vps-cutover-dryrun.mjs runs it) on every URL of rpc.env before a start.'
      : 'closed: with the primary failing, the gateway\'s fallback (built as for --cluster devnet) did not answer a read from a URL that serves mainnet-beta\'s genesis. genesisGate stays useful as a check before a start.' });
    eq('genesis.finding-F-1-recorded', findings.length, 1);

    // ---- logs and configuration --------------------------------------------------------------------------------------
    eq('logs.one-line-per-minute-not-one-per-switch', [logs.length, events.length > 20].join(), '1,true', `${events.length} switches → ${logs.length} line`);
    logNow = 61_000; onFallback({ from: 1, to: 2, reason: 'HTTP 429', method: 'getSlot' });
    eq('logs.the-next-line-counts-what-it-skipped', /rpc fallback: getSlot read from rpc #2 \(rpc #1: HTTP 429\); \d+ more since the last line/.test(logs[1] ?? ''), true);
    for (const l of logs) leak.scan('a fallback log line', l);
    eq('logs.redactRpcUrl-hides-the-path', rpcFallback.redactRpcUrl(primary.url), `http://127.0.0.1:${primary.port}/…`);
    const P = cfg => rpcFallback.rpcFallbackProblems(cfg);
    const bad = [P({ rpc: urls[0], rpcFallback: [urls[0]] }), P({ rpc: urls[0], rpcFallback: [urls[1], urls[1]] }), P({ rpc: urls[0], rpcFallback: ['https://user:pw@example.invalid/x'] }),
      P({ rpc: urls[0], rpcFallback: ['ftp://example.invalid/x'] }), P({ rpc: urls[0], rpcFallback: ['a', 'b', 'c', 'd', 'e'].map(x => `https://${x}.example.invalid/`) }), P({ rpc: urls[0], rpcFallback: ['not a url'] })];
    for (const list of bad) for (const l of list) leak.scan('a configuration problem line', l);
    eq('config.bad-fallback-lists-are-refused', bad.every(l => l.length >= 1), true, 'the same URL as --rpc, a repeated URL, credentials, not http(s), more than 4, not a URL');
    eq('config.a-good-list-passes', P({ rpc: urls[0], rpcFallback: [urls[1], urls[2]] }).length, 0);
    eq('zero-url-leaks', leak.hits.length, 0, `${leak.summary().textsScanned} texts scanned for ${nodes.length} planted URL paths`);
  } finally {
    await Promise.all(nodes.map(x => x.close()));
    closeClients();
  }
  return { schema: DRILL_SCHEMA, verdict: checks.every(c => c.ok) ? 'PASS' : 'FAIL', timeoutMs, faults: [...FAULTS], scenarios, cutoverMs, findings, leaks: leak.summary(), checks,
    primaryOnlyReads: primaryOnly, productionTimeoutMs: rpcFallback.RPC_FALLBACK_TIMEOUT_MS,
    notReal: ['the RPC nodes are Node.js mocks on loopback; a real provider\'s 429 body, latency and history depth are not exercised',
      'the web3.js Connection itself is not loaded (no node_modules in the key-free job): its fetch is called the way web3.js calls it (POST, JSON body), without web3.js\'s own 429 retry loop',
      'the herald\'s and the keeper\'s fallback is Rust (fclient): not exercised here'] };
}

export function renderMarkdown(s) {
  const L = [`# World 4 RPC failover drill (mock, loopback) — ${s.verdict}`, '', `${s.checks.filter(c => c.ok).length}/${s.checks.length} checks passed. Read timeout in this run ${s.timeoutMs} ms (production ${s.productionTimeoutMs} ms).`, '',
    '| Fault of the primary | Switches | Cut-over p50 ms | max ms |', '|---|---:|---:|---:|'];
  for (const x of s.scenarios) L.push(`| ${x.fault} | ${x.switches} | ${x.cutoverMs.p50} | ${x.cutoverMs.max} |`);
  L.push('', 'Findings:', ...s.findings.map(f => `- **${f.id}**${f.gap ? ' (gap)' : ''}: ${f.text}`), '', '| Check | Result | Expected | Actual |', '|---|---|---|---|');
  for (const c of s.checks) L.push(`| ${c.id}${c.note ? ` (${c.note})` : ''} | ${c.ok ? 'ok' : '**FAIL**'} | ${c.expected ?? ''} | ${c.actual ?? ''} |`);
  L.push('', 'Not real in this run:', ...s.notReal.map(x => `- ${x}`), '');
  return L.join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`rpc-failover-drill: ${e.message}`); process.exit(2); }
  const s = await runDrill(o);
  if (o.out) {
    fs.mkdirSync(o.out, { recursive: true });
    fs.writeFileSync(path.join(o.out, 'rpc-failover-drill.json'), `${JSON.stringify(s, null, 2)}\n`);
    fs.writeFileSync(path.join(o.out, 'rpc-failover-drill.md'), renderMarkdown(s));
  }
  console.log(o.json ? JSON.stringify(s, null, 2) : renderMarkdown(s));
  process.exit(s.verdict === 'PASS' ? 0 : 1);
}
