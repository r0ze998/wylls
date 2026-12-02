// item13-residents-local (2026-12-01) R2, found live (game g2-wide, ×30): a wide-world resident's plan [WideClaim, Harvest]
// waited 48 turns at its WideClaim step for "the tile of site 0 … is not mine yet: … the tile first", while the brain's
// own site-tile claim was held "my first village is not final yet". The final flip is lazy (the owner's next action),
// and the plan's waiting step sat before its Harvest: nothing touched the village, so neither could ever go. The
// not-final check (a touch first: replan with a Harvest first) must come before the tile-first wait. KEY-FREE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localCandidates, settled, storesAt } from '../resident/local/brain.mjs';
import { freshState, enterWorld } from '../resident/local/journal.mjs';
import { checkStep, wideSteps, PLAN_LIMITS } from '../resident/local/plan.mjs';
import { createTerritoryReader } from '../../03-composability/mcp/src/local-play-territory.mjs';
import { fakeTerritoryWorld, captureBytes, provinceRecord, playerRecord, WALLET, OTHER, SEASON_ID } from '../../03-composability/mcp/test/territory-fixture.mjs';
import { settlerCost } from '../../../permutation-server/web/frontier/flocalplay-wide.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';

const NOW = 1_800_000_000, BELL = 50;
const PROD = [40, 30, 20, 15, 0, 15, 5, 0];
const RIM = { p: -64, q: -64, site: 5, tile: 7 };   // ring 128
const A = { p: '-65', q: '-64' };   // ring 129, 1 province from home: my nation holds its keep → all of it in my sight
const B = { p: '-65', q: '-65' };   // ring 130, 2 provinces from home: another nation's keep → mostly out of my sight
function village({ stores = [500, 500, 300, 200, 0, 200, 0, 0], reserve = 0, production = PROD } = {}) {
  return { p: RIM.p, q: RIM.q, site: RIM.site, tile: RIM.tile, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: stores.map((v, i) => ({ value: BigInt(v * 1000), rate: BigInt(production[i] * 1000), cap: 9_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: production.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [reserve, 0, 0, 0, 0, 0, 0, 0], transit: [] };
}
/** A fake world: A in my sight (sites on tiles 5, 20, 50 — 50 has another nation's village), B out of it (sites 5, 40). */
function world({ mine = {}, others = {}, player = null, aSites = [{ tile: 5 }, { tile: 20 }, { tile: 50, state: 1, faction: 2 }], heraldTerritory = false, heraldPlayer = false } = {}) {
  const w = fakeTerritoryWorld({ heraldTerritory, heraldPlayer });
  const me = w.tagOf(WALLET), other = w.tagOf(OTHER);
  w.capture(A.p, A.q, captureBytes({ sites: aSites, keepTile: 30, keepHolder: 3 }));
  w.capture(B.p, B.q, captureBytes({ sites: [{ tile: 5 }, { tile: 40 }], keepTile: 30, keepHolder: 1 }));
  for (const c of [A, B]) {
    const k = `${c.p},${c.q}`, owners = {}, dist = {};
    for (const t of mine[k] ?? []) { owners[t] = me; dist[t] = 1; }
    for (const t of others[k] ?? []) { owners[t] = other; dist[t] = 1; }
    if (Object.keys(owners).length) w.record(c.p, c.q, provinceRecord({ owners, dist }));
  }
  const n = Object.values(mine).reduce((x, l) => x + l.length, 0);
  if (player || n) w.player(WALLET, playerRecord({ tag: me, tiles: n, faction: 3, ...(player ?? {}) }));
  return w;
}
const HOME = { p: RIM.p, q: RIM.q, site: RIM.site, tile: RIM.tile, tier: 0 };
const readerOf = w => createTerritoryReader({ herald: 'http://herald.test', addresses: w.addresses, programId: w.programId, getJson: w.getJson, read: w.read });
const viewOf = (w, { bell = BELL, villages = [] } = {}) => readerOf(w).view({ wallet: WALLET, home: HOME, faction: 3, villages, bell });
function wideLand(o = {}) {
  return { bell: BELL, villages: [], bound: 0, need: settlerCost(1), slot: 2, border: [], targets: [{ ...A, free: [0, 1] }, { ...B }], host: null, expedition: null, ...o };
}
function obsOf(raw, territory, { wl = wideLand(), ...extra } = {}) {
  return { bell: BELL, nowSecs: NOW, genesisTs: NOW - 30000, seasonId: SEASON_ID, programVersion: 1, joined: true, faction: 3, wide: true, holding: { ...RIM },
    province: { resolvedNext: BELL - 1 }, landStage: 'final', settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })),
    wideLand: wl, territory, ...extra };
}
function mem(goal = 'village-first') { const st = freshState({ wallet: WALLET, goal, nation: 3 }); enterWorld(st, 'w'); st.lastTouchBell = BELL; return st; }

const CLAIM = { idx: 0, name: 'WideClaim', fields: {}, expect: {}, note: 'claim wide land' };
const RICH = [900, 900, 500, 200, 0, 300, 0, 0];

test('R2 a provisional first village, untouched for a while, the site tile not mine: the WideClaim step asks for a touch first (no 48-turn wait)', async () => {
  const st = mem(); st.lastTouchBell = BELL - 10;
  const obs = obsOf(village({ stores: RICH }), await viewOf(world()), { landStage: 'provisional' });
  // (the deadlock's other half: the brain's site-tile claim is held until the village is final)
  const site = localCandidates(obs, st).candidates.find(x => x.kind === 'tile' && x.meta?.purpose === 'site');
  assert.match((site?.held ?? []).join(' '), /not final yet/);
  const r = checkStep(CLAIM, obs, st, { patience: 48 });
  assert.match(r.replan ?? '', /a touch first/, JSON.stringify(r));
});

test('R2 touched recently and still provisional: it waits (the flip comes on the next action), never a replan loop', async () => {
  const st = mem(); st.lastTouchBell = BELL - 1;
  const r = checkStep(CLAIM, obsOf(village({ stores: RICH }), await viewOf(world()), { landStage: 'provisional' }), st, { patience: 48 });
  assert.ok(r.wait && !r.replan, JSON.stringify(r));
});

test('R2 unchanged for a final village: the tile-first wait (TP1), and the claim once the tile is mine', async () => {
  const st = mem();
  assert.match(checkStep(CLAIM, obsOf(village({ stores: RICH }), await viewOf(world())), st, { patience: 48 }).wait, /is not mine yet/);
  assert.equal(checkStep(CLAIM, obsOf(village({ stores: RICH }), await viewOf(world({ mine: { '-65,-64': [5] } }))), st, { patience: 48 }).go.order.v.territory, true);
});

test('R2 the live case: settler cost still short (saving), provisional, untouched: the plan\'s first step asks for a touch, so the executor makes no plan and the brain may touch', async () => {
  const st = mem(); st.lastTouchBell = BELL - 10;
  const obs = obsOf(village({ stores: [504, 453, 302, 130, 0, 176, 0, 0] }), await viewOf(world()), { landStage: 'provisional' });
  // (finish-428, Q-L428-1 a: the settler cost ~50 turns away is past the plan's 10-turn window — no claim step, no plan;
  //  the brain saves and touches. Before it (claimInWindow: false) the save led the plan and asked for a touch, as live)
  const steps = wideSteps(obs, st);
  assert.equal(steps.length, 0); assert.equal(steps.save?.name, 'WideClaim'); assert.match(steps.save.why, /past 10: no plan/);
  const old = wideSteps(obs, st, { limits: { ...PLAN_LIMITS, claimInWindow: false } });
  assert.equal(old[0]?.name, 'WideClaim', 'before: the save led the plan, as live');
  assert.match(checkStep({ ...old[0], idx: 0 }, obs, st, { patience: 48 }).replan ?? '', /a touch first/);
  const harvest = localCandidates(obs, st).candidates.find(x => x.kind === 'harvest');
  assert.ok(harvest && !harvest.held, JSON.stringify(harvest));
});

// finish-428, Q-L428-1 (a) (r0ze 2026-12-02 omakase; live-428 §2: main and #428 alike, [WideClaim, Harvest] waited 49 turns
// for the settler cost, was stopped by the 48-turn patience and made again — one Harvest and one Train in 92 turns). A
// WideClaim is a plan step only when production covers its settler cost within the plan's window (10 turns, the rule
// item ㉒ applies to every Build); a longer save is the brain's own (its save holds), and no plan is made meanwhile.
test('Q-L428-1 (a): the settler cost within the plan\'s window → the claim is the plan\'s step; beyond it → no plan, the brain saves', async () => {
  const { makePlan } = await import('../resident/local/plan.mjs');
  const { GOALS } = await import('../resident/goals.mjs');
  const st = mem(), terr = await viewOf(world({ mine: { '-65,-64': [5] } }));
  const need = settlerCost(1);
  // (5 turns of production short of the cost: inside the window)
  const near = need.map((n, r) => Math.max(0, Math.ceil(n - (PROD[r] * 5) / 6)));
  const steps = wideSteps(obsOf(village({ stores: near }), terr), st);
  assert.equal(steps[0]?.name, 'WideClaim', JSON.stringify(steps.save ?? steps)); assert.equal(steps.save, undefined);
  // (half the cost: ~dozens of turns away, inside the brain's 240-turn save, outside the plan's window)
  const far = need.map(n => Math.floor(n / 2));
  const obs = obsOf(village({ stores: far }), terr);
  const w = wideSteps(obs, st);
  assert.equal(w.length, 0); assert.equal(w.save.name, 'WideClaim'); assert.ok(w.save.turns > PLAN_LIMITS.affordWithinBells, JSON.stringify(w.save));
  const made = makePlan(obs, GOALS['village-first'], { mem: st });
  assert.deepEqual(made.steps, []); assert.equal(made.left[0].name, 'WideClaim'); assert.match(made.left[0].why, /my brain saves meanwhile/);
  // the brain: the claim is a candidate held for the save, and what would spend the settler cost is held too (saveHold)
  const c = localCandidates(obs, st).candidates;
  assert.match((c.find(x => x.kind === 'wideclaim')?.held ?? []).join(' '), /saving for the settler cost/);
  for (const x of c.filter(y => y.kind === 'build' || y.kind === 'train')) if (!x.held) assert.fail(`${x.id} would spend the save: ${JSON.stringify(x)}`);
  // before (ablation): the same save led a plan that waited it out
  assert.equal(wideSteps(obs, st, { limits: { ...PLAN_LIMITS, claimInWindow: false } })[0]?.name, 'WideClaim');
});
