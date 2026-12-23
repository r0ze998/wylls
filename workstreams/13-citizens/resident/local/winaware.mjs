// ⑬ local resident: the world's goals as a GOAL CHOICE (civbench-impl, 2026-11-29; owner Q-CB-3 (b): "⑬ may pursue the
// win as a goal choice, default behaviour unchanged"). KEY-FREE and pure.
//
// The two goals of goals.mjs (village-first, surplus-use) stay as they are and stay the default. `flag-aware` is a THIRD,
// LOCAL-ONLY goal (not in goals.mjs GOALS, which the S1 live resident also reads): the economy of village-first, plus —
// when the turn's observation carries the win-state digest (client `--goals`: obs.worldGoals, permutation-gateway
// local-play-goals-digest.mjs, the page card under the resident's fog) — the weights of the operator war AI's flag rule
// (local-play-operator-goals.mjs: defend-flag first, stop-rival next), mapped onto the orders ⑬ has:
//   defend   a warning `own-flag-contested` or `own-keep-sieged` (its nation's keep under siege): Muster a host from the
//            reserve first, else Train spearmen from idle stock (above every build of the plan) — the host guards.
//   prepare  a warning `rival-near-need` (another nation holds need − 1 captured flag keeps): Train from idle stock above
//            the next build (troops for the hosts that would stop it); never from the plan's own stock (Train is
//            offered only from stock beyond the plan and the reserve, brain.mjs).
// ⑬'s orders cannot march on an ordinary keep (brain.mjs ORDER_KINDS: the village's orders, research, a land tile, and
// the wide land's claim and expedition — no march at a keep of the home rings): it does not capture flag keeps
// itself. Held candidates stay held (a weight never un-holds an order); the choice is still the local rule's.
import { GOALS } from '../goal-table.mjs';

export const LOCAL_GOALS = Object.freeze({
  'flag-aware': Object.freeze({ ...GOALS['village-first'], flags: true,
    words: 'grow my own village first; when the world\'s goals warn (my nation\'s flag keep or keep under siege, a rival one flag keep from the need), muster and train to defend and prepare before building' }),
});
/** A goal by name: goals.mjs's own, or a local-only one. */
export const goalOf = name => (Object.hasOwn(GOALS, name) ? GOALS[name] : Object.hasOwn(LOCAL_GOALS, name) ? LOCAL_GOALS[name] : null);
export const LOCAL_GOAL_NAMES = Object.freeze([...Object.keys(GOALS), ...Object.keys(LOCAL_GOALS)]);

/** Added to a candidate's score (a build of the plan scores at most growth 1.0 + 0.1). */
export const WIN_WEIGHTS = Object.freeze({ defendMuster: 1.3, defendTrain: 1.15, prepareTrain: 1.05 });

/**
 * The flag-aware weights over `candidates` (localCandidates' list, changed in place: score and why). `goal`: goalOf(…);
 * `digest`: obs.worldGoals. → the names of the weights applied (for the log), [] when none.
 */
export function applyWinWeights(candidates, goal, digest) {
  if (!goal?.flags || !digest?.on || !Array.isArray(digest.warnings) || !digest.warnings.length) return [];
  const kinds = new Set(digest.warnings.map(w => w.kind));
  const defend = kinds.has('own-flag-contested') || kinds.has('own-keep-sieged');
  const prepare = kinds.has('rival-near-need');
  const applied = [];
  for (const c of candidates) {
    if (defend && c.kind === 'muster') { c.score += WIN_WEIGHTS.defendMuster; c.why = `${c.why} — flag-aware: defend (${[...kinds].filter(k => k.startsWith('own-')).join(', ')})`; applied.push('defend-muster'); }
    else if (c.kind === 'train' && (defend || prepare)) {
      c.score += defend ? WIN_WEIGHTS.defendTrain : WIN_WEIGHTS.prepareTrain;
      c.why = `${c.why} — flag-aware: ${defend ? 'defend' : 'prepare (a rival is near the need)'}`; applied.push(defend ? 'defend-train' : 'prepare-train');
    }
  }
  return applied;
}
