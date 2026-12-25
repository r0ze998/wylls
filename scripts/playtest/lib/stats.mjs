// The arithmetic of a playtest: rates with their ranges, and the paired comparison of two sets of matches.
//
// Matches of one seed share the map, the rulers' characters and the dice, so they are not independent: every range here
// resamples whole SEEDS (a cluster bootstrap), never single matches. A comparison is paired — the same style, seat and
// seed on both sides — so what two builds share cancels out, and the seat's large effect with it.
// PURE and deterministic: the resampling has its own seeded generator.

/** Below this many seeds there is no range: resampling one seed gives back that seed, a range of no width that means nothing. */
export const MIN_SEEDS = 5;

/** mulberry32. */
export function rng(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const quantile = (list, p) => { const s = [...list].sort((a, b) => a - b); if (!s.length) return null; const i = p * (s.length - 1), lo = Math.floor(i); return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (i - lo); };
export const mean = list => (list.length ? list.reduce((a, x) => a + x, 0) / list.length : null);

/**
 * A cell is a mean over some of the records: `{key, of(record) → number | null}` (null: the record does not count).
 * → `{seeds: [seed…], cells: Map(key → {sum: Float64Array, n: Float64Array})}`, one slot a seed.
 */
export function tally(records, cells) {
  const seeds = [...new Set(records.map(r => r.seed))].sort((a, b) => a - b), at = new Map(seeds.map((s, i) => [s, i]));
  const out = new Map(cells.map(c => [c.key, { sum: new Float64Array(seeds.length), n: new Float64Array(seeds.length) }]));
  for (const r of records) { const i = at.get(r.seed); for (const c of cells) { const v = c.of(r); if (v === null || v === undefined || Number.isNaN(v)) continue; const t = out.get(c.key); t.sum[i] += Number(v); t.n[i]++; } }
  return { seeds, cells: out };
}
/** Every cell's mean over the seeds in `pick` (indices, repeats allowed; null: all of them once). */
export function means(t, pick = null) {
  const out = {};
  for (const [k, c] of t.cells) { let s = 0, n = 0; if (pick) for (const i of pick) { s += c.sum[i]; n += c.n[i]; } else for (let i = 0; i < c.sum.length; i++) { s += c.sum[i]; n += c.n[i]; } out[k] = n > 0 ? s / n : null; }
  return out;
}
const draw = (rnd, n) => { const p = new Uint32Array(n); for (let i = 0; i < n; i++) p[i] = Math.floor(rnd() * n); return p; };
/** How many seeds a statistic rests on: those that hold a record of each of its cells (`s.cells`; else the one of its own name). */
const seedsOf = (t, s) => Math.min(...(s.cells ?? [s.key]).map(k => t.cells.get(k)?.n.reduce((a, n) => a + (n > 0 ? 1 : 0), 0) ?? 0));
const range = (list, level) => { const ok = list.filter(x => x !== null && Number.isFinite(x)); return ok.length ? [quantile(ok, (1 - level) / 2), quantile(ok, 1 - (1 - level) / 2)] : [null, null]; };

/**
 * Every statistic of one set with its range: `stats`: `[{key, from(means) → number | null}]` over the cells' means.
 * → `{key: {value, lo, hi, seeds}}` (`lo` and `hi` null under MIN_SEEDS).
 */
export function estimate(records, cells, stats, { rounds = 2000, level = 0.95, seed = 20261225 } = {}) {
  const t = tally(records, cells), all = means(t), rnd = rng(seed), boot = Object.fromEntries(stats.map(s => [s.key, []]));
  for (let k = 0; k < rounds; k++) { const m = means(t, draw(rnd, t.seeds.length)); for (const s of stats) boot[s.key].push(s.from(m)); }
  return Object.fromEntries(stats.map(s => { const seeds = seedsOf(t, s), [lo, hi] = seeds < MIN_SEEDS ? [null, null] : range(boot[s.key], level); return [s.key, { value: s.from(all), lo, hi, seeds }]; }));
}
/**
 * The paired comparison: `a` and `b` hold the same matches played on two builds (the caller pairs them). The same seeds
 * are drawn for both sides, so a range is that of the DIFFERENCE b − a. → `{key: {a, b, diff, lo, hi, seeds}}`.
 */
export function compare(a, b, cells, stats, { rounds = 2000, level = 0.95, seed = 20261225 } = {}) {
  const ta = tally(a, cells), tb = tally(b, cells);
  if (ta.seeds.join() !== tb.seeds.join()) throw new Error('the two sets do not hold the same seeds');
  const ma = means(ta), mb = means(tb), rnd = rng(seed), boot = Object.fromEntries(stats.map(s => [s.key, []]));
  for (let k = 0; k < rounds; k++) {
    const p = draw(rnd, ta.seeds.length), x = means(ta, p), y = means(tb, p);
    for (const s of stats) { const u = s.from(x), v = s.from(y); boot[s.key].push(u === null || v === null ? null : v - u); }
  }
  return Object.fromEntries(stats.map(s => { const u = s.from(ma), v = s.from(mb), seeds = Math.min(seedsOf(ta, s), seedsOf(tb, s)), [lo, hi] = seeds < MIN_SEEDS ? [null, null] : range(boot[s.key], level); return [s.key, { a: u, b: v, diff: u === null || v === null ? null : v - u, lo, hi, seeds }]; }));
}
/**
 * What a difference says. `good`: 'down' | 'up' (the direction that is better) or null (only a change). A range that holds
 * 0 is never called "the same": it says how large a change could still hide in it.
 */
export function verdict({ diff, lo, hi, seeds = MIN_SEEDS }, good) {
  if (diff !== null && seeds < MIN_SEEDS) return 'too few seeds';
  if (diff === null || lo === null || hi === null) return 'not measured';
  if (diff === 0 && lo === 0 && hi === 0) return 'identical';
  if (lo <= 0 && hi >= 0) return 'no change shown';
  if (!good) return 'changed';
  return (diff < 0) === (good === 'down') ? 'better' : 'worse';
}
