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
//
// What is read is a record as the page's codec gives it (fcodec.mjs: a free slot of its queue is a record of zeros),
// and only one the program could have written: a record the program refuses as it opens it, or one that does not
// pass the rules' own check of a holding (holding.rs `check_consistent`), is no record to read — nothing is said.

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
/** The stores a Holding has (holding.rs RESOURCES), and its tiers: a hamlet (0) to a city (3). */
const RESOURCES = 8, TOP_TIER = 3;
/**
 * The storage cap a promotion brings, whole units, by the tier it leads to — 1, 2, 3 (holding.rs
 * `Tier::storage_cap`, as fland.mjs projectedHolding has them; a hamlet's 2,000 is in its record).
 */
const PROMOTED_CAP = Object.freeze({ 1: 6000n, 2: 15000n, 3: 40000n });
/**
 * Queue kinds (the program's queue_kind, proc::holding): 0 a free slot — the page's codec gives a free slot as a
 * record of zeros, not as nothing —, 1 production, 2 upkeep, 3 a promotion, 4 walls (which change no rate).
 */
const KIND = Object.freeze({ free: 0, production: 1, upkeep: 2, tierUp: 3, walls: 4 });
/** The largest size walls are written with (a u32 in the record). */
const MAX_WALLS_DELTA = 0xffffffffn;
/** The most rate changes one reading walks through (a Holding's queue is 4 long; this only keeps a bad record from spinning). */
const STEPS = 64;

/** Thrown inside a reading that meets a promotion without the season's table of base productions: nothing is said then. */
const NO_TABLE = Symbol('no tierBase');

/**
 * The Holding as plain BigInt state, or null for a record that cannot be read: one that has not a Holding's eight
 * stores or no production, one the program itself would refuse (its queue: below), and one that is not consistent
 * (`consistent`). `tierBase(tier)`: the base production of a tier, thousandths by store; `techs`: the techs in
 * effect for the village, a bit a tech.
 */
function stateOf(holding, tierBase, techs) {
  if (holding?.stores?.length !== RESOURCES || !holding.production) return null;
  const queue = [];
  // The queue as the program reads it (proc::holding): a free slot is no item — nothing is taken of it, whatever
  // second it carries —; and a record with an item of a kind the program does not know, a production or an upkeep
  // of no store, or walls of a size that is no size, it refuses. So does this: nothing is said of such a record.
  for (const q of holding.queue ?? []) {
    if (!q || Number(q.kind) === KIND.free) { queue.push(null); continue; }
    const item = { kind: Number(q.kind), arg: Number(q.arg), delta: big(q.delta), doneAt: big(q.doneAt) };
    const store = Number.isInteger(item.arg) && item.arg >= 0 && item.arg < RESOURCES;
    if (item.kind === KIND.production || item.kind === KIND.upkeep ? !store : item.kind === KIND.walls ? item.delta < 0n || item.delta > MAX_WALLS_DELTA : item.kind !== KIND.tierUp) return null;
    queue.push(item);
  }
  const h = {
    stores: holding.stores.map(a => ({ value: big(a.value), rate: big(a.rate), cap: big(a.cap), t0: big(a.t0), frac: big(a.frac) })),
    production: Array.from({ length: RESOURCES }, (_, i) => big(holding.production[i])),
    upkeep: Array.from({ length: RESOURCES }, (_, i) => big(holding.upkeep?.[i])),
    queue,
    tier: Number(holding.tier ?? 0),
    lent: big(holding.lentWorkshops),
    dormantAt: holding.lastOwnerAction === undefined || holding.lastOwnerAction === null ? null : big(holding.lastOwnerAction) + BigInt(DORMANT_AFTER),
    tierBase: typeof tierBase === 'function' ? tierBase : null,
    agriculture: (Number(techs) & AGRICULTURE) !== 0,
  };
  return consistent(h) ? h : null;
}
/**
 * The kernel's own invariants of a holding (holding.rs `check_consistent`: "for a caller that holds one it did not
 * decode from a program account (a page preview, a test harness): every holding the program writes passes"), and a
 * tier that is one of the four: no production and no upkeep below nothing; in every store nothing or more, a part
 * carried over that is within the hour, and the first store's second; arms made by whole workshops, and no more of
 * them lent than are built. Of a record that does not pass, nothing is said: the rules' settle does not check it,
 * and what follows here leans on it — a village that makes arms of its own makes them dormant too (half of whole
 * workshops is not nothing), every store has the one second, and none holds less than nothing.
 */
function consistent(h) {
  if (!Number.isInteger(h.tier) || h.tier < 0 || h.tier > TOP_TIER) return false;
  for (let r = 0; r < RESOURCES; r++) {
    const s = h.stores[r];
    if (h.production[r] < 0n || h.upkeep[r] < 0n || s.value < 0n || s.frac < 0n || s.frac >= HOUR || s.t0 !== h.stores[0].t0) return false;
  }
  const arms = h.production[ARMS];
  return arms % WORKSHOP_ARMS === 0n && h.lent >= 0n && h.lent <= arms / WORKSHOP_ARMS;
}
const isDormant = (h, t) => h.dormantAt !== null && t >= h.dormantAt;
/** The chain second a moment falls in, or null for a moment that is no number (a moment within a second is that second). */
const secondOf = now => (typeof now === 'bigint' ? now : typeof now === 'number' && Number.isFinite(now) ? BigInt(Math.floor(now)) : null);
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
  for (const [r, per] of INPUTS) rates[r] -= out * per;
  rates[ARMS] -= lentArms(h, dormant);
  return rates;
}
/**
 * Every store's rate with the workshops limited to the share of full speed the scarcer input's own net production
 * sustains (holding.rs limited_rates): `{rates, share (basis points, rounded down), shares: [per input]}`. Asked
 * only of a village that makes arms of its own (`dryAfter` says nothing of any other, and `workshopAt` reads none):
 * the rules' own branch for one that makes none is not here.
 */
function limitedRates(h, dormant) {
  const rates = h.stores.map((_, r) => netRate(h, r, dormant)), out = armsOut(h, dormant);
  const shares = INPUTS.map(([r, per]) => { const own = rates[r] > 0n ? rates[r] : 0n, s = (own * BPS) / (out * per); return s > BPS ? BPS : s; });
  const share = shares.reduce((a, b) => (b < a ? b : a), BPS);
  for (const [r, per] of INPUTS) rates[r] -= (out * per * share) / BPS;
  rates[ARMS] -= out - (out * share) / BPS;
  rates[ARMS] -= lentArms(h, dormant);
  return { rates, share, shares };
}
/**
 * How long a store lasts at `rate` (below nothing), whole seconds: what it holds, to the part it carries over
 * (holding.rs dry_after: a store's exact amount is `value × HOUR + frac`, which moves by `rate` a second).
 */
const lasts = (s, rate) => (s.value * HOUR + s.frac) / -rate;
/** Whole seconds until the first input would fall below nothing at `rates`, from the stores' last settle (null: none falls, or the village makes no arms of its own). */
function dryAfter(h, rates) {
  if (ownArms(h) <= 0n) return null;
  let first = null;
  for (const [r] of INPUTS) {
    if (rates[r] >= 0n) continue;
    const secs = lasts(h.stores[r], rates[r]);
    if (first === null || secs < first) first = secs;
  }
  return first;
}
const sameRates = (h, rates) => h.stores.every((s, r) => s.rate === rates[r]);
/**
 * When workshops running at full speed (the stores carry the full rates) run an input dry, or null (holding.rs
 * dry_at). (The rules' second guard there — own arms that halve to nothing while dormant — is for a holding that is
 * not consistent: none comes this far, `consistent`.)
 */
function dryAt(h) {
  if (ownArms(h) <= 0n) return null;
  const t = h.stores[0].t0, full = fullRates(h, isDormant(h, t));
  if (!sameRates(h, full)) return null;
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
/**
 * A queued item's effect (holding.rs apply), the stores being settled to its second already (`settleTo`: the rules'
 * own settle of each store in a promotion is that).
 */
function applyItem(h, q) {
  if (q.kind === KIND.production || q.kind === KIND.upkeep) {
    // (the store an item names is one of the record's: `stateOf` reads no record whose item names none)
    const values = q.kind === KIND.production ? h.production : h.upkeep;
    values[q.arg] = clamp(values[q.arg] + q.delta, 0n, q.kind === KIND.production ? MAX_PRODUCTION : MAX_UPKEEP);
  } else if (q.kind === KIND.tierUp && h.tier < TOP_TIER) {
    // (the rules' own part of a promotion: the tier and the stores' caps. Its base production is the program's to
    // add, once everything else that second has brought is in: `settledState`)
    h.tier += 1;
    for (const a of h.stores) a.cap = PROMOTED_CAP[h.tier] * 1000n;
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
      applyItem(h, q);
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
 * an item done in that same second finds the old base still there —, and every store's rate is set anew at it
 * (the program does that by setting the food's upkeep again, which also puts that upkeep within its bounds).
 * (That table is the season's, handed in: a promotion that is done cannot be read without it. A moment that is no
 * number is no moment: nothing is said.)
 */
function settledState(holding, now, tierBase, techs) {
  const time = secondOf(now), h = time === null ? null : stateOf(holding, tierBase, techs);
  if (!h) return null;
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
    h.upkeep[FOOD] = clamp(h.upkeep[FOOD], 0n, MAX_UPKEEP);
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
 * that is done, read without `tierBase(tier)` (the season's base production of a tier, thousandths by store); one
 * the program itself would refuse (its queue: `stateOf`) or that is not consistent (the rules' own check of a
 * holding: `consistent`); a moment that is no number; and one whose stores carry
 * rates these rules do not give — as those of a village with agriculture do when it is read without its `techs`
 * (the techs in effect for the village, a bit a tech: bit 0 is agriculture). The record's own rates stand until
 * something changes them: they are not set anew at the record's own second.
 */
export function workshopAt(holding, now, { tierBase = null, techs = 0 } = {}) {
  let h = null;
  try { h = settledState(holding, now, tierBase, techs); } catch { /* nothing is said */ }
  if (!h) return null;
  const copies = Number(clamp(h.production[ARMS], 0n, MAX_PRODUCTION) / WORKSHOP_ARMS);
  const time = secondOf(now), dormant = isDormant(h, time), out = armsOut(h, dormant);
  if (copies < 1 || out <= 0n) return null;
  const t0 = Number(big(holding.stores[0].t0));
  const full = fullRates(h, dormant);
  if (sameRates(h, full)) {
    // at full speed: when the first input runs dry, if nothing else changes before
    const d = dryAfter(h, full);
    let dryInput = null;
    if (d !== null) for (const [r] of INPUTS) { if (full[r] < 0n && lasts(h.stores[r], full[r]) === d) { dryInput = INPUT_NAME[r]; break; } }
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
 * `tier` as they stand then (BigInt thousandths; a free slot of the queue, and an item that was taken, is null), or
 * null for a record that cannot be read (as for `workshopAt`). `tierBase`, `techs`: as for `workshopAt`. The page's
 * own projection (fland.mjs projectedHolding) does not know the conversion: on an S1 season its stores are right
 * only until an input runs dry or a building is finished.
 */
export function settleS1(holding, now, { tierBase = null, techs = 0 } = {}) {
  let h = null;
  try { h = settledState(holding, now, tierBase, techs); } catch (e) { if (e !== NO_TABLE) throw e; }
  return h ? { ...holding, stores: h.stores.map(a => ({ ...a })), production: [...h.production], upkeep: [...h.upkeep], queue: h.queue.map(q => (q ? { ...q } : null)), tier: h.tier } : null;
}
