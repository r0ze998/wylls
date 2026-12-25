// What is read off a set of records: each number, how it is computed, and which direction is better. A direction is
// given only where a player's complaint gives it (waiting, a match nobody finishes, one way to play that beats all);
// the rest is a change to look at, not a verdict. PURE.
import { isPerson } from './players.mjs';
import { NATION_NAMES, WIN_PATHS } from './record.mjs';

export const PERSONAS = Object.freeze(['oathkeeper', 'opportunist', 'backstabber', 'avenger', 'expander', 'mediator']);
const ended = r => r.result === 'won' || r.result === 'lost';
const ratio = (k, n) => (n > 0 ? k / n : null);
/** The path that decided the match: the winner's, or the first place's best one at a time-up. */
export const decidingPath = r => (r.timeout ? r.ranks?.find(x => x.rank === 1)?.path ?? null : r.paths?.[0] ?? null);

/** The first turn a nation was close to a win: some go straight to one step from it (`check`) and never are `near`. */
const firstNear = r => { const at = [r.first?.near, r.first?.check].filter(Number.isInteger); return at.length ? Math.min(...at) : null; };

/** Who is counted unless a measure says otherwise: everybody who stands for a person (not the control, not an opening or an honest explorer: players.mjs). */
const human = r => isPerson(r.style);
const cell = (key, of, on = human) => ({ key, of: r => (on(r) ? of(r) : null) });

/** `[{key, label, unit, good, from}]` + the cells they need, for the styles present in the records. */
export function metricSet(records) {
  const styles = [...new Set(records.map(r => r.style))].sort(), people = styles.filter(isPerson), seats = [...new Set(records.map(r => r.seat))].sort();
  const cells = [], stats = [];
  const add = (key, label, unit, good, of, on = human) => { cells.push(cell(key, of, on)); stats.push({ key, label, unit, good, from: m => m[key] }); };
  const quiet = (r, k) => (r.quiet ? ratio(r.quiet[k], r.quiet.of) : null);
  // ---- does a match end, and how
  add('noResult', 'matches without a result (stall, error)', '%', 'down', r => (ended(r) && !r.errors.length && !r.frozen ? 0 : 1), () => true);
  add('timeUp', 'matches ended by the clock, not by a win', '%', 'down', r => (ended(r) ? +r.timeout : null));
  add('T', 'match length', 'turns', null, r => r.T);
  // ---- waiting
  add('unchanged', 'turns on which nothing of the player\'s changed', '%', 'down', r => quiet(r, 'unchanged'));
  add('silent', '… and no news came either', '%', 'down', r => quiet(r, 'silent'));
  add('longestStill', 'longest unchanged run in a match (mean)', 'turns', 'down', r => r.quiet?.longest ?? null);
  for (const [i, name] of ['T1–25', 'T26–50', 'T51–75'].entries()) add(`still${i}`, `unchanged turns in ${name}`, 'turns', 'down', r => r.quiet?.thirds?.[i] ?? null);
  add('stuck', 'turns with no order the player could give', '%', 'down', r => (r.stuck ? ratio(r.stuck.turns, r.quiet.of) : null));
  for (const [k, label] of [['castle', 'first castle to change hands'], ['pact', 'first alliance'], ['near', 'first nation near a win'], ['betrayal', 'first betrayal']]) add(`first.${k}`, label, 'turn', null, r => (k === 'near' ? firstNear(r) : r.first?.[k] ?? null));
  // ---- the race
  // (`lead.sole`: the winner alone in front, for good; null: it never was — a level first place)
  add('leadLate', 'matches whose winner went ahead for good only in the last 5 turns', '%', null, r => (ended(r) && r.lead ? +(r.lead.sole === null || r.T - r.lead.sole <= 5) : null));
  add('leadEarly', 'matches whose winner was ahead for good 20 turns or more before the end', '%', 'down', r => (ended(r) && r.lead ? +(r.lead.sole !== null && r.T - r.lead.sole >= 20) : null));
  const top = r => (r.timeout && r.ranks ? [...r.ranks].sort((a, b) => a.rank - b.rank) : null);
  add('timeUp.frac', 'progress of the first place when time runs out (1 = a win)', '%', null, r => top(r)?.[0]?.frac ?? null);
  add('timeUp.land', 'time-ups settled by land because the first two were level', '%', null, r => { const t = top(r); return t ? +(t[0].frac === t[1].frac) : null; });
  add('leadChanges', 'changes of the leader in a match', 'times', null, r => r.lead?.changes ?? null);
  add('behind', 'share of the match the losing player was far behind for good', '%', 'down', r => (r.lead && r.result === 'lost' ? (r.lead.behind === null ? 0 : (r.T - r.lead.behind) / r.T) : null));
  // ---- prompts and refusals
  add('repeat', 'turns under a suggestion shown 5 turns or more in a row', '%', 'down', r => (r.prompts ? ratio(r.prompts.repeats.reduce((a, x) => a + x.n, 0), r.quiet.of) : null));
  add('deadPact', 'turns the page suggests an alliance after the last bell', 'turns', 'down', r => r.prompts?.pactAfterLastBell ?? null);
  // (only a match on the page can say this: what its next-step button proposed was done as it says, and nothing came of it)
  if (records.some(r => r.page)) {
    add('nowhere', 'the page\'s suggestions that led nowhere (of the turns with one)', '%', 'down', r => (r.page ? ratio(r.page.stuckTurns, r.page.turns - r.page.watchOnly - r.page.noPrompt) : null));
    add('nowhereAll', '… of all turns', '%', 'down', r => (r.page ? ratio(r.page.stuckTurns, r.page.turns) : null));
    add('deadPress', 'presses on the page that changed nothing one can see', '%', 'down', r => (r.page ? ratio(r.page.deadPresses, r.page.presses) : null));
  }
  // ---- who wins: the player by style and seat, and how far apart they are
  add('win', 'the player wins', '%', null, r => (ended(r) ? +(r.result === 'won') : null));
  for (const s of styles) add(`win.${s}`, `the player wins as ${s}`, '%', null, r => (ended(r) ? +(r.result === 'won') : null), r => r.style === s);
  for (const n of seats) add(`win.seat${n}`, `the player wins as ${NATION_NAMES[n]}`, '%', null, r => (ended(r) ? +(r.result === 'won') : null), r => human(r) && r.seat === n);
  const spread = (key, label, keys) => { if (keys.length > 1) stats.push({ key, label, unit: 'points', good: 'down', cells: keys, from: m => { const v = keys.map(k => m[k]).filter(x => x !== null && x !== undefined); return v.length > 1 ? Math.max(...v) - Math.min(...v) : null; } }); };
  spread('spread.style', 'gap between the best and the worst style', people.map(s => `win.${s}`));
  spread('spread.seat', 'gap between the best and the worst nation to play', seats.map(n => `win.seat${n}`));
  // ---- the five paths (owner Q-JL-8 (b): each decides ≥ 5 % of the human-style matches) and the rulers (Q-JL-3 D3)
  for (const p of WIN_PATHS) add(`path.${p}`, `decided by ${p} (time-ups by the first place's best path)`, '%', null, r => (ended(r) ? +(decidingPath(r) === p) : null));
  for (const p of WIN_PATHS) add(`won.${p}`, `won outright by ${p}`, '%', null, r => (ended(r) ? +(!r.timeout && r.paths.includes(p)) : null));
  for (let n = 0; n < 6; n++) add(`ai.${n}`, `${NATION_NAMES[n]} wins as an AI ruler`, '%', null, r => (ended(r) && r.seat !== n ? +r.winners.includes(n) : null));
  for (const id of PERSONAS) add(`persona.${id}`, `the ${id} wins when it is dealt`, '%', null, r => (ended(r) && r.social?.personas?.includes(id) ? +r.winners.some(w => r.social.personas[w] === id) : null));
  add('betrayed', 'matches with a betrayal', '%', null, r => (r.social ? +(r.social.betrayals.length > 0) : null));
  return { cells, stats };
}
/** A number as people read it. */
export function show(v, unit) {
  if (v === null || v === undefined) return '–';
  return unit === '%' || unit === 'points' ? (100 * v).toFixed(1) : v.toFixed(unit === 'times' ? 2 : 1);
}
