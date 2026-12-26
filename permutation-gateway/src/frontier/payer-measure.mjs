// What ONE order takes from its fee payer is measured around a simulation: the larger of two balance readings, so that a
// top-up landing in between can never hide a drain, less the balance the simulation leaves. Another order of the same payer
// that lands in between (somebody's act while a newcomer joins) is counted in as well, and an honest order looks too dear:
// 400 "relay refused". So "too dear" is measured again, a little later. A real drain does not go away: it is believed at
// once when nothing else moved around it, or when two measurements in a row say the same. Used by routes/relay.mjs and
// devnet-play-act.mjs; no import on purpose.

/** At most this many measurements, and the time between two of them: a slot or two, so that what landed is seen by every read. */
export const MEASURE_TRIES = 3, MEASURE_PAUSE_MS = 500;

/**
 * `take()` → one measurement `{pre, post, alone?}`: the larger reading, the balance after the simulation (null: it said
 * none), and whether the readings show that nothing else moved the balance. → the one to go by: one in which the payer loses
 * at most `most`, or else the last, for the caller to refuse. What `take` throws passes.
 */
export async function measureOrder(take, most, { pause = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  let told = null;
  for (let tries = MEASURE_TRIES; ; tries--) {
    const m = await take();
    const lost = m.post === null || m.post === undefined ? null : m.pre - m.post;
    if (lost === null || lost <= most || m.alone || lost === told || tries <= 1) return m;
    told = lost;
    await pause(MEASURE_PAUSE_MS);
  }
}
