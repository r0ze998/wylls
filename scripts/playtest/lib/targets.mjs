// How far a set of matches is from what the owner wants of the War (r0ze, 2026-12-26), and how early each player's plan wins.
// A target is a direction for the work, not a rule of the game and not a test: a rule or a number is changed to reach one only
// when the owner has said yes to that change. PURE.
import { show } from './metrics.mjs';
import { byGroup, groupOf, isPerson } from './players.mjs';
import { NATION_NAMES } from './record.mjs';
import { quantile } from './stats.mjs';

/** Whose play stands for somebody who has never played: the script, the Claude player and the two that press the page's own buttons. */
export const NEWCOMERS = Object.freeze(['newcomer', 'first-timer', 'guided', 'curious']);
/** `[lo, hi]`, a share of the matches or of the turns (null: no bound on that side). */
export const WANTED = Object.freeze({ newcomer: Object.freeze([0.15, 0.25]), ways: Object.freeze([0.10, 0.60]), unchanged: Object.freeze([null, 0.30]) });
/** A win this early is an early one: two thirds of the 75 turns. */
export const EARLY = 50;

const whole = v => String(+(100 * v).toFixed(1)), words = ([lo, hi]) => (lo === null ? `${whole(hi)} % or less` : `${whole(lo)} to ${whole(hi)} %`);
/** The targets that these records can say something about: `[{key, label, wanted: [lo, hi], words}]`; `key`: the measure in metrics.mjs. */
export function targetsOf(records) {
  const ways = [...new Set(records.map(r => r.style))].filter(s => groupOf(s) !== 'control').sort(byGroup), t = (key, label, wanted) => ({ key, label, wanted, words: words(wanted) });
  return [...ways.map(s => (NEWCOMERS.includes(s) ? t(`win.${s}`, `wins of ${s}${s === 'newcomer' ? '' : ' (a newcomer\'s play)'}`, WANTED.newcomer) : t(`win.${s}`, `wins of ${s}`, WANTED.ways))), ...(records.some(r => isPerson(r.style)) ? [t('unchanged', 'turns on which nothing of the player\'s changed', WANTED.unchanged)] : [])];
}

/** Where a value stands: `{at: 'inside' | 'below' | 'above', by}` (`by`: how far outside, 0 inside); null for no value. */
export function standing(v, [lo, hi]) {
  if (v === null || v === undefined) return null;
  return lo !== null && v < lo ? { at: 'below', by: lo - v } : hi !== null && v > hi ? { at: 'above', by: v - hi } : { at: 'inside', by: 0 };
}
/** … in words: `6.6 below`, `inside`; `inside (its range is not)` when the value's own range reaches outside. */
export function off(x, wanted) {
  const p = standing(x.value, wanted);
  if (!p) return 'not measured';
  if (p.at !== 'inside') return `${show(p.by, 'points')} ${p.at}`;
  return x.lo === null ? 'inside (too few seeds to be sure)' : standing(x.lo, wanted).by || standing(x.hi, wanted).by ? 'inside (its range is not)' : 'inside';
}
/** What a change did to the distance; `x`: `{a, b, lo, hi}`, the two values and the range of b − a. */
export function moved(x, wanted) {
  const p = standing(x.a, wanted), q = standing(x.b, wanted);
  if (!p || !q) return 'not measured';
  if (p.at === 'inside' && q.at === 'inside') return 'inside on both sides';
  if (x.a === x.b) return 'as far as before';
  const word = q.at === 'inside' ? 'reached' : p.at === 'inside' ? 'left' : p.at !== q.at ? 'went past it' : q.by < p.by ? 'nearer' : 'farther';
  return x.lo !== null && x.hi !== null && (x.lo > 0 || x.hi < 0) ? word : `${word}, but the change itself is not shown`;
}

const ended = r => r.result === 'won' || r.result === 'lost';
/** The wins of one player: `{n, won, early, first, middle}` — `first`: the earliest win before the clock, `middle`: the median one, `early`: how many came by turn EARLY. */
export function winsOf(records) {
  const all = records.filter(ended), won = all.filter(r => r.result === 'won'), T = won.filter(r => !r.timeout).sort((a, b) => a.T - b.T || a.seed - b.seed || a.seat - b.seat);
  return { n: all.length, won: won.length, early: T.filter(r => r.T <= EARLY).length, first: T.length ? { T: T[0].T, nation: NATION_NAMES[T[0].seat], seed: T[0].seed, style: T[0].style } : null, middle: quantile(T.map(r => r.T), 0.5) };
}
/** `[{style, ...winsOf}]` of every player but the control, the styles first. */
export const winsByPlayer = records => [...new Set(records.map(r => r.style))].filter(s => groupOf(s) !== 'control').sort(byGroup).map(style => ({ style, ...winsOf(records.filter(r => r.style === style)) }));
