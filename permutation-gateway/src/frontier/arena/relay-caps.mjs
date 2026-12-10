// AI General arena: the fair-play caps INSIDE a General's relay (owner Q-V703-1 (b), 2026-12-11). The launcher writes
// one caps file per relay of an `--ai-generals` world and starts the relay with `--arena-caps <file>`;
// local-play-relay-server.mjs asks this gate before a route runs, so a General that calls its relay port directly —
// not through its proxy — meets the same 20 s staleness window and the same daily allowance, the latter summed across
// all worlds of the register (act-ledger.mjs). The person's relay gets a caps file too (Q-AIM-8: the same daily
// allowance, no staleness window for a page). Events: event-log.mjs (per-type counts, capped lines).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ARENA_FAIRPLAY, createFairPlayGate } from './fairplay.mjs';
import { createActLedger } from './act-ledger.mjs';
import { createEventLog } from './event-log.mjs';

export const ARENA_CAPS_SCHEMA = 'wylls-arena-relay-caps-v1';
const abs = p => typeof p === 'string' && path.isAbsolute(p) && !p.includes('\0');

/** Validate a caps object: `{schema, id, ledgerKey, person, limits, ledger, dir}`; throws on anything else. */
export function arenaCaps(c) {
  const bad = m => { throw new Error(`arena caps: ${m}`); };
  if (c?.schema !== ARENA_CAPS_SCHEMA) bad('schema');
  if (typeof c.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(c.id)) bad('id');
  if (typeof c.ledgerKey !== 'string' || !c.ledgerKey || c.ledgerKey.length > 120) bad('ledgerKey');
  if (!abs(c.ledger) || !abs(c.dir)) bad('ledger and dir must be absolute paths');
  const l = c.limits ?? {};
  if (!(Number.isSafeInteger(l.actionTimeoutMs) && l.actionTimeoutMs > 0) || !(Number.isSafeInteger(l.actsPerDay) && l.actsPerDay >= 0) || !(l.timeoutShareFlag >= 0 && l.timeoutShareFlag <= 1)) bad('limits');
  return Object.freeze({ schema: c.schema, id: c.id, ledgerKey: c.ledgerKey, person: c.person === true, limits: Object.freeze({ ...l }), ledger: c.ledger, dir: c.dir });
}

export const readArenaCaps = file => arenaCaps(JSON.parse(readFileSync(file, 'utf8')));

/** The relay's gate for one caps object: `before(path)` → null | {status, error, detail, retryAt?} (fairplay.mjs shape). */
export function createRelayArenaGate(caps, { now = () => Date.now() } = {}) {
  const c = arenaCaps(caps);
  const ledger = createActLedger(c.ledger, { now });
  const log = createEventLog({ dir: c.dir, id: c.id });
  const gate = createFairPlayGate({ generalId: c.id, limits: c.limits, now, onEvent: e => log.write({ ...e, at: now(), via: 'relay' }),
    daily: { spend: day => ledger.spend(c.ledgerKey, day, c.limits.actsPerDay).ok } });
  // (verify-703-delta: a ledger that cannot be written — its lock held, its file unwritable — must not end the relay
  //  process (the throw escaped the request handler). The action is refused, nothing is sent, the relay stays up.)
  return Object.freeze({ ...gate, before(path) {
    try { return gate.before(path); } catch (e) {
      log.write({ general: c.id, type: 'ledger-fault', at: now(), via: 'relay' });
      return { status: 503, error: 'ArenaLedgerUnavailable', detail: 'the daily count could not be written; nothing was sent — try again' };
    }
  } });
}

/** The caps object the launcher writes for a General (`id` = General ID) or the person (`id` = 'person'). */
export function capsFor({ id, ledgerKey, person = false, limits = ARENA_FAIRPLAY, ledger, dir }) {
  return arenaCaps({ schema: ARENA_CAPS_SCHEMA, id, ledgerKey, person,
    limits: person ? { ...limits, actionTimeoutMs: Number.MAX_SAFE_INTEGER } : { ...limits }, ledger, dir });
}
