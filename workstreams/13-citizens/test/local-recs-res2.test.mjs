// recs-res2-mcp2 (2026-12-02; r0ze 12:04 "the recommended options"): Q-RES2-1 (a + b) — the ㉒ planner starved building.
// KEY-FREE, no network.
// Live (item13 g1, a peaceful demo world, 237 turns): no build after turn 52; every plan was `Harvest, Train, Train,
// Muster`; each Train spent the 60 Food every left-out Build was missing; wood 1,233 / stone 1,295 idle at the end.
//   (a) a Train that spends a resource a left-out Build is missing is left out too, once the village's guard (reserve +
//       its own hosts in its province) holds one host (100);
//   (b) when Food is what a Build is missing, the Food building (it costs no Food) is the plan's first build.
// Basis: reports/research-res2.md §2 (Unciv "Infrastructure first!", Freeciv no danger → no defender, FreeCol 0.9 / 0.1
// and its goods wish, UAlbertaBot's blocking queue).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settled, storesAt, localCandidates, localRule } from '../resident/local/brain.mjs';
import { makePlan, checkStep, guardOf, PLAN_LIMITS } from '../resident/local/plan.mjs';
import { freshState } from '../resident/local/journal.mjs';
import { GOALS } from '../resident/goals.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';
import { BUILD_ITEMS } from '../../../permutation-server/web/frontier/fland.mjs';
import { trainCost, duplicateCost, copyNumber } from '../../../permutation-server/web/frontier/hud/rulebook.mjs';

const NOW = 1_800_000_000;
const BASE = [40, 30, 20, 15, 0, 15, 5, 0];
function obsOf({ stores, prod = BASE, reserve = 0, hosts = null, bell = 10, now = NOW }) {
  const raw = { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: now,
    stores: stores.map((v, i) => ({ value: BigInt(Math.round(Math.max(0, v) * 1000)), rate: BigInt(Math.round(prod[i] * 1000)), cap: 9_000_000n, t0: BigInt(now), frac: 0n })),
    production: prod.map(x => BigInt(Math.round(x * 1000))), upkeep: Array(8).fill(0n), queue: [], reserve: [reserve, 0, 0, 0, 0, 0, 0, 0], transit: [] };
  return { bell, nowSecs: now, genesisTs: NOW - 6000, seasonId: '11', programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7 },
    province: { resolvedNext: bell - 1 }, settled: settled(raw, now), stores: storesAt(raw, now, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })),
    ...(hosts ? { hosts } : {}) };
}
const mem = () => freshState({ wallet: 'W', goal: 'village-first', nation: 3 });
// (finish-428: the ablation switches off the later options too — the Q-RECS-4 peace cap and the Q-L428-1 claim window —
//  so "before" is the planner before Q-RES2-1; NO_CAP isolates (a)/(b) from the peace cap)
const BEFORE = { ...PLAN_LIMITS, buildFirst: false, peaceGuardTroops: null, claimInWindow: false };
const NO_CAP = { ...PLAN_LIMITS, peaceGuardTroops: null };
const names = steps => steps.map(s => (s.name === 'Build' ? `Build:${BUILD_ITEMS[s.fields.item].resource}#${s.expect.copy}` : s.name));
// (item13 g1 at turn 135: Food 12, wood / stone / gold idle, a reserve of 700 and no war)
const STARVED = { stores: [12, 553, 683, 300, 0, 495, 0, 0], prod: [52, 50, 36, 27, 0, 27, 5, 0], reserve: 700 };

test('Q-RES2-1 before (ablation buildFirst: false): the starved village plans nothing but Harvest, Train, Train, Muster', () => {
  const made = makePlan(obsOf(STARVED), GOALS['village-first'], { limits: BEFORE, mem: mem() });
  assert.deepEqual(names(made.steps), ['Harvest', 'Train', 'Train', 'Muster']);
  assert.ok(made.left.some(l => l.name === 'Build' && l.missing.Food > 0), 'its builds are left out for Food');
});

test('Q-RES2-1 (a): a Train that would spend the Food a left-out Build is missing is left out while a host is held', () => {
  const made = makePlan(obsOf(STARVED), GOALS['village-first'], { limits: NO_CAP, mem: mem() });
  assert.ok(!made.steps.some(s => s.name === 'Train'), `no Train: ${names(made.steps)}`);
  const left = made.left.filter(l => l.name === 'Train');
  assert.equal(left.length, 2);
  assert.match(left[0].why, /stands aside for my builds: it would spend Food, which .+ copy \d+ is missing, and my guard already holds a host \(700 spearmen\)/);
});

test('Q-RES2-1 (b): Food is what the builds are missing → the Food building is the first build, and it is payable', () => {
  const obs = obsOf(STARVED);
  const made = makePlan(obs, GOALS['village-first'], { limits: PLAN_LIMITS, mem: mem() });
  const first = made.steps.find(s => s.name === 'Build');
  assert.equal(BUILD_ITEMS[first.fields.item].resource, 'Food', names(made.steps).join(' '));
  assert.equal(made.steps.indexOf(first), 0);
  assert.match(first.note, /Food is what my other builds are missing/);
  assert.equal(first.expect.copy, copyNumber(obs.settled, first.fields.item));
  assert.ok(checkStep({ ...first, idx: 0 }, obs, mem(), { patience: 48 }).go, 'the page offers it now');
  // (no copy of one item twice with the same number, each item's copies ascending: the store's `expect.copy` stays true)
  const seen = {};
  for (const s of [...made.steps.filter(x => x.name === 'Build'), ...made.left.filter(l => l.name === 'Build').map(l => ({ fields: { item: l.item }, expect: { copy: l.copy } }))].sort((a, b) => a.expect.copy - b.expect.copy)) {
    assert.ok((seen[s.fields.item] ?? 0) < s.expect.copy, `item ${s.fields.item} copy ${s.expect.copy}`); seen[s.fields.item] = s.expect.copy;
  }
});

test('Q-RES2-1 (a): with no host held yet the first Train stays (the guard), the second stands aside', () => {
  const made = makePlan(obsOf({ ...STARVED, stores: [70, 553, 683, 300, 0, 495, 0, 0], reserve: 0 }), GOALS['village-first'], { limits: PLAN_LIMITS, mem: mem() });
  assert.equal(made.steps.filter(s => s.name === 'Train').length, 1, names(made.steps).join(' '));
  assert.equal(made.left.filter(l => l.name === 'Train' && /stands aside/.test(l.why)).length, 1);
  assert.ok(made.steps.some(s => s.name === 'Muster'), 'the one host is formed');
});

test('Q-RES2-1 (a): the guard counts the village\'s own hosts in its province, not only the reserve', () => {
  const hosts = [{ troops: 100, tile: 7, state: 1 }];
  assert.equal(guardOf(obsOf({ ...STARVED, reserve: 0, hosts })), 100);
  assert.equal(guardOf(obsOf({ ...STARVED, reserve: 40 })), 40);
  const made = makePlan(obsOf({ ...STARVED, stores: [70, 553, 683, 300, 0, 495, 0, 0], reserve: 0, hosts }), GOALS['village-first'], { limits: PLAN_LIMITS, mem: mem() });
  assert.ok(!made.steps.some(s => s.name === 'Train'), 'a standing host is the guard: no Train');
});

test('Q-RES2-1: a village whose builds are all payable keeps the plan it had (Trains and all)', () => {
  const rich = { stores: [3000, 3000, 3000, 3000, 0, 3000, 0, 0], reserve: 0 };   // (reserve 0: under the peace cap's 200)
  const a = makePlan(obsOf(rich), GOALS['village-first'], { limits: PLAN_LIMITS, mem: mem() });
  const b = makePlan(obsOf(rich), GOALS['village-first'], { limits: BEFORE, mem: mem() });
  assert.deepEqual(a, b);
  assert.equal(a.steps.filter(s => s.name === 'Train').length, 2);
  assert.equal(a.left.length, 0);
});

test('Q-RES2-1 (b): a Food building a refusal holds is not moved to the front', () => {
  const m = mem(), obs = obsOf(STARVED);
  const food = BUILD_ITEMS.find(b => b.resource === 'Food').item;
  // (brain.mjs refusalHold: the chain refused this building for resources at this stock — held until the stock grows)
  m.refusals = { [`Build:${food}`]: { item: food, copy: copyNumber(obs.settled, food), stock: obs.stores.map(s => s.value), bell: obs.bell } };
  const made = makePlan(obs, GOALS['village-first'], { limits: PLAN_LIMITS, mem: m });
  assert.ok(!made.steps.some(s => /first, Food is what/.test(s.note ?? '')), names(made.steps).join(' '));
  assert.ok(!made.steps.some(s => s.name === 'Train'), '(a) still holds: no Train');
  // without the refusal the same village leads with it
  assert.match(makePlan(obs, GOALS['village-first'], { limits: PLAN_LIMITS, mem: mem() }).steps[0].note, /first, Food is what/);
});

// A 240-turn village run by the planner as executor.mjs runs it (a plan not made → the brain decides), one order a turn.
function play(limits, turns = 240) {
  const stores = [306, 304, 203, 100, 0, 102, 0, 0], prod = [...BASE];
  let reserve = 0, hosts = 0, plan = null, i = 0, waited = 0;
  const n = { builds: 0, trains: 0, lastBuild: null, stops: 0, refused: 0 };
  const m = mem();
  for (let t = 1; t <= turns; t++) {
    prod.forEach((p, r) => { stores[r] += p / 6; });
    const obs = obsOf({ stores, prod, reserve, hosts: Array.from({ length: hosts }, () => ({ troops: 100, tile: 7, state: 1 })), bell: 10 + t, now: NOW + t * 600 });
    const apply = (name, f) => {
      const cost = name === 'Build' ? BUILD_ITEMS[f.item].cost.map(c => duplicateCost(c, copyNumber(obs.settled, f.item))) : name === 'Train' ? trainCost(0, f.n, 1) : [];
      if (cost.some((c, r) => c > stores[r] + 1e-9)) { n.refused++; return; }
      cost.forEach((c, r) => { stores[r] -= c; });
      if (name === 'Build') { prod[RESOURCE_ORDER.indexOf(BUILD_ITEMS[f.item].resource)] += BUILD_ITEMS[f.item].perHour; n.builds++; n.lastBuild = t; }
      if (name === 'Train') { reserve += f.n; n.trains++; }
      if (name === 'Muster') { reserve -= f.troops; hosts++; }
      if (name === 'Harvest') m.lastTouchBell = obs.bell;
    };
    const brain = () => { const c = localCandidates(obs, m, {}); const d = localRule({ candidates: c.candidates }); if (d.choice !== 'wait') { const x = c.candidates.find(y => y.id === d.choice); apply(x.order.name, x.order.fields); } };
    if (!plan || i >= plan.length) {
      plan = null;
      const made = makePlan(obs, GOALS['village-first'], { limits, mem: m });
      if (!made?.steps?.length || checkStep({ ...made.steps[0], idx: 0 }, obs, m, { patience: limits.maxWaitBells }).replan) { brain(); continue; }
      plan = made.steps; i = 0; waited = 0;
    }
    const r = checkStep({ ...plan[i], idx: i }, obs, m, { patience: limits.maxWaitBells });
    if (r.go) { apply(plan[i].name, r.go.order.fields); i++; waited = 0; } else if (r.wait) { if (++waited > limits.maxWaitBells) { n.stops++; plan = null; } } else { n.stops++; plan = null; }
  }
  return { ...n, food: Math.round(stores[0]), wood: Math.round(stores[1]), stone: Math.round(stores[2]) };
}

test('Q-RES2-1 measured: over 240 turns the village keeps building (before: the last build at turn 99, wood and stone idle)', () => {
  const before = play(BEFORE), after = play(PLAN_LIMITS);
  assert.ok(before.lastBuild <= 120 && before.builds <= 10 && before.wood > 1000, `before ${JSON.stringify(before)}`);
  assert.ok(after.lastBuild >= 200, `after ${JSON.stringify(after)}`);
  assert.ok(after.builds >= before.builds + 5, `builds ${before.builds} → ${after.builds}`);
  assert.ok(after.wood < 500 && after.stone < 500, `no idle pile: ${JSON.stringify(after)}`);
  assert.equal(after.stops, 0, 'no plan stopped'); assert.equal(after.refused, 0, 'no order the stores could not pay');
});

// Q-RES2-5 (a), the resident's side: the shared wide-village planner holds a training its village's stores cannot pay
// (`wait: 'stores'`, permutation-server/web/frontier/flocalplay-wide-plan.mjs) — the resident's plan step WAITS with what
// is short; it is not sent (live g2: 4 WideTrain sent and refused Custom(21)), and a new plan does not lead with it.
test('Q-RES2-5 (a): a wide training held for the wide village\'s stores is a wait of the plan step, and no wide step of a new plan', async () => {
  const { checkWideStep, wideSteps } = await import('../resident/local/plan.mjs');
  const held = { why: 'the wide village\'s stores are short for training 100 Spearmen: Food 50, Ore 18', wait: 'stores', n: 100, cost: [60, 0, 0, 20, 0, 10, 0, 0], short: { Food: 50, Ore: 18 } };
  const wideLand = { slot: 1, villages: [{ p: '130', q: '-1', site: 4 }], targets: [], border: [], expedition: null, host: held };
  const obs = { ...obsOf({ stores: [500, 500, 300, 200, 0, 200, 0, 0] }), wideLand };
  const m = mem();
  const r = checkWideStep({ idx: 0, name: 'WideTrain', fields: {}, expect: {}, note: 'my wide village: WideTrain' }, obs, m, { patience: 48 });
  assert.equal(r.go, undefined, 'nothing is sent'); assert.equal(r.replan, undefined);
  assert.match(r.wait, /my wide village: the wide village's stores are short for training 100 Spearmen: Food 50, Ore 18/);
  assert.ok(!wideSteps(obs, m).some(s => s.name === 'WideTrain'), 'a new plan does not lead with a training the stores cannot pay');
  // (the stores pay: the planner's decision is the step again)
  const go = checkWideStep({ idx: 0, name: 'WideTrain', fields: {}, expect: {}, note: 'x' }, { ...obs, wideLand: { ...wideLand, host: { decision: { name: 'WideTrain', v: { wide: wideLand.villages[0] }, fields: { unit: 0, n: 100 }, why: 'train 100' } } } }, m, { patience: 48 });
  assert.equal(go.go?.order?.name, 'WideTrain');
});

// Q-RES2-1 (a): the guard's hosts come from the resident's OWN province read (the same read as before), by the page's
// own reader (fland hostsIn): its own hosts standing there, never another village's.
test('Q-RES2-1 (a): the observer says my village\'s own hosts in its own province (and no other village\'s); unread stays unsaid', async () => {
  const { createObserver } = await import('../resident/local/observe.mjs');
  const { hostId } = await import('../../../permutation-server/web/frontier/faddr.mjs');
  const raw = { p: 2, q: 0, site: 3, gen: 1, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 2, lastOwnerAction: NOW,
    stores: [500, 500, 300, 200, 0, 200, 0, 0].map((v, i) => ({ value: BigInt(v * 1000), rate: BigInt(BASE[i] * 1000), cap: 2_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: BASE.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [40, 0, 0, 0, 0, 0, 0, 0], transit: [] };
  const entry = (id, troops, state = 1) => ({ id, unit: 0, tile: 7, state, troops: troops * 1000, readyBell: 0, pendOp: 0, fromBell: 0 });
  const mine = hostId({ p: 2, q: 0, site: 3, gen: 1, seq: 0 }), other = hostId({ p: 2, q: 0, site: 5, gen: 1, seq: 0 }), gone = hostId({ p: 2, q: 0, site: 3, gen: 1, seq: 1 });
  let entries = [entry(mine, 100), entry(other, 300), entry(gone, 200, 0)];
  const herald = { season: async () => ({ ok: true, season: { genesisTs: NOW - 6000, programVersion: 1, seasonId: 11 } }), pin: () => {},
    me: async () => ({ ok: true, citizen: { faction: 3 }, holdings: [raw] }),
    province: async () => ({ ok: true, province: { resolvedNext: 9, passableMask: 1n, ...(entries ? { entries } : {}) } }) };
  const observe = createObserver({ base: 'http://127.0.0.1:41700', wallet: 'MINE', deps: { herald, getJson: async () => ({ live: [0, NOW] }), publicHomes: async () => [] } });
  const a = await observe();
  assert.deepEqual(a.hosts, [{ troops: 100, tile: 7, state: 1 }]);
  assert.equal(guardOf(a), 140, 'reserve 40 + my host of 100');
  entries = null;   // (a province answer without its entries: the hosts are not read — not said, the guard is the reserve)
  const b = await observe();
  assert.equal(b.hosts, undefined); assert.equal(guardOf(b), 40);
});

// (verify-pr428: found by a fuzz over random villages — 482 of 10,000 plans at e5636946f. The passes read what the Builds
//  were missing ANEW each time: with the Trains aside the Builds missed Wood only, Food dropped out of the list, the Trains
//  came back, and the plan ended as the starved one began.)
test('Q-RES2-1 (a), verify-pr428: a Build that is missing Wood AND Food keeps the Trains aside (what was missing is kept across the passes)', () => {
  for (const v of [
    { stores: [215, 87, 1016, 141, 0, 398, 36, 0], prod: [88, 30, 36, 27, 0, 27, 5, 0], reserve: 200, hosts: 2 },
    { stores: [73, 29, 245, 585, 0, 518, 112, 0], prod: [40, 50, 52, 21, 0, 21, 5, 0], reserve: 0, hosts: 1 },
    { stores: [400, 575, 771, 136, 0, 744, 180, 0], prod: [52, 30, 20, 15, 0, 15, 5, 0], reserve: 50, hosts: 2 },
    { stores: [170, 147, 160, 392, 0, 428, 140, 0], prod: [76, 40, 36, 15, 0, 15, 5, 0], reserve: 0, hosts: 3 },
  ]) {
    const obs = obsOf({ ...v, hosts: Array.from({ length: v.hosts }, () => ({ troops: 100, tile: 7, state: 1 })) });
    assert.ok(guardOf(obs) >= 100);
    const made = makePlan(obs, GOALS['village-first'], { limits: PLAN_LIMITS, mem: mem() });
    const missing = new Set(made.left.filter(l => l.name === 'Build').flatMap(l => Object.keys(l.missing ?? {})));
    const eats = made.steps.filter(s => s.name === 'Train').flatMap(s => RESOURCE_ORDER.filter((res, r) => trainCost(s.fields.unit, s.fields.n, 1)[r] > 0 && missing.has(res)));
    assert.deepEqual(eats, [], `a kept Train spends what a left-out Build is missing: ${names(made.steps)} · left ${JSON.stringify(made.left.map(l => l.missing))}`);
  }
});
