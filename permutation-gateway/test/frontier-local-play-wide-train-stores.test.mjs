// recs-res2-mcp2 (2026-12-02; r0ze 12:04 "the recommended options"): Q-RES2-5 (a) — the wide village's host planner
// (permutation-server/web/frontier/flocalplay-wide-plan.mjs, shared by the page's card, the operator residents and the
// external residents) decided WideTrain without a look at the wide village's own stores. Live (item13 g2): 4 WideTrain
// sent and refused Custom(21) Insufficient. Now it checks them against the page's own price and HOLDS with what is short
// (`wait: 'stores'`, the card's own words: screens/wideholding.mjs wideStoresShortText). Basis: reports/research-res2.md §6.
// KEY-FREE. No process, no port, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { WIDE_TRAIN, WIDE_MUSTER } from '../../permutation-server/web/frontier/flocalplay-wide-host.mjs';
import * as plannerModule from '../../permutation-server/web/frontier/flocalplay-wide-plan.mjs';
import { trainingCost } from '../../permutation-server/web/frontier/fland.mjs';
import { RESOURCE_ORDER } from '../../permutation-server/web/frontier/resources.mjs';
import { readFileSync } from 'node:fs';

const { createWideHostPlanner, wideTrainShort } = plannerModule;
const PROGRAM = '5fQPsn8hoaVddFG26cWQ5QFdqxWtUPNaZ9zH2E6LYzFn', SEASON_ID = '11';
const SEASON = seasonAddresses(PROGRAM, SEASON_ID).season;
const village = { p: '130', q: '-1', site: 4 };
const GENESIS = 1_000_000, nowBell = 500, NOW = GENESIS + nowBell * 600 + 1;
/** A wide village's account bytes: final, nation 3, `reserve` Spearmen, stores `have` (whole units) at `t0` with `perHour`. */
function holdingBytes({ reserve = 0, have = null, perHour = [40, 30, 20, 4, 0, 15, 0, 0], t0 = NOW, hostSeq = 0 } = {}) {
  const hb = new Uint8Array(1344), v = new DataView(hb.buffer);
  hb[69] = 1; hb[70] = 17; hb[71] = 2; hb[112] = 3; v.setUint32(132, hostSeq, true); v.setUint32(720, reserve, true);
  if (have) have.forEach((x, i) => {
    const o = 152 + 40 * i;
    v.setBigInt64(o, BigInt(x * 1000), true); v.setBigInt64(o + 8, BigInt(perHour[i] * 1000), true); v.setBigInt64(o + 16, 2_000_000n, true); v.setBigInt64(o + 24, BigInt(t0), true);
    v.setBigInt64(472 + 8 * i, BigInt(perHour[i] * 1000), true);
  });
  return hb;
}
const provinceBytes = resolvedNext => { const pv = new Uint8Array(4864); new DataView(pv.buffer).setUint32(72, resolvedNext, true); pv[4480] = 0xff; return pv; };
const season = { seasonId: SEASON_ID, genesisTs: GENESIS, drandGenesis: 0, drandPeriod: 3, seedMargin: 0, endBell: 100000, programVersion: 1 };
async function decide(hb, memory = { decisions: 0 }) {
  const planner = createWideHostPlanner({ herald: { season: async () => ({ ok: true, season, record: {} }) }, read: async addrs => addrs.map((_, i) => (i === 0 ? hb : i === 1 ? provinceBytes(nowBell) : null)), chainNow: async () => NOW });
  return planner.decide({ programId: PROGRAM, seasonAddress: SEASON }, memory, { wideTargets: [], villages: [village] });
}
const COST = trainingCost(0, 100, 1);   // Food 60, Ore 20, Gold 10

test('Q-RES2-5 wideTrainShort: what a batch is short of in the village\'s own stores, in whole units; null when they pay', () => {
  assert.deepEqual(COST.slice(0, 6), [60, 0, 0, 20, 0, 10]);
  assert.equal(wideTrainShort(holdingBytes({ have: [60, 0, 0, 20, 0, 10, 0, 0] }), { n: 100, nowTs: NOW, programVersion: 1 }), null);
  const sh = wideTrainShort(holdingBytes({ have: [48, 500, 500, 4, 0, 10, 0, 0] }), { n: 100, nowTs: NOW, programVersion: 1 });
  assert.deepEqual(sh, { n: 100, cost: COST, short: { Food: 12, Ore: 16 } });
  // (the stores fill by the hour: the same record an hour later pays the Food, not yet the Ore at 4 an hour)
  assert.deepEqual(wideTrainShort(holdingBytes({ have: [48, 500, 500, 4, 0, 10, 0, 0], t0: NOW - 3600 }), { n: 100, nowTs: NOW, programVersion: 1 }).short, { Ore: 12 });
  // (a record with no stores at all, or bytes too short to hold them, is not read: nothing is guessed)
  assert.equal(wideTrainShort(holdingBytes({}), { n: 100, nowTs: NOW }), null);
  assert.equal(wideTrainShort(new Uint8Array(100), { n: 100, nowTs: NOW }), null);
});

test('Q-RES2-5 the planner: a wide village whose stores cannot pay is HELD with what is short — no WideTrain is planned', async () => {
  const w = await decide(holdingBytes({ reserve: 0, have: [10, 300, 300, 2, 0, 3, 0, 0] }));
  assert.equal(w.decision, undefined, 'nothing to send');
  assert.equal(w.wait, 'stores');
  assert.deepEqual([w.n, w.cost, w.short], [100, COST, { Food: 50, Ore: 18, Gold: 7 }]);
  assert.match(w.why, /the wide village's stores are short for training 100 Spearmen: Food 50, Ore 18, Gold 7/);
});

test('Q-RES2-5 the planner: stores that pay → WideTrain as before; a reserve of a host → WideMuster whatever the stores', async () => {
  const ok = await decide(holdingBytes({ reserve: 0, have: [60, 0, 0, 20, 0, 10, 0, 0] }));
  assert.equal(ok.decision?.name, WIDE_TRAIN); assert.deepEqual(ok.decision.fields, { unit: 0, n: 100 });
  const muster = await decide(holdingBytes({ reserve: 100, have: [0, 0, 0, 0, 0, 0, 0, 0] }));
  assert.equal(muster.decision?.name, WIDE_MUSTER);
});

test('Q-RES2-5 the page: the card says the stores wait in its own words, with the batch and its cost', async () => {
  const c = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
  const say = c.slice(c.indexOf('function wideHostSayOf('), c.indexOf('export const WIDE_HOST_AUTO_WAIT'));
  assert.match(say, /w\?\.wait === 'stores' \? \{ n: w\.n \?\? 100, cost: w\.cost \?\? \[\] \}/, 'wideHostSayOf hands the batch and its cost to the card');
  const { wideHostSayText } = await import('../../permutation-server/web/frontier/screens/wideholding.mjs');
  const ja = wideHostSayText({ kind: 'wait', wait: 'stores', n: 100, cost: COST });
  assert.match(ja, /槍兵 100 の訓練の費用（.*60.*20.*10.*）にまだ足りません/);
  assert.ok(RESOURCE_ORDER.length === 8);
});

test('Q-FPK507-2 (a) wideTrainShort: the village\'s own bronze (its record\'s research mask, gated by its nation) takes 10 % off the ore', () => {
  const withMask = (nation, techs) => { const hb = holdingBytes({ have: [60, 0, 0, 18, 0, 10, 0, 0] }); const m = techs | ((nation + 1) << 12); hb[1258] = m & 0xff; hb[1259] = m >> 8; return hb; };
  assert.deepEqual(wideTrainShort(holdingBytes({ have: [60, 0, 0, 18, 0, 10, 0, 0] }), { n: 100, nowTs: NOW, programVersion: 1 }).short, { Ore: 2 }, 'no research: 20 ore');
  assert.equal(wideTrainShort(withMask(3, 0b100), { n: 100, nowTs: NOW, programVersion: 1 }), null, 'bronze, own nation (3): 18 ore pays');
  assert.deepEqual(wideTrainShort(withMask(2, 0b100), { n: 100, nowTs: NOW, programVersion: 1 }).short, { Ore: 2 }, 'a mask stamped for another nation: none in effect');
  assert.deepEqual(wideTrainShort(withMask(3, 0b010), { n: 100, nowTs: NOW, programVersion: 1 }).short, { Ore: 2 }, 'masonry moves no ore');
  const sh = wideTrainShort(holdingBytes({ have: [60, 0, 0, 4, 0, 10, 0, 0] }).map((x, i) => (i === 1258 ? 0x04 : i === 1259 ? 0x40 : x)), { n: 100, nowTs: NOW, programVersion: 1 });
  assert.deepEqual(sh.cost.slice(0, 6), [60, 0, 0, 18, 0, 10], 'the card\'s cost (wait: stores) is the bronze price');
  assert.deepEqual(sh.short, { Ore: 14 });
});
