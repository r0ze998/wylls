// The devnet play routes' RPC under a limited provider (launch lane 2, 2026-12-25). A public RPC allows one address a
// number of requests per 10 s, for each method and in all, and answers more with HTTP 429 and `Retry-After: 10`. A call that
// gave up inside its own 10 s could never outlive that, so half of the orders were refused at a few orders a second.
//
// createPacedRpc keeps ONE queue for everything these routes ask:
//   * it counts its calls of the last 10 s, for each method and in all, and stays under a limit: the published one of the
//     public RPC (`paceOf`), or what was seen to pass before a 429. Without either only reads of blocks are slowed;
//   * a 429 closes that method (or everything, when the provider says the address is over) for the time it names; reads wait
//     and are asked again. The limit it taught is raised step by step when no 429 came for a while;
//   * account and balance reads that wait together become ONE getMultipleAccounts, and status reads one
//     getSignatureStatuses. An asker only joins a read that has not left yet, so what it gets was read after it asked;
//   * a caller says until when it can wait. Once that cannot be met it is told so at once: `RpcBusy`, with `retryInMs`;
//   * a SEND is never repeated here. Its place is taken first (`permit`), before anything is counted or signed for. A few
//     sends are under way at once: when the provider refuses one, the next ones are told to come back before their bytes
//     leave. Once they left, whatever happens is passed to the caller as it is;
//   * the places are ONE line, first come first served. An order that would wait too long is told when its turn comes, behind
//     everybody before it, those told to come back too, and its place stays its own (`who`): so the time it is told is true.
//     No place is held open for those who are away: what is free then goes to whoever stands there.
//
// One URL only: with --rpc-fallback app.mjs passes readFallbackRpc (its breaker and primary-only reads) and this is not used.
import { retryAfterMs } from './rpc-fallback.mjs';

export const RPC_CALL_TIMEOUT_MS = 10_000;
export const RPC_PACE = Object.freeze({
  /** Calls at once, all methods together (public devnet allows 40 connections per address, and other processes share it). */
  maxInFlight: 12,
  /** Sends at once, and once the provider refused something: those under way when a refusal comes are refused with it, and nobody
   *  can say then what became of them. */
  maxSends: 4, fewSends: 2,
  /** Merged reads of one kind at once; and, once a quarter of a window is used, the time between two of them, so that more askers
   *  join one: at least this, and so long that they take at most one of `readPart` calls. Without a known limit, after `free` of them. */
  maxMerged: 2, mergeGapMs: 500, readPart: 5, free: 10, freeGapMs: 200,
  /** A merged read or a send without an answer for this long no longer counts as one of them: a silent RPC must not hold up everybody. */
  slowMs: 3_000,
  /** How far behind its pace a queue may be and still make up for it. */
  catchUpMs: 1_000,
  /** The span the providers count in. */
  windowMs: 10_000,
  /** Calls per window known from the start (null: none known): of one method, of one that reads blocks (`DEAR`), and of all together.
   *  Those of blocks have a limit of ours with every provider: they can wait, and many of them at once would hold up the orders. */
  perMethod: null, perDear: 20, perAll: null,
  /** A 429 sets the limit to this part of what passed in the last window, never below `least` or half of the present one. */
  keep: 0.9, least: 20,
  /** How long without a 429 before a learned limit is raised by a quarter: at least this, and this many times as long as the 429
   *  had closed everything; when the raise was refused, three times as long each time, up to the longest. */
  relaxMs: 10_000, relax: 3, maxRelax: 30,
  /** The wait after a 429 that names none, and the longest one believed. */
  limitedMs: 2_000, maxLimitedMs: 120_000,
  /** The line of sends: how long after its time an order told to come back is still expected, and its place kept; and how
   *  many places one player may have kept. */
  lateMs: 5_000, keepMs: 120_000, maxKept: 3,
  /** In a flood: how many places are kept in all, and how many calls may wait (previews: half of that). Whoever comes after that
   *  is told at once to come back; without an end the bookkeeping itself would hold up everybody. */
  maxAway: 2_000, maxWaiting: 5_000,
});
/** The public Solana RPC's published limits (40 requests per 10 s for one method, 100 in all, per address), a part of them kept
 *  free: the relay's own Connection and the operator's other programs use the same address and do not stand in this queue.
 *  (`perDear` is not published: it refused about the seventh `getBlock` in a row, 2026-12-27.) */
export const RPC_PUBLIC_PACE = Object.freeze({ perMethod: 34, perDear: 4, perAll: 80 });
export function paceOf(url) {
  let host = ''; try { host = new URL(url).hostname; } catch { /* no URL: nothing known */ }
  return /^api\.(devnet|testnet|mainnet-beta)\.solana\.com$/.test(host) ? RPC_PUBLIC_PACE : {};
}
/** Reads of blocks: a provider allows far fewer of these. So a refusal of one closes that method only, unless it names the address. */
const DEAR = new Set(['getBlock', 'getBlocksWithLimit']);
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
 * `limited: {ms, all}`: its Retry-After, and whether the whole address is limited (undefined: it does not say). No redirect, a
 * timeout, a bounded answer.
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
  if (res.status === 429) throw new RpcFailure({ ms: retryAfterMs(res.headers.get('retry-after')), all: /specific RPC call/i.test(text) ? false : /from your IP/i.test(text) ? true : undefined });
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
    return { key: 'statuses', method, max: 256, params: items => [items, opts], items: what, pick: r => r, slow: 4 };
  }
  return null;
}

/**
 * → `rpc(method, params, {deadline, priority, order}) → {result} | {error}` (`order`: a read an order starts with, so what it is
 *   told when it must come back counts the line too), with
 *   `rpc.permit({deadline, priority, who, needs}) → {send(params, before, until), keep(ms)}`: a place for ONE send of `who`, who
 *   will also need `needs` (methods) for it. `before()` runs in the same instant as the bytes leave, and when it throws they do
 *   not; `RpcBusy` before that (`until`: how long it may wait for it): the provider takes no sends now, nothing left.
 *   `keep(ms)`: the place was not used, `who` comes back;
 *   `rpc.now()`: the clock of `deadline`, `rpc.stats()`.
 * `call(method, params, {timeoutMs})`: one attempt (rpcOnce with its URL).
 */
export function createPacedRpc({ call, now = Date.now, later = (f, ms) => { const t = setTimeout(f, ms); return () => clearTimeout(t); }, pace = {} }) {
  const P = { ...RPC_PACE, ...pace };
  // `cap`: calls per window (null: no limit known), `at`: when those of the last window left, `until`: closed by a 429,
  // `before`: the limit before the last raise (since `quiet`), `relax`: how long until the next one
  const lane = most => ({ most, cap: most, at: [], until: 0, next: 0, quiet: now(), before: null, relax: P.relaxMs });
  const all = lane(P.perAll), lanes = new Map();
  const laneOf = m => { if (!lanes.has(m)) lanes.set(m, lane((DEAR.has(m) ? P.perDear : null) ?? P.perMethod)); return lanes.get(m); };
  const recent = l => { const t = now() - P.windowMs; while (l.at.length && l.at[0] <= t) l.at.shift(); return l.at.length; };
  /** The time between two calls: as many per window as the limit allows, and fewer when a burst used up most of this one. */
  const spread = (l, first, left, t) => Math.max(P.windowMs / l.cap, left > 0 ? (first - t) / left : 0);
  /**
   * When the `k`th call from now may leave in this lane: half of a window at once, the rest of it spread until the first ones
   * count no more, and then as many per window as the limit allows.
   */
  const after = (l, k = 1) => {
    const t = Math.max(now(), l.until), start = Math.max(t, l.next);
    if (l.cap === null) return start;
    let gone = 0; while (gone < l.at.length && l.at[gone] <= t - P.windowMs) gone++;
    const n = l.at.length - gone, half = Math.max(0, Math.floor(l.cap / 2) - n);
    if (k <= half) return start;
    const left = Math.max(0, l.cap - n - half), first = (n ? l.at[gone + Math.max(0, n - l.cap)] : t) + P.windowMs, m = k - half;
    return m <= left ? start + (m - 1) * spread(l, first, left, t) : Math.max(first, start + left * P.windowMs / l.cap) + (m - left - 1) * P.windowMs / l.cap;
  };
  const freeAt = (m, needs = []) => Math.max(after(laneOf(m)), after(all), ...needs.map(x => laneOf(x).until));
  const stats = { calls: 0, limited: 0, merged: 0, busy: 0 };
  const merging = new Map();
  let queue = [], inFlight = 0, order = 0, cancel = null, standing = 0;   // (`standing`: who waits in the line of sends)
  let sending = 0; const senders = [];   // (the sends under way, and who waits until one of them is answered)
  const sendRoom = () => ([laneOf('sendTransaction'), all].some(l => l.cap !== l.most) ? P.fewSends : P.maxSends);
  const sendIn = deadline => new Promise((resolve, reject) => {
    if (sending < sendRoom()) { sending++; resolve(); return; }
    const enter = () => { stop(); sending++; resolve(); };
    const stop = later(() => { senders.splice(senders.indexOf(enter), 1); reject(new RpcBusy(P.slowMs)); }, Math.max(1, deadline - now()));
    senders.push(enter);
  });
  const sendOut = () => { sending--; while (senders.length && sending < sendRoom()) senders.shift()(); };
  // Who was told to come back → [{order: the place in the line, at}]. A place is kept, never held open: while one is away the
  // next one goes, and the one that comes back stands where it stood.
  const away = new Map();
  // (`expected`: those of them who are not late yet, right until `lapse`: it is put together again only when that changes)
  let expected = [], kept = 0, lapse = -Infinity;
  /** Keep the place `p` of `who`, while there is room. → was it kept? */
  const promise = (who, p) => {
    promised();
    const l = away.get(who) ?? [];
    if (l.length >= P.maxKept || kept >= P.maxAway) return false;
    away.set(who, [...l, p].sort((a, b) => a.order - b.order)); kept++; expected.push(p); lapse = Math.min(lapse, p.at + P.lateMs);
    return true;
  };
  /** Forget what is long past; → those still expected. */
  const promised = () => {
    const t = now();
    if (t < lapse) return expected;
    expected = []; kept = 0; lapse = Infinity;
    for (const [who, l] of away) {
      const live = l.filter(p => p.at + P.keepMs > t);
      if (live.length) away.set(who, live); else away.delete(who);
      kept += live.length;
      for (const p of live) { const late = p.at + P.lateMs <= t; if (!late) expected.push(p); lapse = Math.min(lapse, p.at + (late ? P.keepMs : P.lateMs)); }
    }
    return expected;
  };
  /** The place `who` was told to come back for, taken up again → its order in the line, or undefined. */
  const returned = who => { promised(); const p = away.get(who)?.shift(); if (p) lapse = -Infinity; return p?.order; };
  /**
   * When an order with `n` orders before it has its place: what the sends, the methods it needs and all calls together allow.
   * (Of all calls an order takes its own, and what goes on beside the orders is not there for them: the merged reads at least.)
   */
  const turnOf = (n, needs = ['simulateTransaction']) => {
    const own = ['sendTransaction', ...needs].map(laneOf), most = all.cap ?? Infinity;
    const beside = Math.max(P.windowMs / mergeGap(), own.reduce((left, l) => left - recent(l), recent(all)));
    return Math.max(...own.map(l => after(l, n + 1)), after(all, Math.ceil(n * own.length * (most === Infinity ? 1 : most / Math.max(most / 2, most - beside))) + 1));
  };

  const limit = (method, { ms, all: said }) => {
    const whole = DEAR.has(method) ? said === true : said;
    const own = laneOf(method), t = now(), closed = Math.min(P.maxLimitedMs, Math.max(P.limitedMs, ms ?? 0));
    stats.limited++;
    for (const l of [own, all]) l.at.pop();
    // (a refusal that does not say what is over: everything waits. When most calls were of this method, that is what it was;
    //  else either may be)
    const taught = whole === false ? [own] : whole ? [all] : recent(own) * 2 >= recent(all) ? [own] : [own, all];
    // (several calls that were under way together may all be refused: one lesson)
    // (what passed is what THIS queue sent: when that is little, others at the address used the limit up, and it says
    //  nothing about our own pace — so never below half of the present limit, nor below `least`)
    for (const l of taught) if (Math.max(own.until, whole === false ? 0 : all.until) <= t) {
      // (a raise that was refused at once: back to what had passed, and it is tried again later each time)
      const tried = l.before !== null && t - l.quiet < 2 * P.windowMs;
      l.cap = tried ? l.before : Math.min(l.cap ?? Infinity, Math.max(P.least, Math.floor((l.cap ?? 0) / 2), Math.floor(recent(l) * P.keep)));
      l.relax = Math.max(P.relaxMs, tried ? Math.min(P.maxRelax * closed, l.relax * 3) : P.relax * closed);
      l.before = null;
    }
    const shut = whole === false ? own : all;
    shut.until = Math.max(shut.until, t + closed);
    for (const l of taught) l.quiet = shut.until;
  };
  /** The time between two merged reads at the present limits. */
  const mergeGap = () => (all.cap === null ? P.mergeGapMs : Math.max(P.mergeGapMs, P.readPart * P.windowMs / all.cap));
  const take = (method, merge) => {
    const t = now(), known = [laneOf(method), all].filter(l => l.cap !== null), filling = known.some(l => recent(l) > l.cap / 4);
    for (const l of [laneOf(method), all]) {
      if (l.cap !== null && l.cap !== l.most && t - l.quiet >= l.relax) {
        if (l.before !== null) l.relax = P.relaxMs;   // (the raise before this one held)
        l.before = l.cap; l.cap = Math.min(l.most ?? Infinity, Math.ceil(l.cap * 1.25)); l.quiet = t;
      }
      l.at.push(t);
      // (the first half of a window may go at once; the rest is spread, so a burst does not end in a long silence. What
      //  could not go for a moment is made up for)
      const n = recent(l);
      l.next = l.cap !== null && n > l.cap / 2 ? Math.max(t - P.catchUpMs, l.next) + spread(l, l.at[0] + P.windowMs, l.cap - n, t) : t;
    }
    // (while there are more orders than places, what became of the ones before is asked less often: more askers in one call)
    if (merge && filling) laneOf(method).next = Math.max(laneOf(method).next, t + mergeGap() * (standing || away.size ? merge.slow ?? 1 : 1));
    else if (merge && !known.length && recent(laneOf(method)) > P.free) laneOf(method).next = t + P.freeGapMs;
    return t;
  };
  const attempt = async (method, params, deadline) => {
    stats.calls++;
    try { return await call(method, params, { timeoutMs: Math.min(RPC_CALL_TIMEOUT_MS, Math.max(1, deadline - now())) }); } catch (e) { if (e?.limited) limit(method, e.limited); throw e; }
  };

  const run = async jobs => {
    const { method, merge } = jobs[0];
    const at = take(method, merge);
    if (jobs[0].permit) { jobs[0].resolve(at); return; }
    inFlight++;
    let counted = !!merge;
    const count = d => merging.set(merge.key, (merging.get(merge.key) ?? 0) + d), leave = () => { if (counted) { counted = false; count(-1); } };
    if (merge) count(1);
    const slow = merge ? later(() => { leave(); pump(); }, P.slowMs) : null;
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
      slow?.(); leave();
      pump();
    }
  };
  const pump = () => {
    cancel?.(); cancel = null;
    const todo = queue.sort((a, b) => b.priority - a.priority || a.order - b.order), ahead = new Map(), joined = new Set(), orders = todo.filter(j => j.permit);
    standing = orders.length;
    // (who may be here again before the last of the line gives up: all that the line itself has to look at)
    const last = Math.max(...orders.map(j => j.deadline)), soon = standing ? promised().filter(p => p.at <= last) : [];
    let wake = Infinity, line = 0, calls = 0;   // (who stands before the one looked at, and how many calls of any kind wait before it)
    queue = [];
    todo.forEach((j, i) => {
      if (joined.has(j)) return;
      // (in this order: a clock that moves on in between must not put back what may go)
      const free = freeAt(j.method, j.needs), t = now(), full = inFlight >= P.maxInFlight || (j.merge && (merging.get(j.merge.key) ?? 0) >= P.maxMerged);
      if (free <= t && !full && t < j.deadline) {
        const jobs = [j];
        if (j.merge) {
          let keys = j.merge.items.length;
          for (const o of todo.slice(i + 1)) {
            if (joined.has(o) || o.merge?.key !== j.merge.key || keys + o.merge.items.length > j.merge.max) continue;
            keys += o.merge.items.length; joined.add(o); jobs.push(o);
          }
        }
        if (j.permit) standing--;
        run(jobs);
        return;
      }
      // Its turn: when its method opens, behind those before it at the present pace. In the line those are the orders before
      // it, and of the ones told to come back (`promised`) those who will be here again by then; for an order that is not in the
      // line yet, all of them.
      const n = j.merge ? 0 : ahead.get(j.method) ?? 0;
      const place = back => turnOf((j.permit ? line : standing) + back, j.needs);
      const turn = j.permit ? place(soon.filter(p => p.order < j.order && p.at <= j.deadline).length) : Math.max(t, free, after(laneOf(j.method), n + 1), after(all, calls + 1));
      if (turn > j.deadline || t >= j.deadline) {
        let at = turn;
        if (j.permit) standing--;
        if (j.permit || j.line) {
          const back = promised(), p = { order: j.order, at: at = Math.max(t + 1_000, place(j.permit ? back.filter(x => x.order < j.order).length : back.length)) };
          if (promise(j.who ?? p, p) && at <= last) soon.push(p);
        }
        stats.busy++; j.reject(new RpcBusy(at - t));
        return;
      }
      queue.push(j);
      if (!j.merge || !ahead.has(j.merge.key)) calls += 1 + (j.needs?.length ?? 0);
      ahead.set(j.merge?.key ?? j.method, n + 1); if (j.permit) line++;
      wake = Math.min(wake, j.deadline, full ? Infinity : free);   // (a full house: the next answer looks again)
    });
    if (wake < Infinity) cancel = later(pump, Math.max(1, wake - now()));
  };
  const full = priority => queue.length >= (priority > 0 ? P.maxWaiting : P.maxWaiting / 2);
  const enqueue = job => new Promise((resolve, reject) => {
    if (full(job.priority)) { stats.busy++; reject(new RpcBusy(P.windowMs)); return; }
    queue.push({ order: order++, ...job, resolve, reject }); pump();
  });

  const rpc = (method, params, { deadline = now() + RPC_CALL_TIMEOUT_MS, priority = 0, order: line = false } = {}) => {
    if (!/^get[A-Za-z]+$/.test(method) && method !== 'isBlockhashValid' && method !== 'simulateTransaction') return attempt(method, params, deadline);
    const merge = mergeOf(method, params);
    return enqueue({ method: merge?.method ?? method, params, merge, deadline, priority, line });
  };
  rpc.permit = async ({ deadline = now() + RPC_CALL_TIMEOUT_MS, priority = 0, who, needs = [] } = {}) => {
    if (full(priority)) { stats.busy++; throw new RpcBusy(P.windowMs); }   // (a place that is kept stays kept)
    const at = returned(who) ?? order++;   // (told to come back before: the place it had then)
    const taken = await enqueue({ method: 'sendTransaction', permit: true, merge: null, deadline, priority, who, needs, order: at });
    let used = false, kept = false;
    return Object.freeze({
      keep: ms => { if (used || kept || who === undefined) return; kept = true; promise(who, { order: at, at: now() + ms }); },
      send: async (params, before = () => {}, until = now() + RPC_CALL_TIMEOUT_MS) => {
        if (used) throw new Error('rpc: this place was already used');
        await sendIn(until);
        let inside = true; const out = () => { if (inside) { inside = false; sendOut(); } };
        // (no await from here to the call itself)
        try {
          const own = laneOf('sendTransaction');
          if (Math.max(own.until, all.until) > now()) throw new RpcBusy(freeAt('sendTransaction', needs) - now());
          before();
          used = true;
          // (counted when it leaves, not when its place was taken: a 429 may have closed everything in between)
          for (const l of [own, all]) { const i = l.at.indexOf(taken); if (i >= 0) l.at.splice(i, 1); l.at.push(now()); }
        } catch (e) { out(); throw e; }
        const slow = later(out, P.slowMs);
        try { return await attempt('sendTransaction', params, now() + RPC_CALL_TIMEOUT_MS); } finally { slow(); out(); }
      },
    });
  };
  rpc.now = now;
  rpc.stats = () => ({ ...stats, waiting: queue.length, inFlight, promised: promised().length });
  return rpc;
}
