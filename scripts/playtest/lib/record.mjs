// The playtest record: one JSON object per match, the same shape for a scripted player, a Claude player and a browser
// player, so that any two sets can be compared. PURE: no file, no clock.
import { createHash } from 'node:crypto';

export const VERSION = 1;
export const KINDS = Object.freeze(['scripted', 'claude', 'browser']);
export const NATION_NAMES = Object.freeze(['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal']);
export const WIN_PATHS = Object.freeze(['territory', 'science', 'economy', 'exploration', 'diplomacy']);
/** The fields that say how long a run took: never part of a comparison or of a digest. */
const TIMING = Object.freeze(['ms']);

/** The name two records are paired by. */
export const pairKey = r => [r.kind, r.style, r.device ?? '-', r.seat, r.seed].join('/');
/** Keys in one order at every level: equal records, equal text. */
export function canonical(x) {
  if (Array.isArray(x)) return `[${x.map(v => canonical(v === undefined ? null : v)).join(',')}]`;
  if (x && typeof x === 'object') return `{${Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(x[k])}`).join(',')}}`;
  return JSON.stringify(x ?? null);
}
/** A record without its timing, as canonical text (what `verify` compares). */
export const playText = r => canonical(Object.fromEntries(Object.entries(r).filter(([k]) => !TIMING.includes(k))));
export const sha256 = text => createHash('sha256').update(text).digest('hex');

/** The common part: what was played on which code. */
export const base = ({ kind, tree, style, seat, seed, device = null }) => ({
  v: VERSION, kind, commit: tree.commit, dirty: tree.dirty, engine: tree.engine, harness: tree.harness, style, device, seat, nation: NATION_NAMES[seat], seed });

/** Every pathless field of a match without a result. */
const NO_RESULT = { result: 'none', timeout: null, T: null, winners: [], paths: [], shared: null, rank: null, ranks: null };

/**
 * The result part from goal-playtest's row `r` (null: it threw): who won, on which path, when. `ranks`: at a time-up, the
 * order of the nations (`path`: each one's best).
 */
export function resultPart(r) {
  if (!r || r.result === 'none' || r.result === undefined) return { ...NO_RESULT, ...(r ? {} : { result: 'error' }) };
  const ps = r.personaStats ?? {}, winners = [...(ps.winners ?? [])], timeout = !!ps.timeout;
  return { result: r.result, timeout, T: ps.T ?? r.turns ?? null, winners, shared: winners.length > 1,
    paths: timeout ? [] : (r.pathWins ?? []).map(p => p.path), ranks: r.ranks ? r.ranks.map(x => ({ nation: x.nation, rank: x.rank, path: x.path ?? null, frac: +(x.frac ?? 0).toFixed(3), tiles: x.tiles ?? null })) : null,
    rank: Number.isInteger(r.rank) ? r.rank : r.result === 'won' ? 1 : null };
}

const problem = (ok, text, out) => { if (!ok) out.push(text); };
/** What is wrong with a record: a list of texts, empty when it is whole. */
export function check(r) {
  const out = [];
  if (!r || typeof r !== 'object') return ['not an object'];
  problem(r.v === VERSION, `v is ${r.v}, not ${VERSION}`, out);
  problem(KINDS.includes(r.kind), `kind ${r.kind}`, out);
  problem(typeof r.style === 'string' && r.style !== '', 'no style', out);
  problem(Number.isInteger(r.seat) && r.seat >= 0 && r.seat < 6 && r.nation === NATION_NAMES[r.seat], `seat ${r.seat} / ${r.nation}`, out);
  problem(Number.isInteger(r.seed), `seed ${r.seed}`, out);
  problem(r.commit === null || /^[0-9a-f]{40}$/.test(r.commit ?? ''), `commit ${r.commit}`, out);
  problem(/^[0-9a-f]{64}$/.test(r.engine ?? ''), 'no engine digest', out);
  problem(['won', 'lost', 'none', 'error'].includes(r.result), `result ${r.result}`, out);
  problem(Array.isArray(r.errors), 'no errors list', out);
  if (r.result === 'won' || r.result === 'lost') {
    problem(Number.isInteger(r.T) && r.T > 0, `T ${r.T}`, out);
    problem(Array.isArray(r.winners) && r.winners.length > 0 && r.winners.every(n => Number.isInteger(n) && n >= 0 && n < 6), 'winners', out);
    problem((r.result === 'won') === r.winners?.includes(r.seat), 'the result and the winners disagree', out);
    problem(r.timeout === true || (r.paths?.length > 0 && r.paths.every(p => WIN_PATHS.includes(p))), 'a decided match names no path', out);
  }
  return out;
}
/** Sorted by what was played, not by when it finished. */
export const sortRecords = list => [...list].sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.style < b.style ? -1 : a.style > b.style ? 1 : String(a.device) < String(b.device) ? -1 : String(a.device) > String(b.device) ? 1 : a.seed - b.seed || a.seat - b.seat));
