// AI General arena: the fair-play caps INSIDE a General's relay (owner Q-V703-1 (b), 2026-12-11). The launcher writes
// one caps file per relay of an `--ai-generals` world and starts the relay with `--arena-caps <file>`;
// local-play-relay-server.mjs asks this gate before a route runs, so a General that calls its relay port directly —
// not through its proxy — meets the same 20 s staleness window and the same daily allowance, the latter summed across
// all worlds of the register (act-ledger.mjs). The person's relay gets a caps file too (Q-AIM-8: the same daily
// allowance, no staleness window for a page). Events: event-log.mjs (per-type counts, capped lines).
// F-D2 (fix-703-fd): the gate reads a submit's body BEFORE it counts — only the relay wallet's own signed order
// (order-owner.mjs) is counted, timed out or logged, and the day's count is kept only when the route accepted it.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ARENA_FAIRPLAY, createFairPlayGate, routeStep } from './fairplay.mjs';
import { orderOwnerOf, walletKeyOf } from './order-owner.mjs';
import { createActLedger, LedgerTampered } from './act-ledger.mjs';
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
  // (F-D3: the head of this key's ledger chain when the world started — a later shorter or different chain is tampering;
  //  `{tampered}`: the launcher already found the chain broken → this relay refuses every counted action)
  const a = c.ledgerAnchor ?? null;
  if (a !== null && !(typeof a.tampered === 'string' || (Number.isSafeInteger(a.n) && a.n >= 0 && /^[0-9a-f]{64}$/.test(a.h)))) bad('ledgerAnchor');
  return Object.freeze({ schema: c.schema, id: c.id, ledgerKey: c.ledgerKey, person: c.person === true, limits: Object.freeze({ ...l }), ledger: c.ledger, dir: c.dir,
    ledgerAnchor: a === null ? null : Object.freeze({ ...a }) });
}

export const readArenaCaps = file => arenaCaps(JSON.parse(readFileSync(file, 'utf8')));

/**
 * The relay's gate for one caps object and the relay's own pinned `wallet` (base58; F-D2: the key whose signed orders
 * are this General's — without it no submit is ever counted or passed). Two steps, as fairplay.mjs:
 *   `before(path, body)` → null | `{status, error, detail, retryAt?}` (answer it, run nothing) | `{ticket}` (run the
 *     route, then `settle`). A submit's body is read by order-owner.mjs first: one that is not this wallet's own signed
 *     transaction is refused 403 ArenaOrderNotOwn before anything is counted or logged.
 *   `settle(ticket, accepted)` → the route answered 2xx (`accepted`): the action is logged; otherwise the reserved
 *     count of the day is given back to the ledger (a −1 line). Never throws.
 */
// `scriptedOwner` (body → {ok, digest}): ONLY for scripted runs without keys (scripts/ai-general-walkthrough.mjs, the CLI
// test) — it stands in for the signature check; local-play-relay-server.mjs never passes it (it passes its `wallet`).
export function createRelayArenaGate(caps, { now = () => Date.now(), wallet = null, scriptedOwner = null } = {}) {
  const c = arenaCaps(caps);
  const key = wallet === null ? null : walletKeyOf(wallet);
  const ownerOf = typeof scriptedOwner === 'function' ? scriptedOwner : body => (key ? orderOwnerOf(body, key) : { ok: false, why: 'no-wallet' });
  const ledger = createActLedger(c.ledger, { now, anchors: c.ledgerAnchor?.n !== undefined ? { [c.ledgerKey]: c.ledgerAnchor } : {} });
  const tamperedAtStart = () => { if (c.ledgerAnchor?.tampered) throw new LedgerTampered(c.ledgerKey, c.ledger, c.ledgerAnchor.tampered); };
  const spend = day => { tamperedAtStart(); return ledger.reserve(c.ledgerKey, day, c.limits.actsPerDay).ok; };
  const refund = day => { tamperedAtStart(); ledger.refund(c.ledgerKey, day); };
  const log = createEventLog({ dir: c.dir, id: c.id });
  const gate = createFairPlayGate({ generalId: c.id, limits: c.limits, now, onEvent: e => log.write({ ...e, at: now(), via: 'relay' }),
    daily: { spend, refund } });
  const ledgerFault = e => {
    // (F-D3: a ledger changed outside the arena fails CLOSED for this key, with words the operator can act on)
    if (e?.code === 'ArenaLedgerTampered') {
      log.write({ general: c.id, type: 'ledger-tampered', at: now(), via: 'relay' });
      return { status: 503, error: 'ArenaLedgerTampered', detail: `${e.message} — this one's counted actions are refused until the operator restores the ledger or starts it again on purpose` };
    }
    log.write({ general: c.id, type: 'ledger-fault', at: now(), via: 'relay' });
    return { status: 503, error: 'ArenaLedgerUnavailable', detail: 'the daily count could not be written; nothing was sent — try again' };
  };
  // (verify-703-delta: a ledger that cannot be written — its lock held, its file unwritable — must not end the relay
  //  process (the throw escaped the request handler). The action is refused, nothing is sent, the relay stays up.)
  return Object.freeze({ ...gate,
    before(path, body = null) {
      const r = routeStep(path);
      const order = r?.step === 'submit' ? ownerOf(body) : null;
      try { return gate.before(path, order); } catch (e) { return ledgerFault(e); }
    },
    settle(ticket, accepted) {
      try { gate.settle(ticket, accepted); } catch (e) { ledgerFault(e); }
    },
  });
}

/** The caps object the launcher writes for a General (`id` = General ID) or the person (`id` = 'person'). */
export function capsFor({ id, ledgerKey, person = false, limits = ARENA_FAIRPLAY, ledger, dir, ledgerAnchor = null }) {
  return arenaCaps({ schema: ARENA_CAPS_SCHEMA, id, ledgerKey, person,
    limits: person ? { ...limits, actionTimeoutMs: Number.MAX_SAFE_INTEGER } : { ...limits }, ledger, dir, ledgerAnchor });
}
