// The living map's reading of a village's workshops (workstream 07, living/): how fast they run at a moment, and why.
//
// Under the S1 rules a village that makes arms turns ore and wood into them (permutation-rules arms.rs: 2 ore and 1
// wood an arm; holding.rs: the conversion rule). While both inputs last the workshops run at full speed. From the
// second an input would go below nothing they run at the share of full speed that the scarcer input's own production
// sustains (none of it: they stand cold), and they go back to full speed at the next change of rates once the input
// has stock again.
//
// The record the page holds is the Holding as its last instruction left it: the stores carry the rates of THAT
// moment. What has happened since — an input ran dry, a building was finished, the village went dormant — is worked
// out here exactly as the program's next settle will work it out (`Holding::settle`: queue completions, the start of
// dormancy and the dry-out, each at its own second, in that order on a tie), so the fire on the map goes down at the
// second the rules slow the workshops, not when the next instruction happens to land.
//
// Pure, and it imports nothing: a function of the Holding it is given and a chain second. Nothing here reads the page
// or draws. Two things the record's decoded fields do not carry are handed in by the caller (living/facts.mjs gives
// the page's): what a promotion adds to a village's base production — the season's own table, `tierBase` — and the
// techs in effect for the village, `techs` (research.rs: with agriculture a village's food production is a tenth
// more; the page reads the mask from the record's reserved bytes, flocalplay-research.mjs holdingTechs).

const big = x => { try { return BigInt(x ?? 0); } catch { return 0n; } };
/** holding.rs DORMANT_AFTER (fland.mjs ECONOMIC_DORMANT_SECS): a village whose owner gave no order for this long is dormant, seconds. */
export const DORMANT_AFTER = 5 * 86400;
const clamp = (n, lo, hi) => (n < lo ? lo : n > hi ? hi : n);
const HOUR = 3600n, BPS = 10000n;
/** holding.rs MAX_PRODUCTION_PER_HOUR, MAX_UPKEEP_PER_HOUR (thousandths an hour), DORMANT_PRODUCTION_BPS. */
const MAX_PRODUCTION = 1_000_000n, MAX_UPKEEP = 100_000_000_000n, DORMANT_BPS = 5000n;
/**
 * Research (research.rs): the store food is kept in, the bit of agriculture in a village's techs in effect
 * (tech::AGRICULTURE is 0), and what it adds to the gross food production (RESEARCH_V1.agriculture_food_bps).
 */
const FOOD = 0, AGRICULTURE = 1, AGRICULTURE_FOOD_BPS = 1000n;
/** The store arms are kept in (arms.rs ARMS: the Horses slot). */
export const ARMS = 4;
/** What an arm is made of: `[store index, units an arm]` (holding.rs CONVERSION_INPUTS: ore, then wood). */
export const INPUTS = Object.freeze([Object.freeze([3, 2n]), Object.freeze([1, 1n])]);
/** One workshop's arms an hour, thousandths (arms.rs WORKSHOP_DELTA). */
export const WORKSHOP_ARMS = 4000n;
/** Storage caps by tier, whole units (holding.rs `Tier::storage_cap`, as fland.mjs projectedHolding has them). */
const STORAGE_CAP = [2000n, 6000n, 15000n, 40000n];
/** Queue kinds (fland.mjs): 1 production, 2 upkeep, 3 a promotion, 4 walls (which change no rate). */
const KIND = Object.freeze({ production: 1, upkeep: 2, tierUp: 3, walls: 4 });
/** The most rate changes one reading walks through (a Holding's queue is 4 long; this only keeps a bad record from spinning). */
const STEPS = 64;

/** Thrown inside a reading that meets a promotion without the season's table of base productions: nothing is said then. */
const NO_TABLE = Symbol('no tierBase');

/**
 * The Holding as plain BigInt state, or null for a record without stores or production. `tierBase(tier)`: the base
 * production of a tier, thousandths by store; `techs`: the techs in effect for the village, a bit a tech.
 */
function stateOf(holding, tierBase = null, techs = 0) {
  if (!holding?.stores?.length || !holding.production) return null;
  const n = holding.stores.length;
  return {
    stores: holding.stores.map(a => ({ value: big(a.value), rate: big(a.rate), cap: big(a.cap), t0: big(a.t0), frac: big(a.frac) })),
    production: Array.from({ length: n }, (_, i) => big(holding.production[i])),
    upkeep: Array.from({ length: n }, (_, i) => big(holding.upkeep?.[i])),
    queue: (holding.queue ?? []).map(q => (q ? { kind: Number(q.kind), arg: Number(q.arg), delta: big(q.delta), doneAt: big(q.doneAt) } : null)),
    tier: Number(holding.tier ?? 0),
    lent: big(holding.lentWorkshops),
    dormantAt: holding.lastOwnerAction === undefined || holding.lastOwnerAction === null ? null : big(holding.lastOwnerAction) + BigInt(DORMANT_AFTER),
    tierBase: typeof tierBase === 'function' ? tierBase : null,
    agriculture: (Number(techs) & AGRICULTURE) !== 0,
  };
}
const isDormant = (h, t) => h.dormantAt !== null && t >= h.dormantAt;
/**
 * A store's net rate (holding.rs net_rate): its production — food's a tenth more with agriculture, rounded down
 * (research.rs food_rate), before dormancy halves it — less its upkeep.
 */
const netRate = (h, r, dormant) => {
  const gross = clamp(h.production[r], 0n, MAX_PRODUCTION), p = r === FOOD && h.agriculture ? gross + (gross * AGRICULTURE_FOOD_BPS) / BPS : gross;
  return (dormant ? (p * DORMANT_BPS) / BPS : p) - clamp(h.upkeep[r], 0n, MAX_UPKEEP);
};
/** The village's own arms production before dormancy: its workshops' less the lent copies'. */
const ownArms = h => { const v = clamp(h.production[ARMS], 0n, MAX_PRODUCTION) - h.lent * WORKSHOP_ARMS; return v > 0n ? v : 0n; };
const armsOut = (h, dormant) => { const p = ownArms(h); return dormant ? (p * DORMANT_BPS) / BPS : p; };
const lentArms = (h, dormant) => { const all = clamp(h.production[ARMS], 0n, MAX_PRODUCTION); return (dormant ? (all * DORMANT_BPS) / BPS : all) - armsOut(h, dormant); };

/** Every store's rate with the workshops at full speed (holding.rs full_rates). */
function fullRates(h, dormant) {
  const rates = h.stores.map((_, r) => netRate(h, r, dormant)), out = armsOut(h, dormant);
  if (out > 0n) for (const [r, per] of INPUTS) rates[r] -= out * per;
  rates[ARMS] -= lentArms(h, dormant);
  return rates;
}
/**
 * Every store's rate with the workshops limited to the share of full speed the scarcer input's own net production
 * sustains (holding.rs limited_rates): `{rates, share (basis points, rounded down), shares: [per input]}`.
 */
function limitedRates(h, dormant) {
  const rates = h.stores.map((_, r) => netRate(h, r, dormant)), out = armsOut(h, dormant);
  if (out === 0n) { rates[ARMS] -= lentArms(h, dormant); return { rates, share: 0n, shares: INPUTS.map(() => 0n) }; }
  const shares = INPUTS.map(([r, per]) => { const own = rates[r] > 0n ? rates[r] : 0n, s = (own * BPS) / (out * per); return s > BPS ? BPS : s; });
  const share = shares.reduce((a, b) => (b < a ? b : a), BPS);
  for (const [r, per] of INPUTS) rates[r] -= (out * per * share) / BPS;
  rates[ARMS] -= out - (out * share) / BPS;
  rates[ARMS] -= lentArms(h, dormant);
  return { rates, share, shares };
}
/** Whole seconds until the first input would fall below nothing at `rates`, from the stores' last settle (null: none falls). */
function dryAfter(h, rates) {
  if (ownArms(h) <= 0n) return null;
  let first = null;
  for (const [r] of INPUTS) {
    if (rates[r] >= 0n) continue;
    const s = h.stores[r], exact = (s.value > 0n ? s.value : 0n) * HOUR + s.frac, secs = exact / -rates[r];
    if (first === null || secs < first) first = secs;
  }
  return first;
}
const sameRates = (h, rates) => h.stores.every((s, r) => s.rate === rates[r]);
/**
 * When workshops running at full speed (the stores carry the full rates) run an input dry, or null (holding.rs
 * dry_at). "Makes no arms" is read after dormancy, as there: own arms that halve to nothing convert nothing, and
 * running "limited" from the dry second would change no rate (the program cannot write such a record: its arms
 * production is whole workshops).
 */
function dryAt(h) {
  if (ownArms(h) <= 0n) return null;
  const t = h.stores[0].t0, dormant = isDormant(h, t), full = fullRates(h, dormant);
  if (!sameRates(h, full)) return null;
  if (armsOut(h, dormant) <= 0n) return null;
  const d = dryAfter(h, full);
  return d === null ? null : t + d;
}
/** One store to `t` (fland.mjs settleAccrual, holding.rs Accrual::settle): the remainder is carried, a store is not filled past its cap nor taken below nothing. */
function settleStore(a, t) {
  if (t <= a.t0) return;
  const num = a.frac + a.rate * (t - a.t0), rem = ((num % HOUR) + HOUR) % HOUR, next = a.value + (num - rem) / HOUR;
  a.frac = rem; a.t0 = t;
  if (a.rate >= 0n) { if (a.value < a.cap) a.value = next < a.cap ? next : a.cap; }
  else a.value = next < 0n ? 0n : next;
}
const settleStores = (h, t) => { for (const a of h.stores) settleStore(a, t); };
const setRates = (h, rates) => { h.stores.forEach((a, r) => { a.rate = rates[r]; }); };
/** The rates from `t` on: limited when an input would be dry within the second, else full (holding.rs apply_rates). */
function applyRates(h, t) {
  const dormant = isDormant(h, t), full = fullRates(h, dormant);
  setRates(h, dryAfter(h, full) === 0n ? limitedRates(h, dormant).rates : full);
}
/** A queued item's effect at `t` (holding.rs apply; a promotion's base production as fland.mjs projectedHolding has it). */
function applyItem(h, t, q) {
  if (q.kind === KIND.production || q.kind === KIND.upkeep) {
    const values = q.kind === KIND.production ? h.production : h.upkeep;
    if (Number.isInteger(q.arg) && q.arg >= 0 && q.arg < values.length) values[q.arg] = clamp(values[q.arg] + q.delta, 0n, q.kind === KIND.production ? MAX_PRODUCTION : MAX_UPKEEP);
  } else if (q.kind === KIND.tierUp && h.tier < 3) {
    // (the rules' own part of a promotion: the tier and the stores' caps. Its base production is the program's to
    // add, once everything else that second has brought is in: `settledState`)
    h.tier += 1;
    for (const a of h.stores) { settleStore(a, t); a.cap = STORAGE_CAP[h.tier] * 1000n; }
  }
}
/**
 * The stores to `time` as the rules' own settle leaves them (holding.rs `Holding::settle`): queue completions, the
 * start of dormancy and the dry-out, each at its own second, in that order on a tie.
 */
function settleTo(h, time) {
  for (let step = 0; step < STEPS; step++) {
    const t = h.stores[0].t0;
    let next = null;
    h.queue.forEach((q, i) => {
      if (!q || q.kind === KIND.walls || !(q.doneAt <= time)) return;
      if (next === null || q.doneAt < next.t) next = { t: q.doneAt > t ? q.doneAt : t, i };
    });
    const dorm = h.dormantAt, dormDue = dorm !== null && dorm > t && dorm <= time;
    let dry = dryAt(h);
    if (dry !== null && dry > time) dry = null;
    const dryFirst = x => dry !== null && dry < x;
    if (next && (!dormDue || next.t <= dorm) && !dryFirst(next.t)) {
      settleStores(h, next.t);
      const q = h.queue[next.i];
      h.queue[next.i] = null;
      applyItem(h, next.t, q);
      applyRates(h, next.t);
    } else if (dormDue && !dryFirst(dorm)) {
      settleStores(h, dorm);
      applyRates(h, dorm);
    } else if (dry !== null) {
      settleStores(h, dry);
      setRates(h, limitedRates(h, isDormant(h, dry)).rates);
    } else break;
  }
  settleStores(h, time);
}
/**
 * The Holding's state as the program's settle leaves it at `now`, or null: the rules' settle, split at every
 * promotion that is done (proc::holding `settle_tiered`, as fland.mjs projectedHolding has it). The new tier's base
 * production takes the old one's place at the promotion's second, AFTER everything else that second has brought —
 * an item done in that same second finds the old base still there —, and every store's rate is set anew at it.
 * (That table is the season's, handed in: a promotion that is done cannot be read without it.)
 */
function settledState(holding, now, tierBase = null, techs = 0) {
  const h = stateOf(holding, tierBase, techs);
  if (!h) return null;
  const time = BigInt(Math.floor(Number(now)));
  if (time < h.stores[0].t0) return h;
  for (let step = 0; step < STEPS; step++) {
    let first = null;
    for (const q of h.queue) if (q && q.kind === KIND.tierUp && q.doneAt <= time && (first === null || q.doneAt < first)) first = q.doneAt;
    if (first === null) break;
    const t = first > h.stores[0].t0 ? first : h.stores[0].t0, old = h.tier;
    settleTo(h, t);
    if (h.tier === old) break;
    if (!h.tierBase) throw NO_TABLE;
    const was = h.tierBase(old), base = h.tierBase(h.tier);
    h.production = h.production.map((p, i) => p + big(base?.[i]) - big(was?.[i]));
    applyRates(h, t);
  }
  settleTo(h, time);
  return h;
}

/** The resource names of the inputs, by store index (resources.mjs RESOURCE_ORDER: 3 ore, 1 wood). */
const INPUT_NAME = Object.freeze({ 3: 'Ore', 1: 'Wood' });

/**
 * A village's workshops at chain second `now`:
 *   copies    how many it has built (its arms production over one workshop's)
 *   bps       how fast its own workshops run, in basis points of full speed: 10000 full, 0 cold
 *   state     'full' | 'short' (an input is dry: they run at the share its own production sustains) | 'cold' (no share at all)
 *   lacking   the inputs that hold them back (`['Ore']`, `['Wood']` or both), empty at full speed
 *   perHour   the arms they make an hour now, thousandths (after dormancy and the share)
 *   dormant   whether the village is dormant (its production, the workshops' with it, is halved)
 *   dryAt     at full speed, the chain second an input runs dry if nothing changes, and `dryInput`; null when none does
 *   t0        the chain second the record's stores were last settled (what the reading started from)
 * null for a village without workshops of its own at work, and for a record this cannot read: one with a promotion
 * that is done, read without `tierBase(tier)` (the season's base production of a tier, thousandths by store); and
 * one whose stores carry rates these rules do not give — as those of a village with agriculture do when it is read
 * without its `techs` (the techs in effect for the village, a bit a tech: bit 0 is agriculture).
 */
export function workshopAt(holding, now, { tierBase = null, techs = 0 } = {}) {
  let h = null;
  try { h = settledState(holding, now, tierBase, techs); } catch { h = null; }
  if (!h) return null;
  const copies = Number(clamp(h.production[ARMS], 0n, MAX_PRODUCTION) / WORKSHOP_ARMS);
  const time = BigInt(Math.floor(Number(now))), dormant = isDormant(h, time), out = armsOut(h, dormant);
  if (copies < 1 || out <= 0n) return null;
  const t0 = Number(big(holding.stores[0].t0));
  const full = fullRates(h, dormant);
  if (sameRates(h, full)) {
    // at full speed: when the first input runs dry, if nothing else changes before
    const d = dryAfter(h, full);
    let dryInput = null;
    if (d !== null) for (const [r] of INPUTS) { if (full[r] < 0n) { const s = h.stores[r], secs = ((s.value > 0n ? s.value : 0n) * HOUR + s.frac) / -full[r]; if (secs === d) { dryInput = INPUT_NAME[r]; break; } } }
    return { copies, bps: 10000, state: 'full', lacking: [], perHour: Number(out), dormant, dryAt: d === null ? null : Number(h.stores[0].t0 + d), dryInput, t0 };
  }
  const lim = limitedRates(h, dormant);
  // (a record whose rates are neither the full nor the limited ones was not written by these rules: nothing is said of it)
  if (!sameRates(h, lim.rates)) return null;
  const bps = Number(lim.share);
  // what holds them back, as the player sees it: the input whose store stands empty (less than one whole unit: the
  // page shows 0). With none empty (a store that has begun to fill again while the rates wait for their next change)
  // it is the input whose own production gives the smaller share.
  const empty = INPUTS.filter(([r]) => h.stores[r].value < 1000n).map(([r]) => INPUT_NAME[r]);
  const lacking = empty.length ? empty : INPUTS.filter((_, i) => lim.shares[i] === lim.share).map(([r]) => INPUT_NAME[r]);
  return { copies, bps, state: bps > 0 ? 'short' : 'cold', lacking, perHour: Number((out * lim.share) / BPS), dormant, dryAt: null, dryInput: null, t0 };
}

/**
 * The Holding at `now` as the program's settle leaves it (holding.rs `Holding::settle`, with the workshops'
 * conversion): the record with its `stores` (`{value, rate, cap, t0, frac}`), `production`, `upkeep`, `queue` and
 * `tier` as they stand then (BigInt thousandths), or null for a record without stores. `tierBase`, `techs`: as for
 * `workshopAt`. The page's own projection (fland.mjs projectedHolding) does not know the conversion: on an S1 season
 * its stores are right only until an input runs dry or a building is finished.
 */
export function settleS1(holding, now, { tierBase = null, techs = 0 } = {}) {
  let h = null;
  try { h = settledState(holding, now, tierBase, techs); } catch (e) { if (e !== NO_TABLE) throw e; h = null; }
  return h ? { ...holding, stores: h.stores.map(a => ({ ...a })), production: [...h.production], upkeep: [...h.upkeep], queue: h.queue.map(q => (q ? { ...q } : null)), tier: h.tier } : null;
}
