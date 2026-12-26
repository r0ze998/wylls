// What the gateway keeps of a client's address: a tag, for as long as the day it is counted in (launch lane 2, 2026-12-26).
//
// Addresses are counted in three places: the operator's book (join-sponsor.mjs: free starts and acts by network and by
// provider, for the operator's day), the quota of a sender nobody can be named for (quota.mjs, for the game day) and the
// request limits (app.mjs: minutes, in memory only). A plain hash hides no address: there are 2^32 IPv4 addresses, and
// whoever has the file can try them all. So a tag is keyed with a random secret. The secret stands in the state file beside
// the counts it was made for, so a restart begins no limit again, and goes with them when their day is over: from then on
// nobody can say which address a count was, this gateway included.
// The address itself is written nowhere, and no saved record and no line of the log has an address or its tag beside a
// player's account; the tags do not even stand in the order in which they came (`put`), which would match the players'.
// What this does not hide: while the day runs, the secret is in the same file, and a count that only one player and only one
// tag have can tell whose tag it is. So that day's file is still to be kept private; when the day is over, both are gone.
// (No import from this repository: scripts/devnet/load/gateway-code.mjs runs the book from its source text.)
import { createHmac, randomBytes } from 'node:crypto';

/** A new secret, for one day's tags. */
export const newSecret = () => randomBytes(32).toString('hex');
export const isSecret = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
/** The tag of `what` under `secret`: 24 hex digits, so that it is never taken for the 16 of an older gateway's plain hash. */
export const tagOf = (secret, what) => createHmac('sha256', secret).update(what).digest('hex').slice(0, 24);
export const isTag = s => /^[0-9a-f]{24}$/.test(s);
/** Puts the keys of `counts` in the order of the alphabet. */
export function sortKeys(counts) { for (const k of Object.keys(counts).sort()) { const v = counts[k]; delete counts[k]; counts[k] = v; } }
/** `counts[key] = value`, a new key at its place in the alphabet. */
export function put(counts, key, value) {
  const isNew = !Object.hasOwn(counts, key);
  counts[key] = value;
  if (isNew) sortKeys(counts);
}
