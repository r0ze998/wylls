// (Q4 a, r0ze 2026-12-07 18:55; inbox/2026-12-07-1516-q4-sheet.md ★(a)) ⑬ local resident's OWN caravans as workstream
// 04 plan steps, in a local --coexist world only (resident/local/caravan.mjs, plan.mjs, executor.mjs, runner.mjs;
// workstreams/04-execution src/plans.rs `lane: "coexist"`). KEY-FREE: the send port is a fake handing back made-up
// signatures; the world is a fixture village, its storehouse and the S1 caravan feed. The store is the REAL runexec
// binary on a temp SQLite file (skipped when it is not built: `cd workstreams/04-execution && cargo build --release
// --locked --bin runexec`, or WS04_RUNEXEC=<path>). The orders made are checked against the page's builder
// (flocalplay-rights.mjs rightsIntentOf) and the relay's own rebuild (gateway local-play-act.mjs localActIntent).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makePlan, checkStep, planSpec, PLAN_LIMITS } from '../resident/local/plan.mjs';
import { CARAVAN_LIMITS, CARAVAN_ORDERS, NEW_VAULT_GEN, placeData, tagOfCitizen, coexistWorld, ownCaravans, createCaravanEyes, surplusCargo, caravanSteps, checkCaravanStep, noteCaravan, noteCaravanFeed, landOfProvince, vaultSiteProblem, vaultSitesOf, vaultTile, takenTiles, nearCap } from '../resident/local/caravan.mjs';
import { siteProblem } from '../../../permutation-server/web/frontier/screens/s1.mjs';
import { MAX_VAULTS, VAULT_COST } from '../../../permutation-server/web/frontier/fcaravan.mjs';
import { tileHex, hexDistance } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { createPlanExecutor } from '../resident/local/executor.mjs';
import { localStep } from '../resident/local/runner.mjs';
import { freshState } from '../resident/local/journal.mjs';
import { createPlansClient } from '../../04-execution/clients/plans.mjs';
import { GOALS } from '../resident/goals.mjs';
import { settled, storesAt } from '../resident/local/brain.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';
import { rightsIntentOf } from '../../../permutation-server/web/frontier/flocalplay-rights.mjs';
import { COEXIST_LANE, PLAIN_LANE } from '../../../permutation-server/web/frontier/flocalplay-lane.mjs';
import { localLaneFor, COEXIST_LOCAL_LANE, LOCAL_LANE } from '../../../permutation-server/web/frontier/flocalplay-act.mjs';
import { seasonAddresses } from '../../../permutation-server/web/frontier/faddr.mjs';
import { issuerTagOf } from '../../../permutation-server/web/frontier/flocalplay-rights.mjs';
import { encode } from '../../../permutation-server/web/sdk/base58.mjs';
import { localActIntent } from '../../../permutation-gateway/src/frontier/local-play-act.mjs';
import { BELL_SECS } from '../../../permutation-gateway/src/frontier/local-play-operator-policy.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const BIN = process.env.WS04_RUNEXEC ?? path.resolve(here, '../../04-execution/target/release/runexec');
const skip = existsSync(BIN) ? false : `runexec is not built (${BIN})`;

const OWNER = encode(new Uint8Array(32).fill(7));
const PROGRAM = encode(new Uint8Array(32).fill(9));
const SEASON = '11';
const TAG = issuerTagOf(seasonAddresses(PROGRAM, SEASON).of('Citizen', { wallet: OWNER }));
const OTHER_TAG = '12345';
const GEN0 = 1_800_000_000;
const ALL = ((1n << 61n) - 1n).toString();
const LAND = { p: 2, q: 0, passable: ALL, rough: '0', road: '0' };
/** My province's record (the herald's decoded Province, the fields a storehouse's tile depends on): my village on site
 *  tile 7, two other sites on 1 and 2, the keep on 6, a standing camp on 8, tile 13 impassable — every tile next to my
 *  village but 14 is closed; 14 carries another's storehouse in the tests that need it. */
const PROVREC = { p: 2, q: 0, layoutVersion: 2, passableMask: (((1n << 61n) - 1n) & ~(1n << 13n)).toString(), siteCount: 3, sites: [7, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  keep: { tile: 6, holder: 3, troops: 0, flags: 0 }, camp: { state: 1, tile: 8 } };
const VAULT_SITES = vaultSitesOf(PROVREC);
const PROD = [40, 30, 20, 15, 10, 15, 5, 0];
const CAP = 9000;

function village({ stores = [5000, 8500, 5000, 5000, 5000, 5000, 0, 0], reserve = 0, nowSecs }) {
  return { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: nowSecs,
    stores: stores.map((v, i) => ({ value: BigInt(v * 1000), rate: BigInt(PROD[i] * 1000), cap: BigInt(CAP * 1000), t0: BigInt(nowSecs), frac: 0n })),
    production: PROD.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [reserve, 0, 0, 0, 0, 0, 0, 0], transit: [] };
}
const vault = (stores = [0, 0, 0, 0, 0, 0, 0, 0]) => ({ p: 2, q: 0, tile: 9, gen: 0, stores, cap: 5000 });
function obsOf({ bell = 10, stores, caravan = {}, coexist = true, raw = null } = {}) {
  const nowSecs = GEN0 + bell * BELL_SECS + 1;
  const r = raw ?? village({ stores, nowSecs });
  return { bell, nowSecs, genesisTs: GEN0, seasonId: SEASON, programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7, gen: 0 },
    province: { resolvedNext: bell - 1, land: LAND, vaultSites: VAULT_SITES }, settled: settled(r, nowSecs), stores: storesAt(r, nowSecs, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })),
    ...(coexist ? { coexist: true, caravan: { tag: TAG, seq: 0, vaultsHeld: 1, vaults: [vault()], moving: [], taken: [9], read: 'ok', ...caravan } } : {}) };
}
const mem = () => ({ ...freshState({ wallet: OWNER, goal: 'village-first', nation: 3 }) });
const memStore = st => ({ state: st, saves: [], save() { this.saves.push(JSON.parse(JSON.stringify(this.state))); } });
const fakeSig = n => `SIG${n}Z`.padEnd(88, 'x');
/** The intent as the page builds it and as the relay rebuilds it (a coexist relay; a plain one refuses it). */
function bothSides(order) {
  const page = rightsIntentOf(order.name, order.v, order.fields);
  const wire = JSON.parse(JSON.stringify(page));
  const relay = localActIntent(wire, { wallet: OWNER, coexist: true });
  assert.deepEqual(JSON.parse(JSON.stringify(relay)), wire, 'the relay rebuilds the same intent');
  assert.throws(() => localActIntent(wire, { wallet: OWNER, coexist: false }), e => e.code === 'LocalActNotAllowed', 'a plain relay refuses it');
  return wire;
}

test('C1 a coexist world is told by the Season\'s ruleset hash only, as the page chooses its lane (flocalplay-act localLaneFor)', () => {
  assert.equal(coexistWorld(COEXIST_LANE.rulesetHash), true);
  assert.equal(coexistWorld(PLAIN_LANE.rulesetHash), false);
  assert.equal(coexistWorld(undefined), false);
  assert.equal(coexistWorld('00'.repeat(32)), false);
  // (the resident's send path, agent.mjs sendOrder, takes the same lane: the coexist transport only there)
  assert.equal(localLaneFor(COEXIST_LANE.rulesetHash), COEXIST_LOCAL_LANE);
  assert.equal(localLaneFor(PLAIN_LANE.rulesetHash), LOCAL_LANE);
  assert.ok(COEXIST_LOCAL_LANE.names.includes('SendCaravan') && !LOCAL_LANE.names.includes('SendCaravan'));
});

test('C2 FOG: of the public S1 feed only my own storehouses and caravans are kept; the eyes read it once a turn, every round while a caravan of mine is on the road', async () => {
  const feed = { v: 1,
    vaults: [{ p: 2, q: 0, tile: 9, ownerTag: TAG, faction: 3, gen: 0, stores: [0, 1, 2, 3, 4, 5, 6, 7], cap: 5000 }, { p: 2, q: 0, tile: 11, ownerTag: OTHER_TAG, faction: 1, gen: 0, stores: [9, 9, 9, 9, 9, 9, 9, 9], cap: 5000 }],
    moving: [{ ownerTag: OTHER_TAG, seq: 0, raided: false, dst: { kind: 2, p: 2, q: 0, at: 11, gen: 0, tile: 11 }, arriveTs: 1, provinces: [{ p: 2, q: 0 }], cargo: [1, 0, 0, 0, 0, 0, 0, 0] }] };
  const own = ownCaravans(feed, TAG);
  assert.deepEqual(own.vaults.map(v => v.tile), [9]);
  assert.deepEqual(own.moving, []);
  let reads = 0, answer = { ok: true, caravans: feed };
  const eyes = createCaravanEyes({ herald: { caravans: async () => { reads++; return answer; } }, identity: { programId: PROGRAM }, wallet: OWNER });
  const o = obsOf();
  const a = await eyes.look(o, { caravans: 2, vaults: 1 });
  assert.equal(a.tag, TAG); assert.equal(a.seq, 2); assert.equal(a.read, 'ok'); assert.equal(a.vaults.length, 1);
  // (Q-I4C-1 a: of another's storehouse only its tile in my village's province — no owner, no stores)
  assert.deepEqual(a.taken, [9, 11]); assert.equal(a.vaultsHeld, 1);
  assert.deepEqual(takenTiles(feed, { p: 3, q: 0 }), []); assert.deepEqual(takenTiles(feed, null), []);
  await eyes.look(o, { caravans: 2 });
  assert.equal(reads, 1, 'once a turn');
  answer = { ok: true, caravans: { ...feed, moving: [{ ...feed.moving[0], ownerTag: TAG, seq: 2 }] } };
  await eyes.look({ ...o, bell: 11 }, { caravans: 3 });
  await eyes.look({ ...o, bell: 11 }, { caravans: 3 });
  assert.equal(reads, 3, 'every round while a caravan of mine is on the road');
  answer = { ok: false, code: 'NotFound' };
  const m = await eyes.look({ ...o, bell: 12 }, null);
  assert.equal(m.read, 'missing'); assert.equal(m.seq, null); assert.deepEqual(m.vaults, []);
});

test('C3 what is hauled: only what is at 90 % of the store cap or more, down to half the cap, in hundreds, as far as the storehouse has room', () => {
  const o = obsOf({ stores: [5000, 8500, 8200, 100, 5000, 9000, 0, 0] });
  assert.deepEqual(surplusCargo(o, vault()), [0, 4000, 3700, 0, 0, 4500, 0, 0]);
  assert.deepEqual(surplusCargo(o, vault([0, 4500, 0, 0, 0, 4990, 0, 0])), [0, 500, 3700, 0, 0, 0, 0, 0], 'the room of each resource');
  assert.deepEqual(surplusCargo(obsOf(), { ...vault(), stores: null }), Array(8).fill(0), 'unread storehouse stores: nothing');
  assert.equal(CARAVAN_LIMITS.vaultCap, 5000);
});

test('C4 the caravan steps: none outside a coexist world or without a storehouse of mine; send then deliver with a planned road; a caravan of mine on the road is delivered first', () => {
  assert.match(caravanSteps(obsOf({ coexist: false }), mem()).why, /not a coexist world/);
  // (Q-I4C-1 a: no storehouse of mine in my village's province → the plan builds one first; C11)
  assert.equal(caravanSteps(obsOf({ caravan: { vaults: [], taken: [] } }), mem())[0].name, 'BuildVault');
  assert.equal(caravanSteps(obsOf({ caravan: { vaults: [{ ...vault(), p: 5 }], taken: [] } }), mem())[0].name, 'BuildVault');
  assert.match(caravanSteps(obsOf({ stores: [5000, 5000, 5000, 5000, 5000, 5000, 0, 0] }), mem()).why, /near its store cap/);
  const [send, settle] = caravanSteps(obsOf(), mem());
  assert.equal(send.name, 'SendCaravan');
  assert.deepEqual(send.fields.src, { kind: 'holding', p: 2, q: 0, site: 3, gen: 0 });
  assert.deepEqual(send.fields.dst, { kind: 'vault', p: 2, q: 0, tile: 9, gen: 0 });
  assert.deepEqual(send.fields.cargo, [0, 4000, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(send.fields.provinces, [{ p: 2, q: 0 }]);
  assert.ok(send.fields.steps >= 1 && send.fields.path.length === 12);
  assert.deepEqual(send.expect, { seq: 0 });
  assert.deepEqual(settle, { name: 'SettleCaravan', fields: { seq: 0, dst: send.fields.dst, provinces: [{ p: 2, q: 0 }] }, expect: {}, note: settle.note });
  // a caravan of mine on the road (a plan stopped meanwhile): its delivery leads, no new send
  const moving = [{ seq: 4, raided: false, dst: { kind: 2, p: 2, q: 0, at: 9, gen: 0 }, arriveTs: GEN0, provinces: [{ p: 2, q: 0 }], cargo: [] }];
  const owed = caravanSteps(obsOf({ caravan: { seq: 5, moving } }), mem());
  assert.deepEqual(owed.map(s => s.name), ['SettleCaravan']);
  assert.deepEqual(owed[0].fields, { seq: 4, dst: { kind: 'vault', p: 2, q: 0, tile: 9, gen: 0 }, provinces: [{ p: 2, q: 0 }] });
  // …unless I delivered it already (the feed trails the chain), or it was raided
  const m = mem(); noteCaravan(m, { kind: 'caravan', order: { name: 'SettleCaravan' }, meta: { seq: 4 } }, 'landed', { bell: 9 });
  assert.equal(caravanSteps(obsOf({ caravan: { seq: 5, moving } }), m)[0].name, 'SendCaravan');
  assert.equal(caravanSteps(obsOf({ caravan: { seq: 5, moving: [{ ...moving[0], raided: true }] } }), mem())[0].name, 'SendCaravan');
  // a refused send or delivery, still held by the failure memory, is no plan step meanwhile
  const h = mem(); h.failures = { SendCaravan: { count: 1, until: 20 } };
  assert.match(caravanSteps(obsOf(), h).why, /refused: held/);
  assert.equal(caravanSteps(obsOf({ bell: 21 }), h)[0].name, 'SendCaravan');
  const hs = mem(); hs.failures = { SettleCaravan: { count: 1, until: 20 } };
  assert.match(caravanSteps(obsOf({ caravan: { seq: 5, moving } }), hs).why, /delivery was refused/);
  // a send of mine landed that the feed does not show yet: no second caravan meanwhile
  const s = mem(); noteCaravan(s, { kind: 'caravan', order: { name: 'SendCaravan' }, meta: { seq: 0 } }, 'landed', { bell: 9 });
  assert.match(caravanSteps(obsOf({ caravan: { seq: 0 } }), s).why, /not in the feed yet/);
});

test('C5 a step is checked as the page checks a person\'s caravan: the send and the delivery are the page\'s own intents, rebuilt byte for byte by a coexist relay and refused by a plain one', () => {
  const o = obsOf();
  const [send, settle] = caravanSteps(o, mem()).map((s, idx) => ({ ...s, idx }));
  const g = checkStep(send, o, mem());
  assert.equal(g.go.kind, 'caravan'); assert.equal(g.go.order.name, 'SendCaravan');
  const wire = bothSides(g.go.order);
  assert.equal(wire.fields.fee, '50000'); assert.equal(wire.fields.dst_kind, 2); assert.equal(wire.fields.dst_at, 9); assert.equal(wire.subject.seq, 0);
  // changed world → replan; not read → wait
  assert.match(checkStep(send, obsOf({ caravan: { seq: 1 } }), mem()).replan, /next caravan is number 1/);
  assert.match(checkStep(send, obsOf({ stores: [5000, 3000, 5000, 5000, 5000, 5000, 0, 0] }), mem()).replan, /no longer in my village/);
  assert.match(checkStep(send, obsOf({ caravan: { vaults: [] } }), mem()).replan, /storehouse is gone/);
  assert.match(checkStep(send, obsOf({ caravan: { vaults: [], read: 'failed' } }), mem()).wait, /not read/);
  assert.match(checkStep(send, obsOf({ caravan: { vaults: [vault([0, 4000, 0, 0, 0, 0, 0, 0])] } }), mem()).replan, /no room/);
  assert.match(checkStep(send, obsOf({ coexist: false }), mem()).replan, /not a coexist world/);
  // the delivery: not in the feed yet just after the send → wait; on the road → wait; arrived but not resolved → wait
  const sent = mem(); noteCaravan(sent, g.go, 'landed', { bell: 10 });
  assert.match(checkStep(settle, obsOf({ bell: 11, caravan: { seq: 1 } }), sent).wait, /not in the feed yet/);
  assert.match(checkStep(settle, obsOf({ bell: 30, caravan: { seq: 1 } }), sent).replan, /not on the road/);
  // (the send's answer was not known — no memory of it — but my Citizen counted it: wait for the feed; not counted: replan)
  assert.match(checkStep(settle, obsOf({ bell: 30, caravan: { seq: 1 } }), mem()).wait, /was sent/);
  assert.match(checkStep(settle, obsOf({ bell: 30, caravan: { seq: 0 } }), mem()).replan, /not on the road/);
  const road = arriveBell => [{ seq: 0, raided: false, dst: { kind: 2, p: 2, q: 0, at: 9, gen: 0 }, arriveTs: GEN0 + arriveBell * BELL_SECS + 5, provinces: [{ p: 2, q: 0 }], cargo: [0, 4000, 0, 0, 0, 0, 0, 0] }];
  assert.match(checkStep(settle, obsOf({ bell: 11, caravan: { seq: 1, moving: road(13) } }), sent).wait, /on the road/);
  const arrived = obsOf({ bell: 13, caravan: { seq: 1, moving: road(12) } });
  assert.match(checkStep(settle, { ...arrived, province: { ...arrived.province, resolvedNext: 12 } }, sent).wait, /not resolved past its arrival/);
  const d = checkStep(settle, { ...arrived, province: { ...arrived.province, resolvedNext: 13 } }, sent);
  assert.equal(d.go.order.name, 'SettleCaravan');
  assert.deepEqual(bothSides(d.go.order), { name: 'SettleCaravan', subject: { seq: 0, dst: { kind: 'vault', p: 2, q: 0, tile: 9, gen: 0 }, provinces: [{ p: 2, q: 0 }] }, fields: {} });
  assert.match(checkStep(settle, obsOf({ bell: 13, caravan: { seq: 1, moving: road(12).map(c => ({ ...c, raided: true })) } }), sent).replan, /raided/);
  noteCaravan(sent, d.go, 'landed', { bell: 14 });
  assert.match(checkStep(settle, arrived, sent).replan, /delivered already/);
});

test('C6 a coexist plan: the send first, the delivery after the village\'s next two steps; its spec says lane coexist; a plain world\'s plan never holds a caravan', () => {
  const m = mem();
  const { steps } = makePlan(obsOf(), GOALS['village-first'], { mem: m });
  assert.equal(steps[0].name, 'SendCaravan');
  assert.equal(steps[3].name, 'SettleCaravan');
  assert.equal(steps.filter(s => /Caravan/.test(s.name)).length, 2);
  assert.equal(planSpec({ planId: 'x', owner: 'o', world: 'w', goal: 'g', steps, coexist: true }).lane, 'coexist');
  assert.equal(planSpec({ planId: 'x', owner: 'o', world: 'w', goal: 'g', steps }).lane, undefined);
  const plain = makePlan(obsOf({ coexist: false }), GOALS['village-first'], { mem: m });
  assert.ok(!plain.steps.some(s => /Caravan/.test(s.name)));
  // an arrived caravan of mine is delivered first
  const moving = [{ seq: 0, raided: false, dst: { kind: 2, p: 2, q: 0, at: 9, gen: 0 }, arriveTs: GEN0 + 5 * BELL_SECS, provinces: [{ p: 2, q: 0 }], cargo: [] }];
  assert.equal(makePlan(obsOf({ caravan: { seq: 1, moving } }), GOALS['village-first'], { mem: m }).steps[0].name, 'SettleCaravan');
  // nothing else affordable: the caravan alone is still a plan
  const poor = obsOf({ stores: [0, 8500, 0, 0, 0, 0, 0, 0] });
  const p = makePlan(poor, GOALS['village-first'], { mem: m });
  assert.ok(p.steps.some(s => s.name === 'SendCaravan'), JSON.stringify(p.steps.map(s => s.name)));
});

const tmp = () => { const d = mkdtempSync(path.join(os.tmpdir(), 'ws13-caravan-')); return { d, db: path.join(d, 'plans.sqlite'), done: () => rmSync(d, { recursive: true, force: true }) }; };

/** A coexist world: the village, its storehouse and the S1 feed; a landed send leaves the village and goes on the road,
 *  a landed delivery puts the load into the storehouse and takes the caravan off the road. */
function world() {
  const w = { bell: 10, stores: [5000, 8500, 5000, 5000, 5000, 5000, 0, 0], reserve: 0, seq: 0, vault: vault(), moving: [], landed: [], intents: [] };
  w.observe = async () => {
    const nowSecs = GEN0 + w.bell * BELL_SECS + 1;
    return obsOf({ bell: w.bell, raw: village({ stores: w.stores, reserve: w.reserve, nowSecs }), caravan: { seq: w.seq, vaults: [w.vault], moving: w.moving.map(c => ({ ...c })) } });
  };
  w.apply = order => {
    w.landed.push({ bell: w.bell, name: order.name, fields: order.fields });
    if (order.name === 'SendCaravan') {
      w.intents.push(bothSides(order));
      w.stores = w.stores.map((v, r) => v - (order.fields.cargo[r] ?? 0));
      w.moving.push({ seq: order.fields.seq, raided: false, dst: { kind: 2, p: 2, q: 0, at: order.fields.dst_at, gen: 0 }, arriveTs: GEN0 + (w.bell + 2) * BELL_SECS, provinces: order.v.provinces, cargo: [...order.fields.cargo] });
      w.seq += 1;
    }
    if (order.name === 'SettleCaravan') {
      w.intents.push(bothSides(order));
      const c = w.moving.find(x => x.seq === order.v.seq);
      w.vault = { ...w.vault, stores: w.vault.stores.map((v, r) => v + (c.cargo[r] ?? 0)) };
      w.moving = w.moving.filter(x => x !== c);
    }
    if (order.name === 'Train') w.reserve += order.fields.n;
    if (order.name === 'Muster') w.reserve -= order.fields.troops;
  };
  return w;
}

test('C7 the whole haul in workstream 04\'s store: send, two village steps while it travels, delivery on arrival — one action a turn, each signature saved before its one submit, nothing sent twice', { skip }, async () => {
  const t = tmp(); const clock = { t: 1_000_000 };
  try {
    const logs = [];
    const plans = createPlansClient({ bin: BIN, db: t.db, nowMs: () => clock.t });
    const plan = createPlanExecutor({ plans, owner: OWNER, holder: 'h1', goal: GOALS['village-first'], goalName: 'village-first', limits: { ...PLAN_LIMITS, steps: 4 }, leaseMs: 20_000, log: (s, f) => logs.push({ s, ...f }), nowMs: () => clock.t });
    const st = mem(); const store = memStore(st); const w = world();
    let n = 0; const saved = [], submitted = [];
    const send = async (order, { onSigned }) => { const sig = fakeSig(++n); await onSigned(sig); saved.push(sig); submitted.push(sig); w.apply(order); return { outcome: 'landed', signature: sig }; };
    for (let i = 0; i < 12 && !w.landed.some(x => x.name === 'SettleCaravan'); i++) {
      await localStep({ store, observe: w.observe, send, follow: async () => 'landed', bellNow: async () => w.bell, plan, nowMs: () => clock.t });
      await localStep({ store, observe: w.observe, send, follow: async () => 'landed', bellNow: async () => w.bell, plan, nowMs: () => clock.t });   // a second look in the same turn
      w.bell += 1; clock.t += 10_000;
    }
    const names = w.landed.map(x => x.name);
    assert.equal(names[0], 'SendCaravan', names.join(','));
    assert.ok(names.includes('SettleCaravan'), names.join(','));
    assert.equal(names.filter(x => x === 'SendCaravan').length, 1, 'sent once');
    assert.equal(names.filter(x => x === 'SettleCaravan').length, 1, 'delivered once');
    const sendAt = names.indexOf('SendCaravan'), settleAt = names.indexOf('SettleCaravan');
    assert.ok(settleAt - sendAt >= 3, `the village's own steps went while it travelled: ${names.join(',')}`);
    assert.equal(new Set(w.landed.map(x => x.bell)).size, w.landed.length, 'one action per turn');
    assert.deepEqual(saved, submitted);
    assert.deepEqual(w.vault.stores.slice(0, 2), [0, 4000], 'the load is in my storehouse');
    assert.equal(w.stores[1], 4500);
    const cur = await plans.current({ owner: OWNER, world: `${SEASON}:${GEN0}` });
    const p = cur.active ?? cur.latest;
    const spec = await plans.view({ plan: p.planId });
    assert.ok(spec.steps.some(s => s.name === 'SettleCaravan' && s.state === 'landed'));
    assert.ok(logs.some(l => l.what === 'made' && l.steps.includes('SendCaravan')));
    assert.equal(st.caravans.settled[0], w.landed[settleAt].bell);
  } finally { t.done(); }
});

test('C8 the store keeps a caravan step only in a coexist spec: the executor\'s spec carries the lane, a plain spec is refused by name', { skip }, async () => {
  const t = tmp();
  try {
    const plans = createPlansClient({ bin: BIN, db: t.db, nowMs: () => 1 });
    const steps = caravanSteps(obsOf(), mem());
    await assert.rejects(plans.accept(planSpec({ planId: 'p', owner: OWNER, world: 'w', goal: 'g', steps })), e => e.code === 'NotLocalOrder' && /--coexist/.test(e.message));
    // (Q-I4C-1 a) the storehouse too: only in a coexist spec
    const vsteps = caravanSteps(bare(), mem());
    await assert.rejects(plans.accept(planSpec({ planId: 'pv', owner: OWNER, world: 'w2', goal: 'g', steps: vsteps })), e => e.code === 'NotLocalOrder' && /--coexist/.test(e.message));
    const vv = await plans.accept(planSpec({ planId: 'cv', owner: OWNER, world: 'w2', goal: 'g', steps: vsteps, coexist: true }));
    assert.deepEqual(vv.steps.map(s => s.name), ['BuildVault', 'SendCaravan', 'SettleCaravan']);
    assert.deepEqual(vv.steps[0].fields, vsteps[0].fields);
    const v = await plans.accept(planSpec({ planId: 'c', owner: OWNER, world: 'w', goal: 'g', steps, coexist: true }));
    assert.deepEqual(v.steps.map(s => s.name), ['SendCaravan', 'SettleCaravan']);
    assert.deepEqual(v.steps[0].fields, steps[0].fields);
  } finally { t.done(); }
});

test('C9 the land of my province is the page\'s landOfProvince (the road\'s masks); the copies kept key-free are the page\'s own facts', async () => {
  const fplay = await import('../../../permutation-server/web/frontier/fplay.mjs');
  for (const pl of [{ kind: 'vault', p: -3, q: 2, tile: 40, gen: 7 }, { kind: 'holding', p: 1, q: -1, site: 11, gen: 0 }, { kind: 'holding', p: 0, q: 0, site: 2 }]) assert.deepEqual(placeData(pl), fplay.placeData(pl));
  assert.equal(tagOfCitizen(seasonAddresses(PROGRAM, SEASON).of('Citizen', { wallet: OWNER })), TAG);
  const policy = await import('../../../permutation-gateway/src/frontier/local-play-operator-policy.mjs');
  assert.equal(policy.BELL_SECS, 600, 'caravan.mjs keeps a copy of BELL_SECS 600'); assert.equal(policy.bellOf(GEN0, GEN0 + 3 * 600 + 5), 3);
  assert.deepEqual(landOfProvince({ p: 1, q: 2, passableMask: '7', roughMask: '1', roadMask: '0' }), { p: 1, q: 2, passable: '7', rough: '1', road: '0' });
});

test('C10 a send whose answer was not known is remembered when the journal sees it landing: the delivery waits for the feed, no second caravan is planned', { skip }, async () => {
  const t = tmp(); const clock = { t: 2_000_000 };
  try {
    const plans = createPlansClient({ bin: BIN, db: t.db, nowMs: () => clock.t });
    const plan = createPlanExecutor({ plans, owner: OWNER, holder: 'h1', goal: GOALS['village-first'], goalName: 'village-first', limits: { ...PLAN_LIMITS, steps: 4 }, leaseMs: 20_000, log: () => {}, nowMs: () => clock.t });
    const st = mem(); const store = memStore(st); const w = world();
    let followed = 'pending', sends = 0;
    // the send is signed, submitted and lands, but the answer is lost: unknown
    const send = async (order, { onSigned }) => { sends++; await onSigned(fakeSig(sends)); w.apply(order); return { outcome: 'unknown', signature: fakeSig(sends) }; };
    await localStep({ store, observe: w.observe, send, follow: async () => followed, bellNow: async () => w.bell, plan, nowMs: () => clock.t });
    assert.equal(sends, 1); assert.equal(st.caravans, undefined, 'not remembered while unknown');
    w.bell += 1; clock.t += 10_000; followed = 'landed';
    w.moving = [];   // the herald does not show it yet
    await localStep({ store, observe: w.observe, send: async () => { throw new Error('nothing may be sent before the reconcile'); }, follow: async () => followed, bellNow: async () => w.bell, plan, nowMs: () => clock.t }).catch(() => null);
    assert.deepEqual(st.caravans?.sent, { seq: 0, bell: 11 }, 'remembered by the reconcile');
    assert.match(caravanSteps(await w.observe(), st).why ?? '', /not in the feed yet/);
  } finally { t.done(); }
});

// ---- Q-I4C-1 a (fix-568): the resident builds its OWN storehouse (BuildVault) when it has none in its village's province

/** No storehouse of mine yet; another's on tile 14 (next to my village). */
const bare = (o = {}) => obsOf({ ...o, caravan: { vaults: [], taken: [14], ...(o.caravan ?? {}) } });

test('C11 the storehouse\'s tile: the page\'s own site rule (siteProblem), the free tile nearest my village with a road, never another\'s', () => {
  // the page's rule, tile by tile, on the fixture and on edge records
  for (const rec of [PROVREC, { ...PROVREC, layoutVersion: 1 }, { ...PROVREC, camp: { state: 0, tile: 8 } }, { ...PROVREC, keep: { tile: 255 } }, null]) {
    for (let i = -1; i <= 61; i++) assert.equal(vaultSiteProblem(rec, i), siteProblem(rec, i), `tile ${i} of ${JSON.stringify(rec?.keep)}`);
  }
  assert.ok(!VAULT_SITES.some(t => [1, 2, 6, 7, 8, 13].includes(t)));
  // every tile next to my village is closed (sites, keep, camp, impassable, another's storehouse on 14): the nearest
  // free tile two steps away, the lowest number among equals — 0
  const pick = vaultTile(bare());
  const dist = t => { const a = tileHex(2, 0, 7), b = tileHex(2, 0, t); return hexDistance(a.q, a.r, b.q, b.r); };
  const best = VAULT_SITES.filter(t => t !== 14).sort((a, b) => dist(a) - dist(b) || a - b)[0];
  assert.equal(pick.tile, best); assert.equal(pick.tile, 0); assert.equal(dist(0), 2);
  assert.ok(pick.road.dirs.length >= 2);
  // not another's: with 14 free it is 14 (distance 1)
  assert.equal(vaultTile(bare({ caravan: { taken: [] } })).tile, 14);
  // not read → none
  assert.equal(vaultTile({ ...bare(), province: { ...bare().province, vaultSites: undefined } }), null);
});

test('C12 the plan builds my storehouse only when a store is at 90 % of its cap, the village can pay 200 wood / 200 stone / 50 gold and I hold fewer than 3', () => {
  assert.deepEqual([...VAULT_COST], [0, 200, 200, 0, 0, 50, 0, 0]); assert.equal(MAX_VAULTS, 3);
  assert.deepEqual(CARAVAN_ORDERS, ['BuildVault', 'SendCaravan', 'SettleCaravan']);
  const steps = caravanSteps(bare(), mem());
  assert.deepEqual(steps.map(s => s.name), ['BuildVault', 'SendCaravan', 'SettleCaravan']);
  const [build, send, settle] = steps;
  assert.deepEqual(build.fields, { holding: { p: 2, q: 0, site: 3, gen: 0 }, at: { p: 2, q: 0, tile: 0 }, tile: 0 });
  // the send goes to the NEW storehouse (generation 1), with what the village still would lose once it has paid
  assert.deepEqual(send.fields.dst, { kind: 'vault', p: 2, q: 0, tile: 0, gen: NEW_VAULT_GEN });
  assert.deepEqual(send.fields.cargo, [0, 3800, 0, 0, 0, 0, 0, 0], 'wood 8500 − 200 for the storehouse, down to half the cap 4500, in hundreds');
  assert.deepEqual(settle.fields, { seq: 0, dst: send.fields.dst, provinces: [{ p: 2, q: 0 }] });
  // only near the cap
  assert.equal(nearCap(bare({ stores: [5000, 5000, 5000, 5000, 5000, 5000, 0, 0] })), false);
  assert.match(caravanSteps(bare({ stores: [5000, 5000, 5000, 5000, 5000, 5000, 0, 0] }), mem()).why, /nothing in my village near its store cap/);
  // the village pays: short → none
  assert.match(caravanSteps(bare({ stores: [5000, 8500, 100, 5000, 5000, 5000, 0, 0] }), mem()).why, /cannot pay a storehouse \(short Stone 100\)/);
  // three held already (elsewhere) → none; not read → none
  assert.match(caravanSteps(bare({ caravan: { vaultsHeld: 3 } }), mem()).why, /hold 3 already/);
  assert.match(caravanSteps(bare({ caravan: { vaultsHeld: null } }), mem()).why, /how many storehouses I hold is not read/);
  // no free tile a road reaches → none
  assert.match(caravanSteps({ ...bare(), province: { ...bare().province, vaultSites: [] } }, mem()).why, /no free tile/);
  // just at 90 %: the storehouse, but once paid nothing is at 90 % any more → the storehouse alone
  const edge = caravanSteps(bare({ stores: [5000, 8100, 5000, 5000, 5000, 5000, 0, 0] }), mem());
  assert.deepEqual(edge.map(s => s.name), ['BuildVault']);
  // a refused storehouse, while held, is no step; a landed one not in the feed yet: no second one
  const h = mem(); h.failures = { BuildVault: { count: 1, until: 20 } };
  assert.match(caravanSteps(bare(), h).why, /storehouse was refused: held/);
  const b = mem(); noteCaravan(b, { kind: 'caravan', order: { name: 'BuildVault' }, meta: { p: 2, q: 0, tile: 0 } }, 'landed', { bell: 9 });
  assert.deepEqual(b.caravans.built, { p: 2, q: 0, tile: 0, bell: 9 });
  assert.match(caravanSteps(bare(), b).why, /new storehouse is not in the feed yet/);
  // (F1, verify-pr568b: past the feed lag it is still no second storehouse while the feed has never shown it; C16)
  assert.match(caravanSteps(bare({ bell: 30 }), b).why, /still not in the feed/);
  // a storehouse of mine in the province: no BuildVault ever
  assert.ok(!caravanSteps(obsOf(), mem()).some(s => s.name === 'BuildVault'));
  // not a coexist world: nothing
  assert.match(caravanSteps(bare({ coexist: false }), mem()).why, /not a coexist world/);
});

test('C13 the storehouse step is the page\'s own BuildVault intent, rebuilt by a coexist relay and refused by a plain one; the send waits for the new storehouse to show', () => {
  const o = bare();
  const [build, send] = caravanSteps(o, mem()).map((s, idx) => ({ ...s, idx }));
  const g = checkStep(build, o, mem());
  assert.equal(g.go.kind, 'caravan'); assert.equal(g.go.id, 'caravan:vault:2,0,0');
  assert.deepEqual(bothSides(g.go.order), { name: 'BuildVault', subject: { holding: { p: 2, q: 0, site: 3 }, at: { p: 2, q: 0, tile: 0 } }, fields: { tile: 0 } });
  // changed world → replan
  assert.match(checkStep(build, bare({ caravan: { taken: [0] } }), mem()).replan, /tile 0 has a storehouse/);
  assert.match(checkStep(build, obsOf({ caravan: { vaults: [{ ...vault(), tile: 30 }] } }), mem()).replan, /storehouse in my village's province already/);
  assert.match(checkStep(build, bare({ caravan: { vaultsHeld: 3 } }), mem()).replan, /hold 3/);
  assert.match(checkStep(build, bare({ stores: [5000, 8500, 5000, 5000, 5000, 10, 0, 0] }), mem()).replan, /short Gold 40/);
  assert.match(checkStep(build, { ...o, province: { ...o.province, vaultSites: [3] } }, mem()).replan, /can take no storehouse/);
  assert.match(checkStep(build, { ...o, holding: { ...o.holding, gen: 2 } }, mem()).replan, /rebuilt/);
  assert.match(checkStep(build, bare({ caravan: { read: 'failed' } }), mem()).wait, /not read/);
  assert.match(checkStep(build, bare({ coexist: false }), mem()).replan, /not a coexist world/);
  // built: never asked again
  const b = mem(); noteCaravan(b, g.go, 'landed', { bell: 10 });
  assert.match(checkStep(build, o, b).replan, /built already/);
  // the send: the new storehouse not in the feed yet → wait (within the feed lag), then it is gone → replan
  assert.match(checkStep(send, bare({ bell: 12 }), b).wait, /new storehouse \(tile 0, built in turn 10\) is not in the feed yet/);
  assert.match(checkStep(send, bare({ bell: 30 }), b).replan, /storehouse is gone/);
  // it shows (generation 1, empty): the send is the page's own SendCaravan to it
  const shown = bare({ bell: 13, stores: [5000, 8300, 4800, 5000, 5000, 4950, 0, 0], caravan: { vaults: [{ p: 2, q: 0, tile: 0, gen: 1, stores: Array(8).fill(0), cap: 5000 }] } });
  const s = checkStep(send, shown, b);
  assert.equal(s.go.order.name, 'SendCaravan');
  const wire = bothSides(s.go.order);
  assert.equal(wire.fields.dst_at, 0); assert.equal(wire.fields.dst_gen, 1); assert.deepEqual(wire.fields.cargo, [0, 3800, 0, 0, 0, 0, 0, 0]);
});

test('C14 a coexist plan with no storehouse: BuildVault first, the village\'s next two steps, the send, two more, the delivery', () => {
  const { steps } = makePlan(bare(), GOALS['village-first'], { mem: mem() });
  const names = steps.map(s => s.name);
  assert.equal(names[0], 'BuildVault', names.join(','));
  assert.equal(names.indexOf('SendCaravan'), 1 + CARAVAN_LIMITS.buildLeadSteps, names.join(','));
  assert.equal(names.indexOf('SettleCaravan'), names.indexOf('SendCaravan') + 3, names.join(','));
  assert.equal(names.filter(n => CARAVAN_ORDERS.includes(n)).length, 3);
  assert.ok(steps.length <= PLAN_LIMITS.steps + 3);
  // a plain world's plan: never a storehouse
  assert.ok(!makePlan(bare({ coexist: false }), GOALS['village-first'], { mem: mem() }).steps.some(s => CARAVAN_ORDERS.includes(s.name)));
  // nothing else affordable: the storehouse (and its haul) alone is still a plan
  const p = makePlan(bare({ stores: [0, 8500, 300, 0, 0, 100, 0, 0] }), GOALS['village-first'], { mem: mem() });
  assert.equal(p.steps[0]?.name, 'BuildVault', JSON.stringify(p.steps.map(s => s.name)));
});

/** C7's world without a storehouse: a landed BuildVault pays the village and the storehouse shows in the feed a turn later. */
function bareWorld() {
  const w = world();
  w.vault = null; w.held = 1; w.builtAt = null;
  const look = w.observe;
  w.observe = async () => {
    const o = await look();
    const shown = w.vault && w.builtAt !== null && w.bell > w.builtAt;
    o.caravan.vaults = shown ? [w.vault] : [];
    o.caravan.vaultsHeld = w.held + (w.vault ? 1 : 0);
    o.caravan.taken = [14, ...(shown ? [w.vault.tile] : [])];
    return o;
  };
  const apply = w.apply;
  w.apply = order => {
    if (order.name === 'BuildVault') {
      w.intents.push(bothSides(order));
      w.landed.push({ bell: w.bell, name: order.name, fields: order.fields });
      w.stores = w.stores.map((v, r) => v - (VAULT_COST[r] ?? 0));
      w.vault = { p: 2, q: 0, tile: order.fields.tile, gen: 1, stores: Array(8).fill(0), cap: 5000 };
      w.builtAt = w.bell;
      return;
    }
    if (order.name === 'SendCaravan') {
      assert.ok(w.vault && w.bell > w.builtAt, 'the send goes only to a storehouse that exists');
      assert.equal(order.fields.dst_gen, w.vault.gen);
    }
    apply(order);
  };
  return w;
}

test('C15 the whole haul from no storehouse in workstream 04\'s store: BuildVault, village steps, the send, village steps, the delivery — one action a turn, nothing twice', { skip }, async () => {
  const t = tmp(); const clock = { t: 3_000_000 };
  try {
    const logs = [];
    const plans = createPlansClient({ bin: BIN, db: t.db, nowMs: () => clock.t });
    const plan = createPlanExecutor({ plans, owner: OWNER, holder: 'h1', goal: GOALS['village-first'], goalName: 'village-first', limits: { ...PLAN_LIMITS, steps: 4 }, leaseMs: 20_000, log: (s, f) => logs.push({ s, ...f }), nowMs: () => clock.t });
    const st = mem(); const store = memStore(st); const w = bareWorld();
    let n = 0; const saved = [], submitted = [];
    const send = async (order, { onSigned }) => { const sig = fakeSig(++n); await onSigned(sig); saved.push(sig); submitted.push(sig); w.apply(order); return { outcome: 'landed', signature: sig }; };
    for (let i = 0; i < 16 && !w.landed.some(x => x.name === 'SettleCaravan'); i++) {
      await localStep({ store, observe: w.observe, send, follow: async () => 'landed', bellNow: async () => w.bell, plan, nowMs: () => clock.t });
      await localStep({ store, observe: w.observe, send, follow: async () => 'landed', bellNow: async () => w.bell, plan, nowMs: () => clock.t });
      w.bell += 1; clock.t += 10_000;
    }
    const names = w.landed.map(x => x.name);
    assert.equal(names[0], 'BuildVault', names.join(','));
    for (const k of ['BuildVault', 'SendCaravan', 'SettleCaravan']) assert.equal(names.filter(x => x === k).length, 1, `${k} once: ${names.join(',')}`);
    assert.ok(names.indexOf('SendCaravan') - names.indexOf('BuildVault') >= 3, names.join(','));
    assert.ok(names.indexOf('SettleCaravan') - names.indexOf('SendCaravan') >= 3, names.join(','));
    assert.equal(new Set(w.landed.map(x => x.bell)).size, w.landed.length, 'one action per turn');
    assert.deepEqual(saved, submitted);
    assert.equal(w.vault.tile, 0);
    assert.deepEqual(w.vault.stores.slice(0, 2), [0, 3800], 'the load is in my new storehouse');
    const spec = await plans.view({ plan: (await plans.current({ owner: OWNER, world: `${SEASON}:${GEN0}` })).latest.planId });
    assert.ok(spec.steps.some(s => s.name === 'BuildVault' && s.state === 'landed'), JSON.stringify(spec.steps.map(s => [s.name, s.state])));
    assert.ok(logs.some(l => l.what === 'made' && l.steps.includes('BuildVault')));
  } finally { t.done(); }
});

test('C16 (F1) a landed storehouse the feed has not shown yet blocks a second one for as long as the feed lags; once shown and later lost, one may be built again', () => {
  const o = bare();
  const [build] = caravanSteps(o, mem()).map((s, idx) => ({ ...s, idx }));
  const g = checkStep(build, o, mem());
  const b = mem(); noteCaravan(b, g.go, 'landed', { bell: 10 });
  // within the feed lag and long past it (the herald still has not shown it): no BuildVault, no plan churn
  for (const bell of [13, 16, 17, 40, 200]) {
    const s = caravanSteps(bare({ bell }), b);
    assert.equal(s.length, 0, `turn ${bell}: ${JSON.stringify(s.map(x => x.name))}`);
    assert.match(s.why, bell - 10 <= CARAVAN_LIMITS.feedLagBells ? /not in the feed yet/ : /tile 0, built in turn 10\) is still not in the feed/);
    assert.match(checkStep(build, bare({ bell }), b).replan, /built already/);
  }
  // an unrelated feed (no storehouse of mine) marks nothing
  noteCaravanFeed(b, bare({ bell: 41 }));
  assert.equal(b.caravans.built.seen, undefined);
  // the feed shows it: seen, and the plan goes on to the send (not a second storehouse)
  const shown = bare({ bell: 42, caravan: { vaults: [{ p: 2, q: 0, tile: 0, gen: 1, stores: Array(8).fill(0), cap: 5000 }] } });
  noteCaravanFeed(b, shown);
  assert.equal(b.caravans.built.seen, 42);
  assert.ok(!caravanSteps(shown, b).some(s => s.name === 'BuildVault'));
  // later the storehouse is gone from the feed (lost): it no longer blocks a new one
  const again = caravanSteps(bare({ bell: 60 }), b);
  assert.equal(again[0]?.name, 'BuildVault', JSON.stringify(again.why ?? again.map(x => x.name)));
  assert.equal(checkStep({ ...again[0], idx: 0 }, bare({ bell: 60 }), b).go?.order.name, 'BuildVault');
});
