// The living map's turn ledger (workstream 07, living/): what the viewer's own village made in a turn, counted from
// what the page saw its stores do.
//
// A village's stores grow by the second (holding.rs: an accrual a store), not by the turn: nothing is carried
// anywhere when a turn changes, and nothing here says so. But a turn is the game's own beat, and what a village made
// in the one that just ended is a true number: the sum of what each store grew by while that turn ran. The ledger is
// given the stores once a second or so and keeps that sum, a turn at a time:
//   - only growth is counted (a store that fell — the workshop's ore, a store spent on an order — made nothing);
//   - a jump between two different records is not growth (an order landed: the record was written anew), so the
//     samples of one record are only compared with samples of the same record;
//   - two samples far apart are not compared either (the page was hidden, or away): what grew unseen is not told;
//   - a turn the page did not watch whole is not told at all (half a turn's sum would be read as a poor turn).
//     Watched whole: from its start — the page was already looking a moment before the turn began, or looked within
//     its first seconds — and without a gap: every look in it, and the first look after it, came a moment after the
//     look before. A turn in which the page was away for a while, or whose end it did not see, is not whole.
// Pure: a function of the samples it is given.

/** A turn whose first sample came this many chain seconds or less after it began was watched from its start (whatever came before). */
export const WATCHED_FROM = 12;
/** Two samples farther apart than this many chain seconds are not compared (a sample a second at twenty times the clock is twenty apart). */
export const MAX_GAP = 90;
/** How many turns the ledger keeps. */
const KEEP = 4;

/**
 * `sample(bell, into, key, values)`: the stores now — `bell` the turn, `into` chain seconds since it began, `key` what
 * names the record the stores are read from (it changes when an order rewrites the record), `values` thousandths by
 * store. `turn(bell)`: `{whole, gains: [thousandths by store]}` for a turn, or null for one never sampled — `whole`
 * as far as the looks so far say: asked of a turn that has ended, after the first look of the next.
 * `bellSecs`: a turn's length in chain seconds.
 */
export function createLedger({ bellSecs = 600 } = {}) {
  let last = null;
  const turns = new Map();
  return {
    sample(bell, into, key, values) {
      if (!Number.isInteger(bell) || !Array.isArray(values)) return;
      const at = bell * bellSecs + (Number(into) || 0), step = last ? at - last.at : null, near = step !== null && step >= 0 && step <= MAX_GAP;
      // (a look far from the one before it: what grew between the two was not seen, so the turn of the look before —
      // the page was away for its end, or for some of its middle — is not whole. A clock set back a moment is no gap)
      if (step !== null && !(Math.abs(step) <= MAX_GAP)) { const was = turns.get(last.bell); if (was) was.whole = false; }
      let t = turns.get(bell);
      if (!t) {
        // (watched from its start: the last look was just before the turn began, or this one is within its first seconds)
        t = { whole: Number(into) <= WATCHED_FROM || (near && last.bell === bell - 1), gains: values.map(() => 0) };
        turns.set(bell, t);
        for (const b of [...turns.keys()]) if (b < bell - KEEP) turns.delete(b);
      }
      // (the same record, a moment apart: what grew between the two looks was made — in this turn, to within the
      // moment the look across a turn's change spans)
      if (near && last.key === key && last.values.length === values.length) {
        values.forEach((v, i) => { const d = Number(v) - last.values[i]; if (d > 0) t.gains[i] += d; });
      }
      last = { bell, at, key, values: values.map(Number) };
    },
    turn(bell) { const t = turns.get(bell); return t ? { whole: t.whole, gains: [...t.gains] } : null; },
  };
}

/**
 * What to tell of a turn's gains (`gains`: thousandths by store; `order`: the stores' names by index): the stores
 * that made at least a tenth of a unit, the largest first, at most `most` of them — `[{store, resource, n}]`, `n` in
 * whole units as the stores' own strip counts them, and to one decimal below one (a workshop's 0.7 arms a turn is
 * not nothing). (Below ten it was to one decimal: 「+7.4」 beside a strip that says 712 — the third critique round.)
 */
export function ledgerLines(gains, order, { most = 4 } = {}) {
  const out = [];
  (gains ?? []).forEach((g, i) => {
    const units = Number(g) / 1000;
    if (!(units >= 0.1) || !order?.[i]) return;
    out.push({ store: i, resource: order[i], n: units >= 1 ? Math.floor(units) : Math.floor(units * 10) / 10 });
  });
  // (the largest first; equal makings stay in the stores' own order, as they were read: a sort keeps what it does not move)
  return out.sort((a, b) => b.n - a.n).slice(0, most);
}
