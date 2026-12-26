// mock-world: a loopback-only stand-in for the World 4 service set (p2-w4-load-cutover-harness-1223).
//
//   mock RPC cluster   N JSON-RPC nodes on 127.0.0.1, each with a fault switch (429 storm, timeout, 502, not JSON,
//                      reset, JSON-RPC error) and its own genesis hash; a node keeps the "chain": which wallet is a
//                      Citizen, which has a village, and every sendTransaction it was given
//   mock gateway       the public listener's request path of permutation-gateway/src/frontier/app.mjs, written around
//                      the gateway's REAL RateLimiter, addressBucket, clientIp, JoinSponsorBook, errorResponse
//                      (gateway-code.mjs) and REAL readFallbackRpc / fallbackLogger / redactRpcUrl (rpc-fallback.mjs)
//   mock herald        /h/season, /h/status and the /gw/* reverse proxy that names the client to the gateway
//
// What is NOT real here, on purpose (said again in every report): no transaction, no signature and no key exist. A
// "transaction" is a JSON note (`{sim, kind, wallet, …}`); the wallet-signature check, the replay barrier, the drain
// guard and the per-citizen game-day quota of routes/relay.mjs are therefore not exercised. The herald is the Rust
// frontier-herald in production: its own read limit (#811) is not exercised either.
//
// Ports: 0 (ephemeral) or 41860–41869 only; anything else is refused before a socket is opened (41920–41989 belong to
// r0ze's local world).
import http from 'node:http';
import { performance } from 'node:perf_hooks';
import { rpcFallback } from './gateway-code.mjs';

export const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
export const MAINNET_GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
export const TESTNET_GENESIS = '4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY';
export const PORT_RANGE = Object.freeze([41860, 41869]);
/** The fee-paid act's worst case: two signatures (permutation-server/web/frontier/fsponsored-act.mjs SPONSORED_ACT_FEE). */
export const SIM_ACT_FEE = 10_000;

/** 0 or a port in 41860–41869; throws for anything else. */
export function allowedPort(p) {
  const n = Number(p);
  if (n === 0) return 0;
  if (!Number.isInteger(n) || n < PORT_RANGE[0] || n > PORT_RANGE[1]) throw new Error(`port ${p} refused: this harness binds 0 (ephemeral) or ${PORT_RANGE[0]}-${PORT_RANGE[1]} on 127.0.0.1 only`);
  return n;
}

const listen = (server, port) => new Promise((resolve, reject) => {
  server.keepAliveTimeout = 0; // (else Node ends an idle connection after some seconds. A run on a busy machine takes that long, and a request sent into it at that moment is lost)
  server.once('error', reject);
  server.listen(allowedPort(port), '127.0.0.1', () => { server.off('error', reject); resolve(server.address().port); });
});
const close = server => new Promise(resolve => { server.closeAllConnections?.(); server.close(() => resolve()); });
const readBody = (req, limit = 65_536) => new Promise((resolve, reject) => {
  const chunks = []; let size = 0;
  req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  req.on('error', reject);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

// One keep-alive pool for every request the harness and its mocks make. A burst of several hundred NEW connections at
// once overflows the loopback accept queue (macOS: 128) and shows up as ECONNRESET in the load generator itself, which
// is the generator's fault, not the gateway's: so connections are pooled (64 per origin) and requests queue on them.
const pool = new http.Agent({ keepAlive: true, maxSockets: 64 });
/** Close the pooled client connections (call once, after the servers are closed). */
export const closeClients = () => pool.destroy();

/**
 * One HTTP request over the pool → `{status, headers, text}`; rejects on transport (`e.timeout` on a timeout).
 * Never sent twice: a reset may mean "processed, answer lost" (the unanswered-send case below depends on that).
 * `signal`: gives up in place of `timeoutMs`.
 */
export function httpText(url, { method = 'GET', headers = {}, body, timeoutMs = 20_000, signal = AbortSignal.timeout(timeoutMs) } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, agent: pool, signal, headers: { ...headers, ...(body !== undefined ? { 'Content-Length': Buffer.byteLength(body) } : {}) } }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', e => reject(Object.assign(e, { timeout: signal.aborted })));
    });
    req.on('error', e => reject(Object.assign(e, { timeout: signal.aborted })));
    req.end(body);
  });
}

/**
 * A clock the harness owns: `now()` = start + jumps + real elapsed × scale. scale 0 (the default) freezes it, so a
 * token bucket refills only when the harness says so and every count below is exact.
 */
export function createClock({ startMs = Date.UTC(2026, 11, 23, 3, 0, 0), scale = 0 } = {}) {
  let base = startMs, t0 = performance.now(), s = scale;
  const fold = () => { const t = performance.now(); base += (t - t0) * s; t0 = t; };
  return {
    now: () => Math.floor(base + (performance.now() - t0) * s),
    jump(ms) { if (!(ms >= 0)) throw new Error('the clock only goes forward'); base += ms; },
    setScale(v) { fold(); s = v; },
    get scale() { return s; },
  };
}

/** A deterministic PRNG (mulberry32): the same seed gives the same plan and the same jitter. */
export function prng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Finds planted values (canaries) in anything a client or a log reader could see. Never prints a canary itself. */
export function createLeakScanner(canaries) {
  const list = canaries.filter(c => c.value && String(c.value).length >= 6);
  const hits = [];
  let scanned = 0, bytes = 0;
  return {
    scan(where, text) {
      const s = typeof text === 'string' ? text : JSON.stringify(text);
      scanned++; bytes += s.length;
      for (const c of list) if (s.includes(c.value)) hits.push({ where, canary: c.name });
    },
    get hits() { return hits; },
    summary: () => ({ canaries: list.map(c => c.name), textsScanned: scanned, bytesScanned: bytes, leaks: hits.length, where: [...new Set(hits.map(h => `${h.canary} in ${h.where}`))].slice(0, 20) }),
  };
}

export const encodeTx = note => Buffer.from(JSON.stringify({ sim: true, ...note }), 'utf8').toString('base64');
const decodeTx = s => { try { const v = JSON.parse(Buffer.from(String(s), 'base64').toString('utf8')); return v?.sim === true ? v : null; } catch { return null; } };

/**
 * One JSON-RPC node. `fault.mode`: 'ok' | '429' | 'timeout' | '502' | 'not-json' | 'reset' | 'rpc-error';
 * `fault.only` (a Set of methods) limits it. `secretPath`: the path a caller must use (a provider key lives in a URL's
 * path), else 401. `chain` may be shared by nodes of one cluster. `latency()` → ms before an answer.
 */
export async function createRpcNode({ name, genesis = DEVNET_GENESIS, secretPath = '/', port = 0, chain = createChain(), latency = () => 0, retryAfter = 10 } = {}) {
  const fault = { mode: 'ok', only: null };
  const stats = { calls: {}, http: {}, sends: [], simulations: 0, faulted: 0 };
  const held = new Set(), waiting = [];
  let slot = 1000;
  const answer = (method, params) => {
    switch (method) {
      case 'getGenesisHash': return { result: genesis };
      case 'getVersion': return { result: { 'solana-core': 'mock' } };
      case 'getHealth': return { result: 'ok' };
      case 'getSlot': return { result: ++slot };
      case 'getBlockHeight': return { result: slot - 50 };
      case 'getLatestBlockhash': return { result: { context: { slot }, value: { blockhash: `SIMBLOCKHASH${slot}`, lastValidBlockHeight: slot + 100 } } };
      case 'getBalance': return { result: { context: { slot }, value: 5_000_000_000 } };
      case 'getMinimumBalanceForRentExemption': return { result: (128 + Number(params?.[0] ?? 0)) * 5080 };
      case 'getAccountInfo': return { result: { context: { slot }, value: { lamports: 1, owner: 'SIMOWNER', data: [name, 'utf8'], executable: false } } };
      case 'getMultipleAccounts': return { result: { context: { slot }, value: (params?.[0] ?? []).map(() => null) } };
      case 'getProgramAccounts': return { result: [] };
      case 'getSignatureStatuses': return { result: { context: { slot }, value: (params?.[0] ?? []).map(s => (chain.landed.has(s) ? { slot, confirmationStatus: 'confirmed', err: null } : null)) } };
      case 'simulateTransaction': { stats.simulations++; const tx = decodeTx(params?.[0]); return { result: { context: { slot }, value: { err: tx ? chain.check(tx) : 'BadTransaction', logs: [] } } }; }
      case 'sendTransaction': {
        const tx = decodeTx(params?.[0]);
        if (!tx) return { error: { code: -32602, message: 'not a harness transaction' } };
        const signature = `SIMSIG${String(chain.landed.size + 1).padStart(6, '0')}${name}`;
        stats.sends.push({ kind: tx.kind, wallet: tx.wallet, signature, node: name });
        chain.apply(tx, signature);
        return { result: signature, ambiguous: tx.ambiguous === true };
      }
      default: return { error: { code: -32601, message: 'Method not found' } };
    }
  };
  const server = http.createServer(async (req, res) => {
    const count = s => { stats.http[s] = (stats.http[s] ?? 0) + 1; };
    let body;
    try { body = JSON.parse(await readBody(req)); } catch { count(400); res.writeHead(400).end('bad request'); return; }
    const list = Array.isArray(body) ? body : [body];
    for (const c of list) stats.calls[c?.method] = (stats.calls[c?.method] ?? 0) + 1;
    if (req.url !== secretPath) { count(401); res.writeHead(401, { 'Content-Type': 'application/json' }).end('{"error":"unauthorized"}'); return; }
    const hit = fault.mode !== 'ok' && (!fault.only || list.some(c => fault.only.has(c?.method)));
    if (hit) {
      stats.faulted++;
      if (fault.mode === '429') { count(429); res.writeHead(429, { 'Retry-After': String(retryAfter), 'Content-Type': 'application/json' }).end('{"jsonrpc":"2.0","error":{"code":429,"message":"Too many requests"}}'); return; }
      if (fault.mode === '502') { count(502); res.writeHead(502, { 'Content-Type': 'text/html' }).end('<html><body>502 Bad Gateway</body></html>'); return; }
      if (fault.mode === 'not-json') { count(200); res.writeHead(200, { 'Content-Type': 'text/html' }).end('<html><body>maintenance</body></html>'); return; }
      if (fault.mode === 'reset') { count('reset'); req.socket.destroy(); return; }
      if (fault.mode === 'timeout') { count('timeout'); held.add(res); res.on('close', () => held.delete(res)); for (const w of waiting.filter(w => list.some(c => c?.method === w.method))) { waiting.splice(waiting.indexOf(w), 1); w.tell(); } return; }
      if (fault.mode === 'rpc-error') { count(200); res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: list[0]?.id ?? null, error: { code: -32005, message: 'Node is behind' } })); return; }
    }
    const ms = latency();
    if (ms > 0) await sleep(ms);
    const out = list.map(c => { const a = answer(c?.method, c?.params); return { a, json: { jsonrpc: '2.0', id: c?.id ?? null, ...(a.error ? { error: a.error } : { result: a.result }) } }; });
    // an "ambiguous" send landed, but its answer never reaches the caller
    if (out.some(o => o.a.ambiguous)) { count('landed-no-answer'); req.socket.destroy(); return; }
    count(200);
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(Array.isArray(body) ? out.map(o => o.json) : out[0].json));
  });
  const at = await listen(server, port);
  return {
    name, genesis, port: at, url: `http://127.0.0.1:${at}${secretPath}`, fault, stats, chain,
    setFault(mode, only = null) { fault.mode = mode; fault.only = only ? new Set(only) : null; if (mode !== 'timeout') for (const r of held) r.destroy(); },
    /** Resolves once this node HAS the next request for `method` and lets it hang (fault 'timeout'). */
    hangsOn: method => new Promise(tell => waiting.push({ method, tell })),
    async close() { for (const r of held) r.destroy(); await close(server); },
  };
}

/** The shared "chain" of a mock cluster: who is a Citizen, who has a village, what landed. */
export function createChain() {
  const citizens = new Set(), villages = new Set(), landed = new Map();
  return {
    citizens, villages, landed,
    /** null when the transaction would succeed, else an error name (as a simulation's `err`). */
    check(tx) {
      if (tx.simFail) return 'SimulatedRefusal';
      if (tx.kind === 'join') return citizens.has(tx.wallet) ? 'AlreadyCitizen' : null;
      if (tx.kind === 'village') return !citizens.has(tx.wallet) ? 'NotCitizen' : villages.has(tx.wallet) ? 'HasHolding' : null;
      if (tx.kind === 'act') return citizens.has(tx.wallet) ? null : 'NotCitizen';
      return 'UnknownKind';
    },
    apply(tx, signature) {
      landed.set(signature, tx);
      if (this.check(tx)) return;
      if (tx.kind === 'join') citizens.add(tx.wallet);
      if (tx.kind === 'village') villages.add(tx.wallet);
    },
  };
}

/** primary + `fallbacks` nodes sharing one chain; each URL carries its own planted path (a provider-key canary). */
export async function createRpcCluster({ fallbacks = 1, canary = n => `/v2/CANARY-rpc-key-${n}-9f3b7c21`, latency, ports = [] } = {}) {
  const chain = createChain();
  const names = ['primary', ...Array.from({ length: fallbacks }, (_, i) => `fallback${i + 1}`)];
  const nodes = [];
  for (const [i, name] of names.entries()) nodes.push(await createRpcNode({ name, chain, secretPath: canary(name), latency, port: ports[i] ?? 0 }));
  return { chain, nodes, primary: nodes[0], urls: nodes.map(n => n.url), close: () => Promise.all(nodes.map(n => n.close())) };
}

/**
 * JSON-RPC over fetch, as devnet-play's fetchRpc reads it: it THROWS on transport (no answer, timeout, non-200, not
 * JSON) and returns the JSON-RPC answer (`{result}` or `{error}`) otherwise. No URL ever enters an error message.
 * `signal(url, method)`: when to give up, in place of `timeoutMs`.
 */
export function rpcCall({ timeoutMs = 10_000, signal } = {}) {
  let id = 0;
  return async (url, method, params = []) => {
    let r;
    try { r = await httpText(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }), timeoutMs, signal: signal?.(url, method) }); } catch (e) {
      throw Object.assign(new Error(e?.timeout ? 'rpc timeout' : 'rpc unreachable'), { transport: true });
    }
    if (r.status !== 200) throw Object.assign(new Error(`rpc HTTP ${r.status}`), { transport: true, status: r.status, retryAfter: r.headers['retry-after'] ?? null });
    try { return JSON.parse(r.text); } catch { throw Object.assign(new Error('rpc answer is not JSON'), { transport: true }); }
  };
}

/**
 * The mock gateway (public listener only). `gw`: loadGatewayCode(); `limits`: gw.sponsorJoinLimits(cfg);
 * `routeLimits`: publicRouteLimits(); `store`: `{state, save()}`. `secrets`: values the gateway holds and must never
 * show (they are only held: nothing here uses them).
 */
export async function createMockGateway({ gw, limits, routeLimits, clock, rpcUrls, store, world, secrets = {}, port = 0, rpcTimeoutMs = 10_000, log = () => {} }) {
  const { RouteError } = gw;
  const call = rpcCall({ timeoutMs: rpcTimeoutMs });
  const fallbackEvents = [];
  const sayFallback = rpcFallback.fallbackLogger(line => log(`gateway: ${line}`), { now: clock.now });
  const rpc = rpcFallback.readFallbackRpc({ urls: rpcUrls, call, onFallback: e => { fallbackEvents.push(e); sayFallback(e); } });
  log(`gateway: rpc #1 ${rpcFallback.redactRpcUrl(rpcUrls[0])}${rpcUrls.slice(1).map((u, i) => `, rpc #${i + 2} ${rpcFallback.redactRpcUrl(u)}`).join('')}; holding ${Object.keys(secrets).length} secret(s)`);
  let limiter, book, server, at = null, starts = 0;
  const counts = { requests: 0, byStatus: {}, byCode: {}, unknownOutcome: 0 };

  /** One operator-paid transaction: reserve → simulate (primary) → commit (before the bytes leave) → send (primary, once) → settle. */
  const sponsored = async (ticket, tx, { worst, actual }) => {
    try {
      let sim;
      try { sim = await rpc('simulateTransaction', [encodeTx(tx)]); } catch { throw new RouteError(503, 'the RPC did not answer the simulation; nothing was sent', 'RelayRpcUnavailable'); }
      const err = sim?.error ? 'RpcError' : sim?.result?.value?.err;
      if (err) throw new RouteError(400, `refused by the simulation (${err}); nothing was sent`, 'RelayRejected');
      ticket.commit();
    } catch (e) { ticket.release(); throw e; }
    let sent;
    try { sent = await rpc('sendTransaction', [encodeTx(tx)]); } catch {
      counts.unknownOutcome++;
      throw new RouteError(502, 'the transaction was sent but the RPC did not answer; it stays counted (it may have landed)', 'RelayOutcomeUnknown');
    }
    if (sent?.error) { counts.unknownOutcome++; throw new RouteError(502, 'the RPC refused the transaction after the commit; it stays counted', 'RelayOutcomeUnknown'); }
    ticket.settle(actual ?? worst);
    return { body: { signature: sent.result, sponsored: true } };
  };
  const str = (v, what) => { if (typeof v !== 'string' || !/^[A-Za-z0-9]{8,64}$/.test(v)) throw new RouteError(400, `${what} is missing or malformed`, 'BadRequest'); return v; };

  const routes = {
    'GET /f/season': async () => {
      let a;
      try { a = await rpc('getAccountInfo', ['SIMSEASON']); } catch { throw new RouteError(503, 'the world is not readable now', 'WorldUnavailable'); }
      if (a?.error) throw new RouteError(503, 'the world is not readable now', 'WorldUnavailable');
      return { body: { cluster: world.cluster, program: world.program, season: world.season, servedBy: a.result.value.data[0] } };
    },
    'GET /f/sponsor/join': async () => ({ body: book.publicView() }),
    'POST /f/join': async ({ ip, body }) => {
      const wallet = str(body.wallet, 'wallet'), guest = body.guest === undefined ? null : str(body.guest, 'guest');
      limiter.check(`${gw.addressBucket(ip)}:${wallet}`, gw.SIGNER_LIMITS.join, 'join requests');
      const worst = gw.DEVNET_WORST.join;
      const ticket = book.reserve({ kind: 'join', wallet, ip, guest, worstLamports: worst });
      return sponsored(ticket, { kind: 'join', wallet, n: body.n, simFail: body.simFail === true }, { worst, actual: worst - 5_000 });
    },
    'POST /f/relay': async ({ ip, body }) => {
      const wallet = str(body.wallet, 'wallet'), guest = body.guest === undefined ? null : str(body.guest, 'guest');
      if (!limits.firstVillage) throw new RouteError(403, 'first villages are wallet-paid on this relay', 'SponsorVillageOff');
      const worst = gw.DEVNET_WORST.village;
      const ticket = book.reserve({ kind: 'village', wallet, ip, guest, worstLamports: worst });
      return sponsored(ticket, { kind: 'village', wallet, n: body.n }, { worst });
    },
    'POST /f/devnet-play/act/sponsored': async ({ ip, body }) => {
      const wallet = str(body.wallet, 'wallet');
      const ticket = book.reserveAct({ wallet, ip, worstLamports: SIM_ACT_FEE });
      return sponsored(ticket, { kind: 'act', wallet, n: body.n, ambiguous: body.ambiguous === true }, { worst: SIM_ACT_FEE });
    },
  };

  const handler = async (req, res) => {
    counts.requests++;
    const url = new URL(req.url, 'http://gateway.invalid');
    const key = `${req.method} ${url.pathname}`;
    let out;
    try {
      const route = routes[key];
      if (!route) throw new RouteError(404, 'not found', 'NotFound');
      // app.mjs: the client is the address the herald named (the last X-Forwarded-For entry of a loopback peer); a
      // herald-forwarded request without one is the one shared `unattributed` bucket on a live cluster.
      const ip = gw.clientIp(req, { trustProxy: true });
      const unattributed = ip === '::1' || ip.startsWith('127.') || ip.startsWith('::ffff:127.');
      limiter.check(`f-ip:${key}:${unattributed ? 'unattributed' : gw.addressBucket(ip)}`, routeLimits[key]);
      let body = {};
      if (req.method === 'POST') { try { body = JSON.parse(await readBody(req)); } catch { throw new RouteError(400, 'the body is not JSON', 'BadRequest'); } }
      out = await route({ ip, body });
    } catch (e) {
      const r = gw.errorResponse(e);
      if (r.log) log(`gateway: ${key}: ${e instanceof RouteError ? e.message : 'internal error'}`);
      if (!(e instanceof RouteError)) log(`gateway: BUG ${key}: ${String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ')}`);
      out = r;
    }
    const status = out.status ?? 200;
    counts.byStatus[status] = (counts.byStatus[status] ?? 0) + 1;
    if (out.body?.code) counts.byCode[out.body.code] = (counts.byCode[out.body.code] ?? 0) + 1;
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(out.headers ?? {}) });
    res.end(JSON.stringify(out.body));
  };

  const start = async () => {
    // a restart reads the state file again: what was not saved is gone, as in production
    if (starts > 0 && typeof store.disk === 'string') store.state = JSON.parse(store.disk);
    limiter = new gw.RateLimiter({ now: clock.now });
    book = new gw.JoinSponsorBook({ limits, store, now: clock.now, log: line => log(`gateway: ${line}`) });
    server = http.createServer(handler);
    at = await listen(server, port);
    starts++;
  };
  await start();
  return {
    get port() { return at; }, get url() { return `http://127.0.0.1:${at}`; }, get book() { return book; }, get starts() { return starts; },
    counts, fallbackEvents, limits,
    // (the pooled connections to the old listener are dropped first: on a fixed port the next request would otherwise
    //  reuse a socket the closed server already reset; nothing is in flight when the harness restarts the gateway)
    async restart() { await close(server); pool.destroy(); await start(); },
    close: () => close(server),
  };
}

/** A state store like config.mjs createStateStore: `save()` writes the whole state (here: into `disk`). */
export function createStore() {
  return { state: {}, disk: null, saves: 0, failNext: 0, save() { if (this.failNext > 0) { this.failNext--; throw new Error('ENOSPC (injected)'); } this.saves++; this.disk = JSON.stringify(this.state); } };
}

/**
 * The mock herald: `/h/season`, `/h/status`, and `/gw/*` → the gateway's public listener with the client named in
 * X-Forwarded-For (appended last, so a client's own X-Forwarded-For cannot choose its bucket). Every harness client
 * is on loopback, so the address a real herald would read from the socket comes from `X-Sim-Peer` (test stand-in for
 * the TCP peer; it is removed before the request goes on).
 */
export async function createMockHerald({ gateway, world, port = 0, log = () => {} }) {
  const counts = { requests: 0, proxied: 0 };
  const server = http.createServer(async (req, res) => {
    counts.requests++;
    const url = new URL(req.url, 'http://herald.invalid');
    const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
    if (req.method === 'GET' && url.pathname === '/h/season') return json(200, { cluster: world.cluster, program: world.program, season: world.season });
    if (req.method === 'GET' && url.pathname === '/h/status') return json(200, { ok: true, cluster: world.cluster, slot: 1000 + counts.requests });
    if (!url.pathname.startsWith('/gw/')) return json(404, { error: 'not found', code: 'NotFound' });
    counts.proxied++;
    const peer = String(req.headers['x-sim-peer'] ?? req.socket.remoteAddress);
    const given = req.headers['x-forwarded-for'];
    const headers = { 'Content-Type': 'application/json', 'X-Forwarded-For': `${given ? `${Array.isArray(given) ? given.join(', ') : given}, ` : ''}${peer}` };
    try {
      const body = req.method === 'POST' ? await readBody(req) : undefined;
      const r = await httpText(`${gateway.url}${url.pathname.slice(3)}${url.search}`, { method: req.method, headers, body, timeoutMs: 15_000 });
      const pass = {};
      for (const h of ['content-type', 'cache-control', 'retry-after', 'x-content-type-options']) if (r.headers[h]) pass[h] = r.headers[h];
      res.writeHead(r.status, pass); res.end(r.text);
    } catch { log('herald: /gw upstream did not answer'); json(502, { error: 'the gateway did not answer', code: 'GatewayUnavailable' }); }
  });
  const at = await listen(server, port);
  return { port: at, url: `http://127.0.0.1:${at}`, counts, close: () => close(server) };
}

/** One HTTP exchange as a client sees it: `{status, headers, body, text, ms}` (never throws on a status). */
export async function exchange(url, { method = 'GET', headers = {}, body, timeoutMs = 20_000 } = {}) {
  const t = performance.now();
  const r = await httpText(url, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body), timeoutMs });
  const ms = performance.now() - t;
  let parsed = null; try { parsed = JSON.parse(r.text); } catch { /* not JSON: the caller sees `text` */ }
  return { status: r.status, headers: r.headers, body: parsed, text: r.text, ms };
}

/** p50 / p95 / p99 / max of a list of milliseconds (nearest-rank). */
export function percentiles(ms) {
  const a = [...ms].sort((x, y) => x - y);
  const at = p => (a.length ? a[Math.min(a.length - 1, Math.ceil((p / 100) * a.length) - 1)] : null);
  const r = v => (v === null ? null : Math.round(v * 100) / 100);
  return { n: a.length, p50: r(at(50)), p95: r(at(95)), p99: r(at(99)), max: r(a.at(-1) ?? null) };
}
