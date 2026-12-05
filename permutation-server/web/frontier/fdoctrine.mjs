// The S1 doctrine table's combat numbers (permutation-rules/src/frontier/doctrine.rs `DOCTRINES_V3`, faction 0..6 = A..F)
// and `Doctrine::dealt_bps`, the damage multiplier the program writes for an arriving host (proc/reveal.rs and
// proc/wide_expedition_reveal.rs: `of_faction_v3(faction).dealt_bps(Posture::Stance(stance), true)`).
// (fix-forecast-doctrine, owner Q-FIF-1 (b)) The march forecast sent × 1.0; it now sends this number. Only the fields
// `dealt_bps` reads are here; permutation-gateway/test/web-frontier-fix-forecast-doctrine.test.mjs reads the Rust
// table and fails when the two differ.

/** Stance ids as the chain numbers them (permutation-rules stance.rs `Stance`: Hold, Assault, Flank, Brace). */
const ASSAULT = 1, FLANK = 2, BRACE = 3;
export const BPS_ONE = 10_000;

/** `{name, drill: {stance, bps} | null, variantBps, arrivalBps}` per faction, A..F. */
export const DOCTRINES_V3 = Object.freeze([
  { name: 'A Wardens of Stone', drill: { stance: BRACE, bps: 11_000 }, variantBps: BPS_ONE, arrivalBps: BPS_ONE },
  { name: 'B Tide', drill: null, variantBps: BPS_ONE, arrivalBps: BPS_ONE },
  { name: 'C Ember', drill: { stance: ASSAULT, bps: 10_500 }, variantBps: BPS_ONE, arrivalBps: 10_500 },
  { name: 'D Verdant', drill: { stance: FLANK, bps: 10_500 }, variantBps: BPS_ONE, arrivalBps: BPS_ONE },
  { name: 'E Lumen', drill: null, variantBps: BPS_ONE, arrivalBps: BPS_ONE },
  { name: 'F Iron', drill: null, variantBps: BPS_ONE, arrivalBps: BPS_ONE },
].map(d => Object.freeze({ ...d, drill: d.drill && Object.freeze(d.drill) })));

/**
 * `Doctrine::dealt_bps(Posture::Stance(stance), arrival)` with the chain's rounding: × variant, × drill in its drilled
 * stance, × arrival on the arrival bell, each step rounded down. `null` for a faction outside the table (the program
 * refuses it: BAD_ACCOUNT).
 */
export function doctrineDealtBps(faction, stance, arrival = true) {
  const d = DOCTRINES_V3[faction];
  if (!d) return null;
  let m = BPS_ONE;
  m = Math.floor((m * d.variantBps) / BPS_ONE);
  if (d.drill && d.drill.stance === stance) m = Math.floor((m * d.drill.bps) / BPS_ONE);
  if (arrival) m = Math.floor((m * d.arrivalBps) / BPS_ONE);
  return m;
}
