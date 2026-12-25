// Land and holdings as the page shows them (contract §5.3, §5.9, §5.10,
// I-29, I-47, I-56; web design §7.2, §7.4, §7.5): the faction picker's
// numbers, the site picker (free sites of the home wedge in rings ≥ 2), the
// ticket card (escrow, expected result, cohort finality, refile after a
// displacement), the holding panel (stores settled lazily as the kernel
// does, queue, reserve, transits, dormancy), the hosts of a holding, and
// what each resident action needs before it is sent. Pure functions over
// decoded accounts; the program decides every action.
import { TRAIN_ARMS_PER_100, WORKSHOP, s1On, seasonBase } from './fs1.mjs';
import { rent } from '../sdk/frontier/fees.mjs';
import { ringOf, wedgeOf, homeNation, provinceIndex, TILE_OFFSETS, DIRECTIONS } from './fgeo.mjs';
import { ACCOUNTS } from './abi.mjs';
import { hostParts } from './faddr.mjs';
import { bellStart, bellEnd } from './clock.mjs';
import { hostInTransit, staminaAt, troopsOf } from './fmarch.mjs';
import { RESOURCE_ORDER } from './resources.mjs';
import { holdingTechs, prodRateWith, storeCapWith } from './flocalplay-research.mjs';
import { trainCostWith } from './fresearch-effects.mjs';

export const NO_TICKET = 0xffffffff;
/** Citizen flags (§5.3). */
export const CITIZEN = Object.freeze({ JOINED: 1, FIRST_FINAL: 4, PROVISIONAL: 8, REFUGEE: 16 });
/** Holding states (§5.3). */
export const HOLDING_STATE = Object.freeze(['none', 'provisional', 'final', 'released']);
/** Site mirror states (§5.3): 0 free, 1 holding, 2 unused, 3 released-free, 4 reserved (rings 0–1). */
export const SITE = Object.freeze({ FREE: 0, HOLDING: 1, RELEASED: 3, RESERVED: 4 });
/** First ring with ticketable sites (I-30: rings 0–1 are reserved). */
export const FIRST_TICKET_RING = 2;
/** Units in kernel order; a Settler never trains nor forms a host, a Scout explores. */
export const UNIT_ORDER = Object.freeze(['Spearman', 'Archer', 'Horseman', 'Pikeman', 'Crossbowman', 'Knight', 'Scout', 'Settler']);
export const SCOUT = 6;
export const SETTLER = 7;
/** Catalog prices, in whole resource units. CQ lowers the Horseman's surcharge. */
export const TRAIN_PRODUCTION_COST = Object.freeze([6, 7, 9, 12, 14, 16, 10]);
export const TRAIN_PRODUCTION_COST_CQ = Object.freeze([6, 7, 6, 12, 14, 16, 10]);
/** `techs`: the village's techs in effect (fresearch-effects holdingTechs) — bronze takes 10 % off the ore, as the program does. */
export function trainingCost(unit, n, programVersion = 1, techs = 0) {
  const pc = (programVersion >= 3 ? TRAIN_PRODUCTION_COST_CQ : TRAIN_PRODUCTION_COST)[unit];
  if (!Number.isInteger(unit) || pc === undefined || !Number.isSafeInteger(n) || n < 1 || n > 0xffffffff) return null;
  const k = Math.ceil(n / 100);
  // S1 (program_version 4): the strong units also cost arms (arms.rs train_v3).
  const arms = programVersion >= 4 ? (TRAIN_ARMS_PER_100[unit] ?? 0) * k : 0;
  return trainCostWith(techs, [60 * k, 0, 0, Math.floor(20 * k * pc / 6), arms, Math.floor(10 * k * pc / 6), 0, 0]);
}
/** Exact affordability, including batch rounding. Capped at one maximum-sized host. */
export function trainingQuote(holding, unit, n, now, programVersion = 1, techs = 0) {
  const stores = holding ? projectedHolding(holding, now).stores.map(a => Number(a.value / 1000n)) : Array(8).fill(0);
  const cost = trainingCost(unit, n, programVersion, techs);
  const affordable = c => c && c.every((v, i) => v <= (stores[i] ?? 0));
  let lo = 0, hi = 300;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (affordable(trainingCost(unit, mid * 100, programVersion, techs))) lo = mid; else hi = mid - 1; }
  return { unit, n, cost, stores, max: lo * 100, affordable: !!affordable(cost), short: (cost ?? []).map((v, resource) => ({ resource, need: v - (stores[resource] ?? 0) })).filter(x => x.need > 0) };
}
export const TIER_UPGRADES = Object.freeze([
  { cost: [0, 1000, 600, 0, 0, 300, 0, 0], secs: 21600 },
  { cost: [0, 4000, 3000, 0, 0, 1500, 0, 0], secs: 43200 },
  { cost: [0, 12000, 10000, 0, 0, 5000, 0, 0], secs: 86400 },
].map(Object.freeze));
/**
 * Build items (catalog `BUILDINGS` then walls, item ids 0–6): the resource
 * each building produces, its per-hour rate and the first copy's cost (later
 * copies cost more: the program's `duplicate_cost`). Pinned against
 * permutation-rules `catalog.rs` by web-frontier-march.test.mjs.
 */
export const BUILD_ITEMS = Object.freeze([
  { item: 0, resource: 'Food', perHour: 12, cost: [0, 80, 40, 0, 0, 0, 0, 0] },
  { item: 1, resource: 'Wood', perHour: 10, cost: [40, 0, 40, 0, 0, 0, 0, 0] },
  { item: 2, resource: 'Stone', perHour: 8, cost: [40, 80, 0, 0, 0, 0, 0, 0] },
  { item: 3, resource: 'Ore', perHour: 6, cost: [40, 80, 20, 0, 0, 0, 0, 0] },
  { item: 4, resource: 'Gold', perHour: 6, cost: [40, 60, 40, 0, 0, 0, 0, 0] },
  { item: 5, resource: 'Science', perHour: 3, cost: [0, 60, 60, 0, 0, 20, 0, 0] },
  { item: 6, resource: 'Walls', perHour: 0, cost: null },
].map(Object.freeze));
/** S1: the workshop (build item 8, fs1.mjs), outside BUILD_ITEMS (items 0–6; 7 is the promotion). */
export { WORKSHOP };
/** The build item `item`: BUILD_ITEMS for 0–6, the workshop for 8, else undefined. */
export const buildItemOf = item => (item === WORKSHOP.item ? WORKSHOP : BUILD_ITEMS[item]);
/** The kinds of a Holding's queue record (the program's `queue_kind`): what is under way. */
export const QUEUE_KIND = Object.freeze({ FREE: 0, PRODUCTION: 1, UPKEEP: 2, TIER_UP: 3, WALLS: 4 });
/**
 * The build item (0–6) a queue record `{kind, arg}` is, or null when it is not a building of the list (a tier-up,
 * an upkeep change): a production record names its resource in `arg`, and the building is the one that produces
 * it; the walls have their own kind. (The page read `kind` as the item, so every building under way was named as
 * item 1, the woodcutter's: found with the live fixture, whose relay writes the record as the program does.)
 */
export function queueItem(q) {
  if (!q) return null;
  if (q.kind === QUEUE_KIND.PRODUCTION) {
    // S1: arms production (the Horses slot) is the workshop's; no M1 or MC building makes horses.
    if (RESOURCE_ORDER[q.arg] === WORKSHOP.resource) return s1On() ? WORKSHOP.item : null;
    const i = BUILD_ITEMS.findIndex(b => b.resource === RESOURCE_ORDER[q.arg]); return i >= 0 ? i : null;
  }
  return q.kind === QUEUE_KIND.WALLS ? BUILD_ITEMS.findIndex(b => b.resource === 'Walls') : null;
}
/** QueueItem is an effect (kind 1 = production, arg = Resource), not a Build item. */
export function queueBuildingItem(q) {
  if (!q) return null;
  if (q.kind === 4) return 6;
  if (q.kind === 3) return 7;
  if (q.kind !== 1) return null;
  const resource = RESOURCE_ORDER[q.arg];
  if (resource === WORKSHOP.resource) return s1On() ? WORKSHOP.item : null;
  return BUILD_ITEMS.find(b => b.resource === resource)?.item ?? null;
}
/**
 * Base production per hour by resource (catalog `BASE_PROD`) and the tier
 * bonus in percent (catalog `tier_bonus_pct`, Hamlet … Stronghold): a
 * holding is founded with `production = base_production(Hamlet)`, so only
 * production above the tier's base comes from a building (W6-D: the
 * onboarding card counted the base as "built"). Pinned against catalog.rs
 * by web-frontier-playtest.test.mjs.
 */
export const BASE_PROD = Object.freeze([40, 30, 20, 15, 0, 15, 5, 0]);
export const TIER_BONUS_PCT = Object.freeze([0, 50, 100, 175]);
/** `catalog::base_production(tier)`, milli-units per hour (BigInt). */
export const baseProduction = tier => BASE_PROD.map(b => (BigInt(b) * BigInt(100 + (TIER_BONUS_PCT[tier] ?? 0)) / 100n) * 1000n);

// ------------------------------------------------------------------ factions and free land
/** A faction's home wedge (the simulator's and the program's rule: wedge = faction id). */
export const homeWedge = faction => faction;

/**
 * Free sites per wedge from the ring overviews (the herald's §9.3 records):
 * an upper bound (the overview cannot tell a missing site from a free one);
 * the site picker reads the Province itself before a ticket is filed.
 */
export function freeByWedge(overviews) {
  const out = [0, 0, 0, 0, 0, 0];
  for (const ov of overviews.values()) {
    if (!ov?.provinces || ov.ring < FIRST_TICKET_RING) continue;
    for (const pr of ov.provinces) {
      const w = wedgeOf(pr.p, pr.q);
      if (w === null) continue;
      out[w] += pr.sites.filter((s, i) => (s === 0 || s === 3) && pr.owners[i] === 7).length;
    }
  }
  return out;
}

/**
 * Free sites per nation from the ring overviews, under the season's first-home placement (home.mjs seasonPlace;
 * fgeo homeNation, the rule the home planner reads): what the nation choice shows a player. Without a placement, or
 * under placement 0, the same six numbers as `freeByWedge` (the wedge is the nation's land). Under the dispersed
 * placement a province counts for the nation whose first homes it takes, so a nation's number is its scattered
 * provinces', not its wedge's. A placement the page cannot read (placement 1 without its 32-byte seed, or one the
 * page does not know) gives null: the count is unavailable, never zero and never the wedge's. The same upper bound
 * as `freeByWedge`; `freeByWedge` itself stays the program's per-wedge accounting (the §5.9 overflow rule).
 * `ringsOpen`: the rings a first village may be placed in (home.mjs homeRingsOpen: the open rings, no further than
 * the heartland on a v2 Season); rings from it on are left out of the count, under either rule. Unbounded by default.
 */
export function freeByNation(overviews, place = undefined, { ringsOpen = Infinity } = {}) {
  const within = ov => ov?.provinces && ov.ring >= FIRST_TICKET_RING && ov.ring < ringsOpen;
  if (place == null || Number(place.placement) === 0) return freeByWedge(new Map([...overviews].filter(([, ov]) => within(ov))));
  if (Number(place.placement) !== 1 || !place.genesisSeed || typeof place.genesisSeed === 'string' || place.genesisSeed.length !== 32) return null;
  const out = [0, 0, 0, 0, 0, 0];
  for (const ov of overviews.values()) {
    if (!within(ov)) continue;
    for (const pr of ov.provinces) {
      const f = homeNation(pr.p, pr.q, place);
      if (f === null) continue;
      out[f] += pr.sites.filter((s, i) => (s === 0 || s === 3) && pr.owners[i] === 7).length;
    }
  }
  return out;
}

/** Provinces of the home wedge worth opening in the site picker (open rings ≥ 2, some free site), nearest ring first. */
export function candidateProvinces(overviews, faction, place = undefined) {
  const w = homeWedge(faction), out = [];
  for (const ov of overviews.values()) {
    if (!ov?.provinces || ov.ring < FIRST_TICKET_RING) continue;
    for (const pr of ov.provinces) {
      if ((place ? homeNation(pr.p, pr.q, place) : wedgeOf(pr.p, pr.q)) !== w) continue;
      const free = pr.sites.filter((s, i) => (s === 0 || s === 3) && pr.owners[i] === 7).length;
      if (free > 0) out.push({ p: pr.p, q: pr.q, ring: ringOf(pr.p, pr.q), free });
    }
  }
  return out.sort((a, b) => a.ring - b.ring || provinceIndex(a.p, a.q) - provinceIndex(b.p, b.q));
}

/** The free sites of one decoded Province: `[{p, q, site, tile}]` (sites beyond `siteCount` do not exist). */
export function freeSitesOf(province) {
  if (ringOf(province.p, province.q) < FIRST_TICKET_RING) return [];
  const out = [];
  for (let i = 0; i < province.siteCount; i++) {
    const st = province.siteMirror[i].state;
    if (st === SITE.FREE || st === SITE.RELEASED) out.push({ p: province.p, q: province.q, site: i, tile: province.sites[i] });
  }
  return out;
}

/** Whether a site may go on a ticket of `faction` (the program checks the overflow rule for a full wedge). */
export const siteAllowed = (faction, s) => ringOf(s.p, s.q) >= FIRST_TICKET_RING && wedgeOf(s.p, s.q) === homeWedge(faction) && s.site >= 0 && s.site < 12;

// ------------------------------------------------------------------ the citizen and its ticket
const isZeroRef = r => !r || (r.p === 0 && r.q === 0 && r.site === 0 && r.gen === 0);

/**
 * The land state of a Citizen: `{stage, ticket, holding, escrow, escrowNeeded}`:
 *   stage 'none' (no Citizen) | 'joined' (no ticket, no holding) | 'ticket'
 *   (open ticket) | 'provisional' | 'final' | 'refugee'
 * `escrowNeeded`: lamports the next FileTicket moves into the Citizen
 * (rent of a Holding minus the escrow already held; refunded to its funder),
 * at the 5,080 MODEL rent; what the page SHOWS is `escrowNeededAt(land, holdingRentNow(FS.rent))` (frent.mjs: the
 * cluster's rent when it answered, else the model, labelled — rent-live-rest).
 */
export function landState(citizen) {
  const holdingRent = rent(ACCOUNTS.Holding.size);
  if (!citizen) return { stage: 'none', ticket: null, holding: null, escrow: 0n, escrowNeeded: holdingRent };
  const escrow = BigInt(citizen.ticketEscrow);
  const escrowNeeded = escrow >= holdingRent ? 0n : holdingRent - escrow;
  const ref = citizen.holding?.[0];
  const holding = isZeroRef(ref) ? null : { p: ref.p, q: ref.q, site: ref.site, gen: ref.gen };
  const open = citizen.ticketBell !== NO_TICKET;
  const ticket = open ? { bell: citizen.ticketBell, next: citizen.ticketNext, sites: citizen.ticketSites.filter(s => !(s.p === 0 && s.q === 0 && s.site === 0)).map(({ p, q, site }) => ({ p, q, site })) } : null;
  let stage = 'joined';
  if (holding && (citizen.flags & CITIZEN.FIRST_FINAL)) stage = 'final';
  else if (holding && (citizen.flags & CITIZEN.PROVISIONAL)) stage = 'provisional';
  else if (open) stage = 'ticket';
  else if (citizen.flags & CITIZEN.REFUGEE) stage = 'refugee';
  return { stage, ticket, holding, escrow, escrowNeeded };
}

/**
 * What the next FileTicket moves into the Citizen at `holdingRent` (the cluster's rent of one Holding): the program's
 * `escrow_need` (proc/citizen.rs: one Holding rent for the ticket plus one per capture reservation, Citizen `slots`
 * bits 2 and 3) minus the escrow already held, never below 0. Every reservation bit is counted (as fdevnet-outpost.mjs
 * `outpostCost`; the wide build counts only the legacy ones), so with a reservation it is an upper bound.
 */
export const ESCROW_SLOTS_RESERVED = 0x0c;
export function escrowNeededAt(land, holdingRent, slots = 0) {
  let bits = Number(slots ?? 0) & ESCROW_SLOTS_RESERVED, reserved = 0n;
  for (; bits; bits &= bits - 1) reserved += 1n;
  const need = BigInt(holdingRent) * (1n + reserved), held = BigInt(land?.escrow ?? 0n);
  return held >= need ? 0n : need - held;
}

/**
 * The ticket card's times: the result is drawn from the seed of the ticket's
 * bell (S ≈ its end + W + Δ, rounded to a beacon round) — about 11–21 minutes
 * after filing (I-33) — and a provisional holding is final once its cohort
 * closes, at the latest `ticket_bell + 24` bells (I-47).
 */
export function ticketTimes(clock, ticketBell) {
  const genesis = clock.genesisTs;
  return {
    resultAbout: bellEnd(genesis, ticketBell) + clock.window(ticketBell) + clock.margin,
    cohortEndsBy: bellStart(genesis, ticketBell + 24),
  };
}

/**
 * Bells after the filing bell from which the last ticket counts as seen
 * without the page having watched it: the result is drawn at
 * `bellEnd(ticket_bell) + W + margin` ≈ 2.1 bells after the filing bell
 * (`ticketTimes`), and a ticket lasts 11–21 game minutes (O-M1-13).
 */
export const TICKET_SEEN_BELLS = 3;

// ------------------------------------------------------------------ the holding
const HOUR = 3600;
const I64_MAX = 0x7fffffffffffffffn;
const clampBig = (n, min, max) => n < min ? min : n > max ? max : n;
/** Economic dormancy still uses Holding::DORMANT_AFTER, not the season's lifecycle timer. */
export const ECONOMIC_DORMANT_SECS = 5 * 86400;
/** S1: the store the workshops fill, what a copy makes an hour, and what each arm uses (permutation-rules holding.rs CONVERSION_INPUTS). */
const ARMS_SLOT = RESOURCE_ORDER.indexOf(WORKSHOP.resource), WORKSHOP_MILLI = BigInt(WORKSHOP.perHour) * 1000n;
const WORKSHOP_INPUTS = [[RESOURCE_ORDER.indexOf('Ore'), BigInt(WORKSHOP.orePerArm)], [RESOURCE_ORDER.indexOf('Wood'), BigInt(WORKSHOP.woodPerArm)]];

function settleAccrual(a, t) {
  if (t <= a.t0) return 0n;
  const num = a.frac + a.rate * (t-a.t0), rem = ((num % 3600n)+3600n)%3600n;
  const next = a.value + (num-rem)/3600n;
  a.frac = rem; a.t0 = t;
  if (a.rate >= 0n) { if (a.value < a.cap) a.value = next < a.cap ? next : a.cap; }
  else if (next < 0n) { a.value = 0n; return -next > I64_MAX ? I64_MAX : -next; }
  else a.value = next;
  return 0n;
}

/**
 * Read-only projection of the economic state an owner action would settle.
 * Mirrors Holding::settle and proc::holding::settle_tiered: apply completed
 * effects at their completion time, carry Euclidean remainders, then accrue.
 * It never wakes a dormant village, moves lastOwnerAction or changes raw FS.
 * Finished walls free their queue slot only strictly after completion, as
 * commit_walls(now) does; combat continues to read the original province.
 */
export function projectedHolding(holding, now) {
  if (!holding?.stores?.length) return holding;
  const time = BigInt(Math.floor(Number(now)));
  const h = { ...holding,
    stores: holding.stores.map(a => ({ ...a, value: BigInt(a.value), rate: BigInt(a.rate), cap: BigInt(a.cap), t0: BigInt(a.t0), frac: BigInt(a.frac ?? 0) })),
    production: (holding.production ?? holding.stores.map(a => a.rate)).map(BigInt),
    upkeep: (holding.upkeep ?? holding.stores.map(() => 0n)).map(BigInt),
    queue: (holding.queue ?? []).map(q => q ? { ...q } : null),
    foodShortfall: BigInt(holding.foodShortfall ?? 0),
  };
  // (fix-pk507-1: the village's techs in effect, from the herald's non-enumerable researchMask — the program's
  //  net_rate applies research::prod_rate (agriculture food, writing science, currency gold +10 %) and a tier-up sets
  //  the caps to research::store_cap (administration +10 %); 0 when the holding carries no mask: unchanged)
  const techs = holdingTechs(holding);
  if (time < h.stores[0].t0) return h;
  const dorm = holding.lastOwnerAction === undefined ? null : BigInt(holding.lastOwnerAction)+BigInt(ECONOMIC_DORMANT_SECS);
  const settle = t => { for (let i=0;i<h.stores.length;i++) { const short = settleAccrual(h.stores[i],t); if(i===0) h.foodShortfall = clampBig(h.foodShortfall+short,0n,I64_MAX); } };
  // (lane6: every rate as the rules' Holding sets it — holding.rs net_rate, full_rates, limited_rates, lent_arms, dry_after,
  //  dry_at. The page set production − upkeep alone after a completion or dormancy, so a village with workshops was shown
  //  the ore and wood they use up as its own to spend. A holding that makes no arms gets the plain net rates, as before.)
  const asleep = t => dorm!==null && t>=dorm;
  const net = (i,sleeps) => { const prod=BigInt(prodRateWith(techs,i,Number(clampBig(h.production[i],0n,1000000n)))); return (sleeps ? prod/2n : prod)-clampBig(h.upkeep[i],0n,100000000000n); };
  const works = Math.max(ARMS_SLOT,...WORKSHOP_INPUTS.map(([i])=>i))<h.stores.length;
  const arms = () => works ? clampBig(h.production[ARMS_SLOT] ?? 0n,0n,1000000n) : 0n;
  const ownArms = () => { const own=arms()-BigInt(Number(holding.lentWorkshops ?? 0))*WORKSHOP_MILLI; return own>0n ? own : 0n; };
  const made = sleeps => sleeps ? ownArms()/2n : ownArms();
  /** Every store's rate with the workshops at `share` / 10,000 of full speed. */
  const ratesAt = (sleeps,share) => {
    const r=h.stores.map((_,i)=>net(i,sleeps)), out=made(sleeps);
    if(!works) return r;
    for(const [i,per] of WORKSHOP_INPUTS) r[i]-=out*per*share/10000n;
    r[ARMS_SLOT]-=out-out*share/10000n;
    r[ARMS_SLOT]-=(sleeps ? arms()/2n : arms())-out;   // the lent copies' share
    return r;
  };
  const full = sleeps => ratesAt(sleeps,10000n);
  /** … at the share the scarcer input's own production sustains. */
  const limited = sleeps => {
    const out=made(sleeps);
    let share=10000n;
    if(out>0n) for(const [i,per] of WORKSHOP_INPUTS) { const own=net(i,sleeps), s=(own>0n ? own : 0n)*10000n/(out*per); if(s<share) share=s; }
    return ratesAt(sleeps,share);
  };
  /** Whole seconds until the first input would fall below 0 at rates `r`; null when none falls. */
  const dryIn = r => {
    let first=null;
    if(ownArms()>0n) for(const [i] of WORKSHOP_INPUTS) if(r[i]<0n) {
      const a=h.stores[i], secs=clampBig(((a.value>0n ? a.value : 0n)*3600n+a.frac)/-r[i],0n,I64_MAX);
      if(first===null || secs<first) first=secs;
    }
    return first;
  };
  /** When workshops at full speed run an input dry; null when they make nothing, run limited already, or none falls. */
  const dryAt = () => {
    const t=h.stores[0].t0;
    if(made(asleep(t))<=0n) return null;
    const r=full(asleep(t)), secs=h.stores.some((a,i)=>a.rate!==r[i]) ? null : dryIn(r);
    return secs===null ? null : t+secs;
  };
  const setRates = r => { for(let i=0;i<h.stores.length;i++) h.stores[i].rate=r[i]; };
  const rates = t => { const r=full(asleep(t)); setRates(dryIn(r)===0n ? limited(asleep(t)) : r); };
  while (true) {
    const t0=h.stores[0].t0;
    const due=h.queue.map((q,i)=>({q,i})).filter(({q})=>q && [1,2,3].includes(q.kind) && BigInt(q.doneAt)>0n && BigInt(q.doneAt)<=time)
      .sort((a,b)=>Number(BigInt(a.q.doneAt)-BigInt(b.q.doneAt)) || a.i-b.i);
    const next=due.length ? (BigInt(due[0].q.doneAt)>t0 ? BigInt(due[0].q.doneAt) : t0) : null;
    // (Holding::settle: whichever comes first; at one time a completion, then dormancy, then an input run dry)
    const sleepDue=dorm!==null && dorm>t0 && dorm<=time, dryT=dryAt(), dry=dryT!==null && dryT<=time ? dryT : null, dryBefore=t=>dry!==null && dry<t;
    if(next===null || (sleepDue && dorm<next) || dryBefore(next)) {
      if(sleepDue && !dryBefore(dorm)) { settle(dorm); rates(dorm); continue; }
      if(dry!==null) { settle(dry); setRates(limited(asleep(dry))); continue; }
      break;
    }
    settle(next);
    const oldTier=Number(h.tier ?? 0);
    for(const {q,i} of due.filter(({q})=>BigInt(q.doneAt)<=next)) {
      if(q.kind===1 || q.kind===2) {
        const values=q.kind===1 ? h.production : h.upkeep;
        if(Number.isInteger(q.arg) && q.arg>=0 && q.arg<values.length) values[q.arg]=clampBig(values[q.arg]+BigInt(q.delta ?? 0),0n,q.kind===1 ? 1000000n : 100000000000n);
      } else if(q.kind===3 && Number(h.tier)<3) {
        h.tier=Number(h.tier)+1;
        const base=BigInt([2000,6000,15000,40000][h.tier])*1000n, cap=BigInt(storeCapWith(techs,Number(base)));
        for(const a of h.stores) a.cap=cap;
      }
      h.queue[i]=null;
    }
    if(Number(h.tier)!==oldTier) {
      // (lane C E1, 2026-11-16 — S1: the program's settle_tiered applies arms::base_production, whose ore entry is the
      //  village's terrain ore under the tier bonus; while the terrain is not known the M1 base is used, as rulebook
      //  copyNumber does. Off S1 seasonBase returns the M1 base unchanged.)
      const tierBase=t=>{ const m1=baseProduction(t); return seasonBase(m1,holding,{bonusPct:TIER_BONUS_PCT[t]??0}).map((v,i)=>v ?? m1[i]); };
      const before=tierBase(oldTier),after=tierBase(Number(h.tier));
      h.production=h.production.map((p,i)=>p+after[i]-before[i]);
    }
    rates(next);
  }
  settle(time);
  h.queue=h.queue.filter(q=>{
    if(q?.kind===4 && BigInt(q.doneAt)<time) { h.walls=Math.min(1200,Number(h.walls ?? 0)+Number(q.delta ?? 0)); return false; }
    return q!==null;
  });
  return h;
}

/** Accrual value at t (host `Accrual::value_at`: rate per hour, cap for positive rates, floored at 0). */
export function accrualAt(a, t) {
  const t0 = BigInt(a.t0), tt = BigInt(Math.floor(t));
  if (tt <= t0) return BigInt(a.value);
  const num = BigInt(a.frac) + BigInt(a.rate) * (tt - t0);
  const q = num / BigInt(HOUR), gain = num < 0n && num % BigInt(HOUR) !== 0n ? q - 1n : q;
  const v = BigInt(a.value) + gain;
  if (BigInt(a.rate) >= 0n) return BigInt(a.value) < BigInt(a.cap) ? (v < BigInt(a.cap) ? v : BigInt(a.cap)) : BigInt(a.value);
  return v < 0n ? 0n : v;
}

/**
 * (fix-landhorizon, Q-TG5-1 (a)) One store exactly as the program holds it at chain time `t`: milli-units and the
 * carried sub-unit remainder (`frac`, 0..3599), from the same settle (Holding::settle) as projectedHolding. storesAt
 * rounds to whole units for display; anything that predicts a later settle (the land horizon) reads this instead.
 */
export function storeExactAt(holding, t, index) {
  const a = projectedHolding(holding, t).stores[index];
  if (!a) return null;
  const s = { ...a, value: BigInt(a.value), frac: BigInt(a.frac ?? 0), rate: BigInt(a.rate), cap: BigInt(a.cap), t0: BigInt(a.t0) };
  settleAccrual(s, BigInt(Math.floor(Number(t))));
  return { value: Number(s.value), frac: Number(s.frac), rate: Number(s.rate), cap: Number(s.cap), t0: Number(s.t0) };
}

/** Stores in whole units at chain time `t`: `[{resource, value, perHour, cap}]` (stores hold milli-units). */
export function storesAt(holding, t, resources) {
  return projectedHolding(holding, t).stores.map((a, i) => ({
    resource: resources[i], value: Number(accrualAt(a, t) / 1000n), perHour: Number(BigInt(a.rate)) / 1000, cap: Number(BigInt(a.cap) / 1000n),
  }));
}

/**
 * The holding panel's facts at chain time `t`: `{state, final, shieldLeft,
 * dormantIn, releaseIn, queue, reserve, transits}`.
 */
export function holdingFacts(holding, season, t) {
  const last = Number(holding.lastOwnerAction);
  return {
    state: HOLDING_STATE[holding.state] ?? 'none',
    final: holding.state === 2,
    finalTs: Number(holding.finalTs),
    shieldLeft: Math.max(0, Number(holding.shieldUntil) - t),
    dormantIn: last + Number(season.dormantAfterSecs) - t,
    releaseIn: last + Number(season.releaseAfterSecs) - t,
    queue: holding.queue.filter(x => Number(x.doneAt) > 0).map(x => ({ kind: x.kind, arg: x.arg, doneIn: Number(x.doneAt) - t })),
    reserve: holding.reserve.map((n, unit) => ({ unit, troops: n })).filter(x => x.troops > 0),
    transits: holding.transit.map((tr, slot) => ({ slot, ...tr })).filter(tr => tr.state !== 0),
  };
}

/** Whether a host id belongs to a holding (same province, site and generation: a newer `gen` makes it stranded). */
export function hostOfHolding(id, holding) {
  const h = hostParts(id);
  return !!h && h.p === holding.p && h.q === holding.q && h.site === holding.site && h.gen === holding.gen;
}

/** A draft stays attached to its original village and generation. */
export const holdingByRef = (holdings, ref) => (holdings ?? []).find(h => ref && h.p === ref.p && h.q === ref.q && h.site === ref.site && h.gen === ref.gen) ?? null;

/**
 * The hosts of a holding in one decoded Province (its entries in states
 * 1–3): `[{id, unit, tile, state, troops, stamina, readyBell, pending,
 * inTransit}]` at bell `nowBell`.
 */
export function hostsIn(province, holding, nowBell) {
  return province.entries
    .filter(e => e.state >= 1 && e.state <= 3 && hostOfHolding(e.id, holding))
    .map(e => ({ id: e.id, unit: e.unit, tile: e.tile, state: e.state, troops: troopsOf(e.troops), stamina: staminaAt(e, nowBell), readyBell: e.readyBell,
      pending: e.pendOp, fromBell: e.fromBell, inTransit: hostInTransit(holding, e.id), entry: e }));
}

// ------------------------------------------------------------------ the capture lock (MC §5.8)
/**
 * frontier-abi `prologue::capture_locked` on the village's OWN Province: its site is mirrored as a holding (state 1) of
 * the next generation (u8, wrapping) — the village is being captured, and the program refuses its resident actions with
 * CapturePending. False for any other Province (a host elsewhere, or no Province read yet).
 */
export function captureLocked(province, holding) {
  if (!province || !holding || province.p !== holding.p || province.q !== holding.q) return false;
  return mirrorLocked(province, holding);
}
/** The mirror check alone, for a Province already known to be the village's own (fconquest capturePending looks it up by key). */
export function mirrorLocked(province, holding) {
  const m = province?.siteMirror?.[holding?.site];
  return m?.state === 1 && Number(m.gen) === ((Number(holding.gen) + 1) & 255);
}
/** The page's action names the program puts behind that lock (see actionBlocks). */
export const CAPTURE_LOCKED_ACTIONS = new Set(['Harvest', 'Build', 'Train', 'Muster', 'Garrison', 'Explore', 'Dissolve', 'Depart']);

// ------------------------------------------------------------------ resident actions (I-29, I-44)
/**
 * What blocks an action now (`[]` = send it): program error names the
 * program would answer. `ctx = {holding, citizen, province (decoded or
 * null), nowBell, host (hostsIn row)?}`.
 */
export function actionBlocks(name, ctx) {
  const out = [];
  const resident = ['Muster', 'Dissolve', 'Garrison', 'Explore', 'Depart'].includes(name);
  if (!ctx.holding) return ['NoTicket'];
  // (2026-11-16: the program's capture lock — CapturePending — before the other checks, as the program orders them:
  //  always for the actions on the village's own province (holding.rs own_province_unlocked for Harvest/Build/Train,
  //  host.rs lock_own for Muster/Garrison), and for Explore/Dissolve/Depart only when the host's province — the one
  //  `ctx.province` names here — is the village's own (holding.rs explore_as, host.rs dissolve_as/depart_as))
  if (CAPTURE_LOCKED_ACTIONS.has(name) && captureLocked(ctx.province, ctx.holding)) out.push('CapturePending');
  if (resident && !isFinal(ctx.holding, ctx.province, ctx.now ?? 0, ctx.nowBell ?? 0)) out.push('NotFinal');
  if (resident && (!ctx.province || ctx.province.resolvedNext + 1 < ctx.nowBell)) out.push('NotResident');
  if (name === 'Muster' && ctx.province && ctx.province.p === ctx.holding.p && ctx.province.q === ctx.holding.q && provinceFull(ctx.province, ctx.holding.faction)) out.push('ProvinceFull');
  if (['Dissolve', 'Explore', 'Depart'].includes(name)) {
    const h = ctx.host;
    if (!h || h.state !== 1) out.push('HostBusy');
    else {
      if (h.pending !== 0) out.push('HostBusy');
      if (h.inTransit) out.push('HostInTransit');
    }
  }
  if (name === 'Explore' && ctx.host && ctx.host.unit !== SCOUT) out.push('NotScout');
  if (name === 'Explore' && ctx.holding.explore?.state) out.push('Explored');
  return out;
}

// (2026-11-16: host.rs muster_as counts the village's own Province before it writes the new host: hosts standing or
//  forming (entry states 1 and 2) — PROVINCE_HOST_CAP of them in all, FACTION_RESIDENT_CAP of the village's nation —
//  and a free entry; any of them → ProvinceFull. The page offered the Muster and only the send was refused.)
/** permutation-rules host.rs PROVINCE_HOST_CAP, FACTION_RESIDENT_CAP; clash.rs Occupancy::STORAGE (the Province's entries). */
export const PROVINCE_HOST_CAP = 48, FACTION_RESIDENT_CAP = 8, PROVINCE_ENTRIES = 56;
/** host.rs muster_as's ProvinceFull on a decoded Province, for a host of `faction`. The free-entry check needs every entry (a full decode). */
export function provinceFull(province, faction) {
  const es = Array.isArray(province?.entries) ? province.entries : null;
  if (!es) return false;
  const standing = es.filter(e => e?.state === 1 || e?.state === 2);
  if (standing.length >= PROVINCE_HOST_CAP || standing.filter(e => e.faction === faction).length >= FACTION_RESIDENT_CAP) return true;
  return es.length >= PROVINCE_ENTRIES && !es.some(e => e?.state === 0);
}

// (2026-11-16: host.rs garrison_as → GarrisonState::change: the pending changes of turns before resolved_next are applied
//  (clamped to 0…30,000), then a positive change above the room left (30,000 less the troops and the changes still
//  pending) is refused (HOST_TOO_LARGE). The page's form sent any number.)
/** permutation-rules host.rs MAX_HOST_TROOPS (whole troops); frontier-abi province.rs NO_BELL. */
export const GARRISON_MAX_TROOPS = 30_000, NO_BELL = 0xffffffff;
const bigOf = x => { try { return BigInt(x ?? 0); } catch { return 0n; } };
/** GarrisonState::room of a decoded site mirror at the province's `resolvedNext`, in whole troops (a change of n fits when n ≤ it). */
export function garrisonRoom(mirror, resolvedNext) {
  const MAX = BigInt(GARRISON_MAX_TROOPS) * 1000n, rn = Number(resolvedNext);
  const pend = [[mirror?.pend0Bell, mirror?.pend0Delta], [mirror?.pend1Bell, mirror?.pend1Delta]]
    .map(([b, d]) => [Number(b), bigOf(d)]).filter(([b, d]) => b !== NO_BELL && d !== 0n).sort((x, y) => x[0] - y[0]);
  let troops = bigOf(mirror?.garrison), left = 0n;
  for (const [b, d] of pend) {
    if (b < rn) { troops += d; troops = troops < 0n ? 0n : troops > MAX ? MAX : troops; } else left += d;
  }
  const room = MAX - (troops + left);
  return Number((room < 0n ? 0n : room > MAX ? MAX : room) / 1000n);
}

const TILE_AT = new Map(TILE_OFFSETS.map((o, i) => [`${o.q},${o.r}`, i]));
/** Tile indices one hex away from tile `idx` inside the same province. */
export const tileNeighbours = idx => {
  const o = TILE_OFFSETS[idx];
  return o ? DIRECTIONS.map(([dq, dr]) => TILE_AT.get(`${o.q + dq},${o.r + dr}`)).filter(i => i !== undefined) : [];
};

// ------------------------------------------------------------------ lazy finality (§5.6 step 5, I-29, I-47)
/** Bells after which a ticket cohort counts as closed whatever it holds (Province `COHORT_BELLS`). */
export const COHORT_BELLS = 24;
/** frontier-abi `prologue::cohort_closed`: no open record of `ticketBell` in the Province (or 24 bells passed). */
export function cohortClosed(province, ticketBell, nowBell) {
  if (nowBell >= ticketBell + COHORT_BELLS) return true;
  return (province?.ticketCohorts ?? []).every(c => c.bell !== ticketBell || c.filed === 0 || c.settled >= c.filed);
}
/**
 * frontier-abi `prologue::finality_due`: the provisional → final flip the
 * program applies inside the next resident action that carries the
 * holding's own Province (state 1, `now ≥ final_ts`, cohort closed). W6-D:
 * the page used to wait for state 2, which no instruction writes before
 * such an action, so Muster, Garrison, Explore and Depart stayed disabled
 * on a holding the program would take as final.
 */
export function finalityDue(holding, province, now, nowBell) {
  if (!holding || holding.state !== 1 || !province) return false;
  if (province.p !== holding.p || province.q !== holding.q) return false;
  return now >= Number(holding.finalTs) && cohortClosed(province, holding.ticketBell, nowBell);
}
/** Final for a resident action in `province`: state 2, or the lazy flip is due. */
export const isFinal = (holding, province, now, nowBell) => holding?.state === 2 || finalityDue(holding, province, now, nowBell);

/**
 * Explore targets of a Scout host: the passable tiles within one hex of its
 * tile, not yet explored in the Province (`explored_mask`). `neighbours(tile)`
 * gives the tile indices one hex away (fgeo-based, injected for tests).
 */
export function exploreTargets(province, host, neighbours = tileNeighbours) {
  const mask = BigInt(province.exploredMask), pass = BigInt(province.passableMask);
  return neighbours(host.tile).filter(i => ((pass >> BigInt(i)) & 1n) && !((mask >> BigInt(i)) & 1n));
}
