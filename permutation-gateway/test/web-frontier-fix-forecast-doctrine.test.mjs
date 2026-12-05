// fix-forecast-doctrine (owner Q-FIF-1 (b), r0ze 2026-12-06 07:06): the march forecast built its arrival with `dealt: 0`
// (× 1.0) for every nation, while the program writes the doctrine's number at Reveal
// (proc/reveal.rs, proc/wide_expedition_reveal.rs: `of_faction_v3(faction).dealt_bps(Posture::Stance(stance), true)`).
// The page now carries the S1 doctrine table (web/frontier/fdoctrine.mjs DOCTRINES_V3) and sends that number.
//
// This file pins the JS table against the Rust source (permutation-rules/src/frontier/doctrine.rs): it parses
// `NEUTRAL`, `DOCTRINES` and `DOCTRINES_V3` (struct-update `..X` included) and `Doctrine::dealt_bps`'s body, so an edit
// to either side fails here. Evidence: the recorded chain clash of turn 619 (C Ember, Assault) carries DEALT 11,025.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kernel } from '../../permutation-server/web/frontier/wasm.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { fromBase64 } from '../../permutation-server/web/sdk/bytes.mjs';
import { sha256 } from '../../permutation-server/web/sdk/sha256.mjs';
import { LAYOUTS } from '../../permutation-server/web/sdk/frontier/abi-v2-layouts.mjs';
import { RECORDS } from '../../permutation-server/web/frontier/abi.mjs';
import { STANCES } from '../../permutation-server/web/frontier/seal.mjs';
import { buildClashArgs, resolveArgs } from '../../permutation-server/web/frontier/screens/report.mjs';
import { DOCTRINES_V3, doctrineDealtBps, BPS_ONE } from '../../permutation-server/web/frontier/fdoctrine.mjs';
import * as FC from '../../permutation-server/web/frontier/hud/forecast.mjs';
import { modelForecast, inputsBytes } from '../../permutation-server/web/frontier/hud/forecastmodel.mjs';

const ROOT = new URL('../../', import.meta.url);
const src = p => readFileSync(new URL(p, ROOT), 'utf8');
const RS = src('permutation-rules/src/frontier/doctrine.rs');

// ---- the Rust table, read from the source
const STANCE_RS = (() => {
  const body = src('permutation-rules/src/frontier/stance.rs').match(/pub enum Stance \{([^}]*)\}/)[1];
  return body.split(',').map(s => s.trim()).filter(Boolean);
})();
const num = v => (v.trim() === 'BPS_ONE' ? BPS_ONE : Number(v.trim().replace(/_/g, '')));
/** The fields of one `Doctrine { ... }` literal, `..BASE` resolved against `named`. */
function doctrineLit(body, named) {
  const out = {};
  const base = body.match(/\.\.\s*([A-Z_0-9]+(?:\[\d+\])?)\s*,?\s*$/);
  if (base) Object.assign(out, named(base[1]));
  for (const m of body.matchAll(/^\s*(name|drill|variant_bps|arrival_bps)\s*:\s*(.+?),\s*$/gm)) {
    const [, k, v] = m;
    if (k === 'name') out.name = JSON.parse(v);
    else if (k === 'drill') {
      const d = v.match(/^Some\(\(Stance::(\w+),\s*([\d_]+)\)\)$/);
      out.drill = v === 'None' ? null : { stance: STANCE_RS.indexOf(d[1]), bps: num(d[2]) };
    } else out[k === 'variant_bps' ? 'variantBps' : 'arrivalBps'] = num(v);
  }
  return out;
}
/** Split `[ Doctrine {..}, DOCTRINES[1], ... ]` into its six top-level elements. */
function elements(arr) {
  const out = []; let depth = 0, cur = '';
  for (const ch of arr) {
    if (ch === '{' || ch === '[' || ch === '(') depth++;
    if (ch === '}' || ch === ']' || ch === ')') depth--;
    if (ch === ',' && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const RUST = (() => {
  const tables = {};
  const named = ref => {
    const m = ref.match(/^([A-Z_0-9]+)(?:\[(\d+)\])?$/);
    return m[2] === undefined ? tables[m[1]] : tables[m[1]][Number(m[2])];
  };
  tables.NEUTRAL = doctrineLit(RS.match(/pub const NEUTRAL: Doctrine = Doctrine \{([\s\S]*?)\n\};/)[1], named);
  for (const t of ['DOCTRINES', 'DOCTRINES_V3']) {
    const arr = RS.match(new RegExp(`pub const ${t}: \\[Doctrine; 6\\] = \\[([\\s\\S]*?)\\n\\];`))[1];
    tables[t] = elements(arr).map(e => {
      const lit = e.match(/^Doctrine \{([\s\S]*)\}$/);
      return lit ? doctrineLit(lit[1], named) : { ...named(e) };
    });
  }
  return tables;
})();
/** `Doctrine::dealt_bps` as the Rust source writes it (u64, each step rounded down), from the parsed table. */
const rustDealt = (d, stance, arrival) => {
  let m = BigInt(BPS_ONE);
  m = m * BigInt(d.variantBps) / BigInt(BPS_ONE);
  if (d.drill && d.drill.stance === stance) m = m * BigInt(d.drill.bps) / BigInt(BPS_ONE);
  if (arrival) m = m * BigInt(d.arrivalBps) / BigInt(BPS_ONE);
  return Number(m);
};

test('the JS doctrine table is the Rust DOCTRINES_V3 (combat fields, A..F), read from doctrine.rs', () => {
  assert.deepEqual(STANCE_RS, ['Hold', 'Assault', 'Flank', 'Brace']);
  assert.deepEqual([...STANCES], STANCE_RS, 'the page numbers stances as the chain does');
  assert.equal(RUST.NEUTRAL.variantBps, BPS_ONE); assert.equal(RUST.NEUTRAL.arrivalBps, BPS_ONE); assert.equal(RUST.NEUTRAL.drill, null);
  assert.match(RS, /pub const BPS_ONE|use .*BPS_ONE/);
  assert.equal(RUST.DOCTRINES_V3.length, 6);
  assert.equal(DOCTRINES_V3.length, 6);
  for (let f = 0; f < 6; f++) {
    const r = RUST.DOCTRINES_V3[f];
    assert.deepEqual({ name: DOCTRINES_V3[f].name, drill: DOCTRINES_V3[f].drill && { ...DOCTRINES_V3[f].drill }, variantBps: DOCTRINES_V3[f].variantBps, arrivalBps: DOCTRINES_V3[f].arrivalBps },
      { name: r.name, drill: r.drill, variantBps: r.variantBps, arrivalBps: r.arrivalBps }, `faction ${f}`);
  }
  // the parser is not vacuous: the numbers the design names
  assert.deepEqual(RUST.DOCTRINES_V3[0].drill, { stance: 3, bps: 11_000 });
  assert.equal(RUST.DOCTRINES_V3[2].arrivalBps, 10_500);
  assert.equal(RUST.DOCTRINES[5].variantBps, 11_000, 'S1 F heavy cavalry ×1.10');
  assert.equal(RUST.DOCTRINES_V3[5].variantBps, BPS_ONE, 'V3 F on the Knight line at ×1.0');
});

test('Doctrine::dealt_bps is the formula the page copies (Rust body pinned) and the program uses it at Reveal', () => {
  const body = RS.match(/pub const fn dealt_bps\(&self, posture: Posture, arrival: bool\) -> Bps \{([\s\S]*?)\n    \}\n/)[1];
  const norm = body.replace(/\s+/g, ' ').trim();
  assert.equal(norm, 'let mut m = BPS_ONE as u64; if let Posture::Stance(p) = posture { m = m * self.variant_bps as u64 / BPS_ONE as u64; '
    + 'if let Some((s, bps)) = self.drill { if s as u8 == p as u8 { m = m * bps as u64 / BPS_ONE as u64; } } } '
    + 'if arrival { m = m * self.arrival_bps as u64 / BPS_ONE as u64; } m as Bps');
  // the march the forecast stands for: a page Reveal (and a wide expedition's), the S1 table, arrival = true
  const rv = src('permutation-frontier/src/proc/reveal.rs');
  assert.ok(rv.includes('use permutation_rules::frontier::doctrine::of_faction_v3 as of_faction;'));
  // (the era-2/3 iron rule wraps this number — `dealt_with(techs, ..)`, hud/forecast.mjs `ironDealtBps` — so only the
  //  doctrine's own call is pinned here)
  const call = 'doctrine.dealt_bps(Posture::Stance(stance), true)';
  assert.ok(rv.includes(call), 'proc/reveal.rs');
  assert.ok(src('permutation-frontier/src/proc/wide_expedition_reveal.rs').includes(call), 'proc/wide_expedition_reveal.rs');
});

test('every nation × stance: the page\'s number is the chain\'s (arriving and not), and only A Brace, C, D Flank are not × 1.0', () => {
  const want = [
    [10_000, 10_000, 10_000, 11_000], // A Wardens: Brace drill
    [10_000, 10_000, 10_000, 10_000], // B
    [10_500, 11_025, 10_500, 10_500], // C Ember: arrival × 1.05, Assault drill × 1.05 on top
    [10_000, 10_000, 10_500, 10_000], // D Verdant: Flank drill
    [10_000, 10_000, 10_000, 10_000], // E
    [10_000, 10_000, 10_000, 10_000], // F
  ];
  for (let f = 0; f < 6; f++) for (let s = 0; s < 4; s++) {
    assert.equal(doctrineDealtBps(f, s), want[f][s], `faction ${f} stance ${s}`);
    for (const arrival of [true, false]) assert.equal(doctrineDealtBps(f, s, arrival), rustDealt(RUST.DOCTRINES_V3[f], s, arrival), `faction ${f} stance ${s} arrival ${arrival}`);
  }
  assert.equal(doctrineDealtBps(2, 1, false), 10_500, 'C Assault without the arrival bell');
  assert.equal(doctrineDealtBps(6, 0), null, 'no seventh doctrine (the program refuses: BAD_ACCOUNT)');
  // the arrival the forecast builds carries it
  const c = { host: { id: '9', unit: 0, troops: 100, staminaValue: 100, staminaBell: 0 }, dest: { p: 0, q: 0, tile: 1 }, arriveBell: 5, departBell: 1, retreat: 'never', ratio: null };
  for (let f = 0; f < 6; f++) for (let s = 0; s < 4; s++) assert.equal(FC.forecastInputs({ ...c, stance: s }, f).arrivals[0].dealt, want[f][s]);
  assert.equal(FC.forecastInputs({ ...c, stance: 1 }, undefined).arrivals[0].dealt, 0, 'no nation known: × 1.0 as before');
});

// ---- turn 619 of the recorded chain run (a host of 500 of C Ember, Assault, onto the keep of -4,0)
const FIX = JSON.parse(src('permutation-gateway/test/fixtures/uxs1-keep-two-turns.json'));
const R619 = FIX.records['619'];
const IB = fromBase64(R619.inputs_b64), PB = fromBase64(R619.province_before_b64);
const CI = decode('ClashInputs', IB), PV = decode('Province', PB);
const ARR = CI.arrivals.find(a => a.present === 1);
const s1 = (async () => new Kernel((await WebAssembly.instantiate(readFileSync(new URL('permutation-server/web/frontier/wasm/frontier-v3.wasm', ROOT)), {})).instance.exports))();

test('turn 619 (C Ember, Assault): the forecast\'s DEALT is the recorded chain input\'s 11,025, byte for byte', () => {
  assert.equal(ARR.faction, 2); assert.equal(ARR.stance, 1); assert.equal(ARR.dealt, 11_025);
  const c = { host: { id: String(ARR.hostId), unit: ARR.unit, troops: Math.floor(ARR.troops / 1000), staminaValue: ARR.stamina + 10, staminaBell: 619 },
    dest: { p: PV.p, q: PV.q, tile: ARR.tile }, arriveBell: 619, departBell: 610, stance: ARR.stance, retreat: 'never', ratio: null, route: { dirs: [] } };
  const a0 = FC.forecastInputs(c, ARR.faction).arrivals[0];
  assert.equal(a0.dealt, ARR.dealt);
  // the model path writes it into the ClashInputs bytes at the recorded arrival's slot
  const AR = RECORDS.ArrivalRecord, CIL = LAYOUTS.accounts.find(x => x.kind === 'ClashInputs');
  const fld = (l, n) => { const f = l.fields.find(x => (Array.isArray(x) ? x[0] : x.name) === n); return Array.isArray(f) ? f[1] : f.off; };
  const at = fld(CIL, 'ARRIVALS') + ARR.faction * 4 * AR.size + fld(AR, 'DEALT');
  const dv = b => new DataView(b.buffer, b.byteOffset);
  assert.equal(dv(IB).getUint16(at, true), 11_025, 'the recorded input');
  assert.equal(dv(inputsBytes(a0, { p: PV.p, q: PV.q, bell: 619 })).getUint16(at, true), 11_025, 'the forecast\'s input');
});

// ---- seeded comparison: the old forecast (dealt 0 = × 1.0) against the new, every nation × stance
const R620 = FIX.records['620'], PV620 = decode('Province', fromBase64(R620.province_before_b64));
const RES = PV620.entries.find(e => e.state === 1);
/** Turn 620's province with its resident (a host of 488) of a nation other than the attacker's. */
const against = f => ({ ...PV620, entries: PV620.entries.map(e => (e === RES ? { ...e, faction: (f + 1) % 6 } : e)) });
const attack = s => ({ host: { id: '77', unit: 0, troops: 480, staminaValue: 120, staminaBell: 600 }, dest: { p: PV620.p, q: PV620.q, tile: RES.tile }, arriveBell: 620, stance: s, retreat: 'never', ratio: null, route: { dirs: [] } });
/** hud/forecast.mjs `forecast` as it was on main before this change: the same seeds, the arrival at `dealt: 0`. */
function oldForecast(kernel, c, province, faction, runs = FC.FORECAST_RUNS) {
  const inputs = FC.forecastInputs(c, faction);
  inputs.arrivals[0].dealt = 0;
  const id = String(c.host.id), fates = {};
  let min = Infinity, max = -Infinity, certain = true;
  for (let i = 0; i < runs; i++) {
    const seed = sha256('PS-FRONTIER-FORECAST', new TextEncoder().encode(`${id}:${c.dest.p},${c.dest.q},${c.dest.tile}:${c.arriveBell}:${i}`));
    const built = buildClashArgs({ province, inputs, bell: c.arriveBell, seed });
    certain &&= built.certain;
    built.args.residents = built.args.residents.filter(x => String(x.id) !== id);
    const me = resolveArgs(kernel, built.args).outcome.fighters.find(f => f.arrival && String(f.id) === id);
    const left = Math.floor(Number(me.troops) / 1000);
    min = Math.min(min, left); max = Math.max(max, left);
    fates[me.fate.kind] = (fates[me.fate.kind] ?? 0) + 1;
  }
  return { ok: true, runs, troops: { min, max, start: c.host.troops }, fates, certain };
}

test('seeded comparison: only A (Brace), C (every stance) and D (Flank) forecasts change; the rest are the old ones exactly', async () => {
  const k = await s1;
  const changed = [];
  for (let f = 0; f < 6; f++) for (let s = 0; s < 4; s++) {
    const pv = against(f), c = attack(s);
    const a = oldForecast(k, c, pv, f), b = FC.forecast(k, c, pv, f);
    assert.equal(b.ok, true, JSON.stringify(b));
    if (doctrineDealtBps(f, s) === BPS_ONE) assert.deepEqual(b, a, `faction ${f} stance ${s}: × 1.0, unchanged`);
    else {
      // a host of 480 against a resident of 488: the doctrine's bonus wears the resident down, the host stays more often
      assert.ok((b.fates.Stays ?? 0) > (a.fates.Stays ?? 0), `faction ${f} stance ${s}: ${JSON.stringify([a.fates, b.fates])}`);
      changed.push(`${'ABCDEF'[f]}${s}`);
    }
  }
  assert.deepEqual(changed, ['A3', 'C0', 'C1', 'C2', 'C3', 'D2']);
  // and the stance comparison carries it: A's Brace stands out against its other stances
  const row = FC.compareStances(k, attack(0), against(0), 0, FC.FORECAST_RUNS);
  assert.deepEqual(row.map(r => r.fates.Stays ?? 0), [4, 4, 4, 10]);
});

test('the model forecast (whole province bytes) uses the same number: turn 619 C Assault vs × 1.0', async () => {
  const k = await s1;
  const c = { host: { id: String(ARR.hostId), unit: ARR.unit, troops: Math.floor(ARR.troops / 1000), staminaValue: ARR.stamina + 10, staminaBell: 619 },
    dest: { p: PV.p, q: PV.q, tile: ARR.tile }, arriveBell: 619, departBell: 610, stance: ARR.stance, retreat: 'never', ratio: null, route: { dirs: [] } };
  const fc = modelForecast(k, c, PB, ARR.faction);
  assert.equal(fc.ok, true, JSON.stringify(fc));
  // the recorded clash: the host of 500 left 488 after the keep's 100 — the forecast's range holds it
  const left = Math.floor(R619.decoded.fighters[0].troops / 1000);
  assert.ok(fc.troops.min <= left && left <= fc.troops.max, `${left} in ${fc.troops.min}–${fc.troops.max}`);
});
