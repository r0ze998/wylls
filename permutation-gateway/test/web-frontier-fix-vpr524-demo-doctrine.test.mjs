// fix-vpr524 (owner Q-VPR524-1 (a), r0ze 2026-12-06 10:27): the walletless demo's world (screens/rules.mjs DOCTRINES)
// carried the Season-1 table's F heavy cavalry (variant ×1.10), while the program writes an arriving host's damage from
// the S1 table (`DOCTRINES_V3`, proc/reveal.rs `of_faction_v3`), where F is on the Knight line at ×1.0. The demo table is
// now the program's; this file pins every field the demo reads (variant, drill, arrival, travel, wall cost) and the
// `dealt_bps` / `travel_secs` formulas against permutation-rules/src/frontier/doctrine.rs, parsed from the source
// (struct update `..X` included, in the style of #524's forecast pin), so an edit to either side fails here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DOCTRINES, dealtBps, travelSecs } from '../screens/rules.mjs';

const ROOT = new URL('../../', import.meta.url);
const src = p => readFileSync(new URL(p, ROOT), 'utf8');
const RS = src('permutation-rules/src/frontier/doctrine.rs');
const BPS_ONE = 10_000;

const STANCE_RS = src('permutation-rules/src/frontier/stance.rs').match(/pub enum Stance \{([^}]*)\}/)[1]
  .split(',').map(s => s.trim()).filter(Boolean);
const num = v => (v.trim() === 'BPS_ONE' ? BPS_ONE : Number(v.trim().replace(/_/g, '')));
const FIELDS = { variant_bps: 'variantBps', arrival_bps: 'arrivalBps', travel_bps: 'travelBps', wall_cost_bps: 'wallCostBps' };
/** The fields of one `Doctrine { ... }` literal the demo reads, `..BASE` resolved against `named`. */
function doctrineLit(body, named) {
  const out = {};
  const base = body.match(/\.\.\s*([A-Z_0-9]+(?:\[\d+\])?)\s*,?\s*$/);
  if (base) Object.assign(out, named(base[1]));
  for (const [, k, v] of body.matchAll(/^\s*(name|drill|variant_bps|arrival_bps|travel_bps|wall_cost_bps)\s*:\s*(.+?),\s*$/gm)) {
    if (k === 'name') out.name = JSON.parse(v);
    else if (k === 'drill') {
      const d = v.match(/^Some\(\(Stance::(\w+),\s*([\d_]+)\)\)$/);
      out.drill = v === 'None' ? null : [STANCE_RS.indexOf(d[1]), num(d[2])];
    } else out[FIELDS[k]] = num(v);
  }
  return out;
}
/** Split `[ Doctrine {..}, DOCTRINES[1], ... ]` into its top-level elements. */
function elements(arr) {
  const out = []; let depth = 0, cur = '';
  for (const ch of arr) {
    if ('{[('.includes(ch)) depth++;
    if ('}])'.includes(ch)) depth--;
    if (ch === ',' && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const RUST = (() => {
  const tables = {};
  const named = ref => { const m = ref.match(/^([A-Z_0-9]+)(?:\[(\d+)\])?$/); return m[2] === undefined ? tables[m[1]] : tables[m[1]][Number(m[2])]; };
  tables.NEUTRAL = doctrineLit(RS.match(/pub const NEUTRAL: Doctrine = Doctrine \{([\s\S]*?)\n\};/)[1], named);
  for (const t of ['DOCTRINES', 'DOCTRINES_V3']) {
    const arr = RS.match(new RegExp(`pub const ${t}: \\[Doctrine; 6\\] = \\[([\\s\\S]*?)\\n\\];`))[1];
    tables[t] = elements(arr).map(e => { const lit = e.match(/^Doctrine \{([\s\S]*)\}$/); return lit ? doctrineLit(lit[1], named) : { ...named(e) }; });
  }
  return tables;
})();
const demoFields = d => ({ variantBps: d.variantBps, drill: d.drill && [...d.drill], arrivalBps: d.arrivalBps, travelBps: d.travelBps, wallCostBps: d.wallCostBps });

test('the demo world\'s doctrine table is the program\'s S1 table (DOCTRINES_V3), every field it reads, A..F', () => {
  assert.deepEqual(STANCE_RS, ['Hold', 'Assault', 'Flank', 'Brace'], 'the demo numbers stances Hold 0, Assault 1, Flank 2, Brace 3');
  assert.match(RS, /pub const BPS_ONE: Bps = 10_000;|use .*BPS_ONE/);
  assert.equal(DOCTRINES.length, 6); assert.equal(RUST.DOCTRINES_V3.length, 6);
  for (let f = 0; f < 6; f++) assert.deepEqual(demoFields(DOCTRINES[f]), demoFields(RUST.DOCTRINES_V3[f]), `faction ${f} (${RUST.DOCTRINES_V3[f].name})`);
  // the parser is not vacuous: the numbers the design names
  assert.deepEqual(RUST.DOCTRINES_V3[0].drill, [3, 11_000]); assert.equal(RUST.DOCTRINES_V3[0].wallCostBps, 9_500);
  assert.equal(RUST.DOCTRINES_V3[2].arrivalBps, 10_500); assert.equal(RUST.DOCTRINES_V3[4].travelBps, 7_500);
  assert.equal(RUST.DOCTRINES[5].variantBps, 11_000, 'Season-1 table: F heavy cavalry ×1.10');
  assert.equal(RUST.DOCTRINES_V3[5].variantBps, BPS_ONE, 'S1 table: F on the Knight line at ×1.0');
  assert.equal(DOCTRINES[5].variantBps, BPS_ONE, 'the demo follows the program (Q-VPR524-1 (a))');
});

test('the program reads DOCTRINES_V3 where an arriving host\'s damage is written', () => {
  const rv = src('permutation-frontier/src/proc/reveal.rs');
  assert.ok(rv.includes('use permutation_rules::frontier::doctrine::of_faction_v3 as of_faction;'));
  assert.ok(rv.includes('doctrine.dealt_bps(Posture::Stance(stance), true)'));
  assert.match(RS, /pub const fn of_faction_v3\(f: u8\) -> Option<&'static Doctrine> \{\s*if \(f as usize\) < DOCTRINES_V3\.len\(\) \{\s*Some\(&DOCTRINES_V3\[f as usize\]\)/);
});

test('dealtBps and travelSecs are doctrine.rs\'s dealt_bps / travel_secs (bodies pinned), every nation × stance × arrival', () => {
  const dealt = RS.match(/pub const fn dealt_bps\(&self, posture: Posture, arrival: bool\) -> Bps \{([\s\S]*?)\n    \}\n/)[1].replace(/\s+/g, ' ').trim();
  assert.equal(dealt, 'let mut m = BPS_ONE as u64; if let Posture::Stance(p) = posture { m = m * self.variant_bps as u64 / BPS_ONE as u64; '
    + 'if let Some((s, bps)) = self.drill { if s as u8 == p as u8 { m = m * bps as u64 / BPS_ONE as u64; } } } '
    + 'if arrival { m = m * self.arrival_bps as u64 / BPS_ONE as u64; } m as Bps');
  const travel = RS.match(/pub const fn travel_secs\(&self, secs: u64\) -> u64 \{([\s\S]*?)\n    \}\n/)[1].replace(/\s+/g, ' ').trim();
  assert.equal(travel, 'secs * self.travel_bps as u64 / BPS_ONE as u64');
  const rustDealt = (d, stance, arrival) => {
    let m = BigInt(BPS_ONE);
    m = m * BigInt(d.variantBps) / BigInt(BPS_ONE);
    if (d.drill && d.drill[0] === stance) m = m * BigInt(d.drill[1]) / BigInt(BPS_ONE);
    if (arrival) m = m * BigInt(d.arrivalBps) / BigInt(BPS_ONE);
    return Number(m);
  };
  const want = [
    [10_000, 10_000, 10_000, 11_000], // A Wardens: Brace drill
    [10_000, 10_000, 10_000, 10_000], // B
    [10_500, 11_025, 10_500, 10_500], // C Ember: arrival × 1.05, Assault drill × 1.05 on top
    [10_000, 10_000, 10_500, 10_000], // D Verdant: Flank drill
    [10_000, 10_000, 10_000, 10_000], // E
    [10_000, 10_000, 10_000, 10_000], // F (was 11_000 in every stance before fix-vpr524)
  ];
  for (let f = 0; f < 6; f++) {
    for (let s = 0; s < 4; s++) {
      assert.equal(dealtBps(f, true, s), want[f][s], `faction ${f} stance ${s}`);
      for (const arrival of [true, false]) assert.equal(dealtBps(f, arrival, s), rustDealt(RUST.DOCTRINES_V3[f], s, arrival), `faction ${f} stance ${s} arrival ${arrival}`);
    }
    for (const secs of [0, 1, 45, 1920, 7_777]) assert.equal(travelSecs(f, secs), Math.floor(secs * RUST.DOCTRINES_V3[f].travelBps / BPS_ONE), `faction ${f} travel ${secs}`);
  }
  assert.equal(dealtBps(5, false), BPS_ONE, 'an F host standing on a tile: × 1.0');
});
