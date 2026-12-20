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
// `isBlockhashValid` false = "expired" (devnet-play-act.mjs marchStatus), no status + block height past the lifetime +
// no transaction = "expired" (agent/fate.mjs, send.mjs confirm) — and a fallback lagging behind the primary answers
// "not found" for a transaction the primary already saw land: the gateway would call a landed march expired. One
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
 * while the primary has not shown the transaction yet). The blockhash: the primary later judges it
 * (`isBlockhashValid`, never a fallback) and is the only URL a transaction is sent to, so a blockhash from another
 * node is either "not valid" there (→ "expired") or of no use for a send anyway.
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

const why = (e, r) => (r ? `HTTP ${r.status}` : e?.name === 'TimeoutError' ? 'timeout' : e?.name === 'SyntaxError' ? 'not JSON' : 'unreachable');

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
 */
export function readFallbackFetch({ urls, fetch: f = globalThis.fetch, timeoutMs = RPC_FALLBACK_TIMEOUT_MS, onFallback = () => {} }) {
  if (!Array.isArray(urls) || urls.length < 1) throw new Error('readFallbackFetch needs the primary URL');
  return async (input, init = {}) => {
    const methods = urls.length > 1 ? methodsOf(init.body) : null;
    if (!methods || !methods.every(mayFallBack)) return f(input, init);
    for (let k = 0; k < urls.length; k++) {
      const last = k === urls.length - 1;
      let r = null;
      try {
        r = await f(urls[k], { ...init, signal: init.signal ?? AbortSignal.timeout(timeoutMs) });
        if (r.ok) {
          const text = await r.text();
          JSON.parse(text);
          return new Response(text, { status: r.status, statusText: r.statusText, headers: r.headers });
        }
        if (last) return r;
        await r.body?.cancel().catch(() => {});
      } catch (e) {
        // r is null (fetch threw) or a 2xx whose body failed (read error, not JSON): never a URL in the message.
        if (last) throw new Error(`rpc #${k + 1}: ${why(e, null)}`);
        onFallback({ from: k + 1, to: k + 2, reason: why(e, null), method: methods[0] });
        continue;
      }
      onFallback({ from: k + 1, to: k + 2, reason: why(null, r), method: methods[0] });
    }
    throw new Error('unreachable');
  };
}

/**
 * An `rpc(method, params)` for the devnet play routes over `call(url, method, params)` (fetchRpc): a read tries each
 * URL in turn while `call` throws (fetchRpc throws only on transport: no answer, non-200, too big, not JSON); a
 * `{error}` answer is returned as it is. Any other method (a send, or a read in PRIMARY_ONLY_READS) is sent to
 * `urls[0]` once.
 */
export function readFallbackRpc({ urls, call, onFallback = () => {} }) {
  if (!Array.isArray(urls) || urls.length < 1) throw new Error('readFallbackRpc needs the primary URL');
  return async (method, params) => {
    if (urls.length === 1 || !mayFallBack(method)) return call(urls[0], method, params);
    for (let k = 0; ; k++) {
      const last = k === urls.length - 1;
      try { return await (last ? call(urls[k], method, params) : call(urls[k], method, params, { max429Retries: 0 })); } catch (e) {
        if (k === urls.length - 1) throw e;
        onFallback({ from: k + 1, to: k + 2, reason: 'unavailable', method });
      }
    }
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
