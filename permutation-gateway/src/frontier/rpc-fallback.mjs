// The relay's RPC fallback (v1-ops-gaps G-2): `--rpc-fallback URL[,URL…]` is
// asked ONLY for reads (`get*` JSON-RPC methods, minus PRIMARY_ONLY_READS), and only when the URL before
// it failed in transport: it threw, timed out, answered a non-2xx status
// (429 and 5xx included) or answered something that is not JSON. A JSON-RPC
// error is an answer and is passed back as it is (never retried elsewhere).
//
// Why never a write: `sendTransaction` to a URL that timed out may still have
// landed (the request reached the provider, the answer did not come back).
// The relay's send paths are built on ONE send per signed message (the replay
// barrier and the signed-send journals in routes/relay.mjs and
// devnet-play-act.mjs record that one send); a second URL would turn "unknown"
// into "sent twice" in those books, and it would hand a co-signed transaction
// to a second provider. `simulateTransaction` also carries the signed bytes,
// so it stays on the primary too. Every non-`get*` method — and any batch that
// holds one — goes to the primary only, exactly as without a fallback.
//
// Reads that SETTLE a send stay on the primary too (v1-ops-gaps-2, D-verify-pr812-1): `getSignatureStatuses`,
// `getTransaction` and the rest of PRIMARY_ONLY_READS (and, since v1-ops-gaps-3, `getBalance`: see the list). Their "not found" answer is a decision — `null` status +
// a final block past the lifetime = "expired" (devnet-play-act.mjs wordOf), no status + block height past the lifetime +
// no transaction = "expired" (agent/fate.mjs, send.mjs confirm) — and a fallback lagging behind the primary answers
// "not found" for a transaction the primary already saw land: the gateway would call a landed order expired. One
// node answers the whole fate of a send (blockhash, send, status, height, history); when the primary is down these
// reads fail as they did without a fallback, and the callers already read a failed read as "pending" / "unknown" /
// `*RpcUnavailable` (try again), never as "expired".
//
// Without `--rpc-fallback` nothing here runs: the relay's web3.js Connection
// gets no custom fetch and the devnet play routes keep their default rpc.
//
// Errors and log lines name an RPC by position (`rpc #1`, `rpc #2`) and never
// print the URL: a provider URL may carry an API key (redactRpcUrl).

/** A read-only JSON-RPC method (`get*`). */
export const isReadMethod = m => typeof m === 'string' && /^get[A-Za-z]+$/.test(m);

/**
 * (v1-ops-gaps-2) Reads that go to the primary only, even with a fallback: the ones whose answer settles a send's fate
 * (see the header). Status and history: a lagging node says "no such signature / transaction". Block height and the
 * first available block: compared with that status (a node AHEAD of the primary would make "past its lifetime" true
 * while the primary has not shown the transaction yet). The blockhash: the primary later judges it (by its slot and
 * height, or by `isBlockhashValid`, never a fallback) and is the only URL a transaction is sent to, so a blockhash from
 * another node is either "not valid" there (→ "expired") or of no use for a send anyway.
 * (v1-ops-gaps-3, D-verify-pr818-1) The balance: the fee payer's balance before / after is compared with the PRIMARY's
 * simulation (`max(before, after) − post`: routes/relay.mjs, agent/gateway.mjs, routes/prize.mjs, devnet-play-act.mjs
 * sponsored send) to refuse a drain and to charge a quota / sponsor book. A lagging fallback's balance (higher: the
 * payer just paid a fee; lower: a top-up just landed) turns that into a false refusal or an understated charge. Those
 * paths need the primary for simulate and send anyway, so a balance from the primary loses nothing.
 */
export const PRIMARY_ONLY_READS = Object.freeze(new Set([
  'getSignatureStatuses', 'getTransaction', 'getParsedTransaction', 'getConfirmedTransaction', 'getSignaturesForAddress',
  'getBlockHeight', 'getFirstAvailableBlock', 'getLatestBlockhash', 'getRecentBlockhash',
  'getBalance',
]));

/** A method a fallback URL may be asked: a `get*` read that does not settle a send (not in PRIMARY_ONLY_READS). */
export const mayFallBack = m => isReadMethod(m) && !PRIMARY_ONLY_READS.has(m);

/** At most this many fallback URLs. */
export const MAX_RPC_FALLBACKS = 4;
/** A read that has not answered within this is a transport failure (with a fallback configured only). */
export const RPC_FALLBACK_TIMEOUT_MS = 20_000;

/**
 * An RPC URL as it may appear in an error or a log line: scheme and host
 * only; any path, query, fragment or credentials (where provider keys live)
 * become `/…`. Not a URL → `(not a URL)`.
 */
export function redactRpcUrl(v) {
  let u;
  try { u = new URL(String(v)); } catch { return '(not a URL)'; }
  const hidden = (u.pathname && u.pathname !== '/') || u.search || u.hash || u.username || u.password;
  return `${u.protocol}//${u.host}${hidden ? '/…' : ''}`;
}

/** `--rpc-fallback` (a comma-separated list, or absent) → an array of URL strings ([] when absent). */
export function rpcFallbackList(v) {
  if (v === undefined || v === null || v === '' || v === false) return [];
  if (Array.isArray(v)) return v.map(String).filter(Boolean);
  return String(v).split(',').map(s => s.trim()).filter(Boolean);
}

/** Problems with `--rpc-fallback` against `--rpc` (empty when fine). Never prints a URL. */
export function rpcFallbackProblems(cfg) {
  const list = cfg?.rpcFallback ?? [];
  const out = [];
  if (!list.length) return out;
  if (list.length > MAX_RPC_FALLBACKS) out.push(`--rpc-fallback: at most ${MAX_RPC_FALLBACKS} URLs (${list.length} given)`);
  const seen = new Set([String(cfg.rpc)]);
  list.forEach((s, i) => {
    const at = `--rpc-fallback #${i + 1}`;
    let u = null;
    try { u = new URL(s); } catch { out.push(`${at} is not a URL`); return; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') out.push(`${at} ${redactRpcUrl(s)}: http or https only`);
    if (u.username || u.password) out.push(`${at} ${redactRpcUrl(s)}: no credentials in the URL`);
    if (seen.has(s)) out.push(`${at} ${redactRpcUrl(s)}: the same URL as --rpc or an earlier fallback`);
    seen.add(s);
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// (p1-vps-migration-blockers) Circuit breaker, health tracking and the cluster guard of the URL list.
//
// Before this, every read asked the primary first: a primary that hangs cost each read its whole timeout (20 s)
// before the fallback was asked, and nothing recorded which URL was answering. `createRpcHealth` keeps, per URL:
//   * a circuit: `failThreshold` transport failures in a row OPEN it for `openMs` (doubling per re-open up to
//     `maxOpenMs`; a 429's Retry-After is honoured up to the same cap). An open URL is asked only when every other
//     URL failed or is open too (the breaker never refuses a read by itself). Once the time is over the URL is
//     HALF-OPEN: the next read tries it; an answer closes the circuit, a failure re-opens it at once.
//   * counters (ok / fail, last failure reason and time, last answer time) for the operator (GET /f/operator/rpc).
//   * the cluster guard: with `expectGenesis` (the relay runs with --cluster devnet) a FALLBACK is asked
//     `getGenesisHash` once before its first read. Another chain (mainnet-beta, testnet, a stray validator) is
//     REFUSED for the life of the process and logged: a devnet world never reads another cluster silently. The
//     primary is not probed here (it is the URL every transaction goes to; the relay's own start checks read the
//     Season from it).
// Only fallback-eligible reads (mayFallBack) feed the breaker and are steered by it: a write and a read that settles
// a send go to the primary once, exactly as before, whatever the circuit says.
// Nothing here prints a URL: lines name `rpc #k`, the snapshot names scheme + host (redactRpcUrl).

/** Genesis hashes of the public clusters (Solana docs, "Clusters"; devnet as scripts/devnet/health.mjs DEVNET_GENESIS). */
export const CLUSTER_GENESIS = Object.freeze({
  devnet: 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',
  testnet: '4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY',
  'mainnet-beta': '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
});
/** The genesis hash a fallback must answer for `cluster`; null = not checked (localnet and test clusters have their own). */
export const expectedGenesisOf = cluster => (cluster === 'devnet' ? CLUSTER_GENESIS.devnet : null);
const clusterNameOf = g => Object.entries(CLUSTER_GENESIS).find(([, v]) => v === g)?.[0] ?? 'another chain';

export const RPC_BREAKER_DEFAULTS = Object.freeze({ failThreshold: 3, openMs: 5_000, maxOpenMs: 60_000 });
/** How long the one-off `getGenesisHash` of a fallback may take. */
export const RPC_GENESIS_TIMEOUT_MS = 10_000;

/** `Retry-After` (seconds, or an HTTP date) → ms, or null. */
export function retryAfterMs(v, now = Date.now()) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (Number.isFinite(n)) return n >= 0 ? Math.round(n * 1000) : null;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? Math.max(0, t - now) : null;
}

/**
 * Health of an ordered RPC URL list (primary first). → `{ size, order(), ok(k), fail(k, reason, {retryAfterMs}),
 * needsGenesis(k), genesis(k, hash), expectGenesis, snapshot() }`; k is the 0-based index. See the block comment above.
 */
export function createRpcHealth({ urls, expectGenesis = null, now = Date.now, log = () => {},
  failThreshold = RPC_BREAKER_DEFAULTS.failThreshold, openMs = RPC_BREAKER_DEFAULTS.openMs, maxOpenMs = RPC_BREAKER_DEFAULTS.maxOpenMs } = {}) {
  if (!Array.isArray(urls) || urls.length < 1) throw new Error('createRpcHealth needs the primary URL');
  const st = urls.map((u, k) => ({ host: redactRpcUrl(u), ok: 0, fail: 0, streak: 0, opens: 0, openUntil: 0, lastOpenMs: 0,
    lastFailReason: null, lastFailAt: null, lastOkAt: null, refused: null, verified: k === 0 || expectGenesis === null ? true : null }));
  const stateOf = (s, t) => (s.refused ? 'refused' : s.openUntil > t ? 'open' : s.openUntil > 0 ? 'half-open' : 'closed');
  return {
    size: urls.length,
    expectGenesis,
    /** The indexes to try for one read: usable circuits first (in list order), then the open ones; never a refused URL. */
    order() {
      const t = now(), usable = [], open = [];
      st.forEach((s, k) => { if (s.refused) return; (s.openUntil > t ? open : usable).push(k); });
      return [...usable, ...open];
    },
    ok(k) {
      const s = st[k];
      if (s.openUntil > 0 || s.streak >= failThreshold) log(`rpc #${k + 1}: answering again (circuit closed)`);
      s.ok++; s.streak = 0; s.openUntil = 0; s.lastOpenMs = 0; s.lastOkAt = now();
    },
    fail(k, reason, { retryAfterMs: ra = null } = {}) {
      const s = st[k], t = now();
      s.fail++; s.streak++; s.lastFailReason = String(reason); s.lastFailAt = t;
      const halfOpen = s.openUntil > 0 && s.openUntil <= t;
      if (!halfOpen && s.openUntil > t) return; // asked as a last resort while open: the circuit keeps its time
      if (!halfOpen && s.streak < failThreshold) return;
      let ms = halfOpen ? Math.min(maxOpenMs, Math.max(openMs, s.lastOpenMs * 2)) : openMs;
      if (Number.isFinite(ra) && ra > 0) ms = Math.min(maxOpenMs, Math.max(ms, ra));
      s.lastOpenMs = ms; s.openUntil = t + ms; s.opens++;
      log(`rpc #${k + 1}: circuit open for ${Math.round(ms / 1000)} s (${s.streak} failure(s) in a row, last: ${s.lastFailReason})`);
    },
    needsGenesis: k => st[k].verified === null && !st[k].refused,
    /** The answer of a fallback's getGenesisHash: the expected hash verifies it, anything else refuses it for good. */
    genesis(k, hash) {
      const s = st[k];
      if (hash === expectGenesis) { s.verified = true; return true; }
      s.verified = false; s.refused = `genesis is ${clusterNameOf(hash)}, not the expected cluster`;
      log(`rpc #${k + 1}: REFUSED for the life of this process: its genesis hash is ${clusterNameOf(hash)}, not the cluster this relay serves; fix --rpc-fallback`);
      return false;
    },
    snapshot() {
      const t = now();
      return st.map((s, k) => ({ rpc: k + 1, role: k === 0 ? 'primary' : 'fallback', host: s.host, state: stateOf(s, t), ok: s.ok, fail: s.fail,
        failuresInARow: s.streak, opens: s.opens, openForMs: s.openUntil > t ? s.openUntil - t : 0, lastFailReason: s.lastFailReason,
        lastFailAt: s.lastFailAt, lastOkAt: s.lastOkAt, refused: s.refused,
        cluster: k === 0 ? 'not probed (primary)' : expectGenesis === null ? 'not checked' : s.verified === true ? 'verified' : s.verified === false ? 'refused' : 'not asked yet' }));
    },
  };
}

const HEALTH_BY_CFG = new WeakMap();
/**
 * The ONE health object of a relay config (the web3.js Connection and the devnet play routes share it, so a URL one
 * of them found dead is skipped by the other). null without --rpc-fallback. `--cluster devnet` turns the genesis
 * guard on.
 */
export function rpcHealthOf(cfg, { log = () => {}, now } = {}) {
  if (!cfg || !cfg.rpcFallback?.length) return null;
  let h = HEALTH_BY_CFG.get(cfg);
  if (!h) {
    h = createRpcHealth({ urls: [cfg.rpc, ...cfg.rpcFallback], expectGenesis: expectedGenesisOf(cfg.cluster), log, ...(now ? { now } : {}) });
    HEALTH_BY_CFG.set(cfg, h);
  }
  return h;
}
/** What GET /f/operator/rpc answers. */
export function rpcHealthReport(cfg) {
  const h = cfg ? HEALTH_BY_CFG.get(cfg) : null;
  if (!h) return { fallback: false, note: 'no --rpc-fallback: one RPC URL, no breaker', urls: [] };
  return { fallback: true, clusterGuard: h.expectGenesis === null ? 'off (not --cluster devnet)' : 'devnet genesis', urls: h.snapshot() };
}


const why = (e, r) => (r ? `HTTP ${r.status}` : e?.name === 'TimeoutError' ? 'timeout' : e?.name === 'SyntaxError' ? 'not JSON' : 'unreachable');

/** How long the relay's own Connection waits for one answer; a scan of a program's accounts takes a provider longer. */
export const RELAY_RPC_TIMEOUT_MS = 10_000;
export const RELAY_SCAN_TIMEOUT_MS = 60_000;
/**
 * A `fetch` that gives up. Node waits 300 s for an answer that never comes, and meanwhile everything that shares the call
 * (a blockhash, the pool's balance) or stands behind it waits too. A request with a signal of its own keeps that one. A
 * send that is given up has an UNKNOWN outcome, like any send that failed: nothing here asks twice.
 */
export const timedFetch = f => (input, init = {}) => (f ?? globalThis.fetch)(input, { ...init,
  signal: init.signal ?? AbortSignal.timeout(methodsOf(init.body)?.includes('getProgramAccounts') ? RELAY_SCAN_TIMEOUT_MS : RELAY_RPC_TIMEOUT_MS) });

/** The JSON-RPC method names in a request body (one object or a batch); null when it is not JSON-RPC. */
function methodsOf(body) {
  if (typeof body !== 'string') return null;
  let v;
  try { v = JSON.parse(body); } catch { return null; }
  const list = Array.isArray(v) ? v : [v];
  if (!list.length) return null;
  return list.map(x => x?.method);
}

/**
 * A `fetch` for the relay's web3.js Connection (`new Connection(primary, {fetch})`): a request whose every method may
 * fall back (mayFallBack) goes to `urls[0]`, then on a transport failure to each next URL; anything else goes to the URL web3.js gave,
 * once, untouched. The last URL's own failure is passed back as it is (a 429 still meets web3.js's own back-off; a
 * throw is re-thrown without its URL-bearing cause). `onFallback({from, to, reason, method})` is told each switch.
 * With `health` (createRpcHealth): the order is the breaker's (open circuits last, refused URLs never), every outcome
 * is recorded, and a fallback is asked its genesis hash before its first read.
 */
export function readFallbackFetch({ urls, fetch: f = globalThis.fetch, timeoutMs = RPC_FALLBACK_TIMEOUT_MS, onFallback = () => {}, health = null }) {
  if (!Array.isArray(urls) || urls.length < 1) throw new Error('readFallbackFetch needs the primary URL');
  if (health && health.size !== urls.length) throw new Error('readFallbackFetch: health is for another URL list');
  /** true = usable; false = refused (another chain); null = could not be asked now. */
  const genesisOk = async k => {
    if (!health?.needsGenesis(k)) return true;
    let r = null;
    try {
      r = await f(urls[k], { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 'wylls-genesis', method: 'getGenesisHash', params: [] }), signal: AbortSignal.timeout(RPC_GENESIS_TIMEOUT_MS) });
      if (!r.ok) { health.fail(k, `HTTP ${r.status} (genesis check)`, { retryAfterMs: retryAfterMs(r.headers?.get?.('retry-after')) }); await r.body?.cancel().catch(() => {}); return null; }
      const hash = JSON.parse(await r.text())?.result;
      if (typeof hash !== 'string') { health.fail(k, 'no genesis hash'); return null; }
      return health.genesis(k, hash);
    } catch (e) { health.fail(k, `${why(e, null)} (genesis check)`); return null; }
  };
  return async (input, init = {}) => {
    const methods = urls.length > 1 ? methodsOf(init.body) : null;
    if (!methods || !methods.every(mayFallBack)) return f(input, init);
    const order = health ? health.order() : urls.map((_, k) => k);
    let lastErr = null, prev = null;
    for (let i = 0; i < order.length; i++) {
      const k = order[i];
      if (prev) { onFallback({ from: prev.k + 1, to: k + 1, reason: prev.reason, method: methods[0] }); prev = null; }
      if (await genesisOk(k) !== true) { lastErr = lastErr ?? new Error(`rpc #${k + 1}: not usable`); prev = { k, reason: 'cluster check' }; continue; }
      // every candidate but the last is drained/replaced on failure; the last one's own answer is passed back
      const last = i === order.length - 1;
      let r = null;
      try {
        r = await f(urls[k], { ...init, signal: init.signal ?? AbortSignal.timeout(timeoutMs) });
        if (r.ok) {
          const text = await r.text();
          JSON.parse(text);
          health?.ok(k);
          return new Response(text, { status: r.status, statusText: r.statusText, headers: r.headers });
        }
        health?.fail(k, `HTTP ${r.status}`, { retryAfterMs: retryAfterMs(r.headers?.get?.('retry-after')) });
        if (last) return r;
        await r.body?.cancel().catch(() => {});
        lastErr = new Error(`rpc #${k + 1}: HTTP ${r.status}`);
      } catch (e) {
        // r is null (fetch threw) or a 2xx whose body failed (read error, not JSON): never a URL in the message.
        if (!r || r.ok) health?.fail(k, why(e, null));
        lastErr = new Error(`rpc #${k + 1}: ${why(e, null)}`);
        if (last) throw lastErr;
        prev = { k, reason: why(e, null) };
        continue;
      }
      prev = { k, reason: why(null, r) };
    }
    // only reachable when the last candidates were skipped by the cluster check (or every URL is refused)
    throw lastErr ?? new Error('rpc: no usable URL (every fallback was refused by the cluster check)');
  };
}

/**
 * An `rpc(method, params)` for the devnet play routes over `call(url, method, params)` (fetchRpc): a read tries each
 * URL in turn while `call` throws (fetchRpc throws only on transport: no answer, non-200, too big, not JSON); a
 * `{error}` answer is returned as it is. Any other method (a send, or a read in PRIMARY_ONLY_READS) is sent to
 * `urls[0]` once.
 */
export function readFallbackRpc({ urls, call, onFallback = () => {}, health = null }) {
  if (!Array.isArray(urls) || urls.length < 1) throw new Error('readFallbackRpc needs the primary URL');
  if (health && health.size !== urls.length) throw new Error('readFallbackRpc: health is for another URL list');
  const genesisOk = async k => {
    if (!health?.needsGenesis(k)) return true;
    try {
      const hash = (await call(urls[k], 'getGenesisHash', [], { max429Retries: 0 }))?.result;
      if (typeof hash !== 'string') { health.fail(k, 'no genesis hash'); return null; }
      return health.genesis(k, hash);
    } catch { health.fail(k, 'unavailable (genesis check)'); return null; }
  };
  return async (method, params) => {
    if (urls.length === 1 || !mayFallBack(method)) return call(urls[0], method, params);
    const order = health ? health.order() : urls.map((_, k) => k);
    let lastErr = null, prev = null;
    for (let i = 0; i < order.length; i++) {
      const k = order[i], last = i === order.length - 1;
      if (prev !== null) { onFallback({ from: prev + 1, to: k + 1, reason: 'unavailable', method }); prev = null; }
      if (await genesisOk(k) !== true) { lastErr = lastErr ?? new Error('LocalPlayRpcUnavailable'); prev = k; continue; }
      try {
        const v = await (last ? call(urls[k], method, params) : call(urls[k], method, params, { max429Retries: 0 }));
        health?.ok(k);
        return v;
      } catch (e) {
        health?.fail(k, 'unavailable');
        lastErr = e;
        if (last) throw e;
        prev = k;
      }
    }
    throw lastErr ?? new Error('LocalPlayRpcUnavailable');
  };
}

/** A log hook that reports a switch at most once per `everyMs` (a dead primary must not flood the journal). */
export function fallbackLogger(log, { everyMs = 60_000, now = Date.now } = {}) {
  let at = -Infinity, skipped = 0;
  return ({ from, to, reason, method }) => {
    const t = now();
    if (t - at < everyMs) { skipped++; return; }
    log(`rpc fallback: ${method} read from rpc #${to} (rpc #${from}: ${reason})${skipped ? `; ${skipped} more since the last line` : ''}`);
    at = t; skipped = 0;
  };
}
