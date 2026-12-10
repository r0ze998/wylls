// AI General arena: the daily action count of each General ACROSS ALL WORLDS — owner Q-V703-2 (c), 2026-12-11: the
// 40-a-day allowance is summed per General per UTC day in a ledger file beside the operator's register
// (`<register>.acts.json`), shared by every relay of every world that serves that General. One process at a time
// changes it (a lock directory beside it; a lock older than LOCK_STALE_MS is taken over), each change is written whole
// (temp file + rename). Old days are dropped.
import { mkdirSync, readFileSync, renameSync, rmdirSync, statSync, writeFileSync } from 'node:fs';

export const LEDGER_SCHEMA = 'wylls-arena-act-ledger-v1';
export const LOCK_STALE_MS = 10_000;
export const ledgerFileOf = register => `${register}.acts.json`;
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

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

export function createActLedger(file, { now = Date.now } = {}) {
  const read = () => { try { const j = JSON.parse(readFileSync(file, 'utf8')); return j?.schema === LEDGER_SCHEMA ? j : null; } catch { return null; } };
  return Object.freeze({
    /** Count one action of `key` on UTC `day` unless `cap` is reached: → `{ok, used}`. */
    spend(key, day, cap) {
      return withLock(file, () => {
        const j = read() ?? { schema: LEDGER_SCHEMA, days: {} };
        for (const d of Object.keys(j.days)) if (Number(d) < day - 1) delete j.days[d];
        const today = (j.days[day] ??= {});
        const used = today[key] ?? 0;
        if (used >= cap) return { ok: false, used };
        today[key] = used + 1;
        const tmp = `${file}.tmp-${process.pid}`; writeFileSync(tmp, JSON.stringify(j)); renameSync(tmp, file);
        return { ok: true, used: used + 1 };
      }, { now });
    },
    used(key, day) { return read()?.days?.[day]?.[key] ?? 0; },
  });
}
