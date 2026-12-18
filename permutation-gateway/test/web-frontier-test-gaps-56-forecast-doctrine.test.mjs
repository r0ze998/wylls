// test-gaps-56: breaks of #524 (the march forecast sends the doctrine's dealt multiplier, web/frontier/fdoctrine.mjs)
// that the suites left green. Found by deliberate breaks (evidence/test-gaps-56/table.md): the stance comparison run
// for nation A whoever the viewer is (C9), the number capped or dropped between forecastInputs and the kernel (C12),
// a march composed without a stance read as Assault / Brace (C5 C6), and the whole model path — the program's own
// clash model over the province bytes, the path the S1 page takes — forecasting for nation A, without the number,
// at Hold whatever the stance, or without the number once a tower wears the host (M2–M6).
//
// The checks read what the forecast HANDS THE KERNEL (a recording kernel in front of frontier-v3.wasm), not only the
// range it prints: a wrong multiplier often leaves "480 of 480 stay" unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kernel } from '../../permutation-server/web/frontier/wasm.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { fromBase64 } from '../../permutation-server/web/sdk/bytes.mjs';
import { LAYOUTS } from '../../permutation-server/web/sdk/frontier/abi-v2-layouts.mjs';
import { RECORDS } from '../../permutation-server/web/frontier/abi.mjs';
import { decodeClashArgs } from '../../permutation-server/web/frontier/screens/report.mjs';
import { DOCTRINES_V3, doctrineDealtBps } from '../../permutation-server/web/frontier/fdoctrine.mjs';
import * as FC from '../../permutation-server/web/frontier/hud/forecast.mjs';
import { modelForecast, positionOf } from '../../permutation-server/web/frontier/hud/forecastmodel.mjs';

const ROOT = new URL('../../', import.meta.url);
const FIX = JSON.parse(readFileSync(new URL('permutation-gateway/test/fixtures/uxs1-keep-two-turns.json', ROOT), 'utf8'));
const PB620 = fromBase64(FIX.records['620'].province_before_b64), PV620 = decode('Province', PB620);
const RES = PV620.entries.find(e => e.state === 1);
const s1 = (async () => new Kernel((await WebAssembly.instantiate(readFileSync(new URL('permutation-server/web/frontier/wasm/frontier-v3.wasm', ROOT)), {})).instance.exports))();
/** The S1 kernel with every call written down. */
const recording = k => { const calls = []; return { calls, call: (name, input) => { calls.push({ name, input }); return k.call(name, input); } }; };

// the program's numbers (doctrine.rs DOCTRINES_V3 through `dealt_bps(Stance(s), true)`; pinned to the Rust source by
// web-frontier-fix-forecast-doctrine.test.mjs): rows A..F, columns Hold, Assault, Flank, Brace
const WANT = [
  [10_000, 10_000, 10_000, 11_000],
  [10_000, 10_000, 10_000, 10_000],
  [10_500, 11_025, 10_500, 10_500],
  [10_000, 10_000, 10_500, 10_000],
  [10_000, 10_000, 10_000, 10_000],
  [10_000, 10_000, 10_000, 10_000],
];
/** A host of 480 marching onto turn 620's resident (488), of a nation other than the attacker's. */
const against = f => ({ ...PV620, entries: PV620.entries.map(e => (e === RES ? { ...e, faction: (f + 1) % 6 } : e)) });
const attack = (s, more = {}) => ({ host: { id: '77', unit: 0, troops: 480, staminaValue: 120, staminaBell: 600 }, dest: { p: PV620.p, q: PV620.q, tile: RES.tile },
  arriveBell: 620, ...(s === undefined ? {} : { stance: s }), retreat: 'never', ratio: null, route: { dirs: [] }, ...more });

test('the page\'s builder: the kernel is handed the doctrine\'s number on every run, every nation × stance (not capped, not a neighbour\'s)', async () => {
  const k0 = await s1;
  for (let f = 0; f < 6; f++) for (let s = 0; s < 4; s++) {
    assert.equal(doctrineDealtBps(f, s), WANT[f][s]);
    const k = recording(k0), fc = FC.forecast(k, attack(s), against(f), f);
    assert.equal(fc.ok, true, JSON.stringify(fc));
    assert.equal(k.calls.length, FC.FORECAST_RUNS, `${f}/${s}: one clash per seed`);
    for (const { name, input } of k.calls) {
      assert.equal(name, 'resolve_clash');
      const a = decodeClashArgs(input).arrivals;
      assert.equal(a.length, 1);
      assert.deepEqual({ id: a[0].id, faction: a[0].faction, posture: a[0].posture, dealtBps: a[0].dealtBps }, { id: 77n, faction: f, posture: s, dealtBps: WANT[f][s] }, `nation ${f} stance ${s}`);
    }
  }
});

test('the stance comparison is the VIEWER\'s nation\'s: each row is that stance\'s own forecast, with that nation\'s number', async () => {
  const k0 = await s1;
  for (let f = 0; f < 6; f++) {
    const k = recording(k0), rows = FC.compareStances(k, attack(0), against(f), f);
    assert.deepEqual(rows.map(r => r.stance), [0, 1, 2, 3]);
    assert.equal(k.calls.length, 4 * FC.COMPARE_RUNS);
    k.calls.forEach(({ input }, i) => {
      const s = Math.floor(i / FC.COMPARE_RUNS), a = decodeClashArgs(input).arrivals[0];
      assert.deepEqual([a.faction, a.posture, a.dealtBps], [f, s, WANT[f][s]], `nation ${f}, row ${s}`);
    });
    for (let s = 0; s < 4; s++) assert.deepEqual(rows[s], { stance: s, ...FC.forecast(k0, attack(s), against(f), f, FC.COMPARE_RUNS) }, `nation ${f} row ${s}`);
  }
  // what the player sees of it: D's Flank stands out among D's rows, C stays in every stance — and neither is A's table
  const stays = f => FC.compareStances(k0, attack(0), against(f), f, FC.FORECAST_RUNS).map(r => r.fates.Stays ?? 0);
  assert.deepEqual(stays(0), [4, 4, 4, 10], 'A: Brace');
  assert.deepEqual(stays(3), [4, 4, 10, 4], 'D: Flank');
  assert.deepEqual(stays(2), [10, 10, 10, 10], 'C: every stance (arrival × 1.05)');
  assert.deepEqual(stays(1), [4, 4, 4, 4], 'B: no drill');
});

test('a march composed with no stance yet is forecast at Hold (stance 0), not at a drilled stance', async () => {
  const k0 = await s1;
  for (let f = 0; f < 6; f++) {
    const a0 = FC.forecastInputs(attack(undefined), f).arrivals[0];
    assert.equal(a0.stance, 0); assert.equal(a0.dealt, WANT[f][0], `nation ${f}`);
    for (const none of [undefined, null]) assert.equal(FC.forecastInputs(attack(0, { stance: none }), f).arrivals[0].dealt, WANT[f][0], `nation ${f}, stance ${none}`);
    assert.deepEqual(FC.forecast(k0, attack(undefined), against(f), f), FC.forecast(k0, attack(0), against(f), f));
  }
  // the three drilled nations: Hold is not their drill
  assert.deepEqual([0, 2, 3].map(f => FC.forecastInputs(attack(undefined), f).arrivals[0].dealt), [10_000, 10_500, 10_000]);
});

// ---- the model path (hud/forecastmodel.mjs): the ClashInputs bytes handed to `resolve_from_inputs`
const AR = RECORDS.ArrivalRecord, CIL = LAYOUTS.accounts.find(x => x.kind === 'ClashInputs');
const fld = (l, n) => { const f = l.fields.find(x => (Array.isArray(x) ? x[0] : x.name) === n); return Array.isArray(f) ? { off: f[1], len: f[2] } : { off: f.off, len: f.len }; };
const SLOTS = fld(CIL, 'ARRIVALS').len / AR.size;
/** The arrival records of a ClashInputs account that are PRESENT: `[{slot, faction, stance, dealt, troops}]`. */
function arrivalsOf(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset), out = [];
  for (let i = 0; i < SLOTS; i++) {
    const at = fld(CIL, 'ARRIVALS').off + i * AR.size;
    if (bytes[at + fld(AR, 'PRESENT').off] !== 1) continue;
    out.push({ slot: i, faction: bytes[at + fld(AR, 'FACTION').off], stance: bytes[at + fld(AR, 'STANCE').off], dealt: v.getUint16(at + fld(AR, 'DEALT').off, true),
      troops: Number(fld(AR, 'TROOPS').len === 8 ? v.getBigUint64(at + fld(AR, 'TROOPS').off, true) : v.getUint32(at + fld(AR, 'TROOPS').off, true)) });
  }
  return out;
}

test('the model forecast: the ClashInputs handed to the program\'s model carry the viewer\'s nation, the stance and the doctrine\'s number — worn by a tower or not', async () => {
  const k0 = await s1;
  assert.equal(SLOTS, 24, 'six nations × four arrivals');
  for (const wornBps of [0, 1000]) for (let f = 0; f < 6; f++) for (let s = 0; s < 4; s++) {
    const k = recording(k0), fc = modelForecast(k, attack(s), PB620, f, { wornBps });
    assert.equal(fc.ok, true, JSON.stringify(fc));
    assert.equal(k.calls.length, FC.FORECAST_RUNS);
    for (const { name, input } of k.calls) {
      assert.equal(name, 'resolve_from_inputs');
      assert.deepEqual(arrivalsOf(input.inputs), [{ slot: positionOf(f), faction: f, stance: s, dealt: WANT[f][s], troops: wornBps ? 432_000 : 480_000 }], `nation ${f} stance ${s} worn ${wornBps}`);
    }
  }
});

test('the model forecast\'s result moves with the nation and the stance (turn 620: 480 onto a resident of 488 of nation C)', async () => {
  const k0 = await s1;
  const stays = (f, opts) => [0, 1, 2, 3].map(s => modelForecast(k0, attack(s), PB620, f, opts).fates.Stays ?? 0);
  assert.equal(RES.faction, 2);
  // of 12 seeds, how many end with the host staying, by stance (Hold, Assault, Flank, Brace)
  assert.deepEqual(stays(1), [1, 1, 1, 1], 'B: no drill');
  assert.deepEqual(stays(0), [1, 1, 1, 7], 'A: Brace × 1.10');
  assert.deepEqual(stays(4), stays(1), 'E as B'); assert.deepEqual(stays(5), stays(1), 'F as B (× 1.0 in the S1 table)');
  // a host worn 10 % by a tower keeps its nation's number: D's Flank still stands out
  assert.deepEqual(stays(1, { wornBps: 1000 }), [0, 0, 0, 0], 'B, worn');
  assert.deepEqual(stays(3, { wornBps: 1000 }), [2, 2, 6, 2], 'D, worn: Flank × 1.05');
});

test('the table cannot be edited by a reader (frozen: rows and drills), and a nation outside it has no number', () => {
  assert.ok(Object.isFrozen(DOCTRINES_V3));
  for (const d of DOCTRINES_V3) { assert.ok(Object.isFrozen(d), d.name); if (d.drill) assert.ok(Object.isFrozen(d.drill), d.name); }
  for (const f of [6, 7, 255, -1, 1.5, NaN, null, undefined]) assert.equal(doctrineDealtBps(f, 0), null, String(f));
});

test('app.mjs asks every forecast for the VIEWER\'s nation: the builder, the model, and both stance comparisons (source pin)', () => {
  // (the page's composer cannot run key-free in Node; the four calls are pinned as written. `?? 0` after the nation is
  //  left out of the pin on purpose: D-verify-pr524-3, no citizen record → nation A's table, is still open.)
  const app = readFileSync(new URL('permutation-server/web/frontier/app.mjs', ROOT), 'utf8');
  const once = text => assert.equal(app.split(text).length - 1, 1, text);
  once('faction = FS.citizen?.faction');
  once('const one = cc => (model ? modelForecast(k, cc, env.provinceBytes, faction, { wornBps: worn.bps }) : forecast(k, cc, prov, faction));');
  once('modelForecast(k, { ...c, stance: s }, env.provinceBytes, faction, { wornBps: worn.bps, runs: COMPARE_RUNS })');
  once(': compareStances(k, c, prov, faction) };');
  // and nothing else in the page builds a forecast behind the doctrine's back
  assert.equal(app.split('forecastInputs(').length - 1, 0);
  assert.deepEqual([...app.matchAll(/\b(?:modelForecast|compareStances|forecast)\(k, /g)].length, 4);
});
