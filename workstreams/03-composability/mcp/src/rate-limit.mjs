// (2026-11-20, ③ public exposure) Rate limits and quotas for the MCP servers. Pure: no I/O, no timers; the clock is
// the caller's. Memory is bounded: past `maxKeys` the least recently used key is forgotten (it starts again with a
// full allowance) — never the whole table at once, so spraying new keys cannot reset everyone's limit (http.mjs's
// older per-address limiter clears the whole table at 10 000 addresses; it is left as it was, see PUBLIC-EXPOSURE.md).
//
// TokenBuckets: `burst` calls at once, then one every `everySecs` per key (the same shape as http.mjs and server.mjs).
// `giveBack` returns what a caller took for something that did not count (never above the burst); `drain` counts something
// that has happened already; `left` and `wait` only look.
// DailyQuota: at most `perDay` units per key per UTC day.
// Both take a `cost` (whole units ≥ 1): a heavier tool spends more of the allowance.

/** The `burst/everySecs` text of a setting (e.g. "30/1", "10/0.5"), or null. */
export function parseRate(text) {
  const m = /^(\d{1,6})\/(\d{1,5}(?:\.\d{1,3})?)$/.exec(String(text ?? ''));
  if (!m) return null;
  const burst = Number(m[1]);
  const everySecs = Number(m[2]);
  if (!(burst >= 1) || !(everySecs > 0)) return null;
  return { burst, everySecs };
}

const unitCost = cost => (Number.isInteger(cost) && cost >= 1 ? cost : 1);

/** Least-recently-used bounded map: a touched key moves to the end; the first key is the oldest. */
class Lru {
  constructor(max) { this.max = max; this.m = new Map(); }
  get(k) { const v = this.m.get(k); if (v !== undefined) { this.m.delete(k); this.m.set(k, v); } return v; }
  set(k, v) { this.m.delete(k); this.m.set(k, v); while (this.m.size > this.max) this.m.delete(this.m.keys().next().value); }
  get size() { return this.m.size; }
}

export class TokenBuckets {
  /** @param {{burst: number, everySecs: number, now?: () => number, maxKeys?: number}} o  now in ms */
  constructor({ burst, everySecs, now = Date.now, maxKeys = 10_000 }) {
    if (!(Number.isInteger(burst) && burst >= 1) || !(everySecs > 0)) throw new Error('TokenBuckets: burst ≥ 1 and everySecs > 0');
    this.burst = burst; this.everySecs = everySecs; this.now = now; this.keys = new Lru(maxKeys);
  }

  #now(key) {
    const t = this.now() / 1000;
    const b = this.keys.get(key) ?? { tokens: this.burst, t };
    b.tokens = Math.min(this.burst, b.tokens + (t - b.t) / this.everySecs);
    b.t = t;
    return b;
  }
  #wait(b, cost) { return b.tokens < cost ? Math.max(1, Math.ceil((cost - b.tokens) * this.everySecs)) : 0; }

  /** Spend `cost` for `key`: {ok: true} or {ok: false, retryAfterSecs} (nothing spent when refused). */
  take(key, cost = 1) {
    const c = unitCost(cost), b = this.#now(key), retryAfterSecs = this.#wait(b, c);
    this.keys.set(key, b);
    if (retryAfterSecs) return { ok: false, retryAfterSecs };
    b.tokens -= c;
    return { ok: true };
  }

  /** What `key` could spend now, and the seconds until it could spend `cost` (0: now). Nothing is spent or remembered. */
  left(key) { return this.#now(key).tokens; }
  wait(key, cost = 1) { return this.#wait(this.#now(key), unitCost(cost)); }

  /** Takes `cost` from `key`, or what there is of it: whoever goes on gets nothing back meanwhile. */
  drain(key, cost = 1) {
    const b = this.#now(key);
    b.tokens = Math.max(0, b.tokens - unitCost(cost));
    this.keys.set(key, b);
  }

  /** Returns `cost` to `key`, never above the burst (a forgotten key has it all already). */
  giveBack(key, cost = 1) {
    const b = this.keys.get(key);
    if (b) b.tokens = Math.min(this.burst, b.tokens + unitCost(cost));
  }

  get size() { return this.keys.size; }
}

/**
 * The wider network of a limit bucket (audit.mjs addressBucket): an IPv6 /64 belongs to its /48, the largest block that
 * one site commonly holds (65,536 of the /64s); an IPv4 address stands alone (its neighbours are strangers).
 */
export function wideNetwork(bucket) {
  const m = /^([0-9a-f]{1,4}:[0-9a-f]{1,4}:[0-9a-f]{1,4}):[0-9a-f]{1,4}::\/64$/.exec(String(bucket));
  return m ? `${m[1]}::/48` : String(bucket);
}

const DAY_MS = 86_400_000;

export class DailyQuota {
  /** @param {{perDay: number, now?: () => number, maxKeys?: number}} o */
  constructor({ perDay, now = Date.now, maxKeys = 10_000 }) {
    if (!(Number.isInteger(perDay) && perDay >= 1)) throw new Error('DailyQuota: perDay ≥ 1');
    this.perDay = perDay; this.now = now; this.keys = new Lru(maxKeys);
  }

  /** Spend `cost` for `key` today (UTC): {ok, remaining, resetAt (ms)}; nothing spent when refused. */
  take(key, cost = 1, perDay = this.perDay) {
    const c = unitCost(cost);
    const t = this.now();
    const day = Math.floor(t / DAY_MS);
    const resetAt = (day + 1) * DAY_MS;
    const q = this.keys.get(key);
    const used = q && q.day === day ? q.used : 0;
    if (used + c > perDay) { this.keys.set(key, { day, used }); return { ok: false, remaining: perDay - used, resetAt, retryAfterSecs: Math.max(1, Math.ceil((resetAt - t) / 1000)) }; }
    this.keys.set(key, { day, used: used + c });
    return { ok: true, remaining: perDay - used - c, resetAt };
  }
}

/** (2026-12-26) A log that callers cannot fill: `burst` lines at once, then one every `everySecs`; the next line that is written says how many were left out. */
export function limitedLog(log, { burst = 40, everySecs = 60, now = Date.now } = {}) {
  const lines = new TokenBuckets({ burst, everySecs, now, maxKeys: 1 });
  let left = 0;
  return m => {
    if (!lines.take('all').ok) { left++; return; }
    const n = left; left = 0;
    log(n ? `${m} (${n} lines before this one were left out)` : m);
  };
}
