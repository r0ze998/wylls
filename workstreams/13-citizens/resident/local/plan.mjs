// ⑬ local resident's MULTI-TURN PLANS (2026-11-22, reports/playable-2-3-4-13.md §2 step 3). KEY-FREE and pure.
//
// The resident's goal (goals.mjs: plan depth, reserve, patience) becomes a plan of its own village's next orders —
// a build chain on the page's own catalogue (brain.mjs planBuildsReal), training from what the chain leaves, a host
// from the trained reserve — and workstream 04's plan store (workstreams/04-execution src/plans.rs) runs it, one
// step per turn, through restarts (executor.mjs). Only the six local orders — and, in a local wide-land world, the wide
// land's own (external-wide-orders: WideClaim, WideTrain/WideMuster/WideDepart, the rim → wide Expedition; wide.mjs);
// and — in a local `--coexist` world only (owner Q4 a, r0ze 2026-12-07; Q-I4C-1 a) — the resident's own caravan:
// BuildVault (its own storehouse, when it has none in its village's province and a store is near its cap), SendCaravan
// to it and SettleCaravan once it has arrived (caravan.mjs). Never a caravan in any other world.
//
// (Q-RES2-1 a + b, r0ze 2026-12-02) BUILD FIRST: a plan never lets a Train spend what a left-out Build is missing once a
// host guards the village, and plans the Food building first when Food is what is missing (buildFirst).
//
//   makePlanSteps(obs, goal)   → the steps of a new plan, each with what must still be true when it is sent (`expect`)
//   checkStep(step, obs, mem)  → {go: candidate} | {wait: why} | {replan: why} — the same checks the page makes
//                                (buildOffers, trainCost, the host rules, resident_ok); a step whose world changed under
//                                it (a copy that exists already, a building the page no longer offers, a shortfall
//                                production will not cover in the goal's patience) is a replan, never a blind send;
//                                a copy my landed builds say exists but the record does not show yet is a wait, and
//                                a Build the chain refused for resources waits until the stock has grown (LP9-4).
import { planBuildsReal, PLAN_ITEMS, LOCAL_LIMITS, recordBehind, refusalHold, buildSpend, missingOf } from './brain.mjs';
import { buildOffers, trainCost, HOST_TROOPS, TRANSIT_SLOTS, copyNumber, duplicateCost } from '../../../../permutation-server/web/frontier/hud/rulebook.mjs';
import { BUILD_ITEMS } from '../../../../permutation-server/web/frontier/fland.mjs';
import { RESOURCE_ORDER } from '../../../../permutation-server/web/frontier/resources.mjs';
import { CARAVAN_ORDERS, CARAVAN_LIMITS, PLAN_LANE, caravanSteps, checkCaravanStep } from './caravan.mjs';
import { WIDE_ORDERS, WIDE_HOST_ORDERS, WIDE_LIMITS, EXPEDITION, saveHold, claimNotDue, claimSettling, claimNotFinal, claimCost, claimOrder, expeditionNotDue, wideHostDecision, departMeta, expeditionFields } from './wide.mjs';

export const PLAN_SCHEMA = 'p04-plan/0.1';
/** The orders a plan may hold (workstreams/04-execution src/plans.rs LOCAL_ORDERS). */
export const PLAN_ORDERS = Object.freeze(['Join', 'PlaceHome', 'Harvest', 'Build', 'Train', 'Muster', ...WIDE_ORDERS, ...CARAVAN_ORDERS]);
export const PLAN_LIMITS = Object.freeze({
  /** steps in a plan the resident makes */
  steps: 12,
  /** turns one step may wait (resources, a full queue, the province's resolved turn) before the plan is remade */
  maxWaitBells: 48,
  /** plans one resident makes in one world (a cap on replanning churn) */
  maxPlans: 24,
  /** spearmen per training step, and the host's size */
  trainN: 100,
  musterTroops: 100,
  /** (item ㉒) a step is planned only when the stock the plan leaves, plus production, pays for it within this many turns
   *  after the step before it (CivBench's RAG@K window K = 10; the commitment log's due limit, owner Q-CB-4) */
  affordWithinBells: 10,
  /** (Q-RES2-1 a+b, r0ze 2026-12-02) BUILD FIRST: a Train that spends a resource a left-out Build is missing is left out
   *  too while the village's guard already holds one host (`guardTroops`), and when Food is what a Build is missing the
   *  Food building (it costs no Food) is planned first. `false`: the planner before it — an ABLATION for measurements
   *  and tests only. */
  buildFirst: true,
  /** (Q-RES2-1 a) "one host": the reserve's spearmen plus the village's own hosts in its province (guardOf) */
  guardTroops: 100,
  /** (Q-RECS-4 b, r0ze 2026-12-02 omakase) PEACE CAP: no Train among the village's own steps while the guard already
   *  holds this many spearmen (N = 2 hosts) and no warning that asks for troops is shown (threatOf). `null`: no cap — the
   *  planner before it, an ABLATION for measurements and tests only. The wide land's own trainings (an expedition's
   *  host, wideSteps) are not the village's guard and are never capped. */
  peaceGuardTroops: 200,
  /** (Q-L428-1 a, r0ze 2026-12-02 omakase) a WideClaim is a plan step only when its settler cost is in the stores or
   *  production covers it within `affordWithinBells` (the rule item ㉒ applies to every Build); a longer save is the
   *  brain's (its save holds, wide.mjs saveHold) and no plan is made meanwhile. `false`: the planner before it (the claim
   *  planned up to WIDE_LIMITS.savePatienceBells away, then waited out the 48-turn patience) — an ABLATION only. */
  claimInWindow: true,
});

/** The warnings the resident is shown this turn (obs.worldGoals, client `--goals`: the page card under its fog) that ask
 *  for troops — winaware.mjs's own kinds. `defend`: its nation's flag keep contested or keep under siege (Q-RECS-2: the
 *  build-first rule (a) stands aside); `any`: those or a rival one flag keep from the need (Q-RECS-4: no peace cap).
 *  Not read (no `--goals`, the judge off): no warning — the village is planned as in peace. Pure. */
export const DEFEND_WARNINGS = Object.freeze(['own-flag-contested', 'own-keep-sieged']);
export const TROOP_WARNINGS = Object.freeze([...DEFEND_WARNINGS, 'rival-near-need']);
export function threatOf(obs) {
  const w = obs?.worldGoals?.on && Array.isArray(obs.worldGoals.warnings) ? obs.worldGoals.warnings : [];
  const kinds = new Set(w.map(x => x?.kind));
  const defend = DEFEND_WARNINGS.filter(k => kinds.has(k)), any = TROOP_WARNINGS.filter(k => kinds.has(k));
  return { defend: defend.length > 0, any: any.length > 0, kinds: any };
}

const stockOf = obs => (obs?.stores ?? []).map(s => s.value);
const rateOf = obs => (obs?.stores ?? []).map(s => s.perHour);
const vOf = obs => ({ holding: { p: obs.holding.p, q: obs.holding.q, site: obs.holding.site } });

/**
 * The steps of a new plan for a village (`obs` from observe.mjs with a readable village): `builds` builds of the
 * goal's plan (each the resource the village makes least of), with a harvest, two trainings and a host woven in:
 *   B B B Harvest Train B B Train B … Muster
 * → `[{name, fields, expect, note}]` (p04-plan/0.1 steps), or null when the village is not readable.
 */
export function makePlanSteps(obs, goal, opts = {}) {
  return makePlan(obs, goal, opts)?.steps ?? null;
}

/**
 * (item ㉒, CivBench problem 2 — "plans not executed": every miss of #341's log was a build the village could not pay
 * for in 10 turns, Ore copy 3) makePlanSteps' plan, with NO step the village cannot afford: the stock is carried
 * through the steps (each step's cost taken, production added for the turns waited), and a step whose missing
 * resources production does not cover within `limits.affordWithinBells` turns of the step before it is LEFT OUT —
 * with what it misses (`left`), so the log, the model and the owner see why (as Voyager's failedCraftFeedback says
 * "I cannot make X because I need: N more Y"). A build left out takes its later copies with it (their copy numbers
 * would be wrong). A Muster needs the reserve the plan's own trainings leave. GOAP's rule (Orkin, F.E.A.R.): an
 * action is planned only when its preconditions hold in the state the plan before it leaves.
 * Production is counted at today's rates (a building's own production is not counted before it is built: low, never
 * high). The wide land's front steps (wideSteps) are kept as they are (their own save rule); a WideClaim among them
 * takes its settler cost from the stock first. A plan of nothing but a Harvest or a Muster is no plan (`steps: []`).
 * → `{steps, left: [{name, item?, copy?, missing: {Ore: 340}, turns, why}]}`, or null when the village is not readable.
 */
export function makePlan(obs, goal, { limits = PLAN_LIMITS, mem = null } = {}) {
  if (!obs?.holding || !obs.settled || !Array.isArray(obs.stores) || obs.stores.length < 6) return null;
  const n = Math.max(4, limits.steps);
  const builds = n - 4;   // + Harvest, Train, Train, Muster
  const chain = planBuildsReal(obs.settled, rateOf(obs), builds, obs.nowSecs ?? 0);
  const b = chain.map(c => ({ name: 'Build', fields: { item: c.item }, expect: { copy: c.n }, note: `${BUILD_ITEMS[c.item].resource} copy ${c.n}` }));
  const train = { name: 'Train', fields: { unit: 0, n: limits.trainN }, expect: {}, note: `${limits.trainN} spearmen` };
  const steps = [];
  const take = k => steps.push(...b.splice(0, k));
  take(3);
  steps.push({ name: 'Harvest', fields: {}, expect: {}, note: 'settle my village (the owner\'s touch)' });
  steps.push({ ...train });
  take(2);
  steps.push({ ...train });
  take(b.length);
  steps.push({ name: 'Muster', fields: { unit: 0, troops: limits.musterTroops, tile: obs.holding.tile ?? null }, expect: { reserveAtLeast: limits.musterTroops }, note: `a host of ${limits.musterTroops} guards the village` });
  // (LP9-4: a Build the chain refused for resources, still held, is not the plan's first step: the first step that
  //  is not such a Build goes first — each replan began with the same refused mine, sent at once)
  const held = st => st.name === 'Build' && refusalHold(mem, obs, st.fields.item);
  if (held(steps[0])) { const i = steps.findIndex(st => !held(st)); if (i > 0) steps.unshift(...steps.splice(i, 1)); }
  // (external-wide-orders: the wide land's steps first, each followed by two of the village's own — wideSteps)
  const front = mem ? wideSteps(obs, mem, { limits }) : [];
  // (Q-L428-1 a: a claim saved for beyond the plan's window is no step; no plan is made — the brain acts, with its save)
  if (front.save) return { steps: [], left: [front.save] };
  const threat = threatOf(obs);
  const { kept, left } = limits.buildFirst === false ? affordable(obs, steps, { limits, front, threat }) : buildFirst(obs, steps, { limits, front, held, threat });
  // (Q4 a: a coexist world's caravan — the send first, its delivery after the village's next two steps, so the road's
  //  turns are not waited out idle; a caravan already on the road is delivered at once when it has arrived.
  //  Q-I4C-1 a: a new storehouse first, then the village's next two steps while the herald comes to show it, then the
  //  send and, two village steps later, the delivery)
  const all = mem ? caravanSteps(obs, mem) : [];
  const vaultStep = all[0]?.name === 'BuildVault' ? all[0] : null;
  const cv = vaultStep ? all.slice(1) : all;
  if (!kept.some(st => st.name === 'Build' || st.name === 'Train') && !front.length && !all.length) return { steps: [], left };
  // (a touch before its claim stays next to it: builds between them would spend the saved cost — live run2)
  if (front[0]?.name === 'Harvest') kept.unshift(...front); else front.forEach((w, k) => kept.splice(k * 3, 0, w));
  if (cv.length) {
    const settle = cv[cv.length - 1], send = cv.length > 1 ? cv[0] : null;
    const arrived = !send && checkCaravanStep({ ...settle, idx: 0 }, obs, mem).go;
    if (send) kept.unshift(send);
    kept.splice(arrived ? 0 : Math.min(kept.length, send ? 3 : 2), 0, settle);
  }
  if (vaultStep) {
    // (the send moves back behind the storehouse and the village's next steps; its delivery stays two steps after it)
    const lead = CARAVAN_LIMITS.buildLeadSteps;
    if (cv.length) {
      const send = kept.shift(), settle = kept.splice(kept.indexOf(cv[cv.length - 1]), 1)[0];
      const at = Math.min(kept.length, lead);
      kept.splice(at, 0, send);
      kept.splice(Math.min(kept.length, at + 1 + 2), 0, settle);
    }
    kept.unshift(vaultStep);
  }
  return { steps: kept, left };
}

/** The village's guard a plan starts from: the reserve's spearmen and its own hosts standing in its own province
 *  (observe.mjs `hosts`, the page's hostsIn; not read: the reserve alone — low, never high). */
export const guardOf = obs => Number(obs?.settled?.reserve?.[0] ?? 0) + (obs?.hosts ?? []).reduce((n, h) => n + (Number(h?.troops) > 0 ? Number(h.troops) : 0), 0);

/**
 * (Q-RES2-1 a + b, r0ze 2026-12-02 "the recommended options"; basis reports/research-res2.md §2: Unciv "don't make any
 * military units here. Infrastructure first!", Freeciv "no need to defend yet" without danger, FreeCol BUILDING 0.9 vs
 * DEFENCE 0.1 and its goods wish for what a build lacks, UAlbertaBot's blocking queue — a lower item may not take the
 * inputs of the item above it. Live, item13 g1: no build after turn 52, every plan `Harvest, Train, Train, Muster`, 25
 * trainings, wood 1,233 / stone 1,295 idle.)
 * `affordable()` run to a fixed point over what the left-out Builds are missing:
 *   (b) Food among it → the Food building is the plan's first build (the chain's own first Food copy moved up, or the
 *       next Food copy in place of the chain's last build) — it costs no Food, and it is what makes the Food;
 *   (a) a Train whose cost uses one of the missing resources is left out too, once the guard (guardOf + the plan's own
 *       trainings) holds `limits.guardTroops`.
 * → affordable()'s `{kept, left, turns}`; a left-out Train says which Build it stands aside for. Pure.
 */
export function buildFirst(obs, steps, { limits = PLAN_LIMITS, front = [], held = () => false, threat = null } = {}) {
  let order = steps, r = affordable(obs, order, { limits, front, threat });
  // (verify-pr428: what the Builds were missing is KEPT across the passes. Read anew each pass, a resource the Builds
  //  stopped missing once the Trains stood aside dropped out again, the Trains came back, and the plan ended as it began:
  //  a Train spending the Food a left-out Build is missing, beside a host. At most one pass per resource.)
  const spare = new Map();
  for (let pass = 0; pass < RESOURCE_ORDER.length; pass++) {
    let grew = false;
    for (const [res, note] of spareOf(r.left)) if (!spare.has(res)) { spare.set(res, note); grew = true; }
    if (!grew) break;
    if (spare.has('Food')) order = foodFirst(obs, order, held);
    // (Q-RECS-2, r0ze 2026-12-02 omakase; research-res2 §7 — Freeciv's danger-gated defenders, Unciv's war footing: a
    //  warning on the nation's own flag keep or keep puts the army first again: (a) stands aside on that turn's plan;
    //  (b), the Food building first, stays — it spends no Food and takes no troops)
    r = affordable(obs, order, { limits, front, spare: threat?.defend ? null : spare, threat });
  }
  return r;
}
/** What the left-out Builds are missing: resource name → the first such Build's note ("Ore copy 3"). */
function spareOf(left) {
  const m = new Map();
  for (const l of left) if (l.name === 'Build') for (const res of Object.keys(l.missing ?? {})) if (!m.has(res)) m.set(res, `${BUILD_ITEMS[l.item].resource} copy ${l.copy ?? '?'}`);
  return m;
}
/** (Q-RES2-1 b) The steps with the Food building as the first Build (unless a refusal holds it, or it costs Food). */
function foodFirst(obs, steps, held) {
  const food = BUILD_ITEMS.find(b => b.resource === 'Food' && b.cost);
  if (!food || !PLAN_ITEMS.includes(food.item)) return steps;
  const isB = st => st.name === 'Build', isFood = st => isB(st) && st.fields.item === food.item;
  const out = [...steps], firstB = out.findIndex(isB);
  if (firstB < 0 || isFood(out[firstB])) return steps;
  const at = out.findIndex(isFood);
  let step;
  if (at >= 0) [step] = out.splice(at, 1);
  else {
    const n = copyNumber(obs.settled, food.item);
    step = { name: 'Build', fields: { item: food.item }, expect: { copy: n }, note: `Food copy ${n}` };
    // (the plan keeps its length: the chain's last build — the highest copy of its item — makes room)
    out.splice(out.map(isB).lastIndexOf(true), 1);
  }
  if (duplicateCost(food.cost[0], step.expect.copy) > 0 || held(step)) return steps;
  step = { ...step, note: `${step.note}: first, Food is what my other builds are missing` };
  out.splice(Math.min(firstB, out.length), 0, step);
  return out;
}

/** (item ㉒) The village's steps a plan can pay for, in order, and the ones left out with what they miss. Pure.
 *  `spare` (Q-RES2-1 a, buildFirst): the resources the left-out Builds are missing — a Train that spends one is left out
 *  while the guard holds `limits.guardTroops`. */
export function affordable(obs, steps, { limits = PLAN_LIMITS, front = [], spare = null, threat = null } = {}) {
  const stock = [...stockOf(obs)], pv = Number(obs.programVersion ?? 1), win = limits.affordWithinBells;
  // (`affordWithinBells: null`: the plan before item ㉒, nothing left out — an ABLATION for measurements and tests only)
  if (win === null) return { kept: [...steps], left: [], turns: null };
  const rate = rateOf(obs);
  let reserve = Number(obs.settled?.reserve?.[0] ?? 0), guard = guardOf(obs);
  if (front.some(st => st.name === 'WideClaim')) (claimCost(obs).need ?? []).forEach((c, r) => { stock[r] -= c; });
  const kept = [], left = [], gone = new Set();
  let t = 0;
  const leave = (st, missing, turns, why) => left.push({ name: st.name, ...(st.name === 'Build' ? { item: st.fields.item, copy: st.expect?.copy ?? null } : {}), missing, turns, why });
  for (const st of steps) {
    if (st.name === 'Build' && gone.has(st.fields.item)) { leave(st, {}, null, `an earlier copy of ${BUILD_ITEMS[st.fields.item].resource} was left out`); continue; }
    if (st.name === 'Muster') {
      if (reserve < st.fields.troops) { leave(st, { spearmen: st.fields.troops - reserve }, null, `the plan's reserve ${reserve} spearmen: the host needs ${st.fields.troops}`); continue; }
      reserve -= st.fields.troops; kept.push(st); t += 1; continue;
    }
    const cost = st.name === 'Build' ? BUILD_ITEMS[st.fields.item].cost.map((c, r) => planCost(st, r, c)) : st.name === 'Train' ? trainCost(st.fields.unit, st.fields.n, pv) : null;
    if (!cost) { kept.push(st); t += 1; continue; }
    // (Q-RECS-4 b: the peace cap — research-res2 §2 Unciv max(7, cities × 5), FreeCol colonies + 1: no more peace-time
    //  hosts once the guard holds N; any warning that asks for troops lifts it)
    if (st.name === 'Train' && Number.isFinite(limits.peaceGuardTroops) && guard >= limits.peaceGuardTroops && !threat?.any) {
      leave(st, {}, null, `peace cap: my guard already holds ${guard} spearmen (the peace cap is ${limits.peaceGuardTroops}) and no warning asks for troops`); continue;
    }
    if (st.name === 'Train' && spare?.size && guard >= limits.guardTroops) {
      const eats = RESOURCE_ORDER.filter((res, r) => cost[r] > 0 && spare.has(res));
      if (eats.length) { leave(st, {}, null, `stands aside for my builds: it would spend ${eats.join(', ')}, which ${spare.get(eats[0])} is missing, and my guard already holds a host (${guard} spearmen)`); continue; }
    }
    const m = missingOf({ stores: rate.map(perHour => ({ perHour })) }, cost, stock);
    const wait = m.turns === null ? null : Math.max(1, m.turns);
    if (wait === null || wait > win) {
      leave(st, m.short, m.turns, `${Object.entries(m.short).map(([r, n]) => `${r} ${n}`).join(', ')} missing: production covers it in ${m.turns === null ? 'no' : m.turns} turn(s), past ${win}`);
      if (st.name === 'Build') gone.add(st.fields.item);
      continue;
    }
    rate.forEach((ph, r) => { stock[r] += (ph * wait) / 6 - (cost[r] ?? 0); });
    if (st.name === 'Train') { reserve += st.fields.n; guard += st.fields.n; }
    t += wait; kept.push(st);
  }
  return { kept, left, turns: t };
}
// (a Build step's cost: the chain's copy price — BUILD_ITEMS cost at the step's copy number, as planBuildsReal prices it)
const planCost = (st, r, c) => (Number.isInteger(st.expect?.copy) ? duplicateCost(c, st.expect.copy) : c);

/**
 * (external-wide-orders) The wide land's steps of a new plan, in a local wide-land world with `obs.wideLand` (wide.mjs):
 *   a ready rim host, an expedition due        [Expedition]
 *   a wide village with the planner's next act  its chain from there: [WideTrain, WideMuster, WideDepart] (or the tail)
 *   a wide claim due, its settler cost in the stores or covered by production within the plan's wait
 *                                              [WideClaim] (the plan waits for the stores: the save)
 *   an expedition due and no host at home       [Train 100 (reserve short), Muster, Expedition]
 * → steps (p04-plan/0.1; a wide act's fields are made when it is sent: its seal, arrival and site are of that turn).
 */
export function wideSteps(obs, mem, { limits = PLAN_LIMITS } = {}) {
  if (!obs?.wideLand || !obs.holding) return [];
  const xNot = expeditionNotDue(obs, mem), x = obs.wideLand.expedition;
  const step = (name, note, fields = {}, expect = {}) => ({ name, fields, expect, note });
  if (!xNot && x?.ok) return [step(EXPEDITION, 'a ready host of my rim village marches into the wide land')];
  const hd = wideHostDecision(obs, mem);
  if (hd.decision) return WIDE_HOST_ORDERS.slice(Math.max(0, WIDE_HOST_ORDERS.indexOf(hd.decision.name))).map(n => step(n, `my wide village: ${n}`));
  // (an expedition due, no host at home, the reserve already holds one: a muster spends nothing of a claim's settler cost,
  //  so the host is formed and sent before the save — live run2: a fresh rim village holds a reserve from the start)
  const reserve0 = Number(obs.settled?.reserve?.[0] ?? 0);
  if (!xNot && x && x.hosts === 0 && obs.holding.tile !== undefined && reserve0 >= limits.musterTroops) {
    const troops = Math.min(HOST_TROOPS.max, Math.floor(reserve0 / 100) * 100, 300);
    return [step('Muster', `a host of ${troops} for an expedition into the wide land`, { unit: 0, troops, tile: obs.holding.tile }, { reserveAtLeast: troops }), step(EXPEDITION, 'the new host marches into the wide land')];
  }
  // (ws13-territory: a site whose tile is claimed first — the brain's own tile claim, not a plan step — is a claim due too)
  const co = !claimNotDue(obs, mem) && !claimSettling(obs, mem) ? claimOrder(obs, mem) : {};
  if (co.order || co.tileFirst) {
    const c = coverable(obs, claimCost(obs).need);
    // (a provisional first village with the cost in the stores: the owner's touch first — the lazy final flip)
    if (claimNotFinal(obs) && !Object.keys(c.short).length) return [step('Harvest', 'the owner\'s touch: the program flips my provisional village to final on my own next action'), step('WideClaim', `claim wide land (slot ${obs.wideLand.slot})`)];
    // (Q-L428-1 a: live-428, main and #428 alike — [WideClaim, Harvest] waited 49 turns for the settler cost, past the
    //  executor's 48-turn patience, and was remade to wait again; one Harvest and one Train in 92 turns. Beyond the plan's
    //  window the save is the brain's: `save` says why, and makePlan makes no plan)
    const win = limits.affordWithinBells;
    if (limits.claimInWindow !== false && win !== null && Number.isFinite(c.bells) && c.bells > win && c.bells <= WIDE_LIMITS.savePatienceBells)
      return Object.assign([], { save: { name: 'WideClaim', missing: c.short, turns: c.bells, why: `saving for the settler cost: ${Object.entries(c.short).map(([r, n]) => `${r} ${n}`).join(', ')} missing, production covers it in ${c.bells} turn(s), past ${win}: no plan, my brain saves meanwhile` } });
    if (Number.isFinite(c.bells) && c.bells <= WIDE_LIMITS.savePatienceBells) return [step('WideClaim', `claim wide land (slot ${obs.wideLand.slot}): the settler cost ${Object.keys(c.short).length ? `in about ${c.bells} turn(s)` : 'is in my stores'}`)];
  }
  if (!xNot && x && x.hosts === 0 && obs.holding.tile !== undefined) {
    const reserve = Number(obs.settled?.reserve?.[0] ?? 0), troops = Math.min(HOST_TROOPS.max, Math.max(limits.musterTroops, Math.floor(reserve / 100) * 100));
    const muster = step('Muster', `a host of ${troops} for an expedition into the wide land`, { unit: 0, troops, tile: obs.holding.tile }, { reserveAtLeast: troops });
    return [...(reserve < troops ? [step('Train', `${troops - Math.floor(reserve / 100) * 100} spearmen for the expedition's host`, { unit: 0, n: Math.max(100, troops - Math.floor(reserve / 100) * 100) })] : []), muster, step(EXPEDITION, 'the new host marches into the wide land')];
  }
  return [];
}

/** The plan spec (p04-plan/0.1) the store accepts. */
// (`coexist`: a local --coexist world — the spec says `lane: "coexist"`, the only spec whose caravan steps the store keeps)
export function planSpec({ planId, owner, world, goal, steps, replaces = null, coexist = false }) {
  return { schema: PLAN_SCHEMA, planId, owner, world, goal, ...(coexist ? { lane: PLAN_LANE } : {}), ...(replaces ? { replaces } : {}), maxAttempts: 3, steps };
}

/** Production alone covers `cost` (by resource index) within `patience` turns? → {short, bells} (bells Infinity: never). */
export function coverable(obs, cost) {
  const stock = stockOf(obs), rate = rateOf(obs);
  let bells = 0;
  const short = {};
  (cost ?? []).forEach((c, r) => {
    const s = c - (stock[r] ?? 0);
    if (s > 0) {
      short[RESOURCE_ORDER[r]] = s;
      const perBell = (rate[r] ?? 0) / 6;
      bells = Math.max(bells, perBell > 0 ? Math.ceil(s / perBell) : Infinity);
    }
  });
  return { short, bells };
}

const failHeld = (mem, key, bell) => {
  const f = mem?.failures?.[key];
  return f && Number.isInteger(f.until) && f.until > bell ? `held after ${f.count} refusal(s) until turn ${f.until}` : null;
};

/**
 * Whether plan step `step` (a view step of the store: {idx, name, fields, expect}) may be sent now. Every check is
 * one the page makes for a person; nothing is guessed (an unread number is a wait). `patience` (turns): how long a
 * shortfall may take production to cover before the step is a replan.
 */
export function checkStep(step, obs, mem, { patience = 36 } = {}) {
  const bell = obs?.bell;
  if (!PLAN_ORDERS.includes(step?.name)) return { replan: `step ${step?.idx}: ${step?.name} is not a local order` };
  if (WIDE_ORDERS.includes(step.name)) return checkWideStep(step, obs, mem, { patience });
  if (CARAVAN_ORDERS.includes(step.name)) {
    const fh = failHeld(mem, step.name, bell);
    return fh ? { wait: fh } : checkCaravanStep(step, obs, mem, { patience });
  }
  if (!obs?.holding || !obs.settled || !Array.isArray(obs.stores) || obs.stores.length < 6) {
    return step.name === 'Join' || step.name === 'PlaceHome' ? { replan: 'plans start once the village exists' } : { wait: 'my village\'s record is not readable' };
  }
  const v = vOf(obs);
  const cand = (id, kind, order) => ({ go: { id, kind, order, score: 1, why: `plan step ${step.idx}: ${step.note ?? step.name}` } });
  const fh = failHeld(mem, step.name === 'Build' ? `Build:${step.fields.item}` : step.name, bell);
  if (fh) return { wait: fh };
  switch (step.name) {
    case 'Build': {
      const item = step.fields.item;
      if (!PLAN_ITEMS.includes(item)) return { replan: `build item ${item} is not one of my plan's` };
      const rh = refusalHold(mem, obs, item);
      if (rh) return { wait: rh };
      // (LP9-4: reconcile with my own landed builds before replanning. The herald trails the chain: a build that
      //  landed and is not in the record yet reads as one copy fewer — wait for it, never replan or price from it)
      const behind = recordBehind(obs, mem, item);
      if (behind) return { wait: behind };
      const now = copyNumber(obs.settled, item);
      // (a copy above the plan's: one exists already, replan; below it with my landed builds covering it: waited above)
      if (Number.isInteger(step.expect?.copy) && now !== step.expect.copy) return { replan: `state changed: ${BUILD_ITEMS[item].resource} would be copy ${now}, the plan expected copy ${step.expect.copy}` };
      const o = buildOffers(obs.settled, { now: obs.nowSecs, have: stockOf(obs), faction: obs.faction }).find(x => x.item === item);
      if (!o) return { replan: `the page no longer offers ${BUILD_ITEMS[item].resource}` };
      const blocks = o.blocks.filter(b => b !== 'Insufficient' && b !== 'QueueFull');
      if (blocks.length) return { replan: `the page says ${blocks.join(', ')}` };
      if (o.blocks.includes('Insufficient')) {
        const c = coverable(obs, o.cost);
        if (!Number.isFinite(c.bells) || c.bells > patience) return { replan: `short ${JSON.stringify(c.short)}: production covers it in ${Number.isFinite(c.bells) ? c.bells : 'no'} turn(s), past my patience ${patience}` };
        return { wait: `short ${JSON.stringify(c.short)} for ${BUILD_ITEMS[item].resource}: about ${c.bells} turn(s) of production` };
      }
      if (o.blocks.includes('QueueFull')) return { wait: 'the build queue is full: waiting for a building to finish' };
      // (external-wide-orders: a wide claim being saved for — this build would spend it: the plan is remade, claim first)
      const sh = saveHold(obs, mem, buildSpend(obs, item)); if (sh) return { replan: sh };
      return cand(`build:${item}`, 'build', { name: 'Build', v: { ...v, item }, fields: { item } });
    }
    case 'Train': {
      const pv = Number(obs.programVersion ?? 1);
      const cost = trainCost(step.fields.unit, step.fields.n, pv);
      if (!cost) return { replan: `no training price for unit ${step.fields.unit} × ${step.fields.n}` };
      const c = coverable(obs, cost);
      if (Object.keys(c.short).length) {
        if (!Number.isFinite(c.bells) || c.bells > patience) return { replan: `training short ${JSON.stringify(c.short)} past my patience` };
        return { wait: `training short ${JSON.stringify(c.short)}: about ${c.bells} turn(s)` };
      }
      { const sh = saveHold(obs, mem, cost); if (sh) return { replan: sh }; }
      return cand(`train:${step.fields.unit}`, 'train', { name: 'Train', v, fields: { unit: step.fields.unit, n: step.fields.n } });
    }
    case 'Muster': {
      const reserve = Number(obs.settled.reserve?.[step.fields.unit] ?? 0);
      const troops = step.fields.troops;
      if (!(troops >= HOST_TROOPS.min && troops <= HOST_TROOPS.max)) return { replan: `a host of ${troops} is outside ${HOST_TROOPS.min}–${HOST_TROOPS.max}` };
      if (obs.holding.tile === undefined) return { wait: 'my village\'s tile is not known' };
      if (step.fields.tile !== obs.holding.tile) return { replan: `state changed: my village's tile is ${obs.holding.tile}, the plan has ${step.fields.tile}` };
      if (reserve < troops) return { wait: `reserve ${reserve} spearmen: the host needs ${troops} (training under way finishes into the reserve)` };
      const busy = (obs.settled.transit ?? []).filter(t => t && Number(t.state ?? 0) !== 0).length;
      if (busy >= TRANSIT_SLOTS) return { wait: 'every host slot is in use' };
      const rn = obs.province?.resolvedNext;
      if (!Number.isInteger(rn)) return { wait: 'my province\'s resolved turn is not read' };
      if (rn + 1 < bell) return { wait: `my province is resolved to turn ${rn}; a muster waits until it reaches turn ${bell - 1} (resident_ok)` };
      return cand(`muster:${step.fields.unit}`, 'muster', { name: 'Muster', v, fields: { unit: step.fields.unit, troops, tile: step.fields.tile } });
    }
    case 'Harvest':
      return cand('harvest', 'harvest', { name: 'Harvest', v, fields: {} });
    default:
      return { replan: `${step.name} is made by the resident's own brain, not a plan, in this client` };
  }
}

/**
 * (external-wide-orders) A wide step: the same checks as the brain's wide candidates (wide.mjs), never a guess; the
 * order is made now (its site, seal and arrival are this turn's). A step the world no longer asks for (a wide village
 * exists, the planner wants another act, no host at home) is a replan; one that only needs time (the stores, a claim
 * settling, a host forming, the province catching up) is a wait.
 */
export function checkWideStep(step, obs, mem, { patience = 36 } = {}) {
  const bell = obs?.bell;
  if (!obs?.holding || !obs.settled || !Array.isArray(obs.stores) || obs.stores.length < 6) return { wait: 'my village\'s record is not readable' };
  if (!obs.wideLand) return { wait: 'the wide land is not read this turn' };
  const fh = failHeld(mem, step.name, bell);
  if (fh) return { wait: fh };
  const why = `plan step ${step.idx}: ${step.note ?? step.name}`;
  if (step.name === 'WideClaim') {
    const no = claimNotDue(obs, mem); if (no) return { replan: no };
    const settling = claimSettling(obs, mem); if (settling) return { wait: settling };
    const o = claimOrder(obs, mem); if (!o.order && !o.tileFirst) return { replan: o.why };
    // (the provisional → final flip is LAZY: the program applies it in the prologue of the owner's own next action
    //  (frontier-abi prologue.rs finality_due / apply_finality). A plan that only saves never acts, so the village never
    //  flips — live run2, provisional 250+ turns. Not final and untouched for a while: the plan is remade with a Harvest
    //  (the owner's touch, it spends nothing) before the claim; touched recently: wait)
    const nf = claimNotFinal(obs);
    if (nf) {
      const last = Number.isInteger(mem?.lastTouchBell) ? mem.lastTouchBell : -Infinity;
      return bell - last >= LOCAL_LIMITS.touchEveryBells ? { replan: `${nf}: a touch first (the program flips a due village to final on the owner's next action)` } : { wait: nf };
    }
    // (item13-residents-local R2: the not-final touch BEFORE the tile-first wait — the brain's site-tile claim is held until
    //  the village is final, so a plan that waited here with its Harvest behind this step waited out its whole patience)
    if (!o.order) return { wait: o.why };
    const cost = claimCost(obs);
    if (!cost.affordable) {
      const c = coverable(obs, cost.need);
      // (the save's patience, not a build's: the claim step is the plan's save — a step waited past the plan's own wait is
      //  remade by the executor, and the remade plan saves on)
      const save = Math.max(patience, WIDE_LIMITS.savePatienceBells);
      if (!Number.isFinite(c.bells) || c.bells > save) return { replan: `the settler cost is short ${JSON.stringify(c.short)} past my patience ${save}` };
      return { wait: `saving for the settler cost: short ${JSON.stringify(c.short)}, about ${c.bells} turn(s)` };
    }
    return { go: { id: `wideclaim:${o.site}`, kind: 'wideclaim', site: o.site, order: o.order, score: 1, why } };
  }
  if (step.name === EXPEDITION) {
    const no = expeditionNotDue(obs, mem); if (no) return { replan: no };
    const x = obs.wideLand.expedition;
    if (x?.ok) return { go: { id: 'expedition', kind: 'expedition', order: { name: EXPEDITION, v: {}, fields: expeditionFields(x.plan) }, plan: x.plan, score: 1, why } };
    if (x && x.hosts === 0) return { replan: 'no host at home for the expedition' };
    // (only a host still forming or resting is a matter of time; no passable path, no border, another Season: the plan
    //  is remade without it — live run1: every path from a rim village was RouteImpassable, and the step blocked the plan)
    if (!x || /host is not ready/.test(x.why ?? '')) return { wait: `the expedition is not ready: ${x?.why ?? 'not read'}` };
    return { replan: `no expedition from here now: ${x.why}` };
  }
  // WideTrain / WideMuster / WideDepart: the page's planner's act of this turn
  if (!obs.wideLand.villages.length) return { wait: 'my wide village is not founded (or not read) yet' };
  const hd = wideHostDecision(obs, mem);
  if (hd.decision) {
    if (hd.decision.name !== step.name) return { replan: `state changed: my wide village's next act is ${hd.decision.name}, the plan has ${step.name}` };
    const d = hd.decision;
    return { go: { id: `wide:${d.name}`, kind: 'widehost', order: { name: d.name, v: d.v, fields: d.fields }, ...(departMeta(d) ? { meta: departMeta(d) } : {}), score: 1, why: `${why}: ${d.why}` } };
  }
  if (hd.wait === 'cap') return { replan: hd.why };
  return { wait: `my wide village: ${hd.why}` };
}

export { LOCAL_LIMITS };
