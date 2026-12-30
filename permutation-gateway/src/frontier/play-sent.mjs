// What the play routes sent (devnet-play-act.mjs), in the relay's state file: after a restart the same bytes are still
// refused, so nothing leaves twice and the operator's book counts it once; and the status of a march or an act sent before
// the restart is answered, where it was 404. An order is written down BEFORE its bytes leave, in the same save that counts
// it in the operator's book. The entries hold the digest and the signature of a public transaction, its name, its time and
// what its status needs: no address of a player, no network address.

/** The last orders of the last day. The replay itself needs minutes only: the chain refuses a blockhash of 150 blocks ago. */
export const PLAY_SENT_KEEP = Object.freeze({ orders: 2_000, ms: 86_400_000 });

const isObject = o => o !== null && typeof o === 'object' && !Array.isArray(o);
const base58 = (v, min, max) => typeof v === 'string' && v.length >= min && v.length <= max && /^[1-9A-HJ-NP-Za-km-z]+$/.test(v);
const count = v => Number.isSafeInteger(v) && v >= 0;
/** One entry as `note` writes it: `{signature, name, at, sponsored?, blockhash?, slot?, lastValid?, spare?}`. */
const fits = (digest, e) => /^[0-9a-f]{64}$/.test(digest) && isObject(e) && base58(e.signature, 64, 88) && typeof e.name === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(e.name) && count(e.at)
  && (e.sponsored === undefined || e.sponsored === true) && (e.blockhash === undefined || base58(e.blockhash, 32, 44)) && (e.slot === undefined || count(e.slot))
  && (e.lastValid === undefined || count(e.lastValid)) && (e.spare === undefined || count(e.spare));

/** The record `store.state.playSent` (digest → entry, the oldest first) over the relay's `store` `{state, save()}`. */
export function playSentRecord(store, { now = Date.now, log = () => {}, keep = PLAY_SENT_KEEP } = {}) {
  const record = () => (isObject(store.state.playSent) ? store.state.playSent : (store.state.playSent = {}));
  const trim = rec => {
    let over = Object.keys(rec).length - keep.orders; const t = now();
    for (const digest in rec) { if (over-- <= 0 && t - rec[digest].at < keep.ms) break; delete rec[digest]; }
  };
  return Object.freeze({
    /** What a restarted gateway starts from: `[digest, entry]`, the oldest first. What is not one of ours is dropped: it costs
     *  an answer about that order, and is no reason to keep the gateway down. */
    entries() {
      const rec = record();
      for (const digest in rec) if (!fits(digest, rec[digest])) delete rec[digest];
      trim(rec);
      return Object.entries(rec);
    },
    /**
     * Write `entry` down, now that its bytes are about to leave. `commit`: the operator's book counts the order and saves
     * both in one go; if it throws, nothing may leave and nothing stays written. Without one (a wallet-paid order) a file that
     * cannot be written is only told to the operator: it costs the answer after a restart, not the order.
     */
    note(digest, entry, commit = null) {
      const rec = record();
      rec[digest] = entry;
      trim(rec);
      if (commit) { try { commit(); } catch (e) { delete rec[digest]; throw e; } return; }
      try { store.save(); } catch (e) { log(`play: an order sent now is not in the state file (${e?.message ?? e}); after a restart its status is unknown`); }
    },
  });
}
