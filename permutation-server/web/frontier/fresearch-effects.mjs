// The era-1 research effects a village's numbers carry (Q-FPK507-2 (a), owner 2026-12-06 07:06): masonry (build time
// −10 %) and bronze (training ore −10 %), and the techs a village has in effect. A leaf module (no imports) so the
// page's price and time tables (fland.mjs, hud/rulebook.mjs) can read the same rule the research card uses
// (flocalplay-research.mjs re-exports everything here). Pinned against the Rust by web-frontier-research-costs.test.mjs:
//
//   buildSecsWith       permutation-rules/src/frontier/research.rs  build_secs: secs × (10,000 − 1,000) / 10,000, rounded
//                       down, when the techs hold MASONRY (bit 1); called by proc/holding.rs build and proc/wide_economy.rs
//                       for every non-intro build (buildings, walls, promotion); the 60-second first build is not scaled
//   trainOreWith        research.rs  train_cost: the ORE item (milli) × 9,000 / 10,000, rounded down, with BRONZE (bit 2);
//                       food, gold and arms unchanged (D-research-slice-plan-8)
//   villageMaskOf       Holding RSV_1258 (research::VillageResearch::from_le)
//   effectiveTechs      research::VillageResearch::effective (the techs only for the nation stamped in the mask)

export const MASONRY = 1;
export const BRONZE = 2;
export const MASONRY_BUILD_BPS = 1000;
export const BRONZE_ORE_BPS = 1000;
const BPS_ONE = 10_000;
const has = (techs, t) => ((Number(techs) || 0) & (1 << t)) !== 0;

/** Masonry: a build's seconds (rounded down). */
export const buildSecsWith = (techs, secs) => (has(techs, MASONRY) ? Math.floor((secs * (BPS_ONE - MASONRY_BUILD_BPS)) / BPS_ONE) : secs);
/** Bronze: a training cost's ore, in milli (rounded down). */
export const trainOreWith = (techs, ore) => (has(techs, BRONZE) ? Math.floor((ore * (BPS_ONE - BRONZE_ORE_BPS)) / BPS_ONE) : ore);
/**
 * A training cost in whole units (kernel order, ore at index 3) as the program charges it with `techs`: the ore item
 * through trainOreWith in milli, back in units (so it may carry a fraction: 23 ore → 20.7). Null stays null.
 */
export const trainCostWith = (techs, cost) => {
  if (!Array.isArray(cost) || !has(techs, BRONZE)) return cost;
  const c = [...cost];
  c[3] = trainOreWith(techs, Math.round(Number(c[3]) * 1000)) / 1000;
  return c;
};

/** Village mask (Holding RSV_1258): techs bits 0–11, nation + 1 bits 12–14, the banked-science cut bit 15. */
export const HOLDING_RESEARCH_OFFSET = 1258;
export function villageMaskOf(holdingBytes) {
  if (!(holdingBytes instanceof Uint8Array) || holdingBytes.length < HOLDING_RESEARCH_OFFSET + 2) return null;
  const m = holdingBytes[HOLDING_RESEARCH_OFFSET] | (holdingBytes[HOLDING_RESEARCH_OFFSET + 1] << 8);
  const f = (m >> 12) & 7;
  return { techs: m & 0x0fff, nation: f === 0 || f > 6 ? null : f - 1, rebased: (m & 0x8000) !== 0 };
}
/** The techs in effect for a village of `faction` (gated by the stored nation: a captured village plays without them). */
export const effectiveTechs = (mask, faction) => (mask && mask.nation === faction ? mask.techs : 0);
/** The techs in effect at holding `h` (the herald's decoded holding, its non-enumerable researchMask). */
export const holdingTechs = (h, faction = h?.faction) => effectiveTechs(h?.researchMask ?? null, faction);
