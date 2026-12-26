// test-gaps-34 (2026-12-03): Q-RES2-5 (a) (#428) put the "stores first" check before the wide village's WideTrain at THREE
// places of the host planner (permutation-server/web/frontier/flocalplay-wide-plan.mjs): the first training, and the two
// REBUILD trainings (after a host was wiped out or became a keep's garrison; with a beaten host home under the march
// minimum). PR CI tested the first only (frontier-local-play-wide-train-stores.test.mjs): the rebuild fixtures live in
// listed files (web-frontier-w2-wipeout, web-frontier-fix-loop9), and their village records carry no stores at all — so
// with the check removed from either rebuild place every PR-CI test stayed green, and a wide village that lost its host
// would again send WideTrain after WideTrain into Custom(21) Insufficient (item13 g2).
// KEY-FREE. Hand-made account bytes; no process, no port, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { worldIdOf } from '../../permutation-server/web/frontier/map/wide.mjs';
import { WIDE_TRAIN, WIDE_MUSTER, wideHostRef, wideHostAlias } from '../../permutation-server/web/frontier/flocalplay-wide-host.mjs';
import { createWideHostPlanner } from '../../permutation-server/web/frontier/flocalplay-wide-plan.mjs';
import { trainingCost } from '../../permutation-server/web/frontier/fland.mjs';

const PROGRAM = '5fQPsn8hoaVddFG26cWQ5QFdqxWtUPNaZ9zH2E6LYzFn', SEASON_ID = '11';
const SEASON = seasonAddresses(PROGRAM, SEASON_ID).season, WORLD = worldIdOf(SEASON, PROGRAM);
const village = { p: '130', q: '-1', site: 4 };
const GENESIS = 1_000_000, BELL = 600, NOW = GENESIS + BELL * 600 + 1, OTHER = 4;
const season = { seasonId: SEASON_ID, genesisTs: GENESIS, drandGenesis: 0, drandPeriod: 3, seedMargin: 0, endBell: 100000, programVersion: 1 };
/** The wide village's account bytes: final, `reserve` Spearmen, stores `have` (whole units, filled at NOW). */
function holdingBytes({ reserve = 0, have, perHour = [40, 30, 20, 4, 0, 15, 0, 0] }) {
  const hb = new Uint8Array(1344), v = new DataView(hb.buffer);
  hb[69] = 1; hb[70] = 17; hb[71] = 2; hb[112] = 3; v.setUint32(132, 1, true); v.setUint32(720, reserve, true);
  have.forEach((x, i) => {
    const o = 152 + 40 * i;
    v.setBigInt64(o, BigInt(x * 1000), true); v.setBigInt64(o + 8, BigInt(perHour[i] * 1000), true); v.setBigInt64(o + 16, 2_000_000n, true); v.setBigInt64(o + 24, BigInt(NOW), true);
    v.setBigInt64(472 + 8 * i, BigInt(perHour[i] * 1000), true);
  });
  return hb;
}
/** A province's bytes: resolved to `resolvedNext`, the village's own hosts standing in it, its keep. */
function provinceBytes(resolvedNext, { hosts = [], keep = null } = {}) {
  const pv = new Uint8Array(4864), v = new DataView(pv.buffer); v.setUint32(72, resolvedNext, true); pv[4480] = 0xff;
  hosts.forEach((h, i) => { const o = 1064 + i * 48; v.setBigUint64(o, wideHostAlias(wideHostRef({ world: WORLD, ...village, gen: 1, seq: h.seq })), true); pv[o + 8] = 3; pv[o + 10] = 43; pv[o + 11] = 1; v.setUint32(o + 12, h.troops, true); v.setUint32(o + 24, h.ready ?? 0, true); });
  if (keep) { pv[4480] = 30; pv[4481] = keep.holder; pv[4482] = 0xff; pv[4483] = 0; pv[4484] = 72; v.setUint32(4488, keep.troops ?? 87, true); }
  return pv;
}
/** One decision: `home` = the village's province, `dest` = where its last march went (read alone, by its address). */
async function decide({ holding, home, dest }) {
  const planner = createWideHostPlanner({ herald: { season: async () => ({ ok: true, season, record: {} }) }, chainNow: async () => NOW,
    read: async addrs => (addrs.length === 1 ? [dest] : addrs.map((_, i) => (i === 0 ? holding : i === 1 ? home : null))) });
  const memory = { decisions: 3, wideHostUntil: 3, wideDeparts: 1, lastWideDepart: { to: { p: '131', q: '-1', tile: 30, holder: OTHER }, arrive: 394, troops: 100 } };
  return planner.decide({ programId: PROGRAM, seasonAddress: SEASON }, memory, { wideTargets: [], villages: [village] });
}
const COST = trainingCost(0, 100, 1);
const PAYS = [60, 0, 0, 20, 0, 10, 0, 0], SHORT = [10, 300, 300, 2, 0, 3, 0, 0];   // (Food 60, Ore 20, Gold 10 a batch)
const held = (w, why) => {
  assert.equal(w.decision, undefined, `${why}: nothing is sent`);
  assert.equal(w.wait, 'stores', why);
  assert.deepEqual([w.n, w.cost, w.short], [100, COST, { Food: 50, Ore: 18, Gold: 7 }], why);
  assert.match(w.why, /the wide village's stores are short for training 100 Spearmen: Food 50, Ore 18, Gold 7/, why);
};

test('rebuild after a host was wiped out: stores that cannot pay HOLD the new host\'s training with what is short (the lost march still said); stores that pay → WideTrain', async () => {
  const home = provinceBytes(BELL - 1), dest = provinceBytes(BELL - 2, { keep: { holder: OTHER, troops: 140 } });
  assert.deepEqual(COST.slice(0, 6), [60, 0, 0, 20, 0, 10]);
  const w = await decide({ holding: holdingBytes({ have: SHORT }), home, dest });
  held(w, 'wiped out, stores short');
  // (the card still learns what happened to the march, and that this is a rebuild)
  assert.equal(w.rebuild, true); assert.equal(w.ended, 'wiped'); assert.equal(w.march?.phase, 'gone'); assert.deepEqual(w.home, { hosts: 0, troops: 0 });
  const ok = await decide({ holding: holdingBytes({ have: PAYS }), home, dest });
  assert.equal(ok.decision?.name, WIDE_TRAIN); assert.deepEqual(ok.decision.fields, { unit: 0, n: 100 }); assert.equal(ok.decision.rebuild, true); assert.equal(ok.wait, undefined);
  // (one unit under the cost holds, exactly the cost goes)
  const one = await decide({ holding: holdingBytes({ have: [59, 0, 0, 20, 0, 10, 0, 0] }), home, dest });
  assert.equal(one.wait, 'stores'); assert.deepEqual(one.short, { Food: 1 });
  // (a reserve of a host is mustered whatever the stores: a muster costs nothing)
  const muster = await decide({ holding: holdingBytes({ reserve: 100, have: [0, 0, 0, 0, 0, 0, 0, 0] }), home, dest });
  assert.equal(muster.decision?.name, WIDE_MUSTER); assert.equal(muster.decision.rebuild, true);
});

test('rebuild after the host became a keep\'s garrison: the same hold', async () => {
  const home = provinceBytes(BELL - 1);
  const probe = await decide({ holding: holdingBytes({ have: PAYS }), home, dest: provinceBytes(BELL - 2, { keep: { holder: OTHER } }) });
  const dest = provinceBytes(BELL - 2, { keep: { holder: probe.march.faction, troops: 42 } });
  const w = await decide({ holding: holdingBytes({ have: SHORT }), home, dest });
  held(w, 'garrison, stores short');
  assert.equal(w.ended, 'garrison'); assert.equal(w.rebuild, true);
  assert.equal((await decide({ holding: holdingBytes({ have: PAYS }), home, dest })).decision?.name, WIDE_TRAIN);
});

test('rebuild with a beaten host home under the march minimum: stores that cannot pay HOLD the training (the troops at home still said); stores that pay → WideTrain', async () => {
  const home = provinceBytes(BELL - 1, { hosts: [{ seq: 0, troops: 87_115, ready: 416 }] }), dest = provinceBytes(BELL - 2, { keep: { holder: OTHER, troops: 87 } });
  const w = await decide({ holding: holdingBytes({ have: SHORT }), home, dest });
  held(w, 'a host of 87 at home, stores short');
  assert.equal(w.rebuild, true); assert.deepEqual(w.home, { hosts: 1, troops: 87 });
  const ok = await decide({ holding: holdingBytes({ have: PAYS }), home, dest });
  assert.equal(ok.decision?.name, WIDE_TRAIN); assert.equal(ok.decision.rebuild, true); assert.deepEqual(ok.home, { hosts: 1, troops: 87 });
  assert.match(ok.decision.why, /the 87 at home are under the march minimum 100/);
  const muster = await decide({ holding: holdingBytes({ reserve: 100, have: [0, 0, 0, 0, 0, 0, 0, 0] }), home, dest });
  assert.equal(muster.decision?.name, WIDE_MUSTER);
});
