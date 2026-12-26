// THE 30 DAYS OF THE KEY AN AI RESIDENT'S ORDERS ARE SIGNED WITH (launch-lane3, 2026-12-26). The Join names the resident's
// session key for 30 days at most (the program's proc/citizen.rs, MAX_SESSION_SECS); then the gateway refused every order and
// the resident stopped for good, all residents of a world about a month after its opening. Its wallet key, which is here as
// well, can name the same session key again with a later end (SetSession, transport.mjs `renewKey`): when, and how often, is
// the page's own rule for a player without a wallet (permutation-server/web/frontier/fkeyrenew.mjs) — by itself from a week
// before the end, one at a time, after a refusal not before the time it names, and only while the key the world knows is
// this resident's own.
//
// While the key has ended nothing is signed with it: the resident waits, and asks for the renewal again.
import { createKeyRenewal } from '../../../../permutation-server/web/frontier/fkeyrenew.mjs';
import { SESSION_SECONDS } from '../local/brain.mjs';

/** How often a resident whose key has ended looks at its own record while it waits (ms). */
export const ENDED_LOOK_MS = 60_000;
/** An order that met an ended key (the first look after a long pause): not signed, not sent, no hold; the next look renews the key first. */
const KEY_ENDED = Object.freeze({ outcome: 'refused', code: 'ResidentKeyEnded', signature: null, notSent: true, passing: true, detail: 'the session key has ended: it is given a later end before the next order' });

/**
 * `session`: the resident's session key (address); `observe()`: one look (observe.mjs with `orderKey`); `seen()`: the last
 * one; `renew(end)`: transport.mjs `renewKey`. → `{over(), keep(), guard(send)}`: `over()`: no order may leave now; `keep()`:
 * before a turn's decision, → whether it may be made (false: this look went to the key, or it has ended and cannot be renewed
 * yet); `guard(send)`: `send`, which an ended key never reaches.
 */
export function createOrderKey({ session, observe, seen, renew, log = () => {}, now = () => Date.now() }) {
  const key = createKeyRenewal({
    ends: () => { const k = seen()?.orderKey; return k?.key === session ? k : null; },
    now: () => seen().nowSecs, wall: now,
    renew: async () => {
      const at = seen().nowSecs + SESSION_SECONDS, r = await renew(at), ok = r.outcome === 'landed';
      log('key', { what: ok ? 'renewed' : 'not-renewed', ...(ok ? { until: new Date(at * 1000).toISOString() } : { outcome: r.outcome, code: r.code ?? null, detail: r.detail ?? null }) });
      return ok ? { ok, set: { key: session, at } } : { ok, ...(Number.isSafeInteger(r.untilMs) ? { retryAt: Math.ceil(r.untilMs / 1000) } : {}), ...r };
    },
  });
  return Object.freeze({
    over: key.over,
    guard: send => async (order, opts) => (key.over() ? KEY_ENDED : send(order, opts)),
    async keep() {
      if (key.over()) await observe().catch(() => null);   // (its record again: the turn's own look is not made while it waits)
      const asked = key.look();
      if (asked) { await asked; return false; }
      return !key.over();
    },
  });
}
