// Living map (workstream 07): the living map's reading of a village's stores (living/workshop.mjs settleS1) against
// the page's own (fland.mjs projectedHolding), where a village has NO workshops. There the conversion of ore and
// wood into arms does nothing, and the two — written apart, each from the rules' `Holding::settle` — must leave the
// same stores, production, upkeep, tier and queue, whatever the record, its queue and the second that is asked.
// Villages that are dealt here: stores with any stock, rate, cap and carried part; productions and upkeeps within
// and past their bounds; queues of productions, upkeeps, promotions and walls, done before, at and after the second
// asked, some at the same second, their free slots as the page's codec gives them (a record of zeros: fcodec.mjs)
// or as nothing; a last order that makes the village dormant before, in or after the reading, or none at all.
// And, now and then, a record the program does not write: one it refuses as it opens it — an item of no store, of
// a kind it does not know, walls of no size —, or one that does not pass the rules' own check of a holding
// (holding.rs check_consistent: a production or an upkeep below nothing, a store below nothing, a carried part of
// an hour or more, a store with a second of its own). Of such a record the living map's reading must say nothing,
// and it is not compared.
// What is NOT compared: a village with workshops (the page's projection does not know the conversion), research
// (neither is told any), and two kinds of record the program does not write:
//   - an item done BEFORE the record's own second. The program's settle leaves no such item; of several, the rules
//     take the one in the last slot first (holding.rs `settle`: its scan compares with the second it has already
//     raised to the record's), the living map's reading does as the rules do, and the page's projection takes them
//     in the order of their seconds: where a production's bound is reached on the way, the two differ (seen here,
//     2026-12-02, with seed 1);
//   - a food upkeep past its bounds. The program puts it within them at every promotion (proc::holding
//     settle_tiered sets it again to set the rates anew), the living map's reading does as the program does, and
//     the page's projection leaves it (the first check of unit 3a, 2026-12-02).
// It reads the tree it is in and nothing else, and writes nothing.
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/same/settle.mjs [<how many, 20000>] [<seed, 1>]
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const FRONTIER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../permutation-server/web/frontier');
const page = rel => import(pathToFileURL(path.join(FRONTIER, rel)).href);
const { settleS1, ARMS } = await page('living/workshop.mjs');
const { projectedHolding, baseProduction, TIER_BONUS_PCT } = await page('fland.mjs');
const { seasonBase } = await page('fs1.mjs');

const COUNT = Number(process.argv[2] ?? 20000), SEED = Number(process.argv[3] ?? 1);
if (!Number.isInteger(COUNT) || COUNT < 1 || !Number.isInteger(SEED)) { console.error('usage: settle.mjs [<how many>] [<seed>] — whole numbers'); process.exit(2); }
// (a small generator with a seed, so that a run can be made again: mulberry32)
let state = SEED >>> 0;
const rnd = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1)), pick = xs => xs[int(0, xs.length - 1)], chance = p => rnd() < p;
const DAY = 86400, CAPS = [2_000_000n, 6_000_000n, 15_000_000n, 40_000_000n];

function village() {
  const t0 = int(1_000_000, 2_000_000), tier = pick([0, 0, 0, 1, 2, 3]);
  const stores = Array.from({ length: 8 }, () => ({
    value: BigInt(chance(0.1) ? int(0, 60_000_000) : int(0, 2_500_000)), rate: BigInt(chance(0.2) ? 0 : int(-50_000, 50_000)),
    cap: chance(0.9) ? CAPS[tier] : BigInt(int(1, 9_000_000)), t0: BigInt(t0), frac: BigInt(int(0, 3599)),
  }));
  const production = Array.from({ length: 8 }, (_, i) => (i === ARMS ? 0n : BigInt(chance(0.05) ? pick([-5_000, 1_000_000, 1_000_001, 7_000_000]) : chance(0.3) ? 0 : int(0, 60_000))));
  // (the food's upkeep within its bounds — the head of this file says why —, every other store's also past them)
  const upkeep = Array.from({ length: 8 }, (_, i) => BigInt(chance(0.05) ? pick(i === 0 ? [0, 100_000_000_000] : [-3_000, 100_000_000_000, 100_000_000_001]) : chance(0.7) ? 0 : int(0, 30_000)));
  const at = () => t0 + pick([0, 0, int(1, 3_600), int(1, 9 * DAY), 5 * DAY, 5 * DAY + 1, 5 * DAY - 1]);
  const tie = at();
  // (a record that is not consistent, by the rules' own check: what was dealt below nothing above; and, now and
  // then, a store below nothing, a carried part of a whole hour, a store with a second of its own)
  if (chance(0.01)) { const s = pick(stores), how = pick(['value', 'frac', 't0']); if (how === 'value') s.value = -1n; else if (how === 'frac') s.frac = 3_600n; else s.t0 += 1n; }
  let refused = production.some(v => v < 0n) || upkeep.some(v => v < 0n) || stores.some(s => s.value < 0n || s.frac >= 3_600n || s.t0 !== stores[0].t0), free = false;
  const queue = Array.from({ length: 4 }, () => {
    // (a free slot: as the page's codec gives it — a record of zeros, fcodec.mjs —, or as nothing)
    if (chance(0.35)) { if (chance(0.5)) return null; free = true; return { doneAt: 0n, kind: 0, arg: 0, delta: 0n }; }
    let kind = pick([1, 1, 2, 3, 4]);
    // (no item makes arms: a village without workshops is what is compared. Walls are of a size a u32 holds)
    let arg = kind === 1 ? pick([0, 1, 2, 3, 5, 6, 7]) : pick([0, 1, 2, 3, 4, 5, 6, 7]);
    let delta = kind === 4 ? BigInt(pick([0, int(1, 5_000), 0xffff_ffff])) : BigInt(chance(0.1) ? pick([-2_000_000, 2_000_000, 200_000_000_000]) : int(-20_000, 20_000));
    // (now and then an item the program refuses: of no store, of a kind it does not know, walls of no size)
    if (chance(0.01)) {
      refused = true;
      const how = pick(['store', 'kind', 'walls']);
      if (how === 'store') { kind = pick([1, 2]); arg = pick([8, 9, -1, 255]); } else if (how === 'kind') kind = pick([5, 9, 255]); else { kind = 4; delta = pick([-1n, 0x1_0000_0000n]); }
    }
    return { kind, arg, delta, doneAt: Math.max(1, chance(0.3) ? tie : at()) };
  });
  const lastOwnerAction = chance(0.1) ? undefined : t0 - pick([0, int(0, 6 * DAY), 5 * DAY, 5 * DAY - 1, int(-3 * DAY, 0)]);
  const now = t0 + pick([int(-50, -1), 0, int(1, 3_600), int(1, 9 * DAY), 5 * DAY, 5 * DAY + 1]);
  return { holding: { p: 2, q: 0, site: 3, tier, stores, production, upkeep, queue, lastOwnerAction, lentWorkshops: 0 }, now, refused, free };
}
const tierBaseOf = holding => tier => { const m1 = baseProduction(tier); return seasonBase(m1, holding, { bonusPct: TIER_BONUS_PCT[tier] ?? 0 }).map((v, i) => v ?? m1[i]); };
const big = x => BigInt(x);
const told = h => ({
  stores: h.stores.map(a => [big(a.value), big(a.rate), big(a.cap), big(a.t0), big(a.frac ?? 0)].join(' ')),
  production: h.production.map(big).join(' '), upkeep: h.upkeep.map(big).join(' '), tier: Number(h.tier ?? 0),
  // (what is still to come, walls and free slots aside: the page's projection drops the walls that are done and
  // keeps a free slot as the codec gave it; the living map's keeps every wall in its place and tells a free slot as nothing)
  queue: h.queue.filter(q => q && Number(q.kind) !== 4 && Number(q.kind) !== 0).map(q => `${Number(q.kind)}:${Number(q.arg)}:${big(q.delta)}:${big(q.doneAt)}`).sort().join(' '),
});
const show = v => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? `${x}n` : x));

const seen = { taken: 0, dormant: 0, capped: 0, promoted: 0, before: 0, ties: 0, free: 0, refused: 0 };
for (let i = 0; i < COUNT; i++) {
  const { holding, now, refused, free } = village();
  const mine = settleS1(structuredClone(holding), now, { tierBase: tierBaseOf(holding) });
  if (refused) {
    if (mine !== null) { console.error(`village ${i} (seed ${SEED}): the living map's reading SAYS SOMETHING of a record the program does not write\n${show({ holding, now })}`); process.exit(1); }
    seen.refused++;
    continue;
  }
  const theirs = projectedHolding(structuredClone(holding), now);
  if (free) seen.free++;
  if (!mine) { console.error(`village ${i} (seed ${SEED}): the living map's reading says nothing of a record the page's reads\n${show({ holding, now })}`); process.exit(1); }
  const a = told(mine), b = told(theirs);
  for (const k of Object.keys(a)) {
    if (show(a[k]) !== show(b[k])) {
      console.error(`village ${i} (seed ${SEED}): NOT THE SAME in ${k}\n  living/workshop.mjs settleS1:   ${show(a[k])}\n  fland.mjs projectedHolding:     ${show(b[k])}\n  the record and the second asked: ${show({ holding, now })}`);
      process.exit(1);
    }
  }
  const t0 = Number(holding.stores[0].t0), due = holding.queue.filter(q => q && q.kind !== 4 && q.kind !== 0 && q.doneAt <= now);
  if (now < t0) seen.before++;
  if (due.length) seen.taken++;
  if (new Set(due.map(q => q.doneAt)).size < due.length) seen.ties++;
  if (holding.lastOwnerAction !== undefined && holding.lastOwnerAction + 5 * DAY > t0 && holding.lastOwnerAction + 5 * DAY <= now) seen.dormant++;
  if (mine.stores.some((s, j) => s.value === s.cap && big(holding.stores[j].value) < s.cap)) seen.capped++;
  if (mine.tier !== holding.tier) seen.promoted++;
}
console.log(`the living map's settle against the page's own projection, villages without workshops: ${COUNT} dealt (seed ${SEED}), ${COUNT - seen.refused} compared and the same — stores, production, upkeep, tier and what the queue still holds; ` +
  `in ${seen.taken} an item was taken (${seen.ties} with two at one second), in ${seen.dormant} dormancy began within the reading, in ${seen.capped} a store reached its cap, in ${seen.promoted} the village was promoted, ${seen.before} were asked before their own second, ${seen.free} had a free slot as the codec gives it; ` +
  `of the ${seen.refused} the program does not write (an item it refuses, or a record that is not consistent), nothing was said`);
