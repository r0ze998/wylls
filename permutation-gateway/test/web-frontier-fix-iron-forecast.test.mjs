// fix-iron-forecast (owner Q-PK507-3 (a), r0ze 2026-12-06 00:01; found by play-kit-507): the march card's forecast built
// the arrival with `dealt: 0` (× 1.0) even when the host leaves a village that knows iron — the program deals × 1.05 there
// (Q-ERA-I1 (b): proc/holding.rs `dealt_with(departing_techs(..), ..)` at Depart and Reveal). The forecast now reads the
// techs of the village the march leaves (the Holding the Depart names) and sends the program's own number.
//
// Rounding: permutation-rules research::dealt_bps = bps × (10,000 + iron_dealt_bps 500) / 10,000, rounded down (u64).
// Worked numbers (the Rust tests' own, holding.rs `dealt_with_adds_five_percent_only_with_iron`, plus one that rounds):
//   10,000 → 10,500   10,952 → 11,499 (11,499.6 rounded down)
// fix-ffd (owner Q-FFD-1 (a), r0ze 2026-12-06 08:04): never past the clash kernel's COMBAT_MAX_BPS 11,500 —
//   12,000 → 11,500   11,025 (C Ember Assault) → 11,500 (was 11,576)   11,000 (A Wardens Brace) → 11,500 (was 11,550)
// Without iron nothing changes: `dealt` stays 0 and the forecast's key is the old one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kernel } from '../../permutation-server/web/frontier/wasm.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { fromBase64 } from '../../permutation-server/web/sdk/bytes.mjs';
import { LAYOUTS } from '../../permutation-server/web/sdk/frontier/abi-v2-layouts.mjs';
import { RECORDS } from '../../permutation-server/web/frontier/abi.mjs';
import { TECHS, holdingTechs } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import * as FC from '../../permutation-server/web/frontier/hud/forecast.mjs';
import { modelForecast } from '../../permutation-server/web/frontier/hud/forecastmodel.mjs';

const ROOT = new URL('../../', import.meta.url);
const WEB = new URL('permutation-server/web/frontier/', ROOT);
const src = p => readFileSync(new URL(p, ROOT), 'utf8');
const bit = key => 1 << TECHS.find(t => t.key === key).id;
const IRON = bit('iron'), ROADS = bit('roads');

const FIX = JSON.parse(src('permutation-gateway/test/fixtures/uxs1-keep-two-turns.json'));
const REC = FIX.records['619'];
const PB = fromBase64(REC.province_before_b64), IB = fromBase64(REC.inputs_b64);
const PV = decode('Province', PB), CI = decode('ClashInputs', IB);
const ARR = CI.arrivals.find(a => a.present === 1);
// the S1 rules module the page loads; the chain's clash model is compiled into it (frontier-abi clash_model)
const s1 = (async () => new Kernel((await WebAssembly.instantiate(readFileSync(new URL('wasm/frontier-v3.wasm', WEB)), {})).instance.exports))();

/** A composed march onto the recorded keep (turn 619: a host of 500 against the keep). */
const composed = (over = {}) => ({
  host: { id: String(ARR.hostId), unit: ARR.unit, troops: Math.floor(ARR.troops / 1000), staminaValue: ARR.stamina + 10, staminaBell: 619 },
  dest: { p: PV.p, q: PV.q, tile: ARR.tile }, arriveBell: 619, stance: ARR.stance, retreat: 'never', ratio: null, route: { dirs: [] }, ...over,
});

test('iron\'s number is the rules crate\'s: + 500 bps, rounded down, only with iron (three worked numbers)', () => {
  // the rule's parameter and formula as the crate writes them
  const rs = src('permutation-rules/src/frontier/research.rs');
  assert.match(rs, /iron_dealt_bps: 500,/);
  assert.ok(rs.includes('(bps as u64 * (BPS_ONE + p.iron_dealt_bps) as u64 / BPS_ONE as u64) as Bps'));
  // the Rust test's vectors (permutation-frontier/src/proc/holding.rs dealt_with_adds_five_percent_only_with_iron)
  const hr = src('permutation-frontier/src/proc/holding.rs');
  assert.ok(hr.includes('assert_eq!(dealt_with(iron, 10_000), Ok(10_500));'));
  assert.ok(hr.includes('assert_eq!(dealt_with(iron, 12_000), Ok(11_500));'));
  assert.equal(FC.ironDealtBps(IRON, 10_000), 10_500);
  assert.equal(FC.ironDealtBps(IRON, 12_000), 11_500, 'capped at COMBAT_MAX_BPS (Q-FFD-1 (a))');
  assert.equal(FC.ironDealtBps(IRON, 10_952), 11_499, '11,499.6 rounds down, under the cap');
  assert.equal(FC.ironDealtBps(0, 12_000), 12_000);
  assert.equal(FC.ironDealtBps(0x0fff & ~IRON, 12_000), 12_000, 'every other tech: unchanged');
  assert.equal(FC.arrivalDealt(0), 0);
  assert.equal(FC.arrivalDealt(0x0fff & ~IRON), 0);
  assert.equal(FC.arrivalDealt(IRON | ROADS), 10_500);
});

// (era-stack-refresh merge with main's fix-forecast-doctrine, Q-FIF-1 (b)): the arrival's base is now the doctrine's number —
// nation C (Ember) on Assault deals 11,025 — and iron goes on top of it as the program does (dealt_with), capped at 11,500.
test('the arrival of a host leaving an iron village deals × 1.05 over its doctrine (capped); any other village: the doctrine number and the old key', () => {
  const plain = composed({ departBell: 610 });
  const before = FC.forecastInputs(plain, ARR.faction);
  assert.equal(before.arrivals[0].dealt, 11_025, 'C Assault: the doctrine number');
  assert.deepEqual(FC.forecastInputs({ ...plain, departTechs: ROADS }, ARR.faction), before, 'roads alone: the same input as before');
  assert.equal(FC.forecastKey({ ...plain, departTechs: ROADS }), FC.forecastKey(plain));
  assert.equal(FC.compareKey({ ...plain, departTechs: ROADS }), FC.compareKey(plain));
  assert.match(FC.forecastKey(plain), /\|d610$/, 'the key without iron is the old one');
  const iron = { ...plain, departTechs: IRON };
  assert.deepEqual(FC.forecastInputs(iron, ARR.faction), { ...before, arrivals: [{ ...before.arrivals[0], dealt: 11_500 }] }, 'iron × 1.05 over 11,025, capped at 11,500 (Q-FFD-1 (a))');
  assert.match(FC.forecastKey(iron), /\|d610\|iron$/, 'learning iron makes a new forecast');
  assert.match(FC.compareKey(iron), /\|iron$/);
});

// turn 620's record: the host of 488 (nation 2) now a resident on the keep tile; a host of 300 of nation 4 marches onto it
const R620 = FIX.records['620'], PB620 = fromBase64(R620.province_before_b64), PV620 = decode('Province', PB620);
const RES620 = PV620.entries.find(e => e.state === 1);
const FOE = 4;
const foe = (over = {}) => ({ host: { id: '77', unit: 0, troops: 300, staminaValue: 120, staminaBell: 600 }, dest: { p: PV620.p, q: PV620.q, tile: RES620.tile }, arriveBell: 620, stance: 1, retreat: 'never', ratio: null, route: { dirs: [] }, ...over });

test('attack: the iron host takes the tile more often than the same host without iron, in both forecast paths', async () => {
  const k = await s1;
  // A host's own losses here are the defender's damage (its own × 1.05 does not lower them), so iron shows in the fate:
  // the defender is worn further, and a host of 480 — just short of the resident's 488 — stays in more of the runs.
  const page = t => FC.forecast(k, foe({ departTechs: t, host: { ...foe().host, troops: 480 } }), PV620, FOE);
  const model = t => modelForecast(k, foe({ departTechs: t, host: { ...foe().host, troops: 480 } }), PB620, FOE);
  for (const [name, run, want] of [['page', page, [4, 10]], ['model', model, [1, 3]]]) {
    const a = run(0), b = run(IRON);
    assert.equal(a.ok && b.ok, true, `${name} ${JSON.stringify([a, b])}`);
    assert.deepEqual(b.troops, a.troops, `${name}: the host's own losses are the defender's damage`);
    assert.deepEqual([a.fates.Stays ?? 0, b.fates.Stays ?? 0], want, `${name}: stays without / with iron (of 12) ${JSON.stringify([a.fates, b.fates])}`);
  }
});

test('attack: the model forecast with iron is the kernel resolving a ClashInputs whose arrival carries DEALT 11,500 (C Assault 11,025 + iron, capped)', async () => {
  const k = await s1;
  // the recorded ClashInputs with its arrival's DEALT rewritten to what an iron Depart/Reveal writes; the forecast's
  // first seed must give the same troops as the kernel run straight on it with that seed
  const AR = RECORDS.ArrivalRecord, CIL = LAYOUTS.accounts.find(x => x.kind === 'ClashInputs');
  const fld = (l, n) => { const f = l.fields.find(x => (Array.isArray(x) ? x[0] : x.name) === n); return Array.isArray(f) ? f[1] : f.off; };
  const pos = ARR.faction * 4, at = fld(CIL, 'ARRIVALS') + pos * AR.size;
  assert.equal(new DataView(IB.buffer, IB.byteOffset).getBigUint64(at + fld(AR, 'HOST_ID'), true), BigInt(ARR.hostId), 'the arrival sits at faction × 4');
  const fc = modelForecast(k, composed({ departTechs: IRON }), PB, ARR.faction, { runs: 1 });
  assert.equal(fc.ok, true);
  const { inputsBytes, withoutEntry } = await import('../../permutation-server/web/frontier/hud/forecastmodel.mjs');
  const a0 = FC.forecastInputs(composed({ departTechs: IRON }), ARR.faction).arrivals[0];
  assert.equal(a0.dealt, 11_500);
  const { sha256 } = await import('../../permutation-server/web/sdk/sha256.mjs');
  const { decodeClashOut } = await import('../../permutation-server/web/frontier/screens/report.mjs');
  const seed = sha256('PS-FRONTIER-FORECAST', new TextEncoder().encode(`${ARR.hostId}:${PV.p},${PV.q},${ARR.tile}:619:0`));
  const r = k.call('resolve_from_inputs', { province: withoutEntry(PB, ARR.hostId), inputs: inputsBytes(a0, { p: PV.p, q: PV.q, bell: 619 }), bell: 619, seed });
  assert.ok(r.ok);
  const me = decodeClashOut(r.value).outcome.fighters.find(f => f.arrival && String(f.id) === String(ARR.hostId));
  assert.equal(fc.troops.min, Math.floor(Number(me.troops) / 1000));
  assert.equal(new DataView(inputsBytes(a0).buffer).getUint16(fld(CIL, 'ARRIVALS') + pos * AR.size + fld(AR, 'DEALT'), true), 11_500);
});

// fix-ffd (owner Q-FFD-1 (a), r0ze 2026-12-06 08:04): iron × the strongest doctrine numbers went past the clash kernel's
// COMBAT_MAX_BPS (permutation-rules doctrine::bounds, 11,500) — check_fighter answered BadMultiplier and the whole clash was
// refused (evidence/fix-forecast-doctrine/sim-iron-c-assault-refused.log). Iron's result is capped at 11,500 in the program
// (research::dealt_bps) and here, so page and chain agree.
test('iron is capped at the clash kernel\'s COMBAT_MAX_BPS 11,500 (Q-FFD-1 (a)); the S1 kernel accepts the capped number', async () => {
  // the bound and the cap as the crates write them
  assert.match(src('permutation-rules/src/frontier/doctrine.rs'), /pub const COMBAT_MAX_BPS: Bps = 11_500;/);
  const rs = src('permutation-rules/src/frontier/research.rs');
  assert.ok(rs.includes('if with > COMBAT_MAX_BPS {'));
  assert.ok(rs.includes('assert_eq!(dealt_bps(P, fe, 11_025), COMBAT_MAX_BPS);'));
  assert.ok(src('permutation-frontier/src/proc/holding.rs').includes('assert_eq!(dealt_with(iron, 11_025), Ok(11_500));'));
  assert.equal(FC.COMBAT_MAX_BPS, 11_500);
  // the two over-cap cases (C Ember Assault 11,025; A Wardens Brace 11,000) and a normal one
  assert.equal(FC.ironDealtBps(IRON, 11_025), 11_500, 'was 11,576');
  assert.equal(FC.ironDealtBps(IRON, 11_000), 11_500, 'was 11,550');
  assert.equal(FC.ironDealtBps(IRON, 10_500), 11_025, 'under the cap: the full + 5 %');
  assert.equal(FC.ironDealtBps(0, 11_025), 11_025, 'no iron: unchanged');
  // turn 619 (nation C, Assault): the S1 rules module refuses the uncapped 11,576 and resolves the capped 11,500
  const k = await s1;
  const { inputsBytes, withoutEntry } = await import('../../permutation-server/web/frontier/hud/forecastmodel.mjs');
  const a0 = FC.forecastInputs(composed({ departTechs: IRON }), ARR.faction).arrivals[0];
  const run = dealt => k.call('resolve_from_inputs', { province: withoutEntry(PB, ARR.hostId), inputs: inputsBytes({ ...a0, dealt }, { p: PV.p, q: PV.q, bell: 619 }), bell: 619, seed: new Uint8Array(32) });
  assert.equal(run(11_576).ok, false, 'over the bound: the kernel refuses the clash');
  assert.equal(run(11_501).ok, false);
  assert.equal(run(FC.ironDealtBps(IRON, 11_025)).ok, true, 'capped: resolved');
});

test('defence: a resident mustered at an iron village (Entry dealt_bps 10,500) hurts the arrival more, in both paths', async () => {
  const k = await s1;
  const pb = PB620, pv = PV620, res = RES620;
  const PVL = LAYOUTS.accounts.find(x => x.kind === 'Province'), EN = RECORDS.Entry;
  const fld = (l, n) => { const f = l.fields.find(x => (Array.isArray(x) ? x[0] : x.name) === n); return Array.isArray(f) ? f[1] : f.off; };
  const idx = pv.entries.indexOf(res), off = fld(PVL, 'ENTRIES') + idx * EN.size + fld(EN, 'DEALT_BPS');
  const withDealt = v => { const b = Uint8Array.from(pb); new DataView(b.buffer).setUint16(off, v, true); return b; };
  assert.equal(res.dealtBps, 10_000);
  const ironBytes = withDealt(10_500);
  assert.equal(decode('Province', ironBytes).entries[idx].dealtBps, 10_500, 'the field the program writes at an iron muster');
  const f = FOE;
  const pageA = FC.forecast(k, foe(), pv, f), pageB = FC.forecast(k, foe(), decode('Province', ironBytes), f);
  const modA = modelForecast(k, foe(), pb, f), modB = modelForecast(k, foe(), ironBytes, f);
  for (const [name, a, b] of [['page', pageA, pageB], ['model', modA, modB]]) {
    assert.equal(a.ok && b.ok, true, `${name} ${JSON.stringify([a, b])}`);
    assert.ok(b.troops.max <= a.troops.max && b.troops.min <= a.troops.min && (b.troops.min < a.troops.min || b.troops.max < a.troops.max),
      `${name}: against iron ${b.troops.min}–${b.troops.max} vs plain ${a.troops.min}–${a.troops.max}`);
  }
});

test('the page reads the techs of the village the Depart leaves (the same Holding as the roads time and the Depart)', () => {
  const app = src('permutation-server/web/frontier/app.mjs');
  const ctl = src('permutation-server/web/frontier/controller.mjs');
  assert.ok(app.includes('if (c) c.departTechs = holdingTechs(c.holding ? holdingByRef(FS.holdings, c.holding) : hud.activeHolding(FS), FS.citizen?.faction ?? c.host?.faction);'));
  assert.ok(ctl.includes('r.route = withRoads(r.route, holdingTechs(c.holding ? holdingByRef(FS.holdings, c.holding) : activeHolding(FS), FS.citizen?.faction ?? c.host?.faction));'));
  assert.ok(ctl.includes('const h = c.holding ? holdingByRef(FS.holdings,c.holding) : activeHolding(FS);'), 'the Depart\'s holding');
  // the chain: the iron of the village it leaves, gated by its stored nation (a captured village plays without it)
  const mine = Object.defineProperty({ faction: 2 }, 'researchMask', { value: { techs: IRON, nation: 2, rebased: false } });
  assert.equal(holdingTechs(mine, 2), IRON);
  assert.equal(holdingTechs(mine, 3), 0);
  assert.equal(FC.arrivalDealt(holdingTechs(mine, 3)), 0);
});
