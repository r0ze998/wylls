// finish-428 (2026-12-02; r0ze 12:04 omakase relayed 18:25: the recommended options). KEY-FREE, no network.
//   Q-RECS-2  under threat (a warning on the nation's own flag keep or keep) the build-first rule (a) stands aside.
//   Q-RECS-4 (b)  peace cap: no Train among the village's own plan steps while the guard holds 2 hosts (200) and no
//             warning asks for troops.
//   Q-RECS-5  ResearchApply: the techs the nation knows that the village does not have (the operator residents' rule).
//   (Q-V428-3 (a), Science reserve 0, and Q-L428-1 (a), the claim window: local-recs-res2-science / local-res2-wide.)
// Basis: reports/research-res2.md §2 (Unciv max(7, cities × 5), FreeCol colonies + 1), §7 (Freeciv danger-gated
// defenders, Unciv's war footing); permutation-gateway local-play-operator-policy.mjs researchDecision.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settled, storesAt, localCandidates, localRule, researchApplyCandidate, noteOutcome, ORDER_KINDS, RESEARCH_APPLY_WAIT_BELLS } from '../resident/local/brain.mjs';
import { makePlan, threatOf, PLAN_LIMITS } from '../resident/local/plan.mjs';
import { freshState } from '../resident/local/journal.mjs';
import { localStep } from '../resident/local/runner.mjs';
import { GOALS } from '../resident/goals.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';
import { researchApplyIntent, villageMaskOf, HOLDING_RESEARCH_OFFSET } from '../../../permutation-server/web/frontier/flocalplay-research.mjs';
import { localActIntentOf, LOCAL_ACT_NAMES } from '../../../permutation-server/web/frontier/flocalplay-act.mjs';
import { winPathsDigest } from '../../../permutation-gateway/src/frontier/local-play-win-paths.mjs';

const NOW = 1_800_000_000;
const BASE = [40, 30, 20, 15, 0, 15, 5, 0];
function obsOf({ stores, prod = BASE, reserve = 0, hosts = null, bell = 10, warnings = null, extra = {} }) {
  const raw = { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: stores.map((v, i) => ({ value: BigInt(Math.round(v * 1000)), rate: BigInt(Math.round(prod[i] * 1000)), cap: 9_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: prod.map(x => BigInt(Math.round(x * 1000))), upkeep: Array(8).fill(0n), queue: [], reserve: [reserve, 0, 0, 0, 0, 0, 0, 0], transit: [] };
  return { bell, nowSecs: NOW, genesisTs: NOW - 6000, seasonId: '11', programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7 },
    province: { resolvedNext: bell - 1 }, settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })),
    ...(hosts ? { hosts } : {}), ...(warnings ? { worldGoals: { schema: 'wylls-world-goals-digest/1', on: true, warnings } } : {}), ...extra };
}
const mem = (o = {}) => ({ ...freshState({ wallet: 'W', goal: 'village-first', nation: 3 }), ...o });
const NO_CAP = { ...PLAN_LIMITS, peaceGuardTroops: null };
const trains = made => made.steps.filter(s => s.name === 'Train').length;
// (item13 g1 at turn 135: Food short for the builds, a reserve of 700)
const STARVED = { stores: [12, 553, 683, 300, 0, 495, 0, 0], prod: [52, 50, 36, 27, 0, 27, 5, 0], reserve: 700 };
const RICH = { stores: [3000, 3000, 3000, 3000, 0, 3000, 0, 0] };
const CONTESTED = [{ kind: 'own-flag-contested', p: 1, q: 1, by: 2, progress: 3, required: 12 }];
const RIVAL = [{ kind: 'rival-near-need', nation: 2, captured: 2, need: 3 }];

test('threatOf: only the warnings that ask for troops count; unread goals are peace', () => {
  assert.deepEqual(threatOf(obsOf(RICH)), { defend: false, any: false, kinds: [] });
  assert.deepEqual(threatOf(obsOf({ ...RICH, warnings: CONTESTED })), { defend: true, any: true, kinds: ['own-flag-contested'] });
  assert.deepEqual(threatOf(obsOf({ ...RICH, warnings: [{ kind: 'own-keep-sieged' }] })).defend, true);
  assert.deepEqual(threatOf(obsOf({ ...RICH, warnings: RIVAL })), { defend: false, any: true, kinds: ['rival-near-need'] });
  assert.deepEqual(threatOf(obsOf({ ...RICH, warnings: [{ kind: 'hold-ends-soon', mine: true }] })).any, false);
  assert.equal(threatOf({ worldGoals: { on: false, warnings: CONTESTED } }).any, false, 'a digest that is off shows nothing');
});

test('Q-RECS-2: a warning on my own flag keep → the build-first rule (a) stands aside that turn; the Trains come back', () => {
  const calm = makePlan(obsOf(STARVED), GOALS['village-first'], { limits: NO_CAP, mem: mem() });
  assert.equal(trains(calm), 0); assert.ok(calm.left.some(l => /stands aside for my builds/.test(l.why)));
  const war = makePlan(obsOf({ ...STARVED, warnings: CONTESTED }), GOALS['village-first'], { limits: NO_CAP, mem: mem() });
  assert.ok(trains(war) >= 1, JSON.stringify(war.steps.map(s => s.name)));
  assert.ok(!war.left.some(l => /stands aside/.test(l.why)), 'no Train stands aside under threat');
  // (b), the Food building first, stays: it spends no Food and takes no troops
  assert.match(war.steps.find(s => s.name === 'Build')?.note ?? '', /Food/);
  // a rival near the need is not a warning on my own keep: (a) still holds
  assert.equal(trains(makePlan(obsOf({ ...STARVED, warnings: RIVAL }), GOALS['village-first'], { limits: NO_CAP, mem: mem() })), 0);
});

test('Q-RECS-4 (b): the peace cap — no Train in a plan while the guard holds 200 and no warning asks for troops', () => {
  const capped = makePlan(obsOf({ ...RICH, reserve: 300 }), GOALS['village-first'], { mem: mem() });
  assert.equal(trains(capped), 0, capped.steps.map(s => s.name).join(' '));
  assert.equal(capped.left.filter(l => l.name === 'Train').length, 2);
  assert.match(capped.left.find(l => l.name === 'Train').why, /peace cap: my guard already holds 300 spearmen \(the peace cap is 200\) and no warning asks for troops/);
  assert.ok(capped.steps.some(s => s.name === 'Muster'), 'the reserve still forms a host');
  // standing hosts count as the guard too
  assert.equal(trains(makePlan(obsOf({ ...RICH, hosts: [{ troops: 100 }, { troops: 100 }] }), GOALS['village-first'], { mem: mem() })), 0);
  // under the cap the plan trains up to it: 0 → 2 trainings (200), 100 → 1
  assert.equal(trains(makePlan(obsOf({ ...RICH, reserve: 0 }), GOALS['village-first'], { mem: mem() })), 2);
  assert.equal(trains(makePlan(obsOf({ ...RICH, reserve: 100 }), GOALS['village-first'], { mem: mem() })), 1);
  // any warning that asks for troops lifts it
  assert.equal(trains(makePlan(obsOf({ ...RICH, reserve: 300, warnings: RIVAL }), GOALS['village-first'], { mem: mem() })), 2);
  assert.equal(trains(makePlan(obsOf({ ...RICH, reserve: 300, warnings: CONTESTED }), GOALS['village-first'], { mem: mem() })), 2);
  // ablation: no cap → the plan of before
  assert.equal(trains(makePlan(obsOf({ ...RICH, reserve: 300 }), GOALS['village-first'], { limits: NO_CAP, mem: mem() })), 2);
});

// ---- Q-RECS-5 ResearchApply ----
const paths = (knownMask, nearest = null) => ({ schema: 'wylls-win-paths/1', on: true, turn: 10, nation: 3, warnings: [], territory: { on: false },
  paths: [{ id: 'territory', live: false }, { id: 'science', kind: 'science', live: true, summary: {}, own: { known: 1, worldFirsts: 0, knownMask, nearest } }] });
const withMask = (mask, known = 0b100, o = {}) => obsOf({ stores: [10, 10, 10, 10, 0, 10, 0, 0], extra: { winPaths: paths(known), holding: { p: 2, q: 0, site: 3, tile: 7, ...(mask ? { researchMask: mask } : {}) }, ...o } });

test('Q-RECS-5: the science path tells the techs the nation knows as a mask (what a village mask is compared with)', () => {
  const answer = { ok: true, kind: 'world-goals', bell: 10, goals: [{ id: 'world-first-tech', live: true }], research: { view: { era: 1, techs: [
    { id: 0, key: 'pottery', open: true, firstBell: 4, firstNations: [3], knownBy: [3], mine: { known: true, pledged: 400, cost: 400, left: 0, refusal: null } },
    { id: 2, key: 'agriculture', open: true, firstBell: 7, firstNations: [3], knownBy: [3], mine: { known: true, pledged: 300, cost: 300, left: 0, refusal: null } },
    { id: 3, key: 'roads', open: true, firstBell: null, firstNations: [], knownBy: [], mine: { known: false, pledged: 0, cost: 500, left: 500, refusal: null } }] } } };
  const sci = winPathsDigest({ answer, faction: 3, hasVillage: true, seenKeeps: [], bell: 10 }).paths.find(p => p.id === 'science');
  assert.equal(sci.own.knownMask, 0b101); assert.equal(sci.own.known, 2);
});

test('Q-RECS-5: a tech my nation knows and my village lacks → the page\'s own ResearchApply; nothing to bring → no candidate', () => {
  const c = researchApplyCandidate(withMask({ techs: 0, nation: 3 }), mem());
  assert.ok(c && !c.held, JSON.stringify(c));
  assert.deepEqual(c.order, { name: 'ResearchApply', v: { holding: { p: 2, q: 0, site: 3 }, nation: 3 }, fields: {} });
  assert.equal(c.kind, 'apply'); assert.equal(ORDER_KINDS.apply, 'ResearchApply');
  assert.ok(LOCAL_ACT_NAMES.includes('ResearchApply'));
  assert.doesNotThrow(() => researchApplyIntent({ holding: c.order.v.holding, nation: 3 }, c.order.fields));
  assert.equal(localActIntentOf(c.order.name, c.order.v, c.order.fields, '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin').name, 'ResearchApply');
  assert.equal(researchApplyCandidate(withMask({ techs: 0b100, nation: 3 }), mem()), null, 'already here');
  assert.equal(researchApplyCandidate(withMask({ techs: 0b111, nation: 3 }, 0), mem()), null, 'the nation knows nothing');
  // a mask stamped for another nation (a captured village) has nothing in effect: bring them
  assert.ok(!researchApplyCandidate(withMask({ techs: 0b100, nation: 1 }), mem()).held);
  // the mask not read: held, never guessed
  assert.match(researchApplyCandidate(withMask(null), mem()).held.join(' '), /research mask is not read/);
  // no live science path (no --goals): nothing, as before
  assert.equal(researchApplyCandidate({ ...withMask({ techs: 0, nation: 3 }), winPaths: undefined }, mem()), null);
  // the mask the observer reads is the page's own decoder of Holding RSV_1258
  const b = new Uint8Array(HOLDING_RESEARCH_OFFSET + 2); b[HOLDING_RESEARCH_OFFSET] = 0b100; b[HOLDING_RESEARCH_OFFSET + 1] = (3 + 1) << 4;
  assert.deepEqual({ techs: villageMaskOf(b).techs, nation: villageMaskOf(b).nation }, { techs: 0b100, nation: 3 });
});

test('Q-RECS-5: after an apply, the same techs are not asked again while the herald trails; a new tech is; a refusal holds', () => {
  const m = mem(), obs = withMask({ techs: 0, nation: 3 });
  noteOutcome(m, researchApplyCandidate(obs, m), 'landed', { bell: 10 });
  assert.match(researchApplyCandidate({ ...obs, bell: 12 }, m).held.join(' '), /applied at turn 10/);
  assert.ok(!researchApplyCandidate({ ...obs, bell: 10 + RESEARCH_APPLY_WAIT_BELLS }, m).held, 'the wait ends');
  assert.ok(!researchApplyCandidate({ ...withMask({ techs: 0, nation: 3 }, 0b110), bell: 12 }, m).held, 'a tech learned since: asked');
  assert.equal(m.lastTouchBell ?? null, null, 'an apply is not the owner\'s touch');
  const r = mem(); noteOutcome(r, researchApplyCandidate(obs, r), 'refused', { bell: 10 });
  assert.match(researchApplyCandidate({ ...obs, bell: 11 }, r).held.join(' '), /held after 1 refusal/);
});

test('Q-RECS-5: one order a turn — a payable build first; the apply before a pledge; under a plan it goes on a wait turn', async () => {
  const near = { tech: 'roads', id: 3, left: 500, cost: 500, firstTaken: false };
  const poor = obsOf({ stores: [10, 10, 10, 10, 0, 10, 100, 0], extra: { winPaths: paths(0b100, near), holding: { p: 2, q: 0, site: 3, tile: 7, researchMask: { techs: 0, nation: 3 } } } });
  assert.equal(localRule(localCandidates(poor, mem({ lastTouchBell: 9 }))).choice, 'research-apply');
  const rich = { ...poor, ...obsOf({ stores: [2000, 2000, 1500, 1500, 0, 1500, 400, 0], extra: { winPaths: paths(0b100, near), holding: poor.holding } }) };
  assert.match(localRule(localCandidates(rich, mem())).choice, /^build:/);
  // the runner on a turn the plan's step only waits: the apply is the turn's order
  const sent = [], lines = [];
  const store = { state: mem(), save() {} };
  const plan = { reconcile: async () => {}, next: async () => ({ wait: 'the build queue is full', step: true }), intend: async () => {}, signed: async () => {}, settle: async () => ({}) };
  await localStep({ store, observe: async () => poor, send: async (o, { onSigned }) => { await onSigned('S'.padEnd(88, '1')); sent.push(o); return { outcome: 'landed', signature: 'S'.padEnd(88, '1') }; },
    follow: async () => 'landed', bellNow: async () => 10, log: (s, f) => lines.push([s, f]), plan, goals: { look: async () => poor.winPaths } });
  assert.deepEqual(sent.map(o => o.name), ['ResearchApply']);
  assert.equal(lines.find(([s, f]) => s === 'decide' && f.choice === 'research-apply')?.[1].by, 'ws13-research');
});

test('Q-RECS-5: the observer copies the village research mask the herald decodes (non-enumerable, as herald.mjs puts it); unread → absent', async () => {
  const { createObserver } = await import('../resident/local/observe.mjs');
  const raw = { p: 2, q: 0, site: 3, gen: 1, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: [500, 500, 300, 200, 0, 200, 0, 0].map((v, i) => ({ value: BigInt(v * 1000), rate: BigInt(BASE[i] * 1000), cap: 2_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: BASE.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [0, 0, 0, 0, 0, 0, 0, 0], transit: [] };
  let mask = { techs: 0b101, nation: 3, rebased: false };
  const herald = { season: async () => ({ ok: true, season: { genesisTs: NOW - 6000, programVersion: 1, seasonId: 11 } }), pin: () => {},
    me: async () => { const h = { ...raw }; if (mask) Object.defineProperty(h, 'researchMask', { value: mask, enumerable: false }); return { ok: true, citizen: { faction: 3 }, holdings: [h] }; },
    province: async () => ({ ok: true, province: { resolvedNext: 9, passableMask: 1n } }) };
  const observe = createObserver({ base: 'http://127.0.0.1:41700', wallet: 'MINE', deps: { herald, getJson: async () => ({ live: [0, NOW] }), publicHomes: async () => [] } });
  assert.deepEqual((await observe()).holding.researchMask, { techs: 0b101, nation: 3 });
  mask = null;
  assert.equal((await observe()).holding.researchMask, undefined);
});
