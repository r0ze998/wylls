// fix-fpk507-1 (owner Q-FPK507-1 (a), r0ze 2026-12-06 07:06): with navigation in effect at the paying (anchor) village the
// program charges 720 / 720 / 360 / 180 for the second village (citizen.rs settler_cost(holdings_n, h.research), the
// mask gated by the village's faction — holding.rs research_of), but the operator AI (coversSettlerCost) and the ⑬
// external resident (wide.mjs createWideEyes / claimCost) kept saving for 800 / 800 / 400 / 200. Both now read the
// anchor village's techs. They must never send a claim the chain refuses: a mask that does not count (another
// nation's, unread) gives the full price.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coversSettlerCost, anchorTechs } from '../src/frontier/local-play-operator-residents.mjs';
import { residentView } from '../src/frontier/local-play-operator-policy.mjs';
import { createWideEyes, claimCost, anchorTechs as externalTechs } from '../../workstreams/13-citizens/resident/local/wide.mjs';
import { settlerCost } from '../../permutation-server/web/frontier/flocalplay-wide.mjs';
import { TECHS, HOLDING_RESEARCH_OFFSET } from '../../permutation-server/web/frontier/flocalplay-research.mjs';

const bit = key => 1 << TECHS.find(t => t.key === key).id;
const NV = bit('navigation');
const FACTION = 2;
const NAV_COST = [720, 720, 360, 0, 0, 180, 0, 0];
const BASE_COST = [800, 800, 400, 0, 0, 200, 0, 0];
const SECS = 10;
const store = units => ({ value: BigInt(units * 1000), rate: 0n, cap: 9_000_000n, t0: BigInt(SECS), frac: 0n });
/** A decoded first home (the page decoder's fields) of `faction` with `units` in each store. */
const decodedHome = (units, faction = FACTION) => ({ p: -1, q: 2, site: 3, gen: 0, order: 1, faction, state: 2, flags: 0, tier: 0, walls: 0,
  lastOwnerAction: '0', reserve: Array(8).fill(0), transit: [], queue: [], stores: units.map(store), production: Array(8).fill(0n), upkeep: Array(8).fill(0n) });
/** Holding bytes carrying only the RSV_1258 research mask (techs, stamped for `nation`; null: never touched). */
function maskBytes(techs, nation) {
  const b = new Uint8Array(HOLDING_RESEARCH_OFFSET + 8);
  if (nation !== null) { const m = (techs & 0x0fff) | ((nation + 1) << 12); b[HOLDING_RESEARCH_OFFSET] = m & 0xff; b[HOLDING_RESEARCH_OFFSET + 1] = m >> 8; }
  return Buffer.from(b).toString('base64');
}
/** The operator's view through its own reduction (residentView), the decoder stubbed: the mask is read from the bytes. */
function operatorView(units, { techs = 0, nation = null, holdingFaction = FACTION } = {}) {
  const h = decodedHome(units, holdingFaction);
  const me = { v: 1, citizen: { bytes_b64: 'AA==' }, holdings: [{ bytes_b64: maskBytes(techs, nation) }] };
  return residentView(me, kind => (kind === 'Citizen' ? { faction: FACTION } : h));
}
/** What the operator's round computes for its claim gate (local-play-operator-residents.mjs residentTurn). */
const operatorCanClaim = (view, wideHeld = 0) => coversSettlerCost(view.holding.decoded, SECS, 1 + wideHeld, anchorTechs(view.holding, view.faction));
/** The program's charge for that claim (citizen.rs: settler_cost(holdings_n, research_of(holding))), independent of the code under test. */
const chainCharge = (holdingsN, navInEffect) => BASE_COST.map(b => Math.floor((navInEffect ? Math.floor(b * 9000 / 10000) : b) * (2 + (holdingsN - 1) ** 2) / 2));
const covers = (units, need) => need.every((n, i) => units[i] >= n);

test('the program\'s price with navigation is 720 / 720 / 360 / 180 for the second village, 1,080 … for the third', () => {
  assert.deepEqual(chainCharge(1, true), NAV_COST);
  assert.deepEqual(settlerCost(1, NV), NAV_COST);
  assert.deepEqual(settlerCost(2, NV), chainCharge(2, true));
  assert.deepEqual(settlerCost(2, NV), [1080, 1080, 540, 0, 0, 270, 0, 0]);
});

test('operator AI: navigation in effect → claims at 720 (not 800); without it waits for 800 as before', () => {
  const at720 = [720, 720, 360, 0, 0, 180, 0, 0], at719 = [719, 720, 360, 0, 0, 180, 0, 0];
  const nav = operatorView(at720, { techs: NV, nation: FACTION });
  assert.equal(anchorTechs(nav.holding, nav.faction), NV);
  assert.equal(operatorCanClaim(nav), true, 'with navigation 720 is the price');
  assert.equal(operatorCanClaim(operatorView(at719, { techs: NV, nation: FACTION })), false, 'one food short');
  for (const o of [{}, { techs: 0x0fff & ~NV, nation: FACTION }, { techs: NV, nation: FACTION + 1 }, { techs: NV, nation: FACTION, holdingFaction: FACTION + 1 }]) {
    const v = operatorView(at720, o);
    assert.equal(anchorTechs(v.holding, v.faction), o.techs === undefined || o.nation !== (o.holdingFaction ?? FACTION) ? 0 : o.techs, JSON.stringify(o));
    assert.equal(operatorCanClaim(v), false, `no navigation in effect: 720 is not enough (${JSON.stringify(o)})`);
    assert.equal(operatorCanClaim(operatorView(BASE_COST, o)), true, `800 … is (${JSON.stringify(o)})`);
  }
  // the third village (one wide village held): 1,080 … with navigation, 1,200 … without
  assert.equal(operatorCanClaim(operatorView([1080, 1080, 540, 0, 0, 270, 0, 0], { techs: NV, nation: FACTION }), 1), true);
  assert.equal(operatorCanClaim(operatorView([1080, 1080, 540, 0, 0, 270, 0, 0]), 1), false);
  // the default (a caller without techs) keeps the full price
  assert.equal(coversSettlerCost(nav.holding.decoded, SECS, 1), false);
  assert.equal(anchorTechs(null, FACTION), 0);
});

test('operator AI never claims what the chain refuses: for every mask and stock, canClaim ⇒ stores ≥ the program\'s charge', () => {
  const masks = [{}, { techs: NV, nation: FACTION }, { techs: NV, nation: FACTION + 1 }, { techs: NV, nation: FACTION, holdingFaction: 4 }, { techs: 0x0fff, nation: FACTION }];
  for (const o of masks) for (const held of [0, 1]) for (const food of [700, 719, 720, 799, 800, 1079, 1080, 1199, 1200]) {
    const units = [food, food, food, 0, 0, food, 0, 0];
    const navInEffect = !!o.techs && (o.techs & NV) !== 0 && o.nation === (o.holdingFaction ?? FACTION);
    const can = operatorCanClaim(operatorView(units, o), held);
    assert.equal(can, covers(units, chainCharge(1 + held, navInEffect)), `${JSON.stringify(o)} held ${held} food ${food}`);
  }
});

const ext = () => createWideEyes({ herald: 'http://127.0.0.1:1', identity: { address: 'W', programId: 'P', seasonAddress: 'S' }, wideTargets: [], read: async () => [],
  getJson: async () => { throw new Error('no'); }, deps: { planner: { decide: async () => ({ wait: 'lag', why: 'x' }) }, march: { plan: async () => ({ ok: false, why: 'x', hosts: 1 }), herald: null } } });
const extObs = (mask, units, bound = 0) => ({ bell: 50, joined: true, faction: FACTION, holding: { p: -1, q: 2, site: 3, ...(mask ? { researchMask: mask } : {}) },
  stores: units.map(value => ({ value })), wideInv: { villages: bound ? [{ p: '-65', q: '-65', site: 2, slot: 2 }] : [], bound } });

test('external resident: its wide eyes and claimCost ask 720 … with navigation, 800 … without', async () => {
  const at720 = [720, 720, 360, 0, 0, 180, 0, 0];
  const nav = extObs({ techs: NV, nation: FACTION }, at720);
  assert.equal(externalTechs(nav), NV);
  const wl = await ext().look(nav, {});
  assert.deepEqual(wl.need, NAV_COST);
  assert.equal(claimCost({ ...nav, wideLand: wl }).affordable, true);
  assert.equal(claimCost({ ...nav, stores: [719, 720, 360, 0, 0, 180, 0, 0].map(value => ({ value })), wideLand: wl }).affordable, false);
  assert.deepEqual(claimCost(nav).need, NAV_COST, 'the fallback (no wide eyes yet) prices the same');
  for (const mask of [null, { techs: 0x0fff & ~NV, nation: FACTION }, { techs: NV, nation: FACTION + 1 }, { techs: NV, nation: null }]) {
    const o = extObs(mask, at720);
    assert.equal(externalTechs(o) & NV, 0, JSON.stringify(mask));
    const w = await ext().look(o, {});
    assert.deepEqual(w.need, BASE_COST, JSON.stringify(mask));
    assert.equal(claimCost({ ...o, wideLand: w }).affordable, false, `720 is not enough without navigation (${JSON.stringify(mask)})`);
    assert.deepEqual(claimCost(o).need, BASE_COST);
  }
  // the third village with navigation: 1,080 …
  assert.deepEqual((await ext().look(extObs({ techs: NV, nation: FACTION }, at720, 1), {})).need, chainCharge(2, true));
});

test('external resident never claims what the chain refuses: affordable ⇒ stores ≥ the program\'s charge', async () => {
  for (const mask of [null, { techs: NV, nation: FACTION }, { techs: NV, nation: FACTION + 1 }, { techs: 0x0fff, nation: FACTION }]) for (const bound of [0, 1]) for (const food of [719, 720, 799, 800, 1079, 1080, 1200]) {
    const units = [food, food, food, 0, 0, food, 0, 0];
    const o = extObs(mask, units, bound);
    const w = await ext().look(o, {});
    const navInEffect = !!mask && (mask.techs & NV) !== 0 && mask.nation === FACTION;
    assert.equal(claimCost({ ...o, wideLand: w }).affordable, covers(units, chainCharge(1 + bound, navInEffect)), `${JSON.stringify(mask)} bound ${bound} food ${food}`);
  }
});

test('operator AI: the claim says the price it saved for (720/720/360/180 with navigation; none given: as before)', async () => {
  const { decideNext, createResidentMemory } = await import('../src/frontier/local-play-operator-policy.mjs');
  const v1 = { joined: true, faction: 1, holding: { p: 128, q: 0, site: 0, tile: 5 }, wide: 0 };
  const t = { p: '129', q: '0', free: [0] };
  const nav = decideNext(createResidentMemory(0), v1, { homes: [], wide: { targets: [t], canClaim: true, need: settlerCost(1, NV).filter(n => n > 0) }, nowSecs: 1 });
  assert.equal(nav.name, 'WideClaim');
  assert.match(nav.why, /^stores cover the settler cost \(720\/720\/360\/180\): claim wide land at 129,0 site 0/);
  const plain = decideNext(createResidentMemory(0), v1, { homes: [], wide: { targets: [t], canClaim: true }, nowSecs: 1 });
  assert.match(plain.why, /^stores cover the settler cost: claim wide land/);
});

test('source pin: the round prices the claim with the anchor\'s techs (one value for the gate and the price it says)', () => {
  const src = readFileSync(new URL('../src/frontier/local-play-operator-residents.mjs', import.meta.url), 'utf8');
  assert.match(src, /const techs = anchorTechs\(v, faction\);/);
  assert.match(src, /need: settlerCost\(1 \+ wideHeld, techs\)\.filter\(n => n > 0\), canClaim: [^\n]*coversSettlerCost\(v\.decoded, secs, 1 \+ wideHeld, techs\)/);
});
