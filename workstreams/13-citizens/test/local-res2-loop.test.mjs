// test-gaps-24 (#406 R2, verify-pr406): the tile ⇄ final deadlock, played over many turns through the REAL runner
// (localStep) and the REAL plan executor (createPlanExecutor) — not one checkStep call. Live (g2-wide, ×30) the plan
// [WideClaim, Harvest] waited 49 turns on "the tile of site 0 … is not mine yet", was stopped and made again,
// identically, for ever: the brain's site-tile claim is held while the first village is provisional, the provisional →
// final flip is LAZY (the owner's next action applies it), and the plan's Harvest sat behind its waiting step.
// local-res2-wide.test.mjs pins the one checkWideStep answer; this file pins what the answer is for: the resident gets
// through the gate (village final AND the site tile mine) within a few turns, makes no plan that waits out its patience,
// and never remakes the same plan.
//
// The world: ③'s territory fixture (the reader the resident's territory eyes use), a village from the same shape as
// local-res2-wide's, a wide land whose settler cost is still short (the live "saving" case), the flip DUE from the
// first turn and applied by the first landed order, a TerritoryClaim of the site tile that lands making the tile mine.
// The plan store: an in-memory stand-in for workstream 04's (src/plans.rs current/accept/claim/stop/view/intend/signed/
// settle — the fields the executor reads: active/latest/open/plans, state, stopReason "replan: …", cursor, steps).
// KEY-FREE: send() is a stub that lands every order with a made-up signature; nothing is signed, fetched or spawned.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localStep } from '../resident/local/runner.mjs';
import { createPlanExecutor } from '../resident/local/executor.mjs';
import { settled, storesAt, LOCAL_LIMITS } from '../resident/local/brain.mjs';
import { freshState, enterWorld } from '../resident/local/journal.mjs';
import { PLAN_LIMITS } from '../resident/local/plan.mjs';
import { createTerritoryReader } from '../../03-composability/mcp/src/local-play-territory.mjs';
import { fakeTerritoryWorld, captureBytes, provinceRecord, playerRecord, WALLET, SEASON_ID } from '../../03-composability/mcp/test/territory-fixture.mjs';
import { settlerCost } from '../../../permutation-server/web/frontier/flocalplay-wide.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';

const NOW = 1_800_000_000, GENESIS = NOW - 30000, START = 150;
const PROD = [40, 30, 20, 15, 0, 15, 5, 0];
const RIM = { p: -64, q: -64, site: 5, tile: 7 };
const A = { p: '-65', q: '-64' }, B = { p: '-65', q: '-65' };
const SITE_TILE = 5;   // site 0 of A (the claim target's first free site)
const SAVING = [504, 453, 302, 130, 0, 176, 0, 0];   // live g2: the settler cost still short, so the plan's WideClaim saves

function village(stores) {
  return { p: RIM.p, q: RIM.q, site: RIM.site, tile: RIM.tile, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: stores.map((v, i) => ({ value: BigInt(v * 1000), rate: BigInt(PROD[i] * 1000), cap: 9_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: PROD.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [0, 0, 0, 0, 0, 0, 0, 0], transit: [] };
}
function territoryWorld(siteMine) {
  const w = fakeTerritoryWorld({});
  const me = w.tagOf(WALLET);
  w.capture(A.p, A.q, captureBytes({ sites: [{ tile: SITE_TILE }, { tile: 20 }, { tile: 50, state: 1, faction: 2 }], keepTile: 30, keepHolder: 3 }));
  w.capture(B.p, B.q, captureBytes({ sites: [{ tile: 5 }, { tile: 40 }], keepTile: 30, keepHolder: 1 }));
  if (siteMine) { w.record(A.p, A.q, provinceRecord({ owners: { [SITE_TILE]: me }, dist: { [SITE_TILE]: 1 } })); w.player(WALLET, playerRecord({ tag: me, tiles: 1, faction: 3 })); }
  return w;
}

/** workstream 04's plan store, in memory: the answers src/plans.rs gives the executor (one owner, one world). */
function memoryPlans() {
  const plans = [];
  const byId = id => plans.find(p => p.planId === id);
  const view = p => structuredClone(p);
  const store = {
    plans,
    current: async () => {
      const active = plans.find(p => p.state === 'active') ?? null;
      const open = plans.flatMap(p => p.steps.filter(s => s.state === 'signed' || s.state === 'unknown').map(s => ({ planId: p.planId, idx: s.idx, name: s.name, fields: s.fields, state: s.state, signature: s.signature, updatedMs: s.updatedMs })));
      return { plans: plans.length, active: active ? view(active) : null, latest: !active && plans.length ? view(plans.at(-1)) : null, open };
    },
    accept: async spec => {
      const p = { planId: spec.planId, owner: spec.owner, world: spec.world, replaces: spec.replaces ?? null, state: 'active', stopReason: null, cursor: 0,
        steps: spec.steps.map((s, idx) => ({ idx, name: s.name, fields: s.fields, expect: s.expect, note: s.note, state: 'pending', attempts: 0, signature: null, updatedMs: 0 })) };
      plans.push(p);
      return view(p);
    },
    claim: async () => ({ granted: true, epoch: 1, resetIntents: 0 }),
    stop: async ({ plan, why }) => { const p = byId(plan); p.state = 'stopped'; p.stopReason = `replan: ${why}`; return view(p); },
    view: async ({ plan }) => view(byId(plan)),
    intend: async ({ plan, step }) => { byId(plan).steps[step].state = 'intended'; return {}; },
    signed: async ({ plan, step, signature }) => { const s = byId(plan).steps[step]; s.state = 'signed'; s.signature = signature; return {}; },
    settle: async ({ plan, step, outcome }) => {
      const p = byId(plan), s = p.steps[step];
      s.state = outcome === 'landed' ? 'landed' : outcome === 'not-sent' ? 'pending' : outcome;
      if (outcome === 'landed') { p.cursor += 1; if (p.cursor >= p.steps.length) p.state = 'done'; }
      else if (outcome !== 'not-sent') { p.state = 'stopped'; p.stopReason = `step ${step}: ${outcome}`; }
      return { planState: p.state, cursor: p.cursor };
    },
  };
  return store;
}

/** Plays `turns` turns of one resident; → what happened (landed orders by turn, plan stops, when the gate was passed). */
async function play({ goal = 'village-first', turns = 120, flipDue = START, untouchedFor = 10 } = {}) {
  const world = { bell: START, stage: 'provisional', siteMine: false, stores: SAVING };
  const st = freshState({ wallet: WALLET, goal, nation: 3 });
  enterWorld(st, `${SEASON_ID}:${GENESIS}`);
  st.lastTouchBell = START - untouchedFor;   // (the Join and the FileTicket landed earlier, as live)
  const store = { state: st, save() {} };
  const plans = memoryPlans();
  const logs = [];
  let ms = NOW * 1000;
  const nowMs = () => ms;
  const exec = createPlanExecutor({ plans, owner: WALLET, holder: 'test-24', goal, goalName: goal, nowMs, log: (k, f) => logs.push({ k, ...f }) });
  const observe = async () => {
    const raw = village(world.stores);
    return { bell: world.bell, nowSecs: NOW, genesisTs: GENESIS, seasonId: SEASON_ID, programVersion: 1, joined: true, faction: 3, wide: true, holding: { ...RIM },
      province: { resolvedNext: world.bell - 1 }, landStage: world.stage, settled: settled(raw, NOW),
      stores: storesAt(raw, NOW, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })) };
  };
  const territory = {
    look: async obs => createTerritoryReader({ herald: 'http://herald.test', ...(w => ({ addresses: w.addresses, programId: w.programId, getJson: w.getJson, read: w.read }))(territoryWorld(world.siteMine)) })
      .view({ wallet: WALLET, home: { p: RIM.p, q: RIM.q, site: RIM.site, tile: RIM.tile, tier: 0 }, faction: 3, villages: [], bell: obs.bell }),
  };
  const wide = { look: async obs => ({ bell: obs.bell, villages: [], bound: 0, need: settlerCost(1), slot: 2, border: [], targets: [{ ...A, free: [0, 1] }, { ...B }], host: null, expedition: null }) };
  const landed = [];
  let sig = 0, gateAt = null;
  const send = async (order, { onSigned }) => {
    const signature = `sig${++sig}`;
    await onSigned(signature);
    landed.push({ bell: world.bell, name: order.name, fields: order.fields });
    // (the program's prologue on the owner's own action: a due provisional village becomes final)
    if (world.stage === 'provisional' && world.bell >= flipDue) world.stage = 'final';
    if (order.name === 'TerritoryClaim') world.siteMine = true;
    return { outcome: 'landed', signature };
  };
  const steps = [];
  for (let i = 0; i < turns; i++) {
    const r = await localStep({ store, observe, send, follow: async () => 'landed', bellNow: async () => world.bell, nowMs, plan: exec, wide, territory, log: (k, f) => logs.push({ k, ...f }) });
    steps.push(r);
    if (gateAt === null && world.stage === 'final' && world.siteMine) gateAt = world.bell;
    if (gateAt !== null && world.bell >= gateAt + 2) break;
    world.bell += 1; ms += 30_000;
  }
  const made = logs.filter(l => l.k === 'plan' && l.what === 'made');
  const stopped = logs.filter(l => l.k === 'plan' && l.what === 'stopped');
  return { world, landed, gateAt, made, stopped, steps, logs, plans: plans.plans };
}

test('R2-loop the live case through the real runner + executor: a touch, then the site tile; through the gate within 3 turns', async () => {
  const g = await play();
  assert.ok(g.gateAt !== null, `never through the tile ⇄ final gate in 120 turns: landed ${JSON.stringify(g.landed)}; stops ${JSON.stringify(g.stopped.map(s => s.why))}`);
  assert.ok(g.gateAt - START <= 3, `through the gate only at turn ${g.gateAt} (start ${START})`);
  assert.equal(g.world.stage, 'final');
  // (the first landed order touched the village; the site tile followed — the brain's own claim, not a plan step)
  assert.notEqual(g.landed[0]?.name, 'TerritoryClaim', JSON.stringify(g.landed));
  assert.ok(g.landed.some(o => o.name === 'TerritoryClaim'), JSON.stringify(g.landed));
});

test('R2-loop no plan waits out its patience, and no plan is made again identically after one stopped (the endless remake)', async () => {
  for (const goal of ['village-first', 'surplus-use']) {
    const g = await play({ goal, turns: 2 * PLAN_LIMITS.maxWaitBells + 10 });
    assert.ok(g.gateAt !== null, `${goal}: never through the gate`);
    const waitedOut = g.stopped.filter(s => /waited \d+ turns/.test(s.why ?? ''));
    assert.deepEqual(waitedOut.map(s => s.why), [], `${goal}: a plan waited out its patience`);
    for (let i = 1; i < g.made.length; i++) {
      const same = JSON.stringify(g.made[i].steps) === JSON.stringify(g.made[i - 1].steps) && g.plans[i - 1].state === 'stopped' && /tile of site|not mine yet/.test(g.plans[i - 1].stopReason ?? '');
      assert.ok(!same, `${goal}: plan ${g.made[i].plan} remakes ${g.made[i - 1].plan} after it stopped on the site tile: ${g.plans[i - 1].stopReason}`);
    }
  }
});

test('R2-loop the flip not yet due: a touch every few turns, never a 48-turn wait; through the gate soon after the flip is due', async () => {
  for (const flipIn of [5, 20, 47]) {
    const g = await play({ flipDue: START + flipIn, turns: flipIn + 60 });
    assert.ok(g.gateAt !== null, `flip due in ${flipIn}: never through the gate (landed ${g.landed.map(o => `${o.bell}:${o.name}`).join(' ')})`);
    // (a touch only applies a DUE flip; the resident touches at least every touchEveryBells (6) turns while provisional)
    assert.ok(g.gateAt - (START + flipIn) <= 6 + 2, `flip due in ${flipIn}: through the gate at turn ${g.gateAt}, ${g.gateAt - START - flipIn} turns after the flip was due`);
    assert.deepEqual(g.stopped.filter(s => /waited \d+ turns/.test(s.why ?? '')).map(s => s.why), []);
    assert.ok(g.made.length <= PLAN_LIMITS.maxPlans, `${g.made.length} plans`);
    // (and touches are SPACED: the plan keeps saving between them — touchEveryBells, the touch's own memory lastTouchBell —
    //  not an order every turn while the window is not yet due)
    const early = g.landed.filter(o => o.bell < START + flipIn);
    assert.ok(early.length <= Math.ceil(flipIn / LOCAL_LIMITS.touchEveryBells) + 1, `flip due in ${flipIn}: ${early.length} orders before it was due (${early.map(o => `${o.bell}:${o.name}`).join(' ')})`);
  }
});

test('R2-loop recently touched: it waits (no act at once), then touches once the touch is due — never silent for a patience', async () => {
  const g = await play({ untouchedFor: 1, turns: 40 });
  assert.ok(g.gateAt !== null && g.gateAt - START <= 6 + 2, `through the gate at ${g.gateAt}`);
  const firstAct = g.landed[0];
  assert.ok(firstAct, 'no order landed');
  assert.ok(firstAct.bell - (START - 1) <= 6 + 1, `the first touch came ${firstAct.bell - (START - 1)} turns after the last one`);
});
