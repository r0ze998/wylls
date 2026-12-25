// The devnet play routes' RPC under a limited provider (launch lane 2, 2026-12-25). A public RPC allows one address a
// number of requests per 10 s, for each method and in all, and answers more with HTTP 429 and `Retry-After: 10`. A call that
// gave up inside its own 10 s could never outlive that, so half of the orders were refused at a few orders a second.
//
// createPacedRpc keeps ONE queue for everything these routes ask:
//   * it counts its calls of the last 10 s, for each method and in all, and stays under a limit: the published one of the
//     public RPC (`paceOf`), or what was seen to pass before a 429. Without either nothing is slowed;
//   * a 429 closes that method (or everything, when the provider says the address is over) for the time it names; reads wait
//     and are asked again. The limit it taught is raised step by step when no 429 came for a while;
//   * account and balance reads that wait together become ONE getMultipleAccounts, and status reads one
//     getSignatureStatuses. An asker only joins a read that has not left yet, so what it gets was read after it asked;
//   * a caller says until when it can wait. Once that cannot be met it is told so at once: `RpcBusy`, with `retryInMs`;
//   * a SEND is never queued and never repeated here. Its place is taken first (`permit`), before anything is counted or
//     signed for; whatever happens to the send itself is passed to the caller as it is.
//
// One URL only: with --rpc-fallback app.mjs passes readFallbackRpc (its breaker and primary-only reads) and this is not used.
import { retryAfterMs } from './rpc-fallback.mjs';

export const RPC_CALL_TIMEOUT_MS = 10_000;
export const RPC_PACE = Object.freeze({
  /** Calls at once, all methods together (public devnet allows 40 connections per address, and other processes share it). */
  maxInFlight: 12,
  /** Merged reads of one kind at once; and, once a quarter of a window is used, the time between two of them, so that more askers join one. */
  maxMerged: 2, mergeGapMs: 500,
  /** The span the providers count in. */
  windowMs: 10_000,
  /** Calls per window known from the start (null: none known): of one method, and of all together. */
  perMethod: null, perAll: null,
  /** A 429 sets the limit to this part of what passed in the last window, never below `least` or half of the present one. */
  keep: 0.9, least: 20,
  /** How long without a 429 before a learned limit is raised by a quarter. */
  relaxMs: 10_000,
  /** The wait after a 429 that names none, and the longest one believed. */
  limitedMs: 2_000, maxLimitedMs: 60_000,
});
/** The public Solana RPC's published limits (40 requests per 10 s for one method, 100 in all, per address), a tenth kept free. */
export const RPC_PUBLIC_PACE = Object.freeze({ perMethod: 36, perAll: 90 });
export function paceOf(url) {
  let host = ''; try { host = new URL(url).hostname; } catch { /* no URL: nothing known */ }
  return /^api\.(devnet|testnet|mainnet-beta)\.solana\.com$/.test(host) ? RPC_PUBLIC_PACE : {};
}
const MAX_BYTES = 2 * 1024 * 1024;
const MERGE_KEYS = 100;   // (the protocol's own limit of getMultipleAccounts)

/** The provider is limiting us and the caller cannot wait that long. Nothing was asked. `retryInMs`: when to try again. */
export class RpcBusy extends Error {
  constructor(ms) { super('rpc: limited; try again later'); this.code = 'RpcBusy'; this.retryInMs = Math.max(1_000, Math.ceil(ms)); }
}
class RpcFailure extends Error {
  constructor(limited = null) { super(limited ? 'rpc: HTTP 429' : 'rpc: no usable answer'); this.code = 'RpcUnavailable'; this.limited = limited; }
}

/**
 * ONE JSON-RPC call → `{result}` or `{error}`; throws on anything else (never naming the URL). A 429 throws with
 * `limited: {ms, all}`: its Retry-After, and whether the whole address is limited. No redirect, a timeout, a bounded answer.
 */
export async function rpcOnce(url, method, params, { timeoutMs = RPC_CALL_TIMEOUT_MS, maxBytes = MAX_BYTES } = {}) {
  let res, text = '';
  try {
    res = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(Math.max(1, timeoutMs)),
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    const chunks = []; let size = 0;
    for await (const c of res.body ?? []) { size += c.length; if (size > maxBytes) throw new RpcFailure(); chunks.push(c); }
    text = Buffer.concat(chunks).toString('utf8');
  } catch (e) { if (res?.status !== 429) throw e instanceof RpcFailure ? e : new RpcFailure(); }
  if (res.status === 429) throw new RpcFailure({ ms: retryAfterMs(res.headers.get('retry-after')), all: !/specific RPC call/i.test(text) });
  if (res.status !== 200) throw new RpcFailure();
  let v; try { v = JSON.parse(text); } catch { throw new RpcFailure(); }
  return v?.error ? { error: v.error } : { result: v?.result };
}

const plain = (o, keys) => o !== null && typeof o === 'object' && Object.keys(o).sort().join() === keys;
/** The reads that may share one call → `{key, method, max, items, params(items), pick(result with this asker's own rows)}`, or null. */
function mergeOf(method, params) {
  const [what, opts] = Array.isArray(params) ? params : [];
  const accounts = { key: `accounts:${opts?.commitment}`, method: 'getMultipleAccounts', max: MERGE_KEYS, params: items => [items, { encoding: 'base64', commitment: opts.commitment }] };
  if (method === 'getMultipleAccounts' && Array.isArray(what) && what.length > 0 && what.length <= MERGE_KEYS && opts?.encoding === 'base64' && plain(opts, 'commitment,encoding')) {
    return { ...accounts, items: what, pick: r => r };
  }
  if (method === 'getBalance' && typeof what === 'string' && plain(opts, 'commitment')) {
    // (an account that is not there holds 0; a row that is no account is no balance)
    return { ...accounts, items: [what], pick: r => ({ ...r, value: r.value === null ? null : r.value[0] === null ? 0 : r.value[0]?.lamports }) };
  }
  if (method === 'getSignatureStatuses' && Array.isArray(what) && what.length === 1 && opts?.searchTransactionHistory === true && plain(opts, 'searchTransactionHistory')) {
    return { key: 'statuses', method, max: 256, params: items => [items, opts], items: what, pick: r => r };
  }
  return null;
}

/**
 * → `rpc(method, params, {deadline, priority}) → {result} | {error}`, with
 *   `rpc.permit({deadline, priority}) → {ok(), send(params)}`: a place for ONE send; `ok()`: the provider still takes sends;
 *   `rpc.now()`: the clock of `deadline`, `rpc.stats()`.
 * `call(method, params, {timeoutMs})`: one attempt (rpcOnce with its URL).
 */
export function createPacedRpc({ call, now = Date.now, later = (f, ms) => { const t = setTimeout(f, ms); return () => clearTimeout(t); }, pace = {} }) {
  const P = { ...RPC_PACE, ...pace };
  // `cap`: calls per window (null: no limit known), `at`: when those of the last window left, `until`: closed by a 429
  const lane = most => ({ most, cap: most, at: [], until: 0, next: 0, quiet: now() });
  const all = lane(P.perAll), lanes = new Map();
  const laneOf = m => { if (!lanes.has(m)) lanes.set(m, lane(P.perMethod)); return lanes.get(m); };
  const recent = l => { const t = now() - P.windowMs; while (l.at.length && l.at[0] <= t) l.at.shift(); return l.at.length; };
  const gapOf = l => (l.cap === null ? 0 : P.windowMs / l.cap);
  const opens = l => Math.max(l.until, l.next, l.cap !== null && recent(l) >= l.cap ? l.at[l.at.length - l.cap] + P.windowMs : 0);
  const freeAt = m => Math.max(opens(laneOf(m)), opens(all));
  const stats = { calls: 0, limited: 0, merged: 0, busy: 0 };
  const merging = new Map();
  let queue = [], inFlight = 0, order = 0, cancel = null;

  const limit = (method, { ms, all: whole }) => {
    const l = whole ? all : laneOf(method), t = now();
    stats.limited++;
    const passed = recent(l) - 1;
    l.at.pop();
    // (several calls that were under way together may all be refused: one lesson)
    // (what passed is what THIS queue sent: when that is little, others at the address used the limit up, and it says
    //  nothing about our own pace — so never below half of the present limit, nor below `least`)
    if (l.until <= t) l.cap = Math.min(l.cap ?? Infinity, Math.max(P.least, Math.floor((l.cap ?? 0) / 2), Math.floor(passed * P.keep)));
    l.until = Math.max(l.until, t + Math.min(P.maxLimitedMs, Math.max(P.limitedMs, ms ?? 0)));
    l.quiet = l.until;
  };
  const take = (method, merge) => {
    const t = now(), filling = [laneOf(method), all].some(l => l.cap !== null && recent(l) > l.cap / 4);
    for (const l of [laneOf(method), all]) {
      if (l.cap !== null && l.cap !== l.most && t - l.quiet >= P.relaxMs) { l.cap = Math.min(l.most ?? Infinity, Math.ceil(l.cap * 1.25)); l.quiet = t; }
      l.at.push(t);
      // (the first half of a window may go at once; the rest is spread, so a burst does not end in a long silence)
      l.next = l.cap !== null && recent(l) > l.cap / 2 ? Math.max(t, l.next) + gapOf(l) : t;
    }
    if (merge && filling) laneOf(method).next = Math.max(laneOf(method).next, t + P.mergeGapMs);
  };
  const attempt = async (method, params, deadline) => {
    stats.calls++;
    try { return await call(method, params, { timeoutMs: Math.min(RPC_CALL_TIMEOUT_MS, Math.max(1, deadline - now())) }); } catch (e) { if (e?.limited) limit(method, e.limited); throw e; }
  };

  const busy = (job, at) => { stats.busy++; job.reject(new RpcBusy(at - now())); };
  const run = async jobs => {
    const { method, merge } = jobs[0];
    take(method, merge);
    if (jobs[0].permit) { jobs[0].resolve(); return; }
    inFlight++;
    if (merge) merging.set(merge.key, (merging.get(merge.key) ?? 0) + 1);
    try {
      let r;
      if (!merge) jobs[0].resolve(await attempt(method, jobs[0].params, jobs[0].deadline));
      else {
        const items = [...new Set(jobs.flatMap(j => j.merge.items))];
        stats.merged += jobs.length - 1;
        r = await attempt(method, merge.params(items), Math.max(...jobs.map(j => j.deadline)));
        for (const j of jobs) {
          if (r?.error !== undefined) { j.resolve(r); continue; }
          // (one row per asked account, in each asker's own order)
          const value = Array.isArray(r?.result?.value) && r.result.value.length === items.length ? j.merge.items.map(x => r.result.value[items.indexOf(x)]) : null;
          j.resolve({ result: j.merge.pick({ ...r?.result, value }) });
        }
      }
    } catch (e) {
      if (e?.limited) queue.push(...jobs); else for (const j of jobs) j.reject(e);
    } finally {
      inFlight--;
      if (merge) merging.set(merge.key, merging.get(merge.key) - 1);
      pump();
    }
  };
  const pump = () => {
    cancel?.(); cancel = null;
    const todo = queue.sort((a, b) => b.priority - a.priority || a.order - b.order), ahead = new Map(), joined = new Set();
    let wake = Infinity;
    queue = [];
    todo.forEach((j, i) => {
      if (joined.has(j)) return;
      const t = now(), free = freeAt(j.method), n = j.merge ? 0 : ahead.get(j.method) ?? 0;
      // (its turn: when the method opens, behind those ahead of it at the present pace)
      const turn = Math.max(t, free) + n * gapOf(laneOf(j.method));
      if (turn > j.deadline || t >= j.deadline) { busy(j, turn); return; }
      const full = inFlight >= P.maxInFlight || (j.merge && (merging.get(j.merge.key) ?? 0) >= P.maxMerged);
      if (free > t || full) {
        queue.push(j); ahead.set(j.method, n + 1);
        wake = Math.min(wake, j.deadline, full ? Infinity : free);   // (a full house: the next answer looks again)
        return;
      }
      const jobs = [j];
      if (j.merge) {
        let keys = j.merge.items.length;
        for (const o of todo.slice(i + 1)) {
          if (joined.has(o) || o.merge?.key !== j.merge.key || keys + o.merge.items.length > j.merge.max) continue;
          keys += o.merge.items.length; joined.add(o); jobs.push(o);
        }
      }
      run(jobs);
    });
    if (wake < Infinity) cancel = later(pump, Math.max(1, wake - now()));
  };
  const enqueue = job => new Promise((resolve, reject) => { queue.push({ ...job, order: order++, resolve, reject }); pump(); });

  const rpc = (method, params, { deadline = now() + RPC_CALL_TIMEOUT_MS, priority = 0 } = {}) => {
    if (!/^get[A-Za-z]+$/.test(method) && method !== 'isBlockhashValid' && method !== 'simulateTransaction') return attempt(method, params, deadline);
    const merge = mergeOf(method, params);
    return enqueue({ method: merge?.method ?? method, params, merge, deadline, priority });
  };
  rpc.permit = async ({ deadline = now() + RPC_CALL_TIMEOUT_MS, priority = 0 } = {}) => {
    await enqueue({ method: 'sendTransaction', permit: true, merge: null, deadline, priority });
    let used = false;
    return Object.freeze({
      ok: () => Math.max(laneOf('sendTransaction').until, all.until) <= now(),
      retryInMs: () => Math.max(0, freeAt('sendTransaction') - now()),
      send: params => { if (used) throw new Error('rpc: this place was already used'); used = true; return attempt('sendTransaction', params, now() + RPC_CALL_TIMEOUT_MS); },
    });
  };
  rpc.now = now;
  rpc.stats = () => ({ ...stats, waiting: queue.length, inFlight });
  return rpc;
}
