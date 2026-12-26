// DEVNET PLAY, a player who started with the BROWSER KEY (fbrowserkey.mjs) — THE ORDER KEY'S 30 DAYS (launch-lane3, 2026-12-26).
//
// The Join names this browser's second key as the one that moves the village, for 30 days at most (the program's
// proc/citizen.rs, MAX_SESSION_SECS). After that the world refuses every order, for whoever plays daily in the middle of a
// game. The first key, which stays in this browser as well, can name the same second key again with a later end: the
// SetSession a wallet player's page has always sent, through the same relay, its fee paid by the operator like an order's.
// No key is made, moved or removed, and nothing is written in the browser.
//
//   * by itself while the page is open, from a week before the end — or whenever the page is opened again: the program takes
//     it after the end too, so nobody who stayed away is shut out;
//   * an order pressed after the end waits for it, and is refused in words when it cannot be done now;
//   * only while the key the world knows is this browser's own: a village that another key moves is never taken back;
//   * one at a time, and after a refusal not before the time it names, else RENEW_EVERY_MS.
// When: here. The transaction, and the words: controller.mjs `keyRenewal`, `keyWait`. (An AI resident keeps its key by the
// same rule: workstreams/13-citizens/resident/devnet/orderkey.mjs.)
import { againAt, againPart } from './fagain.mjs';

/** From how long before its end the key is renewed by itself, and from when on an order no longer leaves with it (seconds). */
export const RENEW_FROM_S = 7 * 86_400, ENDS_S = 60;
/** By itself again after a try that failed and named no time, and the least wait after any (milliseconds). */
export const RENEW_EVERY_MS = 600_000, RENEW_LEAST_MS = 30_000;

/**
 * `ends()`: the key the world knows for this village and when it stops working, `{key, at}` (unix seconds), null when there is
 * nothing this page may renew; `now()`: the world's clock; `renew()`: one SetSession followed to its end, `{ok: true, set:
 * {key, at}}` or its refusal.
 */
export function createKeyRenewal({ ends, now, renew, wall = Date.now }) {
  let running = null, told = null, from = 0, set = null;   // (`set`: the end this page gave a key; the world's record shows it a little later)
  const left = () => { const e = ends(); return e === null ? Infinity : Math.max(e.at, set?.key === e.key ? set.at : 0) - now(); };
  const once = () => (running ??= Promise.resolve().then(renew).catch(e => ({ ok: false, code: e?.code ?? 'Error' })).then(r => {
    const at = againAt(r, wall()) ?? (r.retryIn > 0 ? Math.ceil(wall() / 1000) + r.retryIn : 0);
    running = null; told = at;
    if (r.ok) set = r.set; else from = Math.max(wall() + RENEW_LEAST_MS, at ? at * 1000 : wall() + RENEW_EVERY_MS);
    return r;
  }));
  return Object.freeze({
    /** At every reading of the player's record: by itself, and nobody is told. → the renewal that began or runs, else null. */
    look: () => (left() < RENEW_FROM_S && wall() >= from ? once() : null),
    /** Whether an order has to wait for `ready`. */
    over: () => left() < ENDS_S,
    /** null once the key works again; else why the order that waited cannot go, with the time the operator names. */
    async ready() {
      const r = told > wall() / 1000 ? { retryAt: told } : await once();
      return r.ok ? null : { ok: false, code: r.code === 'SponsorActOff' ? r.code : 'SponsorActSessionExpired', ...againPart(r) };
    },
  });
}
