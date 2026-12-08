// The short playback of a clash, as a list of beats (wyl16-playback, r0ze WYL-16): what the page's 見る / View shows,
// derived from the scene alone — and the scene from the CLASH record the page already holds (its inputs, the province
// before and after: people/battle.mjs battleScene). Nothing here is invented and no number is changed: the losses each
// exchange shows are the scene's own running total (LOSS_BY_HIT, ending on the record's figure), the figures that
// fall are the ones battlePlan lets fall, and the outcome is battleVerdict's, from the record's fates.
// (The record does not say who struck whom or in what order: the three exchanges are staging, as in the full scene.)
import { PHASE, BATTLE_HITS, LOSS_BY_HIT, PLAYBACK, battlePlan, battleVerdict } from './battle.mjs';
import { warpReal, warpEnd } from './warp.mjs';

const r3 = x => Math.round(x * 1000) / 1000;
const sideTotals = list => {
  const before = list.reduce((a, x) => a + (Number(x.before) || 0), 0);
  const known = list.length > 0 && list.every(x => x.after !== null && x.after !== undefined);
  const after = known ? list.reduce((a, x) => a + (Number(x.after) || 0), 0) : null;
  return { before, after, loss: known ? Math.max(0, before - after) : null };
};

/**
 * The beats of a scene's short playback: `{secs, end, beats}`; `secs` the sequence's length (move → kill → the result
 * standing), `end` the whole play's (with the result's still and the exit). Each beat is `{beat, at}` (real seconds
 * from the press) and:
 *
 *   move    `until`; `tiles`: [{idx, attackers, defenders}] how many figures step in on each side
 *   attack  `j` (0..3, the exchange), `by`: −1 the attackers strike, +1 the defenders, 0 both (exchangeWinners)
 *   hit     `j`, `by`, `shown`: {attackers, defenders} the losses the numbers say after it, `down`: figures that fall
 *   kill    the deciding blow: the same as a hit, and `fates` {attackers, defenders} (people/outcome.mjs sideOutcome)
 *   result  `verdict` (battleVerdict kind), `winner` (a nation or null), `tiles`: per fought tile the record's
 *           {before, after, loss} of each side
 *
 * Null for a scene with no fight (nobody stood against the arrivals): there is nothing to play back.
 */
export function playbackBeats(scene, knots = PLAYBACK.knots) {
  if (!scene) return null;
  const plan = battlePlan(scene);
  const fights = plan.tiles.filter(T => T.fight);
  if (!fights.length) return null;
  const main = fights[0];
  const at = ts => r3(warpReal(knots, ts));
  const [A, D] = main.sides;
  const shown = j => ({ attackers: A.loss === null ? null : Math.round(A.loss * LOSS_BY_HIT[j]), defenders: D.loss === null ? null : Math.round(D.loss * LOSS_BY_HIT[j]) });
  const downAt = (side, j) => side.groups.reduce((n, g) => n + g.figs.filter(f => f.fall === j).length, 0);
  const beats = [{ beat: 'move', at: at(plan.residents ? PHASE.deploy : PHASE.deploy), until: at(PHASE.melee), tiles: fights.map(T => ({ idx: T.idx, attackers: T.sides[0].groups.reduce((n, g) => n + g.n, 0), defenders: T.sides[1].groups.reduce((n, g) => n + g.n, 0) })) }];
  BATTLE_HITS.forEach((h, j) => {
    const by = main.wins[j] ?? 0, last = j === BATTLE_HITS.length - 1;
    beats.push({ beat: 'attack', j, by, at: at(h - 0.24) });
    beats.push({ beat: last ? 'kill' : 'hit', j, by, at: at(h), shown: shown(j), down: { attackers: downAt(A, j), defenders: downAt(D, j) }, ...(last ? { fates: { attackers: A.fate, defenders: D.fate } } : {}) });
  });
  const v = battleVerdict(scene);
  beats.push({ beat: 'result', at: at(PHASE.fates + 1.5), verdict: v.kind, winner: v.winner, tiles: scene.tiles.filter(t => fights.some(T => T.idx === t.idx)).map(t => ({ idx: t.idx, attackers: sideTotals(t.attackers ?? []), defenders: sideTotals(t.defenders ?? []) })) });
  return { secs: at(PHASE.fates + 1.5), end: r3(warpEnd(knots)), beats };
}
