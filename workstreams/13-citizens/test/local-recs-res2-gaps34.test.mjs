// test-gaps-34 (2026-12-03): what PR CI did not see of #428's resident rules — each line below is a deliberate break of
// the source that left every PR-CI test green (the sweep: reports/test-gaps-34.md).
//   G1  Q-L428-1 (a) the wide-land WINDOW's edges: the settler cost exactly `affordWithinBells` (10) turns of production
//       away is still the plan's step; 11 turns away is no plan (the brain saves); the brain's own patience (240) is the
//       other edge — 241 turns away is neither a step nor a save. (The existing test has 5 turns and "dozens".)
//   G2  Q-RES2-2 (a) / Q-V428-3 (a) "idle Science BEYOND MY PLAN": Science a planned build would spend is not pledged.
//       (No build costs Science today, so no test could see the subtraction: here the plan's need is handed in.)
//   G3  Q-RES2-2 under a plan, the model: on a turn the pledge takes (the plan's step waits) the provider is NOT asked —
//       with a charging provider that ask is the paid call. Fake providers that count their asks: no network, no model.
// KEY-FREE: hand-made villages, stand-in ports, a fake territory world. No network, no process, no paid API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localCandidates, researchCandidate, settled, storesAt, RESEARCH_MIN_SCIENCE } from '../resident/local/brain.mjs';
import { freshState, enterWorld } from '../resident/local/journal.mjs';
import { wideSteps, makePlan, coverable, PLAN_LIMITS } from '../resident/local/plan.mjs';
import { WIDE_LIMITS } from '../resident/local/wide.mjs';
import { localStep } from '../resident/local/runner.mjs';
import { GOALS } from '../resident/goals.mjs';
import { createTerritoryReader } from '../../03-composability/mcp/src/local-play-territory.mjs';
import { fakeTerritoryWorld, captureBytes, provinceRecord, playerRecord, WALLET, SEASON_ID } from '../../03-composability/mcp/test/territory-fixture.mjs';
import { settlerCost } from '../../../permutation-server/web/frontier/flocalplay-wide.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';

const NOW = 1_800_000_000, BELL = 50;
// (6 Food an hour = 1 a turn: a shortfall of k Food is exactly k turns of production)
const PROD = [6, 30, 20, 15, 0, 15, 5, 0];
const RIM = { p: -64, q: -64, site: 5, tile: 7 };
const A = { p: '-65', q: '-64' };
function village({ stores, production = PROD }) {
  return { p: RIM.p, q: RIM.q, site: RIM.site, tile: RIM.tile, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: stores.map((v, i) => ({ value: BigInt(v * 1000), rate: BigInt(production[i] * 1000), cap: 9_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: production.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [0, 0, 0, 0, 0, 0, 0, 0], transit: [] };
}
/** My nation's territory with the tile of the wide site already mine (no tile-first wait: the claim itself is judged). */
async function territory() {
  const w = fakeTerritoryWorld({ heraldTerritory: false, heraldPlayer: false }), me = w.tagOf(WALLET);
  w.capture(A.p, A.q, captureBytes({ sites: [{ tile: 5 }, { tile: 20 }], keepTile: 30, keepHolder: 3 }));
  w.record(A.p, A.q, provinceRecord({ owners: { 5: me }, dist: { 5: 1 } }));
  w.player(WALLET, playerRecord({ tag: me, tiles: 1, faction: 3 }));
  return createTerritoryReader({ herald: 'http://herald.test', addresses: w.addresses, programId: w.programId, getJson: w.getJson, read: w.read })
    .view({ wallet: WALLET, home: { ...RIM, tier: 0 }, faction: 3, villages: [], bell: BELL });
}
const wideLand = () => ({ bell: BELL, villages: [], bound: 0, need: settlerCost(1), slot: 2, border: [], targets: [{ ...A, free: [0, 1] }], host: null, expedition: null });
const obsOf = (raw, terr, extra = {}) => ({ bell: BELL, nowSecs: NOW, genesisTs: NOW - 30000, seasonId: SEASON_ID, programVersion: 1, joined: true, faction: 3, wide: true, holding: { ...RIM },
  province: { resolvedNext: BELL - 1 }, landStage: 'final', settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })),
  wideLand: wideLand(), territory: terr, ...extra });
const memOf = () => { const st = freshState({ wallet: WALLET, goal: 'village-first', nation: 3 }); enterWorld(st, 'w'); st.lastTouchBell = BELL; return st; };

test('G1 the wide-land window\'s edges: the settler cost 10 turns away is the plan\'s claim step, 11 turns away is no plan (the brain saves), 241 turns away is neither', async () => {
  const terr = await territory(), need = settlerCost(1), win = PLAN_LIMITS.affordWithinBells, patience = WIDE_LIMITS.savePatienceBells;
  assert.equal(win, 10); assert.equal(patience, 240);
  assert.ok(need[0] > patience + 1, `the settler cost has Food to be short of: ${need}`);
  /** A village with everything of the cost but `turns` turns of Food production (1 a turn). */
  const at = turns => obsOf(village({ stores: need.map((n, r) => (r === 0 ? n - turns : n)) }), terr);
  for (const turns of [1, 9, 10]) {
    const obs = at(turns), st = memOf();
    assert.equal(coverable(obs, need).bells, turns);
    const w = wideSteps(obs, st);
    assert.equal(w.save, undefined, `${turns} turns: inside the window, no save`);
    assert.equal(w[0]?.name, 'WideClaim', `${turns} turns: the claim is the plan's step`);
    assert.equal(makePlan(obs, GOALS['village-first'], { mem: st }).steps[0]?.name, 'WideClaim', `${turns} turns: the plan starts with the claim`);
  }
  for (const turns of [11, 12, 48, 49, patience]) {
    const obs = at(turns), st = memOf();
    assert.equal(coverable(obs, need).bells, turns);
    const w = wideSteps(obs, st);
    assert.equal(w.length, 0, `${turns} turns: past the window, the claim is no step`);
    assert.deepEqual([w.save?.name, w.save?.turns], ['WideClaim', turns]);
    assert.deepEqual(w.save.missing, { Food: turns });
    assert.match(w.save.why, new RegExp(`production covers it in ${turns} turn\\(s\\), past ${win}: no plan, my brain saves meanwhile`));
    const made = makePlan(obs, GOALS['village-first'], { mem: st });
    assert.deepEqual(made.steps, [], `${turns} turns: no plan at all (nothing can wait out the executor's patience)`);
    assert.equal(made.left.length, 1); assert.equal(made.left[0].name, 'WideClaim');
    // (the brain saves: the claim is held for the save, and no build or training may spend it)
    const c = localCandidates(obs, st).candidates;
    assert.match((c.find(x => x.kind === 'wideclaim')?.held ?? []).join(' '), /saving for the settler cost/, `${turns} turns`);
    assert.deepEqual(c.filter(x => (x.kind === 'build' || x.kind === 'train') && !x.held).map(x => x.id), [], `${turns} turns: nothing spends the save`);
  }
  // (past the brain's own patience the cost is not saved for: no claim step, no save — the village is planned as any other)
  const far = at(patience + 1), st = memOf(), w = wideSteps(far, st);
  assert.equal(coverable(far, need).bells, patience + 1);
  assert.equal(w.save, undefined); assert.ok(!w.some(s => s.name === 'WideClaim'));
  assert.ok(makePlan(far, GOALS['village-first'], { mem: st }).steps.length > 0, 'the village\'s own plan is made');
});

const paths = nearest => ({ schema: 'wylls-win-paths/1', on: true, turn: 10, nation: 3, warnings: [], territory: { schema: 'wylls-world-goals-digest/1', on: false, why: 'x' },
  paths: [{ id: 'territory', kind: 'hegemony', live: false, why: 'x' }, { id: 'science', kind: 'science', live: true, summary: { goal: 'g', era: 1, openTechs: ['agriculture'], leader: null }, own: { known: 0, worldFirsts: 0, nearest } }] });
const NEAR = { tech: 'agriculture', id: 2, left: 300, cost: 300, firstTaken: false };
const POOR = [10, 10, 10, 10, 0, 10, 100, 0];   // (no build, no training payable; 100 Science)
const SCI = RESOURCE_ORDER.indexOf('Science');
function home({ stores = POOR } = {}) {
  const raw = { ...village({ stores, production: [40, 30, 20, 15, 0, 15, 5, 0] }), p: 2, q: 0, site: 3 };
  return { bell: 10, nowSecs: NOW, genesisTs: NOW - 6000, seasonId: '11', programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7 },
    province: { resolvedNext: 9 }, settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })) };
}

test('G2 idle Science is the stock BEYOND MY PLAN: what a planned build would spend of it is not pledged; under 10 left over, no pledge', () => {
  assert.equal(SCI, 6);
  const obs = { ...home(), winPaths: paths(NEAR) }, mem = freshState({ wallet: 'W', goal: 'village-first', nation: 3 });
  const plan = science => ({ needed: RESOURCE_ORDER.map((_, r) => (r === SCI ? science : 0)) });
  const amount = science => { const c = researchCandidate(obs, mem, { a: plan(science) }); return c.held ? null : c.order.fields.amount; };
  assert.equal(amount(0), 100, 'no Science in the plan: all 100');
  assert.equal(amount(30), 70, 'the plan needs 30 Science: 70 is idle');
  assert.equal(amount(100 - RESEARCH_MIN_SCIENCE), RESEARCH_MIN_SCIENCE, 'exactly the least pledge left over');
  for (const science of [100 - RESEARCH_MIN_SCIENCE + 1, 100, 250]) {
    const c = researchCandidate(obs, mem, { a: plan(science) });
    assert.match((c.held ?? []).join(' '), new RegExp(`idle Science ${Math.max(0, 100 - science)} beyond my plan: a pledge is ${RESEARCH_MIN_SCIENCE} or more`), `the plan needs ${science}`);
  }
  // (the brain's own assessment today: no build of the chain costs Science — the day one does, the lines above hold it)
  assert.equal(researchCandidate(obs, mem).order.fields.amount, 100);
});

const fakeSig = n => `SIG${n}`.padEnd(88, '1');
const planPort = next => ({ reconcile: async () => {}, next: async () => next, intend: async () => {}, signed: async () => {}, settle: async () => ({ planState: 'active', cursor: 1 }) });
async function stepWith(plan, extra = {}) {
  const sent = [], lines = [];
  const send = async (o, { onSigned }) => { await onSigned(fakeSig(sent.length + 1)); sent.push(o); return { outcome: 'landed', signature: fakeSig(sent.length) }; };
  const store = { state: freshState({ wallet: 'W', goal: 'village-first', nation: 3 }), save() {} };
  const r = await localStep({ store, observe: async () => home(), send, follow: async () => 'landed', bellNow: async () => 10, log: (s, f) => lines.push([s, f]), plan, goals: { look: async () => paths(NEAR) }, ...extra });
  return { r, sent, lines };
}
/** A provider with an `ask` (a model's shape) that counts its asks and would choose to wait. */
const counting = charges => ({ name: charges ? 'fake-paid' : 'fake-free', charges, asks: 0, async ask() { this.asks += 1; return { choice: 'wait', why: 'asked' }; } });

test('G3 on a turn the pledge takes (the plan\'s step waits) the provider is not asked — a charging model is not called; without the pledge turn it is asked once', async () => {
  const WAIT = { wait: 'short {"Food":50} for Ore: about 8 turn(s) of production', step: true };
  for (const charges of [false, true]) {
    const provider = counting(charges);
    const t = await stepWith(planPort(WAIT), { provider, allowModel: true });
    assert.deepEqual(t.sent.map(o => [o.name, o.fields]), [['ResearchPledge', { tech: 2, amount: 100 }]], 'the pledge is the turn\'s order');
    assert.equal(provider.asks, 0, `${provider.name}: not asked on the pledge turn`);
    assert.equal(t.lines.filter(([s]) => s === 'model').length, 0, 'no model line');
    assert.equal(t.lines.find(([s, f]) => s === 'decide' && f.choice === 'research:2')?.[1].by, 'ws13-research');
  }
  // (control — the same village with NO plan: the provider is asked, once, and its answer is the turn's)
  for (const charges of [false, true]) {
    const provider = counting(charges);
    const t = await stepWith(null, { provider, allowModel: true });
    assert.equal(provider.asks, 1, `${provider.name}: asked when the brain decides`);
    assert.equal(t.sent.length, 0, 'it chose to wait');
  }
  // (and a charging provider without the operator's allowance is never asked, pledge turn or not — verify-pr376)
  for (const plan of [planPort(WAIT), null]) {
    const provider = counting(true);
    await stepWith(plan, { provider, allowModel: false });
    assert.equal(provider.asks, 0);
  }
});
