// A finished set, played again: which matches, and what is said when one is another match this time. PURE: who plays is handed in.
import { canonical, pairKey, playText, sha256 } from './record.mjs';

/**
 * `n` of the records, always the same ones, nobody left out: one match of every player on a nation in turn, so that the first few
 * already hold every player and every nation; which seed, a hash of the match's name decides.
 */
export function sampleOf(records, n) {
  const styles = [...new Set(records.map(r => r.style))].sort(), seats = [...new Set(records.map(r => r.seat))].sort((a, b) => a - b), groups = new Map();
  for (const [, r] of records.map(r => [sha256(pairKey(r)), r]).sort((a, b) => (a[0] < b[0] ? -1 : 1))) { const k = `${r.style}/${r.seat}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
  const round = seats.flatMap((_, d) => styles.map((s, i) => groups.get(`${s}/${seats[(i + d) % seats.length]}`) ?? [])), out = [];
  for (let k = 0; out.length < n && round.some(g => k < g.length); k++) out.push(...round.filter(g => k < g.length).map(g => g[k]));
  return out.slice(0, n);
}
/** How many matches hold every player on every nation once. */
export const everyone = records => new Set(records.map(r => `${r.style}/${r.seat}`)).size;

/** (the names of the code that played are no part of the play) */
const CODE = { commit: null, dirty: null, harness: null };
const ending = r => canonical(Object.fromEntries(['result', 'timeout', 'T', 'winners', 'paths', 'ranks', 'rank', 'social'].map(k => [k, r[k] ?? null])));
/** null, or what to say: a watched match must be the same to the last field but the time it took, an unwatched one must end the same. */
export function differs(was, now, watched) {
  if (!was) return `a match nobody asked for: ${pairKey(now)}`;
  if (watched) return playText({ ...now, ...CODE }) === playText({ ...was, ...CODE }) ? null : `another match this time: ${pairKey(was)}`;
  return ending(now) === ending(was) ? null : `the watch changes the match: ${pairKey(was)}`;
}
/** Plays `n` of the records twice, watched and unwatched. `play(jobs, onRecord)` plays them. → `{n, watched, bare, problems}`. */
export async function playAgain(records, n, play) {
  const pick = sampleOf(records, n), of = new Map(pick.map(r => [pairKey(r), r])), problems = [];
  let watched = 0, bare = 0; const other = new Set(), late = [];
  await play(pick.flatMap(r => [true, false].map(watch => ({ style: r.style, seat: r.seat, seed: r.seed, watch }))), (r, job) => {
    const bad = differs(of.get(pairKey(r)), r, job.watch);
    if (bad) { if (job.watch) { other.add(pairKey(r)); problems.push(bad); } else late.push([pairKey(r), bad]); } else if (job.watch) watched++; else bare++;
  });
  // (where the watched match is another one too, it is the record or the code that differs, not the watch)
  problems.push(...late.filter(([k]) => !other.has(k)).map(([, bad]) => bad));
  return { n: pick.length, watched, bare, problems };
}
