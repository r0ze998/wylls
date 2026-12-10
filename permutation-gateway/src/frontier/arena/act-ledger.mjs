// AI General arena: the daily action count of each General ACROSS ALL WORLDS — owner Q-V703-2 (c), 2026-12-11: the
// 40-a-day allowance is summed per General per UTC day, shared by every relay of every world that serves that General.
//
// Round d (verify-703-delta F-D3): the ledger is APPEND-ONLY and TAMPER-EVIDENT, and it FAILS CLOSED.
//   - one log file per key (`<register>.acts.d/<key>.log`), one line per change: `{n, day, d, prev, h}` with d = +1 (an
//     action counted) or −1 (a reserved count given back), h = sha256(prev | n | day | d | key) and prev the previous
//     line's h (the first line's prev is the key's genesis hash) — a running hash chain;
//   - every read checks the whole chain: a line edited, removed, reordered or not JSON breaks it;
//   - a deleted or truncated file is caught by an ANCHOR: the head `{n, h}` the launcher saw when the world started
//     (in the relay's caps file), and the last head this process wrote;
//   - any break → `ArenaLedgerTampered` (the relay answers 503 for that key only, nothing sent) — never a fresh count.
// One process at a time appends (a lock directory beside the log; a lock older than LOCK_STALE_MS is taken over).
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmdirSync, statSync } from 'node:fs';
import path from 'node:path';

export const LEDGER_SCHEMA = 'wylls-arena-act-ledger-v2';
export const LOCK_STALE_MS = 10_000;
/** The ledger directory of a register (one log per General, and per person). */
export const ledgerFileOf = register => `${register}.acts.d`;
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const sha = s => createHash('sha256').update(s, 'utf8').digest('hex');
const safeKey = key => { if (typeof key !== 'string' || !/^[A-Za-z0-9:_-]{1,120}$/.test(key)) throw new Error(`act ledger: bad key ${key}`); return key.replace(/:/g, '_'); };
export const genesisOf = key => sha(`${LEDGER_SCHEMA}|${key}`);
const lineHash = (prev, n, day, d, key) => sha(`${prev}|${n}|${day}|${d}|${key}`);

export class LedgerTampered extends Error {
  constructor(key, file, why) { super(`the action count of ${key} was changed outside the arena (${file}: ${why})`); this.code = 'ArenaLedgerTampered'; this.key = key; this.file = file; }
}

function withLock(file, fn, { waitMs = 3000, now = Date.now } = {}) {
  const lock = `${file}.lock`, until = now() + waitMs;
  for (;;) {
    try { mkdirSync(lock); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try { if (now() - statSync(lock).mtimeMs > LOCK_STALE_MS) { rmdirSync(lock); continue; } } catch { continue; }
      if (now() > until) throw Object.assign(new Error('act ledger busy'), { code: 'ArenaLedgerBusy' });
      sleep(5);
    }
  }
  try { return fn(); } finally { try { rmdirSync(lock); } catch { /* gone */ } }
}

/** Read and check one key's chain → `{lines, head: {n, h}}`; throws LedgerTampered on any break, or against `anchor`. */
export function readChain(dir, key, anchor = null) {
  const file = path.join(dir, `${safeKey(key)}.log`);
  const lines = [];
  if (existsSync(file)) {
    const text = readFileSync(file, 'utf8');
    if (text.length && !text.endsWith('\n')) throw new LedgerTampered(key, file, 'a cut line');
    let prev = genesisOf(key);
    for (const [i, raw] of text.split('\n').filter(Boolean).entries()) {
      let x;
      try { x = JSON.parse(raw); } catch { throw new LedgerTampered(key, file, `line ${i + 1} is not JSON`); }
      if (x?.n !== i || !Number.isSafeInteger(x.day) || (x.d !== 1 && x.d !== -1) || x.prev !== prev || x.h !== lineHash(prev, x.n, x.day, x.d, key)) throw new LedgerTampered(key, file, `line ${i + 1} breaks the chain`);
      lines.push(x); prev = x.h;
    }
  }
  const head = lines.length ? { n: lines.length, h: lines.at(-1).h } : { n: 0, h: genesisOf(key) };
  if (anchor && anchor.n > 0 && (lines.length < anchor.n || lines[anchor.n - 1].h !== anchor.h)) throw new LedgerTampered(key, file, `shorter than or different from the head ${anchor.n} it had`);
  return { lines, head, file };
}

/**
 * The ledger over directory `dir`. `anchors` (key → {n, h}): heads known when the world started (the caps file).
 * → `{reserve(key, day, cap) → {ok, used}, refund(key, day), used(key, day), head(key)}`; any method throws
 * LedgerTampered (fail closed) or ArenaLedgerBusy.
 */
export function createActLedger(dir, { now = Date.now, anchors = {} } = {}) {
  const seen = new Map();   // key → the last head this process wrote or read
  const check = key => {
    const anchor = [anchors[key], seen.get(key)].filter(Boolean).sort((a, b) => b.n - a.n)[0] ?? null;
    const c = readChain(dir, key, anchor);
    seen.set(key, c.head);
    return c;
  };
  const usedOf = (lines, day) => lines.reduce((s, x) => s + (x.day === day ? x.d : 0), 0);
  const append = (key, c, day, d) => {
    mkdirSync(dir, { recursive: true });
    const n = c.lines.length, prev = c.head.h, h = lineHash(prev, n, day, d, key);
    appendFileSync(c.file, JSON.stringify({ n, day, d, prev, h }) + '\n');
    seen.set(key, { n: n + 1, h });
  };
  return Object.freeze({
    /** Count one action of `key` on UTC `day` unless `cap` is reached. */
    reserve(key, day, cap) {
      mkdirSync(dir, { recursive: true });
      return withLock(path.join(dir, safeKey(key)), () => {
        const c = check(key), used = usedOf(c.lines, day);
        if (used >= cap) return { ok: false, used };
        append(key, c, day, 1);
        return { ok: true, used: used + 1 };
      }, { now });
    },
    /** Give back one reserved count of `key` on `day` (the action was not forwarded). */
    refund(key, day) {
      mkdirSync(dir, { recursive: true });
      return withLock(path.join(dir, safeKey(key)), () => { const c = check(key); if (usedOf(c.lines, day) > 0) append(key, c, day, -1); }, { now });
    },
    used(key, day) { return usedOf(check(key).lines, day); },
    head(key) { return readChain(dir, key).head; },
  });
}
