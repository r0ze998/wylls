// ⑬ resident: PERSONALITIES (p2-ai-residents-chronicle, 2026-12-23). An archetype is a small table of weights laid over
// the resident's own candidates — the same orders, the same holds, the same rule that picks the highest score. It makes
// the six nations of a world play differently (and read differently in their chronicle voice, narrator.mjs) without a
// model and without a new order. KEY-FREE and pure: no file, no socket, no clock.
//
// OFF by default: a resident with no archetype decides exactly as before (the candidates are not touched). An archetype
// is the operator's setting (scripts/devnet/ai-supervisor config `archetype`, the clients' `--archetype`); it can be
// changed between runs — unlike the goal, which a state directory keeps.
//
// How it compares with what open 4X games do (links in reports/p2-ai-residents-chronicle-1223.md):
//   Unciv      Personalities.json: per-nation focus values (Military, Science, Expansion, …) that scale the AI's own scores;
//   Freeciv    ai traits (expansionist, trader, aggressive, builder) that bias the default AI's wants;
//   0 A.D.     Petra: a personality triple (aggressive, cooperative, defensive) drawn once and read by every manager.
// All three keep ONE decision code and vary weights; so does this. None lets a personality break a rule: here a held
// candidate stays held (a weight never un-holds an order), as winaware.mjs's flag weights.
//
// The weights are ADDED to a candidate's score (brain.mjs: a plan's next build scores growth 1.0 + 0.1; a build in the
// plan 0.7; another build 0.4; Train from idle stock ≤ 0.23; Muster 0.12; Harvest ≤ 0.13; ResearchPledge 0.3; a land
// tile for growth 0.45, to repair the village's reach 1.55; WideClaim 1.6; an expedition 1.5):
//   build.<Resource>  +0.45 lifts a preferred building IN the plan (0.7) above the plan's next (1.1) and leaves one
//                     outside the plan (0.4 → 0.85) under it: the personality reorders the plan, it does not replace it;
//   train / muster    above the next build when the weight passes ~1.0 (a raider trains before it builds; a fortifier
//                     forms its guard first);
//   research / apply  a scholar pledges idle Science before the next build;
//   tile              an expansionist claims a growth tile before the next build.
// `goal` overrides the goal's own horizon and reserve for that resident (goals.mjs: planDepth, reserve) — never its
// growth / use weights, which stay the owner's goal.
export const ARCHETYPES = Object.freeze({
  expansionist: Object.freeze({
    words: 'spread: plan further ahead, keep little in reserve, take land before anything else',
    goal: Object.freeze({ planDepth: 3, reserve: 30 }),
    weights: Object.freeze({ build: Object.freeze({ Food: 0.45, Wood: 0.45 }), tile: 0.8, wideclaim: 0.3, expedition: 0.3, march: 0.3 }),
    // (the chronicle voice's leaning toward other nations, narrator.mjs stanceOf: -1 hostile … +1 friendly)
    disposition: 0.1,
  }),
  fortifier: Object.freeze({
    words: 'hold: stone and a standing guard first, a deep reserve, slow and hard to break',
    goal: Object.freeze({ reserve: 120 }),
    weights: Object.freeze({ build: Object.freeze({ Stone: 0.45 }), muster: 1.3, train: 0.6 }),
    disposition: 0.4,
  }),
  scholar: Object.freeze({
    words: 'learn: gold and science first, idle science to the nation\'s research before the next building',
    goal: Object.freeze({ planDepth: 2 }),
    weights: Object.freeze({ build: Object.freeze({ Gold: 0.45 }), research: 1.0, apply: 1.0 }),
    disposition: 0.7,
  }),
  raider: Object.freeze({
    words: 'strike: ore and spearmen first, a thin reserve, an army before a granary',
    goal: Object.freeze({ reserve: 20 }),
    // (train 1.6: above even an ore building that is the plan's next — 1.1 + 0.45 — whenever idle stock pays for a hundred)
    weights: Object.freeze({ build: Object.freeze({ Ore: 0.45 }), train: 1.6, muster: 0.5, expedition: 0.6, march: 0.6 }),
    disposition: -0.6,
  }),
});
export const ARCHETYPE_NAMES = Object.freeze(Object.keys(ARCHETYPES));

/** An archetype by name; null for none (undefined, null, '') — and for a name that is not one (the caller refuses it). */
export const archetypeOf = name => (typeof name === 'string' && Object.hasOwn(ARCHETYPES, name) ? ARCHETYPES[name] : null);

/** A goal as that archetype holds it: the SAME object without an archetype (the default is not copied, not changed). */
export function goalWith(goal, archetype) {
  const a = typeof archetype === 'string' ? archetypeOf(archetype) : archetype;
  if (!goal || !a?.goal) return goal;
  return Object.freeze({ ...goal, ...a.goal });
}

/**
 * The archetype's weights over `candidates` (brain.mjs localCandidates' list; changed in place: score and why).
 * `resourceOf(item)`: a build item's resource name. → the weights applied, for the log (`['build:Stone', 'muster']`);
 * [] without an archetype. Held candidates keep their hold.
 */
export function applyArchetype(candidates, archetype, { resourceOf = () => null, name = null } = {}) {
  const a = typeof archetype === 'string' ? archetypeOf(archetype) : archetype;
  if (!a || !Array.isArray(candidates)) return [];
  const label = name ?? (typeof archetype === 'string' ? archetype : 'archetype');
  const applied = [];
  for (const c of candidates) {
    let w = 0, what = c.kind;
    if (c.kind === 'build') { const r = resourceOf(c.order?.fields?.item); w = a.weights.build?.[r] ?? 0; what = `build:${r}`; }
    // (a tile that repairs the village's reach is already first — brain.mjs 1.55; only a growth tile is a choice)
    else if (c.kind === 'tile') w = c.meta?.purpose === 'growth' ? a.weights.tile ?? 0 : 0;
    else w = a.weights[c.kind] ?? 0;
    if (!w) continue;
    c.score += w;
    c.why = `${c.why} — ${label}: ${w > 0 ? '+' : ''}${w}`;
    applied.push(what);
  }
  return applied;
}
