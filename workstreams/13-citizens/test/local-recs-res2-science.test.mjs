// recs-res2-mcp2 (2026-12-02; r0ze 12:04 "the recommended options"). KEY-FREE, no network.
// Q-RES2-2 (a): the resident could SEE the science win path each turn and not act on it. Now: ResearchPledge of its
//   village's idle Science (beyond its plan and reserve) to its nation's nearest open technology (`own.nearest` of the
//   science path), one order a turn like every other; under a plan it goes on a turn the plan's step only waits.
// Q-RES2-4 (a): under `--plan` the plan's steps ARE the commitments; a provider's own commitments are not taken.
// Basis: reports/research-res2.md §3 (Unciv / Freeciv research is always on; the operator residents already pledge) and
// §5 (CivBench's RAG@K reads its commitments from the diary's plan).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localCandidates, localRule, researchCandidate, noteOutcome, seenOf, ORDER_KINDS, RESEARCH_MIN_SCIENCE, settled, storesAt } from '../resident/local/brain.mjs';
import { freshState } from '../resident/local/journal.mjs';
import { localStep } from '../resident/local/runner.mjs';
import { ruleCommitProvider } from '../resident/local/commit.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';
import { researchPledgeIntent } from '../../../permutation-server/web/frontier/flocalplay-research.mjs';
import { localActIntentOf, LOCAL_ACT_NAMES } from '../../../permutation-server/web/frontier/flocalplay-act.mjs';
import { winPathsDigest } from '../../../permutation-gateway/src/frontier/local-play-win-paths.mjs';

const NOW = 1_800_000_000;
const PROD = [40, 30, 20, 15, 0, 15, 5, 0];
function village({ stores = [500, 500, 300, 200, 0, 200, 100, 0], reserve = 0 } = {}) {
  return { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: stores.map((v, i) => ({ value: BigInt(v * 1000), rate: BigInt(PROD[i] * 1000), cap: 2_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: PROD.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [reserve, 0, 0, 0, 0, 0, 0, 0], transit: [] };
}
const obsOf = (raw, extra = {}) => ({ bell: 10, nowSecs: NOW, genesisTs: NOW - 6000, seasonId: '11', programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7 },
  province: { resolvedNext: 9 }, settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })), ...extra });
const mem = (o = {}) => ({ ...freshState({ wallet: 'W', goal: 'village-first', nation: 3 }), ...o });
const memStore = st => ({ state: st, saves: 0, save() { this.saves++; } });
const fakeSig = n => `SIG${n}`.padEnd(88, '1');
/** The win-path block a resident is shown (permutation-gateway local-play-win-paths.mjs), science live or off. */
const paths = (nearest, live = true) => ({ schema: 'wylls-win-paths/1', on: true, turn: 10, nation: 3, warnings: [], territory: { schema: 'wylls-world-goals-digest/1', on: false, why: 'x' },
  paths: [{ id: 'territory', kind: 'hegemony', live: false, why: 'x' }, live ? { id: 'science', kind: 'science', live: true, summary: { goal: 'g', era: 1, openTechs: ['agriculture'], leader: null }, own: { known: 0, worldFirsts: 0, nearest } } : { id: 'science', kind: 'science', live: false, why: 'research was never started in this world (no research record)' }] });
const NEAR = { tech: 'agriculture', id: 2, left: 300, cost: 300, firstTaken: false };
const POOR = [10, 10, 10, 10, 0, 10, 100, 0];   // (no build, no training payable: only the pledge and the harvest are free)

test('Q-RES2-2: the science path block names the nearest technology by its number too (what a pledge carries)', () => {
  const answer = { ok: true, kind: 'world-goals', bell: 10, goals: [{ id: 'world-first-tech', live: true }], research: { view: { era: 1, techs: [
    { id: 0, key: 'pottery', open: true, firstBell: null, firstNations: [], knownBy: [], mine: { known: false, pledged: 0, cost: 400, left: 400, refusal: null } },
    { id: 2, key: 'agriculture', open: true, firstBell: null, firstNations: [], knownBy: [], mine: { known: false, pledged: 100, cost: 300, left: 200, refusal: null } }] } } };
  const sci = winPathsDigest({ answer, faction: 3, hasVillage: true, seenKeeps: [], bell: 10 }).paths.find(p => p.id === 'science');
  assert.deepEqual(sci.own.nearest, { tech: 'agriculture', id: 2, left: 200, cost: 300, firstTaken: false });
});

test('Q-RES2-2: no live science path (no --goals, or research never started) → no research order is offered, as before', () => {
  const raw = village();
  const plain = localCandidates(obsOf(raw), mem());
  assert.ok(!plain.candidates.some(c => c.kind === 'research'));
  const off = localCandidates(obsOf(raw, { winPaths: paths(null, false) }), mem());
  assert.deepEqual(off.candidates.map(c => c.id), plain.candidates.map(c => c.id));
  assert.equal(seenOf(obsOf(raw)).science, undefined);
});

test('Q-RES2-2: idle Science beyond the reserve goes to the nation\'s nearest open technology — the page\'s own ResearchPledge', () => {
  const obs = obsOf(village(), { winPaths: paths(NEAR) });
  const c = localCandidates(obs, mem()).candidates.find(x => x.kind === 'research');
  assert.ok(c && !c.held, JSON.stringify(c));
  // (finish-428, Q-V428-3 (a): Science keeps no reserve — village-first's 60 of every other resource does not apply: 100 → 100)
  assert.deepEqual(c.order, { name: 'ResearchPledge', v: { holding: { p: 2, q: 0, site: 3 }, nation: 3 }, fields: { tech: 2, amount: 100 } });
  assert.match(c.why, /contribute 100 idle Science to agriculture \(my nation's nearest open technology: 300 of 300 left\)/);
  assert.equal(ORDER_KINDS.research, 'ResearchPledge');
  // the page's own checks take it as it is (flocalplay-research.mjs / flocalplay-act.mjs: the relay's intent)
  assert.ok(LOCAL_ACT_NAMES.includes(c.order.name));
  assert.doesNotThrow(() => researchPledgeIntent({ holding: c.order.v.holding, nation: c.order.v.nation }, c.order.fields));
  assert.equal(localActIntentOf(c.order.name, c.order.v, c.order.fields, '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin').name, 'ResearchPledge');
  assert.equal(seenOf(obs).science, 100);
});

test('Q-RES2-2: never more than is left to pay; held under 10 idle, with no open technology, or after a refusal', () => {
  const cand = (stores, near, m = mem()) => researchCandidate(obsOf(village({ stores }), { winPaths: paths(near) }), m);
  assert.equal(cand([500, 500, 300, 200, 0, 200, 900, 0], { ...NEAR, left: 25 }).order.fields.amount, 25);
  const few = cand([500, 500, 300, 200, 0, 200, RESEARCH_MIN_SCIENCE - 1, 0], NEAR);
  assert.match(few.held[0], /idle Science 9 beyond my plan: a pledge is 10 or more/);
  assert.equal(cand([500, 500, 300, 200, 0, 200, RESEARCH_MIN_SCIENCE, 0], NEAR).held, undefined);
  assert.match(cand([500, 500, 300, 200, 0, 200, 900, 0], null).held[0], /no open technology/);
  const m = mem(); noteOutcome(m, cand([500, 500, 300, 200, 0, 200, 900, 0], NEAR), 'refused', { bell: 10 });
  assert.match(cand([500, 500, 300, 200, 0, 200, 900, 0], NEAR, m).held.join(' '), /held after 1 refusal/);
  // a landed pledge clears the hold and is NOT the owner's touch of the village
  const m2 = mem({ lastTouchBell: 3 }); noteOutcome(m2, cand([500, 500, 300, 200, 0, 200, 900, 0], NEAR), 'landed', { bell: 10 });
  assert.equal(m2.lastTouchBell, 3);
});

test('Q-RES2-2: one order a turn like every other — a payable build of the plan goes first, the pledge before the idle orders', () => {
  const rich = localCandidates(obsOf(village({ stores: [2000, 2000, 1500, 1500, 0, 1500, 400, 0] }), { winPaths: paths(NEAR) }), mem());
  assert.match(localRule(rich).choice, /^build:/);
  const poor = localCandidates(obsOf(village({ stores: POOR }), { winPaths: paths(NEAR) }), mem({ lastTouchBell: 9 }));
  assert.equal(localRule(poor).choice, 'research:2');
});

const planPort = next => ({ calls: [], reconcile: async () => {}, next: async () => next, intend: async function () { this.calls.push('intend'); }, signed: async function () { this.calls.push('signed'); }, settle: async function () { this.calls.push('settle'); return { planState: 'active', cursor: 1 }; } });
async function stepWith(plan, { stores = POOR, extra = {} } = {}) {
  const sent = [], lines = [];
  const send = async (o, { onSigned }) => { await onSigned(fakeSig(sent.length + 1)); sent.push(o); return { outcome: 'landed', signature: fakeSig(sent.length) }; };
  const store = memStore(mem());
  const r = await localStep({ store, observe: async () => obsOf(village({ stores })), send, follow: async () => 'landed', bellNow: async () => 10, log: (s, f) => lines.push([s, f]),
    plan, goals: { look: async () => paths(NEAR) }, ...extra });
  return { r, sent, lines, store };
}

test('Q-RES2-2 under a plan: the pledge goes on a turn the plan\'s own step only waits; never in place of a step, never when the plan is in doubt', async () => {
  // the plan's step waits for the stores (executor.mjs `step: true`): the pledge is this turn's order
  const waits = await stepWith(planPort({ wait: 'short {"Food":50} for Ore: about 8 turn(s) of production', step: true }));
  assert.deepEqual(waits.sent.map(o => [o.name, o.fields]), [['ResearchPledge', { tech: 2, amount: 100 }]]);
  const d = waits.lines.find(([s, f]) => s === 'decide' && f.choice === 'research:2')[1];
  assert.equal(d.by, 'ws13-research'); assert.match(d.why, /my plan's step waits this turn: contribute 100 idle Science to agriculture/);
  assert.deepEqual(waits.lines.find(([s]) => s === 'act')[1].outcome, 'landed');
  // an open step, a store error, another holder's lease (no `step`): nothing is sent
  const doubt = await stepWith(planPort({ wait: 'step 3 of plan P is signed: nothing new until it is settled' }));
  assert.equal(doubt.r.did, 'plan-wait'); assert.equal(doubt.sent.length, 0);
  // the plan has a step for this turn: the step is the order
  const cand = { id: 'harvest', kind: 'harvest', order: { name: 'Harvest', v: { holding: { p: 2, q: 0, site: 3 } }, fields: {} }, score: 1, why: 'plan step 0' };
  const p = planPort({ use: { cand, plan: 'P1', idx: 0, epoch: 1, of: 3 } });
  const uses = await stepWith(p);
  assert.deepEqual(uses.sent.map(o => o.name), ['Harvest']); assert.deepEqual(p.calls, ['intend', 'signed', 'settle']);
  // a plan-wait with too little idle Science: nothing is sent, as before
  const none = await stepWith(planPort({ wait: 'the build queue is full', step: true }), { stores: [10, 10, 10, 10, 0, 10, 9, 0] });
  assert.equal(none.r.did, 'plan-wait'); assert.equal(none.sent.length, 0);
});

test('Q-RES2-4 (a): under --plan the plan\'s steps are the commitments — said once, and a provider\'s own are not taken', async () => {
  const commits = { orders: Object.values(ORDER_KINDS) };
  const provider = ruleCommitProvider({ localRule });
  // (a turn with no plan step — the plan is not made — where the provider IS asked; its village can pay its next build
  //  within the due limit but not now, so rule-commit promises it)
  const stores = [30, 500, 300, 200, 0, 200, 0, 0];
  const withPlan = await stepWith(planPort({ none: 'no plan this turn: nothing affordable' }), { stores, extra: { commits, provider, goals: null } });
  const cl = withPlan.lines.filter(([s]) => s === 'commit').map(([, f]) => f);
  assert.equal(cl.filter(f => f.what === 'plan-steps').length, 1);
  assert.match(cl.find(f => f.what === 'plan-steps').why, /under --plan my plan's steps are my commitments/);
  assert.equal(cl.filter(f => f.what === 'made').length, 0);
  assert.ok((withPlan.store.state.commits?.open ?? []).length === 0, 'nothing stored');
  const noPlan = await stepWith(null, { stores, extra: { commits, provider, goals: null } });
  const made = noPlan.lines.filter(([s, f]) => s === 'commit' && f.what === 'made');
  // (the same turn without a plan: the commitment log works as it did)
  assert.equal(noPlan.lines.filter(([s, f]) => s === 'commit' && f.what === 'plan-steps').length, 0);
  if (made.length) assert.equal(cl.filter(f => f.what === 'refused').length, made.length, 'each one the provider offered is refused under the plan, with why');
  assert.ok(made.length >= 1, 'the fixture makes the provider commit without a plan');
  assert.match(cl.find(f => f.what === 'refused').why, /no separate commitment is taken/);
});

// ---------------------------------------------------------------------------------------------------------------------
// verify-pr428: a whole game, not one step — the REAL plan executor (createPlanExecutor over an in-memory plan store),
// the real runner, a village whose stores follow its orders, science live, the commitment log on. Two deliberate breaks
// had survived the one-step tests above: the executor not marking its step wait (`step: true` — then no pledge ever goes
// under a plan), and the "plan's steps are my commitments" line written every turn instead of once per world.
import { createPlanExecutor } from '../resident/local/executor.mjs';
import { enterWorld } from '../resident/local/journal.mjs';
import { goalOf } from '../resident/local/winaware.mjs';
import { BUILD_ITEMS } from '../../../permutation-server/web/frontier/fland.mjs';
import { trainCost, duplicateCost, copyNumber } from '../../../permutation-server/web/frontier/hud/rulebook.mjs';

function memoryPlans() {
  const plans = [], byId = id => plans.find(p => p.planId === id), view = p => structuredClone(p);
  return {
    plans,
    current: async () => {
      const active = plans.find(p => p.state === 'active') ?? null;
      const open = plans.flatMap(p => p.steps.filter(s => s.state === 'signed' || s.state === 'unknown').map(s => ({ planId: p.planId, idx: s.idx, name: s.name, fields: s.fields, state: s.state, signature: s.signature, updatedMs: s.updatedMs })));
      return { plans: plans.length, active: active ? view(active) : null, latest: !active && plans.length ? view(plans.at(-1)) : null, open };
    },
    accept: async spec => { const p = { planId: spec.planId, owner: spec.owner, world: spec.world, replaces: spec.replaces ?? null, state: 'active', stopReason: null, cursor: 0, steps: spec.steps.map((s, idx) => ({ idx, name: s.name, fields: s.fields, expect: s.expect, note: s.note, state: 'pending', attempts: 0, signature: null, updatedMs: 0 })) }; plans.push(p); return view(p); },
    claim: async () => ({ granted: true, epoch: 1, resetIntents: 0 }),
    stop: async ({ plan, why }) => { const p = byId(plan); p.state = 'stopped'; p.stopReason = `replan: ${why}`; return view(p); },
    view: async ({ plan }) => view(byId(plan)),
    intend: async ({ plan, step }) => { byId(plan).steps[step].state = 'intended'; return {}; },
    signed: async ({ plan, step, signature }) => { const s = byId(plan).steps[step]; s.state = 'signed'; s.signature = signature; return {}; },
    settle: async ({ plan, step, outcome }) => {
      const p = byId(plan), s = p.steps[step];
      s.state = outcome === 'landed' ? 'landed' : outcome === 'not-sent' ? 'pending' : outcome;
      if (outcome === 'landed') { p.cursor += 1; if (p.cursor >= p.steps.length) p.state = 'done'; } else if (outcome !== 'not-sent') { p.state = 'stopped'; p.stopReason = `step ${step}: ${outcome}`; }
      return { planState: p.state, cursor: p.cursor };
    },
  };
}

test('verify-pr428, a 160-turn game under a plan: pledges go only on turns the plan\'s own step waits, one order a turn, nothing the stores cannot pay, and the plan-steps line is said once', async () => {
  const W = { bell: 20, stores: [306, 304, 203, 100, 0, 102, 0, 0], prod: [...PROD], reserve: 0, hosts: 0, pledged: 0 };
  const now = () => NOW + (W.bell - 10) * 600;
  const raw = () => ({ p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: now(),
    stores: W.stores.map((v, i) => ({ value: BigInt(Math.round(Math.max(0, v) * 1000)), rate: BigInt(W.prod[i] * 1000), cap: 9_000_000n, t0: BigInt(now()), frac: 0n })),
    production: W.prod.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [W.reserve, 0, 0, 0, 0, 0, 0, 0], transit: [] });
  const observe = async () => { const r = raw(), t = now(); return { bell: W.bell, nowSecs: t, genesisTs: NOW - 6000, seasonId: '11', programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7 },
    province: { resolvedNext: W.bell - 1 }, settled: settled(r, t), stores: storesAt(r, t, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })),
    hosts: Array.from({ length: W.hosts }, () => ({ troops: 100, tile: 7, state: 1 })) }; };
  const st = freshState({ wallet: 'W', goal: 'village-first', nation: 3 });
  enterWorld(st, '11:x'); st.lastTouchBell = W.bell;
  const store = { state: st, save() {} }, logs = [], sent = [];
  let ms = NOW * 1000, sig = 0, unpaid = 0;
  const exec = createPlanExecutor({ plans: memoryPlans(), owner: 'W', holder: 'verify-428', goal: 'village-first', goalName: 'village-first', nowMs: () => ms, log: (k, f) => logs.push({ k, ...f }) });
  const send = async (o, { onSigned }) => {
    const signature = fakeSig(++sig); await onSigned(signature);
    const h = settled(raw(), now());
    const cost = o.name === 'Build' ? BUILD_ITEMS[o.fields.item].cost.map(c => duplicateCost(c, copyNumber(h, o.fields.item))) : o.name === 'Train' ? trainCost(0, o.fields.n, 1) : o.name === 'ResearchPledge' ? [0, 0, 0, 0, 0, 0, o.fields.amount, 0] : [];
    if (cost.some((c, r) => c > W.stores[r] + 1e-9) || (o.name === 'Muster' && o.fields.troops > W.reserve)) { unpaid++; sent.push({ bell: W.bell, name: o.name, refused: true }); return { outcome: 'failed', code: 'Insufficient', signature }; }
    cost.forEach((c, r) => { W.stores[r] -= c; });
    if (o.name === 'Build') W.prod[RESOURCE_ORDER.indexOf(BUILD_ITEMS[o.fields.item].resource)] += BUILD_ITEMS[o.fields.item].perHour;
    if (o.name === 'Train') W.reserve += o.fields.n;
    if (o.name === 'Muster') { W.reserve -= o.fields.troops; W.hosts += 1; }
    if (o.name === 'ResearchPledge') W.pledged += o.fields.amount;
    sent.push({ bell: W.bell, name: o.name, fields: o.fields });
    return { outcome: 'landed', signature };
  };
  // (the nation's nearest open technology: 300 to pay, less as the resident pledges; the next one opens when it is paid)
  const goals = { look: async () => paths({ tech: 'agriculture', id: 2, left: Math.max(1, 300 - (W.pledged % 300)), cost: 300, firstTaken: false }) };
  const commits = { orders: Object.values(ORDER_KINDS) }, provider = ruleCommitProvider({ localRule });
  for (let i = 0; i < 160; i++) {
    await localStep({ store, observe, send, follow: async () => 'landed', bellNow: async () => W.bell, nowMs: () => ms, plan: exec, goals, commits, provider, log: (k, f) => logs.push({ k, ...f }) });
    W.bell += 1; ms += 30_000; W.prod.forEach((p, r) => { W.stores[r] += p / 6; });
  }
  const pledges = sent.filter(o => o.name === 'ResearchPledge'), builds = sent.filter(o => o.name === 'Build');
  assert.equal(unpaid, 0, 'no order the stores could not pay');
  assert.equal(new Set(sent.map(o => o.bell)).size, sent.length, 'one order a turn');
  assert.ok(builds.length >= 12 && builds.at(-1).bell >= 20 + 120, `the village keeps building under the plan: ${builds.length} builds, the last at turn ${builds.at(-1).bell - 20}`);
  assert.ok(pledges.length >= 3, `the resident pledges under its plan: ${pledges.length}`);

  // every pledge decided under an active plan went on a turn the plan's own step waited (the executor's `wait` line)
  const byPlanWait = logs.filter(l => l.k === 'decide' && l.by === 'ws13-research');
  assert.ok(byPlanWait.length >= 1, 'at least one pledge on a turn the plan\'s step waits (executor.mjs `step: true`)');
  for (const d of byPlanWait) assert.ok(logs.some(l => l.k === 'plan' && l.what === 'wait' && l.bell === d.bell), `turn ${d.bell}: the plan's step waited`);
  for (const p of pledges) assert.ok(!logs.some(l => l.k === 'decide' && l.bell === p.bell && l.by === 'ws04-plan'), 'never in place of a plan step');
  const cl = logs.filter(l => l.k === 'commit');
  // (the floor is on the idle Science, not on the amount: the last few of a technology are paid as they are)
  for (const p of pledges) assert.ok(p.fields.tech === 2 && p.fields.amount >= 1 && p.fields.amount <= 300, JSON.stringify(p));
  if (process.env.VERIFY428_SHOW) console.log(JSON.stringify({ builds: builds.length, lastBuild: builds.at(-1).bell - 20, trains: sent.filter(o => o.name === 'Train').length, pledges: pledges.length, pledged: W.pledged, amounts: pledges.map(p => p.fields.amount), byPlanWait: byPlanWait.length, science: Math.round(W.stores[6]), planWaits: logs.filter(l => l.k === 'plan' && l.what === 'wait').length, plans: logs.filter(l => l.k === 'plan' && l.what === 'made').length, refusedCommits: cl.filter(l => l.what === 'refused').length }));
  assert.equal(cl.filter(l => l.what === 'plan-steps').length, 1, 'said once per world');
  assert.equal(cl.filter(l => l.what === 'made').length, 0, 'no separate commitment is taken under a plan');
  // (what stays is the goal's own reserve — "beyond its plan and reserve", as for every resource — plus less than one pledge)
  const keep = goalOf('village-first').reserve;
  assert.ok(W.stores[6] < keep + RESEARCH_MIN_SCIENCE + 1, `Science does not pile up idle beyond the reserve ${keep}: ${Math.round(W.stores[6])} at the end, ${W.pledged} pledged`);
});
